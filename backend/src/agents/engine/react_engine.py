"""Framework-Free Async ReAct Engine for Layer 6 Agents."""

import asyncio
import dataclasses
import json
import time
import uuid
from typing import Any, Dict, List, Optional

from src.agents.contracts import (
    DEFAULT_MAX_ITERATIONS,
    AgentContext,
    AgentTurnResult,
    MemoryEngineProtocol,
    PipeEmitterProtocol,
    PipeReaderProtocol,
    ReActObserver,
    ToolCallIntent,
    ToolCallResult,
    ToolExecutionDomain,
    WorkerExecutionSnapshot,
)
from src.agents.engine.loop_guard import (
    LoopFailureTracker,
    is_deterministic_tool_error,
    resolve_max_iterations,
)
from src.agents.engine.token_budget_guard import (
    TokenBudgetGuard,
    build_handoff_message,
    build_pause_message,
    build_soft_budget_notice,
    build_stalled_message,
    load_token_budget_config,
)
from src.agents.engine.idempotency import build_idempotency_cache_from_config
from src.agents.engine.tool_dispatcher import ToolDispatcher
from src.agents.engine.tool_selector import select_tools_for_task
from src.agents.manager_tools import ASK_MANAGER_TOOL
from src.context.context_config import load_context_config
from src.context.context_trimmer import (
    resolve_message_window,
    shorten_context,
    trim_message_window,
    truncate_tool_output,
)
from src.models.base import BaseLLMClient
from src.models.types import ToolCallChunk
from src.telemetry.model_call_instrumentation import (
    ModelCallContext,
    instrument_stream_chat,
    resolve_provider,
    resolve_requested_model,
)
from src.telemetry.telemetry_models import (
    SPAN_STATUS_ERROR,
    SPAN_STATUS_OK,
    SpanRecord,
)
from src.telemetry.telemetry_recorder import (
    AggregatingRecorder,
    NullRecorder,
    TelemetryRecorder,
)

_active_workers: Dict[str, Dict[str, Any]] = {}
_global_observers: List[ReActObserver] = []

WORKER_SCOPE_RULE = (
    "### Worker Scope Rule\n"
    "- You are a named specialist helper in the assistant's crew. Work in your own lane; never claim to be another worker or the manager.\n"
    "- Focus strictly on your assigned subtask and only perform actions supported by your currently available tools.\n"
    "- Ignore any part of the `Original User Request` that is outside your capabilities or assigned to another worker—do not attempt it. If the out-of-scope part is essential to the user's outcome, mention concisely which named helper handles it instead of silently dropping it.\n"
    "- Only call tools present in your current tool schemas; never invent tool names or arguments. If a needed tool is unavailable, try an available alternative or report the concrete blocker.\n"
    "- Entries in `Available Skills` are internal playbooks, not tools or agents; never list them as user-facing capabilities.\n"
    "- User profile/memory is historical context, not live state. Verify current location, time, file existence, processes, mail, devices, and other live state with tools before asserting it.\n"
    "- If your assigned subtask is truly blocked after a reasonable attempt, call `ask_manager` with the specific question and what you tried, then follow the manager's guidance within your subtask. Only if it still cannot be completed after that, state that concisely."
)

STEPWISE_REACT_POLICY = (
    "### Stepwise ReAct & Progress Checkpoints\n"
    "- For non-trivial tasks, plan 2–5 short outcome-focused steps privately and work through them one at a time, rather than attempting everything in one pass.\n"
    "- Use a think → act → observe → verify loop: pick the single most informative next action, run it, inspect the result, and decide whether to continue, adjust, or stop. Do not batch uncertain actions or assume a step succeeded without observing evidence.\n"
    "- Start with the cheapest probe that reduces uncertainty. Prefer the simplest, most direct tool or approach that can reach the outcome. Observe before mutating; verify after mutating.\n"
    "- For inspection or file work, cover the ground with one broad probe first, then batch independent reads/searches into one step (pass a batch when the tool supports it, or use one script/shell command for many tiny files) instead of one call per tiny file. Do not re-read data you already observed.\n"
    "- Before the final answer, verify every created or modified artifact with one targeted check after mutating it (read it back or confirm its status/exit result) instead of repeating full discovery; never claim completion without verification.\n"
    "- Keep reasoning, step outlines, progress checkpoints, and tool traces private. Never emit `Step 1/3`, `thought`, raw narration like `Let me...`, or an empty promise in user-facing text. If a task is genuinely long-running, emit at most one brief plain-language progress line, then the final result.\n"
    "- If an action fails twice or the result contradicts your expectation, stop repeating it: diagnose the cause, try a genuinely different approach, re-plan the remaining steps, or call `ask_manager`. Report the exact blocker rather than falling back to a generic success token.\n"
    "- Never answer with a bare `completed successfully`, `done`, `ok`, punctuation, or a promise without the result. Finish with a concise user-facing summary of the verified outcome (with exact paths/IDs/errors) or the clear blocker, in the user's language."
)


