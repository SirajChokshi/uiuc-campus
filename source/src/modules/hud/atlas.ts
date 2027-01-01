import type { Bounds, Floor, Polygon, Road, WorldData, XZ } from '../../core/data.ts';
import { boundsOf, ringArea } from '../../core/geo.ts';
import { Cartography, courtFill, roofLift, shift } from './look/cartography.ts';
import { MapViews } from './memcap/maps.ts';
import { isNotable, ROAD_RANK, validPoly } from './util.ts';

export const MAP = {
  void: '#070b13', land: '#151c27', edge: '#0a0f17',
  objective: '#f5b43a', waypoint: '#c77dff', accent: '#ff6a2b',
  text: '#eef2f7', dim: '#a7b3c4',
};

const AREA: Record<string, string> = {
  grass: '#1a2a28', park: '#1c3129', wood: '#173026', garden: '#223329', field: '#272a24', pitch: '#22402f',
  track: '#57352f', sand: '#4a4131', plaza: '#283241', parking: '#1d2430', construction: '#302a24', water: '#173f63', other: '#1a212c',
};
const BUILDING: Record<string, string> = {
  academic: '#3e404d', library: '#45485f', dorm: '#384850', dining: '#4d3f35', commercial: '#483e39', office: '#3a434f', hotel: '#483e39',
  medical: '#493b42', hospital: '#4e3b42', greenhouse: '#334844', canopy: '#2f3641',
  residential: '#313946', house: '#2b323e', parking: '#282f3a', stadium: '#4e463f', arena: '#4e463f', religious: '#3f3c49', utility: '#262c37',
};
interface RoadStyle { color: string; min: number; scale: number; hide: number; width: number }
const ROAD: Record<string, RoadStyle> = {
  path: { color: '#242d39', min: 0.8, scale: 0.8, hide: 1.5, width: 1.5 },
  lot: { color: '#262e3b', min: 0.8, scale: 0.7, hide: 1.5, width: 5 },
  footway: { color: '#283241', min: 0.8, scale: 1, hide: 0.45, width: 2 },
  steps: { color: '#435064', min: 1, scale: 1, hide: 0.9, width: 2 },
  cycleway: { color: '#2e4a4c', min: 0.8, scale: 1, hide: 0.9, width: 2 },
  rail: { color: '#4f5968', min: 1.2, scale: 0.8, hide: 0, width: 4 },
  service: { color: '#343e4e', min: 1, scale: 0.9, hide: 0.45, width: 5 },
  busway: { color: '#565e78', min: 1.4, scale: 0.9, hide: 0, width: 8 },
  residential: { color: '#475267', min: 1.3, scale: 0.95, hide: 0, width: 9 },
  tertiary: { color: '#536077', min: 1.8, scale: 1, hide: 0, width: 11 },
  secondary: { color: '#626d83', min: 2.3, scale: 1, hide: 0, width: 13 },
  primary: { color: '#82796d', min: 2.8, scale: 1, hide: 0, width: 15 },
};
const ROAD_ORDER = Object.keys(ROAD);

interface Shape { poly: Polygon; fill: string; edge?: string }
interface Stroke { pts: XZ[]; style: string; width: number; tunnel: boolean }
interface Cell { b: Bounds; areas: Shape[]; water: Path2D; roads: Stroke[]; buildings: Shape[]; built?: { areas: [string, Path2D][]; water: Path2D; roads: { s: Stroke; p: Path2D }[]; buildings: [string, string, Path2D][] } }

const CELL = 256, TILE = 512;
const SLICE = 2.5;

function trace(p: Path2D, pts: XZ[], close: boolean) {
  p.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) p.lineTo(pts[i][0], pts[i][1]);
  if (close) p.closePath();
}
export function polyPath(poly: Polygon, p = new Path2D()) {
  poly.forEach((r, i) => { if (r.length >= 3) trace(p, ringArea(r) > 0 === (i === 0) ? r : [...r].reverse(), true); });
  return p;
}

const SIDE = /sidewalk|crossing|traffic_island|access_aisle/;
function roadStyle(r: Road) {
  const t = r.tags ?? {};
  if (!ROAD_RANK[r.kind] && r.kind !== 'rail' && (SIDE.test(t.footway ?? '') || SIDE.test(t.cycleway ?? '') || t.highway === 'crossing')) return 'path';
  if (r.kind === 'service' && /parking_aisle|driveway|drive-through/.test(t.service ?? '')) return 'lot';
  return Object.hasOwn(ROAD, r.kind) ? r.kind : 'residential';
}

