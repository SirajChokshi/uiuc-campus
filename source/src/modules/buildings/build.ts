import { layWalk } from './fixes/meet-walk.ts';
import { fuelOf } from '../world/fuel/host.ts';
import { fuelDeck, fuelDeckShell } from './fuel-deck.ts';
import { dressStore, storeShell } from './storefronts/fuel-store.ts';
import { claimed, ownEntrance, waysThrough } from './realism/mf-craft-entry2-hook.ts';
import type { XZ } from '../../core/data.ts';
import { onSlope, plantOn, spareOnSlope } from './lead-facades/slope-plant.ts';
import { absent, type BuildingSign } from './fields.ts';
import { underEaves } from './lead-facades/eave-hoods.ts';
import { doorValance, onValance, valanceFor, type Band } from './fixes/valance.ts';
import { boardOver, plaqueBeside } from './fixes/sign-room.ts';
import { roomForChimney, roomForDormer } from './lead-facades/dormer-room.ts';
import { bandTower } from './fixes/band-tower.ts';
import { clearFloor, layAbove } from './fixes/covered-windows.ts';
import { drawSlope } from './fixes/blocks-fix.ts';
import { hoodSlab } from './lead-facades/hood-scale.ts';
import { fitSolar } from './lead-facades/solar-fit.ts';
import { carriesBalustrade } from './lead-facades/eave-balustrade.ts';
import { farFittings } from './lead-facades/far-fittings.ts';
import { aroundDoors, clearBays, fitHood, fitShade, fitStoop, lendClearance } from './fixes/clearance.ts';
import { awningSeats } from './lead-facades/awnings.ts';
import { Row, lendPiers, measuring } from './fixes/piers-walls.ts';
import { seatUnits, unitsDone } from './realism/fvl/glass-refl/window-ac.ts';
import { porchFit, porchSpan } from './fixes/porch-fit.ts';
import { LONE_FULL, loneLit, paneLit } from './realism/lone-panes.ts';
import { noteDeck } from './fixes/night-spill.ts';
import { footing as standFooting } from './gameplay/footing.ts';
import { takeOrnaments, tookBalcony, tookBay } from './gameplay/balconies.ts';
import { layBasement, laysBasement, sillOn } from './fixes/basement.ts';
import { housePortico } from './lead-facades/houseportico.ts';
import { closeJoints, gaveWay, sparesMoulding, topGaps } from './fixes/shared-walls.ts';
import { givePorch, takePorch } from './realism/fvl/porch-kit/index.ts';
import { closeSlits } from './fixes/fv3-joint-slits.ts';
import { inPolygon, yawForward } from '../../core/geo.ts';
import { makeRng } from '../../core/load.ts';
import { emitSite, emitSiteSteps } from './sites/_registry.ts';
import { gather, gathered, type Gathering } from './hard-ground.ts';
import { deckOf } from './terrainfix/basefit/index.ts';
import { closePaving, laysPaving } from './terrainfix/basefit/seams-walls.ts';
import { asDrawn } from './realism/fvl/depth-geo/homes.ts';
import { MeshBuf, SURF, at, bowArc, bowSlab, edgeAB, outAt, isBrick, pt2, mixc, shade, type P3, type Surf } from './mesh.ts';
import { forced, layout, nameKey, type Colonnade, type Detail, type Door, type Mass, type Model, type Run, type Wall } from './model.ts';
import { stackPlain, windowFloor } from './fixes/side-gaps.ts';
import { noteTreads } from './ncol4/treads.ts';
import { abbreviates, crowds, echoes, gapNear, guessLabel, kinOf, modelledAt, onTerrace, repeats, rewords, sameOccupant, shownBy, takenOn, toldBy, type Taken } from './named.ts';
import { lendWhenReady } from './lead-facades/lend-order.ts';
import { distToRing, edgesOf, interiorPoint, isConvex, obbLocal, obbPoint, offsetRing, rectRing, simplifyRing, wings, type Edge } from './poly.ts';
import { shopFlight, shopTransom, transomFrame } from './lead-facades/storesteps.ts';
import { BAND_GAP, BAND_MOST, bandCapped, besideDoors } from './fixes/store-bays.ts';
import { recessFrame } from './fixes/clearance.ts';
import { solidRelief } from './gameplay/relief.ts';
import { cover, fittings, gable, gapsAt, hollows, type Shop } from './fittings.ts';
import { corniceEnds, courseEnds } from './lead-facades/cornice-ends.ts';
import { closedAwning, mountHood, mountStoop } from './lead-facades/door-covers.ts';
import { noteCourse, offLedges, seatSign, withValances } from './lead-facades/sign-seats.ts';
import { holdRods } from './lead-facades/tie-rods.ts';
import { reframe } from './lead-facades/timber-frame.ts';
import { drawPatios, drawRailBoard, fitBoard } from './lead-facades/entry-balconies.ts';
import { sharedPorch, sharesPorch } from './lead-facades/shared-porch.ts';
import { painted, porticoBeam, porticoPosts, porticoRoof, squareColumn } from './lead-facades/portico-dress.ts';
import { outside, union } from './carve.ts';
import { trimBays } from './fixes/bays.ts';
import { drawEmblem, isEmblem } from './fixes/emblem.ts';
import { drawCampus, hasCampus } from './fixes/pc-campus.ts';
import * as letters from './fixes/lettering.ts';
import { underDeck } from './fixes/galleries.ts';
import { fillDecks } from './landmarks/deck-rooms.ts';
import { closeHalfChamfers } from './lead-facades/half-chamfers.ts';
import { entryBox } from './fixes/entry-box.ts';
import { bend, drawn, seatOn, type Arc } from './curve.ts';
import { gablesOf } from './gable.ts';
import { footing } from './terrainfix/basefit/entrances.ts';
import { drawFullView, inGlazing } from './fixes/toolkit-doors.ts';
import { drawFins, finsOn } from './fixes/toolkit-fins.ts';
import { drawStore } from './storefronts/stores.ts';
import { locate, zoneMargin } from './place.ts';
import { garageRoof, toneGarageDeck } from './fixes/city-garageroof.ts';
import { beginKit, endKit, kitHung } from './realism/fvl/balcony-kit/kit.ts';
import { bareStoop, drawTrueDoor, dressSurround, endAround, ownLamps } from './realism/fvl/bold-kit/surrounds.ts';
import type { Facade } from './realism/facades.ts';
import { lampSpot, lendLampWalls } from './fixes/fv3-doorlamp.ts';
import { hasSlabs, slabs } from './realism/facades-relief.ts';
import { fitBelt, fitBrackets, fitCornice, fitStrip, lendMouldings } from './fixes/fv3-mouldings.ts';
import { layHungDoors, openHung } from './lead-facades/hung-doors.ts';
import { emitRoof, emitSlab, type RoofPlan } from './roof.ts';
import { cladGables, gableClad } from './fixes/fv3-gable-sides.ts';
import * as roofwork from './realism/roofwork.ts';
import { trueItems } from './realism/fvl/true-rooftop/index.ts';
import { trimGaps } from './realism/mf-craft-trimband.ts';
import { dressCampusGarage, fillCampusGarage, isCampusGarage } from './fixes/campus-center-garage.ts';
import { beginRamp, endRamp, layRamp, porchRailFrom, railEnd, rampLanding } from './fixes/fv3-ramps.ts';
import type { RoofLog } from './realism/roofwork-site.ts';
import { MODE, ROOM, isGeneric, num, parseColor, TRIM, type Style, type Win } from './style.ts';
import { drawSconces } from './lead-facades/gallery-lights.ts';
import { masonFor, type Mason } from './realism/brickwork.ts';
import { corniceSection, keeps, live, standsIn, strip } from './popin/keep.ts';
import { shellDresses } from './realism/fvl/bold-kit/room.ts';
import { onPillars, postFoot } from './lead-facades/canopy-posts.ts';
import { balconyBay, overEntrance } from './lead-facades/porch-balcony.ts';
import { Handrails, railsOf } from './ncol4/handrails.ts';
import { chapel, handDoors, isChapel } from './realism/sites-chapel.ts';

const S = SURF;
const plain = (c: number, s: number = S.plain): Surf => ({ c, s });
const CONCRETE = plain(0xa8a49b, S.concrete), STONE = plain(0xb3ab9c, S.dressed), DARK = plain(0x2e3033, S.metal), STEEL = plain(0x8e9295, S.metal);
const SOLAR = plain(0x414752, S.solar);
const WHITE = plain(0xe4e0d6), LAMP = plain(0xffc98a, S.lamp), HVAC = plain(0xa9aaa6, S.metal);

export interface SignSpot { text: string; p: P3; nx: number; nz: number; w: number; h: number; fg: number; bg: number; serif: boolean; lit: boolean; font?: string;   lines?: string[];   bare?: letters.Bare }
export interface Extras { signs: SignSpot[]; lamps: P3[]; roof?: RoofLog }

export interface Kit { id(key: string, w: Win): number;   facade?(m: Model, lod: number): Facade | null;   close?(m: Model): boolean;   ground?(x: number, z: number): number }

interface Ctx {   slot?: number;   terraced?: boolean;   pause: number; slice: number;   gr: number; m: MeshBuf; col: MeshBuf | null; lod: number; model: Model; kit: Kit; ex: Extras; done: Set<BuildingSign>; fine: boolean;   relief: number; clear?(x: number, z: number): boolean;   made: Set<string>;   posts?: [number, number, number][];   bw?: Mason; hard?: Gathering }

export type Clear = (x: number, z: number) => boolean;

export function buildModel(model: Model, m: MeshBuf, lod: number, kit: Kit, ex: Extras, fine = true, clear?: Clear) {
  buildSteps(model, m, lod, kit, ex, fine, clear, Infinity).next();
}

export function* layWindows(model: Model, m: MeshBuf, kit: Kit, flat: (A: Arc) => MeshBuf, drew?: (from: number, to: number) => void): Generator<void> {
  const c: Ctx = { pause: Infinity, slice: Infinity, made: new Set(), done: new Set(), gr: 0, m, col: null, lod: 0, model, kit, ex: { signs: [], lamps: [] }, fine: false, relief: 0 };
  for (const [mi, q] of model.masses.entries()) {
    const d = model.detail![mi];
    if (d.style.arch === 'canopy') continue;
    const doors = model.doors!.filter((o) => o.mass === mi), top = q.y1 + (d.roof.shape === 'flat' ? d.style.parapet : 0);
    for (const w of d.walls) {
      if (!w.arc) { cut(c, w); wall(c, q, d, w, doors.filter((o) => o.wall === w), top); m.cuts = null; }
      else if (w.arc.facets[0] === w) { c.m = flat(w.arc); cut(c, w.arc.wall); wall(c, q, d, w.arc.wall, doorsOn(doors, w.arc.wall), top); c.m.cuts = null; c.m = m; }
      if (w.fit) dress(c, q, d, w);
      yield;
    }
    if (d.gables) for (const g of d.gables) gable(shop(c), g, g.surf ?? d.style.wall, 0.03, g.under);
    if (model.site) {
      const from = m.ni;
      c.fine = true; c.gr = q.grounded ? model.base || 1e-3 : 0;
      emitSite(shop(c), model, mi, kit, c.ex.signs);
      c.fine = false; c.gr = 0;
      drew?.(Math.min(from, m.ni), m.ni);
      yield;
    }
  }
}

export function* buildSteps(model: Model, m: MeshBuf, lod: number, kit: Kit, ex: Extras, fine = true, clear?: Clear, slice = 6000): Generator<void> {
  if (bandTower(model, m, lod, false, ex.signs)) return;
  const fuel = fuelOf(model.b);
  if (fuel) { m.coarse = false; fuelDeck(model, fuel, m, lod); return; }
  const first = m.nv, start = m.ni;
  const c: Ctx = { pause: m.nv + slice, slice, made: new Set(), done: new Set(), gr: 0, m, col: null, lod, model, kit, ex, fine, relief: lod === 0 && fine ? (model.arch === 'house' ? 24 : model.arch === 'apartment' || model.arch === 'tower' || model.arch === 'dorm' ? 90 : 160) : 0, clear };
  if (lod === 0 && kit.ground) c.hard = gather(model, kit.ground);
  m.coarse = lod === 1;
  m.facade = (lod < 2 && kit.facade?.(model, lod)) || null;
  beginKit(model, m, lod, fine, !!kit.facade);
  if (m.facade?.whole) c.relief = 0;
  if (lod === 0 && fine) seatUnits(m, model);
  if (lod === 0 && fine) c.bw = masonFor(model, m);
  letters.begin(ex.signs, m);
  shellDresses(m, !m.facade?.whole && standsIn(c) ? () => signsAhead(model, clear) : undefined);
  for (let i = 0; i < model.masses.length; i++) {
    const q = model.masses[i], d = model.detail![i];
    c.gr = q.grounded ? model.base || 1e-3 : 0;
    m.facade?.begin(q, d);
    m.facade?.parts?.begin(m, i);
    if (lod >= 2) far(c, q, d, i);
    else yield* near(c, q, d, i);
    if (isChapel(model.b)) chapel.draw?.(model, i, { m, lod, fine, gr: c.gr, top: q.y1 + (d.roof.shape === 'flat' ? d.style.parapet : 0) });
    if (lod < 2 && model.b.panels) drawSlope(model, q, d, m);
    if (m.nv > c.pause) { c.pause = m.nv + slice; yield; }
    trimBays(model, i, m, lod);
  }
  if (c.hard) { if (c.hard.site && slice !== Infinity) yield; gathered(c.hard); }
  if (lod < 2 && kit.close && laysPaving(model)) yield* closePaving(model, m, start, slice !== Infinity);
  m.facade?.parts?.pierced.cut();
  if (lod < 2) strays(c);
  drawStore(model, m, lod, fine, ex, false, first);
  if (lod === 0 || (lod === 1 && docSigns(model).some((g) => g.keep))) wallSigns(c);
  if (hasCampus(model)) drawCampus(shop(c), model, kit, c.ex.signs);
  m.facade = null;
  shellDresses(m);
  dressStore(model, m, lod, ex);
  if (c.bw) yield* c.bw.finish(m, ex.signs, slice);
  m.coarse = false;
  unitsDone(m);
}

function* breathe(c: Ctx): Generator<void> { c.pause = c.m.nv + c.slice; yield; }

export function layFacade(model: Model, mi: number, w: Wall, skin: MeshBuf, hanging: MeshBuf, porches: MeshBuf, kit: Kit) {
  const q = model.masses[mi], d = model.detail![mi], doors = model.doors!.filter((o) => o.mass === mi);
  const c: Ctx = { pause: Infinity, slice: Infinity, made: new Set(), done: new Set(), gr: 0, m: skin, col: null, lod: 0, model, kit, ex: { signs: [], lamps: [] }, fine: false, relief: 0 };
  cut(c, w);
  wall(c, q, d, w, doors.filter((o) => o.wall === w), q.y1);
  if (isCampusGarage(model.b)) fillCampusGarage(skin, w, 0, false, 0);
  skin.cuts = null;
  c.m = hanging;
  if (w.fit) dress(c, q, d, w);
  measuring(() => ornaments(c, q, d, doors).next());
  hanging.cuts = null;
  c.m = porches;
  for (const k of model.columns ?? []) if (k.mass === mi && !k.door) colonnade(c, k);
  for (const o of doors) if (o.wall === w) entrance(c, o);
}

function collide(c: Ctx, f: (b: MeshBuf) => void) { f(c.m); if (c.col) f(c.col); }

const footOf = (q: Mass) => (q.grounded ? Math.min(q.y0, q.foot) - 1.5 : q.y0);

let spare: MeshBuf | undefined;
export function buildCollision(model: Model, kit: Kit, clear?: Clear) {
  const col = new MeshBuf(512), scratch = (spare ??= new MeshBuf());
  const fuel = fuelOf(model.b);
  if (fuel) { fuelDeckShell(model, fuel, col); return col; }
  scratch.nv = scratch.ni = 0; scratch.cuts = null; scratch.col = 0xffffff; scratch.surf = scratch.bay = scratch.style = 0;
  if (bandTower(model, col, 0, true)) return col;
  const c: Ctx = { pause: Infinity, slice: Infinity, made: new Set(), done: new Set(), gr: 0, m: scratch, col, lod: 0, model, kit, ex: { signs: [], lamps: [] }, fine: false, relief: 0, clear };
  Handrails.begin(col, model);
  model.masses.forEach((q, i) => {
    const d = model.detail![i];
    if (d.style.arch === 'canopy') { canopy(c, q, d); return; }
    if (model.site) emitSite(shop(c), model, i, kit, c.ex.signs);
    const top = q.y1 + (d.roof.shape === 'flat' ? d.style.parapet : 0);
    for (const w of d.walls) {
      if (w.fit?.portals.length) col.cuts = { e: w.e, list: w.fit.portals.map((p) => ({ s0: p.s0, s1: p.s1, y0: -1e4, y1: p.top })) };
      for (const p of w.fit?.panels ?? []) if (p.entered && p.depth < -0.01) (col.cuts ??= { e: w.e, list: [] }).list.push({ s0: p.s0, s1: p.s1, y0: q.grounded && p.y0 <= q.y0 + 0.01 ? -1e4 : p.y0, y1: p.y1 });
      if (model.site) for (const k of waysThrough(w) ?? []) (col.cuts ??= { e: w.e, list: [] }).list.push(k);
      col.wall(w.e, 0, w.e.len, footOf(q), top, 0, 0);
      col.cuts = null;
      if (w.fit) dress(c, q, d, w);
    }
    if (d.hollows) hollows(shop(c), q, d, footOf(q));
    trimBays(model, i, col, 0, true);
    emitRoof(col, d.roof, CONCRETE, CONCRETE, CONCRETE, CONCRETE, 2);
    if (!q.grounded) col.cap(q.poly, q.y0, true);
    if (isChapel(model.b)) chapel.collide?.(model, i, col);
  });
  const from = col.ni;
  solidRelief(col, model, (m, i) => { const k: Ctx = { ...c, m, col: null, made: new Set() }; ornaments(k, model.masses[i], model.detail![i], model.doors!.filter((o) => o.mass === i)).next(); });
  for (const door of model.doors!) entrance(c, door);
  entranceSpan.set(col, [from, col.ni]);
  for (const k of model.columns ?? []) if (k.under) colonnade(c, k);
  if (hasCampus(model)) drawCampus(shop(c), model, kit, c.ex.signs);
  standFooting(col, model);
  takeOrnaments(scratch, col, model, () => { c.col = null; model.masses.forEach((q, i) => { if (model.detail![i].style.arch !== 'canopy') measuring(() => ornaments(c, q, model.detail![i], model.doors!.filter((o) => o.mass === i)).next()); }); strays(c); c.col = col; });
  wallSigns(c);
  Handrails.end(col);
  storeShell(model, col);
  drawStore(model, col, 0, false, c.ex, true);
  return col;
}
export const entranceSpan = new WeakMap<MeshBuf, [number, number]>();

function shop(c: Ctx, own = false): Shop {
  return { bw: c.bw, m: c.m, col: c.col, lod: c.lod, fine: c.fine, gr: c.gr, pane: (e, a, b, y0, y1, o, w, mode, wall) => glazing(c, e, a, b, y0, y1, o, w.frame, w.room, mode === undefined ? 2 : 1, mode, wall, own ? paneLit(c.model, e, a, b, y0, y1, w.room) : LONE_FULL) };
}
function dress(c: Ctx, q: Mass, d: Detail, w: Wall) {
  if (!c.col && c.model.b.balconies) drawPatios(c.m, c.model, w, c.lod);
  const doors = w.fit!.bands.length ? c.model.doors!.filter((o) => o.wall === w).map((o) => ({ s: o.s, w: o.w, lo: o.ground - 1, hi: o.ground + o.rise + o.h })) : undefined;
  if (c.lod === 0 && !c.col && w.fit!.balconies.length) noteDeck(c.model);
  fittings(shop(c, true), q, d, w, w.fit!, footOf(q), doors);
  if (!c.col) closeJoints(c.m, w, c.gr);
}
const cut = (c: Ctx, w: Wall) => { c.m.cuts = w.fit?.cuts.length ? { e: w.e, list: w.fit.cuts } : null; };

const doorsOn = (doors: Door[], w: Wall) => doors.filter((o) => o.wall === w || (w.arc && o.wall.arc === w.arc));

let flatBuf: MeshBuf | undefined;
function bent<T>(c: Ctx, A: Arc | undefined, lay: () => T): T {
  if (!A) return lay();
  const dst = c.m, tmp = (flatBuf ??= new MeshBuf(2048)), pause = c.pause;
  tmp.nv = tmp.ni = 0; tmp.cuts = null; tmp.coarse = dst.coarse; tmp.facade = dst.facade;
  tmp.drips = dst.facade?.bend(dst, true) ?? null;
  c.m = tmp; c.pause = Infinity;
  try { return lay(); } finally { tmp.cuts = null; tmp.facade = null; tmp.drips = null; c.m = dst; c.pause = pause; bend(A, tmp, dst); dst.facade?.bend(dst, false); }
}
const bendIf = (w: Wall) => (w.arc?.wall === w ? w.arc : undefined);

function doorBack(c: Ctx, o: Door) {
  if (!o.wall.arc) return;
  const g = o.wall.style.ground ?? o.wall.style, y = o.ground + o.rise, hw = o.w / 2 + 0.2;
  c.m.paint(g.wall, 0, c.gr).ebox(o.wall.e, o.s - hw, o.s + hw, o.ground - 0.5, y + o.h + 0.2, -Math.min(0.8, (hw * hw) / (2 * o.wall.arc.R) + 0.12), 0.04, 1);
}


function far(c: Ctx, q: Mass, d: Detail, mi: number) {
  const { m } = c, st = d.style;
  if (st.arch === 'canopy') { emitRoof(m, d.roof, st.roof, st.roof, st.trim, st.deck, 2); return; }
  const y0 = footOf(q), y1 = q.y1 + (d.roof.shape === 'flat' ? st.parapet : 0);
  const skin = (m: MeshBuf, w: Wall) => {
    const e = w.e, ws = w.style, [wid, gid, tid] = d.ids.get(ws)!, shift = (w.i * 7 + w.ring * 3) % 50, g = ws.ground, u0 = q.y0 + (g?.h ?? 0);
    cut(c, w);
    for (const r of w.runs) {
      let from = y0;
      if (r.hide > y0) { if (r.hide >= y1 - 0.05) continue; from = Math.max(y0, r.hide); }
      const plainW = (p: number, t: number, s0 = r.s0, s1 = r.s1, s = ws.wall) => { if (t - p > 0.01 && s1 - s0 > 0.01) stackPlain(m.paint(s), e, s0, s1, p, t, p - q.y0); };
      const band = (base: number, top: number, id: number, bay: number, margin: number, win: Win, s: Surf, force = 0) => {
        if (from >= top - 0.01) return;
        const over = overGap(r), [n, bw, a] = id && over < top - 0.01 ? layout(r.s0, r.s1, bay, margin, win, force) : [0, 0, 0];
        if (!n) plainW(from, top, r.s0, r.s1, s);
        else {
          const lo = Math.max(from, base === q.y0 ? from : base, over);
          plainW(from, lo, r.s0, r.s1, s);
          const cut = win.mode === MODE.ribbon || win.mode === MODE.curtain || (a - r.s0 > (bw - win.w) / 2 + 0.1);
          const s0 = cut ? a : r.s0, s1 = cut ? a + n * bw : r.s1;
          plainW(lo, top, r.s0, s0, s); plainW(lo, top, s1, r.s1, s);
          m.paint(s, id, bw).wall(e, s0, s1, lo, top, s0 - a + shift * bw, lo - base);
        }
        from = top;
      };
      if (g) {
        const on = showsZone(c.model, w, r, false), s = on || !g.frontOnly ? g.wall : ws.wall;
        if (!on && kept(c.model, w) && !isNarrow(r) && ws.floors > 0 && ws.floorH <= g.h + 0.01) band(q.y0, u0, wid, ws.bay, ws.margin, ws.win, s);
        else band(q.y0, u0, on ? gid : 0, g.bay, zoneMargin(ws, g), g.win, s);
      }
      const how = treatment(c.model, w, r, false), uy = u0 + ws.floors * ws.floorH;
      if (ws.floors > 0) band(u0, uy, how === 'blank' ? 0 : wid, how === 'sparse' ? ws.bay * 2.2 : ws.bay, ws.margin, ws.win, ws.wall, forced(w, r));
      if (ws.top) band(uy, uy + ws.top.h, how === 'blank' ? 0 : tid, ws.top.bay, zoneMargin(ws, ws.top), ws.top.win, ws.top.wall);
      plainW(from, y1, r.s0, r.s1, ws.top?.wall ?? ws.wall);
    }
    m.cuts = null;
    if (hasSlabs(ws)) slabs(m, q, w, [], 2);
  };
  const restore = farFittings(m, q, d);
  for (const w of d.walls) {
    if (!w.arc) skin(m, w); else if (w.arc.facets[0] === w) bent(c, w.arc, () => skin(c.m, w.arc!.wall));
    if (w.fit) { dress(c, q, d, w); if (isCampusGarage(c.model.b)) fillCampusGarage(m, w, 2, false, 0); }
  }
  restore();
  if (d.hollows) hollows(shop(c), q, d, y0);
  const v0 = m.nv;
  if (d.roof.shape === 'flat' && !d.roof.skirt) { m.paint(st.deck).cap(q.poly, y1); if (d.roof.slab) emitSlab(m, d.roof.slab, st.deck); }
  else emitRoof(m, cladGables(d, d.roof), st.roof, st.wall, st.trim, st.deck, 2);
  toneGarageDeck(c, q, d, v0);
  roofwork.far(c, q, d, v0);
  if (d.gables) { const k = shop(c); for (const g of d.gables) gable(k, g, g.surf ?? gableClad(d, g.end.e, st.wall), 0.08, g.under); }
  towers(c, q, d);
  if (q.area > 400 || d.elements || d.style.feat.has('steeple')) rooftop(c, q, d, mi);
  if (c.model.site) emitSite(shop(c), c.model, mi, c.kit, c.ex.signs);
}


