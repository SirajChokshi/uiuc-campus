import type { XZ } from '../../../core/data.ts';

export type Pt = [number, number];
export type TripKind = 'bus' | 'wait' | 'travel' | 'home' | 'mission' | 'recover' | 'arrest' | 'rest';

export interface Trip {
  kind: TripKind;
  title?: string;
  kicker?: string;
  detail?: string;
  from?: XZ;
  fromName?: string;
  place?: string;
  to?: XZ;
  path?: readonly XZ[];
  stops?: readonly { name: string; at: XZ }[];
  minutes?: number;
  arrives?: number;
  color?: string;
  line?: { short: string; color: string; text?: string };
  note?: { kicker: string; title?: string; text: string };
  icon?: string;
  done?: string;
  brisk?: boolean;
}

export interface TripCover {
  progress(f: number, label?: string): void;
  cancel(): void;
  readonly lifting: Promise<void>;
}

export const KICKER: Record<TripKind, string> = {
  bus: 'On the bus', wait: 'Waiting for the bus', travel: 'Fast travel', home: 'Heading home',
  mission: 'On your way', recover: 'Back on your feet', arrest: 'Out of custody', rest: '',
};
export const DONE: Record<TripKind, string> = {
  bus: 'Arrived', wait: 'Bus approaching', travel: 'Arrived', home: 'Welcome home',
  mission: 'Ready to go', recover: 'Feeling better', arrest: 'Free to go', rest: '',
};

export type Words = readonly [string, string, string, string];
export const PAUSE: Words = ['Just a moment', 'On your way', 'Getting close', 'Almost there'];
export const WORDS: Record<TripKind, Words> = {
  bus: ['Leaving the stop', 'Riding along', 'Watch for your stop', 'Pulling in now'],
  wait: ['Keeping an eye out', 'Passing the time', 'Watching down the road', 'There it is'],
  travel: ['Heading out', 'Making your way over', 'Just around the corner', 'Almost there'],
  home: ['Heading back', 'Making your way home', 'Digging out your keys', 'At the door'],
  mission: ['Getting ready', 'Making your way over', 'Just around the corner', 'Almost there'],
  recover: ['Coming to', 'Coming to', 'Catching your breath', 'Getting your bearings'],
  arrest: ['Waiting it out', 'Sorting the paperwork', 'Getting your things back', 'Buzzing you out'],
  rest: PAUSE,
};

const clamp01 = (v: number) => (v > 0 ? (v < 1 ? v : 1) : 0);
const gap = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0] - b[0], a[1] - b[1]);


export const PATIENCE = 0.45;
export const DOOR_PATIENCE = 0.75;
export const GIVE_UP = 30;
export const GIVE_UP_MAX = 75;
export const NEAR = 25, FAR = 150;
export const LINGER = 1.5, BEAT = 0.4;

export const isBrisk = (t: Trip) => !!t.brisk || t.kind === 'recover';

export const overdue = (held: number, idle: number) => idle > GIVE_UP || held > GIVE_UP_MAX;

export interface Pace { length: number; at(t: number): number; when(f: number): number }

function pace(length: number, at: (t: number) => number): Pace {
  return {
    length, at,
    when(f) {
      if (f <= at(0)) return 0;
      let lo = 0, hi = length;
      for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (at(m) < f) lo = m; else hi = m; }
      return hi;
    },
  };
}
const smooth = (u: number) => { u = clamp01(u); return u * u * (3 - 2 * u); };

export function cruise(lead: number, run: number, knee = 0.8, tail = 24): Pace {
  const length = lead + run + tail, rest = 0.95 - knee;
  return pace(length, (t) => {
    const u = t - lead;
    if (u <= 0) return 0;
    if (u < run) { const v = u / run; return knee * (v < 0.5 ? 2 * v * v : 1 - 2 * (1 - v) ** 2) * 0.85 + knee * 0.15 * v; }
    const k = (u - run) / (tail / 5);
    return knee + rest * (1 - Math.exp(-k));
  });
}

