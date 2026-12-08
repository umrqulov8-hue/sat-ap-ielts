# Vocabulary tests, redesign and motion: implementation plan

**Goal:** English-only meanings, two vocabulary tests, a redesigned Vocabulary section and in-place open/close motion.

**Architecture:** Plain DOM on the Learning page, as today. Games live in their own file; motion is one function in `learn.js`.

**Spec:** `docs/superpowers/specs/2026-12-09-vocabulary-tests-motion-design.md`

**Execution:** inline in one session. The owner approved the design and asked for the deploy.

**Constraints:** no new SQL; no Uzbek anywhere in vocabulary; question counts 20,25,30,35,40,45,50; two misses per question; 50/50 before the first choice; match game 6 pairs per round; sidebar always stays; reduced motion means no animation.

## Tasks
1. **Meanings.** `public/dc/vocab.json` rows become `[word, definition, example, synonyms]`. `vocab.js` exposes `meaning(row)`; Add to vocabulary saves an English meaning. Check: 2280 rows, none empty.
2. **Games.** `public/dc/vocab-game.js` exposes `window.UfqGame.setup(box, preset)` and `.play(box)`. Check: browser test of scoring, two misses, 50/50, matching, results, review scheduling.
3. **Vocabulary pages.** Home (progress, review, my words, tests, units), unit page, flashcards. Check: screenshots at 1280, 820, 390.
4. **Motion.** Cards carry `data-go`; opening grows from that card, back shrinks into it, inside the main column; list items rise on scroll. Check: frames mid-transition, reduced motion, browser Back.
5. **Ship.** All page-error tests, pull, commit, push `main`, compare live files.

## Review focus
- Source with fewer words than the chosen count: use what there is.
- Empty source (nothing learned or saved yet): Start is disabled with a reason.
- Leaving mid-game: timers stop, nothing throws.
- Fast double taps on answers or cards: one result, no stuck overlay.
- Two words with near-identical meanings: never offered against each other.
