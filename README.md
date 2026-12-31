<p align="center">
  <img src="docs/assets/banner.png" alt="Me2 — your everyday personal assistant" width="100%" />
</p>

<p align="center">
  <strong>Everyday tasks, handled — with your say-so.</strong><br/>
  An everyday personal assistant that plans real tasks, uses focused helper agents, and pauses for your approval before anything risky.
</p>

<p align="center">
  <a href="showcase/me2-remotion/out/me2-intro-fast.mp4"><img src="docs/assets/intro-poster.jpg" alt="Play the Me2 intro film" width="100%" /></a>
</p>

<p align="center">
  <video src="showcase/me2-remotion/out/me2-intro-fast.mp4" poster="docs/assets/intro-poster.jpg" controls muted playsinline width="100%"></video>
</p>

<p align="center">
  <a href="showcase/me2-remotion/out/me2-intro-fast.mp4">Open the MP4 directly</a>
  &nbsp;·&nbsp;
  <a href="docs/ARCHITECTURE.md">Architecture</a>
  &nbsp;·&nbsp;
  <a href="docs/PRODUCT.md">Product</a>
  &nbsp;·&nbsp;
  <a href="config/README.md">Configuration</a>
</p>

<p align="center">
  <img alt="Go" src="https://img.shields.io/badge/Go-1.27%2B-00ADD8?logo=go&logoColor=white" />
  <img alt="Python" src="https://img.shields.io/badge/Python-3.10%2B-3776AB?logo=python&logoColor=white" />
  <img alt="React" src="https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white" />
  <img alt="Status" src="https://img.shields.io/badge/status-alpha-F0A23C" />
</p>

---

## What is Me2?

Me2 is a personal assistant that lives on your computer. You state a goal in plain language — or click a quick action — and it breaks the work into steps, brings in the right specialist agents, uses real tools across your apps and machine, and stops for a one-click approval before sending messages, changing files, submitting forms, or running commands.

It is **local-first in how it runs and acts**: the control plane, tools, watchers, and workspace live on your machine, while the model engine can talk to cloud providers or run against local Ollama models.

> **Me2 is in alpha.** The main flows work, the edges are still rough, and some things will change. It is built in public.

*Intro film music: "Deliberate Thought" by Kevin MacLeod (incompetech.com), licensed under CC BY 4.0.*

---

## What Me2 does

- **Plans, then acts** — a Boss agent (Layer 2 Manager) breaks requests into a task DAG; specialist workers execute the steps and report back.
- **Asks before it acts** — zero-trust Human-in-the-Loop gatekeeper checks every tool call against risk policies. Read-only work runs instantly; sending email, moving files, browser form submits, system commands and other high-impact actions wait for your explicit OK.
- **Workspace for the whole day** — light-mode React workspace with chat, task plans and reasoning, **Schedule** (calendar, tasks, classroom), **Artifacts & Files**, notifications, daemons, helpers, memory, connections, evals and configuration.
- **Surfaces** — runs on Linux, macOS and Windows, with a Bubble Tea TUI, terminal REPL, single-prompt CLI, Telegram bot daemon, and the web workspace.
- **Telegram control** — chat with Me2, get streamed progress and approve tasks from inline buttons. A separate Telegram personal helper reads unread chats, transcribes voice notes, and drafts replies for review.
- **Handles the system** — sorts and reads local files, parses PDF/DOCX/XLSX documents, transcribes audio with faster-whisper, and runs system commands only with approval. Sources live in `backend/src/tools/`.
- **Browser, desktop and phone control** — Playwright browser automation (portals, forms, screenshots), Linux desktop control via agent-desktop with Hyprland fallback, and Android/iOS control via mobile-mcp.
- **Background daemons** — proactive Gmail watcher with its own private triage chat, scheduler daemon with cron-style routines and recent runs, tmux long-running command supervision, session governor and priority queue.
- **Artifacts** — work results become reports, parsed PDFs, diagrams, and transcripts saved to your Artifacts folder, shareable to Telegram.
- **Memory** — 3-tier memory vault (profile → connected accounts → episodic) with SQLite + FAISS retrieval and session reflection.
- **Voice** — local neural TTS via Kokoro / Piper, microphone STT, and live audio-to-audio conversations with Gemini Live when enabled.
- **Agent creator (Mascot Lab)** — give every agent its own look: shape, color and eyes, then preview the full lineup.
- **MCP connections** — optional plugins for YouTube transcripts, Excalidraw diagrams, Playwright, Fetch, tmux and GitHub, configured from the Connections panel.

