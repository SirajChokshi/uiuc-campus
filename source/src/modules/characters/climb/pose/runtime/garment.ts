import { BufferAttribute, Vector3 } from 'three/webgpu';
import type { Part } from '../../../detail/bind.ts';
import { HARD, triangles } from '../../../detail/surfaces.ts';
import { CHEST, HIPS, NB, NECK, foot, fore, hand, shin, thigh, upper, type Rig } from '../../../rig.ts';
import { RANGE } from '../slots.ts';
import type { Swing as FreeSwing } from './free-swing.ts';
import type { Hang } from './hang.ts';

export const FIRST_SLOT = RANGE.runtime[0];
export const COLS = 8, ROWS = 4, NODES = COLS * ROWS;
export const nodeAt = (c: number, r: number) => r * COLS + c;
export const ATTR = 'aCloth';
export const LIMB = 10;
export const limbBone = (l: number) => (l < 2 ? fore(l) : shin(l - 2));
export const limbEnd = (l: number) => (l < 2 ? hand(l) : foot(l - 2));

export interface Skin { b: number[]; w: number[] }
export interface Node {
  at: Vector3;
  out: Vector3;
  skin: Skin;
  room: number;
  near: [number, number];
}
export interface Garment {
  nodes: Node[];
  pins: Node[];
  open: boolean;
  fused: boolean;
  marked?: boolean;
  hang?: Hang;
  swing?: FreeSwing;
  hem: number;
  thighR: number;
  centre: Vector3;
  count: number;
  limbs: boolean[];
  calm?: { move: number; out: number; slide: number; fold: number; open: number; wind: number };
}

