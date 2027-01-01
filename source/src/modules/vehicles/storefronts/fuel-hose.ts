import { BufferAttribute, BufferGeometry, Color, Euler, Mesh, MeshStandardMaterial, Vector3, type Object3D } from 'three';
import type { V3 } from '../../../core/physics.ts';
import { KERB, PUMP, SIZE, type Look } from '../../world/fuel/look.ts';
import { place, type Island, type Station } from '../../world/fuel/plan.ts';
import { HOSE_OUT } from '../../world/infra/fuel/pump.ts';
import { BOARD, BOLLARDS, BUMPER, PAD, TOPPER } from '../../world/storefronts/fuel-island-models.ts';
import { fittingsOf } from '../../world/storefronts/fuel-islands.ts';
import type { VehicleKind } from '../api.ts';
import type { Model, Part } from '../model.ts';
import { spot } from '../roadlife/state.ts';
import type { Spec } from '../specs.ts';

export interface Filled { kind: VehicleKind; readonly position: V3; yaw: number; spec: Spec; tilt?: number; model?: Pick<Model, 'lods' | 'wheels' | 'wheelR'> }
export type Ground = (x: number, z: number) => number;

export interface Solid { kind: 'kerb' | 'pump' | 'column' | 'pad' | 'bin' | 'guard' | 'board'; c: number; hx: number; hz: number; h: number }
export interface Deck { island: Island; flush: boolean; solids: Solid[]; coat: number }

export interface Hose { pump: number; path: V3[]; filler: V3; out: V3; face: V3; coat: number }

export const HOSE_R = 0.019;
const RUBBER = 0x26282b, STEEL = 0xa9adb2, DARK_STEEL = 0x6d7177, WELL = 0x141517;
const SKIRT = 0.1;

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export function deckOf(island: Island, s?: Partial<Station>): Deck {
  const fit = s?.islands ? fittingsOf(s as Station, island) : { flush: false, pads: false, bollards: [], boards: [], bins: island.bins, bumpers: [], toppers: [] };
  const look: Look | undefined = s?.look, kind = look?.baseKind ?? 'brick';
  const base = kind === 'metal' ? 0.3 : kind === 'none' ? 0.29 : 0.4;
  const solids: Solid[] = [];
  if (!fit.flush) solids.push({ kind: 'kerb', c: 0, hx: island.hw, hz: island.hl, h: KERB });
  for (const c of island.pumps) solids.push({ kind: 'pump', c, hx: 0.46, hz: PUMP.w / 2, h: PUMP.h + (fit.toppers.includes(c) ? TOPPER.lift + TOPPER.h : 0) });
  for (const c of island.columns) {
    solids.push({ kind: 'column', c, hx: Math.max(base, 0.36), hz: base, h: 4 });
    if (fit.pads) solids.push({ kind: 'pad', c, hx: PAD.w / 2, hz: PAD.w / 2, h: PAD.h });
  }
  for (const c of fit.bins) solids.push({ kind: 'bin', c, hx: SIZE.bin.d / 2 + 0.05, hz: SIZE.bin.w / 2, h: SIZE.bin.h });
  for (const c of island.guards) {
    if (fit.bumpers.includes(c)) { solids.push({ kind: 'guard', c, hx: BUMPER.w / 2, hz: BUMPER.d / 2, h: BUMPER.h }); continue; }
    const tall = fit.bollards.includes(c);
    solids.push({ kind: 'guard', c, hx: tall ? BOLLARDS.x + BOLLARDS.r : 0.5, hz: 0.1, h: tall ? BOLLARDS.h : 0.95 });
  }
  for (const { c, w } of fit.boards) solids.push({ kind: 'board', c, hx: w / 2, hz: 0.11, h: BOARD.y1 });
  return { island, flush: fit.flush, solids, coat: coatOf(look) };
}

