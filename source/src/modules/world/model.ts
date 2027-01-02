import { clearBandTower } from './band-tower-clear.ts';
import { buryNcsaWalks } from './ncsa-grounds.ts';
import type { Area, Bounds, Building, Prop, Road, TerrainGrid, TransitStop, WorldData, XZ } from '../../core/data.ts';
import { groundsOf, type LaidApron, type LaidCover, type LaidRamp } from '../../core/building-grounds.ts';
import { dressAlleys, type Alleys } from './alleys.ts';
import { approachRings } from '../homes/approach.ts';
import { Zones, waterY } from './areas.ts';
import { dropStalls, type DroppedStalls } from './terrainfix/bakes/unparked.ts';
import { replay } from './pathclear/apply.ts';
import { layAprons, type Apron, type WithAprons } from './terrainfix/ugrad/aprons.ts';
import type { Declared } from './cuts/declare.ts';
import { Cuts } from './cuts/plan.ts';
import { apronsOf, fuelStations, isApron, withAprons, type Station } from './fuel/ground.ts';
import { Fronts, frontsOf, paveFronts, type Front } from './fronts.ts';
import { Rules } from './gis.ts';
import type { LaidObject } from '../../core/building-yard.ts';
import { standYard } from './showcase/yard.ts';
import { Graph } from './graph.ts';
import { layFills, type FillPlan, type WithFills } from './terrainfix/water/fills.ts';
import { medianPatches } from './terrainfix/bridges/medians.ts';
import { raiseBoardwalks } from './terrainfix/bridges/boardwalk.ts';
import { DRIVE, PROF, RAIL, SEG, SPUR0, SPUR1 } from './ground-index.ts';
import { CURB_H, Layout, PATH_Y, RAIL_H, ROAD_Y, type Street } from './layout.ts';
import { districtTag } from './models.ts';
import { overPad } from './pad-ground.ts';
import { clearPathFences } from './path-fences.ts';
import { Furniture, type Site } from './props.ts';
import { Signals } from './signals.ts';
import { yieldBreezeways } from './terrainfix/basefit/yield.ts';
import { raisedOf, type Raised } from './terrainfix/water/raised.ts';
import { patchesOf, withKnownProps, withKnownSurfaces, type Grounds, type Patch } from './grounds.ts';
import type { LaidTerrace } from '../../core/building-terraces.ts';
import { raiseTerraces } from './showcase/terraces.ts';
import { rampCuts } from './building-ramps.ts';
import { withSiteCuts } from './hillclimb/walkin-dh-cuts.ts';
import type { LaidCuts } from '../../core/hillclimb/walkin-dh-cuts.ts';
import { coverPatches, cutAprons, type ApronMouth } from './building-cover.ts';
import type { Press } from './terrainfix/herofit/press.ts';
import { Terrain } from './terrain.ts';
import { withCloseFronts } from './terrainfix/roads/close-fronts.ts';
import { closeLotStrips } from './terrainfix/roads/lot-strips.ts';
import { clearDoorsteps } from './terrainfix/roads/door-stalls.ts';
import { Terraces } from './terraces.ts';
import { fitAprons, openDrives, openMouths, unspill } from './storefronts/fuel-edges.ts';
import { fitWalks } from './walks.ts';
import { layUpwells } from './terrainfix/water/upwells.ts';
import { settlePaving } from './sitecampus.ts';
import { markBuildingDrives } from './terrainfix/roads/building-drives.ts';
import { markAprons, withApronDrives, type Apron as HeroDrive } from './terrainfix/roads/aprons.ts';
import { layRaceCrossing } from './creek/fix-race.ts';
import { prepare } from './realism/trails-build.ts';
import { Grid, bbox, inPoly, inRing } from './util.ts';
import { CurbPlan } from './realism/curbs-plan.ts';
import { Aprons, type Tile } from './terrainfix/paths/aprons.ts';
import type { InfraInput } from './infra/types.ts';
import { replayRefit, type Refitted } from './terrainfix/cuts/refit.ts';

