# SAT Reading & Writing question bank (import-ready)

Extracted from all PDFs in `wrb` (`SAToplam 3.0 Reading.pdf`, `SAToplam 3.0 Writing.pdf`, `DAY 1–67`, `EliteXSAT`, `SAT 08.11.2025`, `SAT October 4`), totaling **2,826 unique, deduplicated, verified questions** with watermarks/headers stripped, blanks normalized to `______`, underlined spans preserved as `<u>...</u>`, and 120 Quantitative figures extracted cleanly to `public/english/figures/*.webp`.

## Files by domain

- `information_and_ideas.json` — 758 questions (`Central ideas`, `Inferences`, `Evidence` textual & quantitative with `/english/figures/sat_r_q*.webp`)
- `craft_and_structure.json` — 765 questions (`Words in context`, `Text structure & purpose`, `Cross-text connections`)
- `standard_english_conventions.json` — 675 questions (`Boundaries`, `Form & sense`)
- `expression_of_ideas.json` — 628 questions (`Transitions`, `Rhetorical synthesis`)

## Importing into Admin

1. Deploy or run the site so `public/english/figures/*.webp` are served at `/english/figures/...`.
2. Open **Admin → Questions → Bulk import** and import each of the 4 JSON files.
