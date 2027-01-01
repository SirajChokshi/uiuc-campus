
import type { XZ } from '../../../../core/data.ts';
import { Axis, DOWN, Draft, Frame, UP, apply, bake, fin, ibeam, quadK, rect, sided, type Fin } from '../../infra/bridges/geo.ts';
import { Wall, drips, type Recess, type Stain } from '../../infra/bridges/walls.ts';
import { capOf, iBeam, type Kit, type V } from '../../infra/kit.ts';
import type { Sink } from '../../infra/types.ts';
import { convex, ringX } from '../../cuts/shape.ts';
import { Line, clamp, dedupe, hash2, inRing, lerp, noise, smooth } from '../../util.ts';
import type { Bridge, Creek, Run, V3 } from '../build.ts';
import { LOOK, RIM, SHORE, across, heightOn, soft, type Section } from '../course.ts';
import { CURB_W, sideW } from '../../layout.ts';
import { quad, surface as groundMesh } from '../lining.ts';
import type { Finish, Side } from '../types.ts';

export type BridgeFinish = Finish;
type FinKey = 'finish' | 'frame' | 'trim' | 'fasciaFinish' | 'abutmentFinish';
type In<T> = { [K in keyof T]: K extends FinKey ? Fin : T[K] };
const toFin = (f: Finish | Fin): Fin => ('id' in f ? f : { id: f.layer, tint: f.tint, k: f.k, wear: f.wear });
function norm<T extends object>(o: T): In<T> {
  const out = { ...o } as Record<string, unknown>;
  for (const k of ['finish', 'frame', 'trim', 'fasciaFinish', 'abutmentFinish']) if (out[k]) out[k] = toFin(out[k] as Finish);
  return out as In<T>;
}
export type BridgeTarget = Pick<Sink, 'lod' | 'quality' | 'big' | 'mid' | 'flat' | 'fine' | 'near'> | Kit;
export interface BridgeSolid { a: XZ; b: XZ; y0: number; y1: number; thick: number }
export interface BridgeRailLine { path: V[]; inside: 1 | -1; side: 1 | -1;   rail?: string }

export type DeckStyle = 'concrete' | 'precast' | 'timber' | 'steel' | 'pavers' | 'plank' | 'trestle';
export type FasciaStyle = 'plain' | 'moulded' | 'panel' | 'ledge' | 'ashlar' | 'channel' | 'board' | 'none';
export type MasonryStyle = 'concrete' | 'ledge' | 'ashlar' | 'rubble' | 'brick';

export interface SpanSpec {
  path: readonly (readonly [number, number])[];
  deck: number | ((s: number) => number);
  half: number | [number, number];
  shape?: (s: number, side: -1 | 1) => number;
  edge?: number;
  ground?: (x: number, z: number) => number;
  water?: number;
  open?: [number, number];
  runs?: [[number, number][], [number, number][]];
  depth?: number;
  lift?: number;
  keepSurface?: boolean;
  seed?: number;
}

export const roundBay = (half: number, at: number, r: number, fillet = 0.8) => (s: number) => {
  const d = s - at, c = Math.sqrt(Math.max(0, r * r - d * d));
  const h = Math.max(fillet - Math.abs(c - half), 0) / (fillet || 1);
  return Math.max(c, half) + (h * h * fillet) / 4;
};
export const bowed = (half: number, a: number, b: number, by: number) => (s: number) => half + by * Math.sin(Math.PI * clamp((s - a) / (b - a), 0, 1));

class Shaped extends Axis {
  base: Axis; nom: [number, number]; wid: (s: number, side: -1 | 1) => number;
  constructor(base: Axis, nom: [number, number], wid: (s: number, side: -1 | 1) => number) { super(base.line); this.straight = base.straight; this.base = base; this.nom = nom; this.wid = wid; }
  map(s: number, o: number) {
    const i = o < 0 ? 0 : 1, n = this.nom[i], w = this.wid(s, i ? 1 : -1), a = Math.abs(o);
    return (i ? 1 : -1) * (a <= n ? (a * w) / n : w + a - n);
  }
  override xz(s: number, o = 0): XZ { return this.base.xz(s, this.map(s, o)); }
  override P(s: number, o: number, y: number): V { return this.base.P(s, this.map(s, o), y); }
  override stations(a: number, b: number, step: number) { return this.base.stations(a, b, Math.min(step, 0.6)); }
}

export class BridgeSpan {
  A: Axis; len: number; deck: (s: number) => number;
  axis: Axis; shaped: boolean; edge: number;
  private wid: (s: number, side: -1 | 1) => number;
  half: [number, number]; out: [number, number];
  ground: (x: number, z: number) => number;
  water: number | undefined;
  open: [number, number];
  runs: [[number, number][], [number, number][]];
  depth: number; keepSurface: boolean; seed: number; lift: number;
  constructor(sp: SpanSpec) {
    let p = dedupe(sp.path.map((q) => [q[0], q[1]] as XZ));
    if (p.length < 2) p = [p[0] ?? [0, 0], [(p[0]?.[0] ?? 0) + 1, p[0]?.[1] ?? 0]];
    this.A = this.axis = new Axis(new Line(p)); this.len = this.A.len;
    const d = sp.deck; this.deck = typeof d === 'number' ? () => d : d;
    this.half = typeof sp.half === 'number' ? [sp.half, sp.half] : [sp.half[0], sp.half[1]];
    const e = (this.edge = sp.edge ?? 0.22), H = this.half;
    this.shaped = !!sp.shape;
    this.wid = sp.shape ? (s, d) => Math.max(0.2, sp.shape!(s, d)) : (_s, d) => H[d < 0 ? 0 : 1];
    if (this.shaped) this.A = new Shaped(this.axis, H, this.wid);
    this.out = [this.half[0] + e, this.half[1] + e];
    const mid = this.deck(this.len / 2);
    this.ground = sp.ground ?? (() => mid - 2.5);
    this.water = sp.water;
    this.depth = sp.depth ?? clamp(this.len / 28, 0.3, 0.6);
    this.keepSurface = !!sp.keepSurface; this.lift = sp.lift ?? 0;
    this.seed = sp.seed ?? Math.round(p[0][0] * 3 + p[0][1] * 11);
    this.runs = sp.runs ?? [[[0, this.len]], [[0, this.len]]];
    this.open = sp.open ?? this.findOpen();
  }
  private findOpen(): [number, number] {
    const n = Math.max(8, Math.ceil(this.len / 0.25)), room = (s: number) => this.deck(s) - this.g(s);
    let most = 0;
    for (let i = 0; i <= n; i++) most = Math.max(most, room((this.len * i) / n));
    const need = Math.max(this.depth + 0.35, Math.min(most * 0.55, 1.6));
    let a = -1, b = -1;
    for (let i = 0; i <= n; i++) { const s = (this.len * i) / n; if (room(s) > need) { if (a < 0) a = s; b = s; } }
    const m = Math.min(0.6, this.len * 0.15);
    return a < 0 ? [m, this.len - m] : [Math.max(m, a), Math.min(this.len - m, b)];
  }
  width(s: number, side: -1 | 1) { return this.wid(s, side); }
  outline(margin = 0): XZ[] {
    const ss = this.stations(0, this.len, this.shaped ? 0.5 : 3), at = (s: number, d: -1 | 1) => this.axis.xz(s, d * (this.wid(s, d) + this.edge + margin));
    return [...ss.map((s) => at(s, 1)), ...ss.reverse().map((s) => at(s, -1))];
  }
  walkable() {
    const ss = this.stations(0, this.len, this.shaped ? 0.75 : 3), pos: number[] = [], idx: number[] = [];
    ss.forEach((s, i) => {
      pos.push(...this.P(s, -this.half[0]), ...this.P(s, this.half[1]));
      if (i) { const a = (i - 1) * 2; idx.push(a, a + 1, a + 3, a, a + 3, a + 2); }
    });
    return { pos, idx };
  }
  g(s: number, o = 0) { const [x, z] = this.A.xz(s, o); return this.ground(x, z); }
  P(s: number, o: number, h = 0): V { return this.A.P(s, o, this.deck(s) + h); }
  rails(lift = 0, inset = 0): BridgeRailLine[] {
    const out: BridgeRailLine[] = [];
    ([-1, 1] as const).forEach((d, i) => {
      const o = d * ((this.half[i] + this.out[i]) / 2 - inset);
      for (const [a, b] of this.runs[i]) if (b - a > 0.3) out.push({ path: this.stations(a, b, 2).map((s) => this.P(s, o, this.lift + lift)), inside: d > 0 ? -1 : 1, side: d });
    });
    return out;
  }
  stations(a: number, b: number, step: number) { return this.A.stations(a, b, step); }
}
export const bridgeSpan = (sp: SpanSpec | BridgeSpan) => (sp instanceof BridgeSpan ? sp : new BridgeSpan(sp));


const CONC = fin('concrete', 0xffffff, 1.1, 0.35), CAST = fin('concrete', 0xffffff, 1.2, 0.28), FLOOR = fin('concrete', 0xf4f1ea, 1.15, 0.2);
const LIME = fin('tinted', 0xc8bca4, 1.02, 0.38), LIME_TOP = fin('tinted', 0xcfc4ae, 1.1, 0.3), RUBBLE = fin('stone', 0xf2e6cc, 1.12, 0.4);
const BRICK = fin('brick', 0xffffff, 1, 0.4), WOOD = fin('timber', 0xa8a8a8, 0.95, 0.55), OLDWOOD = fin('timber', 0x908c88, 0.85, 0.75);
const STEEL = fin('painted', 0x4c5257, 1.2, 0.25), IRON = fin('steel', 0x4a4440, 1.1, 0.6), DARK = fin('matte', 0x151412, 1, 0.1), RUST = fin('rust', 0xd8d0cc, 1, 0.4);

const bodyOf = (m: MasonryStyle) => (m === 'concrete' ? CONC : m === 'brick' ? BRICK : m === 'rubble' ? RUBBLE : LIME);
const capOfStyle = (m: MasonryStyle) => (m === 'concrete' ? CAST : LIME_TOP);


class Ctx {
  t: Exclude<BridgeTarget, Kit> | null; q: number; A: Axis; big: Draft; mid: Draft; flat: Draft; seed: number;
  water: number | undefined; low: boolean;
  used = new Map<Kit, number>();
  constructor(target: BridgeTarget, A: Axis, seed: number, water?: number) {
    this.A = A; this.seed = seed; this.water = water;
    const one = 'idx' in target ? target : null;
    this.t = one ? null : (target as Exclude<BridgeTarget, Kit>);
    this.q = !this.t ? 2 : this.t.lod ? 0 : this.t.near ? 2 : 1;
    this.low = this.t?.quality === 'low';
    const mk = (k: Kit) => { const d = new Draft(A, this.use(k)); d.fine = this.q === 2; d.far = !this.q; return d; };
    this.big = mk(one ?? this.t!.big); this.mid = mk(one ?? this.t!.mid); this.flat = mk(one ?? this.t!.flat);
  }
  use(k: Kit) { if (!this.used.has(k)) { this.used.set(k, k.n); k.frame(0, 0, 0, 0); k.u0 = (Math.abs(this.seed) % 97) * 0.37; k.v0 = 0; } return k; }
  fine(x: number, z: number): Draft | null {
    if (this.q < 2) return null;
    return new Draft(this.A, this.t ? this.use(this.t.fine(x, z)) : this.big.k);
  }
  fineAt(s: number, o = 0) { const [x, z] = this.A.xz(s, o); return this.fine(x, z); }
  rnd(i: number, j = 0) { return hash2(i, j, this.seed); }
  warped(f: () => void) {
    if (!(this.A instanceof Shaped)) { f(); return; }
    const mark = new Map([...this.used.keys()].map((k) => [k, k.idx.length]));
    f();
    for (const k of this.used.keys()) {
      const P = k.pos, acc = new Map<number, number[]>();
      for (let i = mark.get(k) ?? 0; i < k.idx.length; i += 3) {
        const a = k.idx[i] * 3, b = k.idx[i + 1] * 3, d = k.idx[i + 2] * 3;
        const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[d] - P[a], vy = P[d + 1] - P[a + 1], vz = P[d + 2] - P[a + 2];
        const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
        for (const v of [a, b, d]) { const m = acc.get(v); if (m) { m[0] += n[0]; m[1] += n[1]; m[2] += n[2]; } else acc.set(v, [...n]); }
      }
      for (const [v, n] of acc) {
        const l = Math.hypot(n[0], n[1], n[2]);
        if (l < 1e-10 || Math.abs(k.nor[v + 1]) > 120) continue;
        for (let j = 0; j < 3; j++) k.nor[v + j] = Math.round((n[j] / l) * 127);
      }
    }
  }
  done() {
    const w = this.water;
    for (const [k, from] of this.used) {
      if (w !== undefined && this.q) bake(k, from, (x, y, z) => {
        const h = y - w;
        if (h > 1.4) return [1, 1, 1];
        const reach = 0.45 + 0.6 * noise(x / 1.8, z / 1.8, this.seed), m = 1 - smooth(0, reach, h), wet = 1 - smooth(-0.1, 0.25, h);
        return [1 - 0.4 * m - 0.12 * wet, 1 - 0.38 * m - 0.1 * wet, 1 - 0.5 * m - 0.12 * wet];
      });
      k.u0 = 0; k.v0 = 0;
    }
  }
}

const axisAt = (x: number, z: number, dx: number, dz: number) => new Axis(new Line([[x, z], [x + dx, z + dz]]));


interface Face { P(u: number, y: number, out: number): V; N: V; U: V;   at?: (u: number) => Face }
const faceOf = (f: Frame, w = 0, dir = 1): Face => ({ P: (u, y, o) => f.P(u, y, w + dir * o), N: f.dir(dir), U: f.U });

const alongFace = (A: Axis, o: number, d: number, y0: (s: number) => number = () => 0): Face => {
  const at = (u: number): Face => { const m = A.side(u), a = A.at(u); return { P: (s, y, e) => A.P(s, o + d * e, y0(s) + y), N: [m[0] * d, 0, m[1] * d], U: [a[2], 0, a[3]], at }; };
  return at(A.len / 2);
};

function block(k: Kit, F0: Face, u0: number, u1: number, b0: number, b1: number, t0: number, t1: number, out: number, bev: number) {
  const F = F0.at ? F0.at((u0 + u1) / 2) : F0;
  const bv = Math.min(bev, (u1 - u0) / 4, Math.min(t0 - b0, t1 - b1) / 3);
  if (bv <= 0.002) return;
  let back = -0.01;
  if (F0.at) {
    const a = F.P(u0, 0, 0), b = F.P(u1, 0, 0);
    for (const t of [0.25, 0.5, 0.75]) {
      const m = F.P(lerp(u0, u1, t), 0, 0), e = (m[0] - lerp(a[0], b[0], t)) * F.N[0] + (m[2] - lerp(a[2], b[2], t)) * F.N[2];
      if (e > 0) { out = Math.max(out, e + 0.015); } else back = Math.min(back, e - 0.01);
    }
  }
  const I = [F.P(u0 + bv, b0 + bv, out), F.P(u1 - bv, b1 + bv, out), F.P(u1 - bv, t1 - bv, out), F.P(u0 + bv, t0 - bv, out)];
  const O = [F.P(u0, b0, back), F.P(u1, b1, back), F.P(u1, t1, back), F.P(u0, t0, back)];
  quadK(k, I, F.N, [0.9, 0.9, 1.06, 1.06]);
  const D: V[] = [DOWN, F.U, UP, [-F.U[0], 0, -F.U[2]]];
  for (let e = 0; e < 4; e++) {
    const j = (e + 1) % 4, m = e === 2 ? 1.12 : e === 0 ? 0.7 : 0.9;
    quadK(k, [O[e], O[j], I[j], I[e]], [F.N[0] + D[e][0], D[e][1], F.N[2] + D[e][2]], [0.6, 0.6, m, m]);
  }
}

function masonry(c: Ctx, F: Face, u0: number, u1: number, lo: (u: number) => number, hi: (u: number) => number, style: MasonryStyle, look: Fin, shade: (u: number, y: number) => number = () => 1, salt = 0, size = 1) {
  const at = F.P((u0 + u1) / 2, 0, 0), k = c.fine(at[0], at[2])?.k;
  if (!k) return;
  let y0 = Infinity, y1 = -Infinity;
  const n = Math.max(2, Math.ceil((u1 - u0) / 0.5));
  for (let i = 0; i <= n; i++) { const u = lerp(u0, u1, i / n); y0 = Math.min(y0, lo(u)); y1 = Math.max(y1, hi(u)); }
  if (y1 - y0 < 0.05) return;
  const ledge = style === 'ledge', area = (u1 - u0) * (y1 - y0), big = (area > 80 ? 1.35 : 1) * size * (y1 - y0 < 0.7 ? 0.6 : 1);
  const su = k.u0, sv = k.v0;
  let y = y0, row = 0;
  while (y < y1 - 0.03 && row < 200) {
    const ch = (ledge ? 0.14 + c.rnd(row, 100 + salt) * 0.18 : 0.4) * big, g = ledge ? 0.014 : 0.008;
    let u = u0 - (row % 2) * 0.3, j = 0;
    while (u < u1 - 0.04) {
      const key = row * 131 + j * 7 + salt * 1009;
      let l = (ledge ? 0.6 + c.rnd(key, 1) * 1.2 : 1.0 + (c.rnd(key, 1) - 0.5) * 0.3) * big;
      if (u1 - (u + l) < 0.3 || (u1 - u0 < 1.2)) l = u1 - u;
      let a = Math.max(u0, u) + g, b = Math.min(u1, u + l) - g;
      u += l; j++;
      if (b - a < 0.08) continue;
      const fits = (x: number) => Math.min(y + ch, hi(x)) - Math.max(y, lo(x)) > 0.05;
      if (!fits(a) && !fits(b) && !fits((a + b) / 2)) continue;
      for (let i = 0; i < 8 && !fits(a); i++) a += (b - a) / 6;
      for (let i = 0; i < 8 && !fits(b); i++) b -= (b - a) / 6;
      const b0 = Math.max(y + g, lo(a)), b1 = Math.max(y + g, lo(b)), t0 = Math.min(y + ch - g, hi(a)), t1 = Math.min(y + ch - g, hi(b));
      if (b - a < 0.08 || t0 - b0 < 0.04 || t1 - b1 < 0.04) continue;
      const tone = ledge ? 0.8 + c.rnd(key, 2) * 0.36 : 0.92 + c.rnd(key, 2) * 0.16;
      apply(k, look, tone * shade((a + b) / 2, (b0 + t0) / 2));
      k.u0 = c.rnd(key, 3) * 7; k.v0 = c.rnd(key, 4) * 7;
      block(k, F, a, b, b0, b1, t0, t1, ledge ? 0.02 + c.rnd(key, 5) * 0.06 : 0.015, ledge ? 0.025 : 0.015);
    }
    y += ch; row++;
  }
  k.u0 = su; k.v0 = sv;
}
const coursed = (c: Ctx, m: MasonryStyle) => c.q === 2 && (m === 'ledge' || m === 'ashlar');
const backing = (c: Ctx, m: MasonryStyle, look: Fin): Fin => (m === 'ledge' && look.id === 'tinted' ? RUBBLE : coursed(c, m) ? { ...look, k: (look.k ?? 1) * 0.85 } : look);

function wallFace(c: Ctx, f: Frame, u0: number, u1: number, w: number, dir: number, ground: (u: number) => number, top: (u: number) => number, m: MasonryStyle, look: Fin, o: { cover?: (u: number) => number; stains?: Stain[]; panels?: Recess[]; lip?: number; salt?: number; ties?: boolean } = {}) {
  const W = new Wall({ f, u0, u1, w, dir, ground, top, look: backing(c, m, look), seed: c.seed + (o.salt ?? 0), q: Math.min(c.q, 1), lip: o.lip ?? 0.6, crown: 0.8, cover: o.cover, stains: c.q === 2 ? o.stains?.slice(0, 3) : undefined, panels: o.panels });
  W.draw(c.big.k);
  if (coursed(c, m)) masonry(c, faceOf(f, w, dir), u0, u1, (u) => ground(u) - 0.15, top, m, look, (u, y) => W.tone(u, y)[1], o.salt ?? 0);
  else if (m === 'concrete' && o.ties !== false) {
    const p = f.xz((u0 + u1) / 2), F = c.fine(p[0], p[1]);
    if (F && top((u0 + u1) / 2) - ground((u0 + u1) / 2) > 1) W.ties(F, 0.75, 0.6);
  }
  return W;
}


export interface DeckOptions {
  style?: DeckStyle;
  finish?: BridgeFinish;
  frame?: BridgeFinish;
  kerb?: number;
  from?: number; to?: number;
  surfaceOnly?: boolean;
}

function thinOut(A: Axis, ss: number[], gap: number) {
  if (ss.length < 4) return ss;
  const out = [ss[0]];
  for (let i = 1; i < ss.length - 1; i++) {
    const a = A.at(ss[i] - 0.01), b = A.at(ss[i] + 0.01);
    if (ss[i] - out[out.length - 1] >= gap || a[2] * b[2] + a[3] * b[3] < 0.9) out.push(ss[i]);
  }
  out.push(ss[ss.length - 1]);
  return out;
}

function along(c: Ctx, S: BridgeSpan, a: number, b: number, step = 3) {
  if (S.shaped) return S.axis.stations(a, b, c.q === 2 ? 0.5 : c.q ? 0.8 : 1.6);
  const ss = S.stations(a, b, c.q === 2 ? step : c.q ? step * 2 : step * 4);
  if (!S.A.straight) return c.q === 2 ? ss : thinOut(S.A, ss, c.q ? 1 : 2.5);
  if (ss.length <= 2) return ss;
  const y0 = S.deck(a), y1 = S.deck(b);
  return ss.some((s) => Math.abs(S.deck(s) - lerp(y0, y1, (s - a) / (b - a))) > 0.015) ? ss : [a, b];
}
const sides = (S: BridgeSpan) => ([-1, 1] as const).map((d, i) => ({ d, i, w: S.half[i], out: S.out[i], runs: S.runs[i] }));

