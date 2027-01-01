import type { V3 } from '../../../core/physics.ts';
import type { BrawlClipInfo, BrawlMove } from '../../characters/melee/api.ts';
import type { Arena } from '../brawl/api.ts';
import { room, type Ground } from '../melee/footing.ts';
import type { MeleeBody } from '../melee/api.ts';
import { clamp } from '../melee/rules.ts';
import { drawnOf } from './takes.ts';

const spins = new WeakMap<BrawlMove, number>();
export const spinLands = (m: BrawlMove | null | undefined) => (m ? spins.get(m) : undefined);

export function paceSpin(m: BrawlMove) {
  const d = drawnOf(m), s = d?.ground === d?.take ? d?.take.timing : undefined;
  if (m.take !== 'ko_spin' || !s || !(s.impact > 0) || s.impact >= s.seconds) return;
  m.impact = clamp(s.impact, 0.4, 0.7);
  m.seconds = clamp(s.seconds - s.impact + m.impact, 0.7, 1.5);
  spins.set(m, m.impact);
}

const APART = 0.7;

function before(p: V3, o: V3, dx: number, dz: number, len: number) {
  const ox = o.x - p.x, oz = o.z - p.z, d = Math.hypot(ox, oz);
  if (d < 0.05 || Math.abs(o.y - p.y) > 1.5) return len;
  const ahead = ox * dx + oz * dz;
  if (ahead <= 0) return len;
  const side = d * d - ahead * ahead;
  return side >= APART * APART ? len : Math.min(len, Math.max(0, ahead - Math.sqrt(APART * APART - side)));
}

export function riseWay(k: BrawlClipInfo | undefined, b: MeleeBody, self: { ped?: { id: number } }, ring: Pick<Arena, 'me' | 'world'> & { others(): readonly { position: V3 }[] }, G: Ground | undefined) {
  const w = k?.way;
  if (!k?.travel || !w) return null;
  const c = Math.cos(b.yaw), s = Math.sin(b.yaw), dx = w[0] * c + w[1] * s, dz = w[1] * c - w[0] * s, p = b.position;
  let far = k.travel;
  if (G) while (far > 0.01 && room(G, p, dx, dz, far + 0.3, 0.45, b) < far + 0.29) far -= 0.05;
  far = before(p, ring.me, dx, dz, far);
  for (const o of ring.others()) if (o.position !== p) far = before(p, o.position, dx, dz, far);
  for (const o of ring.world?.services?.pedestrians?.near(p.x, p.z, APART + far) ?? []) if (o.id !== self.ped?.id) far = before(p, o.position, dx, dz, far);
  return far > 0.01 ? { dx, dz, far } : null;
}

export function lieFor(len: number, fall: BrawlClipInfo | undefined, up: BrawlClipInfo | undefined, usual: number) {
  const more = Math.min(up?.timing?.stand ?? 0, 1.6) - usual, settled = fall?.timing?.seconds;
  return more > 0 && settled ? Math.max(Math.min(len, settled + 0.25), len - more * 0.75) : len;
}
