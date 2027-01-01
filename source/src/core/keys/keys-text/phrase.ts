import type { Act, Context } from '../scheme.ts';
import { layout } from '../layout.ts';
import { controlName, isGroup, meant, now, parse, reach, reachNow, type Named, type Reach } from './lookup.ts';
import { RECOVER, SHOWN, SLICES } from './slices.ts';
import { slicesFor } from '../wheel.ts';
import { peaceful } from '../../peaceful.ts';

export function sliceName(a: Act, c: Context) {
  const name = SLICES[c]?.[meant(a, c)] ?? SLICES.foot[meant(a, c)] ?? SLICES.drive[a] ?? SLICES.game[a] ?? 'it';
  if (!peaceful()) return name;
  if (name === 'Reset vehicle') {
    const ring = slicesFor('drive', 'actions');
    if (ring.some((s) => s.id === 'own-recover') && !ring.some((s) => s.id === 'unstick')) return RECOVER;
  }
  return SHOWN[name] ?? name;
}

const RESCUE = /\b(flip|flipped|tow|flooded|shore|too deep|upright|back on (its|the) (wheels|road))\b/i;

export interface Use { n: Named; c: Context; pad: boolean; r: Reach }

export function useOf(n: Named, c: Context, pad: boolean, near = ''): Use | null {
  if (isGroup(n)) return { n, c, pad, r: { name: controlName(n, c, pad), how: 'press' } };
  const rescue = n === 'unstick' && RESCUE.test(near);
  const at = rescue && c !== 'drive' ? 'drive' : c;
  const r = rescue ? reachNow(n, at, pad, 'unstick') : reachNow(n, at, pad);
  return r && { n, c: at, pad, r };
}

export type Verb = 'press' | 'tap' | 'hit' | 'hold' | 'release' | 'use' | 'mash';
const VERBS: Record<string, Verb> = {
  press: 'press', tap: 'tap', hit: 'hit', hold: 'hold', release: 'release', use: 'use', mash: 'mash', spam: 'mash', push: 'press',
  'let go of': 'release', 'hold down': 'hold', 'keep holding': 'hold', 'double-tap': 'tap', 'double tap': 'tap',
};
export const VERB = '(?:[Hh]old down|[Kk]eep holding|[Ll]et go of|[Dd]ouble[- ]tap|[Pp]ress|[Tt]ap|[Hh]it|[Hh]old|[Rr]elease|[Uu]se|[Mm]ash|[Ss]pam|[Pp]ush)';
export const verbOf = (w: string): Verb => VERBS[w.toLowerCase()] ?? 'press';

const cap1 = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const cased = (like: string, s: string) => (/^[A-Z]/.test(like) ? cap1(s) : s);
const mouse = (name: string) => (/^(Click|Right click|Middle click)$/.test(name) ? name.toLowerCase() : '');
const stick = (name: string) => /^[LR]S\b/.test(name);

export function act(word: string, u: Use, short = false, purpose = false): string {
  const v = verbOf(word), { name, how } = u.r, say = (s: string) => cased(word, s);
  switch (how) {
    case 'wheel': return say(short ? `hold ${name}` : purpose ? `use the action wheel (hold ${name})` : `hold ${name} and choose ${sliceName(u.n as Act, u.c)}`);
    case 'settings': return say(`open Settings (${name})`);
    case 'hold': return v === 'hold' || v === 'release' ? `${word} ${name}` : say(`hold ${name}`);
    case 'press': {
      const m = mouse(name);
      if (m) {
        const button = m === 'click' ? 'the mouse button' : `the ${m.split(' ')[0]} mouse button`;
        if (v === 'hold' || v === 'release' || v === 'mash') return say(`${word.toLowerCase()} ${button}`);
        return say(/^double/i.test(word) ? `double-${m}` : m);
      }
      if (stick(name) && (v === 'press' || v === 'tap' || v === 'hit')) return say(`push ${name}`);
      return `${word} ${name}`;
    }
    default: { const never: never = how; return never; }
  }
}

export type Slot = 'aside' | 'subject' | 'with' | 'label' | 'bare';

export function noun(u: Use, slot: Slot, start = false): string {
  const { name, how } = u.r, m = how === 'press' ? mouse(name) : '';
  const out = (s: string) => (start ? cap1(s) : s);
  if (how === 'settings') return slot === 'with' ? `in Settings (${name})` : `${name} › Settings`;
  if (how === 'wheel') {
    if (slot === 'with') return `from the action wheel (hold ${name})`;
    if (slot === 'subject') return out(`the action wheel (hold ${name})`);
    return out(`hold ${name}`);
  }
  if (how === 'hold') return slot === 'with' ? `by holding ${name}` : slot === 'subject' ? out(`holding ${name}`) : out(`hold ${name}`);
  if (m) {
    if (slot === 'with') return `by ${m}ing`;
    if (slot === 'subject') return out(`${m}ing`);
    return name;
  }
  return slot === 'with' ? `with ${name}` : name;
}

export function pressPhrase(n: Named, c: Context = now.context, pad = now.pad, verb = 'Press'): string {
  const u = useOf(n, c, pad);
  return u ? act(verb, u, true) : '';
}

export function spokenName(n: Named, c: Context = now.context, pad = now.pad): string {
  if (isGroup(n)) return controlName(n, c, pad);
  const r = reach(n, c, pad);
  if (!r) return '';
  return r.how === 'settings' ? `${r.name} › Settings` : r.name;
}


