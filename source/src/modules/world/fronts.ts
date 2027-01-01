import type { Building, Business, XZ } from '../../core/data.ts';
import type { Zone } from './areas.ts';
import { KNOWN_FRONTS, type FrontLook } from './fronts-known.ts';
import { gapPaving } from './fronts-gap.ts';
import type { Edge, Hit } from './graph.ts';
import type { Patch } from './grounds.ts';
import { CURB_H, CURB_W, PATH_Y, ROAD_Y, hwAt, isShared, sideW, taperStops, type Arm, type Corner, type Side, type Street } from './layout.ts';
import type { Model } from './model.ts';
import { CROWN, LOW, cutBy, frontAt, liftOf, padLift, type CurbPlan, type Opening, type Paved } from './realism/curbs-plan.ts';
import { PavedBeds, inPaving } from './storefronts/planter-paving.ts';
import { surf, type Surf } from './surfaces.ts';
import { CLOSE_FRONT } from './terrainfix/roads/close-fronts.ts';
import { beneath } from './terrainfix/props/seat.ts';
import { Grid, Line, PolyIndex, area, bbox, clamp, cleanRing, dist, edgeDist, inPoly, inRing, lerp, push, segDist, segX } from './util.ts';

export interface Front {
  id: string; b: string; at: XZ; yaw: number;
    w: number;
    whole: boolean;
    soft: boolean;
  look: FrontLook;
}

const SHOPS = /^(store|shop|retail|grocery|cafe|coffee|restaurant|fast_food|food|bar|pub|salon|dessert|bakery|liquor|convenience|pharmacy|fitness|entertainment)$/;
const NEAR_SHOPS = /^(service|bank|hotel|health|office)$/;
const NEVER = /^(stadium|arena|canopy|parking|religious|library|hospital|house)$/;

const known = (id: string) => (Object.hasOwn(KNOWN_FRONTS, id) ? KNOWN_FRONTS[id] : undefined);

export function frontsOf(list: Business[] = []): Front[] {
  const out: Front[] = [], spread = new Map<string, { yaw: number; look: FrontLook }[]>();
  for (const b of list) {
    const k = b && known(b.id);
    if (k && typeof k !== 'string' && b.buildingId) push(spread, b.buildingId, { yaw: b.yaw ?? 0, look: k.look });
  }
  for (const b of list) {
    if (!b?.buildingId || !Array.isArray(b.at) || !Number.isFinite(b.at[0]) || !Number.isFinite(b.at[1]) || !Number.isFinite(b.yaw) || b.level) continue;
    const sf = b.storefront ?? 'street', k = known(b.id);
    if (sf !== 'street' && sf !== 'whole_building') continue;
    const shop = SHOPS.test(b.category);
    if (!shop && !k && !(NEAR_SHOPS.test(b.category) && (sf === 'street' || /bank|hotel|service/.test(b.category)))) continue;
    const look = (typeof k === 'string' ? k : k?.look) ?? spread.get(b.buildingId)?.find((q) => Math.cos(q.yaw - b.yaw!) > 0.8)?.look ?? 'concrete';
    out.push({ id: b.id, b: b.buildingId, at: [b.at[0], b.at[1]], yaw: b.yaw!, w: clamp(Number(b.frontageWidth) || 0, 0, 60), whole: sf === 'whole_building', soft: !shop && !k && !(sf === 'street' && /service|bank|hotel/.test(b.category)), look });
  }
  return out;
}

export const FRONT_Y = PATH_Y + 0.006;
const DEEP = 16, SHALLOW = 9.5;
const TUCK = 0.8;
export const EASE = 2;
const CURB_TOP = ROAD_Y + CURB_H;

const SLABS = surf('sidewalk');
const LOOKS: Record<FrontLook, Surf> = { concrete: SLABS, verge: SLABS, lawn: SLABS, brick: surf('pavers'), grey: surf('pavers_grey') };

export interface Sect {
  x: number; z: number; nx: number; nz: number;
    d: number;
    len: number;
    top: number; ease: number;
    back: number;
  lip?: Lip;
}
export interface Paving { ribs: Sect[]; s: Surf; ring: XZ[]; ux: number; uz: number; ox: number; oz: number;   open: [boolean, boolean] }

export const sectAt = (r: Sect, o: number): XZ => [r.x + r.nx * o, r.z + r.nz * o];
export interface Lip { w: number; nx: number; nz: number }

interface Span { p: Paving; a: Sect; b: Sect; flip: number; fit?: Span[] }

const liftOn = (r: Sect, o: number) => (o >= r.ease ? FRONT_Y : lerp(r.top, FRONT_Y, Math.max(0, o) / r.ease));
let U = 0, O = 0;
function within(c: Span, x: number, z: number) {
  const { a, b, flip } = c, ax = x - a.x, az = z - a.z, bx = x - b.x, bz = z - b.z;
  const sa = (ax * a.nz - az * a.nx) * flip, sb = (bx * b.nz - bz * b.nx) * flip;
  if (sa < -1e-4 || sb > 1e-4) return false;
  U = sa - sb > 1e-9 ? clamp(sa / (sa - sb), 0, 1) : 0; O = lerp(ax * a.nx + az * a.nz, bx * b.nx + bz * b.nz, U);
  return O >= -a.back && O <= lerp(a.len, b.len, U);
}

export class Fronts implements Paved {
  list: Paving[] = [];
  paved = new Set<string>();
  hit: Paving | undefined;
  readonly y = FRONT_Y;
  grid = new Grid<Span>(6);
  hidden = new Map<Street, [number, number][]>();
  private spans = new Map<Paving, Span[]>();
  private fitted = new Map<Paving, Sect[]>();
  private kerbs?: CurbPlan;
  beds = new PavedBeds();

  add(p: Paving) {
    this.list.push(p);
    const own: Span[] = [];
    this.spans.set(p, own);
    for (let i = 0; i < p.ribs.length - 1; i++) {
      const a = p.ribs[i], b = p.ribs[i + 1];
      const along = (m: number) => { const A = sectAt(a, m), B = sectAt(b, m); return (B[0] - A[0]) * a.nz - (B[1] - A[1]) * a.nx; };
      const side = Math.abs(along(0)) > 0.02 ? along(0) : along(Math.min(a.len, b.len) / 2), span = { p, a, b, flip: side < 0 ? -1 : 1 };
      own.push(span);
      if (Math.abs(side) < 0.01) continue;
      this.grid.addB(span, bbox([sectAt(a, -a.back), sectAt(b, -b.back), sectAt(b, b.len), sectAt(a, a.len)]));
    }
  }
  follow(K: CurbPlan) { this.kerbs = K; }
  ribs(p: Paving): Sect[] {
    if (!this.kerbs) return p.ribs;
    const known = this.fitted.get(p);
    if (known) return known;
    const K = this.kerbs, out = [fitSect(K, p.ribs[0])];
    let last = out[0];
    for (const c of this.spans.get(p)!) {
      c.fit = [];
      for (const r of [...between(K, c.a, c.b), fitSect(K, c.b)]) { c.fit.push({ p, a: last, b: r, flip: c.flip }); out.push(r); last = r; }
    }
    this.fitted.set(p, out);
    return out;
  }
  pieces(p: Paving, i: number, j: number): Sect[] {
    if (!this.kerbs) return p.ribs.slice(i, j + 1);
    this.ribs(p);
    const f = this.spans.get(p)!.slice(i, j).flatMap((c) => c.fit!);
    return f.length ? [f[0].a, ...f.map((c) => c.b)] : [];
  }
  lift(x: number, z: number) {
    const cs = this.grid.at(x, z);
    for (let k = 0; k < cs.length; k++) {
      let c = cs[k];
      if (!within(c, x, z)) continue;
      if (this.kerbs) {
        this.ribs(c.p);
        const f = c.fit!;
        let m = 0;
        while (m < f.length && !within(f[m], x, z)) m++;
        if (m < f.length) c = f[m]; else within(c, x, z);
      }
      this.hit = c.p;
      return lerp(liftOn(c.a, O), liftOn(c.b, O), U);
    }
    return -1;
  }
  backs(x: number, z: number, near = Infinity) {
    const cs = this.grid.at(x, z);
    for (let k = 0; k < cs.length; k++) if (cs[k].a.lip && cs[k].b.lip && within(cs[k], x, z) && O > -0.1 && O < near) return true;
    return false;
  }
  ends(x: number, z: number, r: number) {
    const out: XZ[] = [], seen = new Set<Paving>();
    for (const { p } of this.grid.near(x, z, r)) {
      if (seen.has(p)) continue;
      seen.add(p);
      for (const n of [0, 1]) { const s = p.ribs[n ? p.ribs.length - 1 : 0]; if (p.open[n] && s.lip) out.push([s.x, s.z]); }
    }
    return out;
  }
  walks(st: Street) { return this.hidden.get(st) ?? st.vis; }
}

