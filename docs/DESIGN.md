# Schedule Page — Design Principles & Rules

Scope: **Schedule page only** (`apps/web/src/features/schedule/`). Styles live in `scheduleTheme.css`, imported solely by `ScheduleView.tsx`. Do not change other routes, the nav bar, or shared `CALENDAR_COLORS` / daily calendar components when restyling the schedule page.

## 1. Core Principles

1. **Black background, crisp neutral cards.** Dark mode canvas is true `#000000` (route root + main window + page), cards are crisp `#121212` with `#333333` borders, `#1d1d1d` items with `#292929` hover, ink `#f5f5f5` / muted `#a8a8a8` — never washed-out muted gray, never blue-tinted tools surfaces, never tinted pastel. Dark mode overrides the shared tools tokens on `.me2-schedule-page` (`:root:not([data-theme="light"])`) while keeping the light porcelain palette unchanged. Light mode canvas is a clean neutral off-white mesh; cards are crisp `#ffffff` with `#c8c8c8` borders. Focus/today accent in dark mode is vivid blue `#6b93ff`; selected dates use solid inverse `#f2f2f2`/`#111111`.
2. **Color the content, not the cards.** Module cards stay neutral. Vivid saturated color appears only inside event blocks, dots, badges, and state indicators.
3. **No pastel, no muted shades, no yellow, no orange, no overall blue tint.** Event content colors are solid saturated fills with white text; no gradients.
4. **Visible boundaries.** Every card has a clear 1px border and 20px radius. Corner resize handles sit inside the rounded corners (`overflow-hidden` on tile frame, 2.5 inset brackets).
5. **Fewer controls.** One view `<select>` in the header, one `<select>` per card filter, one sync icon button with a status dot, no load-more buttons (full lists scroll), no progress bars, no orientation toggle group, no side-note/eyebrow clutter.
6. **Big, legible dates.** Calendar date numbers are large and bold: compact Overview 15px, expanded Overview 16px, Month grid 16px, Week header 15px, Mini Month 13px.
7. **Full event time coverage.** Timed events must cover their entire duration in Week, Day, and Month modes; events crossing midnight are split per day; durations are uncapped up to 24h.
8. **Purposeful button colors.** Primary create actions = high-contrast white on black (dark) / black on white (light). Completed state = vivid green. Sync health = vivid green / violet. Secondary actions = neutral. Danger/confirm = rose.

## 2. Color Tokens

### Surfaces (neutral only)

| Token | Dark | Light (porcelain tools) |
| --- | --- | --- |
| Canvas / main window | `#000000` | `#f8f9fb` |
| `.me2-sched-card` bg / border | `#121212` / `#333333` | `#ffffff` / `#e5e8ee` |
| `--sched-item` / hover | `#1d1d1d` / `#292929` | `#f8f9fb` / `#f0f2f5` |
| `--sched-heading` / `--sched-muted` | `#f5f5f5` / `#a8a8a8` | `#14171f` / `#646b78` |
| Accent (focus/today) | `#6b93ff` | `#5b4ae6` |
| Selected date | `#f2f2f2` fill / `#111111` text | `#14171f` fill / `#ffffff` text |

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

Dark mode schedule route accent (`--route-accent*`) is neutralized on `.me2-route-root[data-route-theme="schedule"]` with `!important` (to beat both inline `routeThemeStyle` and `workspaceToolsTheme.css`): `#6e6e6e`. Light mode follows the porcelain tools iris accent `#5b4ae6` applied by `workspaceToolsTheme.css`.

## 3. Layout & Typography

- **Header:** single non-wrapping row (`flex-nowrap`, `overflow-x-auto`): main heading **Schedule** (30px / 38px bold, `-0.045em` tracking), compact Today stepper, view `<select>`, sync icon, primary **Add event**, secondary **Plan week**, and reset-layout icon only when layout is customized.
- **Card headings:** 18px bold, `-0.03em` tracking, quiet count beside title. No eyebrows, kickers, progress bars, or side notes.
- **Overview modules:** Calendar + selected day on the left column, Upcoming + Tasks + Classroom tiled on the right; drag/resize tiling state preserved.
- **Calendar date badges:** white circle with dark text in dark mode, black circle with white text in light mode.

