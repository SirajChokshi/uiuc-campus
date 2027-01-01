import type { Rough } from '../../../core/peaceful.ts';
import { friendlyNow } from './friendly.ts';
import { guard, quietNow } from './guard.ts';
import { maySay } from './lines.ts';
import { may } from './sounds.ts';
import { borrowAlarm } from '../../../core/peaceful-theft/borrow.ts';

const FAMILIES: [RegExp, Rough][] = [
  [/^(melee|fight\w*|brawl\w*|combat|fray|spar\w*|attack\w*|takedown|grapple|clinch|shove\w*)$/, 'fight'],
  [/^(police|pursuit|chase\w*|wanted|arrest\w*|crime\w*|cops?|bust\w*|evade\w*)$/, 'police'],
  [/^(theft\w*|thief|carjack\w*|jack|jacking|breakin|shoplift\w*|heist\w*|robbery)$/, 'theft'],
  [/^(harm|hurt|damage|pain|death)$/, 'harm'],
];
const WHAT: [RegExp, Rough][] = [
  [/(^|[-:_])(attack\w*|punch\w*|fight\w*|brawl\w*|shove\w*|tackle\w*|knockdown|knocked|ko|melee|swing|strike|takedown|grapple|taunt\w*)($|[-:_])/, 'fight'],
  [/(^|[-:_])(hit|struck|damaged|hurt|injured|died|dead|death|killed|runover|run-over|panic\w*|flee\w*|cower\w*|scream\w*)($|[-:_])/, 'harm'],
  [/(^|[-:_])(siren|busted|arrest\w*|wanted|chase\w*|pursuit|offence|offense|verdict|crime\w*)($|[-:_])/, 'police'],
  [/(^|[-:_])(carjack\w*|breakin|break-in|stolen|steal\w*|theft|hotwire\w*|shoplift\w*)($|[-:_])/, 'theft'],
];
const HARMLESS = /^(vehicle|propphys|propfx|skate|sport\w*|ball\w*|game|activity|transit|audio|env|home|phone|hud|traffic|music|drum\w*|fire|firefight\w*|medic|rescue|lifeguard|parade|race|racing|cabby|taxi|gig|gigs|dispatch|job|jobs|pastimes?|quadlife|errand\w*|golf|soccer|tennis|volley\w*|bowling|disc|frisbee|tag|rover|bike|scooter|bus|train|squirrel|tailgate|shop|interior|story|mission|missions|show)$/;
const ROUGH_REACTIONS = /^(confront|shove|fight|intervene|report|cower|panic|help)$/;

interface Told { kind?: string; text?: string; name?: string; reaction?: string; stolen?: boolean; vehicle?: { kind?: string } }

const rescue = (e: Told) => /^(ambulance|firetruck|fire)$/.test(e.vehicle?.kind ?? '');

export function roughEvent(name: string, e?: Told | null): Rough | null {
  if (name === 'vehicle:siren') return (e && rescue(e)) || (friendlyNow() === 'rescue' && e?.vehicle?.kind !== 'police') ? null : 'police';
  if (name === 'ped:react') {
    if (friendlyNow() === 'rescue' && /^(help|panic)$/.test(e?.reaction ?? '')) return null;
    return ROUGH_REACTIONS.test(e?.reaction ?? '') ? 'fight' : null;
  }
  if (name === 'ped:say' || name === 'characters:speak') return null;
  const i = name.indexOf(':'), fam = i < 0 ? name : name.slice(0, i), what = i < 0 ? '' : name.slice(i + 1);
  for (const [re, r] of FAMILIES) if (re.test(fam)) return r;
  if (HARMLESS.test(fam) && !/^(fight|brawl|carjack|pursuit|busted|arrest|theft|stolen|steal|breakin|break-in|hotwire|heist)/.test(what)) return null;
  for (const [re, r] of WHAT) {
    if (!re.test(what)) continue;
    return r;
  }
  return null;
}

export function mayAnswer(name: string, e?: unknown) {
  const t = (e ?? {}) as Told;
  if (borrowAlarm(name) && name !== 'vehicle:carjack' && !/^(?:activity|fire|mission)/.test(name)) return may('theft', name);
  if (name === 'ped:say' || name === 'characters:speak') return maySay(t.text ?? '', t.kind, t.name);
  return may(roughEvent(name, t), name);
}

export function hearing<T extends { on(name: never, fn: never): unknown }>(events: T): T {
  if (!quietNow()) return events;
  return new Proxy(events, {
    get(o, k) {
      const v = Reflect.get(o, k, o);
      if (k === 'on') return (name: string, fn: (e: unknown) => void) => o.on(name as never, ((e: unknown) => { if (mayAnswer(name, e)) fn(e); }) as never);
      return typeof v === 'function' ? v.bind(o) : v;
    },
  });
}

const guarded = new WeakSet<object>();
export function guardSpeech(events: object | undefined) {
  if (!events || guarded.has(events) || !quietNow()) return;
  guarded.add(events);
  guard(events, 'emit', (f) => function (name: string, e: Told) {
    if ((name === 'ped:say' || name === 'characters:speak') && e && !maySay(e.text ?? '', e.kind, e.name)) return;
    return f.call(this, name, e);
  });
}

const CUES: Record<string, Rough> = { strike: 'fight', block: 'fight', dodge: 'fight', escape: 'police', alert: 'police' };
export const mayCue = (cue: string) => friendlyNow() !== null || may(Object.hasOwn(CUES, cue) ? CUES[cue] : null, `cue:${cue}`);
export const cueSound = (cue: string) => (cue === 'alert' && friendlyNow() ? 'notify' : undefined);