function coatOf(look?: Look) {
  if (!look) return 0x2e3033;
  const ch = (c: number) => [(c >> 16) & 255, (c >> 8) & 255, c & 255];
  const lum = (c: number) => { const [r, g, b] = ch(c).map((v) => (v / 255) ** 2.2); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const apart = (a: number, b: number) => { const q = ch(b); return Math.hypot(...ch(a).map((v, i) => v - q[i])); };
  return [look.lower, look.header, look.fascia].find((c) => lum(c) > 0.03 && lum(c) < 0.7 && apart(c, look.accent) > 80) ?? 0x2e3033;
}

export function onIsland({ at, yaw }: Island, x: number, z: number): [number, number] {
  const dx = x - at[0], dz = z - at[1], c = Math.cos(yaw), s = Math.sin(yaw);
  return [dx * c - dz * s, dx * s + dz * c];
}
export const offSolid = (q: Solid, x: number, z: number) => Math.hypot(Math.max(0, Math.abs(x) - q.hx), Math.max(0, Math.abs(z - q.c) - q.hz));

function seatOf({ island: i, flush }: Deck, c: number, ground: Ground) {
  const g = (x: number, z: number) => ground(...place(i, x, z));
  if (flush) {
    const hx = 0.25, hz = PUMP.w / 2 - 0.05;
    return Math.min(g(0, c), g(-hx, c - hz), g(hx, c - hz), g(hx, c + hz), g(-hx, c + hz)) - 0.005;
  }
  const g0 = g(0, -i.hl), g1 = g(0, i.hl);
  return Math.max(g(0, 0), (g0 + g1) / 2) + KERB + (c * (g1 - g0)) / (2 * i.hl);
}


const PROBES = 26, LOW = 0.6, STEP = 0.04;
interface Profile { x: number[]; glass: boolean[] }
const profiles = new WeakMap<object, Profile>();

function profile(m: NonNullable<Filled['model']>, z: number): Profile | null {
  const had = profiles.get(m);
  if (had) return had;
  const tris = (l: Part[]) => l.reduce((n, q) => n + (q.geo.index?.count ?? 0) / 3, 0);
  const [, mid, far] = m.lods ?? [];
  const src = mid && tris(mid) > 0 && (tris(mid) <= 40000 || !far?.length) ? mid : far;
  if (!src?.length) return null;
  const out = new Array<number>(PROBES).fill(0), pane = new Array<boolean>(PROBES).fill(false), top = LOW + STEP * (PROBES - 1);
  for (const { geo, glass } of src) {
    const P = geo.attributes.position, I = geo.index?.array, R = geo.attributes.rig;
    if (!P || !I || !P.array) continue;
    for (let t = 0; t + 2 < I.length; t += 3) {
      const a = I[t], b = I[t + 1], c = I[t + 2];
      const az = P.getZ(a), bz = P.getZ(b), cz = P.getZ(c);
      if ((az > z && bz > z && cz > z) || (az < z && bz < z && cz < z)) continue;
      const ay = P.getY(a), by = P.getY(b), cy = P.getY(c), hi = Math.max(ay, by, cy), lo = Math.min(ay, by, cy);
      if (hi < LOW || lo > top) continue;
      const code = R ? R.getW(a) : 0;
      if (code === 1 || code === 2) continue;
      const d = (bz - cz) * (ay - cy) + (cy - by) * (az - cz);
      if (Math.abs(d) < 1e-10) continue;
      for (let k = Math.max(0, Math.ceil((lo - LOW) / STEP)); k < PROBES && LOW + k * STEP <= hi; k++) {
        const y = LOW + k * STEP - cy, w = z - cz;
        const wa = ((bz - cz) * y + (cy - by) * w) / d, wb = ((cz - az) * y + (ay - cy) * w) / d, wc = 1 - wa - wb;
        if (wa < -1e-6 || wb < -1e-6 || wc < -1e-6) continue;
        const x = wa * P.getX(a) + wb * P.getX(b) + wc * P.getX(c);
        if (x > out[k]) { out[k] = x; pane[k] = !!glass; }
      }
    }
  }
  const made = { x: out, glass: pane };
  profiles.set(m, made);
  return made;
}

export function fillerOf(car: Filled): { x: number; y: number; z: number } {
  const { w, h, l, axles } = car.spec, m = car.model, hw = w / 2, pickup = car.kind === 'pickup';
  const rear = m?.wheels?.length ? Math.max(...m.wheels.map((q) => q.z)) : axles.length ? Math.max(...axles) : l * 0.3;
  const r = m?.wheelR || car.spec.r || 0.34;
  const z = clamp(rear + (pickup ? -0.65 : 0.1), 0.05, l / 2 - 0.3);
  const want = clamp(Math.max(h * 0.63, 2 * r + 0.22), 0.85, 1.15);
  const col = m ? profile(m, z) : null, full = col ? Math.max(...col.x) : 0;
  if (!col || full < hw * 0.7) return { x: hw - 0.04, y: want, z };
  const { x, glass } = col;
  let k0 = x.findIndex((v, k) => v > full - 0.06 && (pickup || LOW + k * STEP >= 2 * r - 0.05));
  if (k0 < 0) k0 = x.indexOf(full);
  let k1 = k0;
  while (k1 + 1 < PROBES && !glass[k1 + 1] && x[k1 + 1] > full - 0.15 && x[k1 + 1] > x[k1] - 0.06) k1++;
  const lo = Math.min(k0 + 3, k1), hi = Math.max(lo, k1 - 2);
  const k = clamp(Math.round((want - LOW) / STEP), lo, hi);
  return { x: x[k], y: LOW + k * STEP, z };
}

const turn = new Euler(0, 0, 0, 'YXZ'), tmp = new Vector3();
function onBody(car: Filled, x: number, y: number, z: number): V3 {
  if (!car.tilt) return spot(car, x, y, z);
  tmp.set(x, y, z).applyEuler(turn.set(car.tilt, car.yaw, 0));
  return { x: car.position.x + tmp.x, y: car.position.y + tmp.y, z: car.position.z + tmp.z };
}


const K = 1.1;
type Ring = [number, number, number];
const SPOUT: Ring[] = [[-0.1, -0.06, 0.013], [0.03, 0.015, 0.013], [0.08, 0.045, 0.015]];
const VALVE: Ring[] = [[0.065, 0.036, 0.02], [0.085, 0.048, 0.034], [0.14, 0.062, 0.037], [0.18, 0.058, 0.03], [0.195, 0.054, 0.022]];
const GRIP: Ring[] = [[0.18, 0.058, 0.02], [0.26, 0.035, 0.019], [0.32, 0.0, 0.018]];
const GUARD: Ring[] = [[0.13, 0.035, 0.007], [0.15, -0.025, 0.007], [0.27, -0.05, 0.007], [0.305, -0.005, 0.007]];
const SWIVEL: Ring[] = [[0.312, 0.006, 0.022], [0.34, -0.018, 0.021], [0.355, -0.035, 0.018]];
const TAIL = SWIVEL[SWIVEL.length - 1];

const part = (f: V3, out: V3, o: number, up: number): V3 => ({ x: f.x + out.x * o * K, y: f.y + up * K, z: f.z + out.z * o * K });

function round(pts: number[][], times: number) {
  for (let n = 0; n < times; n++) {
    const next = [pts[0]];
    for (let i = 0; i + 1 < pts.length; i++) {
      const [a, b] = [pts[i], pts[i + 1]], at = (t: number) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
      if (i > 0) next.push(at(0.25));
      if (i + 2 < pts.length) next.push(at(0.75));
    }
    next.push(pts[pts.length - 1]);
    pts = next;
  }
  return pts;
}

export function hoseFor(car: Filled, deck: Deck, side: number, flank: number, ground: Ground = () => car.position.y): Hose | null {
  const i = deck.island;
  if (!i.pumps.length) return null;
  const f = fillerOf(car), filler = onBody(car, flank * f.x, f.y, f.z);
  const [fx, fv] = onIsland(i, filler.x, filler.z), fu = fx * side;
  const pump = i.pumps.reduce((a, b) => (Math.abs(b - fv) < Math.abs(a - fv) ? b : a));
  const u0 = HOSE_OUT.x, v0 = pump + side * HOSE_OUT.z, seat = seatOf(deck, pump, ground), y0 = seat + HOSE_OUT.y;
  const world = (u: number, y: number, v: number): V3 => { const [x, z] = place(i, side * u, v); return { x, y, z }; };

  const lean = clamp((v0 - fv) * 0.4, -0.4, 0.4), ou = -Math.cos(lean), ov = Math.sin(lean);
  const tip = world(fu + ou, filler.y, fv + ov), out = { x: tip.x - filler.x, y: 0, z: tip.z - filler.z };
  const tail = part(filler, out, TAIL[0], TAIL[1]);
  const [tx, v1] = onIsland(i, tail.x, tail.z), u1 = tx * side;

  const run = v1 - v0, d = run < 0 ? -1 : 1, len = Math.abs(run), lo = Math.min(v0, v1), hi = Math.max(v0, v1);
  let widest = 0.46;
  for (const q of deck.solids) if (q.kind !== 'kerb' && q.c + q.hz > lo - 0.3 && q.c - q.hz < hi + 0.3) widest = Math.max(widest, q.hx);
  const lane = Math.min(Math.max(widest + SKIRT + 0.06, lerp(widest, u1, 0.45)), u1 - 0.08);
  const lead = u1 - 0.1, leadV = v1 + ov * 0.1;
  let plan: number[][];
  if (len > 1) plan = [[u0, v0], [lane, v0 + d * 0.12], [lane, v0 + d * 0.45], [lane, v1 - d * 0.45], [lead, leadV], [u1, v1]];
  else plan = [[u0, v0], [lerp(u0, u1, 0.45), v0 - d * 0.3], [lead, leadV - d * 0.12], [u1, v1]];
  const line = round(plan, 3), acc = [0];
  for (let k = 1; k < line.length; k++) acc.push(acc[k - 1] + Math.hypot(line[k][0] - line[k - 1][0], line[k][1] - line[k - 1][1]));
  const total = acc[acc.length - 1] || 1;

  const mid = world(lerp(u0, u1, 0.6), 0, lerp(v0, v1, 0.5)), floor = ground(mid.x, mid.z);
  const low = Math.max(floor + 0.08, tail.y - 0.45 - 0.3 * total), a = y0 - low, b = Math.max(0.1, tail.y - low);
  const tm = Math.sqrt(a) / (Math.sqrt(a) + Math.sqrt(b));
  const n = clamp(Math.ceil(total / 0.12) + 6, 16, 36), path: V3[] = [];
  for (let k = 0, j = 0; k <= n; k++) {
    const t = k / n, s = t * total;
    while (j + 2 < line.length && acc[j + 1] < s) j++;
    const e = clamp((s - acc[j]) / (acc[j + 1] - acc[j] || 1), 0, 1);
    const u = lerp(line[j][0], line[j + 1][0], e), v = lerp(line[j][1], line[j + 1][1], e);
    const y = t < tm ? low + a * ((tm - t) / tm) ** 2 : low + (tail.y - low) * ((t - tm) / (1 - tm)) ** 2;
    path.push(world(u, y, v));
  }
  path[n] = tail;
  const n1 = world(fu - 1, filler.y, fv);
  return { pump, path, filler, out, face: { x: n1.x - filler.x, y: 0, z: n1.z - filler.z }, coat: deck.coat };
}

export function offHose(h: Hose, x: number, z: number) {
  let best = Infinity;
  const seg = (a: V3, b: V3) => {
    const dx = b.x - a.x, dz = b.z - a.z, t = clamp(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1), 0, 1);
    best = Math.min(best, Math.hypot(x - a.x - dx * t, z - a.z - dz * t));
  };
  for (let k = 1; k < h.path.length; k++) seg(h.path[k - 1], h.path[k]);
  seg(h.filler, h.path[h.path.length - 1]);
  return best;
}