function* near(c: Ctx, q: Mass, d: Detail, mi: number): Generator<void> {
  const { m, lod } = c, st = d.style;
  if (st.arch === 'canopy') { canopy(c, q, d); for (const k of c.model.columns ?? []) if (k.mass === mi && k.under) colonnade(c, k); return; }
  const doors = c.model.doors!.filter((o) => o.mass === mi);
  roofwork.begin(c, q, d, mi, gapped(d), treatment, showsZone);
  const flat = d.roof.shape === 'flat';
  const par = flat ? st.parapet : 0, walls = m.ni;
  const top = q.y1 + par;
  openHung(c, c.model, d, (into) => measuring(() => ornaments({ ...c, m: into, pause: Infinity, made: new Set(), ex: { signs: [], lamps: [] }, lod: 1, fine: false, relief: 0, bw: undefined }, q, d, doors).next()));
  for (const w of d.walls) {
    if (!w.arc) {
      cut(c, w);
      m.facade?.enter(w, doors.filter((o) => o.wall === w));
      const from = m.nv;
      wall(c, q, d, w, doors.filter((o) => o.wall === w), top);
      if (lod === 0) reframe(m, c.model, mi, w, doors, from);
      c.bw?.leave(m);
      m.cuts = null;
      if (isCampusGarage(c.model.b)) fillCampusGarage(m, w, lod, c.fine, c.gr);
      if (hasSlabs(w.style)) { slabs(m, q, w, doors.filter((o) => o.wall === w), lod); }
      m.facade?.fittings();
    } else if (w.arc.facets[0] === w) {
      const W = w.arc.wall;
      bent(c, w.arc, () => { cut(c, W); c.m.facade?.enter(W, doorsOn(doors, W)); wall(c, q, d, W, doorsOn(doors, W), top); if (hasSlabs(W.style)) { c.m.cuts = null; slabs(c.m, q, W, doorsOn(doors, W), lod); } c.m.facade?.leave(); });
    }
    if (w.fit) { if (w.arc) m.facade?.enter(w, []); m.facade?.fittings(); dress(c, q, d, w); }
    m.facade?.leave();
    if (m.nv > c.pause) yield* breathe(c);
  }
  if (isCampusGarage(c.model.b)) dressCampusGarage(m, q, d, lod, c.ex.signs);
  if (d.hollows) hollows(shop(c), q, d, footOf(q));
  closeSlits(m, c.model, mi, c.gr);
  for (const k of c.model.columns ?? []) if (k.mass === mi && !k.door) colonnade(c, k);
  if (!q.grounded) m.paint(plain(shade(st.wall.c, 0.7), S.concrete)).cap(q.poly, q.y0, true);

  const hidden = (ri: number, y: number) => {
    const ws = d.walls.filter((w) => w.ring === ri);
    return (i: number) => { const w = ws[i]; const given = sparesMoulding(w, y); if (given !== undefined) return given; let h = 0; for (const r of w.runs) if (r.hide > y) h += r.s1 - r.s0; return h > w.e.len * 0.5; };
  };
  closeHalfChamfers(m, d, walls);
  const curtain = st.win.mode === MODE.curtain;
  const joined = c.model.masses.length > 1 && c.model.masses.some((o) => o !== q && o.grounded && Math.abs(o.y1 - q.y1) > 1);
  q.poly.forEach((ring, ri) => {
    const ringW = d.walls.filter((w) => w.ring === ri);
    const gaps = (y: number) => (i: number) => {
      const w = ringW[i], bows = w.fit?.bows.filter((b) => b.y0 < y && b.y1 > y).map((b): [number, number] => [b.s0 / w.e.len, b.s1 / w.e.len]);
      return bows?.length ? [...(gapsAt(w, y) ?? []), ...bows] : gapsAt(w, y);
    };
    const plinths = ringW.some((w) => w.style !== st && w.style.baseCourse && (!samePlinth(w.style, st))) ? ringW.map((w) => w.style).filter((s, i, l) => l.findIndex((o) => samePlinth(o, s)) === i) : [st];
    for (const ps of plinths) if (ps.plinthH > 0.15 && (!curtain || ps.baseCourse)) {
      const y = q.y0 + ps.plinthH;
      const hid = hidden(ri, y);
      if (c.bw?.plinth(m, q, ring, footOf(q), y, ps.plinth, (i) => hid(i) || ringW[i].taken.length > 0 || ringW[i].style.plinthH < 0.15 || (plinths.length > 1 && !samePlinth(ringW[i].style, ps)), gaps(y - 0.1))) continue;
      m.paint(ps.plinth, 0, c.gr).sweep(ring, lod ? [[0.05, footOf(q)], [0.05, y]] : [[0.07, footOf(q)], [0.07, y - 0.05], [0, y]], (i) => hid(i) || ringW[i].taken.length > 0 || ringW[i].style.plinthH < 0.15 || (plinths.length > 1 && !samePlinth(ringW[i].style, ps)), gaps(y - 0.1));
    }
    const shop = st.arch === 'storefront' && !st.feat.has('cornice');
    const varied = ringW.some((w) => w.style !== st);
    if (st.cornice <= 0 && varied) for (const w of ringW) if (w.style.cornice > 0 && !hidden(ri, top - 0.5)(w.i)) for (const r of w.runs) if (!(gaveWay(r) && r.hide > top - 0.5)) m.paint(w.style.trim).relief(w.e, r.s0, r.s1, top - 0.1 - fitStrip(c.model, q, d, w, top - 0.1, w.style.cornice * 1.4), top - 0.1, w.style.cornice);
    if (st.cornice > 0) {
      const y0 = d.roof.slab ? d.roof.slab.y0 - 0.05 : flat ? top - 0.25 : q.y1 - 0.05, hid = hidden(ri, y0 - 0.3);
      const ws = ringW;
      const skip = shop ? (i: number) => hid(i) || ri > 0 || !(ws[i].front || ws[i].runs.some((r) => r.street) || ws[i].taken.length) : (i: number) => hid(i) || ws[i].style.cornice <= 0;
      const [k, y, h] = fitCornice(c.model, q, d, ws, st.cornice, y0, st.cornice * 1.5, skip);
      const v = c.model.seed % 4;
      const cs = st.trimGiven ? st.trim : shop && v === 0 ? plain(st.accent) : shop && v === 1 ? plain(shade(st.wall.c, 0.92), st.wall.s) : st.trim;
      m.paint(cs);
      const gap = (i: number) => topGaps(ringW, i, k, trimGaps(ringW[i], through(ringW[i]).map(([a, b]): [number, number] => [a / ringW[i].e.len, b / ringW[i].e.len])));
      const ends = corniceEnds(c.model, mi, ws, k, y, h, skip, gap, hid);
      const toothed = !!c.bw?.cornice(m, q, ring, y, k, h, cs, ends.skip, ends.gap, ws);
      if (toothed) m.paint(cs);
      else if (m.facade?.whole) m.facade.cornice(m, ring, ri, k, y, ends.skip, ends.gap, h);
      else if (live(c)) ends.sweep(m, ring, corniceSection(k, y, h, st.arch === 'gothic' || isBrick(cs.s), lod > 0));
      else if (lod === 0) ends.sweep(m, ring, [[0, y - h], [0.08, y - h], [0.08, y - h * 0.45], [k * 0.6, y - h * 0.3], [k, y - h * 0.22], [k, y], [0, y + 0.05]]);
      else ends.sweep(m, ring, [[0, y - h], [k, y - h * 0.25], [k, y], [0, y + 0.05]]);
      if (shop) {
        m.paint(plain(mixc(st.wall.c, 0x777777, 0.6), S.dressed)).sweep(ring, [[0, top - 0.15], [0.04, top - 0.15], [0.04, top], [0, top]], (i) => hid(i) || !skip(i), (i) => topGaps(ringW, i, 0.04, trimGaps(ringW[i])));
        if (lod === 0 && c.fine && v >= 2 && st.floors > 0 && !toothed) for (const w of ws) if (!skip(w.i) && w.e.len > 4) {
          m.paint(cs);
          for (let t = 0.6; t < w.e.len - 0.4; t += v < 3 ? 1.5 : 0.75) m.relief(w.e, t - 0.07, t + 0.07, y - h - 0.12, y - h * 0.4, k * 0.35);
        }
      }
    } else if (flat && !d.roof.slab && !par && st.trimGiven && keeps(c) && top - q.y0 > 3) {
      m.paint(st.trim).sweep(ring, lod ? [[0.05, top - 0.25], [0.05, top]] : [[0, top - 0.25], [0.05, top - 0.25], [0.05, top], [0, top]], hidden(ri, top - 0.3), (i) => topGaps(ringW, i, 0.05, trimGaps(ringW[i])));
    } else if (flat && !d.roof.slab && par > 0 && lod === 0 && !roofwork.owns(c)) {
      m.paint(st.arch === 'parking' || st.trimGiven ? st.trim : plain(mixc(st.trim.c, 0x777777, 0.4))).sweep(ring, [[0, top - 0.18], [0.05, top - 0.18], [0.05, top], [0, top]], hidden(ri, top - 0.3), (i) => topGaps(ringW, i, 0.05, trimGaps(ringW[i])));
    }
    if (!curtain) {
      m.paint(st.trim);
      const band = (y: number, h: number, o: number) => { const open = aroundDoors(c.model, ringW, gaps(y), y - h / 2, y + h / 2, o), ends = courseEnds(c.model, mi, ringW, y, h, o, hidden(ri, y), open); noteCourse(ringW, y, h, o, ends.skip, ends.gap); c.bw?.course(m, q, ring, y, h, o, st.trim, ends.skip, ends.gap) || ends.sweep(m, ring, lod ? [[o, y - h / 2], [o, y + h / 2]] : [[0, y - h / 2], [o, y - h / 2], [o, y + h / 2], [0, y + h / 2 + 0.03]]); };
      const course = (line: number, lo: Win, h: number, o: number, y: Win) => {
        const a = line - lo.floorH + lo.sill + lo.h + (lo.trimBits & (TRIM.lintel | TRIM.keystone) ? 0.26 : 0.05), b = line + y.sill - 0.15;
        if (b - a > 0.12) band((a + b) / 2, Math.min(h, b - a), o);
      };
      const u0 = q.y0 + (st.ground?.h ?? 0), belt = st.feat.has('belt');
      const seam = (line: number, lo: Win, hi: Win, h: number, o: number) => {
        if (lo.mode === MODE.none || hi.mode === MODE.none) { if (st.bands) band(line, h, o); return; }
        course(line, lo, h, o, hi);
      };
      if (st.ground && st.floors > 0 && !st.ground.frontOnly && !st.ground.street) seam(u0, st.ground.win, st.win, 0.4, 0.14);
      if (st.top) seam(u0 + st.floors * st.floorH, st.win, st.top.win, 0.3, 0.1);
      if (st.bands) for (let i = 1; i < st.floors; i++) if (belt ? i === 1 || i === st.floors - 1 || st.floors <= 6 : (i === 1 && !(joined && st.ground)) || (i === st.floors - 1 && !joined)) seam(u0 + i * st.floorH, st.win, st.win, 0.3, 0.08);
      if (belt && (st.floors < 2 || (st.win.mode !== MODE.none && st.floorH - st.win.h < 0.7))) { const y = q.y1 - Math.max(0.6, st.cornice * 1.5 + 0.4); fitBelt(c.model, q, d, ringW, y, 0.25, 0.08, hidden(ri, y), band); }
    }
    if (flat && par > 0 && !roofwork.drawParapet(c, ri)) {
      const inner = offsetRing(ring, -0.3);
      m.paint(plain(shade(st.wall.c, 0.8), st.wall.s));
      for (const e of edgesOf([...inner].reverse())) m.wall(e, 0, e.len, q.y1, top, 0, 0);
      m.paint(plain(mixc(st.trim.c, 0x8a8a8a, 0.5), S.concrete));
      for (let i = 0; i < ring.length; i++) { const j = (i + 1) % ring.length; m.faceTo([[ring[i][0], top, ring[i][1]], [ring[j][0], top, ring[j][1]], [inner[j][0], top, inner[j][1]], [inner[i][0], top, inner[i][1]]], 0, 1, 0); }
    }
  });

  const upper = st.top?.wall ?? st.wall, gableWall = st.arch === 'greenhouse' ? st.roof : st.feat.has('timber') && upper.s !== S.stucco && upper.s !== S.stucco_timber ? plain(0xd6cbb2, S.stucco) : upper;
  const v0 = m.nv;
  emitRoof(m, cladGables(d, roofwork.drawRoof(c, gapped(d))), st.roof, gableWall, st.trim, st.deck, lod);
  toneGarageDeck(c, q, d, v0);
  roofwork.roofDrawn(c, v0);
  if (d.gables) { const k = shop(c); for (const g of d.gables) gable(k, g, g.surf ?? gableClad(d, g.end.e, gableWall), 0.03, g.under); }
  if (m.nv > c.pause) yield* breathe(c);
  const i0 = m.ni;
  for (const o of doors) { if (d.arcs) doorBack(c, o); entrance(c, o); }
  c.hard?.doors.add(m, i0);
  yield* ornaments(c, q, d, doors);
  for (const A of d.arcs ?? []) bent(c, A, () => {
    const g = ornaments(c, q, d, doors.map((o) => (o.wall.arc === A ? { ...o, wall: A.wall } : o)), A);
    while (!g.next().done);
  });
  if (m.nv > c.pause) yield* breathe(c);
  if (m.facade?.closest) fillDecks(m.facade, m, c.model, mi);
  towers(c, q, d);
  roofwork.beforeItems(c);
  if (!roofwork.bare(c, q, d.roof)) rooftop(c, q, d, mi);
  roofwork.end(c);
  const i1 = m.ni, drew = c.model.site && (yield* emitSiteSteps(shop(c), c.model, mi, c.kit, c.ex.signs, c.slice, c.pause));
  if (drew) c.hard?.site?.add(m, i1);
  if (drew && c.slice !== Infinity) yield* breathe(c);
}

lendWhenReady(() => lendMouldings((model, q, d, w, m) => {
  const c: Ctx = { pause: Infinity, slice: Infinity, made: new Set(), done: new Set(), gr: 0, m, col: null, lod: 1, model, kit: { id: () => 0 }, ex: { signs: [], lamps: [] }, fine: false, relief: 0 };
  cut(c, w); wall(c, q, d, w, doorsOn(model.doors!.filter((o) => model.masses[o.mass] === q), w), q.y1);
}));

const through = (w: Wall): [number, number][] => (w.fit ? [...w.fit.crests.filter((g) => g.back > 0).map((g): [number, number] => [g.s0, g.s1]), ...w.fit.crossings] : []);

const samePlinth = (a: Style, b: Style) => a === b || (a.plinth.c === b.plinth.c && a.plinth.s === b.plinth.s && a.plinthH === b.plinthH && a.baseCourse === b.baseCourse);

function gapped(d: Detail): RoofPlan {
  const cutters = d.walls.flatMap((w) => (w.fit ? [...w.fit.crests.filter((g) => g.back > 0), ...w.fit.dormers.filter((g) => g.kind === 'wall')] : []).map((g) => ({ e: w.e, g })));
  if (!cutters.length) return d.roof;
  const eaves = d.roof.eaves.flatMap((v) => {
    if (v.rake || d.roof.shape === 'skillion') return [v];
    let parts = [v];
    for (const { e, g } of cutters) parts = parts.flatMap((p) => {
      const along = (a: P3) => (a[0] - e.a[0]) * e.tx + (a[2] - e.a[1]) * e.tz, O = (a: P3) => (a[0] - e.a[0]) * e.nx + (a[2] - e.a[1]) * e.nz;
      const a = along(p.q[0]), b = along(p.q[1]);
      if (Math.abs(O(p.q[0])) > 0.5 || Math.abs(O(p.q[1])) > 0.5 || Math.abs(b - a) < 0.1 || Math.max(a, b) <= g.s0 || Math.min(a, b) >= g.s1) return [p];
      const mix = (u: P3, w: P3, t: number): P3 => [u[0] + (w[0] - u[0]) * t, u[1] + (w[1] - u[1]) * t, u[2] + (w[2] - u[2]) * t];
      const piece = (t0: number, t1: number) => ({ ...p, q: [mix(p.q[0], p.q[1], t0), mix(p.q[0], p.q[1], t1), mix(p.q[3], p.q[2], t1), mix(p.q[3], p.q[2], t0)] });
      const [t0, t1] = [(g.s0 - a) / (b - a), (g.s1 - a) / (b - a)].sort((x, y) => x - y);
      return [...(t0 > 0.005 ? [piece(0, t0)] : []), ...(t1 < 0.995 ? [piece(t1, 1)] : [])];
    });
    return parts;
  });
  return { ...d.roof, eaves };
}

const isNarrow = (r: Run) => windowFloor(r) === Infinity;
const overGap = (r: Run) => (r.screen && !isNarrow(r) ? windowFloor(r) : -Infinity);
const isDressed = (w: Wall, r: Run, taken: boolean) => (w.front || r.street || taken) && w.ring === 0;

export function showsZone(m: Model, w: Wall, r: Run, taken: boolean) {
  const g = w.style.ground;
  return !!g && (!(g.frontOnly || g.street) || (isDressed(w, r, taken) && !isNarrow(r) && ((w.front || taken || !m.shops.length) || r.s1 - r.s0 < 16)));
}

function kept(m: Model, w: Wall) {
  const f = m.b.facade;
  return w.side !== undefined || (w.style.exact && !!f?.windowStyle && !(f.windowStyle === 'storefront' && (!f.windowWidth || f.windowWidth >= 2.4)));
}

export function treatment(m: Model, w: Wall, r: Run, taken: boolean): 'full' | 'sparse' | 'blank' {
  const st = w.style, g = st.ground;
  if (isNarrow(r)) return 'blank';
  if (isDressed(w, r, taken) || (g && !g.frontOnly && !g.street) || kept(m, w)) return 'full';
  return st.arch === 'strip' ? 'blank' : st.arch === 'storefront' ? 'sparse' : 'full';
}

function wall(c: Ctx, q: Mass, d: Detail, w: Wall, doors: Door[], top: number) {
  const B = laysBasement(w); if (B) return layBasement(B, c.m, c.gr, () => wall(c, q, d, w, doors, top));
  const { m } = c, e = w.e, st = w.style, [wid, gid, tid] = d.ids.get(st)!;
  const foot = footOf(q);
  const shift = (w.i * 7 + w.ring * 3) % 50;
  c.bw?.enter(m, w, q);
  const g = st.ground, u0 = q.y0 + (g?.h ?? 0), uy = u0 + st.floors * st.floorH;
  for (const r of w.runs) {
    let y = q.grounded ? Math.min(foot, r.g0 - 1) : foot;
    const gr = c.gr, seam = c.bw ? q.y0 + 0.02 : undefined;
    const lift = (win: Win, y0: number, ya: number, yb: number) => (q.grounded && r.hide === -Infinity && win.mode !== MODE.none && win.mode !== MODE.parking && r.g1 > y0 + win.sill + 0.35 ? Math.min(yb, Math.max(ya, y0 + Math.ceil((r.g1 - win.sill - 0.35 - y0) / win.floorH) * win.floorH)) : ya);
    const blank = (a: number, b: number, surf: Surf) => { if (b - a > 0.005) stackPlain(m.paint(surf, 0, gr), e, r.s0, r.s1, a, b, a - q.y0, seam); };
    if (r.hide > q.y0) {
      if (r.own) { y = Math.max(foot, r.hide - 0.05); if (y >= q.y1 - 0.05) continue; }
      else { y = Math.min(top, r.hide); blank(foot, y, st.wall); if (y >= top - 0.01) continue; }
    }
    const here = doors.filter((o) => o.s >= r.s0 && o.s <= r.s1);
    const taken = w.taken.filter(([a, b]) => b > r.s0 && a < r.s1);
    const narrow = isNarrow(r), over = overGap(r), how = treatment(c.model, w, r, taken.length > 0);
    c.slot = r.screen && !narrow && r.hide === -Infinity ? r.screen.top : undefined;
    if (g && y < u0) {
      const useG = showsZone(c.model, w, r, taken.length > 0), surf = useG || !g.frontOnly ? g.wall : st.wall, ya = Math.max(y, q.y0), mg = zoneMargin(st, g);
      blank(y, q.y0, surf);
      const yg = Math.max(lift(g.win, q.y0, ya, u0), Math.min(u0, over));
      if (yg > ya) blank(ya, yg, surf);
      if (yg < u0) for (const [a, b, free] of split(r.s0, r.s1, taken)) {
        const yc = taken.length ? Math.min(u0, q.y0 + g.win.floorH) : u0;
        if (!free) m.paint(surf).wall(e, a, b, yg, yc, a, yg - q.y0);
        else if (useG) grid(c, e, a, b, yg, q.y0, yc, g.win.floorH, g.bay, mg, g.win, gid, g.wall, here, shift, taken.length ? 0 : forced(w, r, g), g.second);
        else if (st.floors > 0 && !narrow && st.floorH <= g.h + 0.01 && kept(c.model, w)) grid(c, e, a, b, yg, q.y0, yc, st.floorH, st.bay, st.margin, st.win, wid, surf, here, shift);
        else if (st.floors > 0 && !narrow && b - a > 8 && st.floorH <= g.h + 0.01) grid(c, e, a, b, yg, q.y0, yc, st.floorH, st.bay * 2.5, 2, st.win, wid, surf, here, shift);
        else stackPlain(m.paint(surf, 0, gr), e, a, b, yg, yc, yg - q.y0, seam);
      }
      if (taken.length && u0 - q.y0 - g.win.floorH > 0.01) grid(c, e, r.s0, r.s1, Math.max(yg, q.y0 + g.win.floorH), q.y0, u0, g.win.floorH, g.bay, mg, g.win, useG ? gid : 0, surf, here, shift);
      if (useG && g.street && keeps(c) && st.floors > 0 && !taken.length) { m.paint(st.trim); strip(c, e, r.s0, r.s1, u0 - 0.1, u0 + 0.2, 0.18); }
      if (useG && g.win.mode === MODE.store && c.lod <= 1 && !taken.length && !r.screen && (st.feat.has('awnings') || (keeps(c) && st.arch === 'storefront' && !c.model.shops.length && isGeneric(c.model.b)))) awnings(c, e, r.s0, r.s1, q.y0, g.bay, g.win, mg, st, here, forced(w, r, g));
      y = u0;
    }
    if (st.floors > 0 && y < uy) {
      blank(y, u0, st.wall);
      let ya = Math.max(y, u0);
      const t = Math.max(lift(st.win, u0, ya, uy), Math.min(uy, over)), force = forced(w, r);
      blank(ya, t, st.wall); ya = t;
      if (ya < uy && how === 'blank') { blank(ya, uy, st.wall); if (!narrow && c.lod === 0) blankWall(c, e, r.s0, r.s1, ya, q.y1, st, here); }
      else if (ya < uy) {
        if (!st.exact && st.win.mode === MODE.none && c.lod === 0 && q.grounded && !taken.length && (q.part < 0 || q.area > 200)) blankWall(c, e, r.s0, r.s1, Math.max(ya, r.g1), q.y1, st, here);
        const bay = how === 'sparse' ? st.bay * 2.2 : st.bay;
        if (!g && taken.length && ya <= u0 + 0.01) {
          const y1 = u0 + st.floorH;
          for (const [a, b, free] of split(r.s0, r.s1, taken)) grid(c, e, a, b, ya, u0, Math.min(y1, uy), st.floorH, bay, free ? st.margin : 0, st.win, free ? wid : 0, st.wall, here, shift);
          ya = Math.min(y1, uy);
        }
        if (uy - ya > 0.01) grid(c, e, r.s0, r.s1, ya, u0, uy, st.floorH, bay, st.margin, st.win, wid, st.wall, here, shift, force, st.second);
      }
      y = uy;
    }
    if (st.top && y < uy + st.top.h) {
      blank(y, uy, st.wall);
      const tt = Math.max(y, uy, Math.min(uy + st.top.h, over));
      if (over > uy) blank(Math.max(y, uy), tt, st.top.wall);
      grid(c, e, r.s0, r.s1, tt, uy, uy + st.top.h, st.top.win.floorH, st.top.bay, zoneMargin(st, st.top), st.top.win, how === 'blank' ? 0 : tid, st.top.wall, here, shift, forced(w, r, st.top), st.top.second);
      y = uy + st.top.h;
    }
    blank(y, top, st.top?.wall ?? st.wall);
  }
  c.slot = undefined;
}

function split(s0: number, s1: number, taken: [number, number][]): [number, number, boolean][] {
  if (!taken.length) return [[s0, s1, true]];
  const out: [number, number, boolean][] = [];
  let s = s0;
  for (const [a, b] of [...taken].sort((p, q) => p[0] - q[0])) {
    if (b <= s) continue;
    if (a > s + 0.01) out.push([s, a, true]);
    out.push([Math.max(s, a), Math.min(b, s1), false]); s = Math.min(b, s1);
  }
  if (s1 > s + 0.01) out.push([s, s1, true]);
  return out;
}

function grid(c: Ctx, e: Edge, s0: number, s1: number, ya: number, y0: number, yb: number, fh: number, bay: number, margin: number, win: Win, id: number, surf: Surf, doors: Door[], shift: number, force = 0, second?: Style['second'], row?: [number, number, number]) {
  const { m } = c;
  if (yb - ya < 0.005) return;
  const floor = id && win.keep ? clearFloor(win, ya, y0, yb, fh) : undefined;
  if (floor !== undefined) return layAbove(m, e, ya, () => grid(c, e, s0, s1, floor, y0, yb, fh, bay, margin, win, id, surf, doors, shift, force, second));
  const cont = (win.mode === MODE.ribbon || win.mode === MODE.curtain) && win.lift !== -2;
  const [n, bw, a] = row ?? (id ? layout(s0, s1, bay, margin, win, force) : [0, bay, s0]);
  const parts = !row && id && win.mode === MODE.store && doors.length && yb - y0 < fh * 1.5 ? besideDoors(s0, s1, n, bw, a, win, doors) : undefined;
  if (parts) {
    let s = s0, k = shift;
    for (const p of parts) {
      grid(c, e, s, p.s0, ya, y0, yb, fh, bay, margin, win, 0, surf, doors, k);
      grid(c, e, p.s0, p.s1, ya, y0, yb, fh, bay, margin, win, id, surf, doors, k, 0, second, [p.n, p.bw, p.a]);
      s = p.s1; k += p.n;
    }
    grid(c, e, s, s1, ya, y0, yb, fh, bay, margin, win, 0, surf, doors, k);
    return;
  }
  const plainQ = (a: number, b: number, p: number, q: number, s = surf) => { if (b - a > 0.005 && q - p > 0.005) stackPlain(m.paint(s, 0, c.gr), e, a, b, p, q, p - y0, c.bw ? y0 + 0.02 : undefined); };
  if (n < 1) {
    plainQ(s0, s1, ya, yb);
    if (second && s1 - s0 > 6) {
      const L = s1 - s0, k = Math.max(1, Math.round(L / 14)), wd = (L / k) * second.share;
      m.paint(second.wall, 0, c.gr);
      for (let i = 0; i < k; i++) { const mid = s0 + ((i + 0.5) * L) / k; m.wall(e, mid - wd / 2, mid + wd / 2, ya, yb, mid - wd / 2, ya - y0, 0.02); }
    }
    return;
  }
  const unit = Math.max(1, Math.min(Math.floor(n / 2), Math.round(5 / bw))), blocks = Math.ceil(n / unit), alt = second ? Math.min(blocks - 1, Math.max(1, Math.round(blocks * second.share))) : 0;
  const coat = (i: number) => { if (!second || alt < 1) return surf; const k = Math.floor(i / unit); return Math.floor(((k + 1) * alt) / blocks + 0.5) > Math.floor((k * alt) / blocks + 0.5) ? second.wall : surf; };
  const b = a + bw * n;
  const yStart = ya > y0 + 0.01 ? Math.min(yb, y0 + Math.ceil((ya - y0) / fh - 0.01) * fh) : ya;
  plainQ(s0, s1, ya, yStart);
  if (yb - yStart < 0.01) return;
  let yEnd = yb;
  if (Math.abs((yb - y0) / fh - Math.round((yb - y0) / fh)) > 0.01) yEnd = Math.max(yStart, y0 + Math.floor((yb - y0) / fh) * fh);
  plainQ(s0, s1, yEnd, yb);
  if (yEnd - yStart < 0.01) return;
  plainQ(s0, a, yStart, yEnd); plainQ(b, s1, yStart, yEnd);
  const cut = new Array<number>(n).fill(yStart);
  const reach = (win.w / 2);
  for (const o of doors) {
    const half = (o.kind === 'portico' && !o.cols ? o.span / 2 - 0.5 : o.kind === 'surround' || o.kind === 'arch' ? o.w / 2 + 0.6 : o.w / 2 + 0.15);
    const topY = o.ground + o.rise + o.h + (o.kind === 'portico' ? (o.cols ? 0.5 : 1.2) : o.kind === 'awning' ? 1.4 : o.kind === 'recess' ? 1.2 : o.kind === 'arch' ? o.w / 2 + 0.4 : o.kind === 'surround' ? 1.4 : 0.5);
    if (o.kind === 'store' && win.mode === MODE.store) continue;
    if (topY < yStart + win.sill) continue;
    const upto = Math.min(yEnd, y0 + Math.ceil((topY - win.sill - y0) / fh) * fh);
    for (let i = 0; i < n; i++) { const mid = a + (i + 0.5) * bw, rr = cont ? bw / 2 : reach; if (Math.abs(mid - o.s) < half + rr - 0.1) cut[i] = Math.max(cut[i], upto); }
  }
  let holes: ([number, number][] | undefined)[] | undefined;
  if (m.cuts?.e === e && win.mode !== MODE.none) for (const k of [...m.cuts.list].sort((p, q) => p.y0 - q.y0)) {
    if ((k.coat && !k.blank) || k.y0 > yEnd - fh + win.sill + win.h || k.y1 < yStart + win.sill || k.s1 < a || k.s0 > b) continue;
    const upto = Math.min(yEnd, y0 + Math.ceil((k.y1 - win.sill - y0) / fh) * fh), rr = cont ? bw / 2 : reach;
    const from = y0 + Math.max(0, Math.floor((k.y0 - win.sill - win.h - y0) / fh) + 1) * fh;
    if (from >= upto - 0.01) continue;
    for (let i = 0; i < n; i++) {
      const mid = a + (i + 0.5) * bw;
      if (!(k.s0 < mid + rr - 0.05 && k.s1 > mid - rr + 0.05)) continue;
      if (from <= cut[i] + 0.01) { cut[i] = Math.max(cut[i], upto); continue; }
      const l = ((holes ??= [])[i] ??= []), last = l[l.length - 1];
      if (last && from <= last[1] + 0.01) last[1] = Math.max(last[1], upto); else l.push([from, upto]);
    }
  }
  if (win.mode === MODE.punched && n >= 8 && yb - y0 > fh * 1.5 && BREAKS.has(c.model.arch) && isGeneric(c.model.b)) {
    const per = 4 + (c.model.seed % 3), k = Math.floor((n - 2) / (per + 1));
    for (let i = 1; i <= k; i++) cut[Math.round((n * i) / (k + 1))] = yEnd;
  }
  holes = clearBays(c.model, e, cut, holes, a, bw, yStart, yEnd, fh, win);
  const hung = layHungDoors(c, e, cut, holes, a, bw, yStart, yEnd, y0, fh, win, shift, coat);
  if (hung) holes = hung.holes;
  if (holes) for (let i = 0; i < n; i++) {
    const l = holes[i];
    if (!l || cut[i] >= yEnd - 0.005) continue;
    const s = coat(i), p = a + i * bw;
    let y = yStart;
    const stop = (t: number) => { if (t > y + 0.005) { if (hung) hung.fill(i, y, t); else m.paint(s).wall(e, p, p + bw, y, t, p, y - y0); } y = Math.max(y, t); };
    const open = (t: number) => { if (t > y + 0.005) m.paint(s, id, bw).wall(e, p, p + bw, y, t, (i + shift) * bw, y - y0); y = Math.max(y, t); };
    c.bw?.broken(m, e, a, bw, n, win, i, cut[i], l, yEnd, s, s0, s1);
    stop(cut[i]);
    for (const [u, v] of l) { open(u); stop(v); }
    open(yEnd);
    cut[i] = NaN;
  }
  const sillsTaken = c.bw?.cells(m, e, a, bw, win, cut, yEnd, y0, fh, shift, coat, s0, s1);
  if (win.uneven) {
    for (let i = 0; i < n; i++) {
      if (Number.isNaN(cut[i])) continue;
      const s = coat(i);
      plainQ(a + i * bw, a + (i + 1) * bw, yStart, cut[i], s);
      for (let p = cut[i]; p < yEnd - 0.01; p += fh) {
        const h = ((i * 7919 + Math.round((p - y0) / fh) * 104729 + (shift + 3) * 1299709 + Math.round(win.seed) * 31) >>> 0) % 97;
        if (h < 30 && n > 1) plainQ(a + i * bw, a + (i + 1) * bw, p, p + fh, s);
        else m.paint(s, id, bw).wall(e, a + i * bw, a + (i + 1) * bw, p, p + fh, (i + shift) * bw, p - y0);
      }
    }
    return;
  }
  for (let i = 0; i < n;) {
    if (Number.isNaN(cut[i])) { i++; continue; }
    let j = i + 1;
    const s = coat(i);
    while (j < n && cut[j] === cut[i] && coat(j) === s) j++;
    plainQ(a + i * bw, a + j * bw, yStart, cut[i], s);
    if (cut[i] < yEnd - 0.005) m.paint(s, id, bw).wall(e, a + i * bw, a + j * bw, cut[i], yEnd, (i + shift) * bw, cut[i] - y0);
    if (c.relief > 0 && !sillsTaken && !m.facade?.carves(win) && win.trimBits & TRIM.sill && win.mode !== MODE.curtain) {
      const floors = Math.min(Math.round((yEnd - cut[i]) / fh), 6);
      for (let f = 0; f < floors && c.relief > 0; f++) {
        const y = cut[i] + f * fh + win.sill;
        if (c.slot !== undefined && y + win.h <= c.slot) continue;
        m.paint(c.model.arch === 'house' ? plain(win.trim) : plain(win.trim, S.dressed));
        if (cont) { m.relief(e, a + i * bw, a + j * bw, y - 0.13, y, 0.08, true); c.relief--; continue; }
        for (let k = i; k < j; k++) { const mid = a + (k + 0.5) * bw, hw = Math.min(asDrawn(win).w / 2 + 0.1, bw / 2); m.relief(e, mid - hw, mid + hw, y - 0.13, y, 0.09, true); }
        c.relief -= j - i;
      }
    }
    i = j;
  }
}

