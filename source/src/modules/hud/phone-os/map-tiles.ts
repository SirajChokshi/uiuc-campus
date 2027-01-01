import type { Polygon, WorldData, XZ } from '../../../core/data.ts';
import { area, MapGeo, type Cell } from './map-geo.ts';
import { rest } from './map-rest.ts';
import { blockOf, PALETTES, WAY_SIZE, wayWidth, type Block, type Ground, type Look, type Way } from './map-style.ts';

const EDGE = 256;
const COARSE = 0.45;
const SLICE = 3;
const FADE = 160;

interface Built {
  ground: [Ground, Path2D][];
  water: Path2D | null;
  ways: { way: Way; width: number; under: boolean; p: Path2D }[];
  blocks: [Block, Path2D][];
}
interface Tile { c: HTMLCanvasElement; born: number; level: number }

function trace(p: Path2D, pts: readonly XZ[], close: boolean, tol = 0) {
  let x = pts[0][0], z = pts[0][1];
  p.moveTo(x, z);
  const last = pts.length - 1;
  for (let i = 1; i <= last; i++) {
    const q = pts[i];
    if (tol && i < last && Math.abs(q[0] - x) + Math.abs(q[1] - z) < tol) continue;
    x = q[0]; z = q[1];
    p.lineTo(x, z);
  }
  if (close) p.closePath();
}
function shape(p: Path2D, poly: Polygon, tol = 0) {
  for (let i = 0; i < poly.length; i++) {
    const r = poly[i];
    if (r.length >= 3) trace(p, area(r) > 0 === (i === 0) ? r : [...r].reverse(), true, tol);
  }
}

function build(c: Cell, coarse: boolean): Built {
  const held = (c.built ??= [undefined, undefined]) as (Built | undefined)[], slot = coarse ? 0 : 1;
  if (held[slot]) return held[slot]!;
  const tol = coarse ? 4 : 0;
  const ground = new Map<Ground, Path2D>();
  for (const { a, ground: g, size } of c.patches) {
    if (coarse && size < 500 && g !== 'pitch' && g !== 'court') continue;
    let p = ground.get(g); if (!p) ground.set(g, (p = new Path2D()));
    shape(p, a.polygon, tol);
  }
  let water: Path2D | null = null;
  for (const a of c.water) shape((water ??= new Path2D()), a.polygon, tol);
  const ways = new Map<string, Built['ways'][number]>();
  for (const { r, way } of c.strips) {
    const s = WAY_SIZE[way];
    if (coarse && s.from >= COARSE) continue;
    const real = Math.min(40, Math.max(1, Number(r.width) || s.usual));
    const width = coarse ? s.usual : Math.max(2, Math.round(real / 2) * 2), under = !!r.tunnel, key = `${way}${width}${under ? 'u' : ''}`;
    let e = ways.get(key);
    if (!e) ways.set(key, (e = { way, width, under, p: new Path2D() }));
    trace(e.p, r.points, false, tol);
  }
  const blocks = new Map<Block, Path2D>();
  for (const b of c.blocks) {
    const kind = blockOf(b);
    if (coarse && (kind === 'shed' || Math.abs(area(b.polygon[0])) < 350)) continue;
    let p = blocks.get(kind); if (!p) blocks.set(kind, (p = new Path2D()));
    shape(p, b.polygon, tol);
  }
  return (held[slot] = { ground: [...ground], water, ways: [...ways.values()], blocks: [...blocks] });
}

export const levelFor = (k: number) => Math.max(-10, Math.min(6, Math.ceil(Math.log2(Math.max(k, 1e-3)) * 2 - 0.45)));
const scaleOf = (level: number) => 2 ** (level / 2);

let frameAt = -1, spent = 0;

export class MapTiles {
  readonly geo: MapGeo;
  private tiles = new Map<string, Tile>();
  private jobs = new Map<string, { c: HTMLCanvasElement; job: Generator<void> }>();
  private spare: HTMLCanvasElement[] = [];
  private px = 0;
  private cap: number;

  constructor(d: Partial<WorldData>, low: boolean) {
    this.geo = new MapGeo(d);
    this.cap = low ? 24 : 32;
    rest.hold(() => this.sleep());
  }

