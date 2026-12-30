---
name: Me2 Everyday Workspace
description: Luminous porcelain three-column personal assistant workspace with obsidian primary actions and calm zero-trust approval surfaces.
colors:
  obsidian: "#14171f"
  iris-focus: "#5b4ae6"
  porcelain-surface: "#ffffff"
  mist-surface: "#f8f9fb"
  rail-ground: "#f7f8fa"
  muted-pill: "#f0f2f5"
  slate-profile: "#dfe4ec"
  ink-primary: "#14171f"
  ink-secondary: "#545b68"
  ink-muted: "#646b78"
  hairline-border: "#e5e8ee"
  border-strong: "#d3d8e2"
  safe-emerald: "#116b45"
  safe-emerald-bg: "#e6f6ee"
  review-amber: "#9a5d07"
  review-amber-bg: "#fef3dc"
  risk-rose: "#a62626"
  risk-rose-bg: "#fdeceb"
typography:
  display:
    fontFamily: "Figtree, -apple-system, BlinkMacSystemFont, sans-serif"
    fontSize: "2rem"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "-0.02em"
  headline:
    fontFamily: "Figtree, -apple-system, BlinkMacSystemFont, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: "-0.015em"
  title:
    fontFamily: "Figtree, -apple-system, BlinkMacSystemFont, sans-serif"
    fontSize: "1rem"
    fontWeight: 600
    lineHeight: 1.35
  body:
    fontFamily: "Figtree, -apple-system, BlinkMacSystemFont, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.6
  label:
    fontFamily: "Figtree, -apple-system, BlinkMacSystemFont, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: 1.3
  mono:
    fontFamily: "JetBrains Mono, ui-monospace, monospace"
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: 1.4
rounded:
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "22px"
  frame: "24px"
  pill: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
components:
  button-primary:
    backgroundColor: "{colors.obsidian}"
    textColor: "{colors.porcelain-surface}"
    rounded: "{rounded.pill}"
    padding: "10px 20px"
  button-secondary:
    backgroundColor: "{colors.porcelain-surface}"
    textColor: "{colors.ink-primary}"
    rounded: "{rounded.md}"
    padding: "8px 14px"
  card-surface:
    backgroundColor: "{colors.porcelain-surface}"
    rounded: "{rounded.lg}"
    padding: "20px"
  input-search:
    backgroundColor: "{colors.mist-surface}"
    textColor: "{colors.ink-primary}"
    rounded: "{rounded.md}"
    height: "36px"
---

## Overview

The Me2 Everyday Workspace is a calm, three-column personal chief-of-staff interface designed for everyday computer users rather than terminal specialists. Inspired by `not_comit/Design/interface.jpeg`, it pairs luminous porcelain surfaces with crisp `1px` hairline borders, high-contrast obsidian primary actions, and plain-English Zero-Trust approval cards so users can delegate inbox, calendar, file, and web chores in a single click.

## Colors

### Primary
- **Obsidian** (`#14171f`): Primary action buttons (`Create new chat`, `Approve & Run`, `Send`), active filter pills, and notification count badges.
- **Iris Focus** (`#5b4ae6`): Keyboard focus rings, unread indicator dots, and subtle active accents.

### Semantic State
- **Safe Emerald** (`#116b45` on `#e6f6ee`): Approved actions, connected accounts, and supervised safety status.
- **Review Amber** (`#9a5d07` on `#fef3dc`): Pending 1-click Human-in-the-Loop (HITL) approvals and paused task steps.
- **Risk Rose** (`#a62626` on `#fdeceb`): High-impact safety rules and destructive actions (delete/send).

### Neutral
- **Porcelain Surface** (`#ffffff`): Cards, composer box, active nav pill, and right history rail.
- **Mist Surface** (`#f8f9fb`): Main workspace stage ground and subtle input backgrounds.
- **Rail Ground** (`#f7f8fa`): Left navigation rail surface.
- **Slate Profile** (`#dfe4ec`): Bottom-left user and safety status card.
- **Ink Primary / Secondary / Muted** (`#14171f` / `#545b68` / `#646b78`): Clear three-step typographic hierarchy.
- **Hairline Border** (`#e5e8ee`) & **Border Strong** (`#d3d8e2`): Primary structural separation.

