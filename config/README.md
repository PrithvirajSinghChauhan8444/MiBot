# Configuration Directory (`config/`)

This directory contains all user-configurable parameters for the AI Personal Assistant Backend.

---

## 1. Environment & Secrets (`.env` and `.env.example`)

The master configuration for API keys, model selections, and external ports:

| Variable | Description | Example / Default |
| :--- | :--- | :--- |
| `DEFAULT_MODEL` | Default model identifier across all agents. Supports provider prefixes. | `google:gemini-3.5-flash-lite`, `openai:gpt-4o`, `anthropic:claude-3-7-sonnet-20250219`, `ollama:llama3.2` |
| `GEMINI_API_KEY` | Google Gemini API key. | `AIzaSy...` |
| `OPENAI_API_KEY` | OpenAI API key for GPT-4o / o-series. | `sk-...` |
| `ANTHROPIC_API_KEY`| Anthropic API key for Claude 3.5 / 3.7. | `sk-ant-...` |
| `GROQ_API_KEY` | Groq API key for high-speed inference. | `gsk_...` |
| `EXA_API_KEY` | Exa API key used by the `exa` MCP server in `config/mcp_servers.json`. | `exa_...` |
| `SEARXNG_URL` | Optional SearxNG instance URL for the basic `net_search` tool. | `http://localhost:8080` |
| `OLLAMA_HOST` | Endpoint for local offline Ollama models. | `http://localhost:11434` |
| `OLLAMA_MODEL` | Default local Ollama model. | `llama3.2`, `gemma4:e2b`, `qwen2.5-coder` |
| `SYSTEM_PASSWORD` | Password required to authorize destructive system actions. | `1234` |
| `TELEGRAM_BOT_TOKEN` | Token for Telegram Bot integration. | `8897267617:...` |
| `TELEGRAM_ALLOWED_USER_IDS` | Comma-separated list of Telegram User IDs allowed to access the bot. | `1909188006` |
| `BROWSER_TYPE` | Browser executable to use: `brave`, `chrome`, `chromium`, or `auto`. | `brave` |
| `BROWSER_PROFILE_NAME` | Dedicated assistant profile name (saved under `~/.config/{browser}-{name}`). | `assistant-profile` |
| `BROWSER_HEADLESS` | Whether browser runs headlessly (`true`) or headed with GUI (`false`). | `false` |
| `BROWSER_VIEWPORT` | Browser window dimensions. | `1280x720` |
| `BROWSER_ISOLATED` | Ephemeral guest mode (`true`) or persistent logins saved (`false`). | `false` |
| `BROWSER_USER_DATA_DIR` | Optional direct override for profile directory path. | `~/.config/brave-assistant-profile` |
| `BROWSER_EXECUTABLE_PATH`| Optional direct override for browser executable binary. | `/usr/bin/brave` |
| `BROWSER_ATTACH_CDP` | Attach to existing browser session via CDP debug port (`true`/`false`). | `false` |
| `BROWSER_CDP_URL` | Chrome DevTools Protocol port to attach to if `BROWSER_ATTACH_CDP=true`. | `http://localhost:9222` |

---

## 2. Specialist Agents Configuration (`config/agents.json`)

Configure models, temperatures, and concurrency settings individually for each agent:

- **`manager`**: The Layer 2 Cognitive Planner that decomposes user goals into DAG execution plans.
  - `model`: Model to use for DAG decomposition.
  - `temperature`: Low temperature (e.g. `0.1`) recommended for reliable JSON DAG generation.
  - `max_parallel_workers`: Maximum number of subtasks to dispatch concurrently in Go (default: `4`).
  - `auto_heal_deadlocks`: Automatically aborts blocked tasks if dependencies deadlock (`true`).
- **`system`**: Linux OS, files, process management, and git.
- **`browser`**: Playwright browser navigation, form filling, and screenshots.
- **`research`**: Web searches, fact-checking, and memory notes.
- **`productivity`**: Gmail triage, Google Calendar events.

---

