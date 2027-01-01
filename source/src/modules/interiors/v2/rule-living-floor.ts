import type { Polygon, XZ } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import { itemRect, type Item } from '../furnish.ts';
import { inPoly, inset, overlaps, rArea, rd, rw, type Rect } from '../geom.ts';
import type { Stage } from '../looks/stage.ts';
import type { PRoom } from '../plan.ts';

export const named = (i: Item) => `${i.src ?? ''} ${i.model ?? ''}`.toLowerCase();
export const isIsland = (i: Item) => i.y < 0.2 && /peninsula|island|breakfast_bar/.test(named(i));
export const isCook = (i: Item) => i.y < 0.2 && !isIsland(i) && (i.kind === 'kitchen_counter' || i.kind === 'stove' || i.kind === 'fridge' || (i.kind === 'custom' && /sinkc|sink_kitchen|dishwasher/.test(named(i))));
const isLiving = (i: Item) => i.y < 0.3 && /^(sofa|armchair|coffee_table|rug|tv|bed|twin_bed|desk|fireplace|table|cafe_table|round_table|chair)$/.test(i.kind);

const join = (a: Rect, b: Rect): Rect => ({ x0: Math.min(a.x0, b.x0), z0: Math.min(a.z0, b.z0), x1: Math.max(a.x1, b.x1), z1: Math.max(a.z1, b.z1) });
const gap = (a: Rect, b: Rect) => Math.hypot(Math.max(0, a.x0 - b.x1, b.x0 - a.x1), Math.max(0, a.z0 - b.z1, b.z0 - a.z1));
const SIDES = ['x0', 'x1', 'z0', 'z1'] as const;
type Side = (typeof SIDES)[number];
const out = (s: Side) => (s[1] === '0' ? -1 : 1);
const across = (s: Side): [Side, Side] => (s[0] === 'x' ? ['z0', 'z1'] : ['x0', 'x1']);

export function ahead(i: Item, depth: number): Rect {
  const [fx, fz] = yawForward(i.yaw), o = i.d / 2 + depth / 2;
  return itemRect({ x: i.x + fx * o, z: i.z + fz * o, w: i.w, d: depth, yaw: i.yaw });
}

export function kitchenFloor(r: PRoom, items: Item[]): Rect | null {
  const cook = items.filter(isCook);
  const lead = cook.find((i) => i.kind === 'kitchen_counter') ?? cook.find((i) => i.kind === 'stove') ?? cook.find((i) => i.kind === 'custom');
  if (!lead) return null;
  let core = itemRect(lead);
  const run = [lead];
  for (let grew = true; grew;) {
    grew = false;
    for (const i of cook) if (!run.includes(i) && gap(core, itemRect(i)) < 0.5) { run.push(i); core = join(core, itemRect(i)); grew = true; }
  }
  let zone = inset(core, -0.3);
  for (const i of run) zone = join(zone, ahead(i, 1.25));
  const isle = items.find((i) => isIsland(i) && gap(core, itemRect(i)) < 1.8);
  if (isle) {
    zone = join(zone, inset(itemRect(isle), -0.3));
    for (const i of items) if (i.kind === 'stool' && gap(itemRect(isle), itemRect(i)) < 0.6) zone = join(zone, inset(itemRect(i), -0.15));
  }
  for (const s of SIDES) {
    const [a, b] = across(s), k = out(s), mid = (zone[a] + zone[b]) / 2;
    const at = (d: number): XZ => (s[0] === 'x' ? [zone[s] + k * d, mid] : [mid, zone[s] + k * d]);
    for (let d = 0; d <= 1.1; d += 0.1) if (!inPoly(r.poly, ...at(d))) { zone[s] += k * (d + 0.15); break; }
  }
  zone = { x0: Math.max(zone.x0, r.box.x0), z0: Math.max(zone.z0, r.box.z0), x1: Math.min(zone.x1, r.box.x1), z1: Math.min(zone.z1, r.box.z1) };
  for (const i of items) {
    if (!isLiving(i)) continue;
    const q = inset(itemRect(i), -0.1);
    if (!overlaps(zone, q)) continue;
    let best: Side | null = null, least = Infinity;
    for (const s of SIDES) {
      const to = s === 'x0' ? q.x1 : s === 'x1' ? q.x0 : s === 'z0' ? q.z1 : q.z0, cut = (zone[s] - to) * out(s);
      if ((core[s] - to) * out(s) > 0.05 || cut >= least) continue;
      least = cut; best = s;
    }
    if (best) zone[best] -= out(best) * least;
  }
  return rArea(zone) > 1.5 && rArea(zone) < r.area * 0.6 && rw(zone) > 0.8 && rd(zone) > 0.8 ? zone : null;
}

function clip(ring: XZ[], q: Rect): XZ[] {
  let pts = ring;
  for (const s of SIDES) {
    const ax = s[0] === 'x' ? 0 : 1, k = out(s), lim = q[s], next: XZ[] = [];
    pts.forEach((p, i) => {
      const o = pts[(i + 1) % pts.length], dp = (lim - p[ax]) * k, dO = (lim - o[ax]) * k;
      if (dp >= 0) next.push(p);
      if ((dp >= 0) !== (dO >= 0)) { const t = dp / (dp - dO); next.push([p[0] + (o[0] - p[0]) * t, p[1] + (o[1] - p[1]) * t]); }
    });
    pts = next;
    if (pts.length < 3) return [];
  }
  return pts;
}

const HARD = /tile|lino|ceramic|terrazzo|marble|stone|slate|concrete|mosaic/;

export function layKitchenFloor(st: Stage, r: PRoom, zone: Rect, seed: number) {
  const fin = st.fin[r.i], L = st.o.layout;
  const said = (fin.look.floor || r.src.floorMaterial || (r.src.finish && L.finishes?.[r.src.finish]?.floor) || '').toLowerCase();
  if (r.poly.length > 1 || fin.floor === 'floor_tile' || fin.floor === 'floor_terrazzo' || (HARD.test(said) && !/carpet|plank/.test(said)) || /floor_tile|tile_large|terrazzo/.test(fin.floor)) return;
  const names = /carpet/.test(said) || fin.floor === 'floor_carpet' ? ['tile_large_light', 'vinyl_tile', 'ceramic_tile'] : ['ceramic_tile', 'tile_large_light', 'mosaic_cream_green'];
  const skin = st.surf.surface(names[seed % names.length]) ?? st.surf.surface('ceramic_tile');
  const ring = clip(r.poly[0], zone);
  if (ring.length < 3) return;
  const poly: Polygon = [ring];
  st.cap(skin?.mat ?? 'floor_tile', skin && !skin.tint ? 0xffffff : 0xc8c0b2, poly, 0.002);
  for (const s of SIDES) {
    const [a, b] = across(s), k = out(s), n = Math.max(1, Math.round((zone[b] - zone[a]) / 0.25)), step = (zone[b] - zone[a]) / n;
    let from = -1;
    for (let i = 0; i <= n; i++) {
      const t = zone[a] + (i + 0.5) * step, o = zone[s] + k * 0.12;
      const open = i < n && (s[0] === 'x' ? inPoly(r.poly, o, t) : inPoly(r.poly, t, o));
      if (open && from < 0) from = i;
      if (!open && from >= 0) {
        const len = (i - from) * step, m = zone[a] + from * step + len / 2;
        if (s[0] === 'x') st.M.box('wood', 0x6e5440, zone[s], 0, m, 0.05, 0.006, len);
        else st.M.box('wood', 0x6e5440, m, 0, zone[s], len, 0.006, 0.05);
        from = -1;
      }
    }
  }
}
