import type { Ctx } from '../../../core/types.ts';
import type { Ped } from '../../pedestrians/api.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { handsOf, heavyAsked } from '../keys-fight/hands.ts';
import { CALM, URGENT } from '../bugenter/pace.ts';
import type { Host, Melee } from '../melee/director.ts';
import { REACH, pick, wrap, yawOf, type Mark } from '../melee/rules.ts';

const NEAR = 5.5;
const QUICK = 0.5, PICKUP = 0.25;
const MOST = 2.2, MOST_CAB = 1.7, MOST_ACROSS = 1.5;
const TALL = 0.85;
const BESIDE = 2.4;

interface Climbing { readonly entering: boolean; readonly hurry: boolean; readonly phase?: string; readonly length: number; readonly side?: number }
interface Doors { readonly seq: Climbing | null; readonly car?: Vehicle | null; holds?(): boolean; update(dt: number, hurry: boolean): boolean }

export function hurryGain(s: Climbing, v: Vehicle | null | undefined) {
  const seat = v?.cabin?.seats[0]?.at;
  let most = MOST;
  if (seat && seat.y > TALL) most = MOST_CAB;
  else if (seat && Math.abs(seat.x) > 0.2 && (s.side ?? 0) * seat.x < 0) most = MOST_ACROSS;
  return Math.max(1, Math.min(most, s.length / QUICK));
}

function confronter(ctx: Ctx, host: Host): Ped | null {
  const S = ctx.services, P = host.player, me = P.position, street = S.pedestrians?.brawls;
  if (!street || S.activities?.active || S.police?.officers?.some((o) => Math.hypot(o.position.x - me.x, o.position.z - me.z) < REACH)) return null;
  const marks: (Mark & { ped: Ped })[] = [];
  for (const p of S.pedestrians.near(me.x, me.z, REACH)) if (street.canHit(p)) marks.push({ key: p, ped: p, x: p.position.x, y: p.position.y, z: p.position.z });
  if (!marks.length) return null;
  const seen = (t: Mark) => host.body.clearLine({ x: me.x, y: me.y + 1.2, z: me.z }, { x: t.x, y: t.y + 1.2, z: t.z });
  if (pick(me, P.yaw, marks, null, false, seen) || pick(me, P.cameraYaw, marks, null, false, seen)) return null;
  let best: Ped | null = null, far = BESIDE;
  for (const t of marks) {
    const a = street.actor(t.ped), dx = me.x - t.x, dz = me.z - t.z, d = Math.hypot(dx, dz);
    if (!a || (a.state !== 'idle' && a.state !== 'walk') || d >= far || Math.abs(t.y - me.y) > 1.2) continue;
    if (Math.abs(wrap(yawOf(dx, dz) - a.yaw)) > 1 || !seen(t)) continue;
    best = t.ped; far = d;
  }
  return best;
}

export function afterClimb(ctx: Ctx, host: Host, make: (host: Host) => Melee): Melee {
  const P = host.player, doors = (P as { doors?: Doors }).doors;
  if (!doors) return make(host);
  const out = () => (doors.seq && !doors.seq.entering ? doors.seq : null);
  const free = host.free;
  let steer: [number, number, number] | null = null;
  const M = make({ ...host, free: () => free() && !out(), wish: () => steer ?? host.wish() });
  const press = M.press.bind(M), update = M.update.bind(M), climb = doors.update.bind(doors);
  let now: Climbing | null = null, quick = false, gain = 1, t = 0, owed = false, heavy = false;

  const follow = () => {
    const s = out();
    if (s && s !== now) { now = s; quick = owed = heavy = false; t = 0; gain = doors.holds?.() || ((ctx.services?.police?.level ?? 0) > 0 && s.length < (CALM + URGENT) / 2) ? 1 : hurryGain(s, doors.car); }
    return s;
  };

  M.press = () => {
    if (!follow()) { press(); return; }
    if (ctx.input.pressed('attack')) owed = true;
    quick = true;
  };
  M.update = (dt, held) => {
    if (follow()) {
      if (heavyAsked(ctx.input)) heavy = quick = true;
      if (!quick && M.hostile.length && free()) {
        const at = P.position;
        quick = M.hostile.some((f) => Math.abs(f.position.y - at.y) < 2.5 && Math.hypot(f.position.x - at.x, f.position.z - at.z) < NEAR);
      }
    } else if (now && dt > 0) {
      const blow = owed && free();
      if (heavy && free()) handsOf(ctx.input).owed = true;
      now = null; quick = owed = heavy = false;
      if (blow) {
        press();
        const to = !M.hostile.length && !(host.wish()[2] > 0) ? confronter(ctx, host)?.position : null;
        if (to) {
          const dx = to.x - P.position.x, dz = to.z - P.position.z, d = Math.hypot(dx, dz) || 1;
          steer = [dx / d, dz / d, 1];
        }
      }
    }
    try { update(dt, held); } finally { steer = null; }
  };
  doors.update = (dt, hurry) => {
    const s = now && quick && gain > 1 && now === doors.seq ? now : null;
    if (!s || s.hurry || s.phase === 'settle') return climb(dt, hurry);
    t += dt;
    return climb(dt * (1 + (gain - 1) * Math.min(1, t / PICKUP)), hurry);
  };
  return M;
}