export function finish(from: number, length: number): Pace {
  return pace(Math.max(0.01, length), (t) => { const u = clamp01(t / Math.max(0.01, length)); return from + (1 - from) * (1 - (1 - u) ** 2); });
}

export const dash = (lead: number, run: number): Pace => pace(lead + run, (t) => smooth((t - lead) / run));

export function holdFor(shown: number, progress: number) {
  const move = Math.min(0.9, 0.18 + (1 - progress) * 0.9);
  const hold = Math.max(BEAT, Math.min(LINGER, LINGER - shown), move + 0.15);
  return { hold, move: Math.min(hold - 0.15, Math.max(move, hold - 0.35)) };
}


export class Gauge {
  value = 0;
  known = false;
  stage = 0;
  private built = 0;
  private rest = 0;
  private peak = 0;
  private loading = false;
  private runs = 0;
  private own = false;
  private stream = -1;
  exact = false;
  private src: 'out' | 'in' | '' = '';
  private base = 0;
  private last = 0;
  private busy = 0;

  begin() {
    this.busy++;
    this.runs++;
    if (this.runs > 1) return;
    this.loading = true;
  }
  settled(f: number) {
    if (this.exact || this.runs !== 1 || this.own) return;
    if (f < 0.8) this.built = f / 0.8;
    else { this.built = 1; this.rest = (f - 0.8) / 0.2; }
    this.mix();
  }
  pending(n: number) {
    if (this.exact || !this.loading || this.runs !== 1 || this.own) return;
    if (n > this.peak) this.peak = n;
    if (this.peak > 0) { this.stream = 1 - n / this.peak; this.mix(); }
  }
  end() {
    this.busy--;
    if (!this.exact) { if (this.runs === 1) { this.loading = false; if (this.known && !this.own) { this.stage = 3; this.grow(0.97); } } return; }
    if (!this.busy && this.src === 'out') { this.src = ''; if (!this.own) { this.stage = 3; this.grow(0.99); } }
  }
  get settling() { return this.busy > 0; }
  follow(inside: number | null, outside: number | null) {
    if (this.own) return;
    const src = inside !== null ? 'in' : outside !== null ? 'out' : '';
    if (!src) { if (this.src === 'in') this.src = ''; return; }
    const f = inside ?? outside!;
    if (src !== this.src || f < this.last) { this.src = src; this.base = this.value; }
    this.last = f;
    this.known = true;
    this.grow(Math.min(0.99, this.base + (1 - this.base) * f));
  }
  set(f: number) {
    if (!Number.isFinite(f)) return;
    this.own = this.known = true; this.grow(clamp01(f));
  }
  private grow(v: number) {
    this.value = Math.max(this.value, v);
    this.stage = Math.max(this.stage, this.value < 0.4 ? 1 : this.value < 0.95 ? 2 : 3);
  }
  private mix() {
    this.known = true;
    const v = this.stream >= 0 ? 0.45 * this.built + 0.45 * this.stream + 0.05 * this.rest : 0.6 * this.built + 0.3 * this.rest;
    this.grow(v);
  }
}


export function lengths(pts: readonly Pt[]) {
  const c = [0];
  for (let i = 1; i < pts.length; i++) c.push(c[i - 1] + gap(pts[i - 1], pts[i]));
  return c;
}

export function pointAt(pts: readonly Pt[], cum: readonly number[], s: number): Pt {
  const n = pts.length;
  if (n === 1 || s <= 0) return [pts[0][0], pts[0][1]];
  if (s >= cum[n - 1]) return [pts[n - 1][0], pts[n - 1][1]];
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= s) lo = m; else hi = m; }
  const u = (s - cum[lo]) / (cum[hi] - cum[lo] || 1);
  return [pts[lo][0] + (pts[hi][0] - pts[lo][0]) * u, pts[lo][1] + (pts[hi][1] - pts[lo][1]) * u];
}

