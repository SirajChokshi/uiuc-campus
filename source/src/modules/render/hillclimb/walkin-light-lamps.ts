
import * as THREE from 'three/webgpu';
import type { Lamp, LampPool } from '../lamps.ts';
import { lampPower } from '../lamps.ts';
import { clamp01, ease, LAMPS, lerp } from './walkin-light-ease.ts';

type N = any;
interface Slot { light: THREE.PointLight; lamp: Lamp | null; fade: number; lit?: THREE.Vector4; power?: number; gone?: boolean }
type Pool = {
  slots: Slot[]; inner: Slot[]; pos: THREE.Vector4[]; table: THREE.Vector4[]; col: THREE.Vector4[]; innerPos: THREE.Vector4[]; innerAt: number;
  count: N; innerCount: N; total: N; split: N; bins: { fill(s: THREE.Vector4[], n: number): void } | null; innerBins: { fill(s: THREE.Vector4[], n: number): void } | null;
  timer: number; outdoor: number; busy: number; rev: number; crossing: number; linger: boolean; homes: { frame(s: Slot[], cam: THREE.Camera, inside: boolean): void } | null;
  full: WeakMap<() => void, [Lamp, number]>;
  handover: { settle(alive: (l: Lamp) => boolean, pass: (a: Lamp, b: Lamp | null) => void): void };
  alive(l: Lamp): boolean; pass(a: Lamp, b: Lamp | null): void; free(s: Slot): void; kneeOf(l: Lamp): number; crowding(x: number, z: number, r: number): number;
  around(x: number, z: number, r: number): Iterable<Lamp>; source(): { around(x: number, z: number, r: number, each: (l: Lamp) => void): void };
  update(dt: number, cam: THREE.Camera, level: number, inside: ((l: Lamp) => boolean) | null, snap: boolean): void;
  updateInner(dt: number, cam: THREE.Camera, inside: ((l: Lamp) => boolean) | null, snap: boolean): void;
};

export interface LampSpec { at: { x: number; y: number; z: number }; color?: THREE.ColorRepresentation; power?: number; range?: number }

export function ghostLamp(q: LampSpec): Lamp {
  const range = Math.min(Math.max((q.range ?? 22) || 22, 1), 120);
  return { x: q.at.x, y: q.at.y, z: q.at.z, color: new THREE.Color(q.color ?? 0xffc890), power: lampPower(q.power, range), range, indoors: false, score: 0, slot: -1, share: 1, rev: -1, knee: -1 };
}
const same = (a: Lamp, b: Lamp) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y) + Math.abs(a.z - b.z) < 0.02 && a.range === b.range;

const ref2 = (l: Lamp) => Math.max(1, l.range / 3) ** 2;

export function rank(l: Lamp, p: THREE.Vector3Like, f: THREE.Vector3Like, inside: boolean, held: boolean) {
  const R = inside ? 40 : 110, dx = l.x - p.x, dy = l.y - p.y, dz = l.z - p.z, d = Math.hypot(dx, dy, dz);
  if (l.power <= 0 || d > R + l.range) return Infinity;
  const behind = dx * f.x + dy * f.y + dz * f.z < -l.range * 0.6;
  return Math.max(0, d - l.range * 0.5) * (behind ? 1.8 : 1) * (held ? 0.85 : 1) + (inside ? Math.abs(dy) * 3 : 0);
}

interface Track {
  l: Lamp;
  w: number;
  side: number;
  want: boolean;
  wait: number;
  rate: number;
}

export class Tracks {
  list: Track[] = [];
  private cap: number;
  constructor(cap: number) { this.cap = cap; }

  aim(want: Lamp[], seconds = LAMPS) {
    const W = new Set(want), have = new Set<Lamp>();
    this.list = this.list.filter((t) => t.w > 0 || W.has(t.l));
    for (const t of this.list) { t.want = W.has(t.l); have.add(t.l); }
    const fresh = want.filter((l) => !have.has(l)), going = this.list.filter((t) => !t.want);
    const spare = Math.max(0, this.cap - this.list.length), swaps = Math.max(0, fresh.length - spare);
    const turn = Math.max(0.12, Math.min(seconds * 0.4, (seconds * 1.5) / Math.max(1, swaps))), gap = swaps > 1 ? Math.max(0, seconds - 2 * turn) / (swaps - 1) : 0;
    going.forEach((t, i) => { if (i < swaps) { t.wait = i * gap; t.rate = 1 / turn; } else { t.wait = 0; t.rate = 1 / seconds; } });
    for (const t of this.list) if (t.want && t.w > 0) { t.wait = 0; t.rate = 1 / seconds; }
    fresh.forEach((l, i) => this.list.push({ l, w: 0, side: -1, want: true, wait: i < spare ? 0 : (i - spare) * gap + turn, rate: i < spare ? 1 / seconds : 1 / turn }));
  }

