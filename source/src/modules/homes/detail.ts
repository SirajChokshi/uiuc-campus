
import type * as THREE from 'three/webgpu';
import type { AssetEntry } from '../../core/assets.ts';
import { inPolygon } from '../../core/geo.ts';
import type { V3 } from '../../core/physics.ts';
import { bounded } from '../../core/preload-pace.ts';
import { COVER_MS, hidden } from '../../core/seamless/burst-pace.ts';
import { stageImages, type Stages } from '../../core/staged-images.ts';
import type { Ctx } from '../../core/types.ts';
import type { EstateSpec } from './estate.ts';
import { toLocal2, type Frame2 } from './fit.ts';
import { obj, point, type P3 } from './meta.ts';
import { OutsideCopies, type Foreseen } from './seamless/weston-outside.ts';
import type { EarlyCopies } from './seamless/burst-late.ts';
import { copiesHeld, copiesLater } from './seamless/trip-copies.ts';

type Any = any;

export const NEAR = 10, SLACK = 3;
export const LINGER = 10;
export const TRIP_COPIES_MS = 1000;
const COLOR = 1, DATA = 2;

const list = (v: unknown) => (Array.isArray(v) ? v.map(obj) : []);
const isInterior = (o: THREE.Object3D) => (o.userData.name ?? o.name) === 'interior';
const KEEP = /light[_ -]?map|baked[_ -]?light|irradiance|rgbm|rgbe/i;

export function interiorImages(g: Any) {
  const used = new Map<number, { tag: number; out: boolean }>();
  const source = (i: number): number | undefined => {
    const t = g.textures?.[i];
    return t?.extensions?.KHR_texture_basisu?.source ?? t?.extensions?.EXT_texture_webp?.source ?? t?.extensions?.EXT_texture_avif?.source ?? t?.source;
  };
  const seen = new Set<string>();
  const take = (mi: number, inside: boolean) => {
    const m = g.materials?.[mi], id = `${mi}|${inside}`;
    if (!m || seen.has(id)) return;
    seen.add(id);
    const scan = (o: Any, slot: string) => {
      if (!o || typeof o !== 'object') return;
      if (slot.endsWith('Texture') && typeof o.index === 'number') {
        const i = source(o.index);
        if (i === undefined) return;
        const u = used.get(i) ?? { tag: DATA, out: false }, def = g.images?.[i] ?? {};
        const color = slot === 'baseColorTexture' || slot === 'emissiveTexture' || slot === 'diffuseTexture';
        if (color) u.tag = COLOR;
        if (!inside || (color && m.alphaMode === 'MASK') || def.extras?.exact || def.extras?.keepPixels || KEEP.test(def.name ?? '') || KEEP.test(m.name ?? '')) u.out = true;
        used.set(i, u);
        return;
      }
      for (const k in o) if (k !== 'extras') scan(o[k], k);
    };
    scan(m, '');
  };
  const walk = (i: number, inside: boolean) => {
    const n = g.nodes?.[i];
    if (!n) return;
    if (n.name === 'interior') inside = true;
    for (const p of g.meshes?.[n.mesh]?.primitives ?? []) take(p.material, inside);
    for (const c of n.children ?? []) walk(c, inside);
  };
  for (const s of g.scenes ?? []) for (const i of s.nodes ?? []) walk(i, false);
  const picks = new Map<number, number>();
  for (const [i, u] of used) if (!u.out) picks.set(i, u.tag);
  return picks;
}

export function reducedEdge(w: number, h: number, tag: number) {
  return Math.round(Math.max(tag === COLOR ? 128 : 64, Math.sqrt(w * h) / 4));
}

export function waysIn(e: AssetEntry, spec: EstateSpec): P3[] {
  const x = obj(e.extra), f: Frame2 = { x: spec.origin[0], z: spec.origin[2], yaw: spec.yaw, w: 0, d: 0 };
  const out: P3[] = [spec.door.p, ...spec.entrances.map((q) => q.p)];
  for (const q of list(x.entrances)) {
    const at = point(q.at);
    if (!at || q.kind !== 'closed' || !(q.patio === true || q.portal || q.open === true)) continue;
    const [u, v] = toLocal2(f, at[0], at[2]);
    out.push([u, typeof q.y === 'number' ? q.y - spec.origin[1] : spec.door.p[1], v]);
  }
  for (const q of list(x.doors)) { const p = point(q.hinge); if (p && q.exterior === true) out.push(p); }
  return out;
}

