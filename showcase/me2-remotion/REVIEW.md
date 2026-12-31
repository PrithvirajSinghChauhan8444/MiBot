# Review — Me2 90s Film (Remotion)

## Creative calls

- **Rebuilt from scratch in Remotion** (the HyperFrames cut in `showcase/me2-intro/` is left untouched as the earlier 35s version).
- **Light, cool, non-orange direction:** `#F5F5F7` canvas, ink `#0B0F19`, one hero blue `#0A84FF`, green only for approvals/success, helper accents taken from the real Me2 mascot palette. Inter for display/body, Outfit for the end-card wordmark. No orange hero, no dark void.
- **Apple-style moments:** every scene has one hero object (Boss orb, workspace window, Mascot Lab window, Schedule board, artifact deck, watcher chat, browser form, device stack, phone, voice orb), shows one main change, arrives with spring/blur and holds its after-state ≥ 1.2 s. Copy is kept to short lines.
- **3D / spatial camera:** every scene sits in a `perspective: 2300px` 3D world with eased `rotateX/rotateY/scale` camera moves on its own keyframe track. The real light-mode UI sits inside glass browser windows at depth with shadow/gloss layers, while feature context floats around it as glass cards with `translateZ` parallax. Key camera beats: zoom/pan from home to chat to approval card to full zoom-out workspace reveal; orbit around Mascot Lab while morphing; overview → week; artifact cards lifting out of the page in z-space; lateral slide between Gmail watcher and Scheduler; browser → computer-use stack.
- **Real UI + illustration balance:** real light-mode captures are used for the workspace flow, Mascot Lab customizer + lineup, Schedule overview/week, Artifacts, Gmail Watcher detail, and Scheduler Daemon detail. The Telegram phone, browser-control portal, computer-use desktop/phone, and voice orb are original Remotion illustrations (labelled as such in the README/POST); the Telegram copy follows the adapter's real approval message and button language.
- **Sound:** Kevin MacLeod "Deliberate Thought" (CC BY 4.0) bed + Mixkit clicks/whooshes/pop + synthesized riser/impact/tick. Final mix built externally with a Python + ffmpeg filter graph, then two-pass loudnorm to −14 LUFS and muxed into the video.

## What was measured and inspected

- **Final file:** `out/me2-intro-v2.mp4` — 1920×1080, 30 fps, 90.000 s, H.264 High / yuv420p, ~8.33 Mbps, AAC 48 kHz stereo, 93.7 MB.
- **Loudness (ffmpeg ebur128):** integrated **−13.9 LUFS**, true peak **−1.1 dBFS**, LRA 3.8 LU, no clipping (two-pass loudnorm applied to the raw mix). **Measured, not heard.**
- **Render settings:** Remotion 4.0.553, `--codec h264 --crf 16 --pixel-format yuv420p --concurrency 6`, system Chromium `/usr/bin/chromium`.
- **Visual QA:** 40 extracted frames across the whole film in two contact sheets, plus boundary-frame sheet across all ten scene cuts, plus full-size stills for every scene before/after fixes. Fixes applied after inspection:
  - Workspace video zoom transform (origin/base scale) so the approval card/card confirmation stay visible and centered.
  - Headline copy fixed: "It plans." → "It asks." → "It's done." with staggered overlap.
  - Browser control headline no longer wraps into its subcopy; Tabby card/chips spacing fixed.
  - Computer use: "Move to Documents" single-line button, Clicky badge no longer clipped, phone tap target moved onto the Pay bill checkbox.
  - Telegram: Chatty card no longer overlaps copy; cursor target fixed to the Approve button; second typing/final bubble spacing fixed.
  - Gmail watcher: envelope tray moved clear of the chips.
  - Scheduler: zoom center moved left so "Scheduler Daemon" is no longer cut.
  - Voice: copy shortened to two lines; composer/voice-card crops no longer overlap chips; reply card moved inside frame.
  - Hook: prompt pill widened so text wraps cleanly; highlight rings removed (they overlapped labels), active agent labels tint blue instead.
  - Transitions: removed repeated white-out/white-in dips between internal cuts; kept white flashes only for Hook→Workspace and Voice→EndCard. Reduced entry delays in new scenes so no cut lands on an empty frame.
  - Audio SFX list corrected against the final click timings and rebuilt externally (the first in-Remotion SFX pass had early browser-control click timings).
- **Poster frames:** `out/me2-intro-poster.png` (1920×1080) and `out/me2-intro-poster-square.png` (1080×1080 crop) extracted from the held end card at 88.6 s.

## Warnings / remaining limits