### Named Rules
**The Restrained Signal Rule.** Saturated emerald, amber, and rose appear strictly on status badges, safety cards, and unread indicators—never as decorative chrome.

## Typography

**Display Font:** Figtree (self-hosted WOFF2)
**Body Font:** Figtree (self-hosted WOFF2)
**Label/Mono Font:** JetBrains Mono (self-hosted WOFF2, strictly for model IDs and tool keys)

**Character:** Clean geometric-humanist sans with open counters and tabular numerals (`tabular-nums`) for timestamps, counts, and step counters.

### Hierarchy
- **Display** (`600`, `2rem` / `32px`, `1.2`): Welcome stage greeting (`Welcome, Alex!`).
- **Headline** (`600`, `1.5rem` / `24px`, `1.25`): Secondary route titles (`Configuration`, `Daily Hub`, `Memory Vault`).
- **Title** (`600`, `1rem` / `16px`, `1.35`): Panel headers (`Chat history`) and card titles.
- **Body** (`400`, `0.875rem` / `14px`, `1.6`): Conversation prose (`max-width: 68ch`) and composer input.
- **Label** (`500`, `0.75rem` / `12px`, `1.3`): Helper chips, action pills, timestamps, and metadata.

## Layout

Desktop (`1440x900`) renders inside a framed rounded shell (`max-w-[1440px]`, `24px` outer radius):
1. **Left Navigation Rail (`240px`):** Brand mark, primary navigation, collapsible `Quick helpers` list, and bottom profile/safety card.
2. **Center Stage (`flex-1`):** Switches between Welcome Starter Stage, Active Conversation Thread, Expanded Chat History, Daily Hub, Helpers, Memory Vault, Notifications, and Configuration.
3. **Right Chat History Rail (`312px`):** Searchable compact session list with checkboxes, inline preview cards, helper avatars, expand/collapse toggle, and pinned bottom `Create new chat` button.

Below `1024px` (`lg`), the side rails collapse cleanly into slide-over drawers accessible from the mobile top header.

### Width Rule — Fill the Stage

Page content should use the full width of the available center stage (the space between the navigation rail and the history rail) with consistent edge padding—never shrink an entire page into a narrow centered column. Use `w-full` on page wrappers; reserve `max-width` + centering for conversation prose (`68ch`), dialogs, forms, and short empty-state copy, not for whole workspace pages or data views. A framed `max-w-[1440px]` shell is the outer demo frame, not a reason to constrain inner page content further.

## Elevation & Depth

Surfaces rely primarily on tonal contrast (`#f7f8fa` vs `#f8f9fb` vs `#ffffff`) and `1px` `#e5e8ee` borders. Shadows are reserved for floating overlays and interactive focus:
- **Shell Frame:** `0 20px 60px rgba(18, 21, 28, 0.08)`
- **Floating Composer:** `0 6px 22px rgba(18, 21, 28, 0.05)`
- **Card Hover:** `0 8px 20px rgba(18, 21, 28, 0.06)`
- **Popover Menu:** `0 12px 32px rgba(18, 21, 28, 0.12)`

## Shapes

Consistent rounded rectangles scale with container hierarchy: `8px` (`sm`) for inline buttons and checkboxes, `12px` (`md`) for nav items and inputs, `16px` (`lg`) for starter and content cards, `22px` (`xl`) for the floating composer, `24px` for the outer workspace frame, and `9999px` (`pill`) for status badges, composer tool chips, and primary full-width CTAs.

## Components

### Buttons
- **Primary:** Solid `#14171f` obsidian fill with white text, subtle top inner highlight, `#222836` hover.
- **Secondary:** `#ffffff` fill with `1px solid #e5e8ee`, `#f8f9fb` hover.