### The agent roster

Me2 ships with 12 enabled agents: one Boss and 11 specialists.

| Agent | Handle | Focus |
| --- | --- | --- |
| **Boss** | `@me2` | Plans and coordinates the right helpers |
| **Busy** | `@productivity` | Gmail triage, replies, Calendar, Tasks, Classroom |
| **Sniff** | `@research` | Live web research and cited summaries |
| **Tabby** | `@browser` | Browser automation, forms, portals, snapshots |
| **Gremlin** | `@system` | Local files, PDFs/sheets, voice notes, system tools |
| **Brain** | `@memory` | Preferences, rules and account context |
| **Nosy** | `@curiosity` | Learns routines, folders and apps |
| **Hubby** | `@github` | Repos, PRs, issues and CI checks |
| **Clicky** | `@computer_use` | Linux desktop and Android/iOS app control |
| **Chatty** | `@telegram_personal` | Telegram chat triage, voice notes, reply drafts |
| **Tweak** | `@config` | Models, configuration and safety policies |
| **Shorty** | `@summarizer` | Concise wrap-ups and structured briefings |

---

## Screenshots

<table>
  <tr>
    <td width="50%"><img src="docs/assets/workspace.jpg" alt="Me2 light-mode workspace with task plan and approval card" /></td>
    <td width="50%"><img src="docs/assets/schedule.jpg" alt="Me2 Schedule page" /></td>
  </tr>
  <tr>
    <td><img src="docs/assets/mascot-lab.jpg" alt="Me2 Mascot Lab lineup" /></td>
    <td><img src="docs/assets/connections.jpg" alt="Me2 Connections page with voice and MCP settings" /></td>
  </tr>
  <tr>
    <td><img src="docs/assets/artifacts.jpg" alt="Me2 Artifacts page" /></td>
    <td><img src="docs/assets/gmail-watcher.jpg" alt="Me2 Gmail Watcher triage chat" /></td>
  </tr>
</table>

---

## Architecture

Me2 is a polyglot system split into **7 layers**, with the Go control plane owning sessions, scheduling, tools and safety, and the Python cognitive plane owning planning, memory and specialist workers. They communicate over anonymous OS pipes using NDJSON RPC.

```text
Layer 1  Adapters & Gateway (Go)         CLI · TUI · Telegram · Web · Gateway core
Layer 2  Orchestrator (Go + Python)      Session host · Manager (Boss) · DAG scheduler · Safety gatekeeper
Layer 3  Native Tool Engine (Go)         Filesystem · shell · git · process · network · Hyprland
Layer 4  Anonymous Stdio Bridge          Kernel pipes · NDJSON RPC · no open ports
Layer 5  Memory Layer (Python)           Profile · accounts · episodic vault · reflection
Layer 6  Specialist Workers (Python)     ReAct workers under backend/src/agents/
Layer 7  Model Engine (Python)           Gemini · Claude · OpenAI · OpenCode · Groq · OpenRouter · Ollama
```

The **Manager agent lives only in Layer 2** (`backend/src/orchestrator/manager/`) and has zero leaf tools. Workers live in Layer 6 (`backend/src/agents/`) and are auto-discovered. Tool risk and per-tool approval requirements live in `config/safety_policies.json`; agent manifests live in `config/agents.json`.

