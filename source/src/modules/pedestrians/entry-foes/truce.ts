import type { Fighter } from '../../player/api.ts';
import type { Crowd } from '../reactions/crowd.ts';
import { mindOf } from '../reactions/mind.ts';

export function holdBack(f: Fighter) {
  const o = f as Fighter & { wait?: number; incoming?: number; warning?: number; unsettle?: () => void };
  if (typeof o.wait !== 'number') return;
  if (f.state === 'windup') { if ((o.incoming ?? 0) > (o.warning ?? 0) * 0.6) o.unsettle?.(); return; }
  if (f.state !== 'circle') return;
  o.wait = Math.max(o.wait, 0.5);
  o.unsettle?.();
}

export function standDown(c: Crowd) {
  for (const a of [...c.acting]) {
    if (a.reaction !== 'intervene') continue;
    mindOf(a).cool = c.now + 40;
    c.end(a);
  }
}