export interface WorldInput {
  bounds: Bounds; terrain: TerrainGrid; roads: Road[]; areas: Area[]; props: Prop[];
  buildings: Building[]; stops: TransitStop[]; seed: number; assetKinds: string[];
    unparked?: readonly DroppedStalls[];
    cleared?: Float64Array;
    seated?: Float64Array;
    quads?: XZ[]; hubs?: string[];
    sites?: Site[];
    planted?: XZ[];
    decals?: boolean;
    wallFills?: FillPlan;
    worn?: boolean;
    inlaid?: boolean;
    wires?: number[][];
    grounds?: Grounds[];
    cover?: LaidCover[];
    aprons?: LaidApron[];
    ramps?: LaidRamp[];
    dug?: LaidCuts[];
    terraces?: LaidTerrace[];
    frontage?: Record<string, string>;
    yard?: LaidObject[];
    unfed?: string[];
    cuts?: Declared[];
    heroDrives?: HeroDrive[];
    approaches?: XZ[][];
    fronts?: Front[];
    fuel?: Station[];
    apronShade?: boolean;
    garageAprons?: Apron[];
    bare?: string[];
    trails?: number;
    kerbs?: boolean;
    curbAprons?: Tile[];
    civic?: boolean;
    press?: Press[];
    skirts?: Float32Array;
    lentBins?: boolean;
    infra?: InfraInput;
    pads?: Float64Array;
    refit?: Refitted;
}

export interface GroundHit { y: number; key: string; st?: Street }

export class Model {
  input: WorldInput;
  covers: XZ[];
  patches: Patch[];
  cuts?: Cuts;
  fronts = new Fronts();
    apron?: ReturnType<typeof apronsOf>;
  kerbs?: CurbPlan;
  private mouths: ApronMouth[] = [];
  alleys?: Alleys;
  private roofs: (x: number, z: number) => boolean;
  t: Terrain; g: Graph; zones: Zones; sig: Signals; L: Layout; F: Furniture;
  relief?: (x: number, z: number) => number;
  terraces: Terraces;
  raised?: Raised;

