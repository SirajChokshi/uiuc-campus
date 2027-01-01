
import type { DamageOpts } from '../../api.ts';
import { Dents } from '../../dents.ts';
import type { Car } from '../../vehicle.ts';
import { CORNERS, type Blow } from '../api.ts';
import type { Slice, Stage, Wreck } from '../state.ts';
import { BusMarks, clamp, tintOf, type Build } from './marks.ts';

const FADE_FROM = 65, FADE_TO = 88;

interface Host { life?: { lives?: { get(v: Car): { rules: DamageOpts | null } | undefined } } }
let stage: Stage | null = null;
const probe = new Dents(0);

class Own extends BusMarks {
  rev = -1; fade = -1;
  readonly seen = new Float32Array(8);
}

function buildOf(v: Car): Build {
  const s = v.spec, hw = s.w / 2, hl = s.l / 2, joint = v.trailer!.joint.z;
  const axles = [...(s.axles ?? [-hl * 0.75]), v.trailer!.joint.axle].sort((a, b) => a - b);
  return {
    hw, hl, joint, axles, r: s.r ?? 0.5,
    head: v.model?.head ?? [hw * 0.8, 0.9, -hl + 0.1], tail: v.model?.tail ?? [hw * 0.8, 1, hl - 0.1],
    seed: (Math.abs(v.id ?? 0) * 0.618034) % 1,
  };
}

const immune = (v: Car) => {
  const r = (stage?.ctx.services?.vehicles as unknown as Host | undefined)?.life?.lives?.get(v)?.rules;
  return !!r && ((r.floor ?? 0) >= 99.5 || (r.scale ?? 1) <= 0);
};

const shared = (w: Wreck) => !!w.own.lamps;

function of(w: Wreck): Own {
  if (w.own.bendy) return w.own.bendy;
  const o: Own = (w.own.bendy = new Own(buildOf(w.car)));
  o.sync(w.lamps);
  if (!shared(w)) {
    w.dents.works = (front, side) => o.light[(front ? 0 : 2) + (side < 0 ? 0 : 1)] > 0;
    w.dents.share = (front) => o.share(front);
  }
  return o;
}

export const slice: Slice = {
  open(s) { stage = s; },

  blow(w: Wreck, b: Blow) {
    const v = w.car, back = w.own.restoring === true;
    if (!back && immune(v)) return;
    const o = of(w), by = b.by as Car | undefined;
    o.add(b, by && !by.spec?.two ? tintOf(by.color) : 0);
    probe.zones.set(o.told);
    probe.hit(b.x, b.z, b.nx, b.nz, Math.max(0.15, b.spread), b.amount, v.spec.w, v.spec.l);
    o.told.set(probe.zones);
    if (shared(w)) { o.sync(w.lamps); return; }
    const died = o.strike(b, w.lamps);
    if (died && !back) for (let i = 0; i < 4; i++) if (died & (1 << i)) stage?.tell(v, `lamp:${CORNERS[i]}`, 'broken');
  },

  worn(w: Wreck, k: number) {
    const o = of(w);
    if (k < 1) {
      if (shared(w)) { o.scale(k, o.kept); o.sync(w.lamps); } else o.scale(k, w.lamps);
    } else if (shared(w) || (w.own.restoring === true && w.blows.length)) o.sync(w.lamps);
    else o.wear(w.zones, w.lamps);
  },

  mend(w: Wreck) {
    if (!w.own.bendy) return;
    delete (w.dents as Partial<Dents>).works; delete (w.dents as Partial<Dents>).share;
    delete w.own.bendy;
  },

  pack(f) {
    const w = f.w;
    if (!w.own.bendy && immune(w.car)) return;
    const fresh = !w.own.bendy, o = of(w);
    if (o.moved(w.lamps)) { o.sync(w.lamps); o.rev = -1; }
    else if (fresh && !shared(w)) o.wear(w.zones, w.lamps);
    for (let i = 0; i < 8; i++) if (o.seen[i] !== w.zones[i]) { o.rev = -1; break; }
    const fade = f.mine ? 31 : Math.round(31 * (1 - clamp((f.dist - FADE_FROM) / (FADE_TO - FADE_FROM), 0, 1)));
    if (o.rev === w.rev && o.fade === fade) return;
    o.rev = w.rev; o.fade = fade; o.seen.set(w.zones);
    o.pack(w.data, w.zones, w.lamps, fade / 31);
  },
};