### Cards / Containers
- **Corner Style:** `16px` (`rounded-2xl`)
- **Background:** `#ffffff` (or `#fffdf7` with `#f0ce89` border for pending HITL approval cards)
- **Internal Padding:** `14px`–`24px` depending on density.

### Signature Component: Zero-Trust HITL Approval Card
- Appears inline inside conversation turns and in the Notifications queue whenever Me2 stages an external or file-modifying step.
- Displays risk badge, helper attribution, plain-English impact summary, 2-column key/value preview grid, and one-click `Approve & Run` / `Decline` controls.

## Do's and Don'ts

### Do:
- **Do** let pages and data views fill the available stage width instead of keeping them centered in a narrow column.
- **Do** keep everyday plain-language copy ahead of internal tool names or model identifiers.
- **Do** preserve `1px solid #e5e8ee` structural borders and `150ms` state transitions across interactive controls.
- **Do** keep `Chat history` available in both compact rail and expanded management views.

### Don't:
- **Don't** introduce dark terminal aesthetics, neon glow gradients, or gradient heading text on this workspace.
- **Don't** place modals in front of simple inline confirmations when an inline card or popover serves the flow.
- **Don't** truncate labels or wrap multi-word helper pills across two lines.
- **Don't** wrap whole pages in `mx-auto max-w-*` containers that leave empty side gutters on wide screens.

## Dual-Theme Architecture (Daylight Glass Light Mode & Obsidian Dark Mode)

The workspace supports three user-selectable theme preferences (`light`, `dark`, and `system` auto-matching), persisted under `me2_theme_preference` in `localStorage` and resolved pre-paint on `document.documentElement.dataset.theme`:

- **Daylight Glass (`[data-theme="light"]`):**
  - **Ambient Mesh Canvas (`--me2-canvas`):** Cool alabaster ground (`#eef2f8`–`#f5f7fb`) layered with soft radial skylight pools derived from the active route theme (`--route-shell-from`, `--route-shell-to`, `--route-glow-a/c`).
  - **Frosted Glass Shell & Floating Window (`.me2-main-window`, `.me2-sidebar__surface`):** Translucent white glass (`rgba(255, 255, 255, 0.72)`–`0.82`) with `backdrop-filter: blur(26px–28px) saturate(165%–185%)`, crisp `1px` specular top highlights (`inset 0 1px 0 rgba(255, 255, 255, 0.96)`), and hairline borders (`rgba(15, 23, 42, 0.06–0.10)`).
  - **Cards, Composer & Popovers:** Layered frosted glass (`rgba(255, 255, 255, 0.78–0.88)`), slate-obsidian ink (`#0f172a` primary, `#475569` secondary, `#64748b` muted), WCAG AA+ route accents, and light-mode palettes for Mermaid diagrams, syntax-highlighted code blocks, and calendar events.
- **Obsidian Dark (`[data-theme="dark"]`):** Preserves the flat near-black (`#000000` / `#0a0a0a` / `#161616`) palette and dark-mixed route tokens.
- **Theme Switcher:** Accessible from both the Sidebar Account flyout (`Light` / `Dark` / `Auto`) and **Configuration -> Profile & Setup -> Appearance & Theme** (plus a quick toggle in Mascot Lab).

## Motion & Interaction — Apple-Inspired Fluidity

> **Required skills:** Every motion, animation, transition, gesture, popup, dropdown, page-open, and microinteraction change in `apps/web` MUST follow both the `apple-design` skill (fluid interfaces: pointer-down response, 1:1 direct manipulation, interruptibility, velocity handoff, spatial consistency, reduced-motion/transparency fallbacks) and the `apple-style` skill (spring physics with a small settle, calm `cubic-bezier(0.4, 0, 0.6, 1)` UI easing, blur + scale material arrivals, overshoot only on thrown/snapped elements, one focal change per moment). Do not ship motion work without referencing these skills' rules below; the app themes adapt their palette, but the motion behavior is mandatory.

