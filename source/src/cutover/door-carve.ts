import type { Building, Polygon } from '../core/data.ts';
import { boundsOf, inPolygon } from '../core/geo.ts';
import type { Ctx } from '../core/types.ts';
import { cut, type Any } from './api.ts';
import { rasterise, spansOf, type Span, type Volume } from './inlight-volume.ts';


export interface CarveRoom { polygon?: Polygon; room?: { polygon: Polygon }; y: number; height?: number; h?: number }

export interface Carve {
  building: string;
  rooms?: CarveRoom[];
  floorY?: number;
  height?: number;
  shells?: string[];
  spans?: { poly: Polygon; lo: number; hi: number; grow?: number; core?: boolean }[];
}

const polyOf = (r: CarveRoom) => r.polygon ?? r.room?.polygon;
const tall = (r: CarveRoom) => r.height ?? r.h ?? 3.2;

export function holder(c: Carve | null | false | undefined): ((x: number, y: number, z: number) => boolean) | undefined {
  const rooms = (c && c.rooms) || [];
  const list = rooms.flatMap((r) => { const p = polyOf(r); return p?.[0]?.length ? [{ p, b: boundsOf(p[0]), lo: r.y - 1, hi: r.y + tall(r) + 0.5 }] : []; });
  if (!list.length) return undefined;
  return (x, y, z) => list.some((q) => y > q.lo && y < q.hi && x >= q.b.minX && x <= q.b.maxX && z >= q.b.minZ && z <= q.b.maxZ && inPolygon(q.p, x, z));
}

interface Made { key: string; vol: Volume | null; cells: GPUBuffer | null; keyed: number }

export class Carver {
  private ctx: Ctx;
  private I: Any;
  private made = new WeakMap<Carve, Made>();
  private live: Made[] = [];
  private on: Made | 'none' | null = null;

  private usual: () => void;
  joined: (id: string) => readonly string[] = () => [];

  constructor(ctx: Ctx, I: Any) { this.ctx = ctx; this.I = I; this.usual = () => I.carve(); }

  get held() { return this.on !== null; }

  private find(id: string): Building | undefined { return (this.ctx.geo as Any).buildings?.get?.(id) ?? this.I.find?.(id); }

  private shells(c: Carve) {
    const S: Any = this.ctx.services, H = (cut.engine as Any)?.hiding;
    const off = (k: string) => !!H && H.has(k) && H.isHidden(k);
    const ids = [...new Set([c.building, ...(c.shells ?? []), ...this.joined(c.building)])];
    const left = ids.filter((id) => { const hero = H && S.heroes?.get?.(id)?.id; return !(off(`b:${id}`) || (!!hero && off(`h:${hero}`))); });
    return { ids, left };
  }

  make(c: Carve, ahead = false): Made {
    const S: Any = this.ctx.services, H = (cut.engine as Any)?.hiding;
    let { ids, left } = this.shells(c);
    if (ahead && H) left = ids.filter((id) => { const hero = S.heroes?.get?.(id)?.id; return !(H.has(`b:${id}`) || (!!hero && H.has(`h:${hero}`))); });
    const key = left.join('|'), had = this.made.get(c);
    if (had && had.key === key) return had;
    if (had) this.drop(had);
    const b = this.find(c.building), rooms = (c.rooms ?? []).flatMap((r) => { const polygon = polyOf(r); return polygon ? [{ room: { polygon }, y: r.y, height: tall(r) }] : []; });
    let spans: Span[];
    if (c.spans) spans = c.spans.map((s) => ({ poly: s.poly, lo: s.lo, hi: s.hi, grow: s.grow ?? 0, core: s.core ?? true }));
    else if (!b) spans = rooms.map((r) => ({ poly: r.room.polygon, lo: r.y - 1, hi: r.y + r.height + 0.5, grow: 0.4, core: true }));
    else {
      const floor = { floorY: c.floorY ?? rooms[0]?.y ?? b.baseY, height: c.height ?? rooms[0]?.height ?? 3.2 };
      const stand = { interiors: { inside: { building: b }, floor, authoredSurvey: { inside: true, rooms } } };
      spans = spansOf(stand, left.map((id) => this.find(id)).filter(Boolean) as Building[]);
    }
    let near: Polygon[] = [];
    if (b?.polygon?.[0]) {
      const q = boundsOf(b.polygon[0]);
      near = this.ctx.geo.buildingsNear((q.minX + q.maxX) / 2, (q.minZ + q.maxZ) / 2, Math.max(q.maxX - q.minX, q.maxZ - q.minZ) / 2 + 4).filter((o) => !ids.includes(o.id)).map((o) => o.polygon);
    }
    const vol = rasterise(spans, near, (x, z) => this.ctx.geo.height(x, z)), d: GPUDevice = this.I.dev;
    let cells: GPUBuffer | null = null;
    if (vol) { cells = d.createBuffer({ label: 'door.cells', size: vol.data.byteLength, usage: 0x88 }); d.queue.writeBuffer(cells, 0, vol.data as Float32Array<ArrayBuffer>); }
    const m = { key, vol, cells, keyed: ids.length - left.length };
    this.made.set(c, m); this.live.push(m);
    if (this.live.length > 4) { const old = this.live.find((x) => x !== this.on && x !== m); if (old) { this.drop(old); } }
    return m;
  }

  private drop(m: Made) {
    if (this.on === m) this.restore();
    m.cells?.destroy(); m.cells = null; m.vol = null; m.key = '\0';
    this.live = this.live.filter((x) => x !== m);
  }

  private get C() { return ((cut.engine as Any) ?? this.I.E).app.carve; }

  use(c: Carve | null | undefined) {
    const I = this.I;
    if (c === undefined) { this.restore(); this.usual(); return; }
    const m = c ? this.make(c) : 'none';
    if (m === this.on && (m === 'none' ? I.vol === null : I.vol === m.vol)) return;
    this.restore();
    this.on = m;
    I.cells?.destroy(); I.cells = null; I.vol = null; I.key = []; I.carved = {};
    if (m === 'none') { this.C?.set(null); I.stats.keyed = 0; return; }
    this.C?.set(m.vol);
    I.vol = m.vol; I.cells = m.cells; I.stats.keyed = m.keyed;
  }

  restore() {
    if (!this.on) return;
    const I = this.I;
    this.on = null;
    I.cells = null; I.vol = null; I.key = []; I.carved = {};
    this.C?.set(null);
  }

  free() { this.restore(); for (const m of [...this.live]) this.drop(m); }
}
