import type { V3 } from '../../../core/physics.ts';
import type { BrawlClipInfo } from '../../characters/api.ts';
import type { MeleeBody } from '../melee/api.ts';
import { room, type Ground } from '../melee/footing.ts';
import { clamp, type Way } from '../melee/rules.ts';

const LIES: Record<Way, number> = { back: 1.3, forward: 0.9, left: 0.8, right: 0.8 };
const ASIDE = [0.6, -0.6, 1.2, -1.2, 1.7, -1.7];
const GIVE = 0.5;

export interface Landing { fx: number; fz: number; way: Way; far: number }

function open(G: Ground, p: V3, dx: number, dz: number, len: number, b: MeleeBody) {
  let lo = room(G, p, dx, dz, len, 0.45, b);
  if (lo >= len - 0.01) return len;
  let hi = Math.min(len, lo + len / Math.ceil(len / 0.4));
  for (let i = 0; i < 3; i++) { const mid = (lo + hi) / 2; if (room(G, p, dx, dz, mid, 0.45, b) >= mid - 0.001) lo = mid; else hi = mid; }
  return lo;
}

export function landing(G: Ground, b: MeleeBody, way: Way, fx: number, fz: number, push: number, scale: number, info: (w: Way) => BrawlClipInfo | undefined, aside: (x: number, z: number) => Way): Landing | null {
  const want = clamp(push * 1.2, 0.5, 1.1);
  const travel = (w: Way) => { const t = info(w)?.travel; return t ? clamp(t, want * 0.7, want * 1.4) : 0; };
  const go = travel(way);
  if (!go) return null;
  const p = b.position, lies = (w: Way) => LIES[w] * scale;
  const here = open(G, p, fx, fz, go + lies(way), b);
  if (here >= go + lies(way) - 0.01) return null;
  if (here - lies(way) >= go * GIVE) return { fx, fz, way, far: here - lies(way) };
  let best: Landing = { fx, fz, way, far: Math.max(0, here - lies(way)) }, most = here - lies(way);
  for (const a of ASIDE) {
    const c = Math.cos(a), s = Math.sin(a), x = fx * c - fz * s, z = fx * s + fz * c, w = aside(x, z), t = travel(w) || go;
    const left = open(G, p, x, z, t + lies(w), b) - lies(w);
    if (left >= t - 0.01) return { fx: x, fz: z, way: w, far: t };
    if (left > most + 0.3) { most = left; best = { fx: x, fz: z, way: w, far: Math.max(0, left) }; }
  }
  return best;
}