export function awayFrom(ways: P3[], [x, y, z]: P3) {
  let d = Infinity;
  for (const w of ways) if (y > w[1] - 6 && y < w[1] + 8) d = Math.min(d, Math.hypot(x - w[0], z - w[2]));
  return d;
}

export interface Ahead { readonly on: boolean; readonly inside: boolean; readonly spare: boolean; foreseen?(): Foreseen;   readonly awaited?: boolean }

interface Home { readonly entry: AssetEntry; readonly spec: EstateSpec; readonly here: unknown; L(v: V3): P3 }

export class IndoorDetail {
  private ctx: Ctx; private home: Home; private ways: P3[];
  stages: Stages | null = null;
  private load: Promise<unknown> | null = null;
  private left = -Infinity; private held = -Infinity; private waiting = 0;
  ahead: Ahead | null = null;
  copies = false;
  private dressed = false;
  early: ((when: () => boolean) => EarlyCopies | null) | null = null;
  soon: EarlyCopies | null = null;
  private owing = false;
  private trip = false; private landing: Promise<void> | null = null;
  release: (() => void) | null = null;

  constructor(ctx: Ctx, home: Home, trip?: (x: number, z: number) => Promise<void>) {
    this.ctx = ctx; this.home = home; this.ways = waysIn(home.entry, home.spec);
    ctx.chunks?.alongside?.push(trip ?? ((x, z) => this.settle(x, z)));
  }

  get entrances(): readonly P3[] { return this.ways; }
  get full() { return !!this.stages?.full; }
  ready() {
    this.dressed = true; this.follow(this.ctx.services.player?.position ?? null);
    const s = this.stages;
    if (this.soon && s) {
      if (s.full && !s.sharp && this.soon.on() && this.pressedNow()) { this.owing = true; void s.want(true, false); }
      s.settleHeld();
    }
  }

  get sharp() { return !this.stages || this.stages.sharp; }

  fetch<M extends { scene: THREE.Object3D } | THREE.Object3D | null>(i: number, level: number, get: () => Promise<M>): Promise<M> {
    const { assets, renderer } = this.ctx, e = this.home.entry;
    if (i > 0 || !assets?.get || !renderer || typeof createImageBitmap === 'undefined') return get();
    const path = e.lods?.filter((l) => l.path && l.level <= level).pop()?.path ?? e.path;
    const p = this.ctx.services.player?.position, full = this.wanted(p ?? null);
    this.dressed = false;
    this.soon?.drop();
    this.owing = this.trip = false; this.landing = null;
    const soon = (this.soon = this.copies && this.early ? this.begin(this.early) : null);
    if (soon && this.waiting) this.board();
    const s = (this.stages = stageImages(assets, path, { pick: interiorImages, edge: reducedEdge }, renderer, full && !soon?.on()));
    s.late = soon;
    s.away = !!this.ahead?.awaited;
    const job = get().then(async (m) => {
      if (m && this.stages === s && soon?.on()) await s.shrink();
      if (m && this.stages === s) { await s.bind('scene' in m ? m.scene : m, isInterior); this.follow(this.ctx.services.player?.position ?? null); } else s.stop();
      if (!m && this.trip && this.stages === s) soon?.drop();
      return m;
    });
    this.load = job;
    void job.finally(() => { if (this.load === job) this.load = null; }).catch(() => {});
    return job;
  }

  private begin(early: (when: () => boolean) => EarlyCopies | null) {
    const soon = early(() => this.owing || (!hidden() && (this.dressed || this.pressedNow())));
    if (soon instanceof OutsideCopies) soon.foresee(() => { const f = this.ahead?.foreseen?.(); return { on: !!f?.on && !hidden(), seconds: f?.seconds ?? 0, pledge: f?.pledge }; });
    return soon;
  }

  private board() {
    if (!this.soon || this.trip || this.owing || this.dressed || !hidden() || this.ctx.chunks?.opening || this.ctx.config.capture) return;
    this.owing = this.trip = true;
    this.soon.indoors();
  }
  private pressedNow() {
    const a = this.ahead;
    return this.wanted(this.ctx.services.player?.position ?? null, !!this.stages?.full) || (!!a?.on && a.inside && !a.spare);
  }
  private settled() {
    const s = this.stages;
    return bounded((async () => { while (s && this.stages === s && s.full && !s.sharp) await new Promise((r) => setTimeout(r, 50)); })(), COVER_MS);
  }
  private async landed() {
    const s = this.stages, end = performance.now() + TRIP_COPIES_MS;
    if (!s || !this.trip) return;
    while (this.stages === s && !s.sharp && hidden() && performance.now() < end) await new Promise((r) => setTimeout(r, 20));
    if (this.stages !== s || s.sharp) return;
    this.trip = false; this.owing = false;
    if (this.release) this.release(); else s.undefer();
    await s.want(true, true);
  }
  private land() {
    return (this.landing ??= this.landed().finally(() => { this.landing = null; this.trip = false; }));
  }
  private get gradual() { return !!this.soon?.on(); }

