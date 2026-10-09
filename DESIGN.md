---
version: alpha
name: Atlas AI - Reading Room
description: A calm, editorial interface for a private company knowledge system. Paper-and-ink neutrals, one spruce accent for action and citations, one marginalia-amber highlighter for cited passages, a serif voice for answers and a plain sans for the tool around them. Citations are the hero; every answer reads like a well-footnoted memo.
colors:
  primary: "#1E5A50"
  on-primary: "#F7F6F2"
  background: "#F7F6F2"
  foreground: "#1C1D1A"
  surface: "#FDFCFA"
  popover: "#FFFFFF"
  secondary: "#EEEDE7"
  on-secondary: "#2A2B27"
  muted: "#EFEEE8"
  muted-foreground: "#5F6059"
  accent: "#E6EFEC"
  on-accent: "#174A42"
  border: "#E2E0D8"
  input: "#D6D4CB"
  ring: "#1E5A50"
  sidebar: "#F0EFE9"
  sidebar-accent: "#E4E3DB"
  highlight: "#FBE7A6"
  on-highlight: "#1C1D1A"
  cite: "#E3EEEA"
  on-cite: "#174A42"
  cite-border: "#BFD7CF"
  error: "#B3261E"
  success: "#2F6B3A"
  warning: "#8A5A00"
  chart-1: "#2C7A6D"
  chart-2: "#B7832F"
  chart-3: "#4F6D8F"
  chart-4: "#A65A44"
  chart-5: "#7A7F5A"
  dark-background: "#151614"
  dark-foreground: "#ECEAE3"
  dark-surface: "#1C1D1B"
  dark-muted: "#242522"
  dark-muted-foreground: "#A3A299"
  dark-primary: "#6FC2B0"
  dark-on-primary: "#0F2A25"
  dark-accent: "#1F3430"
  dark-on-accent: "#B7E3D8"
  dark-border: "#2E2F2B"
  dark-ring: "#8AD4C3"
  dark-highlight: "#4A3A10"
  dark-on-highlight: "#FBEBC0"
  dark-cite: "#1E3531"
  dark-on-cite: "#B7E3D8"
  dark-error: "#F2867A"
  dark-success: "#8FCB98"
  dark-warning: "#E6B85C"
typography:
  display:
    fontFamily: Newsreader
    fontSize: 30px
    fontWeight: 500
    lineHeight: 1.15
    letterSpacing: -0.012em
  headline:
    fontFamily: Newsreader
    fontSize: 24px
    fontWeight: 500
    lineHeight: 1.25
    letterSpacing: -0.01em
  title:
    fontFamily: Newsreader
    fontSize: 18px
    fontWeight: 600
    lineHeight: 1.35
  answer:
    fontFamily: Newsreader
    fontSize: 18px
    fontWeight: 400
    lineHeight: 1.65
  body-lg:
    fontFamily: IBM Plex Sans
    fontSize: 16px
    fontWeight: 400
    lineHeight: 1.55
  body:
    fontFamily: IBM Plex Sans
    fontSize: 14px
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: IBM Plex Sans
    fontSize: 14px
    fontWeight: 500
    lineHeight: 1.4
  caption:
    fontFamily: IBM Plex Sans
    fontSize: 12px
    fontWeight: 400
    lineHeight: 1.4
  meta:
    fontFamily: IBM Plex Mono
    fontSize: 12px
    fontWeight: 500
    lineHeight: 1.33
    letterSpacing: 0.06em
  numeric:
    fontFamily: IBM Plex Mono
    fontSize: 24px
    fontWeight: 500
    lineHeight: 1.33
rounded:
  none: 0px
  sm: 4px
  md: 6px
  lg: 8px
  xl: 12px
  full: 9999px
