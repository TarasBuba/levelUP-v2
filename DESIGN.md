# LevelUp Cleaning — Anti-Slop Pre-Design System (`DESIGN.md`)

Canonical visual constitution and AI pre-prompt for **LevelUp Cleaning** (`LevelUp Cleaning Services Ltd.`, `EST. 2024 • EDMONTON, AB`). Every UI edit, new landing page, and frontend agent pass MUST read and enforce this document before writing `.astro` or `.css` code.

---

## 1. Anti-Slop Ban List (10 Hard Prohibitions)

AI-generated pages fail when every section looks like a template: a pill eyebrow above an `h2`, repetitive `rounded-3xl` beige containers, nested card-inside-card stacks, and jarring dark panels pasted onto a light editorial canvas. The following rules are **mandatory**:

1. **Ban #1 — Zero Dark Panel Slabs on Light Canvas:** Never place large dark `#172A22` panels, sidebars, or widgets onto `#FAF7F2` pages. `#172A22` is strictly reserved for primary typography, `1px–2px` architectural rules, active button accents, and tiny micro-badges (`<= 28px` height). All quote summaries, forms, and breakdown boxes MUST sit on a **Light Paper Invoice (`#FFFDF9`)** surface with crisp `#DFD8CB` rules.
2. **Ban #2 — Zero Pill-Badge Spam:** Maximum **one** `rounded-full` status pill on an entire page (the live weekly Edmonton slot indicator in the Hero). Replace pill eyebrows above `<h1>` / `<h2>` headings with tracked uppercase mono or sans index labels (`01 — TRANSPARENT CAD RATES`, `EST. 2024 • EDMONTON, AB`).
3. **Ban #3 — Zero Nested `rounded-3xl` Box-in-a-Box:** Never nest 3 layers of rounded beige boxes. Use **maximum 1 container elevation layer**. Separate groups inside forms with `1px` hairline dividers (`#DFD8CB`) rather than wrapping every input row in another rounded card.
4. **Ban #4 — Zero Full-Fill Dark-Green Option Grids:** In 2×2 or 3-column selectable package/add-on grids, never flood active cards with solid `#3B6B56`. Keep selectable tiles on clean ivory `#FFFDF9`, marking the active selection with a `2px` `#3B6B56` border, a subtle `#EBF3EE` tint, and a `3px` emerald indicator bar so price typography remains razor-sharp.
5. **Ban #5 — Mandatory Section Rhythm Alternation:** No two consecutive sections may share the same grid geometry or card treatment. Alternate across:
   - `Asymmetric Split Hero` →
   - `1px Hairline Ledger` →
   - `Interactive Configurator + Paper Invoice` →
   - `Editorial Photography Spread` →
   - `Tabular Comparison Matrix`.
6. **Ban #6 — Tabular Numerals Everywhere (`tabular-nums`):** Every price (`$285`), discount (`−$50`), room counter (`02 Bed`), and hourly rate (`$48/hr`) MUST use `font-mono tabular-nums` so numbers align vertically like an itemized architectural or accounting ledger.
7. **Ban #7 — Zero Native OS Dark Date Popups:** Never embed `<input type="date">` or custom dark calendar widgets. Use light text inputs (`#FFFDF9`) or clean light quick-select timing chips (`Morning`, `Afternoon`, `Flexible`).
8. **Ban #8 — Zero Decorative SaaS Blobs or Glows:** No blurry gradient blobs, generic stock icons in circles, or `3-column icon-card` grids repeated vertically.
9. **Ban #9 — Zero Fabricated Claims or Dark Patterns:** Never output `$2,000,000`, `$2M`, `insured`, `insurance`, `bonded`, `WCB`, `Workers' Compensation`, `free re-clean`, `re-clean guarantee`, `touch-up guarantee`, `(780) 555-LVL1`, fake ratings, or hidden fees. Every CAD quote MUST display pre-tax price + `+ 5% AB GST where applicable`.
10. **Ban #10 — Zero Comments & Sub-20 KB Performance Budget:** Keep client-side JS strictly `< 20 KB` gzipped (pure Astro HTML + vanilla TS), preserve `>= 44px` touch targets on mobile, and leave **0 comments** in `.astro`, `.ts`, `.js`, and `.css` files.

---

## 2. Canonical Color & Typography Tokens

