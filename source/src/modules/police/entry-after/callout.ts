
const SHOW = 2.5;

interface Fight { taken: number; left: number; at: number; seen: number; open: boolean }
const fights = new WeakMap<object, Fight>();

interface Words { id: string; title: string; hint: string; key: 'jump' | 'sprint'; side: number; tone: 'danger' | 'chance'; fuse: number | null }

export function mark(status: object | undefined, now: number, taken: number, need: number, open = false) {
  if (!status) return;
  let f = fights.get(status);
  if (!f) fights.set(status, (f = { taken: 0, left: need, at: -99, seen: now, open }));
  if (taken > f.taken) f.at = now;
  f.taken = taken; f.left = need - taken; f.seen = now; f.open = open;
}

export function unmark(status: object | undefined) { if (status) fights.delete(status); }

const live = (status: object, now: number) => { const f = fights.get(status); return f && now - f.seen < 0.5 && now >= f.seen - 0.5 ? f : undefined; };

export function fightNote(status: object, now: number) {
  const f = live(status, now);
  return !f || f.open || !f.taken ? '' : `${Math.max(1, f.left)} grab${f.left > 1 ? 's' : ''} left before arrest`;
}

export function fightCall(status: object, now: number, arrest: number): Words | null | undefined {
  const f = live(status, now);
  if (!f) return undefined;
  if (f.open) return { id: 'fight-open', title: 'Officer down!', hint: 'Sprint away now', key: 'sprint', side: 0, tone: 'chance', fuse: null };
  if (arrest <= 0.01 || !f.taken) return null;
  if (f.left <= 1) return { id: 'fight-last', title: 'Last chance!', hint: 'Dodge or get caught', key: 'jump', side: 0, tone: 'danger', fuse: arrest };
  if (now - f.at > SHOW) return null;
  return { id: `fight-${f.left}`, title: 'Grabbed!', hint: 'Dodge their grabs', key: 'jump', side: 0, tone: 'danger', fuse: arrest };
}

export const fighting = (status: object, now: number) => !!live(status, now);
