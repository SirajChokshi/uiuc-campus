import { layout } from '../layout.ts';
import { actionAllowed, allowedButtons, allowedContexts, allowedKeys, allowedUse, contextAllowed, mayFight } from '../peaceful-controls/index.ts';
import { SLICES } from './slices.ts';
import { CONTEXTS, EXTRA, GAME_ARROWS, IN_SETTINGS, OFFERS, ON_WHEEL, PAD, PAD_NAMES, type Act, type Context, type Does, type Use } from '../scheme.ts';

export const now = { live: false, pad: false, context: 'foot' as Context, offered: '' as Act | '', version: 0 };

export interface Reach { name: string; how: 'press' | 'hold' | 'wheel' | 'settings' }

export type Group = 'move' | 'steer' | 'pedals' | 'look' | 'updown';
export type Named = Act | Group;

export const GROUPS: Record<Group, Act[]> = { move: ['forward', 'left', 'back', 'right'], steer: ['left', 'right'], pedals: ['forward', 'back'], updown: ['forward', 'back'], look: [] };
export const isGroup = (n: string): n is Group => Object.hasOwn(GROUPS, n);
const STICK: Record<string, string> = { forward: 'LS ↑', back: 'LS ↓', left: 'LS ←', right: 'LS →', lookLeft: 'RS ←', lookRight: 'RS →' };

const SAME: Partial<Record<Act, Act>> = { vehicleFire: 'attack', attack: 'vehicleFire' };

const CLASSIC_ACTS: Act[] = ['forward', 'back', 'left', 'right', 'sprint', 'jump', 'interact', 'vehicle', 'attack', 'heal', 'horn', 'radio', 'camera', 'map', 'phone', 'unstick', 'walk', 'pause', 'lights', 'time', 'weather', 'lookLeft', 'lookRight', 'skateboard', 'slide'];
const KNOWN = new Map<string, Named>([...CLASSIC_ACTS, ...(Object.keys(EXTRA) as Act[]), ...(Object.keys(GROUPS) as Group[])].map((n) => [n.toLowerCase(), n]));

const ALIAS: Record<string, [Named, Context?]> = {
  garage: ['horn', 'foot'], boost: ['sprint', 'drive'], handbrake: ['jump', 'drive'], dodge: ['jump', 'fight'], block: ['jump', 'fight'],
  guard: ['jump', 'fight'], grab: ['sprint', 'skate'], ollie: ['jump', 'skate'], manual: ['walk', 'skate'],
};

export function parse(n: string, at?: string): { n: Named; at?: Context } | null {
  const low = n.toLowerCase(), alias = Object.hasOwn(ALIAS, low) ? ALIAS[low] : undefined;
  const named = KNOWN.get(low) ?? alias?.[0];
  if (!named) return null;
  const c = at?.toLowerCase() as Context | undefined;
  return { n: named, at: c && CONTEXTS.includes(c) ? c : alias?.[1] };
}

const sends = (use: Use | undefined, a: Act, c: Context): boolean => {
  if (!use) return false;
  const d: Does = use.does;
  if (d === a || d === SAME[a]) return true;
  if (d === 'tuner') return a === 'radio' || a === 'radioWheel' || (a === 'wheel' && c === 'drive');
  if (a === 'radio' && c !== 'drive') return sends(use, c === 'game' ? 'leave' : 'activities', c);
  if (d === 'more' && a === now.offered && !(a in OFFERS)) return true;
  if (d === 'more') return use.idle === a || (use.idle !== undefined && use.idle === SAME[a]) || (a in OFFERS && (a === 'unstick' || c !== 'fight'));
  return false;
};

export const meant = (a: Act, c: Context): Act => (a === 'radio' && c !== 'drive' ? (c === 'game' ? 'leave' : 'activities') : a);

const HELD: Does[] = ['leave', 'lookBack'];

function find(a: Act, c: Context, pad: boolean, offer?: Act | ''): Reach | null {
  if (!actionAllowed(a, c)) return null;
  const how = (use: Use): Reach['how'] => (use.does === 'wheel' || (use.does === 'tuner' && a !== 'radio') || (offer !== undefined && HELD.includes(use.does)) ? 'hold' : 'press');
  const fits = (use: Use, shared: boolean) => {
    if ((use.does === 'more') !== shared) return false;
    if (shared && offer !== undefined) {
      const m = meant(a, c);
      if (offer) return offer === m;
      if (m === 'unstick') return false;
    }
    return sends(use, a, c);
  };
  if (pad) {
    if (c === 'drive' && (a === 'forward' || a === 'back')) return { name: PAD_NAMES[a === 'forward' ? PAD.RT : PAD.LT], how: 'press' };
    if (STICK[a]) return { name: STICK[a], how: 'press' };
    for (const shared of [false, true]) for (const b of allowedButtons()) {
      const use = allowedUse(b, c);
      if (use && fits(use, shared)) return { name: PAD_NAMES[b.b], how: how(use) };
    }
    if (a === 'slide' && c === 'foot') return { name: PAD_NAMES[PAD.B], how: 'press' };
    return null;
  }
  if (a === 'wheel') for (const s of allowedKeys()) {
    const k = layout.keyOf(s.id);
    if (k && allowedUse(s, c)?.does === 'wheel') return { name: layout.name(k), how: 'hold' };
  }
  for (const shared of [false, true]) for (const s of allowedKeys()) {
    const use = allowedUse(s, c), k = layout.keyOf(s.id);
    if (offer !== undefined && c === 'game' && Object.hasOwn(GAME_ARROWS, k)) continue;
    if (use && k && fits(use, shared)) return { name: layout.name(k), how: how(use) };
  }
  return null;
}

