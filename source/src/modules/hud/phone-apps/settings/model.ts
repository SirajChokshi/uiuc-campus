import type { Control, PhonePrefs } from '../../phone-os/api.ts';

export type Look = 'light' | 'dark';
export type Appearance = PhonePrefs['appearance'];

export const LOOKS: readonly { id: Appearance; name: string }[] = [
  { id: 'auto', name: 'Automatic' }, { id: 'light', name: 'Light' }, { id: 'dark', name: 'Dark' },
];
export const lookName = (a: string) => LOOKS.find((l) => l.id === a)?.name ?? 'Automatic';

export function lookNote(a: Appearance, now: Look) {
  if (a === 'light') return 'Your phone stays light, day and night.';
  if (a === 'dark') return 'Your phone stays dark, day and night.';
  return `Your phone follows the time of day: light by day and dark after sunset. It’s ${now} now.`;
}


export interface Paper { id: string; name: string; light: string; dark: string; src: Record<string, unknown> }

const title = (id: string) => id.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').trim().replace(/\b\w/g, (c) => c.toUpperCase());
const str = (...v: unknown[]) => (v.find((x) => typeof x === 'string' && x.trim()) as string | undefined) ?? '';

export function papers(table: unknown, resolve?: (id: string, look: Look) => unknown): Paper[] {
  let entries: [string, unknown][] = [];
  if (table instanceof Map) entries = [...table].map(([k, v]) => [String(k), v]);
  else if (Array.isArray(table)) entries = table.map((v, i) => [str((v as { id?: unknown })?.id) || String(i), v]);
  else if (table && typeof table === 'object') entries = Object.entries(table);
  const out: Paper[] = [];
  for (const [id, v] of entries) {
    if (!v || (typeof v !== 'object' && typeof v !== 'string')) continue;
    const e = (typeof v === 'string' ? { light: v, dark: v } : v) as Record<string, unknown>;
    if (e.hidden) continue;
    const get = (look: Look) => {
      let r: unknown;
      try { r = resolve?.(id, look); } catch { r = undefined; }
      return str(r, e[look], e.day && look === 'light' ? e.day : e.night && look === 'dark' ? e.night : '', e.background, e.bg, e.css, e.light, e.dark);
    };
    out.push({ id, name: str(e.name, e.label, e.title) || title(id), light: get('light'), dark: get('dark'), src: e });
  }
  return out;
}

export const paperOf = (list: readonly Paper[], id: string, fallback = 'campus') => list.find((p) => p.id === id) ?? list.find((p) => p.id === fallback) ?? list[0];


export const percent = (v: number) => `${Math.round(v * 100)}%`;
export const volumeName = (label: string) => { const s = label.replace(/\s*volume$/i, '').trim(); return s || label; };

export function snap(v: number, lo: number, hi: number, step: number) {
  if (!Number.isFinite(v)) return lo;
  const n = lo + Math.round((Math.min(hi, Math.max(lo, v)) - lo) / step) * step;
  return Math.round(Math.min(hi, Math.max(lo, n)) * 1000) / 1000;
}

export function nudge(v: number, d: -1 | 1, lo: number, hi: number, step: number) {
  const i = (v - lo) / step, n = d > 0 ? Math.floor(i + 1e-6) + 1 : Math.ceil(i - 1e-6) - 1;
  return snap(lo + n * step, lo, hi, step);
}


export interface KeyRow { label: string; keys: string[];   or?: boolean }
export interface KeyGroup { title: string; rows: KeyRow[]; note?: string }

const CANDIDATES: Partial<Record<Control, string[]>> = {
  select: ['Enter', 'Space'], back: ['Backspace', 'Escape'], alt: ['KeyE'], alt2: ['KeyR', 'KeyF'],
  prev: ['KeyQ', 'BracketLeft'], next: ['KeyC', 'BracketRight'], zoomIn: ['Equal'], zoomOut: ['Minus'],
};
const CAPS: Record<string, string> = { Escape: 'Esc', Backspace: 'Backspace', BracketLeft: '[', BracketRight: ']', Equal: '+', Minus: '−' };
const capOf = (code: string) => CAPS[code] ?? code.replace(/^Key/, '');

