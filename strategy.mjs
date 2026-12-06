// strategy.mjs — how this entry spends its node budget on one cube.
//
// The workhorse is the two-phase solver (twophase.mjs). A single view of a
// cube finds ~20-move solutions; the spread across views is wide, so the
// entry tries several orientations of the same cube and keeps the shortest
// verified solution:
//
//   * 6 orientations: the 24 whole-cube rotations grouped by which face
//     pair becomes the U/D axis (3 groups); two rotations taken from each
//     group, so all three axes are covered twice.
//   * Each orientation is tried forwards (solve the rotated cube, map the
//     moves back) and on the inverse cube (solve the inverse, invert the
//     solution, map it back): the inverse is a genuinely different search
//     and often finds the shortest solution of all.
//   * Every variant gets the same fixed node budget, so the whole run is
//     deterministic: node counts, never the clock, decide when a search
//     stops.
//
// Every candidate solution is verified against the original cube before it
// is accepted, so a mapping mistake can only cost a candidate, never a cube.

import { Cube, allRotations, invertMoves, simplify } from './cube.mjs';
import { solve } from './twophase.mjs';

/** Nodes spent on each (orientation, direction) variant. */
export const NODES_PER_VARIANT = 1000000;
/** Fallback budget when no variant found anything (should not happen). */
const FALLBACK_NODES = 10000000;

/** The six orientations used, picked deterministically from the 24 rotations. */
export function pickViews() {
  const groups = new Map();
  for (const r of allRotations()) {
    const axis = [r.faceMap[0], r.faceMap[3]].sort((a, b) => a - b).join(',');
    if (!groups.has(axis)) groups.set(axis, []);
    groups.get(axis).push(r);
  }
  const views = [];
  for (const axis of [...groups.keys()].sort()) {
    const rs = groups.get(axis);
    views.push(rs[0], rs[1]);
  }
  return views;
}

const VIEWS = pickViews();

/**
 * Solve one cube. Returns {moves} with the shortest verified solution
 * found, or {moves: []} when nothing was found (an empty answer still
 * counts as answered, worth 0 points).
 */
export function solveCube(cube) {
  let best = null;
  const consider = (moves) => {
    if (!moves || moves.length === 0) return;
    const s = simplify(moves);
    if (s.length === 0) return;
    // Verify against the original cube before trusting the mapping.
    if (!cube.clone().apply(s).isSolved()) return;
    if (!best || s.length < best.length) best = s;
  };

  for (const r of VIEWS) {
    const rotated = r.reorientCube(cube);
    if (!rotated) continue;
    const fwd = solve(rotated, { nodes: NODES_PER_VARIANT, maxLen: 22 });
    if (fwd.moves) consider(r.mapMovesBack(fwd.moves));
    const inv = solve(rotated.inverse(), { nodes: NODES_PER_VARIANT, maxLen: 22 });
    if (inv.moves) consider(r.mapMovesBack(invertMoves(inv.moves)));
  }

  if (!best) {
    // Fallback: one long search on the cube as given.
    const fb = solve(cube, { nodes: FALLBACK_NODES, maxLen: 24 });
    if (fb.moves) consider(fb.moves);
  }
  return { moves: best ?? [] };
}
