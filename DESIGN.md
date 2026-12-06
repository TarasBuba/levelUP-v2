# LevelUp Cleaning — Modest Human-Crafted Design Standard (`DESIGN.md`)

Canonical visual constitution for **LevelUp Cleaning** (`LevelUp Cleaning Services Ltd.`, `EST. 2024 • EDMONTON, AB`). Every UI update MUST follow this modest, non-template standard.

## 1. Non-Negotiable Anti-Slop Rules
1. **Zero `rounded-3xl` & Zero `rounded-2xl`:** Maximum radius is `rounded-lg` (`8px`) for photos, dialogs, tables, and form containers, and `rounded-md` (`6px`) for buttons, inputs, and controls. Never use `rounded-full` on buttons, pill badges, tags, or eyebrows (`rounded-full` is restricted strictly to the circular brand emblem image).
2. **Zero Postal Search Bar Clutter:** Do NOT show an Edmonton postal-code / FSA search box in the Hero, Instant Calculator, or B2B Partner Form. Service coverage and `$0` core travel are stated clearly in copy; backend API accepts optional `postalCode` defaulting to `T5J`.
3. **Zero Dark Content Slabs on Light Pages:** Never render large `bg-spruce` (`#172A22`) panels, cards, or table headers on light pages. All estimate summaries, forms, comparisons, video sections, and callouts sit on crisp light `#FAF7F2`, `#FFFDF9`, or `#F3EFE6` surfaces (`bg-spruce` is limited strictly to the top 1-line `SeasonalStrip` and the site `Footer`).
4. **Zero Pill-Badge Eyebrows, `animate-ping`, & Radial Glows:** Replace pill badges with plain uppercase `text-xs font-semibold tracking-wider text-eucalyptus` overlines, replace glowing radial backgrounds with clean flat linen, and replace circled numbers/checkmarks with plain `✓` and typography.
5. **Logical Human Layouts Instead of 4-Card AI Grids:**
   - Checklists use **underline tabs** and hairline-divided 2-column rows (`border-b border-spruce/10 py-2.5`).
   - FAQs and directory links (Neighbourhood Hubs, Guides) use **hairline-divided rows** (`divide-y divide-spruce/15 border-y border-spruce/15`) instead of nested boxes.
   - Calculator left column is **one flat panel** separated by `1px` horizontal dividers; right column is a light `#FFFDF9` itemized estimate sheet with `tabular-nums`.
6. **Guardrails & Zero Comments:** Pre-tax CAD + `+ 5% AB GST where applicable`, zero forbidden claims, client JS `< 20 KB` gzipped, `>= 44px` touch targets, and **0 comments** in source/config files.
