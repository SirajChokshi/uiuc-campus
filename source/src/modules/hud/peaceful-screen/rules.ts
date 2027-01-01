import { allows, peaceful, type Rough } from '../../../core/peaceful.ts';
import { roughIn } from '../../../core/peaceful-keys/words.ts';
import { borrowWords } from '../peaceful-hud/borrow.ts';
import { CONTEXTS, useIn, type Context, type Slot, type Use } from '../../../core/keys/scheme.ts';

export interface Marked { rough?: Rough | boolean; fight?: boolean; theft?: boolean | (() => boolean); play?: boolean }

const ROUGH_IDS: Record<string, Rough> = {
  fight: 'fight', fighting: 'fight', heavy: 'fight', guard: 'fight', punch: 'fight', jab: 'fight', dodge: 'fight', block: 'fight', counter: 'fight',
  shove: 'fight', clinch: 'fight', grapple: 'fight', throw: 'fight', kick: 'fight', melee: 'fight', brawl: 'fight', parry: 'fight', finisher: 'fight',
  steal: 'theft', theft: 'theft', carjack: 'theft', hijack: 'theft', breakIn: 'theft', hotwire: 'theft', lockpick: 'theft', pickpocket: 'theft',
  chase: 'police', surrender: 'police', evade: 'police', bribe: 'police', takedown: 'police', arrest: 'police', wanted: 'police',
  ram: 'harm',
};

const MISSED: readonly (readonly [Rough, RegExp])[] = [
  ['fight', /\b(?:counter|guard|block|combos?|foes?|opponents?|haymaker|clinch|parry|riposte|takedowns?|scuffle|wrestl\w*|fists?|finisher|dodg\w*|back away|sparring|mashing)\b/i],
  ['theft', /\b(?:burgl\w*|smash|jimmy|snatch|(?:pull|drag|yank|throw) (?:the )?(?:driver|rider))\b/i],
  ['police', /\b(?:chases?|wanted|evade|evasion|cops|police|escape|crimes?)\b/i],
];
const FRIENDLY = /counter ?clockwise|counter ?clock|fire ?fight\w*|fighting (?:the )?fires?|escape room|kick ?flip|grab in the air|chase camera|combo multiplier|trick combos?|confetti cannon/gi;

export function roughWord(text: string | undefined): Rough | null {
  if (!text) return null;
  const t = text.replace(FRIENDLY, ' ');
  const k = roughIn(t);
  if (k) return k;
  for (const [r, re] of MISSED) if (re.test(t)) return r;
  return null;
}

export function sayable(text: string | undefined, m?: Marked): boolean {
  if (!peaceful()) return true;
  const theft = typeof m?.theft === 'function' ? m.theft() : m?.theft;
  if (theft === true && !allows('theft')) return false;
  if (m?.fight === true && !allows('fight')) return false;
  if (m?.rough) return allows(m.rough === true ? 'fight' : m.rough);
  const k = roughWord(text);
  if (!k || allows(k)) return true;
  if (k === 'theft' && (theft === false || m?.play)) return theft === false || !/\b(?:steal|theft|carjack|hijack|hot ?wir\w*)/i.test(text ?? '');
  return !!m?.play && /\b(?:knock\w* down|dodg\w*|block|combos?|opponents?|counter)\b/i.test(text ?? '') && !/\b(?:punch\w*|fight\w*|attack\w*)\b/i.test(text ?? '');
}

export const roughId = (id: string): Rough | null => (Object.hasOwn(ROUGH_IDS, id) ? ROUGH_IDS[id] : null);
export const idAllowed = (id: string) => { const k = roughId(id); return !k || allows(k); };

export const sectionAllowed = (id: string, title = '') => idAllowed(id.toLowerCase()) && sayable(title);

export interface Friendly { games: boolean; hose: boolean; cannon: boolean; own: boolean }
const ALL: Friendly = { games: true, hose: true, cannon: true, own: false };
let friendly = ALL;