const curbAt = (r: Sect, l: Lip): [number, number] => [r.x - l.nx * l.w, r.z - l.nz * l.w];

const runOf = (o: Opening, r: Sect, v: number) => Math.max(0.3, (o.depth - v) / Math.max(0.6, r.nx * o.nx + r.nz * o.nz));

function fitSect(K: CurbPlan, r: Sect): Sect {
  const l = r.lip;
  if (!l) return r;
  const [x, z] = curbAt(r, l);
  let cut = 0, open: Opening | undefined;
  for (const o of K.around(x, z)) { const c = cutBy(o, x, z, l.nx, l.nz); if (c > cut) { cut = c; open = o; } }
  let top = liftOf(cut), ease = Math.min(EASE, r.d);
  if (open?.depth) {
    const dx = r.x - open.x, dz = r.z - open.z, v = dx * open.nx + dz * open.nz, u = dx * open.tx + dz * open.tz - open.skew * v, f = frontAt(open, u);
    const run = Math.min(r.d, runOf(open, r, v)), low = padLift(open, Math.max(0, v - f - CROWN), f);
    ease = lerp(ease, Math.max(0.2, run), cut);
    top += (open.inlaid ? low - LOW : -0.006) * cut;
  }
  return { ...r, top, ease };
}

function between(K: CurbPlan, a: Sect, b: Sect): Sect[] {
  const A = a.lip, B = b.lip, len = Math.hypot(b.x - a.x, b.z - a.z);
  if (!A || !B || len < 0.1) return [];
  const [ax, az] = curbAt(a, A), [bx, bz] = curbAt(b, B), at: number[] = [];
  const near = new Set([...K.around(ax, az), ...K.around(bx, bz)]);
  for (const o of near) {
    if (Math.hypot(o.x - (ax + bx) / 2, o.z - (az + bz) / 2) > len / 2 + o.half + o.flare + 3) continue;
    if (o.nx * A.nx + o.nz * A.nz < 0.3 && o.nx * B.nx + o.nz * B.nz < 0.3) continue;
    const u0 = (ax - o.x) * o.tx + (az - o.z) * o.tz, u1 = (bx - o.x) * o.tx + (bz - o.z) * o.tz, h = o.half, f = o.flare;
    if (Math.min(u0, u1) > h + f || Math.max(u0, u1) < -h - f) continue;
    for (const q of [h + f, h + f / 2, h, 0]) for (const sg of q ? [-1, 1] : [1]) at.push((q * sg - u0) / (u1 - u0));
    if (A.nx * B.nx + A.nz * B.nz < 0.999) for (let i = 1, n = Math.ceil(len / 0.4); i < n; i++) at.push(i / n);
  }
  const out: Sect[] = [];
  let prev = 0;
  for (const t of at.sort((p, q) => p - q)) {
    if (!((t - prev) * len > 0.08 && (1 - t) * len > 0.08)) continue;
    prev = t;
    const m = (p: number, q: number) => lerp(p, q, t), unit = (p: number, q: number) => { const n = Math.hypot(p, q) || 1; return [p / n, q / n]; };
    const [nx, nz] = unit(m(a.nx, b.nx), m(a.nz, b.nz)), [cx, cz] = unit(m(A.nx, B.nx), m(A.nz, B.nz));
    out.push(fitSect(K, { x: m(a.x, b.x), z: m(a.z, b.z), nx, nz, d: m(a.d, b.d), len: m(a.len, b.len), top: 0, ease: 0, back: a.back, lip: { w: m(A.w, B.w), nx: cx, nz: cz } }));
  }
  return out;
}
const blocks = (z: Zone) => !z.patch?.beneath && (z.water || !!z.patch || z.hard || (z.pri >= 3 && !inPaving(z)));

const isPublic = (st: Street) => st.e.cls === 'drive' && st.e.rank > 1 && !st.e.hidden && !st.e.bridge && !st.prof;
const backOf = (sd: Side) => (!sd.curb ? 0 : sd.walk ? sideW(sd) : CURB_W);
const lipOf = (c: Corner, u: number, nx: number, nz: number): Lip | undefined => {
  const w = lerp(backOf(c.sa), backOf(c.sb), u);
  return w > 0.05 && !c.sa.walk && !c.sb.walk ? { w, nx, nz } : undefined;
};

interface Host { b: Building; poly: XZ[][]; size: number }
interface Wall { a: XZ; b: XZ; host?: Host; lot?: boolean; st?: Street;   lawn?: string }
interface Met { d: number; w: Wall }

class Walls {
  grid = new Grid<Wall>(12);
  add(w: Wall) { this.grid.add(w, w.a[0], w.a[1], w.b[0], w.b[1]); }
  ring(r: XZ[], w: Omit<Wall, 'a' | 'b'>) { for (let i = 0; i < r.length; i++) this.add({ ...w, a: r[i], b: r[(i + 1) % r.length] }); }
  cast(x: number, z: number, nx: number, nz: number, max: number, skip?: (w: Wall) => boolean): Met | undefined {
    if (max <= 0) return undefined;
    const p: XZ = [x, z], q: XZ = [x + nx * max, z + nz * max];
    let best: Wall | undefined, lim = 2;
    for (const w of this.grid.box(Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[0], q[0]), Math.max(p[1], q[1]))) {
      const r = segX(p, q, w.a, w.b);
      if (r && r[0] < lim && !skip?.(w)) { lim = r[0]; best = w; }
    }
    return best && { d: lim * max, w: best };
  }
}

interface Claim { host: Host; f: Front; cx: number; cz: number; tx: number; tz: number; nx: number; nz: number; lo: number; hi: number; e0: number; e1: number; reach: number; look: FrontLook; dense: boolean; wrap: boolean; drop?: boolean;   gap?: number }
interface Face { st: Street; dx: number; dz: number; nx: number; nz: number; gap: number; past: number; dot: number }

interface Kerb { st: Street; si: number; corner?: Corner; len: number; hosts: Street[] }
interface Col { s: number; x: number; z: number; nx: number; nz: number; top: number; shut: boolean; lip?: Lip; c?: Claim; d: number; on: boolean; wall: boolean }
interface Chain { parts: { k: Kerb; s0: number }[]; len: number; claims: Claim[]; runs: Col[][]; ends: [Corner | undefined, Corner | undefined] }

export function paveFronts(M: Model, fronts: Front[] = []) {
  if (fronts.length || Object.keys(M.input.frontage ?? {}).length) new Layer(M).lay(fronts);
}

class Layer {
  private M: Model; private out: Fronts;
  private hosts = new Map<Building, Host>();
  private walls = new Walls(); private drives = new Walls(); private malls = new Walls();
  private loaded = new Set<unknown>();
  private shells = new Grid<Building>(48);
  private kept = new Grid<XZ[][]>(64);
  private claims: Claim[] = [];
  private behind: Claim[] = [];
  private asked: Record<string, string>;
  private lawns = new Map<string, XZ[][]>();
  private owner = new Map<string, string>();

  constructor(M: Model) {
    this.M = M; this.out = M.fronts;
    this.asked = M.input.frontage ?? {};
    for (const c of M.input.cover ?? []) if (c.of && c.surface === 'grass') { push(this.lawns, c.of, c.ring); this.owner.set(c.id, c.of); }
    for (const b of M.input.buildings) if (b?.polygon?.[0]?.length >= 3 && b.kind !== 'stadium') this.shells.addB(b, bbox(b.polygon[0]));
    for (const q of M.patches) if (!q.clear || !q.surface) { this.kept.addB(q.polygon, bbox(q.polygon[0])); this.walls.ring(q.polygon[0], { lawn: this.owner.get(q.id) }); }
  }
  private host(b: Building) {
    let h = this.hosts.get(b);
    if (!h) { const poly = [cleanRing(b.polygon[0]), ...b.polygon.slice(1).map(cleanRing).filter((r) => r.length >= 3)]; this.hosts.set(b, (h = { b, poly, size: Math.abs(area(poly[0])) })); }
    return h;
  }
  private street(e: Edge) { return this.M.L.streets[e.i]; }