function surface(c: Ctx, S: BridgeSpan, style: DeckStyle, a: number, b: number, look?: Fin) {
  const lo = -S.half[0], hi = S.half[1], W = hi - lo;
  const lift = S.keepSurface ? 0.012 : 0;
  if (style === 'plank' || style === 'trestle') style = 'timber';
  if (S.keepSurface && style !== 'timber' && style !== 'pavers' && !look) return;
  const base = look ?? (style === 'timber' ? WOOD : style === 'pavers' ? fin('tinted', 0xb0a596, 1.05, 0.3) : FLOOR);
  const k = c.big.k;
  const sheet = (kk: Kit, f: Fin, h: number, mul = 1) => {
    apply(kk, f, mul);
    const ss = S.stations(a, b, c.q === 2 ? 1.5 : 6), cols = c.q === 2 ? 4 : 1;
    for (let i = 1; i < ss.length; i++) for (let j = 0; j < cols; j++) {
      const s0 = ss[i - 1], s1 = ss[i], o0 = lerp(lo, hi, j / cols), o1 = lerp(lo, hi, (j + 1) / cols);
      const m = (s: number, o: number) => { const e = Math.min(o - lo, hi - o); return (0.86 + 0.16 * smooth(0, 0.8, e)) * (0.95 + 0.1 * noise(s / 3, o / 2, c.seed)); };
      quadK(kk, [S.P(s0, o0, h), S.P(s1, o0, h), S.P(s1, o1, h), S.P(s0, o1, h)], UP, [m(s0, o0), m(s1, o0), m(s1, o1), m(s0, o1)]);
    }
  };
  if (style === 'timber' || style === 'pavers') {
    const wood = style === 'timber';
    if (c.q < 2) { sheet(k, base, lift + 0.01); return; }
    sheet(k, base, lift - (S.keepSurface ? 0.008 : 0.025), 0.4);
    const pitch = wood ? 0.15 : 0.6, n = Math.max(1, Math.round((b - a) / pitch)), L = (b - a) / n, gap = wood ? 0.006 : 0.008;
    for (let i = 0; i < n; i++) {
      const s0 = a + i * L + gap, s1 = a + (i + 1) * L - gap, F = c.fineAt(s0)!, kk = F.k;
      const across = wood ? 1 : Math.max(1, Math.round(W / 0.9)), cuts = [lo];
      for (let j = 1; j <= across; j++) { const o = lo + ((j - (i % 2) * 0.5) * W) / across; if (o > lo + 0.1 && o < hi - 0.1) cuts.push(o); }
      cuts.push(hi);
      for (let j = 1; j < cuts.length; j++) {
        const key = i * 17 + j, r = c.rnd(key, 31);
        apply(kk, base, (wood ? 0.82 : 0.9) + r * (wood ? 0.34 : 0.2));
        kk.u0 = r * 7; kk.v0 = c.rnd(key, 32) * 7;
        const o0 = cuts[j - 1] + (wood ? 0 : gap), o1 = cuts[j] - (wood ? 0 : gap), h = lift + 0.012 + (c.rnd(key, 33) - 0.5) * 0.004;
        const sub = wood ? [o0, lerp(o0, o1, 0.25), lerp(o0, o1, 0.75), o1] : [o0, o1];
        const m = (o: number) => (wood ? 0.8 + 0.3 * smooth(0, W * 0.3, Math.min(o - lo, hi - o)) : 1);
        for (let e = 1; e < sub.length; e++) plank(kk, S, s0, s1, sub[e - 1], sub[e], h, m(sub[e - 1]), m(sub[e]));
      }
      kk.v0 = 0;
    }
    return;
  }
  sheet(k, base, lift);
  if (c.q === 2) {
    const n = Math.max(1, Math.round((b - a) / (style === 'precast' ? 6 : 3)));
    for (let i = 1; i < n; i++) {
      const s = lerp(a, b, i / n), kk = c.fineAt(s)!.k;
      apply(kk, base, 0.45);
      quadK(kk, [S.P(s - 0.008, lo, lift + 0.004), S.P(s + 0.008, lo, lift + 0.004), S.P(s + 0.008, hi, lift + 0.004), S.P(s - 0.008, hi, lift + 0.004)], UP, [1, 1, 1, 1]);
    }
  }
}

function plank(k: Kit, S: BridgeSpan, s0: number, s1: number, o0: number, o1: number, h: number, m0: number, m1: number) {
  const f = S.A.at(s0), e = 0.01, c = k.c, i0 = k.n;
  const rows: [number, number, number, number][] = [[s0, -0.02, -0.7, 0.55], [s0 + e, 0, 0, 1], [s1 - e, 0, 0, 1], [s1, -0.02, 0.7, 0.55]];
  for (const [s, dh, t, q] of rows) for (const [o, m] of [[o0, m0], [o1, m1]]) {
    const p = S.P(s, o, h + dh), id = k.v(p[0], p[1], p[2], f[2] * t, t ? 0.71 : 1, f[3] * t, o, s) * 4;
    for (let j = 0; j < 3; j++) k.col[id + j] = Math.min(255, c[j] * q * m);
  }
  for (let r = 0; r < 3; r++) { const A = i0 + r * 2; k.idx.push(A, A + 1, A + 3, A, A + 3, A + 2); }
}

function deck(c: Ctx, S: BridgeSpan, o: In<DeckOptions>) { c.warped(() => deckBody(c, S, o)); }
function deckBody(c: Ctx, S: BridgeSpan, o: In<DeckOptions>) {
  const style = o.style ?? 'concrete', a = o.from ?? 0, b = o.to ?? S.len, D = S.depth;
  surface(c, S, style, a, b, o.finish);
  const lo = -S.out[0], hi = S.out[1], W = hi - lo, y = S.deck, ss = along(c, S, a, b);
  const wood = style === 'timber', steel = style === 'steel', planked = style === 'plank' || style === 'trestle';
  const body = o.frame ?? (wood ? OLDWOOD : steel ? STEEL : CONC);
  const kerb = o.kerb ?? (wood ? 0 : 0.08);
  for (const sd of sides(S)) for (const [r0, r1] of sd.runs) {
    const s0 = Math.max(a, r0), s1 = Math.min(b, r1);
    if (s1 - s0 < 0.1 || sd.out - sd.w < 0.02) continue;
    if (planked) c.big.use(o.finish ?? WOOD, 0.95).run(along(c, S, s0, s1), sided(sd.d, sd.w, rect(0, sd.out - sd.w, -0.05, S.lift + 0.012, 0, 0.7, 1.05)), y);
    else if (wood) c.big.use(o.finish ?? WOOD, 0.95).run(along(c, S, s0, s1), sided(sd.d, sd.w, rect(0, sd.out - sd.w, -0.05, S.lift + 0.012 + kerb, c.q === 2 ? 0.01 : 0, 0.7, 1.05)), y);
    else c.big.use(style === 'pavers' ? LIME_TOP : CAST).run(along(c, S, s0, s1), sided(sd.d, sd.w, rect(0, sd.out - sd.w, -0.12, S.lift + Math.max(0.012, kerb), c.q === 2 ? 0.02 : 0, 0.75, 1.08)), y);
  }
  if (o.surfaceOnly) return;
  const top = S.keepSurface ? -0.05 : -0.03;
  const f0 = Math.max(a, S.open[0] - 0.5), f1 = Math.min(b, S.open[1] + 0.5), run = along(c, S, f0, f1);
  if (style === 'plank') {
    const fr = o.frame ?? STEEL;
    c.big.use(OLDWOOD, 0.6).run(ss, rect(lo + 0.02, hi - 0.02, -0.06, top), y, false);
    for (const q of [lo + 0.08, hi - 0.08]) c.big.use(fr).run(run, rect(q - 0.06, q + 0.06, -D, -0.06, c.q === 2 ? 0.012 : 0, 0.7, 1), y);
    if (c.q) { const m = Math.max(1, Math.round((f1 - f0) / 1.5)); for (let i = 0; i <= m; i++) { const s = lerp(f0, f1, i / m); c.big.use(fr, 0.7).box(s, (lo + hi) / 2, y(s) - D + 0.03, y(s) - 0.06, 0.1, W - 0.2); } }
  } else if (style === 'trestle') {
    const fr = o.frame ?? RUST, mid = (lo + hi) / 2, tie = 0.2;
    c.big.use(OLDWOOD, 0.5).run(ss, rect(lo + 0.02, hi - 0.02, -0.07, top), y, false);
    for (const q of [mid - W * 0.28, mid + W * 0.28]) {
      c.big.use(fr).run(run, ibeam(q, 0.36, -D, -0.07 - tie, 0.04, 0.03, !c.q), y);
      if (c.q) for (let s = f0 + 0.3; s < f1 - 0.2; s += 1.2) {
        const T = c.q === 2 ? c.fineAt(s, q)! : c.mid;
        T.use(fr, 1.15).box(s, q, y(s) - D + 0.04, y(s) - 0.11 - tie, 0.03, 0.32, 0, false);
        if (c.q === 2) for (const d of [-1, 1]) if ((q - mid) * d > 0) for (let h = -D + 0.2; h < -0.15 - tie; h += 0.3) T.use(fr, 1.5).rivet(S.P(s + 0.08, q + d * 0.016, h), T.out(s, d), 0.02);
      }
    }
    if (c.q) {
      const n = Math.round((b - a) / (c.q === 2 ? 0.4 : 0.8));
      for (let i = 0; i < n; i++) {
        const s = lerp(a, b, (i + 0.5) / n), e = (c.rnd(i, 44) - 0.5) * 0.08, T = c.q === 2 && i % 2 ? c.fineAt(s)! : c.mid;
        T.use(OLDWOOD, 0.6 + c.rnd(i, 45) * 0.35).box(s, mid, y(s) - 0.07 - tie, y(s) - 0.07, 0.22, W + 0.5 + e);
      }
      for (let s = f0 + 1.5; s < f1 - 1; s += 3) c.mid.use(fr, 0.7).box(s, mid, y(s) - D + 0.1, y(s) - 0.2 - tie, 0.03, W * 0.56);
    } else c.big.use(OLDWOOD, 0.7).run(ss, rect(lo - 0.25, hi + 0.25, -0.07 - tie, -0.07), y, false);
  } else if (wood || steel) {
    const sl = wood ? 0.05 : 0.18;
    if (wood) c.big.use(OLDWOOD, 0.6).run(ss, rect(lo + 0.02, hi - 0.02, -sl - 0.01, top), y, false);
    else c.big.use(CONC, 0.9).run(ss, rect(lo, hi, -sl, top, c.q ? 0.02 : 0, 0.6, 1), y);
    const n = Math.max(2, Math.round(W / (wood ? 0.6 : 1.2)) + 1), inset = wood ? 0.1 : 0.3;
    for (let i = 0; i < n; i++) {
      const outer = i === 0 || i === n - 1;
      if (!c.q && !outer) continue;
      const q = lerp(lo + inset, hi - inset, i / (n - 1));
      c.big.use(body, (outer ? 1.05 : 0.7) * (0.92 + c.rnd(i, 40) * 0.16));
      if (wood) c.big.run(run, rect(q - 0.06, q + 0.06, -D, -sl, c.q === 2 && outer ? 0.01 : 0, 0.7, 0.95), y);
      else c.big.run(run, ibeam(q, 0.22, -D, -sl, 0.022, 0.016, !c.q), y);
    }
    if (c.q) {
      const m = Math.max(1, Math.round((S.open[1] - S.open[0]) / (wood ? 2.4 : 3)));
      for (let i = 1; i < m; i++) {
        const s = lerp(S.open[0], S.open[1], i / m), Y = y(s);
        c.big.use(body, 0.65).box(s, (lo + hi) / 2, Y - D + 0.04, Y - sl - 0.02, wood ? 0.05 : 0.02, W - 2 * inset);
      }
    }
    if (steel && c.q === 2) for (const sd of sides(S)) {
      const q = sd.d * (sd.out - inset);
      for (let s = S.open[0] + 0.1; s < S.open[1]; s += 1.5) c.fineAt(s, q)!.use(body, 1.3).box(s, q + sd.d * 0.055, y(s) - D + 0.02, y(s) - sl - 0.02, 0.016, 0.1);
    }
  } else if (style === 'precast' && c.q) {
    const n = Math.max(2, Math.round(W / 1.2));
    for (let i = 0; i < n; i++) c.big.use(body, 0.95 + c.rnd(i, 41) * 0.1).run(ss, rect(lerp(lo, hi, i / n) + 0.006, lerp(lo, hi, (i + 1) / n) - 0.006, -D, top, 0.035, 0.65, 0.95), y);
  } else {
    c.big.use(body).run(ss, rect(lo, hi, -D, top, c.q ? 0.03 : 0, 0.62, 1), y);
  }
  for (const [s0, s1] of [[a, Math.min(b, S.open[0])], [Math.max(a, S.open[1]), b]]) {
    if (s1 - s0 < 0.3) continue;
    const st = S.stations(s0, s1, 1.5);
    if (!st.some((s) => y(s) - Math.min(S.g(s, lo), S.g(s, hi)) > 0.15)) continue;
    c.big.use(wood || steel || planked ? CONC : body, 0.85).loft(st, (s) => {
      const g = Math.min(-D, Math.min(S.g(s, lo), S.g(s, hi), S.g(s)) - y(s) - 0.4);
      return rect(lo + 0.03, hi - 0.03, g, wood || planked ? -0.06 : -0.1, 0, 0.6, 0.9);
    }, y, { caps: true });
  }
}

export function drawDeck(target: BridgeTarget, span: SpanSpec | BridgeSpan, o: DeckOptions = {}) {
  const S = bridgeSpan(span), c = new Ctx(target, S.A, S.seed, S.water);
  deck(c, S, norm(o)); c.done();
}


export interface FasciaOptions {
  style?: FasciaStyle;
  finish?: BridgeFinish;
  trim?: BridgeFinish;
  top?: number; bottom?: number;
  sides?: (-1 | 1)[];
  spouts?: boolean;
}

function fascia(c: Ctx, S: BridgeSpan, o: In<FasciaOptions>) { c.warped(() => fasciaBody(c, S, o)); }
function fasciaBody(c: Ctx, S: BridgeSpan, o: In<FasciaOptions>) {
  const style = o.style ?? 'moulded';
  if (style === 'none') return;
  const y = S.deck, top = o.top !== undefined ? o.top + (o.top > 0 ? S.lift : 0) : -0.04, bot = o.bottom ?? -S.depth, H = top - bot, ch = c.q === 2 ? 0.02 : 0;
  if (H < 0.05) return;
  for (const sd of sides(S)) {
    if (o.sides && !o.sides.includes(sd.d)) continue;
    for (const [a, b] of sd.runs) {
      if (b - a < 0.3) continue;
      const ss = along(c, S, a, b), sec = (r: number[][]) => sided(sd.d, sd.out, r), d = sd.d, O = d * sd.out;
      switch (style) {
        case 'plain':
          c.big.use(o.finish ?? CAST).run(ss, sec(rect(-0.05, 0.03, bot, top, ch, 0.8, 1.08)), y); break;
        case 'moulded': {
          const lip = Math.min(0.14, H * 0.4);
          c.big.use(o.finish ?? CONC, 0.95).run(ss, sec(rect(-0.05, 0.015, bot, top - lip, ch, 0.75, 0.85)), y);
          c.big.use(o.trim ?? CAST).run(ss, sec(!c.q ? rect(-0.05, 0.07, top - lip, top) : [[-0.05, top - lip, 0.6], [0.04, top - lip, 0.7], [0.07, top - lip + 0.03, 1], [0.07, top - 0.02, 1.08], [0.05, top, 1.12], [-0.05, top, 1.1]]), y);
          if (c.q && H > 0.35) c.big.use(o.trim ?? CAST, 0.95).run(ss, sec(rect(-0.05, 0.04, bot, bot + 0.07, ch * 0.6, 0.75, 1.05)), y);
          break;
        }
        case 'panel': {
          const look = o.finish ?? CONC;
          c.big.use(look, 0.9).run(ss, sec(rect(-0.05, 0.01, bot, top, 0, 0.75, 0.95)), y);
          if (!c.q) break;
          const fr = Math.min(0.1, H * 0.22), n = Math.max(1, Math.round((b - a) / 3));
          c.big.use(o.trim ?? CAST);
          c.big.run(ss, sec(rect(0, 0.05, top - fr, top, ch * 0.6, 0.8, 1.1)), y);
          c.big.run(ss, sec(rect(0, 0.05, bot, bot + fr, ch * 0.6, 0.8, 1.1)), y);
          for (let i = 0; i <= n; i++) { const s = clamp(lerp(a, b, i / n), a + 0.08, b - 0.08); c.big.box(s, O + d * 0.025, y(s) + bot + fr, y(s) + top - fr, 0.16, 0.05, 0.01, false); }
          break;
        }
        case 'ledge': case 'ashlar': {
          const look = o.finish ?? LIME, lip = Math.min(0.1, H * 0.3);
          c.big.use(o.trim ?? LIME_TOP).run(ss, sec(rect(-0.05, 0.09, top - lip, top, ch, 0.7, 1.1)), y);
          c.big.use(backing(c, style, look)).run(ss, sec(rect(-0.05, 0.01, bot, top - lip, 0, 0.8, 0.95)), y);
          if (coursed(c, style)) {
            masonry(c, alongFace(S.A, O + d * 0.01, d, y), a, b, () => bot, () => top - lip, style, look, (_u, h) => lerp(1, 0.85, smooth(top - lip - 0.15, top - lip, h)), sd.i);
          }
          break;
        }
        case 'channel': {
          const look = o.finish ?? STEEL, t = 0.025;
          c.big.use(look).run(ss, sec(c.q ? [[-0.02, bot, 0.8], [0.08, bot, 0.9], [0.08, bot + t, 1.1], [0.005, bot + t, 0.7], [0.005, top - t, 0.65], [0.08, top - t, 0.9], [0.08, top, 1.1], [-0.02, top, 1]] : rect(-0.02, 0.06, bot, top)), y);
          if (c.q === 2) for (let s = a + 0.4; s < b - 0.2; s += 1.2) {
            const F = c.fineAt(s, O)!;
            F.use(look, 1.25).box(s, O + d * 0.04, y(s) + bot + t, y(s) + top - t, 0.016, 0.075);
            for (const h of [0.3, 0.7]) F.use(look, 1.6).rivet(S.P(s + 0.12, O + d * 0.006, lerp(bot, top, h)), F.out(s, d), 0.016);
          }
          break;
        }
        case 'board': {
          const look = o.finish ?? WOOD, rows = Math.max(1, Math.round(H / 0.24));
          for (let i = 0; i < rows; i++) {
            if (!c.q && i) break;
            c.big.use(look, 0.88 + c.rnd(i + sd.i * 9, 50) * 0.2).run(ss, sec(rect(-0.02, 0.03, lerp(bot, top, i / rows) + 0.004, c.q ? lerp(bot, top, (i + 1) / rows) - 0.004 : top, ch * 0.5, 0.75, 1.08)), y);
          }
          break;
        }
        default: { const never: never = style; void never; }
      }
      if (o.spouts && c.q) {
        const L = S.open[1] - S.open[0], n = Math.max(1, Math.round(L / 6));
        for (let i = 0; i < n; i++) {
          const s = lerp(S.open[0], S.open[1], (i + 0.5) / n);
          if (s < a || s > b) continue;
          c.mid.use(IRON).box(s, O + d * 0.1, y(s) - 0.2, y(s) - 0.1, 0.16, 0.24, 0.01);
          c.mid.use(DARK).box(s, O + d * 0.222, y(s) - 0.18, y(s) - 0.12, 0.11, 0.006);
        }
      }
    }
  }
}

export function drawFascia(target: BridgeTarget, span: SpanSpec | BridgeSpan, o: FasciaOptions = {}) {
  const S = bridgeSpan(span), c = new Ctx(target, S.A, S.seed, S.water);
  fascia(c, S, norm(o)); c.done();
}


export interface ArchOptions {
  style?: MasonryStyle;
  finish?: BridgeFinish;
  trim?: BridgeFinish;
  openings?: [number, number][];
  crown?: number;
  spring?: number;
  shape?: 'segmental' | 'ellipse' | 'round';
  ring?: number;
  foot?: number;
  pilasters?: number[];
  course?: number;
  frame?: BridgeFinish;
  sides?: (-1 | 1)[];
}

function archCurve(a: number, b: number, spring: number, crown: number, shape: 'segmental' | 'ellipse' | 'round', n: number) {
  const m = (a + b) / 2, hw = (b - a) / 2;
  let rise = Math.max(0.15, crown - spring);
  if (shape === 'round') rise = Math.min(hw, rise);
  const sp = crown - rise, out: { s: number; y: number; ns: number; ny: number }[] = [];
  const circ = shape !== 'ellipse', R = (hw * hw + rise * rise) / (2 * rise), th = Math.asin(clamp(hw / R, 0, 1)), cy = crown - R;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    if (circ && rise <= hw) { const an = lerp(-th, th, t); out.push({ s: m + R * Math.sin(an), y: cy + R * Math.cos(an), ns: Math.sin(an), ny: Math.cos(an) }); }
    else {
      const an = lerp(-Math.PI / 2, Math.PI / 2, t), s = Math.sin(an), yy = Math.cos(an), l = Math.hypot(s / hw, yy / rise);
      out.push({ s: m + hw * s, y: sp + rise * yy, ns: s / hw / l, ny: yy / rise / l });
    }
  }
  return out;
}
type Curve = ReturnType<typeof archCurve>;
const curveY = (C: Curve, s: number) => {
  for (let i = 1; i < C.length; i++) if (s <= C[i].s) return lerp(C[i - 1].y, C[i].y, clamp((s - C[i - 1].s) / (C[i].s - C[i - 1].s || 1), 0, 1));
  return C[C.length - 1].y;
};

function archRing(c: Ctx, F0: Face, C: Curve, ring: number, style: MasonryStyle, look: Fin, limit: (u: number) => number, salt = 0) {
  const k = c.big.k, stone = style !== 'concrete', out = stone ? 0.06 : 0.05;
  const rough = style === 'rubble' || style === 'ledge';
  for (let i = 1; i < C.length; i++) {
    const A = C[i - 1], B = C[i], F = F0.at ? F0.at(A.s) : F0, key = i === Math.ceil(C.length / 2) && stone;
    const g = stone && c.q ? 0.006 : 0;
    const r = ring * (key ? 1.25 : rough ? 0.92 + c.rnd(i, 60 + salt) * 0.16 : 1), e = out + (key ? 0.03 : rough ? c.rnd(i, 61 + salt) * 0.03 : 0);
    const at = (P: Curve[0], Q: Curve[0], d: number, o: number, shrink = g) => {
      const u = lerp(P.s, Q.s, shrink * 4) + P.ns * d, yy = lerp(P.y, Q.y, shrink * 4) + P.ny * d;
      return F.P(u, Math.min(yy, limit(u)), o);
    };
    apply(k, look, stone ? 0.86 + c.rnd(i, 62 + salt) * 0.26 : 1);
    if (stone) k.u0 = c.rnd(i, 63) * 5;
    const q = [at(A, B, 0, e), at(B, A, 0, e), at(B, A, r, e), at(A, B, r, e)];
    const w = [at(A, B, 0, -0.02, 0), at(B, A, 0, -0.02, 0), at(B, A, r, -0.02, 0), at(A, B, r, -0.02, 0)];
    quadK(k, q, F.N, [0.88, 0.88, 1.08, 1.08]);
    const rad = (sg: number): V => [F.U[0] * A.ns * sg + F.N[0] * 0.3, A.ny * sg, F.U[2] * A.ns * sg + F.N[2] * 0.3];
    quadK(k, [w[0], w[1], q[1], q[0]], rad(-1), [0.65, 0.65, 0.8, 0.8]);
    quadK(k, [w[3], w[2], q[2], q[3]], rad(1), [0.8, 0.8, 1.1, 1.1]);
    if (g && c.q === 2) {
      const tg = (sg: number): V => [F.U[0] * A.ny * sg + F.N[0] * 0.3, -A.ns * sg, F.U[2] * A.ny * sg + F.N[2] * 0.3];
      quadK(k, [w[0], w[3], q[3], q[0]], tg(-1), [0.55, 0.55, 0.85, 0.85]);
      quadK(k, [w[1], w[2], q[2], q[1]], tg(1), [0.55, 0.55, 0.85, 0.85]);
    }
  }
  k.u0 = 0;
}

