

export const MOST_QUEUED = 128, MOST_HELD = 64;
export const MOST_WAITING = 32;

interface Waiting { fam: string; o: { at?: unknown; force?: boolean } }

const VITAL = new Set(['stinger', 'cue', 'money', 'reward', 'collect', 'ui']);
const rank = (q: Waiting) => (VITAL.has(q.fam) ? 3 : q.o.at ? 0 : 1) + (q.o.force ? 0.5 : 0);

export function enqueue<T extends Waiting>(list: T[], q: T, most: number) {
  if (list.length >= most) {
    let at = -1, low = rank(q);
    for (let i = 0; i < list.length; i++) { const r = rank(list[i]); if (r < low || (at < 0 && r === low)) { at = i; low = r; } }
    if (at < 0) return;
    list.splice(at, 1);
  }
  list.push(q);
}

export function keepLatest<T>(list: T[], x: T, most = MOST_WAITING) {
  if (list.length >= most) list.splice(0, list.length - most + 1);
  list.push(x);
}

let warned = 0;
export function apart(f: () => void) {
  try { f(); } catch (e) { if (warned++ < 3) console.warn('[audio]', e); }
}
