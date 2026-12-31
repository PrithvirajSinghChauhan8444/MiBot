# Context Layer API Specification

> **Status:** Architectural Specification (Step 1)  
> **Target Package:** `backend/src/context/` (neutral cross-plane package: Go `package context` + Python `src.context`)  
> **Configuration:** `config/context.json`  
> **Goal:** Replace decentralized context handling across `host.go`, `context_preserver.go`, `spillover.go`, `planner/prompts.go`, `planner/python_bridge.go`, `manager.py`, `controller/`, `environment.py`, `ContextBuilder.py`, and `react_engine.py` with a single, boundary-safe module.

---

## 1. Architectural Invariants

1. **Neutral Layering:** `backend/src/context/` sits alongside `backend/src/skills/` as a neutral shared package. Layer 2 (`src/orchestrator/`), Layer 6 (`src/agents/`), and Layer 1 (`src/gateway/`) may import it; `src/context/` must never import upward into Orchestrator controllers or specific worker implementations.
2. **Cross-Plane Ownership:**
   - **Go (`backend/src/context/*.go`):** Owns persistent session storage, working-state updates, rolling compaction, snapshot hydration, profile compaction, and 100 KB disk spillover.
   - **Python (`backend/src/context/*.py`):** Owns planner/worker prompt assembly, read-only history packaging, turn-aligned ReAct window trimming, tool-output truncation, live host environment/terminal grounding, and `MemoryEngine` lookup.
3. **No Duplicate Current Prompt:** When hydrating history for a turn, `HydrateHistory` / `BuildPlannerContext` must exclude or mark the just-appended current user message so it is not duplicated in both `Conversation History` and `User Request` / `Current Subtask`.

---

## 2. Sub-Module Breakdown & Hard Limits

| Sub-Module | Go Files | Python Files | Responsibility |
| :--- | :--- | :--- | :--- |
| **Contracts** | `context_types.go` | `context_models.py` | Shared structs/dataclasses for `SessionContext`, `WorkingState`, `ContextWindow`, `SpilloverResult`, `CompactionConfig`. |
| **Store & Lifecycle** | `context_store.go` | `context_finder.py` | CRUD, forking, title derivation, HITL checkpoints, and semantic `MemoryEngine` fallback lookup. |
| **Working State & Compaction** | `context_compactor.go` | — | Rolling deterministic compaction, watermark advancement, `WorkingState` extraction, rule-priority profile compaction. |
| **Grounding & Hydration** | `context_hydrator.go` | `context_grounding.py` | `[PRESERVED SESSION CONTEXT]` snapshot placement, live `tmux` discovery, channel-scoped runtime environment, system prompt composition. |
| **Packaging & Trimming** | — | `context_packer.py`, `context_trimmer.py`, `token_budget.py`, `history_compression.py` | Planner/Worker/Summarizer prompt assembly, token-budgeted history compression, ReAct token/message window trimming, token-bounded tool output truncation. |
| **Spillover** | `context_spillover.go` | — | "Pointers, Not Payloads" disk offloading for outputs `> 100 KB`. |

### Canonical Limits

| Constant | Value | Scope |
| :--- | :--- | :--- |
| `DefaultHistoryWindow` | `50` messages | Max raw messages loaded from SQLite per turn |
| `CompactTriggerThreshold` | `16` messages | Uncompacted message count that triggers rolling compaction |
| `CompactTriggerTokens` | `4000` tokens | Uncompacted token total that also triggers rolling compaction |
| `CompactKeepRawCount` / `CompactKeepRawTokens` | `8` messages / `1500` tokens | Raw tail kept uncompacted after compaction |
| `MaxCompactedLineTokens` | `48` tokens | Max tokens per line in rolling summary |
| `MaxSessionSummaryTokens` | `640` tokens | Max total rolling summary length (tail kept on overflow) |
| `MaxActiveGoalTokens` | `48` tokens | Truncation cap for `WorkingState.ActiveGoal` |
| `MaxKeyDecisions` / `MaxRecentArtifacts` | `12` / `10` | Unique capped lists in `WorkingState` |
| `MaxSessionTitleRunes` | `60` runes | Auto-derived session title cap |
| `PlannerWindowSize` | `10` messages | Max raw messages included for `ManagerAgent` (older ones compressed into digest) |
| `PlannerHistoryTokens` | `2000` tokens | Token budget for planner history (snapshot + recent + compressed digest) |
| `ProfileFileCaps` | `800` / `650` tokens | `core_profile.md` & `profile.md` (`800` rule-priority), `system_info.md` & `directories.md` (`650`), `rules.md` (uncapped) |
| `WorkerHistoryTokens` | `1800` tokens | Token budget for worker history packaging (`4` newest @ `220` tokens, older @ `80` tokens, overflow compressed) |
| `WorkerHistoryMaxMessages` | `12` messages | Max raw messages considered for worker history |
| `ReActMessageWindow` | `16` messages (min `6`) | Max messages in worker ReAct loop (`messages[0]` + newest turn-aligned suffix) |
| `ReActContextBudgetTokens` | `6000` tokens | Token budget for worker ReAct message window |
| `MaxToolOutputTokens` | `2000` tokens | Hard cap per tool execution output |
| `SpilloverThresholdBytes` | `102400` bytes (`100 KB`) | Subtask output threshold before disk spillover |
| `SpilloverPreviewLines` | `50` lines | Inline preview retained when output spills to disk |

