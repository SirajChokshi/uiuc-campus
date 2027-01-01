
import type { PeekBox, PeekSite, PeekWindow } from '../modules/interiors/glass/peek-api.ts';
import { pressed } from '../modules/interiors/glass/peek-depth-fields.ts';
import { front, openingOf, pointOf, type Opening } from '../modules/interiors/glass/peek-opening.ts';
import { ON_CLEAR, ON_SOLID, SLACK, boxesOf, formKey, type Baked, type BakedSite, type Chosen, type GlassTable, type Grid } from './peek-table.ts';

export { SLACK, boxesOf, type GlassTable };

export const ROW = 32;
export const SOLID = 1, CLEAR = 2, PRESSED = 4, GRID = 8;
export const LEAN = 16, FORWARD = 32;
export const FRONT = 0.1;
const THICK = 0.03;

export function fitted(table: GlassTable | null, s: PeekSite, build: string): { s: PeekSite; baked: BakedSite | null } {
  const list = table?.sites?.[s.interior], key = list?.length ? formKey(s) : '';
  const b = list?.find((q) => q.from === key && q.build === build) ?? list?.find((q) => q.from === key);
  if (!b) return { s, baked: null };
  if (!b.fit) return { s, baked: b };
  const out = { ...s } as unknown as Record<string, unknown>;
  for (const [k, v] of Object.entries(b.fit)) if (v === null) delete out[k]; else out[k] = v;
  return { s: out as unknown as PeekSite, baked: b };
}

const STAND_IN = /^emissive_.*(room|furn|inside|interior|_int$|int_|shell|goods|stock|lobby)/i;
const HUNG = /neon|poster|decal|sticker|vinyl|sign/i;
const renamed = (name: string) => name.replace(/^emissive_always_(room)/, 'emissive_$1').replace(/^(emissive_room)_deep$/, '$1').replace(/^emissive_room_furn$/, 'emissive_furniture');
export const isStandIn = (s: PeekSite, name: string) => (s.standIn ? s.standIn.includes(name) || s.standIn.includes(renamed(name)) : STAND_IN.test(name) && !HUNG.test(name));

interface Layer { name?: string; materials?: { name?: string; family?: number | string }[] }
export function standIns(s: PeekSite, baked: BakedSite | null, layers: Layer[], bases: number[][]): number[] {
  const out: number[] = [], goes = new Set(baked?.stand), stays = new Set(baked?.stay), own = `${s.hero}/`;
  if (baked && !goes.size) return out;
  layers.forEach((L, i) => {
    const at = bases[i]?.[0];
    if (at === undefined) return;
    (L.materials ?? []).forEach((m, k) => {
      const full = m.name ?? '';
      if (!full.startsWith(own)) return;
      const n = full.slice(own.length), f = typeof m.family === 'number' ? m.family & 255 : 0;
      if (f === 97 || f === 98 || f === 99 || f === 4) return;
      if (goes.has(n) || (!stays.has(n) && (isStandIn(s, n) || (!s.standIn && f === 100 && !HUNG.test(n))))) out.push(at + k);
    });
  });
  return out;
}

export interface Pane {
  o: Opening;
  w: PeekWindow;
  rows: Float32Array;
  flags: number;
  glass: Float32Array;
  given: boolean;
  behind?: boolean;
}
export interface Glazing {
  panes: Pane[]; clear: PeekBox[]; kept: PeekBox[]; pressed: boolean; glazed: boolean;
  atlas: { w: number; h: number; px: Uint8Array };
  stand: number[]; hidden: number;
}

function unpack(runs: number[], n: number) {
  const out = new Uint8Array(n);
  for (let i = 0, at = 0; i + 1 < runs.length; i += 2) { out.fill(runs[i], at, at + runs[i + 1]); at += runs[i + 1]; }
  return out;
}