export function phoneKeys(o: { pad: boolean; phoneKey: string; walk: string[]; answer?: string; closes?: boolean; works(code: string, c: Control): boolean }): KeyGroup[] {
  const k = (c: Control, n = 1) => (o.pad ? PAD[c] ?? [] : (CANDIDATES[c] ?? []).filter((code) => o.works(code, c)).slice(0, n).map(capOf));
  const pair = (a: Control, b: Control) => { const x = k(a), y = k(b); return x.length && y.length ? [...x, ...y] : []; };
  const keep = (rows: KeyRow[]) => rows.filter((r) => r.keys.length && r.keys.every(Boolean));
  const back = k('back', 2);
  return [
    { title: 'Phone', rows: keep([
      { label: o.closes ? 'Open or close phone' : 'Open phone', keys: [o.phoneKey] },
      { label: 'Walk while it’s open', keys: o.pad ? ['LS'] : o.walk },
      { label: 'Quick reply', keys: o.answer ? [o.answer] : [] },
    ]), note: o.answer ? 'Quick reply takes the first choice on a notification without opening your phone.' : undefined },
    { title: 'Inside the phone', rows: keep([
      { label: 'Move', keys: o.pad ? ['D-pad'] : ['↑', '↓', '←', '→'] },
      { label: 'Select', keys: k('select', 2), or: true },
      { label: 'Back', keys: back, or: true },
      { label: 'Adjust a setting', keys: o.pad ? ['D-pad'] : ['←', '→'] },
      { label: 'Switch tabs', keys: pair('prev', 'next') },
      { label: 'App shortcuts', keys: [...k('alt'), ...k('alt2')] },
      { label: 'Zoom', keys: pair('zoomOut', 'zoomIn') },
    ]), note: o.pad ? 'Shortcuts and zoom depend on the app you’re in.' : 'You can also click anything on screen. Right-click goes back, and clicking outside puts the phone away.' },
  ];
}
const PAD: Partial<Record<Control, string[]>> = { select: ['A'], back: ['B'], alt: ['X'], alt2: ['Y'], prev: ['LB'], next: ['RB'], zoomIn: ['RT'], zoomOut: ['LT'] };

export const GAME_KEYS: [string, [string, string][]][] = [
  ['On foot', [['move', 'Move'], ['look', 'Look'], ['sprint', 'Sprint'], ['slide', 'Slide (while sprinting)'], ['walk', 'Walk'], ['jump', 'Jump'], ['interact', 'Interact'], ['skateboard', 'Skateboard'], ['attack', 'Attack'], ['unstick', 'Get unstuck']]],
  ['Driving', [['pedals', 'Accelerate / brake'], ['steer', 'Steer'], ['vehicle', 'Enter / exit vehicle'], ['jump', 'Handbrake'], ['sprint', 'Boost'], ['horn', 'Horn / siren'], ['radio', 'Radio'], ['lights', 'Headlights'], ['unstick', 'Reset vehicle']]],
  ['General', [['map', 'Map'], ['pause', 'Pause'], ['camera', 'Change camera'], ['time', 'Skip time (hold to scrub)'], ['weather', 'Change weather']]],
];

export function gameCaps(a: string, keys: (a: string) => string[]): string[] {
  const one = (x: string) => keys(x)[0] ?? '';
  const all = (...xs: string[]) => { const r = xs.map(one); return r.every(Boolean) ? r : []; };
  switch (a) {
    case 'move': return all('forward', 'left', 'back', 'right');
    case 'look': return ['Mouse'];
    case 'pedals': return all('forward', 'back');
    case 'steer': return all('left', 'right');
    case 'attack': return ['Click', one('attack')].filter(Boolean);
    default: return all(a);
  }
}

export function gamePad(a: string, button: (a: string) => string): string[] {
  if (a === 'pedals') return ['RT', 'LT'];
  if (a === 'steer' || a === 'move') return ['LS'];
  if (a === 'look') return ['RS'];
  const b = button(a);
  if (!b) return [];
  if (a === 'forward' || a === 'back') return [b === 'LS' ? `LS ${a === 'forward' ? '↑' : '↓'}` : b];
  return [b === 'LS' ? 'L3' : b === 'RS' ? 'R3' : b];
}

export function splitLabel(s: string): [string, string] {
  const m = /^(.*?)\s*\(([^)]+)\)$/.exec(s);
  return m && m[1] ? [m[1], m[2][0].toUpperCase() + m[2].slice(1)] : [s, ''];
}


export interface Standing { level: number; title: string; points: number; from: number; next?: number }

export function standing(r: Standing | null | undefined) {
  if (!r || !Number.isFinite(r.level)) return null;
  const span = r.next !== undefined ? r.next - r.from : 0;
  return {
    level: r.level, title: r.title || '', points: r.points || 0,
    line: r.title ? `Level ${r.level} · ${r.title}` : `Level ${r.level}`,
    v: span > 0 ? Math.min(1, Math.max(0, (r.points - r.from) / span)) : 1,
    left: span > 0 ? `${Math.max(0, Math.ceil(r.next! - r.points))} points to level ${r.level + 1}` : 'Highest level reached',
  };
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
export const played = (sec: number, fmt: (s: number) => string) => (sec < 60 ? 'Under a minute' : fmt(sec));
export const build = (id: string | undefined) => (id ? id.slice(0, 8).toUpperCase() : 'Development');

export const PAGES = ['profile', 'appearance', 'wallpaper', 'sounds', 'controls', 'about'] as const;
export type PageId = (typeof PAGES)[number];
export const pageId = (v: unknown): PageId | null => (PAGES as readonly unknown[]).includes(v) ? (v as PageId) : null;
