
import { isOwed, type Candidate } from '../budget.ts';

interface Cost { tris: number; calls: number }
export interface Viewed extends Candidate { slots: Map<number, { p: Cost & { outdoors?: unknown } }>; hidden: boolean; inset?: unknown }

export const VIEW = {
  memory: 0.1,
  keep: 0.85,
  room: 1.1,
  bridge: 3,
  bridged: 500000,
  beside: 30,
  whole: 350000,
};

function weight(h: Viewed, k: number) {
  const l = h.levels[k];
  let m = l.mb || 0;
  if (l.images) for (const v of l.images.values()) m += v;
  return m;
}

function endOf(h: Viewed) {
  for (let k = h.levels.length - 1; k >= 0; k--) if (!h.broken?.has(k)) return k;
  return -1;
}

function middle(h: Viewed, end: number) {
  let any = -1;
  for (let k = end - 1; k > 0 && k >= h.want; k--) {
    if (h.slots.has(k)) return k;
    if (any < 0 && !h.broken?.has(k) && h.levels[k]?.tris > 0) any = k;
  }
  return any;
}

function beside<H extends Viewed>(live: H[], had: (h: H) => number) {
  let best: H | undefined, r = Infinity;
  for (const h of live) {
    if (h.want < 0 || h.hidden || h.inset || h.levels.length < 2) continue;
    const kept = had(h) === 0, k = (h.d + 20) * (kept ? VIEW.keep : 1);
    if (k < r && h.d < VIEW.beside * (kept ? VIEW.room : 1)) { best = h; r = k; }
  }
  const p = best?.want === 0 ? best.slots.get(0)?.p : undefined;
  return p && p.tris <= VIEW.whole ? best : undefined;
}

export function pickView<H extends Viewed>(live: H[], extra: Cost, within: number, goals: WeakMap<H, number>, memory: number, again: boolean, top = false) {
  const missing: [H, number][] = [];
  let { tris, calls } = extra, mb = memory * VIEW.memory;
  const had = (h: H) => { const g = again ? goals.get(h) : undefined; return g !== undefined && g < endOf(h) ? g : -1; };
  const whole = top ? beside(live, had) : undefined;
  const rank = (h: H) => (h.d + 20) * (had(h) >= 0 ? VIEW.keep : 1);
  const order = live.filter((h) => h.want >= 0).map((h) => ({ h, r: rank(h), was: had(h) })).sort((a, b) => a.r - b.r);
  for (const { h, was } of order) {
    if (h === whole) { goals.set(h, 0); continue; }
    const end = endOf(h);
    let goal = end < 0 ? h.levels.length - 1 : end;
    const base = h.slots.get(end)?.p;
    if (isOwed(h) && h.want < end && !h.hidden && !h.inset) {
      const k = middle(h, end);
      if (k < 0 || (!h.slots.has(k) && !(memory > 0) && k !== h.want)) { goals.set(h, h.want); continue; }
      const p: Cost = h.slots.get(k)?.p ?? h.levels[k], e: Cost = base ?? h.levels[end];
      tris -= p.tris - e.tris; calls -= p.calls - e.calls;
      if (k !== h.want) { mb -= weight(h, k); if (!h.slots.has(k)) missing.push([h, k]); }
      goals.set(h, k);
      continue;
    }
    if (base && !h.hidden && !h.inset && h.d < within * (was >= 0 ? VIEW.room : 1)) {
      const k = middle(h, end), p: Cost | undefined = k < 0 ? undefined : h.slots.get(k)?.p ?? h.levels[k];
      if (p) {
        const t = p.tris - base.tris, c = p.calls - base.calls, room = was === k ? VIEW.room : 1;
        const own = k !== h.want, m = own && memory > 0 ? weight(h, k) : 0;
        const can = h.slots.has(k) || memory > 0;
        if (can && t <= tris * room && c <= calls * room && m <= mb * room) {
          tris -= t; calls -= c; mb -= m; goal = k;
          if (own && !h.slots.has(k)) missing.push([h, k]);
        }
      }
    }
    goals.set(h, goal);
  }
  return missing;
}

export class Bridge<H extends Viewed> {
  private waited = new Map<H, number>();
  private on = new Set<H>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private last = 0;
  private redo: () => void;
  private now: () => number;
  constructor(redo: () => void, now = () => performance.now() / 1000) { this.redo = redo; this.now = now; }

  plan(missing: [H, number][]) {
    const t = this.now();
    const dt = Math.min(Math.max(0, t - this.last), STEP * 2);
    this.last = t;
    for (const h of this.on) this.waited.set(h, this.waited.get(h)! + dt);
    let left = VIEW.bridged;
    this.on.clear();
    for (const [h] of missing) {
      const p = h.shown === 0 ? h.slots.get(0)?.p : undefined;
      if (!p || p.tris > left) continue;
      const w = this.waited.get(h) ?? 0;
      this.waited.set(h, w);
      if (w >= VIEW.bridge) continue;
      left -= p.tris; this.on.add(h);
    }
    clearTimeout(this.timer);
    if (this.on.size) this.timer = setTimeout(this.redo, STEP * 1000);
  }

  holds(h: H) { return this.on.has(h) || isOwed(h); }
  clear() { clearTimeout(this.timer); this.waited.clear(); this.on.clear(); }
}
const STEP = 0.5;
