
import { CUT, ROW, along, aside, within, type Eye, type Opening } from './door-geom.ts';
import { liveLevel } from './doorview-tone.ts';

export type RGB = ArrayLike<number> | { r: number; g: number; b: number };

export interface ViewOpening extends Opening {
  glass?: number;
  pane?: boolean | 'auto';
  reflect?: number;
  through?: number;
  dressed?: boolean;
  side?: 'outside' | 'inside' | 'both';
  innerCut?: number;
}

export interface Backing {
  x?: number; z?: number; nx?: number; nz?: number;
  a0?: number; a1?: number; s0?: number; s1?: number;
  y0?: number; y1?: number;
  light?: RGB; wall?: RGB;
  fill?: boolean;
  live?: boolean;
}

export const PANE_CUT = 0.3, INNER_CUT = 0.45;
export const PAST = 0.05;
export const PANE_OFF = 0, PANE_ON = 1, PANE_AUTO = 2;

export function rgb(c: RGB | null | undefined, out: number[], d: ArrayLike<number>): number[] {
  if (!c) { out[0] = d[0]; out[1] = d[1]; out[2] = d[2]; return out; }
  const o = c as { r?: number; g?: number; b?: number }, a = c as ArrayLike<number>;
  if (typeof o.r === 'number') { out[0] = o.r; out[1] = o.g ?? 0; out[2] = o.b ?? 0; } else { out[0] = a[0]; out[1] = a[1]; out[2] = a[2]; }
  return out;
}
export const isRGB = (c: unknown): c is RGB => !!c && typeof c === 'object' && (typeof (c as ArrayLike<number>).length === 'number' || typeof (c as { r?: number }).r === 'number');

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

export function roomLight(day: number, out: number[] = [0, 0, 0]) { const k = liveLevel(day); out[0] = k; out[1] = k * 0.93; out[2] = k * 0.85; return out; }
export function skyOf(amb: { x: number; y: number; z: number } | null | undefined, out: number[] = [0, 0, 0]) {
  if (amb) { out[0] = amb.x * 1.3; out[1] = amb.y * 1.3; out[2] = amb.z * 1.4; } else { out[0] = 0.5; out[1] = 0.6; out[2] = 0.7; }
  return out;
}
export function liningOf(c: RGB, amb: { x: number; y: number; z: number } | null | undefined, day: number, out: number[] = [0, 0, 0]) {
  rgb(c, out, [0.147, 0.133, 0.117]);
  const k = 0.12 + 0.2 * day, a = amb ? Math.min(2, 0.3 * amb.x + 0.6 * amb.y + 0.1 * amb.z) : 0.4, lit = Math.max(0.08, a * 0.9 + k * 0.5);
  out[0] = (out[0] + 0.5) * 0.5 * lit; out[1] = (out[1] + 0.48) * 0.5 * lit; out[2] = (out[2] + 0.45) * 0.5 * lit;
  return out;
}

export const paneOf = (o: ViewOpening) => (o.pane === 'auto' ? PANE_AUTO : o.pane ? PANE_ON : PANE_OFF);
export const reflectOf = (o: ViewOpening) => clamp01(o.reflect ?? (o.pane ? 1 : 0));
export const glassOf = (o: ViewOpening) => clamp01(o.glass ?? 0);
export const counts = (o: ViewOpening, i: number, eye: Eye) => { const s = o.side ?? (i === 0 ? 'both' : 'outside'); return s === 'both' || s === eye; };

export interface Row { o: Opening; from: ViewOpening; index: number; glass: number; pane: number; reflect: number; through: number; spare: number; dressed: boolean; tint: number[] }

const blank = (): Row => ({ o: { x: 0, y: 0, z: 0, nx: 0, nz: 1, hw: 0, hh: 0 }, from: null as unknown as ViewOpening, index: 0, glass: 0, pane: 0, reflect: 0, through: -1, spare: CUT, dressed: false, tint: [0, 0, 0] });

export class Rows {
  private pool: Row[] = [];
  readonly rows: Row[] = [];
  readonly list: Opening[] = [];

  reset() { this.rows.length = this.list.length = 0; }