const BREAKS = new Set<string>(['midcentury', 'modern', 'brutalist', 'georgian']);

function blankWall(c: Ctx, e: Edge, s0: number, s1: number, y0: number, y1: number, st: Style, doors: Door[]) {
  const L = s1 - s0, { m } = c;
  if (L < 10 || y1 - y0 < 2.5 || st.arch === 'house' || st.arch === 'shed') return;
  const count = Math.round(L / 7.5), step = L / count;
  const free = (s: number) => !doors.some((o) => Math.abs(o.s - s) < o.span / 2 + 1.2);
  if (!st.feat.has('fins')) {
    m.paint(plain(shade(st.wall.c, 0.9), st.wall.s), 0, c.gr);
    for (let i = 1; i < count; i++) { const s = s0 + i * step; if (free(s)) m.relief(e, s - 0.3, s + 0.3, y0 - 0.6, y1 - st.cornice * 1.5, 0.14); }
  }
  if (!c.fine) return;
  const k = c.model.seed % count;
  for (let i = 0; i < count; i++) {
    const s = s0 + (i + 0.5) * step;
    if ((i + k) % 3 !== 0 || !free(s)) continue;
    m.paint(plain(0x8a8c8a, S.louver)).relief(e, s - 0.7, s + 0.7, y0 + 1.2, y0 + 2.2, 0.06);
    m.paint(plain(0x5a5c5c, S.metal)).relief(e, s + 1.2, s + 1.26, y0 - 0.2, y0 + 2.4, 0.08);
    m.paint(plain(0x777a78)).relief(e, s + 1.05, s + 1.45, y0 + 1.1, y0 + 1.6, 0.18);
  }
}

function awnings(c: Ctx, e: Edge, s0: number, s1: number, y0: number, bay: number, win: Win, margin: number, st: Style, doors: Door[], force = 0, always = false, row?: [number, number, number]) {
  if (c.model.b.canopies?.length) return;
  const [n, bw, a0] = row ?? layout(s0, s1, bay, margin, win, force), head = y0 + win.sill + win.h, hw = Math.min(win.w + (win.mode === MODE.store ? 0 : 0.16), bw - 0.2) / 2;
  const parts = !row && win.mode === MODE.store && (st.ground?.h ?? 0) < win.floorH * 1.5 ? besideDoors(s0, s1, n, bw, a0, win, doors) : undefined;
  if (parts) { for (const p of parts) awnings(c, e, p.s0, p.s1, y0, bay, win, margin, st, doors, 0, always, [p.n, p.bw, p.a]); return; }
  const seat = awningSeats(c.model, e, win.mode === MODE.store ? doors : undefined, hw);
  for (let i = 0; i < n; i++) {
    const mid = a0 + (i + 0.5) * bw, a = mid - hw, b = mid + hw, over = seat?.(mid, head), y = over?.y1 ?? head;
    if (seat && !over) continue;
    if (win.mode !== MODE.store) { if ((!always && (i % 2 || win.sill + win.h < 1.9)) || doors.some((o) => Math.abs(o.s - mid) < bw / 2 + 1)) continue; }
    else if (doors.some((o) => o.main && Math.abs(o.s - mid) < bw / 2 + 1) && c.model.b.name) continue;
    if (c.m.cuts?.e === e && c.m.cuts.list.some((k) => !k.coat && k.s0 < b && k.s1 > a && k.y0 < y + 0.1 && k.y1 > y - 0.75)) continue;
    c.made.add('awnings');
    closedAwning(c.m, e, a, b, y + 0.1, y - 0.5, y - 0.75, 1.3, plain(st.awning));
  }
}


function glazing(c: Ctx, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number, frame: number, room: number, cols = 1, mode: number = MODE.punched, wall?: Surf, lit = LONE_FULL) {
  const w = Math.round((s1 - s0) * 10) / 10, h = Math.round((y1 - y0) * 10) / 10;
  const id = c.kit.id(`g${w}|${h}|${frame}|${room}|${cols}|${mode}|${lit}`, { mode, floorH: h, w, h, sill: 0, recess: 0.05, cols, rows: 1, trim: frame, trimBits: 0, frame, frameW: 0.07, seed: 3, lit, room, band: 0, glass: 0x2e3a40, group: 1, shutter: 0, accent: 0, lift: h < 1.6 ? 0.9 : 0.25 });
  c.m.paint(wall ?? plain(frame), id, s1 - s0).wall(e, s0, s1, y0, y1, 0, 0, o);
}

function doorLeaves(c: Ctx, o: Door, e: Edge, st: Style, y: number, off: number) {
  const { m } = c, a = o.s - o.w / 2, b = o.s + o.w / 2;
  if (o.leaf === 'overhead' || o.leaf === 'open') {
    if (o.leaf === 'open') {
      if (!o.through) m.paint(plain(0x151515)).wall(e, a, b, y, y + o.h, 0, 0, off);
      m.paint(plain(0xd8b020)).ebox(e, a, b, y + o.h, y + o.h + 0.25, 0, off + 0.15);
      m.paint(DARK).ebox(e, a - 0.2, a, y, y + o.h + 0.25, 0, off + 0.15); m.ebox(e, b, b + 0.2, y, y + o.h + 0.25, 0, off + 0.15);
    } else {
      if (o.fullView !== undefined) { const f = o.fullView; drawFullView(m, e, o, y, off, f, (p, q, lo, hi, n) => glazing(c, e, p, q, lo, hi, off, f, ROOM.hall, n)); }
      else m.paint(plain(o.color, S.siding)).wall(e, a, b, y, y + o.h, 0, 0, off);
      m.paint(st.trim).ebox(e, a - 0.12, b + 0.12, y + o.h, y + o.h + 0.15, 0, off + 0.05);
      m.ebox(e, a - 0.12, a, y, y + o.h, 0, off + 0.05); m.ebox(e, b, b + 0.12, y, y + o.h, 0, off + 0.05);
    }
    return;
  }
  if (drawTrueDoor(c, o, e, (p, r, lo, hi, z, f, k, home) => glazing(c, e, p, r, lo, hi, z, f, home ? ROOM.home : ROOM.hall, k))) return;
  const n = o.w < 1.5 ? 1 : Math.max(2, 2 * Math.round(o.w / 2.2)), lw = o.w / n;
  const woody = o.leaf === 'wood' || o.leaf === 'glazed_wood';
  for (let i = 0; i < n; i++) {
    const p = a + i * lw, q = p + lw;
    if (woody) {
      m.paint(plain(o.color, S.door));
      m.q(m.v(...at(e, p, y, off), e.nx, 0, e.nz, 0, 0), m.v(...at(e, q, y, off), e.nx, 0, e.nz, 1, 0), m.v(...at(e, q, y + o.h, off), e.nx, 0, e.nz, 1, 1), m.v(...at(e, p, y + o.h, off), e.nx, 0, e.nz, 0, 1));
      if (o.leaf === 'glazed_wood') glazing(c, e, p + lw * 0.2, q - lw * 0.2, y + o.h * 0.5, y + o.h - 0.18, off + 0.01, o.color, ROOM.home, lw > 0.8 ? 2 : 1);
      if (c.fine && !c.lod) { const k = i % 2 ? p + 0.12 : q - 0.12; m.paint(plain(0xb09050, S.metal)).ebox(e, k - 0.03, k + 0.03, y + 0.95, y + 1.1, off, off + 0.06); }
    } else if (o.leaf === 'metal') m.paint(plain(o.color, S.metal)).wall(e, p, q, y, y + o.h, 0, 0, off);
    else glazing(c, e, p, q, y, y + o.h, off, o.color, ROOM.hall);
  }
  if (c.fine && !c.lod && !woody && o.kind !== 'flush') for (let i = 0; i < n; i++) { const k = a + i * lw + (i % 2 ? 0.15 : lw - 0.15); m.paint(STEEL).ebox(e, k - 0.02, k + 0.02, y + 0.8, y + 1.4, off, off + 0.07); }
}

function steps(c: Ctx, e: Edge, a: number, b: number, g: number, rise: number, land: number, surf: Surf) {
  if (rise < 0.08) return;
  const n = Math.ceil(rise / 0.17), r = rise / n, t = 0.32;
  land = rampLanding(e, a, b, land);
  c.m.paint(surf);
  if (c.terraced) {
    if (land > 0.1) c.m.ebox(e, a, b, g - 1.2, g + rise, 0, land, 1);
    c.col?.faceTo([at(e, a, g + rise, 0), at(e, b, g + rise, 0), at(e, b, g + rise, land), at(e, a, g + rise, land)], 0, 1, 0);
    return;
  }
  if (c.lod && n > 2) {
    const top = g + rise, out = land + (n - 1) * t, m = c.m;
    const foot = g + r / 2;
    m.faceTo([at(e, a, top, 0), at(e, b, top, 0), at(e, b, top, land), at(e, a, top, land)], 0, 1, 0);
    m.faceTo([at(e, a, top, land), at(e, b, top, land), at(e, b, foot, out), at(e, a, foot, out)], 0, 1, 0);
    m.wall(e, a, b, g - 1.2, foot, a, 0, out);
    for (const [s, k] of [[a, -1], [b, 1]]) m.faceTo([at(e, s, g - 1.2, 0), at(e, s, top, 0), at(e, s, top, land), at(e, s, foot, out), at(e, s, g - 1.2, out)], e.tx * k, 0, e.tz * k);
  } else for (let i = 0; i < n; i++) c.m.ebox(e, a, b, g - 1.2, g + rise - i * r, i ? land + (i - 1) * t : 0, land + i * t, 1);
  layRamp(c.m, c.col, e, land, !c.lod && c.fine);
  if (n >= 4 && c.lod === 0 && b - a < 8) {
    railsOf(c.col)?.flight(e, a, b, g, rise, land);
    c.m.paint(DARK);
    const up = (p: P3): P3 => [p[0], p[1] + 0.9, p[2]];
    for (const s of [a + 0.1, b - 0.1]) {
      const p0 = at(e, s, g + r, land + (n - 1.5) * t), p1 = at(e, s, g + rise, land);
      c.m.beam(p0, up(p0), 0.05); c.m.beam(p1, up(p1), 0.05); c.m.beam(up(p0), up(p1), 0.05);
      const end = railEnd(s, (a + b) / 2, land);
      if (end < land) c.m.beam(up(p1), at(e, s, g + rise + 0.9, end), 0.05);
    }
  }
  if (c.col) {
    const out = land + n * t, top = g + rise;
    noteTreads(c.col, e, a, b, g, rise, land, n, t);
    c.col.faceTo([at(e, a, top, 0), at(e, b, top, 0), at(e, b, top, land), at(e, a, top, land)], 0, 1, 0);
    c.col.faceTo([at(e, a, top, land), at(e, b, top, land), at(e, b, g, out), at(e, a, g, out)], 0, 1, 0);
    c.col.faceTo([at(e, a, g - 0.5, 0), at(e, a, top, 0), at(e, a, top, land), at(e, a, g, out), at(e, a, g - 0.5, out)], -e.tx, 0, -e.tz);
    c.col.faceTo([at(e, b, g - 0.5, 0), at(e, b, top, 0), at(e, b, top, land), at(e, b, g, out), at(e, b, g - 0.5, out)], e.tx, 0, e.tz);
  }
}

function ramp(c: Ctx, o: Door, e: Edge, from: number) {
  const rise = o.rise, len = Math.min(rise * 8, 10);
  const right = e.len - o.s >= o.s, dir = right ? 1 : -1, s0 = o.s + dir * from, L = Math.min(len, (right ? e.len - s0 : s0) - 0.2);
  if (L < 1.5) return;
  const s1 = s0 + dir * L, w = 1.4, o0 = 0.05, top = o.ground + rise, g = o.ground, { m } = c;
  const deck = [at(e, s0, top, o0), at(e, s1, g, o0), at(e, s1, g, o0 + w), at(e, s0, top, o0 + w)];
  const side = [at(e, s0, g - 0.8, o0 + w), at(e, s1, g - 0.8, o0 + w), at(e, s1, g, o0 + w), at(e, s0, top, o0 + w)];
  collide(c, (b) => { b.paint(CONCRETE).faceTo(deck, 0, 1, 0); b.faceTo(side, e.nx, 0, e.nz); });
  railsOf(c.col)?.ramp(o, e, s0, s1, top, g, w);
  if (c.lod || !c.fine) return;
  m.paint(DARK).beam(at(e, s0, top + 0.9, w), at(e, s1, g + 0.9, w), 0.05);
  for (let t = 0; t <= 1.01; t += 0.25) { const p = at(e, s0 + (s1 - s0) * t, top - rise * t, w); m.beam(p, [p[0], p[1] + 0.9, p[2]], 0.05); }
}

function column(c: Ctx, e: Edge, s: number, o: number, y0: number, y1: number, r: number, surf: Surf, round = true, order = 'doric') {
  const [x, , z] = at(e, s, 0, o);
  c.m.paint(surf);
  if (c.bw?.column(c.m, e, s, o, y0, y1, r, surf, round, order)) return;
  if (round && order === 'plain_round') c.m.cyl(x, y0, z, r, r, y1 - y0, c.lod ? 6 : 10, false);
  else if (round && c.lod === 0) {
    const fancy = order === 'corinthian' || order === 'composite', capH = r * (fancy ? 2.2 : order === 'ionic' ? 1 : 0.8);
    c.m.box(x, y0, z, r * 2.5, r * 0.8, r * 2.5, e.tx, e.tz);
    c.m.cyl(x, y0 + r * 0.8, z, r, r * 0.85, y1 - y0 - r * 0.8 - capH, 10, false);
    if (fancy) { c.m.cyl(x, y1 - capH, z, r * 0.85, r * 1.35, capH * 0.8, 8, false); c.m.box(x, y1 - capH * 0.2, z, r * 3, capH * 0.2, r * 3, e.tx, e.tz, 0); }
    else if (order === 'ionic') c.m.box(x, y1 - capH, z, r * 3.4, capH, r * 2, e.tx, e.tz, 0);
    else c.m.box(x, y1 - capH, z, r * 2.5, capH, r * 2.5, e.tx, e.tz, 2);
  } else if (round) c.m.cyl(x, y0, z, r, r * 0.85, y1 - y0, 6, false);
  else c.m.box(x, y0, z, r * 2, y1 - y0, r * 2, e.tx, e.tz, 3);
  c.col?.box(x, y0, z, r * 2, y1 - y0, r * 2, e.tx, e.tz, 3);
}

function gableOut(c: Ctx, e: Edge, a: number, b: number, y: number, d: number, h: number, roof: Surf, face: Surf) {
  const mid = (a + b) / 2;
  c.m.paint(roof);
  c.m.faceTo([at(e, a, y, 0), at(e, a, y, d), at(e, mid, y + h, d), at(e, mid, y + h, 0)], 0, 1, 0);
  c.m.faceTo([at(e, b, y, 0), at(e, b, y, d), at(e, mid, y + h, d), at(e, mid, y + h, 0)], 0, 1, 0);
  c.m.paint(face);
  c.m.faceTo([at(e, a, y, d), at(e, b, y, d), at(e, mid, y + h, d)], e.nx, 0, e.nz);
  if (c.lod === 0) mountStoop(c.m, c.model, e, a, b, y, d, face);
}

const isRound = (k: Colonnade) => k.order !== 'square' && k.kind !== 'piers';

function columnsOf(c: Ctx, k: Colonnade, y0 = k.y0, y1 = k.y0 + k.h) {
  const e = k.wall.e, door = c.model.doors!.filter((o) => o.wall === k.wall);
  if (k.arc) { k.at.forEach((s, i) => column(c, e, s, k.arc!.out[i], y0, y1, k.r, k.surf, isRound(k), k.order)); return; }
  for (const s of k.at) {
    if (k.out < 1 && door.some((o) => Math.abs(o.s - s) < o.w / 2 + k.r + 0.1)) continue;
    if (door.some((o) => o !== k.door && !sharesPorch(k, o) && (o.kind === 'vestibule' || o.kind === 'porch' || o.kind === 'portico' || o.kind === 'canopy') && Math.abs(o.s - s) < o.span / 2 + 0.2)) continue;
    if (!k.out && !isRound(k)) { if (c.bw?.flatColumn(c.m, e, k.mass, s, k.r, y0, y1, k.surf, Math.min(0.35, k.r * 0.6))) continue; c.m.paint(k.surf).relief(e, s - k.r, s + k.r, y0, y1, Math.min(0.35, k.r * 0.6)); continue; }
    if (!squareColumn(c, k, e, s, k.out, y0, y1)) column(c, e, s, Math.max(k.out, 0.02), y0, y1, k.r, painted(c.model, k, k.surf), isRound(k), k.order);
  }
}

function bowRoof(c: Ctx, k: Colonnade, t: number, th: number) {
  const e = k.wall.e, [a, b, d] = k.arc!.o, n = c.lod ? 10 : 18, pad = k.r + 0.15;
  bowSlab(c.m.paint(k.surf), e, bowArc(a - pad, b + pad, d + pad, n), t, t + th);
  if (c.lod < 2) bowSlab(c.m, e, bowArc(a - pad - 0.15, b + pad + 0.15, d + pad + 0.15, n), t + th, t + th + 0.18);
}

function curvedRow(c: Ctx, k: Colonnade) {
  const { m } = c, q = c.model.masses[k.mass], { feet, trace } = k.path!;
  const t = k.y0 + k.h, th = Math.min(0.8, Math.max(0.35, k.h * 0.06)), half = k.r + 0.08;
  for (const f of feet) column(c, f, 0, 0, Math.min(k.y0, q.foot) - 0.5, t, k.r, k.surf, isRound(k), k.order);
  const band = (y0: number, y1: number, back: number) => {
    m.paint(k.surf);
    const es = trace.map((p, i): Edge => ({ ...edgeAB(trace[Math.max(0, i - 1)], trace[Math.min(trace.length - 1, i + 1)]), a: p }));
    for (let i = 1; i < es.length; i++) {
      const A = es[i - 1], B = es[i], O = (e: Edge, y: number, o: number) => at(e, 0, y, o), f = edgeAB(trace[i - 1], trace[i]);
      m.faceTo([O(A, y0, half), O(B, y0, half), O(B, y1, half), O(A, y1, half)], f.nx, 0, f.nz);
      m.faceTo([O(A, y0, -back), O(B, y0, -back), O(B, y1, -back), O(A, y1, -back)], -f.nx, 0, -f.nz);
      for (const [y, u] of [[y1, 1], [y0, -1]]) m.faceTo([O(A, y, half), O(B, y, half), O(B, y, -back), O(A, y, -back)], 0, u, 0);
    }
    for (const [e, u] of [[es[0], -1], [es[es.length - 1], 1]] as const) m.faceTo([at(e, 0, y0, half), at(e, 0, y0, -back), at(e, 0, y1, -back), at(e, 0, y1, half)], e.tx * u, 0, e.tz * u);
  };
  band(t, t + th, k.wall.arc && k.out > 0.5 ? k.out : half);
  if (k.h > 6) {
    const st = k.wall.style, fh = st.ground?.win.floorH ?? st.floorH, tiers = Math.max(1, Math.round(k.h / Math.max(2.6, fh)));
    for (let i = 1; i < tiers; i++) { const y = k.y0 + (k.h * i) / tiers; band(y - th / 2, y + th / 2, half); }
  }
}

function colonnade(c: Ctx, k: Colonnade) {
  if (k.path) { curvedRow(c, k); return; }
  const { m } = c, e = k.wall.e, q = c.model.masses[k.mass], a = k.at[0] - k.r - 0.1, b = k.at[k.at.length - 1] + k.r + 0.1, t = k.y0 + k.h;
  if (k.under) {
    for (const s of k.at) {
      const round = isRound(k), shaped = round && !c.lod && !c.col && k.order !== 'plain_round';
      if (shaped) { const [x, , z] = at(e, s, 0, k.out); m.paint(k.surf).box(x, k.y0 - 1, z, k.r * 2.5, 1, k.r * 2.5, e.tx, e.tz, 3); }
      column(c, e, s, k.out, shaped ? k.y0 : k.y0 - 0.6, t, k.r, k.surf, round, k.order);
    }
    return;
  }
  if (!k.out) { columnsOf(c, k); return; }
  if (k.kind === 'pilotis') {
    columnsOf(c, k, Math.min(k.y0, q.foot) - 0.5, t);
    m.paint(k.surf).relief(e, Math.max(0, a - 1), Math.min(e.len, b + 1), t, t + 0.4, k.out + k.r + 0.05);
    return;
  }
  columnsOf(c, k, Math.min(k.y0, q.foot) - 0.5, t);
  const th = k.kind === 'porch_posts' ? 0.25 : Math.min(0.9, k.h * 0.14 + 0.15);
  if (k.arc) { bowRoof(c, k, t, th); return; }
  m.paint(k.surf).ebox(e, a, b, t, t + th, 0, k.out + k.r + 0.1);
  if (k.pediment) gableOut(c, e, a - 0.15, b + 0.15, t + th, k.out + k.r + 0.25, Math.min(4, (b - a) * 0.2), k.surf, k.surf);
}

function doorHood(model: Model, o: Door) {
  const st = o.wall.style, e = o.wall.e, q = model.masses[o.mass];
  const colonnade = o.main && o.depth > 1.8 && !(Array.isArray(model.b.columns) && model.b.columns.length) && (st.feat.has('colonnade') || st.feat.has('columns') || st.feat.has('pilotis'));
  const hw = Math.min(colonnade ? o.w / 2 + 5 : o.w / 2 + (o.w > 2.5 ? 1.5 : 0.6), Math.max(o.w / 2, o.room ? Math.min(o.s - o.room[0], o.room[1] - o.s) - 0.05 : Math.min(o.s, e.len - o.s))), cy = o.ground + o.rise + o.h + 0.35;
  const cs = st.trimGiven && st.exact ? st.trim : st.arch === 'modern' || st.arch === 'tower' ? plain(0x3c4044, S.metal) : st.arch === 'apartment' ? plain(st.accent) : plain(st.trim.c, S.concrete);
  const th = o.w > 2.5 || colonnade || (o.main && !!model.b.name && st.arch !== 'house' && st.arch !== 'apartment' && q.y1 > cy + 0.8) ? 0.6 : 0.25;
  return fitHood(model, o, { d: o.depth, hw, cy, cs, th: hoodSlab(model, o, th, colonnade), colonnade });
}
let signBuf: MeshBuf | undefined;
function probeSigns(model: Model, clear?: Clear) {
  const m = (signBuf ??= new MeshBuf(512));
  m.nv = m.ni = 0; m.cuts = null;
  const c: Ctx = { pause: Infinity, slice: Infinity, made: new Set(), done: new Set(), gr: 0, m, col: null, lod: 0, model, kit: { id: () => 0 }, ex: { signs: [], lamps: [] }, fine: false, relief: 0, clear };
  for (const o of model.doors!) if (o.main) entrance(c, o);
  wallSigns(c);
  return c.ex.signs;
}
lendWhenReady(() => lendPiers({ glazed: showsZone, signs: (model) => probeSigns(model) }));
const ahead = new WeakMap<Model, { cover: unknown; doors: unknown; l: SignSpot[] }>();
function signsAhead(model: Model, clear?: Clear) {
  let a = ahead.get(model);
  if (!a || a.cover !== model.cover || a.doors !== model.doors) ahead.set(model, (a = { cover: model.cover, doors: model.doors, l: probeSigns(model, clear) }));
  return a.l;
}
const layWall = (model: Model, mi: number, w: Wall, m: MeshBuf) => {
  const c: Ctx = { pause: Infinity, slice: Infinity, made: new Set(), done: new Set(), gr: 0, m, col: null, lod: 1, model, kit: { id: () => 0 }, ex: { signs: [], lamps: [] }, fine: false, relief: 0 };
  cut(c, w); wall(c, model.masses[mi], model.detail![mi], w, doorsOn(model.doors!, w), model.masses[mi].y1);
};
lendWhenReady(() => lendClearance({ hood: doorHood, lay: layWall }));
lendWhenReady(() => lendLampWalls(layWall));

interface Hood { wall: Wall; s0: number; s1: number; y: number; t: number; d: number; c: number; arc?: XZ[] }
function hoodsOf(model: Model): Hood[] {
  const out: Hood[] = [];
  const add = (wall: Wall, k: { kind: string; s0: number; s1: number; y: number; fascia: number; depth: number; surf: Surf; curved?: boolean }, seat = 0) => {
    if (k.kind === 'canopy') out.push({ wall, s0: k.s0, s1: k.s1, y: k.y, t: k.fascia, d: k.depth + seat, c: k.surf.c, arc: k.curved ? bowArc(k.s0, k.s1, k.depth, 16).map(([s, o]): XZ => [s, o + seat]) : undefined });
  };
  for (const d of model.detail!) for (const w of d.walls) for (const k of w.fit?.shades ?? []) add(w, k);
  for (const o of model.doors!) {
    if (claimed(o)) continue;
    if (o.shade) add(o.wall, fitShade(model, o), o.seat);
    else if (o.kind === 'canopy') { const k = doorHood(model, o); add(o.wall, { kind: 'canopy', s0: o.s - k.hw, s1: o.s + k.hw, y: k.cy, fascia: k.th, depth: k.d, surf: k.cs }, o.seat); }
  }
  for (const k of model.columns ?? []) if (!k.door && !k.under && !k.path && k.out > 0 && k.kind !== 'pilotis') add(k.wall, { kind: 'canopy', s0: k.at[0] - k.r - 0.1, s1: k.at[k.at.length - 1] + k.r + 0.1, y: k.y0 + k.h, fascia: k.kind === 'porch_posts' ? 0.25 : Math.min(0.9, k.h * 0.14 + 0.15), depth: k.out + k.r + 0.1, surf: k.surf, curved: !!k.arc });
  return out;
}