function vault(c: Ctx, k: Kit, F: Face, C: Curve, depth: number, look: Fin, foot?: number, closed = false) {
  apply(k, look);
  const cols = c.q ? (closed ? [0, 0.15, 0.5, 1] : [0, 0.2, 0.5, 0.8, 1]) : [0, 1];
  const m = (t: number) => (closed ? lerp(0.75, 0.12, smooth(0, 0.8, t)) : lerp(0.8, 0.45, Math.sin(t * Math.PI)));
  for (let i = 1; i < C.length; i++) {
    const A = C[i - 1], B = C[i], N = [-F.U[0] * (A.ns + B.ns) * 0.5, -(A.ny + B.ny) * 0.5, -F.U[2] * (A.ns + B.ns) * 0.5];
    for (let j = 1; j < cols.length; j++) {
      const t0 = cols[j - 1], t1 = cols[j];
      quadK(k, [F.P(A.s, A.y, -depth * t0), F.P(B.s, B.y, -depth * t0), F.P(B.s, B.y, -depth * t1), F.P(A.s, A.y, -depth * t1)], N, [m(t0), m(t0), m(t1), m(t1)]);
    }
  }
  if (foot !== undefined) for (const [P, sg] of [[C[0], 1], [C[C.length - 1], -1]] as const) {
    if (P.y - foot < 0.02) continue;
    for (let j = 1; j < cols.length; j++) {
      const t0 = cols[j - 1], t1 = cols[j];
      quadK(k, [F.P(P.s, foot, -depth * t0), F.P(P.s, P.y, -depth * t0), F.P(P.s, P.y, -depth * t1), F.P(P.s, foot, -depth * t1)], [F.U[0] * sg, 0, F.U[2] * sg], [m(t0) * 0.85, m(t0), m(t1), m(t1) * 0.85]);
    }
  }
}

function archPlan(S: BridgeSpan, o: In<ArchOptions>) {
  const ops = o.openings ?? [S.open];
  return ops.map(([a, b]) => {
    const m = (a + b) / 2, L = b - a, top = Math.min(S.deck(a), S.deck(m), S.deck(b));
    const ring = o.ring ?? clamp(L / 14, 0.3, 0.6);
    const crown = o.crown ?? top - 0.2 - ring * 0.8;
    const bed = Math.min(S.g(m), S.g(a + 0.2), S.g(b - 0.2));
    const shape = o.shape ?? 'segmental';
    const rise = shape === 'round' ? L / 2 : clamp(L * (shape === 'ellipse' ? 0.3 : 0.22), 0.4, 4);
    const spring = o.spring ?? Math.max(crown - rise, Math.min(crown - 0.3, (S.water ?? bed) + 0.2));
    return { a, b, ring, crown, spring, shape, foot: o.foot ?? Math.min(bed, spring) - 0.6 };
  });
}

function archEnds(S: BridgeSpan): [number, number] {
  let a = 0, b = S.len;
  while (a > -5 && S.deck(0) - S.g(a) > 0.4) a -= 0.5;
  while (b < S.len + 5 && S.deck(S.len) - S.g(b) > 0.4) b += 0.5;
  return [a, b];
}

function arch(c: Ctx, S: BridgeSpan, o: In<ArchOptions>) { c.warped(() => archBody(c, S, o)); }
function archBody(c: Ctx, S: BridgeSpan, o: In<ArchOptions>) {
  const style = o.style ?? 'concrete', look = o.finish ?? bodyOf(style), trim = o.trim ?? (style === 'rubble' ? fin('tinted', 0xa89c88, 1.05, 0.45) : capOfStyle(style));
  const plan = archPlan(S, o), lo = -S.out[0], hi = S.out[1];
  const [e0, e1] = archEnds(S);
  const top = (s: number) => S.deck(s) - 0.16;
  const curves = plan.map((p) => {
    const L = p.b - p.a, n = c.q === 2 ? clamp(Math.round((L * 1.2) / (style === 'concrete' ? 0.6 : 0.42)) | 1, 9, 41) : c.q ? 11 : 6;
    return archCurve(p.a, p.b, p.spring, p.crown, p.shape, n);
  });
  const foot = Math.min(...plan.map((p) => p.foot));
  for (const sd of sides(S)) {
    if (o.sides && !o.sides.includes(sd.d)) continue;
    const d = sd.d, O = d * sd.out, F = alongFace(S.A, O, d);
    const k = apply(c.big.k, backing(c, style, look));
    const strip = (u0: number, u1: number, y0: number, y1: number) => {
      if (u1 - u0 < 1e-3) return;
      const N = F.at!((u0 + u1) / 2).N, t0 = Math.max(y0, top(u0)), t1 = Math.max(y1, top(u1));
      const n = c.q ? Math.max(1, Math.ceil((u1 - u0) / 1.5)) : 1;
      for (let i = 0; i < n; i++) {
        const a = lerp(u0, u1, i / n), b = lerp(u0, u1, (i + 1) / n), A = lerp(y0, y1, i / n), B = lerp(y0, y1, (i + 1) / n), TA = lerp(t0, t1, i / n), TB = lerp(t0, t1, (i + 1) / n);
        const m = (u: number) => 0.92 + 0.14 * noise(u / 2.5, d * 3, c.seed);
        quadK(k, [F.P(a, A, 0), F.P(b, B, 0), F.P(b, TB, 0), F.P(a, TA, 0)], N, [0.9 * m(a), 0.9 * m(b), m(b), m(a)]);
      }
    };
    let u = e0;
    plan.forEach((p, i) => {
      const C = curves[i];
      strip(u, p.a, foot, foot);
      for (let j = 1; j < C.length; j++) strip(C[j - 1].s, C[j].s, C[j - 1].y, C[j].y);
      u = p.b;
    });
    strip(u, e1, foot, foot);
    const low = (s: number) => Math.max(foot, Math.min(S.g(s, O), top(s)) - 0.15);
    if (coursed(c, style)) {
      let v = e0;
      plan.forEach((p, i) => {
        if (p.a - v > 0.2) masonry(c, F, v, p.a, low, top, style, look, undefined, sd.i * 10 + i, o.course);
        masonry(c, F, p.a, p.b, (s) => curveY(curves[i], s) + p.ring * 0.85, top, style, look, undefined, sd.i * 10 + i + 5, o.course);
        v = p.b;
      });
      if (e1 - v > 0.2) masonry(c, F, v, e1, low, top, style, look, undefined, sd.i * 10 + 9, o.course);
    }
    if (c.q) plan.forEach((p, i) => {
      archRing(c, F, curves[i], p.ring, style, trim, (s) => top(s) + 0.02, sd.i);
      if (p.spring - S.g(p.a + 0.2) > 0.5) for (const [s, sg] of [[p.a, -1], [p.b, 1]]) c.big.use(trim, 0.95).box(s + sg * 0.25, O, curves[i][0].y - 0.2, curves[i][0].y, 0.6, 0.16, 0.02);
    });
    for (const s of o.pilasters ?? []) {
      if (plan.some((p) => s > p.a - 0.6 && s < p.b + 0.6)) continue;
      const y0 = low(s) - 0.3, y1 = top(s);
      if (y1 - y0 < 0.3) continue;
      c.big.use(backing(c, style, look), 1.05).box(s, O + d * 0.12, y0, y1, 1.1, 0.3, 0, false);
      if (coursed(c, style)) masonry(c, alongFace(S.A, O + d * 0.27, d), s - 0.55, s + 0.55, () => y0 + 0.2, () => y1, style, look, () => 1.05, Math.round(s) + sd.i, o.course);
      c.big.use(trim).box(s, O + d * 0.05, y1 - 0.04, S.deck(s) + S.lift + 0.04, 1.25, 0.7, 0.03);
    }
    for (const [a, b] of sd.runs) c.big.use(trim).run(along(c, S, a, b), sided(d, sd.out, rect(-0.3, 0.1, -0.2, 0.02 + S.lift, c.q === 2 ? 0.03 : 0, 0.7, 1.1)), S.deck);
  }
  const V0: Face = { P: (u, y, e) => S.A.P(u, hi + e, y), N: c.big.out(S.len / 2, 1), U: c.big.fwd(S.len / 2) };
  plan.forEach((_p, i) => vault(c, c.big.k, V0, curves[i], hi - lo, o.frame ?? (style === 'ledge' ? RUBBLE : look), foot));
  for (const [a, b] of [[e0, 0], [S.len, e1]]) if (b - a > 0.1) c.big.use(look, 0.85).run([a, b], rect(lo, hi, -0.16, -0.06, 0, 0.8, 0.9), S.deck);
  const k = apply(c.big.k, look, 0.8);
  for (const [s, g] of [[e0, -1], [e1, 1]]) quadK(k, [S.A.P(s, lo, foot), S.A.P(s, hi, foot), S.A.P(s, hi, top(s)), S.A.P(s, lo, top(s))], c.big.fwd(s, g), [0.7, 0.7, 1, 1]);
}

export function drawArch(target: BridgeTarget, span: SpanSpec | BridgeSpan, o: ArchOptions = {}) {
  const S = bridgeSpan(span), c = new Ctx(target, S.A, S.seed, S.water);
  arch(c, S, norm(o)); c.done();
}


export interface AbutmentOptions {
  style?: MasonryStyle;
  finish?: BridgeFinish;
  trim?: BridgeFinish;
  cheek?: number;
  wing?: number;
  flare?: number;
  bearing?: 'pad' | 'steel' | 'none';
  depth?: number;
}

function wingWall(c: Ctx, a: XZ, b: XZ, toward: XZ, t0: number, t1: number, ground: (x: number, z: number) => number, m: MasonryStyle, look: Fin, trim: Fin, th: number, salt: number) {
  const f = Frame.between(a, b), L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (L < 0.3) return;
  const dir = -f.az * toward[0] + f.ax * toward[1] > 0 ? 1 : -1;
  const g = (u: number) => { const p = f.xz(u, dir * 0.3); return ground(p[0], p[1]); };
  const top = (u: number) => lerp(t0, t1, clamp(u / L, 0, 1));
  const cap = 0.12, bot = Math.min(g(0), g(L / 2), g(L)) - 0.6;
  wallFace(c, f, 0, L, 0, dir, g, (u) => top(u) - cap, m, look, { salt, stains: m === 'concrete' ? drips(0, L, (u) => top(u) - cap, c.seed + salt, 1.5) : undefined, ties: false });
  const k = apply(c.big.k, m === 'ledge' ? RUBBLE : look, 0.9), back = -dir * th;
  quadK(k, [f.P(0, bot, back), f.P(L, bot, back), f.P(L, t1 - cap, back), f.P(0, t0 - cap, back)], f.dir(-dir), [0.6, 0.6, 1, 1]);
  quadK(k, [f.P(L, bot, 0), f.P(L, bot, back), f.P(L, t1 - cap, back), f.P(L, t1 - cap, 0)], f.U, [0.6, 0.6, 1, 1]);
  f.prism(apply(c.big.k, trim), [[-0.05, t0 - cap], [L + 0.04, t1 - cap], [L + 0.04, t1], [-0.05, t0]], -dir * (th + 0.04), dir * 0.05);
}

function abutmentGeom(S: BridgeSpan, end: 0 | 1, o: In<AbutmentOptions>) {
  const g = end ? -1 : 1, s = S.open[end], a = S.A.at(s);
  const f = new Frame(a[0], a[1], a[3] * g, -a[2] * g);
  const U = (off: number) => (end ? off : -off);
  const cheek = o.cheek ?? 0.4, D = o.depth ?? S.depth, y = S.deck(s);
  const [i0, i1] = [U(-(S.width(s, -1) + S.edge)), U(S.width(s, 1) + S.edge)].sort((p, q) => p - q);
  let back = Math.max(0.8, end ? S.len - s : s);
  for (let e = 0; e < 6 && y - S.g(s - g * back) > 0.4; e += 0.5) back += 0.5;
  return { f, s, y, D, i0, i1, u0: i0 - cheek, u1: i1 + cheek, cheek, back, bed: y - D - (o.bearing === 'none' ? 0 : 0.06) };
}

function abutment(c: Ctx, S: BridgeSpan, end: 0 | 1, o: In<AbutmentOptions>) {
  const m = o.style ?? 'concrete', look = o.finish ?? bodyOf(m), trim = o.trim ?? capOfStyle(m);
  const { f, y, D, i0, i1, u0, u1, cheek, back, bed } = abutmentGeom(S, end, o);
  const g = (u: number, w = 0.3) => { const p = f.xz(u, w); return S.ground(p[0], p[1]); };
  const low = Math.min(g(u0), g(u1), g((u0 + u1) / 2)), foot = Math.min(low, bed) - 0.8, salt = end * 20;
  const steel = o.bearing === 'steel';
  const stains = c.q === 2 && m === 'concrete' ? drips(u0, u1, () => bed, c.seed + salt, 1.2, 0).map((q) => ({ ...q, rust: steel ? 1 : 0.2 })) : undefined;
  const cover = (u: number) => lerp(0.72, 1, smooth(-0.5, 0.6, Math.max(i0 - u, u - i1)));
  if (!c.q) {
    if (bed - low > 0.05) f.box(apply(c.big.k, backing(c, m, look), 0.85), u0, u1, foot, cheek > 0.05 ? y : bed, -Math.min(back, 3), 0, 0, false);
    return;
  }
  if (bed - low > 0.05) {
    wallFace(c, f, u0, u1, 0, 1, g, () => bed, m, look, { cover, stains, salt, lip: 0.55 });
    const k = apply(c.big.k, look, 0.7);
    quadK(k, [f.P(u0, bed, -back), f.P(u1, bed, -back), f.P(u1, bed, 0), f.P(u0, bed, 0)], UP, [0.6, 0.6, 0.9, 0.9]);
    f.box(apply(c.big.k, look, 0.6), i0 + 0.05, i1 - 0.05, bed - 0.05, y - 0.06, -back, -Math.min(0.55, back * 0.7), 0, false);
    if (c.q && o.bearing !== 'none') {
      const n = Math.max(2, Math.round((i1 - i0) / 1.2));
      for (let i = 0; i < n; i++) {
        const u = lerp(i0 + 0.35, i1 - 0.35, i / (n - 1));
        f.box(apply(c.mid.k, steel ? IRON : DARK), u - 0.18, u + 0.18, bed, y - D + 0.01, -0.45, -0.12, 0, false);
      }
    }
  }
  const reach = Math.min(back, cheek > 0.05 ? 2.5 : 6), topC = y + S.lift + 0.1;
  for (const [u, sg, inner] of [[u0, -1, i0], [u1, 1, i1]]) {
    const p = f.xz(u, 0), q = f.xz(u, -reach), side = Frame.between(p, q), dir = -side.az * f.ax * sg + side.ax * f.az * sg > 0 ? 1 : -1;
    const gs = (v: number) => { const r = side.xz(v, dir * 0.3); return S.ground(r[0], r[1]); };
    const T = cheek > 0.05 ? topC - 0.12 : bed;
    if (T - Math.min(gs(0), gs(reach)) > 0.05) wallFace(c, side, 0, reach, 0, dir, gs, () => T, m, look, { salt: salt + sg + 3, ties: false });
    if (cheek > 0.05) {
      const [c0, c1] = sg < 0 ? [u, inner] : [inner, u];
      wallFace(c, f, c0, c1, 0, 1, () => bed, () => T, m, look, { salt: salt + sg + 7, ties: false, lip: 0.8 });
      const k = apply(c.big.k, look, 0.85);
      quadK(k, [f.P(inner, bed, -reach), f.P(inner, bed, 0), f.P(inner, T, 0), f.P(inner, T, -reach)], [-f.ax * sg, 0, -f.az * sg], [0.7, 0.7, 1, 1]);
      quadK(k, [f.P(c0, foot, -reach), f.P(c1, foot, -reach), f.P(c1, T, -reach), f.P(c0, T, -reach)], f.dir(-1), [0.7, 0.7, 1, 1]);
      f.box(apply(c.big.k, trim), c0 - (sg < 0 ? 0.05 : 0), c1 + (sg > 0 ? 0.05 : 0), T, topC, -reach - 0.04, 0.06, c.q === 2 ? 0.025 : 0);
    }
    const wing = o.wing ?? 0;
    if (wing > 0.3) {
      const an = ((o.flare ?? 35) * Math.PI) / 180, A = f.xz(u, 0), B = f.xz(u + sg * Math.cos(an) * wing, -Math.sin(an) * wing);
      const toward = f.xz(u + sg * Math.sin(an), Math.cos(an));
      wingWall(c, A, B, [toward[0] - A[0], toward[1] - A[1]], topC - 0.05, Math.max(S.ground(B[0], B[1]) + 0.15, Math.min(topC - 0.05, bed - wing * 0.5)), S.ground, m, look, trim, 0.35, salt + sg + 11);
    }
  }
}

export function drawAbutment(target: BridgeTarget, span: SpanSpec | BridgeSpan, end: 0 | 1, o: AbutmentOptions = {}) {
  const S = bridgeSpan(span), c = new Ctx(target, S.A, S.seed, S.water);
  abutment(c, S, end, norm(o)); c.done();
}


export interface PierOptions { style?: 'wall' | 'columns' | 'bent' | 'trestle'; finish?: BridgeFinish; thick?: number }

export function drawPier(target: BridgeTarget, span: SpanSpec | BridgeSpan, s: number, o: PierOptions = {}) {
  const S = bridgeSpan(span), c = new Ctx(target, S.A, S.seed + Math.round(s), S.water);
  pier(c, S, s, norm(o)); c.done();
}
function pier(c: Ctx, S: BridgeSpan, s: number, o: In<PierOptions>) {
  const style = o.style ?? 'columns', lo = -S.out[0] + 0.2, hi = S.out[1] - 0.2, y = S.deck(s) - S.depth, t = o.thick ?? 0.5;
  const g = Math.min(S.g(s, lo), S.g(s, hi), S.g(s)) - 0.6, look = o.finish ?? (style === 'bent' ? OLDWOOD : CONC);
  if (y - g < 0.8) return;
  const a = S.A.xz(s, lo), b = S.A.xz(s, hi), f = Frame.between(a, b), L = hi - lo;
  if (style === 'wall') {
    for (const d of [-1, 1]) wallFace(c, f, 0, L, (d * t) / 2, d, () => g + 0.6, () => y - 0.25, 'concrete', look, { salt: d + 2 });
    const k = apply(c.big.k, look, 0.95);
    for (const [u, sg] of [[0, -1], [L, 1]]) {
      const n = c.q ? 6 : 2;
      for (let i = 0; i < n; i++) {
        const P = (j: number, h: number) => { const an = (j / n) * Math.PI; return f.P(u + sg * Math.sin(an) * t * 0.5, h, Math.cos(an) * t * 0.5); };
        const an = ((i + 0.5) / n) * Math.PI, N = [f.ax * sg * Math.sin(an) - f.az * Math.cos(an), 0, f.az * sg * Math.sin(an) + f.ax * Math.cos(an)];
        quadK(k, [P(i, g), P(i + 1, g), P(i + 1, y - 0.25), P(i, y - 0.25)], N, [0.7, 0.7, 0.9, 0.9]);
      }
    }
    f.box(apply(c.big.k, CAST, 0.85), -t / 2 - 0.05, L + t / 2 + 0.05, y - 0.25, y, -t / 2 - 0.08, t / 2 + 0.08, 0.03);
    return;
  }
  if (style === 'trestle') {
    const wood = o.finish ?? fin('timber', 0x6a6460, 0.7, 0.7), base = Math.min(g + 0.6 + 1.3, y - 1);
    const k = apply(c.big.k, CAST, 0.95), e = 0.25, hw = 0.9;
    const C = (h: number, x: number): V[] => [f.P(-x, h, -hw - x), f.P(L + x, h, -hw - x), f.P(L + x, h, hw + x), f.P(-x, h, hw + x)];
    const B0 = C(g, e + 0.2), B1 = C(base, 0.2), N: V[] = [f.dir(-1), f.U, f.dir(1), [-f.ax, 0, -f.az]];
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; quadK(k, [B0[i], B0[j], B1[j], B1[i]], N[i], [0.7, 0.7, 1.05, 1.05]); }
    quadK(k, B1, UP, [1, 1, 1, 1]);
    for (const w of [-0.5, 0.5]) {
      apply(k, wood, 0.9);
      f.box(k, -0.1, L + 0.1, y - 0.3, y, w - 0.16, w + 0.16);
      f.box(k, -0.1, L + 0.1, base, base + 0.25, w - 0.16, w + 0.16, 0, false);
      for (let i = 0; i < 4; i++) { const u = lerp(0.15, L - 0.15, i / 3); apply(k, wood, 0.8 + c.rnd(i, 70) * 0.3); f.box(k, u - 0.14, u + 0.14, base + 0.25, y - 0.3, w - 0.14, w + 0.14, 0, false); }
      if (c.q) k.strut(f.P(0, w > 0 ? base + 0.3 : y - 0.35, w * 1.4), f.P(L, w > 0 ? y - 0.35 : base + 0.3, w * 1.4), 0.08, 0.22);
    }
    return;
  }
  const capH = style === 'bent' ? 0.28 : 0.4, n = Math.max(2, Math.round(L / (style === 'bent' ? 1.8 : 3)) + 1);
  f.box(apply(c.big.k, look, 0.8), -0.15, L + 0.15, y - capH, y, -t / 2 - 0.05, t / 2 + 0.05, c.q === 2 ? 0.03 : 0);
  for (let i = 0; i < n; i++) {
    const u = lerp(t / 2, L - t / 2, i / (n - 1)), k = apply(c.big.k, look, 0.95), r = style === 'bent' ? 0.14 : t * 0.4;
    const midY = clamp((S.water ?? g + 0.6) + 0.8, g + 0.1, y - capH - 0.1);
    k.tube(f.P(u, g), f.P(u, midY), r, c.q ? 12 : 6); k.tube(f.P(u, midY), f.P(u, y - capH + 0.02), r, c.q ? 12 : 6);
  }
  if (style === 'bent' && c.q && y - g > 1.8) {
    const k = apply(c.big.k, look, 0.9);
    k.strut(f.P(0.1, g + 0.7, 0.17), f.P(L - 0.1, y - capH - 0.1, 0.17), 0.06, 0.2);
    k.strut(f.P(L - 0.1, g + 0.7, -0.17), f.P(0.1, y - capH - 0.1, -0.17), 0.06, 0.2);
  }
}


