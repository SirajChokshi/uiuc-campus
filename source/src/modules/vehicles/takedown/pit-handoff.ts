import type { Vehicle } from '../api.ts';
import { bodyOf, gapBetween, live, type Body, type Bout } from './core.ts';
import { drive, fit, rig } from './pit-body.ts';
import { carried } from './hard-play-tdfleet/mismatch.ts';

export const CUSHION = 8;

const crewed = (b: Bout, v: Vehicle) => !!b.ctx.services.traffic?.driver?.(v);

function free(v: Vehicle, vx: number, vz: number) {
  const turn = rig(v).yawRate ?? 0;
  v.setKinematic(false);
  v.control(0, 0, 0);
  const rb = live(v);
  if (!rb) return null;
  drive(v, rb, vx, vz, Math.max(-2, Math.min(2, turn)));
  return rb;
}

export function take(b: Bout) {
  const v = b.target, { vx, vz } = b.me;
  if (v.driver === 'player') return;
  const railed = !live(v);
  if (!b.seized && !b.opts.onSeize && !b.opts.onResume && crewed(b, v)) {
    b.seized = true; b.mem.pitLent = true;
    v.driver = 'ai';
    free(v, vx, vz);
    return;
  }
  b.seize();
  const rb = live(v);
  if (railed && rb) drive(v, rb, vx, vz);
}

export function drop(b: Bout) {
  if (!b.mem.pitLent) return;
  b.mem.pitLent = false;
  const v = b.target, rb = live(v), l = rb?.linvel(), w = rb?.angvel();
  const keep = l && w ? [l.x, l.z, w.y, l.y] : null;
  b.ctx.services.traffic?.release(v);
  if (v.driver === 'player') return;
  v.driver = 'ai'; v.setKinematic(false);
  const now = live(v);
  if (now && keep) drive(v, now, keep[0], keep[1], keep[2], keep[3]);
}

export function giveBack(b: Bout) {
  if (!b.mem.pitLent) return;
  b.mem.pitLent = false;
  const v = b.target;
  if (v.driver !== 'ai' || !crewed(b, v)) return;
  v.control(0, 0, 0);
  v.setKinematic(true);
}

const yields = (b: Bout, v: Vehicle) => !!v.kinematic && v.driver === 'ai' && !v.giveWay && crewed(b, v);

const ahead = {} as Body;

export function meets(a: Body, t: Body, gap: number, closing: number, slack = 0.35) {
  if (gap <= slack) return true;
  if (closing <= 0) return false;
  const k = Math.min(0.4, Math.max(0, gap) / closing + 0.02);
  Object.assign(ahead, a);
  ahead.x += (a.vx - t.vx) * k; ahead.z += (a.vz - t.vz) * k;
  ahead.hw += 0.1; ahead.hl += 0.1;
  return gapBetween(ahead, t).gap <= 0;
}

interface Soft { at: number; speed: number }

export function cushion(b: Bout, a: Body, dt: number) {
  const t = b.me;
  if (a.v.driver !== 'player' && t.v.driver !== 'player') return;
  const reach = a.hl + t.hl + 6;
  if (Math.abs(a.x - t.x) > reach || Math.abs(a.z - t.z) > reach || Math.abs(a.v.position.y - t.v.position.y) > 2.5) return;
  const g = gapBetween(a, t), closing = (a.vx - t.vx) * g.nx + (a.vz - t.vz) * g.nz;
  if (closing < 1.5 || g.gap > closing * (dt + 0.1) + 0.5 || !fit(a.v) || !fit(t.v) || !meets(a, t, g.gap, closing)) return;
  for (const o of [t, a]) if (yields(b, o.v) && free(o.v, o.vx, o.vz)) o.v.control(0, 0, 0.15);
  if (closing <= CUSHION) return;
  const A = live(a.v), B = live(t.v);
  if (!A && !B) return;
  const soft: Map<Vehicle, Soft> = (b.mem.pitSoft ??= new Map());
  const was = soft.get(a.v);
  soft.set(a.v, { at: b.t, speed: was && b.t - was.at < 0.5 ? Math.max(was.speed, closing) : closing });
  const excess = closing - CUSHION;
  const fore = g.nx * t.fx + g.nz * t.fz, room = Math.max(0, (fore > 0.5 ? 32 : 14) - (t.vx * g.nx + t.vz * g.nz));
  const give = !B ? 0 : !A ? excess : carried(a.v, t.v, excess, room, 0.7) ?? Math.min(room, excess * 0.7), cut = excess - give;
  if (B && give) drive(t.v, B, t.vx + g.nx * give, t.vz + g.nz * give);
  if (A && cut) drive(a.v, A, a.vx - g.nx * cut, a.vz - g.nz * cut);
  bodyOf(t.v, t); bodyOf(a.v, a);
}

export function struckAt(b: Bout, by: Vehicle, speed: number) {
  const s = (b.mem.pitSoft as Map<Vehicle, Soft> | undefined)?.get(by);
  return s && b.t - s.at < 0.5 ? Math.max(speed, s.speed) : speed;
}
