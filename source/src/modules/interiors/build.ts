import * as THREE from 'three/webgpu';
import type { Business, Polygon, XZ } from '../../core/data.ts';
import { yawFromDir } from '../../core/geo.ts';
import { GROUP, RAPIER } from '../../core/physics.ts';
import type { Ctx } from '../../core/types.ts';
import type { InteriorLayout } from './api.ts';
import { TrimFace, dims, isPublic, trimBeams, trimCells, trimDoor, trimFlight, trimPosts, trimRail, type Trim } from './arch.ts';
import type { Atlas } from './atlas.ts';
import { NAVY, ORANGE } from './character.ts';
import { Swings } from './fix/flats-swing.ts';
import { keepOffFurniture, keptOff } from './climb/furn-keep.ts';
import { CUSTOM, inward, itemRect, stairRect, type Stair, type Item } from './furnish.ts';
import { drawWells, footOf, layFloor, lineWall, lowerExit, overWell, raisedCuts, splitSpans } from './climb/sidegrade-draw.ts';
import { sunkBy, tallOf } from './climb/sidegrade-well.ts';
import { drawLiftFront, drawnCuts, isFilled } from './fix/cores-liftfront.ts';
import { raiseHanging, stripHeight } from './fix/clutter-headroom.ts';
import { jamb } from './fix/cores-leaves.ts';
import { fitGrid } from './climb/furn-grid.ts';
import { hallOfStair } from './gen/stairs.ts';
import { exitStop } from './climb/clear-b-body.ts';
import { liftFace } from './fix/cores-liftface.ts';
import { drawHead, drawSwitchback } from './fix/cores-flights.ts';
import { drawDown, floorOf, overPit } from './fix/cores-down.ts';
import { blocksClimb, drawClimb, lightsOff, opened } from './fix/cores-climb.ts';
import { climbSet, type Held } from './fix/cores-climb-live.ts';
import { blocksWalk, clearWalks, drawWalks, fitShape, flattenLid, lightsOffWalks, solidOnWalk, trimOffWalks } from './climb/walkstair-draw.ts';
import { addGuard, resetGuards } from './climb/tall-guard.ts';
import { guardCuts } from './climb/walkstair-guard.ts';
import { keepWalls, noteSolid, resetSolids } from './climb/wall-keep.ts';
import { holdLid, lidOn, lidded, lidTop, lowOn, underWalkLid } from './climb/walkstair-lid.ts';
import { clearSolid, cutWells, inHall, laidOn, lowCuts, sunkCuts } from './climb/walkstair-plan.ts';
import { clipTall, drawTall, tallBlocks, noteWall, noteWalls, tallSpans } from './climb/tall-draw.ts';
import { outerDepth } from './climb/beside-edge.ts';
import { drumFinish } from './climb/tall-drum.ts';
import { aboveUnder, hasTall } from './climb/tall-plan.ts';
import { coredOf } from './climb/staircore-plan.ts';
import { itemsBeside, pushBeside, solidBeside } from './climb/beside-clear.ts';
import { pavilionFloor, sharedOf, wellOf } from './fix/onward-pavilions.ts';
import { drawPavilions } from './fix/onward-pavilions-draw.ts';
import { liveFlights } from './climb/genstair-plan.ts';
import { noteStack } from './climb/walkstair-stacked.ts';
import { blocksStair, buildStairs, clearStairs, lightsOffStairs, noteSolids, openedFor, solidOnStair, stairHoles, stairSlabs, trimOffStairs, walkedIn } from './climb/genstair-build.ts';
import { wayfinder } from './gen/wayfinding-build.ts';
import { hasSign, shopSign, signableRoom } from './fix/doorsigns-labels.ts';
import { fittingSigns } from './blur/texelfit-signs.ts';
import { updateWays } from './blur/texelfit-ways.ts';
import { fittedSign, hangLights, namesDoor } from './v2/fixtures.ts';
import { drawFeatures } from './looks/features.ts';
import { clearDecorSteps } from './fix/doorsigns-decor.ts';
import { ceiling, dressShell, mood, refit, wallAccents } from './looks/shell.ts';
import { misplaced } from './fix/doorsigns-misplaced.ts';
import type { Finish, Stage } from './looks/stage.ts';
import { signText } from './fix/doorsigns-fit.ts';
import { drawGalleries, isEdge } from './fix/gyms-galleries-draw.ts';
import { wallName } from './v2/stock-signs.ts';
import { GLASS_MAT } from './v2/stock-atlas.ts';
import { isGoods, paintingGoods } from './v2/stock-material.ts';
import { noExitSign } from './v2/tpl-e-exits.ts';
import { v2Drawing, v2Finish, v2Floor, v2Light } from './v2/run.ts';
import { fillLeads } from './sc-fill/signed.ts';
import { fillRuns } from './sc-fill/look.ts';
import { fillPlate } from './sc-fill/names.ts';
import { manyOwned, signedRooms } from './v2/claimed.ts';
import { mirrors } from './v2/tpl-home-mirror-draw.ts';
import { duskOf, layoutOf, shapes } from './v2/tpl-light-dusk.ts';
import { drawWindow } from './v2/tpl-windows-dress.ts';
import { attachGain } from './v2/light-shade.ts';
import { drawFinishSets, holdFinishTools } from './v2/surfaces-sets.ts';
import { isTimbered } from './v2/finishfix-home.ts';
import { repairShellSteps, repairs } from './v2/finishfix-shell.ts';
import { earthFooting } from './v2/finishfix-recorded.ts';
import { cladFace } from './v2/finishfix-wood.ts';
import { fitGlow, glowItems, settleGlow } from './v2/glow.ts';
import { attachGlow } from './v2/glow-shade.ts';
import { brandLight, dressRooms, ownLights } from './gen/brands-dress.ts';
import { drawHeld, finerIn } from './v2/tpl-shops-held.ts';
import { dressUp, upSigned } from './climb/uptenants-signs.ts';
import { fixKey, fixture } from './gen/brands-fixtures.ts';
import { dyeBuilt, dyeKey } from './fix/eateries-dye.ts';
import { clamp, inPoly, inset, rCenter, rd, rw, segDist, type Rect } from './geom.ts';
import { KINDS, isCirculation, type FloorTex, type KindDef } from './kinds.ts';
import { clearViews } from './fix/clutter-views.ts';
import { Pushes } from './fix/clutter-push.ts';
import { laySills } from './fix/walls-sill.ts';
import { drawPanel } from './ewperf/cause-seat-door.ts';
import { Instances } from './instances.ts';
import { clearLeaves } from './fix/clutter-leaves.ts';
import { Views } from './blur/surfaces-views.ts';
import { suiteDoor } from './climb/suites.ts';
import { dressSuites } from './climb/suites-signs.ts';
import type { Library } from './library.ts';
import { isVehicle } from './indoor-cars.ts';
import { finishedCeiling } from './fix/ceilings-lower.ts';
import { rampLink } from './fix/garages-deck.ts';
import { deckDrawn } from './fix/drawn-apart.ts';
import { deckCap, deckWall, drawDecks, finishDecks, isDeckRoom, lightDecks, roofDeck, sideDeck, wallDeck } from './fix/garages-draw.ts';
import { IndoorCars } from './indoor-cars-draw.ts';
import { poolFinish } from './fix/gyms-pools.ts';
import { Pools } from './fix/gyms-pools-draw.ts';
import { Mesher, rgb, shade, type Mat, type UV } from './mesher.ts';
import { model } from './models.ts';
import { Face, SPACING, bay, coffers, cornice, disc, divide, dome, drapes, gridOf, hangingBanner, joists, lamp, leads, panelling, pilaster, sconce, skylight, surround, trusses, woody } from './ornament.ts';
import { HALF, floorLabel, type Door, type PLink, type Plan, type PRoom } from './plan.ts';
import { Sight } from './sight.ts';
import { drawLeaves, frameOf } from './v2/doors-draw.ts';
import { drawFront, unsigned } from './v2/doors-front.ts';
import { linkDoor } from './v2/doors-plan.ts';
import { keepsLiftDoor } from './climb/lift-door.ts';
import { addFronts } from './v2/rule-openings-swing.ts';
import { LightMap, type Fixture, type Occluder } from './lightmap.ts';
import { trimFace } from './fix/walls-trim.ts';
import { lightTexture, woven, type Surfaces } from './surfaces.ts';
import { markExit, markLink } from './portal-marks.ts';
import type { Role } from './venue.ts';
import { bandIn, drawBand } from './wall-finishes.ts';
import { backSeams, capEnds, corners } from './fix/walls-corners.ts';

