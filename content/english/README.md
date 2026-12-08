# SAT Reading & Writing question bank (import-ready)

Extracted from all PDFs in `wrb` and `wrb v1`, totaling **3,845 unique, deduplicated, verified questions** with watermarks/headers stripped, blanks normalized to `______`, underlined spans preserved as `<u>...</u>`, and 120 Quantitative figures extracted cleanly to `public/english/figures/*.webp`.

## Files by domain

- `information_and_ideas.json` — 1,081 questions (`Central ideas`, `Inferences`, `Evidence` textual & quantitative with `/english/figures/sat_r_q*.webp`)
- `craft_and_structure.json` — 1,028 questions (`Words in context`, `Text structure & purpose`, `Cross-text connections`)
- `standard_english_conventions.json` — 1,083 questions (`Boundaries`, `Form & sense`)
- `expression_of_ideas.json` — 653 questions (`Transitions`, `Rhetorical synthesis`)

## Importing into Admin

1. Deploy or run the site so `public/english/figures/*.webp` are served at `/english/figures/...`.
2. Open **Admin → Questions → Bulk import** and import each of the 4 JSON files.