---

## 3. Method Specifications

### 3.1 Store & Lifecycle (`context_store.go` / `context_finder.py`)

* **`CreateContext(ctx, sessionID, userID, channel, initialPrompt) -> (*SessionContext, error)`**
  - Gets or creates a persistent session, initializes `WorkingState`, and derives a `60`-rune title via `DeriveTitle` if unnamed.
* **`FindContext(ctx, query) -> (*ContextLookupResult, error)`**
  - **Go:** Looks up by `sessionID`, `turnID`, or latest user/channel session; loads up to `DefaultHistoryWindow` (`50`) messages.
  - **Python (`find_context`):** Queries `MemoryEngine` (episodic/vault semantic search) when an agent needs context older than the active session window.
* **`ListContexts(ctx, filter) -> ([]SessionContext, error)`**
  - Lists sessions ordered by most recently updated.
* **`ForkContext(ctx, sourceSessionID, newSessionID, userID, channel, upToMessageID) -> (*SessionContext, error)`**
  - Duplicates a session, its messages up to `upToMessageID`, `Summary`, `SummaryUpToID`, and `WorkingStateJSON`.
* **`DeleteContext(ctx, sessionID) -> error`**
  - Permanently removes a session and its associated messages, checkpoints, and audits.
* **`DeriveTitle(prompt) -> string`**
  - Normalizes whitespace and truncates cleanly at word boundary to `60` runes (`"New Session"` if empty).
* **`AppendTurn(ctx, sessionID, msg) -> error`**
  - Persists a `user` or `assistant` message to SQLite.
* **`SaveCheckpoint(ctx, cp) / ResolveCheckpoint(ctx, requestID, status)`**
  - Persists, queries, and transitions HITL approval checkpoints.

---

### 3.2 Working State & Compaction (`context_compactor.go`)

* **`ParseWorkingState(rawJSON) -> WorkingState`** / **`EncodeWorkingState(ws) -> string`**
  - Safe JSON serialization/deserialization of `WorkingDir`, `ActiveGoal`, `KeyDecisions`, `OpenTasks`, `RecentArtifacts`, `Metadata`, `UpdatedAt`.
* **`MergeWorkingState(existing, patch) -> WorkingState`**
  - Merges non-empty fields, deduplicating `KeyDecisions` (cap `12`) and `RecentArtifacts` (cap `10`).
* **`CapturePostTurnState(ctx, store, sess, turnID, prompt, reply) -> error`**
  - Updates `LastTurnID`, `ActiveGoal` (`48` tokens), and `RecentArtifacts` (configured `artifacts/...` regex, absolute or relative), persists `WorkingStateJSON`, and triggers `SummarizeContext`.
* **`SummarizeContext(ctx, store, sess) -> (*SessionContext, error)`**
  - Fetches uncompacted messages after `SummaryUpToID` (up to `200`). Triggers when message count `> 16` or estimated tokens `> 4000`; folds older messages (keeping at least the newest `8` messages / `1500` tokens) into a deduplicated `Summary` (`48` tokens/line, `640` tokens total, tail-preserved whole lines), drops trivial assistant acknowledgements, updates `WorkingState`, and advances `SummaryUpToID`.
