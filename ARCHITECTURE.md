# Architecture

**Status:** M1a/M1b core and real UI are implemented; M1c is done (colorblind motifs/labels, localStorage resume). The human solver covers D0–D7 plus D8 bounded search. The generator produces unique levels and targets D6 reliably, with D7 corpora available. The UI is a vanilla TypeScript mobile-first shell wrapped with Tauri 2 for desktop/Android; the framework decision remains open.

## 1. Principles

1. **Pure core.** Rules, solver, rating, generator, and level validation must be platform-independent TypeScript with no DOM, Tauri, or storage dependencies.
2. **Thin UI.** Rendering, input, persistence, and packaging are adapters around the core.
3. **Deterministic.** Given the same state, technique set, seed, and options, results and ratings are reproducible.
4. **Two solver modes, one engine.** The human-technique solver and the exhaustive search share the same domain model and invariants. The exhaustive mode is an optimized decision procedure for validation/pre-filtering, not a separate game.
5. **No premature porting.** Desktop browser first; Tauri later. Do not build mobile/PWA packaging until the game is playable and the solver/generator are stable.
6. **No hidden rules.** Every deduction the solver uses is documented in `RULES.md`.
7. **Fail closed.** Invalid levels, saves, or states are rejected with clear errors.

## 2. Development stack

| Concern                  | Choice                                          |
| ------------------------ | ----------------------------------------------- |
| Language                 | TypeScript, strict.                             |
| Dev server/build         | Vite.                                           |
| Tests                    | Vitest.                                         |
| Lint/format              | ESLint flat config + Prettier.                  |
| UI framework             | TBD; core must not depend on it.                |
| Desktop packaging        | Tauri, later.                                   |
| Mobile/offline packaging | TBD later; not part of the initial scaffold.    |
| Runtime dependencies     | None at the core level; add only with a reason. |

The scaffold uses a vanilla TypeScript entry point so the UI framework decision remains open.

## 3. Planned layout

```text
src/
  core/
    model.ts          # Puzzle, CellState, coordinates, units (implemented)
    level.ts          # knotdoku-level parser (implemented)
    save.ts           # knotdoku-save parser (implemented)
    validation.ts     # level/state validation, conflicts, win (implemented)
    exhaustive.ts     # uniqueness / none / multiple oracle (implemented)
    solver.ts         # D0–D8 human solver, steps, hints (implemented)
    rating.ts         # rating and maximum-difficulty classification (implemented)
    generator.ts      # seeds, repair, rated search (implemented, research)
    rules/            # future split of search techniques
  data/
    bundledLevels.ts # bundled raw `.kdoku` levels (implemented)
    palette.ts        # colors, region labels/patterns (planned)
    levels.ts         # bundled level loading (later)
  ui/
    app.ts            # UI shell, menus, dialogs, interactions (implemented)
    board.ts          # board and ghost-overlay rendering (implemented)
    icons.ts          # inline SVG icon set (implemented)
    generate-client.ts # worker-backed level generation client (implemented)
    session.ts        # mode, moves, undo/redo, win/conflict (implemented)
    styles.css        # dark mobile-first UI styles (implemented)
    board/            # rendering/input modules (future split)
    dialogs/          # future split of help, level picker, save/resume
  workers/
    generate.worker.ts # rated generation worker (implemented)
  main.ts             # app entry point (implemented)

src-tauri/            # Tauri 2 Rust shell
  src/                # Rust entry point
  gen/android/        # generated Android Studio project
  icons/              # app icons (desktop + Android/iOS)
scripts/
  validate-level.ts   # dev CLI (implemented)
tests/
  core/
levels/               # bundled .kdoku levels (example-5)
data/lvl_img_meow/    # local reference images; git-ignored, not shipped
```

Exact file names may change. The core/UI boundary must not.

## 4. Core model

Documented shapes (not implementation code):

- **Puzzle**: size, color grid, optional solution, region-connectivity constraint.
- **CellState**: `unknown`, `pin`, `crossed`.
- **BoardState**: cell states plus derived unit data.
- **Unit**: row, column, or color; a unit has an ID and a candidate set.
- **Move**: place/cross/undo/redo.
- **Step**: technique ID, tier, placements, crossings, highlighted cells/units, short explanation.
- **SolverResult**: `solved`, `contradiction`, `stuck`, `unknown`, `tier`, `steps`.
- **Rating**: numeric tier and label; `maximum` flag; rating version.
- **UniquenessResult**: `unique`, `none`, `multiple`, `unknown`.
- **GeneratorOptions**: size, target tier/label, seed, region-connectivity, time/node budget.
- **GeneratorResult**: level, solution, rating, uniqueness, metrics, status (`found`, `not-found`, `cancelled`, `unknown`).