  private indoors([x, y, z]: P3) {
    const f = [...this.home.spec.floors].reverse().find((q) => y > q.y - 0.5);
    return !!f && y <= f.y + f.h && this.home.spec.rooms.some((r) => r.level === f.level && inPolygon(r.poly, x, z));
  }

  private wanted(p: V3 | null, was = false) {
    if (this.home.here || this.waiting || this.ctx.time < this.held) return true;
    if (!p) return false;
    const q = this.home.L(p);
    if (this.indoors(q)) return true;
    const mode = this.ctx.services.player?.mode;
    if ((mode === 'drive' || mode === 'ride') && !was) return false;
    return awayFrom(this.ways, q) < NEAR + (was ? SLACK : 0);
  }

  follow(p: V3 | null) {
    const s = this.stages;
    if (!s) return;
    if (this.trip && this.dressed && !this.waiting && !hidden()) void this.land();
    const now = this.ctx.time, still = !!this.ctx.config.capture;
    const near = this.wanted(p, s.full), a = this.ahead;
    if (!this.dressed && this.gradual) return;
    if (near) { this.left = now; if (!s.full || (a?.on && !s.sharp)) void s.want(true, still || (!s.full && !!p && this.indoors(this.home.L(p)))); }
    else if (a?.on && a.inside) {
      this.left = now;
      const spare = a.spare && this.copies;
      if (spare && !this.dressed) return;
      if (!s.full || !s.sharp) void s.want(true, false, spare);
    }
    else if (s.full && now - this.left >= (still ? 1 : a?.on ? LINGER * 3 : LINGER)) { this.owing = false; void s.want(false); }
  }

  async enter<T>(loading: Promise<T>): Promise<T> {
    this.waiting++;
    const rush = !!this.ctx.config.capture || !this.home.here;
    this.board();
    if (!this.gradual) void this.stages?.want(true, rush);
    try {
      const r = await loading;
      if (this.trip) {
        if (!this.dressed) this.trip = this.owing = false;
        else { this.owing = true; void this.stages?.want(true, false); if (!copiesLater(this.home, () => this.land())) await this.land(); }
      }
      else if (this.gradual) { this.owing = true; void this.stages?.want(true, false); if (hidden()) await this.settled(); } else await this.stages?.want(true, rush);
      return r;
    } catch (err) {
      if (this.trip) {
        if (this.dressed) await this.land().catch(() => {});
        else { this.trip = this.owing = false; this.soon?.drop(); this.stages?.settleHeld(); }
      }
      throw err;
    } finally { this.waiting--; this.held = this.left = this.ctx.time; this.held += 5; }
  }

  wantsAt(x?: number, z?: number) {
    const p = this.ctx.services.player?.position;
    if (!p) return false;
    const q = x === undefined || z === undefined || Math.hypot(p.x - x, p.z - z) < 5 ? p : { x, y: this.home.spec.origin[1] + this.home.spec.door.p[1], z };
    return this.wanted(q);
  }

  arrivesAt(x: number, z: number, near: number) {
    const [u, , v] = this.home.L({ x, y: 0, z });
    return this.ways.some((w) => Math.hypot(u - w[0], v - w[2]) < near) || this.home.spec.rooms.some((r) => inPolygon(r.poly, u, v));
  }

  async settle(x?: number, z?: number) {
    if (!this.stages || !this.wantsAt(x, z)) return;
    if (this.soon && !hidden()) return;
    if (this.trip) { await this.load?.catch(() => null); if (this.trip && this.dressed && !copiesHeld(this.home)) { void this.stages?.want(true, false); await this.land(); } return; }
    if (this.owing) { await this.settled(); return; }
    await this.load?.catch(() => null);
    await this.stages?.want(true, true);
  }

  free() { this.soon?.drop(); this.soon = null; this.stages?.stop(); this.stages = null; this.load = null; this.left = this.held = -Infinity; this.trip = false; this.landing = null; this.release = null; }
}
