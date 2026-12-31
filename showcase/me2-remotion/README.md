# Me2 — Product Intro Film (Remotion)

A 90-second light-mode product film for Me2, built with **Remotion** following the Apple-style and Remotion motion-graphics rules: real UI captures inside 3D glass surfaces, a shared camera rig, spring physics, grain + grade, and a beat-synced sound mix.

## Deliverables

| File | What it is |
| --- | --- |
| `out/me2-intro-v2.mp4` | 90 s full tour — 1920×1080, 30 fps, H.264 + AAC (−13.9 LUFS) |
| `out/me2-intro-fast.mp4` | **Fast cut** — 1920×1080, 30 fps, 48.8 s, H.264 + AAC (−13.9 LUFS) |
| `out/me2-intro-fast-poster.png` / `-square.png` | Fast-cut posters from the end card |
| `out/me2-intro-poster.png` | 1920×1080 end-card poster |
| `out/me2-intro-poster-square.png` | 1080×1080 social poster |
| `POST.md` | LinkedIn / social copy + required music credit |

## Story beats

| Time | Scene | What happens |
| --- | --- | --- |
| 0:00–0:09 | `HookSplit` | One request appears under blue Boss; Boss shivers and splits into all 12 real Me2 specialist agents filling the frame (real mascot colors, shapes, eyes, handles) |
| 0:09–0:24.5 | `Workspace` | Real light-mode workspace recording: quick action → chat → Reasoning plan → approval card → Approve & Run → confirmed. Live task rail mirrors the 3 steps; camera punches in on the approval and zooms out to reveal the spatial workspace (Schedule / Artifacts / Agents chips) |
| 0:24.5–0:34.5 | `AgentCreator` | Real Mascot Lab recording: Customize look → random morphs of shape, color and eyes on Boss → real 12-agent Lineup wall |
| 0:34.5–0:41.5 | `Schedule` | Real Schedule page, Overview → Week interaction; floating event cards (Morning Focus Block, Project Demo Sync, Dentist Checkup) + counters 4 upcoming / 3 tasks / 2 classes |
| 0:41.5–0:47.5 | `Artifacts` | Real Artifacts page in the back; four real artifact files lift out as glass cards with Share to Telegram action |
| 0:47.5–0:58 | `GmailWatcher` + `Scheduler` | Real Gmail Watcher private triage chat with incoming-mail motion; real Scheduler Daemon (2 scheduled · 46 runs, cron strings) + tmux long-running commands card |
| 0:58–1:10 | `BrowserControl` + `ComputerControl` | Illustrated browser automation: typing, checkbox, Submit → Approval required modal → Approve & Run → snapshot saved (Playwright + real Tabby card); then Clicky controlling a desktop file move and a phone reminder via agent-desktop / mobile-mcp / Hyprland fallback (real Clicky card) |
| 1:10–1:17 | `Telegram` | Phone chat with Me2 Bot: request → approval bubble → tap Approve → done; real Chatty @telegram_personal card and capabilities |
| 1:17–1:24 | `Voice` | Voice orb waveform listening → thinking → speaking, user + reply cards, real composer Live dock and Local Neural Voice settings crops (Gemini Live audio-to-audio, Kokoro / Piper) |
| 1:24–1:30 | `EndCard` | Blue Boss mark + Me2 wordmark, tagline, Alpha + Web workspace / Telegram / Voice chips, all 12 agents in a breathing row |

## Fast cut (48.8 s, composition `Me2Fast`)

A faster, broader version built alongside the 90 s film (which is kept unchanged):

| Time | Scene | What happens |
| --- | --- | --- |
| 0–4.2 s | `FastHook` | Boss orb + request; faster shiver → 12-agent burst; white flash into workspace |
| 4.2–12.9 s | `FastWorkspace` | Real workspace recording at 1.3×: click quick action → plan → approval → Approve & Run → green confirmation; live task rail + zoom-out chips |
| 12.9–18.1 s | `FastSystem` | Real "Organize & read files" flow: scan Downloads → approval "Move 9 sorted files into ~/Documents" → Approve & Run → confirmed. Chips cover folders/files, PDF/Word/Sheets, voice notes → text, and shell commands (ask first); includes a terminal card that flips from waiting to approved |
| 18.1–24.1 s | `FastMore` | Six live UI flashes (Schedule view menu, Artifacts, Gmail watcher, Scheduler, Mascot Lab Random, Voice settings) then a 3D stream of 12 real one-click tasks around "Not just one trick." → "One assistant. Many jobs." |
| 24.1–31.3 s | `FastBrowser` | **Real-life-like Chrome window** (tabs, toolbar, omnibox, extensions, profile) with a realistic Northwind expense-claim web app. Cursor types Cardholder/Merchant/Amount, selects Meals, clicks Submit → Me2 approval card (`browser_submit`) → Approve & Run → Claim NW-48213 submitted + toast |
| 31.3–37.4 s | `FastMobile` | **Real-life-like Android Tasks UI** in a Pixel-style phone: Material 3 chips, task cards, FAB, snackbar. Touch indicator taps "Pay electricity bill" then "Submit expense report"; counter 0→2; side log lists each tap/verification; mobile-mcp capability chips |
| 37.4–44.1 s | `FastTelegram` | **Real-life-like Telegram Desktop-style window**: sidebar search + 8 chats with avatars/unread badges, patterned wallpaper, header, bubbles, inline Approve/Decline buttons, typing dots, input bar. User asks → approval bubble → cursor clicks Approve → message edits to "✔ Decision recorded: Approved" → final reply. Real Chatty @telegram_personal card at left |
| 44.1–48.8 s | `EndCard` | Me2 mark, tagline, Alpha/Web workspace/Telegram/Voice chips, all 12 agents |

