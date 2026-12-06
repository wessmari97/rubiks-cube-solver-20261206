// cube.mjs — a small, original cubie model of the 3x3x3 cube.
//
// Faces are numbered U=0, R=1, F=2, D=3, L=4, B=5. A move is numbered
// face*3 + power, power 0 = quarter turn clockwise (seen from outside that
// face), 1 = half turn, 2 = counter-clockwise quarter turn: the half-turn
// metric, each move counting one.
//
// A cube state is four arrays: cp/co (8 corners) and ep/eo (12 edges).
// Corner positions: URF=0, UFL=1, ULB=2, UBR=3, DFR=4, DLF=5, DBL=6, DRB=7.
// Edge positions:   UR=0, UF=1, UL=2, UB=3, DR=4, DF=5, DL=6, DB=7,
//                   FR=8, FL=9, BL=10, BR=11.
// Applying a move m to a state means newcp[i] = cp[m.cp[i]] and
// newco[i] = (co[m.cp[i]] + m.co[i]) mod 3 (and the same shape for edges).
// The facelet string is Kociemba order: faces U,R,F,D,L,B, nine facelets
// each, row by row as seen from outside the face.

export const FACES = 'URFDLB';
export const moveName = (m) => FACES[(m / 3) | 0] + ['', '2', "'"][m % 3];
export const moveFace = (m) => (m / 3) | 0;
export const movePower = (m) => m % 3;
/** The inverse of a move: quarter turns swap direction, half turns stay. */
export const moveInverse = (m) => (m / 3 | 0) * 3 + (2 - (m % 3));