class Tubes {
  pos: number[] = []; nor: number[] = []; col: number[] = []; idx: number[] = [];
  private o: V3; private c = new Color();
  constructor(o: V3) { this.o = o; }

  tube(pts: V3[], r: number | number[], color: number, sides = 6, caps = false) {
    this.c.setHex(color);
    const base = this.pos.length / 3, T = new Vector3(), N = new Vector3(), B = new Vector3(), n = pts.length;
    for (let k = 0; k < n; k++) {
      const p = pts[k], a = pts[Math.max(0, k - 1)], b = pts[Math.min(n - 1, k + 1)], rad = typeof r === 'number' ? r : r[k];
      T.set(b.x - a.x, b.y - a.y, b.z - a.z).normalize();
      if (!k) N.set(Math.abs(T.y) < 0.9 ? 0 : 1, Math.abs(T.y) < 0.9 ? 1 : 0, 0);
      N.addScaledVector(T, -N.dot(T)).normalize();
      B.crossVectors(T, N);
      for (let s = 0; s < sides; s++) {
        const q = (s / sides) * Math.PI * 2, cq = Math.cos(q), sq = Math.sin(q);
        const nx = N.x * cq + B.x * sq, ny = N.y * cq + B.y * sq, nz = N.z * cq + B.z * sq;
        this.pos.push(p.x - this.o.x + nx * rad, p.y - this.o.y + ny * rad, p.z - this.o.z + nz * rad);
        this.nor.push(nx, ny, nz);
        this.col.push(this.c.r, this.c.g, this.c.b);
        if (k) { const i0 = base + (k - 1) * sides + s, i1 = base + (k - 1) * sides + ((s + 1) % sides); this.idx.push(i0, i1, i1 + sides, i0, i1 + sides, i0 + sides); }
      }
    }
    if (caps) {
      const end = base + (n - 1) * sides;
      for (let s = 1; s + 1 < sides; s++) this.idx.push(base, base + s + 1, base + s, end, end + s, end + s + 1);
    }
  }

