import { COLORS, onFoot, type LaidObject } from '../../../core/building-yard.ts';
import type { Bounds, XZ } from '../../../core/data.ts';
import { B_MARK, type Out } from '../build-roads.ts';
import type { Mesh } from '../mesh.ts';
import type { Model } from '../model.ts';
import type { Item, Kind } from '../props.ts';
import { F, Kit, rect, round, type V3 } from '../realism/civic-kit.ts';
import type { Spec } from '../realism/civic-models.ts';
import { flagpole } from '../realism/civic-poles.ts';
import { bench, bikeRack, bin, bollard, cabinet, charger, dumpster, mailbox, meter, picnic, type Stuff } from '../realism/civic-street.ts';
import { L } from '../surfaces.ts';
import { chunkId, push } from '../util.ts';

const AS: Record<string, Kind> = { bollard: 'bollard', bin: 'bin', recycling: 'bin', bike_rack: 'bike_rack', bench: 'bench', picnic: 'picnic', dumpster: 'dumpster', transformer: 'cabinet', charger: 'charger', mailbox: 'mailbox', meter: 'meter', flagpole: 'flagpole', cart: 'bin', wheel_stop: 'asset' };
const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;

function seat(M: Model, o: LaidObject) {
  const y0 = M.ground(o.x, o.z, -1e9).y;
  let y = y0;
  if (o.w > 1) for (const u of [-0.4, 0.4]) for (const v of [-0.3, 0.3]) { const [x, z] = onFoot(o, u * o.w, v * o.d); y = Math.max(Math.min(y, M.ground(x, z, -1e9).y), y0 - 0.08); }
  return y + o.lift;
}

export function standYard(M: Model, list: readonly LaidObject[]) {
  for (const o of list) {
    const kind = AS[o.kind];
    if (!kind) continue;
    const tags: Record<string, string> = {};
    if (o.color !== undefined) tags.colour = hex(o.color);
    if (o.style === 'wood' || o.style === 'concrete' || o.style === 'metal') tags.material = o.style;
    if (o.style === 'backless') tags.backrest = 'no';
    if (o.style === 'pair') tags.dual = 'yes';
    if (o.kind === 'bike_rack') { tags.capacity = String(o.hoops! * 2); tags.bicycle_parking = o.style === 'post' ? 'bollard' : o.style === 'hoop' ? 'stands' : o.style!; }
    const it: Item = { id: o.id, kind, x: o.x, y: seat(M, o), z: o.z, yaw: o.yaw, inferred: false, yard: o, src: { id: o.id, kind: o.kind === 'recycling' ? 'recycling' : kind, at: [o.x, o.z], yaw: o.yaw, tags } };
    if (o.hoops) it.size = o.hoops;
    M.F.items.push(it);
    push(M.F.byChunk, chunkId(o.x, o.z), it);
  }
}

const shade = (c: number, k: number) => [16, 8, 0].reduce((a, s) => a | (Math.min(255, Math.round(((c >> s) & 255) * k)) << s), 0);

function cart(k: Kit, c: number) {
  const ring = (y: number, w: number, d: number, z = 0): V3[] => (k.hi ? round(rect(w, d, 0, z), 0.06, 2) : rect(w, d, 0, z)).map(([x, q]) => [x, y, q]);
  const lid = (w: number, d: number, z = 0) => (k.hi ? round(rect(w, d, 0, z), 0.07, 2) : rect(w, d, 0, z));
  k.use(F.plastic, c);
  if (!k.mid) { k.slab(0, 0, 0, 0.58, 1.0, 0.68); k.use(F.plastic, shade(c, 0.8)).box(0, 1.03, 0, 0.66, 0.06, 0.76); return; }
  k.loft([ring(0.04, 0.48, 0.52), ring(0.5, 0.56, 0.62), ring(0.94, 0.62, 0.7)], { caps: false });
  k.use(F.plastic, shade(c, 0.92)).plan(lid(0.66, 0.74), 0.93, 1.0, 0);
  k.use(F.plastic, shade(c, 0.85)).plan(lid(0.68, 0.78, -0.01), 1.0, 1.05, 0.015);
  k.plan(lid(0.5, 0.56, -0.02), 1.05, 1.08, 0.012, false);
  k.use(F.plastic, shade(c, 0.9)).rod([-0.26, 0.97, 0.42], [0.26, 0.97, 0.42], 0.018, 0.018, 2, 6);
  for (const s of [-1, 1]) {
    k.use(F.plastic, shade(c, 0.9)).box(s * 0.24, 0.96, 0.38, 0.04, 0.05, 0.1, 0);
    k.use(F.rubber, 0x1a1a1a).rod([s * 0.25, 0.13, 0.24], [s * 0.31, 0.13, 0.24], 0.13, 0.13, 2, k.hi ? 12 : 8);
    if (k.hi) k.use(F.plastic, 0x55585a).rod([s * 0.31, 0.13, 0.24], [s * 0.318, 0.13, 0.24], 0.05, 0.05, 1, 8);
  }
  if (!k.hi) return;
  k.use(F.plastic, shade(c, 0.9));
  for (const x of [-0.16, 0, 0.16]) k.beam([x, 0.72, -0.335], [x, 0.93, -0.36], 0.03, 0.025, 0);
  k.box(0, 0.9, -0.375, 0.3, 0.04, 0.05, 0);
  k.use(F.vinyl, 0xd8d8d0).box(0, 0.58, -0.318, 0.22, 0.1, 0.006, 0);
}

