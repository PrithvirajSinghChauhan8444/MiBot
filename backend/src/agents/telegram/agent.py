"""TelegramAgent implementation for personal Telegram triage and draft creation."""

from typing import Any, Dict, List, Optional

from src.agents.contracts import (
    AgentContext,
    AgentTurnResult,
    AgentType,
    MemoryEngineProtocol,
    PipeEmitterProtocol,
    PipeReaderProtocol,
)
from src.agents.engine.react_engine import run_worker_agent
from src.agents.personas import build_persona_prompt_section_or_none
from src.agents.telegram.prompts import get_telegram_prompt
from src.agents.telegram.tools import get_telegram_tools
from src.context.context_grounding import compose_system_prompt
from src.models.base import BaseLLMClient


class TelegramAgent:
    """Specialized worker for reading personal Telegram chats and saving reply drafts."""

    def __init__(self, model_client: BaseLLMClient, agent_name: Optional[str] = None) -> None:
        self.model_client = model_client
        self.agent_type = AgentType.TELEGRAM
        self.agent_name = agent_name or "TelegramAgent"
        self.system_prompt = ""
        self.tools = []
        self._refresh_capabilities()

    def _refresh_capabilities(self) -> None:
        tools = get_telegram_tools()
        self.tools = tools
        names = {tool.name for tool in tools}
        self.system_prompt = get_telegram_prompt(
            send_enabled=bool(
                names & {"telegram__send_message", "telegram__reply_to_message"}
            ),
            mark_read_enabled=bool(
                names & {"telegram__mark_as_read", "telegram__mark_messages_read"}
            ),
        )

    async def execute_turn(
        self,
        session_id: str,
        turn_id: str,
        prompt: str,
        history: Optional[List[Dict[str, Any]]] = None,
        pipe_emitter: Optional[PipeEmitterProtocol] = None,
        pipe_reader: Optional[PipeReaderProtocol] = None,
        memory_engine: Optional[MemoryEngineProtocol] = None,
        max_iterations: int = 0,
        attachments: Optional[List[Dict[str, Any]]] = None,
        telemetry_recorder: Optional[Any] = None,
    ) -> AgentTurnResult:
        """Runs an autonomous execution turn for the Telegram worker."""
        self._refresh_capabilities()
        effective_prompt = compose_system_prompt(
            base_prompt=self.system_prompt,
            agent_name=self.agent_name,
            model_client=self.model_client,
            session_id=session_id,
            memory_engine=memory_engine,
            minimal_env=True,
            include_grounding=False,
            include_system_grounding=False,
            persona_section=build_persona_prompt_section_or_none(),
        )

        ctx = AgentContext(
            session_id=session_id,
            turn_id=turn_id,
            agent_type=self.agent_type,
            user_prompt=prompt,
            system_prompt=effective_prompt,
            conversation_history=history or [],
            available_tools=self.tools,
            max_iterations=max_iterations,
            attachments=list(attachments) if attachments else [],
            agent_name=self.agent_name,
        )

        return await run_worker_agent(
            ctx=ctx,
            model_client=self.model_client,
            memory_engine=memory_engine,
            pipe_emitter=pipe_emitter,
            pipe_reader=pipe_reader,
            telemetry_recorder=telemetry_recorder,
        )