export interface FacePlace { x: number; z: number;   dir: readonly [number, number] }

export interface HeadwallOptions extends FacePlace {
  width: number;
  top: number; invert: number;
  water?: number;
  shape?: 'box' | 'arch' | 'round';
  cells?: number;
  clear?: number; rise?: number;
  style?: MasonryStyle;
  finish?: BridgeFinish; trim?: BridgeFinish;
  thick?: number; barrel?: number;
  wing?: number; flare?: number;
  grate?: boolean;
  apron?: number;
  parapet?: number;
  lintel?: number;
  ring?: number;
  frame?: BridgeFinish;
  ground?: (x: number, z: number) => number;
  seed?: number;
}

function placeFrame(p: FacePlace) {
  const l = Math.hypot(p.dir[0], p.dir[1]) || 1, dx = p.dir[0] / l, dz = p.dir[1] / l;
  return new Frame(p.x, p.z, dz, -dx);
}

function headOf(shape: 'box' | 'arch' | 'round', m: number, w: number, inv: number, h: number, n: number): Curve {
  const a = m - w / 2, b = m + w / 2;
  if (shape === 'box') { const c = Math.min(0.2, w * 0.1, h * 0.15), t = inv + h; return [{ s: a, y: t - c, ns: -1, ny: 0.3 }, { s: a + c, y: t, ns: -0.3, ny: 1 }, { s: b - c, y: t, ns: 0.3, ny: 1 }, { s: b, y: t - c, ns: 1, ny: 0.3 }]; }
  if (shape === 'round') return archCurve(a, b, inv + h - w / 2, inv + h, 'round', n);
  return archCurve(a, b, inv + h - Math.min(h * 0.6, w * 0.3), inv + h, 'segmental', n);
}

function pierced(c: Ctx, F: Face, u0: number, u1: number, foot: number, top: number, holes: { C: Curve; inv: number }[], look: Fin, shade: (u: number, y: number) => number = () => 1) {
  const k = apply(c.big.k, look);
  const strip = (a: number, b: number, ya: number, yb: number, ta: number, tb: number) => {
    if (b - a < 1e-3 || (ta - ya < 1e-3 && tb - yb < 1e-3)) return;
    const n = c.q ? Math.max(1, Math.ceil((b - a) / 1)) : 1, r = c.q === 2 ? Math.max(1, Math.min(5, Math.ceil((ta - ya) / 0.5))) : 1;
    for (let i = 0; i < n; i++) for (let j = 0; j < r; j++) {
      const A = lerp(a, b, i / n), B = lerp(a, b, (i + 1) / n);
      const Y = (t: number, v: number) => lerp(lerp(ya, yb, t), lerp(ta, tb, t), v);
      const p = [[A, Y(i / n, j / r)], [B, Y((i + 1) / n, j / r)], [B, Y((i + 1) / n, (j + 1) / r)], [A, Y(i / n, (j + 1) / r)]];
      quadK(k, p.map(([u, y]) => F.P(u, y, 0)), F.N, p.map(([u, y]) => shade(u, y)));
    }
  };
  let u = u0;
  for (const { C, inv } of holes) {
    strip(u, C[0].s, foot, foot, top, top);
    strip(C[0].s, C[C.length - 1].s, foot, foot, inv, inv);
    for (let i = 1; i < C.length; i++) strip(C[i - 1].s, C[i].s, C[i - 1].y, C[i].y, top, top);
    u = C[C.length - 1].s;
  }
  strip(u, u1, foot, foot, top, top);
}

function headwallGeom(o: In<HeadwallOptions>) {
  const f = placeFrame(o), cells = Math.max(1, Math.round(o.cells ?? 1)), H = o.top - o.invert;
  const room = o.width - 0.8, pierW = 0.4;
  const clear = o.clear ?? Math.max(0.4, (room - pierW * (cells - 1)) / cells);
  const rise = o.rise ?? (o.shape === 'round' ? Math.min(clear, H - 0.4) : Math.max(0.4, H - 0.6));
  const w = o.shape === 'round' ? Math.min(clear, rise) : clear, total = cells * w + (cells - 1) * pierW;
  const mids = Array.from({ length: cells }, (_, i) => -total / 2 + w / 2 + i * (w + pierW));
  return { f, w, rise: o.shape === 'round' ? w : rise, mids, hw: o.width / 2, th: o.thick ?? 0.45 };
}

export function drawHeadwall(target: BridgeTarget, opts: HeadwallOptions): BridgeRailLine { return headwall(target, opts); }

function headwall(target: BridgeTarget, opts: HeadwallOptions, fitted?: Wing[]): BridgeRailLine {
  const o = norm(opts);
  const { f, w, rise, mids, hw, th } = headwallGeom(o), seed = o.seed ?? Math.round(o.x * 5 + o.z * 3);
  const c = new Ctx(target, axisAt(o.x, o.z, f.ax, f.az), seed, o.water);
  const m = o.style ?? 'concrete', shape = o.shape ?? 'box', look = o.finish ?? bodyOf(m), trim = o.trim ?? capOfStyle(m);
  const F = faceOf(f), foot = o.invert - 0.6, cap = 0.15, body = o.top - cap, barrel = o.barrel ?? 5;
  const n = c.q === 2 ? clamp(Math.round(w * 3.5) | 1, 9, 21) : c.q ? 7 : 4;
  const holes = mids.map((u) => ({ C: headOf(shape, u, w, o.invert, rise, n), inv: o.invert }));
  const shade = (u: number, y: number) => (0.9 + 0.16 * noise(u / 2 + o.x, y / 1.5, seed)) * lerp(0.75, 1, smooth(0, 0.5, body - y));
  pierced(c, F, -hw, hw, foot, body, holes, backing(c, m, look), shade);
  const ring = o.ring ?? clamp(w / 10, 0.22, 0.45);
  const lintel = o.lintel && o.lintel > 0.05 ? Math.max(o.invert + rise, body - o.lintel) : body;
  if (lintel < body) f.box(apply(c.big.k, trim, 0.97), -hw - 0.01, hw + 0.01, lintel, body, -0.1, 0.06, c.q === 2 ? 0.02 : 0);
  if (coursed(c, m)) {
    let u = -hw;
    holes.forEach(({ C }, i) => {
      const a = C[0].s, b = C[C.length - 1].s, pad = shape === 'box' ? 0 : ring * 0.6;
      if (a - u > 0.2) masonry(c, F, u, a, () => o.invert - 0.1, () => lintel, m, look, shade, i);
      masonry(c, F, a, b, (x) => curveY(C, x) + pad + (shape === 'box' ? 0 : ring * 0.3), () => lintel, m, look, shade, i + 10);
      u = b;
    });
    if (hw - u > 0.2) masonry(c, F, u, hw, () => o.invert - 0.1, () => lintel, m, look, shade, 20);
  }
  const inner = o.frame ?? (m === 'concrete' || m === 'brick' || m === 'ashlar' ? look : lintel < body ? CONC : RUBBLE);
  holes.forEach(({ C }, i) => {
    const a = C[0].s, b = C[C.length - 1].s;
    vault(c, c.big.k, F, C, barrel, inner, o.invert, true);
    const k = apply(c.big.k, CONC, 0.6);
    quadK(k, [F.P(a, o.invert, 0), F.P(b, o.invert, 0), F.P(b, o.invert, -barrel), F.P(a, o.invert, -barrel)], UP, [1, 1, 0.2, 0.2]);
    apply(k, DARK, 0.5);
    quadK(k, [F.P(a, o.invert, -barrel), F.P(b, o.invert, -barrel), F.P(b, o.invert + rise, -barrel), F.P(a, o.invert + rise, -barrel)], F.N, [1, 1, 1, 1]);
    if (shape === 'round') {
      const mu = mids[i], cy = o.invert + w / 2, rr = w / 2;
      for (const sg of [-1, 1]) for (let j = 0; j < 4; j++) {
        const t0 = (j / 4) * Math.PI * 0.5, t1 = ((j + 1) / 4) * Math.PI * 0.5;
        const A = [mu + sg * Math.cos(t0) * rr, cy - Math.sin(t0) * rr], B = [mu + sg * Math.cos(t1) * rr, cy - Math.sin(t1) * rr], K = [mu + sg * rr, o.invert];
        apply(k, backing(c, m, look), 0.9).tri(F.P(K[0], K[1], 0), F.P(A[0], A[1], 0), F.P(B[0], B[1], 0), F.N);
        apply(k, inner, 0.6);
        quadK(k, [F.P(A[0], A[1], 0), F.P(B[0], B[1], 0), F.P(B[0], B[1], -barrel), F.P(A[0], A[1], -barrel)], [-F.U[0] * sg, 1, -F.U[2] * sg], [1, 1, 0.2, 0.2]);
        if (c.q && ring > 0.02) {
          apply(k, trim, 0.9);
          const E = (t: number, e: number) => F.P(mu + sg * Math.cos(t) * (rr + e), cy - Math.sin(t) * (rr + e), 0.05);
          quadK(k, [E(t0, 0), E(t1, 0), E(t1, ring), E(t0, ring)], F.N, [0.9, 0.9, 1, 1]);
        }
      }
    }
    if (c.q && shape !== 'box' && ring > 0.02) archRing(c, F, C, ring, m, trim, () => body, i);
    if (c.q && shape === 'box' && m === 'concrete') {
      apply(k, look, 0.9);
      const e = 0.05;
      for (const [u, sg] of [[a, -1], [b, 1]]) quadK(k, [F.P(u + sg * e, o.invert, 0.004), F.P(u, o.invert, 0.004), F.P(u, C[0].y, 0.004), F.P(u + sg * e, C[0].y, 0.004)], F.N, [1.15, 0.8, 0.8, 1.15]);
    }
    if (o.grate && c.q) {
      const g = apply(c.mid.k, IRON, 1.2), cnt = Math.max(2, Math.round(w / 0.18)), d = -0.12;
      for (let j = 1; j < cnt; j++) {
        if (c.q === 1 && j % 2) continue;
        const u = lerp(a, b, j / cnt);
        f.box(g, u - 0.012, u + 0.012, o.invert, curveY(C, u), d - 0.03, d + 0.03, 0, false);
      }
      for (const t of [0.3, 0.7]) { const y = o.invert + rise * t; let a1 = a, b1 = b; while (curveY(C, a1) < y && a1 < b1) a1 += 0.05; while (curveY(C, b1) < y && b1 > a1) b1 -= 0.05; f.box(g, a1, b1, y - 0.03, y + 0.03, d - 0.01, d + 0.05); }
    }
  });
  const k = apply(c.big.k, m === 'ledge' ? RUBBLE : look, 0.9);
  for (const sg of [-1, 1]) quadK(k, [f.P(sg * hw, foot, -th), f.P(sg * hw, foot, 0), f.P(sg * hw, body, 0), f.P(sg * hw, body, -th)], [f.ax * sg, 0, f.az * sg], [0.7, 0.7, 1, 1]);
  const lowBack = barrel < th ? foot : o.invert + rise, hiBack = Math.max(body, lowBack);
  quadK(k, [f.P(-hw, lowBack, -th), f.P(hw, lowBack, -th), f.P(hw, hiBack, -th), f.P(-hw, hiBack, -th)], f.dir(-1), [0.8, 0.8, 1, 1]);
  if (barrel > th) quadK(apply(k, inner, 0.6), [f.P(-hw, o.invert + rise + 0.05, -th), f.P(hw, o.invert + rise + 0.05, -th), f.P(hw, o.invert + rise + 0.05, -barrel), f.P(-hw, o.invert + rise + 0.05, -barrel)], UP, [1, 1, 1, 1]);
  f.box(apply(c.big.k, trim), -hw - 0.05, hw + 0.05, body, o.top, -th - 0.04, 0.07, c.q === 2 ? 0.03 : 0);
  let topY = o.top;
  if (o.parapet && o.parapet > 0.2) {
    const pt = o.top + o.parapet - 0.12;
    const pt2 = Math.min(th, 0.45);
    for (const [ww, d] of [[-0.05, 1], [-pt2 + 0.05, -1]]) wallFace(c, f, -hw, hw, ww, d, () => o.top + 0.4, () => pt, m, look, { salt: 30 + d, ties: false });
    apply(c.big.k, look, 0.9);
    for (const sg of [-1, 1]) quadK(c.big.k, [f.P(sg * hw, o.top, -pt2 + 0.05), f.P(sg * hw, o.top, -0.05), f.P(sg * hw, pt, -0.05), f.P(sg * hw, pt, -pt2 + 0.05)], [f.ax * sg, 0, f.az * sg], [0.8, 0.8, 1, 1]);
    f.box(apply(c.big.k, trim), -hw - 0.04, hw + 0.04, pt, pt + 0.12, -pt2, 0, c.q === 2 ? 0.025 : 0);
    topY = pt + 0.12;
  }
  const ground = o.ground ?? (() => o.invert);
  const wing = o.wing ?? 0;
  if (wing > 0.3) for (const sg of [-1, 1]) {
    const an = ((o.flare ?? 40) * Math.PI) / 180, A = f.xz(sg * hw, 0), B = f.xz(sg * (hw + Math.cos(an) * wing), Math.sin(an) * wing), T = f.xz(sg * (hw - Math.sin(an)), Math.cos(an));
    wingWall(c, A, B, [T[0] - A[0], T[1] - A[1]], o.top - 0.05, Math.max(ground(B[0], B[1]) + 0.2, o.invert + 0.4), ground, m, look, trim, 0.35, 40 + sg);
  }
  fitted?.forEach((W, i) => {
    const sg = i ? 1 : -1, A = f.xz(sg * (hw - 0.05), -0.05), B = f.xz(W.u, W.w), du = Math.abs(W.u) - hw, l = Math.hypot(du, W.w) || 1, T = f.xz(sg * (hw - W.w / l), du / l), A0 = f.xz(sg * hw, 0);
    if (c.q) { wingWall(c, A, B, [T[0] - A0[0], T[1] - A0[1]], o.top - 0.05, W.tip, ground, m, look, trim, 0.4, 40 + sg); return; }
    const G = Frame.between(A, B), len = Math.hypot(B[0] - A[0], B[1] - A[1]);
    G.prism(apply(c.big.k, look), [[0, o.invert - 0.3], [len, o.invert - 0.3], [len, W.tip], [0, o.top - 0.05]], -0.2, 0.2);
  });
  if (o.apron) {
    const ext = fitted ? Math.min(...fitted.map((W) => ((Math.abs(W.u) - hw) * Math.min(W.w, o.apron!)) / W.w)) : wing > 0.3 ? Math.cos(((o.flare ?? 40) * Math.PI) / 180) * Math.min(wing, o.apron) : 0.3;
    const kk = apply(c.big.k, CONC, 0.75), y = o.invert;
    quadK(kk, [f.P(-hw, y, 0), f.P(hw, y, 0), f.P(hw + ext, y - 0.05, o.apron), f.P(-hw - ext, y - 0.05, o.apron)], UP, [0.8, 0.8, 1, 1]);
    quadK(kk, [f.P(-hw - ext, y - 0.6, o.apron), f.P(hw + ext, y - 0.6, o.apron), f.P(hw + ext, y - 0.05, o.apron), f.P(-hw - ext, y - 0.05, o.apron)], F.N, [0.6, 0.6, 0.9, 0.9]);
  }
  c.done();
  return { path: [f.P(-hw + 0.1, topY, -0.22), f.P(hw - 0.1, topY, -0.22)], inside: -1, side: 1 };
}

export function headwallRail(o: HeadwallOptions): BridgeRailLine {
  const { f, hw } = headwallGeom(norm(o)), y = o.top + (o.parapet && o.parapet > 0.2 ? o.parapet : 0);
  return { path: [f.P(-hw + 0.1, y, -0.22), f.P(hw - 0.1, y, -0.22)], inside: -1, side: 1 };
}

export function headwallSolids(o: HeadwallOptions): BridgeSolid[] {
  const { f, hw, th } = headwallGeom(norm(o));
  return [{ a: f.xz(-hw, -th / 2), b: f.xz(hw, -th / 2), y0: o.invert - 0.5, y1: o.top + (o.parapet ?? 0), thick: th }];
}

export interface OutfallOptions extends FacePlace {
  y: number;
  size?: number;
  kind?: 'concrete' | 'steel' | 'corrugated' | 'clay';
  reach?: number;
  surround?: 'collar' | 'headwall' | 'none';
  cover?: 'flap' | 'bars' | 'none';
  ground?: number;
  water?: number;
  stain?: boolean | BridgeFinish;
  seed?: number;
}

export function drawOutfall(target: BridgeTarget, o: OutfallOptions) {
  const f = placeFrame(o), seed = o.seed ?? Math.round(o.x * 7 + o.z * 3), c = new Ctx(target, axisAt(o.x, o.z, f.ax, f.az), seed, o.water);
  const r = (o.size ?? 0.6) / 2, kind = o.kind ?? 'concrete', reach = o.reach ?? 0.15, y = o.y;
  const wall = kind === 'concrete' ? Math.max(0.05, r * 0.22) : kind === 'clay' ? 0.04 : 0.015, R = r + wall;
  const look = kind === 'concrete' ? fin('concrete', 0xe8e4dc, 1.05, 0.5) : kind === 'clay' ? fin('tinted', 0x9a5a3c, 1, 0.4) : kind === 'corrugated' ? fin('steel', 0x9a9c98, 1.05, 0.6) : fin('steel', 0x5a5650, 1.1, 0.8);
  const n = c.q === 2 ? 16 : c.q ? 10 : 6, k = c.mid.k;
  const P = (i: number, rad: number, w: number) => { const t = (i / n) * Math.PI * 2; return f.P(Math.cos(t) * rad, y + Math.sin(t) * rad, w); };
  const N = (i: number, sg = 1): V => { const t = ((i + 0.5) / n) * Math.PI * 2; return [f.ax * Math.cos(t) * sg, Math.sin(t) * sg, f.az * Math.cos(t) * sg]; };
  const front = o.surround === 'headwall' ? 0.25 : o.surround === 'collar' ? 0.06 : 0, mouth = front + reach;
  if (o.surround === 'headwall' || o.surround === 'collar') {
    const F = faceOf(f, front), pad = o.surround === 'headwall' ? Math.max(0.3, r * 0.8) : r * 0.35 + 0.08;
    const hw = R + pad, top = y + R + pad, bot = o.surround === 'headwall' ? Math.min(o.ground ?? y - R, y - R) - 0.4 : y - R - pad;
    const kk = apply(c.big.k, CONC);
    const corners = [[hw, top], [-hw, top], [-hw, bot], [hw, bot]];
    const per = c.q ? 4 : 2;
    for (let q = 0; q < 4; q++) {
      const A = corners[q], B = corners[(q + 1) % 4];
      const a0 = Math.atan2(A[1] - y, A[0]); let a1 = Math.atan2(B[1] - y, B[0]); if (a1 <= a0) a1 += Math.PI * 2;
      for (let i = 0; i < per; i++) {
        const t0 = i / per, t1 = (i + 1) / per, I = (t: number) => F.P(Math.cos(lerp(a0, a1, t)) * R, y + Math.sin(lerp(a0, a1, t)) * R, 0), O = (t: number) => F.P(lerp(A[0], B[0], t), lerp(A[1], B[1], t), 0);
        quadK(kk, [I(t0), I(t1), O(t1), O(t0)], F.N, [0.85, 0.85, 1, 1]);
      }
      const mu = (A[0] + B[0]) / 2, my = (A[1] + B[1]) / 2 - (top + bot) / 2;
      quadK(kk, [F.P(A[0], A[1], 0), F.P(B[0], B[1], 0), F.P(B[0], B[1], -front - 0.3), F.P(A[0], A[1], -front - 0.3)], [f.ax * mu, my, f.az * mu], [0.95, 0.95, 0.7, 0.7]);
    }
    if (o.surround === 'headwall') f.box(apply(c.big.k, CAST), -hw - 0.04, hw + 0.04, top, top + 0.1, -0.3, front + 0.04, c.q === 2 ? 0.02 : 0);
  }
  apply(k, look);
  const ribs = kind === 'corrugated' && c.q === 2 ? Math.max(1, Math.round((mouth + 0.1) / 0.07)) : 1;
  for (let i = 0; i < n; i++) {
    const lowSide = Math.sin(((i + 0.5) / n) * Math.PI * 2) < -0.5 ? 0.75 : 1;
    for (let j = 0; j < ribs; j++) {
      const w0 = lerp(-0.1, mouth, j / ribs), w1 = lerp(-0.1, mouth, (j + 1) / ribs);
      if (ribs > 1) { const wm = (w0 + w1) / 2; quadK(k, [P(i, R, w0), P(i + 1, R, w0), P(i + 1, R + 0.012, wm), P(i, R + 0.012, wm)], N(i), [0.8, 0.8, 1.1, 1.1]); quadK(k, [P(i, R + 0.012, wm), P(i + 1, R + 0.012, wm), P(i + 1, R, w1), P(i, R, w1)], N(i), [1.1, 1.1, 0.8, 0.8]); }
      else quadK(k, [P(i, R, w0), P(i + 1, R, w0), P(i + 1, R, w1), P(i, R, w1)], N(i), [0.8 * lowSide, 0.8 * lowSide, lowSide, lowSide]);
    }
    quadK(k, [P(i, r, mouth), P(i + 1, r, mouth), P(i + 1, R, mouth), P(i, R, mouth)], f.W, [0.9 * lowSide, 0.9 * lowSide, 1.05, 1.05]);
  }
  const back = Math.max(0.012, Math.min(mouth - 0.05, front + 0.012));
  apply(k, look, 0.6);
  for (let i = 0; i < n; i++) quadK(k, [P(i, r, mouth), P(i + 1, r, mouth), P(i + 1, r * 0.92, back), P(i, r * 0.92, back)], N(i, -1), [0.9, 0.9, 0.15, 0.15]);
  apply(k, DARK, 0.6);
  for (let i = 0; i < n; i++) k.tri(f.P(0, y, back), P(i, r * 0.93, back), P(i + 1, r * 0.93, back), f.W);
  if (c.q && o.cover === 'flap') {
    apply(k, IRON, 1.2);
    const fr = R + 0.02, w = mouth + 0.03;
    for (let i = 0; i < n; i++) { k.tri(f.P(0, y, w + 0.03), P(i, fr, w), P(i + 1, fr, w), f.W); quadK(k, [P(i, fr, w), P(i + 1, fr, w), P(i + 1, fr, mouth), P(i, fr, mouth)], N(i), [1, 1, 0.7, 0.7]); }
    f.box(k, -r * 0.6, r * 0.6, y + R, y + R + 0.08, mouth - 0.08, w + 0.04);
    for (const sg of [-1, 1]) f.box(k, sg * r * 0.4 - 0.025, sg * r * 0.4 + 0.025, y, y + R + 0.05, w, w + 0.05);
  } else if (c.q && o.cover === 'bars') {
    apply(k, IRON, 1.3);
    const cnt = Math.max(2, Math.round((2 * r) / 0.12));
    for (let i = 1; i < cnt; i++) { const u = lerp(-r, r, i / cnt), h = Math.sqrt(r * r - u * u); f.box(k, u - 0.01, u + 0.01, y - h, y + h, mouth - 0.05, mouth - 0.02, 0, false); }
  }
  const g = o.ground ?? o.water;
  if (g !== undefined && o.stain && c.q === 2 && o.surround !== 'headwall' && y - R - g > 0.15) {
    const kk = apply(c.fine(o.x, o.z)!.k, o.stain === true ? CONC : toFin(o.stain)), rows = 6, cols = [-1, -0.45, 0, 0.45, 1];
    for (let j = 0; j < rows; j++) for (let i = 1; i < cols.length; i++) {
      const at = (jj: number, cc: number) => { const t = jj / rows, wd = r * (0.7 + 0.5 * t) * (0.85 + 0.3 * noise(t * 4, cc, seed)); return f.P(cc * wd, lerp(y - R * 0.7, g - 0.1, t), 0.006); };
      const m = (jj: number, cc: number) => 1 - 0.45 * (1 - Math.abs(cc)) * (1 - 0.4 * (jj / rows));
      const c0 = cols[i - 1], c1 = cols[i];
      quadK(kk, [at(j, c0), at(j, c1), at(j + 1, c1), at(j + 1, c0)], f.W, [m(j, c0), m(j, c1), m(j + 1, c1), m(j + 1, c0)]);
    }
  }
  if (o.ground !== undefined && c.q && (o.water === undefined || o.ground > o.water - 0.1) && o.surround === 'headwall') f.box(apply(c.big.k, CONC, 0.8), -R - 0.3, R + 0.3, o.ground - 0.3, o.ground + 0.05, front, front + Math.max(0.8, r * 3), 0.03, false);
  c.done();
}

