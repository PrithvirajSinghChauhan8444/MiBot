"""ComputerUseAgent implementation backed by the agent-desktop MCP server."""

from typing import Any, Dict, List, Optional

from src.agents.computer_use.prompts import get_computer_use_prompt
from src.agents.computer_use.tools import COMPUTER_USE_TOOLS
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
from src.context.context_grounding import compose_system_prompt
from src.models.base import BaseLLMClient


class ComputerUseAgent:
    """Specialized worker for agent-desktop plus local uinput pointer/keyboard desktop control."""

    def __init__(self, model_client: BaseLLMClient, agent_name: Optional[str] = None) -> None:
        self.model_client = model_client
        self.agent_type = AgentType.COMPUTER_USE
        self.agent_name = agent_name or "ComputerUseAgent"
        self.system_prompt = get_computer_use_prompt()
        self.tools = COMPUTER_USE_TOOLS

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
        """Runs an autonomous execution turn for the computer-use worker."""
        effective_prompt = compose_system_prompt(
            base_prompt=self.system_prompt,
            agent_name=self.agent_name,
            model_client=self.model_client,
            session_id=session_id,
            memory_engine=memory_engine,
            minimal_env=True,
            include_grounding=True,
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