/** The six clockwise quarter turns as cubie permutations + orientation deltas. */
export const BASIC = [
  // U
  { cp: [3, 0, 1, 2, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0],
    ep: [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  // R
  { cp: [4, 1, 2, 0, 7, 5, 6, 3], co: [2, 0, 0, 1, 1, 0, 0, 2],
    ep: [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  // F
  { cp: [1, 5, 2, 3, 0, 4, 6, 7], co: [1, 2, 0, 0, 2, 1, 0, 0],
    ep: [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0] },
  // D
  { cp: [0, 1, 2, 3, 5, 6, 7, 4], co: [0, 0, 0, 0, 0, 0, 0, 0],
    ep: [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  // L
  { cp: [0, 2, 6, 3, 4, 1, 5, 7], co: [0, 1, 2, 0, 0, 2, 1, 0],
    ep: [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  // B
  { cp: [0, 1, 3, 7, 4, 5, 2, 6], co: [0, 0, 1, 2, 0, 0, 2, 1],
    ep: [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7], eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1] },
];

// Facelet indices of each corner position, in the order [U/D facelet, ...]
// (so index 0 of each row is the facelet on the U or D face).
const CORNER_FACELET = [
  [8, 9, 20], [6, 18, 38], [0, 36, 47], [2, 45, 11],
  [29, 26, 15], [27, 44, 24], [33, 53, 42], [35, 17, 51],
];
// Facelet indices of each edge position, [U/D-or-first facelet, second].
const EDGE_FACELET = [
  [5, 10], [7, 19], [3, 37], [1, 46],
  [32, 16], [28, 25], [30, 43], [34, 52],
  [23, 12], [21, 41], [50, 39], [48, 14],
];
const CORNER_COLOR = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_COLOR = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

export class Cube {
  constructor(o) {
    this.cp = o ? o.cp.slice() : [0, 1, 2, 3, 4, 5, 6, 7];
    this.co = o ? o.co.slice() : [0, 0, 0, 0, 0, 0, 0, 0];
    this.ep = o ? o.ep.slice() : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
    this.eo = o ? o.eo.slice() : [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  }
  clone() { return new Cube(this); }

  /** Multiply this cube by a basic quarter turn (in place, returns this). */
  quarter(face) {
    const m = BASIC[face];
    const cp = new Array(8), co = new Array(8), ep = new Array(12), eo = new Array(12);
    for (let i = 0; i < 8; i++) { cp[i] = this.cp[m.cp[i]]; co[i] = (this.co[m.cp[i]] + m.co[i]) % 3; }
    for (let i = 0; i < 12; i++) { ep[i] = this.ep[m.ep[i]]; eo[i] = (this.eo[m.ep[i]] + m.eo[i]) % 2; }
    this.cp = cp; this.co = co; this.ep = ep; this.eo = eo;
    return this;
  }
  /** Apply move number m (face*3+power) in place. */
  turn(m) {
    const f = (m / 3) | 0;
    for (let k = 0; k <= m % 3; k++) this.quarter(f);
    return this;
  }
  apply(moves) { for (const m of moves) this.turn(m); return this; }

  isSolved() {
    for (let i = 0; i < 8; i++) if (this.cp[i] !== i || this.co[i] !== 0) return false;
    for (let i = 0; i < 12; i++) if (this.ep[i] !== i || this.eo[i] !== 0) return false;
    return true;
  }

  /** The group inverse of this state (as a fresh cube). */
  inverse() {
    const c = new Cube();
    for (let i = 0; i < 8; i++) { c.cp[this.cp[i]] = i; c.co[this.cp[i]] = (3 - this.co[i]) % 3; }
    for (let i = 0; i < 12; i++) { c.ep[this.ep[i]] = i; c.eo[this.ep[i]] = this.eo[i]; }
    return c;
  }

  toFacelets() {
    const out = new Array(54);
    for (let i = 0; i < 6; i++) out[9 * i + 4] = FACES[i];
    for (let i = 0; i < 8; i++)
      for (let n = 0; n < 3; n++)
        out[CORNER_FACELET[i][(n + this.co[i]) % 3]] = CORNER_COLOR[this.cp[i]][n];
    for (let i = 0; i < 12; i++)
      for (let n = 0; n < 2; n++)
        out[EDGE_FACELET[i][(n + this.eo[i]) % 2]] = EDGE_COLOR[this.ep[i]][n];
    return out.join('');
  }

  static fromFacelets(s) {
    if (typeof s !== 'string' || !/^[URFDLB]{54}$/.test(s)) return null;
    for (let i = 0; i < 6; i++) if (s[9 * i + 4] !== FACES[i]) return null;
    const c = new Cube();
    const seenC = new Set();
    for (let i = 0; i < 8; i++) {
      let ori = 0;
      while (ori < 3 && s[CORNER_FACELET[i][ori]] !== 'U' && s[CORNER_FACELET[i][ori]] !== 'D') ori++;
      if (ori === 3) return null;
      const col1 = s[CORNER_FACELET[i][(ori + 1) % 3]];
      const col2 = s[CORNER_FACELET[i][(ori + 2) % 3]];
      const j = CORNER_COLOR.findIndex((cc) => cc[0] === s[CORNER_FACELET[i][ori]] && cc[1] === col1 && cc[2] === col2);
      if (j < 0 || seenC.has(j)) return null;
      seenC.add(j);
      c.cp[i] = j;
      c.co[i] = ori;
    }
    const seenE = new Set();
    for (let i = 0; i < 12; i++) {
      const a = s[EDGE_FACELET[i][0]];
      const b = s[EDGE_FACELET[i][1]];
      let j = EDGE_COLOR.findIndex((ec) => ec[0] === a && ec[1] === b);
      let o = 0;
      if (j < 0) {
        j = EDGE_COLOR.findIndex((ec) => ec[0] === b && ec[1] === a);
        o = 1;
      }
      if (j < 0 || seenE.has(j)) return null;
      seenE.add(j);
      c.ep[i] = j;
      c.eo[i] = o;
    }
    if (c.toFacelets() !== s) return null;
    return c;
  }
}

/** Parse "U R2 F'" style text into move numbers, or null on a bad token. */
export function parseMoves(text) {
  const out = [];
  for (const tok of text.split(/\s+/)) {
    if (tok === '') continue;
    const m = /^([URFDLB])([2']?)$/.exec(tok);
    if (m === null) return null;
    out.push(FACES.indexOf(m[1]) * 3 + (m[2] === '' ? 0 : m[2] === '2' ? 1 : 2));
  }
  return out;
}

/** Merge consecutive same-face moves (U U -> U2, U U' -> gone); returns a new array. */
export function simplify(moves) {
  const stack = [];
  for (const m of moves) {
    const top = stack.length ? stack[stack.length - 1] : -1;
    if (top >= 0 && (top / 3 | 0) === (m / 3 | 0)) {
      const sum = (top % 3) + (m % 3) + 2; // quarters: p0 -> 1, p1 -> 2, p2 -> 3
      stack.pop();
      if (sum % 4 !== 0) stack.push(((m / 3) | 0) * 3 + (sum % 4) - 1);
    } else {
      stack.push(m);
    }
  }
  return stack;
}

/** Invert a move sequence: reverse order, invert each move. */
export function invertMoves(moves) {
  const out = new Array(moves.length);
  for (let i = 0; i < moves.length; i++) out[i] = moveInverse(moves[moves.length - 1 - i]);
  return out;
}

// ---------------------------------------------------------------------------
// Whole-cube rotations, built from 3D geometry so the solver can try other
// axes (which face pair is U/D) and other orientations of the same axis.
//
// Each facelet slot (face f, sticker s) has a 3D position and outward normal:
//   x: R=+1, y: U=+1, z: F=+1. Rows run top-to-bottom as the face is seen
//   from outside with U up (F at the bottom of U's picture, F at the top
//   of D's). Verified against the corner/edge facelet tables above.

const FACELET_POS = new Int8Array(54 * 3);
const FACELET_NRM = new Int8Array(54 * 3);
{
  const posOf = (f, r, c) => {
    switch (f) {
      case 0: return [c - 1, 1, r - 1];       // U
      case 1: return [1, 1 - r, 1 - c];       // R
      case 2: return [c - 1, 1 - r, 1];       // F
      case 3: return [c - 1, -1, 1 - r];      // D
      case 4: return [-1, 1 - r, c - 1];      // L
      default: return [1 - c, 1 - r, -1];     // B
    }
  };
  const NRM = [[0, 1, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0], [-1, 0, 0], [0, 0, -1]];
  for (let f = 0; f < 6; f++) {
    for (let s = 0; s < 9; s++) {
      const p = posOf(f, (s / 3) | 0, s % 3);
      const n = NRM[f];
      for (let k = 0; k < 3; k++) {
        FACELET_POS[(f * 9 + s) * 3 + k] = p[k];
        FACELET_NRM[(f * 9 + s) * 3 + k] = n[k];
      }
    }
  }
}

const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross3 = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

/**
 * A rotation as a 3x3 matrix (rows rx, ry, rz): a point p maps to
 * (dot(rx,p), dot(ry,p), dot(rz,p)). `rows` is a flat 9-number array.
 * faceMap[g] = the original face that ends up at position g after the
 * rotation (so a move of face g in the rotated frame is a move of face
 * faceMap[g] in the original frame, same power).
 */
export class Rotation {
  constructor(rows) {
    this.rows = rows; // [rx0,rx1,rx2, ry0,ry1,ry2, rz0,rz1,rz2]
    // Inverse = transpose (rotations are orthogonal).
    this.inv = [rows[0], rows[3], rows[6], rows[1], rows[4], rows[7], rows[2], rows[5], rows[8]];
    // Face permutation: face f has normal n_f; after rotation it sits at
    // the face whose normal is R(n_f). faceMap[g] = f with R(n_f) = n_g.
    const NRM = [[0, 1, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0], [-1, 0, 0], [0, 0, -1]];
    const rot = (v) => [dot3([rows[0], rows[1], rows[2]], v), dot3([rows[3], rows[4], rows[5]], v), dot3([rows[6], rows[7], rows[8]], v)];
    this.faceMap = new Array(6).fill(-1);
    for (let f = 0; f < 6; f++) {
      const rn = rot(NRM[f]);
      const g = NRM.findIndex((n) => n[0] === rn[0] && n[1] === rn[1] && n[2] === rn[2]);
      this.faceMap[g] = f;
    }
    // Facelet permutation: rotated string s' has s'[dst] = s[src].
    this.srcOf = new Int16Array(54);
    const keyOf = (p, n) => p[0] + ',' + p[1] + ',' + p[2] + '|' + n[0] + ',' + n[1] + ',' + n[2];
    const slotByKey = new Map();
    for (let i = 0; i < 54; i++) {
      const p = [FACELET_POS[i * 3], FACELET_POS[i * 3 + 1], FACELET_POS[i * 3 + 2]];
      const n = [FACELET_NRM[i * 3], FACELET_NRM[i * 3 + 1], FACELET_NRM[i * 3 + 2]];
      slotByKey.set(keyOf(p, n), i);
    }
    const rotInv = (v) => [dot3([this.inv[0], this.inv[1], this.inv[2]], v), dot3([this.inv[3], this.inv[4], this.inv[5]], v), dot3([this.inv[6], this.inv[7], this.inv[8]], v)];
    for (let i = 0; i < 54; i++) {
      const p = [FACELET_POS[i * 3], FACELET_POS[i * 3 + 1], FACELET_POS[i * 3 + 2]];
      const n = [FACELET_NRM[i * 3], FACELET_NRM[i * 3 + 1], FACELET_NRM[i * 3 + 2]];
      this.srcOf[i] = slotByKey.get(keyOf(rotInv(p), rotInv(n)));
    }
  }
  /** The rotated facelet string of s. */
  rotateFacelets(s) {
    const out = new Array(54);
    for (let i = 0; i < 54; i++) out[i] = s[this.srcOf[i]];
    return out.join('');
  }
  /** Map a move found in the rotated frame back to the original frame. */
  mapMoveBack(m) {
    return this.faceMap[(m / 3) | 0] * 3 + (m % 3);
  }
  mapMovesBack(moves) {
    return moves.map((m) => this.mapMoveBack(m));
  }
  /**
   * The cube as seen from the rotated orientation, in the standard facelet
   * convention (centres back on their own faces). Rotating moves the
   * centres too, so the raw rotated string is first relabelled: a colour
   * naming original face c becomes the position g that face now sits at
   * (g = faceMap^-1(c)).
   */
  reorientCube(cube) {
    const invFace = new Array(6);
    for (let g = 0; g < 6; g++) invFace[this.faceMap[g]] = g;
    const relabelled = this.rotateFacelets(cube.toFacelets())
      .split('')
      .map((ch) => FACES[invFace[FACES.indexOf(ch)]])
      .join('');
    return Cube.fromFacelets(relabelled);
  }
}

/** All 24 rotations of the cube, generated from axis images (det +1). */
export function allRotations() {
  const AXES = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  const out = [];
  const seen = new Set();
  for (const ix of AXES) {
    for (const iy of AXES) {
      if (dot3(ix, iy) !== 0) continue;
      const iz = cross3(ix, iy);
      // Matrix with columns ix, iy, iz: rows are (ix[0],iy[0],iz[0]), ...
      const rows = [ix[0], iy[0], iz[0], ix[1], iy[1], iz[1], ix[2], iy[2], iz[2]];
      const key = rows.join(',');
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(new Rotation(rows));
    }
  }
  return out;
}
