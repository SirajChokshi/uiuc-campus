




import { BufferAttribute, Vector3, type Material } from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { DetailRig, Part } from '../../../detail/bind.ts';
import { CORNER, EYE, LID_UP, MOUTH, RANGES } from '../../../detail/joints.ts';
import { triangles } from '../../../detail/surfaces.ts';
import { intentOf } from '../../../express/driver.ts';
import { NB } from '../../../rig.ts';
import { animated, source, type Attr } from '../authored.ts';
import type { Binding, Frame, Lane, N, Vertex } from '../lane.ts';
import { RANGE } from '../slots.ts';
import { holds, read } from '../store.ts';
import { BROW_UP, KNIT, PART, PRESS, SHIFT, SHAPES, SMILE, SQUINT, type Moods } from './moods.ts';

const T: N = TSL;
const { If, abs, clamp, float, floor, mix, normalize, select, smoothstep, step, vec2, vec3, vec4 } = T;

export const LID = 'aFaceLid', MOVE = ['aFaceA', 'aFaceB'] as const, BEND = ['aFaceC', 'aFaceD'] as const, CREASE = 'aFaceE';
const CREASED = [SMILE, SQUINT, KNIT, PRESS];
export const SLOT = RANGE.face[0];
export const LIDS = SLOT + 4;
const RELIEF = [1.6, 1.5, 1, 1, 1, 1, 1, 1];
const OFF = 0.02, TILT = 1.2, BEND_OFF = 0.8;

const clampN = (x: number, a = 0, b = 1) => (x > a ? (x < b ? x : b) : a);
const sm = (x: number, a: number, b: number) => { const t = clampN((x - a) / (b - a)); return t * t * (3 - 2 * t); };

const q8 = (v: number, r: number) => Math.round(clampN(v / r, -1, 1) * 127) + 128;
export const pack = (a: number, b: number, c: number, r = OFF) => {
  const x = q8(a, r), y = q8(b, r), z = q8(c, r);
  return x === 128 && y === 128 && z === 128 ? 0 : x * 65536 + y * 256 + z;
};
export const unpack = (x: number, r = OFF): [number, number, number] => {
  if (!x) return [0, 0, 0];
  const a = Math.floor(x / 65536), b = Math.floor(x / 256) % 256, c = x % 256;
  return [((a - 128) / 127) * r, ((b - 128) / 127) * r, ((c - 128) / 127) * r];
};

interface Meta { reach: number[]; tone?: number[]; lash?: number[]; grain?: number[] }
const triple = (x: unknown): x is number[] => Array.isArray(x) && x.length === 3 && x.every((v) => typeof v === 'number' && v >= 0 && v <= 1);
export function metaOf(m: Material | undefined): Meta | null {
  const x = m?.userData?.face_shapes;
  if (!x || typeof x !== 'object' || x.v !== 1 || !Array.isArray(x.reach) || x.reach.length !== SHAPES + 1) return null;
  if (!x.reach.every((v: unknown) => typeof v === 'number' && v > 0 && v < 0.1)) return null;
  return { reach: x.reach, tone: triple(x.tone) ? x.tone : undefined, lash: triple(x.lash) ? x.lash : undefined,
    grain: Array.isArray(x.grain) && x.grain.length === 6 && x.grain.every((v: unknown) => typeof v === 'number' && Number.isFinite(v)) ? x.grain : undefined };
}

export interface FaceLook { tone: number[] | null; lash: number[] | null; grain: number[] | null; unit: number }

export interface Bound {
  moods: Moods | null;
  given: Float64Array;
  shut: Float64Array;
  live: boolean;
  r: number;
  w: Float64Array;
}

const faces = new WeakMap<DetailRig, Bound>();
export const sculpted = (D: DetailRig) => faces.get(D);