function hoodSign(c: Ctx, g: DocSign, p: XZ, nx: number, nz: number, y: number | undefined) {
  let best: Hood | undefined, bs = Infinity, mid = 0;
  for (const k of withValances<Hood>(c.model, hoodsOf(c.model), g.mount, () => !!best)) {
    const e = k.wall.e, dx = p[0] - e.a[0], dz = p[1] - e.a[1], s = dx * e.tx + dz * e.tz, o = dx * e.nx + dz * e.nz;
    if (e.nx * nx + e.nz * nz < 0.7 || k.s1 - k.s0 < 0.8) continue;
    const cc = Math.min(k.s1, Math.max(k.s0, s)), sc = Math.hypot(s - cc, Math.max(0, o - k.d, -o)) + (y === undefined ? 0 : Math.abs(y - k.y));
    if (sc < 6 && sc < bs) { bs = sc; best = k; mid = cc; }
  }
  if (!best) return false;
  const k = best, e = k.wall.e, top = g.mount === 'canopy_top', L = k.s1 - k.s0, rows = g.lines?.length ?? 1;
  const chars = g.lines ? Math.max(...g.lines.map((l) => l.length)) : g.text.length;
  const h = num(g.height, 0.15, 6) ?? (top ? 0.8 * (rows > 1 ? 0.7 * rows : 1) : Math.max(0.4, Math.min(1.6, k.t - 0.06)));
  const room = Math.max(0.6, Math.min(L - 0.1, k.arc ? L * 0.6 : L)), w = Math.min(room, num(g.width, 0.3, 60) ?? Math.min(16, Math.max(1.5, chars * (h / rows) * 0.62)));
  const s = Math.min(k.s1 - w / 2, Math.max(k.s0 + w / 2, mid));
  const front = k.arc ? (top ? Math.min(outAt(k.arc, s - w / 2), outAt(k.arc, s + w / 2)) : outAt(k.arc, s)) : k.d;
  const cy = top ? k.y + k.t + 0.12 + h / 2 : k.y + k.t / 2, off = top ? Math.max(0.3, front - 0.15) : front + 0.05;
  const { fg, bg } = docColors(g, lum(k.c) > 0.5 ? 0x222222 : 0xf2f2f2, k.c), serif = /carv|inscri/.test(g.style ?? '');
  if (top) for (const x of [s - w * 0.35, s + w * 0.35]) c.m.paint(DARK).ebox(e, x - 0.04, x + 0.04, k.y + k.t, cy, off - 0.14, off - 0.06, 3);
  c.m.paint(plain(bg)).ebox(e, s - w / 2, s + w / 2, cy - h / 2, cy + h / 2, off - (top ? 0.12 : 0.08), off);
  c.ex.signs.push(lettered({ text: g.text, p: at(e, s, cy, off + 0.01), nx: e.nx, nz: e.nz, w, h, fg, bg, serif, lit: !serif }, g));
  return true;
}

function valanceSign(c: Ctx, g: DocSign, spot: { wall: Wall; s: number } | undefined, y: number | undefined) {
  const m = c.model, doors = m.doors!.filter((o) => nearDoor(g, o.wall.e));
  const host = spot ?? doors.find((o) => sameOccupant(g.text, o.src.name)) ?? (!m.tenants.length || namesHost(m, g.text) ? doors.find((o) => o.main) : undefined);
  if (!host) return false;
  const bands: Band[] = hoodsOf(m);
  const add = (wall: Wall, k: NonNullable<Door['shade']>, seat = 0) => { if (k.kind === 'awning') bands.push({ wall, s0: k.s0, s1: k.s1, y: k.y, t: k.fascia, d: k.depth + seat, c: k.surf.c }); };
  for (const d of m.detail!) for (const w of d.walls) for (const k of w.fit?.shades ?? []) add(w, k);
  for (const o of m.doors!) if (o.shade) add(o.wall, fitShade(m, o), o.seat); else if (o.kind === 'awning') bands.push(doorValance(o));
  const he = host.wall.e, v = valanceFor(bands, g, pt2(he, host.s), he.nx, he.nz, y, !!spot);
  if (!v) return false;
  const { k, s, cy, w, h } = v, e = k.wall.e, p = at(e, s, cy, k.d + 0.03);
  if (c.ex.signs.some((q) => Math.hypot(q.p[0] - p[0], q.p[2] - p[2]) < (q.w + w) / 2 && Math.abs(q.p[1] - cy) < 0.5)) return false;
  const { fg, bg } = docColors(g, lum(k.c) > 0.5 ? 0x222222 : 0xf2f2f2, k.c);
  c.m.paint(plain(bg)).ebox(e, s - w / 2, s + w / 2, cy - h / 2, cy + h / 2, k.d - 0.04, k.d + 0.02);
  c.ex.signs.push(lettered({ text: g.text, p, nx: e.nx, nz: e.nz, w, h, fg, bg, serif: false, lit: true }, g));
  return true;
}

const doorEdge = (o: Door) => (o.seat ? edgeAB(pt2(o.wall.e, 0, o.seat), pt2(o.wall.e, o.wall.e.len, o.seat)) : o.wall.e);

function entrance(c: Ctx, o: Door) {
  railsOf(c.col)?.at(o);
  if (handDoors.has(o)) { if (!c.lod && !c.col) c.ex.lamps.push(at(o.wall.e, o.s, o.ground + o.rise + 3.2, 1.2)); return; }
  c.terraced = !!c.model.terraces && onTerrace(c.model.terraces, pt2(o.wall.e, o.s, 1), o.ground + o.rise);
  if (c.model.site && ownEntrance(c, o, () => shop(c))) return;
  if (o.ramp && o.rise > 0.1 && !c.terraced) { if (!beginRamp(c.model, o)) ramp(c, o, doorEdge(o), o.kind === 'porch' || o.kind === 'portico' ? o.span / 2 : o.w / 2 + 0.4); } else endRamp();
  const { m, lod } = c, e = doorEdge(o), st = o.wall.style, q = c.model.masses[o.mass];
  const y = o.ground + o.rise, a = o.s - o.w / 2, b = o.s + o.w / 2, off = 0.1;
  const trad = st.arch === 'georgian' || st.arch === 'classical' || st.arch === 'gothic';
  const stepS = trad ? STONE : CONCRETE;
  let signY = y + o.h + 0.5, signO = 0.12, signW = Math.max(o.w + 1.5, 4), signH = 0.6, signBg = st.trim.c, signFg = 0x2a2622, serif = trad;
  doorLeaves(c, o, e, st, y, off);
  if (!c.col) footing(m, o, e, y, off, lod > 0);
  if (!c.col && lod < 2) layWalk(m, o);
  if (lod === 0 && o.main && o.kind !== 'garage') c.ex.lamps.push(at(e, o.s, y + o.h + 0.3, 1.2));
  const lamp = (at0: number, yy: number) => { const s = lod === 0 ? lampSpot(c.model, o, at0, yy) : undefined; if (s !== undefined) { m.paint(DARK).ebox(e, s - 0.1, s + 0.1, yy + 0.3, yy + 0.36, 0, 0.25); m.paint(LAMP).ebox(e, s - 0.08, s + 0.08, yy, yy + 0.3, 0.05, 0.22, 0); } };
  const jamb = (w: number, d: number, surf: Surf) => { m.paint(surf); if (d < 0.25 && lod) { m.wall(e, a - w, b + w, y, y + o.h + w, 0, 0, off - 0.03); return; } m.relief(e, a - w, a, y, y + o.h, d); m.relief(e, b, b + w, y, y + o.h, d); m.relief(e, a - w, b + w, y + o.h, y + o.h + w, d); };
  if (o.rise < 0.08 && o.kind !== 'porch' && o.kind !== 'garage' && lod === 0) m.paint(CONCRETE).relief(e, a - 0.3, b + 0.3, y - 1, y + 0.06, 0.6);

  switch (o.kind) {
    case 'garage': signY = y + o.h + 0.8; signBg = 0x1d4f91; signFg = 0xffffff; serif = false; break;
    case 'store': {
      const fl = shopFlight(c.model, o);
      if (fl) steps(c, e, fl[0], fl[1], o.ground, o.rise, fl[2], stepS);
      const up = shopTransom(o), jd = o.src.treatment === 'recessed' ? 0.4 : 0.16, fr = st.ground?.win.frame ?? 0x2c2e30;
      jamb(0.1, jd, plain(fr));
      if (up) { glazing(c, e, a, b, y + o.h + 0.1, y + o.h + up, off, fr, ROOM.hall, o.w < 1.5 ? 1 : 2); transomFrame(m, e, a, b, y + o.h + 0.1, y + o.h + up, jd, plain(fr)); }
      const g = st.ground;
      if (g) { signY = q.y0 + g.h - 0.55; signH = Math.min(0.7, g.h - g.win.sill - g.win.h - 0.35); signO = 0.06; signBg = g.win.accent; signFg = 0xf0e8d8; signW = Math.min(6, 2 * Math.min(o.s, e.len - o.s) - 0.4); signH = Math.max(signH, 0.5); if (g.win.mode === MODE.store && bandCapped(g.win)) signY = q.y0 + g.win.sill + g.win.h + BAND_GAP + BAND_MOST / 2; signY = Math.max(signY, y + o.h + up + 0.35); }
      break;
    }
    case 'flush': case 'stoop': {
      const dressed = m.facade || c.kit.facade ? dressSurround(m, c.model, o, e, (p, r, lo, hi, z, f, n) => glazing(c, e, p, r, lo, hi, z, f, ROOM.hall, n)) : undefined;
      if (dressed === undefined) jamb(0.12, 0.18, st.arch === 'house' ? st.trim : plain(shade(st.trim.c, 0.8), S.metal));
      steps(c, e, a - 0.4, b + 0.4, o.ground, o.rise, o.kind === 'stoop' ? Math.min(1.2, o.depth) : 0.8, stepS);
      if (o.kind === 'stoop' && (st.arch === 'house' || st.arch === 'shed' || st.arch === 'apartment' || st.arch === 'dorm') && !bareStoop(c.model, o)) { const G = underEaves(c.model, o, fitStoop(c.model, o)); if (G) { const t = y + o.h + G.gap + G.th; m.paint(st.trim).ebox(e, a - 0.5, b + 0.5, t - G.th, t, 0, 1); if (G.rise > 0) gableOut(c, e, a - 0.5, b + 0.5, t, 1, G.rise, st.roof, st.trim); } }
      if ((dressed === undefined || dressed >= 0) && !ownLamps(c.model, o)) lamp(dressed ?? b + 0.45, y + 1.8);
      signY = (o.kind === 'flush' || (o.src.treatment === 'stoop' && st.arch !== 'house')) && q.y1 > y + o.h + 1.3 ? y + o.h + 0.75 : -1; signH = 0.7;
      break;
    }
    case 'recess': {
      const fr = plain(shade(st.wall.c, 0.9), st.wall.s === S.panel ? S.metal : isBrick(st.wall.s) || st.wall.s === S.concrete ? st.wall.s : S.dressed);
      const pw = recessFrame(c.model, o), d = o.depth;
      steps(c, e, a - pw, b + pw, o.ground, o.rise, 1, stepS);
      if ((m.facade || c.kit.facade) && dressSurround(m, c.model, o, e, (p, r, lo, hi, z, f, n) => glazing(c, e, p, r, lo, hi, z, f, ROOM.hall, n)) !== undefined) { signY = y + o.h + pw + 0.4; signH = 0.65; break; }
      jamb(pw, d, fr);
      m.paint(DARK).ebox(e, a, b, y + o.h - 0.02, y + o.h, 0, d - 0.02);
      if (lod === 0) m.paint(LAMP).ebox(e, o.s - 0.3, o.s + 0.3, y + o.h - 0.05, y + o.h - 0.02, d * 0.3, d * 0.7, 2);
      signY = y + o.h + pw + 0.4; signH = 0.65;
      break;
    }
    case 'awning': {
      jamb(0.1, 0.16, DARK);
      steps(c, e, a - 0.4, b + 0.4, o.ground, o.rise, 1, stepS);
      if (o.shade) { signY = o.shade.y + o.shade.fascia + Math.min(0.9, o.shade.depth * 0.42) + 0.5; signH = 0.7; break; }
      const t = y + o.h + 0.75;
      closedAwning(m, e, a - 0.4, b + 0.4, t, t - 0.55, t - 0.85, o.depth, plain(st.awning));
      signY = t + 0.5; signH = 0.7;
      break;
    }
    case 'vestibule': {
      if (o.src.treatment === 'revolving') {
        const rr = Math.min(1.3, o.w / 2 + 0.2), [cx, , cz] = at(e, o.s, 0, rr * 0.9);
        m.paint(plain(o.color, S.metal)).cyl(cx, y + o.h, cz, rr, rr, 0.35, 14);
        m.faceTo(Array.from({ length: 14 }, (_, i): P3 => [cx + Math.cos((i / 14) * 6.283) * rr, y + o.h, cz + Math.sin((i / 14) * 6.283) * rr]), 0, -1, 0);
        m.cyl(cx, y, cz, 0.08, 0.08, o.h, 6, false);
        m.paint(plain(0x3a484e, S.glass));
        for (const [ux, uz] of [[0.7, 0.714], [0.714, -0.7]]) m.box(cx, y, cz, rr * 1.9, o.h, 0.05, ux, uz, 3);
        steps(c, e, a - 0.6, b + 0.6, o.ground, o.rise, rr * 2 + 0.3, stepS);
        signY = y + o.h + 0.9; signH = 0.6;
        break;
      }
      const box = entryBox(m, c.col, lod, o, e, y, q.y1, (s0, s1, y0, y1, out, fr, n) => glazing(c, e, s0, s1, y0, y1, out, fr, ROOM.hall, n));
      if (box) { steps(c, e, o.s - box.half, o.s + box.half, o.ground, o.rise, box.depth + 0.4, stepS); signY = -1; break; }
      const d = Math.min(o.depth, 1.4), hw = o.w / 2 + 0.5, p = o.s - hw, r2 = o.s + hw, t = y + o.h + 0.2, fr = 0x3a3d40;
      steps(c, e, p, r2, o.ground, o.rise, d + 0.4, stepS);
      m.paint(plain(0x5a5d60, S.metal)).ebox(e, p - 0.1, r2 + 0.1, t, t + 0.45, 0, d + 0.1);
      for (const [s, k] of [[p, -1], [r2, 1]] as const) {
        const [sx, , sz] = at(e, s, 0, k < 0 ? d : 0);
        const side: Edge = { ...e, a: [sx, sz], b: [sx - k * e.nx * d, sz - k * e.nz * d], len: d, tx: -k * e.nx, tz: -k * e.nz, nx: k * e.tx, nz: k * e.tz };
        m.paint(DARK).ebox(side, 0, d, y, t, -0.08, 0);
        glazing(c, side, 0.05, d - 0.05, y + 0.15, t - 0.05, 0.01, fr, ROOM.hall, 1);
        c.col?.ebox(side, 0, d, y, t, -0.1, 0.05, 3);
      }
      signBg = 0x2e3033; signFg = 0xf2f2f2; serif = false; signY = t + 0.22; signO = d + 0.12; signW = hw * 2; signH = 0.4;
      break;
    }
    case 'surround': {
      const tr = st.trim, pw = 0.45;
      steps(c, e, a - 1, b + 1, o.ground, o.rise, 1.2, stepS);
      m.paint(tr).ebox(e, a - pw, a, y, y + o.h + 0.6, 0, 0.35); m.ebox(e, b, b + pw, y, y + o.h + 0.6, 0, 0.35);
      glazing(c, e, a, b, y + o.h, y + o.h + 0.6, off, st.win.frame, ROOM.hall, 3);
      m.paint(tr).ebox(e, a - pw - 0.1, b + pw + 0.1, y + o.h + 0.6, y + o.h + 1.25, 0, 0.42);
      m.ebox(e, a - pw - 0.25, b + pw + 0.25, y + o.h + 1.25, y + o.h + 1.4, 0, 0.55);
      if (c.model.seed % 2 && q.y1 > y + o.h + 3) gableOut(c, e, a - pw - 0.25, b + pw + 0.25, y + o.h + 1.4, 0.55, (o.w + 1.4) * 0.22, tr, tr);
      lamp(a - pw - 0.4, y + 2); lamp(b + pw + 0.4, y + 2);
      signY = y + o.h + 0.92; signO = 0.44; signW = o.w + 0.9; signH = 0.55;
      break;
    }
    case 'arch': {
      const tr = st.trim, R = o.w / 2, N = lod ? 6 : 12, spring = y + o.h;
      steps(c, e, a - 1, b + 1, o.ground, o.rise, 1.2, stepS);
      const cutStone = !!c.bw?.doorArch(m, o, e, y, tr);
      if (!cutStone) { m.paint(tr).ebox(e, a - 0.5, a, y, spring, 0, 0.4); m.ebox(e, b, b + 0.5, y, spring, 0, 0.4); }
      for (let i = 0; i < N; i++) {
        const t0 = (i / N) * Math.PI, t1 = ((i + 1) / N) * Math.PI;
        const P = (t: number, r: number, d: number) => at(e, o.s + Math.cos(t) * r, spring + Math.sin(t) * r, d);
        if (cutStone) { m.paint(plain(0x3a4448, S.glass)).faceTo([at(e, o.s, spring, off), P(t0, R, off), P(t1, R, off)], e.nx, 0, e.nz); continue; }
        m.paint(tr);
        m.faceTo([P(t0, R, 0.4), P(t1, R, 0.4), P(t1, R + 0.5, 0.4), P(t0, R + 0.5, 0.4)], e.nx, 0, e.nz);
        const tm = (t0 + t1) / 2;
        m.faceTo([P(t0, R + 0.5, 0), P(t1, R + 0.5, 0), P(t1, R + 0.5, 0.4), P(t0, R + 0.5, 0.4)], e.tx * Math.cos(tm), Math.sin(tm), e.tz * Math.cos(tm));
        m.faceTo([P(t0, R, 0), P(t1, R, 0), P(t1, R, 0.4), P(t0, R, 0.4)], -e.tx * Math.cos(tm), -Math.sin(tm), -e.tz * Math.cos(tm));
        m.paint(plain(0x3a4448, S.glass)).faceTo([at(e, o.s, spring, off), P(t0, R, off), P(t1, R, off)], e.nx, 0, e.nz);
      }
      lamp(a - 0.9, y + 2.1); lamp(b + 0.9, y + 2.1);
      signY = -1;
      break;
    }
    case 'canopy': {
      const { d, hw, cy, cs, th, colonnade } = doorHood(c.model, o);
      jamb(0.1, 0.2, DARK);
      if (o.w > 2.5) glazing(c, e, a, b, y + o.h, cy, off, 0x3a3d40, ROOM.hall, 4);
      steps(c, e, a - 0.6, b + 0.6, o.ground, o.rise, 1.2, stepS);
      if (lod === 0 && o.w <= 2.5) mountHood(m, e, o, cy, 0.1, 0.2, DARK);
      if (o.shade) break;
      m.paint(cs).ebox(e, o.s - hw, o.s + hw, cy, cy + th, 0, d);
      if (colonnade) for (let i = 0; i < 4; i++) { const k = i < 2 ? -1 : 1, s = o.s + k * (i % 3 === 0 ? hw - 0.25 : Math.min(hw - 0.25, o.w / 2 + 0.6)); column(c, e, s, d - 0.25, o.ground - 0.3, cy, 0.13, CONCRETE, false); }
      const posted = !colonnade && !absent(c.model.b, 'columns') && d > 1.8 && o.w > 2.5 && c.model.seed % 2 === 1;
      if (posted) for (const s of [o.s - hw + 0.3, o.s + hw - 0.3]) column(c, e, s, d - 0.3, o.ground - 0.6, cy, 0.14, DARK, false);
      const rods = lod === 0 ? holdRods(m, c.model, o, e, d) : undefined;
      if (lod === 0) {
        m.paint(LAMP).ebox(e, o.s - hw * 0.6, o.s + hw * 0.6, cy - 0.03, cy, d * 0.5 - 0.1, d * 0.5 + 0.1, 2);
        if (!colonnade && !posted) for (const s of [o.s - hw + 0.3, o.s + hw - 0.3]) m.paint(DARK).beam(at(e, s, cy + th, d - 0.2), at(e, s, cy + th + 1.2, 0), 0.05);
      }
      rods?.();
      signBg = cs.c; signFg = lum(cs.c) > 0.5 ? 0x222222 : 0xf2f2f2; serif = false;
      signY = th > 0.5 ? cy + th / 2 : -1; signO = d + 0.02; signW = hw * 2 - 0.2; signH = th - 0.08;
      break;
    }
    case 'portico': {
      if (o.cols?.arc) {
        const k = o.cols, [s0, s1, d] = k.arc!.o, t = y + Math.max(k.h, o.h + 0.2), pad = k.r + 0.3;
        jamb(0.3, 0.25, k.surf);
        if (o.rise >= 0.08) {
          const n = Math.ceil(o.rise / 0.17);
          for (let i = 0; i < (c.terraced ? 1 : n); i++) {
            const g = pad + i * 0.32, top = y - (o.rise * i) / n, ring = bowArc(s0 - g, s1 + g, d + g, lod ? 8 : 16);
            bowSlab(m.paint(stepS), e, ring, o.ground - 1.2, top, false);
            if (c.col) bowSlab(c.col, e, bowArc(s0 - g, s1 + g, d + g, 8), o.ground - 1.2, top, false);
          }
        }
        columnsOf(c, k, y - 0.1, t);
        bowRoof(c, k, t, Math.min(1, 0.4 + k.r * 1.6));
        lamp(a - 0.7, y + 2.2); lamp(b + 0.7, y + 2.2);
        signY = -1;
        break;
      }
      if (o.cols) {
        const k = o.cols, s0 = Math.min(k.at[0] - k.r - 0.1, a - 0.3), s1 = Math.max(k.at[k.at.length - 1] + k.r + 0.1, b + 0.3), d = o.depth, t = y + Math.max(k.h, o.h + 0.2), th = porticoBeam(c.model, k, Math.min(1, 0.4 + k.r * 1.6));
        jamb(0.3, 0.25, painted(c.model, k, k.surf));
        steps(c, e, s0 - 0.2, s1 + 0.2, o.ground, o.rise, d + 0.2, stepS);
        columnsOf(c, porticoPosts(c.model, k), y, t);
        porticoRoof(c, o, e, s0, s1, t, th, d);
        if (k.pediment) gableOut(c, e, s0 - 0.2, s1 + 0.2, t + th, d + 0.2, (s1 - s0) * 0.2, c.model.detail![o.mass].roof.shape === 'flat' ? painted(c.model, k, k.surf) : st.roof, painted(c.model, k, k.surf));
        lamp(a - 0.7, y + 2.2); lamp(b + 0.7, y + 2.2);
        signY = t + th / 2; signO = d + 0.02; signW = s1 - s0 - 0.4; signH = th * 0.8; signBg = k.surf.c; signFg = lum(k.surf.c) > 0.5 ? 0x2a2622 : 0xf2f2f2; serif = isRound(k);
        break;
      }
      const d = o.depth, hw = o.span / 2;
      const classical = trad || st.arch === 'house' || st.arch === 'apartment' || st.arch === 'storefront' || st.feat.has('pediment');
      const tr = classical && st.trim.s === S.metal && !st.trimGiven ? plain(0xd8d2c4, S.dressed) : st.trim;
      const avail = q.y1 - y;
      const hp = housePortico(o), ch = hp ? hp.ch : avail < o.h + 1.6 ? o.h + 0.1 : Math.max(o.h + 0.5, Math.min(avail - 1.2, o.span > 9 ? 8 : o.h + 1.2));
      const r = hp ? hp.r : Math.max(0.2, Math.min(0.45, ch / 18));
      jamb(hp ? 0.15 : 0.3, hp ? 0.12 : 0.25, tr);
      steps(c, e, o.s - hw - 0.2, o.s + hw + 0.2, o.ground, o.rise, d + 0.2, stepS);
      const n = Math.min(6, Math.max(2, 2 * Math.round(o.span / 5)));
      for (let i = 0; i < n; i++) column(c, e, o.s - hw + r + ((o.span - 2 * r) * i) / (n - 1), d - r - 0.1, y, y + ch, classical ? r : r * 0.6, classical ? tr : DARK, classical);
      if (hp) {
        const t = y + ch + hp.beam;
        m.paint(tr).ebox(e, o.s - hw - 0.05, o.s + hw + 0.05, y + ch, t, 0, d + 0.05);
        m.ebox(e, o.s - hw - 0.15, o.s + hw + 0.15, t, t + hp.lip, 0, d + 0.15);
        if (hp.pediment) gableOut(c, e, o.s - hw - 0.15, o.s + hw + 0.15, t + hp.lip, d + 0.15, hp.pediment, c.model.detail![o.mass].roof.shape === 'flat' ? tr : st.roof, tr);
        if (hp.lamp !== undefined) lamp(hp.lamp, y + 1.7);
        signY = -1;
        break;
      }
      m.paint(tr).ebox(e, o.s - hw - 0.1, o.s + hw + 0.1, y + ch, y + ch + 0.9, 0, d + 0.1);
      if (classical) m.ebox(e, o.s - hw - 0.3, o.s + hw + 0.3, y + ch + 0.9, y + ch + 1.15, 0, d + 0.3);
      if (classical) gableOut(c, e, o.s - hw - 0.3, o.s + hw + 0.3, y + ch + 1.15, d + 0.3, o.span * 0.2, c.model.detail![o.mass].roof.shape === 'flat' ? tr : st.roof, tr);
      lamp(a - 0.7, y + 2.2); lamp(b + 0.7, y + 2.2);
      signY = y + ch + 0.45; signO = d + 0.12; signW = o.span - 0.4; signH = 0.7; signBg = tr.c; signFg = lum(tr.c) > 0.5 ? 0x2a2622 : 0xf2f2f2; serif = classical;
      break;
    }
    case 'porch': {
      const G = sharedPorch(c.model, o), d = G?.depth ?? o.depth, run = o.wall.runs.find((r) => o.s >= r.s0 && o.s <= r.s1) ?? o.wall.runs[0];
      const K = G ? G.cols : o.cols;
      const [pa, pb] = G?.span ?? porchSpan(o, run);
      const { ceiling: cy, beam, pitch: rh, gable: gh } = G?.fit ?? porchFit(c.model, o, pa, pb), tr = K ? painted(c.model, K, K.surf) : st.trim.s === S.dressed && !st.trimGiven ? WHITE : st.trim;
      takePorch(c, o, e, pa, pb, { ceiling: cy, beam, pitch: rh, gable: gh }, tr, d, K);
      jamb(0.12, 0.15, tr);
      if (G && G.lead !== o) { steps(c, e, a - 0.4, b + 0.4, o.ground, o.rise, d, CONCRETE); lamp(b + 0.4, y + 1.8); signY = -1; break; }
      const deck = plain(0x8a7f72, S.wood);
      m.paint(st.plinth, 0, o.ground).ebox(e, pa, pb, o.ground - 1.2, y - 0.08, 0, d, 3);
      collide(c, (bb) => bb.paint(deck).ebox(e, pa, pb, y - 0.08, y, 0, d, 0));
      c.col?.ebox(e, pa, pb, o.ground - 0.6, y - 0.08, 0, d, 3);
      steps(c, e, a - 0.4, b + 0.4, o.ground, o.rise, d, CONCRETE);
      const posts = Math.max(2, Math.round((pb - pa) / 3) + 1);
      const craft = /craft|bungalow|prairie/i.test(c.model.b.style ?? '');
      if (K) columnsOf(c, K, y, cy);
      else for (let i = 0; i < (G?.posts.length ?? posts); i++) { let s = G ? G.posts[i] : pa + 0.15 + ((pb - pa - 0.3) * i) / (posts - 1); if (!G && Math.abs(s - o.s) < o.w / 2 + 0.4) s = s < o.s ? a - 0.5 : b + 0.5; 
        if (craft) { m.paint(st.plinth).ebox(e, s - 0.25, s + 0.25, y, y + 0.9, d - 0.55, d - 0.05, 1); column(c, e, s, d - 0.3, y + 0.9, cy, 0.15, tr, false); }
        else column(c, e, s, d - 0.15, y, cy, 0.1, tr, false); }
      const rs = c.model.detail![o.mass].roof.shape === 'flat' ? plain(0x555555, S.shingle) : st.roof;
      if (!o.fit?.deck) {
      m.paint(tr).ebox(e, pa - 0.15, pb + 0.15, cy, cy + beam, 0, d + 0.15);
      m.paint(rs);
      const inset = Math.min(1.2, (pb - pa) / 3);
      m.faceTo([at(e, pa - 0.2, cy + beam, d + 0.2), at(e, pb + 0.2, cy + beam, d + 0.2), at(e, pb - inset, cy + beam + rh, 0), at(e, pa + inset, cy + beam + rh, 0)], 0, 1, 0);
      m.faceTo([at(e, pa - 0.2, cy + beam, d + 0.2), at(e, pa + inset, cy + beam + rh, 0), at(e, pa - 0.2, cy + beam, 0)], 0, 1, 0);
      m.faceTo([at(e, pb + 0.2, cy + beam, d + 0.2), at(e, pb - inset, cy + beam + rh, 0), at(e, pb + 0.2, cy + beam, 0)], 0, 1, 0);
      }
      if (o.rise > 0.3 && !c.terraced) {
        const rail = (s0: number, o0: number, s1: number, o1: number, own = false) => {
          if (G && !own && o0 === o1) { if (s0 < o.s) for (const [u, v] of G.rails) rail(u, o0, v, o1, true); return; }
          const len = Math.hypot(s1 - s0, o1 - o0); if (len < 0.4) return;
          if (lod) {
            const strip = [at(e, s0, y + 0.82, o0), at(e, s1, y + 0.82, o1), at(e, s1, y + 0.94, o1), at(e, s0, y + 0.94, o0)];
            m.paint(tr).face(strip); m.face(strip.reverse());
            return;
          }
          m.paint(tr).beam(at(e, s0, y + 0.9, o0), at(e, s1, y + 0.9, o1), 0.08); m.beam(at(e, s0, y + 0.15, o0), at(e, s1, y + 0.15, o1), 0.06);
          for (let t = 0.25; t < len; t += !c.fine ? 1.2 : 0.35) { const k = t / len, [x, , z] = at(e, s0 + (s1 - s0) * k, 0, o0 + (o1 - o0) * k); m.box(x, y + 0.15, z, 0.045, 0.75, 0.045, e.tx, e.tz, 3); }
        };
        rail(pa + 0.15, d - 0.15, a - 0.45, d - 0.15); rail(b + 0.45, d - 0.15, pb - 0.15, d - 0.15);
        rail(pa + 0.15, porchRailFrom(pa, o.s), pa + 0.15, d - 0.15); rail(pb - 0.15, porchRailFrom(pb, o.s), pb - 0.15, d - 0.15);
      }
      lamp(b + 0.4, y + 1.8);
      if (K?.pediment) gableOut(c, e, pa, pb, cy + beam, d + 0.22, gh, rs, tr);
      else if (st.arch === 'house' && (c.model.seed % 3 === 0 || craft) && b + 0.9 < pb && a - 0.9 > pa && gh > 0) gableOut(c, e, a - 0.9, b + 0.9, cy + beam, d + 0.22, gh, rs, tr);
      signY = -1;
      break;
    }
    default: { const never: never = o.kind; void never; }
  }
  givePorch(m);
  if (o.shade) {
    const k = fitShade(c.model, o), half = Math.min(o.s - k.s0, k.s1 - o.s);
    cover(shop(c), e, k);
    if (k.kind === 'canopy' && !k.curved && k.fascia > 0.5 && half > 1) { signBg = k.surf.c; signFg = lum(signBg) > 0.5 ? 0x222222 : 0xf2f2f2; serif = false; signY = k.y + k.fascia / 2; signO = k.depth + 0.02; signW = Math.min(12, half * 2 - 0.2); signH = Math.min(1.4, k.fascia - 0.08); }
    else if (o.kind === 'canopy') signY = -1;
  }

  endAround(m);
  if (!o.main || lod > 0) return;
  const docs = docSigns(c.model), atDoor = (g: DocSign) => !placedSign(g) && nearDoor(g, e);
  const post = docs.find((g) => standing(g) && atDoor(g)), doc = doorSign(docs, e);
  if (post && campusSign(c, o, post)) c.done.add(post);
  const label = doc?.text ?? (docs.length ? undefined : guessLabel(c.model.b.name, c.model.b.kind));
  if (!label) return;
  if (!doc) {
    const full = c.model.b.name!;
    if (st.feat.has('no_sign') || st.arch === 'shed' || c.model.named) return;
    if (ceded.has(c.model) && leased(c.model, nameKey(full))) return;
    if (toldBy(c.model.cover, full, e.a[0] + e.tx * o.s, e.a[1] + e.tz * o.s, e.nx, e.nz)) return;
    if (c.model.shops.length && (o.kind === 'store' || st.arch === 'storefront' || st.arch === 'strip' || st.arch === 'tower')) return;
    if (st.arch === 'house' && o.kind !== 'portico') return;
    if (CAMPUS.test(c.model.b.kind ?? '') && CAMPUalongARCH.has(st.arch) && campusSign(c, o, { text: label, style: 'campus_post' }) && (signY < 0 || signO < 0.2)) return;
  }
  if (!doc && signO < 0.2 && inGlazing(o)) return;
  if (!doc && /^\d+–\d+$|^\d+$/.test(label)) signW = Math.min(signW, label.length * 0.32 + 0.4);
  const tint = (fg: number, bg: number) => (doc ? docColors(doc, fg, bg) : { fg, bg });
  if (doc) {
    serif = /carv|inscri/.test(doc.style ?? '');
    if (label.length * 0.16 > signW && signY >= 0 && q.y1 > signY + 2.2 && signY + 1.6 < q.y1 - st.cornice && o.kind  !== 'portico' && o.kind !== 'store') { signY += 1.2; signO = 0.14; signW = Math.min(12, label.length * 0.4); signH = 0.7; }
  }
  if (signY >= 0 && underDeck(o, signY + signH / 2)) signY = -1;
  const loose = !doc && (o.kind === 'flush' || o.kind === 'stoop' || o.kind === 'recess' || o.kind === 'awning' || o.kind === 'vestibule' || o.kind === 'canopy');
  if (loose && signO < 0.2 && signY >= 0 && signH >= 0.3) {
    const w = Math.min(signW, 2 * Math.min(o.s, e.len - o.s)), f = boardOver(c.model, o, { s: o.s, y: signY, w, h: signH }, o.kind === 'awning' || (o.kind === 'stoop' && (st.arch === 'apartment' || st.arch === 'dorm')) ? signY - signH / 2 : y + o.h + (o.kind === 'recess' ? 0.45 : 0.2), q.y1 - st.cornice, label.length * 0.22);
    if (f) { signY = f.y; signW = f.w; signH = f.h; } else signY = -1;
  }
  const board = loose && signY >= 0 ? fitBoard(o, signY, signW, signH, signO, label.length) : undefined;
  if (board) { signY = board.y; signO = board.o; signW = board.w; signH = board.h; if (board.rail) { signBg = 0x24282c; signFg = 0xf0f0f0; drawRailBoard(m, o, board, signBg); } }
  if (/plaque/.test(doc?.style ?? '') || signY < 0 || signH < 0.3 || (signO < 0.2 && signY + signH / 2 > q.y1)) {
    const gap = o.kind === 'arch' || o.kind === 'surround' ? 2.4 : o.kind === 'portico' ? o.span / 2 + 1.2 - o.w / 2 : o.kind === 'canopy' ? 2.7 : 1.9, s0 = b + gap + 1 < e.len ? b + gap : a - gap;
    if (s0 < 1) return;
    const f = loose || (!doc && (o.kind === 'arch' || o.kind === 'garage')) ? plaqueBeside(c.model, o, { s: s0, y: y + 1.65, w: 1.8, h: 0.7 }, gap, e.len, o.kind === 'vestibule' ? 0.9 : 0.7) : { s: s0, y: y + 1.65, w: 1.8, h: 0.7 };
    if (!f) return;
    const s = f.s, hw = f.w / 2, hh = f.h / 2;
    if (!doc && o.wall.fit?.portals.some((p) => s + 1 > p.s0 && s - 1 < p.s1)) return;
    if (doc) c.done.add(doc);
    m.paint(DARK).relief(e, s - hw, s + hw, y + 1.65 - hh, y + 1.65 + hh, 0.12);
    c.ex.signs.push(lettered({ text: label, p: at(e, s, y + 1.65, 0.13), nx: e.nx, nz: e.nz, w: f.w - 0.05, h: f.h - 0.05, ...tint(0xece6d6, 0x1c2230), serif: trad, lit: false }, doc));
    return;
  }
  if (signO < 0.2 && o.kind !== 'store') {
    signBg = trad ? st.trim.c : 0x24282c; signFg = trad ? 0x2a2622 : 0xf0f0f0;
    signW = Math.min(signW, 2 * Math.min(o.s, e.len - o.s));
    ({ y: signY, h: signH, off: signO } = offLedges(c.model, o, { s: o.s, y: signY, w: signW, h: signH }, signO));
  }
  const { fg, bg } = tint(signFg, signBg);
  if (doc) c.done.add(doc);
  if (!doc && o.wall.fit?.shades.some((k) => o.s > k.s0 && o.s < k.s1 && signY + signH / 2 > k.y - 0.1 && signY - signH / 2 < k.y + k.fascia + 1)) return;
  const spot = lettered({ text: label, p: at(e, o.s, signY, signO), nx: e.nx, nz: e.nz, w: signW, h: signH, fg, bg, serif, lit: !serif }, doc);
  const bare = !!doc && !c.col && o.kind !== 'garage' && letters.bareLetters(m, c.ex.signs, c.model, o.wall, doc, spot, e, o.s, signO, lod, c.fine, signO - 0.5);
  if (!bare && signO < 0.2 && (o.kind !== 'store' || bg !== signBg)) m.paint(plain(bg)).relief(e, o.s - signW / 2, o.s + signW / 2, signY - signH / 2, signY + signH / 2, signO - 0.01);
  c.ex.signs.push(spot);

}