export class Atlas {
  readonly bounds: Bounds;
  private cells: Cell[] = [];
  private tiles = new Map<string, HTMLCanvasElement>();
  private maxTiles: number;
  private look?: Cartography;
  private partial = new Map<string, { t: HTMLCanvasElement; job: Generator<void> }>();
  readonly views = new MapViews();

  constructor(d: WorldData, low: boolean) {
    this.bounds = d.manifest.bounds;
    this.maxTiles = low ? 40 : 72;
    this.views.store = { tiles: this.tiles, partial: this.partial, edge: TILE };
    if (!low) this.look = new Cartography(d);
    const index = new Map<string, Cell>();
    const cell = (b: Bounds) => {
      const k = `${Math.floor((b.minX + b.maxX) / 2 / CELL)},${Math.floor((b.minZ + b.maxZ) / 2 / CELL)}`;
      let c = index.get(k);
      if (!c) { index.set(k, (c = { b: { ...b }, areas: [], water: new Path2D(), roads: [], buildings: [] })); this.cells.push(c); }
      else { c.b.minX = Math.min(c.b.minX, b.minX); c.b.minZ = Math.min(c.b.minZ, b.minZ); c.b.maxX = Math.max(c.b.maxX, b.maxX); c.b.maxZ = Math.max(c.b.maxZ, b.maxZ); }
      return c;
    };
    const areas: { a: WorldData['areas'][number]; size: number }[] = [];
    for (const a of d.areas ?? []) {
      if (!validPoly(a)) continue;
      if (a.kind === 'water') polyPath(a.polygon, cell(boundsOf(a.polygon[0])).water);
      else areas.push({ a, size: a.kind === 'pitch' || a.kind === 'track' ? 0 : Math.abs(ringArea(a.polygon[0])) });
    }
    areas.sort((p, q) => q.size - p.size);
    for (const { a } of areas) cell(boundsOf(a.polygon[0])).areas.push({ poly: a.polygon, fill: courtFill(a) ?? (Object.hasOwn(AREA, a.kind) ? AREA[a.kind] : AREA.other) });
    for (const r of d.roads ?? []) {
      if (!r.points || r.points.length < 2) continue;
      const style = roadStyle(r);
      const st = ROAD[style], width = Math.round(Math.min(40, Math.max(1, Number(r.width) || st.width)));
      cell(boundsOf(r.points)).roads.push({ pts: r.points, style, width, tunnel: !!r.tunnel });
    }
    for (const b of d.buildings ?? []) {
      if (!validPoly(b)) continue;
      const notable = isNotable(b), fill = shift(Object.hasOwn(BUILDING, b.kind) ? BUILDING[b.kind] : BUILDING.residential, roofLift(b.height) + (notable ? 14 : 0));
      cell(boundsOf(b.polygon[0])).buildings.push({ poly: b.polygon, fill, edge: shift(fill, notable ? 40 : 20) });
    }
  }

  private build(c: Cell) {
    if (c.built) return c.built;
    const areas = new Map<string, Path2D>(), roads = new Map<string, { s: Stroke; p: Path2D }>(), bl = new Map<string, [string, string, Path2D]>();
    for (const a of c.areas) { let p = areas.get(a.fill); if (!p) areas.set(a.fill, (p = new Path2D())); polyPath(a.poly, p); }
    for (const s of c.roads) {
      const k = `${s.style}|${s.width}|${s.tunnel}`;
      let e = roads.get(k);
      if (!e) roads.set(k, (e = { s, p: new Path2D() }));
      trace(e.p, s.pts, false);
    }
    for (const s of c.buildings) { const k = s.fill + s.edge; let e = bl.get(k); if (!e) bl.set(k, (e = [s.fill, s.edge!, new Path2D()])); polyPath(s.poly, e[2]); }
    return (c.built = { areas: [...areas], water: c.water, roads: [...roads.values()], buildings: [...bl.values()] });
  }