function weld(P: Float32Array, n: number) {
  const key = new Map<number, number>(), id = new Int32Array(n);
  let m = 0;
  for (let i = 0; i < n; i++) {
    const h = (Math.round(P[i * 3] * 8000) + 8192) * 268435456 + (Math.round(P[i * 3 + 1] * 8000) + 8192) * 16384 + Math.round(P[i * 3 + 2] * 8000) + 8192;
    let k = key.get(h);
    if (k === undefined) key.set(h, (k = m++));
    id[i] = k;
  }
  return { id, m };
}
function normals(P: Float32Array, I: ArrayLike<number>, id: Int32Array, m: number) {
  const N0 = new Float32Array(m * 3);
  for (let t = 0; t + 2 < I.length; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    for (let k = 0; k < 3; k++) { const o = id[I[t + k]] * 3; N0[o] += x; N0[o + 1] += y; N0[o + 2] += z; }
  }
  for (let o = 0; o < m * 3; o += 3) { const l = Math.hypot(N0[o], N0[o + 1], N0[o + 2]) || 1; N0[o] /= l; N0[o + 1] /= l; N0[o + 2] /= l; }
  return N0;
}

function release(p: Part, i: number) {
  const { j, w } = p.d;
  if (p.d.free(i)) return;
  let jaw = 0, n = i * 4;
  for (let c = i * 4; c < i * 4 + 4; c++) {
    const k = j[c];
    if (k < 0) continue;
    if (k >= LID_UP && k <= CORNER + 1) { if (k >= CORNER) jaw += w[c] * 0.5; continue; }
    j[n] = k; w[n++] = w[c];
  }
  for (; n < i * 4 + 4; n++) { j[n] = -1; w[n] = 0; }
  if (jaw > 0) p.d.put(i, MOUTH, jaw);
}

function bind(b: Binding): Bound | null {
  if (!animated(b) || !b.parts.some((p) => p.g.userData.player)) return null;
  const D = b.D;
  if (D.lids || !D.has[LID_UP] || !D.has[LID_UP + 1]) return null;
  const metas = b.parts.map((p, m) => {
    const s = b.skins[m], M = metaOf(s?.material as Material | undefined);
    return M && source(s, '_face_lid', p.n) && source(s, '_face_at', p.n) ? M : null;
  });
  const lead = b.parts.findIndex((p, m) => metas[m] && p.kind === 'body');
  if (lead < 0) return null;
  const v = new Vector3();
  const unit = D.carry ? D.carry(lead, 0, v.set(0, 0.01, 0)).length() / 0.01 || 1 : 1;

  b.parts.forEach((p, m) => {
    const M = metas[m], skin = b.skins[m];
    if (!M) return;
    const hair = p.kind === 'hair', n = p.n;
    const lid = source(skin, '_face_lid', n)!, at = source(skin, '_face_at', n)!, dn = source(skin, '_face_n', n);
    const S: (Attr | null)[] = Array.from({ length: SHAPES }, (_, k) => source(skin, `_face${k}`, n));
    const L = new Float32Array(n * 4), A = [new Float32Array(n * 4), new Float32Array(n * 4)], B = [new Float32Array(n * 4), new Float32Array(n * 4)], E = new Float32Array(n * 4);
    const surf = hair ? (p.g.attributes.aSurf?.array as Float32Array | undefined) : undefined;
    const k0 = M.reach[0] * unit, on = new Uint8Array(n);
    const offs = S.map((s) => (s ? new Float32Array(n * 3) : null));
    for (let i = 0; i < n; i++) {
      const kind = at.getZ(i);
      if (hair && kind < 0.25) continue;
      const o = i * 4;
      L[o] = pack(lid.getX(i) * k0, lid.getY(i) * k0, lid.getZ(i) * k0);
      if (hair) {
        L[o + 3] = 1;
        if (surf) { surf[o] = at.getX(i) * 0.2; surf[o + 1] = at.getY(i) * 0.2; surf[o + 2] = 0.2; surf[o + 3] = kind > 0.75 ? 1 : 0.5; }
        on[i] = 1;
      } else {
        if (dn) L[o + 1] = pack(dn.getX(i) * 2, dn.getY(i) * 2, dn.getZ(i) * 2, TILT);
        L[o + 2] = Math.round(clampN((at.getX(i) * 2 + 1) / 3) * 4095) * 4096 + Math.round(clampN(at.getW(i)) * 4095); L[o + 3] = 1 + at.getY(i) * 0.03 * unit;
        if (kind > 0.5) on[i] = 1;
      }
      for (let k = 0; k < SHAPES; k++) {
        const s = S[k];
        if (!s) continue;
        const r = M.reach[k + 1] * unit, x = s.getX(i) * r, y = s.getY(i) * r, z = s.getZ(i) * r;
        const c = pack(x, y, z);
        if (c) { A[k >> 2][o + (k & 3)] = c; offs[k]![i * 3] = x; offs[k]![i * 3 + 1] = y; offs[k]![i * 3 + 2] = z; on[i] = 1; }
        const q = CREASED.indexOf(k);
        if (q >= 0 && !hair) { const w = clampN(s.getW(i), -1, 1); if (Math.abs(w) > 0.01) { E[o + q] = w; on[i] = 1; } }
      }
    }
    if (!hair) {
      const I = triangles(p.g), { id, m: wm } = weld(p.P, n), base = normals(p.P, I, id, wm), Q = new Float32Array(n * 3);
      for (let k = 0; k < SHAPES; k++) {
        const O = offs[k];
        if (!O) continue;
        for (let i = 0; i < Q.length; i++) Q[i] = p.P[i] + O[i];
        const Nn = normals(Q, I, id, wm);
        for (let i = 0; i < n; i++) {
          const q = id[i] * 3, g = RELIEF[k], c = pack((Nn[q] - base[q]) * g, (Nn[q + 1] - base[q + 1]) * g, (Nn[q + 2] - base[q + 2]) * g, BEND_OFF);
          if (c && A[k >> 2][i * 4 + (k & 3)]) B[k >> 2][i * 4 + (k & 3)] = c;
        }
      }
      const keep = on.slice();
      for (let t = 0; t + 2 < I.length; t += 3) if (on[I[t]] || on[I[t + 1]] || on[I[t + 2]]) keep[I[t]] = keep[I[t + 1]] = keep[I[t + 2]] = 1;
      for (let i = 0; i < n; i++) if (!keep[i]) L.fill(0, i * 4, i * 4 + 4);
      for (let i = 0; i < n; i++) release(p, i);
      delete p.g.userData.lidRims;
    } else for (let i = 0; i < n; i++) if (on[i]) release(p, i);
    const set = (name: string, a: Float32Array) => p.g.setAttribute(name, new BufferAttribute(a, 4));
    set(LID, L); set(MOVE[0], A[0]); set(MOVE[1], A[1]); set(BEND[0], B[0]); set(BEND[1], B[1]); set(CREASE, E);
    p.g.userData.faceShapes = { tone: M.tone ?? null, lash: M.lash ?? null, grain: M.grain ?? null, unit } satisfies FaceLook;
  });
  for (const p of b.parts) delete p.g.userData.lidRims;
  const face = b.parts[lead].g.userData.face as { eye?: number } | undefined;
  const B: Bound = { moods: null, given: new Float64Array(3), shut: new Float64Array(2), live: false, r: face?.eye ?? 0.013, w: new Float64Array(SHAPES * 2) };
  faces.set(D, B);
  return B;
}