const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
const sm = (x: number, a: number, b: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const cloth = (s: number) => s <= 4 || s === 6;
const soft = (s: number) => cloth(s) && s !== 3;
const isArm = (b: number) => (b >= upper(0) && b <= upper(0) + 3) || (b >= upper(1) && b <= upper(1) + 3);

interface Island { part: Part; K: Uint8Array; v: number[]; lo: Vector3; hi: Vector3; cloth: number; hard: number; arm: number; leg: number; torso: number }

function armOf(p: Part, i: number) { let a = 0; for (let c = i * 4; c < i * 4 + 4; c++) if (isArm(p.B[c])) a += p.W[c]; return a; }
function legOf(p: Part, i: number) { let a = 0; for (let c = i * 4; c < i * 4 + 4; c++) if (p.B[c] >= thigh(0)) a += p.W[c]; return a; }

function kindsOf(p: Part) {
  const A = p.g.attributes.aSurf, K = new Uint8Array(p.n);
  if (A && A.count === p.n) for (let i = 0; i < p.n; i++) K[i] = Math.round(A.getX(i));
  else K.fill(7);
  return K;
}

function islandsOf(p: Part): Island[] {
  const n = p.n, up = new Int32Array(n), P = p.P, K = kindsOf(p);
  for (let i = 0; i < n; i++) up[i] = i;
  const find = (i: number) => { while (up[i] !== i) { up[i] = up[up[i]]; i = up[i]; } return i; };
  const seen = new Map<number, number>();
  for (let i = 0; i < n; i++) {
    const k = ((Math.round(P[i * 3] * 1000) + 2048) * 4096 + Math.round(P[i * 3 + 1] * 1000) + 1024) * 4096 + Math.round(P[i * 3 + 2] * 1000) + 2048;
    const o = seen.get(k);
    if (o === undefined) seen.set(k, i); else up[find(i)] = find(o);
  }
  const I = triangles(p.g);
  for (let t = 0; t + 2 < I.length; t += 3) { const a = find(I[t]); up[find(I[t + 1])] = a; up[find(I[t + 2])] = a; }
  const by = new Map<number, Island>();
  for (let i = 0; i < n; i++) {
    const r = find(i);
    let s = by.get(r);
    if (!s) by.set(r, (s = { part: p, K, v: [], lo: new Vector3(9, 9, 9), hi: new Vector3(-9, -9, -9), cloth: 0, hard: 0, arm: 0, leg: 0, torso: 0 }));
    s.v.push(i);
    const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
    s.lo.x = Math.min(s.lo.x, x); s.lo.y = Math.min(s.lo.y, y); s.lo.z = Math.min(s.lo.z, z);
    s.hi.x = Math.max(s.hi.x, x); s.hi.y = Math.max(s.hi.y, y); s.hi.z = Math.max(s.hi.z, z);
    const k = K[i];
    if (cloth(k)) s.cloth++; else if (k === HARD) s.hard++;
    const a = armOf(p, i);
    s.arm += a; s.leg += legOf(p, i);
    if (a < 0.3) s.torso++;
  }
  return [...by.values()];
}

const angleOf = (x: number, z: number, c: Vector3) => Math.atan2(x - c.x, -(z - c.z));
const wrap = (a: number) => (a > Math.PI ? a - 2 * Math.PI : a < -Math.PI ? a + 2 * Math.PI : a);

function skinOf(acc: Float64Array): Skin {
  const list = Array.from(acc, (w, b) => [w, b]).filter((e) => e[0] > 0).sort((a, b) => b[0] - a[0]).slice(0, 4);
  const sum = list.reduce((s, e) => s + e[0], 0);
  return sum > 0 ? { b: list.map((e) => e[1]), w: list.map((e) => e[0] / sum) } : { b: [HIPS], w: [1] };
}

export type Marks = Map<Part, Float32Array>;

export function findGarment(rig: Rig, parts: Part[], marks?: Marks, own?: Part, within?: Float32Array): Garment | null {
  const R = rig.rest, hip = R[thigh(0)].y, knee = R[shin(0)].y, chest = R[CHEST].y, neck = R[NECK].y;
  const body = parts.filter((p) => p.kind === 'body');
  const all: Island[] = [];
  for (const p of body) for (const s of islandsOf(p)) all.push(s);
  const edge = edgesOf(all);

  const centre = new Vector3(0, 0, R[HIPS].z * 0.5);
  let best: Island | null = null, bestR = 0, bestHem = 0;
  for (const s of all) {
    const n = s.v.length;
    if (own) {
      if (s.part !== own || (best && n <= best.v.length) || (within && within[s.v[0]] < 0.75)) continue;
      const ys = s.v.filter((i) => armOf(own, i) < 0.3).map((i) => own.P[i * 3 + 1]).sort((a, b) => a - b);
      if (ys.length > 30) { best = s; bestHem = ys[Math.floor(ys.length * 0.02)]; }
      continue;
    }
    if (s.cloth < n * 0.8 || s.torso < 60) continue;
    if (s.hi.y < chest + 0.12 || s.lo.y > chest + 0.02 || s.lo.y < knee + 0.05) continue;
    if (s.lo.x > -0.06 || s.hi.x < 0.06) continue;
    if (s.leg / n > 0.45) continue;
    const P = s.part.P, ys: number[] = [];
    let r = 0, m = 0;
    for (const i of s.v) {
      if (armOf(s.part, i) > 0.3) continue;
      const y = P[i * 3 + 1];
      ys.push(y);
      if (y > hip && y < chest + 0.1) { r += Math.hypot(P[i * 3] - centre.x, P[i * 3 + 2] - centre.z); m++; }
    }
    if (m < 30) continue;
    ys.sort((a, b) => a - b);
    const hem = ys[Math.floor(ys.length * 0.01)];
    if (hem > chest) continue;
    r /= m;
    if (r > bestR) { best = s; bestR = r; bestHem = hem; }
  }
  if (own && !best) return null;
  let fused = false, mark: Float32Array | null = null, whole: Island | null = null;
  if (marks) for (const [part, M] of marks) {
    const own = all.filter((s) => s.part === part);
    if (!own.length) continue;
    const s: Island = { ...own[0], v: own.flatMap((o) => o.v) };
    const v = s.v.filter((i) => M[i] > 0.75);
    if (v.length < 60 || (whole && v.length <= best!.v.length)) continue;
    const Q = s.part.P, ys = v.filter((i) => armOf(s.part, i) < 0.3).map((i) => Q[i * 3 + 1]).sort((a, b) => a - b);
    if (ys.length < 30) continue;
    const low = ys[Math.floor(ys.length * 0.01)];
    if (low > chest || low < knee) continue;
    whole = s; mark = M; best = { ...s, v }; bestHem = low; fused = true;
  }
  if (!best) {
    for (const s of all) {
      const n = s.v.length;
      if (s.hi.y < chest + 0.12 || s.lo.y > knee + 0.05 || s.lo.x > -0.06 || s.hi.x < 0.06) continue;
      const Q = s.part.P;
      let band = 0, all2 = 0;
      for (const i of s.v) {
        const y = Q[i * 3 + 1];
        if (y < hip || y > chest || armOf(s.part, i) > 0.3) continue;
        all2++; if (cloth(s.K[i])) band++;
      }
      if (band < 60 || band < all2 * 0.8) continue;
      if (!best || n > best.v.length) { best = s; bestHem = hip + 0.02; fused = true; }
    }
    if (best) {
      const s: Island = best, Q = s.part.P, kinds = new Map<number, number>();
      for (const i of s.v) { const y = Q[i * 3 + 1]; if (y > hip + 0.05 && y < chest && armOf(s.part, i) < 0.3) kinds.set(s.K[i], (kinds.get(s.K[i]) ?? 0) + 1); }
      const top = [...kinds].sort((a, b) => b[1] - a[1])[0]?.[0];
      const v = s.v.filter((i) => s.K[i] === top), ys = v.filter((i) => armOf(s.part, i) < 0.3).map((i) => Q[i * 3 + 1]).sort((a, b) => a - b);
      const low = ys[Math.floor(ys.length * 0.01)];
      if (top !== undefined && soft(top) && low > knee + 0.1 && low < chest) {
        best = { ...s, v }; bestHem = low;
      }
    }
  }
  if (!best) return null;
  const G = best, gp = G.part, P = gp.P, hem = bestHem;

  let z0 = 9, z1 = -9, x1 = 0;
  for (const i of G.v) {
    const y = P[i * 3 + 1];
    if (y > hem + 0.12 || y < hem - 0.06 || armOf(gp, i) > 0.3) continue;
    z0 = Math.min(z0, P[i * 3 + 2]); z1 = Math.max(z1, P[i * 3 + 2]); x1 = Math.max(x1, Math.abs(P[i * 3]));
  }
  if (z1 <= z0) return null;
  centre.z = (z0 + z1) / 2;
  const depth = (z1 - z0) / 2;

  const bands = 6, from = hem + 0.04, to = Math.min(neck - 0.12, chest + 0.15), gapL = new Float32Array(bands).fill(1), gapR = new Float32Array(bands).fill(1);
  for (const i of G.v) {
    const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
    if (y < from || y >= to || z > centre.z - depth * 0.3) continue;
    const k = Math.floor(((y - from) / (to - from)) * bands);
    if (x < 0) gapL[k] = Math.min(gapL[k], -x); else gapR[k] = Math.min(gapR[k], x);
  }
  const across = new Uint8Array(bands), I = triangles(gp.g), inG = new Uint8Array(gp.n);
  for (const i of G.v) inG[i] = 1;
  for (let t = 0; t + 2 < I.length; t += 3) {
    const a = I[t], b = I[t + 1], c = I[t + 2];
    if (!inG[a]) continue;
    const ax = P[a * 3], bx = P[b * 3], cx = P[c * 3];
    if (Math.min(ax, bx, cx) >= 0 || Math.max(ax, bx, cx) <= 0) continue;
    const z = (P[a * 3 + 2] + P[b * 3 + 2] + P[c * 3 + 2]) / 3;
    if (z > centre.z - depth * 0.3) continue;
    const y0 = Math.min(P[a * 3 + 1], P[b * 3 + 1], P[c * 3 + 1]), y1 = Math.max(P[a * 3 + 1], P[b * 3 + 1], P[c * 3 + 1]);
    for (let k = 0; k < bands; k++) {
      const mid = from + ((k + 0.5) / bands) * (to - from);
      if (mid >= y0 && mid <= y1) across[k] = 1;
    }
  }
  let openBands = 0, eL = 0, eR = 0, low = 0;
  for (let k = 0; k < bands; k++) if (!across[k] && gapL[k] + gapR[k] > 0.015 && gapL[k] < 0.14 && gapR[k] < 0.14) {
    openBands++; eL += gapL[k]; eR += gapR[k];
    if (k < 3 && gapL[k] + gapR[k] > 0.04) low++;
  }
  let open = !fused && openBands >= bands - 1 && low >= 2;
  if (own) {
    openBands = 0; eL = 0; eR = 0;
    let shut = 0;
    for (let k = 0; k < bands - 1; k++) {
      if (across[k]) shut++;
      else if (gapL[k] < 0.2 && gapR[k] < 0.2 && gapL[k] + gapR[k] > 0.03) { openBands++; eL += gapL[k]; eR += gapR[k]; }
    }
    open = openBands >= 2 && shut <= 1;
  }
  if (whole && mark) {
    const l = new Float32Array(bands), r = new Float32Array(bands);
    for (const i of whole.v) {
      if (mark[i] < 0.25 || mark[i] > 0.75) continue;
      const x = P[i * 3], y = P[i * 3 + 1];
      if (y < from || y >= to || P[i * 3 + 2] > centre.z) continue;
      const k = Math.floor(((y - from) / (to - from)) * bands);
      if (x < 0) l[k] = Math.max(l[k], -x); else r[k] = Math.max(r[k], x);
    }
    openBands = 0; eL = 0; eR = 0;
    for (let k = 0; k < bands; k++) if (l[k] > 0 && r[k] > 0 && l[k] + r[k] > 0.03) { openBands++; eL += l[k]; eR += r[k]; }
    open = openBands >= bands / 2;
  }
  const edgeX = open ? [eL / openBands, eR / openBands] : [0, 0];

  const hang = clamp((chest - hem) * 1.5 + 0.06, 0.3, 0.46);
  const topY = Math.min(hem + hang, neck - 0.14);
  const panelY = open ? Math.max(topY, Math.min(chest + 0.16, neck - 0.15)) : topY;

  const angles: number[] = [];
  if (open) {
    const a0 = Math.atan2(edgeX[1], depth), a1 = 2 * Math.PI - Math.atan2(edgeX[0], depth);
    for (let k = 0; k < COLS; k++) angles.push(a0 + ((a1 - a0) * k) / (COLS - 1));
  } else for (let k = 0; k < COLS; k++) angles.push((k / COLS) * 2 * Math.PI);
  const span = open ? (angles[COLS - 1] - angles[0]) / (COLS - 1) : (2 * Math.PI) / COLS;
  const place = (a: number) => {
    if (!open) return ((a < 0 ? a + 2 * Math.PI : a) / span);
    const u = a < 0 ? a + 2 * Math.PI : a;
    return clamp((u - angles[0]) / span, 0, COLS - 1);
  };

  const BINS = 24, under = new Float32Array(BINS), outer = new Float32Array(BINS);
  const binOf = (a: number) => ((Math.floor(((a + Math.PI) / (2 * Math.PI)) * BINS) % BINS) + BINS) % BINS;
  const mine = new Set<Island>([G]);

  const cell = 0.02, grid = new Map<number, number[]>();
  const key = (x: number, y: number, z: number) => ((Math.floor(x / cell) + 512) * 1024 + Math.floor(y / cell) + 256) * 1024 + Math.floor(z / cell) + 512;
  for (const i of G.v) {
    const y = P[i * 3 + 1];
    if (y > panelY + 0.05) continue;
    const k = key(P[i * 3], y, P[i * 3 + 2]);
    let l = grid.get(k); if (!l) grid.set(k, (l = [])); l.push(i);
  }
  const nearG = (x: number, y: number, z: number) => {
    let d = 1e9;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) {
      const l = grid.get(key(x + a * cell, y + b * cell, z + c * cell));
      if (l) for (const i of l) d = Math.min(d, Math.hypot(P[i * 3] - x, P[i * 3 + 1] - y, P[i * 3 + 2] - z));
    }
    return d;
  };
  const size = new Vector3(), small: Island[] = [], large: Island[] = [];
  for (const s of all) {
    if (s === G) continue;
    const n = s.v.length;
    size.subVectors(s.hi, s.lo);
    if (Math.max(size.x, size.y, size.z) > 0.3) { large.push(s); continue; }
    if (s.cloth + s.hard < n * 0.9 || s.arm / n > 0.3 || s.leg / n > 0.4) continue;
    if (s.lo.y < hem - 0.03 || s.lo.y > panelY) continue;
    small.push(s);
  }
  const other = new Map<number, [Part, number][]>();
  if (fused || own) small.length = 0;
  if (small.length) for (const s of large) for (const i of s.v) {
    const Q = s.part.P, y = Q[i * 3 + 1];
    if (y < hem - 0.05 || y > panelY + 0.05) continue;
    const k = key(Q[i * 3], y, Q[i * 3 + 2]);
    let l = other.get(k); if (!l) other.set(k, (l = [])); l.push([s.part, i]);
  }
  const nearOther = (x: number, y: number, z: number) => {
    let d = 1e9;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) {
      const l = other.get(key(x + a * cell, y + b * cell, z + c * cell));
      if (l) for (const [p, i] of l) d = Math.min(d, Math.hypot(p.P[i * 3] - x, p.P[i * 3 + 1] - y, p.P[i * 3 + 2] - z));
    }
    return d;
  };
  for (const s of small) {
    const n = s.v.length, Q = s.part.P;
    let close = 0, tried = 0, mineD = 0, theirD = 0;
    for (let j = 0; j < n; j += Math.max(1, Math.floor(n / 24))) {
      const i = s.v[j], x = Q[i * 3], y = Q[i * 3 + 1], z = Q[i * 3 + 2];
      tried++;
      const d = nearG(x, y, z);
      if (d < 0.015) close++;
      mineD += Math.min(d, 0.03); theirD += Math.min(nearOther(x, y, z), 0.03);
    }
    if (close > tried * 0.5 && mineD < theirD) mine.add(s);
  }

  for (const s of all) {
    const Q = s.part.P, into = mine.has(s) || s.part === whole?.part || (within && s.part === own && within[s.v[0]] > 0.75) ? outer : under;
    for (const i of s.v) {
      const y = Q[i * 3 + 1];
      if (y < hem - 0.02 || y > hem + 0.08) continue;
      if (armOf(s.part, i) > 0.3) continue;
      const x = Q[i * 3], z = Q[i * 3 + 2], r = Math.hypot(x - centre.x, z - centre.z);
      if (r > x1 + 0.05) continue;
      const b = binOf(angleOf(x, z, centre));
      if (r > into[b]) into[b] = r;
    }
  }

  let tr = 0, tm = 0;
  for (const s of all) {
    if (mine.has(s) && !fused) continue;
    const Q = s.part.P;
    for (const i of s.v) {
      const y = Q[i * 3 + 1];
      if (y > hip - 0.1 || y < hip - 0.22 || legOf(s.part, i) < 0.5) continue;
      const side = Q[i * 3] < 0 ? 0 : 1, t = R[thigh(side)];
      tr += Math.hypot(Q[i * 3] - t.x, Q[i * 3 + 2] - t.z); tm++;
    }
  }
  const thighR = tm > 20 ? clamp(tr / tm, 0.06, 0.12) : 0.085;

  const inner = new Set<Island>();
  if (!fused && !own) for (const s of large) {
    const n = s.v.length;
    if (s.cloth < n * 0.8 || s.hi.y < chest + 0.05 || s.lo.y < knee + 0.05 || s.lo.y > topY || s.leg / n > 0.45) continue;
    inner.add(s);
  }

  const topAt = (x: number, z: number) => {
    if (!open) return topY;
    const side = x < 0 ? 0 : 1, front = sm(centre.z - z, -0.02, depth * 0.6);
    const across = 1 - sm(Math.abs(x) - edgeX[side], 0.0, 0.16);
    return topY + (panelY - topY) * front * across;
  };

  const torso = G.v.filter((i) => { const y = P[i * 3 + 1]; return y <= panelY + 0.02 && y >= hem - 0.06 && armOf(gp, i) <= 0.3; });
  const torsoA = torso.map((i) => angleOf(P[i * 3], P[i * 3 + 2], centre));
  const nodes: Node[] = new Array(NODES), pins: Node[] = [];
  for (let c = 0; c < COLS; c++) {
    const col = torso.filter((_, j) => Math.abs(wrap(torsoA[j] - angles[c])) <= span * 0.5);
    if (!col.length) return null;
    let low = 9;
    for (const i of col) low = Math.min(low, P[i * 3 + 1]);
    const sample = (y0: number, half: number) => {
      const acc = new Float64Array(NB), at = new Vector3();
      let m = 0;
      for (let w = half; m === 0 && w < 1; w *= 2) for (const i of col) {
        const y = P[i * 3 + 1];
        if (Math.abs(y - y0) > w) continue;
        at.x += P[i * 3]; at.y += y; at.z += P[i * 3 + 2]; m++;
        for (let q = i * 4; q < i * 4 + 4; q++) acc[gp.B[q]] += gp.W[q];
      }
      at.divideScalar(m);
      at.y = y0;
      const out = new Vector3(at.x - centre.x, 0, at.z - centre.z).normalize();
      const b = binOf(angleOf(at.x, at.z, centre));
      const gap = under[b] > 0 ? outer[b] - under[b] : 0.01;
      const near = [0, 1].map((s) => {
        const h = R[thigh(s)], kn = R[shin(s)], t = clamp((h.y - at.y) / (h.y - kn.y), 0, 1);
        const d = Math.hypot(at.x - h.x, at.y - (h.y + (kn.y - h.y) * t), at.z - h.z);
        return Math.min(thighR + 0.025, d);
      }) as [number, number];
      return { at, out, skin: skinOf(acc), room: fused ? 0.002 : clamp(gap * 0.4, 0.002, 0.008), near };
    };
    const base = sample(low + 0.02, 0.025);
    const top = Math.max(topAt(base.at.x, base.at.z), base.at.y + 0.15), step = (top - base.at.y) / ROWS;
    for (let r = 0; r < ROWS; r++) nodes[nodeAt(c, r)] = r ? sample(base.at.y + step * r, step * 0.4) : base;
    pins.push(sample(top, step * 0.4));
  }

  let count = 0;
  const out = new Map<Part, Float32Array>();
  for (const p of body) out.set(p, new Float32Array(p.n * 4));
  if (whole) inner.add(whole);
  for (const s of [...mine, ...inner]) {
    const p = s.part, Q = p.P, under2 = inner.has(s), A = out.get(p)!;
    for (const i of s.v) {
      const kind = s.K[i];
      if (s === whole && mark![i] > 0.75) continue;
      if (!soft(kind) && !((kind === HARD || kind === 3) && s !== G && !under2)) continue;
      const x = Q[i * 3], y = Q[i * 3 + 1], z = Q[i * 3 + 2];
      if (y >= panelY) continue;
      const free = 1 - sm(armOf(p, i), 0.05, 0.35);
      if (free <= 0) continue;
      const top = topAt(x, z);
      const u = clamp((top - y) / (top - hem), 0, 1);
      if (u <= 0) continue;
      let fade = fused ? sm(y, hem - 0.1, hem) : 1;
      if (mark) {
        fade = sm(y, hem - 0.12, hem + 0.01);
        if (under2) {
          if (open && z < centre.z) fade *= sm(Math.abs(x), 0.0, edgeX[x < 0 ? 0 : 1] + 0.02);
          else if (y > hem + 0.02) fade *= 1 - sm(y, hem + 0.02, hem + 0.1);
        }
      } else if (under2) {
        fade *= sm(y, hem - 0.05, hem);
        if (open && z < centre.z) fade *= sm(Math.abs(x), 0, edgeX[x < 0 ? 0 : 1] * 0.9);
      }
      const w = free * fade * ((s === G && !own) || under2 ? edge(p, i) : 1);
      if (w * u < 0.01) continue;
      const a = angleOf(x, z, centre);
      A[i * 4] = open ? Math.min(place(a), COLS - 1.001) : place(a);
      A[i * 4 + 1] = (1 - u) * ROWS;
      A[i * 4 + 2] = w;
      A[i * 4 + 3] = a;
      count++;
    }
  }
  if (count < 30) return null;

  const seen = [0, 0, 0, 0];
  for (const s of all) {
    const p = s.part, Q = p.P, A = out.get(p)!;
    for (const i of s.v) {
      if (A[i * 4 + 2] > 0 || !soft(s.K[i])) continue;
      for (let l = 0; l < 4; l++) {
        const b = limbBone(l), e = limbEnd(l);
        let on = 0, end = 0;
        for (let c = i * 4; c < i * 4 + 4; c++) { if (p.B[c] === b || p.B[c] === b - 1) on += p.W[c]; else if (p.B[c] === e) end += p.W[c]; }
        if (on + end < 0.5) continue;
        const B0 = R[b], B1 = R[e], y = Q[i * 3 + 1], t = (B0.y - y) / (B0.y - B1.y);
        const w = sm(t, 0, 0.8) * (1 - sm(t, 0.95, 1.1)) * (1 - sm(end, 0.3, 0.7)) * sm(on + end, 0.5, 0.9);
        if (w < 0.01) break;
        A[i * 4] = l; A[i * 4 + 1] = t; A[i * 4 + 2] = w;
        A[i * 4 + 3] = LIMB + Math.atan2(Q[i * 3] - B0.x, -(Q[i * 3 + 2] - B0.z));
        seen[l]++;
        break;
      }
    }
  }
  const limbs = seen.map((n) => n > 20);
  for (const [p, A] of out) {
    for (let i = 0; i < p.n; i++) if (A[i * 4 + 3] > LIMB - 4 && !limbs[A[i * 4]]) A.fill(0, i * 4, i * 4 + 4);
    p.g.setAttribute(ATTR, new BufferAttribute(A, 4));
  }
  return { nodes, pins, open, fused, marked: !!mark, hem, thighR, centre, count, limbs };
}