type DocSign = BuildingSign & { lines?: string[] };
function lettered(s: SignSpot, g: DocSign | undefined): SignSpot {
  if (!g) return s;
  if (g.lines) s.lines = g.lines;
  if (typeof g.lit === 'boolean') s.lit = g.lit;
  const f = typeof g.font === 'string' ? g.font.toLowerCase() : '';
  if (/sans/.test(f)) s.serif = false;
  else if (/serif|times|georgia|roman|garamond/.test(f)) s.serif = true;
  else if (/mono|courier/.test(f)) { s.serif = false; s.font = 'mono'; }
  else if (/condens|narrow|impact/.test(f)) { s.serif = false; s.font = 'condensed'; }
  else if (/script|cursive|italic|hand/.test(f)) { s.serif = false; s.font = 'script'; }
  return s;
}
const standing = (g: DocSign) => /monument|campus_post|pole/.test(g.style ?? '');
const sized = (g: DocSign) => Number.isFinite(g.width) || Number.isFinite(g.height) || Number.isFinite(g.mountHeight);
const placedSign = (g: DocSign) => typeof g.side === 'string' || Number.isFinite(g.along) || Number.isFinite(g.part) || (Array.isArray(g.at) && Number.isFinite(g.at[0]) && Number.isFinite(g.at[1]));
const hooded = (g: DocSign) => g.mount === 'canopy' || g.mount === 'canopy_top';
const aloft = (g: DocSign) => /roof|blade|banner/.test(g.style ?? '') || sized(g) || placedSign(g) || hooded(g) || onValance(g) || isEmblem(g);
const facing = (yaw: number, e: Edge) => { const [x, z] = yawForward(yaw); return x * e.nx + z * e.nz; };
const nearDoor = (g: DocSign, e: Edge) => !Number.isFinite(g.yaw) || facing(g.yaw!, e) > 0.6;
const doorSign = (docs: DocSign[], e: Edge) => docs.find((g) => !standing(g) && !aloft(g) && nearDoor(g, e));
const docCache = new WeakMap<Model, DocSign[]>(), ceded = new WeakSet<Model>();
const leases = (k: string, t: string) => k === t || (k.length > 3 && t.includes(k)) || (t.length > 3 && k.includes(t));
const leased = (m: Model, k: string) => m.tenants.some((t) => leases(k, t));
const unshown = (m: Model, g: DocSign, k: string) => !!m.listed && (placedSign(g) || (Number.isFinite(g.yaw) && Number.isFinite(g.mountHeight))) && m.tenants.every((t) => m.listed!.has(t) || !leases(k, t));
function spread(m: Model) {
  const lone = m.b.signs!.filter((g) => typeof g?.text === 'string' && !placedSign(g) && !standing(g) && !hooded(g) && Number.isFinite(g.yaw) && Number.isFinite(g.mountHeight) && unshown(m, g, nameKey(g.text)));
  const out = new Map<DocSign, number>();
  for (const g of lone) {
    const row = lone.filter((o) => Math.cos(o.yaw! - g.yaw!) > 0.9 && Math.abs(o.mountHeight! - g.mountHeight!) < 1.5);
    if (row.length > 1) out.set(g, (row.indexOf(g) + 0.5) / row.length);
  }
  return out;
}
function docSigns(m: Model): DocSign[] {
  const hit = docCache.get(m);
  if (hit) return hit;
  if (!Array.isArray(m.b.signs)) return [];
  const out: DocSign[] = [], longer = m.tenants.length ? m.b.signs.flatMap((s) => (typeof s?.text === 'string' && leased(m, nameKey(s.text)) ? [s.text] : [])) : [];
  const rows = m.listed ? spread(m) : undefined;
  for (let g of m.b.signs) {
    if (isEmblem(g)) { out.push(g); continue; }
    if (typeof g?.text !== 'string' || /\blogo\b/i.test(g.text)) continue;
    const k = nameKey(g.text);
    if (!k) continue;
    if (g.keep !== true && !(leased(m, k) && unshown(m, g, k))) {
      if (leased(m, k) || shownBy(m.cover, g.text) || shownBy(m.cover, g.text.split(' / ')[0]) || (!placedSign(g) && (abbreviates(m.cover, g.text.trim()) || (!!m.cover && !standing(g) && rewords(m.cover, g.text, longer))))) { ceded.add(m); continue; }
      if (m.named?.[standing(g) ? 'ground' : 'wall'] && echoes(m.b.name, g.text)) continue;
    }
    if (rows?.has(g)) g = { ...g, along: rows.get(g) };
    const first = g.text.split(' / ')[0].trim(), lines = g.text.split(/ \/ | \| |\n/).map((l) => l.trim()).filter(Boolean).slice(0, 5);
    out.push(lines.length > 1 ? { ...g, text: first, lines } : { ...g, text: first });
  }
  docCache.set(m, out);
  return out;
}
function docColors(g: DocSign, fg: number, bg: number) {
  const t = parseColor(g.color);
  bg = parseColor(g.background) ?? (t === undefined ? bg : lum(t) > 0.45 ? 0x24282c : 0xe4e0d8);
  fg = t ?? (lum(bg) > 0.45 ? 0x222222 : 0xf2f2f2);
  if (Math.abs(lum(fg) - lum(bg)) < 0.12) fg = mixc(fg, lum(bg) > 0.45 ? 0x1e1c1a : 0xffffff, 0.25);
  return { fg, bg };
}

function wallSigns(c: Ctx) {
  const docs = docSigns(c.model);
  if (!docs.length) return;
  const door = c.model.doors!.find((o) => o.main);
  let extra = 0;
  const used: { e: Edge; a: number; b: number; y: number; h: number }[] = [];
  for (const g of docs) {
    if (c.done.has(g) || (c.lod > 0 && (g.keep !== true || standing(g)))) continue;
    const fixed = placedSign(g), mounting = Number.isFinite(g.mountHeight) ? c.model.base + g.mountHeight! : undefined;
    const mixed = !fixed && g.keep !== true && !standing(g) && !/roof|carv|inscri|mural/.test(g.style ?? '') && !!c.model.cover?.some((k) => k.own[0] !== c.model.cover![0].own[0]);
    const home = mixed ? homeOf(c.model, g) : undefined;
    const spot = home ?? (fixed ? locate(c.model, { side: g.side, yaw: g.yaw, along: g.along, at: g.at, part: g.part }, mounting, /roof/.test(g.style ?? '')) ?? locate(c.model, { along: g.along, at: g.at, part: g.part }, mounting) : undefined);
    if (spot && standing(g)) {
      const e = spot.wall.e, r = spot.wall.runs.find((r) => r.s0 === spot.r[0])!;
      let s = spot.s, out = 3;
      if (Array.isArray(g.at)) { s = (g.at[0] - e.a[0]) * e.tx + (g.at[1] - e.a[1]) * e.tz; out = Math.max(0.5, (g.at[0] - e.a[0]) * e.nx + (g.at[1] - e.a[1]) * e.nz); }
      postSign(c, e, s, out, r.g0, g);
      continue;
    }
    if (standing(g) && c.model.doors!.some((o) => nearDoor(g, o.wall.e) && campusSign(c, o, g))) continue;
    if (c.col && !standing(g)) continue;
    if (onValance(g) && !home?.kin && valanceSign(c, g, spot, mounting)) continue;
    if (hooded(g)) {
      const host = spot ?? (door && nearDoor(g, door.wall.e) ? door : c.model.doors!.find((o) => nearDoor(g, o.wall.e)));
      const he = host?.wall.e, given = Array.isArray(g.at) && g.at.every(Number.isFinite) ? g.at : undefined;
      if (he && hoodSign(c, g, given ?? pt2(he, host!.s), he.nx, he.nz, mounting)) continue;
    }
    const de = door?.wall.e, [fx, fz] = Number.isFinite(g.yaw) ? yawForward(g.yaw!) : de ? [de.nx, de.nz] : [0, 1];
    const roof = /roof/.test(g.style ?? '');
    let best: { q: Mass; w: Wall; s: number; r: [number, number] } | undefined = spot && { q: c.model.masses[spot.mass], w: spot.wall, s: spot.s, r: spot.r }, bs = -Infinity;
    if (!best) c.model.masses.forEach((q, i) => {
      for (const w of c.model.detail![i].walls) {
        const k = w.e.nx * fx + w.e.nz * fz;
        if (w.ring || k < 0.6) continue;
        for (const r of w.runs) {
          const L = r.s1 - r.s0;
          if (L < 4 || r.hide > (roof ? q.y1 - 2 : q.y0 + 3)) continue;
          const my = typeof g.mountHeight === 'number' ? c.model.base + g.mountHeight : NaN;
          const sc = Math.min(L, 30) + k * 10 + (roof ? q.y1 : 0) + (my >= q.y0 && my < q.y1 ? 40 : 0);
          if (sc > bs) { bs = sc; best = { q, w, s: (r.s0 + r.s1) / 2, r: [r.s0, r.s1] }; }
        }
      }
    });
    for (let pass = 0; !best && pass < 2; pass++) c.model.masses.forEach((q, i) => {
      for (const w of c.model.detail![i].walls) for (const r of w.runs) {
        const k = w.e.nx * fx + w.e.nz * fz, L = r.s1 - r.s0;
        if (w.ring || L < 1.5 || (pass === 0 && (k < 0.5 || r.hide > q.y1 - 1.5)) || r.hide >= q.y1 - 0.5) continue;
        const sc = L + k * 20;
        if (sc > bs) { bs = sc; best = { q, w, s: (r.s0 + r.s1) / 2, r: [r.s0, r.s1] }; }
      }
    });
    if (!best) continue;
    if (isEmblem(g)) { drawEmblem(c.m, c.model, g, best, c.lod); continue; }
    if (best.w.arc) {
      const A = best.w.arc, i = A.facets.indexOf(best.w), mid = A.s[i] + best.s, r = A.wall.runs.find((r) => mid >= r.s0 - 1e-3 && mid <= r.s1 + 1e-3) ?? A.wall.runs[0];
      const reach = Math.min(r.s1 - r.s0, Math.max(3, A.R * 0.7)), c0 = Math.min(r.s1 - reach / 2, Math.max(r.s0 + reach / 2, mid));
      best = { q: best.q, w: A.wall, s: mid, r: [c0 - reach / 2, c0 + reach / 2] };
    }
    const { q, w } = best, e = w.arc ? seatOn(w.arc, best.s, Math.min(best.r[1] - best.r[0], num(g.width, 0.3, 60) ?? 6)).e : w.e, st = w.style, L = best.r[1] - best.r[0];
    const row = mixed && !w.arc && (!spot || home) && takenOn(c.model.cover, e).filter((k) => k.b > best!.r[0] && k.a < best!.r[1]);
    if (/blade|banner/.test(g.style ?? '')) {
      if (!q.grounded && (!spot || home)) continue;
      let bs0 = home ? (home.kin ? home.kin.a + 0.4 : spot!.s + 1.5) : spot ? spot.s : door?.wall === w ? door.s + Math.max(door.span, door.w + 4) / 2 + 0.8 : best.r[0] + 1.5;
      if (!spot && bs0 > best.r[1] - 0.3) bs0 = best.r[0] + 0.5;
      const bh = num(g.height, 0.3, spot ? 30 : 8) ?? 1, bw = num(g.width, 0.5, 6) ?? 2.6, mh = num(g.mountHeight, 0, spot ? 300 : 100);
      const y0 = spot ? Math.max(q.y0, mh !== undefined ? c.model.base + mh : Math.min(q.y0 + (q.grounded ? st.ground?.h ?? 3.6 : 0), q.y1 - bh - 0.4) + 0.2) : (mh !== undefined ? c.model.base + mh : Math.min(q.y0 + (st.ground?.h ?? 3.6), q.y1 - bh - 0.4) + 0.2), { fg, bg } = docColors(g, 0xf2f2f2, 0x24282c);
      c.m.paint(plain(bg)).ebox(e, bs0 - 0.08, bs0 + 0.08, y0, y0 + bh, 0.3, 0.3 + bw);
      c.m.paint(DARK).ebox(e, bs0 - 0.04, bs0 + 0.04, y0 + bh - 0.1, y0 + bh, 0, 0.3);
      for (const k of [1, -1]) c.ex.signs.push(lettered({ text: g.text, p: at(e, bs0 + k * 0.09, y0 + bh / 2, 0.3 + bw / 2), nx: e.tx * k, nz: e.tz * k, w: bw, h: bh, fg, bg, serif: false, lit: true }, g));
      continue;
    }
    const serif = /carv|inscri/.test(g.style ?? ''), kind = g.style ?? '', win = kind === 'window', small = win || kind === 'plaque';
    const gw = num(g.width, 0.3, 60), gh = num(g.height, 0.15, 20), mh = typeof g.mountHeight === 'number' && Number.isFinite(g.mountHeight) ? g.mountHeight : undefined;
    const rows = g.lines?.length ?? 1, one = (kind === 'mural' ? Math.min(4, (q.y1 - q.y0) * 0.4) : small ? 0.5 : Math.min(1.6, Math.max(0.7, (q.y1 - q.y0) / 14))) * (rows > 1 ? 0.7 : 1);
    let h = gh ?? one * rows, chars = g.lines ? Math.max(...g.lines.map((l) => l.length)) : g.text.length;
    let width = Math.min(L - 0.2, gw ?? Math.min(16, Math.max(small ? 1.4 : 3, chars * (h / rows) * 0.62)));
    let y = mh !== undefined ? c.model.base + mh + h / 2 : small ? q.y0 + 1.7 : roof ? q.y1 - st.cornice * 1.5 - h : Math.min(q.y1 - h, Math.max(q.y0 + (st.ground?.h ?? st.floorH), q.y0 + 3.4));
    let s = best.s;
    const ours = !spot && door?.wall === w && !roof ? door : undefined;
    let settled = false;
    if (ours && extra === 0 && sized(g) && y - h / 2 > ours.ground + ours.rise + ours.h + 0.3) s = ours.s;
    else if (ours && Math.abs(ours.s - s) < width) s = ours.s + (ours.s - best.r[0] < L / 2 ? 1 : -1) * (ours.span / 2 + width / 2 + 1.5 + extra * (width + 1));
    if (!spot) extra++;
    if (!spot && !sized(g) && (s - width / 2 < best.r[0] - 1 || s + width / 2 > best.r[1] + 1) && door?.wall === w) y = Math.max(y, Math.min(q.y1 - h / 2, door.ground + door.rise + door.h + 1 + h));
    s = Math.min(best.r[1] - width / 2, Math.max(best.r[0] + width / 2, s));
    if (win && g.keep !== true && modelledAt(c.model.cover, e, s - width / 2, s + width / 2, y, !fixed)) continue;
    if (row && (home || row.length > 1) && y - h / 2 < c.model.base + 5.5) {
      const mine = home?.kin ? row.filter((k) => k.c.own[0] === home.kin!.c.own[0]) : [], others = row.filter((k) => !mine.includes(k));
      const over = (l: Taken[]) => l.filter((k) => s + width / 2 > k.a && s - width / 2 < k.b), fit = (gap: [number, number], to: number) => {
        width = Math.min(width, gap[1] - gap[0] - 0.4);
        s = Math.min(gap[1] - 0.2 - width / 2, Math.max(gap[0] + 0.2 + width / 2, to));
      };
      if (mine.length) {
        const a = Math.max(best.r[0], Math.min(...mine.map((k) => k.a))), b = Math.min(best.r[1], Math.max(...mine.map((k) => k.b)));
        fit([a, b], (a + b) / 2);
      } else if (home || (over(others).length && new Set(row.map((k) => k.c.own[0])).size > 1)) {
        const gap = gapNear(others, best.r[0], best.r[1], s, Math.max(1.6, width * 0.6 + 0.4), home ? 2 : 20);
        if (gap) { fit(gap, !home && gap[1] - gap[0] < width * 2.5 ? (gap[0] + gap[1]) / 2 : s); settled = true; }
        else if (!namesHost(c.model, g.text) && !home && over(others).some((k) => y - h / 2 < k.hi)) continue;
        else settled = true;
      }
      settled ||= !!home;
      if (settled) for (const k of over(row)) if (y - h / 2 < k.hi + 0.1 && y + h / 2 > k.lo) y = k.hi + 0.15 + h / 2;
      if (settled && y + h / 2 > q.y1 + st.parapet) { if (!home && !namesHost(c.model, g.text)) continue; y = Math.max(y - h, q.y1 + st.parapet - h / 2); }
    }
    if (!settled && !(spot && mh !== undefined) && w.taken.some(([a, b]) => s + width / 2 > a && s - width / 2 < b) && y - h / 2 < q.y0 + 4.5) {
      if (g.keep !== true && !roof && q.y1 + st.parapet < q.y0 + 4.3 + h) continue;
      y = Math.max(q.y0 + 4.3, Math.min(q.y0 + 4.6, q.y1 + st.parapet - h)) + h / 2;
    }
    const under = w.runs.find((r) => r.s0 === best!.r[0])?.hide ?? -Infinity;
    y = Math.max(Math.max(q.y0, under) + h / 2, y);
    for (const p of w.fit?.portals ?? []) if (s + width / 2 > p.s0 && s - width / 2 < p.s1) y = Math.max(y, p.top + h / 2 + 0.1);
    if (!settled && !home) ({ s, y, w: width, h } = seatSign(c.model, w, g, { s, y, w: width, h }, best.r, used));
    const { fg, bg } = docColors(g, serif ? 0x2a2622 : win ? 0xe8e2d0 : 0xf2f2f2, serif ? st.trim.c : win ? 0x2a3236 : 0x24282c);
    const lift = Math.max(0, ...(w.fit?.bands ?? []).filter((p) => y + h / 2 > p.y0 && y - h / 2 < p.y1).map((p) => p.depth), ...(w.fit?.panels ?? []).filter((p) => s + width / 2 > p.s0 && s - width / 2 < p.s1 && y + h / 2 > p.y0 && y - h / 2 < p.y1).map((p) => p.depth));
    const off = (win ? 0.06 : 0.3) + lift;
    while ((!spot || home) && used.some((u) => u.e === e && s - width / 2 < u.b && s + width / 2 > u.a && Math.abs(u.y - y) < (u.h + h) / 2)) y += h + 0.2;
    used.push({ e, a: s - width / 2, b: s + width / 2, y, h });
    const text = lettered({ text: g.text, p: at(e, s, y, off + 0.01), nx: e.nx, nz: e.nz, w: width, h, fg, bg, serif, lit: !serif && !small }, g);
    if (c.col || !letters.bareLetters(c.m, c.ex.signs, c.model, w, g, text, e, s, off, c.lod, c.fine)) c.m.paint(plain(bg)).relief(e, s - width / 2, s + width / 2, y - h / 2, y + h / 2, off);
    c.ex.signs.push(text);
  }
}

const namesHost = (m: Model, text: string) => repeats(m.b.name ?? '', text) || echoes(m.b.name, text) || /\b(building|block|center|centre|plaza|hall|court|place|tower|apartments)\b/i.test(text) || (!!/^\d+/.exec(text.trim()) && /^\d+/.exec(m.b.address ?? '')?.[0] === /^\d+/.exec(text.trim())![0]);

