# ASTRIKOS UI THEME — MANDATORY DESIGN SYSTEM SPECIFICATION

> **Version** 2.0 · **Issued** 26 Oct 2026 · **Status** Binding · **Scope** Every page, every component, every pixel, every click.
> **Supersedes** `ASTRIKOS-UI-THEME.md` v1.0. Where the two disagree, this file wins.
> Derived from *Astrikos Brand Identity Style Guide (BISG) R0-1* — §1.0 Logo, §2.0 Colour, §3.0 Typography, §5.0 Pattern.
> **Reference implementations:** colour, chrome, layout and page patterns follow the three Sarawak council consoles (SMC Cares Platform · MPKS Road & Asset Intelligence · MPP Padawan Platform). The **KPI detail drawer** and **Download / Document Studio** behaviour follow the Astrikos S!aP BFSI command centre, re-skinned to the tokens in this file.

---

## 0 · AGENT DIRECTIVE — READ THIS FIRST

You have been given this file as the **single source of truth** for the visual design **and the interaction model** of this project. Your task is to build or retheme the entire application so that it matches this specification exactly — how it looks, and what happens when people click.

### 0.1 Rules of engagement

1. **Read this entire file before writing a single line of code.** Do not skim. Do not start editing after section 3. Sections 8 and 9 (KPI drawer, Download) are as binding as the colour tokens.
2. **This file overrides the project's existing design.** Where the current code disagrees with this spec, the spec wins. Where the current code has no opinion, this spec supplies one.
3. **Coverage must be total.** Every page, route, modal, drawer, card, button, table, chart, empty state, loading state and error state. A single unthemed screen is a failed task.
4. **Every KPI card opens the KPI detail drawer (§8).** No exceptions, no KPI card that navigates away, no KPI card that does nothing. A project with KPI cards and no drawer is a failed task.
5. **Every drawer, chart panel and data table offers Download (§9)** through the Document Studio, never through a bare file save.
6. **Do not change data, business rules, routing or APIs** beyond what §8 and §9 need (an endpoint, or a client-side selector, that returns a KPI's series, breakdown and advisory). Markup may be restructured where it is needed to get the specified result.
7. **Do not invent colours, fonts, radii, shadows or spacing.** If a value is not in this file, derive it from the scales in this file. Never reach for a raw hex, a stock Tailwind palette colour, a chart library's default palette, or an arbitrary `px` value.
8. **Both themes are mandatory.** Dark and light must both be implemented and both must be correct, including charts, the drawer and the studio. Shipping only one is a failed task.
9. **When you finish, run the self-audit in §20** and report the result honestly, including anything you could not convert and why.

### 0.2 Execution protocol (follow in order)

| Step | Action |
|------|--------|
| 1 | Inventory the project: list every page/route/screen file, every shared component, every stylesheet, **every KPI card** and every chart. Write the list down — it is your checklist. |
| 2 | Detect the styling system (Tailwind / CSS Modules / SCSS / styled-components / MUI / plain CSS) and the chart library (Recharts / Chart.js / ECharts / other). Pick the matching recipe in §5. |
| 3 | Install the foundation: fonts (§3, §5.8), the token stylesheet (§5.1, including the v2 tokens in §2.4), the framework bridge (§5.2–§5.6), the chart token bridge (§5.9). |
| 4 | Convert shared chrome first: app shell, header, sidebar, page header (§7.1–§7.4). |
| 5 | Convert shared primitives: buttons, inputs, cards, KPI cards, chips, tables, modals, toasts (§7.5–§7.24). |
| 6 | Build the **KPI detail drawer** (§8) and wire **every** KPI card to it. |
| 7 | Build the **Document Studio** (§9) and wire Download from the drawer, chart panels and tables. |
| 8 | Build the AI advisory surfaces (§10) and the maps (§11) if the product has them. |
| 9 | Walk your page checklist from step 1. Convert **every** page. Tick each one off only after checking it in both themes and clicking every KPI card on it. |
| 10 | Purge forbidden patterns (§19) with the grep commands provided. |
| 11 | Run the self-audit (§20) and report. |

> **Never stop halfway and ask "shall I continue with the rest of the pages?"** The answer is always yes. Finish the whole application.

### 0.3 What changed since v1.0

| Area | v1.0 | v2.0 |
|---|---|---|
| KPI card click | Not specified | **Opens the KPI detail drawer** (§7.7, §8). Navigation moves to the drawer footer. |
| KPI detail drawer | Not specified | Full contract: filters, horizon, forecast, compare, trend chart, breakdown, AI advisory, Download (§8). |
| Download | Not specified | Document Studio: view → edit → download as PDF / Excel / CSV / PNG (§9). |
| Tokens | §2.2 / §2.3 | Unchanged values, plus **v2 additions** for charts, forecast and drawer widths (§2.4). |
| Header | Generic | Fixed composition and order (§7.2); header `z-index` 1100; crest lockups may raise height to 74px. |
| Layering | Ad hoc | One z-index scale (§4.5). Modals now sit at 1600, above drawers. |
| Radius | Strict list | Same list, plus two explicit exceptions: concentric inner radius and chart marks (§4.2). |
| Laws | Ten | Twelve — adds *Every KPI is a door* and *AI shows its working* (§1). |
| AI advisory | One chrome button | Five surfaces with one rule set (§10). |
| Maps, login, citizen portal, lists, callouts | Not specified | Specified from the reference implementations (§7.24, §11, §17). |

### 0.4 Where to look when this file is not enough

Use the reference implementations to see a rule applied — never to overrule this file.

| Need | Look at |
|---|---|
| Tokens, shell, KPI cards, panels, maps, login, citizen portal CSS | `MPKS_Road_Asset_Intelligence/src/app-source/client-shared/theme.css` (identical in MPP; SMC differs only in header height and crest plate) |
| Product-specific additions (crest sizes, search, advisory popover, asset views) | `…/client-shared/additions.css` |
| React primitives (`PageHeader`, `Panel`, `KpiCard`, `Modal`, `Field`, `Callout`) | `…/client-shared/ui.tsx` |
| Chart token bridge for Recharts / Leaflet | `…/client-shared/tokens.ts` |
| Shell, header, notifications, toasts | `…/web/src/components/Shell.tsx` |
| Drawer interaction model (behaviour only — **its colours are not ours**) | `bfsi/project/src/components/KpiPanel.jsx`, `ChartCard.jsx`, `charts.jsx`, `DocStudio.jsx` |

---

## 1 · THE TWELVE LAWS

These are the load-bearing rules. Everything else in this document is an elaboration of them.

1. **Depth is light, never outline.** Surfaces lift with a 1px inner top highlight plus a cast shadow. Hairline borders *separate* regions; they never *enclose* a component for decoration. No heavy 2px frames.
2. **Colour carries meaning, never decoration.** Brand accent appears only on: the primary action, the active navigation item, focus rings, selected states, the first data series and the AI affordance. Status hues appear only on genuine status. Everything else is neutral.
3. **Neutral is graphite, not blue-grey.** The dark chassis is a true neutral (`#121212`–`#1A1A1A` family). No blue cast, no violet wash, no `slate-800`.
4. **Two typefaces, no exceptions.** *Lexend Deca* sets every heading, eyebrow, section label and numeric display. *Lato* sets every paragraph, table cell, input, chip and button label. Nothing else is permitted (JetBrains Mono for IDs and code only).
5. **Geometry is 60°.** Chamfers, sweeps, accent rules and gradient angles follow the logo's 60° construction. Practical values: `135deg` for surface gradients, `168deg` for card gradients, `115deg` for sheen.
6. **One radius family.** `6 / 8 / 9 / 10 / 12 / 14 / 999` px. Cards are 14. Controls are 9. Pills are 999. The only exceptions are listed in §4.2.
7. **Everything is a token.** Components consume `var(--app-*)`. No component hard-codes a hex value, ever. Retheming the whole product must be possible by editing the token block alone.
8. **Chrome is identity, not decoration.** The metallic §1.0 gradient appears on the logo mark and on exactly **one** control: the header AI Advisory button (§7.9). Using it anywhere else cheapens it and is a spec violation.
9. **Motion is brief and eased.** 120–300ms, `cubic-bezier(0.22, 1, 0.36, 1)`. Nothing bounces. Nothing loops except deliberate ambience and live indicators. `prefers-reduced-motion` is always honoured.
10. **Accessibility is not optional.** AA contrast minimum, one visible focus ring style everywhere, keyboard reachable, 44px minimum touch target on touch viewports.
11. **Every KPI is a door.** Clicking any KPI card slides in the KPI detail drawer from the right: the number, its trend and forecast, its breakdown, what the AI makes of it, and a Download. KPI cards never navigate away and are never inert.
12. **AI shows its working.** Every AI output names its engine, shows the drivers or evidence behind it, links to the records it is about, and leaves the decision to a person. AI never acts silently.

---

## 2 · COLOUR — THE COMPLETE PALETTE

### 2.1 Brand source colours (BISG §2.0 — immutable)

| Token | Hex | Role |
|-------|-----|------|
| Primary / Ink | `#353248` | The brand. Body ink and primary action in light mode. |
| Carbon | `#2F2E33` | Neutral dark. |
| Steel | `#565559` | Secondary text, light mode. |
| Mist | `#E8E6F2` | Raised surface, light mode. |
| Paper | `#F7F7FA` | Soft surface, light mode. |
| Lilac | `#D9D3FF` | Interactive, lightest. |
| Periwinkle | `#A597FF` | Interactive, primary accent. |
| Iris | `#8B82C3` | Interactive, damped — the action button in dark mode. |
| Slate | `#7D7A91` | Faint text, light mode. |
| Go | `#0EBC53` | Status success. |
| Stop | `#D43434` | Status danger. |

> These eleven values are the brand. Every token below is derived from them.

### 2.2 Dark theme tokens — **copy verbatim**

```
/* Master panel colour — retheme every card and panel from here */
--app-panel:          #1A1A1A;

/* Surface ladder: ground → chrome → panel → raised */
--app-bg:             #121212;
--app-chrome-bg:      #171717;
--app-bg-elevated:    #212121;
--app-surface:        #1E1E1E;
--app-surface-soft:   #161616;
--app-surface-raised: #272727;

/* Hairlines */
--app-border:         #2B2B2B;
--app-border-soft:    #232323;
--app-border-strong:  #3A3A3A;
--app-panel-border:   #282828;

/* Type */
--app-text:           #ECECEC;
--app-text-muted:     #A6A6A6;
--app-text-faint:     #787878;

/* Interactive */
--app-accent:         #A79EDA;
--app-accent-strong:  #BDB5E8;
--app-accent-soft:    #C9C3E6;
--app-accent-deep:    #8B82C3;
--app-accent-bg:      rgba(167, 158, 218, 0.10);
--app-accent-border:  rgba(167, 158, 218, 0.26);
--app-glow:           rgba(167, 158, 218, 0.20);

/* Action button */
--app-btn:            #8B82C3;
--app-btn-hover:      #9C93D0;
--app-btn-text:       #FFFFFF;
--app-btn-shadow:     rgba(139, 130, 195, 0.26);

/* Labels on coloured fills */
--app-on-accent:        #FFFFFF;
--app-on-color:         #FFFFFF;
--app-accent-chip-text: #000000;

/* AI / advisory */
--app-advisory:        #8279BC;
--app-advisory-soft:   #9A91CE;
--app-advisory-strong: #6F66A8;
--app-advisory-deep:   #5E5691;
--app-advisory-panel:  #6F66A8;
--app-advisory-border: rgba(130, 121, 188, 0.42);

/* Status */
--app-success:        #22B15C;
--app-success-strong: #1B9A4E;
--app-success-soft:   #4CC47E;
--app-success-bg:     rgba(34, 177, 92, 0.13);
--app-success-border: rgba(34, 177, 92, 0.30);
--app-warning:        #D99B3C;
--app-warning-soft:   #E5B060;
--app-warning-strong: #B8801F;
--app-warning-bg:     rgba(217, 155, 60, 0.13);
--app-warning-border: rgba(217, 155, 60, 0.30);
--app-danger:         #DC4A4A;
--app-danger-soft:    #E86D6D;
--app-danger-strong:  #B93535;
--app-danger-bg:      rgba(220, 74, 74, 0.13);
--app-danger-border:  rgba(220, 74, 74, 0.30);
--app-info:           #5E9BD1;
--app-info-soft:      #7FB2DF;
--app-info-strong:    #4179AE;
--app-info-bg:        rgba(94, 155, 209, 0.13);
--app-info-border:    rgba(94, 155, 209, 0.30);

/* Secondary data series */
--app-violet:      #8279BC;
--app-violet-bg:   rgba(130, 121, 188, 0.12);
--app-teal:        #3FB3A6;
--app-teal-strong: #2F9186;
--app-teal-bg:     rgba(63, 179, 166, 0.12);

/* Charts */
--app-chart-tooltip-bg:     #212121;
--app-chart-tooltip-border: #3A3A3A;
--app-chart-grid:           rgba(255, 255, 255, 0.055);
--app-success-bar:          rgba(34, 177, 92, 0.88);
--app-warning-bar:          rgba(217, 155, 60, 0.88);
--app-danger-bar:           rgba(220, 74, 74, 0.88);

/* Elevation */
--app-shadow-xs: 0 1px 2px rgba(0, 0, 0, 0.55);
--app-shadow-sm: 0 2px 8px rgba(0, 0, 0, 0.42);
--app-shadow-md: 0 6px 20px rgba(0, 0, 0, 0.40);
--app-shadow-lg: 0 18px 48px rgba(0, 0, 0, 0.52);
--app-edge-light: inset 0 1px 0 rgba(255, 255, 255, 0.04);

/* Tinted modal / callout cards */
--app-modal-success-bg:      #102418;
--app-modal-success-border:  #1D4A30;
--app-modal-warning-bg:      #261C0D;
--app-modal-warning-border:  #4A3717;
--app-modal-danger-bg:       #271212;
--app-modal-danger-border:   #4D2222;
--app-modal-info-bg:         #141D26;
--app-modal-info-border:     #26384A;
--app-modal-advisory-bg:     #1B1926;
--app-modal-advisory-border: #35314A;
--app-modal-teal-bg:         #102220;
--app-modal-teal-border:     #1D443F;

/* Layout */
--app-sidebar-w: 248px;
--app-header-h:  64px;

/* §1.0 chrome stops — bright set, for dark ground */
--astk-metal-1: #FFFFFF;
--astk-metal-2: #D6D2E4;
--astk-metal-3: #8F8AA8;
--astk-metal-4: #F4F3F8;
--astk-metal-5: #A9A3C0;
--astk-metal-6: #615C7A;
--astk-metal-7: #C3BED4;
--astk-metal-8: #7C7792;
--astk-metal-bevel: rgba(255, 255, 255, 0.55);

--app-pattern-opacity: 0.05;
--app-pattern-stroke:  #A79EDA;
```

### 2.3 Light theme tokens — **copy verbatim**

```
--app-panel:          #FFFFFF;

--app-bg:             #F4F3F9;
--app-chrome-bg:      #FFFFFF;
--app-bg-elevated:    #FFFFFF;
--app-surface:        #FFFFFF;
--app-surface-soft:   #F7F7FA;   /* §2.0 paper */
--app-surface-raised: #E8E6F2;   /* §2.0 mist  */

--app-border:         #E2DFEF;
--app-border-soft:    #EDEBF5;
--app-border-strong:  #CBC6DD;
--app-panel-border:   #E6E3F1;

--app-text:           #353248;   /* §2.0 primary as body ink */
--app-text-muted:     #565559;
--app-text-faint:     #7D7A91;

--app-accent:         #5B4BC4;
--app-accent-strong:  #4A3BA8;
--app-accent-soft:    #8B82C3;
--app-accent-deep:    #353248;
--app-accent-bg:      rgba(91, 75, 196, 0.075);
--app-accent-border:  rgba(91, 75, 196, 0.22);
--app-glow:           rgba(91, 75, 196, 0.15);

--app-btn:            #353248;
--app-btn-hover:      #474264;
--app-btn-text:       #FFFFFF;
--app-btn-shadow:     rgba(53, 50, 72, 0.22);

--app-on-accent:        #FFFFFF;
--app-on-color:         #FFFFFF;
--app-accent-chip-text: #FFFFFF;

--app-advisory:        #5B4BC4;
--app-advisory-soft:   #7466D2;
--app-advisory-strong: #4A3BA8;
--app-advisory-deep:   #3B2F87;
--app-advisory-panel:  #4A3BA8;
--app-advisory-border: rgba(91, 75, 196, 0.38);

/* Status — darkened to hold AA against paper */
--app-success:        #0A8F42;
--app-success-strong: #077535;
--app-success-soft:   #2FA45F;
--app-success-bg:     rgba(10, 143, 66, 0.09);
--app-success-border: rgba(10, 143, 66, 0.26);
--app-warning:        #9A6512;
--app-warning-soft:   #B8791A;
--app-warning-strong: #7A4F0C;
--app-warning-bg:     rgba(154, 101, 18, 0.09);
--app-warning-border: rgba(154, 101, 18, 0.26);
--app-danger:         #BE2E2E;
--app-danger-soft:    #D14545;
--app-danger-strong:  #9C2323;
--app-danger-bg:      rgba(190, 46, 46, 0.08);
--app-danger-border:  rgba(190, 46, 46, 0.24);
--app-info:           #2F6FBF;
--app-info-soft:      #4B87D1;
--app-info-strong:    #22558F;
--app-info-bg:        rgba(47, 111, 191, 0.08);
--app-info-border:    rgba(47, 111, 191, 0.24);

--app-violet:      #5B4BC4;
--app-violet-bg:   rgba(91, 75, 196, 0.09);
--app-teal:        #1F7F74;
--app-teal-strong: #166159;
--app-teal-bg:     rgba(31, 127, 116, 0.09);

--app-chart-tooltip-bg:     #FFFFFF;
--app-chart-tooltip-border: #CBC6DD;
--app-chart-grid:           rgba(53, 50, 72, 0.09);
--app-success-bar:          rgba(10, 143, 66, 0.85);
--app-warning-bar:          rgba(154, 101, 18, 0.85);
--app-danger-bar:           rgba(190, 46, 46, 0.85);

--app-shadow-xs: 0 1px 2px rgba(53, 50, 72, 0.06);
--app-shadow-sm: 0 2px 8px rgba(53, 50, 72, 0.07);
--app-shadow-md: 0 6px 20px rgba(53, 50, 72, 0.09);
--app-shadow-lg: 0 18px 48px rgba(53, 50, 72, 0.14);
--app-edge-light: inset 0 1px 0 rgba(255, 255, 255, 0.9);

--app-modal-success-bg:      rgba(10, 143, 66, 0.07);
--app-modal-success-border:  rgba(10, 143, 66, 0.28);
--app-modal-warning-bg:      rgba(154, 101, 18, 0.08);
--app-modal-warning-border:  rgba(154, 101, 18, 0.28);
--app-modal-danger-bg:       rgba(190, 46, 46, 0.07);
--app-modal-danger-border:   rgba(190, 46, 46, 0.26);
--app-modal-info-bg:         rgba(47, 111, 191, 0.07);
--app-modal-info-border:     rgba(47, 111, 191, 0.26);
--app-modal-advisory-bg:     rgba(91, 75, 196, 0.07);
--app-modal-advisory-border: rgba(91, 75, 196, 0.26);
--app-modal-teal-bg:         rgba(31, 127, 116, 0.07);
--app-modal-teal-border:     rgba(31, 127, 116, 0.26);

--app-sidebar-w: 248px;
--app-header-h:  64px;

/* §1.0 chrome stops — ink set, for paper ground */
--astk-metal-1: #6E6980;
--astk-metal-2: #45415C;
--astk-metal-3: #353248;
--astk-metal-4: #837D97;
--astk-metal-5: #423E59;
--astk-metal-6: #2A2739;
--astk-metal-7: #605B78;
--astk-metal-8: #3B3750;
--astk-metal-bevel: rgba(255, 255, 255, 0.30);

--app-pattern-opacity: 0.06;
--app-pattern-stroke:  #8B82C3;
```

### 2.4 v2 additions — **append to both blocks, copy verbatim**

These tokens are new in v2. They exist so that charts, the forecast and the drawer never fall back to a library default or a raw value. They are derived from §2.2 / §2.3 — do not change them independently.

**2.4a — append to the dark block (§2.2):**

```
/* ── v2 · charts, forecast, drawer ── */
--app-series-1:        #A79EDA;                    /* = accent · first series · the "Actual" line */
--app-series-1-fill:   rgba(167, 158, 218, 0.14);  /* area under the Actual line */
--app-chart-ref:       #787878;                    /* = text-faint · previous-period comparison line */
--app-forecast:        #8279BC;                    /* = advisory · forecast line and forecast figures */
--app-forecast-band:   rgba(130, 121, 188, 0.16);  /* 95% prediction band */
--app-forecast-ghost:  rgba(130, 121, 188, 0.40);  /* forecast bars in breakdowns */
--app-drawer-w:        540px;                      /* KPI detail drawer */
--app-drawer-w-sm:     400px;                      /* every other right drawer */
--app-studio-inset:    18px;                       /* Document Studio margin from the viewport */
```

**2.4b — append to the light block (§2.3):**

```
/* ── v2 · charts, forecast, drawer ── */
--app-series-1:        #5B4BC4;
--app-series-1-fill:   rgba(91, 75, 196, 0.10);
--app-chart-ref:       #7D7A91;
--app-forecast:        #7466D2;                    /* = advisory-soft · lighter than the Actual ink */
--app-forecast-band:   rgba(91, 75, 196, 0.10);
--app-forecast-ghost:  rgba(91, 75, 196, 0.28);
--app-drawer-w:        540px;
--app-drawer-w-sm:     400px;
--app-studio-inset:    18px;
```

**Header height exception.** `--app-header-h` is `64px`. A product whose header lockup carries a council crest taller than 48px (e.g. SMC Cares) may set it to `74px` — in **both** theme blocks, and nowhere else. Every element positioned from the header (drawers, toasts, sticky offsets) reads the token, so nothing else changes.

### 2.5 Token selection guide — which token, when

| You are styling… | Use |
|---|---|
| The page background behind everything | `--app-bg` |
| A fixed header or sidebar rail | `--app-chrome-bg` |
| A card, panel, KPI card or widget | gradient `168deg, var(--app-surface) → var(--app-surface-soft)` |
| A popover, dropdown, menu, modal body, **drawer**, **studio** | `--app-bg-elevated` |
| An inset well, an input, a nested tile, a **drawer chart well** | `--app-surface-soft` |
| A hovered row, a table header, a track, an icon tile | `--app-surface-raised` |
| A divider between sections | `--app-border` |
| A faint divider inside a list | `--app-border-soft` |
| The edge of a floating element (drawer, popover, modal) | `--app-border-strong` |
| Primary copy, headings, values | `--app-text` |
| Secondary copy, labels, descriptions | `--app-text-muted` |
| Placeholder, timestamp, hint, eyebrow, axis label | `--app-text-faint` |
| The primary CTA fill | `--app-btn` |
| An active nav item, focus ring, selected state, active filter | `--app-accent` |
| A subtle accent wash behind a selected item | `--app-accent-bg` |
| The Actual line / first bar series | `--app-series-1` |
| A previous-period comparison line | `--app-chart-ref` |
| A forecast line, forecast figure, forecast toggle | `--app-forecast` (line/figure) · `--app-advisory` family (controls) |
| The 95% prediction band | `--app-forecast-band` |
| An AI advisory card or callout | `--app-modal-advisory-bg` / `--app-modal-advisory-border` |
| An AI action button (Apply) | `--app-advisory-strong` fill (§7.8) |

### 2.6 Tone vocabulary — one word, everywhere

Components that carry meaning take a `tone`. The same six words are used for chips, KPI icon tiles, callouts, toasts, bars, map markers and advisory levels. Never invent a seventh.

| Tone | Meaning | Text / icon | Fill | Border |
|---|---|---|---|---|
| `accent` | Selected, in progress, AI-adjacent, default for neutral-positive | `--app-accent` | `--app-accent-bg` | `--app-accent-border` |
| `info` | Informational, scheduled, new, submitted | `--app-info` | `--app-info-bg` | `--app-info-border` |
| `success` | Healthy, done, verified, on target | `--app-success` | `--app-success-bg` | `--app-success-border` |
| `warning` | Degraded, pending, awaiting, due soon | `--app-warning` | `--app-warning-bg` | `--app-warning-border` |
| `danger` | Critical, overdue, failed, offline, reopened | `--app-danger` | `--app-danger-bg` | `--app-danger-border` |
| `neutral` | Inactive, closed, unknown, cancelled | `--app-text-muted` | `--app-surface-raised` | `--app-border` |

**Severity mapping** (used by every municipal POC): `Low → neutral · Medium → info · High → warning · Critical → danger`.
**RAG mapping** (KPI health): `normal → success · warning → warning · critical → danger`.

---

## 3 · TYPOGRAPHY

### 3.1 Families — mandatory

```html
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Lexend+Deca:wght@300;400;500;600;700&family=Lato:ital,wght@0,300;0,400;0,700;0,900;1,400&display=swap" rel="stylesheet">
```

Or, in CSS:

```css
@import url('https://fonts.googleapis.com/css2?family=Lexend+Deca:wght@300;400;500;600;700&family=Lato:ital,wght@0,300;0,400;0,700;0,900;1,400&display=swap');
```

Products that must run offline or on-premise self-host the same faces instead (§5.8).

| Family | Stack | Used for |
|---|---|---|
| **Lexend Deca** | `'Lexend Deca', system-ui, sans-serif` | All headings `h1–h6`, page titles, panel titles, drawer titles, eyebrows, section labels, nav section labels, KPI values, mini-stat values, avatar initials, tab labels, the logo lockup |
| **Lato** | `'Lato', system-ui, -apple-system, sans-serif` | All body copy, paragraphs, table cells, input text, button labels, chips, KPI labels, filter pills, legends, axis labels, helper text |
| **JetBrains Mono** *(optional)* | `'JetBrains Mono', ui-monospace, SFMono-Regular, monospace` | Record IDs, codes, logs, hashes, temporary passwords only |

> **Never** use Inter, Roboto, Open Sans, the system default, or any other face. Lato is the `body` default; Lexend Deca is applied to headings by the global rule. Set chart libraries' default font to Lato (§5.9).

### 3.2 Scale (BISG §3.0) — exact values

| Class | Family | Size | Line-height | Tracking | Weight | Use |
|---|---|---|---|---|---|---|
| `.astk-h1` | Lexend Deca | 64px | 1.04 | −0.035em | 700 | Hero / marketing only |
| `.astk-h2` | Lexend Deca | 32px | 1.14 | −0.024em | 700 | Section hero, auth title |
| `.astk-h3` | Lexend Deca | 20px | 1.26 | −0.014em | 700 | **Page title (default)**, modal title |
| `.astk-h4` | Lexend Deca | 12px | 1.34 | +0.02em | 700 | Card title, panel heading |
| `.astk-body1` | Lato | 16px | 1.6 | — | 400 | Long-form copy |
| `.astk-body1-bold` | Lato | 16px | 1.6 | — | 700 | Emphasis in long-form |
| `.astk-body2` | Lato | 14px | 1.55 | — | 400 | **App default** (`body` font-size) |
| `.astk-tiny` | Lato | 10px | 1.4 | +0.04em | 400 | Timestamps, footnotes |
| `.astk-tiny-bold` | Lato | 10px | 1.4 | +0.04em | 700 | Micro-labels |
| `.astk-eyebrow` | Lexend Deca | 10px | — | +0.14em | 600 | UPPERCASE section eyebrow, `--app-text-faint` |

**In-app practical sizes** (all Lato unless noted):

| Element | Spec |
|---|---|
| Page title | 20px / 700 Lexend |
| Page subtitle | 12px / 400, `--app-text-muted` |
| Panel title | 13px / 700 Lexend |
| KPI card label | 10.5px / 700 uppercase +0.06em, `--app-text-faint` |
| KPI card value | 28px / 700 Lexend, tabular |
| KPI drawer hero value | 34px / 700 Lexend, tabular; unit 13px / 700 `--app-text-faint` |
| Drawer title | 13px / 700 Lexend; sub 11px `--app-text-faint` |
| Drawer section label | 10px / 600 Lexend uppercase +0.12em, `--app-text-muted` |
| Mini-stat value | 16px / 700 Lexend; label 10.5px `--app-text-faint` |
| Nav item | 13px / 600 |
| Nav section label | 9.5px / 600 Lexend uppercase +0.15em |
| Button | 12.5px / 700 (md), 11px (sm), 10.5px (xs) |
| Input | 12.5px / 400 |
| Filter pill | 11px / 700 |
| Table header | 10.5px / 700 uppercase +0.06em |
| Table cell | 12px / 400 (compact 11px) |
| Chip | 9.5px / 700 uppercase +0.06em |
| Legend | 10.5px / 700, `--app-text-muted` |
| Axis tick | 9.5–10px / 400, `--app-text-faint`; category axis 10.5px / 700 `--app-text-muted` |
| Helper / footnote | 10–11.5px, `--app-text-faint` |

### 3.3 Numerals

Every metric, KPI, table number, currency, percentage, delta and axis label **must** use tabular lining figures:

```css
.astk-numeric { font-variant-numeric: tabular-nums lining-nums; font-feature-settings: 'tnum' 1, 'lnum' 1; }
```

### 3.4 Typographic rules

- Headings are **always** Lexend Deca 700. Never a lighter weight, never Lato.
- Body is **always** Lato. Never Lexend Deca for a paragraph.
- Negative tracking on large headings, positive tracking on small uppercase labels. Never the reverse.
- Sentence case for titles and buttons. UPPERCASE only for eyebrows, section labels, chips, RAG labels, table headers and nav section labels.
- Maximum measure for prose: `68ch`.
- Never centre-align a paragraph longer than two lines.
- Delta glyphs: `▲` (U+25B2) and `▼` (U+25BC) are permitted inside trend badges and mini-stats only. They are typography, not icons; everything else uses Lucide.

---

## 4 · SPACE, SHAPE, DEPTH, MOTION, LAYERS

### 4.1 Spacing scale (4px base)

`2 · 4 · 6 · 8 · 10 · 12 · 14 · 16 · 18 · 20 · 24 · 28 · 32 · 40 · 48 · 64`

| Context | Value |
|---|---|
| Icon ↔ label gap | 6–8px |
| Inside a chip | 2px 9px |
| Inside a control (button) | 0 14px, height 34px |
| Inside a card | 18px 20px 16px |
| Inside a drawer header / footer | 12px 16px |
| Inside a drawer body | 16px, 16px between blocks |
| Inside a drawer chart well | 12px |
| Between cards in a grid | 16px (desktop), 12px (mobile) |
| Between page sections | 16px (inside `.page`) · 24px between major groups |
| Page content padding | 24px (desktop), 16px (tablet), 12px (mobile) |
| Page header bottom | 14px padding above its rule |

### 4.2 Radius

| Token | Value | Applies to |
|---|---|---|
| `xs` | 6px | Focus ring rounding, tiny tags, trend badges, xs buttons |
| `sm` | 8px | Icon tiles, menu items, toggle chips, tooltips |
| `md` | **9px** | **Buttons, inputs, icon buttons, nav items, filter pills, recommendation rows** (the default control radius) |
| `lg` | 10px | Segmented control shell, mini-stats, small panels, callouts |
| `xl` | 12px | Dropdowns, popovers, menus, toasts, drawer chart wells, AI advisory card |
| `panel` | **14px** | **Cards, KPI cards, panels, modals, the Document Studio** (the default surface radius) |
| `full` | 999px | Chips, avatars, progress tracks, status dots, count badges, live pills |

**Only two exceptions exist:**
1. **Concentric inner radius.** An element nested inside a padded shell uses *outer radius − padding*: a segment button inside a 10px shell with 3px padding is **7px**. Never invent any other inner value.
2. **Chart marks, glyph boxes and rules.** Bar ends 3–4px; legend swatches 2px; checkbox glyph boxes 3px; the rounded end of the 3px nav marker 3px. These are marks, not UI surfaces.

Nothing else. No `4px` panels, no `16px`, no `20px`, no `borderRadius: '50%'` on non-circular things.

### 4.3 Elevation — the depth formula

Every raised surface uses **shadow + edge light together**:

```css
box-shadow: var(--app-shadow-sm), var(--app-edge-light);
```

| Level | Shadow token | Used by |
|---|---|---|
| 0 | none | Page ground, flat sections, drawer wells |
| 1 | `--app-shadow-xs` | Segmented controls, inline wells |
| 2 | `--app-shadow-sm` | **Cards and panels at rest** |
| 3 | `--app-shadow-md` | **Cards on hover**, the open KPI card, sticky header, tooltips |
| 4 | `--app-shadow-lg` | Dropdowns, popovers, modals, **drawers**, **the studio**, toasts |

### 4.4 Motion

```css
@keyframes spin           { to { transform: rotate(360deg); } }
@keyframes slide-up       { from { transform: translateY(8px);   opacity: 0; } to { transform: translateY(0); opacity: 1; } }
@keyframes slide-in-right { from { transform: translateX(100%);  opacity: 0; } to { transform: translateX(0); opacity: 1; } }
@keyframes fade-in        { from { opacity: 0; } to { opacity: 1; } }
@keyframes astk-rise      { from { transform: translateY(14px);  opacity: 0; } to { transform: translateY(0); opacity: 1; } }
@keyframes astk-sheen     { 0% { background-position: 0% 50%; } 100% { background-position: 200% 50%; } }
@keyframes pulse-glow     { 0%,100% { box-shadow: 0 0 0 0 var(--app-accent-border); } 50% { box-shadow: 0 0 16px 2px var(--app-glow); } }
```

| Interaction | Duration | Easing |
|---|---|---|
| Colour / background / border change | 120–150ms | `ease` |
| Hover lift on a card | 220ms | `cubic-bezier(0.22, 1, 0.36, 1)` |
| Press (`:active`) | 80ms | `ease` |
| Dropdown / menu / popover entrance | 160–180ms | `cubic-bezier(0.22, 1, 0.36, 1)` |
| Modal entrance | 250ms | `cubic-bezier(0.22, 1, 0.36, 1)` |
| **Drawer slide-in** | **300ms** | `cubic-bezier(0.22, 1, 0.36, 1)` |
| Drawer refresh dim (filter change) | 150ms | `ease` |
| Studio entrance | 200ms fade | `ease-out` |
| Progress-bar fill | 450ms | `cubic-bezier(0.22, 1, 0.36, 1)` |
| Chart redraw | 0–350ms (prefer 0 for live data) | library default ease-out |
| Theme switch | 240ms | `ease` |

**Press feedback:** buttons `translateY(1px)`; icon buttons `scale(0.95)`. **Hover lift:** cards `translateY(-2px)`. Nothing scales up on hover. Nothing bounces.

`prefers-reduced-motion: reduce` must collapse all of it to `0.01ms` — the rule is in §5.1 and is non-negotiable.

### 4.5 Layers — the one z-index scale

| Layer | `z-index` |
|---|---|
| Page content, charts | auto |
| In-component stacking (pattern layers, sticky table headers) | 0 · 1 · 2 · 3 · 10 |
| Map overlays (`.map-controls`, `.map-title`, `.map-float`, legends) | 800 |
| App header (sits above Leaflet panes) | 1100 |
| Mobile navigation backdrop | 1300 |
| Mobile navigation drawer | 1400 |
| Right-drawer click-catcher | 1450 |
| **Right drawer** (KPI drawer and every other right drawer) | **1500** |
| Modal backdrop and modal | 1600 |
| Document Studio catcher / studio | 1900 / 1950 |
| Popovers, dropdowns, header menus, search results | 2000 |
| Toasts | 3000 |
| Guided-tour / copilot overlays | 4000 |

Never use a value that is not in this table.

---

## 5 · INSTALLATION

### 5.1 The token stylesheet — create `theme.css` and import it first

> This is the complete foundation. Paste it verbatim, filling §2.2 + §2.4a and §2.3 + §2.4b into the two blocks. Import it **before** any other stylesheet, and before Tailwind's `@tailwind utilities` if Tailwind is present.

```css
@import url('https://fonts.googleapis.com/css2?family=Lexend+Deca:wght@300;400;500;600;700&family=Lato:ital,wght@0,300;0,400;0,700;0,900;1,400&display=swap');

/* 1 · TOKENS — DARK (default) */
:root,
body[data-theme='dark'] {
  color-scheme: dark;
  /* ↓ paste the whole of §2.2, then §2.4a, here ↓ */
}

/* 2 · TOKENS — LIGHT */
body[data-theme='light'] {
  color-scheme: light;
  /* ↓ paste the whole of §2.3, then §2.4b, here ↓ */
}

/* 3 · BASE & TYPOGRAPHY */
*, *::before, *::after { box-sizing: border-box; }
html { -webkit-text-size-adjust: 100%; }
html, body, #root { height: 100%; }

body {
  margin: 0;
  font-family: 'Lato', system-ui, -apple-system, sans-serif;
  font-size: 14px;
  line-height: 1.55;
  color: var(--app-text);
  background: var(--app-bg);
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
  text-rendering: optimizeLegibility;
  transition: background 0.24s ease, color 0.24s ease;
}

h1, h2, h3, h4, h5, h6,
.page-title, .astk-display {
  font-family: 'Lexend Deca', system-ui, sans-serif;
  font-weight: 700;
  letter-spacing: -0.018em;
  color: var(--app-text);
}

.astk-h1 { font-family: 'Lexend Deca', sans-serif; font-weight: 700; font-size: 64px; line-height: 1.04; letter-spacing: -0.035em; }
.astk-h2 { font-family: 'Lexend Deca', sans-serif; font-weight: 700; font-size: 32px; line-height: 1.14; letter-spacing: -0.024em; }
.astk-h3 { font-family: 'Lexend Deca', sans-serif; font-weight: 700; font-size: 20px; line-height: 1.26; letter-spacing: -0.014em; }
.astk-h4 { font-family: 'Lexend Deca', sans-serif; font-weight: 700; font-size: 12px; line-height: 1.34; letter-spacing: 0.02em; }
.astk-body1      { font-family: 'Lato', sans-serif; font-size: 16px; line-height: 1.6; }
.astk-body1-bold { font-family: 'Lato', sans-serif; font-size: 16px; line-height: 1.6; font-weight: 700; }
.astk-body2      { font-family: 'Lato', sans-serif; font-size: 14px; line-height: 1.55; }
.astk-tiny       { font-family: 'Lato', sans-serif; font-size: 10px; line-height: 1.4; letter-spacing: 0.04em; }
.astk-tiny-bold  { font-family: 'Lato', sans-serif; font-size: 10px; line-height: 1.4; letter-spacing: 0.04em; font-weight: 700; }

.astk-numeric, .kpi-value, .kpi-hero-num {
  font-variant-numeric: tabular-nums lining-nums;
  font-feature-settings: 'tnum' 1, 'lnum' 1;
}

.astk-eyebrow {
  font-family: 'Lexend Deca', sans-serif;
  font-size: 10px; font-weight: 600;
  text-transform: uppercase; letter-spacing: 0.14em;
  color: var(--app-text-faint);
}

::selection { background: var(--app-accent); color: #1C1830; }
body[data-theme='light'] ::selection { background: var(--app-accent); color: #FFFFFF; }

/* 4 · SCROLLBARS — thin, always present so layout never shifts */
* { scrollbar-width: thin; scrollbar-color: var(--app-border-strong) transparent; }
::-webkit-scrollbar { width: 10px; height: 10px; }
::-webkit-scrollbar-track { background: transparent; }
::-webkit-scrollbar-thumb {
  background: var(--app-border-strong);
  border-radius: 999px;
  border: 3px solid transparent;
  background-clip: content-box;
}
::-webkit-scrollbar-thumb:hover { background: var(--app-accent-deep); background-clip: content-box; }
::-webkit-scrollbar-corner { background: transparent; }
.scrollbar-hide { -ms-overflow-style: none; scrollbar-width: none; }
.scrollbar-hide::-webkit-scrollbar { display: none; }

/* 5 · FOCUS — one ring, everywhere, keyboard only */
:focus-visible {
  outline: 2px solid var(--app-accent);
  outline-offset: 2px;
  border-radius: 6px;
}
button:focus:not(:focus-visible),
a:focus:not(:focus-visible),
input:focus:not(:focus-visible) { outline: none; }

/* 6 · MOTION */
@keyframes spin { to { transform: rotate(360deg); } }
@keyframes slide-up { from { transform: translateY(8px); opacity: 0; } to { transform: translateY(0); opacity: 1; } }
@keyframes slide-in-right { from { transform: translateX(100%); opacity: 0; } to { transform: translateX(0); opacity: 1; } }
@keyframes fade-in { from { opacity: 0; } to { opacity: 1; } }
@keyframes pulse-glow { 0%,100% { box-shadow: 0 0 0 0 var(--app-accent-border); } 50% { box-shadow: 0 0 16px 2px var(--app-glow); } }
@keyframes astk-sheen { 0% { background-position: 0% 50%; } 100% { background-position: 200% 50%; } }
@keyframes astk-rise { from { transform: translateY(14px); opacity: 0; } to { transform: translateY(0); opacity: 1; } }

.animate-slide-up       { animation: slide-up 0.25s cubic-bezier(0.22, 1, 0.36, 1); }
.animate-slide-in-right { animation: slide-in-right 0.3s cubic-bezier(0.22, 1, 0.36, 1); }
.animate-fade-in        { animation: fade-in 0.22s ease-out; }
.animate-pulse-glow     { animation: pulse-glow 2.2s ease-in-out infinite; }
.astk-rise              { animation: astk-rise 0.4s cubic-bezier(0.22, 1, 0.36, 1) both; }

@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
  }
}

/* 7 · FORM CONTROLS — native elements, brought onto the palette */
input, select, textarea { font-family: 'Lato', sans-serif; }
select option { background: var(--app-bg-elevated); color: var(--app-text); }
input[type='checkbox'], input[type='radio'], input[type='range'] { accent-color: var(--app-accent); }

/* 8 · UTILITIES */
.sr-only { position:absolute; width:1px; height:1px; overflow:hidden; clip:rect(0 0 0 0); white-space:nowrap; }
.mono  { font-family:'JetBrains Mono', ui-monospace, SFMono-Regular, monospace; font-size:11.5px; }
.muted { color:var(--app-text-muted); }
.faint { color:var(--app-text-faint); }
.small { font-size:11px; }
.nowrap { white-space:nowrap; }
a { color:var(--app-accent); }
p { margin:0 0 8px; max-width:68ch; }
```

Then append every component class from §6–§11 to the same file.

### 5.2 Tailwind projects

Add to `tailwind.config.js`. **Re-point the stock ramps** — this is the key move: a legacy `bg-slate-800` or `text-purple-400` anywhere in the codebase automatically lands on-brand, and no future edit can reintroduce stock Tailwind blue-grey.

```js
const graphite = { 50:'#F7F7FA',100:'#E8E6F2',200:'#D6D6D6',300:'#B4B4B4',400:'#8E8E8E',500:'#6E6E6E',600:'#4A4A4A',700:'#333333',800:'#242424',900:'#1A1A1A',950:'#121212' };
const periwinkle = { 50:'#F2F0FF',100:'#E4DFFF',200:'#D9D3FF',300:'#C8BEFF',400:'#BCB0FF',500:'#A597FF',600:'#7B5FE0',700:'#6849CC',800:'#5B3FB8',900:'#463091',950:'#2A1C5C' };
const brandGreen = { 50:'#E8FBF0',100:'#C6F5DA',200:'#94EBBB',300:'#6EE7A4',400:'#34D47C',500:'#0EBC53',600:'#0BA648',700:'#098A3C',800:'#076B2F',900:'#054F23',950:'#032E14' };
const brandRed = { 50:'#FDEEEE',100:'#F9D5D5',200:'#F2B4B4',300:'#EFA8A8',400:'#E86A6A',500:'#D43434',600:'#BE2E2E',700:'#A82828',800:'#8A2020',900:'#6B1919',950:'#3F0F0F' };
const brandAmber = { 50:'#FEF7EA',100:'#FCEBCB',200:'#F8D89B',300:'#F5C87A',400:'#F0B65C',500:'#E8A33D',600:'#C4882F',700:'#A87226',800:'#87591D',900:'#664215',950:'#3D270C' };
const brandOrange = { 50:'#FEF3EB',100:'#FCE2CE',200:'#F8C79F',300:'#F5B681',400:'#F2A365',500:'#EE8B3D',600:'#CC7430',700:'#A85E27',800:'#854A1F',900:'#633717',950:'#3B210E' };
const brandAzure = { 50:'#EFF4FF',100:'#DAE5FF',200:'#BFD2FF',300:'#A6C4FF',400:'#8AAEFF',500:'#6E9BFF',600:'#5C87F0',700:'#4A72D6',800:'#3A5CAD',900:'#2B4483',950:'#1A294F' };
const brandTeal = { 50:'#E9FBF8',100:'#C9F4ED',200:'#A3ECE0',300:'#8FE9DA',400:'#6FD9C8',500:'#4FC9BA',600:'#2F9E91',700:'#25837A',800:'#1D6660',900:'#154B47',950:'#0C2C2A' };

export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx,vue,svelte}'],
  theme: {
    extend: {
      colors: {
        /* Brand tokens — preferred for new code */
        astrikos: {
          ink:'#353248', carbon:'#2F2E33', steel:'#565559', mist:'#E8E6F2', paper:'#F7F7FA',
          lilac:'#D9D3FF', periwinkle:'#A597FF', iris:'#8B82C3', slate:'#7D7A91',
          go:'#0EBC53', stop:'#D43434',
        },
        /* Live CSS-variable aliases — these follow the active theme */
        app: {
          bg:'var(--app-bg)', panel:'var(--app-panel)', surface:'var(--app-surface)',
          'surface-soft':'var(--app-surface-soft)', 'surface-raised':'var(--app-surface-raised)',
          elevated:'var(--app-bg-elevated)', border:'var(--app-border)',
          'border-strong':'var(--app-border-strong)', text:'var(--app-text)',
          muted:'var(--app-text-muted)', faint:'var(--app-text-faint)',
          accent:'var(--app-accent)', success:'var(--app-success)',
          warning:'var(--app-warning)', danger:'var(--app-danger)', info:'var(--app-info)',
          advisory:'var(--app-advisory)', forecast:'var(--app-forecast)',
        },
        /* Stock ramps, re-pointed at the brand */
        slate: graphite, gray: graphite, zinc: graphite, neutral: graphite, stone: graphite,
        purple: periwinkle, violet: periwinkle, indigo: periwinkle, fuchsia: periwinkle, pink: periwinkle,
        green: brandGreen, emerald: brandGreen, lime: brandGreen,
        red: brandRed, rose: brandRed,
        amber: brandAmber, yellow: brandAmber, orange: brandOrange,
        blue: brandAzure, sky: brandAzure,
        teal: brandTeal, cyan: brandTeal,
      },
      fontFamily: {
        display: ['"Lexend Deca"', 'system-ui', 'sans-serif'],
        sans: ['Lato', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      fontSize: {
        'brand-h1':    ['4rem',     { lineHeight:'1.05', letterSpacing:'-0.03em', fontWeight:'700' }],
        'brand-h2':    ['2rem',     { lineHeight:'1.15', letterSpacing:'-0.02em', fontWeight:'700' }],
        'brand-h3':    ['1.25rem',  { lineHeight:'1.25', letterSpacing:'-0.01em', fontWeight:'700' }],
        'brand-h4':    ['0.75rem',  { lineHeight:'1.35', letterSpacing:'0.02em',  fontWeight:'700' }],
        'brand-body':  ['1rem',     { lineHeight:'1.6' }],
        'brand-body2': ['0.875rem', { lineHeight:'1.55' }],
        'brand-tiny':  ['0.625rem', { lineHeight:'1.4', letterSpacing:'0.04em' }],
      },
      borderRadius: { brand: '10px', panel: '14px' },
      boxShadow: {
        'app-xs':'var(--app-shadow-xs)', 'app-sm':'var(--app-shadow-sm)',
        'app-md':'var(--app-shadow-md)', 'app-lg':'var(--app-shadow-lg)',
        'app-edge':'var(--app-edge-light)',
      },
      backgroundImage: {
        'astrikos-chrome':'linear-gradient(135deg,#F7F7FA 0%,#C9C4DC 18%,#8E89A6 38%,#F2F0F7 52%,#9B95B4 68%,#5B5770 86%,#B4AFC8 100%)',
        'astrikos-ink':'linear-gradient(160deg,#353248 0%,#221E31 55%,#17141F 100%)',
      },
      keyframes: { 'astrikos-sheen': { '0%':{ backgroundPosition:'0% 50%' }, '100%':{ backgroundPosition:'200% 50%' } } },
    },
  },
  plugins: [],
};
```

### 5.3 CSS Modules / SCSS projects
Import `theme.css` once in the root entry. Reference `var(--app-*)` inside every module. Do not create per-module colour variables.

### 5.4 styled-components / Emotion
Import `theme.css` globally. In the `ThemeProvider`, map the theme object to the CSS variables — `colors: { bg: 'var(--app-bg)', … }` — so the runtime theme switch still works through `data-theme`.

### 5.5 MUI
Import `theme.css`, then build `createTheme` with `palette.mode` driven by `data-theme`, `palette.primary.main` = `#353248` (light) / `#8B82C3` (dark), `typography.fontFamily` = Lato with `h1–h6` overridden to Lexend Deca 700, `shape.borderRadius` = 9, and `components.MuiPaper.styleOverrides.root` set to the card recipe in §7.6. MUI `Drawer` must be restyled to §8.2 exactly (anchor right, under the header, no scrim).

### 5.6 Angular / Vue / Svelte
Identical: `theme.css` in the global stylesheet, `data-theme` on `<body>`, component styles consume `var(--app-*)`.

### 5.7 Theme switching — implement exactly this

```js
const KEY = 'astrikos-theme';
export function applyTheme(mode /* 'dark' | 'light' */) {
  document.body.setAttribute('data-theme', mode);
  try { localStorage.setItem(KEY, mode); } catch {}
}
export function initTheme() {
  let saved = null;
  try { saved = localStorage.getItem(KEY); } catch {}
  const prefersLight = window.matchMedia('(prefers-color-scheme: light)').matches;
  applyTheme(saved || (prefersLight ? 'light' : 'dark'));
}
```

Call `initTheme()` before first paint. **Dark is the default.** The attribute lives on `<body>`, never on `<html>` and never as a class. Charts must re-read tokens when the theme changes (§5.9).

### 5.8 Self-hosted fonts (offline / on-premise builds)

Demos that run without internet (council laptops, kiosk, Capacitor APKs) self-host via `@fontsource`, imported in the entry file **instead of** the Google Fonts `@import`:

```ts
import '@fontsource/lexend-deca/400.css';
import '@fontsource/lexend-deca/600.css';
import '@fontsource/lexend-deca/700.css';
import '@fontsource/lato/400.css';
import '@fontsource/lato/700.css';
import '@fontsource/lato/900.css';
import './theme.css';
```

Note the swap at the top of `theme.css` with a comment, so nobody re-adds the network import.

### 5.9 Chart token bridge — mandatory for SVG / canvas libraries

Chart and map libraries cannot read `var(--…)`. Resolve tokens once per theme and pass concrete colours in. Never type a hex into a chart.

```ts
// tokens.ts
import { useEffect, useState } from 'react';

const NAMES = [
  'app-accent', 'app-teal', 'app-info', 'app-warning', 'app-success', 'app-danger', 'app-violet', 'app-advisory',
  'app-text', 'app-text-muted', 'app-text-faint', 'app-border', 'app-border-strong', 'app-panel', 'app-bg-elevated',
  'app-surface', 'app-surface-soft', 'app-surface-raised', 'app-chart-grid', 'app-chart-tooltip-bg', 'app-chart-tooltip-border',
  'app-success-bar', 'app-warning-bar', 'app-danger-bar',
  /* v2 */ 'app-series-1', 'app-series-1-fill', 'app-chart-ref', 'app-forecast', 'app-forecast-band', 'app-forecast-ghost',
] as const;
export type Tokens = Record<(typeof NAMES)[number], string>;

export function useTokens(theme: string): Tokens {
  const read = () => {
    const cs = getComputedStyle(document.body);
    return Object.fromEntries(NAMES.map((n) => [n, cs.getPropertyValue('--' + n).trim()])) as Tokens;
  };
  const [t, setT] = useState<Tokens>(read);
  useEffect(() => { setT(read()); }, [theme]);
  return t;
}

/** Categorical order from §14 — never shuffled. */
export const seriesFor = (t: Tokens) => [t['app-series-1'], t['app-teal'], t['app-info'], t['app-warning'], t['app-success'], t['app-danger'], t['app-text-faint']];
```

Chart.js projects also set `Chart.defaults.font.family = "'Lato', sans-serif"` once at start-up.

---

## 6 · BRAND SURFACES (§1.0, §5.0)

Use these sparingly and exactly as described.

> **Asset dependency:** `.astk-pattern` masks `/astrikos-pattern.svg` from the public root. If the target project does not have that asset, either (a) copy it across from the brand assets, or (b) omit `.astk-pattern` entirely and use `.astk-aurora` alone. **Never** ship the class pointing at a missing file — it renders as a flat accent-coloured wash over the region. Same for the logo mark: if no brand image is available, use the `.astk-lockup` text lockup on its own.

```css
/* §5.0 pattern as a texture — behind content, never interactive. */
.astk-pattern::before {
  content: ''; position: absolute; inset: 0;
  background: var(--app-pattern-stroke);
  -webkit-mask-image: url('/astrikos-pattern.svg'); mask-image: url('/astrikos-pattern.svg');
  -webkit-mask-size: 260px 260px; mask-size: 260px 260px;
  -webkit-mask-repeat: repeat; mask-repeat: repeat;
  opacity: var(--app-pattern-opacity);
  pointer-events: none; z-index: 0;
}
.astk-pattern > * { position: relative; z-index: 1; }

/* A 60° light sweep — the logo's construction angle, as page/panel ambience. */
.astk-aurora::after {
  content: ''; position: absolute; inset: 0;
  background:
    radial-gradient(60% 55% at 14% 0%, rgba(165,151,255,0.16), transparent 62%),
    radial-gradient(52% 48% at 92% 8%, rgba(123,95,224,0.13), transparent 60%);
  pointer-events: none; z-index: 0;
}

/* §1.0 metal — identity moments only. */
.astk-chrome-text {
  background: linear-gradient(135deg,
    var(--astk-metal-1) 0%,  var(--astk-metal-2) 14%, var(--astk-metal-3) 30%, var(--astk-metal-4) 44%,
    var(--astk-metal-5) 58%, var(--astk-metal-6) 74%, var(--astk-metal-7) 88%, var(--astk-metal-8) 100%);
  -webkit-background-clip: text; background-clip: text;
  color: transparent; -webkit-text-fill-color: transparent;
}

/* Any region painting brand ink in BOTH themes pins the metal to its bright set. */
.astk-on-ink {
  --astk-metal-1:#FFFFFF; --astk-metal-2:#D6D2E4; --astk-metal-3:#8F8AA8; --astk-metal-4:#F4F3F8;
  --astk-metal-5:#A9A3C0; --astk-metal-6:#615C7A; --astk-metal-7:#C3BED4; --astk-metal-8:#7C7792;
  --astk-metal-bevel: rgba(255,255,255,0.55);
  --app-pattern-stroke:#A597FF; --app-pattern-opacity:0.085;
}

/* Astrikos product lockup (products that carry the Astrikos mark in the header) */
.astk-lockup { display:flex; align-items:center; gap:11px; min-width:0; }
.astk-lockup-rule {
  width:1px; align-self:stretch; margin:2px 0; flex-shrink:0;
  background: linear-gradient(180deg, transparent, var(--app-border-strong) 22%, var(--app-border-strong) 78%, transparent);
}
.astk-lockup-text { display:flex; flex-direction:column; min-width:0; line-height:1.1; }
.astk-lockup-name       { font-family:'Lexend Deca',sans-serif; font-size:13px;   font-weight:700; letter-spacing:0.26em; color:var(--app-text); white-space:nowrap; }
.astk-lockup-product    { font-family:'Lato',sans-serif;        font-size:10.5px; font-weight:700; letter-spacing:0.04em; color:var(--app-accent); margin-top:3px; white-space:nowrap; }
.astk-lockup-descriptor { font-family:'Lato',sans-serif;        font-size:9.5px;  color:var(--app-text-faint); margin-top:1px; white-space:nowrap; }
```

### 6.1 Client lockup — council / customer crest (reference implementations: `.smc-lockup`)

Products built for a client (a council, a bank) lead the header with the **client's** crest and the product name; Astrikos appears in the sidebar "Powered by" plate. Crest artwork keeps its original colours, so it sits on a fixed plate — the one place a fixed fill is allowed.

```css
.client-lockup, .smc-lockup { display:flex; align-items:center; gap:12px; min-width:0; }
.crest-tile {
  display:inline-flex; align-items:center; justify-content:center; flex-shrink:0;
  width:52px; height:58px; padding:4px; border-radius:10px;
  background:#FFFFFF;                       /* fixed plate: crest artwork is not themeable */
  border:1px solid var(--app-border-strong);
}
.crest-tile.is-dark-plate { background:#000000; }   /* crest designed for a dark plate */
.crest-tile.is-landscape  { width:66px; height:48px; padding:3px 5px; }
.crest-tile img { max-width:100%; max-height:100%; object-fit:contain; display:block; }
.crest-tile.crest-sm { width:30px; height:34px; border-radius:8px; }
.crest-tile.crest-lg { width:84px; height:96px; border-radius:14px; padding:6px; }
.client-lockup-text, .smc-lockup-text { display:flex; flex-direction:column; line-height:1.15; min-width:0; }
.client-lockup-name, .smc-lockup-name { font-family:'Lexend Deca',sans-serif; font-weight:700; font-size:16.5px; color:var(--app-text); white-space:nowrap; }
.client-lockup-sub,  .smc-lockup-sub  { font-size:11.5px; color:var(--app-text-faint); white-space:nowrap; margin-top:2px; }
@media (max-width: 640px) {
  .client-lockup-text, .smc-lockup-text { display:none; }
  .crest-tile { width:40px; height:46px; }
}

/* "Powered by ASTRIKOS" plate — sidebar foot, login page. Fixed ink because the logo is white. */
.powered-by {
  display:flex; flex-direction:column; align-items:center; gap:6px;
  margin:auto 10px 6px; padding:10px 12px; border-radius:12px;
  background:#0D0D0F; border:1px solid var(--app-border);
  color:var(--app-text-faint); font-size:9.5px; letter-spacing:.12em; text-transform:uppercase;
}
.powered-by img { height:30px; width:auto; display:block; }
.powered-by.inline { flex-direction:row; gap:12px; }

/* Partner logos strip — black plate, logos forced white */
.partners-logos { background:#000000; border:1px solid #262626; border-radius:12px; }
.partners-logos img { filter:brightness(0) invert(1); }
```

**Logo rules (BISG §1.0 Don'ts):** never flatten the mark to a single flat colour, never recolour it outside the metal sets, never stretch, rotate or add effects, never place it on a busy photo without the ink plate. Clear space around any lockup ≥ the height of the monogram. Crest artwork is never filtered, tinted or inverted.

---

## 7 · COMPONENT SPECIFICATIONS

Every component below is normative. Copy the CSS into `theme.css` and apply the class in markup.

### 7.1 App shell

```
┌──────────────────────────────────────────────────────────────────────┐
│ HEADER  height var(--app-header-h) · --app-chrome-bg · bottom hairline │
├────────────┬─────────────────────────────────────────────────────────┤
│ SIDEBAR    │ MAIN  --app-bg · padding 24px · scrolls                 │
│ 248px      │  ┌ .page (max 1600, gap 16) ───────────────────────┐    │
│ chrome-bg  │  │ page-header-block                              │    │
│ right      │  │ advisory / filter bar                          │    │
│ hairline   │  │ KPI row  → click a card ───────────────────────┼──┐ │
│            │  │ panels, maps, tables, charts                   │  │ │
│ powered-by │  └────────────────────────────────────────────────┘  │ │
└────────────┴──────────────────────────────────────── KPI DRAWER ◄─┘ │
                                                 (right, under header) │
```

```css
.app-shell { display:flex; flex-direction:column; height:100vh; }
.app-header {
  position:sticky; top:0; z-index:1100; height:var(--app-header-h); flex-shrink:0;
  background:var(--app-chrome-bg); border-bottom:1px solid var(--app-border);
  padding:0 20px; display:flex; align-items:center; gap:16px;
}
.app-body { display:flex; flex:1; min-height:0; }
.app-sidebar {
  width:var(--app-sidebar-w); flex-shrink:0; background:var(--app-chrome-bg); border-right:1px solid var(--app-border);
  overflow-y:auto; padding:6px 8px 16px 16px; display:flex; flex-direction:column;
}
.app-main { flex:1; min-width:0; overflow-y:auto; background:var(--app-bg); padding:24px; }
.only-mobile { display:none; }
.drawer-backdrop { display:none; }

@media (max-width: 1024px) {
  .only-mobile { display:inline-flex; }
  .app-sidebar { position:fixed; top:0; left:0; bottom:0; z-index:1400; transform:translateX(-100%);
    transition:transform .3s cubic-bezier(.22,1,.36,1); box-shadow:var(--app-shadow-lg); padding-top:48px; }
  .app-sidebar.is-open { transform:translateX(0); }
  .drawer-backdrop { display:block; position:fixed; inset:0; z-index:1300; background:rgba(0,0,0,.5); animation:fade-in .18s ease-out; }
  .drawer-close { position:absolute; top:10px; right:10px; }
  .app-main { padding:16px; }
  .hide-mobile { display:none; }
}
@media (max-width: 640px) { .app-main { padding:12px; } }
```

On route change: close the mobile nav, close any right drawer, scroll `.app-main` to top.

### 7.2 Header — fixed composition and order

Left to right, always in this order. Items marked *optional* may be omitted; nothing may be reordered or added between them.

| # | Element | Spec |
|---|---|---|
| 1 | Mobile menu | `.icon-btn.only-mobile`, Lucide `Menu` 16 |
| 2 | Brand | `.brand-link` → client lockup (§6.1) or Astrikos lockup (§6); links to the overview |
| 3 | Geo crumb *(optional)* | `.geo-crumb.hide-mobile` — e.g. Malaysia › Sarawak › **Sibu Municipal Council** |
| 4 | Spacer | `.header-spacer { flex:1 }` |
| 5 | AI Advisory | The single chrome control (§7.9) with count badge; opens the advisory popover (§10.1) |
| 6 | Live sync pill *(if data refreshes)* | `.sync-pill` — "Live" / "Reconnecting…" / "Offline"; click forces a refresh |
| 7 | Notifications | `.icon-btn` Bell + `.notif-dot` count; opens the notifications menu (§7.16) |
| 8 | Theme toggle | `.icon-btn` Sun (in dark) / Moon (in light); `aria-label="Switch to light theme"` |
| 9 | Account | `.icon-btn` UserRound **or** `.profile-trigger` avatar; opens the profile menu (§7.16) |

```css
.brand-link { text-decoration:none; min-width:0; flex-shrink:0; }
.header-spacer { flex:1; }
.geo-crumb { display:flex; align-items:center; gap:6px; font-size:11px; color:var(--app-text-faint); white-space:nowrap; }
.geo-crumb strong { color:var(--app-text); }

.sync-pill {
  display:inline-flex; align-items:center; gap:5px; height:30px; padding:0 10px; border-radius:999px; cursor:pointer;
  border:1px solid var(--app-success-border); background:var(--app-success-bg); color:var(--app-success);
  font-family:'Lato',sans-serif; font-size:11px; font-weight:700;
}
.sync-pill.is-bad { border-color:var(--app-warning-border); background:var(--app-warning-bg); color:var(--app-warning); }

.notif-dot {
  position:absolute; top:-5px; right:-5px; min-width:16px; height:16px; padding:0 4px; border-radius:999px;
  background:var(--app-danger); color:var(--app-on-color); font-size:9.5px; font-weight:700;
  display:flex; align-items:center; justify-content:center;
}

@media (max-width: 768px) { .app-header { padding:0 12px; gap:10px; } }
@media (max-width: 640px) { .app-header { padding:0 10px; gap:6px; } .app-header .icon-btn { width:36px; height:36px; } }
```

### 7.3 Sidebar navigation

```css
.nav-section-label {
  font-family:'Lexend Deca',sans-serif; font-size:9.5px; font-weight:600;
  text-transform:uppercase; letter-spacing:0.15em;
  color:var(--app-text-faint); padding:18px 16px 7px; user-select:none;
}
.nav-list { display:flex; flex-direction:column; gap:2px; }
.nav-item {
  position:relative; display:flex; align-items:center; gap:12px; width:100%;
  padding:9px 12px; border:none; border-radius:9px; background:transparent; text-decoration:none;
  font-family:'Lato',sans-serif; font-size:13px; font-weight:600; line-height:1.3;
  color:var(--app-text-muted); text-align:left; cursor:pointer;
  transition:color .15s ease, background .15s ease;
}
/* The active marker is a 3px brand rule growing out of the rail — never a pill. */
.nav-item::before {
  content:''; position:absolute; left:-8px; top:50%;
  width:3px; height:0; border-radius:0 3px 3px 0;
  background:var(--app-accent); transform:translateY(-50%);
  transition:height .24s cubic-bezier(0.22,1,0.36,1);
}
.nav-item:hover        { background:var(--app-accent-bg); color:var(--app-text); }
.nav-item.active       { color:var(--app-text); background:linear-gradient(90deg,var(--app-accent-bg),transparent 88%); }
.nav-item.active::before { height:20px; }
.nav-item.active svg   { color:var(--app-accent); }
.nav-item svg          { flex-shrink:0; transition:color .15s ease, transform .2s ease; }
.nav-item:hover svg    { transform:translateX(1px); }

/* Work-waiting counts */
.nav-count {
  margin-left:auto; min-width:20px; height:18px; padding:0 6px; border-radius:999px;
  background:var(--app-accent-bg); color:var(--app-accent); font-size:11px; font-weight:700;
  display:inline-flex; align-items:center; justify-content:center; font-variant-numeric:tabular-nums;
}
.nav-count.is-urgent { background:var(--app-danger); color:var(--app-on-color); }
```

**Rules:**
- Section labels group the workflow: e.g. *Command centre* / *Workflow* first, *Administration* last.
- A nav item is active when the route matches **or** when the route belongs to it (a detail page under a list, a joined tab).
- Counts show work waiting (new, pending, to verify). `is-urgent` only for safety-critical or returned-after-repair work.
- The sidebar ends with the `.powered-by` plate (`margin-top:auto`).
- Labels are the workflow's own words, sentence case, ≤ 40 characters.

### 7.4 Page container and page header

```css
.page { max-width:1600px; margin:0 auto; display:flex; flex-direction:column; gap:16px; animation:fade-in .22s ease-out; }
.page-header-block {
  display:flex; align-items:flex-end; justify-content:space-between; gap:16px;
  padding-bottom:14px; margin-bottom:2px; border-bottom:1px solid var(--app-border);
}
.page-title {
  font-family:'Lexend Deca',sans-serif; font-size:20px; font-weight:700;
  line-height:1.2; letter-spacing:-0.022em; color:var(--app-text); margin:0;
}
.page-subtitle { font-family:'Lato',sans-serif; font-size:12px; color:var(--app-text-muted); margin-top:3px; display:flex; align-items:center; gap:6px; flex-wrap:wrap; }
.page-actions { display:flex; align-items:center; gap:8px; flex-wrap:wrap; justify-content:flex-end; }
.app-breadcrumb { font-size:11px; color:var(--app-text-faint); margin-bottom:4px; }
.app-breadcrumb .sep { opacity:.5; margin:0 4px; }
.app-breadcrumb strong { color:var(--app-text); }
.app-breadcrumb a { color:var(--app-text-faint); text-decoration:none; }
.app-breadcrumb a:hover { color:var(--app-accent); }
@media (max-width: 768px) {
  .page-header-block { flex-direction:column; align-items:stretch; }
  .page-actions { justify-content:flex-start; }
}
```

Every page starts with this block: breadcrumb (detail pages), title, subtitle, page-level actions right. Page-level actions may include **Download** (`.app-control-btn btn-md`, §9.1) and at most one primary. No exceptions.

### 7.5 Search

Global search lives **in the page area** (overview, list pages), not in the header. It searches every record type the product holds and lists results grouped by type.

```css
.global-search { position:relative; flex:1; max-width:420px; }
.global-search .app-input { width:100%; padding-left:30px; height:36px; }
.global-search .gs-icon { position:absolute; left:10px; top:50%; transform:translateY(-50%); color:var(--app-text-faint); }
.gs-results {
  position:absolute; top:calc(100% + 6px); left:0; right:0; z-index:2000; overflow:hidden;
  background:var(--app-bg-elevated); border:1px solid var(--app-border-strong); border-radius:12px; box-shadow:var(--app-shadow-lg);
  animation:slide-up .16s ease-out;
}
.gs-item {
  display:flex; flex-direction:column; gap:2px; width:100%; text-align:left; padding:9px 12px;
  border:0; border-bottom:1px solid var(--app-border-soft); background:transparent; color:var(--app-text);
  cursor:pointer; font:inherit; font-size:12px;
}
.gs-item:last-child { border-bottom:0; }
.gs-item span { font-size:11px; color:var(--app-text-faint); }
.gs-item:hover, .gs-item.is-hi { background:var(--app-accent-bg); }
.page-search { display:flex; gap:10px; align-items:center; }
.page-search .global-search { max-width:none; }
```

Behaviour: results after 2 characters; ↑/↓ move, Enter opens the highlighted (or first) result, Esc closes; clicking outside closes. Placeholder names what can be found: *"Search asset ID, road, problem, work order…"*.

### 7.6 Cards and panels — **the signature component**

```css
.kpi-card, .astk-panel {
  position:relative; display:flex; flex-direction:column;
  background:linear-gradient(168deg, var(--app-surface) 0%, var(--app-surface-soft) 100%);
  border:1px solid var(--app-border);
  border-radius:14px;
  padding:18px 20px 16px;
  box-shadow:var(--app-shadow-sm), var(--app-edge-light);
  overflow:hidden;
  transition:transform .22s cubic-bezier(0.22,1,0.36,1), box-shadow .22s ease, border-color .22s ease;
}
/* The signature: a 60° chamfer of brand light across the top-left, revealed on hover. */
.kpi-card::before, .astk-panel::before {
  content:''; position:absolute; top:-1px; left:18px; width:42px; height:2px;
  background:linear-gradient(90deg, var(--app-accent), transparent);
  opacity:0; transition:opacity .22s ease, width .28s cubic-bezier(0.22,1,0.36,1);
}
.kpi-card:hover, .astk-panel:hover {
  transform:translateY(-2px);
  border-color:var(--app-border-strong);
  box-shadow:var(--app-shadow-md), var(--app-edge-light);
}
.kpi-card:hover::before, .astk-panel:hover::before { opacity:1; width:76px; }

/* Panel anatomy */
.astk-panel.is-flush { padding:0; }
.panel-head { display:flex; align-items:flex-start; justify-content:space-between; gap:12px; margin-bottom:12px; }
.astk-panel.is-flush .panel-head { padding:16px 18px 0; }
.panel-title { font-family:'Lexend Deca',sans-serif; font-size:13px; font-weight:700; letter-spacing:.01em; margin:2px 0 0; color:var(--app-text); }
.panel-actions { display:flex; align-items:center; gap:6px; flex-wrap:wrap; justify-content:flex-end; }
.panel-body { min-width:0; }
.panel-pad { padding:12px 18px 16px; }
.sub-h { font-family:'Lexend Deca',sans-serif; font-size:11.5px; font-weight:700; color:var(--app-text); margin:14px 0 6px; letter-spacing:.01em; }
```

**Every card and panel in the application uses this.** A panel header is: eyebrow (`.astk-eyebrow`, optional) above `.panel-title`, actions right (ghost "Open list →", segmented control, icon buttons, Download). Panels that hold a list, table or map are `is-flush`.

**Status-tinted panels** use the `--app-modal-*` pairs: `background: var(--app-modal-danger-bg); border-color: var(--app-modal-danger-border)`.

### 7.7 KPI card — anatomy and the click contract

A KPI card is a **button**. It shows one number and opens the KPI detail drawer (§8). That is its only behaviour.

```
┌─────────────────────────────────────┐
│ OPEN PROBLEMS                 [◆]   │  kpi-top: label (left) · icon tile (right, tone)
│ 128                                 │  kpi-value: 28px Lexend 700, tabular
│ ─────────────────────────────────── │
│ 5 past the repair target   Details › │  kpi-foot: context (left) · Details affordance (right)
└─────────────────────────────────────┘
```

```css
.kpi-row { display:grid; grid-template-columns:repeat(auto-fit, minmax(220px,1fr)); gap:16px; }
.kpi-row.kpi-4 { grid-template-columns:repeat(4, minmax(0,1fr)); }
.kpi-row.kpi-5 { grid-template-columns:repeat(5, minmax(0,1fr)); }
.kpi-row.kpi-6 { grid-template-columns:repeat(6, minmax(0,1fr)); }
@media (max-width: 1280px) { .kpi-row.kpi-4, .kpi-row.kpi-5, .kpi-row.kpi-6 { grid-template-columns:repeat(3, minmax(0,1fr)); } }
@media (max-width: 768px)  { .kpi-row.kpi-4, .kpi-row.kpi-5, .kpi-row.kpi-6 { grid-template-columns:repeat(2, minmax(0,1fr)); } }

.kpi-card { width:100%; text-align:left; font:inherit; color:inherit; cursor:pointer; min-width:0; }
.kpi-top { display:flex; align-items:center; justify-content:space-between; gap:8px; }
.kpi-label {
  font-family:'Lato',sans-serif; font-size:10.5px; font-weight:700; letter-spacing:.06em; text-transform:uppercase;
  color:var(--app-text-faint); min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;
}
.kpi-icon {
  width:30px; height:30px; border-radius:8px; flex-shrink:0;
  background:var(--app-surface-raised); display:flex; align-items:center; justify-content:center;
}
.tone-accent  { color:var(--app-accent); }
.tone-info    { color:var(--app-info); }
.tone-success { color:var(--app-success); }
.tone-warning { color:var(--app-warning); }
.tone-danger  { color:var(--app-danger); }
.kpi-icon.is-ai { background:var(--app-violet-bg); color:var(--app-advisory-soft); }
.kpi-value {
  font-family:'Lexend Deca',sans-serif; font-size:28px; font-weight:700; letter-spacing:-.02em;
  color:var(--app-text); margin:8px 0 6px; line-height:1.1;
}
/* Only when the card carries a trend badge: value left, badge right, shared baseline */
.kpi-value-row { display:flex; align-items:baseline; justify-content:space-between; gap:8px; }
.kpi-value-row .kpi-value { min-width:0; }
.kpi-foot {
  display:flex; align-items:center; gap:8px; margin-top:auto; padding-top:10px;
  border-top:1px solid var(--app-border-soft); font-size:10.5px; color:var(--app-text-faint);
}
.kpi-foot-text { flex:1; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.kpi-more {
  display:inline-flex; align-items:center; gap:2px; flex-shrink:0;
  font-size:10px; font-weight:700; color:var(--app-text-faint); transition:color .15s ease;
}
.kpi-card:hover .kpi-more, .kpi-card:focus-visible .kpi-more, .kpi-card.is-open .kpi-more { color:var(--app-accent); }

/* The card whose drawer is open */
.kpi-card.is-open {
  border-color:var(--app-accent-border);
  box-shadow:0 0 0 1px var(--app-accent-border), var(--app-shadow-md), var(--app-edge-light);
}
.kpi-card.is-open::before { opacity:1; width:76px; }
```

```html
<button type="button" class="kpi-card" aria-haspopup="dialog" aria-expanded="false"
        aria-label="Open problems: 128. Open details">
  <div class="kpi-top">
    <span class="kpi-label">Open problems</span>
    <span class="kpi-icon tone-info"><!-- Lucide 16 --></span>
  </div>
  <div class="kpi-value astk-numeric">128</div>
  <div class="kpi-foot">
    <span class="kpi-foot-text">5 past the repair target</span>
    <span class="kpi-more">Details <!-- Lucide ChevronRight 12 --></span>
  </div>
</button>
```

**The click contract (binding):**

| Rule | Detail |
|---|---|
| Every KPI card is clickable | `<button type="button">` (or `role="button" tabindex="0"` + Enter/Space). Never a `<div>` with no handler. |
| Click opens the drawer | Mouse, Enter and Space all call `openKpi(id)` and slide in the KPI detail drawer (§8). |
| Never navigates | A card must not change the route. Any "go to the list" moves to the drawer footer CTA (§8.14). |
| Open state | While its drawer is open the card carries `.is-open` and `aria-expanded="true"`. |
| Same numbers | The drawer's hero value equals the card's value at the moment of opening (§8.5). |
| Live updates | A card may update while its drawer is open; the drawer updates with it. |
| Optional trend | A `.trend-badge` (§7.12) may sit right of the value on the same baseline, inside `.kpi-value-row`. Nothing else may be added. |
| AI-derived KPIs | Icon tile uses `.kpi-icon.is-ai`. |
| Rows | 4–6 cards per row on desktop (`.kpi-4/5/6`); never more than 12 cards per page. |

### 7.8 Buttons

```css
/* Primary — the one filled action per view */
.app-primary-btn, .app-btn {
  display:inline-flex; align-items:center; justify-content:center; gap:7px;
  border:none; border-radius:9px;
  background:var(--app-btn); color:var(--app-btn-text);
  font-family:'Lato',sans-serif; font-weight:700; letter-spacing:0.01em;
  cursor:pointer; white-space:nowrap;
  box-shadow:0 2px 10px var(--app-btn-shadow), var(--app-edge-light);
  transition:background .15s ease, box-shadow .18s ease, transform .08s ease;
}
.app-primary-btn:hover:not(:disabled), .app-btn:hover:not(:disabled) {
  background:var(--app-btn-hover);
  box-shadow:0 5px 18px var(--app-btn-shadow), var(--app-edge-light);
}
.app-primary-btn:active:not(:disabled), .app-btn:active:not(:disabled) { transform:translateY(1px); }
.app-primary-btn:disabled, .app-btn:disabled { opacity:.45; cursor:not-allowed; box-shadow:none; }

/* Secondary / control — the default for everything that is not THE action (Download lives here) */
.app-control-btn {
  display:inline-flex; align-items:center; justify-content:center; gap:6px;
  border:1px solid var(--app-border); border-radius:9px;
  background:var(--app-surface-soft); color:var(--app-text-muted);
  font-family:'Lato',sans-serif; font-weight:600; cursor:pointer; white-space:nowrap;
  transition:color .15s ease, background .15s ease, border-color .15s ease;
}
.app-control-btn:hover:not(:disabled) {
  color:var(--app-text); background:var(--app-surface-raised); border-color:var(--app-border-strong);
}
.app-control-btn:disabled { opacity:.45; cursor:not-allowed; }

/* Icon button */
.icon-btn {
  width:34px; height:34px; display:inline-flex; align-items:center; justify-content:center;
  flex-shrink:0; position:relative;
  border:1px solid var(--app-border); border-radius:9px;
  background:var(--app-surface-soft); color:var(--app-text-muted); cursor:pointer;
  transition:color .15s ease, background .15s ease, border-color .15s ease, transform .08s ease;
}
.icon-btn:hover  { background:var(--app-surface-raised); color:var(--app-text); border-color:var(--app-border-strong); }
.icon-btn:active { transform:scale(.95); }
.icon-btn.active { background:var(--app-accent-bg); color:var(--app-accent); border-color:var(--app-accent-border); }
.icon-btn.sm     { width:28px; height:28px; border-radius:8px; }
.icon-btn:disabled { opacity:.45; cursor:not-allowed; }

/* Ghost / tertiary */
.app-ghost-btn {
  display:inline-flex; align-items:center; gap:6px;
  border:none; border-radius:9px; background:transparent; color:var(--app-text-muted);
  font-family:'Lato',sans-serif; font-weight:600; cursor:pointer; white-space:nowrap;
  transition:color .15s ease, background .15s ease;
}
.app-ghost-btn:hover:not(:disabled) { background:var(--app-accent-bg); color:var(--app-text); }
.app-ghost-btn:disabled { opacity:.45; cursor:not-allowed; }

/* Inline text link that behaves as a button */
.link-btn { border:none; background:none; padding:0; color:var(--app-accent); font:inherit; font-weight:700; cursor:pointer; text-align:left; }
.link-btn:hover { text-decoration:underline; }

/* Destructive */
.app-danger-btn {
  display:inline-flex; align-items:center; gap:6px;
  border:1px solid var(--app-danger-border); border-radius:9px;
  background:var(--app-danger-bg); color:var(--app-danger);
  font-family:'Lato',sans-serif; font-weight:700; cursor:pointer;
  transition:background .15s ease, color .15s ease;
}
.app-danger-btn:hover { background:var(--app-danger); color:var(--app-on-color); }

/* AI action — applies one AI recommendation. Flat advisory fill, never the chrome gradient. */
.app-ai-btn {
  display:inline-flex; align-items:center; gap:4px; height:24px; padding:0 9px; flex-shrink:0;
  border:1px solid var(--app-advisory-deep); border-radius:6px;
  background:var(--app-advisory-strong); color:var(--app-on-accent);
  font-family:'Lato',sans-serif; font-size:10.5px; font-weight:700; white-space:nowrap; cursor:pointer;
  box-shadow:0 2px 8px var(--app-glow);
  transition:background .15s ease, box-shadow .15s ease, transform .08s ease;
}
.app-ai-btn:hover:not(:disabled) { background:var(--app-advisory-deep); box-shadow:0 4px 14px var(--app-glow); }
.app-ai-btn:active:not(:disabled) { transform:translateY(1px); }
.app-ai-btn:disabled { opacity:.45; cursor:not-allowed; box-shadow:none; }

/* Sizes */
.btn-sm { height:28px; padding:0 10px; font-size:11px; }
.btn-md { height:34px; padding:0 14px; font-size:12.5px; }
.btn-lg { height:40px; padding:0 18px; font-size:13px; }
.btn-row { display:flex; flex-wrap:wrap; gap:8px; align-items:center; }
@media (pointer: coarse) { .icon-btn { width:44px; height:44px; } .btn-sm, .btn-md { min-height:44px; } }
```

**Sizes:** `sm` 28px / 0 10px / 11px · `md` **34px / 0 14px / 12.5px (default)** · `lg` 40px / 0 18px / 13px · AI action 24px / 0 9px / 10.5px.

**Hierarchy law:** exactly **one** primary button per view, per modal and per drawer. Everything else is control, ghost, icon or AI action. Destructive actions are never the primary style. **Download is always a control button**, never primary (except inside the studio, where it *is* the action).

### 7.9 AI Advisory header button — the single chrome control

> This is the **only** place the §1.0 metal treatment appears outside the logo. One per product, in the header (§7.2 position 5).

```css
.app-advisory-btn {
  position:relative; display:inline-flex; align-items:center; gap:7px;
  height:38px; padding:0 14px; flex-shrink:0; text-decoration:none;
  border:1px solid var(--app-advisory-border); border-radius:9px;
  background:linear-gradient(135deg, var(--app-advisory) 0%, var(--app-advisory-panel) 100%);
  color:#FFFFFF;
  font-family:'Lexend Deca',sans-serif; font-size:12px; font-weight:600; letter-spacing:0.05em;
  cursor:pointer; overflow:hidden;
  box-shadow:0 2px 12px rgba(123,95,224,.32), var(--app-edge-light);
  transition:box-shadow .2s ease, transform .08s ease;
}
/* A slow chrome sheen travels the button — the mark's metal, in motion. */
.app-advisory-btn::after {
  content:''; position:absolute; inset:0;
  background:linear-gradient(115deg, transparent 38%, rgba(255,255,255,.38) 50%, transparent 62%);
  background-size:200% 100%; opacity:0; transition:opacity .2s ease; pointer-events:none;
}
.app-advisory-btn:hover        { box-shadow:0 5px 20px rgba(123,95,224,.46), var(--app-edge-light); }
.app-advisory-btn:hover::after { opacity:1; animation:astk-sheen 1.1s linear infinite; }
.app-advisory-btn:active       { transform:translateY(1px); }
.app-advisory-btn.is-on, .app-advisory-btn.active {
  box-shadow:0 0 0 2px var(--app-accent), 0 5px 20px rgba(123,95,224,.46);
}
.app-advisory-btn svg, .app-advisory-btn span { position:relative; z-index:1; }
.ai-top-count {
  margin-left:4px; min-width:20px; height:18px; padding:0 6px; border-radius:999px;
  background:rgba(255,255,255,.22); color:#FFFFFF; font-size:11px; font-weight:700;
  display:inline-flex; align-items:center; justify-content:center; font-variant-numeric:tabular-nums;
}
@media (max-width: 900px) { .app-advisory-btn > span:not(.ai-top-count) { display:none; } .app-advisory-btn { padding:0 10px; } }
@media (max-width: 640px) { .app-advisory-btn { height:34px; padding:0 8px; gap:4px; } }
```

Content: Lucide `Sparkles` 15 · "AI Advisory" · count of Critical + High items. Click toggles the advisory popover (§10.1); `aria-expanded` reflects it.

### 7.10 Segmented control (timeframe, view switcher, drawer horizon)

```css
.app-timeframe-control {
  display:inline-flex; align-items:center; gap:2px; padding:3px;
  border:1px solid var(--app-border); border-radius:10px;
  background:var(--app-surface-soft); box-shadow:var(--app-shadow-xs);
}
.app-timeframe-btn {
  appearance:none; padding:4px 11px; border:1px solid transparent; border-radius:7px;   /* 10 − 3, concentric */
  background:transparent; white-space:nowrap;
  font-family:'Lato',sans-serif; font-size:10.5px; font-weight:700; letter-spacing:.03em; line-height:1.4;
  color:var(--app-text-faint); cursor:pointer;
  transition:color .15s ease, background .15s ease, border-color .15s ease;
}
.app-timeframe-btn:hover     { color:var(--app-text); background:var(--app-surface-raised); }
.app-timeframe-btn.is-active { color:var(--app-accent); background:var(--app-accent-bg); border-color:var(--app-accent-border); }
.app-timeframe-btn:disabled  { opacity:.4; cursor:not-allowed; }
@media (max-width: 640px) { .app-timeframe-control { flex-wrap:wrap; } }
```

Markup: `role="tablist"` + `aria-label` on the shell; each button `role="tab"` + `aria-selected`. ←/→ move between options.

### 7.11 Filter bar (page level)

The page-level filter bar is a `.astk-panel` holding labelled fields in one wrapping row. It filters **the page**; the drawer has its own filter controls (§8.6) that start from the page's values.

```css
.filter-bar { flex-direction:row; flex-wrap:wrap; align-items:flex-end; gap:12px 14px; padding:14px 16px; }
.filter-bar.is-compact { padding:10px 14px; }
.fb-field { display:flex; flex-direction:column; gap:6px; min-width:130px; flex:1 1 140px; }
.fb-field:first-child { flex:1.6 1 230px; }
.fb-range { flex:0 0 auto; min-width:0; }
.fb-dates { flex:1 1 260px; }
.fb-clear { margin-left:auto; }
.fb-applied { flex-basis:100%; font-size:11px; color:var(--app-text-muted); padding-top:2px; }
@media (max-width: 640px) { .fb-range { flex:1 1 100%; } }
```

Order: date range (segmented: 30 days · 90 days · 180 days · 365 days · All · Custom; Custom reveals From–To dates) → category → area/ward → priority → status → domain-specific fields → **Reset** (`.app-ghost-btn btn-sm` with `RotateCcw` 13) right-aligned. Every select's first option is "All …". A summary line (`.fb-applied`) may list active filters in words.

### 7.12 Chips, badges, status, trend, RAG

```css
.status-chip {
  display:inline-flex; align-items:center; gap:5px; padding:2px 9px;
  border:1px solid; border-radius:999px;
  font-family:'Lato',sans-serif; font-size:9.5px; font-weight:700;
  letter-spacing:.06em; text-transform:uppercase; white-space:nowrap;
}
.status-chip-success { background:var(--app-success-bg); color:var(--app-success); border-color:var(--app-success-border); }
.status-chip-warning { background:var(--app-warning-bg); color:var(--app-warning); border-color:var(--app-warning-border); }
.status-chip-danger  { background:var(--app-danger-bg);  color:var(--app-danger);  border-color:var(--app-danger-border); }
.status-chip-info    { background:var(--app-info-bg);    color:var(--app-info);    border-color:var(--app-info-border); }
.status-chip-accent  { background:var(--app-accent-bg);  color:var(--app-accent);  border-color:var(--app-accent-border); }
.status-chip-neutral { background:var(--app-surface-raised); color:var(--app-text-muted); border-color:var(--app-border); }
.status-chip-ai      { background:var(--app-violet-bg); color:var(--app-advisory-soft); border-color:var(--app-advisory-border); }

/* Live status dot with a halo */
.status-dot {
  width:6px; height:6px; border-radius:999px; flex-shrink:0;
  background:var(--app-success); box-shadow:0 0 0 3px var(--app-success-bg);
}
.status-dot.is-live { --app-accent-border:var(--app-success-border); --app-glow:var(--app-success-bg); animation:pulse-glow 2.2s ease-in-out infinite; }

/* Trend badge — colour follows GOOD/BAD, the arrow follows UP/DOWN */
.trend-badge {
  display:inline-flex; align-items:center; gap:3px; padding:2px 7px; border-radius:6px;
  font-family:'Lato',sans-serif; font-size:10.5px; font-weight:700; letter-spacing:0;
  white-space:nowrap; font-variant-numeric:tabular-nums;
}
.trend-badge .cap { font-weight:400; opacity:.8; }
.trend-badge.is-good { color:var(--app-success); background:var(--app-success-bg); }
.trend-badge.is-bad  { color:var(--app-danger);  background:var(--app-danger-bg); }
.trend-badge.is-flat { color:var(--app-text-muted); background:var(--app-surface-raised); }

/* RAG label — KPI health */
.rag-label {
  display:inline-flex; align-items:center; gap:5px;
  font-family:'Lato',sans-serif; font-size:10px; font-weight:700; letter-spacing:.06em; text-transform:uppercase; white-space:nowrap;
}
.rag-label::before { content:''; width:6px; height:6px; border-radius:999px; background:currentColor; }
.rag-normal   { color:var(--app-success); }
.rag-warning  { color:var(--app-warning); }
.rag-critical { color:var(--app-danger); }

/* Evidence statement kinds (investigations, advisory evidence) */
.kind { flex-shrink:0; font-size:9.5px; font-weight:900; letter-spacing:.08em; padding:2px 6px; border-radius:6px; }
.kind-FACT           { background:var(--app-info-bg);    color:var(--app-info); }
.kind-INFERENCE      { background:var(--app-accent-bg);  color:var(--app-accent); }
.kind-HYPOTHESIS     { background:var(--app-warning-bg); color:var(--app-warning); }
.kind-RECOMMENDATION { background:var(--app-success-bg); color:var(--app-success); }
.kind-GAP            { background:var(--app-danger-bg);  color:var(--app-danger); }
```

**Semantics — apply consistently across the whole app:** use §2.6. A trend badge is `is-good` when the movement is in the KPI's good direction (`goodUp`), regardless of whether the number rose or fell: *open problems ▼ 4.1%* is good; *verified repairs ▼ 4.1%* is bad.

### 7.13 Progress

```css
.progress-track { height:5px; border-radius:999px; background:var(--app-surface-raised); overflow:hidden; }
.progress-fill  { height:100%; border-radius:999px; transition:width .45s cubic-bezier(0.22,1,0.36,1); }
```

Fill colour is threshold-driven: `< 70%` → `--app-success`, `70–89%` → `--app-warning`, `≥ 90%` → `--app-danger` (invert for "higher is better" measures such as completeness). Never a gradient rainbow.

### 7.14 Tables

```css
.table-wrap { overflow-x:auto; padding-bottom:4px; }
.table-wrap.tall { max-height:360px; overflow-y:auto; }
.app-table { width:100%; border-collapse:collapse; text-align:left; }
.app-table thead { position:sticky; top:0; z-index:10; }
.app-table thead tr { background:var(--app-surface-raised); }
.app-table th {
  padding:9px 12px;
  font-family:'Lato',sans-serif; font-size:10.5px; font-weight:700;
  text-transform:uppercase; letter-spacing:.06em; color:var(--app-text-muted);
  border-bottom:1px solid var(--app-border); white-space:nowrap;
}
.app-table td {
  padding:10px 12px;
  font-family:'Lato',sans-serif; font-size:12px; color:var(--app-text);
  border-bottom:1px solid var(--app-border-soft);
}
.app-table tbody tr { transition:background .12s ease; }
.app-table tbody tr:hover { background:var(--app-accent-bg); }
.app-table tbody tr:last-child td { border-bottom:none; }
.app-table td.numeric, .app-table th.numeric { text-align:right; font-variant-numeric:tabular-nums lining-nums; }
.app-table.compact td, .app-table.compact th { padding:6px 8px; font-size:11px; }
.app-table tr.is-clickable { cursor:pointer; }
.app-table tr.is-selected td { background:var(--app-surface-raised); }
.app-table tr.row-urgent td:first-child { box-shadow:inset 3px 0 0 var(--app-danger); }
.app-table td .app-empty { padding:24px; }
```

Wrap every table in `.astk-panel.is-flush` with a `.table-wrap`. **Never zebra-stripe** — hover is the row affordance. Numeric columns are right-aligned and tabular. Sortable headers get a 12px chevron in `--app-text-faint`, becoming `--app-accent` when active. Rows that open a record are `is-clickable` and respond to Enter. A panel holding a table carries a Download icon button in its header (§9.1).

### 7.15 Dropdowns, menus, popovers

```css
.search-dropdown, .app-popover {
  position:absolute; top:calc(100% + 8px); left:0; right:0;
  min-width:360px; max-height:440px; overflow:hidden auto; z-index:2000;
  background:var(--app-bg-elevated);
  border:1px solid var(--app-border-strong); border-radius:12px;
  box-shadow:var(--app-shadow-lg);
  animation:slide-up .16s ease-out;
}
.search-dropdown-item {
  display:flex; align-items:center; gap:10px; width:100%; padding:9px 12px;
  border:none; border-bottom:1px solid var(--app-border-soft);
  background:transparent; cursor:pointer; text-align:left; transition:background .12s;
}
.search-dropdown-item:last-child { border-bottom:none; }
.search-dropdown-item:hover, .search-dropdown-item:focus, .search-dropdown-item.is-hi { background:var(--app-accent-bg); outline:none; }
.search-dropdown-item .sdi-icon {
  width:28px; height:28px; flex-shrink:0; display:flex; align-items:center; justify-content:center;
  border-radius:8px; background:var(--app-surface-raised); color:var(--app-accent);
}
.search-dropdown-item .sdi-label { font-size:12px; font-weight:700; color:var(--app-text); line-height:1.3; }
.search-dropdown-item .sdi-desc  { font-size:10px; color:var(--app-text-faint); margin-top:1px; }
.search-dropdown-empty { padding:14px; text-align:center; font-size:11px; color:var(--app-text-faint); }
```

Every popover closes on outside click and Esc, and returns focus to its trigger.

### 7.16 Profile menu, notifications menu, avatar

```css
.profile-menu {
  position:absolute; top:calc(100% + 10px); right:0; min-width:236px; z-index:2000; overflow:hidden;
  background:var(--app-bg-elevated); border:1px solid var(--app-border-strong);
  border-radius:12px; box-shadow:var(--app-shadow-lg);
  animation:slide-up .18s cubic-bezier(0.22,1,0.36,1);
}
.profile-menu-header {
  display:flex; align-items:center; justify-content:space-between; gap:11px; padding:13px 14px;
  border-bottom:1px solid var(--app-border);
  background:linear-gradient(135deg, var(--app-accent-bg), transparent 70%);
}
.profile-menu-header .avatar {
  width:36px; height:36px; flex-shrink:0; display:flex; align-items:center; justify-content:center;
  border-radius:999px; background:linear-gradient(135deg, var(--app-accent), var(--app-accent-deep));
  color:#FFF; font-family:'Lexend Deca',sans-serif; font-weight:700; font-size:13px;
}
.profile-menu-header .name   { font-family:'Lexend Deca',sans-serif; font-size:12.5px; font-weight:700; color:var(--app-text); line-height:1.2; }
.profile-menu-header .status { display:inline-flex; align-items:center; gap:5px; margin-top:3px; font-size:10px; color:var(--app-success); }
.profile-menu-section { padding:6px; }
.profile-menu-section + .profile-menu-section { border-top:1px solid var(--app-border); }
.profile-menu-item {
  display:flex; align-items:center; gap:10px; width:100%; padding:8px 10px;
  border:none; border-radius:8px; background:transparent;
  font-family:'Lato',sans-serif; font-size:12px; font-weight:600;
  color:var(--app-text-muted); text-align:left; cursor:pointer;
  transition:background .12s ease, color .12s ease;
}
.profile-menu-item:hover        { background:var(--app-accent-bg); color:var(--app-text); }
.profile-menu-item.is-unread    { background:var(--app-accent-bg); }
.profile-menu-item.danger       { color:var(--app-danger); }
.profile-menu-item.danger:hover { background:var(--app-danger-bg); color:var(--app-danger); }
.profile-menu-item svg          { width:16px; height:16px; flex-shrink:0; opacity:.85; }

.profile-trigger {
  width:36px; height:36px; flex-shrink:0; display:inline-flex; align-items:center; justify-content:center;
  border:1px solid var(--app-accent-border); border-radius:999px;
  background:linear-gradient(135deg, var(--app-accent), var(--app-accent-deep));
  color:#FFF; font-family:'Lexend Deca',sans-serif; font-weight:700; font-size:13px;
  cursor:pointer; transition:box-shadow .18s ease, transform .08s ease;
}
.profile-trigger:hover  { box-shadow:0 0 0 4px var(--app-accent-bg); }
.profile-trigger:active { transform:scale(.96); }

/* Notifications */
.notif-menu { min-width:340px; max-width:380px; }
.notif-sub  { font-size:10px; color:var(--app-text-faint); margin-top:2px; }
.notif-feed { max-height:320px; overflow-y:auto; }
.feed-dot   { width:8px; height:8px; border-radius:999px; margin-top:5px; flex-shrink:0; align-self:flex-start; background:var(--app-accent); }
.feed-dot[data-kind='urgent']    { background:var(--app-danger); }
.feed-dot[data-kind='workorder'] { background:var(--app-info); }
.feed-dot[data-kind='verified']  { background:var(--app-success); }
.feed-text { font-size:11.5px; color:var(--app-text); line-height:1.35; }
.feed-time { font-size:10px; color:var(--app-text-faint); margin-top:2px; }
@media (max-width: 640px) { .notif-menu { position:fixed; left:12px; right:12px; top:calc(var(--app-header-h) + 6px); min-width:0; max-width:none; } }
```

Notifications menu: header "Notifications" + "N unread" + ghost "Mark all read"; up to 40 items newest first (dot · **title** — body · time); clicking an item marks it read and opens the record. Profile menu: name, role; "My account & password"; "Sign out" (`.danger` not required).

### 7.17 Modals and dialogs

```css
.app-modal-backdrop {
  position:fixed; inset:0; z-index:1600;
  display:flex; align-items:center; justify-content:center; padding:24px;
  background:rgba(0,0,0,.55);
  animation:fade-in .18s ease-out;
}
body[data-theme='light'] .app-modal-backdrop { background:rgba(53,50,72,.32); }

.app-modal {
  width:100%; max-width:560px; max-height:calc(100vh - 48px);
  display:flex; flex-direction:column; overflow:hidden;
  background:var(--app-bg-elevated);
  border:1px solid var(--app-border-strong); border-radius:14px;
  box-shadow:var(--app-shadow-lg), var(--app-edge-light);
  animation:slide-up .25s cubic-bezier(0.22,1,0.36,1);
}
.app-modal.modal-sm { max-width:420px; } .app-modal.modal-md { max-width:560px; }
.app-modal.modal-lg { max-width:760px; } .app-modal.modal-xl { max-width:1000px; }
.app-modal-header {
  display:flex; align-items:center; justify-content:space-between; gap:12px;
  padding:16px 20px; border-bottom:1px solid var(--app-border);
}
.app-modal-title  { font-family:'Lexend Deca',sans-serif; font-size:15px; font-weight:700; color:var(--app-text); }
.app-modal-body   { padding:20px; overflow-y:auto; flex:1; }
.app-modal-body p { font-size:12.5px; }
.app-modal-footer {
  display:flex; align-items:center; justify-content:flex-end; gap:10px;
  padding:14px 20px; border-top:1px solid var(--app-border); background:var(--app-surface-soft);
}
@media (max-width: 640px) {
  .app-modal { max-width:100% !important; max-height:100vh; border-radius:0; }
  .app-modal-backdrop { padding:0; }
}
```

Close with Esc, backdrop click and an `.icon-btn` X in the header. Trap focus; restore focus to the trigger on close. Footer: cancel (`.app-control-btn`) left of confirm (`.app-primary-btn`). Render through a portal on `<body>`. A modal opened from a drawer sits above it (1600 > 1500) and Esc closes the modal first.

### 7.18 Right drawers — general

All right-hand slide-over panels share one shell, specified in full in §8.2 and §8.20: anchored right **under the header**, `--app-bg-elevated`, `border-left: 1px solid var(--app-border-strong)`, `--app-shadow-lg`, slide-in 300ms, transparent click-catcher, no scrim. The **KPI detail drawer** is 540px (`--app-drawer-w`); every other drawer (alerts, record preview, filters on mobile) is 400px (`--app-drawer-w-sm`). Only one right drawer is open at a time — opening one closes any other.

### 7.19 Toasts

```css
.toast-stack { position:fixed; top:calc(var(--app-header-h) + 12px); right:20px; z-index:3000; display:flex; flex-direction:column; gap:10px; }
.toast {
  min-width:280px; max-width:400px; padding:12px 14px; border-radius:12px; display:flex; gap:10px; align-items:flex-start;
  background:var(--app-bg-elevated); border:1px solid var(--app-border-strong); box-shadow:var(--app-shadow-lg);
  animation:slide-in-right .3s cubic-bezier(.22,1,.36,1);
}
.toast-success { border-color:var(--app-success-border); border-left:3px solid var(--app-success); }
.toast-info    { border-color:var(--app-info-border);    border-left:3px solid var(--app-info); }
.toast-warning { border-color:var(--app-warning-border); border-left:3px solid var(--app-warning); }
.toast-danger  { border-color:var(--app-danger-border);  border-left:3px solid var(--app-danger); }
.toast-title { font-size:12px; font-weight:700; color:var(--app-text); }
.toast-body  { font-size:11px; color:var(--app-text-muted); margin-top:2px; }
```

`aria-live="polite"`; each toast has a dismiss `.icon-btn` (X 12). Auto-dismiss 5s (success/info), 8s (warning), manual only (danger). Every Apply, Download and save confirms with a toast.

### 7.20 Form controls

```css
.app-input, .app-select, .app-textarea {
  width:100%; padding:8px 11px;
  border:1px solid var(--app-border); border-radius:9px;
  background:var(--app-surface-soft); color:var(--app-text);
  font-family:'Lato',sans-serif; font-size:12.5px; line-height:1.5;
  transition:border-color .15s ease, background .15s ease, box-shadow .15s ease;
}
.app-input, .app-select { height:34px; }
.app-textarea { min-height:80px; resize:vertical; }
.app-input::placeholder, .app-textarea::placeholder { color:var(--app-text-faint); }
.app-input:hover, .app-select:hover, .app-textarea:hover { border-color:var(--app-border-strong); }
.app-input:focus, .app-select:focus, .app-textarea:focus {
  outline:none; border-color:var(--app-accent-border);
  background:var(--app-surface); box-shadow:0 0 0 3px var(--app-accent-bg);
}
.app-input:disabled, .app-select:disabled { opacity:.5; cursor:not-allowed; }
.app-input.is-invalid, .app-select.is-invalid, .app-textarea.is-invalid { border-color:var(--app-danger-border); box-shadow:0 0 0 3px var(--app-danger-bg); }
.app-select { appearance:none; padding-right:28px; cursor:pointer;
  background-image:linear-gradient(45deg, transparent 50%, var(--app-text-faint) 50%), linear-gradient(135deg, var(--app-text-faint) 50%, transparent 50%);
  background-position:calc(100% - 15px) 52%, calc(100% - 10px) 52%; background-size:5px 5px; background-repeat:no-repeat; }
.select-sm { height:28px; padding:2px 26px 2px 8px; font-size:11.5px; width:auto; }

.app-field       { display:flex; flex-direction:column; gap:6px; }
.app-label       { font-family:'Lato',sans-serif; font-size:11px; font-weight:700; color:var(--app-text-muted); }
.app-label .req  { color:var(--app-danger); margin-left:2px; }
.app-help        { font-size:10px; color:var(--app-text-faint); }
.app-error       { font-size:10px; color:var(--app-danger); }
.form-grid { display:grid; grid-template-columns:repeat(2, minmax(0,1fr)); gap:14px; }
.span-2 { grid-column:1 / -1; }
.form-actions { display:flex; justify-content:flex-end; gap:10px; padding-top:6px; border-top:1px solid var(--app-border-soft); }
@media (max-width: 768px) { .form-grid { grid-template-columns:minmax(0,1fr); } }

.app-toggle { position:relative; width:36px; height:20px; border-radius:999px;
  background:var(--app-surface-raised); border:1px solid var(--app-border);
  cursor:pointer; transition:background .18s ease, border-color .18s ease; }
.app-toggle::after { content:''; position:absolute; top:2px; left:2px; width:14px; height:14px;
  border-radius:999px; background:var(--app-text-faint);
  transition:transform .18s cubic-bezier(0.22,1,0.36,1), background .18s ease; }
.app-toggle.is-on { background:var(--app-accent-bg); border-color:var(--app-accent-border); }
.app-toggle.is-on::after { transform:translateX(16px); background:var(--app-accent); }
```

Checkbox/radio/range use `accent-color: var(--app-accent)` (set globally). Custom selects use the dropdown spec in §7.15. On touch-first screens (citizen portal) inputs are 16px to stop iOS zoom.

### 7.21 Tabs and section tabs

```css
.app-tabs { display:flex; align-items:center; gap:4px; border-bottom:1px solid var(--app-border); }
.app-tab {
  position:relative; padding:9px 14px; border:none; background:transparent;
  font-family:'Lexend Deca',sans-serif; font-size:12px; font-weight:600;
  color:var(--app-text-muted); cursor:pointer; transition:color .15s ease;
}
.app-tab::after {
  content:''; position:absolute; left:14px; right:14px; bottom:-1px; height:2px;
  background:var(--app-accent); transform:scaleX(0); transform-origin:left;
  transition:transform .24s cubic-bezier(0.22,1,0.36,1);
}
.app-tab:hover          { color:var(--app-text); }
.app-tab.is-active      { color:var(--app-text); }
.app-tab.is-active::after { transform:scaleX(1); }

/* Section tabs join two or three related pages under one sidebar item (e.g. Performance · Impact · Reports) */
.section-tabs { display:flex; gap:4px; margin-bottom:12px; border-bottom:1px solid var(--app-border); }
.section-tab {
  padding:8px 14px; font-family:'Lexend Deca',sans-serif; font-size:12.5px; font-weight:600;
  color:var(--app-text-muted); text-decoration:none; border-bottom:2px solid transparent; margin-bottom:-1px;
}
.section-tab:hover { color:var(--app-text); }
.section-tab.on    { color:var(--app-text); border-bottom-color:var(--app-accent); }
```

### 7.22 Loading, skeletons, empty states, errors

```css
.app-loading { display:flex; flex-direction:column; gap:14px; align-items:center; padding:48px; }
.app-loading-orbit {
  width:44px; height:44px; border-radius:50%;
  border:3px solid var(--app-border); border-top-color:var(--app-accent);
  animation:spin .8s linear infinite;
}
.app-loading-text { font-family:'Lato',sans-serif; font-size:13px; font-weight:600; color:var(--app-text-muted); }
.app-spinner {
  display:inline-block; width:16px; height:16px; border-radius:999px;
  border:2px solid var(--app-surface-raised); border-top-color:var(--app-accent);
  animation:spin .8s linear infinite;
}

.app-skeleton {
  background:linear-gradient(90deg, var(--app-surface-soft) 25%, var(--app-surface-raised) 50%, var(--app-surface-soft) 75%);
  background-size:200% 100%; border-radius:8px;
  animation:astk-sheen 1.4s linear infinite;
}

.app-empty { display:flex; flex-direction:column; align-items:center; gap:10px; padding:48px 24px; text-align:center; }
.app-empty-icon  { width:44px; height:44px; color:var(--app-text-faint); opacity:.6; }
.app-empty-title { font-family:'Lexend Deca',sans-serif; font-size:14px; font-weight:700; color:var(--app-text); }
.app-empty-text  { font-size:12px; color:var(--app-text-muted); max-width:38ch; }
```

**Never leave a blank region.** Every list, table, chart, drawer and studio has a designed loading state, a designed empty state and a designed error state (danger callout + Retry).

### 7.23 Tooltips, breadcrumbs, pagination, accordion

- **Tooltip** — `background: var(--app-bg-elevated)`, `border: 1px solid var(--app-border-strong)`, radius 8px, padding 6px 9px, 11px Lato, `box-shadow: var(--app-shadow-md)`, 150ms fade, 400ms open delay.
- **Breadcrumb** — 11px Lato, `--app-text-faint`, separator `/` at 0.5 opacity, current item `--app-text` 700, hover `--app-accent`.
- **Pagination** — 28px square `.icon-btn.sm`s, current page `background: var(--app-accent-bg); color: var(--app-accent); border-color: var(--app-accent-border)`.
- **Accordion** — header row 12px Lexend 600, chevron rotates 180° over 240ms, body `border-top: 1px solid var(--app-border-soft)`, padding 12px 0.

### 7.24 Callouts, stats, lists, timelines, workflow steps

```css
/* Callouts */
.callout { display:flex; gap:10px; padding:10px 12px; border-radius:10px; border:1px solid; font-size:12px; margin-bottom:12px; }
.callout-icon  { flex-shrink:0; margin-top:2px; }
.callout-title { font-weight:700; color:var(--app-text); margin-bottom:2px; }
.callout-body  { color:var(--app-text-muted); }
.callout-info     { background:var(--app-modal-info-bg);     border-color:var(--app-modal-info-border); }     .callout-info .callout-icon     { color:var(--app-info); }
.callout-warning  { background:var(--app-modal-warning-bg);  border-color:var(--app-modal-warning-border); }  .callout-warning .callout-icon  { color:var(--app-warning); }
.callout-danger   { background:var(--app-modal-danger-bg);   border-color:var(--app-modal-danger-border); }   .callout-danger .callout-icon   { color:var(--app-danger); }
.callout-success  { background:var(--app-modal-success-bg);  border-color:var(--app-modal-success-border); }  .callout-success .callout-icon  { color:var(--app-success); }
.callout-advisory { background:var(--app-modal-advisory-bg); border-color:var(--app-modal-advisory-border); } .callout-advisory .callout-icon { color:var(--app-advisory-soft); }
.callout-teal     { background:var(--app-modal-teal-bg);     border-color:var(--app-modal-teal-border); }

/* Stats (inside panels — these are NOT KPI cards and do not open the drawer) */
.stat-grid { display:grid; grid-template-columns:repeat(4, minmax(0,1fr)); gap:10px; }
.stat { padding:12px; border-radius:10px; background:var(--app-surface-soft); border:1px solid var(--app-border-soft); min-width:0; }
.stat-label { font-size:10px; font-weight:700; letter-spacing:.06em; text-transform:uppercase; color:var(--app-text-faint); margin-bottom:6px; }
.stat-value { font-family:'Lexend Deca',sans-serif; font-size:22px; font-weight:700; color:var(--app-text); line-height:1.15; }
.stat-sub   { font-size:10.5px; color:var(--app-text-faint); margin-top:5px; line-height:1.35; }

/* Row lists */
.list-plain { list-style:none; margin:0; padding:0; display:flex; flex-direction:column; }
.list-plain > li { border-bottom:1px solid var(--app-border-soft); }
.list-plain > li:last-child { border-bottom:0; }
.row-btn { display:flex; align-items:center; gap:10px; width:100%; text-align:left; padding:10px 14px; border:0; background:transparent; color:var(--app-text); cursor:pointer; font:inherit; }
.row-btn:hover, .row-btn.is-active { background:var(--app-accent-bg); }
.row-btn .grow { flex:1; min-width:0; }
.row-btn .t { font-weight:700; font-size:12.5px; }
.row-btn .m { font-size:11px; color:var(--app-text-faint); overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.problem-row {
  width:100%; display:flex; align-items:center; gap:10px; padding:10px; border:none; border-radius:9px; background:transparent;
  text-align:left; cursor:pointer; color:var(--app-text); font:inherit; transition:background .12s ease;
}
.problem-row:hover, .problem-row.is-selected { background:var(--app-accent-bg); }
.problem-row.is-selected { box-shadow:inset 3px 0 0 var(--app-accent); }

/* Key–value */
.kv { display:grid; grid-template-columns:110px minmax(0,1fr); gap:7px 12px; margin:0; font-size:12px; }
.kv dt { color:var(--app-text-faint); font-weight:700; font-size:11px; }
.kv dd { margin:0; color:var(--app-text); }
@media (max-width: 640px) { .kv { grid-template-columns:minmax(0,1fr); } }

/* Timeline */
.timeline { list-style:none; margin:0; padding:12px 18px 16px; display:flex; flex-direction:column; gap:12px; max-height:520px; overflow-y:auto; }
.timeline li { display:flex; gap:10px; }
.tl-dot  { width:9px; height:9px; border-radius:999px; background:var(--app-accent); box-shadow:0 0 0 3px var(--app-accent-bg); margin-top:5px; flex-shrink:0; }
.tl-text { font-size:12px; color:var(--app-text); }
.tl-meta { font-size:10px; color:var(--app-text-faint); }

/* Workflow steps (case lifecycle) */
.wo-steps { display:flex; flex-wrap:wrap; gap:6px; font-size:11px; }
.wo-steps span { padding:3px 8px; border-radius:999px; border:1px solid var(--app-border); color:var(--app-text-faint); }
.wo-steps span.done { border-color:var(--app-success-border); color:var(--app-success); background:var(--app-success-bg); }
.wo-steps span.now  { border-color:var(--app-accent); color:var(--app-text); background:var(--app-accent-bg); font-weight:700; }

/* Verification checks and verdicts */
.check-list { list-style:none; margin:0; padding:0; display:flex; flex-direction:column; gap:8px; }
.check-list li { display:flex; gap:10px; padding:10px 12px; border-radius:10px; border:1px solid; }
.check-list li.pass { background:var(--app-modal-success-bg); border-color:var(--app-modal-success-border); }
.check-list li.warn { background:var(--app-warning-bg);       border-color:var(--app-warning-border); }
.check-list li.fail { background:var(--app-modal-danger-bg);  border-color:var(--app-modal-danger-border); }
.check-list li.na   { background:var(--app-surface-soft);     border-color:var(--app-border); }
.verdict { display:inline-flex; align-items:center; gap:6px; padding:5px 11px; border-radius:999px; border:1px solid;
  font-family:'Lexend Deca',sans-serif; font-weight:700; font-size:11px; letter-spacing:.04em; }
.verdict-ok  { color:var(--app-success); background:var(--app-success-bg); border-color:var(--app-success-border); }
.verdict-bad { color:var(--app-danger);  background:var(--app-danger-bg);  border-color:var(--app-danger-border); }
```

---

## 8 · KPI DETAIL DRAWER — WHAT HAPPENS WHEN A KPI IS CLICKED

This is the core interaction of every Astrikos command centre. A person clicks a number; a drawer slides in from the right and answers, in order: **what is it now → how is it moving → where will it go → where does it come from → what should I do → where are the records**. They can change the horizon and filters, toggle the forecast and comparison, download a branded report, and jump to the full list.

### 8.1 Trigger and lifecycle

| Event | Behaviour |
|---|---|
| Click / Enter / Space on a `.kpi-card` | Open the drawer for that KPI. The card gets `.is-open`. The drawer slides in (300ms). Focus moves to the drawer title. |
| Click another KPI card while open | Not possible directly — the transparent catcher covers the page. The first click closes the drawer; the next opens the new one. |
| Click outside the drawer (below the header) | Close. |
| Header stays live | The header is not covered: theme toggle, notifications and AI Advisory keep working. Opening the advisory popover does not close the drawer. |
| X button / Esc | Close. If the Document Studio or a modal is open, Esc closes that first. |
| Route change | Close. |
| Opening any other right drawer | Replaces the KPI drawer (one drawer at a time). |
| Close | Card loses `.is-open`; focus returns to the card. |
| Re-open the same KPI | State resets to defaults (§8.6). State is never carried between different KPIs. |
| Live data | Values, charts and advisory update in place; the person's filter, horizon and toggle choices are kept. |

### 8.2 Geometry and layering

| Property | Value |
|---|---|
| Anchor | `position: fixed; top: var(--app-header-h); right: 0; bottom: 0` — **under the header**, full remaining height |
| Width | `var(--app-drawer-w)` = 540px · `100vw` below 640px |
| Surface | `--app-bg-elevated`, `border-left: 1px solid var(--app-border-strong)`, `box-shadow: var(--app-shadow-lg)` |
| Layer | drawer 1500, click-catcher 1450 (§4.5) |
| Scrim | **None.** The page stays visible and undimmed so the person keeps context; the catcher is transparent. |
| Entrance | `slide-in-right` 300ms `cubic-bezier(0.22, 1, 0.36, 1)` |
| Structure | Three rows: fixed head · scrolling body · fixed foot |

### 8.3 Anatomy

```
┌─ KPI DETAIL DRAWER · 540px · under the header ─────────────────────────┐
│ [◆]  Open problems                              [⤓ Download]  [✕]     │ ← 8.4 head
│      KPI detail · live · updated 14:05                                 │
├────────────────────────────────────────────────────────────────────────┤
│ 128                                   [▼ 4.1% vs prior 90d]  ● NORMAL   │ ← 8.5 hero
│ 5 past the repair target · 3 critical                                  │
│                                                                        │
│ [30D|90D|180D|1Y]  (Area  All ⌄)  (Category  All ⌄)  (Priority All ⌄) │ ← 8.6 filters
│ [☑ Forecast]  [☑ Compare previous]                       ↺ Reset       │
│                                                                        │
│ ┌ TREND & PREDICTION ──────── ● Actual  ┈ Previous  ╌ Forecast ──────┐ │ ← 8.7 trend
│ │  ▁▂▃▅▄▆▅▇▆▅▆▇ ┆ ╌╌╌╌╌  (95% band)                          200px  │ │
│ │                NOW                                                 │ │
│ └────────────────────────────────────────────────────────────────────┘ │
│ ┌──────────────┐ ┌──────────────┐ ┌──────────────────┐                │ ← 8.8 mini-stats
│ │ 141          │ │ ±9.3%        │ │ ▼ 4.1%           │                │
│ │ Forecast·9 Nov│ │ 95% range    │ │ vs previous period│                │
│ └──────────────┘ └──────────────┘ └──────────────────┘                │
│ ┌ BREAKDOWN ─────────────────── [Area|Category|Priority] ────────────┐ │ ← 8.9 breakdown
│ │ Taman Desa   ▇▇▇▇▇▇▇▇▇▇▇▇  ░░░░░░░░░░░░░                           │ │
│ │ Jalan Datuk  ▇▇▇▇▇▇▇▇      ░░░░░░░░░                               │ │
│ └────────────────────────────────────────────────────────────────────┘ │
│ KEY FIGURES  [Open 128] [Overdue 5] [Critical 3] [Hazards 11]          │ ← 8.10 (optional)
│ ┌ ✦ AI ADVISORY ─────────────────── rules-based · from live records ─┐ │ ← 8.11 advisory
│ │ Open problems is 4.1% lower than the previous period and is        │ │
│ │ forecast to rise to 141 over the next 14 days.                     │ │
│ │ DRIVERS  • Taman Desa is the largest contributor (31, 24%).        │ │
│ │          • Drainage shows the biggest projected shift — 18 → 26.   │ │
│ │          • 95% prediction range at 9 Nov: 128 to 154 (±9.3%).      │ │
│ │ RECOMMENDED ACTIONS                                                │ │
│ │ ┌ Schedule a drain clearance round in Taman Desa  [Apply →] ┐      │ │
│ └────────────────────────────────────────────────────────────────────┘ │
│ CONTRIBUTING RECORDS  (compact table · rows open the record)           │ ← 8.12 (optional)
│ ⓘ Definition · Complaints not yet resolved or closed … Source: …       │ ← 8.13
├────────────────────────────────────────────────────────────────────────┤
│                                       [Export list]  [Open problems →] │ ← 8.14 foot
└────────────────────────────────────────────────────────────────────────┘
```

Sections 8.4–8.9, 8.11, 8.13 and 8.14 are **mandatory**, in this order. 8.10 and 8.12 are optional but, when present, sit exactly where shown.

### 8.4 Head

| Slot | Spec |
|---|---|
| Icon tile | `.kpi-icon` 30px, same icon and tone as the card; `.is-ai` for AI-derived KPIs |
| Title | KPI label exactly as on the card. `.app-drawer-title` 13px Lexend 700, truncates |
| Sub | `KPI detail · live` for streaming data, or `KPI detail · updated HH:mm` for periodically refreshed data. 11px faint. A `.status-dot.is-live` may precede "live". |
| Download | `.app-control-btn.btn-sm` with Lucide `Download` 13 + "Download". Opens the Document Studio with this drawer's content (§9.5). Disabled until data has loaded. |
| Close | `.icon-btn.sm` with Lucide `X` 15, `aria-label="Close"` |

### 8.5 Hero

| Slot | Spec |
|---|---|
| Value | `.kpi-hero-num` 34px Lexend 700, tabular. **Must equal the card's value at the moment of opening**, computed with the same rule and the page's active filters. |
| Unit | `.kpi-hero-unit` 13px 700 `--app-text-faint`, baseline-aligned, 6px gap (`%`, `km`, `days`, `RM`) |
| Context line | `.kpi-hero-sub` 12px `--app-text-muted` — the card's foot text or a richer one-line context |
| Trend badge | `.trend-badge.is-good / .is-bad / .is-flat` — `▲`/`▼` + `x.x%` + `.cap` caption (`vs prior 90d`). Good/bad from the KPI's `goodUp`. Omit if there is no previous period. |
| RAG label | `.rag-label.rag-normal / .rag-warning / .rag-critical` — NORMAL / WARNING / CRITICAL, or the KPI's own `ragText` (e.g. "ON TARGET") |

Layout: value + context left, badges right, `align-items:flex-end`, wraps on narrow widths.

### 8.6 Filter block — horizon, dimensions, toggles

**Row 1 — horizon and dimension filters**

| Control | Spec |
|---|---|
| Horizon | `.app-timeframe-control` with compact uppercase labels. Two catalogues — use the one that fits the data: **live / operational** `12H · 24H · 7D · 30D` (default `24H` for flow totals, `30D` for rates); **records / registers** (complaints, assets, work orders, inspections) `30D · 90D · 180D · 1Y` (default `90D`). A KPI may disable horizons it cannot support; it never shows "All" or "Custom" here. |
| Dimension filters | 1–3 `.app-fsel` pills, one per dimension the KPI can be sliced by (e.g. *Area*, *Category*, *Priority*; *Originator*, *Payment channel*, *State*). Each is a label + native `<select>` whose first option is **All**. A pill with a value other than All gets `.is-on`. |
| Starting values | The drawer opens with the **page's** active filters pre-applied (shown as `.is-on` pills) so its numbers match the card. Changing them affects the drawer only — never the page. |
| Reset | `.app-ghost-btn.btn-sm` with `RotateCcw` 11 + "Reset", shown only when a pill differs from its starting value; restores the starting values |

**Row 2 — toggle chips**

| Chip | Default | Effect |
|---|---|---|
| **Forecast** (`.app-tchip.is-ai`) | on | Shows the forecast line, the 95% band, forecast ghost bars and the forecast mini-stat values. Hidden entirely when the KPI has < 6 history points (§8.15). |
| **Compare previous** (`.app-tchip`) | on | Shows the previous-period line in the trend chart. |

Toggle chips are `<button aria-pressed>`; the box shows a Lucide `Check` 9 (stroke 3) when on.

Every change refetches (or recomputes) the series, breakdown and advisory together; stale responses are discarded (generation counter / `AbortController`).

### 8.7 Trend & prediction chart

A well (`.kpi-well`) with a head — section label **TREND & PREDICTION** left, legend right — and a 200px chart.

| Series | Mark | Token |
|---|---|---|
| **Actual** | 2px solid line, monotone, area fill to origin, no dots, 4px hover dot ringed in the panel colour | `--app-series-1` / fill `--app-series-1-fill` |
| **Previous** (Compare on) | 1.5px dotted line `[2, 3]`, no fill | `--app-chart-ref` |
| **Forecast** (Forecast on) | 2px dashed line `[5, 4]`, starts **at** the NOW point (forecast[now] = actual[now]) so the two lines join | `--app-forecast` |
| **95% band** (Forecast on) | Filled area between lower and upper bounds, from NOW to the end, no stroke, excluded from the tooltip | `--app-forecast-band` |
| **NOW divider** | Vertical 1px dashed `[2, 3]` line at the last actual point, label `NOW` 9px Lato 700 at the top-left of the line | `--app-text-faint` |
| **Reference lines** (optional) | Full-width horizontal 1.25px dashed `[4, 3]` with right-aligned 9px label — target, threshold, SLA | status token of its meaning |

Chart chrome: horizontal grid only (`--app-chart-grid`), y-axis without line, ≤ 5 y ticks formatted with the KPI formatter, x ticks ≤ 12, 9.5px faint, no rotation; tooltip in index mode with a vertical crosshair (1px `--app-text-faint` at 40%); no animation on live refresh.

Legend (`.chart-legend`): `● Actual` (dot) · `┈ Previous` (dotted line swatch, only when Compare is on) · `╌ Forecast` (dashed line swatch, only when Forecast is on).

### 8.8 Forecast mini-stats

Three equal `.app-mini-stat` tiles in one row, always in this order:

| # | Value | Label |
|---|---|---|
| 1 | Forecast end value, coloured `--app-forecast` (`.is-forecast`) | `Forecast · {end label}` (e.g. `Forecast · 9 Nov`) |
| 2 | `±x.x%` — half-width of the 95% band at the end, as % of the forecast | `95% range` |
| 3 | `▲/▼ x.x%` change of the horizon vs the previous period, `.is-good` / `.is-bad` | `vs previous period` |

When Forecast is off, tiles 1 and 2 show `—` in `--app-text-faint`; tile 3 stays.

### 8.9 Breakdown

A well with head — section label **BREAKDOWN** left, a segmented control of the KPI's dimensions right (same dimensions as the filter pills; default the first). Body: a **grouped horizontal bar chart**, one row per category, sorted descending by actual.

| Element | Spec |
|---|---|
| Actual bar | `--app-series-1`; status-bearing categories (e.g. RAG bands, condition grades) use their status `--app-*-bar` token instead |
| Forecast bar (Forecast on) | End-of-period forecast, `--app-forecast-ghost` fill with a 1px `--app-forecast` stroke, directly under its actual bar |
| Bars | max thickness 14px, value-end radius 4px, base-end square |
| Category axis | 10.5px Lato 700 `--app-text-muted`, width ≤ 150px, labels truncate with title |
| Value axis | ≤ 3 ticks (e.g. `0% · 50% · 100%`), 9.5px faint, vertical grid lines only |
| Height | `max(130px, rows × 26px + 24px)` |
| Rows | ≤ 8; the rest grouped as **Other** in `--app-text-faint` |
| Click | Clicking a bar (or its label) closes the drawer and opens the full list filtered to that category |

### 8.10 Key figures *(optional)*

Status splits that matter for action (open / overdue / critical / hazards; assigned / in progress / awaiting verification). Section label **KEY FIGURES**, then a grid of up to 6 `.kpi-figure` tiles (`auto-fill, minmax(118px, 1fr)`). Each shows an uppercase 10px label and an 18px Lexend value in its tone colour. A tile with a target list is `.is-link`: clicking it closes the drawer and opens that filtered list.

### 8.11 AI advisory card

| Slot | Spec |
|---|---|
| Container | `.kpi-advisory` — `--app-modal-advisory-bg`, `1px solid var(--app-modal-advisory-border)`, radius 12, padding 12px 14px |
| Eyebrow | Lucide `Sparkles` 12 + **AI ADVISORY**, 10.5px Lexend 600 uppercase `--app-advisory-soft`; engine tag right (`.kpi-advisory-engine`) — e.g. *rules-based · from live records* or the model name |
| Headline | One sentence, 12.5px Lato 700, line-height 1.55 — template in §16.3 |
| **DRIVERS** | Section label + 2–4 bullets (`.kpi-drivers`, advisory-coloured `•`): the largest contributor with its share; the biggest projected mover (`a → b`); the 95% range at the end of the horizon; optionally one rules-based finding (repeat location, overdue cluster) |
| **RECOMMENDED ACTIONS** | Section label + 1–3 `.kpi-rec` rows: recommendation text (12px) + `.app-ai-btn` **Apply →** (Lucide `ArrowRight` 11) |
| Apply | Records the decision (creates the draft work order / reminder / rule change, or logs the intent), writes the audit trail, shows a success toast, and swaps the button for `.status-chip-success` **✓ Applied**. Never executes silently, never opens `window.confirm`. If the action needs input, it opens a modal above the drawer. |
| Empty | If the engine has nothing to say: headline only — *"No unusual movement. {KPI} is within its normal range for this horizon."* — no drivers, no actions. |

Recommendations are specific to the KPI and the current filters, written as verbs (§16).

### 8.12 Contributing records *(optional)*

Section label **CONTRIBUTING RECORDS** + `.kpi-records`: a `.app-table.compact` inside a bordered `.table-wrap` (radius 10, `max-height: 320px`), at most 60 rows. Columns: ID (`.mono`, accent), the record's one-line description, status chip, age / date. Rows are `is-clickable`: clicking closes the drawer and opens the record. If there are more rows: *"Showing 60 of 412. Open the full list for the rest."* in 12px faint. If none: *"No records match these filters."*

### 8.13 Definition footnote

`.kpi-definition`: Lucide `Info` 13 + **Definition ·** (bold, `--app-text-muted`) + the definition in 11.5px `--app-text-faint`: what is counted, how (formula in words), the source, and the as-of time. *"Complaints not yet resolved, closed or rejected, received in the selected horizon. Source: SMC Cares complaint register. Updated 14:05."*

### 8.14 Foot

`.app-drawer-foot`, right-aligned, on `--app-surface-soft`: exactly **one** `.app-primary-btn.btn-md` — **Open {list name} →** — which closes the drawer and opens the full list or page with the drawer's current filters applied. An optional `.app-ghost-btn.btn-md` secondary (e.g. *Show on map*). This is where KPI-card navigation from older builds moves to.

### 8.15 States

| State | Behaviour |
|---|---|
| **Loading (first open)** | Full drawer shell at full width; head shows icon, title and Close; body shows a centred `.app-spinner` (or skeleton blocks shaped like hero, filters, well); Download disabled. |
| **Refreshing (filter / horizon change)** | Keep the current content; add `.is-refreshing` to the drawer — wells and mini-stats dim to 0.55 over 150ms; no layout jump; no spinner unless it takes > 600ms. |
| **Empty (no records for the filters)** | Hero shows `0`; the well shows `.app-empty` — *"No records match these filters"* + **Reset filters** control button; breakdown and advisory hidden. |
| **Not enough history (< 6 points)** | Forecast chip hidden; trend chart draws Actual (and Previous) only; inline note *"Not enough history to forecast."* 11px faint under the chart; mini-stats 1–2 show `—`. |
| **Error** | `.callout-danger` *"Couldn't load this KPI"* + what to try + **Retry** control button. Head and Close stay usable. |
| **Live update** | Values update in place without resetting scroll, filters or toggles. |

### 8.16 Data contract

The drawer renders from one payload. Produce it server-side (`GET /api/kpi/:id?tf=&dim=&{filters}`) or with a client-side selector over the page's data — but always from the same rule the card uses.

```ts
type Tone = 'accent' | 'info' | 'success' | 'warning' | 'danger' | 'neutral';

interface KpiOpen {                      // what the card hands to openKpi()
  id: string;                            // stable KPI id, e.g. 'c.open'
  label: string; value: string; unit?: string; sub?: string;
  icon: ReactNode; tone?: Tone; ai?: boolean;
  filters?: Record<string, string>;      // the page's active filters
}

interface KpiInsight {
  tf: string;                            // effective horizon, e.g. '90D'
  horizons: string[];                    // allowed horizons for this KPI
  model: {
    fmt: 'count' | 'pct' | 'money' | 'days' | 'hrs' | 'km' | string;
    goodUp: boolean;                     // is a rise good?
    kind: 'sum' | 'rate' | 'count';
    dims: string[];                      // 1–3 dimension keys, e.g. ['ward','category','priority']
  };
  dimensions: Record<string, { label: string; values: string[] }>;
  hero: { value: number; display: string; sub?: string; trend?: number; caption?: string; rag: 'normal' | 'warning' | 'critical'; ragText?: string };
  series: {
    labels: string[];                    // x labels, oldest → end of forecast horizon
    actual: (number | null)[];           // null after nowIndex
    previous: (number | null)[];         // same length, previous period aligned
    forecast: (number | null)[];         // null before nowIndex; forecast[nowIndex] = actual[nowIndex]
    lower: (number | null)[]; upper: (number | null)[];
    nowIndex: number;
    stats: { last: number; change: number; fEnd: number; lo: number; hi: number; bandPct: number; horizon: string; endLabel: string };
    canForecast: boolean;                // false when < 6 history points
  };
  breakdown: { dim: string; rows: { key: string; label: string; value: number; forecast: number; share: number; tone?: Tone; href?: string }[] };
  keyFigures?: { label: string; value: string; tone?: Tone; href?: string }[];
  advisory: { engine: string; headline: string; drivers: string[]; recommendations: { id: string; text: string; applied?: boolean }[] };
  records?: { cols: { h: string; num?: boolean }[]; rows: { cells: ReactNode[]; href?: string }[]; total: number };
  definition: string; source: string; asOf: string;   // ISO time
  cta: { label: string; href: string; secondary?: { label: string; href: string } };
}
```

### 8.17 Forecast method — the minimum honest model

Forecasts must be computed from the data. Never draw a hand-made curve, never randomise at render time.

| Rule | Value |
|---|---|
| Minimum history | 6 points; otherwise `canForecast = false` (§8.15) |
| Model | Holt linear smoothing, or least squares on the last `min(n, 14)` points; add a day-of-week profile for daily data with ≥ 14 points |
| Forecast length | `12H → 6h · 24H → 8h · 7D → 3d · 30D → 7d · 90D → 14d · 180D → 30d · 1Y → 60d` |
| 95% band | `± 1.96 · σ(residuals) · √min(h, 4)` at step `h` — widens, then holds |
| Bounds | Counts ≥ 0; rates clamped to 0–100%; rounded like the KPI's format |
| Determinism | Same data + same filters → same forecast |
| Wording | "Forecast", "forecast to rise / ease", "95% prediction range". Never "will". |

### 8.18 Accessibility and keyboard

- Drawer: `<aside role="dialog" aria-modal="true" aria-labelledby="kpi-drawer-title" tabindex="-1">`. Focus moves to the title on open, is trapped inside while open, and returns to the card on close.
- Esc closes (studio/modal first). Tab order: Download → Close → horizon → filter pills → Reset → toggles → breakdown switch → bars/figures → Apply buttons → records → footer.
- Segmented controls: `role="tablist"`/`role="tab"`/`aria-selected`, ←/→ to move.
- Charts: wrapper `role="img"` with an `aria-label` that states the KPI, horizon and last value; the same data is in the Download sheets.
- Colour is never the only signal: trend uses ▲/▼, RAG uses a word, forecast uses a dash pattern and a legend.

### 8.19 Responsive

| Width | Behaviour |
|---|---|
| ≥ 1024px | 540px drawer, page visible behind it |
| 640–1023px | 540px drawer (or `100vw` if narrower) |
| < 640px | Full-width drawer under the header, no left border; body padding 14px; mini-stats stay 3-up (value 14px); breakdown category axis ≤ 110px; footer buttons stretch to equal width |
| Touch | All controls ≥ 44px hit area (§7.8 coarse-pointer rule) |

### 8.20 CSS — complete

```css
/* ── Right-drawer shell (shared by every right drawer) ── */
.app-drawer-catcher { position:fixed; left:0; right:0; bottom:0; top:var(--app-header-h); z-index:1450; background:transparent; }
.app-drawer {
  position:fixed; top:var(--app-header-h); right:0; bottom:0; z-index:1500;
  width:var(--app-drawer-w-sm); max-width:100vw;
  display:flex; flex-direction:column;
  background:var(--app-bg-elevated); color:var(--app-text);
  border-left:1px solid var(--app-border-strong);
  box-shadow:var(--app-shadow-lg);
  animation:slide-in-right .3s cubic-bezier(0.22,1,0.36,1);
  outline:none;
}
.app-drawer.kpi-drawer { width:var(--app-drawer-w); }
.app-drawer-head { display:flex; align-items:center; gap:10px; padding:12px 16px; border-bottom:1px solid var(--app-border); flex-shrink:0; }
.app-drawer-titles { flex:1; min-width:0; }
.app-drawer-title {
  margin:0; font-family:'Lexend Deca',sans-serif; font-size:13px; font-weight:700; line-height:1.3; color:var(--app-text);
  white-space:nowrap; overflow:hidden; text-overflow:ellipsis; letter-spacing:0;
}
.app-drawer-sub { display:flex; align-items:center; gap:6px; font-size:11px; color:var(--app-text-faint); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.app-drawer-body { flex:1; min-height:0; overflow-y:auto; padding:16px; display:flex; flex-direction:column; gap:16px; }
.app-drawer-foot {
  flex-shrink:0; display:flex; align-items:center; justify-content:flex-end; gap:8px; flex-wrap:wrap;
  padding:12px 16px; border-top:1px solid var(--app-border); background:var(--app-surface-soft);
}
.app-drawer-center { flex:1; display:flex; align-items:center; justify-content:center; }

/* ── Hero ── */
.kpi-hero { display:flex; align-items:flex-end; justify-content:space-between; gap:12px; flex-wrap:wrap; }
.kpi-hero-value { display:flex; align-items:baseline; gap:6px; }
.kpi-hero-num { font-family:'Lexend Deca',sans-serif; font-size:34px; font-weight:700; line-height:1; letter-spacing:-.02em; color:var(--app-text); }
.kpi-hero-unit { font-size:13px; font-weight:700; color:var(--app-text-faint); }
.kpi-hero-sub { font-size:12px; color:var(--app-text-muted); margin-top:4px; }
.kpi-hero-badges { display:flex; align-items:center; gap:8px; flex-wrap:wrap; }

/* ── Filters ── */
.kpi-filters { display:flex; flex-direction:column; gap:8px; }
.kpi-filter-row { display:flex; align-items:center; gap:6px; flex-wrap:wrap; }
.kpi-filter-row .app-ghost-btn { margin-left:auto; }
.app-fsel {
  display:inline-flex; align-items:center; gap:4px; height:28px; padding:0 4px 0 10px;
  border:1px solid var(--app-border); border-radius:9px; background:var(--app-surface-soft);
  font-family:'Lato',sans-serif; font-size:11px; color:var(--app-text-faint); cursor:pointer;
  transition:border-color .15s ease, background .15s ease, box-shadow .15s ease;
}
.app-fsel:hover { border-color:var(--app-border-strong); }
.app-fsel:focus-within { border-color:var(--app-accent-border); box-shadow:0 0 0 3px var(--app-accent-bg); }
.app-fsel > span { font-weight:700; white-space:nowrap; }
.app-fsel select {
  appearance:none; border:none; outline:none; background-color:transparent; cursor:pointer;
  font-family:'Lato',sans-serif; font-size:11px; font-weight:700; color:var(--app-text);
  max-width:150px; padding:0 18px 0 2px;
  background-image:linear-gradient(45deg, transparent 50%, var(--app-text-faint) 50%), linear-gradient(135deg, var(--app-text-faint) 50%, transparent 50%);
  background-position:calc(100% - 9px) 55%, calc(100% - 5px) 55%; background-size:4px 4px; background-repeat:no-repeat;
}
.app-fsel.is-on { border-color:var(--app-accent-border); background:var(--app-accent-bg); }
.app-fsel.is-on > span, .app-fsel.is-on select { color:var(--app-accent); }

.app-tchip {
  display:inline-flex; align-items:center; gap:6px; height:26px; padding:0 9px;
  border:1px solid var(--app-border); border-radius:8px; background:var(--app-surface-soft);
  font-family:'Lato',sans-serif; font-size:10.5px; font-weight:700; color:var(--app-text-faint); cursor:pointer;
  transition:color .15s ease, border-color .15s ease, background .15s ease;
}
.app-tchip:hover { color:var(--app-text); border-color:var(--app-border-strong); }
.app-tchip-box {
  width:12px; height:12px; border-radius:3px; flex-shrink:0;
  display:inline-flex; align-items:center; justify-content:center;
  border:1px solid var(--app-text-faint); color:var(--app-on-accent);
}
.app-tchip.is-on { color:var(--app-text); }
.app-tchip.is-on .app-tchip-box { background:var(--app-accent-deep); border-color:var(--app-accent-deep); }
.app-tchip.is-ai.is-on .app-tchip-box { background:var(--app-advisory-strong); border-color:var(--app-advisory-strong); }
body[data-theme='light'] .app-tchip.is-on .app-tchip-box { background:var(--app-accent); border-color:var(--app-accent); }

/* ── Wells, section labels, legend ── */
.kpi-well { background:var(--app-surface-soft); border:1px solid var(--app-border-soft); border-radius:12px; padding:12px; transition:opacity .15s ease; }
.kpi-well-head { display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap; margin-bottom:8px; }
.kpi-sec-title {
  font-family:'Lexend Deca',sans-serif; font-size:10px; font-weight:600; letter-spacing:.12em; text-transform:uppercase;
  color:var(--app-text-muted); margin:0;
}
.kpi-note { font-size:11px; color:var(--app-text-faint); margin:6px 0 0; }
.chart-legend { display:flex; align-items:center; gap:14px; flex-wrap:wrap; font-size:10.5px; font-weight:700; color:var(--app-text-muted); }
.chart-legend > span { display:inline-flex; align-items:center; gap:6px; }
.sw-dot  { width:8px; height:8px; border-radius:999px; }
.sw-line { width:14px; height:0; border-top:2px solid; }
.sw-line.is-dotted { border-top-style:dotted; }
.sw-line.is-dashed { border-top-style:dashed; }
.sw-band { width:12px; height:8px; border-radius:2px; }

/* ── Mini-stats ── */
.kpi-mini-stats { display:grid; grid-template-columns:repeat(3, minmax(0,1fr)); gap:8px; transition:opacity .15s ease; }
.app-mini-stat { background:var(--app-surface-soft); border:1px solid var(--app-border-soft); border-radius:10px; padding:10px 12px; min-width:0; }
.app-mini-stat .v { font-family:'Lexend Deca',sans-serif; font-size:16px; font-weight:700; line-height:1.2; color:var(--app-text); font-variant-numeric:tabular-nums lining-nums; white-space:nowrap; }
.app-mini-stat .l { font-size:10.5px; color:var(--app-text-faint); margin-top:2px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.app-mini-stat .v.is-forecast { color:var(--app-forecast); }
.app-mini-stat .v.is-good { color:var(--app-success); }
.app-mini-stat .v.is-bad  { color:var(--app-danger); }
.app-mini-stat .v.is-none { color:var(--app-text-faint); }

/* ── Key figures ── */
.kpi-figures { display:grid; grid-template-columns:repeat(auto-fill, minmax(118px, 1fr)); gap:8px; }
.kpi-figure { display:flex; flex-direction:column; gap:4px; padding:10px 12px; border-radius:10px; border:1px solid var(--app-border); background:var(--app-surface); text-align:left; font:inherit; color:inherit; }
.kpi-figure.is-link { cursor:pointer; transition:border-color .15s ease; }
.kpi-figure.is-link:hover { border-color:var(--app-accent-border); }
.kpi-figure-label { font-size:10px; font-weight:700; letter-spacing:.06em; text-transform:uppercase; color:var(--app-text-faint); }
.kpi-figure-value { font-family:'Lexend Deca',sans-serif; font-size:18px; font-weight:700; color:var(--app-text); font-variant-numeric:tabular-nums; }

/* ── AI advisory card ── */
.kpi-advisory { background:var(--app-modal-advisory-bg); border:1px solid var(--app-modal-advisory-border); border-radius:12px; padding:12px 14px; }
.kpi-advisory-eyebrow {
  display:flex; align-items:center; gap:6px; margin-bottom:6px;
  font-family:'Lexend Deca',sans-serif; font-size:10.5px; font-weight:600; letter-spacing:.1em; text-transform:uppercase;
  color:var(--app-advisory-soft);
}
.kpi-advisory-engine { margin-left:auto; font-family:'Lato',sans-serif; font-size:10px; font-weight:600; letter-spacing:.02em; text-transform:none; color:var(--app-text-faint); }
.kpi-advisory-headline { margin:0; font-size:12.5px; line-height:1.55; font-weight:700; color:var(--app-text); max-width:none; }
.kpi-advisory .kpi-sec-title { margin:12px 0 6px; }
.kpi-drivers { list-style:none; margin:0; padding:0; display:flex; flex-direction:column; gap:4px; }
.kpi-drivers li { display:flex; gap:8px; font-size:12px; line-height:1.5; color:var(--app-text-muted); }
.kpi-drivers li::before { content:'•'; color:var(--app-advisory-soft); flex-shrink:0; }
.kpi-recs { list-style:none; margin:0; padding:0; display:flex; flex-direction:column; gap:6px; }
.kpi-rec { display:flex; align-items:center; gap:10px; padding:8px 10px; border-radius:9px; background:var(--app-panel); border:1px solid var(--app-border-soft); }
.kpi-rec-text { flex:1; min-width:0; font-size:12px; line-height:1.45; color:var(--app-text); }

/* ── Records, definition ── */
.kpi-records .table-wrap { border:1px solid var(--app-border); border-radius:10px; max-height:320px; overflow:auto; padding-bottom:0; }
.kpi-records .kpi-note { margin-top:6px; }
.kpi-definition { display:flex; gap:8px; font-size:11.5px; line-height:1.5; color:var(--app-text-faint); }
.kpi-definition svg { flex-shrink:0; margin-top:2px; }
.kpi-definition b { color:var(--app-text-muted); font-weight:700; }

/* ── States ── */
.kpi-drawer.is-refreshing .kpi-well,
.kpi-drawer.is-refreshing .kpi-mini-stats,
.kpi-drawer.is-refreshing .kpi-advisory { opacity:.55; }

@media (max-width: 640px) {
  .app-drawer, .app-drawer.kpi-drawer { width:100vw; border-left:none; }
  .app-drawer-body { padding:14px; }
  .app-mini-stat .v { font-size:14px; }
  .app-drawer-foot > * { flex:1; justify-content:center; }
}
```

### 8.21 Reference implementation (React 18 + TypeScript + Recharts + lucide-react)

Use this structure. Products on another stack reproduce the same DOM, classes and behaviour. A plain-DOM drawer appended to `<body>` (as in the reference consoles' add-on layer) is acceptable if it meets §8.1–§8.20.

```tsx
// kpi/KpiDrawerProvider.tsx
const KpiCtx = createContext<{ open: KpiOpen | null; openKpi: (k: KpiOpen) => void; closeKpi: () => void }>(null!);
export const useKpi = () => useContext(KpiCtx);

export function KpiDrawerProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState<KpiOpen | null>(null);
  const loc = useLocation();
  useEffect(() => setOpen(null), [loc.pathname]);                 // route change closes
  const value = useMemo(() => ({ open, openKpi: setOpen, closeKpi: () => setOpen(null) }), [open]);
  return (
    <KpiCtx.Provider value={value}>
      {children}
      {open && <KpiDrawer key={open.id} k={open} onClose={() => setOpen(null)} />}   {/* key resets state per KPI */}
    </KpiCtx.Provider>
  );
}

// kpi/KpiCard.tsx — every KPI card on every page uses this
export function KpiCard(p: KpiOpen & { foot?: ReactNode; trend?: ReactNode }) {
  const { open, openKpi } = useKpi();
  const isOpen = open?.id === p.id;
  return (
    <button type="button" className={`kpi-card ${isOpen ? 'is-open' : ''}`} onClick={() => openKpi(p)}
      aria-haspopup="dialog" aria-expanded={isOpen} aria-label={`${p.label}: ${p.value}${p.unit ? ' ' + p.unit : ''}. Open details`}>
      <div className="kpi-top"><span className="kpi-label">{p.label}</span><span className={`kpi-icon tone-${p.tone ?? 'accent'} ${p.ai ? 'is-ai' : ''}`}>{p.icon}</span></div>
      {p.trend
        ? <div className="kpi-value-row"><div className="kpi-value astk-numeric">{p.value}</div>{p.trend}</div>
        : <div className="kpi-value astk-numeric">{p.value}</div>}
      <div className="kpi-foot"><span className="kpi-foot-text">{p.foot}</span><span className="kpi-more">Details <ChevronRight size={12} /></span></div>
    </button>
  );
}

// kpi/KpiDrawer.tsx — skeleton; fill each section per §8.4–§8.14
function KpiDrawer({ k, onClose }: { k: KpiOpen; onClose: () => void }) {
  const [tf, setTf] = useState<string | null>(null);
  const [filters, setFilters] = useState<Record<string, string>>(k.filters ?? {});
  const [showF, setShowF] = useState(true);
  const [showC, setShowC] = useState(true);
  const [dim, setDim] = useState<string | null>(null);
  const { data, refreshing, error, retry } = useKpiInsight(k.id, { tf, filters, dim });   // discards stale responses
  const studio = useStudio();
  useDrawerA11y(onClose, { skipEscWhen: studio.isOpen });                                // Esc, focus trap, focus return

  return createPortal(<>
    <div className="app-drawer-catcher" onClick={onClose} />
    <aside className={`app-drawer kpi-drawer ${refreshing ? 'is-refreshing' : ''}`} role="dialog" aria-modal="true" aria-labelledby="kpi-drawer-title" tabIndex={-1}>
      <header className="app-drawer-head">
        <span className={`kpi-icon tone-${k.tone ?? 'accent'} ${k.ai ? 'is-ai' : ''}`}>{k.icon}</span>
        <div className="app-drawer-titles">
          <h2 className="app-drawer-title" id="kpi-drawer-title">{k.label}</h2>
          <div className="app-drawer-sub">KPI detail · live</div>
        </div>
        <button className="app-control-btn btn-sm" disabled={!data} onClick={() => studio.open(kpiDocSpec(k, data!, { tf, filters }))}><Download size={13} /> Download</button>
        <button className="icon-btn sm" aria-label="Close" onClick={onClose}><X size={15} /></button>
      </header>
      {error ? <div className="app-drawer-body"><Callout tone="danger" title="Couldn't load this KPI">{error} <button className="app-control-btn btn-sm" onClick={retry}>Retry</button></Callout></div>
        : !data ? <div className="app-drawer-center"><span className="app-spinner" /></div>
        : <div className="app-drawer-body">
            <Hero k={k} d={data} />
            <Filters d={data} tf={tf ?? data.tf} setTf={setTf} filters={filters} setFilters={setFilters} start={k.filters ?? {}} showF={showF} setShowF={setShowF} showC={showC} setShowC={setShowC} />
            <section className="kpi-well">
              <div className="kpi-well-head"><h3 className="kpi-sec-title">Trend &amp; prediction</h3><TrendLegend showF={showF && data.series.canForecast} showC={showC} /></div>
              <TrendChart s={data.series} showF={showF && data.series.canForecast} showC={showC} fmt={fmtOf(data.model.fmt)} label={k.label} />
            </section>
            <MiniStats d={data} showF={showF} />
            <Breakdown d={data} dim={dim ?? data.model.dims[0]} setDim={setDim} showF={showF} onPick={(href) => { onClose(); navigate(href); }} />
            {data.keyFigures && <KeyFigures items={data.keyFigures} onPick={…} />}
            <Advisory a={data.advisory} kpiId={k.id} />
            {data.records && <Records r={data.records} onPick={…} />}
            <p className="kpi-definition"><Info size={13} /><span><b>Definition · </b>{data.definition} Source: {data.source}. Updated {fmtTime(data.asOf)}.</span></p>
          </div>}
      {data && <footer className="app-drawer-foot">
        {data.cta.secondary && <button className="app-ghost-btn btn-md" onClick={…}>{data.cta.secondary.label}</button>}
        <button className="app-primary-btn btn-md" onClick={() => { onClose(); navigate(withFilters(data.cta.href, filters)); }}>{data.cta.label} <ArrowRight size={13} /></button>
      </footer>}
    </aside>
  </>, document.body);
}

// kpi/TrendChart.tsx
function TrendChart({ s, showF, showC, fmt, label }: …) {
  const { theme } = useSession(); const t = useTokens(theme);
  const rows = s.labels.map((l, i) => ({
    l,
    actual: i <= s.nowIndex ? s.actual[i] : null,
    previous: showC ? s.previous[i] : null,
    forecast: showF && i >= s.nowIndex ? s.forecast[i] : null,
    band: showF && i >= s.nowIndex ? [s.lower[i], s.upper[i]] : null,
  }));
  const tick = { fill: t['app-text-faint'], fontSize: 9.5, fontFamily: 'Lato' };
  return (
    <div role="img" aria-label={`${label} trend, ${s.labels[0]} to ${s.stats.endLabel}; latest ${fmt(s.stats.last)}`}>
      <ResponsiveContainer width="100%" height={200}>
        <ComposedChart data={rows} margin={{ top: 8, right: 6, left: -8, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke={t['app-chart-grid']} />
          <XAxis dataKey="l" tick={tick} axisLine={{ stroke: t['app-border'] }} tickLine={false} minTickGap={18} />
          <YAxis tick={tick} tickFormatter={fmt} axisLine={false} tickLine={false} tickCount={5} width={46} domain={['auto', 'auto']} />
          <Tooltip formatter={(v: number) => fmt(v)} contentStyle={{ background: t['app-chart-tooltip-bg'], border: `1px solid ${t['app-chart-tooltip-border']}`, borderRadius: 8, fontFamily: 'Lato', fontSize: 11 }}
            labelStyle={{ color: t['app-text'], fontWeight: 700 }} itemStyle={{ color: t['app-text-muted'] }} cursor={{ stroke: t['app-text-faint'], strokeOpacity: 0.4 }} />
          {showF && <Area dataKey="band" stroke="none" fill={t['app-forecast-band']} fillOpacity={1} tooltipType="none" isAnimationActive={false} />}
          <Area type="monotone" dataKey="actual" name="Actual" stroke={t['app-series-1']} strokeWidth={2} fill={t['app-series-1-fill']} fillOpacity={1} dot={false} activeDot={{ r: 4, stroke: t['app-panel'], strokeWidth: 2 }} isAnimationActive={false} />
          {showC && <Line type="monotone" dataKey="previous" name="Previous" stroke={t['app-chart-ref']} strokeWidth={1.5} strokeDasharray="2 3" dot={false} isAnimationActive={false} />}
          {showF && <Line type="monotone" dataKey="forecast" name="Forecast" stroke={t['app-forecast']} strokeWidth={2} strokeDasharray="5 4" dot={false} isAnimationActive={false} />}
          <ReferenceLine x={s.labels[s.nowIndex]} stroke={t['app-text-faint']} strokeDasharray="2 3"
            label={{ value: 'NOW', position: 'insideTopLeft', fill: t['app-text-faint'], fontSize: 9, fontWeight: 700, fontFamily: 'Lato' }} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

// kpi/BreakdownChart.tsx (inside the Breakdown well)
<ResponsiveContainer width="100%" height={Math.max(130, rows.length * 26 + 24)}>
  <BarChart data={rows} layout="vertical" margin={{ top: 0, right: 12, left: 0, bottom: 0 }} barGap={2} barCategoryGap="22%">
    <CartesianGrid horizontal={false} stroke={t['app-chart-grid']} />
    <XAxis type="number" tickFormatter={fmt} tick={tick} axisLine={false} tickLine={false} tickCount={3} />
    <YAxis type="category" dataKey="label" width={150} tick={{ fill: t['app-text-muted'], fontSize: 10.5, fontWeight: 700, fontFamily: 'Lato' }} axisLine={false} tickLine={false} />
    <Tooltip formatter={(v: number) => fmt(v)} contentStyle={…} cursor={{ fill: t['app-accent'], fillOpacity: 0.06 }} />
    <Bar dataKey="value" name="Actual" radius={[0, 4, 4, 0]} maxBarSize={14} isAnimationActive={false} cursor="pointer" onClick={(r: any) => r.href && onPick(r.href)}>
      {rows.map((r) => <Cell key={r.key} fill={r.tone && r.tone !== 'accent' ? t[`app-${r.tone}-bar` as keyof Tokens] ?? t['app-series-1'] : t['app-series-1']} />)}
    </Bar>
    {showF && <Bar dataKey="forecast" name="Forecast (end of period)" fill={t['app-forecast-ghost']} stroke={t['app-forecast']} strokeWidth={1} radius={[0, 4, 4, 0]} maxBarSize={14} isAnimationActive={false} />}
  </BarChart>
</ResponsiveContainer>
```

Chart.js projects reproduce the same marks: `fill: 'origin'` for Actual, a `bandLo`/`bandHi` dataset pair with `fill: '-1'` for the band, `borderDash: [5,4]` / `[2,3]`, and two small plugins — a hover crosshair and a `NOW` divider (`afterDatasetsDraw`). See the reference behaviour in `bfsi/project/src/components/charts.jsx`, but take every colour from §5.9.

### 8.22 Other right drawers

Alerts, a record preview from a map click, mobile filters: same shell (`.app-drawer`, 400px), same head anatomy (icon, title, sub, Download where it has data, Close), same states, same one-drawer-at-a-time rule. Alerts group by severity (critical → warning → info), each item with "Open" (ghost) and "Acknowledge" (control). They never use the chrome treatment.

---

## 9 · DOWNLOAD — THE DOCUMENT STUDIO

Every Download goes through one studio: the person **views** the branded document, **edits** anything in it, then **downloads** it as PDF, Excel, CSV or PNG. Nothing is saved straight to disk without this step.

### 9.1 Where Download appears

| Place | Control | Contents |
|---|---|---|
| KPI drawer head | `.app-control-btn.btn-sm` "Download" | §9.5 |
| Chart panel head | `.icon-btn.sm` Lucide `Download` 13, `aria-label="Download {title}"` | Summary figures, the chart, AI commentary (if any), the data table |
| Table panel head | `.icon-btn.sm` Download | The table (all rows, not only the visible page) |
| Advisory page / popover | ghost "Download" | All advisories with evidence, recommendations and impact |
| Page header *(recommended)* | `.app-control-btn.btn-md` "Download page" | Every KPI and chart on screen (pages register what they show) |

### 9.2 Studio layout

```
┌─ DOCUMENT STUDIO · fixed, inset 18px · z 1950 ───────────────────────────────────┐
│ [▤] Document studio                    ◉ 1 · View — ✎ 2 · Edit — ⤓ 3 · Download  [✕] │
│     Branded to the Astrikos BISG letter guide · 2 pages · 3 data sheets              │
├──────────────────────────────────────────────────────────┬───────────────────────┤
│ [Pages|Sheets]  ✎ Click any heading, figure, table cell… │ DOCUMENT   ↺ Reset edits│
│                                                          │ Title / Subtitle        │
│        ┌──────── A4 page (794×1123, scaled) ───────┐     │ Prepared for · Class.   │
│        │ mark                    ASTRIKOS          │     │ Prepared by  · Date     │
│        │ ▬                       AI Private Limited│     │ SECTIONS                │
│        │ PRODUCT · EYEBROW                         │     │ ☑ ▦ Headline   ↑ ↓ ✎   │
│        │ Title                                     │     │ ☑ ▤ Trend…     ↑ ↓ ✎   │
│        │ Date · For · By · Classification          │     │ + Add text section      │
│        │ [Horizon: 90D] [Area: Taman Desa]         │     │ Analyst notes           │
│        │ ▌Headline   [kpi][kpi][kpi][kpi]          │     │ FORMAT [PDF|Excel|CSV|PNG]│
│        │ ▌Chart …                                  │     │ description             │
│        │ ████ footer band #353248 · page 1 of 2 ███│     │ [⤓ Download PDF]        │
│        └───────────────────────────────────────────┘     │ ✓ Logged to audit trail │
└──────────────────────────────────────────────────────────┴───────────────────────┘
```

| Part | Spec |
|---|---|
| Overlay | `position:fixed; inset: var(--app-studio-inset)`, `--app-bg-elevated`, radius 14, `--app-shadow-lg`, 200ms fade; a click-blocking catcher at 1900 behind it. `role="dialog" aria-modal="true"`. |
| Bar | File icon tile · "Document studio" 15px Lexend 700 · sub (11px faint) · steps (11.5px 700; current and done steps `--app-text`, others faint; 18px rule between) · Close `.icon-btn.sm` |
| Preview | Left, `flex:1`, `--app-bg`, scrolls; toolbar = segmented **Pages / Sheets** + edit hint; pages scaled to fit the preview width, 20px apart |
| Side panel | Right, 330px, `border-left: 1px solid var(--app-border)`, scrolls: Document meta fields → Sections list → Add text section → Analyst notes → Format segmented → format description → full-width primary **Download {format}** (40px) → audit note |
| Sections list | One `.studio-sec-row` per section: include checkbox · type icon · name (click to edit) · move up · move down · edit. Sheet-only sections are marked *· sheet only*. |
| Editing | Every heading, figure, paragraph, bullet, table cell and header on the page is `contenteditable` with a dashed lavender hover outline and a solid focus outline; edits flow into every format. |
| Format | `PDF` (branded A4, exactly as previewed) · `Excel` (one branded sheet per table / chart / summary) · `CSV` (the sheet on screen, UTF-8 with BOM) · `PNG` (pages at 2×). Picking CSV or Excel switches the preview to Sheets. |
| Busy | Download shows `.app-spinner` + "Preparing PDF…"; disabled until done; success toast names the file. |
| Esc | Closes the studio and returns focus to the Download control that opened it. |

### 9.3 The A4 page — fixed paper palette

Printed documents are theme-independent: they always render on paper in BISG colours, whatever the app theme. These hex values live **only** in `.doc-*` rules in `theme.css`; charts inside pages use a fixed paper token set (accent `#5B4BC4`, forecast `#7466D2`, band `rgba(91,75,196,0.12)`, ref `#7D7A91`, grid `rgba(53,50,72,0.08)`, text `#2F2E33`, status `#0A8F42 / #9A6512 / #BE2E2E`).

| Region | Spec |
|---|---|
| Page | 794 × 1123px (A4 @ 96dpi), background `#F7F7FA`, ink `#2F2E33`, Lato |
| Corner pattern | `astrikos-pattern.svg` top-right, 120px tile, 0.28 opacity (omit if the asset is missing) |
| Head | 38px 56px 0, height 100: Astrikos chrome mark top-left (50 × 58) · right-aligned **ASTRIKOS** (Lato 900 24px) / *AI Private Limited* (Lato 300 13px `#7D7A91`) |
| Rule | 64 × 4px `#8B82C3` at left 56, top 98 |
| Title block (page 1) | Eyebrow = product name (Lexend 10px 600 +0.14em `#8B82C3`) · title (Lexend 26px 700 `#353248`) · subtitle (12.5px `#565559`) · meta grid: Date · Prepared for · Prepared by · Classification (9px uppercase labels) between `#E8E6F2` rules · filter chips (`#E8E6F2` pills: **Horizon:** 90D, **Area:** Taman Desa) |
| Section heading | Lexend 13.5px 700 `#353248`, 3px `#A597FF` left rule, 9px indent |
| KPI tiles | 4-up grid, white, `#E8E6F2` border, radius 10; value Lexend 16px 700, label 10.5px, sub 9.5px |
| Tables | Header row `#353248` with `#F7F7FA` 9px uppercase text, 26px; rows 23px with `#E8E6F2` rules; numerics right-aligned |
| AI section | `#EEEBFF` box with `#D9D3FF` border, radius 10; bold 12px lead paragraph in `#2A1B63`, then bullets |
| Footer band | 44px `#353248`, `#E8E6F2` 10.5px text: `{Product} · {title}` · www.astrikos.ai · contact@astrikos.ai · Page n of N |
| Pagination | Sections flow onto further pages; a table split across pages repeats its header and marks *(continued)* |

### 9.4 Section types

`kpis` (Key figures) · `chart` (rendered with the paper tokens, data identical to screen) · `table` · `ai` (AI commentary: body + bullets) · `text` (free text; analyst notes become one) · `kv` (details, two columns) · `transcript` (speaker lines). Every `chart` section also yields a data sheet; every `table` yields a sheet; the summary yields a sheet.

### 9.5 What the KPI drawer exports

| # | Section | Content |
|---|---|---|
| — | Title / subtitle | KPI label · `KPI detail · current {value}{unit} · {context}` |
| — | Filters | Horizon + every dimension not set to All |
| 1 | Headline (`kpis`) | Current value (+ RAG word) · Forecast · {end} (with 95% low–high) · vs previous period · trend (if any) |
| 2 | Trend & forecast (`chart`) | The trend chart with Forecast and Compare on |
| 3 | By {dimension} (`chart`) | The breakdown chart |
| 4 | AI advisory (`ai`) | Headline + drivers + `Recommendation: …` lines (applied ones marked *Applied*) |
| 5 | Definition (`text`) | Definition, source, as-of |
| 6 | Breakdown by {dimension} (`table`) | Category · Actual · Forecast |
| 7 | Data (`table`) | Period · Actual · Forecast · 95% low · 95% high · Previous period |
| 8 | Contributing records (`table`, if present) | The records table, all rows |

### 9.6 Formats and filenames

| Format | Build |
|---|---|
| PDF | Render each `.doc-page` off-screen at scale 2 (`html2canvas`), add as JPEG q 0.93 to an A4 portrait `jsPDF`; set title, subject, author `Astrikos` |
| Excel | `.xlsx` workbook, one sheet per table / chart / summary; header row ink `#353248` with paper text; numbers stored as numbers |
| CSV | Current sheet, UTF-8 with BOM, comma-separated, header row included |
| PNG | Each page at scale 2 |

Filename: `{Product-slug}_{title-slug}[_{sheet-slug}]_{YYYY-MM-DD}.{ext}` — e.g. `MPKS-Roads_open-problems_2026-10-26.pdf`. Where the product keeps an audit log, every export is logged (who, what, format, filters).

### 9.7 CSS

```css
.app-studio-catcher { position:fixed; inset:0; z-index:1900; background:transparent; }
.app-studio {
  position:fixed; inset:var(--app-studio-inset); z-index:1950; overflow:hidden;
  display:flex; flex-direction:column;
  background:var(--app-bg-elevated); border:1px solid var(--app-border-strong); border-radius:14px;
  box-shadow:var(--app-shadow-lg); animation:fade-in .2s ease-out;
}
.studio-bar { display:flex; align-items:center; gap:12px; padding:12px 16px; border-bottom:1px solid var(--app-border); }
.studio-title { font-family:'Lexend Deca',sans-serif; font-size:15px; font-weight:700; color:var(--app-text); }
.studio-steps { display:flex; align-items:center; gap:8px; margin-left:28px; font-size:11.5px; font-weight:700; color:var(--app-text-faint); }
.studio-steps span { display:inline-flex; align-items:center; gap:5px; }
.studio-steps .on { color:var(--app-text); }
.studio-steps .sep { width:18px; height:1px; background:var(--app-border); }
.studio-body { flex:1; display:flex; min-height:0; }
.studio-preview { flex:1; overflow:auto; background:var(--app-bg); padding:14px 24px 24px; display:flex; flex-direction:column; }
.studio-toolbar { display:flex; align-items:center; gap:14px; margin-bottom:12px; flex-shrink:0; }
.studio-hint { display:flex; align-items:center; gap:6px; font-size:11px; color:var(--app-text-faint); }
.studio-side { width:330px; flex-shrink:0; border-left:1px solid var(--app-border); padding:16px; overflow-y:auto; display:flex; flex-direction:column; gap:10px; }
.studio-sec-row { background:var(--app-surface-soft); border-radius:8px; }
.studio-sec-row.open { box-shadow:inset 0 0 0 1px var(--app-border); }
.studio-sec-name { flex:1; min-width:0; text-align:left; background:none; border:none; padding:0; font-size:12px; color:var(--app-text); cursor:pointer; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.studio-sec-mini { width:22px; height:22px; border-radius:6px; display:inline-flex; align-items:center; justify-content:center; background:transparent; border:none; color:var(--app-text-faint); cursor:pointer; flex-shrink:0; }
.studio-sec-mini:hover:not(:disabled), .studio-sec-mini.on { background:var(--app-surface-raised); color:var(--app-text); }
.studio-sec-mini:disabled { opacity:.3; cursor:default; }
@media (max-width: 900px) { .studio-body { flex-direction:column; } .studio-side { width:auto; border-left:none; border-top:1px solid var(--app-border); max-height:45%; } .studio-steps { display:none; } }

/* A4 paper — fixed BISG colours regardless of app theme (the only hex outside the token blocks) */
.doc-page { width:794px; height:1123px; background:#F7F7FA; position:relative; overflow:hidden; font-family:'Lato',sans-serif; color:#2F2E33; box-shadow:0 6px 28px rgba(0,0,0,.28); }
.doc-pattern { position:absolute; top:-10px; right:-10px; width:200px; height:250px; background-image:url('/astrikos-pattern.svg'); background-size:120px 120px; opacity:.28; }
.doc-head { position:relative; display:flex; justify-content:space-between; align-items:flex-start; padding:38px 56px 0; height:100px; }
.doc-brand { font-weight:900; font-size:24px; letter-spacing:.01em; color:#2F2E33; line-height:1; padding-right:64px; }
.doc-brand-sub { font-weight:300; font-size:13px; color:#7D7A91; margin-top:4px; padding-right:64px; }
.doc-rule { position:absolute; left:56px; top:98px; width:64px; height:4px; background:#8B82C3; }
.doc-main { position:absolute; left:56px; right:56px; top:118px; bottom:60px; overflow:hidden; }
.doc-titleblock { padding-top:14px; margin-bottom:18px; }
.doc-eyebrow { font-family:'Lexend Deca',sans-serif; font-size:10px; font-weight:600; letter-spacing:.14em; text-transform:uppercase; color:#8B82C3; }
.doc-title { font-family:'Lexend Deca',sans-serif; font-size:26px; font-weight:700; color:#353248; margin:6px 0 3px; letter-spacing:-.02em; line-height:1.2; }
.doc-subtitle { font-size:12.5px; color:#565559; }
.doc-meta { display:grid; grid-template-columns:repeat(4, 1fr); gap:10px; margin-top:12px; padding:9px 0; border-top:1px solid #E8E6F2; border-bottom:1px solid #E8E6F2; font-size:11.5px; }
.doc-meta span { display:block; font-size:9px; font-weight:700; letter-spacing:.08em; text-transform:uppercase; color:#7D7A91; margin-bottom:2px; }
.doc-filters { margin-top:8px; display:flex; flex-wrap:wrap; gap:6px; font-size:10.5px; }
.doc-filters span { background:#E8E6F2; color:#353248; border-radius:999px; padding:2px 9px; }
.doc-sec { margin-bottom:18px; }
.doc-h2 { font-family:'Lexend Deca',sans-serif; font-size:13.5px; font-weight:700; color:#353248; margin:0 0 8px; padding-left:9px; border-left:3px solid #A597FF; line-height:1.3; }
.doc-kpis { display:grid; grid-template-columns:repeat(4, 1fr); gap:8px; }
.doc-kpi { background:#FFFFFF; border:1px solid #E8E6F2; border-radius:10px; padding:9px 11px; min-height:64px; }
.doc-kpi .v { font-family:'Lexend Deca',sans-serif; font-size:16px; font-weight:700; color:#353248; line-height:1.2; }
.doc-kpi .l { font-size:10.5px; color:#565559; margin-top:3px; }
.doc-kpi .s { font-size:9.5px; color:#7D7A91; }
.doc-table { width:100%; border-collapse:collapse; font-size:10.5px; }
.doc-table th { background:#353248; color:#F7F7FA; font-size:9px; font-weight:700; letter-spacing:.05em; text-transform:uppercase; text-align:left; padding:0 8px; height:26px; }
.doc-table td { padding:0 8px; height:23px; border-bottom:1px solid #E8E6F2; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; max-width:230px; }
.doc-table .num { text-align:right; font-variant-numeric:tabular-nums; }
.doc-ai { background:#EEEBFF; border:1px solid #D9D3FF; border-radius:10px; padding:12px 14px; }
.doc-ai p { font-size:12px; line-height:1.55; margin:0 0 6px; font-weight:700; color:#2A1B63; }
.doc-ai ul { margin:0; padding-left:16px; font-size:11.5px; line-height:1.5; color:#3D3A4E; }
.doc-p { font-size:12px; line-height:1.6; margin:0; color:#2F2E33; white-space:pre-wrap; }
.doc-foot { position:absolute; left:0; right:0; bottom:0; height:44px; background:#353248; color:#E8E6F2; display:flex; align-items:center; justify-content:space-between; padding:0 56px; font-size:10.5px; }
.doc-page [contenteditable]:hover { outline:1px dashed #A597FF; outline-offset:3px; cursor:text; }
.doc-page [contenteditable]:focus { outline:2px solid #8B82C3; outline-offset:3px; background:#FFFFFF; }
```

The Sheets view renders an Excel-like grid on white (`#FFFFFF`, gridlines `#ECEAF3`, header strip `#F3F2F8`, ink header row `#353248`, selected row `#EEEBFF`, focused cell `inset 0 0 0 2px #8B82C3`), sheet tabs along the bottom, and a Grid / CSV-text switch when the format is CSV. Like the paper page, it is theme-independent.

---

## 10 · AI ADVISORY SURFACES

The same rules-based (or model-based) advisory output appears in five places. They share one content model — summary lines, ranked priorities with reasons and an action, operational notes, an engine name — and these rules:

- **Engine always named** (`.status-chip-neutral` or the drawer's engine tag): *rules-based · from live records*, or the model and version.
- **Every item links** to the record, list or map it is about.
- **Every ranking explains itself** ("Why this ranks here" bullets with the numbers).
- **A person decides.** Each surface ends with a line such as *"Ranked from problems, hotspots, risk scores and work orders. A supervisor decides the action."* AI never changes a record on its own, and compliance or eligibility rules are never decided by AI.
- AI surfaces use the advisory family (`--app-advisory*`, `--app-violet-bg`, `--app-modal-advisory-*`). The chrome treatment stays on the header button only.

### 10.1 Header button and popover (always one click away)

The header `.app-advisory-btn` (§7.9) toggles `.adv-pop` — right-aligned under the button, `min(560px, 92vw)`, `max-height: min(76vh, 720px)`, scrolls, z 2000, `--app-bg-elevated`, `--app-border-strong`, radius 12, `--app-shadow-lg`, padding 12px.

Content, in order: head (Sparkles + **AI Advisory**, "Updated HH:mm", ghost **Full advisory →**) · summary bullets (12.5px) · **DEAL WITH FIRST** (up to 5 `.adv-row`s) · **OPERATIONS** (notes) · foot (engine chip + supervisor line). Clicking any action inside closes the popover.

```css
.adv-pop { position:absolute; top:calc(100% + 8px); right:0; width:min(560px, 92vw); max-height:min(76vh, 720px); overflow:auto; z-index:2000;
  background:var(--app-bg-elevated); border:1px solid var(--app-border-strong); border-radius:12px; box-shadow:var(--app-shadow-lg); padding:12px; animation:slide-up .18s cubic-bezier(.22,1,.36,1); }
.adv-pop-head { display:flex; justify-content:space-between; align-items:flex-start; gap:10px; margin-bottom:6px; }
.adv-section-label { font-family:'Lexend Deca',sans-serif; font-size:10px; font-weight:600; letter-spacing:.12em; text-transform:uppercase; color:var(--app-text-faint); margin:12px 2px 6px; }
.adv-summary { margin:6px 0 0; padding-left:18px; font-size:12.5px; line-height:1.5; color:var(--app-text); }
.adv-summary li + li { margin-top:4px; }
.adv-list { list-style:none; margin:0; padding:0; display:flex; flex-direction:column; gap:6px; }
.adv-row { border:1px solid var(--app-border); border-radius:10px; background:var(--app-surface); }
.adv-row.is-open { border-color:var(--app-advisory-border); }
.adv-head { display:flex; align-items:center; gap:10px; padding:8px 10px; }
.adv-rank { flex:none; width:24px; height:24px; border-radius:8px; background:var(--app-violet-bg); color:var(--app-advisory-soft); display:inline-flex; align-items:center; justify-content:center; font-size:12px; font-weight:700; }
.adv-main { flex:1; min-width:0; display:flex; flex-direction:column; gap:2px; text-align:left; background:none; border:0; padding:0; color:inherit; font:inherit; cursor:pointer; }
.adv-title { font-size:13px; font-weight:700; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.adv-sub { font-size:11px; color:var(--app-text-faint); display:flex; align-items:center; gap:4px; }
.adv-body { padding:0 12px 10px 44px; }
.adv-why { font-size:10.5px; letter-spacing:.06em; text-transform:uppercase; color:var(--app-text-faint); font-weight:700; margin-bottom:4px; }
.adv-reasons { margin:0 0 8px; padding-left:16px; font-size:12.5px; line-height:1.5; }
.adv-note { display:flex; align-items:flex-start; gap:8px; width:100%; text-align:left; padding:9px 10px; border-radius:10px; border:1px solid var(--app-border); background:var(--app-surface); color:var(--app-text); font:inherit; font-size:12.5px; cursor:pointer; }
.adv-note span { flex:1; }
.adv-note.tone-danger svg:first-child { color:var(--app-danger); } .adv-note.tone-warning svg:first-child { color:var(--app-warning); } .adv-note.tone-info svg:first-child { color:var(--app-info); }
.adv-foot { display:flex; gap:8px; align-items:center; margin-top:12px; padding-top:10px; border-top:1px solid var(--app-border-soft); font-size:11px; color:var(--app-text-faint); }
@media (max-width: 760px) { .adv-pop { position:fixed; left:8px; right:8px; top:calc(var(--app-header-h) + 4px); width:auto; } }
```

`.adv-row` anatomy: rank tile · title + sub (pattern · open of total · score) · severity chip · chevron; expanded body: *Why this ranks here* bullets, then a primary `btn-sm` action (e.g. *Plan intervention →*) and ghost extras (*Show on heatmap*), record ID in `.mono` right.

### 10.2 Overview advisory panel

Second block on the overview, directly under the page header: `.astk-panel.is-flush.overview-advisory`, title "✦ AI Advisory", eyebrow *Where problems keep coming back, what to deal with first, and why*, ghost **Full advisory →**. Body: summary bullets → `.adv-strip` of the top 4 priorities as `.adv-card`s → up to 2 operations notes.

```css
.overview-advisory { border-color:var(--app-advisory-border); background:linear-gradient(135deg, var(--app-violet-bg), transparent 60%), linear-gradient(168deg, var(--app-surface) 0%, var(--app-surface-soft) 100%); }
.adv-panel-title { display:inline-flex; align-items:center; gap:6px; } .adv-panel-title svg { color:var(--app-advisory-soft); }
.adv-strip { display:grid; grid-template-columns:repeat(auto-fit, minmax(260px, 1fr)); gap:10px; padding:0 14px 14px; }
.adv-card { text-align:left; border:1px solid var(--app-border); background:var(--app-surface); border-radius:10px; padding:10px 12px; cursor:pointer; color:var(--app-text); font:inherit; display:flex; flex-direction:column; gap:4px; transition:border-color .15s ease; }
.adv-card:hover { border-color:var(--app-advisory-border); }
.adv-card .top { display:flex; justify-content:space-between; gap:8px; align-items:center; }
.adv-card .t { font-size:13px; font-weight:700; }
.adv-card .h { font-size:12px; color:var(--app-text-muted); }
```

### 10.3 Page advisory strip (other pages)

Non-overview pages may carry a one-line strip at the top of the page, collapsed by default: brand (✦ AI ADVISORY), level word, the top item (clickable), and **Show N / Hide**. Open state persists per page in `localStorage` key `ax-adv-open:{pageId}` (wrapped in try/catch). Expanded: numbered list with level chips and arrows.

```css
.ax-strip { position:relative; border:1px solid var(--app-border); border-radius:12px; background:var(--app-surface); overflow:hidden; }
.ax-strip::before { content:''; position:absolute; left:0; top:0; bottom:0; width:3px; background:var(--app-advisory); }
.ax-strip.axt-warning::before { background:var(--app-warning); } .ax-strip.axt-danger::before { background:var(--app-danger); } .ax-strip.axt-success::before { background:var(--app-success); }
.ax-strip-head { display:flex; align-items:center; gap:14px; padding:11px 14px 11px 18px; min-height:46px; }
.ax-strip-brand { display:inline-flex; align-items:center; gap:7px; flex:0 0 auto; font-family:'Lexend Deca',sans-serif; font-size:10.5px; font-weight:600; letter-spacing:.14em; text-transform:uppercase; color:var(--app-advisory-soft); }
.ax-strip-text { flex:1; min-width:0; font-size:13px; line-height:1.45; color:var(--app-text); overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.ax-strip-btn { flex:0 0 auto; display:inline-flex; align-items:center; gap:6px; height:28px; padding:0 11px; border-radius:8px; border:1px solid var(--app-border-strong); background:transparent; color:var(--app-text); font:inherit; font-size:10.5px; font-weight:700; letter-spacing:.12em; text-transform:uppercase; cursor:pointer; }
.ax-strip-btn:hover { border-color:var(--app-accent-border); color:var(--app-accent); }
.ax-strip-list { list-style:none; margin:0; padding:10px 14px 12px 18px; display:flex; flex-direction:column; gap:4px; border-top:1px solid var(--app-border-soft); }
.ax-strip-list li { display:flex; align-items:flex-start; gap:10px; padding:7px 8px; border-radius:8px; font-size:13px; line-height:1.45; }
.ax-strip-list li.is-link { cursor:pointer; } .ax-strip-list li.is-link:hover { background:var(--app-accent-bg); }
@media (max-width: 720px) { .ax-strip-head { flex-wrap:wrap; gap:8px 12px; } .ax-strip-text { white-space:normal; flex-basis:100%; order:3; } .ax-strip-btn { margin-left:auto; } }
```

### 10.4 Advisory page

A full page for the advisory: page header (with Download) → KPI row of 6 (each opens the drawer like any KPI) → ranked actions list (`.ai-action` rows with a 3px tone left rule, number tile, title, detail, action button) → stage lists (horizontal stage bars: label · bar · count) → the full `.adv-list`.

```css
.ai-actions { list-style:none; margin:0; padding:6px 0; }
.ai-action { display:flex; gap:12px; align-items:center; padding:11px 16px; border-bottom:1px solid var(--app-border-soft); border-left:3px solid transparent; }
.ai-action.tone-danger { border-left-color:var(--app-danger); } .ai-action.tone-warning { border-left-color:var(--app-warning); }
.ai-action.tone-accent { border-left-color:var(--app-accent); } .ai-action.tone-info { border-left-color:var(--app-info); }
.ai-num { width:24px; height:24px; border-radius:999px; background:var(--app-accent-bg); color:var(--app-accent); font-size:12px; font-weight:700; display:inline-flex; align-items:center; justify-content:center; flex-shrink:0; }
.ai-title { font-weight:700; font-size:13.5px; } .ai-detail { font-size:12.5px; color:var(--app-text-muted); }
.stage-row { display:grid; grid-template-columns:minmax(0,1.6fr) minmax(0,1fr) 34px; gap:10px; align-items:center; font-size:12.5px; }
.stage-bar { height:8px; border-radius:999px; background:var(--app-surface-soft); overflow:hidden; border:1px solid var(--app-border-soft); }
.stage-fill { display:block; height:100%; border-radius:999px; }
.stage-n { text-align:right; font-weight:700; font-variant-numeric:tabular-nums; }
```

### 10.5 Inside the KPI drawer

§8.11. The same engine, scoped to one KPI and the drawer's filters.

---

## 11 · MAPS

Leaflet (or any tile map) themed through tokens. The map is content, not chrome: it sits in a flush panel and its overlays float on `--app-bg-elevated`.

```css
.map-wrap  { display:flex; flex-direction:column; width:100%; border-radius:14px; overflow:hidden; background:var(--app-surface-soft); }
.map-shell { position:relative; width:100%; flex:1; min-height:0; overflow:hidden; background:var(--app-surface-soft); }
.leaflet-container { background:var(--app-surface-soft); font-family:'Lato',sans-serif; }
body[data-theme='dark']  .leaflet-tile-pane { filter:grayscale(1) invert(1) brightness(.78) contrast(.92); }
body[data-theme='light'] .leaflet-tile-pane { filter:grayscale(.85) brightness(1.03); }
.leaflet-control-attribution { background:var(--app-bg-elevated) !important; color:var(--app-text-faint) !important; font-size:9.5px !important; border-top-left-radius:8px; }
.leaflet-control-attribution a { color:var(--app-accent) !important; }
.leaflet-tooltip { background:var(--app-bg-elevated) !important; color:var(--app-text) !important; border:1px solid var(--app-border-strong) !important;
  border-radius:8px !important; box-shadow:var(--app-shadow-md) !important; font-family:'Lato',sans-serif; font-size:11px; padding:6px 9px !important; }
.leaflet-bar a { background:var(--app-bg-elevated) !important; color:var(--app-text) !important; border-color:var(--app-border) !important; }

/* Floating overlays */
.map-controls { position:absolute; top:12px; right:12px; z-index:800; display:flex; align-items:center; gap:6px; flex-wrap:wrap; justify-content:flex-end;
  padding:6px; border-radius:12px; background:var(--app-bg-elevated); border:1px solid var(--app-border-strong); box-shadow:var(--app-shadow-md); }
.map-title { position:absolute; top:12px; left:12px; z-index:800; padding:10px 14px; border-radius:12px; pointer-events:none;
  background:var(--app-bg-elevated); border:1px solid var(--app-border-strong); box-shadow:var(--app-shadow-md); }
.map-title-name { font-family:'Lexend Deca',sans-serif; font-weight:700; font-size:13px; color:var(--app-text); }
.map-float { position:absolute; z-index:800; padding:10px 12px 12px; border-radius:12px; min-width:250px; max-width:300px;
  background:var(--app-bg-elevated); border:1px solid var(--app-border-strong); box-shadow:var(--app-shadow-lg); animation:slide-up .18s cubic-bezier(.22,1,.36,1); }
.map-layers { top:64px; right:12px; }
.map-legend { bottom:24px; left:12px; width:238px; max-height:calc(100% - 110px); overflow-y:auto; min-width:0; }
.map-banner { position:absolute; left:50%; transform:translateX(-50%); bottom:28px; z-index:800; display:flex; align-items:center; gap:7px;
  padding:6px 12px; border-radius:999px; font-size:11px; font-weight:700;
  background:var(--app-bg-elevated); color:var(--app-warning); border:1px solid var(--app-warning-border); box-shadow:var(--app-shadow-md); }
.map-legend-strip { display:flex; flex-wrap:wrap; align-items:center; gap:4px 14px; padding:9px 14px; border-top:1px solid var(--app-border); background:var(--app-surface); }
.lg-row { display:flex; align-items:center; gap:8px; font-size:10.5px; color:var(--app-text-muted); padding:2.5px 0; }
.lg-sub { font-size:9.5px; font-weight:700; letter-spacing:.06em; text-transform:uppercase; color:var(--app-text-faint); margin:8px 0 3px; }
.lg-dot { width:10px; height:10px; border-radius:999px; flex-shrink:0; display:inline-block; }
.lg-line { width:20px; height:2px; border-radius:2px; flex-shrink:0; } .lg-line.dashed { height:0; border-top:2px dashed; background:none !important; }
.lg-ring { width:14px; height:14px; border-radius:999px; border:1.5px dashed; flex-shrink:0; }
@media (max-width: 768px) { .map-legend { display:none; } }
@media (max-width: 640px) { .map-title { display:none; } .map-controls { left:8px; right:8px; } }
```

**Map rules:** marker colour = meaning (risk / condition / severity → §2.6 tones; asset type → categorical order §14). Dots = problems, dashed rings = hotspots, rotated squares = work orders. Every map has a legend and a one-line caption under it saying what colour means. Clicking a marker opens the record (or the 400px preview drawer); it never opens a browser popup. A map that is synchronised with a list highlights the selected item in both.

---

## 12 · LAYOUT & GRID

| Rule | Value |
|---|---|
| Content max width | `1600px`, centred (`.page`) |
| KPI row | `.kpi-row` auto-fit `minmax(220px,1fr)`, or `.kpi-4/5/6`; gap 16px |
| Two-column | `.grid-2` (1fr 1fr), `.split` (1fr 420px), `.split-wide` (1.3fr 1fr) — gap 16px |
| Detail | `.detail-grid` `minmax(0,1fr) 440px`; stacks below 1280px |
| Map + side column | `.map-grid` `minmax(0,1fr) 380px`, height 700px; stacks below 1280px |
| Chart panel min-height | 240–280px |
| Section rhythm | 16px between blocks inside `.page` |
| Vertical alignment | Cards in a row are equal height (`align-items: stretch`) — never ragged |

```css
.grid-2 { display:grid; grid-template-columns:repeat(2, minmax(0,1fr)); gap:16px; }
.grid-3 { display:grid; grid-template-columns:repeat(3, minmax(0,1fr)); gap:16px; }
.split { display:grid; grid-template-columns:minmax(0,1fr) 420px; gap:16px; align-items:start; }
.split-wide { display:grid; grid-template-columns:minmax(0,1.3fr) minmax(0,1fr); gap:16px; align-items:start; }
.stack { display:flex; flex-direction:column; gap:16px; min-width:0; }
.detail-grid { display:grid; grid-template-columns:minmax(0,1fr) 440px; gap:16px; align-items:start; }
.map-grid { display:grid; grid-template-columns:minmax(0,1fr) 380px; gap:16px; height:700px; }
@media (max-width: 1280px) { .detail-grid, .map-grid { grid-template-columns:minmax(0,1fr); } .map-grid { height:auto; } }
@media (max-width: 1100px) { .split, .split-wide { grid-template-columns:minmax(0,1fr); } }
@media (max-width: 1024px) { .grid-3 { grid-template-columns:minmax(0,1fr); } }
@media (max-width: 768px)  { .grid-2 { grid-template-columns:minmax(0,1fr); } }
```

**Breakpoints:** `sm 640 · md 768 · lg 1024 · xl 1280 · 2xl 1536`.

**Responsive behaviour:**
- `< 1024px` — sidebar becomes an off-canvas drawer; main padding 16px.
- `< 768px` — grids collapse to one column (KPI rows to two); page-header actions wrap below the title; tables get `overflow-x: auto` with the first column sticky; header lockup text hides.
- `< 640px` — main padding 12px; modals become full-screen sheets; the KPI drawer goes full width; button labels may drop to icon-only with `aria-label`.
- Touch viewports — minimum hit target 44×44px.

---

## 13 · ICONOGRAPHY

- One icon library across the whole app. **Lucide** is the reference (`lucide-react` / `lucide-vue-next` / `lucide-angular`).
- Stroke width `1.75` (default `2` acceptable). Never filled icons mixed with stroked ones.
- Sizes: `11–13px` inside xs/sm buttons, chips and drawer controls · `14px` inline with small text · `15–16px` default in buttons, nav, KPI tiles, drawer head · `18px` page actions · `20px` in tiles · `44px` empty states.
- Icon colour inherits `currentColor`. It never carries its own hex.
- An icon adjacent to a label sits **left** of it with a 6–8px gap. Trailing arrows (`ArrowRight`, `ChevronRight`) sit right and mean "go".
- Never use emoji as UI iconography.
- **Fixed meanings:** `Sparkles` = AI · `Download` = Download (studio) · `X` = close · `RotateCcw` = reset filters · `Info` = definition · `ArrowRight` = open / apply · `ChevronRight` = details · `RefreshCw` = live sync · `Bell` = notifications · `Sun`/`Moon` = theme.

---

## 14 · DATA VISUALISATION

**Categorical series order** — use in this sequence, never shuffled:

| # | Token | Dark | Light |
|---|---|---|---|
| 1 | `--app-series-1` (= accent) | `#A79EDA` | `#5B4BC4` |
| 2 | `--app-teal` | `#3FB3A6` | `#1F7F74` |
| 3 | `--app-info` | `#5E9BD1` | `#2F6FBF` |
| 4 | `--app-warning` | `#D99B3C` | `#9A6512` |
| 5 | `--app-success` | `#22B15C` | `#0A8F42` |
| 6 | `--app-danger` | `#DC4A4A` | `#BE2E2E` |
| 7 | `--app-text-faint` (Other) | `#787878` | `#7D7A91` |

**Temporal roles** (trend charts anywhere, not only the drawer):

| Role | Mark | Token |
|---|---|---|
| Actual | 2px solid, area fill | `--app-series-1` / `--app-series-1-fill` |
| Previous period | 1.5px dotted `[2,3]` | `--app-chart-ref` |
| Forecast | 2px dashed `[5,4]`, from NOW | `--app-forecast` |
| 95% band | filled range from NOW | `--app-forecast-band` |
| Forecast bars | translucent fill + 1px edge | `--app-forecast-ghost` / `--app-forecast` |
| NOW divider | 1px dashed `[2,3]` + "NOW" label | `--app-text-faint` |
| Target / threshold | 1.25px dashed `[4,3]` + right label | the status token of its meaning |

**Chart chrome:** grid `--app-chart-grid` (1px; horizontal only for vertical charts, vertical only for horizontal bar charts) · axis labels 9.5–10px Lato `--app-text-faint` (category axis of horizontal bars 10.5px 700 `--app-text-muted`) · axis line `--app-border` or none · tooltip `--app-chart-tooltip-bg` / `--app-chart-tooltip-border` / radius 8 / 11px Lato · legend 10–10.5px 700 top-right, 8px swatches · hover crosshair on line charts.

**Rules:** status colour always beats series colour — a "critical" bar is `--app-danger-bar` regardless of its series index. Bars use the `--app-*-bar` tokens for status. Lines are 2px with no shadow. Area fills are the line colour at 10–14% alpha. Never use a rainbow or a library default palette (the heat-map scale is the only multi-hue ramp and must be defined as tokens in the product's additions). Donut/pie limited to 6 slices, remainder grouped as "Other". Bars that represent a filterable category are clickable and open the filtered list. Live charts redraw without animation.

---

## 15 · ACCESSIBILITY — NON-NEGOTIABLE

- Contrast: body text ≥ 4.5:1, large text and UI borders ≥ 3:1, in **both** themes. The light-theme status colours are already darkened for this; do not "brighten them up". White text on AI buttons uses `--app-advisory-strong` or darker for this reason.
- One focus style, from §5.1, on every interactive element. Never `outline: none` without a replacement.
- Every icon-only control has `aria-label`. Every input has a `<label>` or `aria-label`. Every modal, drawer and studio has `role="dialog" aria-modal="true"` and a labelled title.
- Colour is never the only signal: pair status colour with an icon, a word or a pattern.
- Keyboard: Tab order follows visual order; Esc closes the top-most overlay; Enter/Space activate; arrow keys move within menus, tabs and segmented controls.
- Focus is trapped in modals, drawers and the studio, and restored to the trigger on close.
- Charts have a text alternative (`role="img"` + `aria-label`) and their data is reachable through Download.
- Respect `prefers-reduced-motion` (rule in §5.1).
- Minimum readable text 10px; body never below 11px.

---

## 16 · WRITING & CONTENT

### 16.1 General

- Sentence case everywhere except eyebrows, section labels, chips, RAG labels, table headers, nav section labels.
- Buttons are verbs: "Open problems", "Plan intervention", "Download PDF", "Apply". Never "OK", "Submit", "Click here".
- Empty states say what is missing **and** the next action.
- Errors say what went wrong and how to fix it. Never a raw stack trace in the UI.
- Numbers: thousands separators, consistent precision per column, units in the header not the cell (except the drawer hero, which shows the unit).
- Dates: `DD MMM YYYY` / `HH:mm` 24-hour. Relative time only under 24 hours. Horizon labels compact uppercase: `24H`, `7D`, `90D`, `1Y`.
- Use the client's own vocabulary for its workflow (complaint, work order, verification, hotspot) — consistently on cards, drawers, lists and documents.

### 16.2 KPI labels

- Noun phrase, ≤ 28 characters, sentence case on screen (rendered uppercase by CSS on the card): *Open problems*, *Awaiting verification*, *Inventory completeness*.
- The foot says the one thing that makes the number actionable: *5 past the repair target*, *3 critical*, *In the last 90 days*.
- The drawer's definition says exactly what is counted, so two people reading the same KPI agree.

### 16.3 Drawer copy templates

| Slot | Template |
|---|---|
| Head sub | `KPI detail · live` / `KPI detail · updated {HH:mm}` |
| Trend caption | `vs prior {horizon}` (e.g. `vs prior 90d`) |
| Advisory headline | `{KPI} is {x.x}% {higher/lower} than the previous period and is forecast to {rise/ease} to {forecast} over the next {forecast length}.` |
| Driver — contributor | `{Category} is the largest contributor ({value}{, nn% of total}).` |
| Driver — mover | `{Category} shows the biggest projected shift — {value} → {forecast}.` |
| Driver — range | `95% prediction range at {end label}: {lo} to {hi} (±{x.x}%).` |
| No movement | `No unusual movement. {KPI} is within its normal range for this horizon.` |
| No history | `Not enough history to forecast.` |
| Empty | `No records match these filters.` |
| Records overflow | `Showing {n} of {total}. Open the full list for the rest.` |
| Footer CTA | `Open {list name}` + ArrowRight |
| Apply toast | Title `Recommendation applied` · body `{text} — logged to the audit trail.` |
| Download toast | Title `Downloaded` · body `{filename}` |

---

## 17 · PAGE ARCHETYPES

Apply the matching archetype to every page you convert.

**Overview / command centre** — page header (title only) → AI advisory panel (§10.2) → page search (§7.5) → KPI row(s) (5 per row, ≤ 10 cards, each opens the drawer) → map panel (540px, with mode segmented control and legend) → `.split-wide` lists (locations needing action · latest records) → `.grid-2` charts (trend · distribution; distribution bars clickable).

**Dashboard (generic)** — page header → KPI row → 2-column chart panels → recent-activity table in a flush panel.

**List / index** — page header with primary action and Download → filter bar (§7.11) → optional KPI row → table in a flush panel with Download icon → pagination or "Showing n of N" in the panel foot. Rows open the record.

**Detail** — breadcrumb → page header with status chip(s) and actions → `.detail-grid`: main panels left (description, photos, evidence, timeline), metadata/decision panel right → section tabs for sub-sections. Workflow steps (`.wo-steps`) under the header when the record moves through a lifecycle.

**Map-led** — page header → `.map-grid` (map panel left, side column of list panels right) — selecting in either highlights both.

**Advisory** — §10.4.

**Form / settings** — page header → section tabs or left nav of sections → one `.astk-panel` per section with `.form-grid` of `.app-field`s, max width 720–960px → `.form-actions` with Cancel / Save.

**Auth / login** — `.login-page` split grid `1.1fr / 1fr`: left — client crest (`crest-lg`), council name (12px +0.16em uppercase faint), product title (Lexend 34px), lead line (Lexend 20px accent), description (15px muted, ≤ 520px), optional civic illustration, workflow steps line, citizen entry card; right — `.login-panel` (max 380px, radius 14, padding 28) with title, fields, password reveal, primary sign-in (42px), demo-credentials note (dashed), and the Powered-by plate below. Theme toggle top-right. Stacks below 900px.

```css
.login-page { min-height:100vh; display:grid; grid-template-columns:minmax(0,1.1fr) minmax(0,1fr); background:var(--app-bg); color:var(--app-text); }
.login-left { padding:48px 56px; display:flex; flex-direction:column; gap:16px; justify-content:center; background:linear-gradient(160deg, var(--app-surface) 0%, var(--app-bg) 70%); border-right:1px solid var(--app-border); }
.login-title { font-family:'Lexend Deca',sans-serif; font-size:34px; margin:4px 0 0; line-height:1.1; }
.login-lead { font-family:'Lexend Deca',sans-serif; font-size:20px; color:var(--app-accent); margin:8px 0 0; }
.login-desc { font-size:15px; color:var(--app-text-muted); max-width:520px; margin:0; line-height:1.55; }
.login-right { display:flex; flex-direction:column; align-items:center; justify-content:center; gap:22px; padding:40px 24px; }
.login-panel { width:100%; max-width:380px; background:var(--app-panel); border:1px solid var(--app-panel-border); border-radius:14px; padding:28px; display:flex; flex-direction:column; gap:12px; box-shadow:var(--app-shadow-lg), var(--app-edge-light); }
.demo-cred { display:flex; gap:8px; font-size:11.5px; color:var(--app-text-muted); background:var(--app-surface-soft); border:1px dashed var(--app-border-strong); border-radius:10px; padding:10px; line-height:1.45; }
@media (max-width: 900px) { .login-page { grid-template-columns:minmax(0,1fr); } .login-left { padding:28px 20px; border-right:0; border-bottom:1px solid var(--app-border); } .login-title { font-size:26px; } }
```

**Citizen / resident portal (mobile-first web)** — sticky compact header (crest-sm + name + notifications), `max-width: 640px` column, hero card with one primary CTA, emergency line (danger-tinted), cards for "report", "track", "how it works"; category picker as a 2-column grid of large buttons; inputs 16px; every touch target ≥ 44px; sticky full-width submit; a done screen with the reference number in a large accent-tinted pill and a 6-step progress track. Same tokens and both themes; no sidebar; no KPI drawer (residents see no KPIs).

**Error / 404** — `.app-empty` centred in the main region, 44px icon, title, explanation and a primary action back to safety.

---

## 18 · FILE & CODE CONVENTIONS

- All tokens and component classes live in **one** `theme.css` (+ one `additions.css` per product for product-only patterns). Do not scatter them.
- Component files contain layout and composition only. Colour, type, radius, shadow come from classes or tokens.
- Class naming: `.app-*` for functional UI, `.astk-*` for brand surfaces, `.kpi-*` for the KPI card and drawer, `.doc-*` / `.studio-*` for the studio, `.adv-*` / `.ax-*` for advisory, `.nav-item` / `.page-*` for the established structural names. Keep them — do not rename.
- One `KpiDrawerProvider` (or equivalent) at the shell; one `KpiCard` component used by every page; one `openStudio(spec)` service used by every Download.
- Inline `style={{}}` is permitted **only** for dynamic values (a computed width, a chart colour resolved from a token). It must still reference `var(--app-*)` or a resolved token.
- No `!important` except to override a third-party widget's own stylesheet (Leaflet) or the small-screen modal rule.
- `localStorage` only for per-viewer conveniences (theme, collapsed strips, tab choice), always wrapped in try/catch.

---

## 19 · FORBIDDEN — HARD BANS

Purge all of these. The grep commands find most of them.

| Banned | Why | Use instead |
|---|---|---|
| Raw hex in components (`#fff`, `#1e293b`) | Breaks theming | `var(--app-*)` (hex allowed only in token blocks, `.doc-*`, sheet view, crest/powered-by plates) |
| Stock Tailwind greys (`bg-slate-800`, `text-gray-500`) **left unmapped** | Blue-grey cast | Map ramps per §5.2, or use `app-*` tokens |
| Chart library default colours / palettes | Off-brand | §5.9 token bridge, §14 |
| `rgba(0,0,0,0.x)` ad-hoc shadows | Off-scale depth | `--app-shadow-*` |
| Fonts other than Lexend Deca / Lato (/ JetBrains Mono for IDs) | Off-brand | §3.1 |
| Radii outside `6/8/9/10/12/14/999` (except §4.2 exceptions) | Inconsistent shape | §4.2 |
| Gradient-filled buttons (other than the one header AI control) | Cheapens the metal | `--app-btn` flat fill, `.app-ai-btn` flat advisory |
| Glassmorphism / heavy `backdrop-filter` blur | Not the language | Solid `--app-bg-elevated` |
| Neon glows, pure `#00FF00`, pure `#FF0000` | Off-palette | `--app-success` / `--app-danger` |
| Multiple primary buttons in one view / modal / drawer | Breaks hierarchy | One primary, rest control/ghost/AI action |
| Zebra-striped tables | Noise | Hover row highlight |
| Emoji as icons | Unprofessional | Lucide |
| `outline: none` with no replacement | Inaccessible | §5.1 focus ring |
| Bouncy / elastic easing, `transition: all` | Off-brand motion | §4.4 |
| Hard-coded `px` text sizes outside §3.2 | Off-scale | §3.2 |
| Centre-aligned paragraphs | Poor reading | Left align |
| A page with no `.page-header-block` | Inconsistent | §7.4 |
| **A KPI card that navigates, or does nothing, on click** | Breaks law 11 | §7.7 → §8 |
| **A KPI drawer that dims the page, covers the header, or is a centred modal** | Loses context | §8.2 |
| **A drawer missing Download, filters, the forecast toggle, the breakdown or the AI advisory** | Incomplete contract | §8.3 |
| **A drawer whose hero value differs from the card** | Destroys trust | §8.5 |
| **A forecast without a band, without a NOW marker, or in a status colour** | Misleading | §8.7, §14 |
| **Download that saves a file without the studio** | Unbranded, uneditable | §9 |
| **`window.alert` / `confirm` / `prompt`** | Blocks the page, off-brand | Modal (§7.17), toast (§7.19) |
| **AI output without an engine name, or an AI action that executes without a person** | Breaks law 12 | §10 |
| **More than one right drawer open at once** | Confusing | §7.18 |
| **z-index values outside §4.5** | Stacking bugs | §4.5 |

```bash
# Audit commands — every one of these should return nothing (or only theme.css / additions.css)
grep -rniE "#[0-9a-f]{3,8}\b" src --include=*.{tsx,jsx,ts,js,vue,svelte} | grep -vE "theme\.css|additions\.css|tokens\.ts"
grep -rnE "font-family" src --include=*.{tsx,jsx,css,scss} | grep -viE "lexend|lato|jetbrains|inherit"
grep -rnE "rgba\(0, ?0, ?0" src --include=*.{tsx,jsx,css,scss} | grep -vE "theme\.css"
grep -rn "backdrop-filter" src
grep -rn "transition: all" src
grep -rn "outline: *none" src
grep -rnE "border-radius: *(4|5|16|18|20|24)px" src
grep -rnE "window\.(alert|confirm|prompt)\(|[^.]\balert\(" src --include=*.{tsx,jsx,ts,js}
grep -rnE "z-index: *[0-9]+" src --include=*.{css,scss} | grep -vE "z-index: *(0|1|2|3|10|800|1100|1300|1400|1450|1500|1600|1900|1950|2000|3000|4000)\b"
# Every KpiCard must open the drawer — list cards whose onClick navigates:
grep -rnE "<KpiCard[^>]*onClick=\{[^}]*nav(igate)?\(" src
```

---

## 20 · SELF-AUDIT — RUN BEFORE REPORTING DONE

Answer every line with **yes** and evidence, or state exactly what is outstanding.

**Foundation**
- [ ] Lexend Deca and Lato are loaded and actually rendering (verified, not just imported); offline builds self-host them.
- [ ] `theme.css` exists, is imported first, and contains §2.2 + §2.4a and §2.3 + §2.4b.
- [ ] `data-theme` toggles on `<body>`; the preference persists; dark is the default.
- [ ] Framework bridge (§5.2–§5.6) and chart token bridge (§5.9) are in place.

**Coverage**
- [ ] Every page/route from the step-1 inventory has been converted. List them.
- [ ] Every shared component has been converted.
- [ ] Every modal, drawer, toast, dropdown, popover and menu has been converted.
- [ ] Every loading, empty and error state has been designed — including the drawer's and the studio's.

**Fidelity**
- [ ] Every card uses the §7.6 recipe, including the hover chamfer.
- [ ] Every page opens with `.page-header-block`.
- [ ] The header follows §7.2 order exactly.
- [ ] Exactly one primary button per view, modal and drawer.
- [ ] The chrome treatment appears on the logo and on the header AI Advisory button only.
- [ ] All tables follow §7.14; no zebra stripes; numerics right-aligned and tabular.
- [ ] Nav active state is the 3px rule, not a pill.

**KPI drawer (§8)** — click **every** KPI card and confirm:
- [ ] It is a button; mouse, Enter and Space open the drawer; it never navigates.
- [ ] The drawer is 540px, under the header, no scrim, slides in over 300ms; the card shows `.is-open`.
- [ ] Head: icon tile, label, "KPI detail · …", Download, Close.
- [ ] Hero value equals the card value; trend badge colour follows `goodUp`; RAG label present.
- [ ] Horizon segmented control, 1–3 dimension pills starting from the page's filters, Reset, Forecast and Compare toggles all work.
- [ ] Trend chart shows Actual, Previous (toggle), Forecast (toggle) with 95% band and NOW divider, in token colours.
- [ ] Three mini-stats in the specified order.
- [ ] Breakdown with dimension switch; bars clickable to the filtered list.
- [ ] AI advisory: engine named, headline, drivers, recommended actions with Apply → Applied + toast + audit.
- [ ] Definition footnote with source and as-of time; footer has one primary CTA to the full list.
- [ ] Esc, X, outside click and route change close it; focus returns to the card; only one drawer at a time.
- [ ] Loading, refreshing, empty, no-history and error states each verified.

**Download (§9)**
- [ ] Download from the drawer, chart panels and tables opens the Document Studio.
- [ ] Pages are editable; sections can be hidden, reordered and edited; notes add a section.
- [ ] PDF, Excel, CSV and PNG each produce a correct file with the §9.6 filename.
- [ ] Paper pages look identical in dark and light app themes.

**Both themes**
- [ ] Every screen, the drawer and the studio checked in dark. No blue-grey. No washed-out text.
- [ ] Every screen, the drawer and the studio checked in light. Body ink is `#353248`. Status colours hold AA.
- [ ] Charts re-colour on theme switch without a reload.
- [ ] No element is invisible or illegible in either theme.

**Hygiene**
- [ ] All grep commands in §19 return clean.
- [ ] Focus ring visible on every interactive element via keyboard.
- [ ] `prefers-reduced-motion` honoured.
- [ ] Build passes, types pass, lint passes, no console errors.

**Report format:**
```
THEME APPLICATION REPORT · Astrikos UI Theme v2.0
Pages converted:       N / N   (list)
Components converted:  N / N   (list)
KPI cards → drawer:    N / N   (list any exceptions)
Download → studio:     drawer ✓  charts N/N  tables N/N   formats PDF ✓ Excel ✓ CSV ✓ PNG ✓
Themes verified:       dark ✓  light ✓
Forbidden patterns:    0 remaining  (or: list them)
Not converted:         (item — reason)   [omit if none]
```

---

## 21 · QUICK REFERENCE CARD

```
FONTS      Lexend Deca 700 → headings, labels, values · Lato → everything else · body 14px/1.55

SURFACES   bg #121212 → chrome #171717 → surface #1E1E1E → elevated #212121 → raised #272727   (dark)
           bg #F4F3F9 → chrome #FFFFFF → surface #FFFFFF → elevated #FFFFFF → raised #E8E6F2   (light)

TEXT       #ECECEC / #A6A6A6 / #787878      (dark)
           #353248 / #565559 / #7D7A91      (light)

ACCENT     #A79EDA (dark) · #5B4BC4 (light)          BUTTON  #8B82C3 (dark) · #353248 (light)
AI         advisory #8279BC · soft #9A91CE (dark) · #5B4BC4 · #7466D2 (light)
STATUS     success #22B15C/#0A8F42 · warning #D99B3C/#9A6512 · danger #DC4A4A/#BE2E2E · info #5E9BD1/#2F6FBF
CHARTS     actual = series-1 solid+fill · previous = chart-ref dotted · forecast = forecast dashed
           band = forecast-band · NOW = faint dashed divider

RADIUS     control 9 · well/popover 12 · panel 14 · pill 999
CARD       linear-gradient(168deg, surface → surface-soft) + 1px border + shadow-sm + edge-light
           hover translateY(-2px) + 60° chamfer
CONTROL    height 34px · padding 0 14px · radius 9px
MOTION     150ms colour · 220ms lift · 300ms drawer · cubic-bezier(0.22, 1, 0.36, 1)
FOCUS      2px solid accent · offset 2px
LAYERS     header 1100 · catcher 1450 · drawer 1500 · modal 1600 · studio 1950 · popover 2000 · toast 3000

KPI CLICK  card (button) → KPI DRAWER 540px, right, under header, no scrim
           head [icon · label · "KPI detail · live" · Download · ✕]
           hero → horizon + dimension pills + Reset → [Forecast] [Compare previous]
           trend & prediction (NOW · forecast · 95% band) → 3 mini-stats
           breakdown (dimension switch) → key figures? → AI advisory (drivers · Apply)
           records? → definition → foot [Open {list} →]
DOWNLOAD   → Document Studio: View · Edit · Download  PDF | Excel | CSV | PNG
           A4 paper, BISG colours, theme-independent · {Product}_{title}_{YYYY-MM-DD}.{ext}
```

---

**End of specification. Apply it completely. Click every KPI. Report honestly.**