function edgesOf(all: Island[]) {
  const cell = 0.04, near = new Map<Part, Float32Array>();
  const key = (x: number, y: number, z: number) => ((x + 512) * 1024 + y + 256) * 1024 + z + 512;
  for (const s of all) {
    const p = s.part, P = p.P, grid = new Set<number>();
    for (const i of s.v) if (!soft(s.K[i])) grid.add(key(Math.floor(P[i * 3] / cell), Math.floor(P[i * 3 + 1] / cell), Math.floor(P[i * 3 + 2] / cell)));
    if (!grid.size || s.cloth === 0) continue;
    let f = near.get(p);
    if (!f) near.set(p, (f = new Float32Array(p.n).fill(1)));
    for (const i of s.v) {
      if (!soft(s.K[i])) continue;
      const x = P[i * 3] / cell, y = P[i * 3 + 1] / cell, z = P[i * 3 + 2] / cell, cx = Math.floor(x), cy = Math.floor(y), cz = Math.floor(z);
      let d = 1;
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) {
        if (!grid.has(key(cx + a, cy + b, cz + c))) continue;
        const e = Math.hypot(Math.max(0, Math.abs(x - cx - a - 0.5) - 0.5), Math.max(0, Math.abs(y - cy - b - 0.5) - 0.5), Math.max(0, Math.abs(z - cz - c - 0.5) - 0.5));
        if (e < d) d = e;
      }
      f[i] = sm(d, 0, 1);
    }
  }
  return (p: Part, i: number) => near.get(p)?.[i] ?? 1;
}
