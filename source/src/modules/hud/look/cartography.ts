import type { Area, Bounds, TerrainGrid, WorldData, XZ } from '../../../core/data.ts';
import { boundsOf, ringArea, yawForward } from '../../../core/geo.ts';

type G = CanvasRenderingContext2D;

export function shift(hex: string, by: number) {
  const n = parseInt(hex.slice(1), 16), f = (v: number) => Math.min(255, v + by).toString(16).padStart(2, '0');
  return `#${f(n >> 16)}${f((n >> 8) & 255)}${f(n & 255)}`;
}
export const roofLift = (height: number) => (height > 30 ? 12 : height > 16 ? 7 : height > 9 ? 3 : 0);

const COURT = /tennis|basketball|pickleball|futsal/;
export const courtFill = ({ kind, sport = '' }: Area) => (kind !== 'pitch' ? undefined : COURT.test(sport) ? '#27405a' : /beach/.test(sport) ? '#4a4131' : undefined);

interface Item { b: Bounds; make: () => Path2D; p?: Path2D }
const pathOf = (i: Item) => (i.p ??= i.make());
const hits = (b: Bounds, x0: number, z0: number, x1: number, z1: number) => b.maxX > x0 && b.minX < x1 && b.maxZ > z0 && b.minZ < z1;

const CELL = 128, TAU = Math.PI * 2;
const key = (i: number, j: number) => i * 8192 + j;
class Grid<T> {
  private cells = new Map<number, T[]>();
  at(x: number, z: number) {
    const k = key(Math.floor(x / CELL), Math.floor(z / CELL));
    let c = this.cells.get(k);
    if (!c) this.cells.set(k, (c = []));
    return c;
  }
  add(b: Bounds, v: T) { for (let i = Math.floor(b.minX / CELL); i <= Math.floor(b.maxX / CELL); i++) for (let j = Math.floor(b.minZ / CELL); j <= Math.floor(b.maxZ / CELL); j++) this.at(i * CELL, j * CELL).push(v); }
  near(x0: number, z0: number, x1: number, z1: number) {
    const out: T[][] = [];
    for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++) for (let j = Math.floor(z0 / CELL); j <= Math.floor(z1 / CELL); j++) { const c = this.cells.get(key(i, j)); if (c) out.push(c); }
    return out;
  }
}

function trace(p: Path2D, pts: XZ[], close = false, dx = 0, dz = 0) {
  p.moveTo(pts[0][0] + dx, pts[0][1] + dz);
  for (let i = 1; i < pts.length; i++) p.lineTo(pts[i][0] + dx, pts[i][1] + dz);
  if (close) p.closePath();
  return p;
}
const item = (pts: XZ[], close = false): Item => ({ b: boundsOf(pts), make: () => trace(new Path2D(), pts, close) });

function shadowOf(ring: XZ[], h: number, long: boolean): Item {
  const k = Math.min(14, 1 + h * 0.38), dx = k * 0.7, dz = k, b = boundsOf(ring);
  b.maxX += dx; b.maxZ += dz;
  return { b, make: () => {
    const r = ringArea(ring) > 0 ? ring : [...ring].reverse(), p = trace(new Path2D(), r, true, dx, dz);
    if (long) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [ax, az] = r[j], [bx, bz] = r[i];
      if ((bz - az) * dx - (bx - ax) * dz <= 0) continue;
      p.moveTo(ax, az); p.lineTo(ax + dx, az + dz); p.lineTo(bx + dx, bz + dz); p.lineTo(bx, bz); p.closePath();
    }
    return p;
  } };
}

