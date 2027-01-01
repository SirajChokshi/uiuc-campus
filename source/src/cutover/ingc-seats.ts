
const MOST_CROSSINGS = 64;
const PAIR_SLOTS = 512;
const MOST_CELLS = 8192;
const MOST_SHAPES = 2;

export const EMPTY: never[] = [];
export const span = new Float64Array(2);
export const byLo = (p: { lo: number }, q: { lo: number }) => p.lo - q.lo;

interface Crossing { t: number; lo: number; hi: number }
const crossings: Crossing[] = [];
const crossed: Crossing[] = [];
let count = 0;

export function crossStart() { count = 0; }
export function cross(t: number, lo: number, hi: number) {
  const c = crossings[count];
  if (c) { c.t = t; c.lo = lo; c.hi = hi; } else crossings[count] = { t, lo, hi };
  count++;
}
export function crossEnd(): Crossing[] {
  crossed.length = count;
  for (let i = 0; i < count; i++) crossed[i] = crossings[i];
  return crossed;
}
export function crossDone() {
  if (crossings.length > MOST_CROSSINGS) { crossings.length = MOST_CROSSINGS; crossed.length = 0; }
}

type Pair = [number, boolean];
const pairs: (Pair | undefined)[] = new Array(PAIR_SLOTS);
const bits = new Float64Array(1), halves = new Int32Array(bits.buffer);

export function pair(y: number, floor: boolean): Pair {
  bits[0] = y;
  const i = (Math.imul(halves[0] ^ halves[1], 0x9e3779b1) >>> 23) ^ (floor ? 1 : 0);
  const p = pairs[i];
  if (p && p[1] === floor && Object.is(p[0], y)) return p;
  return (pairs[i] = [y, floor]);
}

const columns: (Pair[] | undefined)[] = new Array(PAIR_SLOTS);

export function column(out: Pair[]): Pair[] {
  let h = out.length;
  for (let k = 0; k < out.length; k++) { bits[0] = out[k][0]; h = Math.imul(h ^ halves[0] ^ halves[1], 0x9e3779b1); }
  const i = h >>> 23, c = columns[i];
  if (c && c.length === out.length) {
    let k = 0;
    while (k < c.length && c[k][1] === out[k][1] && Object.is(c[k][0], out[k][0])) k++;
    if (k === c.length) return c;
  }
  if (out.length <= 32) columns[i] = out;
  return out;
}

export interface Shape { dist: Map<number, number>; todo: unknown[] }
const shapes: Shape[] = [];

export function takeShape(): Shape { return shapes.pop() ?? { dist: new Map(), todo: [] }; }
export function giveShape(s: Shape) {
  if (shapes.length >= MOST_SHAPES || s.todo.length > MOST_CELLS) return;
  s.dist.clear(); s.todo.length = 0;
  shapes.push(s);
}

export const clipA = new Float64Array(24), clipB = new Float64Array(24);
