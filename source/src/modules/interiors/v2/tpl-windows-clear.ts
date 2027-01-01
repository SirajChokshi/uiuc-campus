import type { XZ } from '../../../core/data.ts';
import { yawForward, yawFromDir } from '../../../core/geo.ts';
import { CATALOG } from '../catalog.ts';
import { anchors, type Item } from '../furnish.ts';
import { inPoly } from '../geom.ts';
import type { Cut, Door, Plan, PRoom, Wall } from '../plan.ts';
import { ownerOf } from './claimed.ts';
import { relaid, spared } from './tpl-windows-lay.ts';
import { treated } from './tpl-windows-dress.ts';
import { discreet, rescreen } from './tpl-windows-privacy.ts';
import { LIVED, lidOf } from './tpl-windows-style.ts';
import { airy, cutOf, dropWindows, free, moveWindow, outside } from './windows-wall.ts';

const PASS = /plant|lamp|curtain|blind|drape|shade|radiator|heater|column|pillar|post|mannequin|signboard|neon|parked_car|engine_truck|\bcar\b|truck|vehicle|computer|monitor|table_setting|tree|easel|statue|sculpture/;
const FIXED = /hoop|bleacher|backdrop|court|goal|cage|backstop|range_bay|bowling|climbing|stall|minbar|torah|back_bar|tap_wall|partition|stage|rack$/;
const NEEDED = /fridge|refrigerat|fume_hood|vending|atm|wardrobe|washer|machine|aquarium|cooler|whiteboard|chalkboard|screen/;

const nameOf = (it: Item) => `${it.kind} ${it.src ?? ''}`.toLowerCase();
const hung = (it: Item) => it.y > 0.6 && it.d < 0.25;

function tall(it: Item) {
  if (it.seat || it.ownLamp || CATALOG[it.kind]?.hang || CATALOG[it.kind]?.seat) return false;
  if (it.y + it.h < 1.3 || it.w < 0.4) return false;
  return !PASS.test(nameOf(it));
}

function extent(d: Door, it: Item) {
  const tx = -d.n[1], tz = d.n[0], [fx, fz] = yawForward(it.yaw);
  const x = it.x - d.at[0], z = it.z - d.at[1], t = x * tx + z * tz, o = x * d.n[0] + z * d.n[1];
  const ft = Math.abs(fx * tx + fz * tz), fo = Math.abs(fx * d.n[0] + fz * d.n[1]);
  const ht = (fo * it.w + ft * it.d) / 2, ho = (ft * it.w + fo * it.d) / 2;
  return { t0: t - ht, t1: t + ht, o0: o - ho, o1: o + ho };
}

function hides(d: Door, c: Cut, it: Item) {
  const top = it.y + it.h;
  if (top < c.y0 + (hung(it) ? 0.15 : 0.45) || it.y > c.y1 - 0.2) return false;
  const e = extent(d, it);
  return e.o0 < 0.6 && e.o1 > -0.2 && Math.min(e.t1, d.w / 2) - Math.max(e.t0, -d.w / 2) > Math.min(0.3, d.w * 0.3, it.w * 0.5);
}

function dodge(p: Plan, r: PRoom, d: Door, c: Cut, items: Item[]) {
  const w = d.wall, { t0, t1, y0, y1 } = c, mid = (t0 + t1) / 2, width = t1 - t0;
  const clear = () => !items.some((it) => hides(d, c, it));
  const top = Math.max(...items.filter((it) => hides(d, c, it)).map((it) => it.y + it.h));
  const lift = top + 0.1;
  if (lift <= 1.6 && y1 - lift >= 0.9) { moveWindow(d, c, t0, t1, lift, y1); if (clear()) return true; moveWindow(d, c, t0, t1, y0, y1); }
  if (LIVED.has(r.kind) && lift <= 1.5 && Math.min(lidOf(r), lift + 1.1) - lift >= 0.9) { moveWindow(d, c, t0, t1, lift, Math.min(lidOf(r), lift + 1.1)); if (clear()) return true; moveWindow(d, c, t0, t1, y0, y1); }
  for (const k of [1, 0.7]) {
    const half = Math.max(0.4, (width * k) / 2);
    if (half * 2 > width + 1e-6) continue;
    let best = Infinity, at = 0;
    for (const [a, b] of free(w, 0.35, w.len - 0.35, 0.4, c)) {
      if (b - a < half * 2) continue;
      for (let t = a + half; t <= b - half + 1e-6; t += 0.2) {
        const off = Math.abs(t - mid);
        if (off >= best || off > 4) continue;
        moveWindow(d, c, t - half, t + half, y0, y1);
        if (clear() && airy(p, w, t) && discreet(p, w, t - half, t + half)) { best = off; at = t; }
      }
    }
    moveWindow(d, c, t0, t1, y0, y1);
    if (best < Infinity) { moveWindow(d, c, at - half, at + half, y0, y1); return true; }
  }
  return false;
}