spacing:
  base: 4px
  xs: 4px
  sm: 8px
  md: 12px
  lg: 16px
  xl: 24px
  2xl: 32px
  3xl: 48px
  4xl: 64px
  sidebar: 264px
  reading-column: 720px
  source-panel: 440px
  gutter-mobile: 16px
  gutter-desktop: 32px
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    typography: "{typography.label}"
    rounded: "{rounded.lg}"
    height: 36px
    padding: 12px
  button-secondary:
    backgroundColor: "{colors.secondary}"
    textColor: "{colors.on-secondary}"
    typography: "{typography.label}"
    rounded: "{rounded.lg}"
    height: 36px
    padding: 12px
  button-ghost-hover:
    backgroundColor: "{colors.muted}"
    textColor: "{colors.foreground}"
  input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.foreground}"
    typography: "{typography.body}"
    rounded: "{rounded.lg}"
    height: 36px
  composer:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.foreground}"
    typography: "{typography.body-lg}"
    rounded: "{rounded.xl}"
    padding: 12px
  citation-chip:
    backgroundColor: "{colors.cite}"
    textColor: "{colors.on-cite}"
    typography: "{typography.meta}"
    rounded: "{rounded.sm}"
    padding: 4px
  citation-chip-active:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
  passage-highlight:
    backgroundColor: "{colors.highlight}"
    textColor: "{colors.on-highlight}"
    rounded: 2px
  answer-body:
    textColor: "{colors.foreground}"
    typography: "{typography.answer}"
    width: 68ch
  source-panel:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.foreground}"
    width: "{spacing.source-panel}"
  sidebar-item-active:
    backgroundColor: "{colors.sidebar-accent}"
    textColor: "{colors.foreground}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
  agent-badge:
    backgroundColor: "{colors.muted}"
    textColor: "{colors.foreground}"
    typography: "{typography.caption}"
    rounded: "{rounded.sm}"
  status-ready:
    textColor: "{colors.success}"
    typography: "{typography.caption}"
  status-failed:
    textColor: "{colors.error}"
    typography: "{typography.caption}"
  status-processing:
    textColor: "{colors.muted-foreground}"
    typography: "{typography.caption}"
  kpi-value:
    textColor: "{colors.foreground}"
    typography: "{typography.numeric}"
  page:
    backgroundColor: "{colors.background}"
    textColor: "{colors.foreground}"
  menu:
    backgroundColor: "{colors.popover}"
    textColor: "{colors.foreground}"
  nav-item-hover:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.on-accent}"
  sidebar-panel:
    backgroundColor: "{colors.sidebar}"
    textColor: "{colors.foreground}"
  hairline-divider:
    backgroundColor: "{colors.border}"
    height: 1px
  input-border:
    backgroundColor: "{colors.input}"
    height: 1px
  focus-ring:
    backgroundColor: "{colors.ring}"
    width: 2px
  citation-chip-border:
    backgroundColor: "{colors.cite-border}"
    width: 1px
  notice-warning:
    textColor: "{colors.warning}"
    typography: "{typography.body}"
  agent-dot-technical:
    backgroundColor: "{colors.chart-1}"
    size: 8px
  agent-dot-support:
    backgroundColor: "{colors.chart-2}"
    size: 8px
  agent-dot-legal:
    backgroundColor: "{colors.chart-3}"
    size: 8px
  agent-dot-hr:
    backgroundColor: "{colors.chart-4}"
    size: 8px
  chart-series-5:
    backgroundColor: "{colors.chart-5}"
  page-dark:
    backgroundColor: "{colors.dark-background}"
    textColor: "{colors.dark-foreground}"
  surface-dark:
    backgroundColor: "{colors.dark-surface}"
    textColor: "{colors.dark-foreground}"
  muted-dark:
    backgroundColor: "{colors.dark-muted}"
    textColor: "{colors.dark-muted-foreground}"
  button-primary-dark:
    backgroundColor: "{colors.dark-primary}"
    textColor: "{colors.dark-on-primary}"
  nav-item-hover-dark:
    backgroundColor: "{colors.dark-accent}"
    textColor: "{colors.dark-on-accent}"
  hairline-divider-dark:
    backgroundColor: "{colors.dark-border}"
    height: 1px
  focus-ring-dark:
    backgroundColor: "{colors.dark-ring}"
    width: 2px
  passage-highlight-dark:
    backgroundColor: "{colors.dark-highlight}"
    textColor: "{colors.dark-on-highlight}"
  citation-chip-dark:
    backgroundColor: "{colors.dark-cite}"
    textColor: "{colors.dark-on-cite}"
  status-failed-dark:
    textColor: "{colors.dark-error}"
  status-ready-dark:
    textColor: "{colors.dark-success}"
  notice-warning-dark:
    textColor: "{colors.dark-warning}"
