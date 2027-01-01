import type { PhoneApp, WidgetSpec } from './api.ts';

export const COLS = 4;
export const MAX_BANDS = 5;
export const FRONT_BANDS = 2;
export type Step = 'up' | 'down' | 'left' | 'right';

export interface Metrics {
  w: number; h: number;
  icon: number;
  dx: number; dy: number;
  x: number; y: number;
  rows: number;
  dots: number;
  dock: { x: number; y: number; w: number; h: number; r: number };
  gap: number; line: number;
  bare?: number;
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export function metrics(w = 338, h = 722, top = 50, hasDock = true, dense = false): Metrics {
  w = w > 0 ? w : 338; h = h > 0 ? h : 722;
  const k = w / 393;
  const short = dense ? 1 : clamp((722 - h) / 60, 0, 1);
  const mix = (a: number, b: number) => Math.round(a + (b - a) * short);
  const icon = Math.round(clamp(65 * k, 44, 72)) - mix(0, 4);
  const dx = Math.round(91 * k);
  const x = Math.round((w - (dx * (COLS - 1) + icon)) / 2);
  const gap = mix(4, 3), line = 15;
  const foot = mix(19, 17);
  const dh = icon + mix(13, 11) * 2, side = Math.round(12 * k);
  const dock = { x: side, y: h - foot - dh, w: w - side * 2, h: dh, r: Math.round(dh * 0.4) };
  const floor = hasDock ? dock.y : h - foot - 6;
  const dots = floor - mix(34, 30);
  const y = top + mix(14, 10);
  const room = dots - 3 - y;
  const tail = icon + gap + line;
  const least = tail + 4, most = Math.round(dx * 1.1);
  let rows = dense ? 7 : 6;
  while (rows > 3 && (room - tail) / (rows - 1) < least) rows--;
  const dy = Math.floor(clamp((room - tail) / (rows - 1), least, most));
  const bare = dense && rows === 7 ? Math.min(12, 2 * dy - 10 - (dy + icon)) : undefined;
  return { w, h, icon, dx, dy, x, y, rows, dots, dock, gap, line, bare };
}

export interface Slot {
  key: string;
  id: string;
  kind: 'app' | 'small' | 'wide';
  page: number;
  col: number; row: number;
  cw: number; rh: number;
}

export interface Layout { pages: Slot[][]; dock: Slot[]; all: Map<string, Slot> }

export function widgetOf(a: PhoneApp): WidgetSpec | undefined {
  try { return a.widget || undefined; } catch { return undefined; }
}

export const isWide = (a: PhoneApp) => widgetOf(a)?.size === 'wide';
const rank = (a: PhoneApp) => widgetOf(a)?.order ?? 50;
const cost = (b: readonly PhoneApp[]) => (b.length > 1 || isWide(b[0]) ? 8 : 4);
const lone = (b: readonly PhoneApp[]) => cost(b) === 4;

export function bands(apps: readonly PhoneApp[], max = MAX_BANDS): PhoneApp[][] {
  const left = apps.filter((a) => widgetOf(a)).sort((a, b) => rank(a) - rank(b));
  const out: PhoneApp[][] = [];
  let single: PhoneApp[] | undefined;
  while (left.length) {
    const a = left.shift()!;
    if (isWide(a)) { out.push([a]); continue; }
    const i = left.findIndex((b) => !isWide(b));
    if (i < 0) single = [a]; else out.push([a, left.splice(i, 1)[0]]);
  }
  if (single) out.push(single);
  return out.slice(0, max);
}

export function frontBands(icons: number, rows: number, groups: readonly (readonly PhoneApp[])[]) {
  if (!groups.length) return 0;
  let n = 1, used = cost(groups[0]);
  while (n < Math.min(FRONT_BANDS, groups.length) && (n + 1) * 2 <= rows && used + cost(groups[n]) + icons <= rows * COLS) used += cost(groups[n++]);
  return n;
}

export function choose(roomy: Metrics, dense: Metrics, icons: number, groups: readonly (readonly PhoneApp[])[]) {
  return dense.rows > roomy.rows && frontBands(icons, dense.rows, groups) > frontBands(icons, roomy.rows, groups) ? dense : roomy;
}

export function layout(grid: readonly PhoneApp[], dock: readonly PhoneApp[], rows: number, groups = bands([...grid, ...dock])): Layout {
  const pages: Slot[][] = [];
  const front = frontBands(grid.length, rows, groups);
  let next = 0, band = 0;
  do {
    const page = pages.length, slots: Slot[] = [];
    const taken = new Set<number>();
    const count = page ? Math.min(groups.length - band, next < grid.length ? 1 : Math.max(1, Math.floor(rows / 2))) : front;
    for (let i = 0; i < count; i++) {
      const g = groups[band++], row = i * 2;
      g.forEach((a, j) => {
        const wide = isWide(a), col = j * 2, cw = wide ? 4 : 2;
        slots.push({ key: `w:${a.id}`, id: a.id, kind: wide ? 'wide' : 'small', page, col, row, cw, rh: 2 });
        for (let r = row; r < row + 2; r++) for (let c = col; c < col + cw; c++) taken.add(r * COLS + c);
      });
    }
    for (let n = 0; n < rows * COLS && next < grid.length; n++) {
      if (taken.has(n)) continue;
      const a = grid[next++];
      slots.push({ key: a.id, id: a.id, kind: 'app', page, col: n % COLS, row: Math.floor(n / COLS), cw: 1, rh: 1 });
    }
    pages.push(slots);
  } while (next < grid.length);
  const off = (COLS - dock.length) / 2;
  const low = dock.map((a, i): Slot => ({ key: a.id, id: a.id, kind: 'app', page: -1, col: off + i, row: rows, cw: 1, rh: 1 }));
  return { pages, dock: low, all: new Map([...pages.flat(), ...low].map((s) => [s.key, s])) };
}

export function rect(m: Metrics, s: Slot) {
  const x = m.x + s.col * m.dx;
  if (s.page < 0) return { x, y: m.dock.y + (m.dock.h - m.icon) / 2, w: m.icon, h: m.icon };
  return { x, y: m.y + s.row * m.dy, w: (s.cw - 1) * m.dx + m.icon, h: (s.rh - 1) * m.dy + m.icon + (s.rh > 1 ? m.bare ?? 0 : 0) };
}

const midX = (s: Slot) => s.col + s.cw / 2;
const midY = (s: Slot) => s.row + s.rh / 2;
const apart = (a0: number, a1: number, b0: number, b1: number) => Math.max(0, a0 - b1, b0 - a1);

function best(list: readonly Slot[], score: (s: Slot) => number): Slot | undefined {
  let out: Slot | undefined, low = Infinity;
  for (const s of list) { const v = score(s); if (v < low) { low = v; out = s; } }
  return out;
}

export function enter(l: Layout, page: number, from?: Slot, d?: Step): Slot | undefined {
  const list = l.pages[page] ?? [];
  if (!from) return list.find((s) => s.kind === 'app') ?? list[0] ?? l.dock[0];
  if (d === 'left' || d === 'right') {
    const edge = (s: Slot) => (d === 'right' ? s.col : COLS - s.col - s.cw);
    return best(list, (s) => apart(from.row, from.row + from.rh, s.row, s.row + s.rh) * 10 + edge(s) * 2 + Math.abs(midY(s) - midY(from)) * 0.1);
  }
  return best(list, (s) => apart(from.col, from.col + from.cw, s.col, s.col + s.cw) * 4 + apart(from.row, from.row + from.rh, s.row, s.row + s.rh) * 4 + Math.abs(midX(s) - midX(from)) + Math.abs(midY(s) - midY(from)));
}

export interface Move { slot: Slot; page: number }

export function step(l: Layout, from: Slot, d: Step, page: number, aim = midX(from)): Move | undefined {
  const here = [...(l.pages[page] ?? []), ...l.dock];
  if (d === 'left' || d === 'right') {
    const sign = d === 'right' ? 1 : -1;
    const ahead = here.filter((s) => s !== from && (midX(s) - midX(from)) * sign > 0.1 && apart(from.row, from.row + from.rh, s.row, s.row + s.rh) === 0 && (s.page < 0) === (from.page < 0));
    const hit = best(ahead, (s) => Math.abs(midX(s) - midX(from)) * 4 + Math.abs(s.row - from.row));
    if (hit) return { slot: hit, page };
    for (let p = page + sign; p >= 0 && p < l.pages.length; p += sign) {
      if (from.page < 0) return { slot: from, page: p };
      const to = enter(l, p, from, d);
      if (to) return { slot: to, page: p };
    }
    return undefined;
  }
  const sign = d === 'down' ? 1 : -1;
  const dist = (s: Slot) => (sign > 0 ? s.row - (from.row + from.rh) : from.row - (s.row + s.rh));
  const ahead = here.filter((s) => s !== from && dist(s) >= 0);
  const hit = best(ahead, (s) => {
    const off = Math.max(0, s.col - aim, aim - (s.col + s.cw));
    return dist(s) * 3 + off * 5 + Math.abs(midX(s) - aim) * 0.5;
  });
  return hit ? { slot: hit, page } : undefined;
}

export const aimOf = (s: Slot, prev?: number) => (prev !== undefined && prev > s.col && prev < s.col + s.cw && s.cw > 1 ? prev : midX(s));

export function recover(l: Layout, key: string | null, was: Slot | undefined, page: number): Slot | undefined {
  const same = key ? l.all.get(key) : undefined;
  if (same) return same;
  const p = clamp(page, 0, l.pages.length - 1);
  if (was) {
    if (was.page < 0 && l.dock.length) return best(l.dock, (s) => Math.abs(s.col - was.col));
    const near = enter(l, was.page < 0 ? p : Math.min(was.page, l.pages.length - 1), was);
    if (near) return near;
  }
  return enter(l, p);
}

export function settle(page: number, count: number, dx: number, v: number, w: number) {
  const far = Math.abs(dx) > w * 0.22 || (Math.abs(v) > 0.35 && Math.abs(dx) > 12 && Math.sign(v) === Math.sign(dx));
  return far ? clamp(page + (dx < 0 ? 1 : -1), 0, count - 1) : page;
}

export const drag = (page: number, count: number, dx: number) => ((page === 0 && dx > 0) || (page === count - 1 && dx < 0) ? dx * 0.3 : dx);

export const badgeText = (n: number) => (!(n > 0) ? '' : n > 99 ? '99+' : String(Math.floor(n)));

export function labelSize(name: string, room: number) {
  let em = 0;
  for (const ch of name) em += /[iljI.,'!|:; ]/.test(ch) ? 0.3 : /[mwMW@]/.test(ch) ? 0.88 : /[A-Z0-9]/.test(ch) ? 0.68 : /[frt]/.test(ch) ? 0.38 : ch.charCodeAt(0) > 0x2e80 ? 1 : 0.57;
  return clamp(Math.floor((room / Math.max(em, 1)) * 4) / 4, 10.5, 12);
}

export const fit = (need: number, have: number) => (have <= 0 || need <= have + 1 ? 1 : Math.max(0.72, Math.floor((have / need) * 100) / 100));