export function glaze(s: PeekSite, baked: BakedSite | null, stand: number[] = []): Glazing {
  const panes: Pane[] = [], grids: { p: Pane; g: Grid; both: boolean }[] = [];
  s.windows.forEach((w, i) => {
    const o = openingOf(w), hw = o.hw + SLACK, hh = o.hh + SLACK, any: Chosen = { box: [-o.hw - 0.12, -o.hh - 0.12, o.hw + 0.12, o.hh + 0.12], z: [-o.depth, o.depth] };
    const b: Baked = baked?.windows?.[i] ?? { solid: any, clear: any };
    const th = w.through ?? [1, 1], bo = w.throughDay ?? [1, 1];
    const press = pressed(w) && !!(b.solid || b.clear);
    const flags = (b.solid ? SOLID : 0) | (b.clear ? CLEAR : 0) | (press ? PRESSED : 0) | (b.grid ? GRID : 0) | (o.lean ? LEAN : 0) | (o.lean && o.lean[1] < 0 ? FORWARD : 0), lc = o.lean?.[0] ?? 1;
    const lead = b.clear ?? b.solid, S = b.solid ?? lead ?? any, C = b.clear ?? lead ?? any, mid = b.mid ?? (lead ? (lead.z[0] + lead.z[1]) / 2 : 0);
    const rows = Float32Array.of(o.c[0], o.c[1], o.c[2], hw, o.n[0] * lc, o.n[1] * lc, hh, flags,
      th[0], th[1], w.throughDay ? 0 : 1, press ? w.press! : 0,
      bo[0], bo[1], mid, b.spread ?? 0,
      ...S.box, ...C.box,
      S.z[0] - THICK, S.z[1] + THICK, C.z[0] - THICK, C.z[1] + THICK,
      0, 0, 0, 0);
    const glass: number[] = [];
    for (const [q, kind] of (b.solid && b.clear ? [[b.solid, 1], [b.clear, 2]] : [[lead, 0]]) as [Chosen | undefined, number][]) {
      if (!q) continue;
      const u = (q.box[0] + q.box[2]) / 2, v = (q.box[1] + q.box[3]) / 2, d = (q.z[0] + q.z[1]) / 2;
      glass.push(...pointOf(o, u, v, d), (q.box[2] - q.box[0]) / 2 + 0.02,
        o.n[0], o.n[1], (q.box[3] - q.box[1]) / 2 + 0.02, (q.z[1] - q.z[0]) / 2 + THICK, 1, 1, kind, o.lean?.[1] ?? 0);
    }
    const p: Pane = { o, w, rows, flags, glass: Float32Array.from(glass), given: false };
    panes.push(p);
    if (b.grid) grids.push({ p, g: b.grid, both: !!(b.solid && b.clear) });
  });
  const W = grids.length ? 1024 : 1;
  let x = 0, y = 0, row = 0;
  for (const { p, g } of grids) {
    if (x + g.w > W) { x = 0; y += row; row = 0; }
    p.rows.set([x, y, g.w, g.h], 28);
    x += g.w; row = Math.max(row, g.h);
  }
  const H = Math.max(1, y + row), px = new Uint8Array(W * H * 4);
  for (const { p, g, both } of grids) {
    const n = g.w * g.h, cells = unpack(g.cells, n), deep = g.deep ? unpack(g.deep, n) : null;
    for (let k = 0; k < n; k++) {
      const at = ((p.rows[29] + Math.floor(k / g.w)) * W + p.rows[28] + (k % g.w)) * 4;
      px[at] = cells[k] & (both ? ON_SOLID : 3) ? 255 : 0; px[at + 1] = cells[k] & (both ? ON_CLEAR : 3) ? 255 : 0; px[at + 2] = deep ? deep[k] : 128; px[at + 3] = 255;
    }
  }
  return { panes, clear: boxesOf(s), kept: s.keep ?? [], pressed: panes.some((p) => p.flags & PRESSED), glazed: panes.some((p) => p.flags & (SOLID | CLEAR)), atlas: { w: W, h: H, px }, stand, hidden: baked?.hidden ?? 0 };
}