  step(dt: number, side: number, seconds = LAMPS) {
    let used = 0;
    for (const t of this.list) if (t.w > 0) used++;
    for (const t of this.list) {
      if (t.side < 0) t.side = side;
      const d = dt / seconds;
      t.side += Math.max(-d, Math.min(d, side - t.side));
      if (t.wait > 0) { t.wait -= dt; continue; }
      if (t.want) { if (dt <= 0) continue; if (t.w === 0) { if (used >= this.cap) continue; used++; } t.w = Math.min(1, t.w + dt * t.rate); }
      else if (t.w > 0) { t.w = Math.max(0, t.w - dt * t.rate); if (t.w === 0) used--; }
    }
    if (this.list.some((t) => !t.want && t.w <= 0)) this.list = this.list.filter((t) => t.want || t.w > 0);
  }

  done(side: number) { return this.list.every((t) => t.want && t.w >= 1 && t.side === side); }
}

export function lampLook(l: Lamp, level: number, knee: number, side: number, out: [number, number] = [0, 0]): [number, number] {
  const d2 = ref2(l), street = l.power * level * l.share, inn = l.power * 1.2, soft = d2 * 0.7;
  if (side <= 0) { out[0] = street; out[1] = -knee; return out; }
  if (side >= 1) { out[0] = inn; out[1] = soft; return out; }
  const s = soft * side, seen = lerp(street / d2, inn / (d2 + soft), side);
  out[0] = seen * (d2 + s); out[1] = Math.max(s, 1e-4);
  return out;
}

export class LampMix {
  private P: Pool;
  private tracks: Tracks;
  private fwd = new THREE.Vector3();
  private timer = 0;
  private innerTimer = 0;
  private ghosts: Lamp[] = [];
  private inner: { l: Lamp; w: number; want: boolean }[] = [];
  mixing = false;
  split = false;
  private side = 0;
  private src: ReturnType<Pool['source']>;

  constructor(pool: LampPool) {
    this.P = pool as unknown as Pool;
    this.tracks = new Tracks(this.P.slots?.length ?? 0);
    this.src = this.P.source();
  }

  get usable() { return !!this.P.slots?.length && !!this.P.col; }
  get canSplit() { return this.usable && this.P.inner.length > 0; }

  expect(list: LampSpec[], gone: (() => void)[] = []) {
    this.ghosts = list.map(ghostLamp).filter((l) => l.power > 0); this.innerTimer = 0;
    this.gone = new Set(gone.flatMap((f) => this.P.full?.get(f)?.[0] ?? []));
  }
  again(list: LampSpec[]) {
    const was = this.ghosts, next = list.map(ghostLamp).filter((l) => l.power > 0).map((l) => was.find((q) => same(q, l)) ?? l);
    const keep = new Set(next), lost = new Set(was.filter((l) => !keep.has(l)));
    this.ghosts = next; this.innerTimer = 0; this.sticky = false;
    this.inner = this.inner.filter((e) => !lost.has(e.l) && (keep.has(e.l) || this.P.alive(e.l) || next.some((q) => same(q, e.l))));
  }
  private gone = new Set<Lamp>();

  private pick(cam: THREE.Camera, inside: boolean, cap: number, held: Set<Lamp>, ghosts: boolean) {
    const p = cam.position, f = cam.getWorldDirection(this.fwd), R = inside ? 40 : 110, c: [number, Lamp][] = [];
    const add = (l: Lamp) => { const r = rank(l, p, f, inside, held.has(l)); if (r < Infinity) c.push([r, l]); };
    if (inside) {
      for (const l of this.P.around(p.x, p.z, R)) if (!ghosts || !this.gone.has(l)) add(l);
      if (ghosts) for (const l of this.ghosts) add(l);
    } else this.src.around(p.x, p.z, R, add);
    c.sort((a, b) => a[0] - b[0]);
    return c.slice(0, cap).map((q) => q[1]);
  }