function box(it: { x: number; z: number; w: number; d: number; yaw: number }, pad = 0) {
  const [fx, fz] = yawForward(it.yaw), hx = (Math.abs(fz) * it.w + Math.abs(fx) * it.d) / 2 + pad, hz = (Math.abs(fx) * it.w + Math.abs(fz) * it.d) / 2 + pad;
  return [it.x - hx, it.z - hz, it.x + hx, it.z + hz];
}
const hit = (a: number[], b: number[]) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

function rehome(p: Plan, r: PRoom, it: Item, items: Item[], keep: XZ[]) {
  const others = items.filter((o) => o !== it && o.y < it.y + it.h && o.y + o.h > Math.max(it.y, 0.05)).map((o) => box(o, 0.1));
  const ways = hung(it) ? [] : [...anchors(p, r, keep), ...r.doors.map((d) => d.at)];
  let best = 12, to: { x: number; z: number; yaw: number } | null = null;
  for (const w of new Set<Wall>(r.walls)) {
    const sg = w.left === r.i ? 1 : -1, nx = -w.dz * sg, nz = w.dx * sg, yaw = yawFromDir(nx, nz), back = (w.left >= 0 && w.right >= 0 ? 0.08 : 0) + it.d / 2 + 0.03;
    for (const [a, b] of free(w, 0.2, w.len - 0.2, hung(it) ? 0.2 : 0.5)) for (let t = a + it.w / 2; t <= b - it.w / 2; t += 0.3) {
      const x = w.a[0] + w.dx * t + nx * back, z = w.a[1] + w.dz * t + nz * back, far = Math.hypot(x - it.x, z - it.z);
      if (far >= best) continue;
      const B = box({ x, z, w: it.w, d: it.d, yaw });
      if (others.some((o) => hit(o, B))) continue;
      const reach = hung(it) ? 0 : 0.7, F = box({ x: x + (nx * reach) / 2, z: z + (nz * reach) / 2, w: it.w, d: it.d + reach, yaw });
      if (![[F[0], F[1]], [F[2], F[1]], [F[2], F[3]], [F[0], F[3]]].every(([u, v]) => inPoly(r.poly, u, v))) continue;
      if (reach && (others.some((o) => hit(o, F)) || ways.some(([u, v]) => u > F[0] - 0.8 && u < F[2] + 0.8 && v > F[1] - 0.8 && v < F[3] + 0.8))) continue;
      best = far; to = { x, z, yaw };
    }
  }
  if (!to) return false;
  Object.assign(it, to);
  return true;
}

export function clearWindows(p: Plan, items: Item[], keep: XZ[] = []): Item[] { const g = clearWindowsSteps(p, items, keep); for (;;) { const s = g.next(); if (s.done) return s.value; } }
export function* clearWindowsSteps(p: Plan, items: Item[], keep: XZ[] = []): Generator<void, Item[]> {
  rescreen(p);
  yield;
  const by = new Map<number, Item[]>();
  for (const it of items) { const r = p.rooms[it.room]; if (!r || !relaid(r) || treated(r) || !r.windows.length) continue; const l = by.get(it.room); if (l) l.push(it); else by.set(it.room, [it]); }
  const gone = new Set<Item>();
  for (const [i, mine] of by) { yield;
    const r = p.rooms[i], big = mine.filter(tall);
    if (!big.length) continue;
    for (const d of outside(r)) {
      const c = cutOf(d);
      if (!c) continue;
      const live = () => big.filter((it) => !gone.has(it));
      if (!live().some((it) => hides(d, c, it)) || dodge(p, r, d, c, live())) continue;
      if (spared(r)) { dropWindows(p, r, [d]); continue; }
      if (ownerOf(p, i)) { if (outside(r).length > 1) dropWindows(p, r, [d]); continue; }
      for (const it of live()) {
        if (!hides(d, c, it)) continue;
        const name = nameOf(it), riding = mine.some((o) => o !== it && o.y >= it.y + it.h - 0.15 && o.y < it.y + it.h + 0.3 && hit(box(o), box(it)));
        const loose = !FIXED.test(name) && !it.parts && !riding && it.w <= 3.2 && it.d <= 1.3;
        if (loose && rehome(p, r, it, mine.filter((o) => !gone.has(o)), keep)) continue;
        const spare = outside(r).length > 1, needed = NEEDED.test(name) && !mine.some((o) => o !== it && !gone.has(o) && o.kind === it.kind);
        if (loose && !needed && (hung(it) || !spare)) { gone.add(it); continue; }
        if (spare) { dropWindows(p, r, [d]); break; }
      }
    }
  }
  return gone.size ? items.filter((it) => !gone.has(it)) : items;
}