export function drawStrut(target: BridgeTarget, a: V, b: V, o: { size?: number; finish?: BridgeFinish } = {}) {
  const c = new Ctx(target, axisAt(a[0], a[2], b[0] - a[0], b[2] - a[2]), Math.round(a[0] + a[2]));
  const h = o.size ?? 0.3, look = o.finish ? toFin(o.finish) : RUST, k = apply(c.big.k, look);
  if (c.q) k.extrude(iBeam(h * 0.9, h, 0.025, 0.02), a, b); else k.strut(a, b, h * 0.8, h);
  if (c.q) {
    const f = Frame.between([a[0], a[2]], [b[0], b[2]]), L = Math.hypot(b[0] - a[0], b[2] - a[2]);
    apply(c.mid.k, look, 0.8);
    f.box(c.mid.k, 0, 0.04, a[1] - h * 0.8, a[1] + h * 0.8, -h * 0.8, h * 0.8);
    f.box(c.mid.k, L - 0.04, L, b[1] - h * 0.8, b[1] + h * 0.8, -h * 0.8, h * 0.8);
  }
  c.done();
}


export type BridgePreset = 'campus' | 'slab' | 'precast' | 'girder' | 'timber' | 'stonearch' | 'arch' | 'masonryarch' | 'truss' | 'xtruss' | 'trestle' | 'parkarch' | 'basinarch' | 'beam';
export interface BridgeOptions { preset?: BridgePreset; deck?: DeckOptions; fascia?: FasciaOptions; arch?: ArchOptions; abutment?: AbutmentOptions | false; piers?: number[]; pier?: PierOptions }

const GREYPLANK: Finish = { layer: 'tinted', tint: 0xa9a89c, k: 1, wear: 0.5 }, CREAMF: Finish = { layer: 'tinted', tint: 0xd9cfb8, k: 1.08, wear: 0.25 };

const PRESETS: Record<BridgePreset, BridgeOptions> = {
  campus: { deck: { style: 'concrete', kerb: 0.06 }, fascia: { style: 'ledge', top: 0.06 }, abutment: { style: 'ledge', cheek: 0.5, bearing: 'none' } },
  slab: { deck: { style: 'concrete' }, fascia: { style: 'moulded' }, abutment: {} },
  precast: { deck: { style: 'precast' }, fascia: { style: 'plain' }, abutment: { wing: 2 } },
  girder: { deck: { style: 'steel' }, fascia: { style: 'plain', bottom: -0.2 }, abutment: { bearing: 'steel', wing: 2 } },
  timber: { deck: { style: 'timber' }, fascia: { style: 'board', top: 0.012, bottom: -0.26 }, abutment: { cheek: 0, bearing: 'none' }, pier: { style: 'bent' } },
  stonearch: { deck: { style: 'pavers', kerb: 0.05 }, arch: { style: 'rubble', shape: 'segmental' } },
  arch: { deck: { style: 'concrete' }, arch: { style: 'concrete', shape: 'ellipse' } },
  masonryarch: { deck: { style: 'concrete' }, arch: { style: 'ashlar', shape: 'segmental' } },
  truss: { deck: { style: 'plank', kerb: 0.012, finish: GREYPLANK, frame: { layer: 'painted', tint: 0x7d8c80, k: 1.3, wear: 0.2 } }, fascia: { style: 'none' }, abutment: { cheek: 0, bearing: 'pad' } },
  xtruss: { deck: { style: 'plank', kerb: 0.012, frame: { layer: 'painted', tint: 0x7a4434, k: 1.3, wear: 0.45 } }, fascia: { style: 'none' }, abutment: { cheek: 0, bearing: 'pad' } },
  trestle: { deck: { style: 'trestle', kerb: 0.012, frame: { layer: 'painted', tint: 0x6e4038, k: 1.15, wear: 0.7 } }, fascia: { style: 'none' }, abutment: { style: 'ashlar', cheek: 0, bearing: 'steel' }, pier: { style: 'trestle', thick: 1.4 } },
  parkarch: { deck: { style: 'concrete' }, arch: { style: 'ledge', shape: 'segmental', finish: { layer: 'tinted', tint: 0xc4b496, k: 1.02, wear: 0.35 }, trim: { layer: 'tinted', tint: 0xcbbda2, k: 1.06, wear: 0.35 }, course: 0.8 }, },
  basinarch: { deck: { style: 'concrete' }, arch: { style: 'ledge', shape: 'ellipse', finish: { layer: 'tinted', tint: 0xc9b48c, k: 1.02, wear: 0.35 }, trim: CREAMF, frame: { layer: 'concrete', tint: 0xb0b0b0, k: 0.8, wear: 0.5 }, course: 1.8 } },
  beam: { deck: { style: 'precast' }, fascia: { style: 'plain', finish: { layer: 'tinted', tint: 0xd8d6c8, k: 1.1, wear: 0.25 }, top: 0.08 }, abutment: { cheek: 0.3 } },
};
export const BRIDGE_PRESETS = Object.keys(PRESETS) as BridgePreset[];

interface Whole { deck: In<DeckOptions>; fascia: In<FasciaOptions>; arch?: In<ArchOptions>; abutment: In<AbutmentOptions> | false; piers?: number[]; pier: In<PierOptions> }
function resolve(o: BridgeOptions): Whole {
  const p = PRESETS[o.preset ?? 'slab'] ?? PRESETS.slab;
  return { deck: norm({ ...p.deck, ...o.deck }), fascia: norm({ ...p.fascia, ...o.fascia }), arch: p.arch || o.arch ? norm({ ...p.arch, ...o.arch }) : undefined, abutment: o.abutment === false ? false : norm({ ...(p.abutment || {}), ...o.abutment }), piers: o.piers, pier: norm({ ...p.pier, ...o.pier }) };
}
const kerbOf = (o: Whole) => o.deck?.kerb ?? (o.deck?.style === 'timber' ? 0.012 : 0.08);

export const bridgeRails = (span: SpanSpec | BridgeSpan, o: BridgeOptions = {}) => bridgeSpan(span).rails(kerbOf(resolve(o)));

export function drawBridge(target: BridgeTarget, span: SpanSpec | BridgeSpan, o: BridgeOptions = {}): BridgeRailLine[] {
  const S = bridgeSpan(span), R = resolve(o), c = new Ctx(target, S.A, S.seed, S.water);
  if (R.arch) { deck(c, S, { ...R.deck, surfaceOnly: true }); arch(c, S, R.arch); }
  else {
    deck(c, S, R.deck);
    fascia(c, S, R.fascia);
    if (R.abutment) for (const e of [0, 1] as const) abutment(c, S, e, R.abutment);
    for (const s of R.piers ?? []) pier(c, S, s, R.pier);
  }
  c.done();
  return S.rails(kerbOf(R));
}

export function bridgeSolids(span: SpanSpec | BridgeSpan, o: BridgeOptions = {}): BridgeSolid[] {
  const S = bridgeSpan(span), R = resolve(o), out: BridgeSolid[] = [];
  const across = (s: number, y0: number, y1: number, t: number, ext = 0) => { if (y1 - y0 > 0.3) out.push({ a: S.A.xz(s, -S.out[0] - ext), b: S.A.xz(s, S.out[1] + ext), y0, y1, thick: t }); };
  if (R.arch) {
    let u = 0;
    const plan = archPlan(S, R.arch);
    for (const p of [...plan, { a: S.len, b: S.len, foot: plan[0].foot }]) { if (p.a - u > 0.2) across((u + p.a) / 2, p.foot, S.deck(u) - 0.2, p.a - u); u = p.b; }
    return out;
  }
  if (R.abutment) for (const e of [0, 1] as const) {
    const G = abutmentGeom(S, e, R.abutment), t = Math.min(G.back, 1.5), s = G.s + (e ? 1 : -1) * (t / 2);
    across(s, S.g(G.s) - 0.5, G.bed, t, G.cheek);
  }
  for (const s of R.piers ?? []) across(s, S.g(s) - 0.5, S.deck(s) - S.depth, R.pier?.thick ?? 0.5);
  return out;
}


export interface PlatformOptions {
  outline: readonly (readonly [number, number])[];
  y: number;
  depth?: number;
  finish?: BridgeFinish; frame?: BridgeFinish;
  fascia?: FasciaStyle;
  fasciaFinish?: BridgeFinish; trim?: BridgeFinish;
  kerb?: number;
  edge?: number;
  entry?: (x: number, z: number) => boolean;
  centre?: readonly [number, number];
  down?: number;
  walls?: MasonryStyle;
  water?: number;
  seed?: number;
}

export const circleOutline = (cx: number, cz: number, r: number, n = 48, from = 0, to = Math.PI * 2): XZ[] =>
  Array.from({ length: to - from >= Math.PI * 2 - 1e-6 ? n : n + 1 }, (_, i) => { const t = lerp(from, to, i / n); return [cx + Math.cos(t) * r, cz + Math.sin(t) * r] as XZ; });

export function bayOutline(a: readonly [number, number], b: readonly [number, number], half: number, centre: readonly [number, number], r: number) {
  const f = Frame.between([a[0], a[1]], [b[0], b[1]]), L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const cu = (centre[0] - a[0]) * f.ax + (centre[1] - a[1]) * f.az, cw = -(centre[0] - a[0]) * f.az + (centre[1] - a[1]) * f.ax;
  const ring: XZ[] = [];
  const side = (sg: number) => {
    const w = sg * half, dw = w - cw, pts: XZ[] = [];
    if (Math.abs(dw) < r) {
      const du = Math.sqrt(r * r - dw * dw);
      let t0 = Math.atan2(dw, -du), t1 = Math.atan2(dw, du);
      if (sg > 0) { if (t1 > t0) t1 -= Math.PI * 2; } else if (t1 < t0) t1 += Math.PI * 2;
      const n = Math.max(6, Math.ceil((Math.abs(t1 - t0) * r) / 0.5));
      for (let i = 0; i <= n; i++) { const t = lerp(t0, t1, i / n); pts.push(f.xz(cu + Math.cos(t) * r, cw + Math.sin(t) * r)); }
    }
    return [f.xz(0, w), ...pts, f.xz(L, w)];
  };
  ring.push(...side(1), ...side(-1).reverse());
  const entry = (x: number, z: number) => { const u = (x - a[0]) * f.ax + (z - a[1]) * f.az; return u < 0.05 || u > L - 0.05; };
  return { outline: ring, entry };
}

function rimOf(o: Pick<PlatformOptions, 'outline' | 'entry'>) {
  let ring = dedupe(o.outline.map((q) => [q[0], q[1]] as XZ));
  if (ring.length > 2 && Math.hypot(ring[0][0] - ring[ring.length - 1][0], ring[0][1] - ring[ring.length - 1][1]) < 0.05) ring.pop();
  if (ring.length < 3) return null;
  let area = 0;
  ring.forEach((p, i) => { const q = ring[(i + 1) % ring.length]; area += p[0] * q[1] - q[0] * p[1]; });
  if (area > 0) ring = ring.reverse();
  const n = ring.length;
  const open = ring.map((p, i) => { const q = ring[(i + 1) % n]; return !!o.entry?.((p[0] + q[0]) / 2, (p[1] + q[1]) / 2); });
  const runs: XZ[][] = [];
  const start = open.indexOf(true);
  if (start < 0) runs.push([...ring, ring[0]]);
  else {
    let cur: XZ[] = [];
    for (let j = 1; j <= n; j++) {
      const i = (start + j) % n;
      if (!open[i]) { if (!cur.length) cur.push(ring[i]); cur.push(ring[(i + 1) % n]); }
      else if (cur.length) { runs.push(cur); cur = []; }
    }
    if (cur.length) runs.push(cur);
  }
  return { ring, runs };
}
const rimAxis = (run: XZ[]) => { const A = new Axis(new Line(run)); A.straight = false; return A; };
const rimLine = (A: Axis, o: Pick<PlatformOptions, 'y' | 'edge' | 'kerb'>): BridgeRailLine => ({ path: Array.from(A.line.s, (s) => A.P(s, -(o.edge ?? 0.25) / 2, o.y + (o.kerb ?? 0.06))), inside: -1, side: 1 });

export const platformRails = (o: PlatformOptions): BridgeRailLine[] => (rimOf(o)?.runs ?? []).map((run) => rimLine(rimAxis(run), o));

export function drawPlatform(target: BridgeTarget, opts: PlatformOptions): BridgeRailLine[] {
  const o = norm(opts), rim = rimOf(o);
  if (!rim) return [];
  const { ring, runs } = rim, n = ring.length, y = o.y, D = o.depth ?? 0.4, edge = o.edge ?? 0.25, kerb = o.kerb ?? 0.06;
  const cx = ring.reduce((s, p) => s + p[0], 0) / n, cz = ring.reduce((s, p) => s + p[1], 0) / n;
  const c = new Ctx(target, axisAt(cx, cz, 1, 0), o.seed ?? Math.round(cx * 3 + cz * 7), o.water);
  const tris = capOf(ring), floor = o.finish ?? FLOOR, body = o.frame ?? CONC;
  const k = apply(c.big.k, floor);
  for (const t of tris) k.tri([ring[t[0]][0], y, ring[t[0]][1]], [ring[t[1]][0], y, ring[t[1]][1]], [ring[t[2]][0], y, ring[t[2]][1]], UP);
  const bot = o.down ?? y - D;
  if (o.down === undefined) { apply(k, body, 0.6); for (const t of tris) k.tri([ring[t[0]][0], bot, ring[t[0]][1]], [ring[t[1]][0], bot, ring[t[1]][1]], [ring[t[2]][0], bot, ring[t[2]][1]], DOWN); }
  const walls = o.down !== undefined ? o.walls ?? 'ashlar' : undefined;
  const fs = o.fascia ?? (walls ? 'none' : 'moulded');
  const lines: BridgeRailLine[] = [];
  runs.forEach((run, ri) => {
    const A = rimAxis(run);
    const d = new Draft(A, c.big.k); d.fine = c.q === 2; d.far = !c.q;
    const ss = c.q === 2 ? Array.from(A.line.s) : thinOut(A, Array.from(A.line.s), c.q ? 1 : 2.5), Y = () => y, ch = c.q === 2 ? 0.02 : 0;
    if (walls) {
      const look = o.frame ?? bodyOf(walls), top = y - 0.2;
      d.use(backing(c, walls, look)).loft(ss, () => [[0, bot - y, 0.75], [0, top - y, 0.95]], Y, { open: true });
      if (coursed(c, walls)) {
        masonry(c, alongFace(A, 0, 1), 0, A.len, () => Math.max(bot, (o.water ?? bot) - 0.2), () => top, walls, look, undefined, ri);
      }
      d.use(o.trim ?? capOfStyle(walls)).run(ss, !c.q ? rect(-edge, 0.1, -0.24, kerb) : [[-edge, -0.24, 0.7], [0.06, -0.24, 0.7], [0.1, -0.18, 1], [0.1, -0.03, 1.08], [0.07, kerb, 1.12], [-edge, kerb, 1.1]], Y);
    } else {
      d.use(body, 0.95).run(ss, rect(-edge, 0, -D, -0.01, 0, 0.65, 1), Y, false);
      if (edge > 0.02) d.use(CAST).run(ss, rect(-edge, 0, -0.1, Math.max(0.012, kerb), ch, 0.75, 1.08), Y);
      if (fs !== 'none') {
        const S = new BridgeSpan({ path: run, deck: y, half: [1, 0], edge: 0, depth: D, runs: [[], [[0, A.len]]], open: [0, A.len], seed: c.seed + ri });
        S.A.straight = false;
        const sub = new Ctx(target, S.A, S.seed);
        for (const kk of sub.used.keys()) sub.used.set(kk, c.used.get(kk) ?? 0);
        fascia(sub, S, { style: fs, finish: o.fasciaFinish, trim: o.trim, top: fs === 'ledge' || fs === 'ashlar' ? kerb : -0.06, sides: [1] });
        for (const [kk, from] of sub.used) if (!c.used.has(kk)) c.used.set(kk, from);
      }
    }
    lines.push(rimLine(A, o));
  });
  if (o.centre && c.q === 2) {
    const [ox, oz] = o.centre, F = c.fine(ox, oz)!, kk = apply(F.k, floor, 0.45);
    let rmax = 0;
    for (const p of ring) rmax = Math.max(rmax, Math.hypot(p[0] - ox, p[1] - oz));
    const inside = (x: number, z: number) => { let r = false; for (let i = 0, j = n - 1; i < n; j = i++) { const a = ring[i], b = ring[j]; if (a[1] > z !== b[1] > z && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) r = !r; } return r; };
    const joint = (x0: number, z0: number, x1: number, z1: number) => {
      if (!inside(x0, z0) || !inside(x1, z1)) return;
      const l = Math.hypot(x1 - x0, z1 - z0) || 1, nx = (-(z1 - z0) / l) * 0.008, nz = ((x1 - x0) / l) * 0.008, h = y + 0.004;
      quadK(kk, [[x0 - nx, h, z0 - nz], [x1 - nx, h, z1 - nz], [x1 + nx, h, z1 + nz], [x0 + nx, h, z0 + nz]], UP, [1, 1, 1, 1]);
    };
    for (let r = 1.5; r < rmax; r += 1.8) { const m = Math.ceil((r * 6.3) / 0.5); for (let i = 0; i < m; i++) { const a = (i / m) * 6.2832, b = ((i + 1) / m) * 6.2832; joint(ox + Math.cos(a) * r, oz + Math.sin(a) * r, ox + Math.cos(b) * r, oz + Math.sin(b) * r); } }
    for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.2832; for (let r = 1.5; r < rmax; r += 0.5) joint(ox + Math.cos(a) * r, oz + Math.sin(a) * r, ox + Math.cos(a) * (r + 0.5), oz + Math.sin(a) * (r + 0.5)); }
  }
  c.done();
  return lines;
}


export function spanOf(c: Creek, b: Bridge, o: Partial<SpanSpec> = {}): BridgeSpan {
  const n = Math.max(1, Math.ceil(b.len / 3));
  const path: XZ[] = b.infra ? b.infra.A.line.p.map((p) => [p[0], p[1]] as XZ) : Array.from({ length: n + 1 }, (_, i) => { const p = b.at((b.len * i) / n); return [p[0], p[1]] as XZ; });
  const m = b.at((b.over[0] + b.over[1]) / 2);
  if (b.carried) {
    const A = b.at(0), B = b.at(b.len), dx = (B[0] - A[0]) / b.len, dz = (B[2] - A[2]) / b.len;
    const at = (t: number, off: number): XZ => [A[0] + dx * t - dz * off, A[2] + dz * t + dx * off];
    let t0 = 0, t1 = b.len;
    for (let t = -10; t <= b.len + 10; t += 0.5) for (const off of [-b.outer[0], 0, b.outer[1]]) { const p = at(t, off); if (c.grade(p[0], p[1]) - c.ground(p[0], p[1]) > 1) { t0 = Math.min(t0, t - 1); t1 = Math.max(t1, t + 1); } }
    const L = t1 - t0;
    return new BridgeSpan({ path: [at(t0, 0), at(t1, 0)], deck: (s) => { const p = at(t0 + s, 0); return c.grade(p[0], p[1]) + (A[1] - c.grade(A[0], A[2])); }, half: [b.outer[0], b.outer[1]], edge: 0.25,
      ground: (x, z) => c.ground(x, z), water: c.water(m[0], m[2]), runs: [[[0, L]], [[0, L]]], keepSurface: true, depth: 1, open: [0.8, L - 0.8], ...o });
  }
  return new BridgeSpan({
    path, deck: (s) => b.deck(clamp(s, 0, b.len)), half: b.half, edge: Math.max(0.2, ((b.outer[0] - b.half[0]) + (b.outer[1] - b.half[1])) / 2),
    ground: (x, z) => c.ground(x, z), water: c.water(m[0], m[2]), runs: b.rails, lift: b.kerb, keepSurface: true,
    depth: clamp(b.depth, 0.3, 0.8), ...o,
  });
}

