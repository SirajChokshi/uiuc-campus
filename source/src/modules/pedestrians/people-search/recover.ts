import { brawling } from '../melee/brawls.ts';
import type { Crowd } from '../reactions/crowd.ts';
import { mindOf, type Act } from '../reactions/mind.ts';

const EVERY = 0.5;
const OVERRUN = 5;
const HELD = 3;
const STEPPING_IN = 20;

const KINDS = new Set(['bump', 'aside', 'confront', 'shove', 'startle', 'watch', 'avoid', 'point', 'gawk', 'gape', 'film', 'report', 'intervene']);
interface Seen { since: number; x: number; z: number; still: number }
const seen = new WeakMap<Act, Seen>();
const clocks = new WeakMap<Crowd, number>();

export function recover(c: Crowd, dt: number) {
  if (!c.acting.size) return;
  const left = (clocks.get(c) ?? 0) - dt;
  if (left > 0) { clocks.set(c, left); return; }
  clocks.set(c, EVERY);
  const now = c.now;
  for (const a of c.acting) {
    const act = a.mind?.act;
    if (!act || !a.alive || a.dist > 80 || !KINDS.has(act.kind) || brawling(a)) continue;
    const p = a.position;
    let s = seen.get(act);
    if (!s) seen.set(act, s = { since: now, x: p.x, z: p.z, still: 0 });
    if (act.t > act.len + OVERRUN || (act.kind === 'intervene' && now - s.since > STEPPING_IN)) {
      mindOf(a).cool = Math.max(a.mind!.cool, now + 20);
      c.end(a);
      continue;
    }
    if (!act.go || Math.hypot(p.x - s.x, p.z - s.z) > 0.6) { s.x = p.x; s.z = p.z; s.still = 0; continue; }
    if ((s.still += EVERY) < HELD) continue;
    s.still = 0;
    if (act.kind === 'intervene' || act.kind === 'shove') { mindOf(a).cool = Math.max(a.mind!.cool, now + 20); c.end(a); continue; }
    act.go = null; act.stuck = 2;
    a.velocity.x = a.velocity.z = a.speed = 0; a.anim = act.pose;
  }
}
