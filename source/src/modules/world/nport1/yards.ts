
import type { Quality } from '../../../core/types.ts';
import { THINGS } from '../infra/construction/catalog.ts';
import { heap } from '../infra/construction/draw.ts';
import { WORKS } from '../infra/construction/index.ts';
import { Mdl } from '../infra/construction/model.ts';
import type { Crane, Heap, Item, Site } from '../infra/construction/site.ts';
import type { Frame } from '../infra/construction/structure.ts';
import { Kit } from '../infra/kit.ts';
import type { InfraPlan } from '../infra/plan.ts';
import type { Body, Sink } from '../infra/types.ts';
import type { Terrain } from '../terrain.ts';

const KIND = 'construction';
interface Block { x: number; z: number; w: number; d: number; top: number; yaw?: number }
interface Placed { x: number; y: number; z: number; yaw: number }

const toWorld = (o: Placed, x: number, z: number): [number, number] => {
  const c = Math.cos(o.yaw), s = Math.sin(o.yaw);
  return [o.x + x * c + z * s, o.z - x * s + z * c];
};

function stand(p: InfraPlan, o: Placed, base: number, blocks: Block[]) {
  for (const b of blocks) {
    const [x, z] = toWorld(o, b.x, b.z);
    p.box(x, base, z, b.w, o.y + b.top - base, b.d, o.yaw + (b.yaw ?? 0), KIND);
  }
}

class Recorder extends Mdl {
  boxes: Block[] = [];
  groups: Block[] = [];
  private depth = 0;
  override box(x: number, y: number, z: number, w: number, h: number, d: number, r = 0.03, bottom = true) {
    const [wx, wy, wz] = this.k.P(x, y, z);
    this.boxes.push({ x: wx, z: wz, w, d, top: wy + h, yaw: Math.atan2(this.k.sn, this.k.cs) });
    super.box(x, y, z, w, h, d, r, bottom);
  }
  override sub(x: number, y: number, z: number, yaw: number, fn: () => void) {
    const from = this.k.pos.length;
    this.depth++;
    super.sub(x, y, z, yaw, fn);
    this.depth--;
    if (this.depth || this.k.pos.length === from) return;
    const P = this.k.pos;
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, top = 0;
    for (let i = from; i < P.length; i += 3) { x0 = Math.min(x0, P[i]); x1 = Math.max(x1, P[i]); z0 = Math.min(z0, P[i + 2]); z1 = Math.max(z1, P[i + 2]); top = Math.max(top, P[i + 1]); }
    this.groups.push({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, w: x1 - x0, d: z1 - z0, top });
  }
}

function joinRow(row: Block[]): Block[] {
  const out: Block[] = [];
  for (const b of [...row].sort((a, c) => a.x - c.x)) {
    const a = out[out.length - 1];
    if (!a) { out.push({ ...b }); continue; }
    const end = a.x + a.w / 2, start = b.x - b.w / 2;
    if (start - end > 0.05) out.push({ ...a, x: (end + start) / 2, w: start - end, top: Math.min(a.top, b.top) });
    if (start - end > 0.05 || Math.abs(a.top - b.top) > 0.2) { out.push({ ...b }); continue; }
    const x0 = Math.min(a.x - a.w / 2, start), x1 = Math.max(end, b.x + b.w / 2);
    const z0 = Math.min(a.z - a.d / 2, b.z - b.d / 2), z1 = Math.max(a.z + a.d / 2, b.z + b.d / 2);
    Object.assign(a, { x: (x0 + x1) / 2, z: (z0 + z1) / 2, w: x1 - x0, d: z1 - z0, top: Math.max(a.top, b.top) });
  }
  return out;
}
const rows = (list: Block[]) => [-1, 1].flatMap((s) => joinRow(list.filter((b) => Math.sign(b.z) === s)));

function pallets(t: Terrain, id: string) {
  const r = new Recorder(new Kit(t), null, 1);
  THINGS[id].build(r);
  return rows(r.groups.map((g) => ({ x: (Math.round(g.x / 1.4 + 1.5) - 1.5) * 1.4, z: Math.sign(g.z) * 0.625, w: 1.4, d: 1.25, top: g.top })));
}

function lumber(t: Terrain, id: string) {
  const r = new Recorder(new Kit(t), null, 1);
  THINGS[id].build(r);
  return rows(r.boxes.filter((b) => b.top > 0.3));
}

function excavator(raised: boolean): Block[] {
  const cz = 1.2, yaw = raised ? -0.45 : 0.25, c = Math.cos(yaw), s = Math.sin(yaw);
  const upper = (z0: number, z1: number, w: number, top: number): Block => { const z = (z0 + z1) / 2; return { x: z * s, z: cz + z * c, w, d: z1 - z0, top, yaw }; };
  return [
    { x: 0, z: cz, w: 3, d: 4.4, top: 0.95 },
    upper(-1.35, 2.45, 2.7, 2.4),
    raised ? upper(-6.6, -1.2, 1.0, 3.2) : upper(-5.2, -1.2, 1.0, 2.6),
  ];
}

const fitted = new Map<string, Block[] | null>();
function blocksOf(t: Terrain, id: string): Block[] | null {
  let b = fitted.get(id);
  if (b === undefined) {
    b = /^pal\d$/.test(id) ? pallets(t, id) : id.startsWith('lumber') ? lumber(t, id)
      : id === 'digger' || id === 'digger2' ? excavator(id === 'digger2')
      : id === 'light' ? [{ x: 0, z: 0.25, w: 1.5, d: 2.3, top: 1.6 }] : null;
    if (b && !b.length) b = null;
    fitted.set(id, b);
  }
  return b;
}

