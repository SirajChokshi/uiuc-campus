
import type { SignSpot } from '../build.ts';
import type { BuildingSign } from '../fields.ts';
import { SURF, at, shade, type MeshBuf } from '../mesh.ts';
import type { Detail, Model, Wall } from '../model.ts';
import { takenOn } from '../named.ts';
import type { Edge } from '../poly.ts';
import { MODE, TRIM, parseColor, type Win } from '../style.ts';
import { albedo } from './brick-albedo.ts';
import { BAND_GAP, bandTop } from './store-bays.ts';

export interface Bare {
  depth: number;
  layers: number;
  mark?: 'striped_cross';
  markColor: number;
  shadow: number;
}

const SAME = 110;
const GAP = 0.03;

const rgb = (c: number) => [(c >> 16) & 255, (c >> 8) & 255, c & 255];
const lum = (c: number) => (((c >> 16) & 255) * 0.3 + ((c >> 8) & 255) * 0.59 + (c & 255) * 0.11) / 255;
function apart(a: number, b: number) {
  const [r, g, l] = rgb(a), [r2, g2, l2] = rgb(b), m = (r + r2) / 2;
  return Math.sqrt((2 + m / 256) * (r - r2) ** 2 + 4 * (g - g2) ** 2 + (2 + (255 - m) / 256) * (l - l2) ** 2);
}

const reads = (fg: number, on: number) => Math.abs(lum(fg) - lum(on)) >= 0.1 || apart(fg, on) >= 150;

const starts = new WeakMap<object, number>();
export const begin = (signs: SignSpot[], buf: MeshBuf) => { starts.set(signs, buf.ni); };

const GLASS = -1;
const glassy = (s: number) => s === SURF.glass || s === SURF.glass_grid || s === SURF.door || s === SURF.lamp;

function grids(model: Model, w: Wall, s: number, y: number) {
  const out: [number, Win][] = [], add = (id: number | undefined, z: Win | undefined) => { if (id && z && z.mode !== MODE.none) out.push([id, z]); };
  for (const p of [...(w.fit?.panels ?? [])].reverse()) if (s >= p.s0 && s <= p.s1 && y >= p.y0 && y <= p.y1) add(p.id, p.win);
  const zone = (d: Detail, i: number, st: Wall['style']) => {
    const ids = d.ids.get(st);
    if (!ids) return;
    const u0 = model.masses[i].y0 + (st.ground?.h ?? 0), u1 = u0 + st.floors * st.floorH;
    const all: [number, Win | undefined][] = [[ids[0], st.win], [ids[1], st.ground?.win], [ids[2], st.top?.win]];
    const here = y < u0 ? 1 : y < u1 ? 0 : 2;
    for (const k of [here, 0, 1, 2]) add(...all[k]);
  };
  model.detail!.forEach((d, i) => { if (d.ids.has(w.style)) zone(d, i, w.style); });
  model.detail!.forEach((d, i) => {
    for (const st of d.ids.keys()) if (st !== w.style) zone(d, i, st);
    for (const o of d.walls) for (const p of o.fit?.panels ?? []) add(p.id, p.win);
  });
  return (id: number) => out.find((o) => o[0] === id)?.[1];
}

