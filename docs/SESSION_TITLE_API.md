# Session Title API

The neutral `backend/src/sessiontitle` module owns all session naming rules.

## Rules

1. **Instant first-input title** — the first chat input synchronously derives a title (`DeriveTitle`) before the turn proceeds.
2. **Delayed background rename** — after the first response, a background timer (default `5s`) asks the manager LLM for a concise title and updates the session if the title has not been manually changed.
3. **Global uniqueness** — every persisted title (initial, refined, manual rename, created, forked) is checked case-insensitively across all sessions. Duplicates get ` (2)`, ` (3)`, ... appended while respecting `max_title_runes` (default `60`).
4. **Manual titles win** — explicit titles supplied at creation or rename are preserved; an in-flight background refinement skips updates if the title changed.

## Package API (`backend/src/sessiontitle`)

```go
svc := sessiontitle.NewService(repo, generator, sessiontitle.Config{
    MaxTitleRunes: 60,
    RefineDelay:   5 * time.Second,
    RefineTimeout: 15 * time.Second,
})

assigned, err := svc.AssignInitialTitle(ctx, sessionID, prompt) // synchronous, unique
err = svc.ScheduleRefinement(ctx, sessionID, prompt)            // delayed background
title, err := svc.RefineNow(ctx, sessionID, prompt)             // synchronous refinement
title, err = svc.SetUniqueTitle(ctx, sessionID, desired)        // unique manual rename
svc.Close()
```

## Adapter-facing Gateway API

All adapters (`web`, `telegram`, `tui`, `cli`) call the gateway; no adapter imports Layer 2 stores directly:

```go
title, err := gw.AssignSessionTitle(ctx, sessionID, prompt)
title, err = gw.RefineSessionTitle(ctx, sessionID, prompt)
err = gw.ScheduleSessionTitleRefinement(ctx, sessionID, prompt)
info, err := gw.RenameSession(ctx, sessionID, "My Title") // also unique
```

Existing session create/fork/save-state paths also route titles through the same uniqueness rules.