const KNOWN: Record<string, [BridgePreset, string]> = {
  'osm:way/192597621': ['campus', 'campus'], 'osm:way/137624117': ['campus', 'campus'], 'osm:way/137624138': ['masonryarch', 'parapet'],
  'osm:way/625792318': ['truss', 'truss'], 'osm:way/908093509': ['parkarch', 'scott'], 'osm:way/512991575': ['stonearch', 'stonearch'],
  'osm:way/867820184': ['basinarch', 'basin'], 'osm:way/138484248': ['basinarch', 'basin'], 'osm:way/867820183': ['basinarch', 'basin'],
  'osm:way/617339815': ['trestle', 'trestle'], 'osm:way/617339816': ['beam', 'dark'],
  'osm:way/1459614322': ['xtruss', 'xtruss'], 'osm:way/1459614326': ['xtruss', 'xtruss'], 'osm:way/1051164382': ['xtruss', 'xtruss'], 'osm:way/1051164380': ['xtruss', 'xtruss'],
  'osm:way/287901137': ['slab', 'dark'], 'osm:way/238795358': ['slab', 'dark'],
};

export function presetFor(b: Bridge): BridgePreset {
  if (KNOWN[b.id]) return KNOWN[b.id][0];
  switch (b.infra?.style) {
    case 'timber': case 'dock': return 'timber';
    case 'precast': return 'precast';
    case 'stringer': case 'girder': case 'beams': case 'truss': case 'through': return 'girder';
    case 'arch': return 'arch';
    case 'masonry': return 'stonearch';
    default: return 'slab';
  }
}

export function addSolids(c: Creek, list: BridgeSolid[], kind = 'bridge') {
  for (const s of list) {
    const dx = s.b[0] - s.a[0], dz = s.b[1] - s.a[1], l = Math.hypot(dx, dz);
    if (l > 0.05 && s.y1 > s.y0) c.box((s.a[0] + s.b[0]) / 2, s.y0, (s.a[1] + s.b[1]) / 2, s.thick, s.y1 - s.y0, l, Math.atan2(dx, dz), kind);
  }
}

export interface PlaceBridgeOptions extends BridgeOptions {
  span?: Partial<SpanSpec>;
  guards?: boolean;
}

const fitOf = (preset: BridgePreset): Partial<SpanSpec> => (preset === 'masonryarch' || preset === 'stonearch' || preset === 'parkarch' || preset === 'basinarch' ? { edge: 0.45 } : preset === 'trestle' ? { depth: 1.3 } : {});

export function placeBridge(c: Creek, b: Bridge, o: PlaceBridgeOptions = {}): BridgeRailLine[] {
  const preset = o.preset ?? presetFor(b), known = KNOWN[b.id]?.[0] === preset ? KNOWN[b.id] : undefined;
  const fit = fitOf(preset);
  let S = spanOf(c, b, { ...fit, ...o.span }), arch = o.arch, rail = KNOWN[b.id]?.[1] ?? (/^osm:way\/62040144/.test(b.id) ? 'utility' : undefined);
  let bare = false;
  if (known && preset === 'parkarch') {
    const m = (b.over[0] + b.over[1]) / 2, h = Math.min(4.2, m - 1, b.len - m - 1);
    S = spanOf(c, b, { ...fit, open: [m - h, m + h], ...o.span });
  } else if (known && preset === 'basinarch') {
    const zc = b.at(b.len / 2)[2], m = S.axis.so(-876.5 - (zc + 767) * 0.2, zc)[0], w = S.water ?? S.deck(m) - 4.5;
    S = spanOf(c, b, { ...fit, open: [m - 6.5, m + 6.5], ...o.span });
    const north = S.axis.so(-878, -800)[1] > 0 ? 1 : -1, outer: (-1 | 1)[] = b.id === 'osm:way/867820184' ? [north] : b.id === 'osm:way/867820183' ? [north > 0 ? -1 : 1] : [];
    bare = !outer.length;
    arch = { crown: w + 2.8, spring: w + 0.6, sides: outer, pilasters: [-1, 1].flatMap((g) => [8, 18].map((d) => m + g * d)).filter((s) => s > 0.6 && s < S.len - 0.6), ...o.arch };
    if (outer.length) S.runs = outer[0] < 0 ? [S.runs[0], []] : [[], S.runs[1]];
  }
  let deckO = o.deck;
  if (preset === 'trestle' && S.runs[0].length && S.runs[1].length) deckO = { from: Math.min(S.runs[0][0][0], S.runs[1][0][0]), ...o.deck };
  const piers = o.piers ?? (S.open[1] - S.open[0] > 16 ? [(S.open[0] + S.open[1]) / 2] : []);
  const opts: BridgeOptions = { ...(b.carried ? { abutment: false as const } : {}), ...o, preset, piers, ...(arch ? { arch } : {}), ...(deckO ? { deck: deckO } : {}) };
  b.claim({ guards: o.guards ?? !S.shaped });
  if (S.shaped) c.platform(S.outline(-S.edge), (x, z) => S.deck(clamp(S.axis.so(x, z)[0], 0, S.len)));
  const [x, , z] = S.P(S.len / 2, 0);
  c.draw(x, z, (k) => { drawBridge(k, S, opts); });
  addSolids(c, bridgeSolids(S, opts));
  const R = resolve(opts), m = (b.over[0] + b.over[1]) / 2, floor = (S.water ?? -Infinity) - 0.3;
  const under = R.arch ? Math.max(...archPlan(S, R.arch).map((p) => p.crown)) : S.deck(m) - S.depth;
  if (c.mode === 'lowered' && !b.carried && under - floor < 2 && b.deck(m) - Math.max(0.5, b.depth) - floor >= 2) addSolids(c, [{ a: S.A.xz(S.open[0]), b: S.A.xz(S.open[1]), y0: floor - 0.5, y1: under, thick: 1 }]);
  if (c.mode === 'lowered' && !b.carried) for (const e of [0, 1]) landing(c, b, e);
  if (bare) return [];
  return bridgeRails(S, opts).map((l) => (rail ? { ...l, rail } : l));
}

function landing(c: Creek, b: Bridge, e: number) {
  const t0 = e ? b.len : 0, g = e ? 1 : -1, [x0, y0, z0] = b.at(t0);
  const cut = (x: number, z: number) => c.grade(x, z) - c.ground(x, z) > 0.05;
  if (!cut(x0, z0) || y0 - c.ground(x0, z0) < 0.4) return;
  let d = 0.5;
  for (; d < 30; d += 0.5) { const [x, , z] = b.at(t0 + g * d); if (!cut(x, z)) break; }
  if (d >= 30) return;
  const L = d + 1, end = b.at(t0 + g * L), y1 = c.grade(end[0], end[2]), n = Math.ceil(L / 2);
  const P = (i: number, o: number, up = 0): V => { const q = b.at(t0 + (g * L * i) / n, o); return [q[0], lerp(y0, y1, i / n) + up, q[2]]; };
  const l = -b.half[0] - 0.2, r = b.half[1] + 0.2, pos: number[] = [], idx: number[] = [];
  for (let i = 0; i <= n; i++) { pos.push(...P(i, l), ...P(i, r)); if (i) idx.push(2 * i - 2, 2 * i - 1, 2 * i + 1, 2 * i - 2, 2 * i - 1, 2 * i + 1); }
  c.mesh(pos, idx);
  c.draw(x0, z0, (k) => {
    const kk = apply(k.big, CONC, 0.9), f = P(0, 0), t = P(n, 0), len = Math.hypot(t[0] - f[0], t[2] - f[2]) || 1, rx = (-(t[2] - f[2]) / len) * g, rz = ((t[0] - f[0]) / len) * g;
    for (let i = 0; i < n; i++) {
      quadK(kk, [P(i, l), P(i, r), P(i + 1, r), P(i + 1, l)], UP, [1, 1, 1, 1]);
      for (const [o, sg] of [[l, -1], [r, 1]]) quadK(kk, [P(i, o, -5), P(i + 1, o, -5), P(i + 1, o), P(i, o)], [rx * sg, 0, rz * sg], [0.6, 0.6, 0.95, 0.95]);
    }
  });
}

export function placeFootbridge(c: Creek, a: readonly [number, number], b: readonly [number, number], o: PlaceBridgeOptions & { half?: number; y?: number | [number, number] } = {}): BridgeRailLine[] {
  const ys: [number, number] = typeof o.y === 'number' ? [o.y, o.y] : o.y ?? [c.ground(a[0], a[1]) + 0.05, c.ground(b[0], b[1]) + 0.05];
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, preset = o.preset ?? 'xtruss';
  const S = new BridgeSpan({ path: [a, b], deck: (s) => lerp(ys[0], ys[1], clamp(s / L, 0, 1)), half: o.half ?? 0.9, ground: (x, z) => c.ground(x, z), water: c.water((a[0] + b[0]) / 2, (a[1] + b[1]) / 2), ...fitOf(preset), ...o.span });
  const opts: BridgeOptions = { ...o, preset, piers: o.piers ?? (S.open[1] - S.open[0] > 16 ? [(S.open[0] + S.open[1]) / 2] : []) };
  c.platform(S.outline(-S.edge), (x, z) => S.deck(clamp(S.axis.so(x, z)[0], 0, S.len)));
  c.clearGrass(S.outline());
  const [x, , z] = S.P(S.len / 2, 0);
  c.draw(x, z, (k) => { drawBridge(k, S, opts); });
  addSolids(c, bridgeSolids(S, opts));
  const rail = ({ truss: 'truss', xtruss: 'xtruss', trestle: 'trestle', timber: 'boardwalk', parkarch: 'scott', masonryarch: 'parapet', stonearch: 'stonearch', basinarch: 'basin' } as Partial<Record<BridgePreset, string>>)[preset] ?? 'black';
  return bridgeRails(S, opts).map((l) => ({ ...l, rail }));
}

export function placePlatform(c: Creek, o: PlatformOptions): BridgeRailLine[] {
  const ring = o.outline.map((p) => [p[0], p[1]] as XZ);
  if (ring.length < 3) return [];
  c.platform(ring, o.y);
  c.draw(ring[0][0], ring[0][1], (k) => { drawPlatform(k, o); });
  return platformRails(o);
}

export function placeHeadwall(c: Creek, o: HeadwallOptions): BridgeRailLine {
  const opts = { ground: (x: number, z: number) => c.ground(x, z), water: c.water(o.x, o.z), ...o };
  c.draw(o.x, o.z, (k) => { drawHeadwall(k, opts); });
  addSolids(c, headwallSolids(opts), 'wall');
  return headwallRail(opts);
}

export interface EndWallOptions extends Partial<Omit<HeadwallOptions, 'x' | 'z' | 'dir'>> {
  run?: Run;
  forward?: number;
  banked?: boolean;
  curb?: boolean;
}

export function curbLine(c: Creek, end: 0 | 1, o: { run?: Run; len?: number; back?: number } = {}): BridgeRailLine | null {
  const run = o.run ?? c.run, q = run.section(end ? run.len : 0), g = end ? -1 : 1, dx = q.st.nz * g, dz = -q.st.nx * g;
  const [x, z] = across(q.st, (q.halves[1].o[SHORE] - q.halves[0].o[SHORE]) / 2);
  const sideOf = (h: { e: { i: number }; off: number }) => c.M.L.streets[h.e.i].side[h.off > 0 ? 1 : 0];
  const edge = (h: { e: { i: number; hw: number }; off: number }) => h.e.hw + sideW(sideOf(h));
  const h = c.M.g.near(x, z, 24, (e) => !e.hidden && !e.bridge && e.cls === 'drive')
    .filter((k) => (k.x - x) * dx + (k.z - z) * dz < 1 && k.d - edge(k) < 12 && Math.abs(k.dx * dx + k.dz * dz) < 0.9)
    .sort((a, b) => a.d - edge(a) - (b.d - edge(b)))[0];
  if (!h) return null;
  const sg = h.off > 0 ? 1 : -1, S = sideOf(h);
  const off = sg * (S.curb && S.verge >= 1 ? h.e.hw + CURB_W + Math.min(0.6, S.verge / 2) : edge(h) + (o.back ?? 0.5));
  const half = (o.len ?? 8) / 2, L = h.e.line;
  const at = (s: number): V | null => {
    const [px, pz] = L.pt(s, off);
    if (c.M.F.inBuilding(px, pz) || c.M.g.near(px, pz, 14, (e) => !e.hidden && e !== h.e).some((k) => k.d < edge(k) + 0.3)) return null;
    const y = c.ground(px, pz);
    return c.grade(px, pz) - y > 0.6 ? null : [px, y, pz];
  };
  const mid = clamp(h.s, Math.min(half, L.len / 2), Math.max(L.len - half, L.len / 2)), m = at(mid);
  if (!m) return null;
  const path: V[] = [m];
  for (const d of [-1, 1]) for (let t = 1; t <= half + 0.01; t++) {
    const s = mid + d * t, p = s < 0 || s > L.len ? null : at(s);
    if (!p) break;
    if (d < 0) path.unshift(p); else path.push(p);
  }
  return path.length < 4 ? null : { path, inside: sg > 0 ? -1 : 1, side: sg, rail: 'guardrail' };
}

export function endWall(c: Creek, end: 0 | 1, o: EndWallOptions = {}): BridgeRailLine | null {
  const run = o.run ?? c.run;
  if (run.mode !== 'lowered' || !run.ends[end].closed) return null;
  const rail = END_RAIL[c.key] ?? (c.key.startsWith('nb-') ? 'guardrail' : c.key.startsWith('ct-') ? 'black' : 'dark');
  const s = end ? run.len : 0, q = run.section(s), g = end ? -1 : 1, { st } = q;
  const north = c.key.startsWith('nb-'), guard = (line: BridgeRailLine): BridgeRailLine => {
    const curb = (o.curb ?? north) ? curbLine(c, end, { run }) : null;
    return curb ? { ...curb, rail } : { ...line, rail: north ? 'dark' : rail };
  };
  if (o.banked ?? (q.halves.every((h) => soft(h.edge) && !h.bare && !h.riser.some(Boolean)) && c.key !== 'ub-race' && c.key !== 'ub-rail')) {
    const line = bankedEnd(c, run, end, o);
    if (line) return guard(line);
  }
  const dir: XZ = [st.nz * g, -st.nx * g];
  const L = q.halves[0], R = q.halves[1], fwd = Math.min(o.forward ?? 1.2, run.len / 4);
  const mid = (R.o[SHORE] - L.o[SHORE]) / 2, shore = L.o[SHORE] + R.o[SHORE];
  const half = Math.max(L.o[RIM] + mid, R.o[RIM] - mid) + 0.4;
  const x = st.x + st.nx * mid + dir[0] * fwd, z = st.z + st.nz * mid + dir[1] * fwd;
  const invert = o.invert ?? Math.min(L.y[0], q.level - 0.3);
  const top = o.top ?? Math.max(c.grade(st.x - dir[0], st.z - dir[1]), q.level + 1) + 0.15;
  const stone = L.edge === 'stone', H = top - invert;
  const site = endSite(c.key, end, shore, H);
  const cells = o.cells ?? site.cells ?? (shore > 7 ? 2 : 1);
  const opts: HeadwallOptions = {
    width: half * 2, water: q.level, shape: stone ? 'arch' : 'box', style: stone ? 'ledge' : 'concrete', cells,
    clear: clamp((shore * 0.8 - 0.4 * (cells - 1)) / cells, 0.8, 5), rise: clamp(H - 0.7, 0.6, q.level - invert + 2.2),
    thick: fwd + 0.5, barrel: fwd + 3, ground: (a, b) => c.ground(a, b), ...site, ...o, x, z, dir, top, invert,
  };
  run.ownEnd(end);
  c.draw(x, z, (k) => { drawHeadwall(k, opts); });
  addSolids(c, headwallSolids(opts), 'wall');
  return guard(headwallRail(opts));
}

interface Wing { u: number; w: number; tip: number }