  constructor(input: WorldInput) {
    this.input = input;
    this.t = new Terrain(input.terrain);
    this.g = new Graph(withApronDrives(withKnownSurfaces(input.roads), input.heroDrives));
    markAprons(this.g, input.heroDrives);
    if (input.fuel?.length) openDrives(this.g, input.fuel);
    const roofs = new Grid<XZ[][]>(32);
    for (const b of input.buildings) if (b.polygon?.[0]?.length >= 3 && b.kind !== 'stadium') roofs.addB(b.polygon, bbox(b.polygon[0]));
    const inside = (x: number, z: number) => roofs.at(x, z).some((p) => inPoly(p, x, z));
    this.roofs = inside;
    this.patches = patchesOf(input.areas, input.props, input.buildings, input.grounds, input.cover && new Set(input.cover.flatMap((c) => (c.of ? [c.of] : []))));
    if (input.fuel?.length) this.patches = withAprons(this.patches, input.fuel);
    if (input.cover) this.patches.push(...coverPatches(input.cover));
    const cuts = withSiteCuts(input.ramps?.length ? [...(input.cuts ?? []), ...rampCuts(input.ramps, this.t)] : input.cuts, input.dug, this.t);
    if (cuts?.length) this.patches.push(...(this.cuts = new Cuts(cuts, this.t)).patches);
    this.zones = new Zones(input.areas, this.t, inside, input.props.filter((p) => p?.kind === 'fountain' && p.at && !p.landmark), this.patches);
    if (input.fuel?.length) this.apron = apronsOf(this.zones);
    fitWalks(this.g, this.zones, input.quads ?? []);
    markBuildingDrives(this.g, this.zones, inside, (x, z) => !!this.cuts?.clears(x, z, 4));
    this.sig = new Signals(this.g, input.props);
    this.L = new Layout(this.g, this.t, this.zones, this.sig, input.props, inside);
    if (input.aprons?.length) this.mouths = cutAprons(this.L, input.aprons);
    if (input.fuel?.length) fitAprons(this);
    const kinds = new Set(input.assetKinds);
    this.F = new Furniture(this.L, withKnownProps(input.props, input.buildings), input.buildings, input.stops, input.seed, (x, z) => this.ground(x, z, -1e9).y, (k, any) => kinds.has(k) || (any && kinds.has(`kind:${k}`)), { approaches: input.approaches, spots: input.assetKinds.filter((k) => k.startsWith('spot:')), quads: input.quads, planted: input.planted, hubs: input.hubs, sites: input.sites, lawns: this.patches.filter((q) => !q.clear || isApron(q)).map((q) => ({ r: q.polygon[0], b: bbox(q.polygon[0]) })), rules: new Rules(input.assetKinds.filter((k) => k.startsWith('gis:')).map((k) => JSON.parse(k.slice(4)))) });
    yieldBreezeways(this);
    raiseBoardwalks(this.L);
    this.covers = input.props.filter((p) => p?.kind === 'manhole' && p.at && !p.landmark && p.tags?.manhole !== 'steam').map((p) => p.at);
    clearDoorsteps(this);
    layRaceCrossing(this);
    settlePaving(this);
    buryNcsaWalks(this);
    layUpwells(this);
    paveFronts(this, withCloseFronts(this, input.fronts));
    closeLotStrips(this);
    if (this.L.medians) this.patches = [...this.patches, ...medianPatches(this.L.medians)];
    layAprons(this, input.garageAprons);
    clearPathFences(this);
    this.terraces = new Terraces(this);
    applyBare(this);
    layFills(this, input.wallFills);
    prepare(this);
    dressAlleys(this);
    this.raised = raisedOf(this);
    if (input.kerbs && !input.infra) this.kerbs = this.planKerbs();
    raiseTerraces(this, input.terraces);
    const C = this.cuts;
    if (C?.list.length) {
      const plain = this.ground.bind(this);
      this.ground = (x, z, near) => {
        if (!C.probe(x, z)) return plain(x, z, near);
        const out = this.low;
        this.floor = C.y; this.pri = 9; this.nHigh = 0;
        out.y = C.y; out.key = C.cut!.key; out.st = undefined;
        return out;
      };
    }
    if (input.unparked) dropStalls(this, input.unparked);
    clearBandTower(this);
    if (input.cleared) replay(this, input.cleared);
    if (input.refit) replayRefit(this, input.refit);
    if (input.yard?.length) standYard(this, input.yard);
  }
  planKerbs() {
    this.input.kerbs = true;
    if (!this.kerbs) { this.fronts.follow((this.kerbs = new CurbPlan(this.L, this.roofs, this.fronts.list.length ? this.fronts : undefined, this.mouths))); if (this.apron) openMouths(this.kerbs); }
    if (this.input.curbAprons && !this.kerbs.aprons) this.fitAprons(this.input.curbAprons);
    return this.kerbs;
  }
  fitAprons(tiles: Tile[]) { this.input.curbAprons = tiles; if (this.kerbs) this.kerbs.aprons = new Aprons(tiles); }

