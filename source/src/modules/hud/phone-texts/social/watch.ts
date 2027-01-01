import type { GameEvents } from '../../../../core/types.ts';
import { resultAllowed } from '../../peaceful-texts/social.ts';
import type { Happening } from './scheduler.ts';

export const BIG_BUY = 250;
const NOT_A_BUY = /fine|bill|ticket|bail|repair|recover|tow\b|impound|fare|rent|fee\b|docked|lost|stolen|bribe|talent|respec|bet\b|wager|entry|buy-in|tuition|debt|loan|toll|deliver|ride\b|taxi|cab\b/i;

export function purchase(amount: number, reason: string): { tag?: string; name: string } | null {
  if (!(amount >= BIG_BUY) || !reason) return null;
  const car = /^(.+) purchase$/i.exec(reason);
  if (car) return { tag: 'car', name: car[1] };
  if (/^(cabby gold badge|cushioned seats)$/i.test(reason)) return { tag: 'gear', name: reason };
  if (NOT_A_BUY.test(reason)) return null;
  if (/engine|tune|nitro|tires|brakes|frame|underglow|drift smoke|dash cam|respray|paint|turbo|spoiler/i.test(reason)) return { tag: 'tune', name: reason.replace(/ \d+$/, '') };
  if (/roadside club|full cover|insurance/i.test(reason)) return null;
  if (/pack|liner|notes|cards|kit|gear|upgrade/i.test(reason)) return { tag: 'gear', name: reason };
  return { name: reason };
}

export function goldTag(kind: string): string | undefined {
  if (/race|racing|rally|drift|kart|grand_prix|circuit|time_trial|stoplight/i.test(kind) && !/bike|foot|sprint|run/i.test(kind)) return 'race';
  if (/ball|hoops|disc|field_goal|kick|volley|soccer|golf|tennis|frisbee|sprint|dash|bowl|sport|skate|bike|run|sparring/i.test(kind)) return 'sport';
  if (/deliver|taxi|job|shift|courier|cab|errand|parcel|ride|medic|fire|repair|tow/i.test(kind)) return 'work';
  return undefined;
}

export const FOUND_STEPS = [10, 25, 50, 100];
export const lateNight = (h: number) => h >= 1 && h < 4.5;

export interface World {
  on<K extends keyof GameEvents>(name: K, fn: (e: GameEvents[K]) => void): unknown;
  hour(): number;
  weather(): string;
  out(): boolean;
  busy(): boolean;
  money(v: number): string;
}

export function watch(w: World, note: (e: Happening) => unknown): (dt: number) => void {
  const on = <K extends keyof GameEvents>(k: K, f: (e: GameEvents[K]) => void) => w.on(k, (e) => { if (e) f(e); });
  let slept = -1e9, clock = 0, late = 0, toldTonight = false, wet = '', wetFor = 0;

  on('activity:levelup', (e) => { if (e.level > 1) note({ on: 'level', n: e.level, vars: { level: String(e.level), title: e.title ?? '' } }); });
  on('police:busted', (e) => note({ on: 'busted', n: e.fine || 0, tag: e.fine > 0 ? undefined : 'warning', vars: e.fine > 0 ? { pay: w.money(e.fine) } : {} }));
  on('home:sleep', () => { slept = clock; });
  on('police:escaped', (e) => { if (clock - slept > 5) note({ on: 'escaped', n: e.level || 1, vars: { n: String(e.level || 1) } }); });
  on('activity:result', (e) => {
    const a = e.activity;
    if (e.medal === 'gold' && a && a.kind !== 'intro' && resultAllowed(a)) note({ on: 'gold', tag: goldTag(a.kind ?? ''), vars: { name: a.name ?? '' } });
  });
  on('activity:end', (e) => {
    if (!e.success && e.cause === 'failed' && e.activity && e.activity.kind !== 'intro' && resultAllowed(e.activity)) note({ on: 'lost', vars: { name: e.activity.name ?? '' } });
  });
  on('phone:photo', () => note({ on: 'photo' }));
  on('activity:discovered', (e) => {
    const vars = { n: String(e.found), name: e.name ?? '' };
    if (e.total > 0 && e.found >= e.total) note({ on: 'found', n: e.found, tag: 'all', vars });
    else if (FOUND_STEPS.some((s) => e.found >= s && e.found < s + 4)) note({ on: 'found', n: e.found, vars });
  });
  on('activity:collected', (e) => { if (e.found >= 10 && e.found % 10 < 2) note({ on: 'keepsake', n: e.found, vars: { n: String(e.found) } }); });
  on('money:change', (e) => {
    if (!(e.delta < 0) || w.busy()) return;
    const p = purchase(-e.delta, e.reason ?? '');
    if (p) note({ on: 'bought', n: -e.delta, tag: p.tag, vars: { pay: w.money(-e.delta), name: p.name } });
  });
  on('player:respawn', () => note({ on: 'wiped' }));
  on('squirrel:fed', () => note({ on: 'squirrel' }));
  on('skate:combo', (e) => { if (e.points >= 2500 && !w.busy()) note({ on: 'skate', n: e.points }); });

  return (dt) => {
    clock += dt;
    const now = w.weather(), sky = now === 'storm' || now === 'rain' ? now : '';
    if (sky !== wet) { wet = sky; wetFor = 0; }
    if (sky && wetFor < 20 && (wetFor += dt) >= 20) note({ on: 'storm', tag: sky, still: () => w.weather() === sky || (sky === 'storm' && w.weather() === 'rain') });

    if (!lateNight(w.hour())) { late = 0; toldTonight = false; return; }
    if (toldTonight || !w.out() || w.busy()) return;
    if ((late += dt) >= 30) { toldTonight = true; note({ on: 'night', still: () => lateNight(w.hour()) }); }
  };
}
