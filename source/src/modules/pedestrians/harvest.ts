import { GROUP, groups, type Physics } from '../../core/physics.ts';
import type { Ctx } from '../../core/types.ts';
import { loosening, meshKind, Read, reading } from './footing/solids.ts';
import { LOWEST } from './levels.ts';
import { Slabs } from './ncrowd/slabs.ts';
import type { Hurry } from './popin/fill-hurry.ts';
import type { Block, Obstacles } from './obstacles.ts';

type Collider = ReturnType<Physics['addBox']>;
const M = 80, NONE: Block[] = [];

export function harvester(ctx: Ctx, obs: Obstacles, hurry?: Hurry<Collider>) {
  const { physics: ph, services: s } = ctx, R = ph.R, mask = groups(GROUP.all, GROUP.static | GROUP.prop), id = { x: 0, y: 0, z: 0, w: 1 };
  const region = new R.Cuboid(M, 30, M), read = new Read<Collider>();
  let known = new Map<number, { key: string; blocks: Block[] }>();
  const groundAt = (gx: number, gz: number) => (s.world ? s.world.groundY(gx, gz, LOWEST) : ctx.geo.height(gx, gz));

  const slabs = new Slabs();
  const indoors = (x: number, z: number) => { const b = obs.buildingAt(x, z); return !!b && !b.landmark; };

  const shape = (c: Collider, owner: string, site: boolean): Block[] => {
    const type = c.shapeType(), t = c.translation();
    const ground = groundAt(t.x, t.z);
    if (type === R.ShapeType.Cylinder) {
      const r = c.radius(), hh = c.halfHeight();
      return r < (site ? 20 : 12) && t.y + hh > ground + 0.4 && t.y - hh < ground + 1.6 ? [{ ax: t.x, az: t.z, bx: t.x, bz: t.z, r, wall: false, owner }] : NONE;
    }
    if (type !== R.ShapeType.Cuboid) return NONE;
    const e = c.halfExtents()!, q = c.rotation();
    if (Math.abs(q.x) + Math.abs(q.z) > 0.1 || t.y + e.y < ground + 0.4 || t.y - e.y > ground + 1.6) return NONE;
    const ux = 1 - 2 * q.y * q.y, uz = -2 * q.y * q.w;
    const long = e.x >= e.z, L = long ? e.x : e.z, W = long ? e.z : e.x, dx = long ? ux : -uz, dz = long ? uz : ux;
    if (site ? W > 20 || L > 60 : W > 12 || L > 60) return NONE;
    const rows = Math.max(1, Math.ceil(W / (W > 6 ? 1.5 : 0.5))), w = W / rows, r = Math.max(w, 0.08), h = Math.max(0, L - r * 0.45), out: Block[] = [];
    for (let i = 0; i < rows; i++) {
      const o = -W + w * (2 * i + 1), cx = t.x - dz * o, cz = t.z + dx * o;
      out.push({ ax: cx - dx * h, az: cz - dz * h, bx: cx + dx * h, bz: cz + dz * h, r, wall: false, owner });
    }
    return out;
  };

  return function* (x: number, y: number, z: number): Generator<void> {
    const found: Collider[] = [], out: Block[] = [], next: typeof known = new Map();
    ph.world.intersectionsWithShape({ x, y, z }, id, region, (c) => { if (!c.parent()) found.push(c); return true; }, R.QueryFilterFlags.EXCLUDE_SENSORS, mask);
    read.done();
    const hurried = !!hurry?.begin(found, x, y, z, (c) => c.shapeType() === R.ShapeType.TriMesh);
    const keep = (b: Block) => (Math.abs(b.ax - x) > M || Math.abs(b.az - z) > M) && Math.abs(b.ax - x) < 260 && Math.abs(b.az - z) < 260;
    yield;
    for (let i = 0; i < found.length; i++) {
      if (hurried && hurry!.pause(i)) { obs.setLive(out.slice(), keep); yield; }
      const c = found[i];
      if (!c.isValid()) continue;
      const tag = ph.tagOf(c);
      if (tag?.kind === 'tree' && s.nature) continue;
      if (tag?.kind === 'railing') { if (c.shapeType() === R.ShapeType.TriMesh) obs.rails.read(c); else if (c.shapeType() === R.ShapeType.Cuboid) obs.rails.readBox(c); }
      const owner = tag?.id ?? `c${c.handle}`, key = `${tag?.kind}:${owner}`;
      if (c.shapeType() === R.ShapeType.TriMesh && meshKind(tag?.kind) !== 'loose') {
        if (meshKind(tag?.kind) === 'skip' || read.knows(c, key)) continue;
        const idx = c.indices(), t = c.translation();
        if (idx?.length) {
          const v = c.vertices();
          if (read.fresh(c, key, v, idx)) {
            const ledges = yield* obs.floors.build(v, idx, groundAt, t.x, t.y, t.z, indoors);
            yield;
            const segs = yield* reading(v, idx, groundAt, t.x, t.y, t.z, obs.floors);
            yield;
            const walls = ledges.length ? segs.concat(ledges) : segs;
            obs.addOutline(obs.courts ? yield* obs.courts.read(v, idx, t.x, t.y, t.z, groundAt, obs.floors, walls, indoors) : walls, owner);
          }
        }
        read.mark(c, key);
        yield;
        continue;
      }
      if (c.shapeType() === R.ShapeType.TriMesh && known.get(c.handle)?.key !== key) {
        const idx = c.indices(), t = c.translation();
        if (tag?.kind === 'home' && idx?.length) slabs.ramp(obs.floors, c.vertices(), idx, t, groundAt, indoors);
        const inside = (gx: number, gz: number) => indoors(gx, gz);
        const blocks = idx?.length ? (yield* loosening(yield* reading(c.vertices(), idx, groundAt, t.x, t.y, t.z, obs.floors, inside), owner, (gx, gz) => !obs.hits(gx, gz, 0.08, undefined, true))) : NONE;
        known.set(c.handle, { key, blocks });
        yield;
      }
      let k = known.get(c.handle);
      if (!k || k.key !== key) { if (tag?.kind === 'home' && c.shapeType() === R.ShapeType.Cuboid) slabs.lay(obs.floors, tag.kind, c.translation(), c.halfExtents()!, c.rotation(), groundAt, indoors); k = { key, blocks: shape(c, owner, tag?.kind === 'asset') }; if (i % 40 === 0) yield; }
      next.set(c.handle, k);
      for (const b of k.blocks) out.push(b);
    }
    known = next;
    obs.setLive(out, keep);
  };
}
