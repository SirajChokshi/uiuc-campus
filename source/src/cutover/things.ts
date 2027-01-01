import type { Ctx } from '../core/types.ts';
import { cut, type Any, type StandIn } from './api.ts';
import { collide } from './collide.ts';
import { buildingsService, modelColliders } from './things-buildings.ts';
import { Hedges } from './things-hedges.ts';
import { thingsData, warmNear, type ThingsData } from './things-kit.ts';
import { Loose } from './things-loose.ts';
import { decalsService, dressingService, heroesService, landmarksService, materialsService, natureService, signageService, streetlifeService } from './things-services.ts';

let colliderOf: (tag: string) => Any = () => null, hedges: Hedges | undefined, loose: Loose | undefined, detail: ThingsData['detail'], due = 0;

const serve = (name: string, make: (ctx: Ctx, d: ThingsData) => Any): StandIn => ({
  async init(ctx) {
    const d = await thingsData(ctx), t0 = performance.now();
    (ctx.services as Any)[name] = make(ctx, d);
    if (cut.notes.things.loaded) cut.notes.things.setupMs += Math.round((performance.now() - t0) * 10) / 10;
  },
});

export const things: Record<string, StandIn> = {
  buildings: serve('buildings', (c, d) => buildingsService(c, d.buildings, d.detail, (colliderOf = modelColliders(c)))),
  nature: {
    ...serve('nature', (_c, d) => natureService(d.nature, d.detail)),
    update(dt, ctx) {
      if (!hedges) { hedges = new Hedges(ctx); cut.notes.hedges = hedges.stats; }
      hedges.update(dt);
    },
  },
  heroes: serve('heroes', (_c, d) => heroesService(d.heroes)),
  landmarks: serve('landmarks', (c, d) => landmarksService(c, d.landmarks, colliderOf)),
  signage: serve('signage', (c, d) => signageService(c, d.signage, d.detail)),
  streetlife: {
    ...serve('streetlife', (_c, d) => streetlifeService(d.streetlife, (detail = d.detail))),
    update(dt, ctx) {
      if (!loose) { loose = new Loose(ctx, (id) => collide.find(id)); cut.notes.loose = loose.stats; }
      loose.update(dt);
      if (detail && (due -= dt) <= 0) { due = 0.5; const p = (ctx.services as Any).player?.position ?? ctx.chunks.focus; warmNear(detail, p.x, p.z); }
    },
  },
  dressing: serve('dressing', (_c, d) => dressingService(d.dressing, d.detail)),
  decals: serve('decals', () => decalsService()),
  materials: serve('materials', (_c, d) => materialsService(d.materials)),
};