const FLOORS: Record<FloorTex, Mat> = { wood: 'floor_wood', plank: 'floor_wood', court: 'floor_wood', tile: 'floor_tile', vinyl: 'floor_tile', checker: 'floor_tile', carpet: 'floor_carpet', rubber: 'floor_carpet', terrazzo: 'floor_terrazzo', marble: 'floor_terrazzo', concrete: 'concrete' };
const WALLS: Record<KindDef['wall'], Mat> = { paint: 'wall_paint', block: 'wall_paint', tile: 'floor_tile', brick: 'brick', panel: 'wood', concrete: 'concrete' };
const hex = (s?: string) => (typeof s === 'string' && /^#?[0-9a-f]{6}$/i.test(s) ? parseInt(s.replace('#', ''), 16) : undefined);
const brand = (biz: Business | undefined, accent?: number, own = false): [number, number] =>
  own && accent !== undefined ? [accent, 0xf6f2ea] : [hex(biz?.sign?.background) ?? accent ?? 0x1c2c48, hex(biz?.sign?.color) ?? 0xf2f2f0];

const RESEARCHED: Partial<Record<FloorTex | KindDef['wall'] | KindDef['ceiling'], string>> = { court: 'maple_sport_floor', marble: 'marble', checker: 'checker_tile', vinyl: 'vinyl_tile', block: 'painted_block', panel: 'wood_panel', open: 'exposed_structure', rubber: 'rubber_floor' };

const NEUTRAL: Partial<Record<Mat, number>> = { floor_carpet: 0x6a6870, floor_wood: 0xa07a56, floor_tile: 0xd0ccc4, brick: 0xc08a78, wood: 0xb08a64, stone: 0xd0c4ac, concrete: 0xa8a6a0, fabric: 0x6e6058 };

function finish(r: PRoom, L: InteriorLayout, i: number, own: Surfaces['surface'], venue: Surfaces['venue']): Finish {
  const d = KINDS[r.kind], src = r.src, f = (src.finish && L.finishes?.[src.finish]) || {}, look = r.look ?? {};
  const out: Finish = { floor: FLOORS[d.floor], fc: d.floorColor, wall: WALLS[d.wall], wc: d.wallColor, ceil: d.ceiling, rc: 0xe4e2dc, trim: 0x5a5048, wainscot: d.wainscot, look };
  if (['living', 'bedroom', 'apartment', 'lounge', 'office'].includes(r.kind)) out.wc = [d.wallColor, 0xd6dcd8, 0xe4d6c4, 0xd4d8e0, 0xe8e4dc][(i * 7 + r.i * 3) % 5];
  const fl = (look.floor || src.floorMaterial || f.floor || '').toLowerCase();
  if (fl) {
    const map: [RegExp, Mat, number | 0][] = [[/carpet|cork|tatami/, 'floor_carpet', 0], [/rubber/, 'floor_carpet', 0x3a3c40], [/turf|grass/, 'floor_carpet', 0x3e7a3a], [/plank|wood|parquet|laminate|maple/, 'floor_wood', /maple/.test(fl) ? 0xd1a46a : 0],
      [/terrazzo|epoxy/, 'floor_terrazzo', 0xcfc6b4], [/marble|travertine|stone|limestone/, 'floor_terrazzo', 0xd8d4cc], [/granite|slate/, 'floor_tile', 0x6a6a6c], [/quarry/, 'floor_tile', 0x9a5a44],
      [/concrete/, 'concrete', /polish/.test(fl) ? 0xb4b0a8 : 0x9a9892], [/tile|vinyl|lino|ceramic/, 'floor_tile', 0]];
    const hit = map.find(([re]) => re.test(fl));
    if (hit) { out.fc = hit[2] || (hit[1] === out.floor ? out.fc : NEUTRAL[hit[1]] ?? out.fc); out.floor = hit[1]; }
  }
  const wl = (look.wall || src.wallMaterial || f.wall || '').toLowerCase(), wc = look.wc ?? hex(src.wallColor) ?? hex(f.wallColor);
  if (wc) out.wc = wc;
  if (wl) {
    const m: Mat = /brick/.test(wl) ? 'brick' : /wood|plank|slat|wainscot/.test(wl) ? 'wood' : /tile|glazed/.test(wl) ? 'floor_tile' : /stone|travertine|marble|granite/.test(wl) ? 'stone' : /^concrete/.test(wl) ? 'concrete' : /acoustic|fabric|padded/.test(wl) ? 'fabric' : 'wall_paint';
    if (!/glass/.test(wl)) { out.wall = m; if (!wc && m !== WALLS[d.wall]) out.wc = NEUTRAL[m] ?? 0xe0dcd4; }
  }
  const cl = (look.ceiling || src.ceilingMaterial || f.ceiling || '').toLowerCase();
  if (cl) out.ceil = /sky|glass|open_to/.test(cl) ? 'sky' : /painted_concrete/.test(cl) ? 'plain' : /exposed|concrete|metal/.test(cl) ? 'open' : /dome/.test(cl) && r.h >= 7 ? 'dome' : /coffer|ornate|vault|dome/.test(cl) ? 'coffer' : /beam/.test(cl) ? 'beam' : /plaster|drywall|paint/.test(cl) && !/acoustic/.test(cl) ? 'plain' : 'tile';
  if (d.warm > 0.6 || r.src.unit) out.trim = out.wall === 'brick' ? 0x2a2420 : 0xe8e4dc;
  const textured = (m: Mat) => m === 'brick' || m === 'floor_tile' || m === 'wood';
  if (textured(out.wall)) out.wainscot = undefined;
  const pick = (role: Role, given: string | undefined, usual: string, styled: boolean, plain = '', recolour = false) =>
    venue({ role, kind: r.kind, raw: src.kind, given: (given || '').toLowerCase(), usual, styled, vary: r.i, room: r, plain, recolour });
  const name = fl || RESEARCHED[d.floor] || (d.floor === 'concrete' ? (r.kind === 'concourse' || r.kind === 'lobby' ? 'polished_concrete' : 'sealed_concrete') : '');
  const vf = pick('floor', src.floorMaterial || f.floor, RESEARCHED[d.floor] ?? FLOORS[d.floor], !!(look.floor || look.weave || look.fc !== undefined), look.weave ? '' : name, look.fc !== undefined);
  const wn = wl || RESEARCHED[d.wall] || (d.wall === 'tile' ? 'tile' : '');
  const ws = pick('wall', src.wallMaterial || f.wall, RESEARCHED[d.wall] ?? WALLS[d.wall], !!(look.wall || look.wc !== undefined), wn, look.wc !== undefined);
  if (vf) { out.floor = vf.mat; out.fc = vf.tint ? look.fc ?? out.fc : 0xffffff; }
  else if (look.weave) { out.floor = woven(look.weave, look.fc ?? out.fc, look.fc2 ?? shade(look.fc ?? out.fc, 1.6)); out.fc = 0xffffff; out.turned = look.weave === 'checker'; }
  else if (look.fc !== undefined) out.fc = look.fc;
  if (ws) {
    out.wall = ws.mat;
    if (!ws.tint) { out.wc = 0xffffff; out.wainscot = undefined; }
  }
  const exposed = out.ceil === 'open' ? (d.light < 0.9 || r.kind === 'cafe' || r.kind === 'bar' ? 0x2e2c2a : 0x8a8884) : 0xe4e2dc;
  const deep = out.ceil === 'coffer' && (cl === 'deep_coffer' || r.h > 5.5);
  const cn = cl || RESEARCHED[d.ceiling] || '';
  const cs = out.ceil === 'sky' || out.ceil === 'dome' || deep ? undefined
    : pick('ceiling', src.ceilingMaterial || f.ceiling, d.ceiling === 'tile' ? 'ceiling_tile' : d.ceiling === 'plain' ? 'wall_paint' : 'exposed_structure', !!(look.ceiling || look.cc !== undefined)) ?? own(cn, look.cc !== undefined);
  out.rc = look.cc ?? exposed;
  if (cs) { out.roof = cs.mat; out.rc = cs.tint ? look.cc ?? 0xe4e2dc : 0xffffff; }
  else if (out.ceil === 'coffer') out.roof = 'wall_paint';
  if (out.ceil === 'sky') { out.roof = 'sky'; out.rc = 0xc4d8ec; }
  out.deep = out.ceil === 'coffer' && !cs && r.area > 12;
  if (look.trim !== undefined) out.trim = look.trim;
  if (look.wainscot !== undefined) out.wainscot = look.wainscot || undefined;
  out.lamp = look.lamp ?? (out.ceil === 'dome' ? 'ring' : out.ceil === 'coffer' && d.warm >= 0.5 && cs ? 'drum' : undefined);
  if (out.ceil === 'sky') out.lamp = undefined;
  return out;
}

function triangulate(p: Polygon) {
  const rings = p.map((r) => r.map(([x, z]) => new THREE.Vector2(x, z)));
  const tris = THREE.ShapeUtils.triangulateShape(rings[0], rings.slice(1));
  return { pts: rings.flat(), tris };
}
function cap(M: Mesher, m: Mat, col: number, p: Polygon, y: number, down = false, turned = false) {
  const { pts, tris } = triangulate(p), b = M.buf(m), c = rgb(col);
  const base = b.n;
  for (const q of pts) M.vert(b, q.x, y, q.y, 0, down ? -1 : 1, 0, turned ? (q.x + q.y) * 0.7071 : q.x, turned ? (q.x - q.y) * 0.7071 : -q.y, c);
  for (const [i, j, k] of tris) {
    const A = pts[i], B = pts[j], C = pts[k], up = (B.x - A.x) * (C.y - A.y) - (B.y - A.y) * (C.x - A.x) < 0;
    if (up !== down) b.idx.push(base + i, base + j, base + k); else b.idx.push(base + i, base + k, base + j);
  }
}

export interface HomeDoor { at: XZ; n: XZ; label: string }
export interface BuildOpts { ctx: Ctx; plan: Plan; layout: InteriorLayout; y: number; surf: Surfaces; lib: Library; atlas: Atlas; tenant: (id: string) => Business | undefined; stairs: Stair[]; homes: HomeDoor[]; trim?: Trim;   part?: { rooms: Set<number>; bounds: Rect } }
export interface Built {
  group: THREE.Group;
  lamps: { x: number; y: number; z: number; color: number; power: number; range: number; room: number }[];
  tiles: { g: THREE.Group; x: number; z: number; r: number }[];
  rebuildFurniture(): void;
  update(): void;
  dispose(): void;
}

export const roofOf = (f: Finish): Mat => f.roof ?? (f.ceil === 'tile' ? 'ceiling_tile' : f.ceil === 'open' ? 'concrete' : 'wall_paint');

export function finishesOf(o: Pick<BuildOpts, 'ctx' | 'plan' | 'layout' | 'surf' | 'tenant'> & { trim?: BuildOpts['trim']; part?: BuildOpts['part'] }, building = false) { const g = finishing(o, building); for (;;) { const s = g.next(); if (s.done) return s.value; } }
export function* finishing(o: Pick<BuildOpts, 'ctx' | 'plan' | 'layout' | 'surf' | 'tenant'> & { trim?: BuildOpts['trim']; part?: BuildOpts['part'] }, building = false) {
  const { ctx, plan, layout, surf } = o;
  surf.prepare(ctx, layout.buildingId, plan.rooms, o.tenant);

  const seed = [...layout.buildingId].reduce((s, c) => (s * 31 + c.charCodeAt(0)) % 9973, plan.floor.level + 10);
  const lot = [...layout.buildingId].reduce((s, c) => (s * 31 + c.charCodeAt(0)) | 0, 7);
  const usual = (r: PRoom) => finish(r, layout, seed, (n, re) => surf.surface(n, re), (need) => surf.venue(need) ?? surf.variant(need, lot));
  const finishFor: Stage['finishFor'] = (r, look) => usual({ ...r, look });
  if (building) holdFinishTools(surf, o.trim);
  const fin: Finish[] = [], one = (r: PRoom) => { const f = finishedCeiling(r, r.src.space ? refit(r, usual(r), surf, finishFor) : usual(r), finishFor); return building ? v2Finish(plan, r, f, finishFor) : f; };
  for (const r of plan.rooms) { fin.push(one(r)); yield; }
  if (building && !o.part) fitGlow(plan, fin);
  yield;
  const accents = plan.rooms.map((r) => (r.src.space?.accents ? wallAccents(r, fin[r.i], { plan, surf, finishFor }) : null));
  for (const r of plan.rooms) { const h = hallOfStair(plan, r); if (h) { const f = fin[h.i]; fin[r.i] = { ...f, look: fin[r.i].look, ceil: f.ceil === 'dome' || f.ceil === 'sky' ? 'plain' : f.ceil, roof: f.ceil === 'sky' ? undefined : f.roof }; } }
  for (const r of plan.rooms) fin[r.i] = poolFinish(r, fin[r.i], layout.finishes?.[r.src.finish ?? '']);
  finishDecks(plan, fin, surf);
  if (building) fillRuns(plan, fin);
  return { seed, usual, finishFor, fin, accents };
}

export interface BuildAhead { solids: Pick<Ctx['physics'], 'addStatic' | 'addTrimesh' | 'remove'> & Held; eye?: THREE.Camera; models?: Instances;   goods?(k: Mat): void; wait?: Promise<void> }

export function build(o: BuildOpts): Built {
  const steps = building(o);
  for (;;) { const s = steps.next(); if (s.done) return s.value; }
}

export function* building(o: BuildOpts, ahead?: BuildAhead): Generator<void, Built> {
  const flights = liveFlights(o.plan, o.stairs, o.layout.floors.length);
  if (flights !== o.stairs) o = { ...o, stairs: flights };
  const group = new THREE.Group();
  const world = o.part ? ahead?.solids ?? o.ctx.physics : noteStack(group, noteSolids(o.plan, o.y, ahead?.solids ?? o.ctx.physics));
  const { ctx, plan, layout, surf, lib, atlas, trim } = o, H = plan.height, fr = plan.frame, low = ctx.config.quality === 'low';
  group.name = `interior:${layout.buildingId}`;
  group.position.set(fr.ox, o.y, fr.oz); group.rotation.y = fr.angle; group.updateMatrixWorld(true);
  const W = (x: number, y: number, z: number) => { const [a, b] = fr.toWorld(x, z); return { x: a, y: o.y + y, z: b }; };
  const cols: RAPIER.Collider[] = [];
  let ups: Rect[] = [];
  let fcols: RAPIER.Collider[] = [];
  let slabbed = false, walling = false;
  const kept = !o.part && (laidOn(plan).length > 0 || hasTall(plan.floor) || !!coredOf(plan.floor));
  if (kept) resetSolids(plan);
  const forgets = new Map<RAPIER.Collider, () => void>();
  const box = (list: RAPIER.Collider[], x: number, y0: number, z: number, w: number, h: number, d: number, yaw: number, grp: number = GROUP.static, kind = 'interior') => {
    if (slabbed && tallBlocks(plan, x, z)) return;
    if (slabbed && y0 < 0) { const up = aboveUnder(plan, x, z, y0, h, w, d, yaw); if (!up) return; [y0, h] = up; }
    if (!ups.some((r) => x >= r.x0 - 0.2 && x <= r.x1 + 0.2 && z >= r.z0 - 0.2 && z <= r.z1 + 0.2)) { const top = lidTop(plan.floor); if (y0 + h > top) { y0 = Math.min(y0, top - 0.02); h = top - y0; } }
    const add = (u: number, v: number, e: number, k: number, r: number) => {
      if (walling) noteWall(plan, u, y0, v, e, h, k, r);
      const c = W(u, y0 + h / 2, v), a = (r + fr.angle) / 2;
      const made = world.addStatic(RAPIER.ColliderDesc.cuboid(Math.max(e, 0.02) / 2, Math.max(h, 0.02) / 2, Math.max(k, 0.02) / 2).setTranslation(c.x, c.y, c.z).setRotation({ x: 0, y: Math.sin(a), z: 0, w: Math.cos(a) }), { kind, ref: layout.buildingId }, grp);
      list.push(made);
      if (kept && list === cols && kind === 'interior') forgets.set(made, noteSolid(plan, u, y0, v, e, h, k, r));
    };
    if (slabbed && y0 + h > 0.1) solidBeside(plan, x, z, w, d, yaw, add); else add(x, z, w, d, yaw);
  };

  const solid = (list: RAPIER.Collider[], x: number, y0: number, z: number, w: number, h: number, d: number, yaw: number, grp: number = GROUP.static, kind = 'interior') =>
    clearSolid(plan, x, y0, z, w, h, d, yaw, (a, b, c, e, g, k, r) => box(list, a, b, c, e, g, k, r, grp, kind));

  clearWalks(plan);
  holdLid(plan);
  raiseHanging(plan, lib.chosen);
  if (lidOn(plan.floor) || lowOn(plan.floor).length) plan.items = underWalkLid(plan, plan.items);
  const walkLid = lidded(plan.floor) ? lidOn(plan.floor)!.clear : Infinity;
  const { seed, usual, finishFor, fin, accents } = yield* finishing(o, true);
  drumFinish(plan, fin);
  yield;
  clearStairs(plan);
  const M = new Mesher(), lamps: Built['lamps'] = [], swings = new Swings(o, group);
  const boards = repairs(o, !o.part && !!v2Floor(plan));
  const fixtures: Fixture[] = [];
  const lightCol = (k: KindDef) => new THREE.Color().setRGB(1, 0.93 - k.warm * 0.12, 0.86 - k.warm * 0.3);
  const top = Math.min(walkLid, Math.max(H, ...plan.rooms.map((r) => r.h))), hOf = (i: number) => (i < 0 ? 0 : plan.rooms[i].h);

  const bandOf = (r: PRoom, f: (typeof fin)[number]) => bandIn(surf.band(f.wall), f.wall, f.wc, hex(r.src.wallColor) ?? hex(layout.finishes?.[r.src.finish ?? '']?.wallColor), r.h, f.look);

  const [bx, bz] = rCenter(plan.bounds);
  const climbs = stairSlabs(ctx, plan, o.y, ahead?.solids, climbSet(ctx, plan, layout, [], o.y, ahead?.solids)), slabAt = inset(plan.bounds, -2), put = (x: number, y0: number, z: number, w: number, h: number, d: number, yaw: number, grp?: number, kind?: string) => solid(cols, x, y0, z, w, h, d, yaw, grp, kind);
  ups = climbs.ups;
  climbs.slab(o.part ? put : layFloor(plan, put), slabAt, -1, 1, false);
  climbs.slab(put, slabAt, top, 0.5, true);
  slabbed = true;
  const cutRoof = !lidOn(plan.floor)?.under && laidOn(plan).some((l) => !l.w.up);
  if (top > H || cutRoof) {
    const vs: number[] = [], ix: number[] = [];
    for (const r of plan.rooms) {
      if (r.h >= top && !cutRoof) continue;
      for (const q of climbs.unders(r)) {
        const { pts, tris } = triangulate(q), o0 = vs.length / 3;
        for (const p of pts) { const c = W(p.x, Math.min(r.h, walkLid), p.y); vs.push(c.x, c.y, c.z); }
        for (const t of tris) ix.push(o0 + t[0], o0 + t[1], o0 + t[2]);
      }
    }
    if (ix.length) cols.push(world.addTrimesh(new Float32Array(vs), new Uint32Array(ix), { kind: 'interior', ref: layout.buildingId }));
  }

  laySills(M, plan);
  for (const w of plan.walls) if (w.gap) {
    const own = plan.roomAt((w.a[0] + w.b[0]) / 2 - w.dz * 0.3, (w.a[1] + w.b[1]) / 2 + w.dx * 0.3) === w.left ? 1 : -1, f = fin[own > 0 ? w.left : w.right] ?? fin[0];
    M.place(w.a[0], 0, w.a[1], Math.atan2(-w.dz, w.dx));
    M.quad(f.floor, f.fc, [0, -0.004, w.gap], [w.len, 0, 0], [0, 0, -2 * w.gap]);
    M.quad('wall_paint', 0xe4e2dc, [0, Math.max(hOf(w.left), hOf(w.right)) + 0.004, -w.gap], [w.len, 0, 0], [0, 0, 2 * w.gap]);
    M.place();
  }

  const late: { sign?: Stage['sign']; crowd?: (ri: number, p: XZ, rad: number, y0: number) => boolean } = {};
  const anyStage: Stage | null = layout.looks || v2Floor(plan) ? {
    o, plan, M, surf, lib, atlas, low, fin, fixtures, lamps, W, finishFor,
    cap: (m, col, p, at, down) => { M.place(); for (const q of cutWells(plan, p, !!down)) cap(M, m, col, q, at, down); },
    sign: (...a) => late.sign?.(...a), crowd: (r, p, rad, y0) => late.crowd?.(r.i, p, rad, y0) ?? false,
    solid: (x, y0, z, w, h, d, yaw) => { if ((y0 < walkLid || ups.some((r) => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1)) && !solidOnWalk(plan, x, z, y0, h) && !solidOnStair(plan, x, z)) solid(cols, x, y0, z, w, h, d, yaw); },
  } : null;
  const stage = layout.looks ? anyStage : null;
  const safely = (fn: () => void) => { try { fn(); } catch (err) { console.warn('[interiors] looks', err); } M.place(); };
  const toneOf = (r: PRoom) => v2Light(plan, r, mood(r.src.space?.light, lightCol(KINDS[r.kind]), r.look?.classic || (r.src.kind === 'stage' && r.faces) ? Math.max(1, KINDS[r.kind].light) : KINDS[r.kind].light));

  const only = o.part?.rooms;
  for (const r of plan.rooms) {
    if (only && !only.has(r.i)) continue;
    yield;
    const f = fin[r.i], d = KINDS[r.kind], H = r.h;
    if (walkedIn(plan, r)) {
      for (const q of openedFor(plan, r, r.poly, false)) cap(M, f.floor, f.fc, q, 0, false, f.turned);
      for (const q of openedFor(plan, r, deckCap(plan, r, true), true)) cap(M, roofOf(f), f.rc, q, H, true);
    } else {
      for (const q of cutWells(plan, wellOf(plan, r) ? pavilionFloor(plan, r) : climbs.of(r) ? opened(r.poly, climbs.of(r), false) : deckCap(plan, r, false) !== r.poly ? deckCap(plan, r, false) : floorOf(plan, layout, o.stairs, r), false)) cap(M, f.floor, f.fc, q, 0, false, f.turned);
      for (const q of cutWells(plan, opened(deckCap(plan, r, true), climbs.of(r), true), true)) cap(M, roofOf(f), f.rc, q, H, true);
    }
    const open = (laidOn(plan).some((l) => !l.w.up) && inHall(plan, r)) || stairHoles(plan, true, r.i).length > 0 || [...sunkCuts(plan), ...lowCuts(plan).map((q) => q.r)].some((q) => q.x0 < r.box.x1 && q.x1 > r.box.x0 && q.z0 < r.box.z1 && q.z1 > r.box.z0);
    if (r.kind === 'reserved' || roofDeck(M, plan, r, fixtures, lamps, W, low)) continue;
    let roofed: { lid: number } | null = null;
    if (stage && r.src.space && !open) safely(() => { roofed = fitShape(plan, M, () => ceiling(stage, r), null); });
    const vault = !roofed && !open && f.ceil === 'dome' ? fitShape(plan, M, () => dome(M, r, f.rc), null) : null;
    let cells: ReturnType<typeof trimCells> = null, beamed = !!roofed;
    if (trim && !roofed && !open && !r.src.space?.ceilingShape) {
      if (f.ceil === 'coffer' || trim.asked('coffer', r)) cells = (f.deep && trimCells(trim, 'coffer', r, gridOf(H))) || trimCells(trim, 'coffer', r, f.deep ? gridOf(H) / 2 : 0) || trimCells(trim, 'coffer', r);
      else if ((f.ceil === 'plain' && isPublic(r) && !r.look) || trim.asked('ceiling_panel', r)) cells = trimCells(trim, 'ceiling_panel', r);
      if (!cells && (f.deep || f.ceil === 'beam' || trim.asked('beam', r))) beamed = f.deep ? [true, false].map((up) => trimBeams(trim, r, gridOf(H), up, true)).some(Boolean) : trimBeams(trim, r, gridOf(H), rw(r.box) >= rd(r.box));
    }
    const lid = (roofed as { lid: number } | null)?.lid ?? H - (cells?.h ?? 0);
    if (open) beamed = true;
    if (f.deep && !cells && !beamed) coffers(M, r, f.rc, f.look.trim ?? 0xb89a68);
    if (f.ceil === 'beam' && !cells && !beamed) joists(M, r, f.look.trim !== undefined && woody(f.look.trim) ? f.look.trim : 0x6a4a30);
    if (f.ceil === 'sky' && !roofed && !open) fitShape(plan, M, () => skylight(M, r), undefined);
    if (roofed || open) {   }
    else if (f.ceil === 'open' && !low && (H > 4.2 && (H > 5 || r.look)) && r.area < 6000) trusses(M, r, r.look ? 0x2e3034 : 0x6a6c70);
    else if (f.ceil === 'open' && H > 5) for (let x = r.inner.x0 + 3; x < r.inner.x1 - 1; x += 6) M.box('metal', 0x6a6c70, x, H - 0.6, (r.inner.z0 + r.inner.z1) / 2, 0.3, 0.6, rd(r.inner), 't');

    let step = f.ceil === 'open' && H > 5 ? 7 : r.kind === 'bar' ? 4.5 : isCirculation(r.kind) ? 4.5 : d.warm >= 0.65 ? 4 : 3.2;
    if (f.lamp) step = SPACING[f.lamp] * clamp(H / 5, 1, 1.6) * (isCirculation(r.kind) && !r.look ? 1.4 : 1);
    const gridded = (f.deep || f.ceil === 'beam' || beamed) && (!!f.lamp || beamed), g = cells ? cells.g : gridded && !roofed ? gridOf(H) : step;
    const inner = r.inner, pts: XZ[] = [];
    const nx = Math.max(1, Math.round(rw(r.box) / (cells?.sx ?? g))), nz = Math.max(1, Math.round(rd(r.box) / (cells?.sz ?? g)));
    const sx = rw(r.box) / nx, sz = rd(r.box) / nz, size = clamp(H / 4.2, 0.85, 2);
    const every = Math.max(1, Math.round(step / g)), phase = (n: number) => ((n - 1) % every) >> 1;
    step = g * every;
    const reach = cells ? Math.max(sx, sz) / 2 - 0.05 : (f.lamp === 'track' ? 1.4 : f.lamp ? 0.5 * size : 0.5);
    if (vault) for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; pts.push([vault.x + Math.cos(a) * vault.R * 0.8, vault.z + Math.sin(a) * vault.R * 0.8]); }
    else for (let i = phase(nx); i < nx; i += every) for (let j = phase(nz); j < nz; j += every) {
      const x = r.box.x0 + (i + 0.5) * sx, z = r.box.z0 + (j + 0.5) * sz, e = Math.min(reach, 1);
      if (r.box === inner || [[1, 1], [-1, 1], [1, -1], [-1, -1]].every(([a, b]) => inPoly(r.poly, x + a * e, z + b * e))) pts.push([x, z]);
    }
    if (!pts.length) pts.push(rCenter(inner));
    if (climbs.of(r)) pts.splice(0, pts.length, ...lightsOff(climbs.of(r), pts));
    if (open) pts.splice(0, pts.length, ...lightsOffWalks(plan, r, pts));
    if (walkedIn(plan, r)) pts.splice(0, pts.length, ...lightsOffStairs(plan, r, pts));
    const keepEvery = Math.ceil(pts.length / (f.lamp ? 60 : 120));
    if (keepEvery > 1) pts.splice(0, pts.length, ...pts.filter((_, i) => i % keepEvery === 0));
    const long = rw(inner) >= rd(inner), col = r.src.space?.light ? toneOf(r).col : lightCol(d), glow = col.getHex();
    if (vault) { M.place(vault.x, 0, vault.z); lamp(M, 'ring', H - 1, glow, 2.2, !low); fixtures.push({ x: vault.x, z: vault.z, room: r.i, step: vault.R * 0.9 }); }
    const ownLamps = ownLights(r) || settleGlow(plan, r, f, pts, lid, !!cells || beamed || f.ceil === 'beam', !!roofed || !!vault) || plan.items.some((it) => it.ownLamp && it.room === r.i);
    const hung = ownLamps ? null : hangLights(plan, r, f, M, { lid, cells, beamed, roofed: !!roofed || !!vault, off: open ? (at) => lightsOffStairs(plan, r, lightsOffWalks(plan, r, at)) : climbs.of(r) && ((at) => lightsOff(climbs.of(r), at)) }, glow, low);
    if (hung) { pts.splice(0, pts.length, ...hung.at); step = hung.step; }
    pts.forEach(([x, z], i) => {
      M.place(x, 0, z, long ? 0 : Math.PI / 2);
      if (ownLamps || hung) {   }
      else if (f.lamp) lamp(M, f.lamp === 'track' && Math.min(sx, sz) < 2.7 ? 'pendant' : f.lamp, vault ? Math.max(vault.y + 1.5, Math.min(H - 1.5, 11)) : lid, glow, size, !low && pts.length < 30);
      else if (f.ceil === 'tile') { M.quad('glow', glow, [-0.6, H - 0.008, -0.3], [1.2, 0, 0], [0, 0, 0.6]); }
      else if (f.ceil === 'open') {
        const y = stripHeight(H, r.kind);
        M.box('metal', 0x222222, 0, y, 0, 1.4, 0.07, 0.16); M.quad('glow', glow, [-0.68, y - 0.003, -0.06], [1.36, 0, 0], [0, 0, 0.12]); M.box('metal', 0x222222, 0, y + 0.07, 0, 0.02, H - y - 0.07, 0.02, 'tb');
      } else if (f.ceil !== 'sky') {
        M.cyl('glow', glow, 0, lid - 0.08, 0, 0.22, 0.08);
        disc(M, 'glow', glow, 0, lid - 0.08, 0, 0.22, 10);
      }
      fixtures.push({ x, z, room: r.i, step: hung ? step : Math.max(step, sx, sz, vault ? vault.R * 0.9 : 0) * Math.sqrt(keepEvery) });
      if (pts.length < 4 ? i === 0 : i % 3 === 1) lamps.push({ ...W(x, Math.min(walkLid - 0.2, lowOn(plan.floor).length ? H - 0.2 : Infinity, Math.max(2.2, Math.min(H - 0.7, 6))), z), color: glow, power: 2 * (r.src.space?.light ? toneOf(r).power : r.look && r.kind === 'theater' ? 1.2 : d.light), range: clamp(H * 2.6, 7, 20), room: r.i });
    });
    if (f.look.banner && !low && H >= 3.4) {
      const L = Math.max(rw(inner), rd(inner)), S = Math.min(rw(inner), rd(inner)), n = clamp(Math.floor(L / 10), 1, 5), bw = clamp((H - 2.9) * 0.5, 0.5, 1.8), [cx, cz] = rCenter(inner);
      for (let i = 0; i < n; i++) for (const off of S > 14 ? [-S / 4, S / 4] : [S * 0.3]) {
        const t = ((i + 0.5) / n - 0.5) * L, hangAt = Math.min(H - clamp(H * 0.1, 0.3, 1.8), 3.2 + bw / 0.6 + Math.max(0, H - 8) * 0.4);
        M.place(long ? cx + t : cx + off, 0, long ? cz + off : cz + t, long ? Math.PI / 2 : 0);
        hangingBanner(M, atlas.decal('banner'), hangAt, bw, H);
      }
    }
    M.place();
  }

  const glassDoor = (r: PRoom) => ['classroom', 'lab', 'computer_lab', 'stairs', 'meeting'].includes(r.kind);
  const plate = (uv: UV, x: number, y: number, z: number, nx: number, nz: number, w: number, h: number, depth = 0.02) => {
    M.place(x, y, z, yawFromDir(nx, nz));
    M.box('paint', 0x303034, 0, -0.015, -depth / 2, w + 0.03, h + 0.03, depth);
    M.quad('sign', 0xffffff, [w / 2, 0, -depth - 0.004], [-w, 0, 0], [0, h, 0], uv);
    M.place();
  };
  const sign: typeof plate = (uv, x, y, z, nx, nz, w, h, depth = 0.02) => { const p = fittedSign(plan, x, y, z, nx, nz, w, h, depth); if (p) plate(uv, p.x, p.y, p.z, nx, nz, p.w, p.h, depth); };
  let nSigns = 0;
  yield;
  const way = wayfinder(o);
  const label = signText;

  const byRoom = plan.rooms.map((): Item[] => []);
  for (const it of plan.items) if (it.h > 0.2) byRoom[it.room]?.push(it);
  const crowd = (ri: number, p: XZ, rad: number, y0: number) => byRoom[ri].some((it) => it.y + it.h > y0 && Math.hypot(it.x - p[0], it.z - p[1]) < rad + Math.min(Math.max(it.w, it.d), 4) * 0.45);

  late.sign = plate; late.crowd = crowd;

  const openEnds = new Set<XZ>();
  for (const w of plan.walls) for (const c of w.cuts) { if (c.t0 < 0.2) openEnds.add(w.a); if (c.t1 > w.len - 0.2) openEnds.add(w.b); }
  noteWalls(plan);
  const C = corners(plan, o.homes.length ? new Set() : openEnds);
  for (const w of plan.walls) {
    if (only && !only.has(w.left) && !only.has(w.right)) continue;
    yield;
    const yaw = Math.atan2(-w.dz, w.dx), ext = w.left < 0 || w.right < 0;
    const H = Math.max(hOf(w.left), hOf(w.right));
    const sealedL = w.left >= 0 && plan.rooms[w.left].kind === 'reserved', sealedR = w.right >= 0 && plan.rooms[w.right].kind === 'reserved';
    let z0 = -HALF, z1 = HALF;
    if (ext) [z0, z1] = outerDepth(plan, w);
    else if (sealedL) { z0 = -HALF; z1 = 0.06; } else if (sealedR) { z0 = -0.06; z1 = HALF; }
    const dep = z1 - z0, zc = (z0 + z1) / 2;
    const at = (t: number, off = 0): XZ => [w.a[0] + w.dx * t - w.dz * off, w.a[1] + w.dz * t + w.dx * off];
    walling = true;
    for (const [a, b] of plan.solids(w).flatMap(([a, b]) => tallSpans(plan, w, a, b, zc))) { const c = at((a + b) / 2, zc); solid(cols, c[0], 0, c[1], b - a + (ext ? 0.04 : 0), H, dep, yaw); }
    walling = false;
    const cuts = drawnCuts(w).sort((p, q) => p.t0 - q.t0);
    const spans: [number, number, number, number][] = [];
    const lap = (p: XZ) => (ext ? 0.05 : sealedL || sealedR ? 0 : openEnds.has(p) ? C.lap(w, p) : HALF);
    let t = -lap(w.a);
    for (const c of raisedCuts(plan, w, cuts)) {
      const t0 = Math.max(c.t0, t);
      if (c.t1 <= t0) continue;
      if (t0 > t) spans.push([t, t0, 0, H]);
      if (c.y0 > 0) spans.push([t0, c.t1, 0, c.y0]);
      if (c.y1 < H - 0.01) spans.push([t0, c.t1, c.y1, H]);
      t = c.t1;
    }
    const end = w.len + lap(w.b);
    if (end > t) spans.push([t, end, 0, H]);
    const clear1 = (a: number, b: number) => a > 0 && b < w.len && !cuts.some((c) => c.t0 < b && c.t1 > a);
    M.place(w.a[0], 0, w.a[1], yaw);
    for (const sg of [1, -1]) {
      const ri = sg > 0 ? w.left : w.right;
      if (ri < 0 || plan.rooms[ri].kind === 'reserved' || wallDeck(M, plan, plan.rooms[ri], w, spans, sg > 0 ? z1 : z0, sg)) continue;
      const f = accents[ri]?.get(w) ?? fin[ri], zf = sg > 0 ? z1 : z0, room = plan.rooms[ri], R = room.h, L = f.look, F = new Face(M, zf, sg);
      const face = (m: Mat, c: number, a: number, b: number, y0: number, y1: number, off = 0, k0 = 1, k1 = 1) => (m === 'wood' && boards ? cladFace(F, 'board', c, a, b, y0, y1, off, k0, k1) : F.flat(m, c, a, b, y0, y1, off, k0, k1));
      let under = R - 0.4;
      const K = trim && trimFace(plan, trim, room, w, yaw, zf, sg), fancy = !!K && (isPublic(room) || !!L.classic), old = !!K && trim!.familyIn(room) === 'historic';
      const band = bandOf(room, f), plain = f.wall === 'wall_paint';
      for (const [a, b, y0, full] of splitSpans(plan, w, spans)) {
        const y1 = Math.min(full, R);
        if (y1 <= y0) continue;
        const foot = y0 < 0.01 ? footOf(plan, w, sg, a, b) : 0;
        const lo = y0 < 0.01 && !foot, hi = y1 > R - 0.01;
        let y = y0;
        if (foot) lineWall(F, f, a, b, y1, foot, band);
        if (band) drawBand(F, band, R, a, b, y0, y1);
        else {
          if (lo) { const q = Math.min(y1, 0.6); face(f.wall, f.wc, a, b, y, q, 0, 0.72, 1); y = q; }
          const tp = hi && y1 - y > 0.5 ? y1 - 0.5 : y1;
          face(f.wall, f.wc, a, b, y, tp); face(f.wall, f.wc, a, b, tp, y1, 0, 1, 0.8);
        }
        const ca = Math.max(a, ext ? 0 : C.from(w, sg)), cb = Math.min(b, ext ? w.len : C.to(w, sg));
        const clad = K && lo && hi && (trim!.asked('wall_panel', room) || (fancy && plain && room.kind !== 'corridor' && R <= 5 && !L.bays && L.accent === undefined)) ? K.run('wall_panel', ca, cb, 0, { tall: R }) : null;
        const based = clad || (K && lo && (f.wall === 'wall_paint' || trim!.asked('baseboard', room)) && K.run('baseboard', ca, cb, 0));
        if (lo && !based) M.box(L.trim !== undefined && woody(f.trim) ? 'wood' : 'paint', f.trim, (a + b) / 2, 0, zf + sg * 0.008, b - a, L.trim !== undefined ? 0.16 : 0.11, 0.016, 'b');
        const dado = !clad && !band && K && lo && y1 > 1.4 && ((f.wainscot && plain) || (L.rail !== undefined && old && fancy) || trim!.asked('wainscot', room)) ? K.run('wainscot', ca, cb, 0) : null;
        if (!clad && !dado && !band && lo && f.wainscot && y1 > 1.1 && L.wainscot) panelling(F, a, b, f.wainscot);
        else if (!clad && !dado && !band && lo && f.wainscot && y1 > 1) { const wm: Mat = (f.wainscot >> 16) - (f.wainscot & 255) > 40 ? 'wood' : 'paint'; face(wm, f.wainscot, a, b, 0.1, 0.95, 0.004); M.box(wm, shade(f.wainscot, 1.1), (a + b) / 2, 0.95, zf + sg * 0.015, b - a, 0.04, 0.03); }
        const railed = clad || dado || band || (K && lo && y1 > 1.4 && (L.rail !== undefined || trim!.asked('chair_rail', room)) && K.run('chair_rail', ca, cb, 0.95));
        if (lo && L.rail !== undefined && y1 > 1.1 && !railed) F.run(woody(L.rail) ? 'wood' : 'paint', L.rail, a, b, 0.95, 0.08, 0.03);
        if (L.accent !== undefined && R > 2.9 && hi) {
          const yb = R - clamp(R * 0.16, 0.45, 0.8);
          F.flat('paint', L.accent, a, b, Math.max(y0, yb), R, 0.004, 1, 0.85);
          if (L.accent === NAVY && L.banner) F.flat('paint', ORANGE, a, b, Math.max(y0, yb - 0.1), yb, 0.004);
        }
        const crown = K && hi && (L.classic ? R > 2.8 : ((old ? fancy : trim!.owes('cornice', room)) && plain && R >= 3.2 && room.kind !== 'corridor' && L.accent === undefined && !room.look) || trim!.asked('cornice', room)) ? K.run('cornice', ca, cb, R, { hang: true, max: R - y0 }) : null;
        if (crown) under = R - crown.h;
        else if (L.classic && !low && hi && y0 < R - 0.54 * clamp(R / 4, 0.8, 2.6)) under = R - cornice(F, Math.max(a, 0), Math.min(b, w.len), R, f.trim, f.rc === 0xffffff ? 0xe4dccb : f.rc);
      }
      if (K && !room.look && w.len > 6 && (trim!.asked('pilaster', room) || (fancy && old && w.len > 9 && room.area > 60))) {
        const { n, step } = divide(w.len, 4.5);
        for (let i = 1; i < n; i++) if (clear1(i * step - 0.7, i * step + 0.7) && !crowd(ri, at(i * step, zf + sg * 0.2), 0.3, 0.6) && !overWell(plan, at(i * step, zf + sg * 0.2), 0.5)) K.post('pilaster', i * step, under, 1);
      }
      if (low || w.len < 3 || !room.look) continue;
      if (L.classic && w.len > 5) {
        const { n, step } = divide(w.len, R > 6 ? 4.4 : 4.2), pw = clamp(R * 0.1, 0.36, 0.9);
        for (let i = 1; i < n; i++) {
          const tm = i * step, p = at(tm, zf + sg * 0.2);
          if (!clear1(tm - pw / 2 - (L.drape !== undefined ? 0.55 : 0.25), tm + pw / 2 + (L.drape !== undefined ? 0.55 : 0.25)) || crowd(ri, p, 0.1, 1.2) || overWell(plan, p, 0.6)) continue;
          const dd = K?.post('pilaster', tm, Math.min(under, R), pw + 0.4) ?? pilaster(F, tm, Math.min(under, R - 0.4), R, L.trim ?? 0xd8ccb4);
          if (L.sconce) sconce(F, tm, clamp(R * 0.5, 2, 3.2), dd);
        }
      } else if (L.sconce) {
        for (let tm = 2; tm < w.len - 1.5; tm += 5) if (clear1(tm - 0.5, tm + 0.5) && !crowd(ri, at(tm, 0.2 * sg), 0.3, 1.7)) sconce(F, tm, 2.1, 0);
      }
      if (L.bays && R > 5) {
        const { n, step } = divide(w.len, 4.6), c = L.frame ?? 0xeee6d4;
        for (let i = 0; i < n; i++) {
          const tm = (i + 0.5) * step, pane = 0x3a4650;
          if (clear1(tm - 1.6, tm + 1.6) && !crowd(ri, at(tm, zf + sg * 0.3), 0.8, 1) && !overWell(plan, at(tm, zf + sg * 0.3), 1.6)) bay(F, tm, 0, 1.7, 2.9, c, pane, true);
          if (w.len > 3.2) for (const sh of step > 4 ? [-1, 1] : [0]) bay(F, tm + sh, 3.75, 1.15, Math.min(2, R - 4.3), c, pane, false);
        }
        F.run('stone', 0xd8ccb4, 0, w.len, 3.35, 0.18, 0.08);
        F.run('stone', 0xd8ccb4, 0, w.len, R - 0.4, 0.4, 0.2);
      }
    }
    const sr = ext ? Math.max(w.left, w.right) : hOf(w.left) >= hOf(w.right) ? w.left : w.right, sideBand = bandOf(plan.rooms[sr], fin[sr]), sideFinish = sideBand ? { ...fin[sr], wall: 'wall_paint' as Mat, wc: sideBand.above } : fin[sr];
    const doorAt = (mid: number) => plan.doors.find((d) => d.wall === w && Math.abs((d.at[0] - w.a[0]) * w.dx + (d.at[1] - w.a[1]) * w.dz - mid) < 0.05);
    const named = (d: Door) => {
      if (misplaced(plan, d, o.tenant)) return false;
      if (suiteDoor(plan, d) || upSigned(o, d)) return false;
      const A = plan.rooms[d.a], B = plan.rooms[d.b];
      if (!hasSign(A) && A.kind !== 'restroom') return false;
      return !!B && nSigns < 160 && !way.owns(d) && !isCirculation(A.kind) && !!(A.src.name || A.src.number || (A.src.tenant && o.tenant(A.src.tenant)) || A.kind === 'restroom') && !(A.src.unit && A.src.unit === B.src.unit) && namesDoor(plan, d);
    };
    const wide = (d: Door, mid: number, cw: number) => {
      const R = signableRoom(plan.rooms[d.a]), sg = R.i === w.left ? 1 : -1, biz = R.src.tenant ? o.tenant(R.src.tenant) : undefined;
      const lid = plan.rooms[d.b].h, sh = clamp(lid - d.h - 0.1, 0.26, 0.45), sw = Math.min(Math.max(cw, 1.4), sh * 6), p = at(mid, -sg * HALF);
      sign(atlas.label(label(R.src.name ?? biz?.name ?? R.label), ...brand(biz, R.look?.accent), Math.round(sw / sh)), p[0], Math.min(d.h + 0.06, lid - sh - 0.05), p[1], w.dz * sg, -w.dx * sg, sw, sh, 0.05);
      nSigns++;
    };
    const storefront = (d: Door) => { const A = plan.rooms[d.a]; return !!A.src.tenant && !!o.tenant(A.src.tenant) && plan.rooms[d.b].src.tenant !== A.src.tenant; };
    for (const c of cuts) {
      if (isFilled(c)) continue;
      M.place(w.a[0], 0, w.a[1], yaw);
      const cw = c.t1 - c.t0, mid = (c.t0 + c.t1) / 2;
      const ci = cuts.indexOf(c), side = Math.min(c.t0 - (ci ? (cuts[ci - 1].t1 + c.t0) / 2 : 0), (cuts[ci + 1] ? (cuts[ci + 1].t0 + c.t1) / 2 : w.len) - c.t1);
      let rim = 0, head = 0;
      const cased = (ri: number, sg: number) => {
        const R = plan.rooms[ri];
        if (whole || sunk) return true;
        if (!trim || !R || isDeckRoom(plan, ri) || sealedL || sealedR || side < 0.05) return false;
        const role = c.kind === 'window' ? 'window_surround' : 'door_surround';
        const grand = !!R.look?.classic || trim.familyIn(R) === 'historic';
        if (!trim.asked(role, R) && ((c.kind === 'open' && !(R.look?.bays || (grand && (R.look?.classic || isPublic(R))))) || (c.kind === 'window' && !grand && !trim.owes(role, R)))) return false;
        const k = new TrimFace(trim, R, w.a[0], w.a[1], yaw, sg > 0 ? z1 : z0, sg).frame(role, c.t0, c.t1, c.y0, c.y1, side, R.h - c.y1);
        if (k) { rim = Math.max(rim, k.rim); head = Math.max(head, k.top); }
        return !!k;
      };
      let whole = false;
      const sunk = c.kind === 'exit' ? sunkBy(plan, c) : 0, tall = sunk ? tallOf(plan, c) : c.y1;
      if (sunk) { M.place(w.a[0], -sunk, w.a[1], yaw); lowerExit(M, c, sunk, tall, z0, z1, w.left >= 0 ? 1 : -1, sideFinish.wall, sideFinish.wc); }
      if (trim && c.kind === 'door' && !ext && !deckWall(plan, w) && !sealedL && !sealedR && !w.gap && side > 0.05) {
        const A = plan.rooms[w.left], B = plan.rooms[w.right], R = trim.of('door_surround', A).length ? A : B;
        const suite = trim.asked('door_surround', R) || ([A, B].every((q) => !['stairs', 'lab', 'computer_lab', 'elevator'].includes(q.kind)) && trim.of('door_surround', A).length > 0 && trim.of('door_surround', B).length > 0);
        const f = suite ? trim.through('door_surround', R, cw, c.y1) : null;
        if (f) {
          const [fw, fh] = dims(f);
          if ((fw - cw) / 2 <= side + 0.03 && fh <= Math.min(A.h, B.h) + 0.03) {
            const q = at(mid, zc);
            trim.put(f, R.i, q[0], 0, q[1], yaw);
            whole = true; rim = (fw - cw) / 2; head = Math.max(0.01, fh - c.y1);
          }
        }
      }
      if (cw < w.len - 0.3 && !low && c.kind !== 'window' && !isEdge(c)) for (const [ri, sg] of [[w.left, 1], [w.right, -1]]) {
        const R = plan.rooms[ri], F = new Face(M, sg > 0 ? z1 : z0, sg);
        if (!(R?.look && R.faces?.door.wall === w && cw > 5) && cased(ri, sg)) continue;
        if (!R?.look) continue;
        if (R.faces?.door.wall === w && R.src.kind !== 'stage' && cw > 5) {
          const cloth = R.look.drape ?? 0x6a1a22, edge = R.look.frame ?? 0xc8b090, room = R.h - c.y1, fr2 = Math.min(0.5, room);
          if (fr2 > 0.1) {
            F.bar('paint', edge, c.t0 - 0.5, c.t1 + 0.5, c.y1, fr2, 0.25);
            if (fr2 >= 0.4) F.bar('paint', 0xc09a58, c.t0 - 0.6, c.t1 + 0.6, c.y1 + fr2, 0.12, 0.35);
          }
          F.bar('paint', edge, c.t0 - 0.5, c.t0, 0, c.y1, 0.2); F.bar('paint', edge, c.t1, c.t1 + 0.5, 0, c.y1, 0.2);
          const vh = clamp(c.y1 * 0.13, 0.4, 1.4), k = Math.round(cw / 0.4);
          for (let i = 0; i < k; i++) F.bar('fabric', shade(cloth, i % 2 ? 0.8 : 1.05), c.t0 + (i * cw) / k, c.t0 + ((i + 1) * cw) / k, c.y1 - vh, vh, i % 2 ? 0.08 : 0.14, -0.2);
          F.bar('fabric', 0xb09050, c.t0, c.t1, c.y1 - vh - 0.06, 0.08, 0.16, -0.2);
          continue;
        }
        if (R.look.frame !== undefined && (c.kind !== 'open' || R.look.classic || R.look.bays) && R.h - c.y1 > 0.15) surround(F, c.t0, c.t1, 0, c.y1, R.look.frame, !!(R.look.classic || R.look.rail) && cw < 4.5, R.h - c.y1);
      }
      if (c.kind === 'open') {
        if (c.y1 < H - 0.01 || cw < w.len - 0.05) {
          for (const q of [c.t0 - 0.005, c.t1 + 0.005]) if (q > 0.01 && q < w.len - 0.01) M.box(sideFinish.wall, sideFinish.wc, q, 0, zc, 0.01, c.y1, dep, 'tb');
          if (c.y1 < H - 0.01) M.quad(sideFinish.wall, sideFinish.wc, [c.t0, c.y1, z0], [cw, 0, 0], [0, 0, dep]);
        }
        const d = doorAt(mid);
        if (d && named(d) && storefront(d)) wide(d, mid, cw);
        continue;
      }
      if (c.kind === 'window') {
        if (sideDeck(M, plan, w, c, z0, z1, low)) continue;
        const L = sideFinish.look, wh = c.y1 - c.y0, fc = L.frame ?? (sideFinish.trim === 0xe8e4dc ? 0xe8e6e0 : 0x4a4a4c), sg = w.left >= 0 ? 1 : -1, zm = zc;
        if (!low && (L.classic || L.drape !== undefined)) {
          const F = new Face(M, sg > 0 ? z1 : z0, sg);
          if (!cased(Math.max(w.left, w.right), sg) && L.classic) surround(F, c.t0, c.t1, c.y0, c.y1, L.trim ?? fc, true, H - c.y1);
          if (L.drape !== undefined && cw < 6 && c.t0 > 0.3 && c.t1 < w.len - 0.3 && !overWell(plan, at(mid, sg * 0.3), cw / 2 + 0.6)) drapes(F, c.t0, c.t1, Math.min(c.y1 + 0.2, H - 0.54 * clamp(H / 4, 0.8, 2.6) - 0.15), L.drape);
        }
        if (!(L.classic || L.drape !== undefined)) cased(Math.max(w.left, w.right), sg);
        M.box('paint', sideFinish.wc, mid, c.y0 - 0.02, zm, cw, 0.02, dep, 'b');
        M.box('paint', shade(sideFinish.wc, 0.9), mid, c.y1, zm, cw, 0.02, dep, 't');
        for (const q of [c.t0 + 0.01, c.t1 - 0.01]) M.box('paint', sideFinish.wc, q, c.y0, zm, 0.02, wh, dep, 'tb');
        if (drawWindow(M, plan, w, c, sideFinish, side, low, rim, head)) continue;
        M.box('paint', fc, mid, c.y1 - 0.05, zm, cw, 0.05, 0.08); M.box('paint', fc, mid, c.y0, zm, cw, 0.05, 0.08);
        const n = Math.max(1, Math.round(cw / 1.3));
        for (let i = 0; i <= n; i++) M.box('paint', fc, c.t0 + 0.025 + (i / n) * (cw - 0.05), c.y0, zm, i % n ? 0.04 : 0.05, wh, 0.07, 'tb');
        if (wh > 3) for (let y = 1.6; y < wh - 0.5; y += 1.6) M.box('paint', fc, mid, c.y0 + y, zm, cw, 0.08, 0.08);
        else if (!low && cw < 2.8 && L.classic) for (const k of [0.25, 0.5, 0.75]) { M.box('paint', fc, mid, c.y0 + wh * k, zm, cw, k === 0.5 ? 0.05 : 0.025, 0.04); if (cw < 2) M.box('paint', fc, c.t0 + cw * k, c.y0, zm, 0.025, wh, 0.04, 'tb'); }
        else if (!low && cw < 2) M.box('paint', fc, mid, c.y0 + wh * 0.55, zm, cw, 0.035, 0.06);
        if (L.stained) leads(new Face(M, zm, sg), c.t0, c.t1, c.y0, c.y1, 0.02, Math.floor(c.t0 / 4));
        M.box('paint', 0xd8d4cc, mid, c.y0 - 0.03, (sg > 0 ? z1 : z0) + sg * 0.03, cw + 0.1, 0.04, 0.07);
        M.quad('glass', 0xffffff, [sg > 0 ? c.t0 : c.t1, c.y0, zm], [sg * cw, 0, 0], [0, wh, 0]);
        const rk = plan.rooms[Math.max(w.left, w.right)].kind;
        if ((rk === 'bedroom' || rk === 'living' || rk === 'apartment' || rk === 'dining_room') && !low && !overWell(plan, at(mid, sg * 0.3), cw / 2)) for (const q of [c.t0 - 0.05, c.t1 + 0.05]) M.box('fabric', 0x9a8a78, q, 0.08, sg * 0.08, 0.35, c.y1 + 0.05, 0.05);
        continue;
      }
      const tc = frameOf(plan, doorAt(mid), (!ext || sideFinish.look.classic ? sideFinish.look.frame : undefined) ?? (ext ? 0x3a3c40 : KINDS[plan.rooms[Math.max(w.left, w.right)].kind].warm > 0.6 ? 0xe4e0d8 : 0x5e5044));
      if (!whole) for (const q of [c.t0 + 0.03, c.t1 - 0.03]) M.box('paint', tc, q, 0, zc, 0.06, tall, head ? dep : dep + 0.04, 'tb');
      if (sunk > 0) { const q = at(mid, exitStop(plan, w, w.left >= 0 ? 1 : -1)); solid(cols, q[0], -sunk, q[1], cw, sunk, 0.3, yaw); }
      if (sunk) head += tall - c.y1 - sunk;
      if (!whole) M.box('paint', tc, mid, tall - 0.06, zc, cw, 0.07, head ? dep : dep + 0.04);
      if (c.kind === 'exit') {
        const sg = w.left >= 0 ? 1 : -1, n = cw > 1.7 ? 2 : 1, lw = (cw - 0.12) / n;
        if (!sunk) drawPanel(M, c, zc, sg, n, !!sideFinish.look.classic && sideFinish.look.frame !== undefined);
        for (let i = drawFront(M, plan, doorAt(mid), sunk < 0 ? { ...c, y1: tall } : c, zc, sg) ? n : 0; i < n; i++) {
          const x = c.t0 + 0.06 + (i + 0.5) * lw;
          for (const q of [-1, 1]) M.box('metal', 0x6a6c70, x + q * (lw / 2 - 0.05), 0, zc, 0.1, tall - 0.06, 0.05);
          M.box('metal', 0x6a6c70, x, 0, zc, lw, 0.25, 0.05); M.box('metal', 0x6a6c70, x, tall - 0.16, zc, lw, 0.1, 0.05); M.box('metal', 0xb0b0b0, x, 1, zc + sg * 0.08, lw - 0.2, 0.05, 0.05);
          if (sideFinish.look.classic && sideFinish.look.frame !== undefined) {
            M.box('wood', 0x5a3a24, x, 0, zc, lw, 0.9, 0.06); for (const q of [-1, 1]) M.box('wood', 0x5a3a24, x + q * (lw / 2 - 0.07), 0, zc, 0.14, tall - 0.06, 0.07);
            M.box('wood', 0x5a3a24, x, 1.5, zc, lw, 0.05, 0.05); M.box('wood', 0x5a3a24, x, 0.9, zc, 0.05, tall - 1, 0.05);
          }
          M.quad('glass', 0xffffff, [sg > 0 ? x - lw / 2 : x + lw / 2, 0.25, zc], [sg * lw, 0, 0], [0, tall - 0.4, 0]);
        }
        const p = at(mid), q = at(mid, exitStop(plan, w, sg));
        markExit(plan, at(mid, zc), [-w.dz * sg, w.dx * sg], cw - 0.12, tall - 0.06, n, !!sideFinish.look.classic && sideFinish.look.frame !== undefined);
        solid(cols, q[0], 0, q[1], cw, H, 0.3, yaw);
        if (!way.owns('exit') && !unsigned(plan, doorAt(mid)) && !noExitSign(plan.rooms[Math.max(w.left, w.right)])) sign(atlas.label('EXIT', 0xc01818, 0xffffff, 2.4), p[0], Math.min(tall + head + 0.08, H - 0.26), p[1], -w.dz * sg, w.dx * sg, 0.5, 0.21, 0.06);
        continue;
      }
      const door = doorAt(mid);
      if (!door) continue;
      const R = plan.rooms[door.a], sg = R.i === w.left ? 1 : -1;
      const steel = deckWall(plan, w);
      const lc = R.kind === 'stairs' || R.kind === 'mechanical' || R.kind === 'storage' ? 0x6a7078 : [0x8a6040, 0xa07c58, 0x6e4c34][seed % 3], n = cw > 1.9 ? 2 : 1, lw = Math.min((cw - 0.12) / n, 1.1), zf = sg > 0 ? z1 : z0;
      for (let i = swings.hang(door, c, lc) || drawLeaves(M, trim, plan, door, lc, glassDoor) ? n : 0; i < n; i++) {
        const j = jamb(o.stairs, stairRect, R, at, c.t0 + 0.04, c.t1 - 0.04, i, n, zf, sg, lw), x = j ? c.t1 - 0.04 : c.t0 + 0.04, lz = zf + (sg * lw) / 2;
        if (j < 0) continue;
        if (!inPoly(R.poly, ...at(x, zf + sg * lw))) continue;
        if (overPit(plan, layout, o.stairs, R, at(x, zf), at(x, zf + sg * lw)) || blocksClimb(climbs.of(R), at(x, zf), at(x, zf + sg * lw)) || blocksWalk(plan, at(x, zf), at(x, zf + sg * lw)) || blocksStair(plan, at(x, zf), at(x, zf + sg * lw))) continue;
        const leaf = trim && !steel ? trim.leaf(R, glassDoor(R), lw, c.y1 - 0.08) : null;
        if (leaf) {
          const q = at(x + (j ? -1 : 1) * Math.min(0.06, dims(leaf)[2] / 2), lz);
          trim!.put(leaf, R.i, q[0], 0.01, q[1], yaw + (sg > 0 ? Math.PI / 2 : -Math.PI / 2));
          continue;
        }
        M.box(steel || R.kind === 'stairs' ? 'paint' : 'wood', steel ? 0x6a7078 : lc, x, 0.01, lz, 0.045, c.y1 - 0.08, lw);
        M.box('metal', 0xb8b8b8, x, 1.0, zf + sg * (lw - 0.1), 0.16, 0.03, 0.12);
        if (glassDoor(R)) M.box('gloss', 0x20262c, x, 1.2, lz, 0.05, 0.7, 0.2);
      }
      if (!named(door) || (steel && (R.kind === 'stairs' || R.kind === 'elevator'))) continue;
      const plate = fillPlate(plan, R);
      if (plate !== undefined) {
        if (!plate) continue;
        const pw = Math.min(0.4, 0.16 + plate.length * 0.06), need = pw / 2 + 0.12 + rim, right = w.len - c.t1, left = c.t0;
        const side = right >= need * 2 ? c.t1 + need : left >= need * 2 ? c.t0 - need : null;
        const p = at(side ?? mid, -sg * HALF), lid = plan.rooms[door.b].h;
        sign(atlas.label(plate, 0x3a3632, 0xf2f2f0, 2), p[0], side === null ? Math.min(door.h + 0.08, lid - 0.2) : 1.5, p[1], w.dz * sg, -w.dx * sg, pw, pw / 2);
        nSigns++;
        continue;
      }
      if (storefront(door) || w.len - cw < 1.2) { wide(door, mid, cw); continue; }
      const Q = signableRoom(R), m = Q.src.number ? [Q.label, Q.label.replace(Q.src.number, '').trim(), Q.src.number] : /^(.*?)\s+(B?\d{1,4}[A-Z]?)$/.exec(Q.label);
      const gapT = Math.max(0.38, rim + 0.3), tt = c.t1 + gapT + 0.32 < w.len ? c.t1 + gapT : c.t0 - gapT, p = at(tt, -sg * HALF), uv = m ? atlas.label(m[2], 0x1c2c48, 0xf2f2f0, 2.4, label(m[1] || KINDS[R.kind].label, 20)) : atlas.label(label(Q.label, 20), 0x1c2c48, 0xf2f2f0, 2.6);
      sign(uv, p[0], 1.5, p[1], w.dz * sg, -w.dx * sg, 0.46, m ? 0.19 : 0.18);
      nSigns++;
    }
    M.place();
  }
  if (!o.homes.length) { capEnds(M, plan, C, fin, bandOf); backSeams(M, plan, fin); }

  const onFace = (x: number, z: number, n: XZ) => M.place(x, 0, z, yawFromDir(n[0], n[1]));
  const front = (m: Mat, c: number, x: number, y: number, off: number, w: number, h: number, uv?: UV) => M.quad(m, c, [x + w / 2, y, -off], [-w, 0, 0], [0, h, 0], uv);
  if (!o.homes.length) clearLeaves(plan, M, trim);
  const here = floorLabel(plan.floor);
  if (!o.homes.length) clearViews(plan, M, trim);
  const heading = (l: PLink) => (l.up && l.down ? 'Up & down' : l.up ? `Up to ${fillLeads(plan, l, 'up') ?? floorLabel(layout.floors[plan.index + 1])}` : `Down to ${fillLeads(plan, l, 'down') ?? floorLabel(layout.floors[plan.index - 1])}`);
  const faceNear = (r: PRoom, p: XZ, need: number) => {
    let best: { x: number; z: number; n: XZ; d: number } | null = null;
    for (const w of r.walls) {
      if (w.len < need) continue;
      const q = segDist(p[0], p[1], w.a, w.b), t = clamp(q.t * w.len, need / 2, w.len - need / 2);
      if (w.cuts.some((c) => c.t0 < t + need / 2 && c.t1 > t - need / 2) || (best && q.d >= best.d)) continue;
      const sg = w.left === r.i ? 1 : -1, off = w.left < 0 || w.right < 0 ? 0 : HALF;
      if (overWell(plan, [w.a[0] + w.dx * t - w.dz * sg * 0.3, w.a[1] + w.dz * t + w.dx * sg * 0.3], need / 2)) continue;
      best = { x: w.a[0] + w.dx * t - w.dz * sg * off, z: w.a[1] + w.dz * t + w.dx * sg * off, n: [-w.dz * sg, w.dx * sg], d: q.d };
    }
    return best;
  };
  for (const s of o.stairs) {
    if (only && !only.has(s.link.room)) continue;
    if (wellOf(plan, plan.rooms[s.link.room]) || walkedIn(plan, plan.rooms[s.link.room])) continue;
    yield;
    const grand = !!hallOfStair(plan, plan.rooms[s.link.room]), oak = grand && /oak|wood/i.test(plan.rooms[s.link.room].src.name ?? ''), body: Mat = oak ? 'wood' : grand ? 'stone' : 'paint';
    const n = Math.max(4, Math.round(s.rise / 0.17)), run = s.run / n, rise = s.rise / n, step = oak ? 0x9a6c44 : grand ? 0xd8d0c0 : 0x9c9a94, fx = -Math.sin(s.yaw), fz = -Math.cos(s.yaw);
    M.place(s.o[0], 0, s.o[1], s.yaw);
    const well = plan.rooms[s.link.room], climb = climbs.of(well);
    if (climb) { drawClimb(M, climb, fin[well.i].wall, fin[well.i].wc, fin[well.i].rc, boards && isTimbered(plan, well.i) ? undefined : trim); climbs.solid(climb, put, cols); }
    const down = !!climb || drawDown(M, plan, layout, o.stairs, s, fin[well.i].wall, fin[well.i].wc), own = down || drawSwitchback(M, plan, s, body, step, trim), up1 = down ? { whole: true, tread: 0, stepped: false, railed: true } : trim && trimFlight(trim, s, well, { x: 0, y: 0, z: 0, rise: s.rise, steps: n, rails: s.rise + 1.1 < H ? [-1, 1].map((k) => k * (s.w / 2 - 0.05)) : [] });
    for (let i = 0; i < n && !up1?.whole; i++) {
      if (up1?.stepped) { M.box(body, shade(step, 0.8), 0, 0, -(i + 0.5) * run, s.w - 0.02, Math.max(0, (i + 1) * rise - up1.tread), run, 'b'); continue; }
      M.box(body, step, 0, 0, -(i + 0.5) * run, s.w, (i + 1) * rise, run, 'b'); M.box('paint', 0x4a4a4a, 0, (i + 1) * rise, -i * run - 0.04, s.w, 0.005, 0.08, 'b');
    }
    for (const k of up1?.railed ? [] : [-1, 1]) {
      const x = k * (s.w / 2 - 0.03);
      M.rod('metal', 0xb0b0b0, [x, 0.95, 0], [x, Math.min(H - 0.1, s.rise + 0.9), -s.run], 0.05);
      M.box('metal', 0xb0b0b0, x, 0, 0, 0.05, 0.95, 0.05);
      M.box('metal', 0x8a8a8a, x, s.rise, -s.run + 0.05, 0.04, Math.min(0.9, H - s.rise), 0.04);
    }
    const span = s.w + s.back, total = s.run + s.half;
    if (s.back && !own) {
      M.box(body, step, s.back / 2, 0, -s.run - s.half / 2, span, s.rise, s.half, 'b');
      const m2 = Math.max(1, Math.min(n, Math.floor((H - s.rise) / rise))), up2 = trim && trimFlight(trim, s, well, { x: s.back, y: s.rise, z: -s.run, back: true, rise: m2 * rise, steps: m2, rails: [] });
      if (trim && s.rise + 1 < H) {
        trimRail(trim, s, well, -s.w / 2, -s.run, -s.w / 2, -s.run - s.half, s.rise);
        trimRail(trim, s, well, span - s.w / 2, -s.run, span - s.w / 2, -s.run - s.half, s.rise);
      }
      for (let i = 0; i < n; i++) {
        const top = Math.min(H, s.rise + (i + 1) * rise);
        if (up2?.stepped && i < m2) continue;
        M.box(body, shade(step, 0.92), s.back, top - rise - 0.15, -s.run + (i + 0.5) * run, s.w, rise + 0.15, run);
      }
      M.rod('metal', 0xb0b0b0, [s.back - s.w / 2 + 0.03, Math.min(H - 0.05, s.rise + 0.9), -s.run], [s.back - s.w / 2 + 0.03, H - 0.05, -s.run * (1 - clamp((H - s.rise - 0.9) / s.rise, 0.05, 1))], 0.05);
    }
    if (!own) drawHead(M, plan, s, body, step);
    if (!climb) solid(cols, s.o[0] + fx * total / 2 - fz * s.back / 2, 0, s.o[1] + fz * total / 2 + fx * s.back / 2, span, Math.max(1.2, s.rise), total, s.yaw, GROUP.prop);
    const r = plan.rooms[s.link.room], f = faceNear(r, [s.at[0] - fz * 3, s.at[1] + fx * 3], 1.3) ?? faceNear(r, [s.at[0] + fz * 3, s.at[1] - fx * 3], 1.1);
    const uv = atlas.label(label(here, 16), 0x1c2c48, 0xffffff, 2.5, label(heading(s.link), 24));
    if (f) sign(uv, f.x, 1.6, f.z, f.n[0], f.n[1], 0.9, 0.36, 0.03);
    else { const g = faceNear(r, [s.o[0] + fx * 20, s.o[1] + fz * 20], 1.1); if (g) sign(uv, g.x, H - 0.6, g.z, g.n[0], g.n[1], 0.9, 0.36, 0.03); }
  }
  for (const l of plan.links) {
    if ((only && !only.has(l.room)) || (!l.up && !l.down)) continue;
    if (drawLiftFront(M, l, (a) => atlas.label(label(here, 16), 0x111111, 0xffb040, a), (x, z, w, h, d, yaw) => solid(cols, x, 0, z, w, h, d, yaw))) continue;
    if ((o.stairs.some((s) => s.link.room === l.room) && !keepsLiftDoor(l)) || rampLink(plan, l)) continue;
    const r = plan.rooms[l.room];
    let f: { x: number; z: number; n: XZ } | null;
    if (r.kind === 'elevator' && r.doors[0]) {
      const n = inward(r.doors[0], r.i);
      f = liftFace(r, faceNear(r, [r.doors[0].at[0] + n[0] * 8, r.doors[0].at[1] + n[1] * 8], 1.6));
    } else f = faceNear(r, l.at, 2) ?? faceNear(r, l.spot, 1.4);
    f = linkDoor(l) ?? f;
    if (!f) continue;
    if (r.kind !== 'elevator') { const s = plan.spotNear(f.x + f.n[0], f.z + f.n[1], r.i, 3); if (s) { l.spot = s; l.n = f.n; } }
    onFace(f.x, f.z, f.n);
    const dh = Math.min(2.2, H - 0.45);
    markLink(l, [f.x, f.z], f.n, l.kind === 'elevator' ? 1.24 : 1.1, dh);
    const kitDoor = trim && l.kind !== 'ramp' ? trimDoor(trim, l.kind === 'elevator' ? 'elevator_door' : 'stair_door', r, f.x, f.z, yawFromDir(f.n[0], f.n[1]), l.kind === 'elevator' ? 1.5 : 1.2, dh + 0.1, H - 0.38) : null;
    if (kitDoor) {
      if (l.kind === 'elevator') front('sign', 0xffffff, 0, kitDoor.h + 0.06, 0.03, 0.76, 0.18, atlas.label(label(here, 16), 0x111111, 0xffb040, 4.2));
      else front('sign', 0xffffff, 0, kitDoor.h + 0.04, 0.02, 1.0, 0.32, atlas.label('Stairs', 0x1c2c48, 0xffffff, 3.1, label(heading(l), 24)));
    } else if (l.kind === 'elevator') {
      M.box('metal', 0x7a7c80, 0, 0, -0.02, 1.5, dh + 0.1, 0.04);
      for (const k of [-1, 1]) M.box('metal', 0xb8bcc0, k * 0.31, 0, -0.045, 0.6, dh, 0.02);
      M.box('metal', 0xc0c0c0, 0.95, 1.0, -0.015, 0.12, 0.25, 0.03); front('glow', 0xffc070, 0.95, 1.1, 0.033, 0.05, 0.05);
      M.box('paint', 0x111111, 0, dh + 0.13, -0.02, 0.8, 0.2, 0.04);
      front('sign', 0xffffff, 0, dh + 0.14, 0.045, 0.76, 0.18, atlas.label(label(here, 16), 0x111111, 0xffb040, 4.2));
    } else {
      M.box('paint', 0x5a6068, 0, 0, -0.03, 1.1, dh, 0.06); front('gloss', 0x202830, 0, 1.2, 0.065, 0.25, 0.7); M.box('metal', 0xb0b0b0, 0, 1.0, -0.09, 0.8, 0.05, 0.05);
      front('sign', 0xffffff, 0, dh + 0.06, 0.02, 1.0, 0.32, atlas.label(l.kind === 'ramp' ? 'Ramp' : 'Stairs', 0x1c2c48, 0xffffff, 3.1, label(heading(l), 24)));
    }
  }
  for (const h of o.homes) {
    onFace(h.at[0] + h.n[0] * HALF, h.at[1] + h.n[1] * HALF, h.n);
    M.box('paint', 0xe4e0d8, 0, 0, -0.02, 1.2, 2.2, 0.04); M.box('wood', 0x7a5230, 0, 0, -0.04, 1.04, 2.12, 0.05);
    M.ball('metal', 0xc9a54a, -0.4, 1.0, -0.1, 0.035);
    front('sign', 0xffffff, 0, 1.55, 0.07, 0.6, 0.24, atlas.label('HOME', 0x2a2420, 0xe8c878, 2.5, label(h.label, 22)));
  }

  yield;
  drawPavilions(o, { M, lamps, fixtures, W, solid: (...a) => solid(cols, ...a, GROUP.prop) });
  const lobby = sharedOf(plan) ? undefined : plan.rooms.find((r) => r.kind === 'lobby' && r.area > 25);
  if (stage) { safely(() => dressShell(stage)); safely(() => drawFeatures(stage)); }
  if (anyStage) { yield; drawFinishSets(anyStage, only); yield; yield* v2Drawing(plan, anyStage); }
  if (lobby && layout.name && !lobby.src.space?.signs && !signedRooms.has(lobby)) {
    const ex = lobby.doors.find((d) => d.kind === 'exit'), c = rCenter(lobby.inner);
    const f = faceNear(lobby, ex ? [ex.at[0] + ex.n[0] * 20, ex.at[1] + ex.n[1] * 20] : c, 3.4);
    const blocked = f && (plan.items.some((it) => Math.hypot(it.x - f.x, it.z - f.z) < 1.8 && (it.y > 0.5 || it.h > 1.4)) || plan.links.some((l) => Math.hypot(l.spot[0] - f.x, l.spot[1] - f.z) < 2.5));
    if (f && !blocked) sign(atlas.label(label(layout.name, 34), 0x13294b, 0xffffff, 6), f.x, Math.min(1.9, H - 0.7), f.z, f.n[0], f.n[1], 3, 0.5, 0.04);
  }

  let fronts = 0;
  for (const r of plan.rooms) {
    if (only && !only.has(r.i)) continue;
    if (!r.look?.signage || r.area < 20 || fronts > 24) continue;
    const biz = r.src.tenant ? o.tenant(r.src.tenant) : undefined, name = wallName(shopSign(r, undefined), biz?.name);
    const way = r.doors.find((d) => d.kind === 'exit') ?? r.doors[0];
    if (!name || !way || r.h < 2.8) continue;
    const n = inward(way, r.i), goal: XZ = [way.at[0] + n[0] * 30, way.at[1] + n[1] * 30];
    const [a0, a1] = brand(biz, r.look.accent, true);
    let spot: { x: number; z: number; n: XZ; len: number } | undefined, bs = Infinity;
    for (const w of r.walls) {
      if (w.len < 3.4) continue;
      const sg = w.left === r.i ? 1 : -1, off = w.left < 0 || w.right < 0 ? 0 : HALF;
      for (const k of [0.5, 0.3, 0.7]) {
        const t = clamp(k * w.len, 1.7, w.len - 1.7);
        if (w.cuts.some((c) => c.t0 < t + 1.6 && c.t1 > t - 1.6)) continue;
        const nn: XZ = [-w.dz * sg, w.dx * sg], x = w.a[0] + w.dx * t + nn[0] * off, z = w.a[1] + w.dz * t + nn[1] * off;
        const sc = Math.hypot(x - goal[0], z - goal[1]) - Math.min(w.len, 10) * 0.5 + (nn[0] * n[0] + nn[1] * n[1]) * 4;
        if (sc < bs && plan.roomAt(x + nn[0] * 2, z + nn[1] * 2) === r.i) { bs = sc; spot = { x, z, n: nn, len: w.len }; }
      }
    }
    if (!spot) continue;
    const sh = clamp(r.h * 0.14, 0.4, 0.8), y = r.look.accent !== undefined ? r.h - sh - 0.04 : r.h - sh - 0.3, sw = Math.min(spot.len - 1, sh * clamp(name.length * 0.62, 3, 8));
    const { x, z } = spot;
    if (byRoom[r.i].some((it) => it.y + it.h > y && Math.hypot(it.x - x, it.z - z) < sw / 2 + 0.3)) continue;
    sign(atlas.label(label(name, 30), a0, a1, Math.round((sw / sh) * 2) / 2), x, y, z, spot.n[0], spot.n[1], sw, sh, 0.03);
    fronts++;
  }
  M.place();
  yield;
  if (!only) dressUp(o, M);
  dressRooms(M, plan, atlas, low);
  if (!only) dressSuites(o, M, fin);
  if (!only) drawDecks(M, plan, layout, atlas, low);
  yield;
  if (!only) yield* way.dress(M, group, fin, fixtures);
  yield;
  const galleries = only ? { lit: [], fixtures: [], bounds: plan.bounds } : drawGalleries({ o, M, fin, low, cap, finish: (r) => usual({ ...r, i: -1 }) });
  if (!only) yield* clearDecorSteps(plan, M, group, trim);
  yield;
  if (!only) yield* repairShellSteps(M, o, boards);
  yield;
  if (!only) drawWells(plan, { M, fin, fixtures, trim, low, lamp: (x, y, z, room) => lamps.push({ ...W(x, y, z), color: 0xffe2c0, power: 1.6, range: 7, room }), under: (i) => { const b = bandOf(plan.rooms[i], fin[i]); return b && (b.pad ? { mat: 'wall_paint', col: b.above } : { mat: b.mat, col: b.colour }); } });
  slabbed = false;
  pushBeside(plan, M);
  const guard = (x: number, y0: number, z: number, w: number, h: number, d: number, yaw: number, grp?: number, kind?: string) => {
    const was = slabbed;
    slabbed = false;
    box(cols, x, y0, z, w, h, d, yaw, grp, kind);
    slabbed = was;
  };
  guardCuts(plan, M, fin, guard);
  resetGuards(plan);
  const edge = (a: XZ, b: XZ, out: XZ, h: number) => addGuard(plan, o.y, a, b, out, (u, v) => {
    const from = cols.length, dx = v[0] - u[0], dz = v[1] - u[1];
    guard((u[0] + v[0]) / 2, 0, (u[1] + v[1]) / 2, Math.hypot(dx, dz) + 0.05, h, 0.15, Math.atan2(-dz, dx), GROUP.static, 'interior');
    const made = cols.slice(from);
    return () => { for (const c of made) { world.remove(c); forgets.get(c)?.(); forgets.delete(c); const k = cols.indexOf(c); if (k >= 0) cols.splice(k, 1); } };
  });
  drawTall(plan, M, fin, put, lamps, fixtures, low, edge, guard);
  slabbed = true;
  flattenLid(plan, M, ups);
  drawWalks(plan, M, fin, put);
  if (kept) keepWalls(plan, M, edge);
  if (walkLid < Infinity) for (const q of lamps) q.y = Math.min(q.y, o.y + walkLid - 0.2);
  const stairMeshes: (() => void)[] = [];
  if (!only) buildStairs(plan, o.y, top, M, fin, group, (m, g) => { stairMeshes.push(() => surf.meshes(m, g)); }, world, layout.buildingId, cols);
  if (trim) for (const [k, list] of trim.placed) trim.placed.set(k, trimOffStairs(plan, trimOffWalks(plan, list)));
  if (only) surf.meshes(M, group);
  else for (const [k, b] of M.bufs) { if (isGoods(k) && k !== GLASS_MAT) { ahead?.goods?.(k); if (ahead?.wait) yield; yield* paintingGoods(k, !!ahead); } const one = new Mesher(); one.bufs.set(k, b); surf.meshes(one, group); yield; }
  for (const mesh of stairMeshes) mesh();
  if (!only) addFronts(plan, group);

  yield;
  const litRooms = plan.rooms.map((r) => {
    const { col: t, power: bright } = toneOf(r);
    return brandLight(r, { poly: r.poly, area: r.area, h: r.h, bright, tone: [t.r, t.g, t.b], skylit: fin[r.i].ceil === 'sky' });
  }).map((lit, i) => duskOf(plan, plan.rooms[i], lit));
  const shaped = !only && shapes(plan) ? layoutOf(plan, low, ctx.services.env) : undefined;
  yield;
  const light = new LightMap(o.part?.bounds ?? galleries.bounds, litRooms.concat(galleries.lit), fixtures.concat(galleries.fixtures), only ? [] : plan.windows, shaped, true);
  yield* light.later!; light.later = null;
  const G = light.G, map = lightTexture(light.data, G.w, G.h), daylit = plan.windows.length > 0 || fin.some((f) => f.ceil === 'sky');
  const gain = attachGain(map, light.gain, G.w, G.h);
  let baked = -1, drifted = ctx.time;
  lightDecks(light, plan);
  const nightNow = () => clamp(ctx.services.env?.night ?? 0, 0, 1);
  const paintLight = () => {
    baked = nightNow();
    const day = 1 - baked;
    surf.sky.value.setRGB(0.05 + 1.25 * day, 0.07 + 1.25 * day, 0.13 + 1.25 * day);
    light.paint(day);
    map.needsUpdate = true;
    if (gain) gain.needsUpdate = true;
  };
  if (!only) attachGlow(map, plan, G);
  group.userData.light = map;
  surf.setLight(map, fr.ox, fr.oz, fr.c, fr.s, G.x0, G.z0, G.w * G.cell, G.h * G.cell, o.y);
  yield;
  paintLight();
  const bake = function* (): Generator<void, void> {
    clearStairs(plan);
    const cast: Occluder[] = [];
    for (const it of plan.items) {
      if (it.y > 0.3 || it.kind === 'pool_basin' || !(it.solid || (it.seat && it.h > 0.3))) continue;
      const { x, z, yaw } = it;
      if (it.parts) {
        const c = Math.cos(yaw), s = Math.sin(yaw);
        for (const [px, pz, w, h, d] of it.parts) cast.push({ x: x + px * c + pz * s, z: z - px * s + pz * c, yaw, w, h, d, depth: 0.3 });
      } else if (it.kind === 'hoop') cast.push({ x: x + Math.sin(yaw) * (it.d / 2 - 0.5), z: z + Math.cos(yaw) * (it.d / 2 - 0.5), yaw, w: 1, h: 1.5, d: 1, depth: 0.4 });
      else cast.push({ x, z, yaw, w: Math.max(0.1, it.w - 0.1), h: it.h, d: Math.max(0.1, it.d - 0.1), depth: it.solid ? 0.5 : 0.25 });
    }
    yield* light.grounding(cast);
    yield;
    if (gain) paintLight();
    map.needsUpdate = true;
  };

  const tiles: Built['tiles'] = [], furn = new THREE.Group();
  group.add(furn);
  const models = new Map<string, Mesher>();
  const TILE = 40, range = low ? 32 : 48, sight = new Sight(plan);
  let inst: Instances | null = null, pushes: Pushes | null = null;
  const tops = only || o.homes.length ? null : keepOffFurniture(ctx.physics, plan, () => group.visible && ctx.services.player?.mode !== 'locked', true);
  const clear = () => {
    tops?.keep.clear();
    fcols.forEach((c) => world.remove(c)); fcols = [];
    inst?.dispose(); inst = null; pushes?.dispose();
    disposeGroup(furn); furn.clear(); tiles.length = 0;
  };
  const looks = new Map<THREE.Material, THREE.Material>();
  const look = (m: THREE.Material, common: THREE.Material) => { let k = looks.get(m); if (!k) looks.set(m, (k = surf.modelled(m, common))); return k; };
  yield;
  const posts = trim && trimPosts(trim, plan, trim.placed);
  yield;
  const dress = trim?.placed.size ? new Instances(trim.placed, 36, lib, sight, look) : null;
  group.userData.kit = trim?.placed;
  const views = new Views(lib);
  const pools = new Pools(o, fin, fixtures, low);
  if (dress) { dress.quiet = true; dress.asks = []; dress.group.name = 'trim-models'; group.add(dress.group); }
  const cars = new IndoorCars(ctx, plan, sight, group);
  yield;
  const panes = !only && v2Floor(plan) ? mirrors(plan, surf) : undefined;
  const furnishing = function* (): Generator<void, void> {
    clear(); clearWalks(plan, undefined, true); yield* bake(); yield; cars.sync(); yield;
    if (!only && !o.homes.length) fitGrid(plan);
    pushes = o.homes.length ? null : new Pushes(ctx, plan, o.y);
    const by = new Map<string, Item[]>(), real = new Map<string, Item[]>(), count = new Map<string, number>();
    let due = 0;
    for (const it of only ? [] : plan.items) {
      if (!(++due & 63)) yield;
      if (it.solid && it.kind === 'hoop') solid(fcols, it.x + Math.sin(it.yaw) * (it.d / 2 - 0.5), 0, it.z + Math.cos(it.yaw) * (it.d / 2 - 0.5), 1, 1.8, 1, it.yaw, GROUP.prop, 'interior_prop');
      else if (it.solid) {
        const from = fcols.length;
        if (it.parts) {
          const c = Math.cos(it.yaw), s = Math.sin(it.yaw);
          for (const [x, z, w, h, d] of it.parts) solid(fcols, it.x + x * c + z * s, it.y, it.z - x * s + z * c, w, h, d, it.yaw, h > 1.6 ? GROUP.static : GROUP.prop, 'interior_prop');
        } else solid(fcols, it.x, it.y, it.z, it.w, it.kind === 'stage' ? it.h : Math.max(it.h, 0.5), it.d, it.yaw, it.h > 1.6 ? GROUP.static : GROUP.prop, 'interior_prop');
        if (tops && keptOff(it)) for (let i = from; i < fcols.length; i++) tops.keep.add(fcols[i], o.y + (plan.rooms[it.room]?.h ?? plan.height));
      }
      if (posts?.has(it)) continue;
      if (isVehicle(it) || deckDrawn(it)) continue;
      if (pools.takes(it)) continue;
      if (it.model && !lib.broken.has(it.model)) { const l = real.get(it.model); if (l) l.push(it); else real.set(it.model, [it]); continue; }
      if (it.kind === CUSTOM) continue;
      const k = `${Math.floor(it.x / TILE)},${Math.floor(it.z / TILE)}`, l = by.get(k);
      if (l) l.push(it); else by.set(k, [it]);
      count.set(it.kind, (count.get(it.kind) ?? 0) + 1);
    }
    for (const it of only ? [] : itemsBeside(plan, underWalkLid(plan, glowItems(plan)))) if (it.model && !lib.broken.has(it.model) && !tallBlocks(plan, it.x, it.z) && !laidOn(plan).some((l) => !l.w.up && it.x > l.box.x0 && it.x < l.box.x1 && it.z > l.box.z0 && it.z < l.box.z1) && !sunkCuts(plan).some((q) => it.x > q.x0 && it.x < q.x1 && it.z > q.z0 && it.z < q.z1)) { const l = real.get(it.model); if (l) l.push(it); else real.set(it.model, [it]); }
    if (!only) drawHeld(plan);
    for (const [k, list] of by) {
      const g = new THREE.Group(), F = new Mesher();
      let reach = 0;
      for (const it of list) {
        if (!only) { yield; drawHeld(plan); }
        if (it.w > 30) reach = Math.max(reach, Math.hypot(it.w, it.d) / 2);
        const detail = count.get(it.kind)! < (low ? 12 : 400), tint = Math.abs(it.tint) % 12;
        const key = `${it.kind}|${it.w.toFixed(2)}|${it.h.toFixed(2)}|${it.d.toFixed(2)}|${tint}|${detail}|${fixKey(it)}${dyeKey(it)}${finerIn(it.room) ? '|fine' : ''}`;
        let m = models.get(key);
        if (!m) { m = new Mesher(); if (!fixture(m, { ...it, tint }, atlas, detail, low ? 0.5 : 1)) model(m, { ...it, tint }, atlas.decal, detail); dyeBuilt(m, it); models.set(key, m); }
        F.place(it.x, it.y, it.z, it.yaw); if (pushes) pushes.merge(it, F, m, g); else F.add(m);
      }
      yield;
      if (boards) earthFooting(F, plan); clipTall(plan, F); pushBeside(plan, F); flattenLid(plan, F, ups);
      if (only) surf.meshes(F, g);
      else for (const [k, b] of F.bufs) { yield; if (isGoods(k) && k !== GLASS_MAT) { ahead?.goods?.(k); if (ahead?.wait) yield; yield* paintingGoods(k, !!ahead); } const one = new Mesher(); one.bufs.set(k, b); surf.meshes(one, g); }
      furn.add(g); g.updateMatrixWorld(true);
      const [i, j] = k.split(',').map(Number), c = W((i + 0.5) * TILE, 0, (j + 0.5) * TILE);
      tiles.push({ g, x: c.x, z: c.z, r: TILE * 0.71 + reach });
    }
    yield;
    inst = new Instances(real, range, lib, sight, undefined, panes);
    inst.thrift = manyOwned(plan);
    inst.quiet = !!dress; if (dress) inst.asks = [];
    const shown = inst; pushes?.attach((it, x, z, yaw) => shown.shift(it, x, z, yaw));
    group.userData.pushes = pushes;
    furn.add(inst.group);
    if (ahead) ahead.models = inst;
    pools.draw(furn, tiles);
  };
  const rebuildFurniture = () => { const g = furnishing(); while (!g.next().done); };
  yield;
  yield* furnishing();
  yield;
  atlas.tex.needsUpdate = true;
  if (!only) { yield* fittingSigns(atlas.tex); yield; }
  surf.setSign(atlas.tex); tops?.start();
  const update = () => {
    if (daylit && Math.abs(nightNow() - baked) > 0.04) paintLight();
    if (gain && light.drift(ctx.time - drifted)) gain.needsUpdate = true;
    drifted = ctx.time;
    swings.update();
    pushes?.update();
    inst?.update(ahead?.eye ?? ctx.camera);
    updateWays(group, ctx.camera);
    cars.update(ctx.camera);
    if (dress && inst) { dress.update(ahead?.eye ?? ctx.camera); views.report(inst, dress); }
  };
  return { group, lamps, tiles, rebuildFurniture, update, dispose() { resetGuards(plan); climbs.end(); swings.dispose(); clear(); tops?.end(); cars.dispose(); pools.dispose(); dress?.dispose(); for (const [a, b] of looks) if (a !== b) b.dispose(); cols.forEach((c) => world.remove(c)); disposeGroup(group); group.removeFromParent(); } };
}

function disposeGroup(o: THREE.Object3D) {
  o.traverse((c) => {
    const m = c as THREE.Mesh;
    if ((c as THREE.InstancedMesh).isInstancedMesh) (c as THREE.InstancedMesh).dispose();
    else if (m.isMesh && !m.geometry.userData.shared) m.geometry.dispose();
  });
}
