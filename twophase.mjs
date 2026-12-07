// twophase.mjs — an original implementation of Kociemba's two-phase
// algorithm for the 3x3x3 cube.
//
// Phase 1 reduces any cube to the subgroup G1 = <U,D,R2,F2,L2,B2> (all
// corners and edges oriented, the four UD-slice edges back in the slice),
// tracked by three coordinates: corner twist (3^7 = 2187), edge flip
// (2^11 = 2048) and slice-edge positions (C(12,4) = 495). Phase 2 solves
// inside G1 with the ten G1 moves, tracked by corner permutation (8!),
// the permutation of the eight U/D edges (8!) and the order of the four
// slice edges (4!). Each phase is an iterative-deepening depth-first
// search guided by pruning tables built once by breadth-first search
// from the goal over pairs of coordinates (the exact distance of the
// pair), which makes the heuristic admissible. The search counts nodes,
// never the clock, so it is deterministic for a fixed node budget.
//
// This is written from the algorithm's published description, not from
// any existing solver's source: the coordinate definitions, table sizes
// and search shape are the standard ones, the code is my own.

import { Cube, BASIC, moveName } from './cube.mjs';

export { moveName };

// ------------------------------------------------------------------ helpers

const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];
const CNK = (() => {
  const t = [];
  for (let n = 0; n <= 12; n++) {
    t[n] = [];
    for (let k = 0; k <= 12; k++) t[n][k] = k > n ? 0 : k === 0 || k === n ? 1 : t[n - 1][k - 1] + t[n - 1][k];
  }
  return t;
})();

/** Lehmer code of a permutation array (values 0..n-1). */
function permIndex(a, n) {
  let v = 0;
  for (let i = 0; i < n; i++) {
    let c = 0;
    for (let j = i + 1; j < n; j++) if (a[j] < a[i]) c++;
    v += c * FACT[n - 1 - i];
  }
  return v;
}
/** Inverse Lehmer code: writes the permutation of 0..n-1 for index v into out. */
function permFromIndex(v, n, out) {
  const elems = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
  for (let i = 0; i < n; i++) {
    const f = FACT[n - 1 - i];
    const k = (v / f) | 0;
    out[i] = elems[k];
    elems.splice(k, 1);
    v -= k * f;
  }
  return out;
}

// ------------------------------------------------------------------ coordinates

export const N_TWIST = 2187, N_FLIP = 2048, N_SLICE = 495;
export const N_CP = 40320, N_EP = 40320, N_SP = 24;

export function twistOf(co) {
  let v = 0;
  for (let i = 0; i < 7; i++) v = 3 * v + co[i];
  return v;
}
export function twistSet(co, v) {
  let s = 0;
  for (let i = 6; i >= 0; i--) { co[i] = v % 3; s += co[i]; v = (v / 3) | 0; }
  co[7] = (3 - (s % 3)) % 3;
}
export function flipOf(eo) {
  let v = 0;
  for (let i = 0; i < 11; i++) v = 2 * v + eo[i];
  return v;
}
export function flipSet(eo, v) {
  let s = 0;
  for (let i = 10; i >= 0; i--) { eo[i] = v % 2; s += eo[i]; v = (v / 2) | 0; }
  eo[11] = (2 - (s % 2)) % 2;
}
/** Combination rank of the four positions holding slice edges (values 8..11). */
export function sliceOf(ep) {
  let v = 0, k = 0;
  for (let j = 0; j < 12; j++) if (ep[j] >= 8) { v += CNK[j][k + 1]; k++; }
  return v;
}
export function sliceSet(ep, v) {
  const pos = [0, 0, 0, 0];
  for (let i = 4; i >= 1; i--) {
    let p = i - 1;
    while (CNK[p + 1][i] <= v) p++;
    pos[i - 1] = p;
    v -= CNK[p][i];
  }
  for (let j = 0; j < 12; j++) ep[j] = -1;
  for (let i = 0; i < 4; i++) ep[pos[i]] = 8 + i;
  let e = 0;
  for (let j = 0; j < 12; j++) if (ep[j] === -1) ep[j] = e++;
}
export const cpOf = (cp) => permIndex(cp, 8);
export const epOf = (ep) => permIndex(ep.slice(0, 8), 8);
export const spOf = (ep) => permIndex([ep[8] - 8, ep[9] - 8, ep[10] - 8, ep[11] - 8], 4);

// ------------------------------------------------- composed 18-move tables
// MP_* [m] is the cubie permutation of move m (face*3+power), built by
// composing the six basic quarter turns.

