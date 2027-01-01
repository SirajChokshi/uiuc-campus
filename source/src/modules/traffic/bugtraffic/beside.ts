import type { Agent, Body } from '../sim.ts';

function watched(a: Agent, now: number) {
  const m = a.mover;
  return !!m && !a.trip?.urgent && now - m.seen < 0.5 && m.off < 125 * 125 && (m.n > 0 || now - m.idle < 1);
}

export function tooLate(a: Agent, b: Body, now: number) {
  if (a.v < 1 || !watched(a, now) || (a.lane.src && a.lane.move!.turn !== 'straight')) return false;
  const rx = b.x - a.x, rz = b.z - a.z, lon = rx * a.dx + rz * a.dz, lat = rz * a.dx - rx * a.dz;
  const off = Math.abs(lat) - a.hw - b.hw;
  if (off < 0.1 || lon < -a.hl) return false;
  const closing = -(b.vz * a.dx - b.vx * a.dz) * Math.sign(lat);
  return closing > 0 && (lon - a.hl + 0.5) / a.v < Math.min(1, off / closing);
}

export function brakeRoom(a: Agent, gap: number, other: number, now: number) {
  const b = a.blocker, m = a.mover;
  if (!b || b.kind !== 'ped' || !m || a.v < 1 || gap > 1 || now - m.traced > 0.5 || !watched(a, now)) return gap;
  if (other < 1 || Math.min(m.wall, m.bar) - m.gone < 0.5) return gap;
  if (Math.abs((b.z - a.z) * a.dx - (b.x - a.x) * a.dz) < a.hw + b.hw + 0.2) return gap;
  a.want = Math.min(a.want, -8);
  return 1;
}