## 4. Event Timeline Rules

- `expandScheduleEntrySpans(entries, events)` in `scheduleHelpers.ts` restores full durations and splits midnight-crossing events into per-day segments before `weekDaysFor`, `monthCellsFor`, and `dayViewEntries`.
- **Week:** `ScheduleWeekTimeline` renders proportional blocks (`topPct`/`heightPct`) with lanes for overlaps; compact blocks use a single-line `time · title` so short events are not clipped.
- **Day:** `ScheduleDayCanvas` is a proportional hour timeline using `computeVisibleHourRange` + `layoutDayEvents`, with all-day chips, centered hour labels, now line, and click-to-create empty slots.
- **Month:** `ScheduleMonthGrid` (schedule-only) renders all events per day in scrollable cells with time + title.
- **Interactive calendar density:** small calendar cards show days as dots only; when the calendar card is resized/expanded to at least `380×330` (or expanded via the button), compact cells switch to event-name chips (up to 1–2 per day with `+N more`; cards under 460px tall use compact 20px date badges and 9.5px single-line chips so nothing clips into slivers). Row highlight fills were removed so cells never merge into one bar when a day is selected — selection is shown only on the chosen cell.
- **Date states:** **selected** day = solid inverse badge (white fill/dark text in dark mode; black fill/white text in light) with a bordered cell; **today** = transparent badge with a 2px vivid blue outline and blue date text. When today is also selected the solid selected style wins.
- **Hover popups:** day and event popups are portalled to `document.body` so they stay viewport-fixed 6px from the hovered cell regardless of transformed/overflow ancestors; native `title` tooltips are removed to prevent duplicate popups. Day popup delay is 450ms (event chip peek 260ms); popups spring in with `--sched-spring-bouncy` (scale `0.86→1` overshoot) from the anchored corner, and open with a `bottom` anchor when there is no room below.

## 4b. Dialogs (Event Composer & Inspector)

- `me2-sched-dialog` replaces the translucent `.me2-wizard-dialog` look on the schedule page: crisp `#121212` / `#3a3a3a` in dark, `#ffffff` / `#c8c8c8` in light, 24px radius, no backdrop-filter.
- `me2-sched-composer` strips the muted `route-accent-wash` form box; inputs are 40px tall with crisp neutral fills and a vivid blue `#2f62e6` focus ring.
- Title heading is 22px bold; date subtitle is 13px medium.
- Color swatches use the same vivid `[data-event-color]` palette as event content; selected swatch gets a crisp white ring.
- Primary action (`Save event`, `Prep with Me2`) uses `me2-sched-primary-btn` (white/black in dark, black/white in light); Cancel uses `me2-sched-ghost-btn`.

## 4c. Motion & Interaction

