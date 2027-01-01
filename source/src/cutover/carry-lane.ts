import { RAPIER } from '../core/physics.ts';
import type { Ctx } from '../core/types.ts';
import { baked, cut, type Any, type Lane } from './api.ts';
import { serveGarages, shut } from './carry-garages.ts';
import { enlist } from './carry-props.ts';
import { MORE_KNOCKS, RACKS } from './carry-rules.ts';
import { collide } from './collide.ts';

let loading: Promise<Any> | undefined;

async function load(ctx: Ctx, name: string): Promise<Any> {
  const buf = new Uint8Array(await (await baked(ctx, `carry/${name}.json.gz`)).arrayBuffer());
  return buf[0] === 0x1f && buf[1] === 0x8b ? new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).json() : JSON.parse(new TextDecoder().decode(buf));
}

async function read(ctx: Ctx) {
  try {
    const D = await load(ctx, 'carry');
    cut.notes.carry = { garages: D.garages.length, pots: D.pots.length, closed: [] };
    return D;
  } catch (e) {
    cut.notes.carry = { missing: String((e as Error)?.message ?? e) };
    return null;
  }
}
const data = (ctx: Ctx) => (loading ??= read(ctx));

export const lane: Lane = {
  open(ctx) { void data(ctx); },
  parts: {
    buildings: {
      async init(ctx) {
        const D = await data(ctx);
        if (!D) return;
        const ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 });
        serveGarages((ctx.services as Any).buildings, D.garages, (g) => {
          const cols = collide.find(g.floors[0].building).filter((c) => ctx.physics.tagOf(c)?.kind === 'building');
          if (!cols.length) return undefined;
          return shut(g, (o, d, far) => { Object.assign(ray.origin, o); Object.assign(ray.dir, d); return cols.some((c) => c.castRay(ray, far, true) >= 0); });
        }, cut.notes.carry.closed);
      },
    },
    world: {
      async init(ctx) {
        const D = await data(ctx);
        if (D && RACKS) cut.notes.carry.props = enlist(ctx, D.props);
      },
    },
    signage: {
      async init(ctx) {
        const D = await data(ctx), G = (ctx.services as Any).signage;
        const more: Any[] = (D?.pots ?? []).filter((o: Any) => MORE_KNOCKS[o.type]);
        if (!more.length || typeof G?.loose !== 'function') return;
        const was = G.loose;
        G.loose = (x: number, z: number, r = 80) => {
          const all: Any[] = was(x, z, r), near = more.filter((o) => Math.abs(o.x - x) <= r && Math.abs(o.z - z) <= r);
          return near.length ? [...all, ...near.filter((o) => !all.some((q) => q.key === o.key))] : all;
        };
      },
    },
  },
};
