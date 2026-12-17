# Context Layer — Migration Log

> Living log for the `backend/src/context/` migration.
> Spec: `docs/CONTEXT_LAYER_API.md` · Config: `config/context.json` · Handoff: `not_comit/CONTEXT_LAYER_HANDOFF.md`
>
> Each entry records **what was completed in the new layer**, **where that logic lived / was used in the old system**, and **verification**.
> Update this file at the top of every completed feature (newest first).

## Status

| Task | Scope | State |
| :--- | :--- | :--- |
| Task 1 | Shared config loader & contracts (Go + Python) | ✅ Complete |
| Task 2 | Go core sub-modules | ✅ Complete |
| Task 3 | Python core sub-modules | ✅ Complete |
| Task 4 | Wire consumers, remove decentralized code | ✅ Complete |
| Task 5 | Full verification + changelog | ✅ Complete (see note below) |

---

## Entries

### Follow-ups — spillover unification, shim removal, test fix (2026-12-17)

- **Layer 3 spillover unified:** `src/tools/spillover.go` (`SpilloverManager`) now delegates
  to `context.Spiller` (`src/context/context_spillover.go`) instead of its own implementation.
  Public API unchanged (`NewSpilloverManager`, `DefaultSpilloverThresholdBytes` alias,
  `DefaultArtifactsDirectory`); bootstrap still passes the `system.json`-derived threshold
  at construction. Artifact names now use the context-layer format (`art_<uuid12>.txt`).
  Covered by new `src/tools/spillover_test.go`.
- **Shims removed:** `src/agents/environment.py` and `src/agents/Base/ContextBuilder.py` deleted.
  All callers migrated to `src.context` directly: 7 standalone workers + `Base/base.py` call
  `compose_system_prompt` with the persona section from new
  `personas.build_persona_prompt_section_or_none()`; `system/agent.py` calls
  `build_runtime_environment`; `BaseAgent.create_context` builds `AgentContext` via the
  packer's `validate_identifiers`/`build_turn_metadata` (ContextBuilder class deleted,
  removed from `Base/__init__` exports).
- **Python test fixed:** `tests/test_memory_grounding.py::test_memory_paths_never_fallback_to_legacy_config_dir`
  now patches `src.memory.engine.load_memory_config` (the actual config seam used by
  `resolve_memory_base_dir`) in addition to the factory loader used by `resolve_vault_dir`,
  and clears `AI_ASSISTANT_WORKSPACE_DIR`. Full suite now passes (see below).
- **Handoff checklist:** `not_comit/CONTEXT_LAYER_HANDOFF.md` checkboxes ticked (Tasks 1–5 complete).

### Task 5 — Verification (2026-12-17)

- `go test ./src/...` — all packages pass. `go build -o /dev/null ./cmd/assistant` — OK.
- `pytest` — initially 79 passed / 1 failed; the failure
  (`test_memory_paths_never_fallback_to_legacy_config_dir`) was fixed in the follow-up
  pass by patching the actual `load_memory_config` seam (see Follow-ups entry above).
- New tests: Go `context_{config,compactor,store,hydrator,spillover,packer}_test.go`;
  Python `tests/test_context_{config,trimmer,packer,grounding,finder}.py`.

### Task 4 — Consumers wired, decentralized code removed

**Go**
- `orchestrator/host.go` — turn path now calls `context.CreateContext`, `AppendTurn`,
  `SummarizeContext` (via `Host.summarizeSession`), `FindContext`, `HydrateHistory`
  (with current-prompt dedup), `CapturePostTurnState`, and checkpoint
  `SaveCheckpoint`/`GetCheckpoint`/`ResolveCheckpoint` through the new service.
  Title derivation moved out of `prepareSessionForTurn` into `CreateContext`.
- `orchestrator/session_service.go` — working-state parse/merge/encode and switch-time
  compaction now use `context.ParseWorkingState` / `MergeWorkingStateWithConfig` /
  `EncodeWorkingState` / `SummarizeContext`; delete/fork route through `DeleteContext`/`ForkContext`.
- `orchestrator/context_store_adapter.go` (new) — adapts `session.Store` to the neutral
  `context.SessionStore`; keeps `src/context` free of orchestrator imports.
