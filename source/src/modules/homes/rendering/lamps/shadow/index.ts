
import * as THREE from 'three/webgpu';
import type { Ctx } from '../../../../../core/types.ts';
import type { LampShadowHook } from '../../../api.ts';
import { bakeCube, finish, soften, type Soft, type Soup } from './bake.ts';
import { gather, piecesOf, type Piece } from './gather.ts';
import { LAMPS, MAPS, ShadowLayer, type Lit, type N } from './layer.ts';

const SLICE = 1.5;
const REACH = 55;
const KEPT = 16;
const FACE = 144;

interface Shapes { rev: number; at?(x: number, y: number, z: number): { gain?(dx: number, dy: number, dz: number): number } | undefined }
interface P { x: number; y: number; z: number }
interface Fixture extends P { range: number; soft?: Soft; done: boolean; map: number; rev: number; fade: number; want: boolean }
interface Home { model: THREE.Object3D; lamps: Fixture[]; job: Generator<void, void> | null; soup?: Soup; o: THREE.Vector3; busy?: Fixture }
interface Live extends P { range: number; power: number; knee: number; d: number; f: Fixture | null }

const lum = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const same = (a: P, b: P) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y) + Math.abs(a.z - b.z) < 0.05;
const shown = (h: Home) => !!h.model.parent && h.model.visible;

class LampShadows {
  private layer: ShadowLayer;
  private ctx: Ctx;
  private homes = new Set<Home>();
  private held: (Fixture | null)[] = Array(MAPS).fill(null);
  private list: Lit[] = Array.from({ length: LAMPS }, () => ({ x: 0, y: 0, z: 0, range: 0, power: 0, knee: 0, map: -1, weight: 0 }));
  private live: Live[] = [];
  private idle = true;
  private ahead = new THREE.Vector3();
  casting = 0;

  constructor(ctx: Ctx) { this.ctx = ctx; this.layer = new ShadowLayer(FACE, ctx.renderer); }

  add(h: Home) { this.homes.add(h); }
  drop(h: Home) { this.homes.delete(h); for (const f of h.lamps) this.free(f); h.job = null; h.soup = h.busy = undefined; }
  private free(f: Fixture) { if (f.map >= 0) this.held[f.map] = null; f.map = -1; f.fade = 0; }

  shade(res: N, g: N) { this.layer.shade(res, g); }

  private next(h: Home, cam: P) {
    if (h.job || !h.soup) return;
    const far = (f: Fixture) => Math.max(0, Math.hypot(f.x - cam.x, f.y - cam.y, f.z - cam.z) - f.range * 0.5);
    let best: Fixture | undefined, d = Infinity;
    for (const f of h.lamps) if (!f.done) { const e = far(f); if (e < d && e < REACH + f.range / 2) { best = f; d = e; } }
    if (!best) return;
    const kept: Fixture[] = [];
    for (const g of this.homes) for (const f of g.lamps) if (f.soft || g.busy === f) kept.push(f);
    if (kept.length >= KEPT) {
      const out = kept.filter((f) => f.soft && f.map < 0).sort((a, b) => far(b) - far(a))[0];
      if (!out || far(out) < d + 4) return;
      out.soft = undefined; out.done = false;
    }
    const f = (h.busy = best), soup = h.soup, o = h.o;
    h.job = (function* () {
      const c = yield* bakeCube(soup, f.x - o.x, f.y - o.y, f.z - o.z, f.range, FACE);
      if (c.ok) f.soft = yield* soften(c, THREE.DataUtils.toHalfFloat);
      f.done = true; h.busy = undefined;
    })();
  }

  private bake(h: Home, cam: P) {
    this.next(h, cam);
    if (!h.job) return false;
    try {
      if (this.ctx.config.capture) { while (h.job) { finish(h.job); h.job = null; this.next(h, cam); } return true; }
      const end = performance.now() + SLICE;
      do if (h.job.next().done) { h.job = null; break; } while (performance.now() < end);
    } catch (e) { h.job = null; h.soup = h.busy = undefined; console.warn('[homes] lamp shadows', e); }
    return true;
  }