function composeMove(a, b) {
  // Apply a, then b: newcp[i] = a.cp[b.cp[i]], newco[i] = a.co[b.cp[i]] + b.co[i].
  const cp = new Array(8), co = new Array(8), ep = new Array(12), eo = new Array(12);
  for (let i = 0; i < 8; i++) { cp[i] = a.cp[b.cp[i]]; co[i] = (a.co[b.cp[i]] + b.co[i]) % 3; }
  for (let i = 0; i < 12; i++) { ep[i] = a.ep[b.ep[i]]; eo[i] = (a.eo[b.ep[i]] + b.eo[i]) % 2; }
  return { cp, co, ep, eo };
}
const ID_MOVE = {
  cp: [0, 1, 2, 3, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0],
  ep: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
};
export const MP = [];
for (let f = 0; f < 6; f++) {
  let cur = ID_MOVE;
  for (let p = 0; p < 3; p++) {
    cur = composeMove(cur, BASIC[f]);
    MP[f * 3 + p] = cur;
  }
}

// In-place application of a move to raw cubie arrays (scratch buffers are
// module-level; the search is single-threaded and this is never re-entrant).
const _tcp = new Array(8), _tco = new Array(8), _tep = new Array(12), _teo = new Array(12);
export function applyMoveArr(cp, co, ep, eo, m) {
  const mv = MP[m];
  for (let i = 0; i < 8; i++) { _tcp[i] = cp[mv.cp[i]]; _tco[i] = (co[mv.cp[i]] + mv.co[i]) % 3; }
  for (let i = 0; i < 12; i++) { _tep[i] = ep[mv.ep[i]]; _teo[i] = (eo[mv.ep[i]] + mv.eo[i]) % 2; }
  for (let i = 0; i < 8; i++) { cp[i] = _tcp[i]; co[i] = _tco[i]; }
  for (let i = 0; i < 12; i++) { ep[i] = _tep[i]; eo[i] = _teo[i]; }
}

// ------------------------------------------------------------------ tables

/** Phase 2's moves: U, U2, U', R2, F2, D, D2, D', L2, B2. */
export const MOVES2 = [0, 1, 2, 4, 7, 9, 10, 11, 13, 16];
const MOVES2_IDX = new Int8Array(18).fill(-1);
MOVES2.forEach((m, k) => { MOVES2_IDX[m] = k; });
const IN_MOVES2 = new Uint8Array(18);
for (const m of MOVES2) IN_MOVES2[m] = 1;

/** Moves allowed after a move of face `last` (6 = start): never the same
 *  face twice running, and opposite faces only in the order U D, R L, F B. */
function allowedNext(moves) {
  const out = [];
  for (let last = 0; last <= 6; last++) {
    out[last] = Int8Array.from(moves.filter((m) => last === 6 || (((m / 3) | 0) !== last && ((m / 3) | 0) !== last - 3)));
  }
  return out;
}
const ALL_MOVES = Array.from({ length: 18 }, (_, m) => m);
const NEXT1 = allowedNext(ALL_MOVES);
const NEXT2 = allowedNext(MOVES2);

const T = { ready: false };