---

# Atlas AI - Reading Room

## Overview

Atlas is where employees go to get a straight answer from their own company's documents. The interface should feel like a quiet reading room in a well-run library: paper, ink, good typesetting, and footnotes you can trust. It is calm, unhurried and precise. It is never "AI magic": no glowing orbs, no gradients, no sparkle icons, no purple.

**Citations are the hero.** Every answer is set like a short memo in a serif face with numbered footnote tags inline. Clicking a tag opens the original source beside the answer with the exact passage highlighted in amber, the way a reader would mark a page. The design spends its personality on that loop (answer, tag, highlighted source) and stays plain everywhere else.

Design read: knowledge tool for non-technical employees (HR, legal, support, engineering), trust-first, editorial language, leaning toward shadcn/ui base-nova restyled with paper-and-ink tokens. Dials: DESIGN_VARIANCE 4, MOTION_INTENSITY 3, VISUAL_DENSITY 5.

Audience emotion: "I can check this." Confidence comes from visible provenance, not from decoration.

## Colors

One palette, two modes. Every value lives in `src/app/globals.css`; components use Tailwind token classes (`bg-primary`, `text-muted-foreground`, `bg-cite`, `bg-highlight`), never raw hex, `oklch()` or Tailwind palette colors (`text-gray-500`, `bg-emerald-600`).