  private canvas() {
    const c = this.spare.pop() ?? document.createElement('canvas');
    if (c.width !== this.px) c.width = c.height = this.px;
    return c;
  }
  private drop(c: HTMLCanvasElement) { if (this.spare.length < 2) this.spare.push(c); else c.width = c.height = 0; }
  clear() {
    for (const t of this.tiles.values()) t.c.width = t.c.height = 0;
    for (const j of this.jobs.values()) j.c.width = j.c.height = 0;
    for (const c of this.spare) c.width = c.height = 0;
    this.tiles.clear(); this.jobs.clear(); this.spare = [];
  }
  private sleep() { this.clear(); for (const c of this.geo.cells) c.built = undefined; }

  private *paint(g: CanvasRenderingContext2D, look: Look, x0: number, z0: number, k: number): Generator<void> {
    const P = PALETTES[look], dpr = this.px / EDGE, s = k * dpr, size = EDGE / k, px = 1 / k, pad = 24 + 8 * px;
    const B = this.geo.bounds, coarse = k < COARSE;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 1;
    const inside = x0 >= B.minX && z0 >= B.minZ && x0 + size <= B.maxX && z0 + size <= B.maxZ;
    g.fillStyle = inside ? P.ground.land : P.outside;
    g.fillRect(0, 0, this.px, this.px);
    g.setTransform(s, 0, 0, s, -x0 * s, -z0 * s);
    g.save();
    if (!inside) {
      g.fillStyle = P.ground.land; g.fillRect(B.minX, B.minZ, B.maxX - B.minX, B.maxZ - B.minZ);
      g.beginPath(); g.rect(B.minX, B.minZ, B.maxX - B.minX, B.maxZ - B.minZ); g.clip();
    }
    const vis: Built[] = [];
    let n = 0;
    for (const c of this.geo.near(x0 - pad, z0 - pad, x0 + size + pad, z0 + size + pad)) {
      const fresh = !(c.built as (Built | undefined)[] | undefined)?.[coarse ? 0 : 1];
      vis.push(build(c, coarse));
      if (fresh && ++n % (coarse ? 3 : 1) === 0) yield;
    }
    for (const c of vis) { for (const [f, p] of c.ground) { g.fillStyle = P.ground[f]; g.fill(p); } if (++n % 12 === 0) yield; }
    yield;
    g.lineJoin = 'round'; g.lineCap = 'round';
    g.fillStyle = P.ground.water; g.strokeStyle = P.shore; g.lineWidth = px;
    for (const c of vis) if (c.water) { g.fill(c.water); if (k > 0.8) g.stroke(c.water); }

    const ways = vis.flatMap((c) => c.ways);
    const rim = (k > 1.5 ? 1 : 0.75) * px;
    const stroke = (way: Way, edge: boolean) => {
      const st = WAY_SIZE[way];
      if (k < st.from || (edge && (!st.cased || k < (way === 'walk' || way === 'service' ? 0.9 : 0.3)))) return;
      g.strokeStyle = P.way[way][edge ? 1 : 0];
      for (const w of ways) {
        if (w.way !== way || (edge && w.under)) continue;
        g.globalAlpha = w.under ? 0.35 : 1;
        g.lineWidth = wayWidth(way, w.width, k) + (edge ? rim * 2 : 0);
        g.stroke(w.p);
      }
      g.globalAlpha = 1;
    };
    for (const w of ['side', 'lot', 'cycle'] as Way[]) stroke(w, false);
    stroke('walk', true); stroke('walk', false);
    stroke('rail', false);
    if (k > 0.6) {
      g.setLineDash([5 * px, 5 * px]); g.lineCap = 'butt'; g.strokeStyle = P.railDash;
      for (const w of ways) if (w.way === 'rail') { g.lineWidth = wayWidth('rail', w.width, k) * 0.5; g.stroke(w.p); }
      g.setLineDash([]); g.lineCap = 'round';
    }
    yield;
    const roads: Way[] = ['service', 'minor', 'mid', 'major'];
    for (const w of roads) { stroke(w, true); yield; }
    for (const w of roads) { stroke(w, false); yield; }

    if (k >= 0.18) {
      if (k >= 0.9) {
        const o = Math.min(1.6, 0.6 + k * 0.5) * px;
        g.setTransform(s, 0, 0, s, (-x0 + o * 0.5) * s, (-z0 + o) * s);
        g.fillStyle = P.shadow;
        for (const c of vis) { for (const [, p] of c.blocks) g.fill(p); if (++n % 8 === 0) yield; }
        g.setTransform(s, 0, 0, s, -x0 * s, -z0 * s);
        yield;
      }
      g.lineWidth = 0.8 * px;
      for (const c of vis) {
        for (const [f, p] of c.blocks) {
          g.fillStyle = P.block[f][0]; g.fill(p);
          if (k >= 0.7) { g.strokeStyle = P.block[f][1]; g.stroke(p); }
        }
        if (++n % 8 === 0) yield;
      }
    }
    g.restore();
  }

