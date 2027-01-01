import type { Street } from './layout.ts';

type Span = [number, number];
interface Piece { st: Street; back: boolean; at: number }

export const DASH = 3, CYCLE = 12;
export const DASH_W = 0.15;
const PAD = 0.5;

const held = (st: Street, k: number) => { const en = st.end[k]; return en.ctl !== 'none' || en.junction ? Math.max(en.stop, en.trim) : 0; };

function onward(st: Street, k: number) {
  const n = st.end[k].next;
  return n && n.st !== st && !held(st, k) && !held(n.st, n.end) && n.st.marked && !n.st.minor ? n : undefined;
}

function rhythm(a: number, b: number, out: Span[]) {
  for (let s = a + Math.min(4, Math.max(0, (b - a - DASH) / 2)); s < b - 1; s += CYCLE) out.push([s, Math.min(b, s + DASH)]);
}

const laid = new WeakMap<Street, Span[]>();

function walk(first: Street, k: number) {
  const out: Piece[] = [], seen = new Set<Street>();
  let st: Street | undefined = first, at = 0;
  while (st && !seen.has(st)) {
    seen.add(st); out.push({ st, back: k === 1, at }); at += st.e.line.len;
    const n = onward(st, 1 - k);
    st = n?.st; k = n?.end ?? 0;
  }
  return out;
}

function chain(from: Street) {
  const behind = walk(from, 1), head = behind[behind.length - 1], loop = !!onward(head.st, head.back ? 0 : 1);
  let pieces = loop ? walk(behind.reduce((p, q) => (q.st.e.i < p.st.e.i ? q : p)).st, 0) : walk(head.st, head.back ? 0 : 1);
  if (!loop && pieces.filter((p) => p.back).length * 2 > pieces.length) { const tail = pieces[pieces.length - 1]; pieces = walk(tail.st, tail.back ? 0 : 1); }
  const first = pieces[0], last = pieces[pieces.length - 1];
  let cur = held(first.st, first.back ? 1 : 0);
  const end = last.at + last.st.e.line.len - held(last.st, last.back ? 0 : 1);
  const along = (p: Piece, s: number) => p.at + (p.back ? p.st.e.line.len - s : s);
  const stops: Span[] = [];
  for (const p of pieces) for (const c of p.st.cross) if (c.style !== 'none') { const s = along(p, c.s); stops.push([s - c.w / 2 - PAD, s + c.w / 2 + PAD]); }
  stops.sort((x, y) => x[0] - y[0]);
  const all: Span[] = [];
  for (const [a, b] of stops) { if (Math.min(end, a) > cur) rhythm(cur, Math.min(end, a), all); cur = Math.max(cur, b); }
  if (end > cur) rhythm(cur, end, all);
  for (const p of pieces) {
    const len = p.st.e.line.len, own: Span[] = [];
    for (const [a, b] of all) {
      const x = Math.max(a - p.at, 0), y = Math.min(b - p.at, len);
      if (y > x) own.push(p.back ? [len - y, len - x] : [x, y]);
    }
    laid.set(p.st, p.back ? own.reverse() : own);
  }
}

export function dashes(st: Street, runs: Span[]): Span[] {
  let own = laid.get(st);
  if (own) return own;
  if (onward(st, 0) || onward(st, 1)) { chain(st); return laid.get(st)!; }
  own = [];
  for (const [a, b] of runs) rhythm(a, b, own);
  laid.set(st, own);
  return own;
}

export function hasEdgeLine(st: Street, si: number, left: number, right: number) {
  const hw = st.e.hw;
  if (st.bikes[si] || st.park[si] || (st.e.rank < 5 && hw - Math.max(-left, right) <= 1.5)) return false;
  return !st.side[si].curb || hw - (si ? right : -left) >= 0.5;
}
