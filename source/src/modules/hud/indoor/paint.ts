import type { Bounds, Building, Polygon, XZ } from '../../../core/data.ts';
import { isDrivable, yawForward } from '../../../core/geo.ts';
import type { Ctx } from '../../../core/types.ts';
import { polyPath } from '../atlas.ts';
import { ICONS } from '../dom.ts';
import { FONT, polyline, type ToScreen } from '../draw.ts';
import { DISPLAY, INK, inkOn } from '../look/marks.ts';
import { clamp, shortStreet } from '../util.ts';
import { FLOOR, FURNITURE, WALL, type FloorPlan, type Indoor, type PlanRoom, type PlanWay, type Use, type WayKind } from './plan.ts';

type G = CanvasRenderingContext2D;
const TAU = Math.PI * 2;

Object.assign(ICONS, {
  exit: 'M10 4H5v16h5M9 12h11m-4-4.5 4.5 4.5-4.5 4.5',
  stairs: 'M3 20h5v-5h5v-5h5V5h3',
  elevator: 'M5 3h14v18H5zM9 10l3-3.5 3 3.5M9 14l3 3.5 3-3.5',
  ramp: 'M3 19h18V8zM6 10l9-5m-4.5-.5L15 5l-1 4.5',
  door: 'M5 21V3h10v18M3 21h14M12 12v.5M18 9l3 3-3 3',
  plan: 'M3 4h18v16H3zM3 12h6M13 12h8M11 4v5M15 12v3',
  hanger: 'M10 6a2 2 0 113 1.7c-.6.4-1 .8-1 1.6v1L3 17v2h18v-2l-9-6.7',
  desk: 'M3 11h18M5 11v9M19 11v9M13 11v5h6M7 4h10v7H7z',
  screen: 'M3 6h18v12H3zM8 21h8M12 18v3',
  floorup: 'M6 15l6-6 6 6',
  floordown: 'M6 9l6 6 6-6',
});

export const SIGN: Record<WayKind, { c: string; icon: string }> = {
  exit: { c: '#ef4b4b', icon: 'exit' }, stairs: { c: '#2fb67c', icon: 'stairs' }, elevator: { c: '#3d8bff', icon: 'elevator' },
  ramp: { c: '#2fb67c', icon: 'ramp' }, door: { c: '#a78bfa', icon: 'door' }, home: { c: '#5fb98a', icon: 'home' },
};

export const TINT: Record<Use, string> = {
  way: '#4a5870', study: '#33456b', work: '#343d52', food: '#6a4933', social: '#4f4266', shop: '#2f5459', sport: '#2f5540',
  stage: '#5e3a4c', living: '#474a5e', care: '#5f3c42', wet: '#2c5266', core: '#2f4a47', service: '#2a303c', home: '#3d6656', plain: '#3a4457',
};
const SHELL = '#202836', WALLC = '#dfe6f0', GLASS = '#6cc4ff';