function buildMoveTables() {
  // twist / flip / slice over all 18 moves.
  T.twistMove = new Int32Array(N_TWIST * 18);
  T.flipMove = new Int32Array(N_FLIP * 18);
  T.sliceMove = new Int32Array(N_SLICE * 18);
  {
    const co = new Array(8).fill(0), eo = new Array(12).fill(0), ep = new Array(12).fill(0);
    const cp = [0, 1, 2, 3, 4, 5, 6, 7];
    for (let v = 0; v < N_TWIST; v++) {
      twistSet(co, v);
      for (let m = 0; m < 18; m++) {
        const mv = MP[m];
        for (let i = 0; i < 8; i++) _tco[i] = (co[mv.cp[i]] + mv.co[i]) % 3;
        T.twistMove[v * 18 + m] = twistOf(_tco);
      }
    }
    for (let v = 0; v < N_FLIP; v++) {
      flipSet(eo, v);
      for (let m = 0; m < 18; m++) {
        const mv = MP[m];
        for (let i = 0; i < 12; i++) _teo[i] = (eo[mv.ep[i]] + mv.eo[i]) % 2;
        T.flipMove[v * 18 + m] = flipOf(_teo);
      }
    }
    for (let v = 0; v < N_SLICE; v++) {
      sliceSet(ep, v);
      for (let m = 0; m < 18; m++) {
        const mv = MP[m];
        for (let i = 0; i < 12; i++) _tep[i] = ep[mv.ep[i]];
        T.sliceMove[v * 18 + m] = sliceOf(_tep);
      }
    }
  }
  // Phase-2 coordinates over the ten G1 moves. Representative cubes are in
  // G1 (orientations zero, slice edges in the slice), so G1 moves keep the
  // coordinates well defined.
  T.cpMove = new Int32Array(N_CP * 10);
  T.epMove = new Int32Array(N_EP * 10);
  T.spMove = new Int32Array(N_SP * 10);
  {
    const cp = new Array(8), ep = new Array(12);
    const co0 = [0, 0, 0, 0, 0, 0, 0, 0], eo0 = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    for (let v = 0; v < N_CP; v++) {
      permFromIndex(v, 8, cp);
      for (let k = 0; k < 10; k++) {
        const mv = MP[MOVES2[k]];
        for (let i = 0; i < 8; i++) _tcp[i] = cp[mv.cp[i]];
        T.cpMove[v * 10 + k] = permIndex(_tcp, 8);
      }
    }
    for (let v = 0; v < N_EP; v++) {
      permFromIndex(v, 8, ep);
      ep[8] = 8; ep[9] = 9; ep[10] = 10; ep[11] = 11;
      for (let k = 0; k < 10; k++) {
        const mv = MP[MOVES2[k]];
        for (let i = 0; i < 12; i++) _tep[i] = ep[mv.ep[i]];
        T.epMove[v * 10 + k] = permIndex(_tep.slice(0, 8), 8);
      }
    }
    for (let v = 0; v < N_SP; v++) {
      for (let i = 0; i < 8; i++) ep[i] = i;
      permFromIndex(v, 4, _tep);
      for (let i = 0; i < 4; i++) ep[8 + i] = 8 + _tep[i];
      for (let k = 0; k < 10; k++) {
        const mv = MP[MOVES2[k]];
        for (let i = 0; i < 12; i++) _tep[i] = ep[mv.ep[i]];
        T.spMove[v * 10 + k] = permIndex([_tep[8] - 8, _tep[9] - 8, _tep[10] - 8, _tep[11] - 8], 4);
      }
    }
  }
}

/**
 * Breadth-first distances over a pair of coordinates: state index
 * a*nB + b, goal (goalA, goalB), transitions from tableA/tableB with the
 * given move indices (into tables of the given stride).
 */
function bfsPair(nA, nB, tableA, tableB, moveIdx, stride, goalA, goalB) {
  const size = nA * nB;
  const dist = new Uint8Array(size).fill(255);
  const queue = new Int32Array(size);
  const goal = goalA * nB + goalB;
  dist[goal] = 0;
  queue[0] = goal;
  let head = 0, tail = 1, depth = 0;
  while (head < tail) {
    depth++;
    const end = tail;
    for (; head < end; head++) {
      const s = queue[head];
      const a = (s / nB) | 0, b = s % nB;
      const baseA = a * stride, baseB = b * stride;
      for (let k = 0; k < moveIdx.length; k++) {
        const mi = moveIdx[k];
        const ns = tableA[baseA + mi] * nB + tableB[baseB + mi];
        if (dist[ns] === 255) { dist[ns] = depth; queue[tail++] = ns; }
      }
    }
  }
  return dist;
}

function buildPruningTables() {
  const all18 = Array.from({ length: 18 }, (_, m) => m);
  const ten = Array.from({ length: 10 }, (_, k) => k);
  // Goal states: twist 0, flip 0, slice 494 (slice edges in the slice);
  // phase 2: all coordinates 0.
  T.twistSlice = bfsPair(N_TWIST, N_SLICE, T.twistMove, T.sliceMove, all18, 18, 0, 494);
  T.flipSlice = bfsPair(N_FLIP, N_SLICE, T.flipMove, T.sliceMove, all18, 18, 0, 494);
  T.twistFlip = bfsPair(N_TWIST, N_FLIP, T.twistMove, T.flipMove, all18, 18, 0, 0);
  T.cpSlice = bfsPair(N_CP, N_SP, T.cpMove, T.spMove, ten, 10, 0, 0);
  T.epSlice = bfsPair(N_EP, N_SP, T.epMove, T.spMove, ten, 10, 0, 0);
}

export function initTables() {
  if (T.ready) return;
  buildMoveTables();
  buildPruningTables();
  T.ready = true;
}

/** Max distance recorded in each pruning table (sanity / dev notes). */
export function tableStats() {
  initTables();
  const mx = (a) => { let m = 0; for (let i = 0; i < a.length; i++) if (a[i] > m) m = a[i]; return m; };
  return {
    twistSlice: mx(T.twistSlice), flipSlice: mx(T.flipSlice), twistFlip: mx(T.twistFlip),
    cpSlice: mx(T.cpSlice), epSlice: mx(T.epSlice),
  };
}

