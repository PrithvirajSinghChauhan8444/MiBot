package bootstrap

import (
	"time"

	"assistant/src/adapters/web"
	"assistant/src/bridge/supervisor"
)

func simulationEvalSpecs() []registeredEvalSpec {
	return []registeredEvalSpec{
		{
			Command: []string{"go", "run", "./cmd/simulate"},
			Timeout: 120 * time.Second,
			Suite: web.WebEvalSuite{
				ID:           "suite-simulate-harness",
				Name:         "Go Pipeline Simulation Harness",
				ShortName:    "Sim Harness",
				Category:     "simulation",
				TargetHelper: "system",
				Description:  "Runs the deterministic end-to-end gateway/orchestrator/TUI simulation harness across failure, cancellation, silent-tool, and filesystem edge cases.",
				TotalCases:   4,
				PassedCases:  4,
				AvgLatencyMs: 0,
				P95LatencyMs: 0,
				LastRunLabel: "Ready",
				Cases: []web.WebEvalCaseResult{
					simulationCase("case-sim-silent-tool", "suite-simulate-harness", "Silent tool-only worker (zero streamed tokens)", "go run ./cmd/simulate", "Tool-only turns complete, persist fallback response, and log session output"),
					simulationCase("case-sim-all-fail", "suite-simulate-harness", "All subtasks fail (400 INVALID_ARGUMENT)", "go run ./cmd/simulate", "Subtasks fail cleanly, TUI shows error, and session log captures the failure"),
					simulationCase("case-sim-cancel-isolation", "suite-simulate-harness", "Mid-turn cancel + next-turn isolation", "go run ./cmd/simulate", "Cancelled turn keeps partial output isolated from the next clean turn"),
					simulationCase("case-sim-symlink-list", "suite-simulate-harness", "Symlink directory inspection via fs_list", "go run ./cmd/simulate", "fs_list reports LINK->DIR and LINK(BAD) entries without following unsafe targets"),
				},
			},
		},
		{
			Command: []string{"go", "test", "./tests/pipeline/...", "-count=1", "-v"},
			Timeout: 120 * time.Second,
			Suite: web.WebEvalSuite{
				ID:           "suite-simulate-pipeline-go",
				Name:         "Go Complete Pipeline Tests",
				ShortName:    "Go Pipeline",
				Category:     "simulation",
				TargetHelper: "system",
				Description:  "Exercises controller lifecycle, checkpoints, HITL, spillover, gateway logging, TUI event demuxing, and filesystem tool pipelines.",
				TotalCases:   7,
				PassedCases:  7,
				AvgLatencyMs: 0,
				P95LatencyMs: 0,
				LastRunLabel: "Ready",
				Cases: []web.WebEvalCaseResult{
					simulationCase("case-go-pipeline-controller", "suite-simulate-pipeline-go", "Controller lifecycle methods and live DAG snapshot", "go test ./tests/pipeline/... -run TestControllerLifecycleMethodsAndSnapshot", "Live DAG snapshot, interceptor hooks, and orchestration reply match expected values"),
					simulationCase("case-go-pipeline-summarizer", "suite-simulate-pipeline-go", "Summarizer prompt, spillover, and checkpoint resume", "go test ./tests/pipeline/... -run TestControllerBuildSummarizerPromptAndSpilloverAndResume", "Summarizer prompt includes goal/tasks and ResumeDAG spills oversized output to an artifact"),
					simulationCase("case-go-pipeline-interceptor", "suite-simulate-pipeline-go", "Interceptor rejection and string accumulator", "go test ./tests/pipeline/... -run TestControllerInterceptorRejectionAndStringAccumulator", "Policy rejection emits EventTurnError and skips executor; accumulator joins text"),
					simulationCase("case-go-pipeline-host-gateway", "suite-simulate-pipeline-go", "Host gateway logger and spillover end-to-end", "go test ./tests/pipeline/... -run TestHostGatewayLoggerAndSpilloverEndToEnd", "Silent tool session logs final response and spillover writes artifact above threshold"),
					simulationCase("case-go-pipeline-hitl", "suite-simulate-pipeline-go", "HITL decision and checkpoint resume", "go test ./tests/pipeline/... -run TestHostHITLDecisionAndCheckpointResume", "HITL approval resumes turn and persists assistant message to session history"),
					simulationCase("case-go-pipeline-fs", "suite-simulate-pipeline-go", "FS list/read pipeline behavior", "go test ./tests/pipeline/... -run TestFsListAndFsReadPipelineBehavior", "fs_list marks symlinks and fs_read enforces directory/line/byte slicing rules"),
					simulationCase("case-go-pipeline-tui", "suite-simulate-pipeline-go", "TUI event demuxer pipeline states", "go test ./tests/pipeline/... -run TestTUIEventDemuxerPipelineStates", "Subtask failure, partial cancel, and empty cancel produce expected TUI messages"),
				},
			},
		},
		{
			Command: []string{
				supervisor.FindPythonBinary(resolveBackendWorkDir()),
				"-m", "pytest",
				"tests/pipeline/test_react_engine_and_loop_guard_pipeline.py",
				"tests/pipeline/test_google_client_pipeline.py",
				"-q",
			},
			Timeout: 120 * time.Second,
			Suite: web.WebEvalSuite{
				ID:           "suite-simulate-pipeline-python",
				Name:         "Python Worker & Provider Pipeline Tests",
				ShortName:    "Py Pipeline",
				Category:     "simulation",
				TargetHelper: "research",
				Description:  "Covers the Python ReAct worker loop, loop guard, context packaging, HITL/cancel states, and model-provider streaming/fallback paths.",
				TotalCases:   12,
				PassedCases:  12,
				AvgLatencyMs: 0,
				P95LatencyMs: 0,
				LastRunLabel: "Ready",
				Cases: []web.WebEvalCaseResult{
					simulationCase("case-py-pipeline-loop-guard", "suite-simulate-pipeline-python", "Loop guard functions and failure tracker", "pytest tests/pipeline/test_react_engine_and_loop_guard_pipeline.py::test_loop_guard_functions_and_tracker", "Iteration limits, call signatures, failure classification, and repeat/failure warnings behave correctly"),
					simulationCase("case-py-pipeline-context", "suite-simulate-pipeline-python", "Message packaging and window trimming helpers", "pytest tests/pipeline/test_react_engine_and_loop_guard_pipeline.py::test_message_packaging_and_window_trimming_helpers", "Attachments, prior context reference, and trimmed windows preserve roles/content"),
					simulationCase("case-py-pipeline-react-observer", "suite-simulate-pipeline-python", "ReAct observers, transient retry, and snapshots", "pytest tests/pipeline/test_react_engine_and_loop_guard_pipeline.py::test_react_engine_observers_transient_retry_and_snapshots", "Transient 503 retries succeed and local/global observers plus worker snapshots update"),
					simulationCase("case-py-pipeline-tools-hitl", "suite-simulate-pipeline-python", "Tool parsing, execution, HITL, and cancellation", "pytest tests/pipeline/test_react_engine_and_loop_guard_pipeline.py::test_react_engine_tool_parsing_execution_hitl_and_cancel", "Malformed args survive, confirmation-required tools pause, and cancellation returns cancelled"),
					simulationCase("case-py-pipeline-google-init", "suite-simulate-pipeline-python", "Google client auth requirement", "pytest tests/pipeline/test_google_client_pipeline.py::test_google_client_init_requires_api_key", "Missing API key raises AuthenticationError"),
					simulationCase("case-py-pipeline-google-fallback", "suite-simulate-pipeline-python", "Candidate models and recoverable error checks", "pytest tests/pipeline/test_google_client_pipeline.py::test_candidate_models_and_recoverable_and_thinking_error_checks", "Fallback order and retryable/unsupported-thinking error classification match"),
					simulationCase("case-py-pipeline-google-messages", "suite-simulate-pipeline-python", "Google message formatting helpers", "pytest tests/pipeline/test_google_client_pipeline.py::test_message_formatting_helpers", "Roles, function calls/responses, thought signatures, and malformed args format safely"),
					simulationCase("case-py-pipeline-google-async", "suite-simulate-pipeline-python", "Async message formatting without attachments", "pytest tests/pipeline/test_google_client_pipeline.py::test_format_messages_async_without_attachments", "Plain user message formats to one text part"),
					simulationCase("case-py-pipeline-google-config", "suite-simulate-pipeline-python", "Thinking config and enum sanitization", "pytest tests/pipeline/test_google_client_pipeline.py::test_build_thinking_config_and_build_config_sanitizes_enums", "Thinking config toggles and empty enum values are stripped from tool schemas"),
					simulationCase("case-py-pipeline-google-retry-thinking", "suite-simulate-pipeline-python", "Model stream retry without thinking", "pytest tests/pipeline/test_google_client_pipeline.py::test_open_model_stream_retries_without_thinking", "Unsupported thinking config triggers one retry without thinking config"),
					simulationCase("case-py-pipeline-google-stream", "suite-simulate-pipeline-python", "Stream/generate fallback and empty-error paths", "pytest tests/pipeline/test_google_client_pipeline.py::test_stream_chat_and_generate_and_empty_error_paths", "Malformed primary response falls back, streaming emits thought/text/tool/usage, empty errors surface"),
					simulationCase("case-py-pipeline-google-errors", "suite-simulate-pipeline-python", "Handle exception and empty-response formatter", "pytest tests/pipeline/test_google_client_pipeline.py::test_handle_exception_and_empty_response_formatter", "Known provider exceptions map to typed errors and empty responses format clearly"),
				},
			},
		},
		{
			Command: []string{
				supervisor.FindPythonBinary(resolveBackendWorkDir()),
				"-m", "pytest",
				"tests/pipeline/test_memory_pipeline.py",
				"-q",
			},
			Timeout: 120 * time.Second,
			Suite: web.WebEvalSuite{
				ID:           "suite-simulate-memory-pipeline",
				Name:         "Memory Pipeline Simulations",
				ShortName:    "Memory Sim",
				Category:     "simulation",
				TargetHelper: "memory",
				Description:  "Drives the exposed MemoryEngine tool API with the real ONNX embedder: store/search tools, vault tools, grounding context, observers, dedup, semantic supersession, FAISS recovery, deletion isolation, and validation errors.",
				TotalCases:   5,
				PassedCases:  5,
				AvgLatencyMs: 0,
				P95LatencyMs: 0,
				LastRunLabel: "Ready",
				Cases: []web.WebEvalCaseResult{
					simulationCase("case-mem-pipeline-tools", "suite-simulate-memory-pipeline", "Memory tools: store, search, vault, profile grounding, snapshot, delete", "pytest tests/pipeline/test_memory_pipeline.py::test_memory_tool_pipeline_grounds_context_observes_and_logs", "Real embedding tool calls produce observer events, grounding prompt, vault read, context snapshot, and JSONL telemetry"),
					simulationCase("case-mem-pipeline-dedup", "suite-simulate-memory-pipeline", "Exact deduplication and semantic supersession", "pytest tests/pipeline/test_memory_pipeline.py::test_memory_pipeline_exact_dedup_and_semantic_supersession", "Duplicate tool facts merge tags; near-duplicate real-embedding update supersedes old fact and search returns one updated fact"),
					simulationCase("case-mem-pipeline-recovery", "suite-simulate-memory-pipeline", "Recover missing FAISS index from SQLite", "pytest tests/pipeline/test_memory_pipeline.py::test_memory_pipeline_recovers_missing_faiss_index_from_sqlite", "Reopened MemoryEngine rebuilds vectors from SQLite after index loss, restores tool search, and logs rebuild_index"),
					simulationCase("case-mem-pipeline-delete-isolation", "suite-simulate-memory-pipeline", "Delete isolation and category filtering", "pytest tests/pipeline/test_memory_pipeline.py::test_memory_pipeline_delete_isolation_and_category_filtering", "Deleted fact disappears from tool search, other facts remain, and category filter excludes wrong categories"),
					simulationCase("case-mem-pipeline-validation", "suite-simulate-memory-pipeline", "Tool validation errors and observer/telemetry isolation", "pytest tests/pipeline/test_memory_pipeline.py::test_memory_pipeline_tool_validation_errors_and_isolation", "Invalid memory tool arguments return errors without observer mutation events or retrieval telemetry"),
				},
			},
		},
		{
			Command: []string{
				"go", "test", "-count=1", "-v", "-run", "^TestPerf",
				"./src/gateway",
				"./src/orchestrator/session",
				"./src/scheduler/store",
				"./src/signals",
				"./src/connectors/google_connector/gmail",
			},
			Timeout: 120 * time.Second,
			Suite: web.WebEvalSuite{
				ID:           "suite-simulate-system-perf-go",
				Name:         "Go Runtime Load & Capacity Simulations",
				ShortName:    "Go Load",
				Category:     "simulation",
				TargetHelper: "system",
				Description:  "Runs real backend load probes: bounded queue backpressure, lane head-of-line behavior, bulk session fork and query plans, scheduler/signals index plans, and Gmail batch metadata fetch.",
				TotalCases:   5,
				PassedCases:  5,
				AvgLatencyMs: 0,
				P95LatencyMs: 0,
				LastRunLabel: "Ready",
				Cases: []web.WebEvalCaseResult{
					simulationCase("case-perf-queue-bound", "suite-simulate-system-perf-go", "Turn queue rejects overflow and runs parallel lanes", "go test -run '^TestPerfQueue' ./src/gateway", "Backlog capped at 256 autonomous turns, 744 rejected with ErrQueueFull, interactive HOL wait < 100ms, autonomous throughput > 200 turns/s"),
					simulationCase("case-perf-fork-bulk", "suite-simulate-system-perf-go", "Session fork uses one bulk insert and indexed plans", "go test -run '^TestPerfSession' ./src/orchestrator/session", "60-message fork executes 1 bulk INSERT in 1 transaction; list/search/keyset/plan queries use indexes instead of full scans"),
					simulationCase("case-perf-scheduler-signals", "suite-simulate-system-perf-go", "Scheduler and signals list/history plans are indexed", "go test -run '^TestPerf' ./src/scheduler/store ./src/signals", "Unfiltered list and history plans use covering indexes; statement counts stay at 1 per operation"),
					simulationCase("case-perf-gmail-batch", "suite-simulate-system-perf-go", "Gmail list metadata uses batch endpoint", "go test -run '^TestPerfGmail' ./src/connectors/google_connector/gmail", "50-message list completes in 2 HTTP requests total; token cache reused; limit clamped to 50"),
					simulationCase("case-perf-logger-sync", "suite-simulate-system-perf-go", "Session logger batches fsync off hot path", "go test -run '^TestPerfSessionLogger' ./src/gateway", "101 logger events trigger <= 3 fsyncs instead of one per event"),
				},
			},
		},
		{
			Command: []string{
				supervisor.FindPythonBinary(resolveBackendWorkDir()),
				"-m", "pytest", "-q", "-s", "-m", "perf",
				"tests/test_perf_memory_sqlite.py",
				"tests/test_perf_startup.py",
				"tests/test_perf_provider_clients.py",
			},
			Timeout: 120 * time.Second,
			Suite: web.WebEvalSuite{
				ID:           "suite-simulate-runtime-python",
				Name:         "Python Runtime & Memory Simulations",
				ShortName:    "Py Runtime",
				Category:     "simulation",
				TargetHelper: "memory",
				Description:  "Runs local Python runtime probes: persistent memory SQLite connection reuse, normalized exact-fact index, throttled search reconciliation, lazy FAISS cold start, shared provider HTTP clients, and jittered fallback backoff.",
				TotalCases:   6,
				PassedCases:  6,
				AvgLatencyMs: 0,
				P95LatencyMs: 0,
				LastRunLabel: "Ready",
				Cases: []web.WebEvalCaseResult{
					simulationCase("case-perf-memory-connections", "suite-simulate-runtime-python", "Memory repository reuses one SQLite connection", "pytest -m perf tests/test_perf_memory_sqlite.py", "Per-method connection opens = 0; 100 insert loop opens 0 additional connections and stays fast"),
					simulationCase("case-perf-memory-exact-index", "suite-simulate-runtime-python", "Exact fact lookup uses normalized composite index", "pytest -m perf tests/test_perf_memory_sqlite.py", "find_exact plan uses idx_memories_exact_active covering index and predicate is sargable"),
					simulationCase("case-perf-memory-search-reconcile", "suite-simulate-runtime-python", "Warm memory search skips reconciliation COUNT probes", "pytest -m perf tests/test_perf_memory_sqlite.py", "Warm clean index search emits 0 SQL count statements"),
					simulationCase("case-perf-startup-faiss", "suite-simulate-runtime-python", "FAISS import is lazy on cold start", "pytest -m perf tests/test_perf_startup.py", "Import of faiss_index module takes < 50ms without loading native FAISS"),
					simulationCase("case-perf-provider-clients", "suite-simulate-runtime-python", "Anthropic and Ollama reuse shared HTTP clients", "pytest -m perf tests/test_perf_provider_clients.py", "5 accesses resolve to the same AsyncClient instance per provider"),
					simulationCase("case-perf-google-jitter", "suite-simulate-runtime-python", "Google fallback uses jittered exponential backoff", "pytest -m perf tests/test_perf_provider_clients.py", "Backoff delays stay within bounds and produce distinct jittered values"),
				},
			},
		},
	}
}

func simulationCase(caseID, suiteID, name, command, expected string) web.WebEvalCaseResult {
	return web.WebEvalCaseResult{
		ID:               caseID,
		SuiteID:          suiteID,
		Name:             name,
		InputPrompt:      command,
		ExpectedBehavior: expected,
		ActualTrace:      "Pending execution",
		ToolsUsed:        []string{"pipeline_simulation"},
		SafetyCheck:      "Compliant",
		Status:           "passed",
	}
}