- **Ink (#1C1D1A) on Paper (#F7F6F2):** the base. Paper is a faintly warm off-white; surfaces (#FDFCFA) are a half-step lighter so panels read as sheets laid on a desk.
- **Spruce (#1E5A50), `primary`:** the only accent. Primary buttons, links, focus rings, the active citation tag, selected nav. One primary button per view.
- **Citation tint (#E3EEEA / #174A42), `cite`:** footnote tags and the numbered source list. A pale spruce so citations visibly belong to the accent family.
- **Marginalia amber (#FBE7A6), `highlight`:** reserved for the cited passage in the source preview, search snippet matches (`<mark>`), and text selection. Never a button, badge or background.
- **Semantic:** `destructive` (#B3261E) for delete and failed ingestion, `success` (#2F6B3A) for ready, `warning` (#8A5A00) for "couldn't find it in your documents" hints and demo-mode notices. Always paired with an icon or word, never color alone.
- **Agents and charts:** chart-1..5 are muted print inks (spruce, ochre, slate blue, clay, olive). Agents map to them for every agent dot: Technical = chart-1 (`agent-technical`), Support = chart-2 (`agent-support`), Legal = chart-3 (`agent-legal`), HR = chart-4 (`agent-hr`). "All documents" uses `foreground`. Agent inks are identity marks that always sit beside the agent's name; they are never a chart's only encoding. The dataviz validator fails them as a side-by-side categorical set (chart-1 vs chart-3: deutan dE 5.9, normal-vision dE 8.5 in light; chart-2 vs chart-4: normal dE 9.7 in dark), so never color neighbouring bars or series by agent.
- **Charts:** a single measure is one series, so every bar in it uses `chart-1` (questions per day, per-agent, mode split, cited documents, collections). Identity rides on the label (plus an `AgentMark` dot before agent names), never on the bar's color. The one emphasis exception: a bar whose label is a failure state ("Failed") uses `destructive`. Bars are at most 24px thick, with a 4px rounded data end and a square baseline. Gridlines are solid 1px `border`, never dashed. A chart SVG is either reachable (with its own keyboard tooltip) or `aria-hidden` with `accessibilityLayer={false}`, never focusable inside `aria-hidden`. Every chart has a table twin; sr-only tables sit inside a `<div className="sr-only">` wrapper because a table ignores `width: 1px` and overflows the page at 360px. With no data, show the caption sentence only, not an empty axis.
- **Dark mode, "reading lamp":** warm charcoal (#151614), never blue-black; spruce lifts to #6FC2B0; the highlighter becomes a deep amber (#4A3A10) with cream text so it doesn't glare.

Verified WCAG 2.2 contrast (text on its background): foreground/background 15.7:1, muted-foreground/background 5.9:1, muted-foreground/muted 5.5:1, on-primary/primary 7.4:1, on-cite/cite 8.4:1, on-highlight/highlight 13.8:1, error 6.0:1, success 5.9:1, warning 5.5:1. Dark: 15.1, 7.1, 6.0, 7.3, 9.3, 9.3, 7.3, 9.7, 9.8. Focus ring vs page: 7.4:1 light, 10.6:1 dark.

## Typography

Three free Google fonts, loaded with `next/font/google` in `src/app/layout.tsx` (replace the shell's Geist imports):

```ts
const sans = IBM_Plex_Sans({ variable: "--font-plex-sans", subsets: ["latin"], weight: ["400", "500", "600"] });
const serif = Newsreader({ variable: "--font-newsreader", subsets: ["latin"], weight: ["400", "500", "600"], style: ["normal", "italic"] });
const mono = IBM_Plex_Mono({ variable: "--font-plex-mono", subsets: ["latin"], weight: ["400", "500"] });
```

- **Newsreader (serif)** is the voice of the content: page titles (`font-heading`, which shadcn Card/Dialog/Sheet titles already use), answers, document summaries, the empty-state prompt. Use `answer-prose` for any rendered markdown.
- **IBM Plex Sans** is the voice of the tool: nav, buttons, forms, tables, toasts, body copy.
- **IBM Plex Mono** is the voice of the record: citation numbers, page and passage refs, file sizes, dates in tables, KPI numbers, mode badges. Use `label-meta` for uppercase metadata labels ("SOURCES", "EXTRACTIVE", "P. 4").

One type scale, Tailwind steps only: `text-xs` 12, `text-sm` 14, `text-base` 16, `text-lg` 18, `text-2xl` 24, `text-3xl` 30. Page titles are `text-2xl` serif medium (`text-3xl` only for the auth and empty-chat headline). No weights above 600. Body measure stays under 72ch.

## Layout

Spacing is a 4px grid using Tailwind steps 1, 2, 3, 4, 6, 8, 12, 16 only (4 to 64px). No arbitrary `p-[13px]`.

**App shell.** Left sidebar 264px (shadcn Sidebar, collapsible to icon rail; becomes a Sheet below 768px). Header 56px with page title left, actions right. Content gutters 16px mobile, 32px desktop.

**Chat (the signature screen) is three columns, not a bubble chat.**
1. Conversation history list (inside the sidebar on desktop, a Sheet on mobile).
2. Reading column, max 720px, left-aligned within the remaining space on wide screens so the source panel has room. The user's question is set as a sans `text-base font-medium` line with a `label-meta` "YOU ASKED" above it. The answer is not a bubble: it is serif `answer-prose` on the page, with inline citation tags, then a hairline rule and a numbered **Sources** list (endnotes: `[1] Refund Policy.pdf, p. 4`) where each row is a link to the same preview. A small row under the answer carries the agent badge and the mode badge ("Extractive" / "Local AI") as `label-meta`.
3. Source panel, 440px, slides in from the right when a citation is opened (desktop >= 1280px, pushes the reading column); a right Sheet from 768 to 1279px; a full-height bottom Sheet under 768px. Header: doc name (serif title), collection, page/passage in mono, "Open full document" link. Body: PDF iframe at `#page=N` or the text view with the passage wrapped in `mark-passage` and scrolled into view.

The composer is docked at the bottom of the reading column, same width, `surface` with `rounded-xl`, agent picker as a compact Select at its left edge, 2000-char counter in `text-xs font-mono text-muted-foreground` at its right.

**Other screens** use a single column with a page header, filters row, then a `surface` table or list. Documents, Members and Collections are tables, not card grids. Agents is a 2x2 list of rows on desktop (one column on mobile), each row: agent dot, serif name, description, collection count, Edit. Usage is a ledger: a KPI strip (one `surface`, cells divided by hairlines, value in the `numeric` utility (Plex Mono 24px/32px, 500; mono is the record voice here, so it deliberately overrides the usual sans-hero-figure rule), label in `label-meta`, an optional secondary line inside the same `<dd>` as `block font-mono text-xs text-muted-foreground`; a ratio with a zero denominator shows an em dash with "No questions yet", never "0%") followed by charts in a 2-column grid of differing heights (questions/day spans full width).

**Auth pages** are split: form on the left half (max 400px, left-aligned), and on large screens a right half on `bg-muted` with `bg-grid` ruled lines showing a static specimen of a cited answer (a question, two serif sentences with tags [1] [2], a highlighted passage). This explains the product without a marketing hero. Demo credentials card sits under the form as a `surface` with mono values and copy buttons.

**Responsive:** works from 360px. Tables scroll horizontally inside their `surface` (`overflow-x-auto`) or collapse secondary columns (`hidden md:table-cell`). Touch targets at least 40px on mobile. No horizontal page scroll at 360px.

## Elevation & Depth

Flat, paper-like. Hierarchy comes from tone (paper vs surface vs muted) and hairline borders, not shadows.

- `shadow-card` (via the `surface` utility): a barely-there 1-2px drop, for panels and tables.
- `shadow-panel`: the source panel and Sheets only; a left hairline plus a soft long shadow, as if a page were laid over the desk.
- Popovers and menus use shadcn defaults on `popover`.
- No glass, no backdrop blur except the shadcn Sheet overlay, no glow, no colored shadows.

## Shapes

Quiet corners. Base radius 8px (`rounded-lg`) for buttons, inputs, `surface`. 12px (`rounded-xl`) for the composer and dialogs. 4px (`rounded-sm`) for citation tags, badges and agent badges so they read as printed tags, not pills. `rounded-full` only for avatars and status dots. No pill buttons.

Icons: lucide-react only, 16px in UI (`size-4`), 1.5px stroke look, always paired with a text label or `aria-label`. Agents: HR `Users`, Legal `Scale`, Support `LifeBuoy`, Technical `Wrench`, All documents `Library`. Never emoji, never sparkle/wand icons for AI.

## Components

- **Citation tag** (`cite-chip`): `<a href={citationHref} class="cite-chip" aria-label="Source 1: Refund Policy.pdf, page 4">1</a>`. Shows only the number inline; full "DocName, p. X" appears in a Tooltip on hover/focus and in the Sources list. Active (panel open on that source) sets `aria-current="true"`. Unavailable sources render the tag with `opacity-60 line-through` styling via `text-muted-foreground` and the tooltip "This source is no longer available"; the tag stays focusable.
- **Sources list**: `ol` under a `label-meta` "SOURCES" heading; each row `text-sm`: tag number in a `cite-chip`, doc name `font-medium`, page/passage in `font-mono text-muted-foreground`, whole row is a link with `hover:bg-muted rounded-md`.
- **Passage highlight** (`mark-passage`): one per view, scrolled into view with `block: "center"` (instant when reduced motion).
- **Search keyword** (`mark-term`): halo-free amber inline mark for search snippets only; `mark-passage` stays for the source preview.
- **Answer states**: pending = a `label-meta` "SEARCHING YOUR DOCUMENTS" line plus three Skeleton lines of 100/92/64% width in the reading column (not a typing-dots bubble). Couldn't-find = neutral text in `answer-prose` with a `text-sm text-muted-foreground` hint to try another agent or collection; never red. Error = sonner toast plus the question kept in the composer.
- **Empty chat**: left-aligned in the reading column: serif `text-3xl` "Ask anything about your company's documents.", one sans line naming the active agent's scope, then a plain list of 3-4 suggested questions as full-width rows (`text-base`, a trailing `ArrowUpRight` icon, hairline dividers). Not cards, not centered.
- **Agent picker**: shadcn Select; each option shows a 8px dot in the agent color, the name, and a one-line description in `text-muted-foreground`. Locked conversations show the agent badge instead (`rounded-sm bg-muted`, dot + name).
- **Conversation list**: rows of `text-sm` title (single line, truncate) with relative date in `text-xs font-mono`; active row uses `sidebar-accent`; row menu (rename/delete) appears on hover and is always reachable by keyboard.
- **Status badges** (documents): dot + word. Ready = `text-success`, Processing = `text-muted-foreground` with a pulsing dot (static when reduced motion), Failed = `text-destructive` with the reason in a Tooltip and visible on mobile below the name.
- **Search results**: `surface` list rows: doc name (serif `text-lg`), collection and page in `label-meta`, snippet in `text-sm` with matches wrapped in `<mark class="bg-highlight text-highlight-foreground rounded-sm">`.
- **Upload dialog**: drop zone is a dashed `border-input` `rounded-lg` area with `bg-muted/40`, accepted types in mono; progress uses shadcn Progress in `primary`.
- **Buttons**: shadcn variants as-is (`default` = spruce, `outline`, `ghost`, `destructive`). Destructive actions always go through ConfirmDialog.
- **Loading, empty and error states are designed for every screen**: route `loading.tsx` uses Skeletons shaped like the real content; EmptyState is left-aligned text with one action, never an illustration; `error.tsx` states what failed and offers "Try again".
- **Focus**: shadcn controls keep their `focus-visible:border-ring ring-ring/50`. Any custom interactive element (tags, list rows, row links) uses `focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring`. Never remove a focus style without replacing it.
- **Keyboard**: everything reachable by Tab in visual order; Enter sends, Shift+Enter newline; Escape closes the source panel and returns focus to the citation tag that opened it; `/` focuses search on the Search page.
- **Motion**: durations are `--duration-fast` 120ms, `--duration-base` 180ms, `--duration-slow` 240ms with `ease-standard` (Tailwind: `duration-150 ease-standard` is acceptable for hover). Allowed: source panel slide (240ms), Sheet/Dialog defaults, hover color changes (120ms), skeleton shimmer. Nothing loops except processing dots and skeletons. `prefers-reduced-motion` disables all of it globally (handled in `globals.css`).
- **Copy**: plain, specific, sentence case. "Atlas couldn't find this in your documents." not "Oops!". Name the source, the page, the collection.

## Do's and Don'ts

- Do show provenance on every answer: inline tags, a Sources list, and a one-click path to the highlighted passage.
- Do keep spruce as the single accent and amber only for highlighted passages and search matches.
- Do set answers and summaries in Newsreader via `answer-prose`; keep the tool chrome in Plex Sans.
- Do use mono for anything that is a reference: page numbers, passage ids, sizes, dates, counts.
- Do keep the reading column at 720px max and answers under 68ch.
- Do design loading, empty and error states for every route, with visible focus and full keyboard support.
- Do verify both themes; dark is warm charcoal, never pure black or navy.
- Don't use gradients, glassmorphism, glow, purple/indigo, or "AI sparkle" iconography anywhere.
- Don't render chat as left/right speech bubbles or put answers in tinted cards.
- Don't build a centered hero followed by a 3-card grid, on any page including auth and empty states.
- Don't use emoji as icons, pill-shaped buttons, or Inter/Geist (this is not nexusflow).
- Don't hardcode colors, font families, or off-scale sizes; add a token to `globals.css` first.
- Don't convey status by color alone; pair with a word or icon.
- Don't animate layout on every message; only the source panel moves.
