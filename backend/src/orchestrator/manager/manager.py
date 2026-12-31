"""Layer 2 Orchestrator - Manager Agent (Cognitive Planner).

The Manager Agent is the solitary agent residing in Layer 2 (Orchestrator).
It possesses NO leaf tools (no shell execution, no filesystem manipulation, no browser actions).
Its sole purpose is cognitive reasoning, goal decomposition, and constructing an actionable
TaskPlan Directed Acyclic Graph (DAG) for downstream specialist workers.
"""

from __future__ import annotations

import asyncio
import json
import os
import re
import sys
import uuid
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional

# Ensure backend root is on sys.path for direct module execution
_BACKEND_ROOT = Path(__file__).resolve().parent.parent.parent.parent
_PROJECT_ROOT = _BACKEND_ROOT.parent if (_BACKEND_ROOT.parent / "config").is_dir() else _BACKEND_ROOT
if str(_BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(_BACKEND_ROOT))

# Load environment variables if available
try:
    from dotenv import load_dotenv

    if (_PROJECT_ROOT / ".env").is_file():
        load_dotenv(_PROJECT_ROOT / ".env")
    elif (_PROJECT_ROOT / "config" / ".env").is_file():
        load_dotenv(_PROJECT_ROOT / "config" / ".env")
except ImportError:
    pass

from src.agents.agent_registry import (
    AgentIdentity,
    AgentNameError,
    AgentRegistry,
    normalize_agent_name,
)
from src.models.factory import ModelFactory

DEFAULT_WORKER_SPECS = [
    {
        "name": "system",
        "description": "Local Linux OS operations: file reading/writing/deletion, shell execution, process monitoring, and git version control.",
        "routing_rules": [
            "Assign when inspecting local files, directory trees, terminal scripts, or git repositories."
        ],
    },
    {
        "name": "browser",
        "description": "Interactive web browser automation: navigating URLs, clicking elements, reading dynamic web pages, and taking screenshots via Playwright.",
        "routing_rules": [
            "Assign when a task requires rendering modern JavaScript websites, logging into web dashboards, or visual UI verification."
        ],
    },
    {
        "name": "research",
        "description": "Deep research, web searching, summarizing articles/papers, fact-checking, and long-term memory retrieval.",
        "routing_rules": [
            "Assign when looking up public facts, searching the web, or synthesizing multiple information sources."
        ],
    },
    {
        "name": "productivity",
        "description": "Personal communication, cloud storage, scheduling, alarms/routines, and coursework: Gmail (reading, drafting/sending with attachments, downloading attachments), Google Drive (listing, uploading, downloading, folders), Google Calendar, Google Tasks, Google Classroom, and persistent alarms, schedules, smart routines, and desktop notifications.",
        "routing_rules": [
            "Assign for all email (Gmail) inquiries, attachments, Google Drive file uploads/downloads/management, calendar events, tasks, and Google Classroom coursework, materials, or submissions.",
            "Assign when creating, listing, updating, snoozing, dismissing, or deleting alarms, reminders, recurring schedules, or smart routines (morning briefing, assignment radar, inbox digest, break coach).",
        ],
    },
    {
        "name": "memory",
        "description": "Personal memory curation and recall: managing core user identity, preferences, rules, and searching/storing long-term episodic facts.",
        "routing_rules": [
            "Assign when the user asks to recall personal preferences, update user rules/profile, remember specific facts, or delete outdated memories."
        ],
    },
    {
        "name": "curiosity",
        "description": "Read-only system discovery, directory & app auditing, keybinding parsing (Hyprland/DMS/Zsh/Kitty), personality/expectations calibration, and tailored PC workflow suggestions persisted into the Memory Vault.",
        "routing_rules": [
            "Assign when the user triggers curiosity mode, audit mode, system onboarding, or asks the assistant to learn their PC, directories, apps, hardware, keybindings, personality, or expectations.",
            "Assign when the user asks for tailored automation suggestions based on their installed setup."
        ],
    },
    {
        "name": "config",
        "description": "Assistant self-configuration and control plane: inspecting and enabling/disabling specialist agents, changing agent LLM models/parameters, toggling registered tools, and inspecting or updating safe runtime settings in config/system.json.",
        "routing_rules": [
            "Assign when the user asks to enable/disable an agent or worker, list agents or models, change an agent's model/temperature, toggle a tool on/off, or inspect/change assistant runtime configuration.",
        ],
    },
    {
        "name": "github",
        "description": "GitHub account management, repository exploration, branch & commit inspection, file/directory content retrieval, recent activity tracking, and remote code search.",
        "routing_rules": [
            "Assign when the user asks about GitHub profiles, repositories, branches, commits, recent GitHub activity, reading files/directories in a GitHub repo, or searching code on GitHub.",
        ],
    },
    {
        "name": "computer_use",
        "description": "Native Linux desktop control through the agent-desktop MCP server plus Android/iOS phone control through the mobile-mcp MCP server, including automatic Android wireless-debugging mDNS discovery, pairing, and connection: inspects accessibility trees and screenshots, clicks/taps/types/scrolls/swipes in desktop and mobile apps, launches apps, and falls back to local Hyprland window/pointer/keyboard tools.",
        "routing_rules": [
            "Assign when the user asks to control or inspect the native desktop screen, click/type/scroll in a GUI app, launch an app, or operate an application through its accessibility interface.",
            "Assign when the user asks to operate a phone, Android or iOS device, simulator, or emulator: pair or connect over wireless debugging, list/tap/type/swipe in mobile apps, launch mobile apps, open URLs, or inspect mobile screens/logs/crashes.",
            "Prefer Browser Agent for browser-only web automation unless native screen or mobile device control is explicitly required.",
        ],
    },
    {
        "name": "telegram_personal",
        "description": "Personal Telegram account specialist (separate from the Telegram bot gateway used to chat with Me2) backed by the telegram-mcp server: lists accounts, chats, folders, and contacts, searches chat history and global messages, reads unread chats, pinned messages, message context, and saved drafts, transcribes voice notes, saves reply drafts for manual review, and supports optional user-enabled sending and mark-as-read permissions.",
        "routing_rules": [
            "Assign when the user asks about their personal Telegram account (not the Telegram bot gateway): unread chats, chat/group/channel history, searching Telegram messages, pinned posts, contacts, folders, voice-note transcription, drafting or sending Telegram replies, or marking Telegram chats/messages as read.",
            "Telegram replies are draft-first by default: save drafts for user review unless the user explicitly asks to send and sending is enabled in Connections → Telegram Personal Account → Configure. Never claim a message was sent or mark a chat read unless the corresponding tool is enabled and called.",
        ],
    },
]