- `orchestrator/planner/manager.go` + `python_bridge.go` — planner window comes from
  `config/context.json` (`Planner.WindowSize`, was literal `10`); trailing goal duplicate dropped;
  core profile via `context.LoadCoreProfile`. `LoadCoreProfileMarkdown` deleted from `planner/prompts.go`
  (its test moved to `context_hydrator_test.go`).
- `orchestrator/controller/subtask_runner.go` / `response_synthesis.go` — task prompt and
  summarizer prompt now delegate to `context.BuildWorkerContext` / `BuildSummarizerPrompt`.
- `orchestrator/orchestrator.go` + `bootstrap/stack.go` — spillover built from
  `context.NewSpiller` with `config/context.json` threshold/preview; context config loaded
  once at the composition root and injected into the Host.
- Deleted: `orchestrator/context_preserver.go`, `orchestrator/spillover.go`.

**Python**
- `orchestrator/manager/manager.py` — `_load_core_profile`/`_load_active_terminal_sessions`
  delegate to `src.context.context_grounding`; `plan()` assembly replaced by
  `build_planner_context` (adds window slicing + dedup the old code lacked).
- `agents/engine/react_engine.py` — `_build_initial_messages`, `_trim_messages_to_window`,
  `_format_history_attachments`, `_build_user_turn_message`, and inline window/truncation
  replaced by `shorten_context`, `trim_message_window`, `truncate_tool_output`,
  `resolve_message_window` from `src.context.context_trimmer`. Old privates deleted.
- `agents/Base/ContextBuilder.py` — validation/metadata merge delegate to
  `src.context.context_packer` (`validate_identifiers`, `build_turn_metadata`); class remains
  the `AgentContext` adapter.
- `agents/environment.py` — now a thin shim re-exporting the **same** `ContextVar`/functions
  from `src.context.context_grounding` (single channel-var instance preserved) and injecting
  the agents-owned persona section. All 8 existing call sites keep working unchanged.
- `bridge/daemon/bridge.py` — channel scope imported from `src.context`; manager branch now
  wrapped in `turn_channel_scope` (previously the channel was silently lost for manager turns).

**Layer 3 spillover:** `src/tools/spillover.go` was unified in the follow-up pass (above) —
`SpilloverManager` now delegates to `context.Spiller`.

### Task 3 — Python core sub-modules (`backend/src/context/*.py`)

| New file / feature | Old location / usage |
| :--- | :--- |
| `context_grounding.py`: `turn_channel_scope`, `get_current_turn_channel` | `agents/environment.py` `ContextVar`; used by `bridge/daemon/bridge.py` worker dispatch |
| `context_grounding.py`: `build_runtime_environment` | `agents/environment.py:build_runtime_environment_context`; used by manager plan + system agent. Runtime paths now load via neutral `src/config_paths` instead of `agents.factory` (cycle removed) |
| `context_grounding.py`: `compose_system_prompt`, `build_memory_grounding` | `agents/environment.py:compose_agent_system_prompt`; used by `Base/base.py` + 7 standalone workers. Persona is now caller-injected (shim supplies it) |
| `context_grounding.py`: `load_active_terminals` | `manager.py:_load_active_terminal_sessions`; used in `ManagerAgent.plan` |
| `context_grounding.py`: `load_core_profile` | `manager.py:_load_core_profile` (VaultManager digest with caps from `config/context.json`; lazy vault import) |
| `context_packer.py`: `build_planner_context` | `manager.py:plan` prompt assembly (L405–447); **new:** trailing-10 slice + current-goal dedup |
| `context_packer.py`: `build_worker_context` | *New composition* — old logic split across `ContextBuilder.build`, `Base.create_context`, Go `buildTaskPrompt`, react history packaging. Returns neutral `WorkerPromptPayload`; dependency blocks sorted |
| `context_packer.py`: `build_summarizer_prompt` | Go `controller/response_synthesis.go:BuildSummarizerPrompt` (canonical); Python mirror for bridge/caller use |
| `context_packer.py`: `format_history_attachments`, `validate_identifiers`, `build_turn_metadata` | `react_engine._format_history_attachments`; `ContextBuilder.validate_identifiers`/metadata merge |
| `context_trimmer.py`: `shorten_context` | `react_engine._build_initial_messages` (6 turns, 1500/600 caps now config-driven) |
| `context_trimmer.py`: `trim_message_window`, `resolve_message_window` | `react_engine._trim_messages_to_window` + inline `max(6, int(...))` window logic in `run()` |
| `context_trimmer.py`: `truncate_tool_output` | Inline 12,000-char truncation in `react_engine._execute_and_record_tools` |
| `context_finder.py`: `find_context`, `find_context_text`, `format_retrieved_facts` | *New* — bridges previously uncalled `MemoryEngine.get_context_snapshot` / episodic `storage.search`; engine injected, never constructed |

