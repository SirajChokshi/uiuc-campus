import type { XZ } from '../../../../core/data.ts';
import { yawFromDir } from '../../../../core/geo.ts';
import type { Anim } from '../../../characters/api.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import type { Figure, Shift } from '../../packs/jobs/shift.ts';
import { spares } from '../../peaceful-people/rules.ts';
import { roster, safe } from './enrol.ts';
import type { Casting } from './patrol.ts';

type AnyShift = Shift<unknown>;
interface Victim { name?: string; at: XZ; how?: string; car?: number; state?: string }
interface Call { crowd?: XZ[]; extra?: { caller?: XZ | null; vehicle?: { cast?: { at: XZ; lead?: boolean }[] } } }
interface Crew { sim?: { victims?: Victim[] }; fires?: { vehicle?: Vehicle }[]; scene?: Call; call?: Call }

const inner = (sh: AnyShift) => sh as unknown as Crew;
export const isCrew = (sh: AnyShift) => Array.isArray(inner(sh).sim?.victims);

const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const there = (a: XZ | null | undefined, b: XZ) => !!a && gap(a, b) < 0.05;
const claimed = new WeakSet<Victim>();

const GAIT = new Set<string>(['walk', 'run', 'sprint']);
const STUNT = /^(jump|fall|roll|land_hard|stumble|wobble_|car_|drive)/;
const SETTLED = /^(catch_breath|cheer|clap|hands_on_hips)/;

export function crewCast(sh: AnyShift, f: Figure): Casting {
  const C = inner(sh), call = C.scene ?? C.call;
  if (call?.crowd?.some((q) => there(q, f.p))) return { role: 'extra' };
  const v = C.sim!.victims!.find((q) => !claimed.has(q) && q.state !== 'freed' && q.state !== 'fled' && there(q.at, f.p));
  if (v) { claimed.add(v); return victim(sh, f, v, v.car !== undefined ? C.fires?.[v.car]?.vehicle : undefined); }
  const x = call?.extra;
  if (there(x?.caller, f.p) || x?.vehicle?.cast?.some((c) => c.lead && there(c.at, f.p))) return { role: 'client' };
  return { role: 'extra' };
}

function victim(sh: AnyShift, f: Figure, v: Victim, car?: Vehicle): Casting {
  const ctx = sh.s.ctx, r = roster(ctx)!;
  let script: ((dt: number) => void) | undefined, mine: ((dt: number) => void) | undefined;
  let loose = false, ran = 0, out = 0, settled = false;
  let from: XZ = [f.p[0], f.p[1]], back: XZ | undefined, then: Anim = 'idle';

  const scripted = () => !!f.each;
  const freed = () => loose || (v.state !== undefined && v.state !== 'trapped');
  const grounded = () => !f.carried && f.lift <= 0.05 && f.ch.object.parent === sh.root;

  const step = (dt: number) => {
    if (back) {
      const d = gap(f.p, back), k = 1.8 * dt;
      if (!freed() && d > k + 0.1) {
        f.yaw = yawFromDir(back[0] - f.p[0], back[1] - f.p[1]);
        f.p = [f.p[0] + ((back[0] - f.p[0]) / d) * k, f.p[1] + ((back[1] - f.p[1]) / d) * k];
        f.place();
        return;
      }
      back = undefined;
      if (!freed()) { f.anim = then; f.ch.play(then); }
    }
    script!(dt);
    if (!scripted() || settled) return;
    const a = f.anim;
    if (!loose && (freed() || GAIT.has(a) || (STUNT.test(a) && !f.carried))) loose = true;
    if (!loose) return;
    if (a === 'run' || a === 'sprint') { ran += dt; return; }
    if (!grounded() || STUNT.test(a) || GAIT.has(a)) return;
    out += dt;
    if (SETTLED.test(a) || (a === 'idle' && (ran > 0.3 || out > 3))) settled = true;
  };
  const adopt = () => {
    if (!f.each || f.each === mine) return;
    script = f.each; f.each = mine = step;
  };

  return {
    role: 'client', name: v.name,
    open: (plain) => { adopt(); return scripted() ? grounded() && (!freed() || settled) : plain; },
    keeps: (plain) => (scripted() ? grounded() : plain),
    seize: () => { adopt(); if (!back) { from = [f.p[0], f.p[1]]; then = f.anim; } },
    resume: () => {
      if (!scripted()) { back = undefined; return false; }
      if (freed()) { back = undefined; return true; }
      if (gap(f.p, from) < 0.6) { if (back) { back = undefined; f.anim = then; f.ch.play(then); } return true; }
      back = from;
      f.anim = 'walk'; f.ch.play('walk', 1.8);
      return true;
    },
    bound: (p) => {
      if (!car) return;
      let last = -9;
      const off = ctx.events?.on?.('vehicle:crash', (e) => safe(() => {
        if ((e.vehicle !== car && e.other !== car) || e.force < 2 || freed() || grounded() || ctx.time - last < 2.5) return;
        last = ctx.time;
        if (f.carried) { sh.sound('horn_double', 0.6, car.position); return; }
        if (spares('jolt')) return;
        f.ch.impact?.({ x: e.x, y: f.ch.object.position.y, z: e.z }, 0.8);
        if (!f.act('stagger', 0.7)) f.act('startle');
      }));
      r.during(() => {
        adopt();
        if (p.alive && !p.released && !freed()) return true;
        off?.();
        return false;
      });
    },
  };
}