  build() {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(this.nor), 3));
    g.setAttribute('color', new BufferAttribute(new Float32Array(this.col), 3));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}

export function hoseGeometry(h: Hose) {
  const t = new Tubes(h.filler), at = (o: number, up: number) => part(h.filler, h.out, o, up);
  const piece = (rings: Ring[], color: number, sides: number) => t.tube(rings.map(([o, up]) => at(o, up)), rings.map((q) => q[2] * K), color, sides, true);
  const mouth = (o: number) => part(h.filler, h.face, o, 0);
  t.tube([mouth(-0.12), mouth(0.012)], 0.055, WELL, 10, true);
  piece(SPOUT, STEEL, 6);
  piece(VALVE, h.coat, 8);
  piece(GRIP, h.coat, 6);
  piece(GUARD, DARK_STEEL, 4);
  piece(SWIVEL, STEEL, 6);
  t.tube(h.path, HOSE_R, RUBBER);
  return t.build();
}

export class Hoses {
  private parent: Object3D;
  private mat: MeshStandardMaterial | null = null;
  constructor(parent: Object3D) { this.parent = parent; }

  add(h: Hose): Mesh {
    this.mat ??= new MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.05 });
    const m = new Mesh(hoseGeometry(h), this.mat);
    m.name = 'fuel-hose';
    m.position.set(h.filler.x, h.filler.y, h.filler.z);
    m.matrixAutoUpdate = false; m.updateMatrix();
    m.receiveShadow = true;
    this.parent.add(m);
    return m;
  }
  remove(m: Mesh | undefined) { if (m) { m.removeFromParent(); m.geometry.dispose(); } }
}