  private load(x: number, z: number, r: number) {
    for (const b of this.shells.near(x, z, r)) {
      if (this.loaded.has(b)) continue;
      this.loaded.add(b);
      const host = this.host(b);
      if (b.kind !== 'canopy') for (const q of host.poly) this.walls.ring(q, { host });
    }
    for (const zone of this.M.zones.grid.near(x, z, r)) {
      if (this.loaded.has(zone)) continue;
      this.loaded.add(zone);
      if (blocks(zone)) for (const q of zone.poly) this.walls.ring(q, { lot: zone.hard && !zone.patch && !zone.water, lawn: zone.patch && this.owner.get(zone.patch.id) });
    }
    for (const sg of this.M.g.segs.near(x, z, r)) {
      const { e, k } = sg, st = this.street(e);
      const mall = e.cls === 'walk' && e.tags.highway === 'pedestrian';
      if ((e.cls === 'walk' && !mall) || e.hidden || e.bridge || this.loaded.has(sg)) continue;
      this.loaded.add(sg);
      if (st.prof) continue;
      const a = e.line.p[k], b = e.line.p[k + 1], l = dist(a, b) || 1e-9, nx = (-(b[1] - a[1]) / l) * e.hw, nz = ((b[0] - a[0]) / l) * e.hw;
      const to = mall ? this.malls : e.cls === 'rail' || isPublic(st) ? this.walls : this.drives;
      for (const s of [1, -1]) to.add({ a: [a[0] + nx * s, a[1] + nz * s], b: [b[0] + nx * s, b[1] + nz * s], st, lot: to === this.drives });
    }
  }

  private want(id: string) { return (Object.hasOwn(this.asked, id) ? this.asked[id] : undefined) as FrontLook | undefined; }
  private grassed(c: Claim) {
    const l = this.lawns.get(c.host.b.id);
    if (!l) return false;
    const gap = Math.max(1, c.gap ?? c.reach), at = (u: number, v: number): XZ => [c.cx + c.tx * u - c.nx * v, c.cz + c.tz * u - c.nz * v];
    const yard = [at(c.lo + 0.5, 0.3), at(c.hi - 0.5, 0.3), at(c.hi - 0.5, gap), at(c.lo + 0.5, gap)];
    return l.some((r) => r.some((p, i) => inRing(yard, p[0], p[1]) || yard.some((q, j) => !!segX(p, r[(i + 1) % r.length], q, yard[(j + 1) % 4]))) || inRing(r, yard[0][0], yard[0][1]));
  }

  lay(fronts: Front[]) {
    const byId = new Map(this.M.input.buildings.map((b) => [b?.id, b])), crowd = new Grid<Front>(40);
    for (const f of fronts) if (!f.soft && !f.id.startsWith(CLOSE_FRONT)) crowd.add(f, f.at[0], f.at[1]);
    const loose: [Front, Host, XZ, boolean][] = [];
    for (let f of fronts) {
      const b = byId.get(f.b), want = this.want(f.b);
      if (want) f = { ...f, look: want };
      if (!b || !(b.polygon?.[0]?.length >= 3) || b.landmark || (NEVER.test(b.kind) && f.look === 'concrete')) continue;
      const dense = crowd.near(f.at[0], f.at[1], 70).filter((q) => dist(q.at, f.at) < 70).length >= 4;
      if (f.soft && !dense && !want) continue;
      const h = this.host(b);
      if (h.poly[0].length < 3) continue;
      const bb = bbox(h.poly[0]);
      if (bb.maxX - bb.minX < 160 && bb.maxZ - bb.minZ < 160) this.load((bb.minX + bb.maxX) / 2, (bb.minZ + bb.maxZ) / 2, Math.max(bb.maxX - bb.minX, bb.maxZ - bb.minZ) / 2 + 70);
      else this.load(f.at[0], f.at[1], 120);
      const o = this.door(h, f);
      if (!o) continue;
      const from = this.claims.length;
      this.claim(f, h, o, dense);
      if (this.lawns.has(f.b) && this.claims.slice(from).some((c) => !c.wrap && this.grassed(c))) {
        this.claims = [...this.claims.slice(0, from), ...this.claims.slice(from).filter((c) => !c.wrap).map((c): Claim => ({ ...c, look: 'lawn' }))];
        continue;
      }
      if (f.look !== 'lawn' && f.look !== 'verge') loose.push([f, h, o, dense]);
    }
    this.share();
    this.claims = this.claims.filter((c) => !c.drop);
    const chains = this.chains();
    for (const c of chains) this.trace(c);
    this.emit(chains);
    for (const q of loose) if (!this.out.paved.has(q[0].id) && !this.fronted(q[0], q[2])) this.apron(...q);
    for (const [B, C] of this.gaps) this.paveGap(B, C);
    for (const c of this.behind) if (this.out.paved.has(c.f.id)) this.apronBehind(c);
    this.install();
  }

  private door(h: Host, f: Front): XZ | null {
    const fx = -Math.sin(f.yaw), fz = -Math.cos(f.yaw), [x, z] = f.at, other = (w: Wall) => w.host !== h;
    const e = edgeDist(h.poly, x, z);
    if (e < 0.6) return [x, z];
    if (inPoly(h.poly, x, z)) { const r = this.walls.cast(x, z, fx, fz, 80, other); return r ? [x + fx * r.d, z + fz * r.d] : null; }
    const r = this.walls.cast(x, z, -fx, -fz, 10, other);
    return r ? [x - fx * r.d, z - fz * r.d] : null;
  }

  private face(hit: Hit, o: XZ, fx: number, fz: number): Face {
    const st = this.street(hit.e), [, , dx, dz] = hit.e.line.at(hit.s), ex = o[0] - hit.x, ez = o[1] - hit.z;
    const lat = -ex * dz + ez * dx, sg = lat >= 0 ? 1 : -1, off = hwAt(st, hit.s) + backOf(st.side[sg > 0 ? 1 : 0]);
    return { st, dx, dz, nx: -dz * sg, nz: dx * sg, gap: Math.abs(lat) - off, past: Math.abs(ex * dx + ez * dz), dot: (dz * sg) * fx - dx * sg * fz };
  }
  private between(c: Face, o: XZ, own?: string) {
    const x = o[0] - c.nx * (c.gap - 0.2), z = o[1] - c.nz * (c.gap - 0.2);
    return this.walls.cast(x, z, c.nx, c.nz, c.gap - 0.8, (w) => w.st === c.st || (!!own && w.lawn === own));
  }
  private clear(c: Face, o: XZ, own?: string) { return !this.between(c, o, own); }

  private claim(f: Front, h: Host, o: XZ, dense: boolean) {
    const fx = -Math.sin(f.yaw), fz = -Math.cos(f.yaw), reach = dense || f.look === 'brick' || f.look === 'grey' ? DEEP : SHALLOW;
    const x = o[0] + fx * 0.3, z = o[1] + fz * 0.3, ahead = this.walls.cast(x, z, fx, fz, reach * 1.6, (w) => w.lawn === f.b);
    if (ahead && !ahead.w.st && !ahead.w.host) return;
    const drive = this.drives.cast(x, z, fx, fz, ahead?.d ?? reach);
    if (drive && (drive.w.st!.inLot || !ahead?.w.st)) return;
    if (!ahead?.w.st && this.malls.cast(x, z, fx, fz, ahead?.d ?? reach)) return;
    const faces = this.M.g.near(o[0], o[1], reach + 16, (e) => isPublic(this.street(e))).map((q) => this.face(q, o, fx, fz))
      .filter((c) => c.gap > -1 && c.gap < reach && c.past < 14);
    const rank = (c: Face) => c.gap + c.past + (1 - c.dot) * 12;
    const seen = faces.filter((c) => c.dot > 0.4).sort((a, b) => rank(a) - rank(b));
    const first = seen.find((c) => this.clear(c, o, f.b)) ?? (ahead?.w.st && isPublic(ahead.w.st) ? seen.find((c) => c.st === ahead.w.st) : undefined);
    if (!first) return;
    const picked = [first];
    if (first.dot < 0.9) {
      const sides = seen.filter((c) => c.nx * first.nx + c.nz * first.nz < 0.5 && c.gap < first.gap + 12), next = sides.find((c) => this.clear(c, o, f.b));
      if (next) picked.push(next);
      else if (sides[0] && !f.id.startsWith(CLOSE_FRONT) && f.look !== 'lawn' && f.look !== 'verge' && this.between(sides[0], o, f.b)?.w.lot) this.behind.push(this.span(f, h, o, sides[0], reach, dense));
    }
    for (const c of picked) {
      const cl = this.span(f, h, o, c, reach, dense);
      this.claims.push(cl);
      if (picked.length === 1 && f.look !== 'verge' && f.look !== 'lawn' && (dense || (f.whole && h.b.kind === 'commercial'))) this.wrap(cl);
    }
    return;
  }

