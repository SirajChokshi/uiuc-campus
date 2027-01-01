
import type { XZ } from '../../../core/data.ts';
import type { FacadeWindow } from '../../buildings/windows.ts';
import type { InteriorLayout } from '../api.ts';
import type { Cut, Door, PRoom, Plan, Wall } from '../plan.ts';

const DEPTH = 2.95, SQUARE = 0.86, SLACK = 0.25;
const SLIDE = 4, END = 0.4, PIER = 0.4;

interface Outside { windows: readonly FacadeWindow[]; base: number }
interface Glass { x: number; z: number; nx: number; nz: number; w: number; y0: number; y1: number }

const outside = new WeakMap<InteriorLayout, Outside>();
const held = new WeakMap<Plan, Outside>();
let deferring: InteriorLayout | undefined;

export function glazeBy(L: InteriorLayout, windows: readonly FacadeWindow[], base: number) { outside.set(L, { windows, base }); }

export function deferWindows(L: InteriorLayout) { deferring = outside.has(L) ? L : undefined; }

const along = (w: Wall, p: XZ) => (p[0] - w.a[0]) * w.dx + (p[1] - w.a[1]) * w.dz;
const outer = (d: Door) => d.b < 0 && (d.wall.left < 0) !== (d.wall.right < 0);
const cutOf = (d: Door) => { const t = along(d.wall, d.at); return d.wall.cuts.find((c) => c.kind === 'window' && t >= c.t0 - 0.01 && t <= c.t1 + 0.01); };

function faces(g: Glass, x: number, z: number, ox: number, oz: number, w: number, y0: number, y1: number) {
  if (g.nx * ox + g.nz * oz < SQUARE || y1 <= g.y0 - SLACK || y0 >= g.y1 + SLACK) return;
  const dx = x - g.x, dz = z - g.z;
  return Math.abs(dx * g.nx + dz * g.nz) <= DEPTH && Math.abs(dz * g.nx - dx * g.nz) <= (w + g.w) / 2 - 0.02;
}

export function closeBlindWindows(plan: Plan, L: InteriorLayout) {
  const O = outside.get(L), later = deferring === L;
  deferring = undefined;
  if (!O) return;
  const f = plan.floor;
  if (f.basement || f.level < 0 || f.under?.length) return;
  if (later) held.set(plan, O);
  else close(plan, O);
}

export function settleWindows(plan: Plan) {
  const O = held.get(plan);
  if (!O) return;
  held.delete(plan);
  close(plan, O);
}

function close(plan: Plan, O: Outside) {
  const { frame } = plan, y = O.base + plan.floor.y;
  const list = [...new Set([...plan.windows, ...plan.rooms.flatMap((r) => r.windows)])].filter(outer);
  if (!list.length) return;
  let top = plan.height;
  for (const d of list) top = Math.max(top, cutOf(d)?.y1 ?? 0.9 + d.h);
  const glass: Glass[] = [];
  for (const o of O.windows) {
    const y0 = o.y0 - y, y1 = o.y1 - y;
    if (y1 < -1 || y0 > top + 1) continue;
    const [x, z] = frame.toLocal((o.a[0] + o.b[0]) / 2, (o.a[1] + o.b[1]) / 2);
    glass.push({ x, z, nx: o.n[0] * frame.c - o.n[1] * frame.s, nz: o.n[0] * frame.s + o.n[1] * frame.c, w: Math.hypot(o.b[0] - o.a[0], o.b[1] - o.a[1]), y0, y1 });
  }

  const blind: { d: Door; c: Cut | undefined }[] = [];
  for (const d of list) {
    const c = cutOf(d), y0 = c?.y0 ?? 0.9, y1 = c?.y1 ?? 0.9 + d.h;
    if (!glass.some((g) => faces(g, d.at[0], d.at[1], -d.n[0], -d.n[1], d.w, y0, y1))) blind.push({ d, c });
  }
  if (!blind.length) return;

  const gone = new Set(blind.map((q) => q.d)), cuts = new Set(blind.map((q) => q.c));
  for (const w of new Set(blind.map((q) => q.d.wall))) w.cuts = w.cuts.filter((c) => !cuts.has(c));
  plan.windows = plan.windows.filter((d) => !gone.has(d));
  for (const r of plan.rooms) if (r.windows.some((d) => gone.has(d))) r.windows = r.windows.filter((d) => !gone.has(d));

  for (const { d, c } of blind) {
    const r = plan.rooms[d.a];
    if (c && r && !('glaze' in c) && Math.max(d.wall.left, d.wall.right) === d.a) slide(plan, r, d, c, glass);
  }
}

function slide(plan: Plan, r: PRoom, d: Door, c: Cut, glass: Glass[]) {
  const w = d.wall, half = (c.t1 - c.t0) / 2, sg = w.left >= 0 ? 1 : -1, ox = w.dz * sg, oz = -w.dx * sg, t = along(w, d.at);
  if (w.len < 2 * (half + END)) return;
  const at = (s: number): XZ => [w.a[0] + w.dx * s, w.a[1] + w.dz * s];
  let best = NaN, far = SLIDE;
  for (const g of glass) {
    if (g.nx * ox + g.nz * oz < SQUARE) continue;
    const s = Math.min(w.len - END - half, Math.max(END + half, along(w, [g.x, g.z])));
    const [x, z] = at(s), off = Math.hypot(x - d.at[0], z - d.at[1]);
    if (off >= far || !faces(g, x, z, ox, oz, d.w, c.y0, c.y1)) continue;
    if (w.cuts.some((k) => k.t0 < s + half + PIER && k.t1 > s - half - PIER)) continue;
    if ([1.5, 4].some((k) => plan.roomAt(x + ox * k, z + oz * k) >= 0)) continue;
    best = s; far = off;
  }
  if (Number.isNaN(best)) return;
  w.cuts.push({ ...c, t0: best - half, t1: best + half });
  const moved: Door = { ...d, at: at(best), n: [-ox, -oz], wall: w };
  plan.windows.push(moved);
  r.windows.push(moved);
}
