# Me2 — Alpha Intro Film

35-second product intro for Me2 (web workspace + Telegram adapter), built with HyperFrames.

## Deliverables

| File | What it is |
| --- | --- |
| `assets/renders/me2-intro-master.mp4` | 1920×1080, 30 fps, 34.8 s, H.264 + AAC — the master video |
| `assets/renders/me2-intro-poster.png` | 1920×1080 end-card still (video thumbnail / link preview) |
| `assets/renders/me2-intro-poster-square.png` | 1080×1080 crop for square social posts |
| `POST.md` | Ready-to-paste LinkedIn / social copy with music attribution |

The master is 16:9 (best for LinkedIn desktop feed, YouTube, README embeds). A true 4:5 / 9:16 cut would need its own scene reflow and is not included.

## Preview and re-render

From this folder:

```bash
# check composition (lint, runtime, layout, motion, contrast, craft, audio)
node /home/prit/.agents/skills/hyperframes/scripts/plugin-cli.mjs check

# optional Studio preview
node /home/prit/.agents/skills/hyperframes/scripts/plugin-cli.mjs preview --background

# render
node /home/prit/.agents/skills/hyperframes/scripts/plugin-cli.mjs render \
  -o assets/renders/me2-intro-master.mp4 --fps 30 --quality delivery --video-frame-format png
```

(If HyperFrames is installed globally as `hyperframes`, plain `hyperframes check` / `hyperframes render` works too.)

## Structure

- `index.html` — root composition, scene hosts, audio lanes, brand variables
- `compositions/hook.html` — kinetic hook on the halftone ground
- `compositions/web.html` — live web UI capture with camera moves and captions
- `compositions/telegram.html` — Telegram dark chat scene (recreation)
- `compositions/claim.html` — "On your desktop. In your pocket."
- `compositions/endcard.html` — real Me2 mark, tagline, alpha line
- `assets/captures/` — Playwright captures from `apps/web` in mock mode (`VITE_USE_MOCKS=true`):
  stills + `web-flow.webm` with cursor overlay
- `assets/fonts/` — Outfit & Plus Jakarta Sans (variable woff2, SIL OFL)
- `assets/brand/` — Me2 app icon (`apps/web/public/icons/logo-256.png`) and character renders
- `assets/music/me2-bed.mp3` — trimmed music bed
- `assets/sfx/` — trimmed UI click / pop / whoosh effects

Edit copy and colours from the Variables panel in Studio, or directly in the scene files. The end-card tagline is bound to the `tagline` variable.

## Re-capturing the web UI

The capture used the Vite dev server from `apps/web` on port 5199 with mock mode:

```bash
cd apps/web && VITE_USE_MOCKS=true npm run dev -- --port 5199 --strictPort
```

The recording script lives in the agent session (`record_flow.py` / `cursor.js`) and drives the home card → Reasoning → Approve & Run flow at 2560×1440.

## Credits & licenses

- **Music:** "Deliberate Thought" by Kevin MacLeod (incompetech.com), licensed under Creative Commons: By Attribution 4.0 — https://creativecommons.org/licenses/by/4.0/. Attribution is required when publishing; it is included in `POST.md` — keep it in the post or first comment.
- **SFX:** Mixkit free sound effects (Mixkit License — free for commercial use, no attribution required): click takes 1109 / 1117 / 2577, pop 3005, whooshes 1492 / 1491 / 1490.
- **Fonts:** Outfit and Plus Jakarta Sans (SIL Open Font License).
- **Product visuals:** captured from this repository's `apps/web` UI and public brand assets. The Telegram beat is a recreation of the Telegram adapter chat (dark Telegram styling, adapter message strings) for illustration; it is not a screen recording of the live Telegram client.