function bankedEnd(c: Creek, run: Run, end: 0 | 1, o: EndWallOptions): BridgeRailLine | null {
  const g = end ? -1 : 1, s0 = end ? run.len : 0, sec = (d: number) => run.section(s0 + g * d), q = sec(0), L = q.level;
  const midOf = (Q: Section) => (Q.halves[1].o[SHORE] - Q.halves[0].o[SHORE]) / 2;
  const C0 = across(q.st, midOf(q)), q3 = sec(3), C3 = across(q3.st, midOf(q3));
  const cl = Math.hypot(C3[0] - C0[0], C3[1] - C0[1]) || 1, dir: XZ = [(C3[0] - C0[0]) / cl, (C3[1] - C0[1]) / cl];
  const behind = c.grade(C0[0] - dir[0], C0[1] - dir[1]);
  if (!o.banked && (behind - L < 0.7 || run.len < 12 || c.patches.some((p) => p.has(C3[0], C3[1]) || p.has(C0[0] + dir[0] * 0.5, C0[1] + dir[1] * 0.5)))) return null;
  let room = Math.min(10, run.len / 3);
  for (let d = 0.75; d < room; d += 0.25) { const Q = sec(d), p = across(Q.st, midOf(Q)); if (c.onWay(p[0], p[1], 0.3)) { room = d; break; } }
  const grade = Math.max(behind, L + 1), top = o.top ?? Math.min(grade, L + 2.6) + 0.12;
  const invert = o.invert ?? Math.min(q.halves[0].y[0], L - 0.3), H = top - invert;
  const shore = q.halves[0].o[SHORE] + q.halves[1].o[SHORE], site = endSite(c.key, end, shore, H);
  const skew = Math.max(...[0, 1].map((k) => { const p = across(q.st, (k ? 1 : -1) * q.halves[k].o[RIM]); return (p[0] - C0[0]) * dir[0] + (p[1] - C0[1]) * dir[1]; }));
  const fwd = Math.max(0.6 + skew, o.forward ?? Math.min(0.7 + Math.max(0, grade - top) * 1.6, Math.max(0.7, room - 1.2)));
  const f = placeFrame({ x: C0[0] + dir[0] * fwd, z: C0[1] + dir[1] * fwd, dir });
  const U = (p: XZ) => (p[0] - f.x) * f.ax + (p[1] - f.z) * f.az, Wf = (p: XZ) => -(p[0] - f.x) * f.az + (p[1] - f.z) * f.ax;
  const sg = [0, 1].map((k) => (U(across(q.st, midOf(q) + (k ? 1 : -1))) > 0 ? 1 : -1));
  const onH = (Q: Section, k: number, d: number) => across(Q.st, k ? d : -d);
  const rimU = (Q: Section, k: number) => U(onH(Q, k, Q.halves[k].o[RIM])) * sg[k];

  const reach = clamp(H * 1.1, 1.6, 2.8), ww = o.wing !== undefined ? Math.max(0.6, Math.sin(((o.flare ?? 50) * Math.PI) / 180) * o.wing) : clamp(room - fwd - 0.2, 0.7, reach);
  const want = fwd + ww + clamp(H * 1.3, 1.8, 3.5), order = end ? run.secs.slice().reverse() : run.secs;
  const fi = order.findIndex((Q) => Math.abs(Q.s - s0) >= want && Wf(across(Q.st, midOf(Q))) > ww + 1.2);
  if (fi < 1 || Math.abs(order[fi].s - s0) > run.len * 0.48) return null;
  const F = order[fi], span = order.slice(0, fi + 1);
  if (!o.banked && span.some((Q) => Q.fall)) return null;

  const cells = Math.max(1, Math.round(o.cells ?? site.cells ?? 1));
  const narrow = Math.min(rimU(q, 0), rimU(q, 1), rimU(F, 0), rimU(F, 1));
  let clear = o.clear ?? site.clear ?? clamp(shore * 0.95, 1.8, 3.5);
  if (o.clear === undefined && o.width === undefined) clear = Math.max(1, Math.min(clear, (2 * (narrow - 0.5) - 1 - (cells - 1) * 0.4) / cells));
  const width = o.width ?? cells * clear + (cells - 1) * 0.4 + 1, hw = width / 2, th = 0.6;

  const old = (x: number, z: number) => { const l = run.locate(x, z), Q = run.section(l.s), h = Q.halves[l.o < 0 ? 0 : 1]; return Math.abs(l.o) < h.o[RIM] ? heightOn(h, Math.abs(l.o)) : c.grade(x, z); };
  const O = (p: XZ) => old(p[0], p[1]);

  const wings: Wing[] = [0, 1].map((k) => {
    const lim = Math.min(rimU(sec(fwd + ww), k), rimU(F, k)) - 0.5;
    const out = o.wing !== undefined ? Math.cos(((o.flare ?? 50) * Math.PI) / 180) * o.wing : clamp(lim - hw, 0.15, ww * 1.1);
    const u = sg[k] * (hw + out);
    return { u, w: ww, tip: Math.min(top - 0.3, Math.max(O(f.xz(u, ww)) + 0.18, L + 0.3)) };
  });

  const side = [0, 1].map((k) => {
    const a = onH(q, k, q.halves[k].o[RIM]), b = onH(F, k, F.halves[k].o[RIM]), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const nx = q.st.nx * (k ? 1 : -1), nz = q.st.nz * (k ? 1 : -1);
    let over = 0;
    for (const Q of span) { const p = onH(Q, k, Q.halves[k].o[RIM]), t = ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / (l * l); over = Math.max(over, (p[0] - lerp(a[0], b[0], t)) * nx + (p[1] - lerp(a[1], b[1], t)) * nz); }
    over += 0.05;
    return [[a[0] + nx * over, a[1] + nz * over], [b[0] + nx * over, b[1] + nz * over]] as [XZ, XZ];
  });
  const ring = [side[0][0], side[1][0], side[1][1], side[0][1]];
  if (!convex(ringX(ring)) || side.some(([a, b]) => Wf(a) > -0.35 || Wf(b) < ww + 0.5)) return null;

  const NP = 3, NF = 4;
  const mix = (a: XZ, b: XZ, t: number): XZ => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
  const frontO = [0, 1].map((k) => {
    const h = F.halves[k], m = midOf(F) * (k ? 1 : -1), e = clamp(wings[k].u * sg[k] - U(onH(F, k, 0)) * sg[k], m + 0.6, Math.max(m + 0.7, h.o[RIM] - 0.8));
    const list: number[] = [];
    const fill = (a: number, b: number, n: number) => {
      const pts = h.o.filter((v, j) => v > a + 0.15 && v < b - 0.15 && (j === 0 || v - h.o[j - 1] > 0.1));
      let prev = a;
      list.push(a);
      for (let j = 1; j < n; j++) {
        let v = lerp(a, b, j / n), d = (b - a) / n / 2;
        for (const p of pts) if (Math.abs(p - lerp(a, b, j / n)) < d && p > prev + 0.1) { d = Math.abs(p - lerp(a, b, j / n)); v = p; }
        list.push((prev = v));
      }
      list.push(b);
    };
    fill(m, e, NP); fill(e + 0.3, h.o[RIM], NF);
    return list;
  });
  const crest = top - 0.14;

  type Row = V[];
  const NC = NP + NF + 2;
  const halves: Row[][] = [0, 1].map((k) => {
    const W = wings[k], s = sg[k], [A, B] = side[k], wA = Wf(A), wB = Wf(B);
    const outer = (w: number) => mix(A, B, clamp((w - wA) / (wB - wA || 1), 0, 1));
    const centre = (w: number) => { const Q = sec(fwd + w); return w <= ww ? f.xz(0, w) : across(Q.st, midOf(Q)); };
    const hF = F.halves[k], yF = (d: number) => heightOn(F.halves[(k ? d : -d) < 0 ? 0 : 1], Math.abs(d));
    const front: Row = frontO[k].map((d, j) => { const p = j === NC - 1 ? B : onH(F, k, d); return [p[0], j === NC - 1 ? hF.y[RIM] : yF(d), p[1]]; });
    const back: Row = Array.from({ length: NC }, (_, j) => { const p = mix(C0, A, j / (NC - 1)); return [p[0], j === NC - 1 ? q.halves[k].y[RIM] : Math.max(c.grade(p[0], p[1]), L + 0.3), p[1]]; });
    const rimY = (w: number) => { const p = outer(w); return run.section(run.locate(p[0], p[1]).s).halves[k].y[RIM]; };
    const row = (w: number, e: number, hi: number, raised: boolean, full: number): Row => {
      const m = centre(w), lo = f.xz(s * e, w), up = f.xz(s * (e + 0.12), w), out = outer(w), ry = rimY(w), r: Row = [];
      for (let j = 0; j <= NP; j++) { const p = mix(m, lo, j / NP); r.push([p[0], raised ? hi : O(p), p[1]]); }
      for (let j = 0; j <= NF; j++) {
        const t = j / NF, p = mix(up, out, t), base = O(p);
        const y = Math.max(base, lerp(hi, ry, smooth(0, 1, t) * (1 - full * 0.6)));
        r.push([p[0], j === NF ? ry : c.onWay(p[0], p[1], 0.2) ? Math.min(y, Math.max(base, c.grade(p[0], p[1]))) : y, p[1]]);
      }
      return r;
    };
    const wall = row(-0.3, hw - 0.2, crest, true, 1), face = row(-0.2, hw - 0.2, crest, false, 1);
    const tipE = W.u * s + 0.08, tip = row(ww - 0.05, tipE, W.tip - 0.14, false, 0.2);
    const blend = (t: number): Row => tip.map((p, j) => {
      const r = front[j], x = lerp(p[0], r[0], t), z = lerp(p[2], r[2], t), base = old(x, z);
      return [x, j === NC - 1 ? run.section(run.locate(x, z).s).halves[k].y[RIM] : Math.max(base, lerp(p[1], r[1], smooth(0, 1, t))), z];
    });
    return [back, wall, face, tip, blend(0.5), front];
  });
  const grid: Row[] = halves[0].map((r, i) => [...r.slice().reverse(), ...halves[1][i].slice(1)]);
  const GW = grid[0].length, pos = grid.flat(2), idx: number[] = [];
  for (let i = 1; i < grid.length; i++) for (let j = 1; j < GW; j++) { const a = (i - 1) * GW + j - 1, b = a + GW; idx.push(a, a + 1, b + 1, a, b + 1, b); }
  const turf: Finish = q.halves[0].fin[RIM - 1]?.ground !== undefined ? q.halves[0].fin[RIM - 1] : LOOK.natural.face;
  c.reshape({ ring, pos, idx, finish: null, edge: null, key: 'grass' });

  const nor: V[][] = grid.map((r) => r.map(() => [0, 0, 0] as V));
  const step = (i: number, j: number) => (i === 1 && j >= NF && j <= GW - 2 - NF) || (i === 2 && (j === NF || j === GW - 2 - NF));
  for (let i = 0; i + 1 < grid.length; i++) for (let j = 0; j + 1 < GW; j++) {
    if (step(i, j)) continue;
    const [a, b, d, e] = [grid[i][j], grid[i][j + 1], grid[i + 1][j + 1], grid[i + 1][j]];
    const ux = d[0] - a[0], uy = d[1] - a[1], uz = d[2] - a[2], vx = e[0] - b[0], vy = e[1] - b[1], vz = e[2] - b[2];
    let n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    if (n[1] < 0) n = n.map((v) => -v);
    for (const [ii, jj] of [[i, j], [i, j + 1], [i + 1, j + 1], [i + 1, j]]) for (let m = 0; m < 3; m++) nor[ii][jj][m] += n[m];
  }
  const N = nor.map((r, i) => r.map((n, j): V => { if (i === 0 || j === 0 || j === GW - 1) return [0, 1, 0]; const l = Math.hypot(n[0], n[1], n[2]); return l > 1e-9 ? [n[0] / l, n[1] / l, n[2] / l] : [0, 1, 0]; }));
  const look = (x: number, y: number, z: number): Finish => {
    const l = run.locate(x, z), h = run.section(l.s).halves[l.o < 0 ? 0 : 1], d = Math.abs(l.o);
    if (y > heightOn(h, d) + 0.2) return turf;
    let j = 0; while (j < RIM - 1 && h.o[j + 1] <= d) j++;
    return h.fin[j] ?? turf;
  };
  const looks = grid.slice(0, -1).map((r, i) => r.slice(0, -1).map((a, j) => { const d = grid[i + 1][j + 1]; return i === 0 ? turf : look((a[0] + d[0]) / 2, (a[1] + d[1]) / 2, (a[2] + d[2]) / 2); }));
  const [x, z] = f.xz(0, 0);
  const opts: HeadwallOptions = {
    water: L, shape: 'box', style: 'concrete', rise: clamp(H - 0.55, 0.6, 3), thick: th, barrel: 3.5,
    ground: old, ...site, ...o, cells, clear, width, wing: 0, x, z, dir, top, invert,
  };
  const fitted = [wings.find((w) => w.u < 0)!, wings.find((w) => w.u > 0)!];
  run.ownEnd(end);
  c.draw(x, z, (k) => {
    headwall(k, opts, fitted);
    const put = (fin: Finish, P: V[], ns?: V[]) => {
      const [a, b, d, h] = P, ux = d[0] - a[0], uy = d[1] - a[1], uz = d[2] - a[2], vx = h[0] - b[0], vy = h[1] - b[1], vz = h[2] - b[2];
      const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx], l = (Math.hypot(n[0], n[1], n[2]) || 1) * (n[1] < 0 ? -1 : 1);
      quad(groundMesh(k, fin, a[0], a[2]), P, n.map((v) => v / l), P.map((p) => [p[0], p[2]]), ns);
    };
    const last = grid.length - 1;
    if (k.lod) {
      const M = NC - 1, cols = [0, NF, M, M + NP + 1, GW - 1], rows = [1, 3, last];
      put(turf, [grid[0][0], grid[0][GW - 1], grid[1][GW - 1], grid[1][0]]);
      for (let i = 1; i < rows.length; i++) for (let j = 1; j < cols.length; j++) {
        const a = rows[i - 1], b = rows[i], u = cols[j - 1], v = cols[j], pocket = j === 2 || j === 3;
        const A = pocket && i === 1 ? 2 : a;
        put(pocket ? looks[last - 1][j === 2 ? M - 1 : M] : turf, [grid[A][u], grid[A][v], grid[b][v], grid[b][u]]);
      }
      return;
    }
    for (let i = 0; i < last; i++) for (let j = 0; j < GW - 1; j++) {
      if (step(i, j)) continue;
      put(looks[i][j], [grid[i][j], grid[i][j + 1], grid[i + 1][j + 1], grid[i + 1][j]], [N[i][j], N[i][j + 1], N[i + 1][j + 1], N[i + 1][j]]);
    }
    const fx = F.st.nz * g * 0.5, fz = -F.st.nx * g * 0.5;
    const ahead = (p: V): V => [p[0] + fx, old(p[0] + fx, p[2] + fz) - 0.04, p[2] + fz];
    const under = (p: V): V => [p[0], Math.min(p[1], old(p[0], p[2])) - 0.3, p[2]];
    for (let j = 0; j < GW - 1; j++) {
      const a = grid[last][j], b = grid[last][j + 1];
      if (Math.hypot(a[0] - b[0], a[2] - b[2]) > 0.01) {
        put(looks[last - 1][j], [a, b, ahead(b), ahead(a)], [N[last][j], N[last][j + 1], N[last][j + 1], N[last][j]]);
        quad(groundMesh(k, looks[last - 1][j], a[0], a[2]), [under(a), under(b), b, a], [fx, 0, fz], [a, b, b, a].map((p) => [p[0], p[2]]), [N[last][j], N[last][j + 1], N[last][j + 1], N[last][j]]);
      }
    }
    const lip = (a: V, b: V, ox: number, oz: number) => {
      const at = (p: V, d: number, up: number): V => { const u = p[0] + ox * d, v = p[2] + oz * d; return [u, c.grade(u, v) + up, v]; };
      const a1 = at(a, 0.3, 0.02), b1 = at(b, 0.3, 0.02), up = [UP, UP, UP, UP];
      put(turf, [a, b, b1, a1], up); put(turf, [a1, b1, at(b, 0.6, -0.05), at(a, 0.6, -0.05)], up);
    };
    const bx = -q.st.nz * g, bz = q.st.nx * g;
    for (let j = 0; j < GW - 1; j += 2) lip(grid[0][j], grid[0][j + 2], bx, bz);
    for (const [j, kk] of [[0, 0], [GW - 1, 1]]) {
      for (const [i, n] of [[0, 1], [1, 3], [3, 4], [4, last]]) lip(grid[i][j], grid[n][j], q.st.nx * (kk ? 1 : -1), q.st.nz * (kk ? 1 : -1));
    }
  });
  addSolids(c, headwallSolids(opts), 'wall');
  for (const w of wings) addSolids(c, [{ a: f.xz(Math.sign(w.u) * (hw + 0.1), 0), b: f.xz(w.u + Math.sign(w.u) * 0.15, w.w), y0: invert - 0.5, y1: w.tip, thick: 0.3 }], 'wall');
  return headwallRail(opts);
}

const END_RAIL: Record<string, string> = { 'nc-wright': 'dark', 'nc-mseb': 'black', 'nc-lincoln': 'utility', 'ct-sixth': 'chainlink', 'ub-mccullough': 'chainlink', 'ub-rail': 'rustpipe', 'ct-cycle': 'black' };

const WORN: Partial<HeadwallOptions> = { ring: 0, finish: { layer: 'concrete', tint: 0xc8c8c0, k: 0.95, wear: 0.7 }, trim: { layer: 'concrete', tint: 0xc8c8c0, k: 1, wear: 0.6 } };

function endSite(key: string, end: 0 | 1, shore: number, H: number): Partial<HeadwallOptions> {
  const rise = (over: number) => Math.max(0.6, H - over);
  switch (key) {
    case 'nc-wright': return { shape: 'box', style: 'ledge', cells: 1, clear: Math.max(2.4, shore * 0.9), lintel: 0.8, rise: rise(1) };
    case 'nc-mseb': return { shape: 'box', style: 'ledge', cells: 1 };
    case 'nc-gregory': return { shape: 'arch', cells: 1, clear: Math.min(5, shore * 0.9), ...WORN };
    case 'nc-lincoln': return end ? { shape: 'box', cells: 1, clear: shore, rise: rise(0.6), frame: { layer: 'rust', k: 0.9, wear: 0.6 } } : { shape: 'arch', cells: 1, clear: Math.min(5, shore * 0.9), parapet: 0.8, ...WORN };
    case 'ct-third': return { shape: 'box', cells: 1, grate: true, apron: 2 };
    case 'ct-north': return { shape: 'box', cells: 1, clear: 3.5 };
    case 'ub-race': return end ? { shape: 'box', cells: 2, clear: (shore - 0.4) / 2 } : { shape: 'box', cells: 1, parapet: 0.7 };
    case 'ub-rail': return end ? {} : { shape: 'box', cells: 2, clear: (shore - 0.4) / 2 };
    default: return key.startsWith('nb-') ? { shape: 'box', cells: 1, clear: clamp(shore, 2, 3.5), apron: 1.5 } : {};
  }
}

export function bankOutfall(c: Creek, side: Side, s: number, o: Partial<OutfallOptions> & { run?: Run; up?: number; d?: number } = {}) {
  const run = o.run ?? c.run, b = run.bank(s, side), size = o.size ?? 0.5;
  const y = o.y ?? Math.min(b.level + (o.up ?? 0.6), b.top - size);
  let d = o.d;
  if (d === undefined) { d = 0; while (d < b.rim - b.shore && b.at(d)[1] < y) d += 0.05; }
  const p = b.at(d, y), hard = b.half.edge === 'concrete' || b.half.edge === 'stone' || b.half.edge === 'sheet';
  const opts: OutfallOptions = { size, water: b.level, ground: b.level, surround: hard ? 'collar' : 'headwall', reach: hard ? 0.08 : 0.1, ...o, x: p[0], y, z: p[2], dir: [-b.out[0], -b.out[1]] };
  c.draw(p[0], p[2], (k) => drawOutfall(k, opts));
}

export function crossStruts(c: Creek, o: { run?: Run; s0?: number; s1?: number; every?: number; below?: number; size?: number; finish?: BridgeFinish } = {}) {
  const run = o.run ?? c.run, s0 = o.s0 ?? 3, s1 = o.s1 ?? run.len - 3, n = Math.max(1, Math.round((s1 - s0) / (o.every ?? 6)));
  for (let i = 0; i <= n; i++) {
    const s = lerp(s0, s1, i / n), a = run.bank(s, 'left'), b = run.bank(s, 'right'), y = Math.min(a.top, b.top) - (o.below ?? 0.5);
    if (y < a.level + 0.8) continue;
    const A: V3 = a.at(-0.05, y), B: V3 = b.at(-0.05, y);
    if (c.onWay((A[0] + B[0]) / 2, (A[2] + B[2]) / 2, 1.5)) continue;
    c.draw(A[0], A[2], (k) => drawStrut(k, A, B, o));
  }
}


export interface DiscOptions {
  centre: readonly [number, number];
  radius: number;
  dir: readonly [number, number];
  y: number | ((u: number) => number);
  walks?: number | [number, number];
  reach?: number | [number, number];
  ends?: number | [number, number];
  opening?: number; shift?: number;
  skew?: number;
  depth?: number; band?: number;
  ground?: (x: number, z: number) => number;
  water?: number;
  finish?: BridgeFinish; trim?: BridgeFinish; frame?: BridgeFinish;
  abutmentFinish?: BridgeFinish;
  railing?: boolean;
  returns?: number;
  abutments?: boolean;
  seed?: number;
}

export const DISCS: Record<string, { centre: XZ; radius: number; walks: [number, number]; opening: number }> = {
  'osm:way/137624117': { centre: [-37.95, -420.8], radius: 5.65, walks: [4.8, 4.5], opening: 6 },
  'osm:way/192597621': { centre: [58.35, -426.2], radius: 4.55, walks: [3.7, 3.7], opening: 6.2 },
};

const BAND = fin('painted', 0x6a7264, 1.2, 0.3), TAN = fin('tinted', 0xc4ae88, 1.05, 0.4), MORTAR = fin('tinted', 0x8e8a80, 0.85, 0.4);
const pair = (v: number | [number, number] | undefined, d: number): [number, number] => (v === undefined ? [d, d] : typeof v === 'number' ? [v, v] : v);

function discGeom(o: DiscOptions) {
  const f = new Frame(o.centre[0], o.centre[1], o.dir[0], o.dir[1]), R = Math.max(1.5, o.radius);
  const yy = o.y, Y = typeof yy === 'number' ? (_u: number) => yy : yy;
  const hw = pair(o.walks, 3.6).map((w) => clamp(w / 2, 0.5, R * 0.85)), meet = hw.map((h) => Math.sqrt(R * R - h * h));
  const reach = pair(o.reach, 0).map((v, i) => Math.max(v, meet[i]));
  const room = o.water === undefined ? 9 : Y(0) - (o.water - 0.3);
  const D = o.depth ?? (room > 2.5 ? clamp(room - 2.1, 0.6, 0.9) : 0.9), band = Math.min(o.band ?? 0.3, D * 0.6);
  const ground = o.ground ?? (() => Y(0) - 3.8);
  const P = (u: number, w: number, h = 0): V => f.P(u, Y(u) + h, w);
  const G = (u: number, w: number) => { const p = f.xz(u, w); return ground(p[0], p[1]); };
  const U = (x: number, z: number) => (x - f.x) * f.ax + (z - f.z) * f.az;
  const Wd = (x: number, z: number) => -(x - f.x) * f.az + (z - f.z) * f.ax;
  const skew = clamp(o.skew ?? 0, -0.8, 0.8), open = clamp(o.opening ?? R * 1.2, 1, R * 1.8), sh = clamp(o.shift ?? 0, -R * 0.6, R * 0.6);
  const face = (i: number, w: number) => clamp(sh + (i ? 0.5 : -0.5) * open + skew * w, -reach[0] + 0.3, reach[1] - 0.3);
  const a0 = Math.atan2(hw[0], -meet[0]), a1 = Math.atan2(hw[1], meet[1]);
  const arc = (sg: number, n: number, rr = R): XZ[] => Array.from({ length: n + 1 }, (_, i) => { const t = lerp(a0, a1, i / n); return [Math.cos(t) * rr, sg * Math.sin(t) * rr] as XZ; });
  const n = Math.ceil((R * (a0 - a1)) / 0.6);
  const guard = (sg: number, i: number) => {
    if (o.returns !== undefined) return o.returns;
    if (!o.ground) return 0;
    let e = 0;
    for (let x = 0; x <= reach[i] - meet[i]; x += 0.25) { const u = (i ? 1 : -1) * (meet[i] + x); if (Y(u) - G(u, sg * (hw[i] + 0.4)) > 0.9) e = x + 0.6; }
    return e > 0 ? Math.max(e, 1.2) : 0;
  };
  const guards = [0, 1].map((i) => [-1, 1].map((sg) => Math.min(guard(sg, i), reach[i] - meet[i]))), ret = (sg: number, i: number) => guards[i][sg > 0 ? 1 : 0];
  const from = [0, 1].map((i) => meet[i] + Math.max(...guards[i]));
  const tip = [0, 1].map((i) => (o.ends === undefined || reach[i] - from[i] < 0.8 ? hw[i] : clamp(pair(o.ends, 0)[i] / 2, 0.5, hw[i])));
  const legHalf = (i: number, d: number) => (d <= from[i] ? hw[i] : lerp(hw[i], tip[i], clamp((d - from[i]) / (reach[i] - from[i]), 0, 1)));
  const leg = (sg: number, i: number, a: number, b: number, d = 0): XZ[] => {
    const cuts = from[i] > a + 0.05 && from[i] < b - 0.05 ? [a, from[i], b] : [a, b], out: XZ[] = [];
    for (let k = 1; k < cuts.length; k++) {
      const m = Math.max(1, Math.ceil((cuts[k] - cuts[k - 1]) / 1.5));
      for (let j = 1; j <= m; j++) { const x = lerp(cuts[k - 1], cuts[k], j / m); out.push([(i ? 1 : -1) * x, sg * (legHalf(i, x) + d)]); }
    }
    return out;
  };
  const edgeRun = (sg: number, n: number, e0: number, e1: number, rr = R): XZ[] => {
    const x0 = Math.min(e0, reach[0] - meet[0]), x1 = Math.min(e1, reach[1] - meet[1]), d = rr - R;
    return [...(x0 > 0.05 ? leg(sg, 0, meet[0], meet[0] + x0, d).reverse() : []), ...arc(sg, n, rr), ...(x1 > 0.05 ? leg(sg, 1, meet[1], meet[1] + x1, d) : [])];
  };
  const outline: XZ[] = [...edgeRun(1, n, 1e3, 1e3), ...edgeRun(-1, n, 1e3, 1e3).reverse()].map(([u, w]) => f.xz(u, w));
  const rails: BridgeRailLine[] = ([1, -1] as const).map((sg) => ({ path: edgeRun(sg, n, ret(sg, 0), ret(sg, 1), R + 0.04).map(([u, w]) => P(u, w)), inside: sg > 0 ? -1 : 1, side: sg }));
  return { f, R, Y, hw, meet, reach, D, band, skew, face, P, G, U, Wd, arc, edgeRun, ret, leg, legHalf, tip, outline, rails, n };
}

export function discPlan(o: DiscOptions) {
  const g = discGeom(o);
  const abutments = [0, 1].map((i) => [-1, 1].map((sg) => { const w = sg * g.R; return g.f.xz(g.face(i, w), w); }));
  return { outline: g.outline, rails: g.rails, abutments, height: (x: number, z: number) => g.Y(g.U(x, z)) };
}

interface PrairieLook { layer: string; tint: number; k: number; wear: number }
interface PrairieOpts {
  q: number; mid: Kit; fine: (x: number, z: number) => Kit;
  look: PrairieLook; trim: PrairieLook;
  inside: number; height: number; bay: number; gap: number; drop: number; base: number;
  range?: [number, number]; ends?: [boolean, boolean]; lean?: boolean;
}
const PRAIRIE_PAINT: PrairieLook = { layer: 'painted', tint: 0x7a8474, k: 1.35, wear: 0.12 };