const HOME: Partial<Record<Act, Context>> = { vehicleFire: 'drive', heavy: 'fight', lights: 'drive', leave: 'game', horn: 'drive' };

function search(a: Act, c: Context, pad: boolean): Reach | null {
  const here = find(a, c, pad);
  if (here) return here;
  if (IN_SETTINGS.includes(a)) { const p = find('pause', c, pad); return p && { name: p.name, how: 'settings' }; }
  const wheel = ON_WHEEL.includes(a) ? find('wheel', c, pad) : null;
  const elsewhere = () => { for (const o of allowedContexts()) { const r = o !== c && find(a, o, pad); if (r) return r; } return null; };
  if (wheel && !(a === 'horn' && c !== 'foot') && !(a === 'radio')) return { name: wheel.name, how: 'wheel' };
  if (a === 'horn' && c === 'foot') return wheel && { name: wheel.name, how: 'wheel' };
  return elsewhere() ?? (wheel && { name: wheel.name, how: 'wheel' });
}

export const wheeled = (a: Act, c: Context) => Object.hasOwn(SLICES[c] ?? {}, a);

function local(a: Act, c: Context, pad: boolean, offer: Act | ''): Reach | null {
  const here = find(a, c, pad, offer);
  if (here) return here;
  if (a === 'interact') for (const o of allowedContexts()) { const r = find(a, o, pad, ''); if (r) return r; }
  const wheel = wheeled(meant(a, c), c) ? find('wheel', c, pad) : null;
  return wheel && { name: wheel.name, how: 'wheel' };
}

function mindful(a: Act, c: Context, pad: boolean, offer: Act | ''): Reach | null {
  if (a === 'vehicleFire' && c !== 'drive') return local(a, 'drive', pad, '');
  const here = local(a, c, pad, offer);
  if (here) return here;
  if (IN_SETTINGS.includes(a)) return search(a, c, pad);
  const home = HOME[a];
  for (const o of home ? [home, ...allowedContexts()] : allowedContexts()) { const r = o !== c && find(a, o, pad, ''); if (r) return r; }
  for (const o of home ? [home, ...allowedContexts()] : allowedContexts()) { const r = o !== c && local(a, o, pad, ''); if (r) return r; }
  return null;
}

const memo = new Map<string, Reach | null>();
let seen = -1;
function remember(kind: string, a: Act, c: Context, pad: boolean, offer: Act | '' | undefined, make: () => Reach | null) {
  if (seen !== layout.version) { memo.clear(); seen = layout.version; }
  if (!contextAllowed(c)) return null;
  const k = `${mayFight() ? '' : 'p'}${kind}${pad ? 1 : 0}${c}:${a}:${offer ?? (now.offered === a ? '+' : '*')}`;
  let r = memo.get(k);
  if (r === undefined) { if (memo.size > 2000) memo.clear(); memo.set(k, (r = make())); }
  return r;
}

export function reach(a: Act, c: Context = now.context, pad = now.pad): Reach | null {
  return remember('r', a, c, pad, undefined, () => search(a, c, pad));
}

export const reachable = (a: Act, c: Context = now.context, pad = now.pad) =>
  !!remember('d', a, c, pad, undefined, () => find(a, c, pad) ?? (ON_WHEEL.includes(a) ? find('wheel', c, pad) : null));

const standing = (c: Context): Act | '' => (c === now.context ? now.offered : '');

export function reachNow(a: Act, c: Context = now.context, pad = now.pad, offered: Act | '' = standing(c)): Reach | null {
  return remember('n', a, c, pad, offered, () => mindful(a, c, pad, offered));
}

export function reachHere(a: Act, c: Context = now.context, pad = now.pad, offered: Act | '' = standing(c)): Reach | null {
  return remember('h', a, c, pad, offered, () => local(a, c, pad, offered));
}

export const stamp = () => `${mayFight() ? '' : 'p'}${now.context}|${now.offered}|${now.version}|${layout.version}`;

const join = (ks: string[]) => ks.join(ks.every((k) => k.length === 1) ? '' : ' ');

export function caps(n: Named, c: Context = now.context, pad = now.pad): string[] {
  if (isGroup(n)) {
    if (pad) return n === 'look' ? ['RS'] : n === 'pedals' && c === 'drive' ? ['RT', 'LT'] : n === 'updown' ? (c === 'drive' ? ['RT', 'LT'] : ['LS']) : ['LS'];
    if (n === 'look') return ['Mouse'];
    return GROUPS[n].map((a) => reach(a, c, false)?.name ?? '');
  }
  const r = reach(n, c, pad);
  return r ? [r.name] : [];
}

export function controlName(n: Named, c: Context = now.context, pad = now.pad): string {
  const k = caps(n, c, pad);
  return k.length < 2 ? k[0] ?? '' : n === 'move' ? join(k) : k.join('/');
}