  private span(f: Front, h: Host, o: XZ, c: Face, reach: number, dense: boolean): Claim {
    let e0 = -1, e1 = 1;
    for (const p of h.poly[0]) {
      const u = (p[0] - o[0]) * c.dx + (p[1] - o[1]) * c.dz, v = (p[0] - o[0]) * c.nx + (p[1] - o[1]) * c.nz;
      if (v < reach - c.gap + 1) { e0 = Math.min(e0, u); e1 = Math.max(e1, u); }
    }
    const whole = e1 - e0 <= 60 && (f.whole ? dense || e1 - e0 <= 30 : (h.b.kind === 'commercial' && dense) || e1 - e0 <= 22);
    const half = f.whole ? (dense ? 30 : 12) : Math.max(f.w / 2 + 1, dense ? 8 : 5.5), snap = dense ? 14 : 6;
    const lo = whole || -e0 <= half + snap ? e0 : -half, hi = whole || e1 <= half + snap ? e1 : half;
    return { gap: c.gap, host: h, f, cx: o[0], cz: o[1], tx: c.dx, tz: c.dz, nx: c.nx, nz: c.nz, lo, hi, e0, e1, reach: Math.min(DEEP + 4, Math.max(reach, c.gap + 4)), look: f.look, dense, wrap: false };
  }

  private wrap(cl: Claim) {
    for (const sg of [-1, 1]) {
      const end = sg < 0 ? cl.e0 : cl.e1;
      if (Math.abs(end) > (cl.f.whole || cl.dense && cl.host.b.kind === 'commercial' ? 35 : 16) || Math.abs(end - (sg < 0 ? cl.lo : cl.hi)) > 0.5) continue;
      const ux = cl.tx * sg, uz = cl.tz * sg, px = cl.cx + cl.tx * end - ux * 2 + cl.nx * 5, pz = cl.cz + cl.tz * end - uz * 2 + cl.nz * 5;
      if (!inPoly(cl.host.poly, px, pz)) continue;
      const w = this.walls.cast(px, pz, ux, uz, 5, (q) => q.host !== cl.host);
      if (!w) continue;
      const o: XZ = [px + ux * w.d, pz + uz * w.d], reach = cl.dense ? 12 : 6;
      const r = this.walls.cast(o[0] + ux * 0.3, o[1] + uz * 0.3, ux, uz, reach);
      if (!r?.w.st || !isPublic(r.w.st) || this.drives.cast(o[0], o[1], ux, uz, r.d)) continue;
      const hit = this.M.g.near(o[0], o[1], reach + r.w.st.e.hw + 4, (e) => e === r.w.st!.e)[0];
      if (!hit) continue;
      const c = this.face(hit, o, ux, uz);
      if (c.dot < 0.7 || c.gap >= reach) continue;
      const away = c.dx * cl.nx + c.dz * cl.nz > 0, far = !cl.dense ? 5 : cl.f.whole || cl.host.b.kind === 'commercial' ? 20 : 10;
      this.claims.push({ host: cl.host, f: cl.f, cx: o[0], cz: o[1], tx: c.dx, tz: c.dz, nx: c.nx, nz: c.nz, lo: away ? -30 : -far, hi: away ? far : 30, e0: -30, e1: 30, reach: Math.min(DEEP, c.gap + 5), look: cl.host.size >= 1000 && !this.want(cl.f.b) ? 'concrete' : cl.look, dense: cl.dense, wrap: true });
    }
  }

  private share() {
    const by = new Map<Host, Claim[]>();
    for (const c of this.claims) push(by, c.host, c);
    for (const list of by.values()) {
      const own = list.filter((c) => !c.wrap), old = own.map((c) => [c.lo, c.hi]);
      own.forEach((c, i) => own.forEach((q, j) => {
        if (i === j || q.nx * c.nx + q.nz * c.nz < 0.85 || Math.abs((q.cx - c.cx) * c.nx + (q.cz - c.cz) * c.nz) > 8) return;
        const u = (q.cx - c.cx) * c.tx + (q.cz - c.cz) * c.tz, same = q.tx * c.tx + q.tz * c.tz > 0;
        if (Math.abs(u) < 0.3) return;
        const near = u > 0 ? u + (same ? old[j][0] : -old[j][1]) : u + (same ? old[j][1] : -old[j][0]), mine = u > 0 ? old[i][1] : old[i][0];
        const apart = (near - mine) * Math.sign(u);
        let to: number | undefined;
        if (c.look === q.look) { if (apart > 0 && apart < (c.dense ? 24 : 8)) to = u / 2 + Math.sign(u); }
        else if (apart < 1) {
          const bay = (k: Claim) => (k.f.w || 10) / 2 + 0.5, mid = Math.abs(u) / 2;
          const cut = c.look === 'concrete' ? Math.abs(u) - Math.min(mid, bay(q)) : q.look === 'concrete' ? Math.min(mid, bay(c)) : mid;
          to = cut * Math.sign(u);
        }
        if (to === undefined) return;
        if (u > 0) c.hi = c.look === q.look ? Math.max(c.hi, to) : Math.min(c.hi, to);
        else c.lo = c.look === q.look ? Math.min(c.lo, to) : Math.max(c.lo, to);
      }));
      list.forEach((c, i) => { if (c.wrap) c.drop = list.some((q, j) => { const u = (q.cx - c.cx) * c.tx + (q.cz - c.cz) * c.tz; return j !== i && q.nx * c.nx + q.nz * c.nz > 0.85 && (q.wrap ? j < i && Math.abs(u) < 20 : u > c.lo - 10 && u < c.hi + 10); }); });
    }
  }

  private kerbs = new Map<string, Kerb>();
  private cornerIds = new Map<Corner, Kerb>();
  private kerb(st: Street, si: number): Kerb | null {
    const len = st.e.line.len - st.end[0].trim - st.end[1].trim;
    if (!isPublic(st) || len < 0.3) return null;
    const key = `${st.e.i}:${si}`;
    let k = this.kerbs.get(key);
    if (!k) this.kerbs.set(key, (k = { st, si, len, hosts: [st] }));
    return k;
  }
  private into(a: Arm) { return this.kerb(a.st, a.end === 0 ? 1 : 0); }
  private outOf(a: Arm) { return this.kerb(a.st, a.end === 0 ? 0 : 1); }
  private bend(c: Corner): Kerb {
    let k = this.cornerIds.get(c);
    if (!k) this.cornerIds.set(c, (k = { st: c.a.st, si: 0, corner: c, len: c.line.len, hosts: [c.a.st, c.b.st] }));
    return k;
  }
  private next(k: Kerb, dir: number): { k?: Kerb; turn?: Corner } {
    if (k.corner) return { k: (dir > 0 ? this.outOf(k.corner.b) : this.into(k.corner.a)) ?? undefined };
    const end = ((k.si === 0) === (dir > 0) ? 1 : 0) as 0 | 1, en = k.st.end[end];
    if (en.next) return { k: (dir > 0 ? this.outOf(en.next) : this.into(en.next)) ?? undefined };
    const c = en.junction?.corners.find((q) => { const a = dir > 0 ? q.a : q.b; return a.st === k.st && a.end === end; });
    if (!c || en.junction!.y !== undefined) return {};
    let gap = c.b.ang - c.a.ang; if (gap <= 0) gap += Math.PI * 2;
    const far = dir > 0 ? c.b : c.a;
    if (gap > 2.6 && gap < 3.7 && c.line.len > 0.1 && isPublic(far.st)) return { k: this.bend(c) };
    return gap <= 2.6 ? { turn: c } : {};
  }

