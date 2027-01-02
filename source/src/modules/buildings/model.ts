import { isBandTower } from '../../core/band-tower-id.ts';
import { BAND_TOWER_DOOR } from '../../core/band-tower-walk.ts';
import type { Drawn } from '../../core/portal-doors.ts';
import { share } from './hillclimb/mem-bheap-share.ts';
import { around } from './ncol4/handrails.ts';
import { openHalls, type DriveHall } from './gameplay/garage-halls.ts';
import type { Named, TenantCover, Terrace } from './named.ts';
import { arrangeCampusGarage, isCampusGarage } from './fixes/campus-center-garage.ts';
import { arrangePorchPosts } from './lead-facades/porch-posts.ts';
import { siteRamps } from './fixes/fv3-ramps.ts';
import { atGrade } from './fixes/level-doors.ts';
import { cutFloor } from './hillclimb/walkin-dh-cuts.ts';
import type { Road, Bounds, CanopySpec, Building, Business, Entrance, Facade, Polygon, Roof, XZ } from '../../core/data.ts';
import { clearEaves } from './lead-facades/eave-fit.ts';
import { trimGables } from './lead-facades/gable-trim.ts';
import { glazeGables } from './lead-facades/greenhouse-gables.ts';
import { SpatialHash, boundsOf, inPolygon, isDrivable, yawForward, yawFromDir, type Geo } from '../../core/geo.ts';
import { withDriveDoors } from './lead-facades/drives.ts';
import { makeRng } from '../../core/load.ts';
import { noteDepths } from './realism/mf-depth-shade-data.ts';
import { arrangeSite, restyleSite, siteOf, type Bound } from './sites/_registry.ts';
import { fitToGround } from './terrainfix/basefit/index.ts';
import { despike, areaCentroid, edgesOf, normalize, polyArea, segDist, type Edge } from './poly.ts';
import { fitMonoEaves } from './fixes/skillion.ts';
import { strayPosts } from './lead-facades/strayposts.ts';
import { counted } from './lead-facades/guessedsteps.ts';
import { scaleHoods } from './lead-facades/hood-scale.ts';
import { liftsForRamp, thinRamped } from './lead-facades/levelramps.ts';
import { prismEaves } from './lead-facades/prism-eaves.ts';
import { sinkUnderEaves } from './lead-facades/stoopeaves.ts';
import { unshadeRoofs } from './fixes/fv3-shaded-roofs.ts';
import { bearings, faces, planRoof, roofShape, wedges, type RoofPlan } from './roof.ts';
import { planOpenings } from './place.ts';
import { SURF, bowArc, isBrick, shade, type Surf } from './mesh.ts';
import { fullViewOf } from './fixes/toolkit-doors.ts';
import { carriesGallery } from './fixes/galleries.ts';
import { slotsOver, laneAhead, markedDrives, carveOpenings, turnGables, furnished, isBay, furnish, yieldShades, type Fit, type Gable, type Hollow, type Shade } from './place.ts';
import { inPiece, outside, union } from './carve.ts';
import { arrangeCampus, hasCampus } from './fixes/pc-campus.ts';
import { Supports, isPinned } from './supports.ts';
import { scaleHousePorticos } from './lead-facades/houseportico.ts';
import { openDeckPanels, openDecks } from './fixes/city-decks.ts';
import { arcsOf, carryCuts, drawn, nearestOn, alongBow, alongArc, onArc, type Feet, openStretch, seatOn, tangent, type Arc } from './curve.ts';
import { noteWays } from './gameplay/flanks.ts';
import { keepGround } from './fixes/fv3-downspouts.ts';
import { absent, type Columns } from './fields.ts';
import { seatShopDoors } from './lead-facades/storesteps.ts';
import { seenRoof } from './fixes/signroof.ts';
import { correctWorks } from './fixes/works-fix.ts';
import { correct } from './fixes/blocks-fix.ts';
import { addBasements } from './fixes/basement.ts';
import { shareWalls, sharesWalls } from './fixes/shared-walls.ts';
import { fitEntrances } from './terrainfix/basefit/entrances.ts';
import { countedRun, keepAboveCover } from './fixes/covered-windows.ts';
import { noteServed } from './storefronts/served-doors.ts';
import { arrangeStore, isStore, noteStore } from './storefronts/stores.ts';
import { measureGap, openGaps, type Screening } from './fixes/side-gaps.ts';
import { withWalkDoors } from './fixes/walk-doors.ts';
import { joinWalk } from './fixes/meet-walk.ts';
import { clearApproach, exitsFor, meetExit, widthFor } from './fixes/meet-exits.ts';
import { fitPorches, type PorchFit } from './fixes/porch-fit.ts';
import { chapel, isChapel } from './realism/sites-chapel.ts';
import { openRecesses } from './ncol2/recesses.ts';
import { fitBays, restyleBays } from './fixes/bays.ts';
import { MODE, archetype, cloneStyle, features, hasWindows, isGeneric, isGlassy, isHotel, makeStyle, material, num, overlay, overlaySide, parseColor, type Arch, type Style, type Zone, within, type Win } from './style.ts';

const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const NAMES = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];
export const compassOf = (nx: number, nz: number) => COMPASS[((Math.round((-yawFromDir(nx, nz) / Math.PI) * 4) % 8) + 8) % 8];
export function compass(k: string): XZ | undefined {
  const s = k.trim().toLowerCase().replace(/[\s_-]/g, ''), i = Math.max(COMPASS.indexOf(s.toUpperCase()), NAMES.indexOf(s));
  return i < 0 ? undefined : yawForward((-i * Math.PI) / 4);
}

export interface Front { center: XZ; yaw: number; width: number }

export interface Mass {
  poly: Polygon; box: Bounds; area: number;
  y0: number; y1: number; grounded: boolean;
  roofIn: Roof; facade: Partial<Facade>;
  kind: string; levels?: number;
  part: number;
  foot: number;
}

export interface Run { s0: number; s1: number;   hide: number;   own: boolean;   clear: number; street: boolean;   g0: number; g1: number;   screen?: Screening }
export interface Wall { e: Edge; ring: number; i: number; runs: Run[]; style: Style; front: boolean;   taken: [number, number][];   side?: string;   bays?: number; fit?: Fit;   arc?: Arc }

export type Leaf = NonNullable<Entrance['door']> | 'open';
export interface Door {
  src: Entrance; mass: number; wall: Wall; s: number; main: boolean; kind: Style['door']; w: number; h: number; rise: number; ground: number; depth: number; span: number;
  leaf: Leaf; color: number; ramp: boolean;
  cols?: Colonnade;
  hood?: CanopySpec; shade?: Shade;
  fullView?: number;
  seat?: number;
  room?: [number, number];
  fit?: PorchFit;
    through?: DriveHall;
    declared?: Drawn;
}
export interface Colonnade { src: Columns; kind: string; mass: number; wall: Wall;   at: number[]; y0: number; h: number; r: number; out: number; order: string; surf: Surf; pediment: boolean; door?: Door;   arc?: { o: [number, number, number]; out: number[] };   path?: Feet;   under?: boolean }

export type Ids = [number, number, number];
export interface Detail { style: Style; roof: RoofPlan; walls: Wall[];   winId: number; ids: Map<Style, Ids>; elements?: NonNullable<Roof['elements']>; hollows?: Hollow[]; gables?: Gable[]; arcs?: Arc[] }

export interface Model {
  b: Building; id: string; poly: Polygon; box: Bounds; c: XZ; area: number; base: number; height: number;
  masses: Mass[]; arch: Arch; seed: number; shops: Business[];   tenants: string[];
    named?: Named;   cover?: TenantCover[];   listed?: Set<string>;   terraces?: Terrace[];
  detail?: Detail[]; doors?: Door[]; columns?: Colonnade[];   front?: XZ;   inWay?: (x: number, z: number) => boolean;
    finish?: () => void;
    site?: Bound;
}

export const inMass = (q: Mass, x: number, z: number) => x >= q.box.minX && x <= q.box.maxX && z >= q.box.minZ && z <= q.box.maxZ && inPolygon(q.poly, x, z);
const isStreet = (r: Road) => isDrivable(r) && r.kind !== 'service';

export const isOpen = (q: Mass) => q.kind === 'porch';

export function layout(s0: number, s1: number, bay: number, margin: number, win: Win, force = 0): [number, number, number] {
  const L = s1 - s0, cont = (win.mode === MODE.ribbon || win.mode === MODE.curtain) && win.lift !== -2, fill = cont || win.mode === MODE.store || win.mode === MODE.parking;
  if (force > 0 && !cont) {
    const room = (L - Math.min(2 * margin, L * 0.1)) / force;
    if (room >= win.w && !(win.fit && force > 1 && room < bay * 0.6)) { const bw = Math.min(room, win.fit ? Math.max(bay, win.w + 0.3) : Infinity); return [force, bw, s0 + (L - bw * force) / 2]; }
  }
  let n = Math.floor((L - 2 * margin) / bay + (cont || win.fit ? 0.5 : 0.25));
  if (n < 1 && L > win.w + (win.fit ? 0.3 : 0.8) && !cont) n = 1;
  if (n < 1 && win.mode === MODE.store && L > 4) n = 1;
  if (n < 1 && cont && L > 2.5) { margin = Math.min(margin, 0.3); n = Math.max(1, Math.round((L - 2 * margin) / bay)); }
  if (n < 1) return [0, bay, s0];
  if (win.fit && n * bay > L + bay * 0.2 && n > 1 && !cont) n--;
  let bw = win.fit ? (n > 1 ? bay : Math.min(bay, L)) : fill ? (L - 2 * margin) / n : n > 1 ? Math.max(win.w + 0.4, Math.min((L - 2 * margin) / n, bay * 1.2)) : Math.min(bay, L);
  if (bw * n > L) bw = L / n;
  return [n, bw, s0 + (L - bw * n) / 2];
}

export function forced(w: Wall, r: Run, zone?: Zone) {
  if (!w.bays) return 0;
  const n = zone ? zone.bays ?? 0 : Math.max(0, w.bays);
  if (!n) return 0;
  let best: Run | undefined = countedRun(w);
  if (best) return best === r ? n : 0;
  for (const q of w.runs) if (q.hide === -Infinity && (!best || q.s1 - q.s0 > best.s1 - best.s0)) best = q;
  return best === r ? n : 0;
}