  ground(x: number, z: number, near?: number): GroundHit {
    const L = this.L, g = this.t.at(x, z), out = this.low;
    this.floor = g; this.pri = -1; this.nHigh = 0;
    const X = L.flat;
    if (X) {
      const N = X.nodes, n = N.cell(x, z), R = X.rings.length;
      if (n >= 0) for (let m = N.start[n], e = N.start[n + 1]; m < e && N.list[m] < R; m++) {
        const k = N.list[m];
        if (X.inRing(k, x, z)) { const j = X.rings[k]; this.offer((j.y ?? g) + ROAD_Y, j.s.key, 5, j.arms[0].st); }
      }
      const G = X.segs, c = this.pri < 5 ? G.cell(x, z) : -1, row = X.row;
      if (c >= 0) for (let m = G.start[c], e = G.start[c + 1]; m < e; m++) {
        const k = G.list[m], hw = X.f[k * SEG + 6];
        if (X.far(k, x, z, hw)) continue;
        X.probe(k, x, z);
        const d = X.d, s = X.s;
        if (d > hw) continue;
        const i = X.owner[k], o = X.at[i], bits = X.bits[i], kind = X.kind[i], st = X.streets[i];
        let y = g;
        if (bits & PROF && !st.terraced) {
          if (Math.abs(Math.abs(X.off) - d) > 0.02 && (s <= 0 || s >= row[o])) continue;
          y = L.deck(st, s);
        }
        if (kind === DRIVE) {
          if (bits & SPUR0 && s < row[o + 1] || bits & SPUR1 && s > row[o] - row[o + 2]) continue;
          this.offer(y + ROAD_Y, st.s.key, row[o + 3], st);
        } else if (kind === RAIL) this.offer(y + (d < 1.6 ? RAIL_H : RAIL_H * 0.4), 'gravel', 2, st);
        else this.offer(y + PATH_Y, st.s.key, st.boardwalk ? 3.1 : 3, st);
      }
    } else {
      const js = L.jGrid.at(x, z);
      for (let i = 0; i < js.length; i++) { const j = js[i]; if (inRing(j.ring, x, z)) this.offer((j.y ?? g) + ROAD_Y, j.s.key, 5, j.arms[0].st); }
      if (this.pri < 5) {
        const cs = L.cover.at(x, z);
        for (let i = 0; i < cs.length; i++) {
          const st = cs[i].st, e = st.e, h = e.line.probe(cs[i].k, x, z), d = h.d, s = h.s;
          if (d > e.hw) continue;
          let y = g;
          if (st.prof && !st.terraced) {
            if (Math.abs(Math.abs(h.off) - d) > 0.02 && (s <= 0 || s >= e.line.len)) continue;
            y = L.deck(st, s);
          }
          if (e.cls === 'drive') {
            if (st.end[0].spur && s < st.end[0].trim || st.end[1].spur && s > e.line.len - st.end[1].trim) continue;
            this.offer(y + ROAD_Y, st.s.key, 4 + e.rank * 0.1, st);
          } else if (e.cls === 'rail') this.offer(y + (d < 1.6 ? RAIL_H : RAIL_H * 0.4), 'gravel', 2, st);
          else this.offer(y + PATH_Y, st.s.key, st.boardwalk ? 3.1 : 3, st);
        }
      }
    }
    if (this.pri < 4) {
      const b = L.band(x, z), K = this.kerbs, pad = K ? K.pad(x, z) : 0, up = this.fronts.lift(x, z);
      const h = b && !pad ? (K ? K.height(b, x, z) : b.h) : 0;
      if (up >= 0 && (pad ? (K!.opening.inlaid && !b) || up >= pad : !(b && b.key !== 'grass' && (b.st.prof || ROAD_Y + h > up + 0.03)))) this.offer(g + up, this.fronts.hit!.s.key, 3.5, undefined);
      else if (pad) this.offer(g + pad, 'concrete', 3.5, K!.owner);
      else if (b) this.offer((b.st.prof ? L.deck(b.st, b.s) : g) + ROAD_Y + Math.min(CURB_H, h), b.key, b.key === 'grass' ? 2.5 : 3.5, b.st);
    }
    else if (this.kerbs && out.st?.minor) { const pad = this.kerbs.pad(x, z); if (pad) this.offer(g + pad, 'concrete', 4.5, out.st); }
    const med = this.pri < 0 && L.medians ? L.medians.at(L, x, z, false) : null;
    if (med) this.offer(g + ROAD_Y, med.key, 3, med.st);
    const T = this.terraces;
    if (this.pri < 3.5 && T !== undefined && T.built.length && T.lift(x, z, g)) {
      if (T.banked && this.pri >= 0) out.y = Math.max(out.y, T.y);
      else {
        const st = T.hit!.st, zn = T.banked ? this.zones.at(x, z) : undefined;
        out.y = T.y + (T.banked ? zn?.lift ?? 0 : PATH_Y);
        out.key = !T.banked ? st.s.key : zn?.s.key ?? 'grass';
        out.st = T.banked ? undefined : st;
      }
    } else if (this.pri < 0) {
      const zn = this.zones.at(x, z);
      out.st = undefined;
      out.y = !zn ? g : zn.water ? waterY(zn, this.t, x, z) : g + zn.lift + (this.relief?.(x, z) ?? 0);
      out.key = zn ? (zn.water ? 'water' : zn.s.key) : 'grass';
    } else if (this.input.pads && out.st?.e.cls === 'walk' && !out.st.prof) out.key = overPad(this, out.key, x, z);
    const bed = this.fronts.beds.any && this.pri < 4 ? this.fronts.beds.at(x, z) : undefined;
    if (bed) { out.y = g + bed.lift; out.key = bed.s.key; out.st = undefined; }
    if (this.apron && this.pri >= 0 && (this.pri < 4 || (out.st?.e.rank === 1 && !out.st.prof))) {
      const zn = this.apron(x, z);
      if (zn) { out.y = Math.max(out.y, g + zn.lift); out.key = zn.s.key; }
      else if (this.pri >= 4) unspill(this, out, x, z, g);
    }
    if (this.raised) this.raised.over(out, x, z);
    if (!this.nHigh) return out;
    let pick = out;
    if (near === undefined) {
      for (let i = 0; i < this.nHigh; i++) if (this.high[i].y > pick.y) pick = this.high[i];
      const up = pick.st?.e, dn = out.st?.e;
      return up && dn && dn.cls === 'drive' && up.bridge && (up.cls !== 'drive' || (up.rank < 3 && dn.rank >= 3)) ? out : pick;
    }
    let best: GroundHit | null = out.y <= near + 1.5 ? out : null;
    for (let i = 0; i < this.nHigh; i++) {
      const c = this.high[i];
      if (c.y <= near + 1.5 && (!best || c.y > best.y)) best = c;
      if (c.y < pick.y) pick = c;
    }
    return best ?? pick;
  }
  concreteRoad(x: number, z: number, near?: number) {
    const g = this.ground(x, z, near);
    return g === this.low && this.pri >= 4 && g.key === 'concrete' && !!g.st && !g.st.minor;
  }
  private low: GroundHit = { y: 0.5, key: '', st: undefined };
  private high: GroundHit[] = [];
  private nHigh = 0; private floor = 0.5; private pri = 0.5;
  private offer(y: number, key: string, pri: number, st: Street | undefined) {
    let o = this.low;
    if (y - this.floor > 0.8) o = this.high[this.nHigh++] ??= { y: 0.5, key: '', st: undefined };
    else if (pri > this.pri) this.pri = pri;
    else return;
    o.y = y; o.key = key; o.st = st;
  }
}