  private onKerb(k: Kerb, t: number): Pick<Col, 'x' | 'z' | 'nx' | 'nz' | 'top' | 'shut' | 'lip'> {
    if (k.corner) {
      const c = k.corner, u = clamp(t / k.len, 0, 1), [x, z, dx, dz] = c.line.at(t), w = lerp(backOf(c.sa), backOf(c.sb), u);
      return { x: x + dz * w, z: z - dx * w, nx: dz, nz: -dx, top: w > 0.05 ? CURB_TOP : FRONT_Y, shut: false, lip: lipOf(c, u, dz, -dx) };
    }
    const st = k.st, e = st.e, s = k.si ? e.line.len - st.end[1].trim - t : st.end[0].trim + t, d = k.si ? 1 : -1, sd = st.side[k.si];
    const [x, z, dx, dz] = e.line.at(s), o = hwAt(st, s) + backOf(sd);
    const top = sd.curb ? ROAD_Y + CURB_H * (sd.walk ? 1 : 1 - this.M.L.cutAt(st, s, k.si)) : FRONT_Y;
    return { x: x - dz * d * o, z: z + dx * d * o, nx: -dz * d, nz: dx * d, top, shut: isShared(st, s, k.si), lip: sd.curb && !sd.walk ? { w: CURB_W, nx: -dz * d, nz: dx * d } : undefined };
  }
  private marks(k: Kerb) {
    if (k.corner) return [...k.corner.line.s];
    const st = k.st, L = st.e.line, m = [...L.s, ...taperStops(st)];
    for (const c of st.cuts) if (c.side === k.si) m.push(c.s0 - 1.2, c.s0, c.s1, c.s1 + 1.2);
    for (const r of st.shared?.[k.si] ?? []) m.push(...r);
    return m.map((s) => (k.si ? L.len - st.end[1].trim - s : s - st.end[0].trim));
  }

  private chains(): Chain[] {
    const seeds = new Map<Kerb, Claim[]>();
    for (const c of this.claims) for (const { e } of this.M.g.segs.near(c.cx, c.cz, Math.max(-c.lo, c.hi) + c.reach + 16)) {
      if (!isPublic(this.street(e))) continue;
      for (const si of [0, 1]) {
        const [s] = e.line.project(c.cx, c.cz), [, , dx, dz] = e.line.at(s), d = si ? 1 : -1;
        if ((-dz * d) * c.nx + dx * d * c.nz < 0.7) continue;
        const k = this.kerb(this.street(e), si);
        if (k && !seeds.get(k)?.includes(c)) push(seeds, k, c);
      }
    }
    const done = new Set<Kerb>(), out: Chain[] = [];
    const grow = (k: Kerb, dir: number, into: Kerb[]) => {
      for (let run = 0, cur = k; into.length < 40; ) {
        const n = this.next(cur, dir);
        if (!n.k || done.has(n.k)) return n.turn;
        run = seeds.has(n.k) ? 0 : run + n.k.len;
        if (run > 60) return undefined;
        done.add(n.k); into.push(n.k); cur = n.k;
      }
      return undefined;
    };
    for (const seed of seeds.keys()) {
      if (done.has(seed)) continue;
      done.add(seed);
      const back: Kerb[] = [], fwd: Kerb[] = [], a = grow(seed, -1, back), b = grow(seed, 1, fwd);
      const ch: Chain = { parts: [], len: 0, claims: [], runs: [], ends: [a, b] }, set = new Set<Claim>();
      for (const k of [...back.reverse(), seed, ...fwd]) { ch.parts.push({ k, s0: ch.len }); ch.len += k.len; for (const c of seeds.get(k) ?? []) set.add(c); }
      ch.claims = [...set];
      out.push(ch);
    }
    return out;
  }

  private col(ch: Chain, s: number): Col {
    let i = ch.parts.length - 1;
    while (i > 0 && ch.parts[i].s0 > s) i--;
    const { k, s0 } = ch.parts[i], q = this.onKerb(k, s - s0);
    return { s, ...q, d: 0, on: false, wall: false };
  }

  private taken(x: number, z: number) {
    const zn = this.M.zones.at(x, z);
    return (!!zn && blocks(zn)) || this.kept.at(x, z).some((p) => inPoly(p, x, z));
  }
  private road(x: number, z: number, own: Street[] = []) {
    const L = this.M.L;
    for (const j of L.jGrid.at(x, z)) if (j.y === undefined && inRing(j.ring, x, z)) return true;
    for (const { st, k } of L.cover.at(x, z)) {
      const e = st.e;
      if (e.cls !== 'drive' || st.prof || own.includes(st)) continue;
      const h = e.line.probe(k, x, z);
      if (h.d < hwAt(st, h.s) && h.s >= st.end[0].trim && h.s <= e.line.len - st.end[1].trim) return true;
    }
    return false;
  }
  private probe(x: number, z: number, nx: number, nz: number, own: Street[], reach: number) {
    const m = this.walls.cast(x + nx * 0.05, z + nz * 0.05, nx, nz, reach, (w) => !!w.st && own.includes(w.st));
    if (m) m.d += 0.05;
    return m;
  }
  private own(ch: Chain, s: number) {
    const out: Street[] = [];
    for (const { k, s0 } of ch.parts) if (s > s0 - 30 && s < s0 + k.len + 30) out.push(...k.hosts);
    return out;
  }

  private claimAt(ch: Chain, c: Col) {
    const x = c.x, z = c.z;
    let near: Claim[] | undefined, reach = 0;
    for (const q of ch.claims) {
      if (q.nx * c.nx + q.nz * c.nz < 0.7) continue;
      const u = (x - q.cx) * q.tx + (z - q.cz) * q.tz, v = (q.cx - x) * c.nx + (q.cz - z) * c.nz;
      if (u < q.lo - 0.05 || u > q.hi + 0.05 || v < -2 || v > q.reach + 6) continue;
      (near ??= []).push(q); reach = Math.max(reach, q.reach);
    }
    if (!near || c.shut) return;
    let m = this.probe(c.x, c.z, c.nx, c.nz, this.own(ch, c.s), reach + 4);
    const over = m?.w.lawn;
    if (over && near.some((q) => q.host.b.id === over && q.look === 'lawn')) {
      const own = this.own(ch, c.s);
      m = this.walls.cast(c.x + c.nx * 0.05, c.z + c.nz * 0.05, c.nx, c.nz, reach + 4, (w) => w.lawn === over || (!!w.st && own.includes(w.st)));
      if (m) m.d += 0.05;
      if (m?.w.host?.b.id !== over) return;
    } else if (over || this.taken(x + c.nx * 0.6, z + c.nz * 0.6)) return;
    const h = m?.w.host;
    if (!h) return;
    let best: Claim | undefined, score = Infinity;
    for (const q of near) {
      if (q.host !== h || m!.d > q.reach + 4) continue;
      const sc = Math.abs((x - q.cx) * q.tx + (z - q.cz) * q.tz) + (q.wrap ? 100 : 0);
      if (sc < score) { score = sc; best = q; }
    }
    if (best) { c.c = best; c.d = m!.d; c.wall = true; }
  }

  private trace(ch: Chain) {
    const pts: XZ[] = [], mark = (k: Kerb, t: number) => { const q = this.onKerb(k, t); pts.push([q.x, q.z]); };
    for (const { k } of ch.parts) for (let i = 0, n = Math.max(1, Math.ceil(k.len / 8)); i < n; i++) mark(k, (k.len * i) / n);
    const tail = ch.parts[ch.parts.length - 1].k;
    mark(tail, tail.len);
    const line = new Line(pts);
    const scale = ch.len / (line.len || 1), windows: [number, number][] = [], marks: number[] = [];
    const pad = (c: Claim) => (c.dense && !c.wrap ? 45 : 16);
    for (const c of ch.claims) {
      const proj = (u: number) => line.project(c.cx + c.tx * u, c.cz + c.tz * u)[0] * scale;
      const a = proj(Math.max(c.lo, -60)), b = proj(Math.min(c.hi, 60));
      windows.push([Math.min(a, b) - pad(c), Math.max(a, b) + pad(c)]);
      marks.push(Math.min(a, b) + 0.1, Math.max(a, b) - 0.1);
      for (const p of c.host.poly[0]) {
        const u = (p[0] - c.cx) * c.tx + (p[1] - c.cz) * c.tz;
        if (u < c.lo - 1 || u > c.hi + 1) continue;
        const s = line.project(p[0], p[1])[0] * scale;
        marks.push(s - 0.12, s + 0.12);
      }
    }
    windows.sort((p, q) => p[0] - q[0]);
    const spans: [number, number][] = [];
    for (const [a0, b0] of windows) {
      const a = a0 < 6 ? 0 : a0, b = b0 > ch.len - 6 ? ch.len : b0, last = spans[spans.length - 1];
      if (last && a < last[1] + 10) last[1] = Math.max(last[1], b); else spans.push([a, b]);
    }
    for (const { k, s0 } of ch.parts) { marks.push(s0, s0 + k.len); for (const m of this.marks(k)) if (m > 0 && m < k.len) marks.push(s0 + m); }
    marks.sort((a, b) => a - b);
    for (const [a, b] of spans) {
      const cols: Col[] = [];
      let prev = a;
      cols.push(this.col(ch, a));
      const add = (s: number) => { const n = Math.ceil((s - prev) / 2); for (let i = 1; i <= n; i++) cols.push(this.col(ch, lerp(prev, s, i / n))); prev = s; };
      for (const m of marks) if (m > prev + 0.08 && m < b - 0.08) add(m);
      add(b);
      for (const c of cols) this.claimAt(ch, c);
      this.mend(ch, cols);
      ch.runs.push(cols);
    }
  }