export const nameKey = (s: string) => s.toLowerCase().normalize('NFD').replace(/[^\p{L}\p{N}]/gu, '');
export const tenantKeys = (s: { name?: string; brand?: string; sign?: { text?: string } }) => [s.name, s.brand, s.sign?.text].flatMap((n) => (typeof n === 'string' && nameKey(n).length >= 3 ? [nameKey(n)] : []));
const NO_SHOP_TENANT = /^(apartments|health|office|auto|hotel|campus_dining|fitness)$/;

export const resolving = new Set<Model>();

export class City {
  readonly models = new Map<string, Model>();
  private ents = new Map<string, Entrance[]>();
  private cells = new SpatialHash<Model>();
  readonly geo: Geo;
  groundY: (x: number, z: number) => number;
  addStyle: (w: Win) => number = (w) => (w.mode ? 1 : 0);
  fronts: (id: string) => Front[] = () => [];

  constructor(buildings: Building[], businesses: Business[], geo: Geo) {
    this.geo = geo;
    this.groundY = (x, z) => geo.height(x, z);
    siteRamps(this);
    const shops = new Map<string, Business[]>();
    for (const s of businesses ?? []) if (s.buildingId && !(s.level && s.level > 0) && !/interior|upper|basement|mobile|kiosk/.test(s.storefront ?? '')) { const l = shops.get(s.buildingId); if (l) l.push(s); else shops.set(s.buildingId, [s]); }
    const tenants = new Map<string, string[]>();
    for (const s of businesses ?? []) {
      const keys = s.buildingId ? tenantKeys(s) : [];
      if (keys.length) tenants.set(s.buildingId!, [...(tenants.get(s.buildingId!) ?? []), ...keys]);
    }
    for (const b of buildings) {
      const m = this.make(b, shops.get(b.id) ?? []);
      noteStore(m);
      if (m) { m.tenants = tenants.get(b.id) ?? []; this.models.set(b.id, m); if (b.polygon?.[0]?.length) this.cells.insert(m, boundsOf(b.polygon[0])); }
    }
  }

