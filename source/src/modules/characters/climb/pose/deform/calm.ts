import type { Vector3 } from 'three/webgpu';
import type { DetailRig, Part } from '../../../detail/bind.ts';
import { HARD } from '../../../detail/surfaces.ts';
import { CHEST, NB, clav, fore, thigh, upper, type Rig } from '../../../rig.ts';
import { ATTR, REGIONS, UNEVEN } from '../folds/layout.ts';
import { ATTR as CLOTH_ATTR, LIMB } from '../runtime/garment.ts';
import { RANGE } from '../slots.ts';

const sm = (x: number, a: number, b: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export const FOLDS = [[0.6, 0.6], [0.55, 0.55], [0.7, 0.6], [0.5, 0.4], [0.45, 0.35], [0.6, 0.6]];
export const ARM_MOST = 0.008;
export const HEM_SHAPE = 0.5;
export const CLOTH_CALM = { move: 0.6, out: 0.4, slide: 0.4, fold: 0.7, open: 0.5, wind: 0.3 };
export const SWAY_KEPT = 0.5, DRAG_KEPT = 0.25;

export function calmSway(D: DetailRig) {
  for (const c of D.chains) if (c.on <= CHEST) { c.most *= SWAY_KEPT; c.inward *= SWAY_KEPT; c.drag = DRAG_KEPT; }
}

export function unevenFolds(parts: Part[]) {
  for (const p of parts) {
    const A = p.g.attributes[ATTR]?.array as Float32Array | undefined;
    if (A && p.kind === 'body') for (let i = 0; i < A.length; i += 4) A[i] += UNEVEN;
  }
}

export function calmFolds(t: Float32Array, at: number) {
  for (let r = 0; r < REGIONS; r++) {
    const i = at + (NB + RANGE.folds[0] + (r >> 1)) * 8 + (r & 1) * 4;
    t[i] *= FOLDS[r >> 1][0]; t[i + 1] *= FOLDS[r >> 1][1];
  }
}

export function calmShape(rig: Rig, p: Part, i: number, side: number, swing: boolean, v: Vector3) {
  let arm = 0;
  for (let c = i * 4; c < i * 4 + 4; c++) { const b = p.B[c]; if ((b >= upper(0) && b < clav(1)) || (b >= upper(1) && b < thigh(0))) arm += p.W[c]; }
  const U = rig.rest[upper(side)], E = rig.rest[fore(side)], x = p.P[i * 3] - U.x, y = p.P[i * 3 + 1], z = p.P[i * 3 + 2] - U.z;
  const r = Math.hypot(x, z) || 1, ox = x / r, oz = z / r, out = Math.max(0, v.x * ox + v.z * oz);
  const k = out * sm(y, E.y - 0.02, E.y + 0.08) * sm(arm, 0.2, 0.6);
  v.x -= ox * k; v.z -= oz * k;
  v.multiplyScalar((swing ? 0.5 : 0.6) * (0.4 + 0.6 * sm(arm, 0.1, 0.4)));
  const l = v.length();
  if (l > 1e-9) v.multiplyScalar((ARM_MOST * Math.tanh(l / ARM_MOST)) / l);
  return v;
}

function unlike(p: Part, i: number, j: number) {
  let same = 0;
  for (let a = i * 4; a < i * 4 + 4; a++) for (let b = j * 4; b < j * 4 + 4; b++) if (p.B[a] === p.B[b]) same += Math.min(p.W[a], p.W[b]);
  return 2 - 2 * same;
}

let recording: WeakMap<Part, number[]>[] = [];
export const recordTrims = (to: WeakMap<Part, number[]> | null) => { if (!to) recording = []; else if (!recording.includes(to)) recording.push(to); };
export function seatTrims(parts: Part[], also: string[] = []) {
  for (const p of parts) {
    if (p.kind !== 'body') continue;
    const C = p.g.attributes[CLOTH_ATTR]?.array as Float32Array | undefined;
    const all = [CLOTH_ATTR, ...also].map((k) => p.g.attributes[k]?.array as Float32Array | undefined).filter((A) => !!A);
    const S = p.g.attributes.aSurf, kind = (i: number) => (S && S.count === p.n ? Math.round(S.getX(i)) : p.S[i]);
    const P = p.P, trims: number[] = [];
    let y0 = 9, y1 = -9;
    for (let i = 0; i < p.n; i++) if (kind(i) === HARD) { trims.push(i); y0 = Math.min(y0, P[i * 3 + 1]); y1 = Math.max(y1, P[i * 3 + 1]); }
    if (!trims.length || !all.length) continue;
    const key = (x: number, y: number, z: number) => ((x + 1024) * 2048 + y + 512) * 2048 + z + 1024;
    const gridOf = (list: Iterable<number>, cell: number) => {
      const G = new Map<number, number[]>();
      for (const i of list) {
        const k = key(Math.floor(P[i * 3] / cell), Math.floor(P[i * 3 + 1] / cell), Math.floor(P[i * 3 + 2] / cell)), l = G.get(k);
        if (l) l.push(i); else G.set(k, [i]);
      }
      return G;
    };
    const around = (G: Map<number, number[]>, cell: number, x: number, y: number, z: number, f: (j: number) => void) => {
      const cx = Math.floor(x / cell), cy = Math.floor(y / cell), cz = Math.floor(z / cell);
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) for (const j of G.get(key(cx + a, cy + b, cz + c)) ?? []) f(j);
    };
    const reach = 0.025, link = 0.008, cloth: number[] = [];
    for (let i = 0; i < p.n; i++) {
      const y = P[i * 3 + 1], k = kind(i);
      if (k !== HARD && k <= 6 && y > y0 - reach && y < y1 + reach) cloth.push(i);
    }
    const under = gridOf(cloth, reach), near = gridOf(trims, link), done = new Set<number>();
    for (const first of trims) {
      if (done.has(first)) continue;
      const piece = [first];
      done.add(first);
      for (let q = 0; q < piece.length; q++) {
        const i = piece[q] * 3;
        around(near, link, P[i], P[i + 1], P[i + 2], (j) => {
          if (!done.has(j) && Math.hypot(P[j * 3] - P[i], P[j * 3 + 1] - P[i + 1], P[j * 3 + 2] - P[i + 2]) < link) { done.add(j); piece.push(j); }
        });
      }
      let x = 0, y = 0, z = 0;
      for (const i of piece) { x += P[i * 3] / piece.length; y += P[i * 3 + 1] / piece.length; z += P[i * 3 + 2] / piece.length; }
      if (piece.some((i) => Math.hypot(P[i * 3] - x, P[i * 3 + 1] - y, P[i * 3 + 2] - z) > 0.03)) continue;
      let best = -1, least = Infinity;
      around(under, reach, x, y, z, (j) => {
        const d = Math.hypot(P[j * 3] - x, P[j * 3 + 1] - y, P[j * 3 + 2] - z), u = unlike(p, first, j);
        if (d < reach && u < 0.6 && d + u * 0.05 < least) { least = d + u * 0.05; best = j; }
      });
      if (best < 0) continue;
      for (const r of recording) { let l = r.get(p); if (!l) r.set(p, (l = [])); for (const i of piece) l.push(i, best); }
      for (const A of all) {
        if (A === C && (!(C[first * 4 + 2] > 0) || C[first * 4 + 3] > LIMB - 4 || C[best * 4 + 3] > LIMB - 4)) continue;
        for (const i of piece) A.copyWithin(i * 4, best * 4, best * 4 + 4);
      }
    }
  }
}