  private mend(ch: Chain, cols: Col[]) {
    for (const c of cols) {
      if (!c.c || c.c.look === 'lawn') continue;
      if (this.cuts(ch, c, c.d)) c.shut = true; else c.on = true;
    }
    const runs: [number, number][] = [];
    for (let i = 0; i < cols.length; i++) if (cols[i].on) {
      let j = i; while (j + 1 < cols.length && cols[j + 1].on) j++;
      runs.push([i, j]); i = j;
    }
    const shops = new Set(cols.filter((c) => c.on && !c.c!.wrap).map((c) => c.c!.f)).size, block = shops >= 3;
    const fill = (i: number, from: Col, d: number, flush = false) => {
      const c = cols[i];
      if (c.shut || c.c?.look === 'lawn' || this.taken(c.x + c.nx * 0.6, c.z + c.nz * 0.6)) return false;
      const m = this.probe(c.x, c.z, c.nx, c.nz, this.own(ch, c.s), d + (flush ? 3 : 0.5));
      if ((m && m.d < 1) || (flush && (!m?.w.host || NEVER.test(m.w.host.b.kind) || m.w.host.b.kind === 'academic' || m.w.host.b.landmark))) return false;
      const wall = !!m?.w.host, to = m ? m.d : d;
      if (this.cuts(ch, c, to)) return false;
      c.d = to; c.wall = wall; c.on = true; c.c = from.c;
      return true;
    };
    const undo = (i: number, j: number) => { for (let k = i; k <= j; k++) { cols[k].on = false; if (cols[k].c?.look !== 'lawn') cols[k].c = undefined; } };
    for (let r = 0; r + 1 < runs.length; r++) {
      const j = runs[r][1], i = runs[r + 1][0], B = cols[j], C = cols[i], gap = C.s - B.s, alike = B.c!.look === C.c!.look;
      const dense = B.c!.dense && C.c!.dense, most = alike ? (dense ? (block ? 45 : 14) : 4) : 4;
      if (gap > most) continue;
      const flush = gap > 8, d = Math.min(B.d, C.d);
      let k = j + 1;
      for (; k < i; k++) if (!fill(k, cols[k].s - B.s < gap / 2 ? B : C, flush ? Math.min(Math.max(B.d, C.d), 12) : d, flush) && !(flush && this.cuts(ch, cols[k], d))) break;
      if (k < i) undo(j + 1, k - 1);
      else if (alike && B.c!.look !== 'verge') this.gaps.push([B, C]);
    }
    for (const n of [0, 1]) {
      if (!runs.length || !ch.ends[n]) continue;
      const [i, j] = runs[n ? runs.length - 1 : 0], E = cols[n ? j : i], far = n ? ch.len - E.s : E.s, step = n ? 1 : -1, c = E.c!;
      if (c.look === 'verge') continue;
      const near = c.wrap || c.dense ? 12 : 6, long = c.dense && (block || shops >= 2) && far < 40;
      if (far > near && !long) continue;
      let k = (n ? j : i) + step;
      while (cols[k] && fill(k, E, E.d, far > near)) k += step;
      if (cols[k] && far > near) undo(n ? j + 1 : k + 1, n ? k - 1 : i - 1);
    }
  }
  private gaps: [Col, Col][] = [];
  private trunks?: Grid<XZ>;
  private paveGap(B: Col, C: Col) {
    const ribs = gapPaving(B, C, {
      y: FRONT_Y, tuck: TUCK,
      cast: (x, z, nx, nz, max) => { const h = this.walls.cast(x, z, nx, nz, max); return h && { d: h.d, wall: !!h.w.host }; },
      inside: (x, z) => this.shells.at(x, z).some((q) => q.kind !== 'canopy' && inPoly(q.polygon, x, z)),
      kept: (x, z, r) => {
        if (!this.trunks) { this.trunks = new Grid<XZ>(16); for (const p of this.M.input.props) if (p?.kind === 'tree' && p.at) this.trunks.add(p.at, p.at[0], p.at[1]); }
        return this.taken(x, z) || this.road(x, z) || this.M.ground(x, z, -1e9).key !== 'grass' || this.trunks.some(x, z, r, (t) => Math.hypot(t[0] - x, t[1] - z) < r);
      },
    });
    if (ribs.length > 1 && this.out.lift(B.x + B.nx * (B.d - 0.3), B.z + B.nz * (B.d - 0.3)) >= 0) this.strip(ribs, this.out.hit!, [false, false]);
  }
  private cuts(ch: Chain, c: Col, d: number) { return this.crossed(c.x, c.z, c.nx, c.nz, d, this.own(ch, c.s)); }
  private crossed(x: number, z: number, nx: number, nz: number, d: number, own: Street[]) {
    return this.road(x + nx * 0.8, z + nz * 0.8, own) || !!this.drives.cast(x, z, nx, nz, Math.max(0.1, d - 0.3));
  }

  private sect(x: number, z: number, nx: number, nz: number, d: number, top: number, wall: boolean, lip?: Lip): Sect {
    const lift = Math.max(FRONT_Y, top), ease = lift > FRONT_Y + 0.004 ? Math.min(EASE, d) : 0;
    return { x, z, nx, nz, d, len: d + (wall ? TUCK : 0), top: ease ? lift : FRONT_Y, ease, back: 0.5, lip };
  }

  private verge(c: { x: number; z: number; nx: number; nz: number }, d: number) {
    for (let o = 0.4; o < d; o += 0.25) {
      const g = this.M.ground(c.x + c.nx * o, c.z + c.nz * o, -1e9);
      if (g.st?.e.cls === 'walk') return Math.max(0, o - 0.1);
    }
    return Math.min(2.5, d * 0.5);
  }

  private emit(chains: Chain[]) {
    const ends = new Map<Corner, [Paving?, Paving?]>();
    for (const ch of chains) for (const cols of ch.runs) for (let i = 0; i < cols.length; i++) {
      if (!cols[i].on) continue;
      const look = cols[i].c!.look;
      let j = i;
      while (j + 1 < cols.length && cols[j + 1].on && cols[j + 1].c!.look === look) j++;
      const last = j + 1 < cols.length && cols[j + 1].on ? j + 1 : j;
      if (cols[last].s - cols[i].s >= 1.5) {
        const ribs: Sect[] = [];
        for (let k = i; k <= last; k++) {
          const c = cols[k];
          this.out.paved.add(c.c!.f.id);
          if (look === 'verge') { const o = this.verge(c, c.d); ribs.push(this.sect(c.x + c.nx * o, c.z + c.nz * o, c.nx, c.nz, Math.max(0.3, c.d - o), FRONT_Y, c.wall)); }
          else ribs.push(this.sect(c.x, c.z, c.nx, c.nz, c.d, c.top, c.wall, c.lip));
        }
        const head = i > 0 && cols[i - 1].on, turns = look !== 'verge';
        const ta = turns && cols[i].s < 0.01 ? ch.ends[0] : undefined, tb = turns && cols[last].s > ch.len - 0.01 ? ch.ends[1] : undefined;
        const p = this.strip(squared(ribs), look, [!head && !ta, last === j && !tb]);
        if (ta) ends.set(ta, [ends.get(ta)?.[0], p]);
        if (tb) ends.set(tb, [p, ends.get(tb)?.[1]]);
      }
      i = j;
    }
    for (const [c, [a, b]] of ends) this.round(c, a, b);
  }

