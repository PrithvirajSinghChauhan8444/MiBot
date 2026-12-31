# Me2 — Alpha Intro Film (SPEC)

GOAL: A stranger on LinkedIn understands in one watch that Me2 is an everyday personal assistant that plans real tasks, asks before it acts, and lives on both the web workspace and Telegram.

OUTPUT: HyperFrames, 1920 x 1080, 30 fps, H.264 MP4 (+ 4:5 social crop).

TIME: 34.80 s = 1044 frames. Music: "Deliberate Thought" (Kevin MacLeod, CC BY 4.0), 137.9 BPM (beat 0.435 s, bar 1.74 s), file offset 3.48 s so the peak at 35–37 s lands on the end card.

LOOK:
- Ground: warm near-black #070605 with the app's own amber halftone dot field (#F0A23C at 40–70% alpha) from `assets/brand/dot-field.png`, plus one soft radial amber light (16% at most). Telegram world: solid #0B141E + radial navy light (#2A5E8C 22%).
- Ink: #F7F0E4; secondary #C9C0B2; muted #B9C7D6 (Telegram copy). One accent only: amber #F0A23C, on one word per line.
- Display: Outfit 700/800, 150–168 px hook with -0.045em tracking; captions 48 px Outfit 600; claim 112 px; end-card wordmark 168 px. Body: Plus Jakarta Sans 500, 32 px copy, Telegram bubbles 22 px. All real fonts shipped in `assets/fonts/`.
- Medium: the real product. Web footage is a 2560×1440 Playwright capture of the running Me2 web app (mock mode) with a visible cursor; Telegram is a working chat rendered in Telegram's dark palette because no live Telegram Desktop capture exists (stated as a recreation in the reply).
- Depth: real app shadows, phone shadow (0 50px 120px rgba(0,0,0,.65)), no glass cards, no neon, no particles. Vignette: none beyond the app's own dark edges.

OBJECTS:
- The real web app: home welcome screen, conversation view, expanded "Me2 task plan", amber "Needs 1-Click OK" approval card, green "Approved" card + confirmation reply, captured live with cursor.
- Telegram phone: 470×990 dark handset, #0E1621 chat, header "Me2 Bot" with the real Me2 orb avatar, blue outgoing bubble #2B5278, dark incoming bubble #182533, inline keyboard "✅ Approve / ❌ Deny", edited "✔ Decision recorded: Approved" and final reply.
- Brand mark: real app icon (`assets/brand/me2-logo.png`), wordmark "Me2".

MOTION:
- Enter: long-tail expo.out / power4.out 0.22–0.55 s, word blur 8 px → 0, 0.06–0.12 s stagger.
- Move/camera: power2.inOut 0.38–0.55 s; punch-ins are single tweens on the camera wrapper (scale + translate, computed from source centre).
- Exit: power2.in / power3.in 0.18–0.34 s, blur 6–16 px.
- Springs: back.out(1.5) on the end-card logo only; no bounce on UI.
- Cuts: click card → camera push into chat; approve click → camera settle on green card; web → Telegram vertical whip; Telegram avatar → iris into claim; claim → end-card mark lands with spring.
- Titles land and hold still. Only the halftone background drifts slowly.

SHOTS:
1. 0.00–3.48 s Hook — "Ask once." (amber full stop) blur-lands in 0.22 s; "It plans. / It asks. / It's done." lands on beats 0.87 / 1.30 / 1.74 s; hold to 3.05 s; blur exit. Ground: dot field + amber light. Sound: bed starts, no click. Hand-off: blur swap into the live app.
2. 3.48–15.66 s Web (camera on live recording, trim 3.30–15.48 s): home → cursor moves to "Triage inbox & schedule" (click 5.49 s) → chat with plan/reply → cursor clicks "Reasoning" (8.92 s) → plan steps 2/3 + approval card → cursor clicks "Approve & Run" (12.18 s) → green Approved card + "Confirmed — action completed safely…" → hold. Captions (48 px, left column x 204, y 150): "Your whole day, / one workspace" 3.90–6.05; "It reads your inbox / and calendar" 6.20–8.80; "Plans the steps. / Asks before acting." 9.20–11.90; "One click. / Done." 12.46–15.16. Sound: click ×3 on the real clicks; whoosh in. Hand-off: upward whip.
3. 15.66–26.10 s Telegram — phone rises from whip (already in frame at the cut); copy left column x 204, y ~306: "Telegram adapter / Same assistant. In your pocket." 15.86–18.51; "Human in the loop / Same guardrails. / Nothing runs without your OK." 18.66–22.41; "Approved from chat / One tap. Handled. / Calendar updated from Telegram." 22.86–25.61. Phone: user reminder request lands 15.98, typing 16.62–17.28, HITL prompt with Approve/Deny buttons lands 17.36; cursor taps Approve at 22.62 (bar 13); message edits to "✔ Decision recorded: Approved" 22.74–23.04; typing 23.11–23.69; final reply lands 23.81; hold; phone zooms through the avatar 25.54–26.10. Sound: tap click on the tap, soft pop on reply, whooshes.
4. 26.10–29.58 s Claim — iris opens already at 42% on dot field; "On your desktop." 26.16–27.58; "In your pocket." 27.76–29.54. No caption clutter. Sound: bed builds.
5. 29.58–34.80 s End card — real Me2 logo springs in from frame 0 (0.62 s, back.out 1.5) + "Me2" wipes in via clip-path 0.20 s later; tagline "Your everyday personal assistant" blur-lands 30.20; meta line "Alpha · Web workspace + Telegram" 30.53; hold to 34.80. Music peaks at 31.5–33.5 and fades out. CTA note: user adds the project link in the LinkedIn post copy.

BANNED: dark void with small UI floating in the middle; glow/particles/neon; glassmorphism; three-card feature rows; title over a dimmed screenshot; everything fading and sliding up; titles drifting after landing; purple gradients; invented metrics; any screen not actually in the docs/app as the product.

QA:
- 0.0 s frame not empty; 1.3 s shows all three hook phrases.
- 5.5 s real home with cursor on card; 6.0 s real chat reply; 9.3 s expanded plan + approval card readable; 12.5 s green Approved + confirmation.
- Phone bubbles legible at 360 px wide; Approve tap matches cursor + click sound; edited message accurate.
- End card: mark + wordmark + tagline + alpha line inside title-safe.
- check passes, audio measured after render.