function reliefOf(t: TerrainGrid | undefined) {
  if (!t?.heights?.length || t.cols < 3 || t.rows < 3 || !(t.cell > 0)) return null;
  const { cols, rows, heights, cell } = t, c = document.createElement('canvas');
  c.width = cols; c.height = rows;
  const g = c.getContext('2d')!, img = g.createImageData(cols, rows), d = img.data;
  let lo = Infinity, hi = -Infinity;
  for (const v of heights) { if (v < lo) lo = v; if (v > hi) hi = v; }
  const span = Math.max(4, hi - lo), at = (i: number, j: number) => heights[Math.max(0, Math.min(rows - 1, j)) * cols + Math.max(0, Math.min(cols - 1, i))] || 0;
  for (let j = 0, o = 0; j < rows; j++) for (let i = 0; i < cols; i++, o += 4) {
    const lit = Math.max(-1, Math.min(1, ((at(i + 1, j + 1) - at(i - 1, j - 1)) / (2.8 * cell)) * 9));
    const v = lit * 0.7 + ((at(i, j) - lo) / span - 0.35) * 0.5;
    const s = v > 0 ? [120, 150, 190] : [0, 4, 12];
    d[o] = s[0]; d[o + 1] = s[1]; d[o + 2] = s[2]; d[o + 3] = Math.abs(v) * (v > 0 ? 42 : 110);
  }
  g.putImageData(img, 0, 0);
  return { c, x: t.minX - cell / 2, z: t.minZ - cell / 2, w: cols * cell, h: rows * cell };
}

function boxOf(r: XZ[]) {
  let best = 0, ux = 1, uz = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const dx = r[i][0] - r[j][0], dz = r[i][1] - r[j][1], l = Math.hypot(dx, dz);
    if (l > best) { best = l; ux = dx / l; uz = dz / l; }
  }
  let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
  for (const [x, z] of r) { const a = x * ux + z * uz, b = z * ux - x * uz; a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b); }
  let L = (a1 - a0) / 2, W = (b1 - b0) / 2;
  if (Math.min(L, W) < 3 || Math.abs(ringArea(r)) < 4 * L * W * 0.85) return null;
  const a = (a0 + a1) / 2, b = (b0 + b1) / 2, cx = a * ux - b * uz, cz = a * uz + b * ux;
  if (W > L) { [L, W] = [W, L]; [ux, uz] = [-uz, ux]; }
  return { L: L - 1.2, W: W - 1.2, at: (u: number, v: number): XZ => [cx + u * ux - v * uz, cz + u * uz + v * ux] };
}

function courtOf(a: Area): Path2D | null {
  const s = a.sport ?? '', net = /tennis|pickleball|volley/.test(s);
  if (!net && !/soccer|football|basketball|futsal/.test(s)) return null;
  const o = boxOf(a.polygon[0]);
  if (!o) return null;
  const { L, W, at: A } = o, p = trace(new Path2D(), [A(-L, -W), A(L, -W), A(L, W), A(-L, W)], true);
  trace(p, [A(0, -W), A(0, W)]);
  if (net) return p;
  const [cx, cz] = A(0, 0), r = Math.min(9, W * 0.27);
  p.moveTo(cx + r, cz); p.arc(cx, cz, r, 0, TAU);
  for (const e of [-L, L]) trace(p, [A(e, -W / 2), A(e * 0.7, -W / 2), A(e * 0.7, W / 2), A(e, W / 2)]);
  return p;
}

const union = (items: Item[], x0: number, z0: number, x1: number, z1: number) => {
  const all = new Path2D();
  for (const i of items) if (hits(i.b, x0, z0, x1, z1)) all.addPath(pathOf(i));
  return all;
};
const disc = (p: Path2D, x: number, z: number, r: number) => { p.moveTo(x + r, z); p.arc(x, z, r, 0, TAU); };

export class Cartography {
  private trees = new Grid<number>();
  private blocks = new Grid<Item>();
  private doors = new Grid<Item>();
  private courts: Item[] = [];
  private water: Item[] = [];
  private lanes: Item[] = [];
  private crossings: Item[] = [];
  private terrain: TerrainGrid;
  private relief?: ReturnType<typeof reliefOf>;