  private outside(i: number, j: number, size: number) {
    const B = this.geo.bounds;
    return (i + 1) * size < B.minX || i * size > B.maxX || (j + 1) * size < B.minZ || j * size > B.maxZ;
  }

  private make(key: string, look: Look, level: number, i: number, j: number, until: number, fade: boolean): Tile | undefined {
    let job = this.jobs.get(key);
    if (!job) {
      if (this.jobs.size > 3) { const [old, o] = this.jobs.entries().next().value!; this.jobs.delete(old); o.c.width = 0; this.drop(o.c); }
      const c = this.canvas(), k = scaleOf(level), size = EDGE / k;
      this.jobs.set(key, (job = { c, job: this.paint(c.getContext('2d', { alpha: false })!, look, i * size, j * size, k) }));
    }
    while (!job.job.next().done) if (performance.now() > until) return undefined;
    this.jobs.delete(key);
    const t = { c: job.c, born: fade ? performance.now() : -1e9, level };
    this.tiles.set(key, t);
    return t;
  }

  private trim(keep: number) {
    const cap = Math.max(Math.min(this.cap, Math.floor(24e6 / (this.px * this.px * 4))), keep + 6);
    for (const [key, t] of this.tiles) {
      if (this.tiles.size <= cap) break;
      this.tiles.delete(key); this.drop(t.c);
    }
  }

