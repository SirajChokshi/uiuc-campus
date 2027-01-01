import type { Budget, Bytes, Pool, Tier } from '../../../core/memcap/index.ts';
import type { Model, Part } from '../model.ts';
import { Meter } from './measure.ts';

export interface Shelf {
  models(): Iterable<Model>;
  reserved(m: Model): boolean;
  shed(m: Model): void;
}

interface P3 { x: number; y: number; z: number }
export interface Wearer { position: P3; yaw: number; speed: number; spec: { two?: unknown; l: number }; model: Model }
export interface Eye { position: P3 }
export interface Scene {
  now(): number;
  cars(): readonly Wearer[];
  eye: Eye;
  mine(v: Wearer): boolean;
  elsewhere(m: Model): boolean;
}

export const UNUSED = 4, IDLE = 10;
const AHEAD = 5;
const SLICE = 3;

interface Near { mine: boolean; soon: number }

const scaleOf = (v: Wearer) => (v.spec.two ? 0.45 : v.spec.l > 7 ? 1.5 : 1) * v.model.detail;

export function closest(rx: number, ry: number, rz: number, ux: number, uz: number, span: number) {
  const uu = ux * ux + uz * uz, t = uu < 1e-6 ? 0 : Math.min(span, Math.max(0, -(rx * ux + rz * uz) / uu));
  return Math.hypot(rx + ux * t, ry, rz + uz * t);
}

export class VehicleCap {
  readonly stats = { models: 0 };
  private shelf: Shelf; private S: Scene; private cap: Budget;
  private lod: readonly number[];
  private meter: Meter;
  private near = new Map<Model, Near>();
  private looked = -Infinity;
  private x = 0; private z = 0; private vx = 0; private vz = 0;
  private sum: Bytes = { cpu: 0, gpu: 0 };
  private counted = -Infinity;

  constructor(cap: Budget, shelf: Shelf, scene: Scene, lod: readonly number[], renderer: unknown) {
    this.cap = cap; this.shelf = shelf; this.S = scene; this.lod = lod; this.meter = new Meter(renderer);
  }

  join() {
    return this.cap.hold({ name: 'vehicles.models', tiers: ['spare', 'idle'], held: () => this.count(), evict: (t, w, p) => this.evict(t, w, p) });
  }

  private size(parts: Part[]) {
    const M = this.meter.begin();
    for (const { geo, skin } of parts) { M.geo(geo); if (skin) { M.tex(skin.map); M.tex(skin.orm); M.tex(skin.normal); } }
    return M.take();
  }

  private count() {
    const now = this.S.now();
    if (now - this.counted < 0.5 && now >= this.counted) return this.sum;
    this.counted = now;
    this.sum.cpu = this.sum.gpu = 0;
    for (const m of this.shelf.models()) {
      if (m.stream?.state === 'ready') { const b = this.size(m.lods[0]); this.sum.cpu += b.cpu; this.sum.gpu += b.gpu; }
    }
    return this.sum;
  }

  private look() {
    const now = this.S.now(), dt = now - this.looked;
    if (dt >= 0 && dt < 0.2) return;
    const eye = this.S.eye.position;
    if (dt > 0 && dt < 3) {
      const vx = (eye.x - this.x) / dt, vz = (eye.z - this.z) / dt;
      if (vx * vx + vz * vz > 80 * 80) this.vx = this.vz = 0; else { this.vx = vx; this.vz = vz; }
    } else this.vx = this.vz = 0;
    this.x = eye.x; this.z = eye.z; this.looked = now;
    this.near.clear();
    for (const v of this.S.cars()) {
      const m = v.model;
      let n = this.near.get(m);
      if (!n) this.near.set(m, (n = { mine: false, soon: Infinity }));
      if (this.S.mine(v)) n.mine = true;
      const p = v.position, sp = v.speed || 0, ux = (sp ? -Math.sin(v.yaw) * sp : 0) - this.vx, uz = (sp ? -Math.cos(v.yaw) * sp : 0) - this.vz;
      n.soon = Math.min(n.soon, closest(p.x - eye.x, p.y - eye.y, p.z - eye.z, ux, uz, AHEAD) / (this.lod[0] * scaleOf(v)));
    }
  }

  private evict(tier: Tier, want: number, pool: Pool) {
    if (tier === 'far') return 0;
    const out: { m: Model; rank: number; bytes: Bytes }[] = [], now = this.S.now();
    this.look();
    for (const m of this.shelf.models()) {
      const st = m.stream;
      if (st?.state !== 'ready') continue;
      const n = this.near.get(m), idle = now - st.seen;
      const asks = 1.4 + 10 / (this.lod[0] * m.detail);
      if (n ? tier !== 'idle' || !(idle > IDLE && n.soon > asks) : tier !== 'spare' || !(idle > UNUSED)) continue;
      if (n?.mine || this.shelf.reserved(m) || this.S.elsewhere(m)) continue;
      out.push({ m, rank: st.seen, bytes: this.size(m.lods[0]) });
    }
    out.sort((a, b) => a.rank - b.rank);
    const t0 = performance.now();
    let got = 0;
    for (const o of out) {
      if (got >= want || (got > 0 && performance.now() - t0 > SLICE)) break;
      if (o.bytes[pool] <= 0) continue;
      this.shelf.shed(o.m); this.stats.models++; got += o.bytes[pool];
    }
    if (got) this.counted = -Infinity;
    return got;
  }
}