class ManagerAgent:
    """Sole cognitive planning agent of Layer 2 Orchestrator.

    Decomposes user prompts into DAG subtasks assigned strictly to known specialist workers.
    """

    def __init__(
        self,
        config_path: str = "config/agents.json",
        prompt_path: str = "src/orchestrator/planner/manager_prompt.md",
        model_override: Optional[str] = None,
        temperature_override: Optional[float] = None,
    ) -> None:
        self.config_path = config_path
        self.prompt_path = prompt_path

        # Load user configuration and auto-discover enabled specialist workers
        self.all_agents_config = self._load_all_agents_config()
        self.agent_config = self.all_agents_config.get("manager", {})
        self.registry = AgentRegistry.from_config(
            self.all_agents_config,
            agents_dir=_BACKEND_ROOT / "src" / "agents",
        )
        self.manager_identity: Optional[AgentIdentity] = self.registry.manager()
        self.workers = self._discover_and_filter_workers()

        self.model_id = model_override or self.agent_config.get("model", "google:gemini-3.5-flash-lite")
        self.temperature = (
            temperature_override
            if temperature_override is not None
            else float(self.agent_config.get("temperature", 0.1))
        )

        self._system_prompt = self._build_system_prompt()

    def _load_all_agents_config(self) -> Dict[str, Any]:
        """Loads complete agents.json configuration."""
        from src.config_paths import resolve_config_path

        candidate_paths = [
            resolve_config_path(self.config_path),
            Path(self.config_path),
            _PROJECT_ROOT / "config" / "agents.json",
            Path("config/agents.json"),
        ]
        for p in candidate_paths:
            if p.is_file():
                try:
                    with open(p, "r", encoding="utf-8") as f:
                        return json.load(f)
                except Exception as err:
                    sys.stderr.write(f"[ManagerAgent] Warning: could not parse {p}: {err}\n")
        return {}

    def _discover_and_filter_workers(self) -> List[Dict[str, Any]]:
        """Builds active worker specs from the identity registry.

        Each spec carries the stable ``id`` used in plans, the unique ``name``
        shown to the manager LLM, the specialist ``type``, and every alias that
        may refer to it.
        """
        defaults = {spec["name"].lower(): spec for spec in DEFAULT_WORKER_SPECS}
        workers: List[Dict[str, Any]] = []

        for identity in self.registry.active():
            if identity.agent_type == "manager":
                continue
            fallback = defaults.get(identity.agent_type, {})
            workers.append(
                {
                    "id": identity.agent_id,
                    "name": identity.name,
                    "type": identity.agent_type,
                    "aliases": list(identity.aliases),
                    "description": (
                        identity.description
                        or fallback.get("description")
                        or f"Specialist worker in {identity.agent_type} operations."
                    ),
                    "routing_rules": list(identity.routing_rules or fallback.get("routing_rules", [])),
                    "fallback": identity.fallback,
                }
            )
        return workers

    def _build_system_prompt(self) -> str:
        """Loads the markdown prompt template and formats worker capabilities."""
        candidates = [
            Path(self.prompt_path),
            _BACKEND_ROOT / "src" / "orchestrator" / "planner" / "manager_prompt.md",
            Path("src/orchestrator/planner/manager_prompt.md"),
            _PROJECT_ROOT / "config" / "prompts" / "manager_prompt.md",
            Path("config/prompts/manager_prompt.md"),
        ]
        template = ""
        for p in candidates:
            if p.is_file():
                try:
                    template = p.read_text(encoding="utf-8")
                    break
                except Exception:
                    pass

        if not template:
            template = (
                "You are {{MANAGER_NAME}}, the Task Router and Manager Agent. "
                "Decompose user requests into structured subtasks.\n"
                "Available workers:\n{{AVAILABLE_WORKERS}}\n\n"
                "Respond strictly with raw JSON matching the schema."
            )

        worker_bullets: List[str] = []
        for w in self.workers:
            if w.get("type", "").lower() == "summarizer":
                # Summarizer is a terminal gateway pipeline agent, never scheduled by manager
                continue
            worker_bullets.append(f"- {w['name']}: {w['description']}")
            for r in w.get("routing_rules", []):
                worker_bullets.append(f"  • {r}")
            if w.get("fallback"):
                fallback_identity = self.registry.resolve(w["fallback"])
                fallback_label = fallback_identity.name if fallback_identity else w["fallback"]
                worker_bullets.append(f"  • Fallback agent: {fallback_label}")

        # Inject workspace and artifacts paths from system.json
        try:
            from src.agents.factory import default_external_workspace_dir, load_system_config
            sys_cfg = load_system_config()
            default_ws = default_external_workspace_dir()
            ws_dir = sys_cfg.get("workspace_dir") or default_ws
            art_dir = sys_cfg.get("artifacts_dir") or os.path.join(ws_dir, "artifacts")
        except Exception:
            ws_dir = os.path.join(os.path.expanduser("~"), ".config", "ai_assistant")
            art_dir = os.path.join(ws_dir, "artifacts")

        formatted = template.replace("{{AVAILABLE_WORKERS}}", "\n".join(worker_bullets))
        manager_name = self.manager_identity.name if self.manager_identity else "Manager"
        formatted = formatted.replace("{{MANAGER_NAME}}", manager_name)
        formatted = formatted.replace("{{WORKSPACE_DIR}}", ws_dir)
        formatted = formatted.replace("{{ARTIFACTS_DIR}}", art_dir)

        try:
            from src.skills import build_skill_index_prompt, get_skill_loader

            loader = get_skill_loader()
            if loader.config.get("inject_into_manager", True):
                skill_index = build_skill_index_prompt()
                if skill_index:
                    formatted = (
                        f"{formatted}\n\n{skill_index}\n"
                        "These entries are internal playbooks, not tools or agents. Never list skill names "
                        "as user-facing capabilities or assistant identities unless the user explicitly asks "
                        "about skills. When a subtask benefits from a listed skill, mention the skill name in "
                        "the subtask description so the assigned worker can load it via `skill_load`."
                    )
        except Exception as err:
            sys.stderr.write(f"[ManagerAgent] Warning: could not build skill index: {err}\n")

        return formatted

    def _load_core_profile(self) -> str:
        """Loads User Profile, Rules, and System Audit grounding from Memory Vault on every turn."""
        from src.context.context_grounding import load_core_profile

        return load_core_profile()

    def _load_active_terminal_sessions(self) -> str:
        """Discovers active persistent terminal sessions from tmux."""
        from src.context.context_grounding import load_active_terminals

        return load_active_terminals()

    def model_client_kwargs(self) -> Dict[str, Any]:
        """Builds provider kwargs including manager-specific thinking overrides."""
        kwargs: Dict[str, Any] = {}
        if self._is_ollama_model():
            kwargs["think"] = False
            kwargs["format"] = "json"
            return kwargs
        for key in ("thinking", "thinking_budget", "thinking_level", "include_thoughts", "thinking_enabled"):
            if key in self.agent_config:
                kwargs[key] = self.agent_config[key]
        return kwargs

    def build_planner_user_content(
        self,
        goal: str,
        context_data: Optional[Dict[str, Any]] = None,
        conversation_history: Optional[List[Dict[str, Any]]] = None,
        attachments: Optional[List[Dict[str, Any]]] = None,
    ) -> str:
        """Assembles the grounded planner user prompt for one request."""
        from src.context.context_config import load_context_config
        from src.context.context_grounding import build_runtime_environment
        from src.context.context_packer import build_planner_context

        persona_section = None
        try:
            from src.agents.personas import build_persona_prompt_section

            persona_section = build_persona_prompt_section() or None
        except Exception:
            persona_section = None

        try:
            env_ctx = build_runtime_environment(
                agent_name=(self.manager_identity.name if self.manager_identity else "ManagerAgent"),
                model_name=self.model_id,
                channel=(context_data or {}).get("channel"),
            )
        except Exception:
            env_ctx = None

        planner_payload = build_planner_context(
            goal=goal,
            context_data=context_data,
            hydrated_history=conversation_history or [],
            model_id=self.model_id,
            config=load_context_config(),
            system_prompt=self._system_prompt,
            persona_section=persona_section,
            runtime_environment=env_ctx,
            core_profile=self._load_core_profile() or None,
            active_terminals=self._load_active_terminal_sessions() or None,
        )
        user_content = planner_payload.user_prompt
        if attachments:
            names = []
            for item in attachments:
                if isinstance(item, dict):
                    label = item.get("filename") or item.get("path") or item.get("url") or "attachment"
                    names.append(str(label))
            if names:
                user_content = (
                    user_content
                    + "\n\n[Attached media/files available for this request]: "
                    + ", ".join(names)
                )
        return user_content

    def build_stream_system_prompt(self) -> str:
        """Builds the compact routing prompt used by the streaming manager path."""
        from src.orchestrator.manager.manager_compact_context import build_compact_system_prompt

        return build_compact_system_prompt(self)

    def build_stream_user_content(
        self,
        goal: str,
        context_data: Optional[Dict[str, Any]] = None,
        conversation_history: Optional[List[Dict[str, Any]]] = None,
        attachments: Optional[List[Dict[str, Any]]] = None,
        profile_digest: Optional[str] = None,
        persona_section: Optional[str] = None,
    ) -> str:
        """Builds the compact manager context used by the streaming manager path."""
        from src.orchestrator.manager.manager_compact_context import build_compact_user_content

        return build_compact_user_content(
            self,
            goal=goal,
            context_data=context_data,
            conversation_history=conversation_history,
            attachments=attachments,
            profile_digest=profile_digest,
            persona_section=persona_section,
        )

    async def stream_response(
        self,
        goal: str,
        context_data: Optional[Dict[str, Any]] = None,
        conversation_history: Optional[List[Dict[str, Any]]] = None,
        attachments: Optional[List[Dict[str, Any]]] = None,
        telemetry_recorder: Optional[Any] = None,
        session_id: str = "",
        turn_id: str = "",
        trace_id: str = "",
        on_text: Optional[Callable[[str], None]] = None,
    ) -> Dict[str, Any]:
        """Single streaming manager call returning either a direct reply or a plan."""
        goal = (goal or "").strip()
        if not goal:
            raise ValueError("cannot respond with an empty goal")
        if not self.workers:
            raise ValueError("Cannot plan tasks: no specialist worker agents are currently enabled in config/agents.json. Please enable the required workers in config/agents.json to proceed.")
        from src.orchestrator.manager.manager_stream import run_stream_response

        return await run_stream_response(
            self,
            goal=goal,
            context_data=context_data,
            conversation_history=conversation_history,
            attachments=attachments,
            telemetry_recorder=telemetry_recorder,
            session_id=session_id,
            turn_id=turn_id,
            trace_id=trace_id,
            on_text=on_text or (lambda _delta: None),
        )

    async def plan(
        self,
        goal: str,
        context_data: Optional[Dict[str, Any]] = None,
        conversation_history: Optional[List[Dict[str, Any]]] = None,
        attachments: Optional[List[Dict[str, Any]]] = None,
        telemetry_recorder: Optional[Any] = None,
        session_id: str = "",
        turn_id: str = "",
        trace_id: str = "",
    ) -> Dict[str, Any]:
        """Asynchronously decomposes the goal into a validated TaskPlan DAG."""
        goal = (goal or "").strip()
        if not goal:
            raise ValueError("cannot plan with an empty goal")

        if not self.workers:
            raise ValueError("Cannot plan tasks: no specialist worker agents are currently enabled in config/agents.json. Please enable the required workers in config/agents.json to proceed.")

        user_content = self.build_planner_user_content(
            goal=goal,
            context_data=context_data,
            conversation_history=conversation_history,
            attachments=attachments,
        )

        client = ModelFactory.get_client(
            model_id=self.model_id,
            temperature=self.temperature,
            **self.model_client_kwargs(),
        )
        from src.orchestrator.manager.manager_stream import build_legacy_system_prompt
        from src.telemetry.manager_telemetry import emit_sidecar_if_configured, resolve_telemetry_path
        from src.telemetry.model_call_instrumentation import (
            ModelCallContext,
            instrument_generate,
            resolve_provider,
            resolve_requested_model,
        )
        from src.telemetry.telemetry_recorder import CollectingRecorder

        def _generate():
            return client.generate(
                system_prompt=build_legacy_system_prompt(self._system_prompt),
                user_prompt=user_content,
                attachments=list(attachments) if attachments else None,
            )

        sidecar_path = resolve_telemetry_path() if telemetry_recorder is None else ""
        if telemetry_recorder is None and not sidecar_path:
            raw_output = await _generate()
        else:
            sidecar_recorder = CollectingRecorder() if telemetry_recorder is None else None
            active_recorder = telemetry_recorder or sidecar_recorder
            call_context = ModelCallContext(
                agent="manager",
                session_id=session_id,
                turn_id=turn_id,
                trace_id=trace_id,
                provider=resolve_provider(client),
                requested_model=resolve_requested_model(client),
            )
            try:
                raw_output = await instrument_generate(
                    client,
                    active_recorder,
                    call_context,
                    _generate,
                )
            finally:
                if sidecar_recorder is not None:
                    emit_sidecar_if_configured(sidecar_recorder)
        parsed_plan = self._extract_and_validate_json(raw_output, goal)
        return parsed_plan

    def _is_ollama_model(self) -> bool:
        """Returns True if the configured manager model targets the local Ollama provider."""
        lower_id = self.model_id.lower().strip()
        if lower_id.startswith("ollama:"):
            return True
        if ":" not in lower_id:
            return os.environ.get("MODEL_PROVIDER", "").lower().strip() == "ollama"
        return False

    def plan_sync(
        self,
        goal: str,
        context_data: Optional[Dict[str, Any]] = None,
        conversation_history: Optional[List[Dict[str, Any]]] = None,
    ) -> Dict[str, Any]:
        """Synchronous wrapper for plan()."""
        return asyncio.run(self.plan(goal, context_data, conversation_history))

    def _extract_and_validate_json(self, raw_text: str, original_goal: str) -> Dict[str, Any]:
        """Strips thinking tags / markdown fences and parses raw JSON plan conforming to schema."""
        cleaned = re.sub(r"<think>.*?</think>", "", raw_text, flags=re.DOTALL).strip()

        # Remove markdown code blocks if the model included them
        if cleaned.startswith("```"):
            lines = cleaned.splitlines()
            if len(lines) >= 2:
                lines = lines[1:]
                if lines and lines[-1].strip().startswith("```"):
                    lines = lines[:-1]
                cleaned = "\n".join(lines).strip()

        # Find first '{' and last '}'
        match = re.search(r"\{.*\}", cleaned, re.DOTALL)
        if match:
            cleaned = match.group(0)

        if not cleaned:
            raise ValueError(
                f"Manager LLM ({self.model_id}) returned an empty response; cannot parse TaskPlan JSON."
            )

        plan = json.loads(cleaned)
        return self._normalize_plan(plan, original_goal)

    def _normalize_plan(self, plan: Dict[str, Any], original_goal: str) -> Dict[str, Any]:
        """Normalizes and validates fields against the expected TaskPlan schema."""
        plan_id = plan.get("plan_id") or f"plan_{uuid.uuid4().hex[:12]}"
        primary_goal = plan.get("primary_goal") or original_goal
        raw_tasks = plan.get("subtasks") or []

        worker_lookup = self._worker_lookup()
        if not raw_tasks:
            lower_goal = original_goal.lower().strip()
            greetings = {"hi", "hello", "hey", "hola", "howdy", "sup", "yo", "good morning", "good evening", "good afternoon", "ho", ".", "test"}
            is_greeting = lower_goal in greetings or len(lower_goal) <= 3 or "greet" in primary_goal.lower()
            system_worker = next((w for w in self.workers if w.get("type") == "system"), None)
            if is_greeting and system_worker:
                raw_tasks = [{
                    "id": "task_1",
                    "description": f"Respond to user message: {original_goal}",
                    "assigned_worker": system_worker["id"],
                    "depends_on": [],
                    "confidence_score": 1.0,
                    "confidence_reason": "Conversational greeting fallback",
                }]
            else:
                raise ValueError("No subtasks could be scheduled: required capabilities are disabled or missing from enabled workers in config/agents.json.")

        normalized_tasks: List[Dict[str, Any]] = []

        for idx, t in enumerate(raw_tasks, start=1):
            task_id = str(t.get("id") or f"task_{idx}")
            desc = str(t.get("description") or original_goal)

            requested = str(t.get("assigned_worker") or t.get("assigned_agent") or "").strip()
            target = self._resolve_worker(requested, worker_lookup)
            if target is None:
                raise ValueError(f"Task '{task_id}' cannot be scheduled: worker '{requested}' is disabled or not found in config/agents.json.")
            worker = target["id"]

            deps = t.get("depends_on")
            if not isinstance(deps, list):
                deps = []
            deps = [str(d) for d in deps]

            try:
                conf = float(t.get("confidence_score", 1.0))
            except (ValueError, TypeError):
                conf = 1.0
            conf = max(0.0, min(1.0, conf))

            normalized_tasks.append({
                "id": task_id,
                "description": desc,
                "assigned_worker": worker,
                "assigned_agent": worker,
                "depends_on": deps,
                "confidence_score": conf,
                "confidence_reason": str(t.get("confidence_reason") or "Direct plan generation"),
                "entity_reference": t.get("entity_reference"),
                "status": "pending",
            })

        return {
            "plan_id": plan_id,
            "primary_goal": primary_goal,
            "subtasks": normalized_tasks,
        }

    def _worker_lookup(self) -> Dict[str, Dict[str, Any]]:
        """Maps normalized ids, names, aliases, and unambiguous types to workers."""
        lookup: Dict[str, Dict[str, Any]] = {}
        type_owners: Dict[str, List[Dict[str, Any]]] = {}
        for worker in self.workers:
            for raw in [worker.get("id"), worker.get("name"), *worker.get("aliases", [])]:
                if not raw:
                    continue
                try:
                    lookup[normalize_agent_name(str(raw))] = worker
                except AgentNameError:
                    continue
            try:
                type_key = normalize_agent_name(str(worker.get("type") or ""))
            except AgentNameError:
                continue
            type_owners.setdefault(type_key, []).append(worker)
        for type_key, owners in type_owners.items():
            if len(owners) == 1:
                lookup.setdefault(type_key, owners[0])
        return lookup

    @staticmethod
    def _resolve_worker(
        requested: str,
        lookup: Dict[str, Dict[str, Any]],
    ) -> Optional[Dict[str, Any]]:
        """Resolves a manager-reported worker reference (name, id, alias, type)."""
        try:
            key = normalize_agent_name(requested)
        except AgentNameError:
            return None
        return lookup.get(key)