Undo/redo should be implemented as an append-only move log or snapshots in the UI/session layer, not in the immutable puzzle definition.

## 5. Solver modes

### 5.1 Human mode

- Implements the escalating technique solver from `RULES.md`.
- Produces a full `Step` log for rating, hints, and debugging.
- Deterministic; every accepted step changes state.
- Never accepts a solution found by a hypothesis as a deduction.
- Used for difficulty labels and the hint button.

### 5.2 Exhaustive mode

- Decides `unique`, `none`, `multiple`, or `unknown` using the same rules/invariants.
- May branch by row/column permutation for speed; this is an implementation strategy for the same decision problem.
- Used for:
  - M1/S level validation;
  - generation pre-filtering;
  - differential testing;
  - maximum-difficulty work.
- Not player-facing and not a difficulty label.

## 6. Rating

- Tiers are cumulative; see `RULES.md`.
- The rating is the highest tier required by the deterministic escalating solver, or the smallest tier cap that solves.
- Maximum difficulty is a floor: a unique level that cannot be solved by `D8.2` requires `D8.3+` and is maximum.
- Rating metadata must be versioned. Changing the technique set or rule implementation changes ratings.
- A capped search returns `unknown`, never `multiple` or a difficulty label.

## 7. Generator

The generator is the highest-risk component. The architecture is:

1. **Choose an intended solution** — a valid permutation with `|σ(r+1) − σ(r)| > 1`.
2. **Build a seeded partition** — row bands, randomized connected growth (uniform/varied/extreme weights), or a wavy row-band seed. Connected growth with targeted DFS is the strongest current path.
3. **Repair the partition** — either greedy boundary recoloring over an enumerated placement index, or targeted DFS repair that finds an alternative solution and kills it with one boundary move. Both preserve 4-connectivity and the intended solution.
4. **Validate uniqueness** — exhaustive mode.
5. **Rate** — human solver; require the target tier/label.
6. **Check aesthetics/options** — region connectivity, optional min/max size, region labels/patterns, no duplicate levels.
7. **Return or fail** — `found`, `not-found` within budget, `cancelled`, or `unknown`. The UI offers continue/cancel.

Generation runs in a worker/isolate. The generator must not block the UI. Row-band and connected-growth seeds, greedy/targeted repair, and a rating-targeted hill climb are implemented. Connected growth + targeted DFS reaches 11×11; rating targeting reaches D6 at a cost. See `RESEARCH.md`.

There is no hard size cap. Supported sizes are 5–10; 11+ is experimental with a warning. Very large sizes may be mathematically infeasible for the exhaustive phase even on fast hardware; the UI must fail gracefully and offer “continue.”

## 8. Persistence and level sources

- `LevelSource`: bundled levels, imported files, and future generated levels behind one interface.
- Development launch args/folder loading are convenience paths; they are not the final player UX.
- Save state is separate from level data; see `FORMAT.md`.
- Desktop browser storage first; Tauri file storage later.
- No accounts, cloud sync, or telemetry.

## 9. UI boundaries

The UI layer owns:

- board rendering (colors, region borders, labels/patterns);
- primary/secondary input mode and keyboard/touch handling;
- undo/redo/restart;
- conflict highlighting;
- hint presentation, including the ghost trial overlay for contradiction steps;
- level picker and help/rules;
- save/resume UI;
- accessibility semantics and focus management.

The UI must not implement puzzle rules. It asks the core for:

- legal/conflict state;
- win state;
- hint step;
- validation/rating (development tools).

## 10. Dev setup

The scaffold provides:

```text
npm install
npm run dev        # Vite dev server
npm run build      # typecheck + production build
npm run test       # Vitest
npm run typecheck
npm run lint
npm run format
```

The entry point mounts the real UI; the app is fully playable.

## 11. Testing and performance

- Vitest for unit/property/golden tests.
- Exhaustive oracle for differential testing and level validation.
- Benchmarks for solver rating, exhaustive counts, and generator acceptance/time.
- n=10 is a supported target; n=11+ is experimental.
- Generation and exhaustive searches run in workers and expose progress/cancel.

## 12. Deferred work

- Tauri packaging and file I/O.
- PWA/service worker/offline installation.
- Mobile builds and touch-specific packaging.
- Level packs and sharing.
- Localization.
- Advanced level editor tooling.

These are deliberately not part of the initial scaffold.

## 13. Document map

- `SPEC.md` — game specification.
- `RULES.md` — solver rules/rating.
- `FORMAT.md` — level/save formats.
- `MILESTONES.md` — implementation milestones.
- `TESTING.md` — test strategy.
- `DECISIONS.md` — locked decisions.
- `RESEARCH.md` — generation research.