### Task 2 — Go core sub-modules (`backend/src/context/*.go`)

| New file / feature | Old location / usage |
| :--- | :--- |
| `context_store.go`: `Service.CreateContext/FindContext/ListContexts/ForkContext/DeleteContext/AppendTurn/SaveCheckpoint/GetCheckpoint/ResolveCheckpoint/PatchContext`, `DeriveTitle` | `orchestrator/host.go` (`GetOrCreateSession`, `AppendMessage`, `GetSessionHistory`, HITL store calls), `session_service.go` (list/fork/delete), `context_preserver.go:deriveSessionTitle`. Persists via consumer-defined `SessionStore` interface + orchestrator adapter (no upward import) |
| `context_compactor.go`: `ParseWorkingState`, `EncodeWorkingState`, `MergeWorkingState` | `context_preserver.go:parse/encode/mergeWorkingState`; used by `session_service.go` state saves. Caps now config-driven; merge no longer aliases existing slices/metadata |
| `context_compactor.go`: `SummarizeContext` | `context_preserver.go:compactHistoryIfNeeded` + `buildCompactedSummary`; used by host turn + session switch. Errors now returned (callers keep swallow-at-boundary behavior); tail slicing is rune-safe |
| `context_compactor.go`: `CapturePostTurnState` | `context_preserver.go:capturePostTurnState`; used by `host.go` post-turn. Fixes the old lost `sess = updated` rebind (updates `*sess` in place) and returns errors |
| `context_compactor.go`: `CompactProfileWithRulePriority`, `IsImperativeProfileLine`, `TruncateLine` | `planner/prompts.go:compactProfileWithRulePriority/isImperativeProfileLine`, `context_preserver.go:truncateLine` (now rune-safe) |
| `context_hydrator.go`: `LoadCoreProfile`, `MemorySearchDirs` | `planner/prompts.go:LoadCoreProfileMarkdown`; used by `planner/manager.go` fallback planning. Caps/markers/search paths from `config/context.json` |
| `context_hydrator.go`: `HydrateHistory`, `FormatSessionSnapshot`, `SlicePlannerWindow` | `context_preserver.go:buildHydratedHistory/formatSessionSnapshot`; used by `host.go`. **New:** `HydrateOptions.Deduplicate` drops the just-appended current prompt (old code duplicated it in history + request) |
| `context_spillover.go`: `Spiller` (`Process`), `SpillPayload`, `GeneratePreview` | `orchestrator/spillover.go:ArtifactSpillover`; used by controller via `OutputSpillover` (structural match kept) |
| `context_packer.go`: `BuildWorkerContext`, `BuildSummarizerPrompt` | `controller/subtask_runner.go:buildTaskPrompt`, `controller/response_synthesis.go:BuildSummarizerPrompt`. Takes primitives only (no planner/scheduler import); dependency blocks sorted (old map iteration was nondeterministic) |

### Task 1 — Shared config loader & contracts

**New in `backend/src/context/`:**
- `context_types.go` / `context_models.py` — shared contracts from the spec
  (`SessionContext`, `WorkingState`, `ContextWindow`, `SpilloverResult`,
  `CompactionConfig`, section configs, `Checkpoint`, `PlannerPromptPayload`,
  `WorkerPromptPayload`) plus the canonical limit constants.
- `context_config.go` / `context_config.py` — loaders for `config/context.json`
  returning safe spec defaults when the file is missing, and applying
  partial-file overrides without clobbering unspecified defaults.

**Old system:** limits were hardcoded constants scattered across
`orchestrator/context_preserver.go`, `orchestrator/spillover.go`,
`orchestrator/planner/prompts.go`, `orchestrator/manager/manager.py`,
`agents/engine/react_engine.py`, `agents/Base/ContextBuilder.py` and
`agents/environment.py` (see `docs/CONTEXT_LAYER_API.md` §2 for the inventory).

**Verification:** `context_config_test.go` + `tests/test_context_config.py`
(missing-file defaults, partial override incl. explicit `false`, malformed JSON).