function stairs(tiers: number): Block[] {
  const wall = -1.8, y0 = 0.75, sx = tiers > 1 ? -1.2 : 1.2;
  const out: Block[] = [{ x: sx, z: wall - 0.6, w: 1.5, d: 1.3, top: y0 + 0.06 }];
  for (let i = 1; i < 4; i++) out.push({ x: sx, z: wall - 1.06 - i * 0.28, w: 1.3, d: 0.3, top: y0 - i * 0.19 + 0.05 });
  for (const s of [-0.72, 0.72]) out.push({ x: sx + s, z: wall - 0.55, w: 0.1, d: 1.2, top: y0 + 1 }, { x: sx + s, z: wall - 1.65, w: 0.1, d: 1.0, top: 1.2 });
  if (tiers > 1) {
    const y = y0 + 2.8, z = wall - 0.7;
    out.push({ x: 1.6, z, w: 2.4, d: 1.5, top: y + 0.1 });
    for (let i = 1; i < 14; i++) out.push({ x: 2.8 + (i / 14) * 3, z, w: 0.24, d: 1.1, top: y * (1 - i / 14) + 0.04 });
    out.push({ x: 1.6, z: wall - 1.32, w: 2.4, d: 0.1, top: y + 1.1 }, { x: 0.4, z, w: 0.1, d: 1.4, top: y + 1.1 });
    for (let i = 0; i < 6; i++) out.push({ x: 3.05 + i * 0.5, z: wall - 1.27, w: 0.5, d: 0.1, top: (y * (5.5 - i)) / 6 + 1.1 });
  }
  return out;
}

function foundation(f: Frame): Block[] {
  const { w, d } = f, H = 1.1;
  const out: Block[] = [
    { x: 0, z: 0, w: w - 0.2, d: d - 0.2, top: 0.08 },
    { x: 0, z: -d / 2 + 0.15, w, d: 0.3, top: H },
    { x: w / 2 - 0.15, z: 0, w: 0.3, d, top: H },
    { x: 0, z: d / 2 - 0.15, w, d: 0.6, top: H + 0.15 },
    { x: -w / 2 + 0.15, z: 0, w: 0.9, d, top: 0.2 },
    { x: -w / 2 + 0.15, z: 0, w: 0.2, d, top: 1.1 },
  ];
  const nx = Math.max(1, Math.round(w / 7)), nz = Math.max(1, Math.round(d / 7));
  for (let i = 1; i < nx; i++) for (let j = 1; j < nz; j++) {
    const x = -w / 2 + (i * w) / nx, z = -d / 2 + (j * d) / nz;
    out.push({ x, z, w: 1.8, d: 1.8, top: 0.4 }, { x, z, w: 0.6, d: 0.6, top: 3 });
  }
  if (w > 12) out.push({ x: -w / 4 + 0.4, z: 0, w: w / 2 - 1.4, d: d - 0.8, top: 0.25 }, { x: -w / 4, z: d / 5, w: 2.7, d: 1.2, top: 1.19, yaw: 0.2 });
  return out;
}

function craneFoot(c: Crane): Block[] {
  const B = c.base, out: Block[] = [{ x: 0, z: 0, w: B, d: B, top: 0.6 }, { x: 0, z: 0, w: 2.16, d: 2.16, top: 6 }];
  for (const a of [-1, 1]) for (const b of [-1, 1]) out.push({ x: (a * B) / 3, z: (b * B) / 3, w: B / 4, d: B / 4, top: 1.8 });
  return out;
}

function mound(t: Terrain, h: Heap, quality: Quality) {
  const k = new Kit(t);
  heap({ lod: 0, quality, big: k, mid: k, flat: k, near: false } as unknown as Sink, h);
  return { pos: k.pos, idx: k.idx };
}

const at = (x: number, z: number) => `${Math.round(x * 100)},${Math.round(z * 100)}`;

export function fitYards(p: InfraPlan) {
  const sites: Site[] = WORKS.get(p)?.sites ?? [];
  if (!sites.length) return;
  const old = new Map<string, Body>();
  for (const b of p.bodies) if (b.kind === KIND && b.type !== 'mesh') old.set(at(b.x, b.z), b);
  const gone = new Set<Body>();
  const take = (x: number, z: number) => {
    const b = old.get(at(x, z));
    if (!b || b.type === 'mesh' || gone.has(b)) return null;
    gone.add(b);
    return b;
  };
  const t = p.M.t;
  for (const S of sites) {
    for (const h of S.heaps) if (take(h.x, h.z)) {
      let made: ReturnType<typeof mound> | null = null;
      p.mesh(h.x, h.z, () => (made ??= mound(t, h, p.quality)), true);
    }
    const f = S.frame;
    if (f?.stage === 'foundation') { const b = take(f.x, f.z); if (b) stand(p, f, b.y, foundation(f)); }
    if (S.crane) { const b = take(S.crane.x, S.crane.z); if (b) stand(p, S.crane, b.y, craneFoot(S.crane)); }
    for (const it of S.items) fitItem(p, it, take);
  }
  if (gone.size) p.bodies = p.bodies.filter((b) => !gone.has(b));
}

function fitItem(p: InfraPlan, it: Item, take: (x: number, z: number) => { y: number } | null) {
  const T = THINGS[it.id];
  if (!T?.h) return;
  const [x, z] = toWorld(it, 0, T.solid?.[0] ?? T.cz ?? 0);
  if (it.id === 'trailer' || it.id === 'trailer2') {
    stand(p, it, Math.min(it.y, p.M.t.at(...toWorld(it, 1, -3))) - 0.5, stairs(it.id === 'trailer2' ? 2 : 1));
    return;
  }
  const blocks = blocksOf(p.M.t, it.id);
  if (!blocks) return;
  const b = take(x, z);
  if (b) stand(p, it, b.y, blocks);
}