  private *paint(g: CanvasRenderingContext2D, x0: number, z0: number, w: number, hgt: number, ppm: number): Generator<void> {
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = MAP.void;
    g.fillRect(0, 0, w, hgt);
    g.setTransform(ppm, 0, 0, ppm, -x0 * ppm, -z0 * ppm);
    const B = this.bounds, px = 1 / ppm, pad = 30;
    g.fillStyle = MAP.land;
    g.fillRect(B.minX, B.minZ, B.maxX - B.minX, B.maxZ - B.minZ);
    g.save();
    g.beginPath(); g.rect(B.minX, B.minZ, B.maxX - B.minX, B.maxZ - B.minZ); g.clip();
    const x1 = x0 + w / ppm, z1 = z0 + hgt / ppm;
    const vis: NonNullable<Cell['built']>[] = [];
    for (const c of this.cells) if (c.b.maxX > x0 - pad && c.b.minX < x1 + pad && c.b.maxZ > z0 - pad && c.b.minZ < z1 + pad) { const fresh = !c.built; vis.push(this.build(c)); if (fresh) yield; }
    for (const c of vis) { for (const [f, p] of c.areas) { g.fillStyle = f; g.fill(p); } yield; }
    const L = this.look, view = [g, x0, z0, x1, z1, ppm] as const;
    if (L) { L.ground(...view); yield; }
    g.fillStyle = AREA.water;
    for (const c of vis) g.fill(c.water);
    L?.shores(...view);
    g.lineJoin = 'round'; g.lineCap = 'round';
    const roads = vis.flatMap((c) => c.roads);
    const overview = ppm < 0.4;
    const width = (s: Stroke) => Math.max(s.width * ROAD[s.style].scale, ROAD[s.style].min * px * (overview ? 0.6 : 1));
    for (const pass of ppm > 0.45 ? [0, 1] : [1]) for (const kind of ROAD_ORDER) {
      const st = ROAD[kind];
      if (ppm < st.hide || (pass === 0 && !(ROAD_RANK[kind] >= 3))) continue;
      for (const { s, p } of roads) {
        if (s.style !== kind) continue;
        const lw = width(s);
        g.globalAlpha = s.tunnel ? 0.35 : overview && kind === 'residential' ? 0.55 : 1;
        g.strokeStyle = pass ? st.color : MAP.edge;
        g.lineWidth = pass ? lw : lw + 2 * px;
        g.stroke(p);
        if (kind === 'rail' && ppm > 0.6) { g.setLineDash([6 * px, 6 * px]); g.strokeStyle = MAP.land; g.lineCap = 'butt'; g.lineWidth = lw * 0.5; g.stroke(p); g.setLineDash([]); g.lineCap = 'round'; }
      }
      yield;
    }
    g.globalAlpha = 1;
    if (L) { L.under(...view); yield; }
    for (const c of vis) for (const [f, e, p] of c.buildings) {
      g.fillStyle = f; g.fill(p);
      if (L && ppm >= 2) L.bevel(g, p, ppm);
      if (ppm > 0.9) { g.strokeStyle = e; g.lineWidth = px; g.stroke(p); }
      yield;
    }
    L?.over(...view, B);
    g.restore();
  }

  private tile(level: number, i: number, j: number, make: boolean, until = Infinity) {
    const k = `${level}/${i}/${j}`;
    let t = this.tiles.get(k);
    if (t) { this.tiles.delete(k); this.tiles.set(k, t); return t; }
    if (!make) return undefined;
    let part = this.partial.get(k);
    if (!part) {
      if (this.partial.size > 6) this.partial.delete(this.partial.keys().next().value!);
      const c = document.createElement('canvas'), ppm = 2 ** level, size = TILE / ppm;
      c.width = c.height = TILE;
      this.partial.set(k, (part = { t: c, job: this.paint(c.getContext('2d', { alpha: false })!, i * size, j * size, TILE, TILE, ppm) }));
    }
    while (!part.job.next().done) if (until !== Infinity && performance.now() > until) return undefined;
    this.partial.delete(k);
    t = part.t;
    this.tiles.set(k, t);
    if (this.tiles.size > this.maxTiles) {
      for (const key of this.tiles.keys()) if (Number(key.slice(0, key.indexOf('/'))) > -2 || this.tiles.size > this.maxTiles + 30) { this.tiles.delete(key); break; }
    }
    return t;
  }

  private outside(i: number, j: number, s: number) {
    const B = this.bounds;
    return (i + 1) * s < B.minX || i * s > B.maxX || (j + 1) * s < B.minZ || j * s > B.maxZ;
  }

