

export interface Scheme {
  readonly context: string;
  readonly version: number;
  readonly offered: string;
  offer(a: string): void;
  heard(a: string): boolean;
  means(id: string | number): string;
}

export interface Reach { name: string; how: 'press' | 'hold' | 'wheel' | 'settings' }
interface Use { does: string; idle?: string; label: string }
interface Slot { id: string; keys: readonly string[]; use: Record<string, Use | undefined> }
interface Button { b: number; use: Record<string, Use | undefined> }

export interface Tables {
  KEYS: readonly Slot[];
  BUTTONS: readonly Button[];
  PAD_NAMES: readonly string[];
  layout: { version: number; changed: boolean; keyOf(id: string): string; keysOf(id: string): readonly string[]; moved(id: string): boolean; name(code: string): string };
  reachNow(a: string, c?: string, pad?: boolean, offered?: string): Reach | null;
  caps(n: string, c?: string, pad?: boolean): string[];
  fill(t: string, c?: string, pad?: boolean): string;
  addSlices?(s: (c: string, page: string) => unknown[]): () => void;
}

interface Row { label: string; detail: string; slots: string[]; fixed?: string; either?: boolean; does: string }
interface Group { id: string; title: string; ctx: string }
export interface Listing {
  featuresOf(s: unknown, prompts?: unknown, tuning?: unknown): unknown;
  groupsFor(f: unknown): readonly Group[];
  keySections(f: unknown): { group: Group; rows: Row[] }[];
  padPage(g: Group, f: unknown): { callouts: { name: string; label: string; detail: string; does: string; shared: boolean }[] };
}

const state: { input: { controls?: Scheme | null; usingPad?: boolean } | null; tables: Tables | null; listing: Listing | null } = { input: null, tables: null, listing: null };

export function followScheme(input: object | null, tables?: Tables | null, listing?: Listing | null) {
  state.input = input as typeof state.input;
  state.tables = tables?.layout && tables.KEYS && typeof tables.fill === 'function' ? tables : null;
  state.listing = typeof listing?.keySections === 'function' ? listing : null;
}

export const scheme = (): Scheme | null => {
  const R = state.input?.controls;
  return R && typeof R.means === 'function' ? R : null;
};
export const tables = () => (scheme() ? state.tables : null);


const TOKEN = /\{(?:key|press|hold):\w+(?:@\w+)?\}/i;
export const hasToken = (t: unknown): t is string => typeof t === 'string' && t.includes('{') && TOKEN.test(t);

export function filled<T>(t: T): T {
  if (!hasToken(t)) return t;
  const T = tables(), R = scheme();
  if (!T || !R) return t;
  try { return T.fill(t, R.context, !!state.input?.usingPad) as T; } catch { return t; }
}

export function filledIn<T extends object>(o: T, fields: readonly (keyof T)[]): T {
  if (!o || !state.tables) return o;
  let out = o;
  for (const f of fields) if (hasToken(o[f])) { if (out === o) out = { ...o }; out[f] = filled(o[f]); }
  return out;
}


const NAV = /^(Arrow(Up|Down|Left|Right)|Enter|NumpadEnter|Space|Backspace|Escape|Tab)$/;
const MOVES = ['forward', 'left', 'back', 'right'];
const STEERS: Record<string, string> = { forward: 'KeyW', back: 'KeyS', left: 'KeyA', right: 'KeyD', interact: 'KeyE' };

const keyFor = (a: string) => state.tables?.layout.keyOf(a) ?? '';

export const schemePhoneKey = () => keyFor('phone') || 'ArrowUp';

export function schemeCloses(code: string): boolean {
  const R = scheme();
  if (!R || NAV.test(code)) return false;
  const L = state.tables?.layout;
  return L ? L.moved('phone') && L.keyOf('phone') === code : R.means(code) === 'phone';
}

export function schemeWalks(code: string): boolean {
  const R = scheme();
  if (!R || /^(Enter|NumpadEnter|Backspace|Escape)$/.test(code)) return false;
  const L = state.tables?.layout;
  return L ? MOVES.some((a) => L.keysOf(a).includes(code)) : MOVES.includes(R.means(code));
}

export function schemeCode(code: string): string {
  const L = state.tables?.layout;
  if (!L?.changed || NAV.test(code) || code.startsWith('Digit')) return code;
  for (const a in STEERS) if (L.moved(a) && L.keyOf(a) === code) return STEERS[a];
  return code;
}

export function schemeSource(code: string): string {
  const L = state.tables?.layout;
  if (!L?.changed) return code;
  for (const a in STEERS) if (STEERS[a] === code && L.moved(a)) { const k = L.keyOf(a); return k && schemeCode(k) === code ? k : code; }
  return code;
}

export const schemeStamp = () => { const R = scheme(); return R ? `s${state.tables?.layout.version ?? R.version}` : ''; };
export const schemeName = (code: string) => state.tables?.layout.name(code) ?? code.replace(/^Key/, '');

export function schemePhoneName(pad: boolean): string {
  const R = scheme(), T = tables();
  if (!R) return '';
  if (T) return T.reachNow('phone', R.context, pad)?.name ?? '';
  return pad ? 'D-pad ↑' : '↑';
}


export const ANSWER = 'swap';

export function answerName(pad: boolean, c = scheme()?.context): string {
  const T = tables();
  if (!T || !c) return '';
  const r = T.reachNow(ANSWER, c, pad, ANSWER);
  return r && r.how === 'press' ? r.name : '';
}

export function mayAnswer(s: { context: string; offered: string; mine: boolean; card: boolean }): boolean {
  if (s.context === 'fight' || s.context === 'game') return false;
  return !s.card && (!s.offered || (s.mine && s.offered === ANSWER));
}


export interface Listed { title: string; rows: { label: string; keys: string[]; or?: boolean }[] }

const joined = (l: string, d: string) => (d ? `${l} (${d})` : l);

export function schemeListing(pad: boolean, services: unknown, prompts?: unknown, tuning?: unknown): Listed[] | null {
  const T = tables(), M = state.listing;
  if (!T || !M) return null;
  try {
    const f = M.featuresOf(services, prompts, tuning);
    if (pad) return M.groupsFor(f).map((g) => ({
      title: g.title,
      rows: M.padPage(g, f).callouts.filter((c) => !c.shared && c.does !== 'phone' && c.name).map((c) => ({ label: joined(c.label, c.detail), keys: [c.name] })),
    }));
    return M.keySections(f).map((s) => ({
      title: s.group.title,
      rows: s.rows.filter((r) => r.does !== 'phone').map((r) => ({
        label: joined(r.label, r.detail),
        keys: [...(r.fixed ? [r.fixed] : []), ...r.slots.map((id) => T.layout.keyOf(id)).filter(Boolean).map((k) => T.layout.name(k))],
        or: !!r.either || !!r.fixed,
      })),
    }));
  } catch { return null; }
}

export const schemeWalkCaps = () => tables()?.caps('move', 'foot', false) ?? [];