Motion follows the Apple-style motion principles: spring physics with a small, physical settle on everything that moves; calm, even easing for UI moves; glass surfaces materialize with blur + scale together; and one clear focal change per moment. Nothing linear, no generic plain fades on floating surfaces.

- **Spring tokens & easing:** `index.css` defines `--me2-ease-calm` (`cubic-bezier(0.4, 0, 0.6, 1)` for calm UI moves), `--me2-spring-soft` (critically damped default for surfaces, cards, and view transitions), `--me2-spring-snappy` (quick settle for buttons, tabs, segmented controls, and checkboxes), `--me2-spring` (gentle overshoot for popovers and confirmation pops), and `--me2-spring-bouncy` (only after a gesture carried momentum). These mirror the Framer Motion presets in `src/lib/motion.ts` (`SPRING_SMOOTH`, `SPRING_SNAPPY`, `SPRING_BOUNCY`, `SPRING_LAYOUT`, `springOrInstant`). Schedule uses its own scoped equivalents `--sched-spring`, `--sched-standard`, and `--sched-spring-bouncy`.
- **Apple-style motion rules:** use real spring physics (mass + small settle) on every moving control—pills, toggles, dialogs, drawers, cards—and keep `cubic-bezier(0.4, 0, 0.6, 1)` for calm opacity/color/border moves. Glass/floating surfaces arrive by animating blur (`20px → 0`) and scale (`0.94 → 1`) together, never a plain fade. Reserve visible overshoot for things that are thrown or snapped: toggles/ticks, checkboxes, selection capsules, momentum drags. One element is the focus at a time; hold settled states steady rather than continuously animating them. Adapt the light/keynote look of the source skill to the app's dark or light theme—motion behavior is what carries over, not a light-only canvas.
- **Instant feedback & microinteractions:** enabled buttons scale to `0.96` on pointer-down (`0.985` for large event tiles; `0.93` for calendar day cells with a subtle `0.6px` press blur), tabs/segmented pills spring between states, checkboxes pop on check, and hovered cards/calendar cells lift or translate slightly with spring-driven `box-shadow`/`scale`/`translate` transitions—never waiting for click release. Button release returns on the snappy spring so press feedback feels considered rather than linear.
- **Transitions & page opens:** route/view changes use `me2-view-enter` / `me2-sched-view-enter` (fade + short rise + scale, with a resolving blur on page open) on the soft/spring curves; staggered children use `me2-animate-stagger`. Dialogs/popovers use `me2-animate-popover` / `me2-popover-enter` and `me2-sched-dialog-anim` (20px→0 blur + 0.94→1 scale spring-in) with a faster blur/fade ease-out exit. `me2-panel-switch` carries the same blur+scale material arrival. Enter and exit along the same path, holding only one focal surface per transition and anchoring motion to the trigger origin so spatial relationships stay clear.
- **Toggles, dropdowns & popovers:** custom dropdowns such as `ScheduleSelect` portal to `document.body`, start at `scale(0.94)` with `blur(20px)` and settle to `scale(1)`/`blur(0)` from the trigger corner, rotate their chevron `180°`, support full keyboard navigation, and reverse smoothly when reopened mid-close. Native details disclosures use `me2-popover-enter`. All hover popups/tooltips are portalled, positioned `6px` from the anchor (450ms day popup, 260ms event peek delay), spring in from the anchored corner with scale `0.86→1` overshoot, and switch to upward anchoring when there is no room below—never rely on native `title` tooltips.
- **Interruptibility & direct manipulation:** gesture-driven motion must animate from the live on-screen (presentation) value, carry release velocity, and never lock out input mid-transition. Drag/resize/reorder tracks the pointer 1:1 with transitions disabled while `body.me2-schedule-resizing` / `me2-schedule-reordering` is active, then releases on an under-damped spring (stiffness `560`, damping `30`) with edge motion blur (`--sched-resize-blur`) that resolves to sharp at rest.
- **Accessibility fallbacks:** `prefers-reduced-motion: reduce` replaces slides/springs/overshoot with short (~120ms) fades and removes press scaling, transforms, and motion blur while preserving color/opacity feedback; `prefers-reduced-transparency: reduce` / `prefers-contrast: more` remove backdrop blur and use solid surfaces. `springOrInstant()` provides the reduced-motion equivalent for JS/Framer Motion transitions.

