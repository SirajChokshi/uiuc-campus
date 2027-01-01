import { Hooks } from '../../../core/hillclimb/walkin-hooks.ts';
import { passingOf, type Passage } from '../../../core/hillclimb/walkin-folk-reach.ts';
import { drawEarly, keepGuidance } from '../../activities/hillclimb/walkin-folk-counters.ts';
import { steadyStreet } from '../../activities/hillclimb/walkin-folk-street.ts';
import { DoorVoice } from '../../audio/hillclimb/walkin-folk-door.ts';
import { quietEchoes, steadyPlace } from '../../hud/hillclimb/walkin-folk-steady.ts';
import { clearDoorway } from '../../pedestrians/hillclimb/walkin-folk-doors.ts';
import { Escort } from '../../pedestrians/hillclimb/walkin-folk-follow.ts';
import { pursueThrough } from '../../police/hillclimb/walkin-folk-pursuit.ts';
import type { Doorway, Part, WalkIn } from './walkin-api.ts';
import { keeperOf } from './walkin-folk.ts';
import { saveClear } from './walkin-folk-save.ts';

const passageOf = (d: Doorway): Passage => ({ building: d.spec.b.id, hero: d.spec.id, level: d.exit.inside.level, at: d.at, nx: d.nx, nz: d.nz, width: d.width, out: d.out, in: d.in, door: d.door.at });

function safely<T>(f: () => T): T | undefined { try { return f(); } catch (e) { console.warn('[walkin]', e); return undefined; } }

export default function (w: WalkIn): Part {
  const ctx = w.ctx, K = keeperOf(w), P = passingOf(ctx);
  const seen = new WeakMap<Doorway, Passage>();
  const of = (d: Doorway) => { let p = seen.get(d); if (!p) seen.set(d, (p = passageOf(d))); p.out = d.out; p.in = d.in; return p; };
  const voice = new DoorVoice(ctx), escort = new Escort(ctx);
  let busy: Passage[] = [], look = 0, wired = false;
  const ticks: ((dt: number) => void)[] = [() => voice.tick(), (dt) => escort.tick(dt)];
  const hooks = new Hooks();
  let doors: ReturnType<typeof clearDoorway> | undefined, chase: ReturnType<typeof pursueThrough> | undefined, awake = false;

  const wire = () => {
    if (awake) return;
    awake = true;
    safely(() => drawEarly(ctx, () => (K.all.size ? K.signs() : []), hooks));
    safely(() => steadyStreet(ctx, hooks));
    safely(() => steadyPlace(ctx, hooks));
    doors = safely(() => clearDoorway(ctx, () => busy, hooks));
    if (wired) return;
    wired = true;
    safely(() => keepGuidance(ctx, () => !!P.crossing));
    safely(() => quietEchoes(ctx));
    safely(() => saveClear(ctx, () => P.open ?? P.last, (p) => w.owner.hero?.footing(p.x, p.y, p.z) !== undefined));
    chase = safely(() => pursueThrough(ctx));
    ticks.push((dt) => doors?.tick(dt));
    if (chase) ticks.push((dt) => chase!.tick(dt));
  };
  ctx.events.on('player:teleport', () => { if (!P.crossing) { escort.reset(); P.last = null; } });

  const done = (c: { inside: boolean }, d: Passage) => {
    K.crossed();
    P.last = d; P.when = ctx.time; P.crossing = null; look = 0;
    safely(() => voice.crossed());
    safely(() => escort.crossed(d, c.inside));
  };

  return {
    opened(c) {
      wire();
      const d = (P.open = of(c.door));
      look = 0;
      K.sync();
      safely(() => voice.opened(d, c.door.building, c.door.door));
    },
    crossing(c) { wire(); P.crossing = of(c.door); K.before(c); },
    crossed(c) { done(c, of(c.door)); K.sync(); },
    update() { K.sync(); },
    closed(c) {
      if (P.crossing) done(c, of(c.door));
      P.open = null; look = 0;
      K.sync();
      safely(() => voice.closed());
    },
    rest() { K.rest(); escort.reset(); chase?.rest(); P.last = null; busy = []; voice.closed(); hooks.off(); doors = null; awake = false; },
    tick(dt) {
      if (!awake) wire();
      K.tick(dt);
      if ((look -= dt) <= 0) {
        look = 0.5;
        const h = w.owner.hero;
        busy = P.open ? [P.open] : [];
        if (h) for (const x of h.spec.exits) { const d = x !== w.now?.door.exit && w.doorway(h, x); if (d) busy.push(of(d)); }
      }
      for (const t of ticks) safely(() => t(dt));
    },
  };
}