def main() -> None:
    """CLI and subprocess entry point for Go and external callers."""
    import argparse

    parser = argparse.ArgumentParser(description="Layer 2 Manager Cognitive Planner")
    parser.add_argument("--goal", type=str, help="Primary user goal to decompose into a TaskPlan DAG")
    parser.add_argument("--context", type=str, default="", help="JSON string of contextual metadata")
    parser.add_argument("--model", type=str, default=None, help="Model override (e.g. google:gemini-3.5-flash-lite)")
    parser.add_argument("--temperature", type=float, default=None, help="Sampling temperature")
    parser.add_argument("--raw-llm", action="store_true", help="Raw LLM generation mode")
    parser.add_argument("--stream-response", action="store_true", help="Stream a manager reply or submit_task_plan call as NDJSON")
    parser.add_argument("--system", type=str, default="", help="System prompt in raw LLM mode")
    parser.add_argument("--user", type=str, default="", help="User prompt in raw LLM mode")

    args = parser.parse_args()

    if args.stream_response:
        goal = args.goal
        ctx_data: Optional[Dict[str, Any]] = None
        conv_history: Optional[List[Dict[str, Any]]] = None
        attachments: Optional[List[Dict[str, Any]]] = None
        if not sys.stdin.isatty():
            try:
                stdin_data = json.load(sys.stdin)
                goal = goal or stdin_data.get("goal") or stdin_data.get("prompt")
                ctx_data = stdin_data.get("context")
                conv_history = stdin_data.get("history") or stdin_data.get("conversation_history")
                attachments = stdin_data.get("attachments")
            except Exception as err:
                sys.stderr.write(f"[Manager] Failed to read JSON from stdin: {err}\n")
        if not goal:
            sys.stderr.write("Error: --goal or stdin JSON containing 'goal' is required.\n")
            sys.exit(1)
        from src.orchestrator.manager.manager_stream import emit_stream_line

        async def run_stream() -> None:
            manager = ManagerAgent(model_override=args.model, temperature_override=args.temperature)
            try:
                result = await manager.stream_response(
                    goal=goal,
                    context_data=ctx_data,
                    conversation_history=conv_history,
                    attachments=attachments,
                    on_text=lambda delta: emit_stream_line({"type": "text", "delta": delta}),
                )
                if result.get("kind") == "plan":
                    emit_stream_line({"type": "result", "kind": "plan", "plan": result["plan"]})
                else:
                    emit_stream_line({"type": "result", "kind": "reply", "reply": result.get("reply", "")})
            except Exception as exc:
                sys.stderr.write(f"[Manager] stream response failed: {exc}\n")
                emit_stream_line({"type": "error", "message": str(exc)})
                raise

        try:
            asyncio.run(run_stream())
        except Exception:
            sys.exit(1)
        return

    if args.raw_llm:
        sys_prompt = args.system
        usr_prompt = args.user
        if not usr_prompt and not sys.stdin.isatty():
            try:
                stdin_data = json.load(sys.stdin)
                sys_prompt = stdin_data.get("system", sys_prompt)
                usr_prompt = stdin_data.get("user", usr_prompt)
            except Exception:
                pass

        async def run_raw() -> None:
            manager = ManagerAgent(
                model_override=args.model,
                temperature_override=args.temperature,
            )
            client = ModelFactory.get_client(model_id=manager.model_id, temperature=manager.temperature)
            res = await client.generate(system_prompt=sys_prompt, user_prompt=usr_prompt)
            sys.stdout.write(res)
            sys.stdout.flush()

        asyncio.run(run_raw())
        return

    goal = args.goal
    ctx_data: Optional[Dict[str, Any]] = None
    conv_history: Optional[List[Dict[str, Any]]] = None

    if not goal and not sys.stdin.isatty():
        try:
            stdin_data = json.load(sys.stdin)
            goal = stdin_data.get("goal") or stdin_data.get("prompt")
            ctx_data = stdin_data.get("context")
            conv_history = stdin_data.get("history") or stdin_data.get("conversation_history")
        except Exception as err:
            sys.stderr.write(f"[Manager] Failed to read JSON from stdin: {err}\n")

    if not goal:
        sys.stderr.write("Error: --goal or stdin JSON containing 'goal' is required.\n")
        sys.exit(1)

    if args.context and not ctx_data:
        try:
            ctx_data = json.loads(args.context)
        except Exception:
            pass

    manager = ManagerAgent(
        model_override=args.model,
        temperature_override=args.temperature,
    )
    result = manager.plan_sync(
        goal=goal,
        context_data=ctx_data,
        conversation_history=conv_history,
    )

    sys.stdout.write(json.dumps(result, indent=2) + "\n")
    sys.stdout.flush()


if __name__ == "__main__":
    main()