const GIVEN: [number, number][][] = [
  [[SMILE, 0.8], [SQUINT, 0.75]],
  [[KNIT, 1.1], [SQUINT, 0.5], [PRESS, 0.5]],
  [[BROW_UP, 1.1], [PART, 0.4]],
];

const shut = new Float64Array(2), g = new Float64Array(3);
const turnOf = (t: Float32Array, i: number) => { const s = t[i + 3] < 0 ? -1 : 1; return 2 * Math.atan2(s * t[i], s * t[i + 3]); };

function pose(f: Frame, B: Bound) {
  const t = f.table, o = f.out, st = f.state, w = f.w, live = B.live && !!intentOf(st) && !!B.moods;
  B.live = false;
  const full = RANGES.lidUpper * f.D.range.blink;
  for (let s = 0; s < 2; s++) shut[s] = (live ? B.shut[s] : full > 1e-3 ? -turnOf(t, o + (NB + LID_UP + s) * 8) / full : 0) * w;
  if (live) g.set(B.given); else { g[0] = clampN(st.smile || 0); g[1] = clampN(st.frown || 0); g[2] = clampN(st.surprise || 0); }
  const W = B.w;
  W.fill(0);
  for (let s = 0; s < 2; s++) {
    const X = live ? (s ? B.moods!.right : B.moods!.left) : null;
    for (let k = 0; k < SHAPES; k++) W[s * SHAPES + k] = X ? X[k] : 0;
    for (let m = 0; m < 3; m++) if (g[m] > 0) for (const [k, a] of GIVEN[m]) W[s * SHAPES + k] = Math.max(W[s * SHAPES + k], a * g[m]);
    W[s * SHAPES + SQUINT] *= 1 - 0.8 * sm(shut[s], 0.3, 1);
    W[s * SHAPES + PRESS] *= 1 - sm(st.jaw || 0, 0.05, 0.25);
  }
  let any = 0;
  for (let k = 0; k < SHAPES * 2; k++) {
    const x = clampN(W[k], k % SHAPES === SHIFT ? -1.2 : 0, 1.3) * w;
    W[k] = x; any = Math.max(any, Math.abs(x));
    t[o + (NB + SLOT + (k >> 2)) * 8 + (k & 3)] = x;
  }
  const i = o + (NB + LIDS) * 8;
  t[i] = shut[0]; t[i + 1] = shut[1]; t[i + 2] = any > 0.004 ? 1 : 0; t[i + 3] = 1;
  for (let s = 0; s < 2; s++) if (f.D.has[EYE + s]) t[o + (NB + EYE + s) * 8 + 6] += B.r * 0.12 * sm(shut[s], 0.6, 1);
}