function homeOf(m: Model, g: DocSign) {
  const low = !Number.isFinite(g.mountHeight) || g.mountHeight! < 8;
  if (!low) return;
  const faces = (yaw: number) => !Number.isFinite(g.yaw) || Math.cos(yaw - g.yaw!) > 0.6;
  const text = g.text, door = (m.b.entrances ?? []).find((o) => o && Array.isArray(o.at) && typeof o.name === 'string' && faces(o.yaw) && sameOccupant(text, o.name));
  const near = m.cover!.filter((k) => k.top > k.bottom && faces(k.yaw));
  const names = door ? near.find((k) => sameOccupant(door.name!, k.text) || repeats(k.own[0], door.name)) : undefined;
  const kin = names ?? (door ? undefined : kinOf(near.filter((k) => k.bottom < m.base + 1.5 || /blade|banner/.test(g.style ?? '')), text)) ?? (door ? undefined : kinOf(near, text));
  const at0 = kin?.center ?? door?.at, yaw = kin?.yaw ?? door?.yaw;
  if (!at0 || !Number.isFinite(yaw)) return;
  const spot = locate(m, { at: at0, yaw }, Number.isFinite(g.mountHeight) ? m.base + g.mountHeight! : m.base + 3);
  if (!spot || spot.wall.arc) return;
  return { ...spot, kin: kin && takenOn([kin], spot.wall.e)[0] as Taken | undefined };
}

const CAMPUS = /academic|research|library|dorm|residence_hall|administrative|dining|universit|athletic|arena/i;
const CAMPUalongARCH = new Set<string>(['georgian', 'classical', 'gothic', 'modern', 'midcentury', 'brutalist', 'dorm', 'arena']);

function campusSign(c: Ctx, o: Door, doc: DocSign) {
  const e = doorEdge(o), out = o.depth + o.rise * 2 + 1.5, w = (num(doc.width, 0.6, 8) ?? (doc.style === 'pole' ? 3 : 1.5)) / 2, side = Math.max(o.span, o.w + 2) / 2 + 1.3 + w;
  for (let step = 0; step < (c.posts ? 4 : 1); step++) for (const k of [1, -1]) {
    const s = o.s + k * (side + step * (2 * w + 1)), [x, , z] = at(e, s, 0, out);
    if (s < w + 0.05 || s > e.len - w - 0.05 || !c.clear?.(x, z)) continue;
    if (o.wall.fit?.portals.some((p) => s + w > p.s0 && s - w < p.s1) || c.posts?.some((p) => Math.hypot(p[0] - x, p[1] - z) < p[2] + w + 0.5)) continue;
    postSign(c, e, s, out, o.ground, doc);
    return true;
  }
  return false;
}

function postSign(c: Ctx, e: Edge, s: number, out: number, g: number, doc: DocSign) {
  const pole = doc.style === 'pole';
  const w = (num(doc.width, 0.6, 8) ?? (pole ? 3 : 1.5)) / 2, given = num(doc.height, 0.3, 5);
  const [px, , pz] = at(e, s, 0, out);
  (c.posts ??= []).push([px, pz, w]);
  const base = num(doc.mountHeight, 0, 15) ?? (pole ? 4.5 : doc.style === 'campus_post' || !given ? 0.91 : 0.4), h = given ?? (pole ? 1.4 : doc.lines ? Math.max(0.54, 0.27 * doc.lines.length) : 0.54);
  const ink = plain(parseColor(doc.background) ?? 0x1e1c1c), top = given || pole ? base + h : 1.7;
  if (pole) {
    c.m.paint(DARK).ebox(e, s - 0.15, s + 0.15, g - 0.4, g + base, out - 0.15, out + 0.15);
    c.m.paint(ink).ebox(e, s - w, s + w, g + base, g + top, out - 0.2, out + 0.2);
    c.col?.ebox(e, s - 0.15, s + 0.15, g - 0.3, g + base, out - 0.15, out + 0.15);
    for (const d of [1, -1]) c.ex.signs.push(lettered({ text: doc.text, p: at(e, s, g + base + h / 2, out + d * 0.21), nx: e.nx * d, nz: e.nz * d, w: 2 * w - 0.1, h: h - 0.1, ...docColors(doc, 0xf2f0ea, 0x1e1c1c), serif: false, lit: true }, doc));
    return;
  }
  for (const p of [s - w, s + w]) c.m.paint(ink).ebox(e, p - 0.05, p + 0.05, g - 0.4, g + top + 0.05, out - 0.05, out + 0.05);
  c.m.paint(ink).ebox(e, s - w, s + w, g + (doc.style === 'campus_post' ? Math.max(0.2, given ? base - 0.1 : 0.6) : -0.3), g + top, out - 0.03, out + 0.03);
  if (doc.style === 'campus_post' && !given) {
    c.m.paint(plain(0x1c3f7a)).ebox(e, s - w + 0.14, s + w - 0.14, g + top - 0.2, g + top - 0.06, out - 0.04, out + 0.04);
    c.m.paint(plain(0xd85a1e)).ebox(e, s - w + 0.07, s - w + 0.14, g + top - 0.2, g + top - 0.06, out - 0.04, out + 0.04);
    c.m.ebox(e, s + w - 0.14, s + w - 0.07, g + top - 0.2, g + top - 0.06, out - 0.04, out + 0.04);
  }
  c.col?.ebox(e, s - w, s + w, g - 0.3, g + top + 0.05, out - 0.05, out + 0.05);
  c.ex.signs.push(lettered({ text: doc.text, p: at(e, s, g + base + h / 2, out + 0.04), nx: e.nx, nz: e.nz, w: 2 * w - 0.14, h, ...docColors(doc, 0xf2f0ea, 0x1e1c1c), serif: false, lit: false }, doc));
}

const lum = (c: number) => (((c >> 16) & 255) * 0.3 + ((c >> 8) & 255) * 0.59 + (c & 255) * 0.11) / 255;


function* ornaments(c: Ctx, q: Mass, d: Detail, doors: Door[], only?: Arc): Generator<void> {
  if (c.m.nv > c.pause) yield* breathe(c);
  const { m } = c, mid = c.lod > 0, main = d.style, generic = isGeneric(c.model.b);
  const fine = c.fine && !mid;
  const seed = c.model.seed, guess = (k: number) => generic && seed % k === 0;
  const quoins = main.feat.has('quoins') || (main.arch === 'georgian' && guess(3) && isBrick(main.wall.s)) || [...d.ids.keys()].some((s) => s.feat.has('quoins'));
  if (quoins && fine && !only) {
    const ws = d.walls.filter((w) => w.ring === 0), u0 = q.y0 + (main.ground?.h ?? 0);
    const least = !generic && !ws.some((w, i) => { const nx = ws[(i + 1) % ws.length]; return isConvex(w.e, nx.e) && w.e.len >= 4 && nx.e.len >= 4; }) ? 1.2 : 4;
    m.paint(main.trim);
    ws.forEach((w, i) => {
      const nx = ws[(i + 1) % ws.length];
      if (!generic && !w.style.feat.has('quoins') && !nx.style.feat.has('quoins')) return;
      if (!isConvex(w.e, nx.e) || w.e.len < least || nx.e.len < least || w.runs[w.runs.length - 1].hide > q.y0) return;
      let k = 0;
      if (c.bw?.quoins(m, q, w, nx, Math.max(u0, q.y0 + main.plinthH), q.y1 - 1, main.trim, (y) => !((w.fit || nx.fit) && (gapsAt(w, y, 0.5)?.some(([, t]) => t > 0.97) || gapsAt(nx, y, 0.5)?.some(([t]) => t < 0.03))))) { m.paint(main.trim); return; }
      for (let y = Math.max(u0, q.y0 + main.plinthH); y < q.y1 - 1; y += 0.45, k++) {
        const l1 = k % 2 ? 0.4 : 0.7, l2 = k % 2 ? 0.7 : 0.4;
        if ((w.fit || nx.fit) && (gapsAt(w, y, 0.5)?.some(([, t]) => t > 0.97) || gapsAt(nx, y, 0.5)?.some(([t]) => t < 0.03))) continue;
        m.relief(w.e, w.e.len - l1, w.e.len + 0.05, y, y + 0.4, 0.05);
        m.relief(nx.e, 0, l2, y, y + 0.4, 0.05);
      }
    });
  }
  const st = main, studied = Array.isArray(c.model.b.columns) && !!c.model.columns?.length;
  let spare: Run | undefined, spareFront = false;
  const all = drawn(d);
  for (const w of all) if (!w.ring) for (const r of w.runs) if (r.hide === -Infinity && r.clear >= 3 && (!spare || (r.s1 - r.s0) * (w.front ? 3 : 1) > (spare.s1 - spare.s0) * (spareFront ? 3 : 1))) { spare = r; spareFront = w.front; }
  const piers = st.arch === 'parking' && generic && (isBrick(st.wall.s) || seed % 2 === 0);
  const listed = (k: string) => st.feat.has(k) || [...d.ids.keys()].some((s) => s.feat.has(k)), on = (w: Wall, k: string) => st.feat.has(k) || w.style.feat.has(k);
  if (!only && listed('crenellation') && (d.roof.shape === 'flat' || d.roof.shape === 'gabled' || d.roof.shape === 'hipped')) {
    const y = q.y1 + st.parapet - (d.roof.shape === 'flat' ? 0 : 0.3);
    m.paint(st.wall);
    for (const w of d.walls) if (!w.ring && on(w, 'crenellation')) for (const r of w.runs) if (r.hide < q.y1) for (let t = r.s0 + 0.1; t + 0.7 <= r.s1; t += 1.3) {
      if (w.fit?.crests.some((g) => t + 0.7 > g.s0 && t < g.s1)) continue;
      if (c.bw?.merlon(m, st, w.e, t, t + 0.7, y, d.roof.shape === 'flat' ? y + 0.6 : y + 0.9, d.roof.shape === 'flat' ? -0.3 : 0, d.roof.shape === 'flat' ? 0 : 0.5)) continue;
      if (d.roof.shape === 'flat') m.ebox(w.e, t, t + 0.7, y, y + 0.6, -0.3, 0, 2); else m.relief(w.e, t, t + 0.7, y, y + 0.9, 0.5);
    }
  }
  if (!only && listed('balustrade') && carriesBalustrade(d)) {
    const ring = offsetRing(q.poly[0], -0.35), ws = d.walls.filter((w) => w.ring === 0), y = q.y1 + (d.roof.shape === 'flat' ? st.parapet : 0.1);
    m.paint(st.trim);
    edgesOf(ring).forEach((e, i) => {
      if (!on(ws[i], 'balustrade') || ws[i].runs.some((r) => r.hide > q.y1) || e.len < 2) return;
      if (c.bw?.balustrade(m, q, e, y, st.trim)) { m.paint(st.trim); return; }
      m.ebox(e, 0, e.len, y - 0.6, y + 0.15, -0.15, 0.15); m.ebox(e, 0, e.len, y + 0.75, y + 0.9, -0.18, 0.18);
      for (let t = 0.3; t < e.len - 0.2; t += fine ? 0.45 : 2) m.ebox(e, t - 0.08, t + 0.08, y + 0.15, y + 0.75, -0.08, 0.08, 3);
    });
  }
  let gabled = false;
  const chosen = (e: Edge) => !!d.gables?.some((g) => g.end.e === e && (g.surf || g.timber !== undefined));
  const timberInGables = st.feat.has('timber') && (st.top?.wall ?? st.wall).s !== S.stucco_timber;
  if (timberInGables) {
    m.paint(plain(0x3b2c22));
    for (const { e, pts } of d.roof.walls) {
      const sOf = (p: P3) => (p[0] - e.a[0]) * e.tx + (p[2] - e.a[1]) * e.tz;
      const apex = pts.reduce((p, r) => (r[1] > p[1] ? r : p)), lo = Math.min(...pts.map(sOf)), hi = Math.max(...pts.map(sOf)), mid = sOf(apex), H = apex[1] - q.y1;
      if (hi - lo < 3 || H < 2 || Math.abs(mid - (lo + hi) / 2) > 0.5) continue;
      gabled = true; c.made.add('timber');
      if (chosen(e) || only) continue;
      m.relief(e, lo + 0.3, hi - 0.3, q.y1 + 0.1, q.y1 + 0.28, 0.04);
      const k = Math.floor((hi - lo) / 2);
      for (let i = -k; i <= k; i++) { const s = mid + i * 0.8, topY = q.y1 + H * (1 - Math.abs(s - mid) / ((hi - lo) / 2)) - 0.1; if (topY > q.y1 + 0.6) m.relief(e, s - 0.08, s + 0.08, q.y1 + 0.28, topY, 0.04); }
    }
    if (!gabled && !generic) for (const g of gablesOf(d.roof)) {
      if (g.s1 - g.s0 < 3 || g.top - g.base < 1.8) continue;
      gabled = true; c.made.add('timber');
      if (!chosen(g.e) && !only) gable(shop(c), { end: g, timber: 0x3b2c22, lights: d.gables?.find((o) => o.end.e === g.e)?.lights, under: st.wall }, st.wall);
    }
  }
  const escapes = all.filter((w) => w.style.feat.has('fire_escape') && !w.ring && w.runs.length === 1 && w.runs[0].clear >= 3 && w.e.len > 8);
  const escape = (st.feat.has('fire_escape') ? escapes : escapes.filter((w) => w.side)).sort((p, r2) => +p.front - +r2.front || r2.e.len - p.e.len)[0];
  const balconies = Array.isArray(c.model.b.balconies), handBays = Array.isArray(c.model.b.bayWindows);
  const made = c.made;
  const gableOver = (e: Edge, s: number) => d.roof.walls.some((g) => { if (!(g.e.nx * e.nx + g.e.nz * e.nz > 0.95) || Math.abs((g.e.a[0] - e.a[0]) * e.nx + (g.e.a[1] - e.a[1]) * e.nz) >= 0.5) return false; const t = g.pts.map((p) => (p[0] - e.a[0]) * e.tx + (p[2] - e.a[1]) * e.tz); return s > Math.min(...t) - 0.2 && s < Math.max(...t) + 0.2; });
  const spread = generic || !(listed('balconies') || listed('ac')) || all.some((w) => !w.ring && d.ids.get(w.style)![0] && (w.style.feat.has('balconies') || w.style.feat.has('ac')) && w.runs.some((r) => r.hide <= q.y0 && r.s1 - r.s0 >= 4 && r.clear >= 3 && layout(r.s0, r.s1, w.style.bay, w.style.margin, w.style.win, forced(w, r))[0] >= 2));
  for (const w of only ? [only.wall] : d.walls) {
    if (d.arcs && !only && w.arc) continue;
    if (m.nv > c.pause) yield* breathe(c);
    const e = w.e, st = w.style;
    m.cuts = null;
    if (w.ring) continue;
    cut(c, w);
    const own = w.side !== undefined, here = (k: string) => own && st.feat.has(k) && !main.feat.has(k);
    const wid = d.ids.get(st)![0], u0 = q.y0 + (st.ground?.h ?? 0);
    const pil = !studied && (st.feat.has('pilasters') || (generic && st.arch === 'classical' && seed % 2 === 0) || (generic && st.arch === 'arena'));
    const rhythm = wid ? finsOn(c.model, q, w) : undefined;
    const fins = !rhythm && (st.feat.has('fins') || (st.arch === 'modern' && st.win.mode === MODE.curtain && guess(2)));
    const balc = !balconies && (st.feat.has('balconies') || ((st.arch === 'tower' || st.arch === 'apartment') && guess(3) && st.floors >= 2));
    const ac = st.feat.has('ac') || ((st.arch === 'apartment' || st.arch === 'dorm') && guess(3));
    const eave = !st.feat.has('brackets') || !(d.roof.shape === 'gabled' || (d.roof.shape === 'skillion' && d.roof.eaves.length)) || !d.roof.walls.some((g) => g.e.nx * e.nx + g.e.nz * e.nz > 0.95 && Math.abs((g.e.a[0] - e.a[0]) * e.nx + (g.e.a[1] - e.a[1]) * e.nz) < 0.5);
    if (st.feat.has('brackets') && !mid) for (const r of w.runs) if (r.hide < q.y1 && r.s1 - r.s0 > 3 && (eave || d.roof.variant === 'cross_gabled')) {
      const y = q.y1 - 0.1, sl = d.roof.slab, out = sl ? sl.depth * 0.9 : d.roof.shape === 'flat' ? Math.max(0.4, st.cornice) : Math.max(0.3, st.overhang * 0.9), yy = sl ? sl.y0 : d.roof.shape === 'flat' ? y + st.parapet - 0.3 : y - 0.1;
      m.paint(st.trim);
      const { c: bc, covers } = st.arch === 'house' || !st.cornice ? { c: 0, covers: () => false } : fitBrackets(c.model, q, d, w, r, yy);
      for (let t = r.s0 + 0.4; t < r.s1 - 0.2; t += st.arch === 'house' || !st.cornice ? 0.8 : 1.2) {
        if (covers(t)) continue;
        if (!eave && gableOver(e, t)) continue;
        if (w.fit && through(w).some(([a, b]) => t > a && t < b)) continue;
        if (st.arch === 'house' || !st.cornice) m.ebox(e, t - 0.04, t + 0.04, yy - 0.16, yy, 0, out, 2);
        else if (c.bw?.bracket(m, q, e, t, yy + 0.15 - bc * 0.3, bc * 1.1 + 0.35, out * 0.8, st.trim)) m.paint(st.trim);
        else m.relief(e, t - 0.08, t + 0.08, yy - bc * 1.4 - 0.2, yy - bc * 0.3, out * 0.8);
      }
    }
    for (const r of w.runs) {
      const L = r.s1 - r.s0;
      const lead = r === spare;
      if (r.hide > q.y0 || L < (lead || (own && (st.feat.has('piers') || st.feat.has('fins')) && !main.feat.has(st.feat.has('piers') ? 'piers' : 'fins')) ? 2.5 : st.exact ? 4 : 6) || r.clear < 3) continue;
      const cont = st.win.mode === MODE.ribbon || st.win.mode === MODE.curtain;
      const [n, bw, a] = layout(r.s0, r.s1, st.bay, st.margin, st.win, forced(w, r));
      const yTop = u0 + st.floors * st.floorH;
      if (w.taken.length && !st.ground && st.floors < 2) {
        if (st.feat.has('piers') && !studied && (w.front || here('piers'))) {
          const cnt = Math.max(2, Math.round(L / 6)), row = new Row(c.model, d, w, r);
          for (let i = 0; i <= cnt; i++) { const s = Math.min(r.s1 - 0.4, Math.max(r.s0 + 0.4, r.s0 + (L * i) / cnt)); if (!w.taken.some(([s0, s1]) => s > s0 && s < s1)) row.add(s, 0.4, q.y0 - 0.5, q.y1 + (d.roof.shape === 'flat' ? st.parapet : -0.2), 0.3, (y, t) => m.paint(st.wall).relief(e, s - 0.4, s + 0.4, y, t, 0.3)); }
          row.draw(m);
        }
        continue;
      }
      const inCut = (s: number, k: number) => !!w.fit && w.fit.cuts.some((o) => !o.coat && o.s0 < s + k && o.s1 > s - k && o.y0 < u0 + 1);
      const byDoor = (s: number) => doors.some((o) => o.wall === w && Math.abs(o.s - s) < o.span / 2 + 1);
      if (st.feat.has('timber') && st.wall.s !== S.stucco_timber && keeps(c) && (/half_?timber/.test(q.facade.material ?? '') || (!gabled && st.floors > 0 && (w.front || here('timber') || (lead && !generic))))) {
        made.add('timber');
        m.paint(plain(0x3b2c22)).relief(e, r.s0, r.s1, yTop - 0.2, yTop, 0.04);
        for (let i = 0; i <= n; i++) m.relief(e, a + i * bw - 0.09, a + i * bw + 0.09, u0, yTop, 0.04);
      }
      if (st.feat.has('pilotis') && !studied && q.grounded && (w.front || own || r.street)) {
        const fh = st.ground?.win.floorH ?? st.floorH;
        m.paint(CONCRETE).relief(e, r.s0 + 0.3, r.s1 - 0.3, q.y0 + fh - 0.4, q.y0 + fh, 0.6);
        const k = Math.max(1, Math.round((L - 2) / 5));
        for (let i = 0; i <= k; i++) { const s = r.s0 + 1 + ((L - 2) * i) / k; if (!byDoor(s) && !inCut(s, 0.5)) column(c, e, s, 0.35, q.y0 - 0.5, q.y0 + fh - 0.4, 0.2, CONCRETE, false); }
      }
      let grid: Row | undefined;
      if (st.feat.has('piers') && !studied && (w.front || here('piers') || !wid || lead)) {
        const onGrid = n >= 2 && !!wid && !cont, cnt = onGrid ? n : Math.max(2, Math.round(L / 6)), step = onGrid ? bw : L / cnt, s0 = onGrid ? a : r.s0, row = (grid = new Row(c.model, d, w, r));
        for (let i = 0; i <= cnt; i++) { const s = Math.min(r.s1 - 0.4, Math.max(r.s0 + 0.4, s0 + i * step)); if (!byDoor(s)) row.add(s, 0.4, q.y0 - 0.5, q.y1 + (d.roof.shape === 'flat' ? st.parapet : -0.2), 0.3, (y, t) => { if (!c.bw?.pier(m, q, w, s, y, t, cont ? st.trim : st.wall)) m.paint(st.wall.s === S.panel || st.wall.s === S.panel_composite || cont ? st.trim : st.wall).relief(e, s - 0.4, s + 0.4, y, t, 0.3); }); }
        row.draw(m);
      }
      if (fins && !wid) { m.paint(plain(shade(st.wall.c, 1.1), S.metal)); for (let t = r.s0 + 0.5; t < r.s1 - 0.3; t += mid ? 3 : 1.5) m.relief(e, t - 0.05, t + 0.05, u0, yTop, 0.4); }
      if (st.feat.has('bay_window') && !handBays && q.grounded && wid && (w.front || here('bay_window')) && st.floors > 0) {
        let done = 0, last = -Infinity;
        for (let i = 0; i < n && done < Math.max(1, Math.floor(n / 4)); i++) {
          const s = a + (i + 0.5) * bw;
          if (s - last < 6 || inCut(s, 1.8) || doors.some((o) => o.wall === w && Math.abs(o.s - s) < o.span / 2 + 1) || s - 1.8 < r.s0 + 0.2 || s + 1.8 > r.s1 - 0.2) continue;
          bayWindow(c, e, s, u0, Math.min(st.floorH - 0.3, 3), st); done++; last = s; made.add('bay_window');
        }
      }
      const gridded = n >= 2 && !!wid && !cont && st.floors > 0;
      if (pil && st.feat.has('pilasters') && !gridded && (w.front || here('pilasters') || lead) && !st.feat.has('piers')) {
        const k = Math.max(1, Math.round(L / 4)), row = new Row(c.model, d, w, r);
        m.paint(st.trim);
        for (let i = 0; i <= k; i++) { const s = r.s0 + 0.35 + ((L - 0.7) * i) / k; if (!byDoor(s)) row.add(s, 0.3, Math.max(u0, q.y0 + st.plinthH), q.y1 - st.cornice * 1.5, 0.2, (y, t) => { if (c.bw?.pilaster(m, q, e, s, 0.3, y, t, 0.2, st.trim)) m.paint(st.trim); else m.relief(e, s - 0.3, s + 0.3, y, t, 0.2); }); }
        row.draw(m, true);
      }
      const low = st.ground ?? st;
      if (st.feat.has('awnings') && keeps(c) && !st.ground?.street && low.win.mode && q.grounded && !w.taken.length && (w.front || here('awnings') || lead)) awnings(c, e, r.s0, r.s1, q.y0, low.bay, low.win, st.ground ? zoneMargin(st, st.ground) : st.margin, st, doors.filter((o) => o.wall === w), forced(w, r, st.ground));
      if (n === 1 && wid && st.feat.has('fins') && !cont && here('fins')) m.paint(st.trim).relief(e, a, a + 0.16, u0, yTop, 0.45);
      if (n === 1 && st.feat.has('balconies') && balc && wid && (w.front || here('balconies') || lead) && bw >= 2.5 && (st.floors > 1 || st.ground) && (!spread || here('balconies'))) for (let f = st.ground || !q.grounded ? 0 : 1; f < st.floors; f++) { if (!crowds(c.model.cover, e, a + bw / 2, Math.min(1.6, bw / 2), u0 + f * st.floorH) && !overEntrance(c.model, w, a + bw / 2, Math.min(1.6, bw / 2), u0 + f * st.floorH)) balconyAt(c, e, st, a + bw / 2, u0 + f * st.floorH, Math.min(1.6, bw / 2), fine); made.add('balconies'); }
      if (n === 1 && wid && !cont && st.feat.has('ac') && st.win.mode !== MODE.curtain && fine && (lead || here('ac')) && (!spread || here('ac'))) { const s = a + bw / 2, y = sillOn(w, s, u0 + (st.floors - 1) * st.floorH + st.win.sill); if (!byDoor(s) || st.floors > 1) { m.paint(plain(0xb8b4aa, S.louver)).ebox(e, s - 0.35, s + 0.35, y - 0.05, y + 0.38, m.facade?.seat(st.win) ?? 0, 0.4); made.add('ac'); } }
      if (n < 2 || !wid || !st.floors) continue;
      if (rhythm) drawFins(m, c.model, q, w, rhythm, n, bw, a, u0, yTop, doors, mid);
      if (fins && !cont) { m.paint(st.trim); for (let i = 0; i <= n; i++) m.relief(e, a + i * bw - 0.08, a + i * bw + 0.08, Math.max(u0, Math.min(yTop - 1, q.y0 + st.floorH)), yTop, 0.45); }
      if (piers && keeps(c)) {
        const row = new Row(c.model, d, w, r); m.paint(isBrick(st.trim.s) ? st.trim : plain(0x86503f, S.brick2));
        for (let i = 0; i <= n; i++) { const s = a + i * bw; if (!byDoor(s)) row.add(s, 0.45, footOf(q), q.y1 + st.parapet + 0.3, 0.25, (y, t) => m.relief(e, s - 0.45, s + 0.45, y, t, 0.25)); }
        row.draw(m);
      }
      if (pil && !cont && (w.front || here('pilasters') || (lead && st.feat.has('pilasters')))) {
        m.paint(st.trim); const row = new Row(c.model, d, w, r);
        for (let i = 0; i <= n; i++) { const s = a + i * bw; if (!byDoor(s) || (st.feat.has('pilasters') && !doors.some((o) => o.wall === w && Math.abs(o.s - s) < o.w / 2 + 1))) row.add(s, 0.35, Math.max(u0, q.y0 + st.plinthH), q.y1 - st.cornice * 1.5, 0.2, (y, t) => { if (!c.bw?.pilaster(m, q, e, s, 0.35, y, t, 0.2, st.trim)) m.ebox(e, s - 0.35, s + 0.35, y, t, 0, 0.2, 3); }); }
        row.draw(m, true, grid?.standing);
      }
      if (fins && cont && (here('fins') || w.front || e.nz > 0.5 || Math.abs(e.nx) > 0.5)) {
        m.paint(plain(st.win.frame, S.metal));
        for (let i = 0; i <= n; i += mid ? 4 : 2) { const s = a + i * bw; m.ebox(e, s - 0.04, s + 0.04, u0 + (st.ground || st.floors < 2 ? 0 : st.floorH), yTop, 0, 0.45); }
      }
      const step = Math.max(3, Math.ceil(9 / bw)), balcHere = balc && (!cont || st.feat.has('balconies')) && (here('balconies') || w.front || seed % 2 || (st.feat.has('balconies') && (L > 15 || lead))) && st.floors <= 40;
      if (balcHere) {
        for (let f = st.ground || !q.grounded || (st.floors < 2 && st.feat.has('balconies')) ? 0 : 1; f < st.floors; f++) for (let i = 1; i < n; i += step) {
          const y = u0 + f * st.floorH, hw = cont ? 1.4 : Math.min(1.6, bw / 2);
          const s = balconyBay(c.model, w, a, bw, n, i, step, hw, y, f === st.floors - 1, (t) => !inCut(t, hw) && !(ac && st.feat.has('ac')));
          if (s === undefined || (y < c.model.base + 2 && byDoor(s))) continue;
          if (crowds(c.model.cover, e, s, hw, y)) continue;
          balconyAt(c, e, st, s, y, hw, fine); made.add('balconies');
          if (m.nv > c.pause) yield* breathe(c);
        }
      }
      if (!cont && w === escape && L > 8) {
        const s = a + bw, hw = Math.min(2.2, (r.s1 - s - 0.2)), y0 = q.y0 + (st.ground?.h ?? st.floorH);
        m.paint(DARK);
        for (let y = u0 === q.y0 ? y0 : u0; y < yTop - 1 && hw > 1; y += st.floorH) {
          m.ebox(e, s - hw, s + hw, y, y + 0.08, 0, 1.2); m.ebox(e, s - hw, s + hw, y + 1, y + 1.06, 1.14, 1.2);
          for (const k of [-hw, 0, hw - 0.05]) { m.ebox(e, s + k, s + k + 0.05, y, y + 1, 1.14, 1.2, 3); if (k) m.ebox(e, s + k, s + k + 0.05, y + 1, y + 1.06, 0, 1.2); }
          if (y + st.floorH < yTop - 1) for (const o2 of [0.5, 1]) m.beam(at(e, s - hw + 0.3, y, o2), at(e, s + hw - 0.3, y + st.floorH, o2), 0.07);
        }
      } else if ((!balc || st.feat.has('ac')) && ac && st.win.mode !== MODE.curtain && fine) {
        m.paint(plain(0xb8b4aa, S.louver));
        const spareBay = balcHere && (n - 2) % step === 0 ? 0 : n - 1;
        for (let f = 0; f < Math.min(st.floors, 8); f++) for (let i = 0; i < n; i++) if ((!balcHere || i === 0 || (i - 1) % step !== 0) && ((i * 7 + f * 13 + seed + w.i) % 5 === 0 || (lead && i === spareBay && f === Math.min(st.floors, 8) - 1))) {
          const s = a + (i + 0.5) * bw, y = sillOn(w, s, u0 + f * st.floorH + st.win.sill);
          if (f === 0 && byDoor(s)) continue;
          m.ebox(e, s - 0.35, s + 0.35, y - 0.05, y + 0.38, m.facade?.seat(st.win) ?? 0, 0.4); made.add('ac');
        }
      }
      if (st.arch === 'house' && fine && st.wall.s === S.siding) {
        m.paint(st.trim).ebox(e, r.s1 - 0.12, r.s1, q.y0 + st.plinthH, q.y1, 0, 0.04, 3);
        m.ebox(e, r.s0, r.s0 + 0.12, q.y0 + st.plinthH, q.y1, 0, 0.04, 3);
      }
    }
  }
  m.cuts = null;
}

