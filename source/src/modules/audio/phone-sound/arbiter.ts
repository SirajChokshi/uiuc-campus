import { GAPS, type Cue } from './cues.ts';

const WEIGHT: Partial<Record<Cue, number>> = {
  move: 0, tap: 1, toggle: 2, back: 2, open: 3, lock: 3, unlock: 4, shutter: 5, send: 5, error: 6, success: 6, pay: 7,
};
const ALERTS: ReadonlySet<Cue> = new Set(['notify', 'receive']);
const SAME = 0.06;
const AFTER_SEND = 0.3;
const RUN = 0.25, FLOOR = 0.6;
const CHAT = 6, CHAT_LEVEL = 0.7;

export interface Heard { cue: Cue; level: number; delay: number }

export class Arbiter {
  private last = new Map<Cue | 'alert', number>();
  private gesture = { at: -Infinity, weight: 0 };
  private run = 1;

  choose(asked: readonly Cue[], now: number): Heard[] {
    const out: Heard[] = [];
    let top: Cue | null = null, alert: Cue | null = null;
    for (const c of asked) {
      if (ALERTS.has(c)) { if (!alert || c === 'receive') alert = c; }
      else if (!top || WEIGHT[c]! >= WEIGHT[top]!) top = c;
    }
    if (top) {
      const h = this.answer(top, now);
      if (h) out.push(h);
    }
    if (alert) {
      const since = now - (this.last.get('alert') ?? -Infinity);
      if (since >= GAPS[alert]) {
        this.last.set('alert', now);
        const sent = now - (this.last.get('send') ?? -Infinity);
        out.push({ cue: alert, level: since < CHAT ? CHAT_LEVEL : 1, delay: Math.max(0, AFTER_SEND - sent) });
      }
    }
    return out;
  }

  private answer(c: Cue, now: number): Heard | null {
    const w = WEIGHT[c]!, g = this.gesture, since = now - (this.last.get(c) ?? -Infinity);
    if (since < GAPS[c]) return null;
    if (now - g.at < SAME && w < g.weight) return null;
    this.last.set(c, now);
    this.gesture = { at: now, weight: w };
    let level = 1;
    if (w <= 2) { this.run = since < RUN ? Math.max(FLOOR, this.run * 0.9) : 1; level = this.run; }
    return { cue: c, level, delay: 0 };
  }
}