export const TOKEN = '\\{(?:key|press|hold):\\w+(?:@\\w+)?\\}';
const ANY = /\{(?:key|press|hold):\w+(?:@\w+)?\}/i;
const PARTS = /^\{(\w+):(\w+)(?:@(\w+))?\}$/;
export const hasTokens = (t: string) => typeof t === 'string' && t.includes('{') && ANY.test(t);

export function tokenOf(t: string, c: Context): { n: Named; c: Context; verb: string; pinned: boolean } | null {
  const m = PARTS.exec(t), p = m && parse(m[2], m[3]);
  if (!m || !p) return null;
  const kind = m[1].toLowerCase();
  return { n: p.n, c: p.at ?? c, verb: kind === 'key' ? '' : kind === 'hold' ? 'Hold' : 'Press', pinned: !!p.at };
}

export const begins = (t: string, at: number) => {
  const left = t.slice(Math.max(0, at - 6), at);
  return (at <= 6 && !left.trim()) || /(?:[.!?…:·•|—–\n“"]|\s-)\s*$/.test(left);
};

export function clause(t: string, from: number, to: number) {
  const cut = /[.!?;·•|\n]/;
  let a = from, b = to;
  while (a > 0 && from - a < 70 && !cut.test(t[a - 1])) a--;
  while (b < t.length && b - to < 70 && !cut.test(t[b])) b++;
  return t.slice(a, b);
}

const AFTER_SUBJECT = /^(?:,)? (?:is|will|can|lets|opens|boosts|changes|toggles|switches|starts|sets|shows|calls|takes|brings|gets|puts|turns|signals|wakes|braces|picks|sends|resets|skips|gives|makes|does|cycles|fires|sprays|drops|rings|honks|closes|cancels)\b/;
const AFTER_LABEL = /^ (?:to\b|for\b|again\b|when\b|while\b)/;

export function slotAt(t: string, from: number, to: number): Slot {
  const before = t[from - 1], after = t.slice(to, to + 16);
  if ((before === '(' || before === '[') && /^[)\]]/.test(after)) return 'aside';
  if (/\bwith $/.test(t.slice(Math.max(0, from - 6), from))) return 'with';
  if (/^\s?(?::|=|–|—|-) /.test(after)) return 'label';
  if (AFTER_SUBJECT.test(after)) return 'subject';
  if (AFTER_LABEL.test(after)) return 'label';
  return 'bare';
}

export interface Said { from: number; to: number; text: string }

export const forWhat = (t: string, to: number) => /^[^.!?;·]{0,30}? (?:to|for) [a-z]/.test(t.slice(to, to + 40));

const CHOOSES = /^(?: [a-z]+){0,3}?,? (?:and|then|to) (?:choose|pick|select)\b/;
const WHERE = /^ on foot(?: any ?time)?(?= to [a-z])/;

const VERB_BEFORE = new RegExp(`\\b(${VERB}) $`);

export function fit(t: string, from: number, to: number, u: Use, verb = '', floor = 0): Said {
  const left = t.slice(Math.max(floor, from - 20), from);
  const v = VERB_BEFORE.exec(left);
  const purpose = forWhat(t, to), start = begins(t, from);
  if (v || verb) {
    const word = v ? v[1] : start ? verb : verb.toLowerCase(), at = v ? from - v[0].length : from;
    if (u.r.how === 'wheel') {
      const rest = t.slice(to, to + 60);
      if (CHOOSES.test(rest)) return { from: at, to, text: act(word, u, true) };
      const where = WHERE.exec(rest);
      if (where) return { from: at, to: to + where[0].length, text: `${act(word, u, true)}${where[0]} and choose ${sliceName(u.n as Act, u.c)}` };
    }
    return { from: at, to, text: act(word, u, false, purpose) };
  }
  let slot = slotAt(t, from, to);
  if (slot === 'with' && from - 5 < floor) slot = 'bare';
  if (slot === 'with') return { from: from - 5, to, text: noun(u, slot) };
  if (slot === 'label' && start && /^ (?:to|for|again|when|while)\b/.test(t.slice(to, to + 8))) {
    const m = u.r.how === 'press' && mouse(u.r.name);
    if (m) return { from, to, text: cap1(m) };
    if (u.r.how !== 'press') return { from, to, text: act('Press', u, false, purpose) };
  }
  return { from, to, text: noun(u, slot, start && slot !== 'aside') };
}

const EACH = new RegExp(TOKEN, 'gi');

export function fill(t: string, c: Context = now.context, pad = now.pad): string {
  if (!hasTokens(t)) return t;
  let out = '', at = 0;
  for (const m of t.matchAll(EACH)) {
    const from = m.index, to = from + m[0].length, k = tokenOf(m[0], c);
    const u = k && useOf(k.n, k.c, pad, k.pinned && k.c !== 'drive' ? '' : clause(t, from, to));
    if (!u) { out += t.slice(at, from); at = to; continue; }
    const s = m[0].length === t.length && !k.verb ? { from, to, text: u.r.name } : fit(t, from, to, u, k.verb, at);
    out += t.slice(at, s.from) + s.text;
    at = s.to;
  }
  out += t.slice(at);
  if (out !== t && out.length > 3) remember(out, t, pad);
  return out;
}

const filled = new Map<string, { raw: string; pad: boolean; v: number }>();
function remember(out: string, raw: string, pad: boolean) {
  if (filled.size > 200) filled.clear();
  filled.set(out, { raw, pad, v: layout.version });
}
export function filledFrom(t: string, pad: boolean) {
  const f = filled.size ? filled.get(t) : undefined;
  return f && f.pad === pad && f.v === layout.version ? f.raw : undefined;
}
