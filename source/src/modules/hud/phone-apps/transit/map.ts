import type { Bounds, Polygon, Road, WorldData, XZ } from '../../../../core/data.ts';
import { boundsOf, ringArea } from '../../../../core/geo.ts';
import type { App } from '../../app.ts';
import { isMinorName, isNotable, plainName, shortStreet, validPoly, type StreetAnchor } from '../../util.ts';
import { fit, thin, within, type Paint, type View } from './model.ts';

type Look = 'light' | 'dark';
interface Palette { land: string; green: string; pitch: string; water: string; lot: string; sand: string; track: string; house: string; campus: string; edge: string; path: string; minor: string; road: string; major: string; casing: string; rail: string; label: string; park: string; halo: string; ring: string }

const LOOKS: Record<Look, Palette> = {
  light: { land: '#f4f1ea', green: '#cfe8c4', pitch: '#c3e2b8', water: '#a9d4f5', lot: '#e9e7e2', sand: '#efe4c8', track: '#e8cfc4', house: '#e3dfd6', campus: '#e6dccb', edge: '#d5cfc3',
    path: '#fbfaf7', minor: '#fdfcfa', road: '#ffffff', major: '#fbe7a6', casing: '#dcd7cc', rail: '#c4c0b8', label: '#6f6c66', park: '#4f8a45', halo: 'rgba(255,255,255,.92)', ring: '#ffffff' },
  dark: { land: '#262a31', green: '#24392f', pitch: '#274033', water: '#1d3a5c', lot: '#2c3038', sand: '#3a362c', track: '#43332f', house: '#32363f', campus: '#3a3a40', edge: '#444852',
    path: '#333842', minor: '#3a3f49', road: '#4a505c', major: '#6b6656', casing: '#1f2228', rail: '#555a64', label: '#a9aeb8', park: '#7fb08a', halo: 'rgba(30,33,39,.9)', ring: '#1c1e23' },
};

type Ground = 'green' | 'pitch' | 'water' | 'lot' | 'sand' | 'track';
const GROUND: Record<string, Ground> = { grass: 'green', park: 'green', wood: 'green', garden: 'green', field: 'green', pitch: 'pitch', water: 'water', parking: 'lot', plaza: 'lot', construction: 'lot', sand: 'sand', track: 'track' };

const STREETS = [
  { id: 'path', fill: 'path', min: 1, k: 1, hide: 0.55, casing: false },
  { id: 'lot', fill: 'minor', min: 1, k: 0.8, hide: 0.6, casing: false },
  { id: 'service', fill: 'minor', min: 1, k: 0.9, hide: 0.3, casing: false },
  { id: 'rail', fill: 'rail', min: 1, k: 0.5, hide: 0, casing: false },
  { id: 'minor', fill: 'road', min: 1.1, k: 0.9, hide: 0, casing: true },
  { id: 'mid', fill: 'road', min: 1.8, k: 1, hide: 0, casing: true },
  { id: 'major', fill: 'major', min: 2.6, k: 1.05, hide: 0, casing: true },
] as const;

function streetOf(r: Road): number {
  const t = r.tags ?? {};
  switch (r.kind) {
    case 'primary': return 6;
    case 'secondary': case 'tertiary': return 5;
    case 'residential': case 'busway': return 4;
    case 'rail': return 3;
    case 'service': return /parking_aisle|driveway|drive-through/.test(t.service ?? '') ? 1 : 2;
    default: return /sidewalk|crossing|traffic_island/.test(`${t.footway ?? ''}${t.cycleway ?? ''}`) ? -1 : 0;
  }
}

interface Cell { b: Bounds; ground: { g: Ground; poly: Polygon }[]; streets: { s: number; w: number; pts: XZ[] }[]; houses: { campus: boolean; poly: Polygon }[]; built?: Built }
interface Built { ground: [Ground, Path2D][]; streets: { s: number; w: number; p: Path2D }[]; houses: [boolean, Path2D][] }
interface Mark { name: string; at: XZ; size: number; park: boolean }

