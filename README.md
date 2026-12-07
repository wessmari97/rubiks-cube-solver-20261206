# Rubik's Cube Solver — make.fun 6 December 2026

A Node 22 program that solves sets of 10 randomly scrambled 3×3×3 cubes
(scrambles of 16–18 moves) as short as it can in the half-turn metric,
inside one 60-second wall budget for the whole set.

## Algorithm

Herbert Kociemba's two-phase algorithm, implemented from scratch in
`twophase.mjs`:

- **Phase 1** reduces the cube to the subgroup G1 = ⟨U, D, R², F², L², B²⟩
  (corners and edges oriented, the four UD-slice edges back in the slice),
  tracked by corner twist (3⁷), edge flip (2¹¹) and slice-edge positions
  (C(12,4)), guided by pruning tables built once by breadth-first search
  over pairs of coordinates — all three pairs, including (twist, flip).
- **Phase 2** solves inside G1 with the ten G1 moves, tracked by corner
  permutation (8!), U/D-edge permutation (8!) and slice-edge order (4!),
  again guided by pair pruning tables.
- Both phases are iterative-deepening depth-first search. The search
  counts nodes, never the clock, so it is deterministic for a fixed node
  budget and two runs write byte-identical answers.

On top of that, `strategy.mjs` tries six orientations of each cube (two
rotations per choice of U/D axis) and, for each, the cube and its inverse —
twelve two-phase searches per cube — and keeps the shortest solution that
verifies against the original cube. The inverse search often finds the
shortest solution of all. A second, targeted stage then re-searches the
forward orientations with the length bound set one below the incumbent —
accepting only strictly shorter solutions — spending a node allowance
that grows with the incumbent's length, because the score curve pays
most for moves saved near par.

`cube.mjs` is the cubie model (facelet parsing, moves, whole-cube rotations
built from 3D geometry, inversion).

## Layout

- `main.ts` — entry point: reads `/input/<id>/cube.txt`, writes
  `/output/<id>/solution.txt` (env overrides `MAKEFUN_INPUT_DIR` /
  `MAKEFUN_OUTPUT_DIR` for local runs).
- `cube.mjs` — cubie model, moves, rotations.
- `twophase.mjs` — coordinates, move/pruning tables, two-phase search.
- `strategy.mjs` — multi-orientation / inverse search over the solver.

No dependencies, no network, no files read outside `/bot`, `/input`,
`/output`. Pure JavaScript/TypeScript source; nothing is installed at run
time.

## Local run (practice set)

```sh
mkdir -p out
MAKEFUN_INPUT_DIR=../rubiks-kit/practice/input MAKEFUN_OUTPUT_DIR=out node main.ts
```

Grade with the kit (from the kit directory):

```sh
node cli/makefun.mjs grade-local --kit . --bot ../rubiks-entry --driver process
node cli/makefun.mjs check --kit . --repo ../rubiks-entry --worktree
```

## Results (practice set, grade-local)

- Score 716,323 / 1,000,000, 10/10 cubes solved, average solution 18.8
  moves against average par 15.0.
- Slowest full-set run ≈ 19 s on this machine (table build ≈ 1.5 s),
  inside the 60 s wall; deterministic (two runs byte-identical).
