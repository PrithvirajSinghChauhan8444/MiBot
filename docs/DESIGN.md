# Schedule Page — Design Principles & Rules

Scope: **Schedule page only** (`apps/web/src/features/schedule/`). Styles live in `scheduleTheme.css`, imported solely by `ScheduleView.tsx`. Do not change other routes, the nav bar, or shared `CALENDAR_COLORS` / daily calendar components when restyling the schedule page.

## 1. Core Principles

1. **Black background, crisp neutral cards.** Dark mode canvas is true `#000000`; cards are crisp `#121212` with `#333333` borders — never washed-out muted gray, never tinted pastel. Light mode canvas is a clean neutral off-white mesh; cards are crisp `#ffffff` with `#c8c8c8` borders.
2. **Color the content, not the cards.** Module cards stay neutral. Vivid saturated color appears only inside event blocks, dots, badges, and state indicators.
3. **No pastel, no muted shades, no yellow, no orange, no overall blue tint.** Event content colors are solid saturated fills with white text; no gradients.
4. **Visible boundaries.** Every card has a clear 1px border and 20px radius. Corner resize handles sit inside the rounded corners (`overflow-hidden` on tile frame, 2.5 inset brackets).
5. **Fewer controls.** One view `<select>` in the header, one `<select>` per card filter, one sync icon button with a status dot, no load-more buttons (full lists scroll), no progress bars, no orientation toggle group, no side-note/eyebrow clutter.
6. **Big, legible dates.** Calendar date numbers are large and bold: compact Overview 15px, expanded Overview 16px, Month grid 16px, Week header 15px, Mini Month 13px.
7. **Full event time coverage.** Timed events must cover their entire duration in Week, Day, and Month modes; events crossing midnight are split per day; durations are uncapped up to 24h.
8. **Purposeful button colors.** Primary create actions = high-contrast white on black (dark) / black on white (light). Completed state = vivid green. Sync health = vivid green / violet. Secondary actions = neutral. Danger/confirm = rose.

## 2. Color Tokens

### Surfaces (neutral only)

| Token | Dark | Light |
| --- | --- | --- |
| Canvas / main window | `#000000` | neutral off-white mesh |
| `.me2-sched-card` bg / border | `#121212` / `#333333` | `#ffffff` / `#c8c8c8` |
| `--sched-item` / hover | `#1d1d1d` / `#292929` | `#f0f0f0` / `#e4e4e4` |
| `--sched-heading` / `--sched-muted` | `#f5f5f5` / `#a8a8a8` | `#000000` / `#454545` |

### Vivid content (`[data-event-color]` in `.me2-schedule-page`)

| Color | Fill (white text) |
| --- | --- |
| `blue` | `#2f62e6` |
| `green` | `#15996a` |
| `teal` | `#0f8a8a` |
| `purple` | `#7c4fd1` |
| `pink` | `#c94b8c` |
| `red` | `#d94848` |
| `orange` (mapped, no orange/yellow) | `#5c5ce0` |

Semantic accents scoped to `.me2-schedule-page`: `--me2-emerald-dot` `#1fd17a` (dark) / `#059669` (light); `--me2-amber-dot` `#a259ff` (dark) / `#7c3aed` (light) — no amber/yellow.

Schedule route accent (`--route-accent*`) is neutralized on `.me2-route-root[data-route-theme="schedule"]` with `!important` (to beat inline `routeThemeStyle`): `#6e6e6e` dark, `#191919` light.

## 3. Layout & Typography

- **Header:** single non-wrapping row (`flex-nowrap`, `overflow-x-auto`): main heading **Schedule** (30px / 38px bold, `-0.045em` tracking), compact Today stepper, view `<select>`, sync icon, primary **Add event**, secondary **Plan week**, and reset-layout icon only when layout is customized.
- **Card headings:** 18px bold, `-0.03em` tracking, quiet count beside title. No eyebrows, kickers, progress bars, or side notes.
- **Overview modules:** Calendar + selected day on the left column, Upcoming + Tasks + Classroom tiled on the right; drag/resize tiling state preserved.
- **Calendar date badges:** white circle with dark text in dark mode, black circle with white text in light mode.

## 4. Event Timeline Rules

- `expandScheduleEntrySpans(entries, events)` in `scheduleHelpers.ts` restores full durations and splits midnight-crossing events into per-day segments before `weekDaysFor`, `monthCellsFor`, and `dayViewEntries`.
- **Week:** `ScheduleWeekTimeline` renders proportional blocks (`topPct`/`heightPct`) with lanes for overlaps; compact blocks use a single-line `time · title` so short events are not clipped.
- **Day:** `ScheduleDayCanvas` is a proportional hour timeline using `computeVisibleHourRange` + `layoutDayEvents`, with all-day chips, centered hour labels, now line, and click-to-create empty slots.
- **Month:** `ScheduleMonthGrid` (schedule-only) renders all events per day in scrollable cells with time + title; Overview compact calendar shows colored dots, expanded shows up to 3 vivid chips + overflow.

## 4b. Dialogs (Event Composer & Inspector)

- `me2-sched-dialog` replaces the translucent `.me2-wizard-dialog` look on the schedule page: crisp `#121212` / `#3a3a3a` in dark, `#ffffff` / `#c8c8c8` in light, 24px radius, no backdrop-filter.
- `me2-sched-composer` strips the muted `route-accent-wash` form box; inputs are 40px tall with crisp neutral fills and a vivid blue `#2f62e6` focus ring.
- Title heading is 22px bold; date subtitle is 13px medium.
- Color swatches use the same vivid `[data-event-color]` palette as event content; selected swatch gets a crisp white ring.
- Primary action (`Save event`, `Prep with Me2`) uses `me2-sched-primary-btn` (white/black in dark, black/white in light); Cancel uses `me2-sched-ghost-btn`.

## 5. Guardrails

- Add `data-event-color={event.color}` to every schedule event surface so the vivid color rules apply; use `me2-sched-dot` for the inner dot.
- Never apply pastel/tinted fills to `.me2-sched-card` variants; all variants share the same neutral surface tokens.
- Keep all styling scoped to `.me2-schedule-page` / `.me2-route-root[data-route-theme="schedule"]`; leave `sidebar.css`, `AppShell.tsx`, `routeThemes.ts`, `CalendarMonthGrid.tsx`, and `calendarColors.ts` untouched.
- Verify with `cd apps/web && npm run build` and check Overview/Week/Day/Month in both light and dark modes.
