### Keyboard

**Composer**
- `Enter` — Send message
- `Shift+Enter` / `Alt+Enter` / `Ctrl+J` — Insert newline
- `Tab` — Accept autocomplete (`/` commands, `@` agents)
- `Ctrl+A` / `Ctrl+E` — Start / end of line
- `Ctrl+W` / `Alt+Backspace` — Delete word backward
- `Alt+Backspace` / `Ctrl+U` — Delete to line start
- `Ctrl+K` — Delete to line end
- `Alt+←` / `Alt+→` — Move by word
- `↑` / `↓` — Move between lines; at edges browse prompt history

**Tabs & sessions**
- Click a tab — switch session
- Click `×` on the active tab — close/archive the session
- `+ New session` / palette "New session" — fresh home screen (persisted only after the first prompt)
- Mouse click tabs and `+ New session` in the top bar

**Menus & overlays**
- `Shift+Tab` — Agent picker
- `Ctrl+P` — Command menu (commands, sessions, agents, themes, logs, voice)
- `Ctrl+S` — Sessions (search, switch, `Ctrl+N` new, `Ctrl+R` rename, `Ctrl+D` delete)
- `Ctrl+R` — Prompt history search
- `Ctrl+O` / `Ctrl+L` — Logs (dev)
- `Ctrl+E` — Intercepted mails
- `?` — This help overlay (when composer is empty)
- `Esc` — Close overlay / cancel

**Turns & misc**
- `Ctrl+C` — Cancel active turn, clear input, or quit
- `Ctrl+D` — Quit when composer is empty
- `PgUp` / `PgDn` or mouse wheel — Scroll conversation
- `Ctrl+Space` / `F2` — Push-to-talk voice
- `Ctrl+Y` — Copy last assistant response (OSC 52)
- Mouse: wheel scrolls, click selects/activates menu items

### Commands
- `/help` — Open this help overlay
- `/status` — System vitals and memory usage
- `/session` — Active session ID, agent, and model
- `/sessions [query]` — List saved sessions
- `/resume [latest|id|number|title]` — Resume a saved session (no arg opens session menu)
- `/agents` — List registered agents and models
- `/switch <agent>` — Focus on agent (`browser`, `system`, `research`, `curiosity`, `config`, `auto`)
- `/agent model <id> <model>` — Assign model for an agent
- `/models` — Fetch available Google GenAI models
- `/persona [name]` · `/personas` — View or switch active persona
- `/skills` · `/skill:<name> [prompt]` — List skills or select/run a skill (`/skill clear` to unpin)
- `/voice [status|on|off|toggle|kokoro|piper]` — Voice status or toggle auto-speak
- `/voice listen` (or `Ctrl+Space`) — Push-to-talk
- `/voice live [on|off|toggle]` — Continuous live voice conversation
- `/voice stt [on|off|toggle]` — Enable or disable voice input
- `/daemons` · `/daemon start|stop|restart <name>` — Manage daemons
- `/mails` (or `Ctrl+E`) — Open intercepted mails
- `/logs` — Open dev logs overlay
- `/theme` — Open theme picker (`terminal`, `dark`, `light`)
- `/history` — Open prompt history search
- `/curiosity [scope]` (or `/audit [scope]`) — Run system audit & calibration
- `/quick <topic>` · `/standard <topic>` · `/deep <topic>` — Run `@research` at a specific depth
- `/extra-deep [--agents N] [--time M] <topic>` (or `/extreme`, `/council`) — Parallel Research Council
- `/clear` — Clear conversation pane
- `/exit` · `/quit` — Quit TUI