  private strip(ribs: Sect[], like: FrontLook | Paving, open: [boolean, boolean]): Paving {
    const kept: Sect[] = [ribs[0]];
    let from = 0;
    for (let i = 1; i < ribs.length - 1; i++) {
      const A = ribs[from], B = ribs[i + 1];
      let fits = Math.hypot(B.x - A.x, B.z - A.z) < 8 && A.nx * B.nx + A.nz * B.nz > 0.999;
      for (let k = from + 1; fits && k <= i; k++) {
        const C = ribs[k], u = Math.hypot(C.x - A.x, C.z - A.z) / (Math.hypot(B.x - A.x, B.z - A.z) || 1);
        fits = segDist(C.x, C.z, [A.x, A.z], [B.x, B.z]) < 0.03 && Math.abs(lerp(A.len, B.len, u) - C.len) < 0.06 && Math.abs(lerp(A.top, B.top, u) - C.top) < 0.004 && Math.abs(lerp(A.ease, B.ease, u) - C.ease) < 0.05 && C.d <= lerp(A.len, B.len, u) + 0.01 && !C.lip === !A.lip;
      }
      if (!fits) { kept.push(ribs[i]); from = i; }
    }
    kept.push(ribs[ribs.length - 1]);
    const A = kept[0], B = kept[kept.length - 1], l = Math.hypot(B.x - A.x, B.z - A.z) || 1;
    const frame = typeof like === 'string' ? { s: LOOKS[like], ux: (B.x - A.x) / l, uz: (B.z - A.z) / l, ox: A.x, oz: A.z } : { s: like.s, ux: like.ux, uz: like.uz, ox: like.ox, oz: like.oz };
    const p: Paving = { ribs: kept, ...frame, ring: outline(kept), open };
    this.out.add(p);
    return p;
  }

  private round(c: Corner, a?: Paving, b?: Paving) {
    const k = this.bend(c), ref = (a && b ? (a.s === SLABS ? b : a) : a ?? b)!;
    const lead = a?.ribs[a.ribs.length - 1] ?? b!.ribs[0];
    const A = a?.ribs[a.ribs.length - 1] ?? this.stub(c, true, lead, ref), B = b?.ribs[0] ?? (A && this.stub(c, false, lead, ref));
    if (!A || !B) { if (a) a.open[1] = true; if (b) b.open[0] = true; return; }
    if (k.len < 0.1) return;
    const ea = sectAt(A, A.d), eb = sectAt(B, B.d), most = Math.max(A.d, B.d);
    const den = A.nx * B.nz - A.nz * B.nx;
    let mid: XZ = [(ea[0] + eb[0]) / 2, (ea[1] + eb[1]) / 2];
    if (Math.abs(den) > 0.3) {
      const t = ((eb[0] - ea[0]) * B.nx + (eb[1] - ea[1]) * B.nz) / -den, q: XZ = [ea[0] + A.nz * t, ea[1] - A.nx * t];
      if (dist(q, ea) < most * 1.5 && dist(q, eb) < most * 1.5) mid = q;
    }
    const line = new Line(c.pts), n = clamp(Math.ceil(k.len / 1.2), 4, 12), ribs: Sect[] = [A], L1 = dist(ea, mid), L2 = dist(mid, eb);
    for (let i = 1; i < n; i++) {
      const u = i / n, w = lerp(backOf(c.sa), backOf(c.sb), u), [x, z] = line.pt(line.len * u, -w), [, , dx, dz] = line.at(line.len * u);
      const f = u * (L1 + L2), [p, q, v] = f < L1 ? [ea, mid, f / L1] : [mid, eb, L2 ? (f - L1) / L2 : 1];
      let nx = lerp(p[0], q[0], v) - x, nz = lerp(p[1], q[1], v) - z;
      const d = Math.hypot(nx, nz);
      if (d < 0.3) continue;
      nx /= d; nz /= d;
      const hit = this.probe(x, z, nx, nz, k.hosts, d + 2.5), wall = !!hit?.w.host;
      ribs.push(this.sect(x, z, nx, nz, hit && (wall || hit.d < d) ? hit.d : d, w > 0.05 ? CURB_TOP : FRONT_Y, wall, lipOf(c, u, dz, -dx)));
    }
    ribs.push(B);
    if (Math.abs(den) > 0.2) {
      const ex = B.x - A.x, ez = B.z - A.z, ta = (ex * B.nz - ez * B.nx) / den, tb = (ex * A.nz - ez * A.nx) / den;
      const pa = sectAt(A, ta * 0.95), pb = sectAt(B, tb * 0.95);
      if (ta > EASE && tb > EASE && ta < Math.max(A.len, B.len) + EASE) for (let i = 1; i < ribs.length - 1; i++) {
        const q = ribs[i], u = i / (ribs.length - 1), gx = lerp(pa[0], pb[0], u) - q.x, gz = lerp(pa[1], pb[1], u) - q.z, l = Math.hypot(gx, gz) || 1;
        const reach = (q.nx * gx + q.nz * gz) / l * q.len;
        const far = clamp(reach, l, Math.max(l, q.d + TUCK));
        ribs[i] = this.sect(q.x, q.z, gx / l, gz / l, far, q.ease ? q.top : FRONT_Y, false, q.lip);
      }
    }
    this.strip(ribs, ref, [false, false]);
  }

  private stub(c: Corner, before: boolean, lead: Sect, like: Paving): Sect | undefined {
    const k = before ? this.into(c.a) : this.outOf(c.b);
    if (!k) return undefined;
    let gap = c.b.ang - c.a.ang; if (gap <= 0) gap += Math.PI * 2;
    if (gap < 0.9) return undefined;
    const deep = clamp(lead.d, 2.5, 6), ribs: Sect[] = [];
    for (let t = 0; t <= Math.min(k.len, 6); t += 1.5) {
      const q = this.onKerb(k, before ? k.len - t : t);
      if (q.shut || this.taken(q.x + q.nx * 0.6, q.z + q.nz * 0.6) ) break;
      const hit = this.probe(q.x, q.z, q.nx, q.nz, k.hosts, deep + 3);
      if (hit && hit.d < 1.5) break;
      const wall = !!hit?.w.host, d = hit && (wall || hit.d < deep) ? hit.d : deep;
      if (this.crossed(q.x, q.z, q.nx, q.nz, d, k.hosts) || this.out.lift(q.x + q.nx * d * 0.5, q.z + q.nz * d * 0.5) >= 0) break;
      ribs.push(this.sect(q.x, q.z, q.nx, q.nz, d, q.top, wall, q.lip));
    }
    if (ribs.length < 2) return undefined;
    const r = ribs[0];
    this.strip(before ? ribs.reverse() : ribs, like, before ? [true, false] : [false, true]);
    return r;
  }

  private fronted(f: Front, o: XZ) { return [0.5, 1.5].some((k) => this.out.lift(o[0] - Math.sin(f.yaw) * k, o[1] - Math.cos(f.yaw) * k) >= 0); }

  private before(x: number, z: number, fx: number, fz: number, reach: number) {
    const dr = this.drives.cast(x, z, fx, fz, reach), wl = this.walls.cast(x, z, fx, fz, reach), m = dr && (!wl || dr.d < wl.d) ? dr : wl;
    const mall = this.malls.cast(x, z, fx, fz, m ? m.d : reach);
    if (mall) {
      const far = mall.d + mall.w.st!.e.hw * 2;
      const wall = !!m?.w.host && m.d < far + 8;
      return { d: wall ? m!.d : Math.min(far, m?.d ?? far), wall };
    }
    if (!m || !(m.w.lot || (m.w.st && isPublic(m.w.st)))) return undefined;
    return { d: m.d + (m.w.lot ? 0.3 : 0), wall: false };
  }