- **Two shared curves** (`--sched-spring: cubic-bezier(0.22, 1, 0.36, 1)`, `--sched-standard: cubic-bezier(0.2, 0, 0, 1)`) drive every schedule transition. Springs are critically damped — bounce is reserved for momentum-style interactions (dragging/resizing release, not hover fades).
- **Press feedback:** every enabled schedule button/control scales to `0.96` on pointer-down (`0.985` for large event tiles), instantly, via the `scale` property. Menu items scale to `0.98`.
- **Custom dropdowns (`ScheduleSelect`):** anchored popover portalled to `document.body` so it is never clipped by card overflow or the header scroll strip; scales from the trigger corner (`top right/left`, mirrored to bottom when opening upward), chevron rotates 180°, supports arrow/Home/End/Enter/Escape/Tab keyboard navigation, outside pointer-down dismissal, and smooth reversal when reopened mid-close.
- **Drag & resize:** splitters and corner drags run a real under-damped spring (stiffness 560, damping 30, ratio ~0.63) following the pointer, carrying release velocity and settling with a gentle overshoot; transitions are disabled while `body.me2-schedule-resizing` is active; splitters and corner handles use `touch-action: none`; splitters are focusable separators adjustable with arrow keys (5–6% per step) and double-click resets; drag-reorder applies `body.me2-schedule-reordering` (grabbing cursor, no selection) and drop previews transition via spring.
- **Edge motion blur:** while resizing, spring speed drives `--sched-resize-blur` (0–1.8px) on `.me2-sched-card`, blurring the resizing card edges in proportion to motion and resolving to sharp when the spring rests (`prefers-reduced-motion` disables it).
- **Calendar interactions:** month shifts and expand/collapse slide with a `linear()` bouncy spring (`--sched-spring-bouncy`) from the shifted direction, starting with a 5px motion blur that resolves to sharp; calendar day cells (`me2-sched-cal-cell`) spring on hover/press (`scale(0.93)`, subtle 0.6px press blur; large cells `0.985`), and today/selected date numbers pop with a spring scale. Applies to the interactive mini calendar, expanded calendar, month grid and mini month.
- **View switches & overlays:** view changes animate with `me2-sched-view-enter` (fade + 6px rise + subtle scale); hover tooltips use `me2-sched-tooltip`; calendar expand/compact uses critically damped scale/fade; modals animate in (260ms spring, scale `0.96` + 10px rise) and out (150ms ease-in, scale `0.97`), with Escape and backdrop click both running the exit animation.
- **Accessibility:** `prefers-reduced-motion: reduce` swaps motion for 120ms fades and removes press scaling/transforms; `prefers-reduced-transparency`/`prefers-contrast` remove blur. Reduced motion still keeps color/opacity feedback.

## 5. Guardrails (prevent regressions)

### 5.1 Theme conflicts — the #1 recurring failure

The schedule page shares tokens with `apps/web/src/styles/workspaceToolsTheme.css` (Artifacts/Daemons/Tools/Schedule porcelain theme). That file force-applies blue-tinted tokens (`#0b0d12` ground, `#12151c` surfaces, `#8b7cf6` iris) to `.me2-route-root[data-route-theme="schedule"]` and `.me2-schedule-page`. This corrupted dark mode once by turning the pure-black/charcoal schedule into a blue-gray purple-accent page.

**Rules:**

1. **Dark mode must always be explicitly restored** in a final block at the **end** of `scheduleTheme.css`, scoped with `:root:not([data-theme="light"])`, after all base and shared-theme rules. Never rely on token inheritance alone for dark schedule surfaces.
2. Any new rule in `workspaceToolsTheme.css` that targets `.me2-schedule-page` or `[data-route-theme="schedule"]` **must** be checked against the dark restoration block; if it is light-only, scope it under `:root[data-theme="light"]`.
3. Dark schedule tokens are fixed: page/route/main/window `#000000`; cards/tooltips/dialogs `#121212` / `#1c1c1c`; borders `#333333` / `#3a3a3a`; items `#1d1d1d`; hover `#292929`; ink `#f5f5f5`; secondary `#c8c8c8`; muted `#a8a8a8`; accent `#6b93ff`; no purple `#8b7cf6`, no blue-gray `#0b0d12` / `#12151c`, no pastels.
4. Light mode uses the porcelain tools palette intentionally: ground `#f8f9fb`, cards `#ffffff`, border `#e5e8ee`, ink `#14171f`, muted `#646b78`, accent `#5b4ae6`. Do not apply dark-only colors to light via unscoped selectors; never use `:root` without `:not([data-theme="light"])` for dark overrides.
5. **All tools-family pages share the neutral dark palette** (`workspaceToolsTheme.css` dark tokens + `notificationsTheme.css` dark tokens + `floatingChatTheme.css` dark tokens): `.me2-tools-page` (Evals, Helpers, Integrations, Memory), `.me2-daemons-page`, `.me2-artifacts-page`, `.me2-schedule-page`, `.me2-notifications-page`, floating chat. Their dark tokens are black/charcoal/neutral ink with vivid blue accent `#6b93ff` and vivid semantic colors (emerald/violet/rose, no yellow); light mode stays porcelain. Never reintroduce `#0b0d12`/`#12151c`/`#171b24`/`#1b202b`/`#8b7cf6` as dark UI surfaces or accents on these pages.
6. Dark route roots for every non-Home route use pure black (`#000000`) route root/shell/window, matching the schedule/artifacts canvas up to the nav-bar gutter, while Home keeps its route-themed backdrop.
7. Editing the shared theme system (route themes, tools page tokens, sidebar tokens) must not change visible schedule dark mode. Keep all schedule visual changes inside `apps/web/src/features/schedule/`.
8. Route-level token overrides in `workspaceToolsTheme.css` use `!important`; overrides that must beat them need a higher-specificity selector **and** `!important`, e.g. `:root:not([data-theme="light"]) .me2-route-root[data-route-theme="schedule"]`.