export function along(pts: readonly Pt[], cum: readonly number[], p: Pt, after = 0) {
  let best = Infinity, at = after;
  for (let i = 0; i < pts.length - 1; i++) {
    if (cum[i + 1] < after) continue;
    const [ax, az] = pts[i], dx = pts[i + 1][0] - ax, dz = pts[i + 1][1] - az, l2 = dx * dx + dz * dz || 1e-9;
    const u = clamp01(((p[0] - ax) * dx + (p[1] - az) * dz) / l2), d = Math.hypot(ax + dx * u - p[0], az + dz * u - p[1]);
    if (d < best - 1) { best = d; at = Math.max(after, cum[i] + (cum[i + 1] - cum[i]) * u); }
  }
  return at;
}

function douglas(pts: readonly Pt[], tol: number): Pt[] {
  const n = pts.length, keep = new Uint8Array(n), todo: [number, number][] = [[0, n - 1]];
  keep[0] = keep[n - 1] = 1;
  while (todo.length) {
    const [a, b] = todo.pop()!;
    const [ax, ay] = pts[a], dx = pts[b][0] - ax, dy = pts[b][1] - ay, l2 = dx * dx + dy * dy;
    let far = tol, k = -1;
    for (let i = a + 1; i < b; i++) {
      const u = l2 ? clamp01(((pts[i][0] - ax) * dx + (pts[i][1] - ay) * dy) / l2) : 0, d = Math.hypot(ax + dx * u - pts[i][0], ay + dy * u - pts[i][1]);
      if (d > far) { far = d; k = i; }
    }
    if (k > 0) { keep[k] = 1; todo.push([a, k], [k, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}

export function simplify(pts: readonly Pt[], max = 32, tol = 0.8): Pt[] {
  const clean = pts.filter((p, i) => Number.isFinite(p[0] + p[1]) && (!i || gap(p, pts[i - 1]) > 0.01));
  if (clean.length < 3) return clean.length ? clean : [[0, 0]];
  let out = douglas(clean, tol);
  for (let i = 0; out.length - 1 > max && i < 24; i++) { tol *= 1.5; out = douglas(clean, tol); }
  return out;
}

export interface Rect { x: number; y: number; w: number; h: number }
export interface View { k: number; ox: number; oy: number }

export function frame(pts: readonly Pt[], r: Rect, kMax = 2.2): View {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const [x, z] of pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  const k = Math.max(0.04, Math.min(kMax, r.w / Math.max(1, x1 - x0), r.h / Math.max(1, z1 - z0)));
  return { k, ox: r.x + r.w / 2 - ((x0 + x1) / 2) * k, oy: r.y + r.h / 2 - ((z0 + z1) / 2) * k };
}

export function layout(w: number, h: number) {
  const u = Math.max(11, Math.min((w / 1280) * 16, (h / 720) * 16));
  const side = Math.max(20, 4.5 * u), foot = 6.5 * u, tall = w / h < 1.05;
  if (tall) return { u, side, foot, tall, col: { x: side, y: 0, w: w - 2 * side, h: h * 0.4 }, map: { x: side + 2 * u, y: 5 * u, w: w - 2 * side - 4 * u, h: Math.max(80, h * 0.5 - 7 * u) } };
  const colW = Math.min(w * 0.36, 30 * u), x = side + colW + 9 * u, y = h * 0.16;
  return { u, side, foot, tall, col: { x: side, y: 0, w: colW, h }, map: { x, y, w: Math.max(80, w - x - w * 0.12), h: Math.max(80, h - y - foot - 6 * u) } };
}

export const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

export function beside(p: Pt, w: number, h: number, route: readonly Pt[], taken: readonly Rect[], inside: Rect, pad = 18): Rect {
  const [x, y] = p, cands: Rect[] = [
    { x: x + pad, y: y - h / 2, w, h }, { x: x - pad - w, y: y - h / 2, w, h }, { x: x - w / 2, y: y - pad - h, w, h }, { x: x - w / 2, y: y + pad, w, h },
    { x: x + pad * 0.6, y: y - pad * 0.6 - h, w, h }, { x: x - pad * 0.6 - w, y: y - pad * 0.6 - h, w, h },
    { x: x + pad * 0.6, y: y + pad * 0.6, w, h }, { x: x - pad * 0.6 - w, y: y + pad * 0.6, w, h },
  ];
  const cum = lengths(route), total = cum[cum.length - 1];
  let best = cands[0], low = Infinity;
  cands.forEach((c, i) => {
    const r = { ...c, x: Math.max(inside.x, Math.min(inside.x + inside.w - w, c.x)), y: Math.max(inside.y, Math.min(inside.y + inside.h - h, c.y)) };
    let cost = i * 0.2 + gap([r.x, r.y], [c.x, c.y]) * 0.2;
    const grown = { x: r.x - 8, y: r.y - 8, w: w + 16, h: h + 16 };
    for (let s = 0; s <= 60; s++) { const q = pointAt(route, cum, (total * s) / 60); if (q[0] > grown.x && q[0] < grown.x + grown.w && q[1] > grown.y && q[1] < grown.y + grown.h) cost += 3; }
    for (const t of taken) if (overlaps(r, t)) cost += 400;
    if (overlaps(grown, { x: x - pad * 0.6, y: y - pad * 0.6, w: pad * 1.2, h: pad * 1.2 })) cost += Math.hypot(Math.max(r.x - x, 0, x - r.x - w), Math.max(r.y - y, 0, y - r.y - h)) < pad * 0.7 ? 200 : 0;
    if (cost < low) { low = cost; best = r; }
  });
  return best;
}

export function arc(a: XZ, b: XZ, n = 16): Pt[] {
  const dx = b[0] - a[0], dz = b[1] - a[1], out: Pt[] = [];
  const s = dx >= 0 ? -1 : 1;
  for (let i = 0; i <= n; i++) { const t = i / n, o = Math.sin(Math.PI * t) * 0.12 * s; out.push([a[0] + dx * t - dz * o, a[1] + dz * t + dx * o]); }
  return out;
}

export function sensible(r: readonly XZ[] | null | undefined, a: XZ, b: XZ) {
  if (!r || r.length < 2) return false;
  const d = gap(a, b), c = lengths(r as Pt[])[r.length - 1];
  return c < d * 2.6 + 250 && gap(r[0], a) < 200 && gap(r[r.length - 1], b) < 200;
}

export function pick(n: number, max: number) {
  if (n <= max) return Array.from({ length: n }, (_, i) => i);
  if (max <= 0) return [];
  return Array.from({ length: max }, (_, i) => Math.round(((i + 0.5) / max) * n - 0.5));
}


function rgb(c: string): number[] | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(c ?? '').trim());
  if (!m) return null;
  const h = m[1].length === 3 ? [...m[1]].map((q) => q + q).join('') : m[1], n = parseInt(h, 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
}
export function vivid(c: string | undefined, fallback = '#ff8a3d') {
  const v = c ? rgb(c) : null;
  if (!v) return fallback;
  let [r, g, b] = v;
  const top = Math.max(r, g, b);
  if (top - Math.min(r, g, b) < 40) return '#cfd9ea';
  if (top < 200) { const k = 200 / top; r *= k; g *= k; b *= k; }
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  if (lum < 125) { const t = Math.min(0.6, (125 - lum) / (255 - lum)); r += (255 - r) * t; g += (255 - g) * t; b += (255 - b) * t; }
  return `#${[r, g, b].map((q) => Math.round(Math.min(255, q)).toString(16).padStart(2, '0')).join('')}`;
}

export function splitTitle(s: string): [string, string] {
  const m = /^(.{4,}?)\s*\(([^()]{3,})\)\s*$/.exec(s);
  return m ? [m[1], m[2]] : [s, ''];
}
