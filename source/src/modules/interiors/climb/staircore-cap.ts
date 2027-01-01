
import type { Polygon, XZ } from '../../../core/data.ts';
import { yawFromDir } from '../../../core/geo.ts';
import { edgeDist, inPoly, nearestEdge } from '../geom.ts';
import type { HeroHop, HeroSpec } from '../hero-spec.ts';
import { floorOf } from '../sc-fill/spec.ts';
import { coresOf, doorShut, noteCapDoor, shutDoor, type CoreDoor } from './staircore-spec.ts';
import { isWalking, readWalk, type WalkStair } from './walkstair-spec.ts';

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
const str = (v: unknown) => (typeof v === 'string' ? v : '');
const is2 = (v: unknown): v is XZ => Array.isArray(v) && Number.isFinite(v[0]) && Number.isFinite(v[1]);

export const NO_STAIR = 'closed: no generated stair is left behind this cap door';
const WIDTH = 0.9, HEIGHT = 2.1, LANDING = 1.2;

const caps = new WeakMap<HeroHop, { door: CoreDoor; collider: string }>();
const capsOf = (spec: Pick<HeroSpec, 'hops'>) => spec.hops.flatMap((k) => caps.get(k) ?? []);

function alcove(inRoom: (q: XZ) => boolean, at: XZ, n: XZ) {
  for (let t = 0.05; t < 1; t += 0.02) if (!inRoom([at[0] - n[0] * t, at[1] - n[1] * t])) return t;
  return 1;
}

export function readCaps(spec: HeroSpec, extra: unknown, rooms: WalkStair['rooms']) {
  const out: { door: CoreDoor; collider: string }[] = [];
  for (const rec of Object.values(obj(extra))) {
    const list = obj(rec).caps;
    if (!Array.isArray(list)) continue;
    for (const c of list.map(obj)) {
      const node = str(c.node), to = /^(-?\d+):(.+)$/.exec(str(c.to));
      if (!node || !to || !is2(c.at) || !/stair/i.test(to[2]) || list.filter((q) => obj(q).node === node).length > 1) continue;
      const level = +to[1], l = spec.levels.find((q) => q.level === level);
      if (!l) continue;
      const at: XZ = [c.at[0] + spec.origin[0], c.at[1] + spec.origin[2]];
      const near = l.rooms.map((r) => ({ r, d: edgeDist(r.room.polygon, ...at) })).sort((a, b) => a.d - b.d)[0];
      if (!near || near.d > 0.4) continue;
      const e = nearestEdge(near.r.room.polygon, ...at);
      const p: XZ = [e.x, e.z];
      let n: XZ = [-(e.b[1] - e.a[1]) / e.len, (e.b[0] - e.a[0]) / e.len];
      if (inPoly(near.r.room.polygon, p[0] + n[0] * 0.2, p[1] + n[1] * 0.2)) n = [-n[0], -n[1]];
      const beyond: XZ = [p[0] + n[0] * 0.8, p[1] + n[1] * 0.8];
      if (l.rooms.some((r) => inPoly(r.room.polygon, ...beyond)) || coresOf(spec).some((k) => k.levels.includes(level) && inPoly(k.outline, ...beyond))) continue;
      const yaw = yawFromDir(n[0], n[1]), y = l.y;
      const hop: HeroHop = { id: `${node}_door`, kind: 'door', label: `Stair ${to[2].replace(/\D/g, '')}`.trim(), leave: true, exact: true, at: { at: p, y, yaw, level }, to: { at: p, y, yaw, level: floorOf(spec, level) } };
      const door = noteCapDoor(to[2].toLowerCase(), level, hop, p, n);
      const depth = alcove((q) => l.rooms.some((r) => r.room.kind !== 'void' && inPoly(r.room.polygon, ...q)), p, n);
      if (depth < 1) {
        const d = Math.max(0.25, depth / 2);
        door.inside = [p[0] - n[0] * d, p[1] - n[1] * d];
        hop.at = { ...hop.at, at: door.inside };
      }
      const w = readWalk({ y, arrive: { at, y, yaw }, walk: { width: WIDTH, height: HEIGHT, landing: LANDING, hide: [node] } }, hop, spec.origin, level, true);
      if (!w) continue;
      w.rooms = rooms;
      spec.hops.push(hop);
      shutDoor(hop, true);
      out.push({ door, collider: str(c.collider) });
    }
  }
  for (const c of out) caps.set(c.door.hop, c);
}

export const capDoors = (spec: Pick<HeroSpec, 'hops'>): CoreDoor[] => capsOf(spec).map((c) => c.door);
export const isCapDoor = (k: HeroHop) => caps.has(k);
export const capColliders = (spec: Pick<HeroSpec, 'hops'>) => capsOf(spec).map((c) => c.collider).filter(Boolean);

export const behindCap = (d: CoreDoor, poly: Polygon) => [0.4, 0.8, 1.2, 1.6].some((t) => inPoly(poly, d.at[0] + d.n[0] * t, d.at[1] + d.n[1] * t));

export const capShut = (k: HeroHop) => caps.has(k) && doorShut(k);

const pending = new WeakSet<HeroHop>();
export const capPending = (k: HeroHop) => pending.has(k) && doorShut(k);
export const capSettled = (k: HeroHop) => { pending.delete(k); };
export const capWaits = (k: HeroHop) => { pending.add(k); };

export class CapBars<C> {
  private bars = new Map<HeroHop, C>();
  private add: (at: { x: number; y: number; z: number }, size: { x: number; y: number; z: number }, yaw: number) => C;
  private enable: (c: C, on: boolean) => void;
  constructor(add: (at: { x: number; y: number; z: number }, size: { x: number; y: number; z: number }, yaw: number) => C, enable: (c: C, on: boolean) => void) { this.add = add; this.enable = enable; }
  stand(spec: Pick<HeroSpec, 'hops'>) {
    this.bars.clear();
    return capDoors(spec).map((d) => {
      const c = this.add({ x: d.at[0], y: d.hop.at.y + (HEIGHT - 0.1) / 2, z: d.at[1] }, { x: WIDTH + 0.4, y: HEIGHT + 0.1, z: 0.1 }, d.yaw);
      this.bars.set(d.hop, c);
      this.enable(c, capShut(d.hop) || !isWalking(d.hop));
      return c;
    });
  }
  open(k: HeroHop, on: boolean) {
    const c = this.bars.get(k);
    if (c) this.enable(c, !on || capShut(k));
  }
  has(c: C) { for (const b of this.bars.values()) if (b === c) return true; return false; }
  clear() { this.bars.clear(); }
}