const CELL = 400;
const FONT = '-apple-system, BlinkMacSystemFont, "SF Pro Text", Inter, "Segoe UI", Roboto, Arial, sans-serif';

function trace(p: Path2D, pts: readonly XZ[], close: boolean) {
  p.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) p.lineTo(pts[i][0], pts[i][1]);
  if (close) p.closePath();
}
function shape(p: Path2D, poly: Polygon) {
  poly.forEach((r, i) => { if (r.length >= 3) trace(p, ringArea(r) > 0 === (i === 0) ? r : [...r].reverse(), true); });
}

class Groundwork {
  private cells = new Map<number, Cell>();
  private list: Cell[] = [];
  readonly marks: Mark[] = [];
  readonly usable: boolean;

  constructor(d: WorldData) {
    const cell = (b: Bounds) => {
      const key = (Math.floor((b.minX + b.maxX) / 2 / CELL) + 500) * 1000 + Math.floor((b.minZ + b.maxZ) / 2 / CELL) + 500;
      let c = this.cells.get(key);
      if (!c) { this.cells.set(key, (c = { b: { ...b }, ground: [], streets: [], houses: [] })); this.list.push(c); }
      else { c.b.minX = Math.min(c.b.minX, b.minX); c.b.minZ = Math.min(c.b.minZ, b.minZ); c.b.maxX = Math.max(c.b.maxX, b.maxX); c.b.maxZ = Math.max(c.b.maxZ, b.maxZ); }
      return c;
    };
    const mid = (b: Bounds): XZ => [(b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2];
    const areas = (d.areas ?? []).filter((a) => GROUND[a.kind] && validPoly(a)).map((a) => ({ a, size: Math.abs(ringArea(a.polygon[0])) })).sort((x, y) => y.size - x.size);
    for (const { a, size } of areas) {
      const b = boundsOf(a.polygon[0]);
      cell(b).ground.push({ g: GROUND[a.kind], poly: a.polygon });
      if (a.name && !/\d/.test(a.name) && size > 6000 && /park|garden|water/.test(a.kind)) this.marks.push({ name: a.name, at: mid(b), size, park: true });
    }
    for (const r of d.roads ?? []) {
      if (!r.points || r.points.length < 2 || r.tunnel) continue;
      const s = streetOf(r);
      if (s < 0) continue;
      cell(boundsOf(r.points)).streets.push({ s, w: Math.max(2, Math.round(Math.min(30, Number(r.width) || (s === 0 ? 2 : 8)) / 2) * 2), pts: r.points });
    }
    for (const h of d.buildings ?? []) {
      if (!validPoly(h) || h.kind === 'canopy') continue;
      const b = boundsOf(h.polygon[0]), campus = /academic|library|dorm|stadium|arena|dining/.test(h.kind);
      cell(b).houses.push({ campus, poly: h.polygon });
      if (h.name && (campus || isNotable(h)) && !isMinorName(h.name) && !/\d/.test(h.name)) {
        const size = Math.abs(ringArea(h.polygon[0]));
        if (size > 1500) this.marks.push({ name: plainName(h.name), at: mid(b), size: size * (isNotable(h) ? 3 : 1), park: false });
      }
    }
    this.marks.sort((a, b) => b.size - a.size);
    this.usable = (d.roads?.length ?? 0) > 0;
  }

  private build(c: Cell): Built {
    if (c.built) return c.built;
    const g = new Map<Ground, Path2D>(), s = new Map<number, { s: number; w: number; p: Path2D }>(), h = new Map<boolean, Path2D>();
    for (const a of c.ground) { let p = g.get(a.g); if (!p) g.set(a.g, (p = new Path2D())); shape(p, a.poly); }
    for (const r of c.streets) { const k = r.s * 100 + r.w; let e = s.get(k); if (!e) s.set(k, (e = { s: r.s, w: r.w, p: new Path2D() })); trace(e.p, r.pts, false); }
    for (const b of c.houses) { let p = h.get(b.campus); if (!p) h.set(b.campus, (p = new Path2D())); shape(p, b.poly); }
    return (c.built = { ground: [...g], streets: [...s.values()], houses: [...h] });
  }

  paint(g: CanvasRenderingContext2D, v: View, w: number, h: number, dpr: number, P: Palette) {
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = P.land; g.fillRect(0, 0, w * dpr, h * dpr);
    const k = v.k * dpr;
    g.setTransform(k, 0, 0, k, (w / 2 - v.cx * v.k) * dpr, (h / 2 - v.cz * v.k) * dpr);
    const hx = w / 2 / v.k + 20, hz = h / 2 / v.k + 20;
    const vis = this.list.filter((c) => c.b.maxX > v.cx - hx && c.b.minX < v.cx + hx && c.b.maxZ > v.cz - hz && c.b.minZ < v.cz + hz).map((c) => this.build(c));
    for (const c of vis) for (const [f, p] of c.ground) { g.fillStyle = P[f]; g.fill(p); }
    const px = 1 / v.k;
    if (v.k > 0.16) {
      g.globalAlpha = v.k < 0.3 ? 0.6 : 1;
      for (const c of vis) for (const [campus, p] of c.houses) {
        g.fillStyle = campus ? P.campus : P.house; g.fill(p);
        if (v.k > 0.7) { g.strokeStyle = P.edge; g.lineWidth = 0.7 * px; g.stroke(p); }
      }
      g.globalAlpha = 1;
    }
    g.lineJoin = g.lineCap = 'round';
    const all = vis.flatMap((c) => c.streets);
    for (const pass of [0, 1]) STREETS.forEach((st, i) => {
      if (v.k < st.hide || (!pass && (!st.casing || v.k < 0.35))) return;
      g.strokeStyle = pass ? P[st.fill] : P.casing;
      for (const e of all) {
        if (e.s !== i) continue;
        g.lineWidth = Math.max(e.w * st.k, st.min * px) + (pass ? 0 : 1.6 * px);
        g.stroke(e.p);
      }
    });
  }
}

const works = new WeakMap<object, Groundwork>();
function workOf(d: WorldData) {
  let w = works.get(d);
  if (!w) works.set(d, (w = new Groundwork(d)));
  return w;
}


export interface Stroke { pts: readonly XZ[]; paint: Paint; faint?: boolean }
export interface Marker { at: XZ; paint: Paint; text: string; yaw?: number }
export interface Scene {
  frame: readonly XZ[];
  fill?: boolean;
  min?: number;
  top?: number; bottom?: number;
  lines?: Stroke[];
  stops?: readonly XZ[];
  stopPaint?: Paint;
  others?: readonly XZ[];
  pin?: XZ;
  corners?: readonly XZ[];
  walk?: readonly XZ[];
  mark?: { at: XZ; label: string } | null;
  goal?: XZ | null;
  buses?: Marker[];
  me?: XZ | null;
}

const BLUE = '#0a7cff';

function round(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
function disc(g: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string, ring?: string, lw = 2) {
  g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fillStyle = fill; g.fill();
  if (ring) { g.lineWidth = lw; g.strokeStyle = ring; g.stroke(); }
}
export function busIcon(g: CanvasRenderingContext2D, x: number, y: number, s: number, fg: string, bg: string) {
  g.save(); g.translate(x, y); g.scale(s, s);
  g.fillStyle = fg;
  round(g, -4.6, -6, 9.2, 10.6, 2.4); g.fill();
  g.fillRect(-3.8, 3.5, 2.2, 2.8); g.fillRect(1.6, 3.5, 2.2, 2.8);
  g.fillStyle = bg;
  round(g, -3.4, -3.6, 6.8, 3.8, 0.8); g.fill();
  disc(g, -2.5, 2.3, 0.95, bg); disc(g, 2.5, 2.3, 0.95, bg);
  g.restore();
}

type Box = [number, number, number, number];
const hits = (a: Box, b: Box) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];

export class TransitMap {
  readonly el: HTMLDivElement;
  private hud: App;
  private look: () => Look;
  private height: number;
  private canvas = document.createElement('canvas');
  private base?: HTMLCanvasElement;
  private baseKey = '';
  private scene: Scene;
  private view?: View;
  private w = 0;
  private queued = false;

