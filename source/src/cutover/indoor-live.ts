import { attachOutlook, holdTraffic, outlook, veilOutdoors } from '../core/outlook.ts';
import type { Ctx, GameModule } from '../core/types.ts';
import traffic from '../modules/traffic/index.ts';
import vehicles from '../modules/vehicles/index.ts';
import { baked, cut, type Any, type StandIn } from './api.ts';
import { collide } from './collide.ts';
import { around, loaded, need, outsideStats, survey, useOutside, type OutsideIndex } from './indoor-outside.ts';
import { afterNextDraw } from './resumewrap.ts';

export const insideOn = (ctx: Ctx) => ctx.config.params.get('inside') !== 'off';

const hidden = new Set<string>();
export const inside = { on: false, hidden, ms: {} as Record<string, number>, outside: outsideStats, loaded, need };
(globalThis as Any).__inside = inside;

async function openOutside(ctx: Ctx) {
  try {
    const index: OutsideIndex = await (await baked(ctx, 'inside/index.json')).json(), G = (ctx.services as Any).signage;
    useOutside(index, async (from, to) => {
      const r = await fetch(ctx.asset('cutover/inside/cells.bin'), { headers: { Range: `bytes=${from}-${to - 1}` } });
      if (!r.ok) throw new Error(`cutover/inside/cells.bin: ${r.status}`);
      return { buf: await r.arrayBuffer(), whole: r.status !== 206 };
    }, (shop) => ctx.geo.buildings.get(G?.get?.(shop)?.buildingId));
    if (G) G.survey = survey;
    cut.notes.outside = outsideStats;
    let ready = false;
    ctx.events.on('game:ready', () => { ready = true; });
    ctx.chunks.alongside.push(async (x, z) => { const got = around(x, z); if (ready) await got; });
  } catch (e) { console.warn('[inside] no baked exteriors', e); }
}

let seen = { x: Infinity, z: Infinity };
function follow(ctx: Ctx) {
  const p = ctx.services.player.position;
  if (Math.abs(p.x - seen.x) + Math.abs(p.z - seen.z) < 40) return;
  seen = { x: p.x, z: p.z };
  void around(p.x, p.z);
}

function followHiding(ctx: Ctx) {
  const S = ctx.services as Any, B = S.buildings, G = S.signage;
  if (!B?.setHidden) return;
  const hide = B.setHidden.bind(B);
  B.setHidden = (id: string, on: boolean) => {
    const r = hide(id, on);
    if (on) hidden.add(id); else hidden.delete(id);

    const E = cut.engine as Any;
    if (!E?.hiding) return r;
    const hero = S.heroes?.get?.(id)?.id;
    for (const i of (S.heroes?.insets ?? []) as Any[]) if (i.building === id && hero !== i.id) E.hide(`h:${i.id}`, !!on);
    const mark = !hero && S.landmarks?.get?.(id), all: string[] = mark ? S.landmarks.buildings?.(mark.key) ?? [] : [];
    if (all.length > 1) {
      const off = all.some((o) => hidden.has(o));
      for (const o of all) E.hide(`b:${o}`, off);
      if (off && !on) queueMicrotask(() => { if (all.some((o) => hidden.has(o))) E.hide(`b:${id}`, true); });
    }
    return r;
  };
  if (G) G.meetDoor = () => {};
}

async function catchUp(ctx: Ctx) {
  const S = ctx.services as Any, at = ctx.config.params.has('at') ? null : ctx.state?.interior;
  if (!at) return;
  await collide.settle(at.x, at.z);
  const E = cut.engine as Any;
  if (!E?.hiding) return;
  afterNextDraw(E, () => { for (const id of hidden) S.buildings.setHidden(id, true); });
}

type Load = () => Promise<{ default: GameModule }>;
export const loaders: Record<string, Load> = {};
const LOAD: Record<string, Load> = {
  interiors: () => import('../modules/interiors/index.ts'),
  homes: () => import('../modules/homes/index.ts'),
  indoorlife: () => import('../modules/indoorlife/index.ts'),
  portals: () => import('../modules/portals/index.ts'),
};

let library: Promise<void> | undefined, materials: GameModule | undefined;

async function openLibrary(ctx: Ctx) {
  inside.on = true;
  cut.notes.inside = inside.ms;
  const t0 = performance.now(), S = ctx.services as Any;
  followHiding(ctx);
  const [m] = await Promise.all([import('../modules/materials/index.ts'), openOutside(ctx)]);
  materials = m.default;
  const own = Object.create(ctx) as Ctx;
  own.services = Object.create(S);
  await materials.init(own, async () => {});
  (globalThis as Any).__insideMaterials = own.services.materials;
  inside.ms.library = Math.round(performance.now() - t0);
}

export function live(name: string): StandIn {
  let m: GameModule | undefined;
  const lead = name === 'interiors', last = name === 'portals';
  return {
    async init(ctx, wait) {
      const t0 = performance.now();
      const [mod] = await Promise.all([(loaders[name] ?? LOAD[name])(), (library ??= openLibrary(ctx))]);
      m = mod.default;
      await m.init(ctx, wait);
      inside.ms[name] = Math.round(performance.now() - t0);
    },
    async start(ctx) {
      await m?.start?.(ctx);
      if (last) { holdStreet(ctx); await catchUp(ctx); }
    },
    update(dt, ctx) {
      if (lead) { follow(ctx); if (outlook.thin) holdTraffic(ctx.services as Any, dt); materials?.update?.(dt, ctx); }
      m?.update?.(dt, ctx);
    },
    lateUpdate(dt, ctx) { if (lead) materials?.lateUpdate?.(dt, ctx); m?.lateUpdate?.(dt, ctx); },
  };
}

function holdStreet(ctx: Ctx) {
  attachOutlook(ctx, [vehicles, traffic]);
  const pipe = (ctx.renderer as Any).drawingPipeline;
  if (pipe?.project) veilOutdoors(pipe, ctx.scene as Any, ctx.camera as Any);
}