  private apron(f: Front, h: Host, o: XZ, dense: boolean) {
    const fx = -Math.sin(f.yaw), fz = -Math.cos(f.yaw), tx = -fz, tz = fx;
    const reach = f.look === 'concrete' || f.look === 'verge' ? 9 : 18;
    if (!this.before(o[0] + fx * 0.3, o[1] + fz * 0.3, fx, fz, reach)) return;
    let e0 = 0, e1 = 0;
    for (const p of h.poly[0]) {
      const u = (p[0] - o[0]) * tx + (p[1] - o[1]) * tz, v = (p[0] - o[0]) * fx + (p[1] - o[1]) * fz;
      if (Math.abs(v) < 4) { e0 = Math.min(e0, u); e1 = Math.max(e1, u); }
    }
    const half = f.whole ? 15 : Math.max(f.w / 2 + 1.5, dense ? 7 : 5), lo = -e0 < half + 5 ? e0 : -half, hi = e1 < half + 5 ? e1 : half;
    if (hi - lo < 2) return;
    const n = Math.ceil((hi - lo) / 1.5);
    const at = (u: number): Sect | 'met' | 'open' | undefined => {
      const sx = o[0] + tx * u + fx * 1.5, sz = o[1] + tz * u + fz * 1.5;
      const w = inPoly(h.poly, sx, sz) ? this.walls.cast(sx, sz, fx, fz, 3, (q) => q.host !== h) : this.walls.cast(sx, sz, -fx, -fz, 6, (q) => q.host !== h);
      if (!w) return undefined;
      const out = 1.5 + (inPoly(h.poly, sx, sz) ? w.d : -w.d), x = sx + fx * (out - 1.5), z = sz + fz * (out - 1.5), ox = x + fx * 0.3, oz = z + fz * 0.3;
      if (this.taken(ox, oz)) return undefined;
      if (this.out.lift(ox, oz) >= 0) return 'met';
      if (this.road(ox, oz)) return undefined;
      const r = this.before(ox, oz, fx, fz, reach);
      if (!r) return 'open';
      const d = 0.3 + r.d;
      return { x, z, nx: fx, nz: fz, d, len: d + (r.wall ? TUCK : 0), top: FRONT_Y, ease: 0, back: TUCK };
    };
    const us = Array.from({ length: n + 1 }, (_, i) => lerp(lo + 0.1, hi - 0.1, i / n)), rs = us.map(at);
    const sect = (i: number) => { const r = rs[i]; return typeof r === 'object' ? r : undefined; };
    for (let i = 1; i < n; i++) {
      const a = sect(i - 1), b = sect(i + 1);
      if (rs[i] === 'open' && a && b && Math.abs(a.d - b.d) < 1) rs[i] = { ...a, x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, d: Math.min(a.d, b.d), len: Math.min(a.len, b.len) };
    }
    const join = (u: number, v: number) => {
      let last: Sect | undefined;
      for (let k = 0; k < 6; k++) { const m = (u + v) / 2, r = at(m); if (r === 'met') v = m; else if (typeof r === 'object') { u = m; last = r; } else break; }
      const lap = 0.1 * Math.sign(v - u);
      return last && { ...last, x: last.x + tx * lap, z: last.z + tz * lap };
    };
    let ribs: Sect[] = [];
    const done = () => { if (ribs.length > 1) { this.strip(ribs, f.look, [true, true]); this.out.paved.add(f.id); } ribs = []; };
    for (let i = 0; i <= n; i++) {
      const r = sect(i);
      if (r) { ribs.push(r); continue; }
      const met = rs[i] === 'met', end = met && sect(i - 1) && join(us[i - 1], us[i]);
      if (end) ribs.push(end);
      done();
      const start = met && sect(i + 1) && join(us[i + 1], us[i]);
      if (start) ribs.push(start);
    }
    done();
  }

  private apronBehind(c: Claim) {
    const fx = -c.nx, fz = -c.nz, n = Math.ceil((c.hi - c.lo) / 1), at: { x: number; z: number; d: number; lot: boolean }[] = [];
    if (n < 2) return;
    for (let i = 0; i <= n; i++) {
      const u = lerp(c.lo + 0.05, c.hi - 0.05, i / n), sx = c.cx + c.tx * u + fx * 4, sz = c.cz + c.tz * u + fz * 4;
      const w = this.walls.cast(sx, sz, -fx, -fz, 10, (q) => q.host !== c.host);
      if (!w) continue;
      const x = sx - fx * w.d, z = sz - fz * w.d, ox = x + fx * 0.3, oz = z + fz * 0.3;
      const dr = this.drives.cast(ox, oz, fx, fz, c.reach), wl = this.walls.cast(ox, oz, fx, fz, c.reach), m = dr && (!wl || dr.d < wl.d) ? dr : wl;
      const lot = !!m?.w.lot;
      at.push({ x, z, lot, d: !m ? c.reach : lot ? m.d + 0.6 : m.w.st ? m.d + 0.3 : 0 });
    }
    const lots = at.filter((q) => q.lot).map((q) => q.d).sort((a, b) => a - b);
    if (!lots.length) return;
    const usual = lots[lots.length >> 1];
    let ribs: Sect[] = [];
    const done = () => { if (ribs.length > 1) this.strip(squared(ribs), c.look, [true, true]); ribs = []; };
    for (const q of at) {
      let d = Math.min(q.d, q.lot ? usual + 0.5 : usual);
      for (let o = 0.3; o < d; o += 0.25) if (this.out.lift(q.x + fx * o, q.z + fz * o) >= 0) { d = o < 0.5 ? 0 : Math.min(d, o + 0.5); break; }
      if (d < 0.5 || this.taken(q.x + fx * 0.3, q.z + fz * 0.3)) { done(); continue; }
      ribs.push({ x: q.x, z: q.z, nx: fx, nz: fz, d, len: d, top: FRONT_Y, ease: 0, back: TUCK });
    }
    done();
  }

  private install() {
    const M = this.M, list = this.out.list;
    if (!list.length) return;
    const seated = beneath(M, this.out, new Fronts());
    this.out.beds.settle(M.zones.list, (x, z) => this.out.lift(x, z));
    list.forEach((p, i) => {
      const poly = [p.ring], b = bbox(p.ring), size = Math.abs(area(p.ring)), id = `front:${i}`;
      const patch: Patch = { id, polygon: poly, clear: true, trees: true, border: 0, order: 0 };
      const z: Zone = { a: { id: `patch:${id}`, kind: 'plaza', polygon: poly }, poly, b, size, s: p.s, pri: 6.5, lift: FRONT_Y, water: false, level: NaN, hard: true, sport: '', patch, front: p, index: new PolyIndex(poly, b.minZ, b.maxZ) };
      z.box = { cx: (b.minX + b.maxX) / 2, cz: (b.minZ + b.maxZ) / 2, ux: p.ux, uz: p.uz, hl: (b.maxX - b.minX) / 2, hw: (b.maxZ - b.minZ) / 2 };
      M.zones.list.push(z); M.zones.grid.addB(z, b); M.patches.push(patch);
    });
    for (const [it, y] of seated) it.y += M.ground(it.x, it.z, -1e9).y - y;
    for (const st of M.L.streets) {
      const e = st.e;
      if (e.cls !== 'walk' || !st.vis?.length || st.prof || e.kind === 'steps' || (e.kind === 'cycleway' && st.s.key === 'asphalt')) continue;
      const bb = bbox(e.line.p);
      if (!this.out.grid.box(bb.minX, bb.minZ, bb.maxX, bb.maxZ).length) continue;
      const keep = Math.min(e.hw * 0.6, 1), under = (s: number) => [-keep, 0, keep].every((o) => { const [x, z] = e.line.pt(s, o); return this.out.lift(x, z) >= 0; });
      const whole = st.vis;
      st.vis = st.vis.flatMap(([a, b]): [number, number][] => {
        const out: [number, number][] = [], n = Math.max(1, Math.ceil((b - a) / 1));
        let from = a, was = under(a), prev = a;
        for (let i = 1; i <= n; i++) {
          const s = lerp(a, b, i / n), now = under(s);
          if (now !== was) {
            let lo = prev, hi = s;
            for (let k = 0; k < 5; k++) { const m = (lo + hi) / 2; if (under(m) === was) lo = m; else hi = m; }
            if (now) { if (hi - from > 0.3) out.push([from, hi]); } else from = lo;
            was = now;
          }
          prev = s;
        }
        if (!was) out.push([from, b]);
        return out;
      });
      if (st.vis.length !== whole.length || st.vis.some((v, i) => v[0] !== whole[i][0] || v[1] !== whole[i][1])) this.out.hidden.set(st, whole);
    }
  }
}

function squared(r: Sect[]): Sect[] {
  const out: Sect[] = [r[0]];
  for (let i = 1; i < r.length; i++) {
    const a = r[i - 1], b = r[i], gap = Math.hypot(b.x - a.x, b.z - a.z), dd = b.d - a.d;
    if (Math.abs(dd) > 0.5 && Math.abs(dd) > gap * 1.5) { const deep = dd > 0 ? b : a, low = dd > 0 ? a : b; out.push({ ...low, d: deep.d, len: deep.len }); }
    out.push(b);
  }
  return out;
}

function outline(r: Sect[]): XZ[] {
  const side = (o: (s: Sect) => number) => r.map((s) => sectAt(s, o(s))).filter((p, i, all) => i === 0 || dist(p, all[i - 1]) > 0.01);
  return [...side((s) => -s.back), ...side((s) => s.len).reverse()];
}
