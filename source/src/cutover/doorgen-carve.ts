
import type { Building, Polygon } from '../core/data.ts';
import { boundsOf } from '../core/geo.ts';
import type { Ctx } from '../core/types.ts';
import { cut, type Any } from './api.ts';
import { rasterise, spansOf, type Span, type Volume } from './inlight-volume.ts';

export interface FloorCarve {
  building: string | Building;
  level?: number;
  floorY?: number;
  height?: number;
  interior?: { floors?: readonly Any[] } | null;
  shells?: string[];
  held?: Any;
}

export const isFloor = (c: Any): c is FloorCarve => !!c && !!c.building && !c.rooms && !c.spans && (c.interior !== undefined || c.level !== undefined);

const MOST = 6;

export function keyOf(id: string, ids: Iterable<string>, spans: Span[]) {
  let a = 0x811c9dc5, b = 0x9e3779b9, n = 0;
  const mix = (v: number) => { const q = Math.round(v * 100) | 0; a = Math.imul(a ^ q, 0x01000193); b = Math.imul(b + q, 0x85ebca6b) ^ (b >>> 13); n++; };
  for (const s of spans) {
    mix(s.lo); mix(s.hi); mix(s.grow); mix(s.core ? 1 : 2);
    for (const r of s.poly) { mix(r.length); for (const p of r) { mix(p[0]); mix(p[1]); } }
  }
  return `${id}|${[...ids].sort().join(',')}|${n}|${a >>> 0}|${b >>> 0}`;
}

interface Kept { vol: Volume | null; cells: GPUBuffer | null; drop: () => void }
type Ground = (x: number, z: number) => number;

export class Volumes {
  readonly stats = { made: 0, reused: 0, ahead: 0, madeMs: 0 };
  on = false;
  private kept = new Map<string, Kept>();
  private byVol = new WeakMap<Volume, Kept>();
  live: () => unknown = () => null;

  get(spans: Span[], near: Polygon[], ground: Ground, dev: GPUDevice): Kept {
    const key = keyOf('', [], spans) + '|' + near.length + '|' + near.reduce((n, p) => n + (p?.[0]?.[0]?.[0] ?? 0), 0).toFixed(1);
    let k = this.kept.get(key);
    if (k) { this.kept.delete(key); this.kept.set(key, k); this.stats.reused++; return k; }
    const t0 = performance.now(), vol = rasterise(spans, near, ground);
    let cells: GPUBuffer | null = null, drop = () => {};
    if (vol) {
      const c = (cells = dev.createBuffer({ label: 'doorgen.cells', size: vol.data.byteLength, usage: 0x88 }));
      dev.queue.writeBuffer(c, 0, vol.data as Float32Array<ArrayBuffer>);
      drop = c.destroy.bind(c);
      c.destroy = () => {};
    }
    k = { vol, cells, drop };
    if (vol) this.byVol.set(vol, k);
    this.kept.set(key, k);
    this.stats.made++; this.stats.madeMs = +(performance.now() - t0).toFixed(1);
    for (const [old, o] of this.kept) {
      if (this.kept.size <= MOST) break;
      if (o === k || (o.cells && o.cells === this.live())) continue;
      o.drop(); this.kept.delete(old);
    }
    return k;
  }
  cells(v: Volume) { return this.byVol.get(v)?.cells ?? null; }
}

export const volumes = new Volumes();

export function keepVolumes() {
  return {
    volume: (I: Any, spans: Span[], near: Polygon[], ground: Ground): Volume | null => {
      if (!volumes.on) return rasterise(spans, near, ground);
      volumes.live = () => I.cells;
      return volumes.get(spans, near, ground, I.dev).vol;
    },
    cells: (I: Any, v: Volume): GPUBuffer => {
      const had = volumes.on && volumes.cells(v);
      if (had) return had;
      const c: GPUBuffer = I.dev.createBuffer({ size: v.data.byteLength, usage: 0x88 });
      I.dev.queue.writeBuffer(c, 0, v.data as Float32Array<ArrayBuffer>);
      return c;
    },
  };
}

export class Carves {
  readonly stats = volumes.stats;
  private ctx: Ctx;
  private I: Any;

  static can(I: Any) { return typeof I?.carve === 'function' && !!I.dev; }

  constructor(ctx: Ctx, I: Any) { this.ctx = ctx; this.I = I; volumes.live = () => I.cells; volumes.on = true; }

  private get E(): Any { return cut.engine ?? this.I.E; }
  private hidden(): Set<string> { return new Set<string>([...(this.I.hidden ?? []), ...((globalThis as Any).__inside?.hidden ?? [])]); }
  private keys(id: string) { const hero = (this.ctx.services as Any).heroes?.get?.(id)?.id; return hero ? [`b:${id}`, `h:${hero}`] : [`b:${id}`]; }
  private find(id: string): Building | undefined { return this.I.find?.(id) ?? (this.ctx.geo as Any).buildings?.get?.(id); }

  ahead(c: FloorCarve): boolean {
    const b = typeof c.building === 'string' ? this.find(c.building) : c.building;
    if (!b?.polygon?.[0]) return false;
    const E = this.E, H = E.hiding;
    E.app.carve?.prepare();
    const ids = new Set<string>([b.id, ...(c.shells ?? []), ...this.hidden()]);
    const shells = [...ids].filter((id) => !(H && this.keys(id).some((k) => H.has(k)))).map((id) => (id === b.id ? b : this.find(id))).filter(Boolean) as Building[];
    const floors = c.interior?.floors ?? [], f = floors.find((q) => q.level === c.level) ?? floors[0];
    const level = c.level ?? f?.level, base = Number.isFinite(b.baseY) ? b.baseY : 0;
    const floor = { level, floorY: c.floorY ?? base + (f?.y ?? 0), height: c.height ?? f?.height };
    const spans = spansOf({ interiors: { inside: { building: b, interior: c.interior ?? null, level }, floor, authoredSurvey: null, held: c.held } }, shells) as Span[] & { plan?: { authored?: boolean } };
    if (spans.plan && !spans.plan.authored && !c.held) return false;
    const q = boundsOf(b.polygon[0]);
    const near = this.ctx.geo.buildingsNear((q.minX + q.maxX) / 2, (q.minZ + q.maxZ) / 2, Math.max(q.maxX - q.minX, q.maxZ - q.minZ) / 2 + 4).filter((o) => !ids.has(o.id)).map((o) => o.polygon);
    volumes.get(spans, near, (x, z) => this.ctx.geo.height(x, z), this.I.dev);
    this.stats.ahead++;
    return true;
  }
}