- **16:9 only** — no 4:5 or 9:16 video reflow was produced. The square poster is a center crop and clips the outer two agents slightly.
- **Illustrative scenes:** Telegram, browser-control, computer-use and voice-orb scenes are original graphics, not live screen recordings. The real app captures cover workspace, Mascot Lab, Schedule, Artifacts, Gmail Watcher and Scheduler.
- **Voice / audio not auditioned:** mix levels and loudness were measured; human listening was not possible in this environment.
- **Hook roster icons** are SVG recreations of the real Mascot Lab shapes/eyes/colors, not pixel copies of the 3D canvas rendered in the app (the real lineup page is shown in the Agent Creator scene).
- **Render time:** ~14 min at default concurrency, ~4–5 min at `--concurrency=6` on this machine.

## Weakest shot / next with more time

- **Computer-use desktop/phone scene (63.8–70 s)** — the illustrative desktop file-move and phone reminder are clean but simple; a real capture of Clicky driving the actual desktop would be stronger.
- **Voice scene** — orb and waveforms read well, but adding an actual short TTS voice clip (e.g. a 3 s line from the response) would sell audio-to-audio more than silent waveform bars.
- **End card** — agent row is a little small; enlarging by ~15% or adding names on hover would give the cast a stronger final beat.


---

# Review — Fast Cut (48.8 s, `Me2Fast`)

The 90 s master (`out/me2-intro-v2.mp4`) is kept unchanged. The fast cut is a new composition and file: `out/me2-intro-fast.mp4`.

## What changed versus the 90 s film

- **Pacing:** 48.8 s total, 8 scenes, 1.3× workspace playback, six 0.43 s real-UI flashes, fast task-stream wall; runtime audio bed trimmed to 48.9 s.
- **Real-life-like UI for the requested parts:**
  - Browser: realistic Chrome frame (traffic lights, two tabs, nav buttons, lock/omnibox URL, star, extensions, profile, menu) + Northwind expense-claim app with two-column form/summary/recent claims; live typing/clicking animations and a Me2-style `browser_submit` approval dialog.
  - Mobile control: realistic Pixel-style Android phone with Material 3 Tasks app (status bar, punch-hole camera, chips, task cards, progress checkboxes, FAB, snackbar, gesture pill), animated touch indicator and side action log + counters.
  - Telegram: Telegram Desktop-style window with traffic lights, search pill, 8-chat sidebar (selected row blue, avatars, unread badges, timestamps), patterned wallpaper, chat header with verified bot badge, outgoing green bubble with time/ticks, incoming white bubbles with inline Approve/Decline buttons, message edit, typing dots, and input bar; real Chatty card.
- **System handling beat:** new real light-mode capture `public/clips/system-flow.mp4` (home → "Organize & read files" → Downloads scan reply → "Move 9 sorted files into ~/Documents" approval → Approve & Run → confirmed), plus capability chips and a terminal card showing a command moving from "Waiting for your approval" to "Approved — running safely". No specialist agent name is highlighted in copy.
- **Breadth:** `FastMore` flashes six other live UI interactions (Schedule dropdown, Artifacts, Gmail watcher, Scheduler, Mascot Lab Random, Voice settings) and then streams 12 real one-click tasks from `helpers.ts` around "Not just one trick." → "One assistant. Many jobs." with a capability list (inbox, calendar, browser, files, desktop, phone, Telegram, voice, GitHub, research).
- **Live UI interactions added:** workspace recording, system recording, all six FastMore flashes use real cursor recordings, plus custom live interactions in the browser form/submit/approve, Android two-tap task completion, and Telegram approve/edit/reply.

## Measured / inspected

- `out/me2-intro-fast.mp4`: 1920×1080, 30 fps, **48.800 s**, H.264 High, ~8.44 Mbps, 51.5 MB, AAC 48 kHz stereo.
- Audio (`ffmpeg ebur128`): **−13.9 LUFS** integrated, true peak **−1.3 dBFS**, LRA 4.2 LU, no clipping. Measured, not heard.
- Visual QA: 42-frame contact sheets across the cut; full-res stills at key beats before final render. Fixes applied before render: FastSystem terminal card no longer overlaps chips and command fits; FastBrowser Category chips moved from below Receipt to their row; FastMobile headline/sub no longer overlap, counter card fits one line, FAB lifts above snackbar, tap targets aligned to checkbox centers; FastMore Schedule flash switched to a rich Overview segment (no blank transition frame); FastHook roster arrival sped up and exit zoom delayed slightly; FastTelegram shadow string build fix.
- Poster frames: `out/me2-intro-fast-poster.png` and `-square.png` from the held end card at 47.4 s.

## Remaining limits

- Browser portal, Android Tasks app and Telegram window are high-fidelity original UI recreations, not captures of live third-party apps; workspace/system/FastMore flashes are real Me2 app captures.
- Mobile control beat shows an Android Tasks app (no physical device/emulator was available; `adb` exists but no emulator/device is attached). iOS uses the same mobile-mcp capability but is not shown separately.
- 16:9 only; square poster clips the outer agents slightly.
