
import { forcing, type Forced } from '../../vehicles/entry-lock/show.ts';
import type { Grunts } from '../action/fights.ts';
import { registerOf } from '../voice/register.ts';
import { heroSpeaker } from '../voice/speakers.ts';
import type { Gender } from '../../characters/api.ts';
import { prepare } from '../action/reels.ts';
import type { Part, Pending, Stage } from '../action/stage.ts';
import type { PlayOpts } from '../mixer.ts';

type Layer = readonly [string, number, number, number?, number?];

const REPLACED = new Set(['door_locked', 'body_rustle', 'grunt_effort', 'nudge_body', 'handbrake', 'melee_heave', 'cloth', 'unlock', 'gear_shift', 'crash_light', 'car_door_open']);
const WARM = ['door_locked', 'unlock', 'car_door_open', 'car_door', 'impact_soft', 'impact_metal', 'crash_light', 'melee_heave', 'body_rustle', 'cloth', 'scuff_hard'];
const WINDUP = 0.12;
const WIDE = 0.3;
const HANDOVER = 1.5;

const TUG: readonly Layer[] = [['door_locked', 1, 1], ['impact_soft', 0.3, 1.1, 0.03, 1500]];
const SET: readonly Layer[] = [['body_rustle', 1.1, 0.95], ['scuff_hard', 0.6, 1, 0.04]];
const STRAIN: readonly Layer[] = [['crash_light', 0.25, 0.8, 0, 1800], ['door_locked', 0.8, 0.85], ['car_door', 0.35, 1.1, 0.14, 2500]];
const WIND: readonly Layer[] = [['melee_heave', 0.8, 0.9]];
const TEAR: readonly Layer[] = [['crash_light', 0.4, 1.2], ['impact_metal', 0.35, 1.2, 0, 5000], ['unlock', 1.1, 0.75], ['car_door_open', 1.1, 0.9], ['impact_soft', 0.6, 0.8, WIDE, 1500]];
const LOOSE: readonly Layer[] = [['crash_light', 0.25, 1.2], ['car_door_open', 1, 0.95], ['impact_soft', 0.5, 0.8, WIDE, 1500]];
const REACH: readonly Layer[] = [['cloth', 1.4, 1], ['body_rustle', 0.8, 1.1, 0.1]];
const CLICK = 0.08;
const UNLOCK: readonly Layer[] = [['unlock', 1.4, 0.9], ['car_door_open', 0.9, 1, CLICK + 0.04]];

const known = (f: Forced | null): f is Forced => !!f && (f.wear === 'whole' || f.wear === 'loose' || f.wear === 'bare') && !!f.beats;

export function dropForcedLatch(ctx: { time: number }, queue: Pending[], f: Forced | null = forcing()) {
  if (!known(f) || f.how !== 'in' || ctx.time - f.left > HANDOVER) return;
  for (let i = queue.length - 1; i >= 0; i--) if (!queue[i].o.at && queue[i].def.name === 'car_door_open') queue.splice(i, 1);
}

export function forcingSounds({ ctx, m, shot }: Pick<Stage, 'ctx' | 'm' | 'shot'>, grunts: Pick<Grunts, 'load' | 'say'>, now: () => Forced | null = forcing): Part {
  let f: Forced | null = null, was = 0, sent: Gender | undefined;
  const play = (layers: readonly Layer[], k = 1, pitch = 1) => {
    for (const [name, volume, p, delay = 0, cutoff] of layers) {
      const o: PlayOpts = { volume: volume * k, pitch: p * pitch * (0.97 + (m.rng?.() ?? 0.5) * 0.06) };
      if (delay > 0) o.delay = delay;
      if (cutoff) o.cutoff = cutoff;
      shot(name, o);
    }
  };
  const grunt = (volume: number) => {
    const gender = sent ?? heroSpeaker(ctx.services).gender, voice = registerOf(gender), o: PlayOpts = { volume, voice, gender };
    if (!grunts.say('grunt_effort', voice, o)) shot('grunt', o);
  };
  const begin = (q: Forced) => { if (q !== f) { f = q; was = 0; sent = undefined; prepare(m, WARM); void grunts.load(); } };
  const follow = (q: Forced) => {
    begin(q);
    const b = q.beats, t = q.t, from = was;
    if (t <= from) return;
    was = t;
    const at = (s: number) => from < s && t >= s;
    b.tugs.forEach((s, i) => { if (at(s)) play(TUG, i ? 0.8 : 1, i ? 1.08 : 1); });
    if (at(b.set)) play(SET);
    if (q.wear === 'bare') {
      if (at(b.heave)) play(REACH);
      if (at(b.gives - CLICK)) play(UNLOCK);
      return;
    }
    if (q.wear === 'loose' || b.gives <= b.heave) {
      if (at(b.gives - WINDUP)) play(WIND, 0.8);
      if (at(b.gives)) { play(LOOSE); grunt(0.9); }
      return;
    }
    if (at(b.heave)) { play(STRAIN); grunt(0.8); }
    if (at(b.gives - WINDUP)) play(WIND);
    if (at(b.gives)) { play(TEAR); grunt(1.05); }
  };
  return {
    request(def, o) {
      if (o.at || !REPLACED.has(def.name)) return false;
      const q = now();
      if (!known(q) || q.how !== 'on') return false;
      begin(q);
      sent = o.gender ?? sent;
      follow(q);
      return true;
    },
    update() {
      const q = now();
      if (known(q) && (q.how === 'on' || (q.how === 'in' && q === f))) follow(q);
    },
  };
}