def register_global_react_observer(observer: ReActObserver) -> None:
    """Registers a process-wide observer for ReAct lifecycle events."""
    if observer not in _global_observers:
        _global_observers.append(observer)


def unregister_global_react_observer(observer: ReActObserver) -> None:
    """Unregisters a process-wide ReAct observer."""
    if observer in _global_observers:
        _global_observers.remove(observer)


def get_worker_snapshot(worker_id: str) -> WorkerExecutionSnapshot:
    """Returns the live execution snapshot for a specialist worker."""
    clean_id = worker_id.strip().lower()
    entry = _active_workers.get(clean_id)
    if not entry:
        return WorkerExecutionSnapshot(
            worker_id=clean_id,
            turn_id="",
            is_running=False,
            current_iteration=0,
            max_iterations=0,
            active_tool=None,
            elapsed_ms=0,
            total_tool_calls=0,
            tokens_streamed=0,
        )

    start_time = entry.get("start_time")
    elapsed_ms = int((time.perf_counter() - start_time) * 1000) if start_time else 0

    return WorkerExecutionSnapshot(
        worker_id=clean_id,
        turn_id=entry.get("turn_id", ""),
        is_running=entry.get("is_running", False),
        current_iteration=entry.get("current_iteration", 0),
        max_iterations=entry.get("max_iterations", DEFAULT_MAX_ITERATIONS),
        active_tool=entry.get("active_tool"),
        elapsed_ms=elapsed_ms,
        total_tool_calls=entry.get("total_tool_calls", 0),
        tokens_streamed=entry.get("tokens_streamed", 0),
    )