// ------------------------------------------------------------------ search

/**
 * The shortest solution of `cube` found within `nodes` search nodes and
 * `maxLen` moves. Phase 1 by iterative deepening to G1, then for each
 * phase-1 endpoint phase 2 inside the moves left; the search keeps going
 * for shorter solutions until the node budget is spent. Deterministic:
 * the node budget, not the clock, decides when it stops.
 * Returns {moves: number[] | null, nodes: number spent}.
 */
export function solve(cube, { nodes = 1000000, maxLen = 22, stats = null } = {}) {
  initTables();
  const tw0 = twistOf(cube.co), fl0 = flipOf(cube.eo), sl0 = sliceOf(cube.ep);
  const h1min = Math.max(T.twistSlice[tw0 * N_SLICE + sl0], T.flipSlice[fl0 * N_SLICE + sl0], T.twistFlip[tw0 * N_FLIP + fl0]);
  let best = null, bestLen = maxLen + 1, spent = 0, stop = false;
  let n1 = 0, n2 = 0, endpoints = 0, probes = 0, bestD1 = -1, bestD2 = -1;
  const improvements = [];
  const path = new Int8Array(32);
  const origCp = cube.cp.slice(), origCo = cube.co.slice(), origEp = cube.ep.slice(), origEo = cube.eo.slice();

  const h1 = (tw, fl, sl) => Math.max(T.twistSlice[tw * N_SLICE + sl], T.flipSlice[fl * N_SLICE + sl], T.twistFlip[tw * N_FLIP + fl]);
  const h2 = (cp, ep, sp) => Math.max(T.cpSlice[cp * N_SP + sp], T.epSlice[ep * N_SP + sp]);

  function phase2(d, togo, cp, ep, sp, last) {
    n2++;
    if (++spent > nodes) { stop = true; return false; }
    if (togo === 0) return h2(cp, ep, sp) === 0;
    if (h2(cp, ep, sp) > togo) return false;
    const next = NEXT2[last];
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      path[d] = m;
      const mi = MOVES2_IDX[m];
      if (phase2(d + 1, togo - 1, T.cpMove[cp * 10 + mi], T.epMove[ep * 10 + mi], T.spMove[sp * 10 + mi], (m / 3) | 0)) return true;
      if (stop) return false;
    }
    return false;
  }

  // Shared by solve() and phase2Solve(): try phase-2 depths from d2min
  // upward while the total stays under bestLen; records the best found.
  function tryPhase2(d1, cpi, epi, spi, last) {
    const d2min = h2(cpi, epi, spi);
    for (let d2 = d2min; d1 + d2 < bestLen; d2++) {
      probes++;
      if (phase2(d1, d2, cpi, epi, spi, last)) {
        best = Array.from(path.subarray(0, d1 + d2));
        bestLen = d1 + d2;
        bestD1 = d1; bestD2 = d2;
        improvements.push([spent, bestLen]);
        return true;
      }
      if (stop) return false;
    }
    return false;
  }

  function startPhase2(d1) {
    endpoints++;
    // Replay the phase-1 path on the original cube: the endpoint's
    // phase-2 coordinates (corner perm, U/D-edge perm, slice order).
    const cp = origCp.slice(), co = origCo.slice(), ep = origEp.slice(), eo = origEo.slice();
    for (let i = 0; i < d1; i++) applyMoveArr(cp, co, ep, eo, path[i]);
    const cpi = permIndex(cp, 8);
    const epi = permIndex(ep.slice(0, 8), 8);
    const spi = permIndex([ep[8] - 8, ep[9] - 8, ep[10] - 8, ep[11] - 8], 4);
    const last = d1 === 0 ? 6 : (path[d1 - 1] / 3) | 0;
    tryPhase2(d1, cpi, epi, spi, last);
  }

  function phase1(d, togo, tw, fl, sl, last) {
    n1++;
    if (++spent > nodes) { stop = true; return; }
    if (togo === 0) {
      if (h1(tw, fl, sl) === 0 && (d === 0 || !IN_MOVES2[path[d - 1]])) startPhase2(d);
      return;
    }
    if (h1(tw, fl, sl) > togo) return;
    const next = NEXT1[last];
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      path[d] = m;
      phase1(d + 1, togo - 1, T.twistMove[tw * 18 + m], T.flipMove[fl * 18 + m], T.sliceMove[sl * 18 + m], (m / 3) | 0);
      if (stop) return;
    }
  }

  for (let d1 = h1min; d1 < bestLen && !stop; d1++) phase1(0, d1, tw0, fl0, sl0, 6);
  if (stats) {
    stats.phase1Nodes = n1; stats.phase2Nodes = n2; stats.endpoints = endpoints;
    stats.probes = probes; stats.bestD1 = bestD1; stats.bestD2 = bestD2; stats.h1min = h1min;
    stats.improvements = improvements;
  }
  return { moves: best, nodes: spent };
}