### 5.2 Calendar interaction regressions

- **No native `title` on calendar cells or event chips** — it produces a second browser tooltip next to the custom popup. Use `aria-label` instead.
- **All floating popups/tooltips/dropdowns must portal to `document.body`** (`createPortal`). Fixed positioning inside `.me2-animate-view` / animated wrappers uses the transformed ancestor as containing block and appears far away (~85px offset). Keep `me2-schedule-page` class on the portal element so `[data-event-color]` and schedule CSS vars apply.
- **Popup placement must stay tight:** 6px gap from the hovered cell; use `bottom` anchoring when opening above so actual height does not push it away. Delays: 450ms day popup, 260ms event peek.
- **No row background fill on calendar grids** — a week-row fill matching the cell fill makes the whole selected row look like one merged bar. Highlight only the selected cell.
- **Today vs selected must differ:** selected = solid inverse `me2-sched-inverse` badge + bordered cell; today = outline/text `me2-sched-today` (2px accent) with transparent background. Selected wins when both apply.
- **Adaptive calendar density:** keep `ResizeObserver` on the card. Dots-only below `380×330`; event-name chips at/above; compact-tight (<460px height) uses 20px date badges, 9.5px single-line chips, no `+N more`; never let chips clip into slivers.
- **Motion:** preserve press feedback, spring resize (stiffness 560 / damping 30), edge motion blur (`--sched-resize-blur`), portal placement, and `prefers-reduced-motion` fallbacks. Gesture/transition changes must keep the `body.me2-schedule-resizing` / `me2-schedule-reordering` cleanup.

### 5.3 Scope & verification

- Add `data-event-color={event.color}` to every schedule event surface so vivid color rules apply; use `me2-sched-dot` for inner dots.
- Never apply pastel/tinted fills to `.me2-sched-card` variants; all variants share the same neutral surface tokens.
- Keep all schedule styling scoped to `.me2-schedule-page` / `.me2-route-root[data-route-theme="schedule"]`; leave `AppShell.tsx`, `routeThemes.ts`, `CalendarMonthGrid.tsx`, and `calendarColors.ts` untouched. `sidebar.css` is shared chrome: only change it for explicitly requested navbar/rail layout fixes (the desktop rail is vertically centered in the viewport by `.me2-sidebar-slot`).
- **Before finishing any schedule change:**
  1. Run `cd apps/web && npm run build` (TypeScript `noUnusedLocals`/`noUnusedParameters` are on).
  2. Screenshot and inspect Overview, Week, Day, Month in **both** `data-theme="dark"` and `data-theme="light"`.
  3. In dark mode confirm: pure black canvas, neutral charcoal cards (no blue-gray/purple), vivid event blocks, white Add event button, distinct today/selected.
  4. In light mode confirm: white porcelain cards, dark text, readable borders, distinct today/selected, no dark-mode colors leaking.
  5. Hover a date and an event: exactly one popup, 6px from the cell, springy animation after the configured delay; no native tooltip.
  6. If `workspaceToolsTheme.css`, `index.css`, `routeThemes.ts`, or `apps/web/DESIGN.md` changed, re-check the schedule dark restoration block first.
