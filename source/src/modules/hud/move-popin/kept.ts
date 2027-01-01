import { isModeKey, settingsText, stripMode } from '../../../core/peaceful-saves/mode.ts';
import { persists, type GameState } from '../../../core/state.ts';

const KEY = 'commons-campus.kept.v1';
type Value = number | boolean;
type Kept = Record<string, Value>;
type Save = Pick<GameState, 'flags'>;

const known = new WeakMap<Save, Kept | null>();

function write(all: Kept) {
  try { localStorage.setItem(KEY, settingsText(all)); } catch {   }
}

function keptFor(s: Save) {
  let all = known.get(s);
  if (all !== undefined) return all;
  all = null;
  if (persists(s as GameState)) {
    try {
      const raw = localStorage.getItem(KEY);
      let o: unknown = {};
      try { o = JSON.parse(raw ?? '{}'); } catch {   }
      all = o && typeof o === 'object' && !Array.isArray(o) ? { ...(o as Kept) } : {};
      if (stripMode(all)) write(all);
    } catch {   }
  }
  known.set(s, all);
  return all;
}

export const keeps = (s: Save) => !!keptFor(s);

export function kept<T extends Value>(s: Save, key: string, old: () => T): T {
  const all = keptFor(s);
  if (!all || isModeKey(key)) return old();
  const have = all[key], v = old();
  if (typeof have === typeof v && (typeof have === 'boolean' || Number.isFinite(have))) return have as T;
  all[key] = v;
  write(all);
  return v;
}

export function keep(s: Save, key: string, v: Value) {
  const all = keptFor(s);
  if (!all || isModeKey(key)) return;
  all[key] = v;
  write(all);
}