  private make(b: Building, shops: Business[]): Model | null {
    const poly = normalize(b.polygon);
    if (!poly.length) return null;
    const c = areaCentroid(poly[0]), area = polyArea(poly);
    const base = Number.isFinite(b.baseY) ? b.baseY : this.geo.height(c[0], c[1]);
    const height = b.height > 0.5 ? b.height : Math.max(1, b.levels || 1) * 3.5;
    b = correctWorks(b);
    b = correct(b) ?? b;
    const facade: Partial<Facade> = b.facade ?? {};
    const roof: Roof = b.roof ?? { shape: 'flat' };
    const mass = (p: Polygon, lo: number, hi: number, r: Roof, f: Partial<Facade>, part = -1, kind = 'main', levels?: number): Mass => {
      let foot = base;
      for (const e of edgesOf(p[0])) for (let s = 0; s < e.len; s += 8) foot = Math.min(foot, this.geo.height(e.a[0] + e.tx * s + e.nx * 0.5, e.a[1] + e.tz * s + e.nz * 0.5));
      return { poly: p, box: boundsOf(p[0]), area: polyArea(p), y0: base + lo, y1: base + hi, grounded: lo < 0.5, roofIn: r, facade: f, foot, part, kind, levels };
    };
    const parts: Mass[] = [];
    (b.parts ?? []).forEach((p, pi) => {
      const pp = normalize(p.polygon), lo = Math.max(0, p.minHeight || 0), kind = typeof p.kind === 'string' ? p.kind.toLowerCase() : '';
      if (!pp.length || !(p.height > lo + 0.3)) return;
      const alike = !p.roof || roofShape(p.roof.shape) === roofShape(roof.shape);
      const base0: Roof = { ...(alike ? roof : { shape: p.roof!.shape }) };
      delete base0.elements;
      if (/chimney|smokestack|silo|penthouse|stair|spire|steeple|cupola|turret|bell|clock/.test(kind)) { delete base0.skirt; delete base0.deck; delete base0.eaves; }
      const cap: Roof | undefined = /chimney|smokestack|silo|penthouse|stair/.test(kind) ? { shape: 'flat' }
        : /spire|steeple/.test(kind) ? { shape: 'pyramidal', height: Math.max(3, Math.sqrt(polyArea(pp)) * 1.8) }
        : /cupola|turret|bell|clock/.test(kind) ? { shape: 'pyramidal', variant: pp[0].length > 6 ? 'conical' : undefined }
        : lo > 0.5 || (!kind && polyArea(pp) < 80) ? { shape: 'flat' } : undefined;
      const r: Roof = p.roof ? { parapet: roof.parapet, overhang: roof.overhang, ...base0, ...p.roof } : cap ?? base0;
      const pf = p.facade ? overlay(facade, p.facade) : facade;
      parts.push(mass(pp, lo, p.height, r, pf, pi, kind, num(p.levels, 1, 200)));
    });
    let masses = parts;
    if (!parts.length) masses = [mass(poly, 0, height, roof, facade)];
    else {
      const bb = boundsOf(poly[0]);
      let tot = 0, cov = 0;
      const n = 14;
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        const x = bb.minX + ((i + 0.5) / n) * (bb.maxX - bb.minX), z = bb.minZ + ((j + 0.5) / n) * (bb.maxZ - bb.minZ);
        if (!inPolygon(poly, x, z)) continue;
        tot++;
        if (parts.some((p) => inPolygon(p.poly, x, z))) cov++;
      }
      const lowest = Math.min(...parts.filter((p) => !p.grounded && !/chimney|cupola|spire|steeple|turret|tower|penthouse/.test(p.kind)).map((p) => p.y0 - base));
      if (cov / (tot || 1) < 0.5 || parts.every(isOpen)) masses = [mass(poly, 0, Math.min(height, lowest), roof, facade), ...parts];
    }
    masses = masses.filter((m, i) => !masses.some((o, j) => j < i && Math.abs(o.area - m.area) < 0.5 && Math.abs(o.y0 - m.y0) < 0.1 && Math.abs(o.y1 - m.y1) < 0.1 && Math.abs(o.box.minX - m.box.minX) < 0.1 && Math.abs(o.box.minZ - m.box.minZ) < 0.1));
    if (markedDrives(this, boundsOf(poly[0])).length) masses = masses.map((q) => { const p = despike(q.poly); return p === q.poly ? q : mass(p, q.y0 - base, q.y1 - base, q.roofIn, q.facade, q.part, q.kind, q.levels); });
    if (masses.length > 1) for (const s of slotsOver(this, poly, masses)) {
      const ring = normalize([s.ring]), storey = num(b.floorHeight, 2.4, 30) ?? height / Math.max(1, b.levels || Math.round(height / 3.6) || 1);
      if (ring.length) masses.push(mass(ring, Math.max(3.7, Math.min(storey - 0.3, 4.9)), s.top - base, { ...s.like.roofIn, elements: [] }, s.like.facade, s.like.part, 'connector'));
    }
    if (crossed(roof)) shareCross(b, masses);
    const box = boundsOf(masses.flatMap((m) => m.poly[0]).concat(poly[0]));
    const r = makeRng(7, b.id);
    return { b, id: b.id, poly, box, c, area, base, height, masses, arch: archetype(b, facade, area, height), seed: Math.floor(r() * 997), shops, tenants: [] };
  }

  near(x: number, z: number, r: number): Model[] {
    const out: Model[] = [];
    for (const b of this.geo.buildingsNear(x, z, r)) { const m = this.models.get(b.id); if (m) out.push(m); }
    return out;
  }
  private solidAt(x: number, z: number, self?: Model) {
    const l = this.cells.at(x, z);
    if (l) for (let i = 0; i < l.length; i++) {
      const m = l[i], b = m.box;
      if (m === self || x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ) continue;
      for (const q of m.masses) if (q.grounded && inMass(q, x, z) && !isOpen(q)) return true;
    }
    return false;
  }

  entrances(b: Building): Entrance[] {
    let e = this.ents.get(b.id);
    if (e) return e;
    const given = (b.entrances ?? []).filter((q) => q && q.at && Number.isFinite(q.at[0]) && Number.isFinite(q.at[1]));
    const m = this.models.get(b.id);
    if (m && isBandTower(b.id) && m.masses.length === 1) e = [{ ...given[0], at: [(m.box.minX + m.box.maxX) / 2 + BAND_TOWER_DOOR[0], (m.box.minZ + m.box.maxZ) / 2 + BAND_TOWER_DOOR[1]], yaw: 0, main: true }];
    else if (given.length) e = given.length === b.entrances.length && given.every((q) => Number.isFinite(q.yaw)) ? b.entrances : given.map((q) => (Number.isFinite(q.yaw) ? q : { ...q, yaw: this.guessYaw(b, q.at) }));
    else if (!m) {
      const p = b.polygon?.[0]?.[0] ?? [0, 0];
      e = b.name ? [{ at: [p[0], p[1]], yaw: 0, main: true }] : [];
    } else if (!b.name && (m.arch === 'canopy' || m.area < 12)) e = [];
    else e = this.generate(m);
    if (m && isBandTower(b.id) && m.masses.length === 1) { this.ents.set(b.id, e); return e; }
    if (m) e = withWalkDoors(this, m, e);
    this.ents.set(b.id, (e = thinRamped(this, m, e)));
    return e;
  }

  private guessYaw(b: Building, at: XZ) {
    let best = 0, bd = Infinity;
    for (const r of normalize(b.polygon)) for (const e of edgesOf(r)) { const d = segDist(at[0], at[1], e.a, e.b).d; if (d < bd) { bd = d; best = yawFromDir(e.nx, e.nz); } }
    return best;
  }

  private generate(m: Model): Entrance[] {
    const cands: { e: Edge; s: number; score: number }[] = [];
    const shop = m.shops[0];
    const ground = m.masses.filter((q) => q.grounded && !isOpen(q)), fr = Number.isFinite(m.b.front) ? yawForward(m.b.front!) : undefined;
    const street = this.geo.nearestRoad(m.c[0], m.c[1], 150);
    for (const q of ground.length ? ground : [{ poly: m.poly } as Mass]) for (const e of edgesOf(q.poly[0])) {
      for (const f of e.len > 30 ? [0.5, 0.3, 0.7] : [0.5]) {
        let s = e.len * f;
        if (shop && f === 0.5) { const t = (shop.at[0] - e.a[0]) * e.tx + (shop.at[1] - e.a[1]) * e.tz; if (t > 1.5 && t < e.len - 1.5) s = t; }
        const x = e.a[0] + e.tx * s, z = e.a[1] + e.tz * s;
        let score = Math.min(e.len, 30) * 0.5 + (f === 0.5 ? 3 : 0);
        if (e.len < 3 && !(m.b.curved === true || (q.part >= 0 && m.b.parts![q.part]?.curved === true))) score -= 40;
        if (fr) score += (e.nx * fr[0] + e.nz * fr[1]) * 100;
        const blocked = [1, 3, 6].some((d) => this.solidAt(x + e.nx * d, z + e.nz * d));
        if (blocked) score -= 200;
        const px = x + e.nx * 2, pz = z + e.nz * 2;
        let road = 60;
        for (const h of this.geo.roadsNear(px, pz, 60, (r) => r.kind !== 'rail' && !r.tunnel)) {
          const facing = ((h.x - x) * e.nx + (h.z - z) * e.nz) / (h.dist + 2);
          if (facing < 0.3) continue;
          const w = isDrivable(h.road) ? (h.road.kind === 'service' ? 1.6 : 1) : m.arch === 'house' || m.arch === 'storefront' ? 1.8 : 0.8;
          road = Math.min(road, h.dist * w);
        }
        score -= road;
        if (street) { const dx = street.x - x, dz = street.z - z, l = Math.hypot(dx, dz) || 1; score += ((dx * e.nx + dz * e.nz) / l) * 6; }
        if (shop) score -= Math.hypot(shop.at[0] - x, shop.at[1] - z) * 1.5;
        cands.push({ e, s, score });
      }
    }
    cands.sort((a, b) => b.score - a.score);
    const mk = (c: { e: Edge; s: number }, main: boolean): Entrance => {
      const x = c.e.a[0] + c.e.tx * c.s, z = c.e.a[1] + c.e.tz * c.s;
      let o = 0.6;
      while (o > 0.3 && this.solidAt(x + c.e.nx * o, z + c.e.nz * o)) o -= 0.35;
      return { at: [x + c.e.nx * o, z + c.e.nz * o], yaw: yawFromDir(c.e.nx, c.e.nz), main };
    };
    if (!cands.length) return [{ at: [m.c[0], m.c[1]], yaw: 0, main: true }];
    const out = [mk(cands[0], true)];
    if (m.area > 1500 && m.b.name) {
      const a = cands[0].e, back = cands.find((c) => c.e.nx * a.nx + c.e.nz * a.nz < -0.7 && c.e.len > 8 && c.score > cands[0].score - 80);
      if (back) out.push(mk(back, false));
    }
    return out;
  }

  detail(m: Model): Detail[] {
    if (m.detail && !m.finish) return m.detail;
    resolving.add(m);
    try {
      if (m.finish) { const rest = m.finish; m.finish = undefined; within(m.id, rest); }
      const d = m.detail ?? within(m.id, () => this.resolve(m, false));
      share(m, true);
      if (isBandTower(m.id) && m.masses.length === 1) m.doors = [];
      return d;
    } finally { resolving.delete(m); }
  }
  shell(m: Model): Detail[] { if (!m.detail) { resolving.add(m); try { within(m.id, () => this.resolve(m, !furnished(m.b) && !m.b.basements && !isChapel(m.b) && !isStore(m))); share(m, !m.finish); } finally { resolving.delete(m); } } return m.finish && sharesWalls(m) ? this.detail(m) : m.detail!; }

  private grade(e: Edge, q: Mass, r: Run, A?: Arc) {
    if (!q.grounded) { r.g0 = r.g1 = q.y0; return r; }
    r.g0 = Infinity; r.g1 = -Infinity;
    keepGround(q, this.groundY);
    const n = Math.max(1, Math.min(12, Math.ceil((r.s1 - r.s0) / 5)));
    for (let i = 0; i <= n; i++) {
      const s = r.s0 + ((r.s1 - r.s0) * i) / n, y = A ? this.groundY(...onArc(A, s, 0.4)) : this.groundY(e.a[0] + e.tx * s + e.nx * 0.4, e.a[1] + e.tz * s + e.nz * 0.4);
      r.g0 = Math.min(r.g0, y); r.g1 = Math.max(r.g1, y);
    }
    return r;
  }

  private resolve(m: Model, shell: boolean): Detail[] {
    if (!(m.site = siteOf(this, m))) return this.lay(m, shell);
    const kept = m.masses.map((q) => ({ ...q })), detail = this.lay(m, false);
    if (arrangeSite(this, m)) return detail;
    m.masses = kept; m.site = m.detail = m.doors = m.columns = undefined;
    return this.lay(m, shell);
  }

  private lay(m: Model, shell: boolean): Detail[] {
    const ents = this.entrances(m.b);
    const mainE = ents.find((e) => e.main) ?? ents[0];
    planOpenings(this, m, ents);
    const fronts = this.fronts(m.id), main0: Partial<Facade> = m.b.facade ?? {};
    const [fx, fz] = Number.isFinite(m.b.front) ? yawForward(m.b.front!) : mainE ? yawForward(mainE.yaw) : [0, 1];
    m.front = [fx, fz];
    const R = Math.hypot(m.box.maxX - m.box.minX, m.box.maxZ - m.box.minZ) / 2;
    const cx = (m.box.minX + m.box.maxX) / 2, cz = (m.box.minZ + m.box.maxZ) / 2;
    const others = this.near(cx, cz, R + 12).filter((o) => o !== m && o.arch !== 'canopy');
    const shops = m.shops.some((s) => !NO_SHOP_TENANT.test(s.category ?? '') && (s.storefront !== 'whole_building' || fronts.length > 0 || !s.category));
    const stack = Math.max(m.height, ...m.masses.map((q) => q.y1 - m.base)), stacked = !!m.b.levels && m.height / m.b.levels < 2.2 && stack / m.b.levels >= 2.4;
    const perLevel = num(m.b.floorHeight, 2.4, 30) ?? (stacked ? stack : m.height) / Math.max(1, m.b.levels || Math.round(m.height / 3.6) || 1);

    const alike = (q: Mass) => q.grounded && !isOpen(q) && q.facade.material === main0.material;
    const head = m.masses.filter(alike).sort((a, b) => b.area * (b.y1 - b.y0) - a.area * (a.y1 - a.y0))[0];
    let lead: Style | undefined;
    const order = m.masses.map((q, qi) => qi).sort((a, b) => +(m.masses[b] === head) - +(m.masses[a] === head));
    const detail: Detail[] = [];
    const solid = (o: Partial<Facade> | undefined, f: Partial<Facade>, roof: Roof, area: number, H: number): Arch => {
      const glazed = isGlassy(f.material) || /curtain|glaz|poly/.test(`${f.material} ${f.windowStyle}`);
      if (/translucent|kalwall/.test(o?.material ?? '') || !o?.material || glazed) return 'greenhouse';
      return archetype({ ...m.b, kind: 'research', name: (m.b.name ?? 'Headhouse').replace(/greenhouses?/gi, '').trim() || 'Headhouse', roof }, f, Math.max(area, 500), H);
    };
    const archOf = (f: Partial<Facade>, o: Partial<Facade> | undefined, q: Mass): Arch => m.arch === 'greenhouse' ? solid(o, f, q.roofIn, q.area, q.y1 - q.y0)
      : f.material !== main0.material && (isGlassy(f.material) || /curtain/.test(f.windowStyle ?? '')) && !['tower', 'canopy', 'parking'].includes(m.arch) ? 'modern' : m.arch;
    const principal: { key: string; w: Wall; score: number }[] = [];
    for (const qi of order) {
      const q = m.masses[qi], H = q.y1 - q.y0, src = q.part >= 0 ? m.b.parts![q.part].facade : undefined;
      const whole = !stacked && (m.masses.length === 1 || Math.abs(H - m.height) < 0.5);
      const levels = q.levels ?? (whole ? m.b.levels : Math.max(1, Math.round(H / perLevel)));
      const ownRoof = q.part >= 0 ? m.b.parts![q.part].roof?.material : undefined;
      const roofFor = (arch: Arch): Roof => (m.arch === 'greenhouse' && arch !== 'greenhouse' && (!ownRoof || roofShape(q.roofIn.shape) === 'flat' || ownRoof === m.b.roof?.material) && /glass|glaz/.test(q.roofIn.material ?? '') ? { ...q.roofIn, material: undefined, color: undefined } : q.roofIn);
      const mkStyle = (f: Partial<Facade>, arch: Arch, side = false) => seenRoof(makeStyle({ b: m.b, f, roof: roofFor(arch), area: m.area, height: H, levels, fixedLevels: q.levels !== undefined, derived: q.levels === undefined && !whole, grounded: q.grounded, shops, rng: makeRng(11, m.id), seed: m.seed + qi * 3.7, arch, lead: alike(q) && q !== head ? lead : undefined, side }), m, q);
      const own = q.facade.material !== main0.material;
      const arch: Arch = isOpen(q) ? 'canopy' : archOf(q.facade, src, q);
      const style = mkStyle(q.facade, isOpen(q) ? m.arch : arch);
      if (isOpen(q)) { style.arch = 'canopy'; style.win = { ...style.win, mode: 0 }; }
      if (q === head) lead = style;
      if (m.masses.some((o) => o.area < 150 && o.y1 > q.y1 + 3) || m.masses.some((o) => /spire|steeple/.test(o.kind))) { style.feat.delete('steeple'); style.feat.add('has_tower'); }
      if (m.masses.some((o) => o.kind === 'cupola')) style.feat.delete('cupola');
      if (m.masses.some((o) => o.kind === 'chimney')) style.feat.delete('chimney');
      const shut = (s: Style) => { s.win = { ...s.win, mode: 0 }; s.pattern = 'none'; s.ground = undefined; s.top = undefined; s.floors = Math.max(1, Math.round(q.levels ?? H / s.floorH)); s.floorH = H / s.floors; };
      const ownWin = hasWindows(src);
      const plant = q.kind === 'penthouse' || (!q.kind && !q.grounded && q.area < 400 && H < 6.5 && m.masses.some((o) => o !== q && o.area > q.area * 2 && Math.abs(o.y1 - q.y0) < 1.5) && !ownWin && !(own && /glass/.test(q.facade.material ?? '')));
      const blankPart = /^(chimney|smokestack|silo|spire)$/.test(q.kind);
      if (blankPart || q.kind === 'cupola') { if (!ownWin) shut(style); style.cornice = 0; style.bands = false; if (!Number.isFinite(q.roofIn.parapet) || !m.b.parts![q.part].roof) style.parapet = 0; style.feat = features(src?.features); if (blankPart) style.overhang = q.kind === 'spire' ? style.overhang : 0; }
      if (plant) {
        if (!ownWin) shut(style);
        if (!style.feat.has('cornice') || !src?.features) style.cornice = 0;
        if (!Number.isFinite(m.b.parts![q.part]?.roof?.parapet)) style.parapet = 0.3;
        if (!src?.material && (style.arch === 'modern' || style.arch === 'midcentury')) style.wall = { s: SURF.louver, c: 0x9a9ea0 };
      }
      if (q.kind === 'chimney' && !src?.material && !isBrick(style.wall.s) && style.wall.s !== SURF.stone) style.wall = { s: SURF.brick, c: 0x7a4436 };
      const ids = new Map<Style, Ids>();
      const reg = (s: Style) => {
        if (isChapel(m.b)) chapel.style?.(s, { model: m, mass: q });
        if (q.grounded) for (const w of [s.win, s.ground?.win, s.top?.win]) if (w) w.base = m.base;
        restyleBays(m, s);
        noteDepths(m, s);
        ids.set(s, [this.addStyle(s.win), s.ground ? this.addStyle(s.ground.win) : 0, s.top ? this.addStyle(s.top.win) : 0]);
      };
      reg(style);
      if (m.site) restyleSite(this, m, qi, ids, style);
      const sideIn = (!plant && !blankPart && !isOpen(q) ? src?.sides ?? (!own ? main0.sides : undefined) : undefined) ?? {};
      const sides: { k: string; d: XZ; o: Partial<Facade>; st?: Style; twin?: string }[] = [];
      if (typeof sideIn === 'object') for (const [k, s] of Object.entries(sideIn)) { const d = compass(k); if (d && s && typeof s === 'object') sides.push({ k, d, o: s }); }

      const blockers: { q: Mass; own: boolean; first: boolean }[] = [];
      m.masses.forEach((o, j) => { if (j !== qi && !isOpen(o)) blockers.push({ q: o, own: true, first: j < qi }); });
      for (const o of others) for (const p of o.masses) if (p.grounded && !isOpen(p) && p.box.maxX > q.box.minX - 12 && p.box.minX < q.box.maxX + 12 && p.box.maxZ > q.box.minZ - 12 && p.box.minZ < q.box.maxZ + 12) blockers.push({ q: p, own: false, first: false });

      let touching = false;
      const walls: Wall[] = [];
      q.poly.forEach((ring, ri) => edgesOf(ring).forEach((e, i) => {
        const runs = this.runs(e, q, blockers, shell);
        if (runs.some((r) => r.hide > q.y0 + 0.5)) touching = true;
        let st = style, side: string | undefined;
        if (sides.length && ri === 0) {
          let sd: (typeof sides)[number] | undefined, bd = 0.72;
          for (const s of sides) { const k = s.d[0] * e.nx + s.d[1] * e.nz; if (k > bd) { bd = k; sd = s; } }
          if (sd) {
            if (!sd.st) {
              const key = (sd.twin = sides.length > 1 ? JSON.stringify(sd.o) : ''), same = key ? sides.find((o) => o.st && o.twin === key) : undefined;
              const sf = same ? sd.o : overlaySide(q.facade, sd.o);
              sd.st = same ? cloneStyle(same.st!) : mkStyle(sf, archOf(sf, m.arch === 'greenhouse' && !sd.o.material ? src : sd.o, q), !!(sd.o.windowStyle || sd.o.ground?.windowStyle));
              if (sd.st.feat.has('has_tower') || style.feat.has('has_tower')) sd.st.feat.delete('steeple');
              sd.st.roof = style.roof; sd.st.parapet = style.parapet;
              reg(sd.st);
            }
            st = sd.st; side = sd.k;
            if (m.site) restyleSite(this, m, qi, ids, st, side, sides);
          }
        }
        const taken: [number, number][] = [];
        if (q.grounded) for (const f of fronts) {
          const [nx, nz] = yawForward(f.yaw), dx = f.center[0] - e.a[0], dz = f.center[1] - e.a[1];
          if (nx * e.nx + nz * e.nz < 0.9 || Math.abs(dx * e.nx + dz * e.nz) > 1) continue;
          const mid = dx * e.tx + dz * e.tz, a = Math.max(0, mid - f.width / 2), b = Math.min(e.len, mid + f.width / 2);
          if (b - a > 0.5) taken.push([a, b]);
        }
        const facing = e.nx * fx + e.nz * fz;
        for (const r of runs) {
          if (ri || r.hide > q.y0 + 1 || r.s1 - r.s0 < 3) continue;
          const s = (r.s0 + r.s1) / 2, x = e.a[0] + e.tx * s, z = e.a[1] + e.tz * s;
          const px = x + e.nx * 3, pz = z + e.nz * 3, one = this.geo.nearestRoad(px, pz, 22, isStreet);
          if (one) r.street = (one.x - x) * e.nx + (one.z - z) * e.nz > 0 || this.geo.roadsNear(px, pz, 22, isStreet).some((h) => (h.x - x) * e.nx + (h.z - z) * e.nz > 0);
          if (!r.street && m.shops.some((sh) => { const d = segDist(sh.at[0], sh.at[1], e.a, e.b); return d.d < 4 && d.t * e.len > r.s0 && d.t * e.len < r.s1; })) r.street = true;
        }
        const w: Wall = { e, ring: ri, i, runs, style: st, front: ri === 0 && facing > 0.7, taken, side };
        if ((st.bays ?? st.ground?.bays ?? st.top?.bays) && ri === 0 && (side || w.front)) {
          const key = side ?? (src?.bays ? `part${q.part}` : 'front');
          const len = Math.max(0, ...runs.filter((r) => r.hide === -Infinity).map((r) => r.s1 - r.s0));
          principal.push({ key, w, score: len });
        }
        walls.push(w);
      }));
      const curved = arch !== 'canopy' && ((q.part >= 0 ? m.b.parts![q.part].curved ?? m.b.curved : m.b.curved) === true);
      const arcs = curved ? arcsOf(q, walls, (x, z, nx, nz) => { const one = this.geo.nearestRoad(x, z, 22, isStreet); return !!one && (one.x - x) * nx + (one.z - z) * nz > -3; }) : [];
      for (const A of arcs) {
        const w = A.wall, st = w.style;
        if (!shell) for (const r of w.runs) this.grade(w.e, q, r, A);
        if ((st.bays ?? st.ground?.bays ?? st.top?.bays) && !w.ring && (w.side || w.front)) principal.push({ key: w.side ?? (src?.bays ? `part${q.part}` : 'front'), w, score: Math.max(0, ...w.runs.filter((r) => r.hide === -Infinity).map((r) => r.s1 - r.s0)) });
      }
      const keepOver = Number.isFinite(q.roofIn.overhang);
      const hiddenRuns = touching && keepOver ? walls.flatMap((w) => w.runs.filter((r) => r.hide > q.y0 + 0.5).map((r) => ({ e: w.e, r }))) : [];
      const leans = q.roofIn.ridge !== undefined, roof = planRoof(q.poly, q.roofIn, q.y1, (touching && !keepOver && !leans) || (q.area < 15 && !keepOver) ? 0 : style.overhang, style.pitch,
        (e) => walls.some((w) => !w.ring && w.e.a === e.a && w.runs.reduce((t, r) => t + (r.hide > q.y1 - 0.5 ? r.s1 - r.s0 : 0), 0) > e.len * 0.5));
      const ev = q.roofIn.eaves, evd = ev && typeof ev === 'object' && ev.depth !== 0 && roof.shape === 'flat' && !roof.skirt && style.arch !== 'canopy' ? num(ev.depth, 0.1, 6) ?? num(q.roofIn.overhang, 0.1, 6) ?? 0.8 : 0;
      if (evd) {
        if (!Number.isFinite(q.roofIn.parapet)) { style.parapet = 0; for (const s of ids.keys()) s.parapet = 0; }
        const th = Math.min(H / 2, num(ev!.thickness, 0.05, 3) ?? 0.3), y1 = q.y1 + style.parapet, y0 = y1 - th, only = bearings(ev!.sides);
        const strips = q.poly.flatMap((ring, ri) => {
          const ws = walls.filter((w) => w.ring === ri);
          return wedges(ws.map((w) => w.e), evd, ws.map((w) => {
            if (only.length && (ri || !faces(w.e, only))) return [];
            const free = union(w.runs.filter((r) => r.hide < y0 && !(blockers.length && blockers.some((k) => k.q.y0 < y1 && k.q.y1 > y0 && [0.2, 0.5, 0.8].some((t) => { const s = r.s0 + (r.s1 - r.s0) * t; return inMass(k.q, w.e.a[0] + w.e.tx * s + w.e.nx * evd * 0.5, w.e.a[1] + w.e.tz * s + w.e.nz * evd * 0.5); })))).map((r): [number, number] => [r.s0, r.s1]));
            return free;
          }));
        });
        const side = material(ev!.material, ev!.color, style.trim.s === SURF.glass ? style.wall : style.trim);
        if (strips.length) roof.slab = { strips, depth: evd, y0, y1, side, under: { s: SURF.plain, c: parseColor(ev!.undersideColor) ?? shade(side.c, 0.85) } };
      }
      if (roof.shape !== 'skillion' && (hiddenRuns.length || (roof.lopsided && touching))) {
        if (!hiddenRuns.length) hiddenRuns.push(...walls.flatMap((w) => w.runs.filter((r) => r.hide > q.y0 + 0.5).map((r) => ({ e: w.e, r }))));
        const trim = (R: RoofPlan): RoofPlan => {
          R.eaves = R.eaves.filter(({ q: s }) => {
            const x = (s[0][0] + s[1][0]) / 2, z = (s[0][2] + s[1][2]) / 2;
            return !hiddenRuns.some(({ e, r }) => { const { d, t } = segDist(x, z, e.a, e.b); return d < 1 && t * e.len > r.s0 - 0.5 && t * e.len < r.s1 + 0.5; });
          });
          const more = R.withGable;
          if (more) R.withGable = (d, keep) => { const o = more(d, keep); return o && trim(o); };
          return R;
        };
        trim(roof);
      }

      detail[qi] = { style, roof, walls, winId: ids.get(style)![0], ids };
      if (arcs.length) detail[qi].arcs = arcs;
    }
    principal.sort((a, b) => b.score - a.score);
    unshadeRoofs(m, detail);
    const seen = new Set<string>();
    for (const p of principal) if (!seen.has(p.key) && p.score > 0) { seen.add(p.key); p.w.bays = p.w.style.bays ?? -1; }
    keepAboveCover(m, detail, principal);
    openGaps(m, detail);
    placeElements(m, detail);
    m.detail = detail;
    if (m.b.parkingDecks) openDecks(this, m, detail);
    if (m.b.gables) turnGables(m);
    clearEaves(m, detail);
    carveOpenings(this, m, ents);
    if (isCampusGarage(m.b)) arrangeCampusGarage(this, m);
    const arcs = detail.flatMap((d) => d.arcs ?? []);
    for (const A of arcs) carryCuts(A);
    const rest = () => {
      m.doors = withDriveDoors(this, m, (m.doors = this.doors(m, ents, mainE)), (l, main) => this.doors(m, l, main));
      around(this, m);
      const supports = new Supports(this, m);
      supports.markWays();
      m.columns = this.colonnades(m, supports);
      furnish(this, m);
      if (m.b.parkingDecks) openDeckPanels(this, m);
      noteWays(this, m);
      prismEaves(m, detail, others);
      fitMonoEaves(m, detail, others, (q) => planRoof(q.poly, q.roofIn, q.y1, 0));
      for (const A of arcs) carryCuts(A);
      glazeGables(this, m);
      trimGables(m);
      if (m.b.columns && !absent(m.b, 'columns')) supports.pin();
      supports.clearPosts();
      if (m.b.canopies?.length) yieldShades(m);
      scaleHousePorticos(m);
      sinkUnderEaves(m);
      shareWalls(m);
      arrangePorchPosts(m);
      arrangeStore(this, m);
      if (m.b.basements) addBasements(this, m);
      if (!hasCampus(m) && !isCampusGarage(m.b)) fitEntrances(this, m);
      fitBays(this, m);
      scaleHoods(m);
      fitPorches(m);
      fitToGround(this, m);
      if (hasCampus(m)) arrangeCampus(this, m);
      if (isChapel(m.b)) chapel.arrange?.(this, m, (d, s) => { const ids: Ids = [this.addStyle(s.win), s.ground ? this.addStyle(s.ground.win) : 0, s.top ? this.addStyle(s.top.win) : 0]; d.ids.set(s, ids); if (s === d.style) d.winId = ids[0]; return ids; });
      openHalls(this, m);
      openRecesses(this, m);
    };
    if (!shell) rest();
    else {
      m.doors = []; m.columns = [];
      m.finish = () => { m.masses.forEach((q, i) => { for (const w of detail[i].walls) for (const r of w.runs) this.grade(w.e, q, r); for (const A of detail[i].arcs ?? []) for (const r of A.wall.runs) this.grade(A.wall.e, q, r, A); }); rest(); };
    }
    return detail;
  }

  private runs(e: Edge, q: Mass, blockers: { q: Mass; own: boolean; first: boolean }[], bare: boolean): Run[] {
    const x0 = Math.min(e.a[0], e.b[0]) - 1, x1 = Math.max(e.a[0], e.b[0]) + 1, z0 = Math.min(e.a[1], e.b[1]) - 1, z1 = Math.max(e.a[1], e.b[1]) + 1;
    const rel = blockers.filter((k) => k.q.box.maxX > x0 && k.q.box.minX < x1 && k.q.box.maxZ > z0 && k.q.box.minZ < z1 && k.q.y0 <= q.y0 + 0.6 && k.q.y1 > q.y0 + 0.5);
    const clearAt = (r: Run) => {
      const s = (r.s0 + r.s1) / 2;
      for (const d of [1.5, 3, 5, 8]) {
        const x = e.a[0] + e.tx * s + e.nx * d, z = e.a[1] + e.tz * s + e.nz * d;
        if (blockers.some((k) => k.q.y0 < q.y0 + 3 && k.q.y1 > q.y0 + 1.5 && (k.q.area >= 3 || !k.own) && inMass(k.q, x, z))) { r.clear = d === 1.5 ? 0.5 : d * 0.6; if (r.clear < 2.5) measureGap(e, q, r, blockers); break; }
      }
      return r;
    };
    const grade = (r: Run) => (bare ? r : this.grade(e, q, r));
    if (!rel.length) { const r = grade({ s0: 0, s1: e.len, hide: -Infinity, own: false, clear: 20, street: false, g0: 0, g1: 0 }); return [blockers.length ? clearAt(r) : r]; }
    const cuts = [0, e.len];
    for (const k of rel) for (const r of k.q.poly) {
      const a = r[r.length - 1];
      let sa = (a[0] - e.a[0]) * e.tx + (a[1] - e.a[1]) * e.tz, oa = (a[0] - e.a[0]) * e.nx + (a[1] - e.a[1]) * e.nz;
      for (const p of r) {
        const dx = p[0] - e.a[0], dz = p[1] - e.a[1], s = dx * e.tx + dz * e.tz, o = dx * e.nx + dz * e.nz;
        if (s > 0.3 && s < e.len - 0.3 && Math.abs(o) < 1.5) cuts.push(s);
        if (k.own && ((oa < 0.4) !== (o < 0.4) || ((oa < 0) !== (o < 0)))) {
          const at = (oa < 0) !== (o < 0) ? 0 : 0.4, c = sa + ((s - sa) * (at - oa)) / (o - oa);
          if (c > 0.3 && c < e.len - 0.3 && !(Math.abs(oa) < 1.5 && Math.abs(c - sa) < 0.3) && !(Math.abs(o) < 1.5 && Math.abs(c - s) < 0.3)) cuts.push(c);
        }
        sa = s; oa = o;
      }
    }
    const n = Math.min(40, Math.ceil(e.len / 4));
    for (let i = 1; i < n; i++) cuts.push((e.len * i) / n);
    cuts.sort((a, b) => a - b);
    const out: Run[] = [];
    for (let i = 0; i < cuts.length - 1; i++) {
      const s0 = cuts[i], s1 = cuts[i + 1];
      if (s1 - s0 < 1e-3) continue;
      const s = (s0 + s1) / 2, x = e.a[0] + e.tx * s + e.nx * 0.4, z = e.a[1] + e.tz * s + e.nz * 0.4;
      let hide = -Infinity, own = false;
      for (const k of rel) if (inMass(k.q, x, z)) {
        const h = k.q.y1;
        if (k.own && Math.abs(h - q.y1) < 0.05 && !k.first) {
          const xi = x - e.nx * 0.8, zi = z - e.nz * 0.8;
          if (inPolygon(k.q.poly, xi, zi) && !inPolygon(k.q.poly, x + e.nx * 0.1, z + e.nz * 0.1)) continue;
        }
        if (h > hide) { hide = h; own = k.own; }
      }
      const last = out[out.length - 1];
      if (last && last.hide === hide) last.s1 = s1; else out.push({ s0, s1, hide, own, clear: 20, street: false, g0: 0, g1: 0 });
    }
    for (let i = 0; i < out.length && out.length > 1; i++) if (out[i].s1 - out[i].s0 < 0.6) {
      if (i > 0) out[i - 1].s1 = out[i].s1; else out[1].s0 = out[0].s0;
      out.splice(i--, 1);
      if (i >= 0 && i + 1 < out.length && out[i].hide === out[i + 1].hide) { out[i].s1 = out[i + 1].s1; out.splice(i + 1, 1); }
    }
    for (const r of out) { grade(r); if (r.hide > q.y0) r.clear = 0; else clearAt(r); }
    return out;
  }

  private doors(m: Model, ents: Entrance[], mainE: Entrance | undefined): Door[] {
    const out: Door[] = [];
    if (m.arch === 'canopy') return out;
    const drives = ents.length ? markedDrives(this, m.box) : [], exits = ents.length && !hasCampus(m) && !isStore(m) ? exitsFor(this, m, ents) : undefined;
    for (const src of [mainE, ...ents.filter((e) => e !== mainE)].filter((e): e is Entrance => !!e).slice(0, 32)) {
      const [fx, fz] = yawForward(src.yaw);
      if ((isBay(src) || /arch/.test(src.treatment ?? '')) && m.detail!.some((d) => d.hollows?.some((h) => h.pieces.some((k) => inPiece(k, src.at[0] - fx, src.at[1] - fz))))) continue;
      let best: { mi: number; w: Wall; s: number; r: Run } | null = null, bs = Infinity;
      m.masses.forEach((q, mi) => {
        if (!q.grounded || q.y1 - q.y0 < 2.2 || isOpen(q) || /chimney|smokestack|silo|spire/.test(q.kind)) return;
        for (const w of drawn(m.detail![mi])) {
          if (w.arc) {
            const { d, s: at0 } = nearestOn(w.arc, src.at);
            if (d > 25) continue;
            const e = tangent(w.arc, at0), facing = e.nx * fx + e.nz * fz, open = w.fit?.portals.length ? union(w.fit.portals.map((p) => [p.s0, p.s1])) : undefined;
            for (const run of w.runs) for (const r of open ? outside(run.s0, run.s1, open).map(([s0, s1]) => ({ ...run, s0, s1 })).filter((k) => k.s1 - k.s0 > 1.2) : [run]) {
              if (r.hide > q.y0 + 1) continue;
              const s = Math.min(r.s1, Math.max(r.s0, at0)), p = onArc(w.arc, s);
              const score = Math.hypot(src.at[0] - p[0], src.at[1] - p[1]) + (1 - facing) * 3 + (facing < 0.5 ? 3 : 0) + (r.s1 - r.s0 < 1.3 ? 15 : 0);
              if (score < bs) { bs = score; best = { mi, w, s, r }; }
            }
            continue;
          }
          const A = w.e.a, B = w.e.b, sx = src.at[0], sz = src.at[1], lim = Math.min(25, bs);
          if (sx < Math.min(A[0], B[0]) - lim || sx > Math.max(A[0], B[0]) + lim || sz < Math.min(A[1], B[1]) - lim || sz > Math.max(A[1], B[1]) + lim) continue;
          const { d, t } = segDist(sx, sz, A, B);
          if (d > 25) continue;
          const facing = w.e.nx * fx + w.e.nz * fz;
          const open = w.fit?.portals.length ? union(w.fit.portals.map((p) => [p.s0, p.s1])) : undefined;
          for (const run of w.runs) for (const r of open ? outside(run.s0, run.s1, open).map(([s0, s1]) => ({ ...run, s0: s0 + (s0 > run.s0 ? 0.3 : 0), s1: s1 - (s1 < run.s1 ? 0.3 : 0) })).filter((k) => k.s1 - k.s0 > 1.2) : [run]) {
            if (r.hide > q.y0 + 1) continue;
            const s = Math.min(r.s1, Math.max(r.s0, t * w.e.len));
            const off = w.runs.length > 1 || open ? Math.hypot(src.at[0] - w.e.a[0] - w.e.tx * s, src.at[1] - w.e.a[1] - w.e.tz * s) : d;
            const score = off + (1 - facing) * 3 + (facing < 0.5 ? 3 : 0) + (r.s1 - r.s0 < 1.3 ? 15 : r.s1 - r.s0 < Math.min(src.width ?? 0, 3) ? 2 : 0);
            if (score < bs) { bs = score; best = { mi, w, s, r }; }
          }
        }
      });
      if (!best || bs > 25) continue;
      const { mi, w, r } = best as { mi: number; w: Wall; s: number; r: Run };
      const q = m.masses[mi], st = w.style, main = src === mainE, L = r.s1 - r.s0;
      const tag = (src.kind ?? '').toLowerCase(), treat = (src.treatment ?? '').toLowerCase();
      const small = st.arch === 'house' || st.arch === 'shed' || st.arch === 'apartment';
      const trad = st.arch === 'georgian' || st.arch === 'classical' || st.arch === 'gothic';
      let kind = st.door;
      if (w.ring > 0 && kind !== 'store') kind = 'flush';
      else if (!main) { if (kind !== 'store') kind = st.arch === 'house' ? 'stoop' : 'flush'; }
      const shopHere = st.ground?.win.mode === 6;
      let known = true;
      if (src.door === 'overhead' || (!src.door && (/garage|loading|vehicle|dock/.test(tag) || /garage|overhead/.test(treat))) || (!tag && !treat && !src.door && !src.steps && st.arch === 'utility' && !st.exact && !main && out.length === 1 && L > 8)) kind = 'garage';
      else if (/gate/.test(tag)) kind = st.arch === 'parking' || st.arch === 'arena' ? 'garage' : 'flush';
      else if (/portico/.test(tag)) kind = 'portico';
      else if (/service|emergency|exit/.test(tag) && !treat) kind = 'flush';
      else {
        if (kind === 'store' && !shopHere && !isGeneric(m.b)) kind = main ? 'canopy' : 'flush';
        if (kind === 'garage' && src.door) kind = 'flush';
        if (/storefront/.test(tag) || (shopHere && (kind === 'canopy' || kind === 'awning') && st.arch !== 'tower')) kind = 'store';
        const shopDoor = shopHere && (kind === 'store' || kind === 'flush');
        switch (treat) {
          case 'portico': kind = 'portico'; break;
          case 'porch': kind = trad ? 'portico' : 'porch'; break;
          case 'canopy': kind = 'canopy'; break;
          case 'awning': kind = 'awning'; break;
          case 'arch': case 'archway': case 'arched': kind = 'arch'; break;
          case 'vestibule': case 'revolving': kind = 'vestibule'; break;
          case 'stoop': kind = 'stoop'; break;
          case 'flush': kind = 'flush'; break;
          case 'recess': case 'recessed': kind = shopDoor ? 'store' : 'recess'; break;
          default: known = /service|emergency|exit|storefront/.test(tag);
        }
      }

      const H = q.y1 - q.y0, big = m.area > 1200, wGiven = num(src.width, 0.8, 20);
      let dw = wGiven ?? (kind === 'garage' ? (st.arch === 'parking' ? 6.5 : st.arch === 'shed' ? 2.8 : 3.6) : small || !main ? (small || kind === 'flush' ? 1.1 : 1.9) : kind === 'store' ? 1.9 : big ? (kind === 'canopy' ? 3.8 : 2.6) : 2.1);
      if (!wGiven && kind === 'flush' && !small && main) dw = Math.max(dw, 1.9);
      const edge = L < 3 ? 0.1 : 0.25;
      dw = Math.min(dw, L - 2 * edge);
      if (dw < 0.8) continue;
      const half = dw / 2 + edge, way = exits?.get(src);
      let s = Math.min(r.s1 - half, Math.max(r.s0 + half, (best as { s: number }).s));
      const was = s;
      if (way) {
        const met = meetExit(way, w, r, s, dw, half, kind, out, ents, src), wide = widthFor(way, dw);
        if (met !== s && wide > dw && meetExit(way, w, r, s, wide, wide / 2 + edge, kind, out, ents, src) === met) dw = wide;
        if (met !== s) clearApproach(m.id, w, met, dw);
        s = met;
      }
      if (out.some((o) => (o.wall === w || (w.arc && o.wall.arc === w.arc)) && Math.abs(o.s - s) < (o.w + dw) / 2 + 0.4)) continue;
      if (w.taken.some(([a, b]) => s > a - dw / 2 - 0.5 && s < b + dw / 2 + 0.5)) {
        const e = w.arc ? tangent(w.arc, s) : w.e;
        noteServed(m.detail!, { src, at: [e.a[0] + e.tx * s, e.a[1] + e.tz * s], yaw: yawFromDir(e.nx, e.nz), main, mass: mi });
        continue;
      }
      const e = w.arc ? tangent(w.arc, s) : w.e, gx = e.a[0] + e.tx * s + e.nx * 2, gz = e.a[1] + e.tz * s + e.nz * 2;
      const sunk = cutFloor(this.geo, m.id, src, gx - e.nx * 2, gz - e.nz * 2, e.nx, e.nz);
      const ground = sunk ?? this.groundY(gx, gz);
      const given = typeof src.steps === 'number' && src.steps >= 0;
      let steps = given ? Math.min(src.steps!, 16) : kind === 'garage' || kind === 'store' || (kind === 'flush' && !small) ? 0 : st.steps;
      if (!given) {
        if (kind === 'porch' && !steps) steps = 3;
        if (kind === 'stoop' && !steps) steps = 2;
        if (H < 3.2) steps = Math.min(steps, 1);
      }
      const hood = src.canopy && typeof src.canopy === 'object' ? src.canopy : main && isHotel(m.b) && kind === 'canopy' && !m.b.canopies && !absent(m.b, 'columns') ? { depth: 6, width: Math.max(7, dw + 4), posts: 2, fascia: 0.7 } : undefined;
      if (src.canopy && hood && kind !== 'garage' && kind !== 'recess' && kind !== 'store' && kind !== 'arch' && kind !== 'vestibule') kind = src.canopy.kind === 'awning' || (kind === 'awning' && src.canopy.kind !== 'canopy') ? 'awning' : 'canopy';
      const lane = drives.length ? laneAhead(drives, e, s) : Infinity, solid = this.clearAhead(e, s), clear = Math.min(solid, this.roadClear(e, s));
      const drop = Math.max(0, m.base - ground);
      const room = Math.min(known && treat ? Math.max(clear, Math.min(solid, 4.5)) : clear, Math.max(lane, 1.5));
      let rise = drop + Math.max(0, Math.min(steps * 0.16, Math.max(0, room - 1.5) / 0.32 * 0.16) - counted(m, src, given, drop));
      if (rise > 2.5 && !given) rise = Math.max(0, m.base - ground);
      if (!given && clear < 2.5 && drop < 0.3) rise = Math.min(rise, 0.16);
      if (!given && !steps && clear < 3 && drop < 0.5) rise = 0;
      if (kind === 'garage') rise = 0;
      if (atGrade(m.id, main, src) || sunk !== undefined) rise = 0;
      const ramp = src.ramp === true && sunk === undefined;
      if (ramp && rise < 0.1 && !src.steps && kind !== 'garage' && liftsForRamp(m, src)) rise = 0.32;
      const floorTop = st.ground?.win.floorH ?? st.floorH, hGiven = num(src.height, 1.8, 12);
      let dh = hGiven ?? (kind === 'garage' ? Math.min(st.arch === 'parking' ? 2.8 : 2.4 + (st.arch === 'utility' ? 1.2 : 0), H - 0.4) : small ? 2.15 : kind === 'store' ? 2.4 : 2.7);
      if (rise > 0 && q.y1 - (ground + rise) - (hGiven ? 0.15 : 0.25) < 1.7 && q.y1 - ground > 2.1) rise = Math.max(0, Math.floor((q.y1 - ground - 2.1) / 0.16) * 0.16);
      const y = ground + rise;
      dh = hGiven ? Math.min(dh, q.y1 - y - 0.15) : Math.min(dh, q.y1 - y - 0.25, Math.max(2.1, floorTop - 0.5));
      if (kind === 'arch') {
        if (hGiven) dh = Math.max(1.8, dh - dw / 2);
        if (q.y1 - (y + dh) < dw / 2 + 0.6) dh = Math.max(Math.min(dh, 1.9), q.y1 - y - dw / 2 - 0.6);
      }
      if (kind === 'portico' && treat && dh > 2.3 && q.y1 - y - dh < 0.3) dh = Math.max(2, q.y1 - y - 0.3);
      if (dh < 1.7) continue;
      const head = q.y1 - (y + dh);
      if (kind === 'arch' && head < dw / 2) kind = 'flush';
      if ((kind === 'surround' && head < 1.6) || (kind === 'portico' && head < (treat ? 0.25 : 1.5))) kind = head > 0.8 && kind === 'portico' ? 'canopy' : 'flush';
      let depth = kind === 'porch' ? 2.4 : kind === 'portico' ? 2.6 : kind === 'canopy' ? (small ? 1.2 : 2.4) : kind === 'vestibule' ? 1.8 : kind === 'recess' ? 0.6 : 1.3;
      if (w.arc && (kind === 'recess' || ((kind === 'surround' || kind === 'arch') && w.arc.R < 10))) kind = 'flush';
      let span = kind === 'porch' ? Math.min(L - 0.6, L < 14 && small ? L - 0.6 : Math.max(7, dw + 3)) : kind === 'portico' ? Math.min(L - 1, Math.max(dw + 4, Math.min(14, L * 0.3))) : dw + 1.2;
      if (kind === 'portico') span = Math.min(span, 2 * Math.min(s - r.s0, r.s1 - s));
      if (kind === 'vestibule' && Math.min(treat ? solid : room, lane) < 2) kind = 'recess';
      if ((kind === 'porch' || kind === 'portico') && (room < (treat ? 1.6 : depth + 1.5) || span < dw + (treat ? -0.5 : 1))) { kind = kind === 'porch' ? 'stoop' : trad ? 'surround' : 'canopy'; depth = 1.2; span = dw + 1; }
      if ((kind === 'porch' || kind === 'portico' || kind === 'canopy') && m.masses.some((o) => isOpen(o) && inPolygon(o.poly, e.a[0] + e.tx * s + e.nx, e.a[1] + e.tz * s + e.nz))) { kind = 'flush'; span = dw + 1; }
      if (lane < depth && (kind === 'porch' || kind === 'portico')) { kind = trad && kind === 'portico' ? 'surround' : 'canopy'; depth = 1.2; span = dw + 1; }
      depth = Math.max(0.4, Math.min(depth, (treat && kind === 'vestibule' ? solid : room) - 0.3));
      if (kind === 'canopy' && lane < Math.max(depth, 2)) depth = Math.min(depth, 1.8);
      span = Math.min(span, 2 * Math.min(s - r.s0, r.s1 - s) + (kind === 'porch' ? 20 : 0), L);
      if (w.arc) span = Math.min(span, Math.max(dw, w.arc.R * 0.8));
      if (span < dw) span = dw;
      const woody = st.arch === 'house' || trad || st.arch === 'shed';
      const leaf: Leaf = (['glass', 'glazed_wood', 'wood', 'metal', 'overhead'] as string[]).includes(src.door ?? '') ? src.door!
        : kind === 'garage' ? (st.arch === 'parking' ? 'open' : 'overhead')
        : woody && kind !== 'store' && kind !== 'vestibule' ? (st.arch === 'house' && (m.seed % 2) ? 'glazed_wood' : 'wood')
        : (st.arch === 'utility' || /service|emergency|exit|garage|loading/.test(tag) || (!main && kind === 'flush' && !treat && st.arch !== 'modern')) && kind !== 'store' ? 'metal' : 'glass';
      const color = parseColor(src.doorColor) ?? (leaf === 'overhead' ? (st.arch === 'shed' || st.arch === 'house' ? 0xd8d4ca : 0x8c8f90) : leaf === 'metal' ? 0x5d6266 : leaf === 'glass' ? (shopHere ? st.ground!.win.frame : 0x3a3d40) : woody ? st.doorColor : 0x5a3c28);
      out.push({ src, mass: mi, wall: w.arc ? seatOn(w.arc, s, dw + 0.4) : w, s, main, kind, w: dw, h: dh, rise, ground, depth, span, leaf, color, ramp, hood: hood && (src.canopy || (solid > 7.5 && lane === Infinity && kind === 'canopy')) ? hood : undefined });
      if (s !== was) joinWalk(this, out[out.length - 1], was);
      if (leaf === 'overhead') { const f = fullViewOf(m.b, src); if (f !== undefined) out[out.length - 1].fullView = f; }
    }
    return seatShopDoors(this, m, out);
  }

  private colonnades(m: Model, supports: Supports): Colonnade[] {
    const out: Colonnade[] = [];
    if (absent(m.b, 'columns')) return out;
    const all = Array.isArray(m.b.columns) ? m.b.columns : [];
    const list: (Columns & { guessed?: boolean })[] = all.filter((c) => !isPinned(c)).slice(0, 8);
    if (m.arch === 'canopy') {
      for (const src of list) { const k = src && typeof src.kind === 'string' ? supports.place(src) : undefined; if (k) out.push(k); }
      return out;
    }
    if (!all.length && !m.masses.some(isOpen)) {
      const main = m.doors!.find((o) => o.main), feat = features(m.b.facade?.features);
      const has = (...k: Style['door'][]) => m.doors!.some((o) => k.includes(o.kind) || (o === main && o.kind === 'canopy' && o.depth > 1.8 && feat.has('columns') && k[0] === 'portico' && !feat.has('pediment')));
      if (feat.has('colonnade')) list.push({ kind: 'colonnade', guessed: true });
      else if ((feat.has('columns') || feat.has('pediment')) && !has('portico')) list.push({ kind: 'portico', guessed: true, pediment: feat.has('pediment') || undefined });
      else if (feat.has('porch') && !has('porch', 'portico')) list.push({ kind: 'porch_posts', guessed: true });
    }
    for (const src of list) {
      if (!src || typeof src.kind !== 'string') continue;
      const kind = src.kind.toLowerCase(), [nx, nz] = Number.isFinite(src.yaw) ? yawForward(src.yaw!) : m.front!;
      let best: { mi: number; w: Wall; r: Run } | undefined, bs = -Infinity;
      const entrance = (kind === 'portico' || kind === 'porch_posts') && !carriesGallery(m, kind, nx, nz);
      m.masses.forEach((q, mi) => {
        if (!q.grounded || isOpen(q) || q.y1 - q.y0 < 2.4) return;
        for (const w of m.detail![mi].walls) {
          const k = w.e.nx * nx + w.e.nz * nz;
          if (w.ring || k < 0.6) continue;
          for (const r of w.runs) {
            const L = r.s1 - r.s0;
            if (r.hide > q.y0 + 0.5 || L < 3 || w.fit?.portals.some((p) => p.s1 > r.s0 && p.s0 < r.s1)) continue;
            const door = m.doors!.find((o) => o.wall === w && o.s >= r.s0 && o.s <= r.s1);
            const mid = (r.s0 + r.s1) / 2, ahead = (w.e.a[0] + w.e.tx * mid - m.c[0]) * nx + (w.e.a[1] + w.e.tz * mid - m.c[1]) * nz;
            const sc = Math.min(L, 60) + k * 20 + ahead * 0.3 + (entrance && door ? (door.main ? 80 : 40) : 0) + (r.clear < 2.5 ? -200 : 0);
            if (sc > bs) { bs = sc; best = { mi, w, r }; }
          }
        }
      });
      const flat = kind === 'pilasters' || kind === 'engaged' || kind === 'piers', screen = flat && src.curved === true && !src.guessed;
      if (screen) {
        const k = this.alongCurve(m, src, kind, nx, nz, bs);
        if (k) { out.push(k); continue; }
      }
      if (!best || (src.guessed && best.r.clear < 2.5)) {
        const k = src.guessed ? undefined : supports.place(src);
        if (k) out.push(k);
        continue;
      }
      const { mi, w, r } = best, q = m.masses[mi], st = w.style, L = r.s1 - r.s0;
      const door = entrance ? m.doors!.filter((o) => o.wall === w && o.s >= r.s0 && o.s <= r.s1 && !o.cols && !src.guessed && o.kind !== 'garage').sort((a, b) => +b.main - +a.main)[0] : undefined;
      const along = typeof src.along === 'number' && src.along >= 0 && src.along <= 1 ? src.along : undefined;
      const ground = this.groundY(w.e.a[0] + w.e.tx * (r.s0 + L / 2) + w.e.nx * 2, w.e.a[1] + w.e.tz * (r.s0 + L / 2) + w.e.nz * 2);
      const y0 = door ? door.ground + door.rise : kind === 'pilotis' || !flat ? Math.max(ground, q.y0) : kind === 'piers' ? q.y0 : q.y0 + Math.max(st.plinthH, st.ground && !st.ground.frontOnly && !src.height ? st.ground.h : 0);
      const avail = q.y1 - y0 - (flat ? st.cornice * 1.5 : 0.9);
      const first = st.ground?.win.floorH ?? st.floorH;
      const h = Math.min(Math.max(2, q.y1 - y0 - 0.2), num(src.height, 1.5, 40) ?? Math.max(2.2, Math.min(avail, kind === 'porch_posts' ? 2.7 : kind === 'portico' ? Math.max((door?.h ?? 2.7) + 1.2, L > 30 ? first * 2 : first) : kind === 'pilotis' ? first - 0.3 : kind === 'colonnade' ? first : avail)));
      const rad = (num(src.diameter, 0.1, 3) ?? (kind === 'porch_posts' ? 0.2 : kind === 'pilotis' ? 0.4 : Math.min(1, Math.max(0.3, h / 9)))) / 2;
      const spanAll = Math.max(1, L - 0.6 - 2 * rad), cap = entrance ? Math.min(spanAll, Math.max(6, (door?.w ?? 2) + 5)) : spanAll;
      let gap = num(src.spacing, rad * 2 + 0.3, 30) ?? (flat ? Math.max(st.win.mode ? st.bay : 4, 2) : kind === 'pilotis' ? 5 : kind === 'porch_posts' ? 3 : Math.max(2.4, h * 0.4));
      const n = Math.round(num(src.count, 1, 80) ?? 0) || Math.max(2, Math.floor(cap / gap) + 1);
      if (n > 1) { if (!src.spacing && !entrance) gap = spanAll / (n - 1); else if (!src.spacing) gap = Math.min(gap, cap / (n - 1)); gap = Math.min(gap, spanAll / (n - 1)); }
      const len = gap * (n - 1), lo = r.s0 + 0.3 + rad + len / 2, hi = r.s1 - 0.3 - rad - len / 2;
      const host = src.guessed && entrance ? m.doors!.find((o) => o.wall === w && o.s >= r.s0 && o.s <= r.s1 && !o.src.treatment && o.kind !== 'garage') : undefined;
      const c = Math.min(hi, Math.max(lo, host ? host.s : door ? door.s : along !== undefined ? r.s0 + along * L : (r.s0 + r.s1) / 2));
      const clear = Math.min(this.clearAhead(w.e, c), Math.max(2.5, this.roadClear(w.e, c)));
      const curved = src.curved === true && !flat && kind !== 'pilotis' && n > 1, asked = num(src.depth, 0.5, 20);
      const depth = flat ? 0 : curved ? Math.max(1, Math.min(asked ?? Math.max(2.6, Math.min(len / 2 + rad, 6)), clear - 0.4 - rad)) : asked ? Math.max(0.5, Math.min(asked, clear - 0.4 - rad)) : Math.max(0.8, Math.min(door?.depth && door.depth > 1.5 ? door.depth : kind === 'portico' ? 2.6 : kind === 'porch_posts' ? 2.2 : 2, clear - 0.4 - rad));
      const trad = curved || st.arch === 'georgian' || st.arch === 'classical' || st.arch === 'gothic' || st.arch === 'house';
      const order = typeof src.order === 'string' ? src.order : kind === 'piers' || kind === 'pilasters' || kind === 'porch_posts' || kind === 'pilotis' || !trad ? 'square' : 'doric';
      const fb: Surf = kind === 'piers' ? st.wall : kind === 'pilotis' ? { s: SURF.concrete, c: 0xa8a49b } : st.trim.s === SURF.metal && /doric|ionic|corinth|tuscan|composite/.test(order) ? { s: SURF.dressed, c: 0xd8d2c4 } : st.trim;
      const at = Array.from({ length: n }, (_, i) => c - len / 2 + i * gap);
      const col: Colonnade = { src, kind, mass: mi, wall: w, at, y0, h, r: rad, out: kind === 'pilotis' ? rad + 0.15 : depth, order, surf: material(src.material, src.color, fb), pediment: src.pediment ?? (kind === 'portico' && (trad || st.feat.has('pediment'))), door };
      if (curved) {
        const half = len / 2 + rad, fine = bowArc(c - half, c + half, depth, 120), acc = [0];
        for (let i = 1; i < fine.length; i++) acc.push(acc[i - 1] + Math.hypot(fine[i][0] - fine[i - 1][0], fine[i][1] - fine[i - 1][1]));
        const total = acc[acc.length - 1], on = (t: number): XZ => { let i = 1; while (i < fine.length - 1 && acc[i] < t) i++; const k = (t - acc[i - 1]) / (acc[i] - acc[i - 1] || 1); return [fine[i - 1][0] + (fine[i][0] - fine[i - 1][0]) * k, fine[i - 1][1] + (fine[i][1] - fine[i - 1][1]) * k]; };
        const lead = Math.min(total / 6, Math.max(rad * 2, (total / (n - 1)) * 0.5)), pts = at.map((_, i) => on(lead + ((total - 2 * lead) * i) / (n - 1)));
        col.at = pts.map((p) => p[0]);
        col.arc = { o: [c - half, c + half, depth], out: pts.map((p) => Math.max(rad * 1.3, p[1])) };
        col.pediment = false;
      }
      if (screen && len > 2) {
        col.out = Math.max(0.8, Math.min(asked ?? Math.min(3.5, Math.max(1.5, len * 0.2)), this.clearAhead(w.e, c) - 0.4 - rad));
        col.path = alongBow(w.e, c - len / 2, c + len / 2, col.out, n); col.pediment = false;
        out.push(col);
        continue;
      }
      if (!src.guessed && !curved) {
        const k = supports.place(src, col);
        if (k) { out.push(k); continue; }
      }
      if (host) { host.cols = col; col.door = host; col.y0 = host.ground + host.rise; host.kind = kind === 'portico' ? 'portico' : 'porch'; host.depth = depth + rad + 0.1; host.span = Math.min(L, Math.max(len + 2 * rad + 0.2, host.w + 0.5)); }
      else if (door) {
        door.cols = col;
        if (door.src.treatment !== 'portico') door.kind = kind === 'portico' ? 'portico' : 'porch';
        door.depth = depth + rad + 0.1; door.span = Math.min(L, Math.max(len + 2 * rad + 0.2, door.w + 0.5));
      }
      if (curved && col.door) { col.door.kind = 'portico'; col.door.hood = undefined; }
      if (strayPosts(col, entrance)) continue;
      if (!col.door && !col.arc) supports.clearWays(col, r.s0, r.s1);
      out.push(col);
    }
    return out;
  }

  private alongCurve(m: Model, src: Columns, kind: string, nx: number, nz: number, rival: number): Colonnade | undefined {
    let best: { mi: number; A: Arc; s0: number; s1: number } | undefined, bs = rival * 0.6;
    m.masses.forEach((q, mi) => {
      if (!q.grounded || isOpen(q) || q.y1 - q.y0 < 2.4) return;
      for (const A of arcsOf(q, m.detail![mi].walls, () => false, false)) {
        const run = A.wall.ring ? undefined : openStretch(A, q.y0, nx, nz);
        if (!run || run[1] - run[0] < 4) continue;
        const e = tangent(A, (run[0] + run[1]) / 2), p = onArc(A, (run[0] + run[1]) / 2);
        const sc = Math.min(run[1] - run[0], 60) + (e.nx * nx + e.nz * nz) * 20 + ((p[0] - m.c[0]) * nx + (p[1] - m.c[1]) * nz) * 0.3;
        if (sc > bs) { bs = sc; best = { mi, A, s0: run[0], s1: run[1] }; }
      }
    });
    if (!best) return undefined;
    const { mi, A, s0, s1 } = best, q = m.masses[mi], L = s1 - s0, y0 = Math.max(this.groundY(...onArc(A, s0 + L / 2, 2)), q.y0), avail = Math.max(2, q.y1 - y0 - 0.2);
    const h = Math.min(avail, num(src.height, 1.5, 40) ?? Math.max(2.2, avail - 0.7));
    const rad = (num(src.diameter, 0.1, 3) ?? Math.min(1, Math.max(0.3, h / 9))) / 2;
    const room = Math.max(1, L - 0.4 - 2 * rad), asked = num(src.spacing, rad * 2 + 0.3, 30);
    const n = Math.max(2, Math.round(num(src.count, 2, 80) ?? 0) || Math.floor(room / (asked ?? Math.max(2.4, h * 0.4))) + 1);
    const len = Math.min(room, asked ? asked * (n - 1) : room), along = typeof src.along === 'number' && src.along >= 0 && src.along <= 1 ? src.along : 0.5;
    const mid = Math.min(s1 - (L - room + len) / 2, Math.max(s0 + (L - room + len) / 2, s0 + along * L));
    const st = A.facets.find((_, i) => A.s[i + 1] >= mid)?.style ?? A.wall.style, edge = tangent(A, mid);
    const out = Math.max(0, Math.min(num(src.depth, 0.5, 20) ?? 0.1, this.clearAhead(edge, mid) - 0.4 - rad));
    const doors = out < 1.5 ? m.doors!.filter((o) => o.mass === mi).map((o) => ({ o, ...nearestOn(A, [o.wall.e.a[0] + o.wall.e.tx * o.s, o.wall.e.a[1] + o.wall.e.tz * o.s]) })).filter((k) => k.d < 0.6) : [];
    const at = Array.from({ length: n }, (_, i) => {
      const s = mid - len / 2 + (len * i) / (n - 1), way = doors.find((k) => Math.abs(s - k.s) < k.o.w / 2 + rad + 0.1);
      return way ? way.s + (s < way.s ? -1 : 1) * (way.o.w / 2 + rad + 0.1) : s;
    }).sort((a, b) => a - b);
    return { src, kind, mass: mi, wall: { ...A.wall, style: st, e: edge }, at, y0, h, r: rad, out, order: typeof src.order === 'string' ? src.order : 'square', surf: material(src.material, src.color, kind === 'piers' ? st.wall : st.trim), pediment: false, path: alongArc(A, at, out) };
  }

  clearAhead(e: Edge, s: number) {
    for (let d = 1; d <= 9; d += 1) if (this.solidAt(e.a[0] + e.tx * s + e.nx * d, e.a[1] + e.tz * s + e.nz * d)) return d - 0.8;
    return 20;
  }

  private roadClear(e: Edge, s: number) {
    const x = e.a[0] + e.tx * s, z = e.a[1] + e.tz * s;
    const h = this.geo.nearestRoad(x, z, 15);
    if (!h || (h.x - x) * e.nx + (h.z - z) * e.nz < 0) return 20;
    return Math.max(0.5, h.dist - h.road.width / 2);
  }
}

