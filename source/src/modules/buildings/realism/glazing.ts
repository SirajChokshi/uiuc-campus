import * as TSL from 'three/tsl';
import type { Quality } from '../../../core/types.ts';
import { createGlazing, type Glazing, type GlazingSurface } from '../../materials/glazing.ts';
import type { EnvService } from '../../render/api.ts';
import type { N } from '../material.ts';
import { LONE_BELOW, LONE_SHIFT, LONE_STEP, LONE_STOREY } from './lone-panes.ts';

const { float, vec2, max, min, floor, step, select, smoothstep }: N = TSL;

let current: Glazing | undefined;

export async function loadGlazing(env: EnvService | undefined, quality: Quality) {
  current = createGlazing({ env, quality });
  await current.ready;
}

export const facadeGlazing = (env: EnvService | undefined): Glazing => (current ??= createGlazing({ env }));

export interface WallGlass {
  P: N; V: N; Ng: N; Tg: N; px: N; uv: N; bay: N; fh: N; ww: N; wh: N; sill: N; recess: N;
  hw: N; cont: N; round: N; curtain: N; rail: N; room: N; seed: N; lit: N; tint: N; lift: N; base: N; cols: N; rows: N; opening: N;
}

export function wallGlass(g: Glazing, w: WallGlass) {
  const want = select(w.cont.greaterThan(0.5), select(w.room.greaterThan(1.5), float(8), select(w.room.lessThan(0.5), float(6), float(4.5))), float(3.4));
  const span = max(1, floor(float(want).div(w.bay).add(0.5))).toVar();
  const lone = step(0.01, w.lift).toVar();
  const rw = max(w.bay.mul(span), lone.mul(max(3.4, w.bay))).toVar();
  const cellW = w.bay.mul(span).toVar();
  const rid = vec2(floor(w.uv.x.div(cellW)), floor(w.uv.y.div(w.fh))).toVar();
  const origin = w.P.xz.sub(w.Tg.xz.mul(w.uv.x));
  const seed = w.seed.add(lone.mul(floor(origin.x.div(6)).mul(7.13).add(floor(origin.y.div(6)).mul(3.71)))).toVar();
  const varied = lone.mul(step(w.lit, LONE_BELOW)).mul(step(w.room, 1.5));
  const roomId = rid.add(vec2(0, varied.mul(floor(w.P.y.sub(w.uv.y).add(LONE_SHIFT).mul(1 / LONE_STOREY))).mul(LONE_STEP))).toVar();
  const look = { room: w.room, tint: w.tint, coating: w.curtain, occupancy: w.lit };

  return {
    far: g.distant({ ...look, normal: w.Ng }),
    near(c: N, slope: N, frameGap: N, sun: N): GlazingSurface {
      const rise = max(w.lift, 0).toVar();
      const head = w.sill.add(w.wh);
      const rh = max(min(w.fh.sub(0.3), max(head.add(0.7), 3.2)), head.add(0.25)).add(rise.mul(2)).toVar();
      const d = slope.mul(w.recess);
      const local = w.uv.sub(rid.mul(vec2(cellW, w.fh))).add(d).add(vec2(rw.sub(cellW).mul(0.5), rise)).toVar();
      const run = w.cont.greaterThan(0.5);
      const panes = vec2(min(w.cols, max(1, floor(w.hw.mul(2).div(0.6)))), min(max(w.rows, w.rail.add(1)), 3));
      const up = w.P.y.sub(w.base);
      return g.shade({
        ...look, seed,
        at: c, size: vec2(w.hw.mul(2), w.wh), panes, edge: frameGap,
        spanAt: vec2(select(run, local.x.sub(rw.mul(0.5)), c.x), c.y), spanSize: vec2(select(run, rw, w.hw.mul(2)), w.wh),
        roomAt: local, roomSize: vec2(rw, rh), roomId, windowId: w.opening,
        coverings: step(w.room, 1.5).mul(w.round.oneMinus()).mul(lone.oneMinus()).mul(smoothstep(5, 4, w.wh)),
        sunlight: sun, height: select(w.base.greaterThan(-5000), up, max(w.uv.y.add(rise), 1)),
        facade: w.uv.add(d), position: w.P, normal: w.Ng, tangent: w.Tg, view: w.V, pixel: w.px,
      });
    },
  };
}
