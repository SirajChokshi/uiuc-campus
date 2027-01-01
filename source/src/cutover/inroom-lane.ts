import type { Ctx } from '../core/types.ts';
import { cut, type Any, type Lane } from './api.ts';
import { configure, inroom } from './inroom.ts';
import { gatherCutCells, watchCells } from './inroom-cells.ts';
import { Handoff } from './inroom-handoff.ts';
import { keepLampsOut } from './inroom-lamps.ts';
import { configureShade } from './inroom-shade.ts';
import { cullBehindWalls } from './inroom-walls.ts';


let env: Any = null, joined = false, rig: Any = null, cover: Any = null;

function join() {
  const I: Any = (globalThis as Any).__inlight;
  if (joined || !I) return;
  joined = true;
  const t = env.movers.target, depth = I.r.backend.get(t.depthTexture)?.texture?.format ?? env.movers.fit(t.width, t.height).depth?.format;
  if (depth) void Handoff.attach(I, depth);
}

export const lane: Lane = {
  open(ctx) { configure(ctx.config.params.get('inroom')); configureShade(ctx.config.params.get('inroom')); },
  start(ctx: Ctx) {
    env = ctx.services.env;
    if (!env?.movers) { env = null; return; }
    (inroom as Any).walls = cullBehindWalls(ctx);
    cut.notes.inroom = inroom.stats;
    join();
  },
  lateUpdate(_dt, ctx) {
    if (!env) return;
    if (!joined) join();
    const beside = (globalThis as Any).__inmask?.cover;
    if (beside) {
      if (beside !== cover) { cover = beside; gatherCutCells(beside); }
      watchCells((ctx.renderer as Any).drawingPipeline);
    }
    if (env.indoor && env.indoor !== rig) { rig = env.indoor; keepLampsOut(rig.rig.lighting, ctx.scene); }
  },
};