  constructor(d: WorldData) {
    this.terrain = d.terrain;
    for (const p of d.props ?? []) if (p.kind === 'tree' && p.at) this.trees.at(p.at[0], p.at[1]).push(p.at[0], p.at[1], Math.max(1.5, Math.min(6.5, (p.radius || 3) * 0.62)));
    for (const a of d.areas ?? []) {
      const r = a.polygon?.[0];
      if (!r || r.length < 3) continue;
      if (a.kind === 'water') this.water.push({ b: boundsOf(r), make: () => a.polygon.filter((q) => q.length > 2).reduce((p, q) => trace(p, q, true), new Path2D()) });
      else if (a.kind === 'pitch') { const p = courtOf(a); if (p) this.courts.push({ b: boundsOf(r), make: () => p }); }
    }
    for (const r of d.roads ?? []) {
      if (!r.points || r.points.length < 2 || r.tunnel) continue;
      const t = r.tags ?? {};
      if (t.footway === 'crossing' || t.highway === 'crossing') {
        const mark = `${t.crossing} ${t['crossing:markings']}`;
        if (/zebra|ladder|\bmarked/.test(mark)) this.crossings.push(item(r.points));
      } else if (!r.oneway && r.lanes >= 2 && r.width >= 8 && /primary|secondary|tertiary/.test(r.kind)) this.lanes.push(item(r.points));
    }
    for (const b of d.buildings ?? []) {
      if (!(b.polygon?.[0]?.length >= 3)) continue;
      const h = b.height || 6, s = shadowOf(b.polygon[0], h, h > 8);
      this.blocks.add(s.b, s);
      const e = b.name && b.kind !== 'house' ? b.entrances?.find((q) => q.main) : undefined;
      if (e?.at && Number.isFinite(e.yaw)) {
        const [fx, fz] = yawForward(e.yaw), at = (f: number, w: number): XZ => [e.at[0] + fx * f - fz * w, e.at[1] + fz * f + fx * w];
        this.doors.at(e.at[0], e.at[1]).push(item([at(0.8, 0), at(3.6, 1.9), at(3.6, -1.9)], true));
      }
    }
  }

  ground(g: G, x0: number, z0: number, x1: number, z1: number, ppm: number) {
    if (this.relief === undefined) this.relief = reliefOf(this.terrain);
    const R = this.relief;
    if (R) {
      const k = R.c.width / R.w, sx = Math.max(0, Math.floor((x0 - R.x) * k) - 1), sy = Math.max(0, Math.floor((z0 - R.z) * k) - 1);
      const sw = Math.min(R.c.width, Math.ceil((x1 - R.x) * k) + 1) - sx, sh = Math.min(R.c.height, Math.ceil((z1 - R.z) * k) + 1) - sy;
      if (sw > 0 && sh > 0) g.drawImage(R.c, sx, sy, sw, sh, R.x + sx / k, R.z + sy / k, sw / k, sh / k);
    }
    if (ppm < 0.5) return;
    if (ppm >= 1) { g.strokeStyle = 'rgba(220,235,230,.28)'; g.lineWidth = Math.max(1 / ppm, 0.3); g.stroke(union(this.courts, x0, z0, x1, z1)); }
    const body = new Path2D(), fine = ppm >= 2, shade = new Path2D(), lit = new Path2D(), least = ppm < 1 ? 3 : 0;
    for (const t of this.trees.near(x0 - 12, z0 - 12, x1 + 8, z1 + 8)) for (let i = 0; i < t.length; i += 3) {
      const x = t[i], z = t[i + 1], r = t[i + 2];
      if (r < least || x < x0 - 12 || x > x1 + 8 || z < z0 - 12 || z > z1 + 8) continue;
      disc(body, x, z, r);
      if (fine) { disc(shade, x + r * 0.4, z + r * 0.5, r); disc(lit, x - r * 0.28, z - r * 0.28, r * 0.58); }
    }
    if (fine) { g.fillStyle = 'rgba(0,6,10,.35)'; g.fill(shade); }
    g.fillStyle = ppm >= 1 ? 'rgba(52,98,74,.42)' : 'rgba(52,92,70,.34)'; g.fill(body);
    if (fine) { g.fillStyle = 'rgba(110,160,120,.13)'; g.fill(lit); }
  }