For the full contracts, invariants and data flow, see [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

---

## Getting started

### Prerequisites

- **Go** 1.27+ (see `backend/go.mod`)
- **Python** 3.10+
- **Node.js** 20+ and npm (web workspace)
- Optional: Playwright browsers for browser automation (`playwright install chromium`), `tmux`, `uv`, `npx` for optional MCP plugins
- An API key for at least one model provider, or a local [Ollama](https://ollama.ai) instance

### 1. Install

```bash
git clone https://github.com/PrithvirajSinghChauhan8444/MiBot.git
cd MiBot

python3 -m venv .venv
source .venv/bin/activate          # Windows: .venv\Scripts\activate
pip install -r backend/requirements.txt

cp config/.env.example config/.env
# edit config/.env with your provider key(s) and preferences

cd apps/web && npm install && cd ../..
```

Optional Playwright browser for automation:

```bash
.venv/bin/playwright install chromium
```

### 2. Run

From the repository root:

```bash
./run.sh            # dev: Go backend on :8080 + Vite web workspace on :5173
./run.sh --prod     # build the frontend and serve everything from Go on :8080
./run.sh --tui      # launch the terminal TUI with background web server
```

Or use the CLI directly:

```bash
cd backend
go run ./cmd/assistant                       # streaming terminal REPL
go run ./cmd/assistant --tui                 # full-screen TUI
go run ./cmd/assistant --prompt "Triage my inbox and plan my week"
go run ./cmd/assistant --plan-only --prompt "Organize my Downloads folder"
go run ./cmd/telegram                        # Telegram bot daemon (configure token first)
```

### 3. Web workspace in mock mode

The frontend can run standalone with realistic seeded local state — useful for UI work and demos without a backend:

```bash
cd apps/web
VITE_USE_MOCKS=true npm run dev
```

### 4. Tests

```bash
make test           # Go + Python suites
make test-go        # cd backend && go test ./src/...
make test-py        # cd backend && ../.venv/bin/pytest
make build-web      # frontend type-check + production build
make build          # build bin/assistant
```

---

## Configuration

Everything lives under `config/`:

| File | Purpose |
| --- | --- |
| `config/.env` | Provider keys, default model, system password, Telegram token, voice and browser options |
| `config/agents.json` | Agent manifests, names, model overrides, iteration limits |
| `config/safety_policies.json` | Tool risk classification and approval rules |
| `config/system.json` | Runtime settings: scheduler, watcher, model thinking budgets, workspace |
| `config/mcp_servers.json` | Optional MCP plugin registrations |
| `config/speech.json` | Local TTS (Kokoro / Piper), STT and voice presets |
| `config/mascots.json` | Agent appearance designs and assignments |

Start from the `.example` files and see [`config/README.md`](config/README.md) for every option.

---

## Project layout

```text
backend/                 Go control plane + Python cognitive plane
  cmd/assistant/         main CLI / TUI / web server entry
  cmd/telegram/          Telegram bot daemon entry
  cmd/bench/             developer bench and diagnostics
  src/adapters/          CLI, TUI, Telegram, web adapters (Layer 1)
  src/gateway/           gateway contracts and streaming core
  src/orchestrator/      host, controller, manager, scheduler, safety (Layer 2)
  src/tools/             native Go tools (Layer 3)
  src/memory/            memory vaults and retrieval (Layer 5)
  src/agents/            specialist Python workers (Layer 6)
  src/models/            LLM provider adapters (Layer 7)
  tests/                 Python pytest suite
apps/web/                React + Vite + TypeScript + Tailwind workspace
  src/features/          workspace, schedule, artifacts, helpers, memory, daemons,
                         integrations, config, mascot-lab, evals
config/                  runtime configuration and policy files
docs/                    architecture, product, design and guides
showcase/me2-remotion/   intro film project (Remotion) + rendered intro
scripts/                 helper scripts
```

---

## Status & roadmap

**Current (alpha):** web workspace, TUI/CLI/Telegram surfaces, DAG planning with 12 agents, HITL approval gate, Gmail watcher and scheduler daemons, local files and document parsing, browser and computer-use control, artifacts, memory vault, local + live voice, MCP plugins, Mascot Lab, safety/config panels.

**Known alpha limits:** rough edges in the UI, some agents/tools are stronger than others, integrations depend on your own credentials, and not every flow has been hardened for everyday users yet. Browser, desktop and mobile control are powerful but intentionally gated behind approvals.

**Next:** tighter onboarding and configuration flows, more end-to-end reliability and tests, richer mobile companion experience, and continued polish across the workspace.

---

## Documentation

- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — 7-layer design, invariants, IPC bridge, scheduler and safety model
- [`docs/PRODUCT.md`](docs/PRODUCT.md) — product positioning, users and core workflow
- [`docs/DESIGN.md`](docs/DESIGN.md) — workspace visual system and schedule/artifacts design rules
- [`docs/MCP_AGENT_DEVELOPMENT_GUIDE.md`](docs/MCP_AGENT_DEVELOPMENT_GUIDE.md) — adding MCP tools and agents
- [`guide/README.md`](guide/README.md) — agent, tool and adapter development guides
- [`config/README.md`](config/README.md) — configuration reference

---

## Credits

Built with Go, Python, React, Vite, Tailwind CSS, Framer Motion, Playwright, MCP, and local Ollama / Kokoro / Piper support. Intro film made with Remotion.