const glyphs = new Map<string, Path2D>();
const glyph = (n: string) => { let p = glyphs.get(n); if (!p) glyphs.set(n, (p = new Path2D(ICONS[n] ?? ICONS.dot))); return p; };
const rgb = (c: string) => { const n = parseInt(c.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
const lift = (c: string, k: number) => `rgb(${rgb(c).map((v) => Math.round(clamp(v + k, 0, 255))).join(',')})`;

function segs(a: number[]) { const p = new Path2D(); for (let i = 0; i + 3 < a.length; i += 4) { p.moveTo(a[i], a[i + 1]); p.lineTo(a[i + 2], a[i + 3]); } return p; }

interface Art {
  all: Path2D; fills: [string, Path2D][]; here?: Path2D;
  walls: Path2D; outer: Path2D; windows: Path2D; furniture: Path2D; treads: Path2D; flights: Path2D;
  raster?: HTMLCanvasElement; shade?: HTMLCanvasElement;
  rooms: Map<PlanRoom, Path2D>;
}

const cache = new WeakMap<FloorPlan, { here?: string; art: Art }>();
export function artOf(p: FloorPlan, here?: string): Art {
  const c = cache.get(p);
  if (c && c.here === here) return c.art;
  const all = new Path2D(), fills = new Map<string, Path2D>(), rooms = new Map<PlanRoom, Path2D>();
  for (const r of [...p.rooms].sort((a, b) => b.area - a.area)) {
    const path = polyPath(r.poly), fill = r.closed ? lift(TINT[r.use], -16) : TINT[r.use];
    rooms.set(r, path); polyPath(r.poly, all);
    if (!fills.has(fill)) fills.set(fill, new Path2D());
    polyPath(r.poly, fills.get(fill));
  }
  const furniture = new Path2D();
  for (const q of p.furniture) { furniture.moveTo(q[0][0], q[0][1]); for (let i = 1; i < q.length; i++) furniture.lineTo(q[i][0], q[i][1]); furniture.closePath(); }
  const treads = new Path2D(), flights = new Path2D();
  for (const f of p.flights) {
    polyPath(f.poly, flights);
    const [fx, fz] = yawForward(f.yaw), ring = f.poly[0];
    let s0 = Infinity, s1 = -Infinity, t0 = Infinity, t1 = -Infinity;
    for (const [x, z] of ring) { const s = x * fx + z * fz, t = -x * fz + z * fx; s0 = Math.min(s0, s); s1 = Math.max(s1, s); t0 = Math.min(t0, t); t1 = Math.max(t1, t); }
    const step = Math.max(0.4, (s1 - s0) / 40);
    for (let s = s0 + step; s < s1 - 0.05; s += step) { treads.moveTo(fx * s - fz * t0, fz * s + fx * t0); treads.lineTo(fx * s - fz * t1, fz * s + fx * t1); }
  }
  const mine = here ? p.rooms.find((r) => r.id === here) : undefined;
  const art: Art = { all, fills: [...fills], here: mine && mine.area < 1500 ? rooms.get(mine) : undefined, walls: segs(p.walls), outer: segs(p.outer), windows: segs(p.windows), furniture, treads, flights, rooms, raster: p.trace ? raster(p, mine?.id) : undefined };
  if (art.raster) art.shade = silhouette(art.raster);
  cache.set(p, { here, art });
  return art;
}

function silhouette(src: HTMLCanvasElement) {
  const cv = document.createElement('canvas'), k = Math.min(1, 256 / Math.max(src.width, src.height)), m = 8;
  cv.width = Math.ceil(src.width * k) + 2 * m; cv.height = Math.ceil(src.height * k) + 2 * m;
  const q = cv.getContext('2d')!;
  q.shadowColor = 'rgba(0,0,0,.9)'; q.shadowBlur = 5; q.shadowOffsetX = cv.width;
  q.drawImage(src, m - cv.width, m, src.width * k, src.height * k);
  cv.dataset.k = String(k);
  return cv;
}

function raster(p: FloorPlan, here?: string) {
  const { grid: g, cells, room, rise } = p.trace!, { w, h } = g, N = w * h;
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const q = cv.getContext('2d')!, img = q.createImageData(w, h), d = img.data;
  const pal = p.rooms.map((r) => { const base = r.use === 'plain' ? TINT.way : TINT[r.use]; return rgb(base).map((v) => v + (r.id === here && r.area < 1500 && p.rooms.length > 1 ? 14 : 0)); });
  const rest = rgb(TINT.way), wall = [176, 187, 204];
  const shade = new Uint8Array(N).fill(9), R = clamp(Math.round(0.9 / g.cell), 2, 8);
  for (let c = 0; c < N; c++) if (cells[c] === WALL || !cells[c]) shade[c] = 0;
  for (let c = w + 1; c < N; c++) if (shade[c]) shade[c] = Math.min(shade[c], shade[c - 1] + 1, shade[c - w] + 1);
  for (let c = N - w - 2; c >= 0; c--) if (shade[c]) shade[c] = Math.min(shade[c], shade[c + 1] + 1, shade[c + w] + 1);
  for (let c = 0; c < N; c++) {
    const k = cells[c], o = c * 4;
    if (!k) continue;
    if (k === WALL) {
      let n = 4; if (!cells[c - 1] || !cells[c + 1] || !cells[c - w] || !cells[c + w]) n = 2;
      d[o] = wall[0]; d[o + 1] = wall[1]; d[o + 2] = wall[2]; d[o + 3] = n === 2 ? 150 : 255; continue;
    }
    const col = pal[room[c]] ?? rest, edge = Math.min(1, shade[c] / R);
    let m = (0.78 + 0.22 * edge) * clamp(1 + rise[c] * 0.07, 0.82, 1.18);
    if (k === FURNITURE) m *= c > 0 && c > w && (cells[c - 1] === FLOOR || cells[c - w] === FLOOR) ? 1.5 : 1.28;
    d[o] = Math.min(255, col[0] * m); d[o + 1] = Math.min(255, col[1] * m); d[o + 2] = Math.min(255, col[2] * m); d[o + 3] = 255;
  }
  q.putImageData(img, 0, 0);
  return cv;
}

function onGrid(g: G, p: FloorPlan, cv: HTMLCanvasElement, k = 1, m = 0) {
  const G2 = p.trace!.grid;
  g.save();
  g.transform(G2.c * G2.cell, -G2.s * G2.cell, G2.s * G2.cell, G2.c * G2.cell, G2.ox, G2.oz);
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
  g.drawImage(cv, -m, -m, cv.width / k, cv.height / k);
  g.restore();
}

export function drawPlan(g: G, p: FloorPlan, k: number, here?: string, lit?: PlanRoom) {
  const A = artOf(p, here), px = 1 / k, span = Math.max(p.bounds.maxX - p.bounds.minX, p.bounds.maxZ - p.bounds.minZ);
  const drop = clamp(6 * px, 0.25, 1.5);
  g.lineCap = 'square'; g.lineJoin = 'miter'; g.miterLimit = 3;
  if (A.raster) {
    g.translate(drop * 0.6, drop); onGrid(g, p, A.shade!, Number(A.shade!.dataset.k), 8 / Number(A.shade!.dataset.k)); g.translate(-drop * 0.6, -drop); onGrid(g, p, A.raster);
    g.fillStyle = 'rgba(225,235,250,.16)'; g.fill(A.furniture);
    g.strokeStyle = 'rgba(5,9,16,.35)'; g.lineWidth = Math.min(px, 0.08); g.stroke(A.furniture);
    if (p.flights.length) { g.save(); g.clip(A.flights); g.strokeStyle = 'rgba(200,255,225,.45)'; g.lineWidth = px; g.stroke(A.treads); g.restore(); }
    if (lit && lit.use !== 'way') { g.strokeStyle = 'rgba(255,160,110,.9)'; g.lineWidth = 1.5 * px; g.setLineDash([4 * px, 3 * px]); g.stroke(A.rooms.get(lit)!); g.setLineDash([]); }
    g.strokeStyle = WALLC; g.lineCap = 'round'; g.lineWidth = clamp(0.1, 1.5 * px, 3 * px); g.stroke(A.walls);
    g.lineCap = 'butt';
    g.strokeStyle = '#10233a'; g.lineWidth = Math.max(3.4 * px, Math.min(0.3, 7 * px)); g.stroke(A.windows);
    g.strokeStyle = GLASS; g.lineWidth = Math.max(1.6 * px, Math.min(0.12, 3 * px)); g.stroke(A.windows);
    return;
  }
  g.save(); g.translate(drop * 0.6, drop); g.lineJoin = 'round'; g.strokeStyle = 'rgba(0,0,0,.2)'; g.lineWidth = 6 * px + 1; g.stroke(A.all); g.fillStyle = g.strokeStyle = 'rgba(0,0,0,.45)'; g.lineWidth = 1.2; g.fill(A.all); g.stroke(A.all); g.restore();
  g.fillStyle = g.strokeStyle = SHELL; g.lineWidth = span > 40 ? 1.6 : 0.8; g.lineJoin = 'round'; g.stroke(A.all); g.fill(A.all); g.lineJoin = 'miter';
  for (const [c, path] of A.fills) { g.fillStyle = c; g.fill(path); }
  if (A.here && p.rooms.length > 1) { g.fillStyle = 'rgba(190,215,255,.13)'; g.fill(A.here); }
  if (lit) { g.fillStyle = 'rgba(255,140,80,.28)'; g.fill(A.rooms.get(lit)!); }
  if (k > 4) {
    g.fillStyle = `rgba(225,235,250,${clamp((k - 4) / 80, 0.05, 0.16)})`; g.fill(A.furniture);
    if (k > 12) { g.strokeStyle = 'rgba(5,9,16,.3)'; g.lineWidth = px; g.stroke(A.furniture); }
  }
  if (p.flights.length) { g.save(); g.clip(A.flights); g.strokeStyle = 'rgba(200,255,225,.4)'; g.lineWidth = px; g.stroke(A.treads); g.restore(); }
  if (p.sketch) { g.strokeStyle = 'rgba(190,205,225,.7)'; g.lineWidth = 1.4 * px; g.stroke(A.walls); return; }
  g.strokeStyle = '#aab6c9'; g.lineWidth = clamp(0.14, 1.3 * px, 3.5 * px); g.stroke(A.walls);
  g.strokeStyle = WALLC; g.lineWidth = clamp(0.32, 2.6 * px, 7 * px); g.stroke(A.outer);
  g.lineCap = 'butt';
  g.strokeStyle = GLASS; g.lineWidth = clamp(0.12, 1.3 * px, 3 * px); g.stroke(A.windows);
}

export class Surroundings {
  private blocks: Path2D | null = null;
  private shell: Path2D | null = null;
  private roads: { path: Path2D; width: number; minor: boolean }[] = [];
  readonly names: { name: string; at: XZ; angle: number }[] = [];

  constructor(ctx: Ctx, I: Indoor, b: Bounds) {
    if (!I.sited) return;
    const cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2, R = Math.max(b.maxX - b.minX, b.maxZ - b.minZ) / 2 + 120;
    try {
      this.blocks = new Path2D();
      for (const o of ctx.geo.buildingsNear(cx, cz, R) as Building[]) if (o.id !== I.buildingId && !I.joined.includes(o.id) && o.polygon?.[0]?.length > 2) polyPath(o.polygon, this.blocks);
      if (I.footprint) this.shell = polyPath(I.footprint);
      for (const id of I.joined) { const o = ctx.geo.buildings.get(id); if (o?.polygon?.[0] && this.shell) polyPath(o.polygon, this.shell); }
      const seen = new Set<string>();
      for (const hit of ctx.geo.roadsNear(cx, cz, R)) {
        const r = hit.road;
        if (r.tunnel || r.points.length < 2) continue;
        const minor = !isDrivable(r), path = new Path2D();
        r.points.forEach(([x, z], i) => (i ? path.lineTo(x, z) : path.moveTo(x, z)));
        this.roads.push({ path, width: clamp(Number(r.width) || (minor ? 2 : 9), 1.5, 24), minor });
        if (!minor && r.name && !seen.has(r.name) && hit.dist < R - 70 && this.names.length < 6) {
          seen.add(r.name);
          const a = r.points[hit.seg], c = r.points[hit.seg + 1] ?? a;
          let angle = Math.atan2(c[1] - a[1], c[0] - a[0]);
          if (angle > Math.PI / 2) angle -= Math.PI; else if (angle < -Math.PI / 2) angle += Math.PI;
          this.names.push({ name: shortStreet(r.name), at: [hit.x, hit.z], angle });
        }
      }
      this.roads.sort((m, n) => +n.minor - +m.minor);
    } catch {   }
  }

  draw(g: G, k: number, under: boolean) {
    if (!this.blocks) return;
    g.save();
    g.globalAlpha = under ? 0.45 : 1;
    g.lineCap = g.lineJoin = 'round';
    for (const r of this.roads) { g.strokeStyle = r.minor ? '#161e2b' : '#1d2736'; g.lineWidth = Math.max(r.width, 1 / k); g.stroke(r.path); }
    g.fillStyle = '#141b27'; g.fill(this.blocks);
    g.strokeStyle = '#222c3c'; g.lineWidth = 1 / k; g.stroke(this.blocks);
    if (this.shell) {
      g.fillStyle = 'rgba(40,52,72,.45)'; g.fill(this.shell);
      g.strokeStyle = 'rgba(150,170,200,.35)'; g.setLineDash([6 / k, 5 / k]); g.lineWidth = 1.3 / k; g.stroke(this.shell);
    }
    g.restore();
  }
}

export function backdrop(g: G, w: number, h: number, o: [number, number], k: number) {
  g.fillStyle = '#0c121c'; g.fillRect(0, 0, w, h);
  let step = 5 * k;
  while (step < 28) step *= 2;
  while (step > 140) step /= 2;
  g.beginPath();
  for (let x = ((o[0] % step) + step) % step; x < w; x += step) { g.moveTo(Math.round(x) + 0.5, 0); g.lineTo(Math.round(x) + 0.5, h); }
  for (let y = ((o[1] % step) + step) % step; y < h; y += step) { g.moveTo(0, Math.round(y) + 0.5); g.lineTo(w, Math.round(y) + 0.5); }
  g.lineWidth = 1; g.strokeStyle = 'rgba(130,160,210,.06)'; g.stroke();
}

export function waySign(g: G, w: PlanWay, x: number, y: number, r: number, hot = false) {
  const { c, icon } = SIGN[w.kind];
  if (hot) r += 2.5;
  if (w.kind === 'exit' && w.yaw !== undefined) {
    g.save(); g.translate(x, y); g.rotate(-w.yaw);
    g.beginPath(); g.moveTo(-5, -r - 4); g.lineTo(0, -r - 9); g.lineTo(5, -r - 4);
    g.lineJoin = g.lineCap = 'round'; g.strokeStyle = INK; g.lineWidth = 5.5; g.stroke(); g.strokeStyle = '#ff8a80'; g.lineWidth = 2.6; g.stroke();
    g.restore();
  }
  g.beginPath(); g.roundRect(x - r - 1.5, y - r - 0.5, r * 2 + 3, r * 2 + 3, r * 0.45); g.fillStyle = 'rgba(4,7,12,.85)'; g.fill();
  g.beginPath(); g.roundRect(x - r, y - r, r * 2, r * 2, r * 0.35); g.fillStyle = c; g.fill();
  g.lineWidth = 1.2; g.strokeStyle = 'rgba(255,255,255,.45)'; g.stroke();
  const s = (r * 1.35) / 24;
  g.save(); g.translate(x - 12 * s, y - 12 * s); g.scale(s, s);
  g.strokeStyle = w.kind === 'home' || w.kind === 'door' ? inkOn(c) : '#fff'; g.lineWidth = 2.6; g.lineJoin = g.lineCap = 'round'; g.stroke(glyph(icon)); g.restore();
  if ((w.up || w.down) && !(w.up && w.down)) pip(g, x + r, y - r + 2, !!w.up, c);
  else if (w.up && w.down && w.kind !== 'elevator') pip(g, x + r, y - r + 2, null, c);
}

export function pip(g: G, x: number, y: number, up: boolean | null, c: string, r = 6.5) {
  g.beginPath(); g.arc(x, y, r, 0, TAU); g.fillStyle = '#101827'; g.fill(); g.lineWidth = 1.5; g.strokeStyle = c; g.stroke();
  g.fillStyle = '#fff';
  const tri = (cy: number, dir: number, s: number) => { g.beginPath(); g.moveTo(x, cy - s * dir); g.lineTo(x + s * 1.1, cy + s * 0.75 * dir); g.lineTo(x - s * 1.1, cy + s * 0.75 * dir); g.closePath(); g.fill(); };
  if (up === null) { tri(y - r * 0.32, 1, r * 0.36); tri(y + r * 0.32, -1, r * 0.36); } else tri(y, up ? 1 : -1, r * 0.52);
}

export function ghost(g: G, x: number, y: number, r: number, c: string, up: boolean) {
  g.save();
  g.beginPath(); g.arc(x, y, r, 0, TAU); g.fillStyle = 'rgba(8,12,20,.75)'; g.fill();
  g.setLineDash([3.5, 3]); g.lineWidth = 2.2; g.strokeStyle = c; g.stroke(); g.setLineDash([]);
  g.restore();
  g.beginPath(); const d = up ? 1 : -1; g.moveTo(x, y - r * 0.5 * d); g.lineTo(x + r * 0.52, y + r * 0.35 * d); g.lineTo(x - r * 0.52, y + r * 0.35 * d); g.closePath(); g.fillStyle = c; g.fill();
}

export function ring(g: G, x: number, y: number, r: number, c: string) {
  g.beginPath(); g.arc(x, y, r, 0, TAU); g.lineWidth = 5; g.strokeStyle = 'rgba(6,9,15,.7)'; g.stroke(); g.lineWidth = 2.6; g.strokeStyle = c; g.stroke();
}

export function walkLine(g: G, pts: XZ[], to: ToScreen, c: string) {
  if (pts.length < 2) return;
  g.save(); g.lineJoin = g.lineCap = 'round'; polyline(g, pts, to);
  g.globalAlpha = 0.25; g.strokeStyle = c; g.lineWidth = 12; g.stroke();
  g.globalAlpha = 1; g.strokeStyle = 'rgba(6,9,15,.9)'; g.lineWidth = 7; g.stroke();
  g.strokeStyle = c; g.lineWidth = 4; g.stroke();
  g.strokeStyle = 'rgba(255,255,255,.4)'; g.lineWidth = 1.4; g.stroke();
  g.restore();
}

export function plate(g: G, s: string, x: number, y: number, c = '#fff', edge = 'rgba(170,195,235,.25)') {
  g.font = `600 12.5px ${FONT}`;
  const w = g.measureText(s).width + 14;
  g.beginPath(); g.roundRect(x - w / 2, y - 10.5, w, 21, 4); g.fillStyle = 'rgba(9,13,21,.9)'; g.fill(); g.lineWidth = 1; g.strokeStyle = edge; g.stroke();
  const m = /^#([0-9a-f]{6})$/i.exec(c);
  g.fillStyle = m ? `rgb(${rgb(c).map((v) => Math.round(v + (255 - v) * 0.3)).join(',')})` : c; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s, x, y + 0.5);
  return w / 2;
}

export function edgeMark(g: G, x: number, y: number, angle: number, c: string) {
  g.save(); g.translate(x, y); g.rotate(angle);
  g.beginPath(); g.moveTo(0, -25); g.lineTo(8, -15); g.lineTo(-8, -15); g.closePath();
  g.lineJoin = 'round'; g.lineWidth = 4; g.strokeStyle = INK; g.stroke(); g.fillStyle = c; g.fill();
  g.restore();
}

export function compass(g: G, x: number, y: number) {
  g.beginPath(); g.arc(x, y, 17, 0, TAU); g.fillStyle = 'rgba(10,15,25,.85)'; g.fill(); g.lineWidth = 1; g.strokeStyle = 'rgba(170,195,235,.25)'; g.stroke();
  g.beginPath(); g.moveTo(x, y - 12); g.lineTo(x + 4, y - 5); g.lineTo(x - 4, y - 5); g.closePath(); g.fillStyle = '#ff7a3d'; g.fill();
  g.font = `700 14px ${DISPLAY}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#e6ecf5'; g.fillText('N', x, y + 4);
}