const crossed = (r: Roof | undefined) => r?.variant === 'cross_gabled' || (r?.shape as string) === 'cross_gabled';
function shareCross(b: Building, masses: Mass[]) {
  if (masses.length < 2) return;
  const said = (q: Mass) => q.part < 0 || b.parts![q.part].roof?.variant !== undefined || crossed(b.parts![q.part].roof);
  const heirs = masses.filter((q) => crossed(q.roofIn) && !said(q));
  if (!heirs.length) return;
  const arms = masses.filter((q) => !isOpen(q) && q.area >= 12 && /gabled|hipped/.test(roofShape(q.roofIn.shape)) && !/chimney|cupola|spire|steeple|turret/.test(q.kind)).sort((p, q) => q.area - p.area);
  const keep = masses.some((q) => said(q) && crossed(q.roofIn)) ? undefined
    : arms[0] && (!arms[1] || arms[1].area < arms[0].area * 0.2) ? arms[0] : undefined;
  for (const q of heirs) if (q !== keep) { q.roofIn = { ...q.roofIn, shape: roofShape(q.roofIn.shape) }; delete q.roofIn.variant; }
}

function placeElements(m: Model, detail: Detail[]) {
  detail.forEach((d, i) => { const e = m.masses[i].roofIn.elements; if (Array.isArray(e)) d.elements = e.filter((x) => x && typeof x.kind === 'string'); });
  const list = m.b.roof?.elements;
  if (!Array.isArray(list) || m.masses.some((q) => q.part < 0)) return;
  const listed = detail.map((d) => !!d.elements);
  for (const d of detail) d.elements = [...(d.elements ?? [])];
  const ok = (i: number, flat: boolean | undefined) => !listed[i] && !/chimney|smokestack|spire|cupola|porch/.test(m.masses[i].kind) && (flat === undefined || ((detail[i].roof.shape === 'flat') === flat || detail[i].roof.skirt === 'all'));
  for (const e of list) {
    if (!e || typeof e.kind !== 'string') continue;
    const flat = /hvac|penthouse|deck|antenna/.test(e.kind) ? true : /dormer/.test(e.kind) ? false : undefined;
    let idx = m.masses.map((_, i) => i).filter((i) => ok(i, flat));
    if (!idx.length) idx = m.masses.map((_, i) => i).filter((i) => ok(i, undefined));
    if (flat === false && !Array.isArray(e.at)) { const ranges = idx.filter((i) => !/pavilion/.test(m.masses[i].kind)); if (ranges.length) idx = ranges; }
    idx.sort((a, b) => m.masses[b].area - m.masses[a].area);
    if (!idx.length) continue;
    if (Array.isArray(e.at) && Number.isFinite(e.at[0]) && Number.isFinite(e.at[1])) {
      const hit = idx.filter((i) => inPolygon(m.masses[i].poly, e.at![0], e.at![1])).sort((a, b) => m.masses[b].y1 - m.masses[a].y1)[0];
      if (hit !== undefined) { detail[hit].elements!.push(e); continue; }
    }
    const n = Number.isFinite(e.count) ? Math.round(e.count!) : undefined;
    if (n === undefined || n <= 1) { detail[idx[0]].elements!.push({ kind: e.kind, count: n }); continue; }
    const tot = idx.reduce((s, i) => s + m.masses[i].area, 0);
    let left = n, acc = 0;
    for (const i of idx) { acc += m.masses[i].area; const k = Math.min(left, Math.round((n * acc) / tot) - (n - left)); if (k > 0) { detail[i].elements!.push({ kind: e.kind, count: k }); left -= k; } }
  }
}