function prairieRun(path: readonly (readonly number[])[], o: PrairieOpts) {
  const P: number[][] = [], S: number[] = [];
  for (const p of path) {
    const l = P[P.length - 1], d = l ? Math.hypot(p[0] - l[0], p[2] - l[2]) : 0;
    if (l && d < 0.03) continue;
    S.push(l ? S[S.length - 1] + d : 0); P.push([p[0], p[1], p[2]]);
  }
  const L = S[S.length - 1] ?? 0;
  if (P.length < 2 || L < 0.25) return;
  const dir = P.slice(1).map((p, i) => [(p[0] - P[i][0]) / (S[i + 1] - S[i]), (p[2] - P[i][2]) / (S[i + 1] - S[i])]);
  const corners = [0];
  const M = P.map((_, i) => {
    const a = dir[Math.max(0, i - 1)], b = dir[Math.min(dir.length - 1, i)];
    let mx = -(a[1] + b[1]), mz = a[0] + b[0];
    const l = Math.hypot(mx, mz) || 1;
    mx /= l; mz /= l;
    const k = Math.min(2, 1 / Math.max(0.3, mz * a[0] - mx * a[1]));
    if (i > 0 && i < P.length - 1 && a[0] * b[0] + a[1] * b[1] < 0.94) corners.push(S[i]);
    return [mx * k, mz * k];
  });
  corners.push(L);
  const mix = (a: number, b: number, t: number) => a + (b - a) * t;
  const seg = (s: number) => { let i = 0; while (i < P.length - 2 && S[i + 1] <= s) i++; return i; };
  const at = (s: number) => {
    const i = seg(s), t = Math.max(0, Math.min(1, (s - S[i]) / (S[i + 1] - S[i])));
    return [mix(P[i][0], P[i + 1][0], t), mix(P[i][1], P[i + 1][1], t), mix(P[i][2], P[i + 1][2], t), mix(M[i][0], M[i + 1][0], t), mix(M[i][1], M[i + 1][1], t)];
  };
  const H = (s: number, off: number, h: number) => { const a = at(s); return [a[0] + a[3] * off, a[1] + h, a[2] + a[4] * off]; };
  const paint = (k: Kit, f: PrairieLook, m = 1) => k.paint(f.layer, f.tint, f.k * m, f.wear);
  const { q, mid, inside: ins } = o, close = q === 2 && !o.lean;
  const near = (s: number) => { const a = at(s); return q === 2 ? o.fine(a[0], a[2]) : mid; };

  const posts = [0];
  for (let i = 1; i < corners.length; i++) {
    const a = corners[i - 1], b = corners[i], n = Math.max(1, Math.round((b - a) / o.bay));
    for (let j = 1; j <= n; j++) posts.push(mix(a, b, j / n));
  }
  const [r0, r1] = o.range ?? [0, L], mine = (s: number) => s >= r0 - 1e-6 && (s < r1 - 1e-6 || r1 >= L - 1e-6);
  const bays: number[] = [];
  for (let i = 0; i < posts.length - 1; i++) if (mine(posts[i])) bays.push(i);

  const top = o.height - 0.15, bot = o.base + 0.08, hoff = ins * 0.07;
  const box = (w: number, h0: number, h1: number, c = 0) => [[c - w, h0], [c + w, h0], [c + w, h1], [c - w, h1]];
  if (bays.length) {
    const a = posts[bays[0]], b = posts[bays[bays.length - 1] + 1], gap = q === 2 ? 0.8 : q ? 1.2 : 3, ss = [a];
    for (const s of S) if (s > a && s < b - gap * 0.5 && (s - ss[ss.length - 1] >= gap || corners.includes(s))) ss.push(s);
    ss.push(b);
    const line = (off: number, h = 0) => ss.map((s) => H(s, off, h));
    paint(mid, o.trim);
    if (q) mid.pipe(line(hoff, o.height - 0.028), 0.028, close ? 6 : 4, true);
    else mid.sweep(box(0.03, o.height - 0.06, o.height), line(hoff));
    paint(mid, o.look);
    if (q) for (const h of [top, bot]) mid.sweep(box(0.022, h, h + 0.03), line(0), { caps: true });
    else mid.sweep(box(0.02, bot, bot + 0.05), line(0));
  }

  const post = (k: Kit, s: number, off: number, h0: number, h1: number, l: number, w = l, sides = 4, cap = false) => {
    const a = at(s), ml = Math.hypot(a[3], a[4]) || 1, wx = a[3] / ml, wz = a[4] / ml, fx = wz, fz = -wx;
    const x = a[0] + a[3] * off, z = a[2] + a[4] * off, y = a[1];
    const C = (sides === 3 ? [[-0.5, -0.4], [0.5, -0.4], [0, 0.6]] : [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]])
      .map(([i, j]) => [fx * i * l + wx * j * w, fz * i * l + wz * j * w]);
    const c = k.c;
    for (let i = 0; i < C.length; i++) {
      const p = C[i], e = C[(i + 1) % C.length], ex = e[0] - p[0], ez = e[1] - p[1], el = Math.hypot(ex, ez) || 1, v = k.n;
      const put = (r: number[], h: number, m: number, u: number) => {
        const id = k.v(x + r[0], y + h, z + r[1], ez / el, 0, -ex / el, h, u + s) * 4;
        for (let j = 0; j < 3; j++) k.col[id + j] = Math.min(255, c[j] * m);
      };
      put(p, h0, 0.8, 0); put(p, h1, 1.1, 0); put(e, h1, 1.1, el); put(e, h0, 0.8, el);
      k.idx.push(v, v + 1, v + 2, v, v + 2, v + 3);
    }
    if (cap) k.poly(C.map((p) => [x + p[0], y + h1, z + p[1]]).reverse(), [0, 1, 0]);
  };

  posts.forEach((s, i) => {
    if (!mine(s) || (i === 0 && o.ends?.[0] === false) || (i === posts.length - 1 && o.ends?.[1] === false)) return;
    if (!q && i % 3) return;
    paint(mid, o.look);
    post(mid, s, 0, o.base - o.drop, top + 0.03, 0.06, 0.06, 4, true);
    if (!q) return;
    mid.tube(H(s, 0, top + 0.01), H(s, hoff, o.height - 0.03), 0.022, 4);
    if (q < 2) return;
    const k = paint(near(s), o.look, 0.85);
    if (o.drop > 0.05) {
      post(k, s, ins * 0.03, -o.drop, -0.03, 0.15, 0.02);
      if (close) for (const d of [-0.055, 0.055]) for (const h of [-o.drop + 0.05, -0.08]) {
        const a = at(s), p = H(s, ins * 0.018, h), ml = Math.hypot(a[3], a[4]) || 1, fx = a[4] / ml, fz = -a[3] / ml;
        paint(k, o.look, 1.5).block([p[0] + fx * d, p[1], p[2] + fz * d], [fx, 0, fz], [0, 1, 0], [a[3] / ml, 0, a[4] / ml], 0.01, 0.01, 0.008, 0, false);
      }
    } else post(k, s, 0, o.base - 0.01, o.base + 0.014, 0.15, 0.15, 4, true);
  });
  if (!q) return;
  const t = close ? 0.022 : 0.03, sides = close ? 4 : 3, lo = bot + 0.17, hi = top - 0.15;
  for (const i of bays) {
    const a = posts[i], len = posts[i + 1] - a, groups = Math.max(1, Math.round(len / (Math.max(0.08, o.gap) * 5.2)));
    const cells = groups * 5 + 1, u = (j: number) => a + (len * j) / cells;
    for (let g = 0; g < groups; g++) {
      const j0 = 1 + g * 5, j1 = j0 + 4, k = paint(near(u(j0 + 2)), o.look);
      post(paint(mid, o.look), u(j0), 0, bot + 0.02, top + 0.01, t * 1.2, t * 1.2, 3);
      if (q === 2) post(k, u(j1), 0, bot + 0.02, top + 0.01, t, t, sides);
      for (const h of [lo, hi]) k.sweep(box(0.014, h, h + 0.022), [H(u(j0), 0, 0), H(u(j1), 0, 0)]);
      post(mid, u(j0 + 2), 0, lo + 0.01, hi + 0.01, t * 1.2, t * 1.2, 3);
      if (close) for (const j of [1, 3]) post(k, u(j0 + j), 0, lo + 0.01, hi + 0.01, t, t, sides);
    }
  }
}

export function drawDisc(target: BridgeTarget, opts: DiscOptions): BridgeRailLine[] {
  const o = norm(opts), g = discGeom(opts), { f, R, Y, P, G, D, band } = g;
  const c = new Ctx(target, axisAt(f.x, f.z, f.ax, f.az), o.seed ?? Math.round(f.x * 3 + f.z * 7), o.water);
  const floor = o.finish ?? fin('tinted', 0xcabfae, 1.15, 0.2), metal = o.trim ?? BAND, stone = o.frame ?? TAN, rough = o.abutmentFinish ?? LIME;
  const n = c.q === 2 ? g.n : c.q ? Math.ceil(g.n / 2) : 8, k = c.big.k, abut = o.abutments !== false;
  const run = g.edgeRun(1, n, 1e3, 1e3);
  apply(k, floor);
  const cols = c.q === 2 ? [-1, -0.85, 0, 0.85, 1] : [-1, 1];
  const m = (u: number, w: number, e: number) => (Math.abs(e) === 1 && c.q === 2 ? 0.9 : 1) * (0.95 + 0.08 * noise(u / 3, w / 3, c.seed));
  for (let i = 1; i < run.length; i++) {
    const [u0, w0] = run[i - 1], [u1, w1] = run[i];
    for (let j = 1; j < cols.length; j++) {
      const a = cols[j - 1], b = cols[j];
      quadK(k, [P(u0, a * w0), P(u1, a * w1), P(u1, b * w1), P(u0, b * w0)], UP, [m(u0, a * w0, a), m(u1, a * w1, a), m(u1, b * w1, b), m(u0, b * w0, b)]);
    }
  }
  apply(k, CONC, 0.55);
  for (let i = 1; i < run.length; i++) {
    const [u0, w0] = run[i - 1], [u1, w1] = run[i];
    if (abut && (u1 < Math.min(g.face(0, -R), g.face(0, R)) || u0 > Math.max(g.face(1, -R), g.face(1, R)))) continue;
    quadK(k, [P(u0, -w0, -D), P(u1, -w1, -D), P(u1, w1, -D), P(u0, w0, -D)], DOWN, [1, 1, 1, 1]);
  }
  apply(k, floor, 0.8);
  for (const i of [0, 1]) {
    const sg = i ? 1 : -1, u = sg * g.reach[i], w = g.tip[i], lo = Math.min(-0.4, Math.min(G(u, -w), G(u, 0), G(u, w)) - Y(u) - 0.3);
    quadK(k, [P(u, -w, lo), P(u, w, lo), P(u, w), P(u, -w)], [f.ax * sg, 0, f.az * sg], [0.7, 0.7, 1, 1]);
  }
  const F = c.fine(f.x, f.z);
  if (F) {
    const kk = apply(F.k, floor, 0.55);
    for (let r = R - 1.3; r > 0.8; r -= 1.8) {
      const seg = Math.ceil(r * 12), at = (j: number, e: number) => { const t = (j / seg) * Math.PI * 2; return P(Math.cos(t) * (r + e), Math.sin(t) * (r + e), 0.004); };
      for (let i = 0; i < seg; i++) quadK(kk, [at(i, -0.008), at(i + 1, -0.008), at(i + 1, 0.008), at(i, 0.008)], UP, [1, 1, 1, 1]);
    }
    for (const i of [0, 1]) for (let u = g.meet[i] + 0.6; u < g.reach[i] - 0.3; u += 2.4) {
      const s = i ? u : -u, w = g.legHalf(i, u);
      quadK(kk, [P(s - 0.008, -w, 0.004), P(s + 0.008, -w, 0.004), P(s + 0.008, w, 0.004), P(s - 0.008, w, 0.004)], UP, [1, 1, 1, 1]);
    }
  }
  const axisOf = (pts: XZ[], sg: number) => rimAxis((sg < 0 ? [...pts].reverse() : pts).map(([u, w]) => f.xz(u, w)));
  const yOn = (A: Axis) => (s: number) => { const p = A.at(s); return Y(g.U(p[0], p[1])); };
  for (const sg of [1, -1]) {
    const e = [g.ret(sg, 0), g.ret(sg, 1)];
    const A = axisOf(g.edgeRun(sg, n, e[0], e[1]), sg), d = new Draft(A, k), yAt = yOn(A), ss = Array.from(A.line.s);
    d.fine = c.q === 2; d.far = !c.q;
    d.use(metal).loft(ss, () => [[-0.02, -band, 0.6], [0.012, -band, 0.75], [0.012, 0.006, 1.1], [-0.04, 0.006, 1.1], [-0.04, -0.01, 1]], yAt, { open: true });
    d.use(RUBBLE).loft(ss, () => [[-0.01, -D, 0.85], [-0.01, -band, 0.9]], yAt, { open: true });
    if (c.q === 2) {
      const mid = A.xz(A.len / 2), fd = new Draft(A, c.fine(mid[0], mid[1])!.k);
      fd.use(MORTAR).loft(ss, () => [[-0.004, -D, 0.9], [-0.004, -band, 0.8]], yAt, { open: true });
      masonry(c, alongFace(A, -0.004, 1, yAt), 0, A.len, () => -D, () => -band, 'ledge', stone, (_u, h) => lerp(1.02, 0.85, smooth(-band - 0.2, -band, h)), sg + 3, 1.1);
    }
    for (const i of [0, 1]) {
      const from = g.meet[i] + (e[i] > 0.05 ? e[i] : 0), len = g.reach[i] - from;
      if (len < 0.05) continue;
      const dir = i ? 1 : -1, w = sg * g.hw[i], pts: XZ[] = [[dir * from, w], ...g.leg(sg, i, from, g.reach[i])];
      const B = axisOf(i ? pts : pts.reverse(), sg), yb = yOn(B);
      new Draft(B, k).use(floor, 0.85).loft([0, B.len], () => [[0, -D, 0.7], [0, 0, 1]], yb, { open: true });
      const p = (o2: number, h: number) => P(dir * from, w + sg * o2, h);
      quadK(apply(k, metal, 0.8), [p(-0.04, -band), p(0.012, -band), p(0.012, 0.006), p(-0.04, 0.006)], [f.ax * dir, 0, f.az * dir], [1, 1, 1, 1]);
    }
    if (!abut) continue;
    const E = axisOf(g.edgeRun(sg, n, 1e3, 1e3), sg), ye = yOn(E), face = alongFace(E, -0.06, 1);
    const inside = (s: number) => { const p = E.at(s), u = g.U(p[0], p[1]), w = g.Wd(p[0], p[1]); return Math.min(u - g.face(0, w), g.face(1, w) - u); };
    const low = (s: number) => {
      const p = face.P(s, 0, 0.3), u = g.U(p[0], p[2]), w = g.Wd(p[0], p[2]);
      let y = opts.ground ? opts.ground(p[0], p[2]) : G(0, 0);
      for (const i of [0, 1]) { const v = g.face(i, w); if (Math.abs(u - v) < 1.5) y = Math.min(y, G(v + (i ? -0.8 : 0.8), w)); }
      return Math.min(y, ye(s) - D) - 0.4;
    };
    const st = Array.from(E.line.s), marks = [st[0]];
    for (let i = 1; i < st.length; i++) {
      const a = inside(st[i - 1]), b = inside(st[i]);
      if (a * b < 0) marks.push(lerp(st[i - 1], st[i], a / (a - b)));
      marks.push(st[i]);
    }
    let cur: number[] = [];
    const flush = () => {
      if (cur.length > 1 && cur.some((s) => ye(s) - D - low(s) > 0.5)) {
        apply(k, backing(c, 'ledge', rough), 0.9);
        for (let i = 1; i < cur.length; i++) { const a = cur[i - 1], b = cur[i]; quadK(k, [face.P(a, low(a), 0), face.P(b, low(b), 0), face.P(b, ye(b) - D + 0.02, 0), face.P(a, ye(a) - D + 0.02, 0)], face.at!((a + b) / 2).N, [0.75, 0.75, 0.95, 0.95]); }
        const cuts = cur.filter((s, i) => i === 0 || i === cur.length - 1 || (() => { const a = E.at(s - 0.02), b = E.at(s + 0.02); return a[2] * b[2] + a[3] * b[3] < 0.94; })());
        if (c.q === 2) for (let i = 1; i < cuts.length; i++) masonry(c, face, cuts[i - 1], cuts[i], (s) => low(s) + 0.25, (s) => ye(s) - D, 'ledge', rough, undefined, sg + 20 + Math.round(cuts[i - 1]));
      }
      cur = [];
    };
    for (let i = 1; i < marks.length; i++) {
      if (inside((marks[i - 1] + marks[i]) / 2) < 0) { if (!cur.length) cur.push(marks[i - 1]); cur.push(marks[i]); } else flush();
    }
    flush();
  }
  if (abut) for (const i of [0, 1]) {
    const [pa, pb] = abutmentEnds(g, i), fr = Frame.between(f.xz(pa[0], pa[1]), f.xz(pb[0], pb[1])), L = Math.hypot(pb[0] - pa[0], pb[1] - pa[1]);
    const sg = i ? -1 : 1, dir = (-fr.az * f.ax + fr.ax * f.az) * sg > 0 ? 1 : -1;
    const uv = (v: number): XZ => [lerp(pa[0], pb[0], v / L), lerp(pa[1], pb[1], v / L)];
    const top = (v: number) => Y(uv(v)[0]) - D + 0.03;
    const gr = (v: number) => { const [u, w] = uv(v); return Math.min(G(u + sg * 0.8, w), G(u, w), top(v) - 0.2); };
    wallFace(c, fr, 0, L, 0, dir, gr, top, 'ledge', rough, { cover: (v) => lerp(0.95, 0.62, smooth(0, 2.5, Math.min(v, L - v))), lip: 0.5, salt: sg + 40 });
  }
  if (o.railing !== false) {
    const look = o.trim ? { layer: o.trim.id, tint: o.trim.tint ?? 0xffffff, k: o.trim.k ?? 1, wear: o.trim.wear ?? 0.3 } : PRAIRIE_PAINT;
    for (const l of g.rails) prairieRun(l.path, { q: c.q, mid: c.mid.k, fine: (x, z) => c.fine(x, z)?.k ?? c.mid.k, look, trim: look, inside: l.inside, height: 1.07, bay: 1.8, gap: 0.11, drop: 0.24, base: 0 });
  }
  c.done();
  return g.rails;
}

function abutmentEnds(g: ReturnType<typeof discGeom>, i: number): [XZ, XZ] {
  const end = (sg: number): XZ => {
    const within = (w: number) => { const u = g.face(i, sg * w), j = u < 0 ? 0 : 1; return w <= g.hw[j] || u * u + w * w <= g.R * g.R; };
    let a = 0, b = g.R;
    for (let k = 0; k < 20; k++) { const m = (a + b) / 2; if (within(m)) a = m; else b = m; }
    const w = sg * Math.max(0.2, a - 0.05);
    return [g.face(i, w), w];
  };
  return [end(-1), end(1)];
}

function fitOpening(f: Frame, R: number, Y: (u: number) => number, ground: (x: number, z: number) => number, want: number) {
  const rows: [number, number, number][] = [];
  for (let j = -3; j <= 3; j++) {
    const w = (j / 3) * R * 0.7;
    let a = Infinity, b = -Infinity, deep = 0;
    const room: number[] = [];
    for (let u = -R - 3; u <= R + 3; u += 0.25) { const p = f.xz(u, w); room.push(Y(u) - ground(p[0], p[1])); deep = Math.max(deep, room[room.length - 1]); }
    if (deep < 1.5) continue;
    room.forEach((r, i) => { if (r > deep * 0.75) { const u = -R - 3 + i * 0.25; a = Math.min(a, u); b = Math.max(b, u); } });
    rows.push([w, a, b]);
  }
  if (rows.length < 3) return { opening: want, shift: 0, skew: 0 };
  const N = rows.length, mw = rows.reduce((s, r) => s + r[0], 0) / N, mm = rows.reduce((s, r) => s + (r[1] + r[2]) / 2, 0) / N;
  let num = 0, den = 0;
  for (const [w, a, b] of rows) { num += (w - mw) * ((a + b) / 2 - mm); den += (w - mw) ** 2; }
  let skew = clamp(num / (den || 1), -0.8, 0.8);
  if (Math.abs(skew) < 0.08) skew = 0;
  const lo = Math.min(...rows.map(([w, a]) => a - skew * w)), hi = Math.max(...rows.map(([w, , b]) => b - skew * w));
  const avg = rows.reduce((s, r) => s + r[2] - r[1], 0) / N;
  const found = Math.min(hi - lo, avg + 1) - 0.15;
  const opening = clamp(Math.abs(found - want) < 0.6 ? found : Math.max(want, found), 2, R * 1.8);
  return { opening, shift: clamp((lo + hi) / 2, -R * 0.6, R * 0.6), skew };
}

export function placeDisc(c: Creek, b: Bridge, o: Partial<DiscOptions> = {}) {
  const known = DISCS[b.id] ?? (b.disc && { centre: b.disc.at, radius: b.disc.r, walks: [b.disc.walk, b.disc.walk] as [number, number], opening: b.disc.r * 1.2 }), A = b.at(0), B = b.at(b.len), l = Math.hypot(B[0] - A[0], B[2] - A[2]) || 1, dx = (B[0] - A[0]) / l, dz = (B[2] - A[2]) / l;
  const along = (x: number, z: number) => (x - A[0]) * dx + (z - A[2]) * dz;
  const t = known ? clamp(along(known.centre[0], known.centre[1]), 0, l) : (b.over[0] + b.over[1]) / 2;
  const centre: [number, number] = o.centre ? [o.centre[0], o.centre[1]] : [A[0] + dx * t, A[2] + dz * t];
  const tc = along(centre[0], centre[1]), radius = o.radius ?? known?.radius ?? 4.5;
  const walks = known ? (dz >= 0 ? known.walks : ([known.walks[1], known.walks[0]] as [number, number])) : Math.max(2.4, b.half[0] + b.half[1]);
  const y = o.y ?? ((u: number) => b.deck(clamp(tc + u, 0, b.len)) + 0.02);
  const ground = o.ground ?? ((x: number, z: number) => c.ground(x, z)), dir = o.dir ?? [dx, dz];
  const fit = fitOpening(new Frame(centre[0], centre[1], dir[0], dir[1]), radius, typeof y === 'number' ? () => y : y, ground, known?.opening ?? clamp(b.over[1] - b.over[0], 3, radius * 1.4));
  const reach = pair(o.reach, 0), far = o.reach === undefined ? [tc, l - tc] : reach, fr = new Frame(centre[0], centre[1], dir[0], dir[1]);
  const ends = [-1, 1].map((sg, i) => {
    const p = fr.xz(sg * (far[i] + 1));
    const hit = c.M.g.near(p[0], p[1], 4, (e) => !e.hidden).filter((h) => h.d < h.e.hw + 0.5).sort((a, b) => b.e.hw - a.e.hw)[0];
    return hit ? Math.max(hit.e.hw, b.half[0], b.half[1]) * 2 : 1e3;
  }) as [number, number];
  const opts: DiscOptions = { centre, radius, dir, y, walks, reach: [tc, l - tc], ends, ...fit, ground, water: c.water(centre[0], centre[1]), ...o };
  const g = discGeom(opts), plan = discPlan(opts);
  b.claim({ guards: false });
  c.platform(g.outline, plan.height);
  c.clearGrass(g.outline);
  c.clearPlants(g.outline);
  c.clearTrees(g.outline);
  c.remove(...c.items().filter((it) => it.kind !== 'asset' && inRing(g.outline, it.x, it.z)));
  c.mass(g.outline, g.Y(0) - g.D, g.Y(0) + 2.5);
  c.draw(centre[0], centre[1], (k) => { drawDisc(k, opts); });
  if (opts.railing !== false) for (const r of g.rails) {
    c.wall(r.path.map((p) => [p[0], p[1], p[2]] as V3), 1.07, 0.15, 'railing');
  }
  if (opts.abutments !== false) for (const i of [0, 1]) {
    const [pa, pb] = abutmentEnds(g, i), sg = i ? 1 : -1, back = (p: XZ) => g.f.xz(p[0] + sg * 0.5, p[1] * 0.9);
    const y0 = Math.min(g.G(pa[0], pa[1]), g.G(g.face(i, 0), 0), g.G(pb[0], pb[1])) - 0.5;
    addSolids(c, [{ a: back(pa), b: back(pb), y0, y1: Math.min(g.Y(pa[0]), g.Y(pb[0])) - g.D, thick: 1 }]);
  }
  return { ...plan, options: opts };
}