  private share(l: Lamp) { if (l.rev !== this.P.rev) { l.rev = this.P.rev; l.share = 1 - 0.45 * this.P.crowding(l.x, l.z, 35); } }

  begin(inside: boolean) {
    if (!this.usable) return;
    const P = this.P;
    if (!this.mixing) {
      this.tracks.list = [];
      for (const s of P.slots) if (s.lamp) this.tracks.list.push({ l: s.lamp, w: Math.max(s.fade, 1e-3), side: inside ? 0 : 1, want: true, wait: 0, rate: 1 });
      this.mixing = true;
    }
    this.side = inside ? 1 : 0; this.timer = 0; this.fresh = true; this.age = 0;
    P.crossing = 0; P.linger = false;
  }

  adopt(cam: THREE.Camera) {
    if (!this.ghosts.length || !this.inner.length) return;
    const real: Lamp[] = [];
    for (const l of this.P.around(cam.position.x, cam.position.z, 40)) real.push(l);
    const G = new Set(this.ghosts);
    for (const e of this.inner) if (G.has(e.l)) { const r = real.find((l) => same(l, e.l)); if (r) e.l = r; else e.want = false; } else if (!this.P.alive(e.l)) e.want = false;
    if (this.wasAhead) { this.innerTimer = 0.5; this.mend = 1; }
    this.wasAhead = false;
  }

  update(dt: number, cam: THREE.Camera, level: number) {
    const P = this.P, inside = this.side === 1, T = this.tracks;
    P.handover.settle(P.alive, P.pass);
    P.homes?.frame(P.slots, cam, inside);
    P.outdoor = inside ? 0 : level;
    P.crossing = 0;
    if ((this.timer -= dt) <= 0 && (this.fresh || this.age > LAMPS * 1.5)) {
      this.timer = 0.2;
      const f = cam.getWorldDirection(this.fwd), p = cam.position;
      P.busy = inside || level <= 0.001 ? 0 : P.crowding(p.x + f.x * 10, p.z + f.z * 10, 35);
      const held = new Set(T.list.map((t) => t.l));
      const want = inside ? (this.split && this.inner.length ? this.inner.filter((e) => e.want).map((e) => e.l) : this.pick(cam, true, P.slots.length, held, false))
        : level <= 0.001 ? [] : this.pick(cam, false, P.slots.length, held, false);
      const now = T.list.filter((t) => t.want);
      if (now.length !== want.length || !now.every((t) => want.includes(t.l)) || this.fresh) { T.aim(want); this.fresh = false; }
      if (!inside) for (const l of want) this.share(l);
    }
    this.age += dt;
    T.step(dt, this.side);
    this.write(cam, level);
    if (T.done(this.side)) this.end();
  }
  private fresh = true;
  private age = 0;
  private look: [number, number] = [0, 0];

  private write(cam: THREE.Camera, level: number) {
    const P = this.P, live = this.tracks.list.filter((t) => t.w > 0);
    for (const s of P.slots) if (s.lamp) P.free(s);
    let n = 0;
    for (const t of live) {
      const s = P.slots[n]; if (!s) break;
      const l = t.l, k = ease(t.w), side = ease(t.side);
      if (side < 1) this.share(l);
      const [g, soft] = lampLook(l, level, side < 1 ? P.kneeOf(l) : 0, side, this.look);
      s.lamp = l; s.fade = t.w; l.slot = n; l.score = t.want ? 0 : Infinity;
      s.light.position.set(l.x, l.y, l.z); s.light.color.copy(l.color); s.light.distance = l.range;
      s.light.intensity = l.power * lerp(level, 1, side) * k;
      P.pos[n].set(l.x, l.y, l.z, 1).applyMatrix4(cam.matrixWorldInverse); P.pos[n].w = l.range;
      P.col[n].set(l.color.r * g * k, l.color.g * g * k, l.color.b * g * k, soft);
      n++;
    }
    P.count.value = n; P.total.value = n + P.innerCount.value;
    P.bins?.fill(P.pos, n);
  }