function balconyAt(c: Ctx, e: Edge, st: Style, s: number, y: number, hw: number, fine: boolean) {
  if (tookBalcony(c.m, e, s, y, hw)) return;
  const { m } = c;
  if (c.lod === 0 && !c.col) noteDeck(c.model);
  if (kitHung(m, e, st, s, y, hw)) return;
  m.paint(CONCRETE).ebox(e, s - hw, s + hw, y - 0.1, y + 0.08, 0, 1.4);
  m.paint(st.arch === 'tower' ? plain(0x55666e, S.glass) : DARK);
  if (st.arch === 'tower') { m.ebox(e, s - hw, s + hw, y + 0.08, y + 1.1, 1.34, 1.4); m.ebox(e, s - hw, s - hw + 0.05, y + 0.08, y + 1.1, 0, 1.34); m.ebox(e, s + hw - 0.05, s + hw, y + 0.08, y + 1.1, 0, 1.34); }
  else {
    m.ebox(e, s - hw, s + hw, y + 1.0, y + 1.06, 1.34, 1.4); m.ebox(e, s - hw, s - hw + 0.05, y + 1.0, y + 1.06, 0, 1.4); m.ebox(e, s + hw - 0.05, s + hw, y + 1.0, y + 1.06, 0, 1.4);
    for (let t = -hw; t <= hw; t += fine ? 0.4 : 1.6) m.ebox(e, s + t - 0.02, s + t + 0.02, y + 0.08, y + 1, 1.35, 1.39, 3);
  }
}

const STRAY = new Set(['bay_window', 'ac', 'awnings', 'timber']);
function strays(c: Ctx) {
  const { model } = c;
  endKit(c.m);
  const left = new Set<string>();
  for (const d of model.detail!) if (d.style.arch !== 'canopy') for (const s of d.ids.keys()) for (const k of s.feat) if (STRAY.has(k) && !c.made.has(k)) left.add(k);
  drawSconces(c.m, model, c.lod);
  if (!left.size) return;
  const want = (k: string) => left.has(k);
  const bay = !Array.isArray(model.b.bayWindows) && want('bay_window'), ac = c.fine && c.lod === 0 && want('ac'), awn = keeps(c) && want('awnings') && !model.doors!.some((o) => o.kind === 'awning') && !model.detail!.some((d) => d.walls.some((w) => w.taken.length && w.style.feat.has('awnings'))), tim = keeps(c) && want('timber');
  if (!bay && !ac && !awn && !tim) return;
  type Spot = { w: Wall; r: Run; q: Mass; f: number; score: number };
  const pick = (k: string, min: number): Spot[] => {
    const out: Spot[] = [];
    model.detail!.forEach((d, i) => { const q = model.masses[i]; for (const w of d.walls) if (!w.ring && !w.arc && w.style.feat.has(k) && w.style.floors > 0) for (const r of w.runs) {
      const L = r.s1 - r.s0;
      if (r.hide > q.y0 || L < min || r.clear < 1.5) continue;
      const f = w.e.nx * model.front![0] + w.e.nz * model.front![1];
      out.push({ w, r, q, f, score: f * 10 + (w.side ? 5 : 0) + Math.min(L, 12) * 0.5 - (r.clear < 3 ? 8 : 0) });
    } });
    return out.sort((a, b) => b.score - a.score);
  };
  const room = (k: Spot, hw: number): number | undefined => {
    const { w, r, q, f } = k, lift = w.style.ground?.h ?? 0, block: [number, number][] = lift > 2.5 ? [] : [...w.taken];
    for (const o of model.doors!) if (o.wall === w && !(lift && q.y0 + lift > o.ground + o.rise + o.h)) {
      const [a, b] = o.kind === 'porch' ? porchSpan(o, r) : [o.s - Math.max(o.w, o.span * 0.8) / 2, o.s + Math.max(o.w, o.span * 0.8) / 2];
      block.push([a - 0.2, b + 0.2]);
    }
    for (const x of w.fit?.cuts ?? []) if (!x.coat && x.y0 < q.y0 + 2) block.push([x.s0, x.s1]);
    const ahead = w.e.tx * model.front![0] + w.e.tz * model.front![1];
    let best: number | undefined, bs = Infinity;
    for (const [a, b] of outside(r.s0 + 0.2, r.s1 - 0.2, union(block))) {
      if (b - a < hw * 2) continue;
      const mid = f > 0.7 && b - a < w.style.bay * 1.5 ? (a + b) / 2 : Math.min(b - hw, Math.max(a + hw, f > 0.7 ? (a + b) / 2 : ahead > 0 ? b - hw - 1.5 : a + hw + 1.5));
      const sc = Math.abs(mid - (ahead > 0 ? r.s1 : r.s0));
      if (sc < bs) { bs = sc; best = mid; }
    }
    return best;
  };
  if (bay) {
    const spots = pick('bay_window', 2.9).filter((k) => k.q.grounded), tries = [true, false].flatMap((front) => [1.6, 1.25].flatMap((hw) => spots.filter((k) => k.f > 0.7 === front).map((k) => ({ k, hw }))));
    for (const { k, hw } of tries) {
      const s = room(k, hw), st = k.w.style;
      if (s === undefined) continue;
      c.gr = model.base || 1e-3;
      bayWindow(c, k.w.e, s, k.q.y0 + (st.ground?.h ?? 0), Math.min(st.floorH - 0.3, 3), st, hw);
      break;
    }
  }
  if (ac) for (const k of pick('ac', 2)) {
    const st = k.w.style, s = (k.r.s0 + k.r.s1) / 2, [n, bw, a] = st.win.mode ? layout(k.r.s0, k.r.s1, st.bay, st.margin, st.win, forced(k.w, k.r)) : [0, 0, 0];
    const u = n ? a + (n - 0.5) * bw : Math.min(k.r.s1 - 0.8, Math.max(k.r.s0 + 0.8, room(k, 0.6) ?? s)), y = k.q.y0 + (st.ground?.h ?? 0) + (st.floors - 1) * st.floorH + (n ? st.win.sill : 0.8);
    if (model.doors!.some((o) => o.wall === k.w && Math.abs(o.s - u) < o.w / 2 + 0.5 && o.ground + o.rise + o.h > y)) continue;
    c.m.paint(plain(0xb8b4aa, S.louver)).ebox(k.w.e, u - 0.35, u + 0.35, y - 0.05, y + 0.38, 0, 0.4);
    break;
  }
  if (awn) for (const k of pick('awnings', 3)) {
    const st = k.w.style, low = st.ground ?? st;
    if (!low.win.mode || !k.q.grounded) continue;
    const before = c.m.nv;
    cut(c, k.w);
    awnings(c, k.w.e, k.r.s0, k.r.s1, k.q.y0, low.bay, low.win, st.ground ? zoneMargin(st, st.ground) : st.margin, st, model.doors!.filter((o) => o.wall === k.w), forced(k.w, k.r, st.ground), true);
    c.m.cuts = null;
    if (c.m.nv > before) break;
  }
  if (tim) for (const k of pick('timber', 2.5)) {
    if (model.detail!.some((d) => (d.style.top?.wall ?? d.style.wall).s === S.stucco_timber)) break;
    const st = k.w.style, u0 = k.q.y0 + (st.ground?.h ?? 0), t = u0 + st.floors * st.floorH, cnt = Math.max(2, Math.round((k.r.s1 - k.r.s0) / 1.6));
    c.m.paint(plain(0x3b2c22)).relief(k.w.e, k.r.s0, k.r.s1, t - 0.2, t, 0.04);
    for (let i = 0; i <= cnt; i++) { const s = k.r.s0 + 0.1 + ((k.r.s1 - k.r.s0 - 0.2) * i) / cnt; if (!model.doors!.some((o) => o.wall === k.w && Math.abs(o.s - s) < o.w)) c.m.relief(k.w.e, s - 0.09, s + 0.09, u0, t, 0.04); }
    break;
  }
}

function bayWindow(c: Ctx, e: Edge, s: number, y: number, h: number, st: Style, hw = 1.6) {
  const { m } = c, d = Math.min(0.75, hw / 2);
  const pts: XZ[] = [[s - hw, 0], [s - hw + d, d], [s + hw - d, d], [s + hw, 0]].map(([u, o]) => { const p = at(e, u, 0, o); return [p[0], p[2]] as XZ; });
  if (tookBay(m, pts, st.ground ? y : y - 0.6, y + h)) return;
  for (let i = 0; i < 3; i++) {
    const A = pts[i], B = pts[i + 1], len = Math.hypot(B[0] - A[0], B[1] - A[1]), tx = (B[0] - A[0]) / len, tz = (B[1] - A[1]) / len;
    const f: Edge = { a: A, b: B, len, tx, tz, nx: -tz, nz: tx };
    m.paint(st.wall, 0, c.gr).wall(f, 0, len, st.ground ? y : y - 0.6, y + h, 0, 0);
    glazing(c, f, 0.12, len - 0.12, y + 0.8, y + h - 0.35, 0.02, st.win.frame, st.win.room, 1, MODE.punched, undefined, loneLit(st.win.room));
  }
  m.paint(plain(st.roof.c, S.plain)).faceTo(pts.map(([x, z]): P3 => [x, y + h, z]), 0, 1, 0);
  m.paint(st.wall).faceTo(pts.map(([x, z]): P3 => [x, y, z]), 0, -1, 0);
}

function towers(c: Ctx, q: Mass, d: Detail) {
  const { m, lod } = c, H = q.y1 - q.y0;
  if (q.kind === 'cupola' || q.kind === 'bell_tower' || q.kind === 'steeple' || q.kind === 'clock_tower') {
    if (lod > 1 && q.kind === 'cupola') return;
    for (const w of d.walls) {
      const e = w.e, s = e.len / 2;
      if (e.len < 1.5 || w.runs.some((r) => r.hide > q.y1 - 1)) continue;
      const k = Math.min(H * 0.6, q.kind === 'cupola' ? H * 0.7 : Math.min(4, e.len * 0.9)), hw = Math.min(e.len * 0.3, 1.6), t = q.y1 - (q.kind === 'cupola' ? 0.2 : 0.8);
      if (q.kind === 'clock_tower') {
        const R = Math.min(1.6, e.len * 0.3, H * 0.3), cy = q.y1 - R - 1;
        m.paint(plain(0xe8e4d8)).faceTo(Array.from({ length: 12 }, (_, i) => at(e, s + Math.cos((i / 12) * 6.283) * R, cy + Math.sin((i / 12) * 6.283) * R, 0.12)), e.nx, 0, e.nz);
        if (!lod) { m.paint(DARK).wall(e, s - 0.06, s + 0.06, cy, cy + R * 0.8, 0, 0, 0.14); m.wall(e, s, s + R * 0.6, cy - 0.06, cy + 0.06, 0, 0, 0.14); }
      } else if (!hasOwn(c, q)) m.paint(plain(0x2a2a2a, S.louver)).wall(e, s - hw, s + hw, t - k, t, 0, 0, 0.1);
    }
  } else if ((q.kind === 'chimney' || q.kind === 'smokestack') && d.roof.shape === 'flat' && lod < 2) m.paint(CONCRETE).prism(offsetRing(q.poly[0], 0.08), q.y1 - 0.25, q.y1 + 0.02);
}
const hasOwn = (c: Ctx, q: Mass) => !!c.model.b.parts?.[q.part]?.facade?.windowStyle;


function rooftop(c: Ctx, q: Mass, d: Detail, mi: number) {
  if (garageRoof(c, q, d)) return;
  const { m, lod } = c, st = d.style, R = d.roof, rng = makeRng(5, `${c.model.id}/${mi}`), o = R.box;
  if (/chimney|smokestack|spire|steeple|cupola|turret|silo|_tower/.test(q.kind)) return;
  const above = c.model.masses.filter((p) => p !== q && p.y1 > q.y1 + 0.5);
  const free = (x: number, z: number, r: number) => inPolygon(q.poly, x, z) && q.poly.every((ring) => distToRing(ring, x, z) > r) && (R.skirt !== 'some' || R.heightAt(x, z) <= R.eave) && !above.some((p) => x >= p.box.minX - r && x <= p.box.maxX + r && z >= p.box.minZ - r && z <= p.box.maxZ + r && (inPolygon(p.poly, x, z) || distToRing(p.poly[0], x, z) < r));
  if (c.lod === 0 && c.fine && (R.shape === 'flat' || R.skirt === 'all')) roofwork.roomOn(c, free);
  plantOn(c, q, d, free);
  if (d.elements) { roofElements(c, q, d, rng, free); return; }
  const none = (k: string) => absent(c.model.b, k);
  const listed = ['chimney', 'dormers', 'cupola', 'steeple', 'penthouse', 'stacks', 'skylight', 'solar'].some((k) => st.feat.has(k));
  if (listed && (st.feat.has('no_clutter') || st.arch === 'greenhouse' || st.arch === 'shed' || q.kind === 'penthouse' || (R.shape === 'flat' && q.area < 60) || /dome|skillion|round|pyramidal/.test(R.shape) || (!R.faces.length && R.shape !== 'flat'))) {
    roofElements(c, q, d, rng, free, fallbackItems(d, ['chimney', 'dormers', 'cupola', 'penthouse', 'stacks', 'skylight', 'solar']));
    return;
  }
  if (st.feat.has('no_clutter') || st.arch === 'greenhouse' || st.arch === 'shed' || q.kind === 'penthouse') return;
  const generic = isGeneric(c.model.b), first = c.model.masses.reduce((best, p, i) => (p.area > c.model.masses[best].area ? i : best), 0) === mi;
  const religious = /relig|church|chapel/.test(c.model.b.kind ?? '');

  if (R.shape === 'dome' && R.grid) {
    const p = R.grid[R.grid.length - 1][0], k = Math.max(0.6, (R.top - R.eave) * 0.12);
    m.paint(st.trim).cyl(p[0], p[1] - k * 0.5, p[2], k, k, k * 2, 10, false);
    m.paint(st.roof).cyl(p[0], p[1] + k * 1.5, p[2], k * 1.15, 0, k * 1.5, 10, false);
    return;
  }

  const decked = R.skirt === 'all', open: Free = decked ? (x, z, r) => free(x, z, r) && R.flat.some((p) => inPolygon(p, x, z) && p.every((ring) => distToRing(ring, x, z) > Math.min(r, 1))) : free;
  const ownDormers = Array.isArray(c.model.b.dormers);
  if (decked && st.feat.has('dormers') && lod < 2 && !ownDormers) dormers(c, q, d, free, Infinity, true);
  if (R.shape !== 'flat' && !decked) {
    if (!R.faces.length || R.shape === 'skillion' || R.shape === 'round' || R.shape === 'pyramidal') return;
    const ridge = [...R.ridges].sort((p, r) => len3(r) - len3(p))[0];
    const peak: P3 = ridge ? [(ridge[0][0] + ridge[1][0]) / 2, ridge[0][1], (ridge[0][2] + ridge[1][2]) / 2] : (() => { const ip = interiorPoint(q.poly).p; return [ip[0], R.heightAt(ip[0], ip[1]), ip[1]] as P3; })();
    const trad = st.arch === 'georgian' || st.arch === 'classical' || st.arch === 'gothic';
    if ((st.feat.has('steeple') && first) || (generic && !none('towers') && religious && st.arch === 'gothic' && q.area > 150 && mi === 0)) {
      const k = Math.min(2.6, o.hw * 0.35), [x, z] = obbPoint(o, o.hl - k - 0.2, 0);
      if (inPolygon(q.poly, x, z)) {
        const t = R.top + 3;
        m.paint(st.wall).box(x, q.y0, z, k * 2, t - q.y0, k * 2, o.ux, o.uz);
        for (const e of edgesOf(rectRing(o, o.hl - 2 * k - 0.2, -k, o.hl - 0.2, k))) m.paint(plain(0x2a2a2a, S.louver)).wall(e, e.len * 0.3, e.len * 0.7, t - 3.5, t - 1, 0, 0, 0.03);
        m.paint(st.trim).box(x, t, z, k * 2 + 0.4, 0.4, k * 2 + 0.4, o.ux, o.uz, 0);
        const ring = rectRing(o, o.hl - 2 * k - 0.2, -k, o.hl - 0.2, k);
        m.paint(st.roof);
        for (const e of edgesOf(ring)) m.face([[e.a[0], t + 0.4, e.a[1]], [e.b[0], t + 0.4, e.b[1]], [x, t + 0.4 + k * 5, z]]);
      }
    } else if (((st.feat.has('cupola') && inPolygon(q.poly, peak[0], peak[2])) || (generic && !none('towers') && st.arch === 'georgian' && q.area > 900 && c.model.seed % 3 === 1 && ridge && len3(ridge) > 6)) && first) {
      cupola(c, peak[0], peak[1], peak[2], Math.min(2.2, 1 + q.area / 1500), o.ux, o.uz);
    }
    const missed: string[] = [];
    if (st.feat.has('chimney') || (generic && !none('chimney') && ((st.arch === 'house' && rng() < 0.55) || (trad && q.area > 500 && rng() < 0.6)))) {
      const n = trad ? 2 : 1;
      let made = 0;
      for (let i = 0; i < n; i++) {
        const [x, z] = obbPoint(o, (rng() - 0.5) * o.hl * 1.4, (rng() - 0.5) * o.hw);
        if (!free(x, z, 1.2)) continue;
        made++;
        chimney(c, d, x, z, trad ? 1.6 : 0.8);
      }
      if (!made) missed.push('chimney');
    }
    if (!ownDormers && ((st.feat.has('dormers') && lod < 2) || (keeps(c) && !R.variant && (R.shape === 'mansard' || (generic && ((st.arch === 'georgian' && c.model.seed % 2 === 0) || (st.arch === 'house' && c.model.seed % 6 === 0))))))) {
      const want = st.feat.has('dormers');
      if (!dormers(c, q, d, free, Infinity, want) && want && first) dormers(c, q, d, free, 1, true, true);
    }
    if (keeps(c) && st.feat.has('solar') && !slopeSolar(c, q, d, 4)) missed.push('solar');
    if (lod < 2 && st.feat.has('skylight') && !slopeSolar(c, q, d, 2, true)) missed.push('skylight');
    if (st.feat.has('cupola') && first && !inPolygon(q.poly, peak[0], peak[2])) missed.push('cupola');
    if (listed) roofElements(c, q, d, rng, free, fallbackItems(d, first ? [...missed, 'penthouse', 'stacks'] : missed.filter((k) => k === 'chimney')));
    return;
  }

  if (q.area < 60) return;
  if (st.feat.has('dormers') && first && keeps(c)) roofElements(c, q, d, rng, open, [{ kind: 'clerestory' }]);
  const y = decked ? R.flatY : q.y1;
  if (st.arch === 'parking') {
    if (lod === 0) {
      m.paint(plain(0xd8d8d0));
      for (let b = -o.hw + 8; b < o.hw - 6; b += 17) for (let a = -o.hl + 4; a < o.hl - 4; a += 2.7) {
        const [x, z] = obbPoint(o, a, b);
        if (open(x, z, 6)) m.box(x, y, z, 0.12, 0.02, 10, o.ux, o.uz);
      }
    }
    for (const sgn of generic ? [-1, 1] : st.feat.has('penthouse') ? [1] : []) {
      const [x, z] = obbPoint(o, sgn * (o.hl - 5), o.hw - 5);
      if (!open(x, z, 4)) continue;
      m.paint(isBrick(st.wall.s) ? st.wall : plain(0x8a5040, S.brick)).box(x, y, z, 6, 3.6, 6, o.ux, o.uz);
      m.paint(CONCRETE).box(x, y + 3.6, z, 6.4, 0.3, 6.4, o.ux, o.uz, 0);
    }
    return;
  }
  const placed: [number, number, number][] = [];
  const spot = (r: number): XZ | null => {
    for (let t = 0; t < 12; t++) {
      const [x, z] = obbPoint(o, (rng() * 2 - 1) * o.hl * 0.8, (rng() * 2 - 1) * o.hw * 0.8);
      if (open(x, z, r + 1.5) && placed.every(([px, pz, pr]) => Math.hypot(px - x, pz - z) > pr + r + 0.8)) { placed.push([x, z, r]); return [x, z]; }
    }
    return null;
  };
  const lab = st.arch === 'modern' || /lab|research|science|chem|bio|engineer/i.test(`${c.model.b.kind} ${c.model.b.name ?? ''}`);
  if (st.feat.has('cupola') && first) { const ip = interiorPoint(q.poly).p; if (open(ip[0], ip[1], 2.5)) { placed.push([ip[0], ip[1], 3]); cupola(c, ip[0], y + 1.5, ip[1], 2, o.ux, o.uz); } }
  if (st.feat.has('chimney')) for (let i = 0; i < 2; i++) { const p = spot(1) ?? (i ? null : interiorPoint(q.poly).p); if (p) chimney(c, d, p[0], p[1], 1.2); }
  const hvac = !none('hvac');
  if ((hvac && generic && q.area > 700 && q.y1 - c.model.base > 9 && !above.some((p) => !p.grounded)) || (st.feat.has('penthouse') && !above.some((p) => !p.grounded))) {
    const ip = interiorPoint(q.poly), [ca, cb] = obbLocal(o, ip.p);
    const ha = Math.min(lab ? 14 : 6, ip.r * (lab ? 0.75 : 0.55)), hb = Math.min(lab ? 8 : 4, ip.r * 0.5);
    if (st.feat.has('penthouse') && first && !(ha > 2 && open(...obbPoint(o, ca, cb), ha))) roofElements(c, q, d, rng, open, [{ kind: 'penthouse' }]);
    else if (ha > 2 && open(...obbPoint(o, ca, cb), ha)) {
      const [x, z] = obbPoint(o, ca, cb), h = lab ? 4.5 : 3.4;
      placed.push([x, z, ha]);
      m.paint(lab ? plain(0x9a9ea0, S.louver) : st.wall.s === S.panel ? plain(0x8d9194, S.panel) : st.wall).box(x, y, z, ha * 2, h, hb * 2, o.ux, o.uz, 3);
      m.paint(st.deck).box(x, y + h, z, ha * 2 + 0.2, 0.25, hb * 2 + 0.2, o.ux, o.uz, 0);
      roofwork.penthouse(c, x, y, z, ha, h, hb, st.wall, lab);
      if (lab || st.feat.has('stacks')) for (let i = -1; i <= 1; i++) { const [sx, sz] = obbPoint(o, ca + i * ha * 0.55, cb); if (!roofwork.exhaust(c, sx, y + h + 0.25, sz, 0.5, 3.25)) m.paint(STEEL).cyl(sx, y + h, sz, 0.55, 0.45, 3.5, lod ? 6 : 10); }
    }
  }
  if (st.feat.has('stacks') && !placed.length) for (let i = 0; i < 3; i++) { const p = spot(0.8); if (p && !roofwork.exhaust(c, p[0], y, p[1], 0.5, 4)) m.paint(STEEL).cyl(p[0], y, p[1], 0.5, 0.45, 4, lod ? 6 : 10); }
  if (st.feat.has('solar') || (generic && st.arch === 'modern' && rng() < 0.3)) {
    const ws = wings(q.poly, o, 1)?.[0];
    if (!ws) roofElements(c, q, d, rng, open, [{ kind: 'panel', count: 2 }]);
    if (ws && lod < 2) for (let b = ws.b0 + 3; b < ws.b1 - 4; b += 3.2) for (let a = ws.a0 + 3; a < ws.a1 - 8; a += 6.5) {
      const [x, z] = obbPoint(o, a + 3, b);
      if (!open(x, z, 3.5) || placed.some(([px, pz, pr]) => Math.hypot(px - x, pz - z) < pr + 3.5)) continue;
      const P = (i: number, j: number, h: number): P3 => { const [u, v] = obbPoint(o, a + i, b + j); return [u, y + h, v]; };
      m.paint(SOLAR).faceTo([P(0, 0, 0.9), P(6, 0, 0.9), P(6, 1.8, 0.3), P(0, 1.8, 0.3)], 0, 1, 0);
      roofwork.rack(c, [P(0, 0, 0.9), P(6, 0, 0.9), P(6, 1.8, 0.3), P(0, 1.8, 0.3)], y);
    }
  }
  const few = !keeps(c), count = hvac ? (lod === 2 ? roofwork.farCount(c, Math.floor(q.area / 500)) : Math.min(few ? 3 : 10, Math.floor(q.area / (few ? 500 : 180)) + (few ? 0 : 1))) : 0;
  for (let i = 0; i < count; i++) {
    const sx = 1.6 + rng() * 2.6, sz = 1.2 + rng() * 1.4, h = 1 + rng() * 1.1, p = spot(sx / 2);
    if (!p) break;
    unit(c, p[0], y, p[1], sx, h, sz, o.ux, o.uz, rng() < 0.4);
  }
  if (st.feat.has('skylight') || (generic && hvac && q.area > 1500 && rng() < 0.3)) { const p = spot(4) ?? (st.feat.has('skylight') ? interiorPoint(q.poly).p : null); if (p && lod < 2) skylight(c, p[0], y, p[1], Math.min(3, o.hw * 0.6), o.ux, o.uz); }
  if (lod === 0 && c.fine && hvac && roofwork.gearing(c)) for (let i = 0; i < Math.min(8, q.area / 150); i++) { const p = spot(0.4); if (p) roofwork.vent(c, p[0], y, p[1], 0.8 + rng() * 0.6); }
}

type Free = (x: number, z: number, r: number) => boolean;
const isTrad = (st: Style) => st.arch === 'georgian' || st.arch === 'classical' || st.arch === 'gothic';

function cupola(c: Ctx, x: number, y: number, z: number, k: number, ux: number, uz: number) {
  const m = c.m;
  m.paint(WHITE).box(x, y - 2, z, k * 2, 3, k * 2, ux, uz);
  m.cyl(x, y + 1, z, k * 0.85, k * 0.85, k * 1.6, 8, false);
  m.paint(plain(0x2c2c2c, S.louver)).cyl(x, y + 1.4, z, k * 0.87, k * 0.87, k * 1.6 - 0.8, 8, false);
  m.paint(WHITE).cyl(x, y + 1 + k * 1.6, z, k, k, 0.3, 8);
  m.paint(plain(0x6f9a88, S.copper)).cyl(x, y + 1.3 + k * 1.6, z, k * 0.9, k * 0.5, k * 0.6, 8, false);
  m.cyl(x, y + 1.3 + k * 2.2, z, k * 0.5, 0, k * 0.8, 8, false);
}

function chimney(c: Ctx, d: Detail, x: number, z: number, w: number) {
  [x, z] = roomForChimney(c, d, x, z, w);
  if (roofwork.chimney(c, x, z, w)) return;
  const R = d.roof, y = R.heightAt(x, z), t = Math.max(y + 1.2, R.top + 0.6);
  c.m.paint(isBrick(d.style.wall.s) ? d.style.wall : plain(0x7a4436, S.brick)).box(x, y - 1.5, z, w, t - y + 1.5, 0.8, R.box.ux, R.box.uz);
  if (c.lod === 0) c.m.paint(CONCRETE).box(x, t, z, w + 0.15, 0.15, 0.95, R.box.ux, R.box.uz, 0);
}

function unit(c: Ctx, x: number, y: number, z: number, sx: number, h: number, sz: number, ux: number, uz: number, duct: boolean) {
  onSlope(c, x, y, z, sx, sz, (u, v, w) => cabinet(c, u, v, w, sx, h, sz, ux, uz, duct));
}