Render:

```bash
npx remotion render src/index.ts Me2Fast out/me2-intro-fast.mp4 \
  --codec h264 --crf 16 --pixel-format yuv420p \
  --browser-executable=/usr/bin/chromium --concurrency=6
```

Then mux the external audio mix (`/tmp/opencode/mix_fast_audio.py` pattern; −13.9 LUFS) with `-c:v copy -c:a aac -b:a 320k -shortest`.

## Project structure

```
src/
  index.ts / Root.tsx / Film.tsx   composition entry (Me2Film, 2700 frames @ 30 fps, 1920×1080)
  theme.ts                         colors, fonts, eases, springs, shadows
  timeline.ts                      scene ranges + click timings
  AudioMix.tsx                     music bed + SFX event list (90 s film)
  timeline-fast.ts                 scene ranges for the 48.8 s fast cut
  FastFilm.tsx                     fast-cut scene stack (composition `Me2Fast`)
  scenes/Fast*.tsx                 FastHook, FastWorkspace, FastSystem, FastMore,
                                   FastBrowser, FastMobile, FastTelegram
  fonts.tsx                        local Inter / Outfit / Plus Jakarta Sans loader
  lib/motion.ts                    clamped eased interpolation, springs, blink helper
  data/agents.ts                   real Me2 agent roster (names, handles, colors, shapes, eyes)
  components/
    Backdrop.tsx                   mesh + grid + dots + grade + grain + vignette
    AgentGlyph.tsx                 SVG agent characters with real shape/eye variants + blinking/breathing
    BrowserWindow.tsx              glass browser chrome
    ChromeFrame.tsx                realistic Chrome window for the browser-control beat
    Icons.tsx                      custom SVG icons (no emoji)
    ui.tsx                         GlassPanel, WordReveal, CursorArrow, zoomTransform, Kicker, Chip
  scenes/                          HookSplit, Workspace, AgentCreator, Schedule, Artifacts,
                                   GmailWatcher, Scheduler, BrowserControl, ComputerControl,
                                   Telegram, Voice, EndCard
public/
  captures/                        Playwright stills from the real light-mode Me2 web app + real agent card crops
  clips/                           Playwright cursor recordings re-encoded to 30fps H.264
  fonts/                           Inter, Outfit, Plus Jakarta Sans (woff2)
  icons/                           real MCP plugin icons + Me2 mark
  music/                           bed-90.mp3 (trimmed from Kevin MacLeod "Deliberate Thought")
  sfx/                             clicks, pop, whooshes, synthesized riser / impact / tick
```

## Render

```bash
cd showcase/me2-remotion
npm install
npx remotion render src/index.ts Me2Film out/me2-intro-v2.mp4 \
  --codec h264 --crf 16 --pixel-format yuv420p \
  --browser-executable=/usr/bin/chromium
```

Interactive preview: `npx remotion studio src/index.ts`.

## How UI assets were captured

`apps/web` was served with mock data (`VITE_USE_MOCKS=true npm run dev -- --port 5199`) and captured with Playwright in light mode at 2560×1440 for stills and 1920×1080 for videos. The recordings include a cursor overlay; clicks and timings are stored in `src/timeline.ts` and aligned to the cursor recordings.

The Telegram phone, browser-control portal, computer-control desktop/phone, and voice orb are original illustrative scenes drawn in Remotion (labelled illustration; the Telegram copy follows the real adapter message shape). All other features use real light-mode captures of the running Me2 UI.

## Credits & licenses

- **Music:** "Deliberate Thought" by Kevin MacLeod (incompetech.com), licensed under Creative Commons Attribution 4.0 — https://creativecommons.org/licenses/by/4.0/. **Attribution is required when publishing** (included in `POST.md`).
- **SFX:** Mixkit free UI clicks/whoosh/pop (Mixkit License) + synthesized riser/impact/tick/whoosh (original, generated in-project).
- **Fonts:** Inter, Outfit, Plus Jakarta Sans — SIL Open Font License.
- **Brand/assets:** captured from this repository's `apps/web` UI and public mascot definitions; MCP icons from `apps/web/public/mcp-icons`.
