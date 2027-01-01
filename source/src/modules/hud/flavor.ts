import type { Business, Flavor, XZ } from '../../core/data.ts';
import { fill } from '../../core/keys/prompt.ts';
import { capital, dist, FILLER, isXZ, tokens } from './util.ts';

export interface Lore { title: string; text: string; when: string }
export interface About { note: string; offerings: string[]; hours?: string; lore: Lore[] }
export interface Host { id: string; name: string; at: XZ; aliases?: string[] }

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const sig = (s: string) => tokens(s.replace(/\([^)]*\)/g, ' ')).filter((w) => !FILLER.has(w));
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function flavorWhen(f: Pick<Flavor, 'when' | 'months'>) {
  const when = str(f.when);
  if (when) return /^(any|always|year.?round|all year|anytime|daily)$/i.test(when) ? '' : capital(when);
  const ms = new Set((Array.isArray(f.months) ? f.months : []).filter((m) => Number.isInteger(m) && m >= 1 && m <= 12).map((m) => m - 1));
  if (!ms.size || ms.size > 8) return '';
  const runs: string[] = [];
  for (let m = 0; m < 12; m++) {
    if (!ms.has(m) || ms.has((m + 11) % 12)) continue;
    let end = m;
    while (ms.has((end + 1) % 12)) end = (end + 1) % 12;
    runs.push(end === m ? MONTHS[m] : `${MONTHS[m]}–${MONTHS[end]}`);
  }
  return runs.join(', ');
}

export function hostFinder<T extends Host>(hosts: T[]) {
  const keys = hosts.flatMap((host) => [host.name, ...(host.aliases ?? [])].map((n) => sig(n)).filter((w) => w.length).map((w) => ({ host, w, k: w.join(' ') })));
  const isAddressy = (w: string[]) => w.some((t) => /^(st|ave|rd|dr|blvd)$/.test(t));
  const within = (a: string[], b: string[]) => a.every((w) => b.includes(w));
  return (place: string | undefined, at: XZ | undefined): T | undefined => {
    const far = (h: T) => (isXZ(at) ? dist(h.at, at) : 0);
    for (const part of str(place).split(/\s*,\s*/)) {
      const w = sig(part), k = w.join(' ');
      if (!k) continue;
      const loose = isXZ(at) && w.length > 1 && !isAddressy(w) && !/\b(near|by)\b|&/i.test(part);
      let best: T | undefined, top = -Infinity;
      for (const c of keys) {
        let v = 0;
        if (c.k === k) v = 10;
        else if (!loose || c.w.length < 2) continue;
        else if (within(c.w, w)) v = 2 + c.w.length;
        else if (within(w, c.w)) v = 2 + w.length - (c.w.length - w.length) * 0.2;
        else continue;
        const d = far(c.host);
        if (d > (v === 10 ? 800 : 250)) continue;
        v -= d / 100;
        if (v > top) { top = v; best = c.host; }
      }
      if (best) return best;
    }
    if (str(place) || !isXZ(at)) return undefined;
    let best: T | undefined, bd = 40;
    for (const h of hosts) { const d = far(h); if (d < bd) { bd = d; best = h; } }
    return best;
  };
}

const RANK: Record<string, number> = { spot: 0, history: 1, tradition: 2, food: 3, sports: 4, event: 5, sound: 6 };
const rank = (f: Flavor) => (Object.hasOwn(RANK, f.kind) ? RANK[f.kind] : 7);

export function lore(f: Flavor, host: string): Lore | null {
  const text = str(f.description), name = str(f.name);
  if (!text) return null;
  const a = sig(name).join(' '), b = sig(host).join(' ');
  const same = !a || !b || a === b || a === `${b} statue` || b === `${a} statue`;
  return { title: same ? '' : name, text, when: flavorWhen(f) };
}

export const orderFlavor = (list: Flavor[]) => list.map((f, i) => ({ f, i })).sort((p, q) => rank(p.f) - rank(q.f) || p.i - q.i).map((x) => x.f);

export function businessAbout(b: Business | undefined): About {
  const offerings = Array.isArray(b?.offerings) ? [...new Set(b.offerings.map(str).filter(Boolean))].map((o) => (/^[a-z]+( |$)/.test(o) ? capital(o) : o)) : [];
  return { note: str(b?.flavor), offerings, hours: b?.hours, lore: [] };
}

const TOPICS: [RegExp, string, string][] = [
  [/tradition|ritual/, 'flag', '#ff8a55'],
  [/spot|place/, 'star', '#8fb4dc'],
  [/histor/, 'book', '#c9ad84'],
  [/sport/, 'trophy', '#ef7b62'],
  [/event/, 'compass', '#e3b34a'],
  [/food|eat/, 'food', '#e08a4f'],
  [/dark|night/, 'moon', '#c77db0'],
  [/sound/, 'bell', '#6fc2b8'],
  [/talk|slang/, 'chat', '#a995e8'],
  [/season|weather|year/, 'cloud', '#8fb58c'],
];
export function topicStyle(group: string | undefined): [string, string] {
  const t = TOPICS.find((q) => q[0].test(str(group).toLowerCase()));
  return t ? [t[1], t[2]] : ['person', '#9fb0c4'];
}

const KIND_LABEL: Record<string, string> = { spot: 'Around campus', history: 'History', sports: 'Illini spirit', sound: 'Sounds of campus', slang: 'Local lingo', tradition: 'Tradition' };
export function leads<T extends { at?: XZ; found: boolean }>(list: readonly T[], me: XZ, n: number): T[] {
  const out: T[] = [];
  for (const e of list.filter((q) => !q.found && isXZ(q.at)).map((q) => ({ q, d: dist(q.at!, me) })).sort((a, b) => a.d - b.d)) {
    if (out.length >= n) break;
    if (!out.some((o) => dist(o.at!, e.q.at!) < 30)) out.push(e.q);
  }
  return out;
}

export function gist(s: string, max = 260) {
  if (s?.length > max) s = fill(s);
  if (s.length <= max) return s;
  const cut = s.slice(0, max), end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
  return end > 60 ? cut.slice(0, end + 1) : `${cut.slice(0, cut.lastIndexOf(' '))}…`;
}

export interface Tip { kind: string; name: string; text: string }
export function titleTips(list: unknown): Tip[] {
  if (!Array.isArray(list)) return [];
  return (list as Flavor[]).filter((f) => f && Object.hasOwn(KIND_LABEL, str(f.kind)) && str(f.name) && str(f.description) && str(f.description).length <= 200 && f.provenance?.status !== 'inferred' && !/binge|underage|illiniwek|drinking/i.test(`${f.name} ${f.description}`))
    .map((f) => ({ kind: KIND_LABEL[f.kind], name: str(f.name), text: str(f.description) }));
}