  draw(g: CanvasRenderingContext2D, look: Look, x0: number, z0: number, w: number, h: number, k: number, dpr: number, o: { now?: boolean; aim?: number; fade?: boolean } = {}): boolean {
    const t0 = performance.now();
    const px = Math.round(EDGE * dpr);
    if (px !== this.px) { this.clear(); this.px = px; }
    if (t0 - frameAt > 12) { frameAt = t0; spent = 0; }
    const until = o.now ? Infinity : t0 + Math.max(0.4, SLICE - spent);
    const P = PALETTES[look];
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = P.ground.land;
    g.fillRect(0, 0, Math.ceil(w * dpr), Math.ceil(h * dpr));
    if (!this.geo.work(until)) { spent += performance.now() - t0; return false; }

    const x1 = x0 + w / k, z1 = z0 + h / k;
    let level = levelFor(o.aim ?? k);
    while (level > -10 && ((w / k) * scaleOf(level) / EDGE + 1) * ((h / k) * scaleOf(level) / EDGE + 1) > this.cap * 1.5) level--;
    const size = EDGE / scaleOf(level), tag = look === 'dark' ? 'd' : 'l';
    const i0 = Math.floor(x0 / size), i1 = Math.floor(x1 / size), j0 = Math.floor(z0 / size), j1 = Math.floor(z1 / size);
    const snap = (v: number) => Math.round(v * dpr);
    const blit = (t: Tile, lv: number, i: number, j: number, alpha = 1) => {
      const s = EDGE / scaleOf(lv), a = snap((i * s - x0) * k), b = snap((j * s - z0) * k);
      g.globalAlpha = alpha;
      g.drawImage(t.c, a, b, snap(((i + 1) * s - x0) * k) - a, snap(((j + 1) * s - z0) * k) - b);
      g.globalAlpha = 1;
    };
    const get = (lv: number, i: number, j: number) => this.tiles.get(`${tag}${lv}/${i}/${j}`);
    const under = (i: number, j: number) => {
      const cx = (i + 0.5) * size, cz = (j + 0.5) * size;
      const a = snap((i * size - x0) * k), b = snap((j * size - z0) * k), cw = snap(((i + 1) * size - x0) * k) - a, ch = snap(((j + 1) * size - z0) * k) - b;
      for (let lv = level - 1; lv >= Math.max(-10, level - 8); lv--) {
        const s = EDGE / scaleOf(lv), ci = Math.floor(cx / s), cj = Math.floor(cz / s);
        if (!get(lv, ci, cj)) continue;
        g.save(); g.beginPath(); g.rect(a, b, cw, ch); g.clip();
        for (let u = Math.floor((i * size) / s); u <= Math.floor(((i + 1) * size - 1e-6) / s); u++)
          for (let v = Math.floor((j * size) / s); v <= Math.floor(((j + 1) * size - 1e-6) / s); v++) { const t = get(lv, u, v); if (t) blit(t, lv, u, v); }
        g.restore();
        return true;
      }
      let any = false;
      for (let lv = level + 1; lv <= level + 3 && !any; lv++) {
        const s = EDGE / scaleOf(lv);
        for (let u = Math.floor((i * size) / s); u <= Math.floor(((i + 1) * size - 1e-6) / s); u++)
          for (let v = Math.floor((j * size) / s); v <= Math.floor(((j + 1) * size - 1e-6) / s); v++) {
            const t = get(lv, u, v);
            if (!t) continue;
            if (!any) { any = true; g.save(); g.beginPath(); g.rect(a, b, cw, ch); g.clip(); }
            blit(t, lv, u, v);
          }
        if (any) g.restore();
      }
      return any;
    };

    let done = true, count = 0;
    const want: [number, number, number, boolean][] = [];
    const mi = (x0 + x1) / 2 / size, mj = (z0 + z1) / 2 / size;
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      if (this.outside(i, j, size)) {
        const a = snap((i * size - x0) * k), b = snap((j * size - z0) * k);
        g.fillStyle = P.outside; g.fillRect(a, b, snap(((i + 1) * size - x0) * k) - a, snap(((j + 1) * size - z0) * k) - b);
        continue;
      }
      count++;
      const key = `${tag}${level}/${i}/${j}`;
      let t = this.tiles.get(key);
      if (t) { this.tiles.delete(key); this.tiles.set(key, t); }
      else if (o.now) t = this.make(key, look, level, i, j, until, false);
      if (!t) { want.push([i, j, Math.hypot(i + 0.5 - mi, j + 0.5 - mj), under(i, j)]); continue; }
      const f = (t0 - t.born) / FADE;
      if (f < 1) { under(i, j); blit(t, level, i, j, Math.max(0, f)); done = false; } else blit(t, level, i, j);
    }
    if (want.length) {
      done = false;
      want.sort((p, q) => p[2] - q[2]);
      const low = Math.max(-10, level - 4);
      if (low < level && want.some((q) => !q[3])) {
        const s = EDGE / scaleOf(low);
        for (let u = Math.floor(x0 / s); u <= Math.floor(x1 / s); u++) for (let v = Math.floor(z0 / s); v <= Math.floor(z1 / s); v++) {
          if (this.outside(u, v, s) || get(low, u, v) || performance.now() > until) continue;
          this.make(`${tag}${low}/${u}/${v}`, look, low, u, v, until, false);
        }
      }
      for (const [i, j, , covered] of want) {
        if (performance.now() > until) break;
        const t = this.make(`${tag}${level}/${i}/${j}`, look, level, i, j, until, !!o.fade && !covered);
        if (!t) break;
        if (!o.fade || covered) blit(t, level, i, j);
      }
    }
    this.trim(count);
    spent += performance.now() - t0;
    return done;
  }
}

const shared = new WeakMap<object, MapTiles>();
export function tilesFor(d: WorldData, low: boolean) {
  let t = shared.get(d);
  if (!t) shared.set(d, (t = new MapTiles(d, low)));
  return t;
}
