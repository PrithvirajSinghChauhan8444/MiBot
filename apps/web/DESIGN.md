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
- **Do** keep everyday plain-language copy ahead of internal tool names or model identifiers.
- **Do** preserve `1px solid #e5e8ee` structural borders and `150ms` state transitions across interactive controls.
- **Do** keep `Chat history` available in both compact rail and expanded management views.

### Don't:
- **Don't** introduce dark terminal aesthetics, neon glow gradients, or gradient heading text on this workspace.
- **Don't** place modals in front of simple inline confirmations when an inline card or popover serves the flow.
- **Don't** truncate labels or wrap multi-word helper pills across two lines.

## Dual-Theme Architecture (Daylight Glass Light Mode & Obsidian Dark Mode)

The workspace supports three user-selectable theme preferences (`light`, `dark`, and `system` auto-matching), persisted under `me2_theme_preference` in `localStorage` and resolved pre-paint on `document.documentElement.dataset.theme`:

- **Daylight Glass (`[data-theme="light"]`):**
  - **Ambient Mesh Canvas (`--me2-canvas`):** Cool alabaster ground (`#eef2f8`–`#f5f7fb`) layered with soft radial skylight pools derived from the active route theme (`--route-shell-from`, `--route-shell-to`, `--route-glow-a/c`).
  - **Frosted Glass Shell & Floating Window (`.me2-main-window`, `.me2-sidebar__surface`):** Translucent white glass (`rgba(255, 255, 255, 0.72)`–`0.82`) with `backdrop-filter: blur(26px–28px) saturate(165%–185%)`, crisp `1px` specular top highlights (`inset 0 1px 0 rgba(255, 255, 255, 0.96)`), and hairline borders (`rgba(15, 23, 42, 0.06–0.10)`).
  - **Cards, Composer & Popovers:** Layered frosted glass (`rgba(255, 255, 255, 0.78–0.88)`), slate-obsidian ink (`#0f172a` primary, `#475569` secondary, `#64748b` muted), WCAG AA+ route accents, and light-mode palettes for Mermaid diagrams, syntax-highlighted code blocks, and calendar events.
- **Obsidian Dark (`[data-theme="dark"]`):** Preserves the flat near-black (`#000000` / `#0a0a0a` / `#161616`) palette and dark-mixed route tokens.
- **Theme Switcher:** Accessible from both the Sidebar Account flyout (`Light` / `Dark` / `Auto`) and **Configuration -> Profile & Setup -> Appearance & Theme** (plus a quick toggle in Mascot Lab).

## Schedule Route — Independent Theme Exception

The Schedule route (`/schedule`, `.me2-schedule-page` in `apps/web/src/features/schedule/`) intentionally has its own theme rules in `scheduleTheme.css`, documented in `docs/DESIGN.md`. Do not assume the shared porcelain/obsidian tokens or `workspaceToolsTheme.css` mappings apply to it equally in both themes.

- **Light mode (porcelain tools palette):** ground `#f8f9fb`, cards `#ffffff` with `#e5e8ee` borders, ink `#14171f` / `#646b78`, accent `#5b4ae6`, selected date solid `#14171f` with white text, today outlined with the accent. Event content uses vivid solid event colors, not pastels.
- **Dark mode (independent black/charcoal restoration):** pure black `#000000` canvas (route + main window + page), neutral `#121212` cards with `#333333` borders, `#1d1d1d` items / `#292929` hover, ink `#f5f5f5` / `#a8a8a8`, accent `#6b93ff`, vivid event blocks, no purple iris chrome, no blue-gray tools surfaces (`#0b0d12` / `#12151c`), no pastels or yellow.
- **Theme override rule:** `workspaceToolsTheme.css` force-maps `.me2-route-root[data-route-theme="schedule"]` and `.me2-schedule-page` with `!important` blue-gray tokens. The final `:root:not([data-theme="light"])` block in `scheduleTheme.css` restores dark mode and must stay after all base/shared rules. Any change to tools/route/sidebar tokens must be re-verified against schedule dark mode.
- **Never** scope dark overrides without `:not([data-theme="light"])`, and never let light porcelain changes alter dark schedule colors (or vice versa). Keep schedule styles inside `apps/web/src/features/schedule/`; leave other routes, nav chrome, and shared calendar/color libraries untouched.
- Calendar interaction specifics (dots-vs-event-chip density threshold, today vs selected states, portal popups, delays, spring resize/blur) are specified in `docs/DESIGN.md` sections 4–5 and must be followed for any schedule UI change.

## Workspace Tools Family — Dark Mode Alignment

The tools-family pages (Artifacts, Daemons, Evals, Helpers, Integrations, Memory, Schedule, Notifications/Approvals, and the floating chat) share a neutral dark restoration in addition to their light porcelain surfaces:

- **Dark surfaces:** page ground `#000000`, cards/surfaces `#121212`, items `#1d1d1d`, hover/inset `#292929`, borders `#333333` / `#4a4a4a`, ink `#f5f5f5` / `#c8c8c8` / `#a8a8a8`. Never use the old blue-gray porcelain dark palette (`#0b0d12`, `#12151c`, `#171b24`, `#1b202b`, `#252b37`, `#37404f`) or purple iris `#8b7cf6` in dark mode.
- **Dark actions/accents:** obsidian inverse actions are white (`#f2f2f2` / `#111111` text); focus/iris accent is vivid blue `#6b93ff`; semantic colors stay vivid (`#1fd17a` emerald, `#a259ff` violet replacing amber/yellow, `#ff6b6b` rose).
- **Light mode** remains porcelain: `#f8f9fb` ground, `#ffffff` surfaces, `#e5e8ee` borders, `#14171f` ink, `#5b4ae6` accent. Keep dark and light changes isolated: dark edits go in the default/dark rules, light overrides under `:root[data-theme="light"]` only.
- **Where the tokens live:** `workspaceToolsTheme.css` (tools pages), `notificationsTheme.css` (Approvals/Notifications), `floatingChatTheme.css` (Me2 chat), `scheduleTheme.css` (Schedule restoration). Changing any shared route/tools token requires re-screenshotting dark and light across these pages.