function wheelStop(k: Kit, c: number) {
  if (c === COLORS.grey) k.use(F.concrete, 0xa8a398); else k.use(F.coat, c);
  k.side([[-0.11, -0.04], [0.11, -0.04], [0.06, 0.13], [-0.06, 0.13]], -0.9, 0.9, 0.015);
  if (k.hi) { k.use(F.iron, 0x4a4038); for (const x of [-0.55, 0.55]) k.cyl(x, 0.128, 0, 0.018, 0.008, 0.018, { seg: 8 }); }
}

const spec = (key: (string | number | undefined)[], size: number, reach: number, f: (k: Kit) => void, marks = false): Spec =>
  ({ key: ['yard', ...key].join('|'), size, reach, tall: reach >= 400, marks, build: (lod, only = false) => { const k = new Kit(lod, only); f(k); return k; } });

function stuff(o: LaidObject, wood: number): Stuff {
  if (o.style === 'concrete') return { fin: F.concrete, hex: 0xb3ada2 };
  if (o.style === 'wood' && o.color === undefined) return { fin: F.wood, hex: wood };
  return { fin: F.coat, hex: o.color ?? COLORS.black };
}

export function yardSpec(o: LaidObject): Spec {
  const c = o.color ?? COLORS.black, key = [o.kind, o.style, c];
  switch (o.kind) {
    case 'bench': { const s = stuff(o, 0x8a6444); return spec(key, 2.2, 200, (k) => bench(k, s, o.style === 'backless' || o.style === 'concrete')); }
    case 'picnic': { const s = stuff(o, 0x8a6a4c); return spec(key, 2.4, 200, (k) => picnic(k, s)); }
    case 'bin': case 'recycling': {
      if (o.style === 'pair') return spec(key, 1.8, 160, (k) => { k.at(-0.36, 0, 0, () => bin(k, { fin: F.coat, hex: c }, false)); k.at(0.36, 0, 0, () => bin(k, { fin: F.coat, hex: COLORS.blue }, true)); });
      const s = stuff(o, 0);
      return spec(key, 1.5, 160, (k) => bin(k, s, o.kind === 'recycling'));
    }
    case 'bollard': return spec(key, 1.2, 140, (k) => bollard(k, c === COLORS.black ? undefined : c));
    case 'bike_rack': { const n = o.hoops ?? 4; return spec([...key, n], 2.6 + n * 0.3, 200, (k) => bikeRack(k, n, c, o.style as 'hoop')); }
    case 'dumpster': return spec(key, 2.6, 250, (k) => dumpster(k, c));
    case 'cart': return spec(key, 1.5, 160, (k) => cart(k, c));
    case 'wheel_stop': return spec(key, 1.2, 90, (k) => wheelStop(k, c));
    case 'transformer': return spec(key, 2, 200, (k) => cabinet(k, false));
    case 'charger': return spec(key, 2, 160, charger);
    case 'mailbox': return spec(key, 1.6, 160, mailbox, true);
    case 'meter': return spec(key, 1.5, 140, meter);
    default: return spec(key, 10, 600, (k) => flagpole(k, 10));
  }
}

export function plainYard(m: Mesh, o: LaidObject) {
  m.solid(o.color ?? COLORS.grey);
  m.box(0, 0, 0, 1.8, 0.13, 0.2);
}

export function paintStalls(o: Out, M: Model, list: readonly LaidObject[], b: Bounds) {
  for (const s of list) {
    if (s.kind !== 'stall' || s.x < b.minX || s.x >= b.maxX || s.z < b.minZ || s.z >= b.maxZ) continue;
    o.g.use(L.paint, s.color === COLORS.white ? 0xe6e6dc : s.color!, 0.95, B_MARK);
    for (const u of s.last ? [-s.w / 2, s.w / 2] : [-s.w / 2]) {
      const n = o.lod ? 1 : 3, at = (t: number, e: number): XZ => onFoot(s, u + e, (t / n - 0.5) * s.d);
      for (let t = 0; t < n; t++) {
        const [x, z] = at(t + 0.5, 0), h = M.ground(x, z, -1e9).y - M.t.at(x, z) + s.lift + 0.012;
        o.g.quad(at(t, -0.055), at(t + 1, -0.055), at(t + 1, 0.055), at(t, 0.055), h);
      }
    }
  }
}
