# Review — Me2 Alpha Intro

## Creative calls

- **Storyline built:** "One task, two surfaces" — a single real mock-mode Me2 task (inbox triage → plan → HITL approval → confirmation) runs on the actual web UI, then continues as the same approval flow inside Telegram. Hook and claim are kinetic type on the app's own amber halftone ground; the real product carries every proof beat.
- **Storylines not built (for reference):** (1) "Before / after" — a cluttered desktop of tabs collapsing into one Me2 window; (2) "Night shift" — a time-lapse of background daemons and memory entries working while the user sleeps. Both were dropped because they would need product surfaces the alpha cannot show cleanly yet.
- **Look:** taken from the app itself — warm near-black `#070605`, the app's amber halftone dot field, `Outfit` + `Plus Jakarta Sans`, one amber accent per frame. Telegram world switches to its own dark navy `#0B141E` and Telegram bubble colours.
- **Real footage:** the web beat is a live 2560×1440 Playwright capture of `apps/web` running with `VITE_USE_MOCKS=true` — real home screen, real conversation, real "Reasoning" accordion, real approval card ("Needs 1-Click OK" → "Approved"), real confirmation line. The cursor is a visible overlay so the screen recording reads at 1080p.
- **Telegram:** there was no Telegram Desktop / phone capture in the repo and no bot session was used. The Telegram beat is a faithful recreation of the adapter's dark chat surface using the adapter's own message shape (`⚠️ Approval Required`, `Tool: calendar_create_event`, `✅ Approve / ❌ Deny` inline keyboard, edited `✔ Decision recorded: Approved`, final chat reply) and the real Me2 orb as the bot avatar. It is labelled as a recreation here and in the delivery note; it is not a live Telegram screen recording.
- **Sound:** music bed "Deliberate Thought" by Kevin MacLeod (incompetech.com, CC BY 4.0), 137.9 BPM, started at file 3.48 s so its peak (~35–37 s in the file) lands on the end-card mark at 31.5–33.5 s. SFX: three cursor clicks (Mixkit 1109/1117/2577), an inline-keyboard tap (1109), a soft reply pop (Mixkit 3005), three transition whooshes (Mixkit 1492/1491/1490). All SFX sit on one lane; the bed sits on its own lane.

## What was measured and inspected

- `check --json`: **ok: true** — lint, runtime, layout, motion, contrast, audio all pass with 0 errors / 0 warnings. Craft: 1 kept warning (below).
- `snapshot --review`: beat sheet, seam strips for all 4 cuts, and the 360 px phone sheet were opened and reviewed; seam fixes applied (hook exit held to 3.48 s, Telegram whip now enters already in frame, claim iris already open at 26.10 s, end-card logo visible from frame 0, "Ask once." word gap fixed).
- Snapshot ranges inspected for the main moves: home→chat punch (5.2–6.1 s), web→Telegram whip (15.3–16.1 s), Approve tap + message edit (22.3–23.3 s), end-card entrance (29.5–30.9 s).
- Final render `assets/renders/me2-intro-master.mp4`: 1920×1080, 30 fps, 34.800 s, H.264 High / yuv420p, 9.64 Mbps, 41.9 MB; AAC 48 kHz stereo.
- Audio on the rendered file: **integrated −16.0 LUFS**, short-term max −11.9 LUFS, sample/true peak **−1.6 dBFS**, no clipping. Measured with `hyperframes audio`, not heard. Strong onsets detected on the reasoning click (8.93 s), approve click (12.21 s) and Telegram reply pop (23.86 s); the whooshes and card/tap clicks are present around 3.0 s, 5.5 s, 15.3 s, 22.6 s and 25.6 s.

## Warnings kept on purpose

- `line_unread` on `#msg-final`: "Calendar reminder added for tomorrow at 10:00 AM" holds 2.2 s on the phone before the camera zooms through the avatar. It is a payoff message, it is also carried by the left-hand copy ("Calendar updated from Telegram."), and the camera move starts only after the reply has landed. Kept as a deliberate hold.
- The renderer prints a compiler note that `assets/captures/web-flow.webm` has sparse keyframes; preview seeking may be slightly slower, render quality is unaffected.

## Weakest shot / next with more time

- **Telegram (15.66–26.10 s)** — the phone is a rebuild, not a live capture. With a real Telegram Desktop or phone recording from the running bot, this beat could be replaced frame-for-frame in `compositions/telegram.html` or swapped for a `<video>` clip.
- **Hook (0–3.48 s)** — the type-only opening is intentionally quiet; a 0.5 s flash of the real approval card before the typed hook could make the first two seconds even stronger on a silent feed.
- **Web home (3.5–5.3 s)** — the UI is captured at 2560×1440 and scaled to 75%, so the home card copy is small on 360 px phones until the camera punches into the chat at 5.5 s. Captions carry it.
- No 4:5/9:16 video cut was produced (a true reflow of the wide UI would need its own scene layouts). The square 1080×1080 poster and 16:9 poster are included for feed thumbnails; the 16:9 master is the delivery video.

## Files

- Master: `assets/renders/me2-intro-master.mp4`
- Posters: `assets/renders/me2-intro-poster.png` (1920×1080), `assets/renders/me2-intro-poster-square.png` (1080×1080)
- Source: `index.html`, `compositions/{hook,web,telegram,claim,endcard}.html`, `SPEC.md`
- Captures: `assets/captures/` (stills + cursor recording from the live web UI)
- Post copy: `POST.md`
