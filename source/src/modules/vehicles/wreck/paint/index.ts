import { GROUP } from '../../../../core/physics.ts';
import type { DamageOpts } from '../../api.ts';
import type { Car } from '../../vehicle.ts';
import type { Blow } from '../api.ts';
import { isHeavy } from '../kinds.ts';
import type { Slice, Stage, Wreck } from '../state.ts';
import { clamp, STUFF } from './code.ts';
import { HeavyMarks, isTall } from './heavy-marks.ts';
import { PaintMarks } from './marks.ts';
import { colourOf, Scrapes, ramp, stuffOfCollider } from './scrape.ts';

interface Host {
  current?: Car | null;
  life?: { lives?: { get(v: Car): { rules: DamageOpts | null } | undefined } };
}

const FADE_FROM = 60, FADE_TO = 86;

let stage: Stage | null = null;
export let scrapes: Scrapes | null = null;
const host = () => stage?.ctx.services?.vehicles as unknown as Host | undefined;

function allowed(v: Car) {
  const r = host()?.life?.lives?.get(v)?.rules;
  if (!r) return 1;
  if ((r.floor ?? 0) >= 99.5) return 0;
  return clamp(r.scale ?? 1, 0, 1);
}

const marksOf = (w: Wreck): PaintMarks | HeavyMarks => (w.own.paint ??= isHeavy(w.car) ? new HeavyMarks(w) : new PaintMarks(w));

const ro = { x: 0, y: 0, z: 0 }, rd = { x: 0, y: 0, z: 0 };

function met(v: Car, b: Blow) {
  const ph = stage?.ctx.physics;
  if (!ph?.world || !v.chassis) return STUFF.concrete;
  const c = Math.cos(v.yaw), s = Math.sin(v.yaw);
  ro.x = v.position.x; ro.y = v.position.y + 0.7; ro.z = v.position.z;
  const wx = b.x * c + b.z * s, wz = -b.x * s + b.z * c, l = Math.hypot(wx, wz) || 1;
  rd.x = wx / l; rd.z = wz / l;
  const h = ph.raycast(ro, rd, l + 1.5, GROUP.static | GROUP.prop);
  if (!h) return STUFF.concrete;
  const k = stuffOfCollider(ph, h.collider);
  return k < 0 ? STUFF.soft : k;
}

function blow(w: Wreck, b: Blow) {
  const v = w.car, m = marksOf(w);
  if (w.own.restoring === true) { m.hit(w, b, STUFF.metal, 0, 1, true); return; }
  const ok = allowed(v);
  m.immune = ok <= 0;
  if (m.immune) return;
  const by = b.by as Car | undefined;
  const stuff = by ? (by.spec?.two ? STUFF.metal : STUFF.paint) : met(v, b), colour = stuff === STUFF.paint ? colourOf(by) : 0;
  m.hit(w, b, stuff, colour, ok);
}

function lay(v: Car, side: number, z0: number, z1: number, way: number, k: number, stuff: number, colour: number, by?: Car | null) {
  if (stuff === STUFF.soft) k *= 0.4;
  k *= allowed(v);
  if (k < 0.08) return;
  const w = stage?.record?.(v);
  if (!w) return;
  const m = marksOf(w);
  m.immune = false;
  if (m instanceof HeavyMarks) m.rub(side, z0, z1, way, k, stuff, colour, 0, isTall(stuff, by));
  else m.rub(side, z0, z1, way, k, stuff, colour, ((v.id * 0.618) % 1) * 0.2 - 0.08);
}

export const slice: Slice = {
  open(s) {
    stage = s;
    scrapes = s.ctx.physics?.world ? new Scrapes(s.ctx.physics, lay) : null;
  },
  blow,
  worn(w, k) { marksOf(w).worn(w, k, w.own.restoring === true); },
  mend(w) { scrapes?.forget(w.car); delete w.own.paint; },
  frame(dt, cars) {
    if (!scrapes || !stage) return;
    const ctx = stage.ctx, mine = (host()?.current ?? ctx.services?.player?.vehicle ?? null) as Car | null;
    const eye = ctx.camera?.position;
    if (eye) scrapes.frame(dt, cars, mine?.spec ? mine : null, eye);
  },
  pack(f) {
    const w = f.w;
    if (!w.own.paint && !w.blows.length) return;
    marksOf(w).pack(w, f.mine ? 1 : 1 - ramp(FADE_FROM, FADE_TO, f.dist));
  },
};