## 3. Tool Safety & HITL Policies (`config/safety_policies.json`)

Controls the **Layer 2 Safety Gatekeeper**:
- **`risk`**:
  - `LOW`: Read-only actions (`fs_read`, `net_search`, `gmail_list`, `calendar_list`). Executed immediately.
  - `MEDIUM`: Non-destructive modifications (`fs_write`, `gmail_send_draft`).
  - `HIGH`: Destructive or external actions (`fs_delete`, `sys_exec`, `sys_kill`, `git_commit`).
- **`requires_interactive`**:
  - `true`: Completely blocked when running in background autonomous mode (cron/watchers) to prevent unauthorized prompt injection attacks. Requires interactive Human-In-The-Loop approval.
- **`required_capability`**: The permission capability required in the request scope.

---

## 4. System Settings (`config/system.json`)

Configure paths, limits, and runtime settings:
```json
{
  "workspace_dir": "workspace",
  "artifacts_dir": "workspace/artifacts",
  "database_path": "workspace/data/sessions.db",
  "notes_dir": "workspace/obsidian_vault",
  "allowed_access_roots": [
    "workspace"
  ],
  "timezone": "Asia/Kolkata",
  "log_level": "INFO",
  "max_turn_iterations": 10,
  "artifact_spillover_threshold_bytes": 102400
}
```

- **`workspace_dir`**: Root directory that agents use for file access and storage (e.g. `workspace` or `/custom/path`).
- **`artifacts_dir`**: Destination for large output files and text drafts ("Pointers, Not Payloads").
- **`database_path`**: Location of SQLite session and message store.
- **`notes_dir`**: Directory for Obsidian markdown notes and research logs.
- **`allowed_access_roots`**: List of allowed root paths for agent filesystem operations.
- **`timezone`**: Timezone for relative time parsing and Google Calendar.
- **`log_level`**: `DEBUG`, `INFO`, `WARN`, `ERROR`.
- **`max_turn_iterations`**: Maximum ReAct iterations allowed per turn (default: `10`).
- **`artifact_spillover_threshold_bytes`**: Output threshold (default: `102400` = 100KB) before spilling to disk.

---

## 5. Speech & Neural TTS/STT (`config/speech.json`)

- `engine`: Primary TTS engine (`kokoro` or `piper`).
- `voice_kokoro`: Default Kokoro neural voice (e.g. `am_michael`).
- `voice_piper`: Default Piper ONNX voice file (`en_US-lessac-medium.onnx`).
- `sample_rate_hz`: `24000` (Kokoro) or `22050` (Piper).
- `stt_enabled`: Enable local faster-whisper speech-to-text for TUI/Web voice input (default `true`).
- `stt_model`: Local faster-whisper model size: `tiny`, `base`, `small`, `medium`, or `large-v3` (default `tiny`).
- `live_enabled`: Enable cloud audio-to-audio live voice mode for TUI/Web (default `true`).
- `live_provider`: `google` for Gemini Live (default) or `local` to use local STT → turn → TTS fallback.
- `live_model`: Gemini Live audio model (`gemini-2.5-flash-native-audio-preview-12-2025` by default; `gemini-2.5-flash-native-audio-preview-09-2025` and `gemini-3.1-flash-live-preview` are also available on the configured key).
- `live_voice`: Gemini Live prebuilt voice name (e.g. `Puck`, `Charon`, `Kore`, `Fenrir`, `Aoede`, `Leda`, `Orus`, `Zephyr`).

---

## 6. Proactive Gmail Watcher (`config/gmail_watcher.json`)

Controls the background email watcher daemon (`-watch-mail` flag). By default, it automatically watches **all** authenticated Google accounts configured for the productivity agent (`config/token_<email>.json`, `config/google_accounts.json`, and `accounts.md`) using the same OAuth tokens.

Use `config/gmail_watcher.json` to turn the watcher or specific accounts on or off:

```json
{
  "enabled": true,
  "description": "Configuration for background proactive Gmail watcher daemon. All authenticated Google accounts are on by default; add entries below to turn specific accounts off.",
  "accounts": [
    {
      "account_email": "user@gmail.com",
      "status": "on"
    },
    {
      "account_email": "user@company.com",
      "status": "off"
    }
  ]
}
```

- **`enabled`**: Master switch to turn the Gmail watcher daemon on or off (defaults to `true` if omitted or if the file does not exist).
- **`accounts`**: Optional per-account overrides (all authenticated accounts are `"on"` by default).
  - **`account_email`**: The Gmail address of the authenticated account.
  - **`status`**: `"on"` or `"off"` (defaults to `"on"`).

---

## 7. Exa MCP Search (`config/mcp_servers.json`)

Exa is integrated as an MCP server named `exa` using the official `exa-mcp-server` npm package over stdio. The ResearchAgent accesses it through:

- `exa__web_search_exa` — semantic web search
- `exa__web_search_advanced_exa` — filtered/date/domain/category advanced search
- `exa__web_fetch_exa` — clean markdown fetching from known URLs

Set `EXA_API_KEY` in `config/.env` (or export it in the process environment). The MCP config loader expands variables from the process environment first, then falls back to the sibling `config/.env` file. `ResearchAgent` is Exa-first by default: use Exa search/fetch tools first and keep `net_search`/`net_fetch` as fallbacks when Exa is unavailable, errors, is rate-limited, or for trivial keyword-only HTTP lookups.

### Changing the search provider

Set `search_provider` on the `research` entry in `config/agents.json`:

| Value | Behavior |
| --- | --- |
| `exa_first` (default) | Exa search/fetch first; `net_search`/`net_fetch` only as fallback. |
| `hybrid` | `net_search` for simple/cheap lookups; Exa for semantic, filtered, or advanced queries. |
| `net_only` | `net_search`/`net_fetch` only; Exa tools are hidden from the agent. |

Aliases such as `exa`, `net`, and `native` are normalized; unknown values fall back to `exa_first`. The setting applies to the ResearchAgent and its extra-deep swarm subagents.

---

## 8. Mobile MCP for Phones (`config/mcp_servers.json`)

The `computer_use` agent can also drive Android and iOS phones, emulators, and simulators through the [`mobile-mcp`](https://github.com/mobile-next/mobile-mcp) MCP server, configured under the server key `mobile` so its tools are exposed as `mobile__mobile_*`:

```json
"mobile": {
  "command": "npx",
  "args": ["-y", "@mobilenext/mobile-mcp@latest"],
  "env": { "MOBILEMCP_DISABLE_TELEMETRY": "1" },
  "enabled": true
}
```

- Requires Node.js 20+ and either Android Platform Tools (`adb`) with a running emulator/USB-debugging device, or Xcode command line tools (`xcrun simctl`) for iOS simulators/real devices.
- **Seamless wireless pairing**: the `computer_use` agent also has Go-native helpers `mobile_wireless_status`, `mobile_connect_wireless`, and `mobile_pair_wireless`. They discover Android Wireless debugging endpoints automatically via `adb mdns services` (with `avahi-browse` fallback), so the user only needs to give the 6-digit pairing code shown under **Developer options → Wireless debugging → Pair device with pairing code**. `mobile_pair_wireless` then pairs, discovers the connect endpoint, connects, and verifies the device in one call.
- Read tools (`mobile_list_available_devices`, `mobile_list_elements_on_screen`, `mobile_take_screenshot`, logs, crash reports, etc.) and safe interaction tools (tap, swipe, type, launch app, open URL, clipboard, orientation) are enabled in `config/tools.json`.
- Destructive or billable operations (app install/uninstall/clear-data/terminate, screen recording, command batching, and Mobile Next Cloud login/allocation) are disabled by default in `config/tools.json` and omitted from the agent manifest.
- Tool safety policies in `config/safety_policies.json` mark read tools `LOW` and input actions `MEDIUM` (`requires_interactive: true` in autonomous mode); all require the `mcp:mobile` capability.

