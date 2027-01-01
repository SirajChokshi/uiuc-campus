
export interface Box { left: number; top: number; right: number; bottom: number }
export type Dir = 'up' | 'down' | 'left' | 'right';

export const isVert = (d: Dir) => d === 'up' || d === 'down';
export const signOf = (d: Dir) => (d === 'down' || d === 'right' ? 1 : -1);
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

interface Span { a0: number; a1: number; c0: number; c1: number }
function span(b: Box, d: Dir): Span {
  switch (d) {
    case 'down': return { a0: b.top, a1: b.bottom, c0: b.left, c1: b.right };
    case 'up': return { a0: -b.bottom, a1: -b.top, c0: b.left, c1: b.right };
    case 'right': return { a0: b.left, a1: b.right, c0: b.top, c1: b.bottom };
    case 'left': return { a0: -b.right, a1: -b.left, c0: b.top, c1: b.bottom };
    default: { const never: never = d; return never; }
  }
}
const mid = (a: number, b: number) => (a + b) / 2;
const overlap = (a0: number, a1: number, b0: number, b1: number) => Math.min(a1, b1) - Math.max(a0, b0);
const inside = (i: Box, o: Box) => i.left >= o.left - 1 && i.right <= o.right + 1 && i.top >= o.top - 1 && i.bottom <= o.bottom + 1
  && (o.right - o.left) * (o.bottom - o.top) > (i.right - i.left) * (i.bottom - i.top) * 1.2;

export function nearest(from: Box, boxes: readonly Box[], d: Dir, anchor?: number): number {
  const vert = isVert(d), f = span(from, d);
  const len = f.a1 - f.a0, wide = f.c1 - f.c0;
  const col = vert && anchor !== undefined && anchor >= f.c0 && anchor <= f.c1 ? anchor : mid(f.c0, f.c1);
  let best = -1, low = Infinity;
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    if (b.right - b.left <= 0 && b.bottom - b.top <= 0) continue;
    const s = span(b, d), blen = s.a1 - s.a0, bwide = s.c1 - s.c0;
    const along = mid(s.a0, s.a1) - mid(f.a0, f.a1);
    const gap = s.a0 - f.a1;
    const cross = overlap(f.c0, f.c1, s.c0, s.c1), off = Math.max(0, -cross);
    const shared = overlap(f.a0, f.a1, s.a0, s.a1);
    let score: number;

    if (inside(b, from)) {
      score = d === 'down' ? -1000 + (s.a0 - f.a0) + (s.c0 - f.c0) * 0.01 : Infinity;
      if (score < low) { low = score; best = i; }
      continue;
    }
    if (inside(from, b)) {
      score = d === 'up' ? 50000 + (b.right - b.left) * (b.bottom - b.top) * 0.001 : Infinity;
      if (score < low) { low = score; best = i; }
      continue;
    }

    if (vert) {
      if (along < 2 && gap < -1) continue;
      if (shared > Math.min(len, blen) * 0.5 && cross <= Math.min(wide, bwide) * 0.25) continue;
      if (shared > Math.min(len, blen) * 0.6) continue;
      if (along < 4 && gap < 0) continue;
      const dist = Math.max(0, gap);
      const drift = Math.abs(mid(s.c0, s.c1) - col);
      const miss = col < s.c0 ? s.c0 - col : col > s.c1 ? col - s.c1 : 0;
      score = dist + off * 0.35 + miss * 0.25 + Math.min(drift, 400) * 0.08 + (s.a0 - f.a1) * 0.001;
      if (off > 0) score += 6;
    } else {
      if (along < 4) continue;
      if (shared > Math.min(len, blen) * 0.5) continue;
      const reach = Math.max(16, Math.min(wide, bwide) * 0.5);
      if (off > reach) continue;
      if (off > 0 && gap < 0) continue;
      const drift = Math.abs(mid(s.c0, s.c1) - col);
      score = Math.max(0, gap) + off * 4 + drift * 0.3 + (cross <= 0 ? 40 : 0);
    }
    if (score < low) { low = score; best = i; }
  }
  if (d === 'up' && best >= 0) {
    let host = -1;
    boxes.forEach((b, i) => { if (inside(from, b) && (host < 0 || inside(b, boxes[host]))) host = i; });
    if (host >= 0 && !inside(boxes[best], boxes[host])) return host;
  }
  if (d === 'up' && best >= 0 && low < 50000) {
    const o = boxes[best];
    let inner = -1, near = Infinity;
    boxes.forEach((b, i) => {
      if (i === best || !inside(b, o) || b.bottom > from.top + 4) return;
      const k = from.top - b.bottom + Math.abs(mid(b.left, b.right) - col) * 0.1 + b.left * 0.05;
      if (k < near) { near = k; inner = i; }
    });
    if (inner >= 0) return inner;
  }
  return best;
}

