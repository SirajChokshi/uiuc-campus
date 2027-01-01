import { sample, wrap, yawOf } from '../path.ts';
import type { Agent, Body } from '../sim.ts';
import type { Mood } from './mood.ts';

const FIRM = 3;

export function temper(ac: number, v: number, gap: number, lead: number, stand: number, brake: number) {
  if (ac >= -FIRM || gap === Infinity || v < 3) return ac;
  const room = gap - Math.max(0.4, stand * 0.6);
  if (room < 1.5) return ac;
  const theirs = lead > 0.5 ? (lead * lead) / (2 * Math.max(brake + 1, 2.5)) : 0;
  const need = (v * v) / (2 * (room + theirs));
  if (lead > 0.5 && v - lead < 1 && room > v * 0.5) return Math.max(ac, -FIRM);
  if (need > 4.5) return ac;
  return Math.max(ac, -Math.max(FIRM, need * 1.25 + 0.3));
}

function touches(a: Agent, b: Body, ahead: number) {
  for (const k of [-0.8, 0, 0.8]) {
    const px = a.x + a.dx * (a.hl + ahead) - a.dz * a.hw * k - b.x, pz = a.z + a.dz * (a.hl + ahead) + a.dx * a.hw * k - b.z;
    if (Math.abs(px * b.dx + pz * b.dz) < b.hl + 0.3 && Math.abs(pz * b.dx - px * b.dz) < b.hw + 0.3) return true;
  }
  return false;
}

export function maySkid(a: Agent, gap: number, lead: number, ds: number) {
  const b = a.blocker;
  return !!b && !!b.ai && b.kind === 'vehicle' && a.v - lead > 1.5 && a.scanGap < gap + 0.6 && !touches(a, b, ds + 0.2);
}

const P = sample();
export function settle(a: Agent, m: Mood, head: { x: number; z: number }) {
  const wb = Math.max(0.7, a.hl * 0.75);
  a.lane.path.at(0, P);
  const tailX = P.x + P.dx * (a.s - wb), tailZ = P.z + P.dz * (a.s - wb);
  if (a.s - wb >= 0) a.lane.path.at(a.s - wb, P); else { P.x = tailX; P.z = tailZ; }
  const turn = wrap(a.yawBody - m.steer - yawOf(head.x - P.x, head.z - P.z));
  m.trim = Math.abs(turn) < 0.3 ? turn : 0;
}

export function unwind(m: Mood, ds: number) {
  m.trim *= Math.exp(-ds / 6);
  if (Math.abs(m.trim) < 0.002) m.trim = 0;
  return m.trim;
}
