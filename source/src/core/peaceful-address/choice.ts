
export const CHOICE = 'commons-campus.peaceful-choice.v1';
const NEXT = 'commons-campus.peaceful-next.v1';
const MARK = 'gcPeaceful';
const OPEN = '__gcPeaceful';

interface Store { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void; clear(): void }
interface Page {
  location: { href: string; search: string };
  history: { state: unknown };
  localStorage?: Store; sessionStorage?: Store;
  parent?: unknown;
  [OPEN]?: { on: boolean; keep?: (href: string) => string };
}
type Read = (search: string) => string[];

const modeOf = (v: unknown) => (v === 'true' ? true : v === 'false' ? false : null);
const storeOf = (w: Page, k: 'localStorage' | 'sessionStorage') => { try { return w[k] ?? null; } catch { return null; } };
const get = (s: Store | null, k: string) => { try { return s?.getItem(k) ?? null; } catch { return null; } };
const put = (s: Store | null, k: string, v: string) => { try { s?.setItem(k, v); } catch {   } };
const pageOf = (u: URL) => u.origin + u.pathname.replace(/index\.html?$/, '');
const sameGame = (a: string, b: string) => { try { return pageOf(new URL(a)) === pageOf(new URL(b)); } catch { return false; } };
const plainUrl = (u: string) => u.split('#')[0];

export function chosen(values: readonly string[]): boolean | null {
  if (values.includes('true')) return true;
  return values.length && values.every((v) => v === 'false') ? false : null;
}

export function marked(state: unknown, on: boolean) {
  if (state === null || state === undefined) return { [MARK]: on };
  return typeof state === 'object' && Object.getPrototypeOf(state) === Object.prototype ? { ...state, [MARK]: on } : state;
}

function guard(s: Store | null) {
  try {
    if (!s) return;
    const proto = Object.getPrototypeOf(s) as Store & { gcPeaceful?: boolean };
    if (!proto || typeof proto.clear !== 'function' || proto.gcPeaceful) return;
    const clear = proto.clear, remove = proto.removeItem;
    const ours = (o: unknown) => o === s;
    proto.clear = function (this: Store) {
      const v = ours(this) ? get(this, CHOICE) : null;
      clear.call(this);
      if (modeOf(v) !== null) put(this, CHOICE, v!);
    };
    proto.removeItem = function (this: Store, k: string) { if (!(ours(this) && k === CHOICE)) remove.call(this, k); };
    Object.defineProperty(proto, 'gcPeaceful', { value: true });
  } catch {   }
}

function parentMode(w: Page) {
  try {
    const p = w.parent as Page | undefined;
    return p && p !== w && sameGame(p.location.href, w.location.href) && typeof p[OPEN]?.on === 'boolean' ? p[OPEN]!.on : null;
  } catch { return null; }
}

export function openChoice(w: Page, read: Read) {
  const local = storeOf(w, 'localStorage'), session = storeOf(w, 'sessionStorage');
  const saved = () => modeOf(get(local, CHOICE)) ?? true;
  const hand = (href: string | null, on: boolean) => {
    if (href !== null) { put(session, NEXT, JSON.stringify({ href: plainUrl(href), on })); return; }
    try { session?.removeItem(NEXT); } catch {   }
  };
  const was = w[OPEN];
  if (was && typeof was.on === 'boolean') return { on: was.on, saved, hand, open: was };
  guard(local);

  const values = read(w.location.search), asked = chosen(values);
  let kept = parentMode(w);
  const mark = (w.history.state as Record<string, unknown> | null | undefined)?.[MARK];
  if (kept === null && typeof mark === 'boolean') kept = mark;
  if (kept === null) {
    const next = get(session, NEXT);
    if (next) {
      try {
        session!.removeItem(NEXT);
        const n = JSON.parse(next) as { href?: string; on?: unknown };
        if (n.href === plainUrl(w.location.href) && typeof n.on === 'boolean') kept = n.on;
      } catch {   }
    }
  }
  const on = kept ?? asked ?? (values.length ? true : saved());
  if (kept === null && asked !== null) put(local, CHOICE, String(asked));
  const open: { on: boolean; keep?: (href: string) => string } = { on };
  w[OPEN] = open;
  return { on, saved, hand, open };
}