  add(f: ViewOpening, i: number, eye: Eye, panes: boolean, wall?: ArrayLike<number> | null): Row | null {
    if (!f || !counts(f, i, eye)) return null;
    const out = eye === 'outside', n = this.rows.length;
    const r = (this.pool[n] ??= blank()), o = r.o, deep = Math.max(0, f.deep ?? 0);
    r.from = f; r.index = i;
    r.pane = out && panes ? paneOf(f) : PANE_OFF;
    r.reflect = out && panes ? reflectOf(f) : 0;
    r.glass = out ? (f.glass === undefined && !panes && f.pane ? 1 : glassOf(f)) : 0;
    r.through = f.through === undefined ? -1 : clamp01(f.through);
    r.dressed = out && !!f.dressed;
    r.spare = f.cut ?? CUT;
    o.x = f.x; o.y = f.y; o.z = f.z; o.nx = f.nx; o.nz = f.nz; o.hw = f.hw; o.hh = f.hh;
    o.show = f.show; o.gain = f.gain; o.mask = f.mask;
    if (out) {
      o.deep = f.deep;
      o.cut = f.cut ?? (r.pane !== PANE_OFF ? PANE_CUT : CUT);
      o.lining = r.dressed || f.lining === null ? null : f.lining ? rgb(f.lining as RGB, r.tint, r.tint) : wall ?? undefined;
      o.clip = r.dressed && f.clip !== undefined ? Math.min(f.clip, -(deep + PAST)) : f.clip;
    } else {
      o.x = f.x - f.nx * deep; o.z = f.z - f.nz * deep; o.deep = 0;
      o.cut = f.innerCut ?? f.cut ?? INNER_CUT;
      o.lining = null; o.clip = undefined;
    }
    this.rows[n] = r; this.list[n] = o;
    return r;
  }

  fill(src: readonly ViewOpening[], eye: Eye, panes: boolean, wall?: ArrayLike<number> | null): Row[] {
    this.reset();
    src.forEach((f, i) => this.add(f, i, eye, panes, wall));
    return this.rows;
  }
}

export function match(rows: readonly Row[], t: ArrayLike<number>, n: number, ex: number, ey: number, ez: number): (Row | null)[] {
  const out: (Row | null)[] = [], used = new Set<Row>();
  for (let i = 0; i < n; i++) {
    const k = i * ROW;
    const r = rows.find((q) => !used.has(q) && Math.abs(t[k] - (ex - q.o.x)) < 2e-3 && Math.abs(t[k + 1] - (ey - q.o.y)) < 2e-3 && Math.abs(t[k + 2] - (ez - q.o.z)) < 2e-3
      && Math.abs(t[k + 3] - q.o.hw) < 1e-3 && Math.abs(t[k + 6] - q.o.hh) < 1e-3) ?? null;
    if (r) used.add(r);
    out.push(r);
  }
  return out;
}

export const inPassage = (o: Opening, x: number, y: number, z: number) => (o.deep ?? 0) > 0.01 && within(o, x, y, z);

export interface Box { x: number; z: number; nx: number; nz: number; a0: number; a1: number; s0: number; s1: number; y0: number; y1: number }

export function boxOf(b: Backing, door: Opening, pts: Iterable<ArrayLike<number>> | null, lo?: number, hi?: number): Box {
  let nx = b.nx ?? door.nx, nz = b.nz ?? door.nz;
  const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
  const f = { x: b.x ?? door.x, y: 0, z: b.z ?? door.z, nx, nz, hw: 0, hh: 0 };
  const front = along(f, door.x, door.z), back = front - Math.max(0, door.deep ?? 0), mid = aside(f, door.x, door.z);
  let a0 = Infinity, s0 = Infinity, s1 = -Infinity;
  if (pts && (b.a0 === undefined || b.s0 === undefined || b.s1 === undefined)) for (const p of pts) {
    const a = along(f, p[0], p[1]), s = aside(f, p[0], p[1]);
    if (a < a0) a0 = a; if (s < s0) s0 = s; if (s > s1) s1 = s;
  }
  if (!(a0 < back - 1)) { a0 = back - 8; s0 = mid - 4; s1 = mid + 4; }
  const foot = door.y - door.hh, y0 = b.y0 ?? (lo !== undefined && lo < door.y ? Math.min(lo, foot) : foot);
  return {
    x: f.x, z: f.z, nx, nz,
    a0: b.a0 ?? Math.max(a0, back - 30), a1: b.a1 ?? front + 0.5,
    s0: b.s0 ?? Math.min(s0, mid - door.hw - 0.5), s1: b.s1 ?? Math.max(s1, mid + door.hw + 0.5),
    y0, y1: b.y1 ?? Math.max(hi ?? y0 + 3.2, door.y + door.hh + 0.2),
  };
}
