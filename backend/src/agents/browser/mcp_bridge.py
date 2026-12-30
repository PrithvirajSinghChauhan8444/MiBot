"""Playwright MCP Bridge for Layer 6 BrowserAgent.

Connects the Python Cognitive Layer to the official ``@playwright/mcp`` server over
stdio JSON-RPC. Requests are correlated by JSON-RPC id, notifications are skipped,
oversized responses are paginated, and screenshot image blocks are saved as
multimodal attachments.
"""

from __future__ import annotations

import asyncio
import collections
import json
import logging
import os
import queue
import subprocess
import threading
import time
from typing import Any, Deque, Dict, List, Optional

from src.agents.browser.bridge_config import (
    env_bool,
    is_cdp_open,
    load_browser_config,
    normalize_viewport_size,
    resolve_browser,
    resolve_browser_output_dir,
    resolve_output_filename,
    resolve_user_data_dir,
    try_load_dotenv,
)
from src.agents.browser.browser_media import collect_image_attachments
from src.agents.browser.request_mapping import normalize_tool_call, postprocess_tool_output
from src.agents.browser.response_format import strip_playwright_boilerplate
from src.agents.contracts import PipeReaderProtocol, ToolCallIntent, ToolCallResult

logger = logging.getLogger(__name__)


class PlaywrightMCPBridge(PipeReaderProtocol):
    """Bridges BrowserAgent tool calls to an official Playwright MCP server process."""

    def __init__(
        self,
        executable_path: Optional[str] = None,
        user_data_dir: Optional[str] = None,
        viewport_size: Optional[str] = None,
        isolated: Optional[bool] = None,
        headless: Optional[bool] = None,
        browser_type: Optional[str] = None,
        profile_name: Optional[str] = None,
        output_dir: Optional[str] = None,
    ) -> None:
        try_load_dotenv()
        cfg = load_browser_config()

        resolved_type, auto_executable = resolve_browser(browser_type)
        self.browser_type = resolved_type
        self.executable_path = (
            executable_path or os.getenv("BROWSER_EXECUTABLE_PATH") or auto_executable
        )
        self.profile_name = profile_name or os.getenv("BROWSER_PROFILE_NAME", "assistant-profile")
        self.user_data_dir = resolve_user_data_dir(
            self.browser_type,
            self.profile_name,
            user_data_dir or os.getenv("BROWSER_USER_DATA_DIR"),
        )
        configured_viewport = os.getenv("BROWSER_VIEWPORT")
        if configured_viewport is None:
            configured_viewport = str(cfg.get("viewport_size") or "")
        self.viewport_size = normalize_viewport_size(viewport_size or configured_viewport)
        self.isolated = (
            bool(isolated)
            if isolated is not None
            else env_bool("BROWSER_ISOLATED", bool(cfg.get("isolated", False)))
        )
        if headless is not None:
            self.headless = bool(headless)
        elif os.getenv("BROWSER_HEADLESS") is not None:
            self.headless = env_bool("BROWSER_HEADLESS", False)
        else:
            self.headless = bool(cfg.get("headless", False))
        if not self.headless and not (os.getenv("DISPLAY") or os.getenv("WAYLAND_DISPLAY")):
            self.headless = True
        self.attach_cdp = env_bool("BROWSER_ATTACH_CDP", False)
        self.cdp_url = os.getenv("BROWSER_CDP_URL") or str(cfg.get("cdp_url") or "http://localhost:9222")
        self.action_timeout_ms = int(
            os.getenv("BROWSER_ACTION_TIMEOUT_MS") or cfg.get("action_timeout_ms") or 15000
        )
        self.navigation_timeout_ms = int(
            os.getenv("BROWSER_NAVIGATION_TIMEOUT_MS") or cfg.get("navigation_timeout_ms") or 60000
        )
        configured_output = str(cfg.get("output_dir") or "")
        self.output_dir = os.path.expanduser(
            output_dir or configured_output or resolve_browser_output_dir()
        )
        self.no_sandbox = env_bool("BROWSER_NO_SANDBOX", hasattr(os, "geteuid") and os.geteuid() == 0)

        self._proc: Optional[subprocess.Popen[str]] = None
        self._lines: Optional["queue.Queue[Optional[str]]"] = None
        self._stderr_tail: Deque[str] = collections.deque(maxlen=40)
        self._write_lock = threading.Lock()
        self._req_id = 0
        self._pending_intents: List[ToolCallIntent] = []
        self._lock = asyncio.Lock()

    def _build_command(self) -> List[str]:
        cmd = ["npx", "-y", "@playwright/mcp@latest"]
        if self.attach_cdp and self.cdp_url and is_cdp_open(self.cdp_url):
            cmd.append(f"--cdp-endpoint={self.cdp_url}")
        else:
            if not self.executable_path or not os.path.isfile(self.executable_path):
                raise RuntimeError(
                    "No browser executable found; install brave/chrome/chromium or set BROWSER_EXECUTABLE_PATH."
                )
            cmd.append(f"--executable-path={os.path.expanduser(self.executable_path)}")
            if self.isolated:
                cmd.append("--isolated")
            else:
                resolved_dir = os.path.expanduser(self.user_data_dir)
                os.makedirs(resolved_dir, exist_ok=True)
                cmd.append(f"--user-data-dir={resolved_dir}")
            if self.viewport_size:
                cmd.append(f"--viewport-size={self.viewport_size}")
            if self.headless:
                cmd.append("--headless")
        os.makedirs(self.output_dir, exist_ok=True)
        cmd.extend(
            [
                f"--output-dir={self.output_dir}",
                "--file-paths=absolute",
                "--snapshot-mode=none",
                f"--timeout-action={self.action_timeout_ms}",
                f"--timeout-navigation={self.navigation_timeout_ms}",
            ]
        )
        if self.no_sandbox:
            cmd.append("--no-sandbox")
        return cmd

    def _read_stdout(self, proc: subprocess.Popen[str], lines: "queue.Queue[Optional[str]]") -> None:
        assert proc.stdout is not None
        try:
            for line in proc.stdout:
                lines.put(line)
        except (OSError, ValueError) as exc:
            logger.warning("Playwright MCP stdout reader stopped: %s", exc)
        finally:
            lines.put(None)

    def _read_stderr(self, proc: subprocess.Popen[str]) -> None:
        if proc.stderr is None:
            return
        try:
            for line in proc.stderr:
                text = line.strip()
                if text:
                    self._stderr_tail.append(text)
        except (OSError, ValueError) as exc:
            logger.warning("Playwright MCP stderr reader stopped: %s", exc)

    def start(self) -> None:
        """Launches the Playwright MCP server and completes the MCP handshake."""
        if self._proc is not None:
            return
        proc = subprocess.Popen(
            self._build_command(),
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            encoding="utf-8",
            bufsize=1,
        )
        lines: "queue.Queue[Optional[str]]" = queue.Queue()
        threading.Thread(target=self._read_stdout, args=(proc, lines), daemon=True).start()
        threading.Thread(target=self._read_stderr, args=(proc,), daemon=True).start()
        self._proc = proc
        self._lines = lines

        init_id = self._next_id()
        try:
            self._write_rpc(
                {
                    "jsonrpc": "2.0",
                    "id": init_id,
                    "method": "initialize",
                    "params": {
                        "protocolVersion": "2024-11-05",
                        "capabilities": {},
                        "clientInfo": {"name": "browser-agent-bridge", "version": "2.0.0"},
                    },
                }
            )
            response = self._wait_for_response(init_id, timeout=120.0)
            if "error" in response:
                raise RuntimeError(f"Playwright MCP initialization failed: {response['error']}")
            self._write_rpc({"jsonrpc": "2.0", "method": "notifications/initialized", "params": {}})
        except Exception:
            self.stop()
            raise

    def stop(self) -> None:
        """Shuts down the Playwright MCP server subprocess gracefully."""
        proc = self._proc
        self._proc = None
        self._lines = None
        if proc is None:
            return
        try:
            if proc.stdin:
                proc.stdin.close()
        except OSError as exc:
            logger.debug("Closing MCP stdin failed: %s", exc)
        try:
            proc.wait(timeout=2)
            return
        except subprocess.TimeoutExpired:
            proc.terminate()
        try:
            proc.wait(timeout=1)
        except subprocess.TimeoutExpired:
            proc.kill()
            proc.wait(timeout=1)

    def queue_intent(self, intent: ToolCallIntent) -> None:
        """Enqueues an incoming tool intent from the ReAct engine."""
        self._pending_intents.append(intent)

    async def wait_for_tool_results(self, turn_id: str, expected_count: int) -> List[ToolCallResult]:
        """Processes enqueued browser intents and returns ToolCallResults."""
        intents = self._pending_intents[:expected_count]
        self._pending_intents = self._pending_intents[expected_count:]
        results: List[ToolCallResult] = []
        for intent in intents:
            results.append(await self.execute_tool(intent.tool_name, intent.arguments, intent.call_id))
        return results

    async def execute_tool(
        self, tool_name: str, arguments: Dict[str, Any], call_id: str = ""
    ) -> ToolCallResult:
        """Executes a single tool via Playwright MCP JSON-RPC."""
        async with self._lock:
            try:
                if self._proc is None:
                    await asyncio.to_thread(self.start)
                original_args = dict(arguments or {})
                mcp_name, mcp_args = normalize_tool_call(tool_name, original_args, self.output_dir)
                req_id = self._next_id()
                request = {
                    "jsonrpc": "2.0",
                    "id": req_id,
                    "method": "tools/call",
                    "params": {"name": mcp_name, "arguments": mcp_args},
                }
                await asyncio.to_thread(self._write_rpc, request)
                timeout = 75.0 if mcp_name == "browser_wait_for" else 90.0
                response = await asyncio.to_thread(self._wait_for_response, req_id, timeout)
            except Exception as exc:
                return ToolCallResult(
                    call_id=call_id, output=f"Browser tool {tool_name} failed: {exc}", is_error=True
                )

            if "error" in response:
                err = response["error"] or {}
                return ToolCallResult(
                    call_id=call_id,
                    output=f"MCP Error: {err.get('message', 'Unknown MCP error')}",
                    is_error=True,
                )
            result_data = response.get("result") or {}
            is_error = bool(result_data.get("isError", False))
            blocks = result_data.get("content") or []
            texts = [
                str(block.get("text", ""))
                for block in blocks
                if isinstance(block, dict) and block.get("type") == "text" and block.get("text")
            ]
            raw = "\n".join(texts)
            output = postprocess_tool_output(tool_name, original_args, strip_playwright_boilerplate(raw))
            attachments, warnings = collect_image_attachments(self.output_dir, output, blocks)
            if warnings:
                output = (output + "\n" if output else "") + "\n".join(warnings)
            if not output and not is_error:
                output = f"Tool {tool_name} completed successfully."
            artifact_path = attachments[0]["path"] if attachments else None
            return ToolCallResult(
                call_id=call_id,
                output=output,
                is_error=is_error,
                artifact_path=artifact_path,
                attachments=attachments,
            )

    def _next_id(self) -> int:
        self._req_id += 1
        return self._req_id

    def _write_rpc(self, msg: Dict[str, Any]) -> None:
        proc = self._proc
        if proc is None or proc.stdin is None:
            raise RuntimeError("Playwright MCP process is not running")
        line = json.dumps(msg) + "\n"
        with self._write_lock:
            proc.stdin.write(line)
            proc.stdin.flush()

    def _wait_for_response(self, req_id: int, timeout: float) -> Dict[str, Any]:
        lines = self._lines
        if lines is None:
            raise RuntimeError("Playwright MCP process is not running")
        deadline = time.monotonic() + timeout
        while True:
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                self._notify_cancelled(req_id, "timeout")
                raise TimeoutError(f"timed out after {timeout:.0f}s waiting for MCP response")
            try:
                line = lines.get(timeout=remaining)
            except queue.Empty:
                self._notify_cancelled(req_id, "timeout")
                raise TimeoutError(f"timed out after {timeout:.0f}s waiting for MCP response") from None
            if line is None:
                stderr = " | ".join(self._stderr_tail)
                suffix = f" (stderr: {stderr})" if stderr else ""
                raise RuntimeError(f"Playwright MCP process exited{suffix}")
            stripped = line.strip()
            if not stripped:
                continue
            try:
                payload = json.loads(stripped)
            except json.JSONDecodeError:
                continue
            if isinstance(payload, dict) and payload.get("id") == req_id:
                return payload

    def _notify_cancelled(self, req_id: int, reason: str) -> None:
        try:
            self._write_rpc(
                {
                    "jsonrpc": "2.0",
                    "method": "notifications/cancelled",
                    "params": {"requestId": req_id, "reason": reason},
                }
            )
        except Exception as exc:  # best-effort cancellation
            logger.debug("Failed to send MCP cancellation: %s", exc)


__all__ = [
    "PlaywrightMCPBridge",
    "is_cdp_open",
    "normalize_tool_call",
    "postprocess_tool_output",
    "resolve_browser",
    "resolve_browser_output_dir",
    "resolve_output_filename",
    "resolve_user_data_dir",
    "try_load_dotenv",
]