/**
 * The shortest phase-2 solution (G1 moves only) for a G1 state given by its
 * phase-2 coordinates (cp, ep, sp) and the face of the last phase-1 move
 * (6 = none), within `maxLen` moves and `nodes` search nodes.
 * Returns {moves: number[] | null, nodes}.
 */
export function phase2Solve(cp0, ep0, sp0, lastFace = 6, maxLen = 14, nodes = 1000000) {
  initTables();
  const h2 = (cp, ep, sp) => Math.max(T.cpSlice[cp * N_SP + sp], T.epSlice[ep * N_SP + sp]);
  let spent = 0, stop = false;
  const path = new Int8Array(32);
  function rec(d, togo, cp, ep, sp, last) {
    if (++spent > nodes) { stop = true; return false; }
    if (togo === 0) return h2(cp, ep, sp) === 0;
    if (h2(cp, ep, sp) > togo) return false;
    const next = NEXT2[last];
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      path[d] = m;
      const mi = MOVES2_IDX[m];
      if (rec(d + 1, togo - 1, T.cpMove[cp * 10 + mi], T.epMove[ep * 10 + mi], T.spMove[sp * 10 + mi], (m / 3) | 0)) return true;
      if (stop) return false;
    }
    return false;
  }
  const dmin = h2(cp0, ep0, sp0);
  for (let d2 = dmin; d2 <= maxLen && !stop; d2++) {
    if (rec(0, d2, cp0, ep0, sp0, lastFace)) return { moves: Array.from(path.subarray(0, d2)), nodes: spent };
  }
  return { moves: null, nodes: spent };
}

/**
 * Enumerate phase-1 endpoints of exactly depth d1 (up to nodeCap nodes):
 * every path of length d1 from the cube that lands in G1 (last move not a
 * G1 move, to avoid duplicate splits). For each endpoint the phase-2
 * coordinates and their lower bound h2 are computed by replaying the path.
 * Returns { endpoints: [{path, cp, ep, sp, h2}], nodes }.
 * Used to study the endpoint distribution and to collect candidates before
 * spending phase-2 probes on the most promising ones.
 */
export function phase1Endpoints(cube, d1, nodeCap = Infinity) {
  initTables();
  const tw0 = twistOf(cube.co), fl0 = flipOf(cube.eo), sl0 = sliceOf(cube.ep);
  const h1 = (tw, fl, sl) => Math.max(T.twistSlice[tw * N_SLICE + sl], T.flipSlice[fl * N_SLICE + sl], T.twistFlip[tw * N_FLIP + fl]);
  const h2 = (cp, ep, sp) => Math.max(T.cpSlice[cp * N_SP + sp], T.epSlice[ep * N_SP + sp]);
  const out = [];
  let spent = 0, stop = false;
  const path = new Int8Array(32);
  const origCp = cube.cp.slice(), origCo = cube.co.slice(), origEp = cube.ep.slice(), origEo = cube.eo.slice();

  function endpoint(d) {
    const cp = origCp.slice(), co = origCo.slice(), ep = origEp.slice(), eo = origEo.slice();
    for (let i = 0; i < d; i++) applyMoveArr(cp, co, ep, eo, path[i]);
    const cpi = permIndex(cp, 8);
    const epi = permIndex(ep.slice(0, 8), 8);
    const spi = permIndex([ep[8] - 8, ep[9] - 8, ep[10] - 8, ep[11] - 8], 4);
    out.push({ path: Array.from(path.subarray(0, d)), cp: cpi, ep: epi, sp: spi, h2: h2(cpi, epi, spi) });
  }

  function rec(d, togo, tw, fl, sl, last) {
    if (++spent > nodeCap) { stop = true; return; }
    if (togo === 0) {
      if (h1(tw, fl, sl) === 0 && (d === 0 || !IN_MOVES2[path[d - 1]])) endpoint(d);
      return;
    }
    if (h1(tw, fl, sl) > togo) return;
    const next = NEXT1[last];
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      path[d] = m;
      rec(d + 1, togo - 1, T.twistMove[tw * 18 + m], T.flipMove[fl * 18 + m], T.sliceMove[sl * 18 + m], (m / 3) | 0);
      if (stop) return;
    }
  }
  rec(0, d1, tw0, fl0, sl0, 6);
  return { endpoints: out, nodes: spent };
}