## Schedule Route — Independent Theme Exception

The Schedule route (`/schedule`, `.me2-schedule-page` in `apps/web/src/features/schedule/`) intentionally has its own theme rules in `scheduleTheme.css`, documented in `docs/DESIGN.md`. Do not assume the shared porcelain/obsidian tokens or `workspaceToolsTheme.css` mappings apply to it equally in both themes.

- **Light mode (porcelain tools palette):** ground `#f8f9fb`, cards `#ffffff` with `#e5e8ee` borders, ink `#14171f` / `#646b78`, accent `#5b4ae6`, selected date solid `#14171f` with white text, today outlined with the accent. Event content uses vivid solid event colors, not pastels.
- **Dark mode (independent black/charcoal restoration):** pure black `#000000` canvas (route + main window + page), neutral `#121212` cards with `#333333` borders, `#1d1d1d` items / `#292929` hover, ink `#f5f5f5` / `#a8a8a8`, accent `#6b93ff`, vivid event blocks, no purple iris chrome, no blue-gray tools surfaces (`#0b0d12` / `#12151c`), no pastels or yellow.
- **Theme override rule:** `workspaceToolsTheme.css` force-maps `.me2-route-root[data-route-theme="schedule"]` and `.me2-schedule-page` with `!important` blue-gray tokens. The final `:root:not([data-theme="light"])` block in `scheduleTheme.css` restores dark mode and must stay after all base/shared rules. Any change to tools/route/sidebar tokens must be re-verified against schedule dark mode.
- **Never** scope dark overrides without `:not([data-theme="light"])`, and never let light porcelain changes alter dark schedule colors (or vice versa). Keep schedule styles inside `apps/web/src/features/schedule/`; leave other routes, nav chrome, and shared calendar/color libraries untouched.
- Calendar interaction specifics (dots-vs-event-chip density threshold, today vs selected states, portal popups, delays, spring resize/blur) are specified in `docs/DESIGN.md` sections 4–5 and must be followed for any schedule UI change.

## Artifacts Route — Library Surface Philosophy

The Artifacts route (`/artifacts`, `.me2-artifacts-page` in `apps/web/src/features/artifacts/`, styled by `artifactsTheme.css`) is a calm file library, not a dashboard. It follows the same **color-the-content, not-the-cards** rule as Schedule:

- **Neutral surfaces only:** dark mode uses the tools-family palette—`#000000` canvas, `#121212` cards with `#333333` borders, `#1d1d1d` item wells, `#292929` hover, `#f5f5f5` / `#a8a8a8` ink. Light mode is porcelain: `#f8f9fb` ground, `#ffffff` cards with `#e5e8ee` borders, `#f8f9fb` / `#f0f2f5` items, `#14171f` / `#646b78` ink, `#5b4ae6` accent. Never tint cards pastel, never use the old blue-gray dark tools tokens, and keep dark/light rules isolated (dark in base rules, light under `:root[data-theme="light"]`).
- **Vivid kind badges only:** saturated fills appear strictly on artifact-kind badges (file icons and preview header) with white glyphs—report `blue` `#2f62e6`, diagram `purple` `#7c4fd1`, document `teal` `#0f8a8a`, transcript `pink` `#c94b8c`. No gradients, pastels, yellow, or orange; mirror the Schedule `[data-event-color]` palette and `me2-artifacts-inverse` (white on dark / black on light) for primary actions and active nav rows.
- **Layout:** a compact header (mark, `Artifacts` title, neutral count chip, plain-English subtitle) above a single full-height rounded file-manager card: `236px` sidebar with File types and Folders sections (counts, obsidian active row, indented folder tree) beside the main pane (view title + count, compact search, pill sort/type/folder selects, grid/list toggle, scrollable grid or list). Cards and rows stay neutral with `16px`–`22px` radii and `1px` borders; thumbnails show real file content (image, PDF, video, HTML, Excalidraw, text) via lazy loading and a thumbnail cache.
- **Preview dialog:** `24px` solid neutral dialog (no `backdrop-filter`), `1160px` max width, header with vivid kind badge, filename, extension chip, muted metadata row, obsidian `Share` / `Ask` actions, neutral preview surface, optional inline text editor, and a plain truncation notice.
- **Tone:** dense file-manager utility—plain labels, tabular counts, truncation over wrapping, no marketing hero, no tag spam, no emoji/mascot avatars in file rows.