function painted(z: Win | undefined, bay: number, u: number, v: number, c: number): number {
  if (!z) return GLASS;
  if (!(z.floorH > 0.1) || !(bay > 0.1)) return c;
  const qx = u - Math.floor(u / bay) * bay, qy = v - Math.floor(v / z.floorH) * z.floorH;
  const cont = (z.mode === MODE.ribbon || z.mode === MODE.curtain) && (z.lift ?? 0) > -1.5;
  const cy = qy - z.sill - z.h / 2, hh = z.h / 2, gx = Math.abs(qx - bay / 2), ghw = cont ? 100 : z.w / 2;
  const grp = Math.max(1, z.group), gw = z.w / grp, lx = qx - (bay - z.w) / 2, gi = Math.min(grp - 1, Math.max(0, Math.floor(lx / gw)));
  if (Math.abs(cy) < hh && (cont || Math.abs(lx - (gi + 0.5) * gw) < gw / 2 - (grp > 1 ? 0.12 : 0))) return GLASS;
  const bits = z.trimBits;
  if (z.mode === MODE.curtain && (z.lift ?? 0) > -0.5 && !(bits & TRIM.spandrel)) return GLASS;
  if (gx < ghw) {
    if (z.mode === MODE.store && (cy < -hh || (cy > hh + BAND_GAP && qy < bandTop(z)))) return z.accent;
    if (bits & TRIM.spandrel) return z.accent;
  }
  if (bits & TRIM.surround && gx < ghw + 0.11 && Math.abs(cy) < hh + 0.11) return z.trim;
  return z.band > 0.01 && qy < z.band ? z.trim : c;
}

interface Behind { color: number;   front: number; mean: number;   solid: number;   even: number; hits: number; surf: number }

function behind(buf: MeshBuf, from: number, model: Model, wall: Wall, e: Edge, s: number, y: number, w: number, h: number, lo: number, hi: number): Behind | undefined {
  const nx = Math.max(5, Math.min(16, Math.round(w / 0.4))), ny = Math.max(3, Math.min(6, Math.round(h / 0.25))), n = nx * ny;
  const s0 = s - w * 0.42, ds = (w * 0.84) / (nx - 1), y0 = y - h * 0.35, dy = (h * 0.7) / (ny - 1), s1 = s + w * 0.42, y1 = y + h * 0.35;
  const off = new Float64Array(n).fill(-Infinity), hit = new Int32Array(n).fill(-1);
  const f = buf.f, ix = buf.idx, ax = e.a[0], az = e.a[1];
  const X = (v: number) => (f[v] - ax) * e.tx + (f[v + 2] - az) * e.tz, O = (v: number) => (f[v] - ax) * e.nx + (f[v + 2] - az) * e.nz;
  for (let t = from; t < buf.ni; t += 3) {
    const A = ix[t] * 10;
    if (f[A + 3] * e.nx + f[A + 5] * e.nz < 0.8) continue;
    const oa = O(A);
    if (oa < lo - 0.5 || oa > hi + 0.5) continue;
    const B = ix[t + 1] * 10, C = ix[t + 2] * 10;
    const ya = f[A + 1], yb = f[B + 1], yc = f[C + 1], ymax = Math.max(ya, yb, yc), ymin = Math.min(ya, yb, yc);
    if (ymax < y0 || ymin > y1) continue;
    const xa = X(A), xb = X(B), xc = X(C), xmax = Math.max(xa, xb, xc), xmin = Math.min(xa, xb, xc);
    if (xmax < s0 || xmin > s1) continue;
    const det = (xb - xa) * (yc - ya) - (xc - xa) * (yb - ya);
    if (Math.abs(det) < 1e-8) continue;
    const ob = O(B), oc = O(C);
    for (let j = Math.max(0, Math.ceil((ymin - y0) / dy - 1e-6)); j < ny && y0 + j * dy <= ymax + 1e-6; j++) {
      for (let i = Math.max(0, Math.ceil((xmin - s0) / ds - 1e-6)); i < nx && s0 + i * ds <= xmax + 1e-6; i++) {
        const px = s0 + i * ds - xa, py = y0 + j * dy - ya;
        const b = (px * (yc - ya) - (xc - xa) * py) / det, c = ((xb - xa) * py - px * (yb - ya)) / det;
        if (b < -1e-4 || c < -1e-4 || b + c > 1 + 1e-4) continue;
        const o = oa + (ob - oa) * b + (oc - oa) * c, k = j * nx + i;
        if (o >= lo && o <= hi && o >= off[k]) { off[k] = o; hit[k] = A; }
      }
    }
  }
  const grid = grids(model, wall, s, y);
  const seen: { c: number; o: number; s: number }[] = [];
  let front = -Infinity, hits = 0;
  for (let k = 0; k < n; k++) {
    const A = hit[k];
    if (A < 0) continue;
    hits++;
    front = Math.max(front, off[k]);
    const j = (A / 10) * 4, surf = buf.c[j + 3], id = f[A + 9];
    let c = glassy(surf) ? GLASS : (buf.c[j] << 16) | (buf.c[j + 1] << 8) | buf.c[j + 2];
    if (c !== GLASS && id > 0) c = painted(grid(id), f[A + 8], f[A + 6] + (s0 + (k % nx) * ds - X(A)), f[A + 7] + (y0 + Math.floor(k / nx) * dy - f[A + 1]), c);
    if (c !== GLASS) seen.push({ c, o: off[k], s: surf });
  }
  if (!seen.length) return hits ? { color: 0, front, mean: front, solid: 0, even: 0, hits: hits / n, surf: 0 } : undefined;
  const count = new Map<number, number>();
  for (const q of seen) count.set(q.c, (count.get(q.c) ?? 0) + 1);
  const color = [...count].sort((a, b) => b[1] - a[1])[0][0];
  const offs = seen.map((q) => q.o).sort((a, b) => a - b);
  return { color, front, mean: offs[offs.length >> 1], solid: seen.length / n, even: seen.filter((q) => apart(q.c, color) < SAME).length / seen.length, hits: hits / n, surf: seen.find((q) => q.c === color)!.s };
}