* **`CompactProfileWithRulePriority(text, maxTokens) -> string`**
  - Compacts oversized profile markdown within a token budget by preserving `#` headings and imperative rule lines (`never`, `always`, `do not`, `don't`, `must`, `without consent`, `strictly`) ahead of normal lines.

---

### 3.3 Grounding & Hydration (`context_hydrator.go` / `context_grounding.py`)

* **`LoadCoreProfile() -> string`**
  - Discovers the Memory Vault directory (`AI_ASSISTANT_MEMORY_DIR`, `config/system.json`, or `~/.config/ai_assistant/Memory`) and loads `core_profile.md`, `rules.md`, `profile.md`, `system_info.md`, `directories.md` with per-file char caps and rule-priority compaction.
* **`LoadActiveTerminals() -> string`** *(Python)*
  - Queries live `tmux` sessions on the host and formats an authoritative list instructing the planner to ignore stale session names from history.
* **`BuildRuntimeEnvironment(agentName, modelName, memoryEngine) -> string`** *(Python)*
  - Builds OS, runtime path, active channel (`get_current_turn_channel` / `turn_channel_scope`), and optional `MemoryEngine` grounding block.
* **`ComposeSystemPrompt(basePrompt, agentName, modelName, memoryEngine) -> string`** *(Python)*
  - Combines the agent's base system prompt with `BuildRuntimeEnvironment`.
* **`HydrateHistory(sess, rawHistory) -> []ChatMessage`** *(Go)*
  - Formats `[PRESERVED SESSION CONTEXT]` (title, working dir, active goal, decisions, open tasks, artifacts, summary) and inserts it right before the trailing `9` raw messages so both the `10`-message planner window and workers receive it.

---

### 3.4 Packaging & Trimming (`context_packer.py` / `context_trimmer.py`)

* **`BuildPlannerContext(goal, contextData, hydratedHistory, modelID) -> PlannerPromptPayload`**
  - Fits history into `planner.history_budget_tokens` with `history_compression.compress_history`: preserves the session snapshot, keeps the newest messages (max `window_size`), caps oversized messages by tokens while preserving head/tail, and folds older omitted messages into a compressed digest. Strips any duplicate of the current `goal` and prepends Persona + Runtime Env + Core Profile + Active Terminals + `Conversation History` + `Context` metadata + `User Request`.
* **`BuildWorkerContext(subtaskDesc, userGoal, depOutputs, hydratedHistory, attachments, metadata) -> AgentContext`**
  - Validates `session_id` / `turn_id`, appends `Original User Request` (if distinct) and `--- Input from Prerequisite Subtasks ---` (direct DAG dependencies only), and delegates history packaging to `ShortenContext`.
* **`BuildSummarizerPrompt(userGoal, subtasks, rawAccumulated) -> string`**
  - Constructs the terminal synthesis prompt from `User Primary Goal` and all non-summarizer subtask statuses, outputs, and errors.
* **`FormatHistoryAttachments(rawAttachments) -> string`**
  - Formats historical attachment metadata into compact `[attachments: ...]` notes.
* **`ShortenContext(history, currentPrompt, attachments, maxMessages=None) -> []Message`**
  - Fits history into `worker.history_budget_tokens` (tokenizer: tiktoken `cl100k_base`): preserves the session snapshot, caps the newest messages at `recent_turn_max_tokens`, older messages at `older_turn_max_tokens`, compresses omitted messages into an extractive digest, and packages everything into a single initial `user` message under `[Prior Conversation Reference — READ ONLY ...]` + `[Current Subtask ...]`.
* **`TrimMessageWindow(messages, maxMessages=None) -> []Message`**
  - Enforces the ReAct message-count window (`min 6`) and `worker.react_context_budget_tokens`: retains `messages[0]` plus the newest suffix, advancing past any leading `tool` messages so `assistant` tool-calls and `tool` results remain paired.
* **`TruncateToolOutput(output, maxTokens=None) -> string`**
  - Hard-caps single tool outputs at `worker.max_tool_output_tokens` and appends a targeted-slicing notice.

---

### 3.5 Spillover (`context_spillover.go`)

* **`SpillPayload(content, artifactsDir, thresholdBytes=102400) -> SpilloverResult`**
  - Evaluates payload size; if `<= 100 KB`, returns unchanged.
  - Otherwise writes the full payload to `<artifactsDir>/art_<id>.txt` and returns a `50`-line preview plus `[Output truncated (X bytes). Full payload preserved at: <path>]`.
