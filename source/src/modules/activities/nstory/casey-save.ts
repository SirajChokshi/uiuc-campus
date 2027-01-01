import type { XZ } from '../../../core/data.ts';
import type { Session } from '../packs.ts';
import type { Waiting } from './casey-state.ts';

export const CASEY_KEY = 'intro.casey';

export interface CaseySave { state: Waiting; at: XZ | null; post: XZ; met: boolean; alone: boolean; done: number }

const point = (p: unknown): p is XZ => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]);
const copy = (p: XZ): XZ => [Math.round(p[0] * 100) / 100, Math.round(p[1] * 100) / 100];

export function readCasey(raw: unknown): CaseySave | null {
  if (typeof raw !== 'string') return null;
  try {
    const k = JSON.parse(raw) as Partial<CaseySave> | null;
    if (!k || !point(k.post) || (k.state !== 'unmet' && k.state !== 'left' && k.state !== 'sentOff')) return null;
    return { state: k.state, at: point(k.at) ? [k.at[0], k.at[1]] : null, post: [k.post[0], k.post[1]], met: k.met === true, alone: k.alone === true, done: Number.isFinite(k.done) ? k.done! : 0 };
  } catch { return null; }
}

const written = new WeakMap<object, string>();

export function loadCasey(s: Session) {
  const flags = s.ctx.state?.flags;
  return readCasey(flags?.[`activities.${CASEY_KEY}`] ?? written.get(s.eco));
}
export function saveCasey(s: Session, k: CaseySave) {
  const raw = JSON.stringify({ ...k, at: k.at && copy(k.at), post: copy(k.post) });
  if (written.get(s.eco) === raw) return;
  s.eco.set(CASEY_KEY, raw);
  if (s.ctx.state?.flags?.[`activities.${CASEY_KEY}`] !== raw) written.set(s.eco, raw);
}
export function dropCasey(s: Session) {
  written.delete(s.eco);
  s.eco.set(CASEY_KEY, undefined);
}