  constructor(hud: App, look: () => Look, height: number, scene: Scene) {
    this.hud = hud; this.look = look; this.height = height; this.scene = scene;
    this.el = document.createElement('div');
    this.el.className = 'transit-map';
    this.el.style.height = `${height}px`;
    this.el.append(this.canvas);
    this.later();
  }

  set(s: Partial<Scene>) { this.scene = { ...this.scene, ...s }; this.later(); }

  later() {
    if (this.queued) return;
    this.queued = true;
    requestAnimationFrame(() => { this.queued = false; this.draw(); });
  }

  private draw() {
    if (!this.el.isConnected) return;
    const w = this.el.clientWidth, h = this.height;
    if (!w) return;
    const dpr = Math.min(2.5, Math.max(1.5, (devicePixelRatio || 1) * 1.5)), look = this.look(), P = LOOKS[look], S = this.scene;
    const v = (this.view = within(fit(S.frame, w, h, { pad: 30, top: S.top ?? 26, bottom: S.bottom ?? 26, min: S.min ?? 220 }), w, h, this.hud.ctx.data.manifest?.bounds, S.fill));
    const key = `${look}|${w}|${v.cx.toFixed(1)}|${v.cz.toFixed(1)}|${v.k.toFixed(4)}`;
    if (key !== this.baseKey || !this.base) {
      this.base ??= document.createElement('canvas');
      this.base.width = this.canvas.width = Math.round(w * dpr); this.base.height = this.canvas.height = Math.round(h * dpr);
      this.w = w; this.baseKey = key;
      this.ground(this.base.getContext('2d')!, v, w, h, dpr, P);
    }
    const g = this.canvas.getContext('2d');
    if (!g) return;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(this.base, 0, 0);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.over(g, v, w, h, look, P);
  }