function cabinet(c: Ctx, x: number, y: number, z: number, sx: number, h: number, sz: number, ux: number, uz: number, duct: boolean) {
  if (roofwork.unit(c, x, y, z, sx, h, sz, ux, uz, duct)) return;
  const m = c.m;
  m.paint(HVAC).box(x, y, z, sx, h, sz, ux, uz);
  if (c.lod) return;
  m.paint(plain(0x77797a, S.louver)).box(x, y + 0.2, z, sx + 0.04, h * 0.55, sz * 0.7, ux, uz, 3);
  m.paint(DARK).cyl(x + ux * sx * 0.2, y + h, z + uz * sx * 0.2, Math.min(0.5, sz * 0.35), Math.min(0.5, sz * 0.35), 0.12, 8);
  if (duct) m.paint(STEEL).box(x - ux * (sx / 2 + 1.2), y + 0.2, z - uz * (sx / 2 + 1.2), 2.4, 0.6, 0.7, ux, uz);
}

function skylight(c: Ctx, x: number, y: number, z: number, k: number, ux: number, uz: number) {
  if (roofwork.skylight(c, x, y, z, k, ux, uz)) return;
  c.m.paint(CONCRETE).box(x, y, z, k * 2, 0.5, k, ux, uz);
  c.m.paint(plain(0x5a7080, S.glass)).box(x, y + 0.5, z, k * 2 - 0.2, 0.3, k - 0.2, ux, uz);
}

function dormer(c: Ctx, d: Detail, e: Edge, s: number, inset: number, strict: boolean, any = false) {
  const R = d.roof, [x, , z] = at(e, s, 0, -inset), [x2, , z2] = at(e, s, 0, -Math.min(inset + 3, inset + R.box.hw)), y = R.heightAt(x, z), yb = R.heightAt(x2, z2);
  if (!any && (yb - y < (strict ? 1.2 : 0.35) || (strict && y + 2 > R.top + 0.2) || !roomForDormer(c, d, e, s, inset, y, 1.5))) return false;
  return raiseDormer(c, d, e, s, inset, strict, any);
}

function raiseDormer(c: Ctx, d: Detail, e: Edge, s: number, inset: number, strict: boolean, any = false) {
  const R = d.roof, st = d.style, deep = 3;
  const [x, , z] = at(e, s, 0, -inset), [x2, , z2] = at(e, s, 0, -Math.min(inset + deep, inset + R.box.hw));
  const y = R.heightAt(x, z), yb = R.heightAt(x2, z2);
  if (!any && (yb - y < (strict ? 1.2 : 0.35) || (strict && y + 2 > R.top + 0.2))) return false;
  const de: Edge = { ...e, a: [e.a[0] - e.nx * inset, e.a[1] - e.nz * inset] }, back = Math.max(1.2, Math.min(3.5, R.box.hw - inset * 0.5));
  const fs = isTrad(st) ? WHITE : st.wall, h = strict ? 1.5 : Math.min(1.5, Math.max(1.1, yb - y));
  c.m.paint(fs).ebox(de, s - 0.8, s + 0.8, y - 0.5, y + h, -back, 0, 1);
  glazing(c, de, s - 0.5, s + 0.5, y + 0.25, y + h - 0.15, 0.03, st.exact ? st.win.frame : 0xe8e4da, st.win.room, 1, MODE.punched, undefined, loneLit(st.win.room));
  gableOut(c, { ...de, a: [de.a[0] - e.nx * back, de.a[1] - e.nz * back] }, s - 0.95, s + 0.95, y + h, back + 0.15, 0.6, st.roof, fs);
  roofwork.dormerRoof(c, { ...de, a: [de.a[0] - e.nx * back, de.a[1] - e.nz * back] }, s - 0.95, s + 0.95, y + h, back + 0.15, 0.6);
  return true;
}

function dormers(c: Ctx, q: Mass, d: Detail, free: Free, max: number, loose = Number.isFinite(max), any = false) {
  const R = d.roof, counted = Number.isFinite(max), inset = R.shape === 'mansard' || R.skirt ? 0.3 : loose ? Math.min(1, R.box.hw * 0.25) : 1.3;
  if (!any && R.top - R.eave < (loose ? 0.8 : 2.6)) return 0;
  const pitch = counted ? 3.2 : loose ? 4 : 5, ahead = Math.min(2, R.box.hw * 0.5);
  const ws = loose ? [...d.walls].sort((a, b) => +b.front - +a.front || b.e.len - a.e.len) : d.walls;
  let made = 0;
  const ok = (e: Edge, s: number) => { if (any) return true; if (d.walls.some((w) => w.e === e && w.fit?.crests.some((g) => s > g.s0 - 1 && s < g.s1 + 1))) return false; const [x, , z] = at(e, s, 0, -inset), [x2, , z2] = at(e, s, 0, -inset - (loose ? ahead : 2)); return free(x, z, 0.25) && inPolygon(q.poly, x2, z2) && R.heightAt(x2, z2) - R.heightAt(x, z) > (loose ? 0.3 : 0.8); };
  for (const w of ws) {
    const e = w.e;
    if (w.ring || e.len < (any ? 2.5 : loose ? 4 : 6.5) || made >= max) continue;
    const cnt = Math.min(max - made, counted ? Math.max(1, Math.floor((e.len - 3) / pitch)) : Math.max(loose ? 1 : 0, Math.floor((e.len - 3) / pitch)));
    const gap = counted ? Math.max(pitch, Math.min(6, (e.len - 2) / cnt)) : pitch;
    for (let i = 0; i < cnt; i++) { const s = e.len / 2 + (i - (cnt - 1) / 2) * gap; if (ok(e, s) && dormer(c, d, e, s, inset, !loose, any)) made++; }
  }
  return made;
}

function spreadDormers(c: Ctx, q: Mass, d: Detail, free: Free, max: number) {
  const R = d.roof, inset = R.shape === 'mansard' || R.skirt ? 0.3 : Math.min(1, R.box.hw * 0.25), ahead = Math.min(2, R.box.hw * 0.5);
  if (R.top - R.eave < 0.8) return 0;
  const others = c.model.masses.map((p, i) => ({ p, o: c.model.detail![i] })).filter(({ p, o }) => p !== q && o.style.arch !== 'canopy' && p.y0 < R.top && Math.max(p.y1, o.roof.top) > q.y1 + 0.8);
  const blocked = (x: number, z: number, pad: number) => others.some(({ p, o }) => x > p.box.minX - pad && x < p.box.maxX + pad && z > p.box.minZ - pad && z < p.box.maxZ + pad
    && (inPolygon(p.poly, x, z) || distToRing(p.poly[0], x, z) < pad) && Math.max(p.y1, o.roof.heightAt(x, z)) > q.y1 + 0.8);
  const ok = (w: Wall, s: number) => {
    const e = w.e, [x, z] = pt2(e, s, -inset), [x2, z2] = pt2(e, s, -inset - ahead);
    if (!free(x, z, 0.25) || !inPolygon(q.poly, x2, z2)) return false;
    const y = R.heightAt(x, z);
    if (R.heightAt(...pt2(e, s, -Math.min(inset + 3, inset + R.box.hw))) - y < 0.35 || R.heightAt(x2, z2) - y < 0.25) return false;
    if (Math.abs(R.heightAt(...pt2(e, s - 0.8, -inset)) - R.heightAt(...pt2(e, s + 0.8, -inset))) > 0.3) return false;
    if (w.fit?.crests.some((g) => s > g.s0 - 1 && s < g.s1 + 1)) return false;
    for (const o of c.model.doors!) if (o.wall === w && o.kind === 'portico' && o.cols?.pediment && s > o.cols.at[0] - 1.2 && s < o.cols.at[o.cols.at.length - 1] + 1.2) return false;
    if (!others.length) return true;
    for (const t of [-0.9, 0, 0.9]) for (const k of [0.5, -inset, -inset - ahead]) if (blocked(...pt2(e, s + t, k), 0.4)) return false;
    return true;
  };
  const slopes: { w: Wall; spans: [number, number][]; L: number; cap: number; n: number }[] = [];
  for (const w of d.walls) {
    if (w.ring || w.e.len < 4) continue;
    const spans: [number, number][] = [];
    for (let s = 1.5; s <= w.e.len - 1.5; s += 0.5) if (ok(w, s)) { const l = spans[spans.length - 1]; if (l && s - l[1] < 0.6) l[1] = s; else spans.push([s, s]); }
    if (spans.length) slopes.push({ w, spans, L: spans.reduce((t, [a, b]) => t + b - a + 2.2, 0), cap: spans.reduce((t, [a, b]) => t + Math.floor((b - a) / 2.2) + 1, 0), n: 0 });
  }
  if (!slopes.length) return 0;
  const sides: { nx: number; nz: number; list: typeof slopes; L: number }[] = [];
  for (const k of [...slopes].sort((a, b) => b.L - a.L)) {
    const sd = sides.find((o) => o.nx * k.w.e.nx + o.nz * k.w.e.nz > 0.9);
    if (sd) { sd.list.push(k); sd.L += k.L; } else sides.push({ nx: k.w.e.nx, nz: k.w.e.nz, list: [k], L: k.L });
  }
  const rank = (o: (typeof sides)[number]) => o.nx * c.model.front![0] + o.nz * c.model.front![1];
  sides.sort((a, b) => (Math.abs(a.L - b.L) > Math.max(a.L, b.L) * 0.35 ? b.L - a.L : rank(b) - rank(a)));
  const first = sides[0], back = sides.find((o) => o.nx * first.nx + o.nz * first.nz < -0.9);
  const pair = back && !(d.style.arch === 'house' && max <= 3) ? [first, back] : [first];
  const rest = sides.filter((o) => !pair.includes(o));
  const capOf = (o: (typeof sides)[number]) => o.list.reduce((t, k) => t + k.cap - k.n, 0);
  const deal = (to: typeof sides, left: number) => {
    const tot = to.reduce((t, o) => t + o.L, 0);
    const give = Math.min(left, to.reduce((t, o) => t + capOf(o), 0));
    const share = to.map((o) => Math.min(capOf(o), Math.floor((give * o.L) / tot)));
    let spare = give - share.reduce((a, b) => a + b, 0);
    while (spare > 0) for (let i = 0; i < to.length && spare > 0; i++) if (share[i] < capOf(to[i])) { share[i]++; spare--; }
    to.forEach((o, i) => { for (let j = 0; j < share[i]; j++) { const k = o.list.filter((k) => k.n < k.cap).sort((a, b) => (a.n + 0.5) / a.L - (b.n + 0.5) / b.L)[0]; k.n++; } });
    return left - give;
  };
  const left = deal(pair, max);
  if (left > 0 && rest.length) deal(rest, left);
  let made = 0;
  for (const k of slopes) {
    if (!k.n) continue;
    const cap = k.spans.map(([a, b]) => Math.floor((b - a) / 2.2) + 1), cnt = k.spans.map(() => 0);
    for (let i = 0; i < k.n; i++) { let j = -1; k.spans.forEach(([a, b], t) => { if (cnt[t] < cap[t] && (j < 0 || (b - a + 2.2) / (cnt[t] + 0.5) > (k.spans[j][1] - k.spans[j][0] + 2.2) / (cnt[j] + 0.5))) j = t; }); cnt[j]++; }
    k.spans.forEach(([a, b], t) => {
      const n = cnt[t];
      if (!n) return;
      const mid = (a + b) / 2, pitch = n > 1 ? Math.min((b - a) / (n - 1), Math.max(6, (b - a + 2.2) / n)) : 0;
      for (let i = 0; i < n; i++) { const s = mid + (i - (n - 1) / 2) * pitch; if (dormer(c, d, k.w.e, s, inset, false)) made++; }
    });
  }
  return made;
}

function slopeSolar(c: Ctx, q: Mass, d: Detail, max: number, sky = false, where?: XZ) {
  const R = d.roof, half = sky ? 0.5 : 1.6, len = sky ? 0.7 : 1.4;
  const spare = () => (!sky && fitSolar(c.model, q, d, max, where, (quad) => { c.m.paint(SOLAR).faceTo(quad, 0, 1, 0); roofwork.rack(c, quad, 0, true); }) ? 1 : 0);
  const lay = (e: Edge, s: number, o: number) => {
    const P = (u: number, v: number): P3 => { const p = at(e, s + u, 0, -(o + v)); p[1] = R.heightAt(p[0], p[2]) + 0.1; return p; };
    const quad = [P(-half, -len), P(half, -len), P(half, len), P(-half, len)];
    if (!quad.every((p) => inPolygon(q.poly, p[0], p[2])) || quad[2][1] - quad[1][1] < 0.2 || Math.abs(quad[0][1] - quad[1][1]) > 0.15 || Math.abs(quad[2][1] - quad[3][1]) > 0.15) return false;
    c.m.paint(sky ? plain(0x5a7080, S.glass) : SOLAR).faceTo(quad, 0, 1, 0);
    roofwork.rack(c, quad, 0, true);
    return true;
  };
  if (where) {
    const w = d.walls.filter((w) => !w.ring).map((w) => ({ e: w.e, s: (where[0] - w.e.a[0]) * w.e.tx + (where[1] - w.e.a[1]) * w.e.tz, o: -((where[0] - w.e.a[0]) * w.e.nx + (where[1] - w.e.a[1]) * w.e.nz) })).filter((k) => k.s > 0 && k.s < k.e.len).sort((a, b) => a.o - b.o)[0];
    return w && lay(w.e, w.s, Math.max(w.o, len + 0.5)) ? 1 : spare();
  }
  let left = max;
  for (const w of d.walls.filter((w) => !w.ring && w.e.len > 5).sort((a, b) => b.e.nz + b.e.len / 20 - (a.e.nz + a.e.len / 20))) {
    const step = half * 2 + 0.3, n = Math.min(left, Math.floor((w.e.len - 3) / step));
    for (let i = 0; i < n; i++) if (lay(w.e, w.e.len / 2 + (i - (n - 1) / 2) * step, Math.max(len + 0.6, R.box.hw * 0.45))) left--;
    if (left <= 0) break;
  }
  return max - left || spare();
}

type Item = NonNullable<Detail['elements']>[number];
const ITEM: Record<string, string> = { dormers: 'dormer', stacks: 'stack' };
const fallbackItems = (d: Detail, keys: string[]): Item[] => keys.filter((k) => d.style.feat.has(k)).map((k) => ({ kind: k === 'solar' ? 'panel' : ITEM[k] ?? k, count: k === 'solar' ? 3 : k === 'dormers' && d.roof.shape === 'flat' ? 0 : 1 }));

function roofElements(c: Ctx, q: Mass, d: Detail, rng: () => number, free: Free, extra?: Item[]) {
  const { m, lod } = c, st = d.style, R = d.roof, o = R.box, pitched = R.shape !== 'flat', decked = R.skirt === 'all', flat = !pitched || decked, deckY = decked ? R.flatY : q.y1;
  if (decked) { const any = free; free = (x, z, r) => any(x, z, r) && R.flat.some((p) => inPolygon(p, x, z) && p.every((ring) => distToRing(ring, x, z) > Math.min(r, 1))); }
  const list0 = extra ?? d.elements!;
  const placed: [number, number, number][] = [], truth = extra ? undefined : trueItems(c, q, d, free);
  truth?.first(placed);
  const gapIn = () => {
    let best: { p: XZ; r: number } | undefined;
    const step = Math.max(0.75, Math.min(3, (o.hl * 2) / 30));
    for (let a = -o.hl + step / 2; a < o.hl; a += step) for (let b = -o.hw + step / 2; b < o.hw; b += step) {
      const p = obbPoint(o, a, b);
      let r = best ? best.r + 0.5 : 1;
      const ok = (r: number) => free(p[0], p[1], r) && placed.every(([px, pz, pr]) => Math.hypot(px - p[0], pz - p[1]) > pr + r);
      if (!ok(r)) continue;
      while (r < 6 && ok(r + 0.5)) r += 0.5;
      best = { p, r };
    }
    return best;
  };
  const spot = (r: number, fixed?: XZ): XZ | null => {
    if (fixed) { placed.push([fixed[0], fixed[1], r]); return fixed; }
    for (let t = 0; t < 24; t++) {
      const k = t < 16 ? 0.75 : 0.9, rr = t < 16 ? r : r * 0.5;
      const [x, z] = t === 23 ? interiorPoint(q.poly).p : obbPoint(o, (rng() * 2 - 1) * o.hl * k, (rng() * 2 - 1) * o.hw * k);
      if (free(x, z, rr) && placed.every(([px, pz, pr]) => Math.hypot(px - x, pz - z) > pr + rr + 0.4)) { placed.push([x, z, rr]); return [x, z]; }
    }
    return null;
  };
  let shared = false;
  const rank = (el: Item) => (/^(penthouse|deck|clerestory)$/i.test(el.kind) ? 0 : 1);
  for (const el of list0.length > 1 ? [...list0].sort((p, q) => rank(p) - rank(q)) : list0) {
    if (truth?.takes(el)) continue;
    const kind = el.kind.toLowerCase(), fixed = Array.isArray(el.at) && inPolygon(q.poly, el.at[0], el.at[1]) ? el.at : undefined;
    const n = Number.isFinite(el.count) ? Math.min(40, Math.round(el.count!)) : kind === 'hvac' && !fixed ? Math.max(1, Math.min(8, Math.round(q.area / 250))) : kind === 'solar' ? (flat ? 12 : 4) : kind === 'dormer' && !fixed ? Infinity : 1;
    if (n <= 0) continue;
    if (kind === 'dormer') {
      if (!pitched || lod > 1 || Array.isArray(c.model.b.dormers)) continue;
      if (fixed) {
        const w = d.walls.filter((w) => !w.ring).map((w) => ({ e: w.e, s: (fixed[0] - w.e.a[0]) * w.e.tx + (fixed[1] - w.e.a[1]) * w.e.tz, o: -((fixed[0] - w.e.a[0]) * w.e.nx + (fixed[1] - w.e.a[1]) * w.e.nz) })).filter((k) => k.s > 0 && k.s < k.e.len).sort((a, b) => a.o - b.o)[0];
        if (w && !dormer(c, d, w.e, w.s, Math.max(0.3, Math.min(w.o, R.box.hw * 0.5)), false)) {
          const near = d.walls.filter((w) => !w.ring).map((w) => ({ e: w.e, s: (fixed[0] - w.e.a[0]) * w.e.tx + (fixed[1] - w.e.a[1]) * w.e.tz, o: -((fixed[0] - w.e.a[0]) * w.e.nx + (fixed[1] - w.e.a[1]) * w.e.nz) })).filter((k) => k.s > 0 && k.s < k.e.len && k.o >= 0).sort((a, b) => a.o - b.o);
          const inset = Math.min(1, R.box.hw * 0.25);
          near.some((k) => {
            for (let t = 0; t < k.e.len; t += 0.5) for (const s of [k.s + t, k.s - t]) {
              if (s < 1 || s > k.e.len - 1 || !dormer(c, d, k.e, s, inset, false)) continue;
              for (let j = 1, made = 1; made < Math.min(n, 12) && j < 12; j++) for (const u of [s + j * 3.2, s - j * 3.2]) if (made < n && u > 1 && u < k.e.len - 1 && dormer(c, d, k.e, u, inset, false)) made++;
              return true;
            }
            return false;
          });
        }
      } else if (shared) continue;
      else {
        shared = true;
        const total = (extra ?? d.elements!).reduce((t, o) => t + (o.kind.toLowerCase() === 'dormer' && Number.isFinite(o.count) && o.count! > 0 && !(Array.isArray(o.at) && inPolygon(q.poly, o.at[0], o.at[1])) ? Math.round(o.count!) : 0), 0), all = Math.min(60, total || n);
        if (Number.isFinite(all) && total > 0 ? !spreadDormers(c, q, d, free, all) && !dormers(c, q, d, free, n, true) : !dormers(c, q, d, free, n, true)) dormers(c, q, d, free, 1, true, true);
      }
      continue;
    }
    if (!flat && !extra && (kind === 'solar' || kind === 'skylight')) { if (lod > 1 || slopeSolar(c, q, d, n, kind === 'skylight', fixed)) continue; }
    if (!flat && kind === 'solar' && spareOnSlope(c, Math.min(n, 3), fixed, (lay) => { m.paint(SOLAR).faceTo(lay, 0, 1, 0); roofwork.rack(c, lay, 0, true); })) continue;
    if (!flat && kind === 'solar') { roofElements(c, q, d, rng, free, [{ kind: 'panel', count: Math.min(n, 3), at: fixed }]); continue; }
    if (kind === 'solar') {
      if (lod > 1) continue;
      let left = n;
      const ws = fixed ? [] : wings(decked ? R.flat[0] ?? q.poly : q.poly, o, 1) ?? [];
      const panel = (a: number, b: number) => {
        const P = (i: number, j: number, h: number): P3 => { const [u, v] = obbPoint(o, a + i, b + j); return [u, deckY + h, v]; };
        m.paint(SOLAR).faceTo([P(-2, -0.9, 0.9), P(2, -0.9, 0.9), P(2, 0.9, 0.3), P(-2, 0.9, 0.3)], 0, 1, 0); roofwork.rack(c, [P(-2, -0.9, 0.9), P(2, -0.9, 0.9), P(2, 0.9, 0.3), P(-2, 0.9, 0.3)], deckY); left--;
      };
      if (fixed) panel(...obbLocal(o, fixed));
      for (const w of ws) for (let b = w.b0 + 2.5; b < w.b1 - 2 && left > 0; b += 3) for (let a = w.a0 + 3.5; a < w.a1 - 3 && left > 0; a += 4.4) {
        const [x, z] = obbPoint(o, a, b);
        if (free(x, z, 2.2) && placed.every(([px, pz, pr]) => Math.hypot(px - x, pz - z) > pr + 2.2)) { panel(a, b); placed.push([x, z, 1.2]); }
      }
      if (left === n) for (let b = -o.hw + 1.5; b < o.hw - 1 && left > 0; b += 3) for (let a = -o.hl + 2.5; a < o.hl - 2 && left > 0; a += 4.4) {
        const [x, z] = obbPoint(o, a, b);
        if (free(x, z, 2.2) && placed.every(([px, pz, pr]) => Math.hypot(px - x, pz - z) > pr + 2.2)) { panel(a, b); placed.push([x, z, 1.2]); }
      }
      continue;
    }
    for (let i = 0; i < n; i++) {
      const big = kind === 'penthouse' || kind === 'deck' || kind === 'clerestory', ip = big ? interiorPoint(q.poly) : undefined;
      let k = ip ? Math.max(1, Math.min(kind === 'clerestory' ? 8 : 6, ip.r * 0.55)) : 0;
      let p = (big && !fixed && i === 0 && !placed.length && free(ip!.p[0], ip!.p[1], 1) ? spot(k, ip!.p) : spot(big ? k : kind === 'hvac' ? 1.6 : 1.2, i === 0 ? fixed ?? (extra && !placed.length ? interiorPoint(q.poly).p : undefined) : undefined)) ?? (extra && i === 0 ? interiorPoint(q.poly).p : null);
      const sx = 1.8 + rng() * 1.8, sz = 1.3 + rng(), hh = 1.1 + rng() * 0.8;
      if (!p && i === 0 && kind !== 'hvac') {
        const g = gapIn();
        if (g) { if (big) k = Math.min(k, Math.max(1, g.r * 0.8)); p = spot(big ? k : 1.2, g.p); }
      }
      if (!p) break;
      const [x, z] = p, y = R.heightAt(x, z), { ux, uz } = o;
      if (lod > 1 && !big && !roofwork.keepsFar(c, kind, i)) continue;
      switch (kind) {
        case 'chimney': chimney(c, d, x, z, isTrad(st) ? 1.6 : 0.8); break;
        case 'cupola': cupola(c, x, flat ? y + 1.5 : y, z, Math.min(2.2, Math.max(0.7, o.hw * 0.3), 1 + q.area / 1500), ux, uz); break;
        case 'hvac': unit(c, x, y, z, sx, hh, sz, ux, uz, false); break;
        case 'skylight': skylight(c, x, y - (flat ? 0 : 0.2), z, Math.min(flat ? 2.5 : 1, o.hw * 0.5), ux, uz); break;
        case 'penthouse': m.paint(st.wall).box(x, y - (flat ? 0 : 2), z, k * 2, flat ? 3.6 : 5.6, k * 1.4, ux, uz, 3); m.paint(st.deck).box(x, y + 3.6, z, k * 2 + 0.2, 0.25, k * 1.4 + 0.2, ux, uz, 0); if (flat) roofwork.penthouse(c, x, y, z, k, 3.6, k * 0.7, st.wall, false); break;
        case 'clerestory': m.paint(plain(0x4a5e6a, S.glass)).box(x, y - (flat ? 0 : 1.5), z, k * 2, flat ? 1.4 : 2.7, Math.min(4, k), ux, uz, 3); m.paint(st.roof).box(x, y + (flat ? 1.4 : 1.2), z, k * 2 + 0.6, 0.25, Math.min(4, k) + 0.6, ux, uz, 0); break;
        case 'deck': {
          const top = flat ? y + 0.15 : y + 0.4, hx = k, hz = k * 0.8;
          m.paint(plain(0x8a6f55, S.wood)).box(x, y - (flat ? 0 : 2), z, hx * 2, top - y + (flat ? 0 : 2), hz * 2, ux, uz);
          if (lod < 2 && !roofwork.railing(c, x, top, z, hx, hz, ux, uz)) { m.paint(DARK); for (const s of [-1, 1]) { m.box(x - uz * hz * s, top, z + ux * hz * s, hx * 2, 1, 0.05, ux, uz, 3); m.box(x + ux * hx * s, top, z + uz * hx * s, 0.05, 1, hz * 2, ux, uz, 3); } }
          break;
        }
        case 'stack': if (!roofwork.exhaust(c, x, y, z, 0.45, 3.5)) m.paint(STEEL).cyl(x, y - 1, z, 0.45, 0.4, 4.5, lod ? 6 : 10); break;
        case 'panel': m.paint(SOLAR).box(x, y + 0.2, z, 3, 0.15, 1.8, ux, uz, 0); break;
        case 'antenna': if (!roofwork.mast(c, x, y, z)) { m.paint(STEEL).box(x, y - 0.5, z, 0.15, 6.5, 0.15, ux, uz, 3); if (!lod) m.box(x, y + 5, z, 1.2, 0.06, 0.06, ux, uz); } break;
      }
    }
  }
  truth?.draw(placed);
}
const len3 = ([a, b]: [P3, P3]) => Math.hypot(a[0] - b[0], a[2] - b[2]);

function canopy(c: Ctx, q: Mass, d: Detail) {
  const st = d.style, y = q.y1;
  const porch = q.kind === 'porch', under = porch ? st.trim : plain(0xbdbbb5);
  const held = (c.model.columns ?? []).filter((k) => k.under && c.model.masses[k.mass] === q);
  if (porch) {
    const deckY = deckOf(q);
    collide(c, (b) => { b.paint(CONCRETE).prism(q.poly[0], footOf(q), deckY, true); });
    for (const e of held.length ? [] : edgesOf(simplifyRing(q.poly[0], 0.5))) {
      if (c.model.masses.some((o) => o !== q && inPolygon(o.poly, e.a[0] + e.tx * e.len / 2 + e.nx * 0.5, e.a[1] + e.tz * e.len / 2 + e.nz * 0.5))) continue;
      const n = Math.max(1, Math.round(e.len / 3));
      for (let i = 0; i < n; i++) { const s = Math.max(0.2, (e.len * i) / n); if (c.model.inWay?.(e.a[0] + e.tx * s - e.nx * 0.2, e.a[1] + e.tz * s - e.nz * 0.2)) continue; column(c, e, s, -0.2, deckY, y - 0.15, 0.12, st.trim, false); }
    }
  }
  collide(c, (b) => {
    b.paint(under).cap(q.poly, d.roof.faces.length ? y - 0.15 : y - 0.4, true);
    b.prism(q.poly[0], d.roof.faces.length ? y - 0.15 : y - 0.4, y, false);
    emitRoof(b, d.roof, st.roof, under, st.trim, st.deck, 2);
  });
  if (d.roof.shape === 'skillion' && d.roof.eaves.length) emitRoof(c.m, { ...d.roof, faces: [], walls: [] }, st.roof, under, st.trim, st.deck, c.lod);
  if (!porch && !onPillars(c.model, q)) for (const [x, z] of offsetRing(simplifyRing(q.poly[0], 1), -0.6)) {
    if (c.model.inWay?.(x, z)) continue;
    if (held.some((k) => (x - k.wall.e.a[0]) * k.wall.e.nx + (z - k.wall.e.a[1]) * k.wall.e.nz > k.out - 1.5)) continue;
    const foot = postFoot(c.model, q, x, z, footOf(q));
    c.m.paint(DARK).box(x, foot, z, 0.25, y - foot, 0.25, 1, 0, 3);
    c.col?.box(x, foot, z, 0.25, y - foot, 0.25, 1, 0, 3);
  }
}