  frame(dt: number, snap: boolean) {
    const env = this.ctx.services.env as N, host = env.host, s = host?.state;
    if (!s || !this.homes.size || s.lampLevel <= 0.05 || (s.indoors && !s.open)) return this.rest();
    const gain = smooth(0.05, 0.6, s.lampLevel) * (1 - smooth(-0.06, 0.04, env.sunDirection.y));
    if (gain <= 0) return this.rest();
    const cam = this.ctx.camera.position, now = snap || this.ctx.config.capture;
    let any = false, baked = false;
    for (const h of this.homes) {
      if (!shown(h) || !h.lamps.some((f) => Math.hypot(f.x - cam.x, f.z - cam.z) < REACH + f.range)) continue;
      any = true;
      if (!baked || this.ctx.config.capture) baked = this.bake(h, cam) || baked;
    }
    if (!any) return this.rest();

    const live = this.live, pool = host.lamps;
    live.length = 0;
    let k = 0;
    for (const sl of (pool?.slots ?? []) as N[]) {
      const L = sl?.lamp;
      if (!L) continue;
      const c: THREE.Vector4 | undefined = pool.col?.[k++], I: number = sl.light?.intensity ?? 0;
      if (!(I > 0) || L.indoors) continue;
      const power = c ? lum(c.x, c.y, c.z) : lum(L.color.r, L.color.g, L.color.b) * I * (L.share ?? 1);
      const twin = live.find((q) => same(q, L));
      if (twin) twin.power += power;
      else live.push({ x: L.x, y: L.y, z: L.z, range: L.range, power, knee: c && L.knee > 0 ? L.knee : 0, d: Math.hypot(L.x - cam.x, L.y - cam.y, L.z - cam.z), f: null });
    }
    const cast: Live[] = [];
    for (const f of this.held) if (f) f.want = false;
    for (const h of this.homes) if (shown(h)) for (const f of h.lamps) {
      if (!f.soft) continue;
      const q = live.find((l) => same(l, f));
      if (q && q.d < REACH + q.range) { q.f = f; cast.push(q); }
    }
    if (!cast.length) return this.rest();
    const F = this.ctx.camera.getWorldDirection(this.ahead);
    const rank = (q: Live) => {
      const along = (q.x - cam.x) * F.x + (q.y - cam.y) * F.y + (q.z - cam.z) * F.z;
      return (Math.max(0, q.d - q.range * 0.5) + 2) * (along < -q.range * 0.4 ? 3 : 1) * (q.f!.map >= 0 ? 0.8 : 1);
    };
    cast.sort((a, b) => rank(a) - rank(b));
    cast.forEach((q, i) => { q.f!.want = i < MAPS; });
    for (const f of this.held) if (f && !f.want) {
      f.fade = now || !cast.some((q) => q.f === f) ? 0 : f.fade - dt * 3;
      if (f.fade <= 0) this.free(f);
    }

    const shapes: Shapes | undefined = env.homeLamps ?? host.shared?.homeLamps, rev = shapes?.rev ?? 0;
    const on: Live[] = [];
    let m = 0, stored = false;
    for (const q of cast) {
      const f = q.f!;
      if (f.want && (f.map < 0 || f.rev !== rev) && (!stored || this.ctx.config.capture)) {
        const free = f.map < 0 ? this.held.indexOf(null) : f.map;
        if (free >= 0) {
          f.map = free; f.rev = rev; this.held[free] = f; stored = true;
          const sh = shapes?.at?.(f.x, f.y, f.z);
          this.layer.store(free, f.soft!, f.range, typeof sh?.gain === 'function' ? (x, y, z) => sh.gain!(x, y, z) : undefined);
        }
      }
      if (f.map < 0) continue;
      if (f.want) f.fade = now ? 1 : Math.min(1, f.fade + dt * 2);
      this.put(m++, q, f.map, smooth(0, 1, f.fade) * (1 - smooth(REACH - 15, REACH + q.range, q.d)));
      on.push(q);
    }
    this.casting = m;
    if (!m) return this.rest();
    const others = live.filter((q) => !(q.f && q.f.map >= 0) && on.some((c) => Math.hypot(c.x - q.x, c.y - q.y, c.z - q.z) < c.range + q.range));
    if (others.length > LAMPS - m) others.sort((a, b) => a.d - a.range - (b.d - b.range));
    for (const q of others) { if (m === LAMPS) break; this.put(m++, q, -1, 0); }

    this.layer.moon.value.set(s.keyDir.x, s.keyDir.y, s.keyDir.z, lum(s.direct[0], s.direct[1], s.direct[2]) * 0.5);
    this.layer.fill.value.set(s.ambient * Math.PI * 0.6, gain, 0, 0);
    this.layer.show(this.list, m);
    this.idle = false;
  }

  private put(i: number, q: Live, map: number, weight: number) {
    const l = this.list[i];
    l.x = q.x; l.y = q.y; l.z = q.z; l.range = q.range; l.power = q.power; l.knee = q.knee; l.map = map; l.weight = weight;
  }

  private rest() {
    this.casting = 0;
    if (this.idle) return;
    this.layer.show(this.list, 0); this.idle = true;
    for (const f of this.held) if (f) f.fade = 0;
  }
}

const made = new WeakMap<Ctx, LampShadows>();

export function offerLampShadows(ctx: Ctx) {
  const hook = (ctx.services.env as { lampShadows?: LampShadowHook } | undefined)?.lampShadows;
  if (!hook || made.has(ctx)) return;
  const s = new LampShadows(ctx);
  made.set(ctx, s); hook.use = s;
}

export function lampShadows(ctx: Ctx, model: THREE.Object3D, parts: Piece[], lights: { p: readonly number[]; range: number; power: number; outdoor: boolean }[], toWorld: THREE.Matrix4): () => void {
  const S = made.get(ctx);
  if (!S) return () => {};
  const lamps: Fixture[] = [];
  for (const l of lights) {
    if (!l.outdoor || !(l.power > 0)) continue;
    const w = new THREE.Vector3(l.p[0], l.p[1], l.p[2]).applyMatrix4(toWorld);
    if (!lamps.some((f) => same(f, w))) lamps.push({ x: w.x, y: w.y, z: w.z, range: Math.max(6, l.range), done: false, map: -1, rev: 0, fade: 0, want: false });
  }
  if (!lamps.length) return () => {};
  const pieces = piecesOf(parts, toWorld), o = new THREE.Vector3().setFromMatrixPosition(toWorld);
  const h: Home = { model, lamps, o, job: null };
  h.job = (function* () {
    h.soup = yield* gather(pieces, lamps.map((f) => ({ x: f.x, y: f.y, z: f.z, r: f.range })), o);
    pieces.length = 0;
  })();
  S.add(h);
  return () => S.drop(h);
}
