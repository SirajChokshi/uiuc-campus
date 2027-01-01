import { canBind, clash, layout, slot, type Displaced, type Layout } from '../../../core/keys/layout.ts';
import { KEYS } from '../../../core/keys/scheme.ts';
import { peaceful } from '../../../core/peaceful.ts';
import { hiddenSlot } from './rules.ts';

export const KEPT = 'commons-campus.keys.kept.v1';
const SHARED = 'attackKey';

function read(): Record<string, string> {
  const out: Record<string, string> = {};
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(KEPT) ?? '{}');
    if (raw && typeof raw === 'object') for (const [id, c] of Object.entries(raw)) if (typeof c === 'string' && canBind(c)) out[id] = c;
  } catch {   }
  return out;
}
function write(k: Record<string, string>) {
  try { if (Object.keys(k).length) localStorage.setItem(KEPT, JSON.stringify(k)); else localStorage.removeItem(KEPT); } catch {   }
}

export const bindable = (id: string, L: Layout = layout) => { const s = slot(id); return !!s && L.movable(id) && !hiddenSlot(s); };

const hidden = (id: string) => { const s = slot(id); return !!s && hiddenSlot(s); };

function remember(L: Layout, shared = false) {
  const k = read();
  for (const s of KEYS) if (L.moved(s.id) && L.keyOf(s.id) && (hiddenSlot(s) || (shared && s.id === SHARED))) k[s.id] ??= L.keyOf(s.id);
  write(k);
  return k;
}

export function keepHidden(L: Layout = layout) { if (peaceful()) restore(L, remember(L), hidden); }

function restore(L: Layout, k: Record<string, string>, only: (id: string) => boolean) {
  for (const [id, c] of Object.entries(k)) {
    const s = slot(id);
    if (!s || !only(id) || !L.movable(id) || L.keyOf(id) === c) continue;
    if (KEYS.some((o) => clash(o, s) && L.keyOf(o.id) === c)) continue;
    L.rebind(id, c);
  }
}

export function rebind(id: string, code: string, typed?: string, L: Layout = layout): Displaced[] | null {
  if (!peaceful()) return L.rebind(id, code, typed);
  if (!bindable(id, L)) return null;
  const k = remember(L);
  const moved = L.rebind(id, code, typed);
  if (!moved) return null;
  if (id === SHARED) { delete k[SHARED]; write(k); }
  restore(L, k, hidden);
  return moved.filter((m) => !hidden(m.id));
}

export function clear(id: string, L: Layout = layout) {
  if (!peaceful()) { L.unbind(id); return; }
  if (!bindable(id, L)) return;
  const k = remember(L);
  if (id === SHARED) { delete k[SHARED]; write(k); }
  L.unbind(id);
  restore(L, k, hidden);
}

export const changed = (L: Layout = layout) => (peaceful() ? KEYS.some((s) => !hiddenSlot(s) && L.moved(s.id)) : L.changed);

export function resetAll(L: Layout = layout) {
  if (!peaceful()) { L.reset(); return; }
  const k = remember(L, true);
  L.reset();
  restore(L, k, hidden);
}

export function giveBack(L: Layout = layout) {
  if (peaceful()) return;
  const k = read();
  if (!Object.keys(k).length) return;
  const left: Record<string, string> = {};
  for (const [id, c] of Object.entries(k)) {
    if (!slot(id) || !L.movable(id)) { left[id] = c; continue; }
    if (id !== SHARED || !L.moved(id)) L.rebind(id, c);
  }
  write(left);
}
