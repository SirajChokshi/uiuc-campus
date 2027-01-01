import type { Car } from '../../vehicle.ts';
import type { Blow } from '../api.ts';
import type { Drawn, Slice, Stage, Wreck } from '../state.ts';
import { fitOf } from './fit.ts';
import { Harm, type Told } from './harm.ts';
import { litMask, noteLamps } from './lights.ts';
import { allowed, link } from './link.ts';
import { ramp } from './rules.ts';

let stage: Stage | null = null;
function of(w: Wreck): Harm {
  let h: Harm | undefined = w.own.bike;
  if (!h) { w.own.bike = h = new Harm(w); noteLamps(w.car, h); }
  return h;
}
const hush: Told = () => {};

const FADE_FROM = 45, FADE_TO = 80;

function blow(w: Wreck, b: Blow) {
  const v = w.car, ctx = stage?.ctx, h = of(w);
  if (w.own.restoring === true) { h.hit(b, 'crash', 1, hush); return; }
  if (allowed(ctx, v) <= 0) return;
  const mine = v.driver === 'player', busy = v.owner === 'activities' || (mine && !!ctx?.services?.activities?.active);
  h.hit(b, link.cause, busy ? 0 : mine ? 1 : 2, (part, state) => {
    stage?.tell(v, part, state);
    if (state === 'broken' && part.startsWith('lamp')) chips(v, part === 'lamp:fl');
  });
}

function chips(v: Car, front: boolean) {
  const fx = stage?.ctx.services?.fx, eye = stage?.ctx.camera?.position, m = v.model;
  if (!fx?.burst || !eye || !m || Math.hypot(eye.x - v.position.x, eye.z - v.position.z) > 40) return;
  const l = fitOf(m, v.spec, m.lods?.[1] ?? m.lods?.[0]).lamps[front ? 0 : 1];
  if (!l) return;
  const s = Math.sin(v.yaw), k = Math.cos(v.yaw);
  const at = { x: v.position.x + l.x * k + l.z * s, y: v.position.y + l.y, z: v.position.z - l.x * s + l.z * k };
  fx.burst('debris', at, { count: 6, scale: 0.4, color: front ? '#d8d4c8' : '#b01810' });
}

function pack(f: Drawn) {
  const w = f.w, v = w.car, h = of(w), d = f.d;
  const held = v.rider && !(v.chassis as { ask?: { down?: boolean } } | null)?.ask?.down ? 1 : 0;
  h.held = h.fresh ? held : h.held + Math.max(-f.dt * 3, Math.min(f.dt * 3, held - h.held));
  h.fresh = false;
  h.pack(fitOf(v.model, v.spec, f.parts), d[6], f.mine ? 1 : 1 - ramp(FADE_FROM, FADE_TO, f.dist));
  d[4] = litMask(v, d[4]);
}

export const slice: Slice = {
  open(s) { stage = s; },
  blow,
  worn(w, k) { const h = of(w); if (k < 1) h.mend(k); else h.wear(); },
  mend(w) { noteLamps(w.car, null); delete w.own.bike; },
  frame(dt, cars) { link.book?.watch(dt, cars); },
  pack,
};