| Token | Hex | Strict Usage |
| :--- | :--- | :--- |
| `--linen` | `#FAF7F2` | Primary page canvas (Warm Oat Birch Linen) |
| `--invoice` | `#FFFDF9` | Primary elevated Paper Invoice & form surface |
| `--card` | `#F3EFE6` | Subtle recessed surface strips (alternate bands only) |
| `--rule` | `#DFD8CB` | Crisp `1px` architectural grid lines & table borders |
| `--spruce` | `#172A22` | Primary editorial ink, borders, and tabular headings |
| `--eucalyptus` | `#3B6B56` | Primary CTA fills & active focus borders (`#2E5645` hover) |
| `--tint-sage` | `#EBF3EE` | Active selected state fill & `$0 Due Today` stamp fill |
| `--brass` | `#B89352` | Restraint accent (`4px` top rules, `$0` value highlights) |

- **Display / Editorial Headlines:** `var(--font-serif)` (`Iowan Old Style` / `Palatino` / `Georgia`), `-0.02em` tracking, tight line-height `1.04–1.12`.
- **Body / Controls:** `var(--font-sans)`, `>= 14px` base (`>= 12px` labels), WCAG 2.2 AA contrast.
- **Pricing / Coordinates / Indices:** `font-mono tabular-nums`.

---

## 3. Three Visual Directions & Recommended Hybrid

| Direction | Aesthetic Reference | Corner Radius | Calculator Placement | Best Use Case |
| :--- | :--- | :--- | :--- | :--- |
| **01 · Architectural Editorial** | Aesop / Kinfolk / Cereal | `0px–2px` crisp architectural | Below hero as horizontal Specification Ledger | High-authority guides (`/guides/*`), editorial brand storytelling, homeowner trust |
| **02 · Light Tactile + Paper Invoice** ★ | Apple / Linear Light Studio | `10px–12px` refined | Configurator left + Perforated `#FFFDF9` Paper Invoice right | **Main site (`/`, `/pricing`, `/checklist`)**: eliminates heavy dark boxes, mirrors LevelUp's real Itemized Alberta RTA Receipt |
| **03 · Concierge Split-Hero** | Soho Home / Four Seasons | `8px–10px` structured | Above-the-fold right half of Hero (`border-t-4 border-[#B89352]`) | **Paid Ads (`/lp/move-out`, `/lp/deep-reset`, `/lp/pet-safe`)**: zero scroll needed to see `$235–$575` quote & SMS action |

### Recommended Production Architecture (`Hybrid 02 + 01` + `03` for `/lp/*`)
1. **Main Organic Website (`/`, `/pricing`, `/checklist`, `/areas/*`):** Combine **02 Light Tactile + Paper Invoice** for the interactive quote engine, Hero postal command bar, and interactive tabs, paired with **01 Architectural Editorial** hairline `1px` rules, tracked index labels (`01`, `02`, `03`), and clean tabular price matrices below the fold.
2. **Paid Social & Google Ads Funnels (`/lp/*`):** Apply **03 Concierge Split-Hero** so cold mobile and desktop ad traffic sees the live CAD rate + `$135` FREE bundle + `$0 Upfront` reserve box inside the very first viewport without scrolling.

---

## 4. Master Copy-Paste AI Design Pre-Prompt

```text
Redesign and build UI components for LevelUp Cleaning (Edmonton, AB) following website/DESIGN.md strictly:
- Palette: #FAF7F2 Linen canvas, #FFFDF9 Paper Invoice surfaces, #DFD8CB 1px hairlines, #172A22 ink typography, #3B6B56 Eucalyptus primary CTAs, #EBF3EE active tint, #B89352 muted brass accents.
- Hard Anti-Slop Rules:
  1. ZERO large dark #172A22 panels or dark sidebars on light pages — use #FFFDF9 Paper Invoice cards with dashed perforations and font-mono tabular-nums price rows.
  2. ZERO repeated pill-badge eyebrows above headings (max 1 status pill on the page); use uppercase tracked labels like "01 — TRANSPARENT RATES".
  3. ZERO nested rounded-3xl beige boxes; use max 1 container layer, 1px hairline dividers (#DFD8CB), and 10px–12px or 2px geometry.
  4. Active option tiles stay ivory #FFFDF9 with 2px #3B6B56 border + #EBF3EE tint (no solid dark-green fill grids).
  5. Alternate section layouts (Split Hero -> Hairline Spec Strip -> Configurator + Paper Invoice -> Comparison Table).
  6. Keep all Canadian pricing pre-tax CAD + "+ 5% AB GST where applicable", obey zero forbidden claims, keep client JS < 20 KB gzipped, and output ZERO code comments.
```