interface Mission { id: string; kind?: string; name?: string; description?: string }
export function learnFriendly(S: { activities?: unknown; vehicles?: unknown }) {
  if (!peaceful()) return;
  const A = S.activities as { list?: readonly Mission[]; allowed?(m: Mission | string): boolean } | undefined;
  const V = S.vehicles as { own?: unknown } | undefined;
  const has = (re: RegExp) => {
    if (!A) return false;
    if (typeof A.allowed !== 'function' || !A.list?.length) return true;
    const found = A.list.filter((m) => re.test(`${m.id} ${m.name ?? ''}`));
    try { return !found.length || found.some((m) => A.allowed!(m)); } catch { return true; }
  };
  friendly = { games: has(/pastimes|minigame/), hose: has(/jobs-fire|fire crew/), cannon: has(/parade|confetti/), own: !!V?.own };
}

const or = (xs: (string | false)[]) => { const s = xs.filter(Boolean).join(', '); return s.charAt(0).toUpperCase() + s.slice(1); };
const withNote = (label: string, note: string) => (note ? `${label} (${note})` : label);

export function footAction(): string {
  const { games, hose } = friendly;
  return games || hose ? withNote('Activity action', or([games && 'minigames', hose && 'fire hose'])) : '';
}
export function carAction(): string {
  const { hose, cannon } = friendly;
  return hose || cannon ? withNote('Vehicle action', or([hose && 'fire hose', cannon && 'confetti cannon'])) : '';
}

export function calmUse(u: Use | undefined, c: Context): Use | undefined {
  if (!u || !peaceful()) return u;
  const m = u as Use & Marked;
  if (!idAllowed(c) || !idAllowed(u.does) || !sayable('', m)) return;
  const does = u.does === 'more' ? u.idle : u.does;
  if (does === 'attack' || does === 'vehicleFire') {
    const label = c === 'drive' || does === 'vehicleFire' ? carAction() : footAction();
    if (!label) return;
    return sayable(u.label, m) && !/^vehicle action$/i.test(u.label) ? u : { ...u, label };
  }
  if (does && !idAllowed(does)) return u.does === 'more' ? { does: 'more', label: 'Answer offer' } : undefined;
  if (does === 'vehicle' && c === 'foot') return { ...u, label: withNote(sayable(u.label, m) ? u.label.replace(/ \(.*\)$/, '') : 'Enter vehicle', friendly.own ? 'Your car, any empty vehicle or bus' : 'Any empty vehicle or bus') };
  if (sayable(u.label, m)) return u;
  const bare = u.label.replace(/ \(.*\)$/, ''), kept = bare.split(' / ').filter((p) => sayable(p, m));
  if (kept.length && kept.length === bare.split(' / ').length) return { ...u, label: bare };
  if (kept.length) return { ...u, label: kept.map((p, i) => (i ? p : p.charAt(0).toUpperCase() + p.slice(1))).join(' / ') };
  return;
}

export function calmUseIn(c: { use: Slot['use'] }, at: Context): Use | undefined {
  const u = useIn(c, at);
  if (!u && at === 'foot' && peaceful() && c.use.game?.does === 'attack') return calmUse(c.use.game, at);
  return calmUse(u, at);
}

export function hiddenSlot(s: Slot): boolean {
  if (!peaceful()) return false;
  if (!sayable('', s as Slot & Marked)) return true;
  if (!idAllowed(s.id) && s.id !== 'guard') return true;
  return !CONTEXTS.some((c) => calmUseIn(s, c));
}

export function calmName(s: Slot): string {
  if (!peaceful()) return s.name;
  if (s.id === 'attackKey') return 'Activity action key';
  if (s.id === 'attack') return 'Activity action';
  if (s.id === 'guard') return 'Grab in the air';
  if (sayable(s.name, s as Slot & Marked)) return s.name;
  for (const c of CONTEXTS) { const u = calmUseIn(s, c); if (u) return u.label.replace(/ \(.*\)$/, ''); }
  return '';
}

export const calmNote = (t: string) => (!peaceful() ? t : sayable(t) ? borrowWords(t) : borrowWords(t).split(/(?<=[.!])\s+/).filter((x) => sayable(x)).join(' '));

export function moveAllowed(m: { label: string; detail?: string; steps: readonly (readonly string[])[] }) {
  if (!peaceful()) return true;
  const k = m as Marked;
  return sayable(m.label, k) && sayable(m.detail, k) && m.steps.every((s) => s.some((a) => idAllowed(a)));
}