const kindOf = (g: BuildingSign) => (typeof g.style !== 'string' ? undefined : g.style === 'channel_letters' ? 'raised' : /carv|inscri/.test(g.style) ? 'cut' : undefined);

export function bareLetters(buf: MeshBuf, list: SignSpot[], model: Model, w: Wall, g: BuildingSign, spot: SignSpot, e: Edge, s: number, reach: number, lod: number, fine: boolean, back = -1.5): boolean {
  const kind = kindOf(g);
  if (!kind || w.arc || spot.w <= 0 || spot.h <= 0) return false;
  const y = spot.p[1], bg = parseColor(g.background), fg0 = parseColor(g.color);
  const spans = (a: number, b: number, lo: number, hi: number) => s + spot.w / 2 > a && s - spot.w / 2 < b && y + spot.h / 2 > lo && y - spot.h / 2 < hi;
  if (w.taken.some(([a, b]) => spans(a, b, -1e4, model.base + 6)) || takenOn(model.cover, e).some((k) => spans(k.a, k.b, k.lo, k.hi))) return false;
  const B = behind(buf, starts.get(list) ?? 0, model, w, e, s, y, spot.w, spot.h, back, reach);
  if (!B || B.hits < 0.9) return false;
  const raised = kind === 'raised';
  if (B.solid < (raised ? 0.75 : 0.95) || B.even < (raised ? 0.7 : 0.8)) return false;
  if (B.front - B.mean > (raised ? 0.2 : 0.05)) return false;
  if (bg !== undefined && apart(bg, B.color) > SAME) return false;

  const wall = B.color, dark = lum(wall) < 0.42;
  let fg: number;
  if (raised) {
    fg = fg0 ?? (dark ? 0xeeeae2 : 0x26282b);
    if (!reads(fg, wall)) return false;
  } else {
    if (bg === undefined && lum(wall) < 0.55) return false;
    fg = fg0 ?? spot.fg;
  }

  const line = spot.h / (spot.lines?.length ?? 1);
  const depth = raised ? Math.min(0.12, Math.max(0.04, line * 0.07)) : 0;
  const on = B.front + (lod ? 0.06 : GAP);
  spot.p = at(e, s, y, on + depth);
  spot.fg = fg; spot.bg = wall;
  spot.bare = { depth, layers: raised && !lod ? (fine ? 3 : 2) : 0, mark: g.emblem === 'striped_cross' ? g.emblem : undefined, markColor: 0xe9e6df, shadow: shade(albedo(wall, B.surf), 0.5) };
  return true;
}
