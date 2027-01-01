import { wanderOff } from '../../pedestrians/people-pop/onward.ts';
import type { Anim } from '../../characters/api.ts';
import type { Figure, Shift } from '../packs/jobs/shift.ts';

const LOUD = new Set<string>(['wave', 'cheer', 'cheer_pump', 'cheer_jump', 'clap', 'dance', 'cower', 'interact']);

type Guest = { f: Figure; state: string; leave(done: (f: Figure) => void): void };

export function letOut(sh: Shift<unknown>) {
  const g = (sh as unknown as { guest?: Guest | null }).guest;
  if (!g) return;
  if (g.state === 'walk') (g.f as { each?: unknown }).each = undefined;
  else if (g.state === 'sit' || g.state === 'in') g.leave((f) => sendOff(sh, f, 0));
}

export function sendOff(sh: Shift<unknown>, f: Figure, n: number) {
  if (f.carried || !sh.stage.figs.has(f)) return;
  if (!f.callOff()) return;
  const sites = sh.s.sites, r = sh.ride.position;
  f.watch(null);
  if (f.goal) { f.goal = undefined; f.play('idle'); }
  const wait = 0.6 + (n % 7) * 0.35;
  f.after(wait * 0.5, () => {
    if (f.anim === 'sit_ground' || f.anim === 'down' || LOUD.has(f.anim)) f.play('idle');
    if (n % 3 === 0) f.act((n % 2 ? 'shrug' : 'shake_head') as Anim);
  });
  f.after(wait + 2.5, () => wanderOff(f, sites, r, 1.3 + (n % 4) * 0.1, () => f.around(sh.ride), n));
}