  private xy(p: XZ, v = this.view!): [number, number] { return [this.w / 2 + (p[0] - v.cx) * v.k, this.height / 2 + (p[1] - v.cz) * v.k]; }

  private ground(g: CanvasRenderingContext2D, v: View, w: number, h: number, dpr: number, P: Palette) {
    const work = workOf(this.hud.ctx.data);
    if (work.usable) work.paint(g, v, w, h, dpr, P);
    else {
      g.setTransform(1, 0, 0, 1, (w * dpr) / 2, (h * dpr) / 2);
      try { this.hud.atlas.draw(g, v.cx, v.cz, (w * dpr) / 2, (h * dpr) / 2, v.k * dpr); } catch {   }
      return;
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.labels(g, v, w, h, P, work.marks, this.hud.places.streets ?? []);
  }

  private labels(g: CanvasRenderingContext2D, v: View, w: number, h: number, P: Palette, marks: Mark[], streets: readonly StreetAnchor[]) {
    const taken: Box[] = [], named = new Set<string>(), S = this.scene;
    if (S.pin) { const [x, y] = this.xy(S.pin, v); taken.push([x - 20, y - 40, x + 20, y + 8]); }
    if (S.me) { const [x, y] = this.xy(S.me, v); taken.push([x - 12, y - 12, x + 12, y + 12]); }
    const inside = (b: Box) => b[0] > 4 && b[1] > 4 && b[2] < w - 4 && b[3] < h - 4 && !taken.some((t) => hits(t, b));
    const write = (t: string, x: number, y: number, c: string) => {
      g.lineJoin = 'round'; g.lineWidth = 3; g.strokeStyle = P.halo; g.strokeText(t, x, y); g.fillStyle = c; g.fillText(t, x, y);
    };
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `600 10px ${FONT}`;
    const near = streets.filter((s) => s.rank >= (v.k < 0.3 ? 5 : v.k < 0.6 ? 4 : 3) && Math.abs(s.at[0] - v.cx) * v.k < w / 2 && Math.abs(s.at[1] - v.cz) * v.k < h / 2).sort((a, b) => b.rank - a.rank || b.run - a.run);
    let n = 0;
    for (const s of near) {
      if (n >= 4) break;
      if (named.has(s.name)) continue;
      const t = shortStreet(s.name), tw = g.measureText(t).width;
      if (tw > s.run * v.k + 30) continue;
      const [x, y] = this.xy(s.at, v), c = Math.abs(Math.cos(s.angle)), q = Math.abs(Math.sin(s.angle));
      const ex = (tw / 2) * c + 6 * q, ey = (tw / 2) * q + 6 * c, b: Box = [x - ex, y - ey, x + ex, y + ey];
      if (!inside(b)) continue;
      taken.push(b); named.add(s.name); n++;
      g.save(); g.translate(x, y); g.rotate(s.angle); write(t, 0, 0.5, P.label); g.restore();
    }
    if (v.k < 0.35) return;
    g.font = `500 10px ${FONT}`;
    n = 0;
    for (const m of marks) {
      if (n >= 3) break;
      const [x, y] = this.xy(m.at, v);
      if (x < 0 || y < 0 || x > w || y > h || named.has(m.name) || m.name.length > 26) continue;
      const tw = g.measureText(m.name).width, b: Box = [x - tw / 2 - 4, y - 8, x + tw / 2 + 4, y + 8];
      if (!inside(b)) continue;
      taken.push(b); named.add(m.name); n++;
      write(m.name, x, y, m.park ? P.park : P.label);
    }
  }

  private over(g: CanvasRenderingContext2D, v: View, w: number, h: number, look: Look, P: Palette) {
    const S = this.scene, ink = (p: Paint) => (look === 'dark' ? p.onDark : p.onLight);
    const path = (pts: readonly XZ[]) => { g.beginPath(); pts.forEach((p, i) => { const [x, y] = this.xy(p, v); if (i) g.lineTo(x, y); else g.moveTo(x, y); }); };
    const seen = ([x, y]: [number, number], m = 16) => x > -m && y > -m && x < w + m && y < h + m;
    g.lineJoin = g.lineCap = 'round';
    const lw = v.k < 0.2 ? 3.5 : 4.5, many = (S.lines?.length ?? 0) > 12;
    const lines = (S.lines ?? []).filter((l) => l.pts.length > 1);
    for (const l of lines) if (l.faint) { path(l.pts); g.globalAlpha = 0.4; g.strokeStyle = ink(l.paint); g.lineWidth = lw * 0.7; g.stroke(); }
    g.globalAlpha = 1;
    if (!many) for (const l of lines) if (!l.faint) { path(l.pts); g.strokeStyle = look === 'light' ? 'rgba(60,50,30,.28)' : P.ring; g.lineWidth = lw + 2.5; g.stroke(); }
    for (const l of lines) if (!l.faint) { path(l.pts); g.strokeStyle = ink(l.paint); g.lineWidth = many ? 2.6 : lw; g.stroke(); }

    if (S.walk && S.walk.length > 1) {
      path(S.walk); g.setLineDash([0.1, 6.5]);
      g.strokeStyle = P.ring; g.lineWidth = 6; g.stroke();
      g.strokeStyle = BLUE; g.lineWidth = 3.6; g.stroke();
      g.setLineDash([]);
    }
    for (const o of S.others ?? []) { const q = this.xy(o, v); if (seen(q)) disc(g, q[0], q[1], 4, P.ring, BLUE, 2.2); }

    if (S.stops?.length && S.stopPaint) {
      const c = ink(S.stopPaint), r = v.k < 0.2 ? 2.6 : 3.6, list = thin(S.stops, (p) => this.xy(p, v), r * 3.4);
      list.forEach((p, i) => {
        const [x, y] = this.xy(p, v);
        if (i === 0 || i === list.length - 1) disc(g, x, y, r + 1.8, c, P.ring, 2);
        else disc(g, x, y, r, P.ring, c, 1.8);
      });
    }
    if (S.goal) { const q = this.xy(S.goal, v); if (seen(q)) disc(g, q[0], q[1], 6, '#af52de', '#fff', 2.5); }
    for (const c of S.corners ?? []) { const [x, y] = this.xy(c, v); disc(g, x, y, 5, BLUE, '#fff', 2); }

    const me = () => {
      if (!S.me) return;
      const [x, y] = this.xy(S.me, v);
      disc(g, x, y, 15, 'rgba(10,124,255,.18)');
      g.shadowColor = 'rgba(0,0,0,.3)'; g.shadowBlur = 4; g.shadowOffsetY = 1;
      disc(g, x, y, 7.5, '#fff');
      g.shadowColor = 'transparent'; g.shadowBlur = g.shadowOffsetY = 0;
      disc(g, x, y, 5.3, BLUE);
    };

    for (const b of S.buses ?? []) {
      const q = this.xy(b.at, v);
      if (!seen(q, -8)) continue;
      const [x, y] = q, r = 9.5;
      g.font = `700 ${b.text.length > 2 ? 8.5 : 10.5}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
      const bw = Math.max(r * 2, g.measureText(b.text).width + 8);
      if (b.yaw !== undefined) {
        g.save(); g.translate(x, y); g.rotate(-b.yaw);
        g.beginPath(); g.moveTo(0, -r - 7); g.lineTo(5.5, -r + 1); g.lineTo(-5.5, -r + 1); g.closePath();
        g.lineWidth = 3; g.strokeStyle = '#fff'; g.stroke(); g.fillStyle = b.paint.bg; g.fill();
        g.restore();
      }
      g.shadowColor = 'rgba(0,0,0,.35)'; g.shadowBlur = 5; g.shadowOffsetY = 1.5;
      round(g, x - bw / 2, y - r, bw, r * 2, r); g.fillStyle = b.paint.bg; g.fill();
      g.shadowColor = 'transparent'; g.shadowBlur = g.shadowOffsetY = 0;
      g.lineWidth = 2; g.strokeStyle = '#fff'; g.stroke();
      g.fillStyle = b.paint.fg; g.fillText(b.text, x, y + 0.5);
    }

    me();

    if (S.pin) {
      const [x, y] = this.xy(S.pin, v);
      g.shadowColor = 'rgba(0,0,0,.3)'; g.shadowBlur = 6; g.shadowOffsetY = 2;
      g.beginPath(); g.moveTo(x, y + 1); g.bezierCurveTo(x - 4, y - 7, x - 14, y - 12, x - 14, y - 22); g.arc(x, y - 22, 14, Math.PI, 0); g.bezierCurveTo(x + 14, y - 12, x + 4, y - 7, x, y + 1); g.closePath();
      g.fillStyle = '#fff'; g.lineWidth = 4; g.strokeStyle = '#fff'; g.stroke(); g.fill();
      g.shadowColor = 'transparent'; g.shadowBlur = g.shadowOffsetY = 0;
      g.fillStyle = BLUE; g.fill();
      busIcon(g, x, y - 22, 1.15, '#fff', BLUE);
    }

    if (S.mark) {
      const [x, y] = this.xy(S.mark.at, v), c = S.stopPaint ? ink(S.stopPaint) : BLUE;
      disc(g, x, y, 7, P.ring, c, 3.5);
      g.font = `600 11.5px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
      let t = S.mark.label;
      while (t.length > 4 && g.measureText(t).width > w - 40) t = `${t.slice(0, -2).trimEnd()}…`;
      const tw = g.measureText(t).width + 16, tx = Math.min(w - tw / 2 - 6, Math.max(tw / 2 + 6, x)), ty = y > 44 ? y - 24 : y + 24;
      g.shadowColor = 'rgba(0,0,0,.25)'; g.shadowBlur = 6; g.shadowOffsetY = 1.5;
      round(g, tx - tw / 2, ty - 11, tw, 22, 11); g.fillStyle = look === 'dark' ? '#f2f2f7' : '#1c1c1e'; g.fill();
      g.shadowColor = 'transparent'; g.shadowBlur = g.shadowOffsetY = 0;
      g.fillStyle = look === 'dark' ? '#000' : '#fff'; g.fillText(t, tx, ty + 0.5);
    }
  }
}