## Mascot Lab — Agent Appearance Studio

The Mascot Lab route (`/mascot-lab`, `.me2-mascot-lab` in `apps/web/src/features/mascot-lab/`, styled by `mascotLabTheme.css`) is a full-width three-step studio (Agents → Customize → Lineup) using the same neutral tools palette as Artifacts/Schedule:

- **Header:** floating translucent topbar (no outline) with a gradient-marked brand block, pill stepper with a sliding obsidian active pill, theme toggle, and Workspace button. Keep it modern and borderless—card outlines are not used in this route.
- **Neutral, borderless cards:** dark `#000000` canvas with `#121212` panels, `#1d1d1d` wells/options, no card outlines on panels/footer/stats/lineup cards; light mode uses `#f8f9fb` ground with white panels and only a soft shadow. Vivid color lives on mascot swatches, preview glow, and active states—not card borders.
- **Step 1:** master-detail agent roster (searchable list, obsidian inverse active row) beside a preview panel whose **agent name sits big and bold (32px, weight 700, subtle 2px underline) directly on the dot-grid preview surface**—no header bar, no background strip, no divider line—with Active/Custom badges, handle, and an inline pencil rename control. Renaming saves via `PATCH /api/agents/{id}` and updates the roster/header live. The preview uses `MascotCharacter`'s existing `followCursor` gaze setup so the mascot eyes track the pointer; shape/color/eyes summary tiles sit at the bottom without a separating border. One primary `Customize look` action.
- **Step 2:** large preview stage with the agent name rendered big and bold directly on the preview surface (same inline rename control + `followCursor` preview, no header bar/divider), Reset/Random actions, starter-look presets, and borderless trait controls (shape/eyes tile grids, circular color swatches). Do not add nav-bar-like separator strips or duplicate primary CTAs between the preview panel and footer.
- **Step 3:** summary strip with agent/active/custom counts, full-width auto-fill lineup cards, and `Update another agent`.
- **Preview dominance rule:** the preview stage must always be the larger part of the screen on desktop (roughly 60–70% of content width) beside the roster/controls; on smaller screens it appears first and full-width. Never let the control column or agent list outgrow the preview—Step 2 uses a 3:2 preview-to-controls column split (`lg:grid-cols-[minmax(0,3fr)_minmax(320px,2fr)]`), and Step 1 keeps the roster to a compact `280–320px`.
- **Motion:** page-in and step transitions use the `apple-design` / `apple-style` rules already in this document (soft springs, blur+scale enter, press feedback, reduced-motion fallbacks). Step changes morph via `AnimatePresence mode="popLayout"` plus a shared `layoutId` preview panel transition instead of a plain appear/fade. The circular next-step arrow floats on the **right edge center of the preview pane** (Step 1 → Customize, Step 2 → save + Lineup), vertically centered on the preview stage.
- **Mascot gaze:** `followCursor` eyes can roll almost to the outer corners left/right/up (`MAX_GAZE_X 26`, up `20`) while downward pitch is capped at `10.5` so the eyes stop just above the mouth; idle gaze uses the same asymmetric range. The mouth follows the same live gaze (translated/scaled fraction of gaze with a slight tilt via `useMascotGaze`) so the expression tracks the cursor with the eyes.

## Workspace Tools Family — Dark Mode Alignment