export function inputOf(d: WorldData, seed = 1, assetKinds: string[] = [], sites: Site[] = []): WorldInput {
  const served = new Map<string, number>();
  for (const r of d.transit?.routes ?? []) for (const id of new Set((r.patterns ?? []).flatMap((p) => p.stops ?? []))) served.set(id, (served.get(id) ?? 0) + 1);
  const approaches = approachRings(d);
  return {
    ...(approaches.length ? { approaches } : {}),
    sites, hubs: [...served].filter(([, n]) => n >= 5).sort((a, b) => b[1] - a[1]).map(([id]) => id),
    bounds: d.manifest.bounds, terrain: d.terrain, roads: d.roads ?? [], areas: d.areas ?? [], props: d.props ?? [],
    buildings: (d.buildings ?? []).map((b) => ({ id: b.id, kind: b.kind, polygon: b.polygon, baseY: b.baseY, entrances: b.entrances, landmark: b.landmark, name: b.landmark ? b.name : undefined }) as Building),
    stops: d.transit?.stops ?? [], seed, assetKinds, fronts: frontsOf(d.businesses ?? []), fuel: fuelStations(d), cover: groundsOf(d)?.covers, aprons: groundsOf(d)?.aprons, ramps: groundsOf(d)?.ramps, ...(groundsOf(d)?.cuts.length && { dug: groundsOf(d)!.cuts }), terraces: groundsOf(d)?.terraces, frontage: groundsOf(d)?.frontage, unfed: groundsOf(d)?.unfed, garageAprons: (d as WithAprons).garageAprons, yard: groundsOf(d)?.objects,
    planted: (d.places ?? []).filter((p) => p.kind === 'district' && p.at && p.name && assetKinds.includes(`tag:planter:${districtTag(p.name)}`)).map((p) => p.at),
    wallFills: (d as WithFills).wallFills,
    quads: (d.places ?? []).filter((p) => p.kind === 'quad' && p.at).map((p) => p.at),
  };
}

export function applyBare(M: Model) {
  if (!M.input.bare?.length) return;
  const set = new Set(M.input.bare);
  for (const z of M.zones.list) if (set.has(z.a.id)) z.bare = true;
  prepare(M);
}