export function markBehind(panes: Pane[], v: Float32Array, at: ArrayLike<number>) {
  for (const p of panes) {
    if (p.behind) continue;
    for (let i = 0; i < v.length; i += 16) {
      if (front(p.o, v[i] + at[0], v[i + 1] + at[1], v[i + 2] + at[2]) >= FRONT) { p.behind = true; break; }
    }
  }
}

export function uprightRow(g: Float32Array, at: number, out: Float32Array, to: number) {
  const sn = Math.abs(g[at + 11]), cs = Math.sqrt(Math.max(0, 1 - sn * sn)), hh = g[at + 6], d = g[at + 7];
  out[to + 6] = hh * cs + d * sn; out[to + 7] = hh * sn + d * cs; out[to + 11] = 0;
}

const box = new Float64Array(24), NEAR = 0.05;

export function inView(panes: Pane[], eye: ArrayLike<number>, vp: ArrayLike<number>, w: number, h: number, most: number, out: Pane[], rect: number[]) {
  let n = 0, x0 = 1, y0 = 1, x1 = -1, y1 = -1;
  out.length = 0;
  for (const p of panes) {
    const { hw, hh, depth } = p.o;
    const from = front(p.o, eye[0], eye[1], eye[2]);
    if (from <= 0) continue;
    let a0 = 1e9, b0 = 1e9, a1 = -1e9, b1 = -1e9;
    for (let k = 0; k < 8; k++) {
      const s = (k & 1 ? 1 : -1) * (hw + SLACK), t = (k & 2 ? 1 : -1) * (hh + SLACK), d = (k & 4 ? 1 : -1) * depth;
      const [X, Y, Z] = pointOf(p.o, s, t, d);
      box[k * 3] = vp[0] * X + vp[4] * Y + vp[8] * Z + vp[12]; box[k * 3 + 1] = vp[1] * X + vp[5] * Y + vp[9] * Z + vp[13]; box[k * 3 + 2] = vp[3] * X + vp[7] * Y + vp[11] * Z + vp[15];
    }
    const add = (x: number, y: number, w: number) => { const cx = x / w, cy = y / w; a0 = Math.min(a0, cx); a1 = Math.max(a1, cx); b0 = Math.min(b0, cy); b1 = Math.max(b1, cy); };
    for (let k = 0; k < 8; k++) {
      const i = k * 3, w0 = box[i + 2];
      if (w0 >= NEAR) add(box[i], box[i + 1], w0);
      for (let e = 1; e < 8; e <<= 1) {
        if (k & e) continue;
        const j = (k | e) * 3, w1 = box[j + 2];
        if ((w0 >= NEAR) === (w1 >= NEAR)) continue;
        const t = (NEAR - w0) / (w1 - w0);
        add(box[i] + (box[j] - box[i]) * t, box[i + 1] + (box[j + 1] - box[i + 1]) * t, NEAR);
      }
    }
    if (a0 > a1) continue;
    if (a1 < -1 || a0 > 1 || b1 < -1 || b0 > 1) continue;
    x0 = Math.min(x0, a0); x1 = Math.max(x1, a1); y0 = Math.min(y0, b0); y1 = Math.max(y1, b1);
    out[n++] = p;
  }
  if (n > most) {
    const far = (p: Pane) => (p.o.c[0] - eye[0]) ** 2 + (p.o.c[1] - eye[1]) ** 2 + (p.o.c[2] - eye[2]) ** 2;
    out.sort((a, b) => far(a) - far(b));
    n = out.length = most;
  }
  if (n) {
    const l = Math.max(0, Math.floor((x0 * 0.5 + 0.5) * w) - 2), t = Math.max(0, Math.floor((0.5 - y1 * 0.5) * h) - 2);
    const r = Math.min(w, Math.ceil((x1 * 0.5 + 0.5) * w) + 2), b = Math.min(h, Math.ceil((0.5 - y0 * 0.5) * h) + 2);
    rect[0] = l; rect[1] = t; rect[2] = r - l; rect[3] = b - t;
    if (rect[2] <= 0 || rect[3] <= 0) return 0;
  }
  return n;
}