The tools-family pages (Artifacts, Daemons, Evals, Helpers, Integrations, Mascot Lab, Memory, Schedule, Notifications/Approvals, and the floating chat) share a neutral dark restoration in addition to their light porcelain surfaces:

- **Dark surfaces:** page ground `#000000`, cards/surfaces `#121212`, items `#1d1d1d`, hover/inset `#292929`, borders `#333333` / `#4a4a4a`, ink `#f5f5f5` / `#c8c8c8` / `#a8a8a8`. Never use the old blue-gray porcelain dark palette (`#0b0d12`, `#12151c`, `#171b24`, `#1b202b`, `#252b37`, `#37404f`) or purple iris `#8b7cf6` in dark mode.
- **Dark actions/accents:** obsidian inverse actions are white (`#f2f2f2` / `#111111` text); focus/iris accent is vivid blue `#6b93ff`; semantic colors stay vivid (`#1fd17a` emerald, `#a259ff` violet replacing amber/yellow, `#ff6b6b` rose).
- **Light mode** remains porcelain: `#f8f9fb` ground, `#ffffff` surfaces, `#e5e8ee` borders, `#14171f` ink, `#5b4ae6` accent. Keep dark and light changes isolated: dark edits go in the default/dark rules, light overrides under `:root[data-theme="light"]` only.
- **Where the tokens live:** `workspaceToolsTheme.css` (tools pages), `artifactsTheme.css` (Artifacts surfaces and vivid kind badges), `mascotLabTheme.css` (Mascot Lab studio), `notificationsTheme.css` (Approvals/Notifications), `floatingChatTheme.css` (Me2 chat), `scheduleTheme.css` (Schedule restoration and vivid event colors). Changing any shared route/tools token requires re-screenshotting dark and light across these pages.

## Evals Page — UX Structure

Keep Evals organized by user goal instead of stacking every panel on one long page:
- **Tabs:** `Suites` (default), `Simulate`, `Trends`, `Monitoring`. Core workflow (filter → pick suite → inspect traces) is first; simulations and live monitoring are separate tabs.
- **Suites tab:** a single-line 4-column metrics strip (pass rate, passing suites, safety & HITL, median latency — no icons/uppercase labels/tall KPI cards), then a master-detail workbench filling the remaining viewport height: scrollable suite list on the left and trace panel hugging its content on the right. Suite list has **no category dropdown, no agent avatars/logos, no pill tags** — each row is a plain name, short description, pass count/latency/last-run text, `Run` text button. Trace panel uses collapsible case rows (one open, flagged case default) with plain text safety verdict + latency, and details grid Prompt / Expected / Recorded trace + plain comma-separated tools. Suite result text is `2/2 passed` (no separate percent).
- **Trends tab:** 10-run trend, latency by suite, and model benchmarks only (suite pass/warning chart removed as duplicate); model empty state is compact; trend x-labels show every other run so they never overlap.
- **Monitoring tab:** live system + turn dashboard with explicit controls. Header has live/pause toggle, refresh, and export JSON; filter bar has time window (`5m/15m/1h/All`) and outcome filter (`All/Ok/Failed/Cancelled`). Content order: system health cards and meters (goroutines, heap, RSS, GC, uptime, queue depth, rejected turns, managed services), active turn cards with progress bars and cancel control, turn overview with success-rate donut and KPI cards, four SVG charts (latency trend, volume/outcome mix, token usage, model/tool calls per turn), memory RAG latency composition and retrieval rows, model breakdown cards, then filtered recent turns with inline latency bars. Auto-refresh (4s) runs only while the Monitoring tab is active and not paused. Use tools-theme tokens for all charts and surfaces; never reduce monitoring to a single running-status line.
- **Tone:** no cutesy/instructional subheadings, no tag spam, no emoji/mascot avatars in data rows, section headings 18–21px bold, panel content dense and believable. Do not reintroduce the category dropdown, agent logos in suite rows, giant bordered empty panels, or large empty chart placeholders.