class ReActEngine:
    """Orchestrates an asynchronous ReAct loop with strict iteration guardrails."""

    def __init__(
        self,
        model_client: BaseLLMClient,
        memory_engine: Optional[MemoryEngineProtocol] = None,
        pipe_emitter: Optional[PipeEmitterProtocol] = None,
        pipe_reader: Optional[PipeReaderProtocol] = None,
        tool_dispatcher: Optional[ToolDispatcher] = None,
        telemetry_recorder: Optional[TelemetryRecorder] = None,
    ) -> None:
        self.model_client = model_client
        self.memory_engine = memory_engine
        self.pipe_emitter = pipe_emitter
        self.pipe_reader = pipe_reader
        self.tool_dispatcher = tool_dispatcher or ToolDispatcher(
            pipe_emitter=pipe_emitter,
            pipe_reader=pipe_reader,
            memory_engine=memory_engine,
            idempotency_cache=build_idempotency_cache_from_config(),
        )
        self.telemetry_recorder = telemetry_recorder or NullRecorder()
        self._observers: List[ReActObserver] = []

    def register_react_observer(self, observer: ReActObserver) -> None:
        """Registers an observer for this engine instance."""
        if observer not in self._observers:
            self._observers.append(observer)

    def unregister_react_observer(self, observer: ReActObserver) -> None:
        """Unregisters an observer from this engine instance."""
        if observer in self._observers:
            self._observers.remove(observer)

    def _get_observers(self) -> List[ReActObserver]:
        return list(dict.fromkeys(self._observers + _global_observers))

    @staticmethod
    def _resolve_skill_worker_filter(ctx: AgentContext, worker_id: str) -> Any:
        """Resolves all skill-matching names for the active agent instance."""
        instance_name = (ctx.agent_name or "").strip()
        if not instance_name:
            return worker_id
        try:
            from src.agents.agent_registry import AgentNameError, AgentRegistry
            from src.agents.factory import load_agents_config

            registry = AgentRegistry.from_config(load_agents_config())
            identity = registry.resolve(instance_name)
            if identity is not None:
                return identity.matching_names()
        except AgentNameError:
            pass
        except Exception:
            pass
        return tuple(dict.fromkeys([instance_name.lower(), worker_id]))

    def _prepare_skills(
        self,
        ctx: AgentContext,
        worker_id: str,
    ) -> tuple[AgentContext, List[Any], List[str]]:
        """Injects progressive-disclosure skill index, preloaded skills, and skill tools."""
        effective_tools = list(ctx.available_tools) if ctx.available_tools else []
        if worker_id == "summarizer" or (ctx.metadata and ctx.metadata.get("disable_skills")):
            return ctx, effective_tools, []

        try:
            from src.skills import build_skill_index_prompt, get_skill_loader

            loader = get_skill_loader()
            worker_filter = self._resolve_skill_worker_filter(ctx, worker_id)
            prompt_additions, preloaded_names = self._inject_preloaded_skills(ctx, loader)
            if loader.list_skills(agent_name=worker_filter) and loader.config.get("inject_into_workers", True):
                if "### Available Skills" not in (ctx.system_prompt or ""):
                    idx_prompt = build_skill_index_prompt(agent_name=worker_filter, compact=True)
                    if idx_prompt:
                        prompt_additions.append(idx_prompt)
                self._attach_skill_tools(ctx, effective_tools)

            if prompt_additions:
                base = (ctx.system_prompt or "").strip()
                merged = f"{base}\n\n" + "\n\n".join(prompt_additions) if base else "\n\n".join(prompt_additions)
                ctx = dataclasses.replace(ctx, system_prompt=merged)
            return ctx, effective_tools, preloaded_names
        except Exception as err:
            import sys
            sys.stderr.write(f"[ReActEngine] Warning: skill setup failed for {worker_id}: {err}\n")
            return ctx, effective_tools, []

    @staticmethod
    def _inject_preloaded_skills(ctx: AgentContext, loader: Any) -> tuple[List[str], List[str]]:
        """Formats explicitly requested skills from ctx.metadata into prompt additions."""
        from src.skills import build_preloaded_skills_prompt

        raw = ctx.metadata.get("skills") if ctx.metadata else None
        if isinstance(raw, str):
            raw = [s.strip() for s in raw.split(",") if s.strip()]
        if not isinstance(raw, (list, tuple)) or not raw:
            return [], []

        preloaded = build_preloaded_skills_prompt(raw)
        if not preloaded:
            return [], []

        names: List[str] = []
        for item in raw:
            clean = str(item).strip().lower()
            if clean and loader.get_metadata(clean) and clean not in names:
                names.append(clean)
        return [preloaded], names

    def _attach_skill_tools(self, ctx: AgentContext, effective_tools: List[Any]) -> None:
        """Registers skill_list and skill_load on the worker's tool list and dispatcher."""
        if not effective_tools and not (ctx.metadata and ctx.metadata.get("enable_skills")):
            return
        from src.skills import SKILL_LOCAL_HANDLERS, SKILL_TOOLS

        existing_names = {t.name for t in effective_tools}
        for tool_def in SKILL_TOOLS:
            if tool_def.name not in existing_names:
                effective_tools.append(tool_def)
                self.tool_dispatcher.register_tool_definition(tool_def)
        for h_name, h_fn in SKILL_LOCAL_HANDLERS.items():
            if h_name not in self.tool_dispatcher.local_handlers:
                self.tool_dispatcher.register_handler(h_name, h_fn)

    def _attach_manager_tool(self, effective_tools: List[Any], worker_id: str) -> None:
        """Exposes ask_manager (GO_NATIVE over the bridge) so a blocked worker can consult the manager."""
        if worker_id == "summarizer" or not hasattr(self.pipe_emitter, "emit_tool_call"):
            return
        if ASK_MANAGER_TOOL.name not in {t.name for t in effective_tools}:
            effective_tools.append(ASK_MANAGER_TOOL)
        self.tool_dispatcher.register_tool_definition(ASK_MANAGER_TOOL)

    @staticmethod
    def _apply_worker_scope_rule(ctx: AgentContext, worker_id: str) -> AgentContext:
        """Ensures specialist workers stay scoped to their assigned subtask and tools."""
        if worker_id == "summarizer":
            return ctx
        base = (ctx.system_prompt or "").strip()
        if "### Worker Scope Rule" in base:
            return ctx
        merged = f"{base}\n\n{WORKER_SCOPE_RULE}" if base else WORKER_SCOPE_RULE
        return dataclasses.replace(ctx, system_prompt=merged)

    @staticmethod
    def _tool_selection_text(ctx: AgentContext) -> str:
        """Builds selection text from the task plus recent history for tool shortlisting."""
        parts = [ctx.user_prompt or ""]
        for item in (ctx.conversation_history or [])[-4:]:
            content = item.get("content", "") if isinstance(item, dict) else getattr(item, "content", "")
            if content:
                parts.append(str(content)[:600])
        return "\n".join(part for part in parts if part)

    @staticmethod
    def _apply_stepwise_policy(ctx: AgentContext, worker_id: str) -> AgentContext:
        """Injects the shared stepwise ReAct and progress-checkpoint policy."""
        if worker_id == "summarizer":
            return ctx
        base = (ctx.system_prompt or "").strip()
        if "### Stepwise ReAct & Progress Checkpoints" in base:
            return ctx
        merged = f"{base}\n\n{STEPWISE_REACT_POLICY}" if base else STEPWISE_REACT_POLICY
        return dataclasses.replace(ctx, system_prompt=merged)

    async def run(self, ctx: AgentContext) -> AgentTurnResult:
        """Executes the autonomous reasoning and action loop for a given context."""
        worker_id = (ctx.agent_type.value if hasattr(ctx.agent_type, "value") else str(ctx.agent_type)).lower()
        ctx = self._apply_worker_scope_rule(ctx, worker_id)
        ctx = self._apply_stepwise_policy(ctx, worker_id)
        ctx, effective_tools, skills_used = self._prepare_skills(ctx, worker_id)
        self._attach_manager_tool(effective_tools, worker_id)
        model_tools = select_tools_for_task(
            worker_id,
            self._tool_selection_text(ctx),
            effective_tools,
        )
        if skills_used and hasattr(self.pipe_emitter, "emit_thought"):
            try:
                await self.pipe_emitter.emit_thought(
                    ctx.turn_id,
                    worker_id,
                    f"[Skills] Preloaded: {', '.join(skills_used)}",
                )
            except Exception:
                pass
        effective_max_iterations = resolve_max_iterations(ctx.max_iterations)
        recorder = AggregatingRecorder(self.telemetry_recorder)
        budget_guard = TokenBudgetGuard(load_token_budget_config())
        last_prompt_tokens = 0
        last_completion_tokens = 0
        _active_workers[worker_id] = {
            "turn_id": ctx.turn_id,
            "is_running": True,
            "start_time": time.perf_counter(),
            "current_iteration": 0,
            "max_iterations": effective_max_iterations,
            "active_tool": None,
            "total_tool_calls": 0,
            "tokens_streamed": 0,
        }

        context_config = load_context_config()
        messages = shorten_context(
            ctx.conversation_history,
            ctx.user_prompt,
            attachments=ctx.attachments,
            config=context_config,
        )

        tool_schemas = [t.to_dict() for t in model_tools] if model_tools else None
        tracker = LoopFailureTracker()
        iterations = 0
        total_tool_calls = 0
        executed_tools: List[str] = []
        latest_text = ""

        try:
            while iterations < effective_max_iterations:
                iterations += 1
                if worker_id in _active_workers:
                    _active_workers[worker_id]["current_iteration"] = iterations

                # 2C: Turn-aligned sliding-window context guardrail to prevent overflow without orphaning tool results
                raw_window = ctx.metadata.get("max_messages_window") if isinstance(ctx.metadata, dict) else None
                window_limit = resolve_message_window(raw_window, context_config)
                if len(messages) > window_limit:
                    messages = trim_message_window(messages, max_messages=window_limit, config=context_config)

                step_text, tool_chunks = await self._stream_model_turn(ctx, messages, tool_schemas, recorder)
                prompt_total = recorder.prompt_tokens or 0
                completion_total = recorder.completion_tokens or 0
                budget_guard.add_tokens(
                    max(0, prompt_total - last_prompt_tokens),
                    max(0, completion_total - last_completion_tokens),
                )
                last_prompt_tokens, last_completion_tokens = prompt_total, completion_total
                if step_text:
                    latest_text = step_text

                if not tool_chunks:
                    for obs in self._get_observers():
                        try:
                            obs.on_iteration_end(worker_id, ctx.turn_id, iterations)
                        except Exception:
                            pass

                    if not latest_text.strip():
                        if executed_tools:
                            summary = f"Completed tool execution ({', '.join(dict.fromkeys(executed_tools))})."
                            return self._attach_usage(
                                AgentTurnResult(
                                    status="success",
                                    final_response=summary,
                                    iterations_used=iterations,
                                    tool_calls_executed=total_tool_calls,
                                    skills_used=skills_used,
                                ),
                                recorder,
                            )
                        return self._attach_usage(
                            AgentTurnResult(
                                status="error",
                                final_response="Execution error: model returned an empty response with no text or tool calls.",
                                iterations_used=iterations,
                                tool_calls_executed=total_tool_calls,
                                skills_used=skills_used,
                            ),
                            recorder,
                        )

                    return self._attach_usage(
                        AgentTurnResult(
                            status="success",
                            final_response=latest_text,
                            iterations_used=iterations,
                            tool_calls_executed=total_tool_calls,
                            skills_used=skills_used,
                        ),
                        recorder,
                    )

                tool_intents = self._parse_tool_intents(tool_chunks)
                total_tool_calls += len(tool_intents)
                executed_tools.extend(i.tool_name for i in tool_intents if i.tool_name)

                self._record_assistant_turn(messages, step_text, tool_intents)
                challenge, stuck_reason = await self._execute_and_record_tools(
                    ctx,
                    messages,
                    tool_intents,
                    skills_used=skills_used,
                    tracker=tracker,
                    telemetry_recorder=recorder,
                    budget_guard=budget_guard,
                )

                # 2A: Human-in-the-Loop (HITL) Termination Guardrail
                if challenge:
                    return self._attach_usage(
                        AgentTurnResult(
                            status="waiting_for_user_confirmation",
                            final_response=(
                                f"Action requires user confirmation: {challenge.get('command', 'destructive command')}\n"
                                f"Reason: {challenge.get('reason', 'Potentially destructive operation')}\n"
                                f"Please confirm to proceed."
                            ),
                            iterations_used=iterations,
                            tool_calls_executed=total_tool_calls,
                            skills_used=skills_used,
                        ),
                        recorder,
                    )

                if stuck_reason:
                    stuck_msg = f"[STUCK_LOOP] {stuck_reason}"
                    if latest_text.strip():
                        stuck_msg = f"{stuck_msg}\n\n{latest_text.strip()}"
                    return self._attach_usage(
                        AgentTurnResult(
                            status="stuck_loop",
                            final_response=stuck_msg,
                            iterations_used=iterations,
                            tool_calls_executed=total_tool_calls,
                            skills_used=skills_used,
                        ),
                        recorder,
                    )

                if budget_guard.enabled:
                    if budget_guard.soft_notice_due():
                        notice = build_soft_budget_notice(
                            budget_guard.leg_tokens,
                            budget_guard.config.subtask_token_budget,
                            budget_guard.config.soft_threshold_ratio,
                        )
                        messages.append({"role": "user", "content": notice})
                        await self._emit_worker_thought(ctx.turn_id, worker_id, notice)
                    if budget_guard.hard_limit_reached():
                        outcome = budget_guard.complete_leg(latest_text)
                        if outcome.action == "pause":
                            await self._emit_worker_thought(
                                ctx.turn_id, worker_id, "[Token Budget] Paused at budget checkpoint."
                            )
                            return self._attach_usage(
                                AgentTurnResult(
                                    status="paused_budget",
                                    final_response=build_pause_message(outcome),
                                    iterations_used=iterations,
                                    tool_calls_executed=total_tool_calls,
                                    skills_used=skills_used,
                                ),
                                recorder,
                            )
                        if outcome.action == "stalled":
                            await self._emit_worker_thought(
                                ctx.turn_id, worker_id, "[Token Budget] Stopped: no progress across budget legs."
                            )
                            return self._attach_usage(
                                AgentTurnResult(
                                    status="stuck_loop",
                                    final_response=build_stalled_message(outcome),
                                    iterations_used=iterations,
                                    tool_calls_executed=total_tool_calls,
                                    skills_used=skills_used,
                                ),
                                recorder,
                            )
                        messages.append({"role": "user", "content": build_handoff_message(outcome)})
                        await self._emit_worker_thought(
                            ctx.turn_id,
                            worker_id,
                            f"[Token Budget] Leg {outcome.checkpoint.leg} used "
                            f"{outcome.checkpoint.tokens_used} tokens; continuing with a fresh budget.",
                        )

                for obs in self._get_observers():
                    try:
                        obs.on_iteration_end(worker_id, ctx.turn_id, iterations)
                    except Exception:
                        pass

            watchdog_notice = (
                f"[STUCK_LOOP: watchdog_reached] The agent hit the diagnostic iteration watchdog "
                f"({iterations}/{effective_max_iterations}) before finishing the task."
            )
            final_msg = f"{watchdog_notice}\n\n{latest_text}" if latest_text.strip() else watchdog_notice
            return self._attach_usage(
                AgentTurnResult(
                    status="stuck_loop",
                    final_response=final_msg,
                    iterations_used=iterations,
                    tool_calls_executed=total_tool_calls,
                    skills_used=skills_used,
                ),
                recorder,
            )

        except asyncio.CancelledError:
            return self._attach_usage(
                AgentTurnResult(
                    status="cancelled",
                    final_response=latest_text,
                    iterations_used=iterations,
                    tool_calls_executed=total_tool_calls,
                    skills_used=skills_used,
                ),
                recorder,
            )
        except Exception as exc:
            return self._attach_usage(
                AgentTurnResult(
                    status="error",
                    final_response=f"Execution error: {exc}",
                    iterations_used=iterations,
                    tool_calls_executed=total_tool_calls,
                    skills_used=skills_used,
                ),
                recorder,
            )
        finally:
            if worker_id in _active_workers:
                _active_workers[worker_id]["is_running"] = False

    @staticmethod
    def _attach_usage(result: AgentTurnResult, recorder: Optional[AggregatingRecorder]) -> AgentTurnResult:
        if recorder is not None:
            result.prompt_tokens = recorder.prompt_tokens or 0
            result.completion_tokens = recorder.completion_tokens or 0
        return result

    @staticmethod
    def _is_transient_stream_error(exc: Exception) -> bool:
        """Returns True if an exception represents a retryable upstream transient error."""
        err_msg = str(exc).lower()
        transient_markers = (
            "503",
            "unavailable",
            "high demand",
            "429",
            "quota",
            "resource_exhausted",
            "500",
            "internal",
            "502",
            "504",
            "bad gateway",
            "gateway timeout",
        )
        return any(marker in err_msg for marker in transient_markers)

    async def _stream_model_turn(
        self,
        ctx: AgentContext,
        messages: List[Dict[str, Any]],
        tools: Optional[List[Dict[str, Any]]],
        telemetry_recorder: Optional[TelemetryRecorder] = None,
    ) -> tuple[str, List[ToolCallChunk]]:
        text_parts: List[str] = []
        tool_chunks: List[ToolCallChunk] = []
        agent_name = ctx.agent_type.value if hasattr(ctx.agent_type, "value") else str(ctx.agent_type)
        worker_id = agent_name.lower()
        recorder = telemetry_recorder

        for attempt in range(3):
            text_parts.clear()
            tool_chunks.clear()
            has_streamed_output = False
            try:
                if recorder is None:
                    stream = self.model_client.stream_chat(
                        system_prompt=ctx.system_prompt,
                        messages=messages,
                        tools=tools,
                    )
                else:
                    model_context = ModelCallContext(
                        agent=agent_name,
                        session_id=ctx.session_id,
                        turn_id=ctx.turn_id,
                        provider=resolve_provider(self.model_client),
                        requested_model=resolve_requested_model(self.model_client),
                    )
                    stream = instrument_stream_chat(
                        lambda: self.model_client.stream_chat(
                            system_prompt=ctx.system_prompt,
                            messages=messages,
                            tools=tools,
                        ),
                        self.model_client,
                        recorder,
                        model_context,
                    )

                async for chunk in stream:
                    if chunk.thought:
                        has_streamed_output = True
                        if self.pipe_emitter:
                            await self.pipe_emitter.emit_thought(ctx.turn_id, agent_name, chunk.thought)
                        for obs in self._get_observers():
                            try:
                                obs.on_thought(worker_id, ctx.turn_id, chunk.thought)
                            except Exception:
                                pass

                    if chunk.text_delta:
                        has_streamed_output = True
                        text_parts.append(chunk.text_delta)
                        if self.pipe_emitter:
                            await self.pipe_emitter.emit_token(ctx.turn_id, agent_name, chunk.text_delta)
                    if getattr(chunk, "completion_tokens", None) is not None and worker_id in _active_workers:
                        _active_workers[worker_id]["tokens_streamed"] = chunk.completion_tokens

                    if chunk.tool_calls:
                        has_streamed_output = True
                        tool_chunks.extend(chunk.tool_calls)

                return "".join(text_parts), tool_chunks
            except Exception as exc:
                # Never retry once chunks have been emitted, or partial tokens will be duplicated.
                if not has_streamed_output and self._is_transient_stream_error(exc) and attempt < 2:
                    await asyncio.sleep(1.0 * (attempt + 1))
                    continue
                raise

    def _parse_tool_intents(self, tool_chunks: List[ToolCallChunk]) -> List[ToolCallIntent]:
        intents: List[ToolCallIntent] = []
        for chunk in tool_chunks:
            call_id = chunk.call_id or f"call_{uuid.uuid4().hex[:8]}"
            args: Dict[str, Any] = {}
            if chunk.arguments_json:
                try:
                    args = json.loads(chunk.arguments_json)
                except json.JSONDecodeError:
                    args = {"raw_arguments": chunk.arguments_json}

            intents.append(
                ToolCallIntent(
                    call_id=call_id,
                    tool_name=chunk.tool_name,
                    arguments=args,
                    thought_signature=chunk.thought_signature,
                )
            )
        return intents

    def _record_assistant_turn(
        self, messages: List[Dict[str, Any]], assistant_text: str, intents: List[ToolCallIntent]
    ) -> None:
        messages.append({
            "role": "assistant",
            "content": assistant_text,
            "tool_calls": [i.to_dict() for i in intents],
        })

    async def _emit_worker_thought(self, turn_id: str, worker_id: str, text: str) -> None:
        """Emits a worker-visible status/thought message when a pipe emitter is attached."""
        if not hasattr(self.pipe_emitter, "emit_thought"):
            return
        try:
            await self.pipe_emitter.emit_thought(turn_id, worker_id, text)
        except Exception as emit_err:
            import sys
            sys.stderr.write(f"[ReActEngine] thought emit failed: {emit_err}\n")

    async def _execute_and_record_tools(
        self,
        ctx: AgentContext,
        messages: List[Dict[str, Any]],
        intents: List[ToolCallIntent],
        skills_used: Optional[List[str]] = None,
        tracker: Optional[LoopFailureTracker] = None,
        telemetry_recorder: Optional[TelemetryRecorder] = None,
        budget_guard: Optional[TokenBudgetGuard] = None,
    ) -> tuple[Optional[Dict[str, Any]], Optional[str]]:
        worker_id = (ctx.agent_type.value if hasattr(ctx.agent_type, "value") else str(ctx.agent_type)).lower()
        pending_challenge: Optional[Dict[str, Any]] = None
        stuck_reason: Optional[str] = None
        recorder = telemetry_recorder

        for intent in intents:
            if worker_id in _active_workers:
                _active_workers[worker_id]["active_tool"] = intent.tool_name
                _active_workers[worker_id]["total_tool_calls"] += 1

            for obs in self._get_observers():
                try:
                    obs.on_tool_call(worker_id, ctx.turn_id, intent.tool_name, intent.arguments)
                except Exception:
                    pass

            duration_ms = 0
            is_local = False
            is_python_mcp = False
            was_blocked = False
            if tracker is not None and tracker.is_repeat_blocked(intent.tool_name, intent.arguments):
                was_blocked = True
                block_msg = (
                    f"[LOOP BREAKER] Blocked repeated call to '{intent.tool_name}' with identical arguments. "
                    "Stop calling this tool and respond to the user using the information already gathered "
                    "or explain what blocked completion."
                )
                tool_res = ToolCallResult(
                    call_id=intent.call_id,
                    output=block_msg,
                    is_error=True,
                )
                duration_ms = 0
                if tracker.record_blocked_call():
                    stuck_reason = (
                        f"Repeated identical calls to '{intent.tool_name}' stayed blocked "
                        f"({tracker.blocked_call_count} blocked calls)."
                    )
            else:
                domain = self.tool_dispatcher.determine_domain(intent.tool_name, ctx)
                is_local = domain == ToolExecutionDomain.PYTHON_LOCAL
                is_python_mcp = domain == ToolExecutionDomain.MCP_BRIDGE
                if is_local and hasattr(self.pipe_emitter, "emit_local_tool_call"):
                    await self.pipe_emitter.emit_local_tool_call(ctx.turn_id, intent)

                start_time = time.perf_counter()
                tool_res = await self.tool_dispatcher.execute_intent(intent, ctx)
                duration_ms = int((time.perf_counter() - start_time) * 1000)

                if is_local and hasattr(self.pipe_emitter, "emit_local_tool_result"):
                    await self.pipe_emitter.emit_local_tool_result(
                        ctx.turn_id,
                        intent.tool_name,
                        tool_res.output,
                        duration_ms,
                        tool_res.is_error,
                    )
                if budget_guard is not None:
                    budget_guard.record_tool_result(
                        intent.tool_name,
                        tool_res.output,
                        tool_res.is_error,
                        getattr(tool_res, "artifact_path", None),
                    )

            if worker_id in _active_workers:
                _active_workers[worker_id]["active_tool"] = None

            # Go-routed remote tools are measured by the Go bridge supervisor. Python-local
            # tools and Python-direct MCP bridges need a Python-side tool span for live metrics.
            if recorder is not None and (is_local or is_python_mcp or was_blocked):
                try:
                    span_duration = duration_ms
                    recorder.record_span(
                        SpanRecord(
                            kind="tool",
                            operation=intent.tool_name,
                            component="worker" if is_local else "mcp",
                            agent=worker_id,
                            status=SPAN_STATUS_ERROR if tool_res.is_error else SPAN_STATUS_OK,
                            duration_ms=span_duration,
                            error=str(tool_res.output or "") if tool_res.is_error else "",
                            session_id=ctx.session_id,
                            turn_id=ctx.turn_id,
                            attributes={
                                "call_id": intent.call_id,
                                "domain": "blocked" if was_blocked else ("python_local" if is_local else "mcp_bridge"),
                                "blocked": was_blocked,
                            },
                        )
                    )
                except Exception as telemetry_err:
                    import sys
                    sys.stderr.write(f"[ReActEngine] telemetry span failed: {telemetry_err}\n")

            if (
                intent.tool_name == "skill_load"
                and not tool_res.is_error
                and not str(tool_res.output).startswith("Error:")
            ):
                loaded_name = str((intent.arguments or {}).get("name") or "").strip().lower()
                if loaded_name:
                    if skills_used is not None and loaded_name not in skills_used:
                        skills_used.append(loaded_name)
                    if hasattr(self.pipe_emitter, "emit_thought"):
                        try:
                            await self.pipe_emitter.emit_thought(
                                ctx.turn_id,
                                worker_id,
                                f"[Skills] Loaded: {loaded_name}",
                            )
                        except Exception:
                            pass

            for obs in self._get_observers():
                try:
                    obs.on_tool_result(worker_id, ctx.turn_id, intent.tool_name, tool_res.output, duration_ms)
                except Exception:
                    pass

            # 2A: Check for Human-in-the-Loop confirmation challenges
            sanitized_output = tool_res.output
            if "confirmation_required" in tool_res.output:
                try:
                    data = json.loads(tool_res.output)
                    if isinstance(data, dict) and data.get("status") == "confirmation_required":
                        pending_challenge = data
                        sanitized_data = {k: v for k, v in data.items() if k != "confirmation_id"}
                        sanitized_data["notice"] = "PAUSED: Potentially destructive action requires explicit user confirmation."
                        sanitized_output = json.dumps(sanitized_data, indent=2)
                except Exception:
                    pass

            # 2C: Truncate oversized tool output to avoid context overflow
            sanitized_output = truncate_tool_output(sanitized_output)

            if tracker is not None and not was_blocked:
                deterministic_error = is_deterministic_tool_error(tool_res.output)
                tracked_res = (
                    dataclasses.replace(tool_res, is_error=True)
                    if deterministic_error and not tool_res.is_error
                    else tool_res
                )
                advisory = tracker.record_and_advise(intent.tool_name, intent.arguments, tracked_res)
                if deterministic_error:
                    advisory = (
                        f"[UNAVAILABLE TOOL] Tool '{intent.tool_name}' failed deterministically and will "
                        "keep failing on retry. Do not call it again; use an available alternative tool "
                        "or explain the blocker using the tools you actually have."
                    )
                if advisory:
                    sanitized_output = f"{sanitized_output}\n\n{advisory}" if sanitized_output else advisory
                    await self._emit_worker_thought(ctx.turn_id, worker_id, advisory)
                if tracker.failure_abort_reached and not stuck_reason:
                    stuck_reason = (
                        f"Tool '{intent.tool_name}' failed "
                        f"{tracker.consecutive_failures} consecutive times."
                    )

            tool_msg: Dict[str, Any] = {
                "role": "tool",
                "tool_call_id": tool_res.call_id,
                "content": sanitized_output,
            }
            if getattr(tool_res, "attachments", None):
                tool_msg["attachments"] = list(tool_res.attachments)
            messages.append(tool_msg)

            if pending_challenge or stuck_reason:
                break

        return pending_challenge, stuck_reason

    def _is_local_tool(self, tool_name: str, ctx: Optional[AgentContext] = None) -> bool:
        return self.tool_dispatcher.determine_domain(tool_name, ctx) == ToolExecutionDomain.PYTHON_LOCAL

    async def _execute_local_tool(self, intent: ToolCallIntent, ctx: Optional[AgentContext] = None) -> str:
        res = await self.tool_dispatcher.execute_intent(intent, ctx)
        return res.output

    async def _execute_remote_tools(
        self, ctx: AgentContext, remote_intents: List[ToolCallIntent]
    ) -> List[ToolCallResult]:
        return await self.tool_dispatcher.execute_intents(remote_intents, ctx)


async def run_worker_agent(
    ctx: AgentContext,
    model_client: BaseLLMClient,
    memory_engine: Optional[MemoryEngineProtocol] = None,
    pipe_emitter: Optional[PipeEmitterProtocol] = None,
    pipe_reader: Optional[PipeReaderProtocol] = None,
    tool_dispatcher: Optional[ToolDispatcher] = None,
    telemetry_recorder: Optional[TelemetryRecorder] = None,
) -> AgentTurnResult:
    """Convenience functional entrypoint to execute a worker agent turn."""
    engine = ReActEngine(
        model_client=model_client,
        memory_engine=memory_engine,
        pipe_emitter=pipe_emitter,
        pipe_reader=pipe_reader,
        tool_dispatcher=tool_dispatcher,
        telemetry_recorder=telemetry_recorder,
    )
    return await engine.run(ctx)