const un = (x: N, r: number): N => {
  const a = floor(x.div(65536)), b = floor(x.div(256));
  return select(x.greaterThan(0.5), vec3(a, b.sub(a.mul(256)), x.sub(b.mul(256))).sub(128).mul(r / 127), vec3(0));
};
const CH = ['x', 'y', 'z', 'w'];

function vertex(v: Vertex) {
  const carry = v.face, lash = !holds(BEND[0]) && !holds(BEND[1]) && !holds(CREASE);
  const L = read(LID).toVar();
  If(L.w.greaterThan(0.5), () => {
    const p0 = T.positionGeometry;
    const S = v.slot(LIDS)[0].toVar();
    const right = step(0, p0.x);
    const shut = mix(S.x, S.y, right).toVar();
    const off = un(L.x, OFF).toVar();
    const c = clamp(shut, 0, 1), arc = c.mul(c.oneMinus()).mul(4);
    const moved = off.mul(shut).add(vec3(0, 0, abs(off.y).mul(arc).mul(-0.09))).toVar();
    const bend = vec3(0).toVar();
    if (!lash) bend.assign(un(L.y, TILT).mul(c));
    const crease = float(0).toVar();
    If(S.z.greaterThan(0.5), () => {
      const side = smoothstep(-0.012, 0.012, p0.x).toVar();
      const W = [0, 1].map((g) => mix(v.slot(SLOT + g)[0], v.slot(SLOT + 2 + g)[0], side).toVar());
      for (let g = 0; g < 2; g++) {
        if (!holds(MOVE[g])) continue;
        const w = W[g];
        If(abs(w.x).add(abs(w.y)).add(abs(w.z)).add(abs(w.w)).greaterThan(0.004), () => {
          const A = read(MOVE[g]).toVar();
          for (let k = 0; k < 4; k++) moved.addAssign(un(A[CH[k]], OFF).mul(w[CH[k]]));
          if (holds(BEND[g])) {
            const B = read(BEND[g]).toVar();
            for (let k = 0; k < 4; k++) bend.addAssign(un(B[CH[k]], BEND_OFF).mul(w[CH[k]]));
          }
        });
      }
      if (holds(CREASE)) {
        const E = read(CREASE).toVar();
        crease.assign(clamp(T.dot(E, vec4(...CREASED.map((k) => W[k >> 2][CH[k & 3]]))), -1, 1));
      }
    });
    v.p.addAssign(moved);
    if (!lash) v.n.assign(normalize(v.n.add(bend)));
    if (lash) { if (carry) carry.assign(vec4(c, 0, 0, 0)); }
    else {
      const a = floor(L.z.div(4096));
      if (carry) carry.assign(vec4(c, a.div(4095).mul(3).sub(1), L.w.sub(1), L.z.sub(a.mul(4096)).div(4095)));
      if (v.spare) v.spare.assign(vec2(crease, 0));
    }
  });
}

export const face: Lane<Bound> = { own: true, name: 'face', attrs: [LID, ...MOVE, ...BEND, CREASE], bind, pose, vertex };