  draw(g: CanvasRenderingContext2D, cx: number, cz: number, rx: number, rz: number, scale: number, budget = Infinity) {
    const base = g.getTransform(), hx = rx / scale, hz = rz / scale;
    let level = levelFor(scale), left = budget;
    const until = budget === Infinity ? Infinity : performance.now() + (SLICE * budget) / 2;
    const make = (lv: number, i: number, j: number) => {
      if (left <= 0 || (until !== Infinity && performance.now() > until)) return undefined;
      const t = this.tile(lv, i, j, true, until);
      left = t ? left - 1 : 0;
      return t;
    };
    g.fillStyle = MAP.void;
    g.fillRect(-rx, -rz, rx * 2, rz * 2);
    while (level > -5 && ((2 * hx * 2 ** level) / TILE + 1) * ((2 * hz * 2 ** level) / TILE + 1) > this.maxTiles * 0.7) level--;
    this.views.saw(g.canvas, level, cx, cz, hx, hz);
    const layer = (lv: number) => {
      const ppm = 2 ** lv, size = TILE / ppm, k = scale / ppm, e = 0.5 / k;
      const a = base.a * k, b = base.b * k, c = base.c * k, d = base.d * k;
      let done = true;
      for (let i = Math.floor((cx - hx) / size); i <= Math.floor((cx + hx) / size); i++)
        for (let j = Math.floor((cz - hz) / size); j <= Math.floor((cz + hz) / size); j++) {
          if (this.outside(i, j, size)) continue;
          let t = this.tile(lv, i, j, false);
          if (!t && !(t = make(lv, i, j))) { done = false; continue; }
          const ox = (i * size - cx) * scale, oz = (j * size - cz) * scale;
          g.setTransform(a, b, c, d, base.e + base.a * ox + base.c * oz, base.f + base.b * ox + base.d * oz);
          g.drawImage(t, -e, -e, TILE + 2 * e, TILE + 2 * e);
        }
      g.setTransform(base);
      return done;
    };
    if (budget === Infinity || this.ready(level, cx, cz, hx, hz)) return layer(level);
    const low = Math.max(-5, level - 4), waiting = !this.ready(low, cx, cz, hx, hz);
    for (let lv = low; lv < level; lv++) {
      if (lv > low) left = 0;
      layer(lv);
    }
    left = waiting ? 0 : budget;
    return layer(level);
  }

  private scratch?: CanvasRenderingContext2D;

  prepare(cx: number, cz: number, r: number, scale: number, ms: number) {
    const level = levelFor(scale), size = TILE / 2 ** level, h = r / scale, until = performance.now() + ms;
    for (let i = Math.floor((cx - h) / size); i <= Math.floor((cx + h) / size); i++)
      for (let j = Math.floor((cz - h) / size); j <= Math.floor((cz + h) / size); j++) {
        if (this.outside(i, j, size) || this.tile(level, i, j, false)) continue;
        if (performance.now() > until) return true;
        const t = this.tile(level, i, j, true, until);
        if (!t) return true;
        const s = (this.scratch ??= document.createElement('canvas').getContext('2d')!);
        s.drawImage(t, 0, 0, 1, 1);
      }
    return false;
  }

  private ready(level: number, cx: number, cz: number, hx: number, hz: number) {
    const size = TILE / 2 ** level;
    for (let i = Math.floor((cx - hx) / size); i <= Math.floor((cx + hx) / size); i++)
      for (let j = Math.floor((cz - hz) / size); j <= Math.floor((cz + hz) / size); j++)
        if (!this.outside(i, j, size) && !this.tiles.has(`${level}/${i}/${j}`)) return false;
    return true;
  }
}

const levelFor = (scale: number) => Math.min(3, Math.max(-5, Math.round(Math.log2(scale) + 0.15)));

export function drawFloor(g: CanvasRenderingContext2D, floor: Floor, outline: Polygon | undefined, current: unknown, px: number) {
  const shell = floor.outline?.[0]?.length ? floor.outline : outline;
  if (shell?.[0]?.length) { const p = polyPath(shell); g.fillStyle = '#1b2433'; g.fill(p); g.strokeStyle = '#8e9cb3'; g.lineWidth = 2 * px; g.stroke(p); }
  g.lineWidth = 1.2 * px;
  for (const r of floor.rooms ?? []) {
    if (!r.polygon?.[0]?.length) continue;
    const p = polyPath(r.polygon);
    g.fillStyle = r === current ? '#4f5f7e' : /hall|corridor|lobby/.test(r.kind) ? '#364153' : '#2a3344';
    g.fill(p);
    g.strokeStyle = r === current ? '#b8c6dc' : '#6c7a92'; g.stroke(p);
  }
  for (const o of floor.openings ?? []) {
    if (o.kind === 'window' || !o.at) continue;
    g.fillStyle = o.kind === 'exit' ? MAP.accent : '#c9d1dc';
    const s = (o.kind === 'exit' ? 3 : 1.6) * px;
    g.fillRect(o.at[0] - s, o.at[1] - s, s * 2, s * 2);
  }
  g.strokeStyle = '#8fb6d9'; g.lineWidth = 1.5 * px;
  for (const l of floor.links ?? []) if (l.at) g.strokeRect(l.at[0] - 3.5 * px, l.at[1] - 3.5 * px, 7 * px, 7 * px);
}