  end() {
    if (!this.mixing) return;
    this.mixing = false; this.fresh = true; this.tracks.list = [];
    for (const s of this.P.slots) if (s.lamp && s.fade >= 1) s.lamp.score = 0;
    this.P.timer = 0;
  }

  rooms(dt: number, cam: THREE.Camera, on: boolean, ahead: boolean) {
    const P = this.P;
    if (!on) {
      if (this.split) { this.split = false; this.inner = []; P.updateInner(dt, cam, null, false); }
      return;
    }
    const first = !this.split;
    if (first) { this.split = true; this.innerTimer = 0; this.inner = []; this.sticky = false; }
    if (this.wasAhead && !ahead) this.adopt(cam);
    if (!this.wasAhead && ahead && !first) {
      for (const e of this.inner) if (!P.alive(e.l)) { const g = this.ghosts.find((q) => same(q, e.l)); if (g) e.l = g; }
      this.innerTimer = 0.5; this.mend = 1; this.sticky = true; this.from.copy(cam.position);
    }
    this.wasAhead = ahead;
    if (this.mend > 0) {
      this.mend -= dt;
      const G = new Set(this.ghosts);
      for (const e of this.inner) if (!G.has(e.l) && !P.alive(e.l)) for (const l of P.around(e.l.x, e.l.z, 0)) if (same(l, e.l) && !this.inner.some((q) => q.l === l)) { e.l = l; break; }
    }
    if ((this.innerTimer -= dt) <= 0) {
      this.innerTimer = 0.25;
      const held = new Set(this.inner.map((e) => e.l)), W = new Set<Lamp>();
      let want = this.pick(cam, true, P.inner.length, held, ahead);
      if (this.sticky && ahead && Math.hypot(cam.position.x - this.from.x, cam.position.z - this.from.z) < 6) want = this.inner.filter((e) => e.want).map((e) => e.l);
      else this.sticky = false;
      for (const l of want) W.add(l);
      for (const e of this.inner) e.want = W.has(e.l);
      for (const l of want) if (!held.has(l)) this.inner.push({ l, w: first ? 1 : 0, want: true });
    }
    P.split.value.set(1, 0);
    let n = 0, used = this.inner.filter((e) => e.w > 0).length;
    for (const e of this.inner) {
      if (e.want) { if (e.w === 0) { if (used >= P.inner.length) continue; used++; } e.w = Math.min(1, e.w + dt * 2.5); }
      else e.w = Math.max(0, e.w - dt * 2.5);
    }
    this.inner = this.inner.filter((e) => e.want || e.w > 0);
    for (const e of this.inner) {
      if (e.w <= 0) continue;
      const l = e.l, g = l.power * ease(e.w) * 1.2, q = P.table[P.innerAt + n];
      q.set(l.x, l.y, l.z, 1).applyMatrix4(cam.matrixWorldInverse); q.w = l.range;
      P.col[P.innerAt + n++].set(l.color.r * g, l.color.g * g, l.color.b * g, ref2(l) * 0.7);
    }
    P.innerCount.value = n; P.total.value = P.count.value + n;
    P.innerBins?.fill(P.innerPos, n);
  }
  private wasAhead = false;
  private mend = 0;
  private sticky = false;
  private from = new THREE.Vector3();

  settleInside(cam: THREE.Camera) {
    if (!this.split) return;
    const P = this.P;
    this.adopt(cam);
    this.tracks.list = this.inner.filter((e) => e.want && P.alive(e.l)).slice(0, P.slots.length).map((e) => ({ l: e.l, w: 1, side: 1, want: true, wait: 0, rate: 1 }));
    this.mixing = true; this.side = 1;
    this.write(cam, 1); this.end();
    P.outdoor = 0; P.busy = 0;
    this.rooms(0, cam, false, false);
  }

  liftInside() {
    if (this.split || !this.canSplit) return;
    this.split = true; this.wasAhead = false; this.innerTimer = 0.25; this.sticky = false; this.from.set(NaN, 0, 0);
    this.inner = this.P.slots.filter((s) => s.lamp && !s.gone).slice(0, this.P.inner.length).map((s) => ({ l: s.lamp!, w: clamp01(s.fade) || 1, want: true }));
  }
}