export function carry(anchor: number | undefined, from: Box, to: Box, d: Dir): number {
  const c = mid(to.left, to.right);
  if (!isVert(d)) return c;
  const a = anchor !== undefined && anchor >= from.left && anchor <= from.right ? anchor : mid(from.left, from.right);
  const wider = to.right - to.left > (from.right - from.left) * 1.5;
  return wider && a >= to.left && a <= to.right ? a : c;
}

export function entry(boxes: readonly Box[], x: number, d: 'up' | 'down'): number {
  if (!boxes.length) return -1;
  const y = d === 'down' ? Math.min(...boxes.map((b) => b.top)) - 10 : Math.max(...boxes.map((b) => b.bottom)) + 10;
  return nearest({ left: x - 1, right: x + 1, top: y - 1, bottom: y + 1 }, boxes, d);
}

export interface Axis { at: number; size: number; max: number; inset0?: number; inset1?: number }

export const viewOf = (v: Axis) => ({ lo: v.at + (v.inset0 ?? 0), hi: v.at + v.size - (v.inset1 ?? 0) });

export function revealAt(v: Axis, a: number, b: number, o: { margin?: number; first?: boolean; last?: boolean } = {}): number {
  const m = o.margin ?? 16, { lo, hi } = viewOf(v), room = hi - lo;
  if (v.max <= 0) return 0;
  let to = v.at;
  if (b - a + m * 2 > room) {
    const seen = overlap(a, b, lo, hi);
    if (seen < room * 0.5) to = v.at + (a - m - lo);
  } else if (a - m < lo) to = v.at - (lo - (a - m));
  else if (b + m > hi) to = v.at + (b + m - hi);
  const near = Math.min(room * 0.6, 260);
  if (o.first && to > 0 && to <= near && b + m <= v.size - (v.inset1 ?? 0)) to = 0;
  if (o.last && to < v.max && v.max - to <= near * 0.6 && a - m >= v.max + (v.inset0 ?? 0)) to = v.max;
  return clamp(to, 0, v.max);
}

export const pageStep = (v: Axis) => { const { lo, hi } = viewOf(v); return Math.round(clamp((hi - lo) * 0.4, 60, 240)); };

export type Step = { kind: 'move' } | { kind: 'scroll'; to: number } | { kind: 'leave' };

export function plan(v: Axis, sign: 1 | -1, from: readonly [number, number] | null, to: readonly [number, number] | null): Step {
  const { lo, hi } = viewOf(v), room = hi - lo, step = pageStep(v);
  const left = sign > 0 ? v.max - v.at : v.at;
  const by = (n: number): Step => {
    let k = Math.min(n, left);
    if (left - k < 48) k = left;
    return { kind: 'scroll', to: clamp(v.at + sign * k, 0, v.max) };
  };
  const can = left > 1;
  const beyond = (p: number) => (sign > 0 ? p - hi : lo - p);
  const far = (r: readonly [number, number]) => (sign > 0 ? r[1] : r[0]);
  const near = (r: readonly [number, number]) => (sign > 0 ? r[0] : r[1]);

  if (from && can && from[1] - from[0] > room * 0.8 && beyond(far(from)) > 24) return by(Math.min(step, beyond(far(from)) + 16));

  if (!to) return can && left > 4 ? by(step) : { kind: 'leave' };
  if (!can) return { kind: 'move' };

  const out = beyond(near(to));
  const gap = from ? (near(to) - far(from)) * sign : out + room;
  const slack = Math.max(120, room * 0.3);
  if (out > 0 && gap > slack) {
    const need = beyond(far(to)) + 16;
    if (out <= step * 0.5 && gap <= room * 0.6) return { kind: 'move' };
    return by(Math.min(step, Math.max(need, 40)));
  }
  return { kind: 'move' };
}

export function glide(at: number, to: number, dt: number, rate = 16): number {
  const n = at + (to - at) * (1 - Math.exp(-rate * Math.min(dt, 0.1)));
  return Math.abs(to - n) < 0.5 ? to : n;
}

export interface Mark { key: string | null; label: string; zone: string; index: number }

export function restore(was: Mark, now: readonly Mark[]): number {
  if (!now.length) return -1;
  const closest = (ok: (m: Mark) => boolean) => {
    let best = -1, low = Infinity;
    now.forEach((m, i) => {
      if (!ok(m)) return;
      const d = Math.abs(m.index - was.index) + (m.zone === was.zone ? 0 : 10000);
      if (d < low) { low = d; best = i; }
    });
    return best;
  };
  if (was.key !== null) {
    const k = closest((m) => m.key === was.key);
    if (k >= 0) return k;
  } else if (was.label) {
    const here = now.findIndex((m) => m.zone === was.zone && m.index === was.index);
    if (here >= 0 && now[here].label === was.label) return here;
    const same = closest((m) => m.zone === was.zone && m.label === was.label && m.key === null);
    if (same >= 0) return same;
  }
  return closest((m) => m.zone === was.zone);
}
