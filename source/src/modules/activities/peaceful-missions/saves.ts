import { CAST_KEY, restoreCast } from '../play-story/people.ts';
import { parkedAt, parkMissionWhen, parkShared } from './park.ts';
import { allows } from '../../../core/peaceful.ts';
import { missionAllowed, type Mission } from './index.ts';

export const UNFINISHED = 'activities.unfinished';
export const SHELF = 'activities.unfinished.kept';

interface Save { money: number; flags: Record<string, number | string | boolean>; waypoint?: [number, number] | null; save(): void }

const removed = new Map<string, Mission>();
const judges = new Set<(id: string) => boolean>();
export const noteRemoved = (m: Mission) => { removed.set(m.id, m); };
export const removedOne = (id: string) => removed.get(id);
export const judgeSaves = (f: (id: string) => boolean) => { judges.add(f); };

export function idAllowed(id: string): boolean {
  if (allows('mission')) return true;
  if (removed.has(id) || !missionAllowed(id)) return false;
  for (const f of judges) if (!f(id)) return false;
  return true;
}

function read(raw: unknown): { id: string; title?: string } | null {
  if (typeof raw !== 'string') return null;
  try { const k = JSON.parse(raw) as { id?: unknown; title?: string } | null; return typeof k?.id === 'string' ? (k as { id: string; title?: string }) : null; } catch { return null; }
}

function putAside(s: Save) {
  const f = s.flags;
  if (parkShared(s, UNFINISHED)) { s.save(); return; }
  if (parkedAt(s, UNFINISHED) === undefined || f[SHELF] === undefined) f[SHELF] = f[UNFINISHED];
  delete f[UNFINISHED];
  s.save();
}

export const parkUnfinished = () => parkMissionWhen((k, v) => {
  if (k !== UNFINISHED) return false;
  const r = read(v);
  return !!r && !idAllowed(r.id);
}, true);

export function settleUnfinished(s: Save | undefined, allowed: (id: string) => boolean = idAllowed) {
  if (!s?.flags) return;
  const f = s.flags, now = read(f[UNFINISHED]), key = `activities.${CAST_KEY}`;
  if (f[key] !== undefined) {
    const cast = JSON.stringify(restoreCast(f[key]));
    if (cast !== f[key]) { f[key] = cast; s.save(); }
  }
  if (!allows('mission') && f[SHELF] !== undefined && f[UNFINISHED] === undefined && parkedAt(s, UNFINISHED) === undefined) {
    f[UNFINISHED] = f[SHELF];
    if (parkShared(s, UNFINISHED)) { delete f[SHELF]; s.save(); } else delete f[UNFINISHED];
  }
  if (now && !allows('mission') && !allowed(now.id)) {
    putAside(s);
  } else if (f[SHELF] !== undefined && f[UNFINISHED] === undefined) {
    const kept = read(f[SHELF]);
    if (!kept || !allowed(kept.id)) return;
    f[UNFINISHED] = f[SHELF];
    delete f[SHELF];
    s.save();
  }
}

export function keepProgress(s: Save | undefined, end: () => void) {
  if (!s?.flags) { end(); return; }
  const money = s.money, before = { ...s.flags };
  try { end(); } finally {
    let lost = false;
    if (s.money < money) { s.money = money; lost = true; }
    for (const [k, v] of Object.entries(before)) {
      if (!k.startsWith('activities.') || k === UNFINISHED || k === SHELF) continue;
      const w = s.flags[k];
      if (w === v) continue;
      const worse = typeof v === 'number' && typeof w === 'number' ? (k.startsWith('activities.best.') ? w > v : w < v) : true;
      if (worse) { s.flags[k] = v; lost = true; }
    }
    if (lost) s.save();
  }
}

export function shelve(s: Save, id: string): boolean {
  if (allows('mission') || idAllowed(id) || s.flags[UNFINISHED] === undefined) return false;
  putAside(s);
  return true;
}

export function shelveRefused(s: Save): boolean {
  if (allows('mission') || s.flags[UNFINISHED] === undefined) return false;
  putAside(s);
  return true;
}
