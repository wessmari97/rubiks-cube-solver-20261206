// strategy.mjs — how this entry spends its node budget on one cube.
//
// Stage 1 (the guarantee): the two-phase solver (twophase.mjs) run on
// several orientations of the cube, forwards and on the inverse — a
// single view finds ~20-move solutions; the spread across views is wide,
// so the entry tries 6 orientations (the 24 rotations grouped by U/D
// axis, two taken from each group) x {cube, inverse} = 12 searches of
// 1,000,000 nodes each and keeps the shortest verified solution.
//
// Stage 2 (the finisher): with a guaranteed solution in hand, the views
// are searched again with maxLen set one below the incumbent — a
// targeted search that only accepts strictly shorter solutions. Only
// the forward searches are repeated (measured: the inverse searches'
// diversity is already spent in stage 1, while every stage-2 gain in
// testing came from a forward view). The node allowance per cube grows
// with the incumbent's length, since the score curve
// (200 + 800*(par/moves)^2) pays most for moves saved near par — a
// 20-move cube has several times the headroom of a 17-move one.
//
// Every budget is a node count, never the clock, so runs are
// deterministic; every candidate is verified against the original cube
// before it is accepted.

import { Cube, allRotations, invertMoves, simplify } from './cube.mjs';
import { solve } from './twophase.mjs';

/** Nodes spent on each (orientation, direction) variant in stage 1. */
export const NODES_PER_VARIANT = 1000000;
/** Fallback budget when no variant found anything (should not happen). */
const FALLBACK_NODES = 10000000;
/** Stage-2 node allowance by incumbent length (0 = no finishing). */
const FINISH_ALLOWANCE = { 16: 3000000, 17: 9000000, 18: 12000000, 19: 15000000, 20: 15000000 };
/** Nodes per stage-2 variant search. */
const FINISH_PER_VARIANT = 3000000;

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
    return { moves: best ?? [] };
  }

  // Stage 2: targeted finishing. Only strictly shorter solutions count;
  // the allowance is spent view by view until it runs out.
  let allowance = FINISH_ALLOWANCE[Math.min(20, best.length)] ?? 0;
  if (best.length > 20) allowance = FINISH_ALLOWANCE[20];
  for (const r of VIEWS) {
    if (allowance <= 0) break;
    const rotated = r.reorientCube(cube);
    if (!rotated) continue;
    const budget = Math.min(FINISH_PER_VARIANT, allowance);
    const res = solve(rotated, { nodes: budget, maxLen: best.length - 1 });
    allowance -= res.nodes;
    if (res.moves) consider(r.mapMovesBack(res.moves));
  }
  return { moves: best ?? [] };
}
