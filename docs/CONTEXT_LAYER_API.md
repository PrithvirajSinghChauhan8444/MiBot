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
| **Packaging & Trimming** | — | `context_packer.py`, `context_trimmer.py` | Planner/Worker/Summarizer prompt assembly, read-only history packaging, 20-msg ReAct window trimming, 12,000-char tool output truncation. |
| **Spillover** | `context_spillover.go` | — | "Pointers, Not Payloads" disk offloading for outputs `> 100 KB`. |

### Canonical Limits

| Constant | Value | Scope |
| :--- | :--- | :--- |
| `DefaultHistoryWindow` | `50` messages | Max raw messages loaded from SQLite per turn |
| `CompactTriggerThreshold` | `16` messages | Uncompacted message count that triggers rolling compaction |
| `CompactKeepRawCount` | `8` messages | Raw messages left uncompacted after compaction |
| `MaxCompactedLineChars` | `180` chars | Max chars per line in rolling summary |
| `MaxSessionSummaryChars` | `2400` chars | Max total rolling summary length (tail kept on overflow) |
| `MaxActiveGoalChars` | `160` chars | Truncation cap for `WorkingState.ActiveGoal` |
| `MaxKeyDecisions` / `MaxRecentArtifacts` | `12` / `10` | Unique capped lists in `WorkingState` |
| `MaxSessionTitleRunes` | `60` runes | Auto-derived session title cap |
| `PlannerWindowSize` | `10` messages | `1` snapshot + `9` trailing raw messages for `ManagerAgent` |
| `ProfileFileCaps` | `3000` / `2500` chars | `core_profile.md` & `profile.md` (`3000` rule-priority), `system_info.md` & `directories.md` (`2500`), `rules.md` (uncapped) |
| `WorkerHistoryTurns` | `6` messages | Prior messages packaged for worker (`2` newest @ `1500` chars, `4` older @ `600` chars) |
| `ReActMessageWindow` | `20` messages (min `6`) | Max messages in worker ReAct loop (`messages[0]` + newest turn-aligned suffix) |
| `MaxToolOutputChars` | `12000` chars | Hard cap per tool execution output |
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
  - Updates `LastTurnID`, `ActiveGoal` (`160` chars), and `RecentArtifacts` (`workspace/artifacts/...` regex), persists `WorkingStateJSON`, and triggers `SummarizeContext`.
* **`SummarizeContext(ctx, store, sess) -> (*SessionContext, error)`**
  - Fetches uncompacted messages after `SummaryUpToID` (up to `200`). If count `> 16`, folds all but the newest `8` into `Summary` (`180` chars/line, `2400` chars total tail-preserved), updates `WorkingState`, and advances `SummaryUpToID`.
* **`CompactProfileWithRulePriority(text, maxChars) -> string`**
  - Compacts oversized profile markdown by preserving `#` headings and imperative rule lines (`never`, `always`, `do not`, `don't`, `must`, `without consent`, `strictly`) ahead of normal lines.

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
  - Slices history to the trailing `10` messages (snapshot + `9` raw), strips any duplicate of the current `goal`, and prepends: Persona + Runtime Env + Core Profile + Active Terminals + `Conversation History` + `Context` metadata + `User Request`.
* **`BuildWorkerContext(subtaskDesc, userGoal, depOutputs, hydratedHistory, attachments, metadata) -> AgentContext`**
  - Validates `session_id` / `turn_id`, appends `Original User Request` (if distinct) and `--- Input from Prerequisite Subtasks ---` (direct DAG dependencies only), and delegates history packaging to `ShortenContext`.
* **`BuildSummarizerPrompt(userGoal, subtasks, rawAccumulated) -> string`**
  - Constructs the terminal synthesis prompt from `User Primary Goal` and all non-summarizer subtask statuses, outputs, and errors.
* **`FormatHistoryAttachments(rawAttachments) -> string`**
  - Formats historical attachment metadata into compact `[attachments: ...]` notes.
* **`ShortenContext(history, currentPrompt, attachments, maxTurns=6) -> []Message`**
  - Slices the last `6` messages, caps the newest `2` at `1500` chars and older `4` at `600` chars, and packages them into a single initial `user` message under `[Prior Conversation Reference — READ ONLY ...]` + `[Current Subtask ...]`.
* **`TrimMessageWindow(messages, maxMessages=20) -> []Message`**
  - Enforces the ReAct loop window (`min 6`): retains `messages[0]` plus the newest suffix, advancing past any leading `tool` messages so `assistant` tool-calls and `tool` results remain paired.
* **`TruncateToolOutput(output, maxChars=12000) -> string`**
  - Hard-caps single tool outputs at `12,000` chars and appends a targeted-slicing notice.

---

### 3.5 Spillover (`context_spillover.go`)

* **`SpillPayload(content, artifactsDir, thresholdBytes=102400) -> SpilloverResult`**
  - Evaluates payload size; if `<= 100 KB`, returns unchanged.
  - Otherwise writes the full payload to `<artifactsDir>/art_<id>.txt` and returns a `50`-line preview plus `[Output truncated (X bytes). Full payload preserved at: <path>]`.