  shores(g: G, x0: number, z0: number, x1: number, z1: number, ppm: number) {
    if (ppm < 0.25) return;
    const w = Math.max(5, 3 / ppm);
    for (const i of this.water) {
      if (!hits(i.b, x0, z0, x1, z1)) continue;
      const p = pathOf(i);
      g.save();
      g.strokeStyle = 'rgba(130,195,235,.3)'; g.lineWidth = 1 / ppm; g.stroke(p);
      g.clip(p, 'evenodd');
      g.strokeStyle = 'rgba(90,170,220,.08)'; g.lineWidth = w * 4; g.stroke(p);
      g.strokeStyle = 'rgba(110,185,230,.14)'; g.lineWidth = w * 1.6; g.stroke(p);
      g.restore();
    }
  }

  under(g: G, x0: number, z0: number, x1: number, z1: number, ppm: number) {
    if (ppm < 0.5) return;
    if (ppm >= 2) {
      g.lineCap = 'butt';
      g.setLineDash([3, 5]); g.lineWidth = Math.max(0.3, 1 / ppm); g.strokeStyle = 'rgba(230,200,130,.3)'; g.stroke(union(this.lanes, x0, z0, x1, z1));
      g.setLineDash([0.6, 0.7]); g.lineWidth = 3; g.strokeStyle = 'rgba(230,236,245,.3)'; g.stroke(union(this.crossings, x0 - 3, z0 - 3, x1 + 3, z1 + 3));
      g.setLineDash([]); g.lineCap = 'round';
    }
    g.fillStyle = 'rgba(2,5,12,.5)';
    g.fill(union([...new Set(this.blocks.near(x0, z0, x1, z1).flat())], x0, z0, x1, z1));
  }

  bevel(g: G, p: Path2D, ppm: number) {
    const e = Math.max(1.2 / ppm, 0.5);
    g.save(); g.clip(p); g.lineWidth = e * 2;
    g.translate(e, e); g.strokeStyle = 'rgba(255,255,255,.1)'; g.stroke(p);
    g.translate(-2 * e, -2 * e); g.strokeStyle = 'rgba(0,0,0,.16)'; g.stroke(p);
    g.restore();
  }

  over(g: G, x0: number, z0: number, x1: number, z1: number, ppm: number, b: Bounds) {
    if (ppm >= 2) { g.fillStyle = 'rgba(235,240,248,.5)'; g.fill(union(this.doors.near(x0 - 5, z0 - 5, x1 + 5, z1 + 5).flat(), x0, z0, x1, z1)); }
    const w = Math.min(160, 60 / ppm), W = b.maxX - b.minX, H = b.maxZ - b.minZ;
    const side = (x: number, z: number, dx: number, dz: number) => {
      const rx = dx ? Math.min(x, x + dx * w) : b.minX, rz = dz ? Math.min(z, z + dz * w) : b.minZ, rw = dx ? w : W, rh = dz ? w : H;
      if (rx > x1 || rz > z1 || rx + rw < x0 || rz + rh < z0) return;
      const k = g.createLinearGradient(x, z, x + dx * w, z + dz * w);
      k.addColorStop(0, 'rgba(7,11,19,.7)'); k.addColorStop(1, 'rgba(7,11,19,0)');
      g.fillStyle = k; g.fillRect(rx, rz, rw, rh);
    };
    side(b.minX, 0, 1, 0); side(b.maxX, 0, -1, 0); side(0, b.minZ, 0, 1); side(0, b.maxZ, 0, -1);
  }
}
