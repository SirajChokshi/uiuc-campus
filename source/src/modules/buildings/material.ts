import { markRows, noteRows, sendRows } from '../../core/gpu-upload.ts';
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { paintedTrim } from './fixes/brick-albedo.ts';
import { BAND_GAP, BAND_MOST } from './fixes/store-bays.ts';
import { writeSashes } from './realism/fvl/depth-geo/homes.ts';
import { homeBars } from './realism/fvl/depth-geo/homes-shade.ts';
import { wallSampler } from './realism/walltex-shade.ts';
import { ROWS as UNIT_ROWS } from './realism/fvl/site-masonry/units.ts';
import { unitTones } from './realism/fvl/site-masonry/vary.ts';
import type { EnvService } from '../render/api.ts';
import { finishScale, shadeFinish } from './realism/fvl/save-tex/finish-shade.ts';
import { faceSlots, shadeClad } from './realism/fvl/save-tex/clad-shade.ts';
import { emblemFace, shadeEmblem, windowId } from './fixes/emblem-shade.ts';
import { RUN_ROWS, SpillTable } from './fixes/night-spill.ts';
import { spillLight } from './fixes/night-spill-shade.ts';
import { SURF } from './mesh.ts';
import { shadeJoinery } from './realism/fvl/porch-kit/shade.ts';
import { facadeShade } from './realism/fvl/bold-light/shade.ts';
import { shadeReveals } from './popin/match-reveals.ts';
import { shadeBacklit } from './storefronts/backlit.ts';
import { shadeFinish as shadeStoreFinish } from './storefronts/finish-shade.ts';
import { shadeAllDay, washLight } from './realism/mf-craft-lights2-shade.ts';
import { facadeGlazing, wallGlass } from './realism/glazing.ts';
import { lightDecks, traceDeck } from './landmarks/deck-shade.ts';
import { glowGalleries } from './lead-facades/gallery-glow.ts';
import { CAPPED, CHANNEL, LINES, MEMBER, PAINTED, PANE, SKIN } from './realism/facades.ts';
import { applyAo, bakedAo, casters, contact, deepen, frameLight, jambRoom, receive, revealLight, trimLight } from './realism/facades-shade.ts';
import { MODE, TRIM, type Win } from './style.ts';
import { deckGap, deckRow, deckShade } from './fixes/city-decks-shade.ts';
import { tableRows } from './realism/fvl/true-windows/layout.ts';
import { splitGlazing } from './realism/fvl/true-windows/shade.ts';
import { paintedWin } from './lead-facades/arch-heads.ts';
import { matchGrid } from './popin/match-grid.ts';
import type { Textures } from './textures.ts';
import { Shelf, lodOf } from './realism/pack.ts';
import { NOISE } from './texels.ts';
import { depthFrame, faceDepth, windowDepth } from './realism/mf-depth-shade.ts';
import { tableDepth } from './realism/mf-depth-shade-data.ts';
import { keepsLayout, shadeRoof } from './realism/roofwork-shade.ts';
import { shadeSignGlow } from './realism/mf-craft-signs-shade.ts';
import { shadeSlats } from './realism/mf-craft-windows-shade.ts';
import { glowCeiling } from './storefronts/canopy-shade.ts';
import { weatherVaryings, weatheringSkin } from './realism/weathering.ts';
import { masonryOn, relief } from './realism/brickwork-maps.ts';
import { masonry, modelledTrim, shelve } from './realism/brickwork-shader.ts';


export type N = any;
export const T: N = TSL;
const { Fn, If, float, int, vec2, vec3, vec4, ivec2, mix, max, min, abs, fract, floor, step, select, smoothstep, saturate, dot, normalize, cross, length, textureLoad } = T;

const uf = (v = 0): N => T.uniform(v).setGroup(T.renderGroup);
const u3 = (x = 0, y = 0, z = 0): N => T.uniform(new THREE.Vector3(x, y, z)).setGroup(T.renderGroup);
const lin = (c: number) => [16, 8, 0].map((s) => (((c >> s) & 255) / 255) ** 2.2);
const PER_ROW = 128, TEXELS = 8, SPARE = 4 + UNIT_ROWS;

export class StyleTable {
  readonly data: Float32Array;
  readonly tex: THREE.DataTexture;
  private n = 1;
  private cap: number;
  private lent: number;
  private end: number;
  private dirty = false;
  readonly shelf: Shelf;
  readonly spill?: SpillTable;
  constructor(cap: number, held = 0, spill = held > 0) {
    const rows = Math.ceil(cap / PER_ROW), W = PER_ROW * TEXELS;
    this.cap = rows * PER_ROW - held; this.lent = this.cap; this.end = rows * PER_ROW;
    const all = new Float32Array((rows + SPARE + (spill ? RUN_ROWS : 0)) * W * 4);
    this.data = all.subarray(0, rows * W * 4);
    this.tex = new THREE.DataTexture(all, W, all.length / (W * 4), THREE.RGBAFormat, THREE.FloatType);
    this.tex.needsUpdate = true;
    this.shelf = new Shelf(this.tex, rows, (from, to) => this.touch(from, to));
    if (spill) this.spill = new SpillTable(this.data, all, rows + SPARE - UNIT_ROWS, (from, to) => this.touch(from, to));
  }
  add(w: Win): number {
    if (w.mode === MODE.none || this.n >= this.cap) return 0;
    return this.set(this.n++, w);
  }
  lend(w: Win): number { return this.lent < this.end ? this.set(this.lent++, w) : 0; }
  set(i: number, w: Win) {
    w = paintedWin(w);
    this.data.set([
      w.floorH, w.w, w.h, w.sill,
      w.mode, tableDepth(w), w.cols, tableRows(w),
      ...lin(paintedTrim(w)), w.trimBits,
      ...lin(w.frame), w.frameW,
      w.seed, w.lit, w.room, w.band,
      ...lin(w.glass), w.group,
      ...lin(w.shutter), w.lift ?? 0,
      ...lin(w.accent), w.base ?? -1e4,
    ], i * TEXELS * 4);
    if (w.sashes) writeSashes(this.data, i * TEXELS * 4, w);
    const y = Math.floor(i / PER_ROW);
    this.touch(y, y + 1);
    return i;
  }
  rewrote(i: number) { const y = Math.floor(i / PER_ROW); markRows(this.tex, y, y + 1); }
  private touch(from: number, to: number) { noteRows(this.tex, from, to); this.dirty = true; }
  flush() { if (this.dirty) { sendRows(this.tex); this.dirty = false; } }
}

export interface BuildingMaterial { mat: THREE.MeshStandardNodeMaterial; update(): void; night: N }

export function makeMaterial(table: StyleTable, env: EnvService | undefined, detail: number, tex: Textures): BuildingMaterial {
  const U = env?.uniforms as N;
  const night: N = U?.night ?? uf(0);
  const sun: N = U?.sunDirection ?? u3(0.5, 0.7, 0.4);
  const amb: N = U?.ambientColor ?? u3(0.3, 0.3, 0.32);
  const key: N = U?.lightColor ?? u3(3, 3, 3);
  const glass = tex.noise[1] ? facadeGlazing(env).withNoise(tex.noise[1]) : facadeGlazing(env);
  const on = smoothstep(0.15, 0.6, night);
  const frame = detail >= 2 ? depthFrame(key, amb, night) : undefined;

  table.shelf.clear();
  const info0 = table.shelf.add(tex.info), wearV = weatherVaryings(table.shelf);
  const aF = T.attribute('aFace', 'vec4'), aC = T.attribute('aTint', 'vec4');
  const vF = T.varying(faceSlots(aF)).setInterpolation('flat'), vAo = bakedAo();
  const oCol = vec3(0).toVar('bCol'), oRough = float(0.8).toVar('bRough'), oMetal = float(0).toVar('bMetal');
  const oEmis = vec3(0).toVar('bEmis'), oNrm = vec3(0, 1, 0).toVar('bNrm'), oAo = float(1).toVar('bAo'), oLit = float(1).toVar('bLit');
  const units = unitTones(table.tex, tex, wearV);

  const rel = relief(), relRows = shelve(rel, table.shelf);
  const fill = detail >= 2 ? facadeShade({ sun, key, night, wear: wearV }) : undefined;
  const shade = Fn(() => {
    const uv = aF.xy.toVar(), P = T.positionWorld.toVar(), Ng = normalize(T.normalWorldGeometry).toVar();
    const bay = vF.x.toVar(), sid = windowId(vF.y);
    const tint = T.pow(aC.rgb, vec3(2.2)).toVar(), layer = int(T.varying(aC.a).setInterpolation('flat').mul(255).add(0.5)).toVar();
    const emblem = emblemFace(vF.y, tint);
    const info = info0.read(layer, 0).toVar(), L = info.xy, slice = int(info.z.add(0.5));
    const dux = T.dFdx(uv).toVar(), duy = T.dFdy(uv).toVar(); finishScale(vF.y, dux, duy);
    const px = max(length(dux), length(duy)).max(1e-4).toVar();

    const hz = length(Ng.xz);
    const Tg = select(hz.greaterThan(0.05), vec3(Ng.z, 0, Ng.x.negate()).div(max(hz, 0.05)), vec3(1, 0, 0)).toVar();
    const Bg = cross(Ng, Tg).toVar();

    const tuv = uv.mul(L).toVar(), g0 = dux.mul(L).toVar(), g1 = duy.mul(L).toVar(); units?.shuffle(tuv, layer, sid, Ng);
    const walls = wallSampler(tex, slice, g0, g1);
    const wear = wearV && weatheringSkin(wearV, { P, N: Ng, layer, uv: tuv, dx: dux, dy: duy, col: oCol, rough: oRough, metal: oMetal, fixed: keepsLayout(vF.y),
      albedo: walls.albedo, detail: walls.detail });
    const tx = wear?.tx ?? walls.albedo(tuv).toVar();
    const td = wear?.td ?? walls.detail(tuv).toVar();
    const wp = vec2(dot(P, Tg), dot(P, Bg)).mul(0.043).toVar();
    const nz = tex.noise[0](wp, lodOf(wp, NOISE)).toVar();
    const nm = td.rg.mul(2).sub(1).toVar();
    oCol.assign(mix(vec3(T.luminance(min(tint, vec3(0.78)))), min(tint, vec3(0.78)), 0.85).mul(tx.rgb.mul(tx.rgb).mul(2.5)).mul(wear ? nz.r.mul(0.08).add(0.94) : nz.r.mul(0.36).add(0.8)));
    oRough.assign(td.b); oMetal.assign(td.a); oEmis.assign(vec3(0)); oAo.assign(tx.a); oLit.assign(1);
    units?.({ tuv, at: wear?.at ?? tuv, L, dux, duy, layer, sid, N: Ng, P, T: Tg, B: Bg, col: oCol, tx });
    oNrm.assign(normalize(Ng.add(Tg.mul(nm.x)).add(Bg.mul(nm.y))));
    if (masonryOn()) masonry({ relief: rel, rows: relRows, albedo: walls.albedo, base: walls.base, sharp: walls.sharp, blend: wear?.blend, tex, sun, key, amb, uv, P, N: Ng, T: Tg, B: Bg, tuv: wear?.at ?? tuv, g0, g1, L: info.xy, slice, px, layer, sid, dux, duy, tx, nm, col: oCol, ao: oAo, nrm: oNrm, rough: oRough });
    const groundAt = float(select(bay.notEqual(0), bay, float(-1e4))).toVar();
    if (wear) shadeFinish({ tag: vF.y, uv, dux, duy, P, Ng, Tg, Bg, tint, nz, fit: wearV, col: oCol, rough: oRough, metal: oMetal, nrm: oNrm, ao: oAo });
    if (wear) shadeClad({ tag: vF.z, sid, bay, styles: table.tex, uv, dux, duy, P, Ng, Tg, Bg, tint, nz, sun, layer, tx, noise: tex.noise[0], col: oCol, rough: oRough, metal: oMetal, nrm: oNrm, ao: oAo });
    if (frame && wearV) faceDepth(wearV, { Ng, Tg, Bg, sun, px, baked: vAo }, { col: oCol, ao: oAo, nrm: oNrm, lit: oLit });
    if (detail >= 2) shadeReveals(bay, vF.y, sun, oLit);
    oEmis.assign(tint.mul(tx.g).mul(info.w.mul(on).mul(0.4)));
    If(layer.equal(SURF.lamp), () => { oEmis.assign(tint.mul(on.mul(4))); oCol.assign(tint.mul(0.6)); shadeSignGlow(vF.y, tint, on, oCol, oEmis); shadeBacklit(bay, tint, on, oCol, oEmis); shadeAllDay(vF.y, tint, on, oCol, oEmis); });
    fill?.wall(tint, layer);

    If(sid.greaterThan(0), () => {
      const row = sid.div(PER_ROW).toVar(), col0 = sid.sub(row.mul(PER_ROW)).mul(TEXELS).toVar();
      const S = (k: number): N => textureLoad(table.tex, ivec2(col0.add(k), row)).toVar();
      const s0 = S(0), s1 = S(1), s2 = S(2), s3 = S(3), s4 = S(4), s5 = S(5), s6 = S(6), s7 = S(7);
      groundAt.assign(s7.w);
      const splitBars = splitGlazing(s1);
      const fh = s0.x, ww = s0.y, wh = s0.z, sill = s0.w;
      const mode = int(s1.x.add(0.5)).toVar(), bits = int(s2.w.add(0.5)).toVar();
      const modelled = masonryOn() ? modelledTrim(sid, vF.y, bits) : undefined;
      const has = (b: number): N => bits.bitAnd(int(b)).notEqual(int(0));
      const member = has(MEMBER), solid = has(SKIN).or(member), setBack = has(PANE).and(member.not()), carved = solid.or(setBack), skinOnly = has(SKIN);
      const recess = float(select(setBack, 0, s1.y)).toVar();
      const is = (m: number): N => mode.equal(int(m));
      const curtain = is(MODE.curtain), deck = deckRow(s3).toVar(), park = is(MODE.parking).or(deck).toVar();
      const cont = float(select(is(MODE.ribbon).or(curtain).and(s6.w.greaterThan(-1.5)), 1, 0)).toVar();

      const cell = vec2(bay, fh).toVar(), id = floor(uv.div(cell)).toVar(), q = uv.sub(id.mul(cell)).toVar();
      const grp = max(s5.w, 1).toVar(), gx = q.x.sub(bay.sub(ww).mul(0.5)).toVar(), gw = ww.div(grp).toVar();
      const gi = floor(gx.div(gw)).clamp(0, grp.sub(1)).toVar();
      const gap = select(grp.greaterThan(1.5), max(deckGap(s3), 0.12), float(0)).toVar();
      const hw = gw.mul(0.5).sub(gap).toVar(), hh = wh.mul(0.5).toVar();
      const c = vec2(gx.sub(gi.add(0.5).mul(gw)), q.y.sub(sill).sub(hh)).toVar();
      const wide = hw.add(cont.mul(100)).toVar();

      const sdf = (p: N): N => {
        const ax = abs(p.x), side = ax.sub(wide), bot = p.y.negate().sub(hh);
        const box = max(side, abs(p.y).sub(hh));
        const rise = splitBars.rise(hw, wh), Ra = hw.mul(hw).add(rise.mul(rise)).div(rise.mul(2)), sp = hh.sub(rise);
        const arch = max(max(side, bot), select(p.y.greaterThan(sp), length(vec2(p.x, p.y.sub(hh.sub(Ra)))).sub(Ra), float(-100)));
        const R2 = hw.mul(1.7), sp2 = max(hh.sub(hw.mul(1.55)), float(0));
        const pt = max(max(side, bot), select(p.y.greaterThan(sp2), length(vec2(ax.add(R2.sub(hw)), p.y.sub(sp2))).sub(R2), float(-100)));
        return select(is(MODE.round), length(p.div(vec2(hw, hh))).sub(1).mul(min(hw, hh)), select(is(MODE.arched), arch, select(is(MODE.pointed), pt, box)));
      };
      const aa = px.mul(1.5).toVar();
      const cov = (d: N): N => saturate(float(0.5).sub(d.div(aa)));
      const rect = (p: N, x0: N, x1: N, y0: N, y1: N): N => cov(max(max(float(x0).sub(p.x), p.x.sub(x1)), max(float(y0).sub(p.y), p.y.sub(y1))));

      const gc = vec2(q.x.sub(bay.mul(0.5)), c.y).toVar(), ghw = ww.mul(0.5).add(cont.mul(100)).toVar();
      const trimC = min(s2.rgb, vec3(0.72)).mul(nz.g.mul(0.2).add(0.88)).mul(tx.g.mul(tx.g).mul(0.3).add(0.87)).toVar();
      const d0 = sdf(c).toVar();
      const near = smoothstep(0.25, 0.06, px).toVar();
      const paint = (m0: N, colr: N = trimC) => {
        const m = float(m0).toVar();
        oCol.assign(mix(oCol, colr, m)); oNrm.assign(mix(oNrm, Ng, m)); oRough.assign(mix(oRough, 0.85, m)); oMetal.mulAssign(m.oneMinus()); oAo.assign(mix(oAo, 1, m)); fill?.paint(colr, m);
      };
      modelled?.under(gc, d0, ghw, hh, dot(sun, Tg), oCol, oAo);
      const under = hh.negate();
      const flags = casters(TRIM), wallSun = vec3(dot(sun, Tg), dot(sun, Bg), dot(sun, Ng)).toVar();
      const around = { has, flags, c, gc, hw, ghw, hh, sun: wallSun, cov, sdf };
      const below = saturate(under.sub(c.y).div(1.4).oneMinus()).mul(step(c.y, under)).mul(step(abs(gc.x), ghw)).mul(select(member, 0, 1));
      if (!wear) oCol.mulAssign(float(1).sub(below.mul(nz.b).mul(0.35).mul(cont.oneMinus())));
      If(s4.w.greaterThan(0.01).and(carved.not()), () => {
        paint(cov(q.y.sub(s4.w)));
        oCol.mulAssign(float(1).sub(cov(abs(q.y.sub(fh).add(0.06)).sub(0.06)).mul(0.3).mul(near)));
      });
      const widen = float(select(has(CHANNEL).and(has(TRIM.surround)), jambRoom(bay.sub(ww).mul(0.5), gap).sub(gap), 0)).toVar();
      If(has(TRIM.spandrel), () => { paint(cov(abs(gc.x).sub(ghw).sub(widen)), s7.rgb.mul(nz.g.mul(0.2).add(0.85))); });
      If(has(TRIM.shutters).and(carved.not()), () => {
        const sw = min(min(ghw.mul(0.9), 0.5), bay.sub(ww).mul(0.5).sub(0.15));
        paint(rect(vec2(abs(gc.x), gc.y), ghw.add(0.11), ghw.add(0.11).add(sw), under, hh), s6.rgb.mul(mix(1, step(0.5, fract(gc.y.mul(12))).mul(0.3).add(0.8), near)));
      });
      If(has(TRIM.surround).and(carved.not()), () => { paint(cov(d0.sub(select(is(MODE.punched), 0.11, select(is(MODE.round), min(0.2, hw.mul(0.25)), 0.2))))); });
      If(member, () => { oLit.assign(revealLight(around, s1.y, s4.w)); });
      const deep = frame && windowDepth({ bits, mode, lift: s6.w, depth: s1.y, room: widen, modelled: carved, setBack, member, c, gc, hw, wide, ghw, hh, d0, bay, ww, wh, fh, sill, cont,
        sun: wallSun, frame: frame.u, px, aa, sdf, skip: emblem }, { col: oCol, ao: oAo, nrm: oNrm, lit: oLit });
      if (!deep) If(skinOnly, () => {
        const k = contact(has, TRIM, max(d0.sub(s4.w), 0), gc, ghw, hh).toVar(); oCol.mulAssign(mix(1, k, 0.6)); oAo.mulAssign(k);
        const side = bay.sub(ww).mul(0.5).toVar(), above = fh.sub(sill).sub(wh).toVar();
        const square = is(MODE.punched).or(is(MODE.store)).or(curtain);
        const jamb = float(select(square, select(has(CHANNEL), widen.add(gap), min(0.11, side)), select(is(MODE.round), min(0.2, hw.mul(0.25)), min(min(0.2, max(0.08, side)), max(0.06, above.sub(0.02)))))).toVar();
        oLit.assign(trimLight({ ...around, side, below: sill, above, square, jamb, room: widen }));
      });
      If(deep ? member : solid, () => { deepen(oLit, wallSun, key, amb, on, { col: oCol, ao: oAo }); });
      If(has(TRIM.lintel).and(carved.not()), () => {
        const lx = ghw.add(0.14), lh = min(0.26, fh.sub(sill).sub(wh).sub(0.04));
        if (!deep) oCol.mulAssign(float(1).sub(rect(gc, lx.negate(), lx, hh.sub(0.02), hh.add(0.1)).mul(0.4)));
        paint(rect(gc, lx.negate(), lx, hh.add(0.04), hh.add(lh)));
      });
      If(has(TRIM.keystone), () => {
        const ky = c.y.sub(hh), kw = ky.mul(0.25).add(0.11);
        paint(cov(max(abs(c.x).sub(kw), max(ky.negate().sub(0.12), ky.sub(min(0.34, fh.sub(sill).sub(wh).sub(0.04)))))), trimC.mul(1.1));
      });
      If(has(TRIM.sill).and(carved.not()), () => {
        const sx = ghw.add(0.1);
        if (!deep) oCol.mulAssign(float(1).sub(rect(gc, sx.negate(), sx, under.sub(0.24), under.sub(0.12)).mul(0.4)));
        paint(rect(gc, sx.negate(), sx, under.sub(0.13), under), trimC.mul(1.05));
      });
      If(is(MODE.store).and(has(PANE).not()), () => {
        paint(rect(gc, ghw.negate(), ghw, sill.negate(), under), s7.rgb);
        paint(rect(gc, ghw.negate(), ghw, hh.add(BAND_GAP), min(fh.sub(sill).sub(hh).sub(0.15), hh.add(BAND_GAP + BAND_MOST))), s7.rgb.mul(0.9));
      });
      If(curtain.and(has(PANE).not()), () => {
        If(s6.w.greaterThan(-0.5).and(has(TRIM.spandrel).not()), () => { oCol.assign(s5.rgb.mul(0.4)); oNrm.assign(Ng); oRough.assign(0.25); oMetal.assign(0.3); oAo.assign(1); });
        If(cont.greaterThan(0.5).and(has(CAPPED).not()), () => { paint(cov(hw.sub(abs(c.x)).sub(s3.w)).max(cov(abs(q.y).sub(s3.w))), s3.rgb); });
      });

      const V = normalize(P.sub(T.cameraPosition)).toVar();
      const vt = vec3(dot(V, Tg), dot(V, Bg), max(dot(V, Ng).negate(), 0.08)).toVar();
      const slope = vt.xy.div(vt.z).toVar();
      deep?.trim(); deep?.recess(recess, slope);
      const grid = matchGrid({ dx: dux, dy: duy, P, N: Ng, T: Tg, B: Bg, mode, bits, carved, q, bay, fh, ww, wh, sill, grp, gap, cont, lift: s6.w, recess, modelled: detail >= 2, matched: deep?.live });
      const open = float(select(setBack, 1, select(solid, 0, grid.open(cov(d0))))).toVar();
      const room = s4.z, seed = s4.x;
      const glz = wallGlass(glass, { P, V: normalize(P.sub(T.cameraPosition)), Ng, Tg, px, uv, bay, fh, ww, wh, sill, recess, hw, cont, room, seed,
        round: float(select(is(MODE.round), 1, 0)), curtain: float(select(curtain, 1, 0)), rail: float(select(has(TRIM.rail), 1, 0)),
        lit: s4.y, tint: s5.rgb, lift: s6.w, base: s7.w, cols: s1.z, rows: s1.w, opening: id.x.mul(8).add(gi) });
      const farK = grid.far(smoothstep(0.15, 0.45, px.div(min(gw, wh))).mul(select(carved, 0, 1))).toVar();
      const avg = grid.avg(ww.mul(wh).div(bay.mul(fh))).toVar();

      const dk = deckShade(deck, { s0, s1, s3, s5, uv, id, q, c, hw, cont, px, slope, recess, V, Ng, amb, key, on });
      const gCol = vec3(0).toVar(), gEmis = vec3(0).toVar(), gRough = float(0.1).toVar(), gMetal = float(0).toVar(), gN = vec3(Ng).toVar(), gAo = float(1).toVar();
      If(open.greaterThan(0.001).and(farK.lessThan(0.999)), () => {
        const g = c.add(slope.mul(recess)).toVar(), dg = sdf(g).toVar(), glassM = float(select(setBack, 1, grid.glass(cov(dg)))).toVar();
        const sideX = grid.side(step(abs(g.y).sub(hh), abs(g.x).sub(wide))).toVar();
        const rn = mix(Bg.mul(T.sign(slope.y).negate()), Tg.mul(T.sign(slope.x).negate()), sideX).toVar();
        If(is(MODE.round), () => { const rd = normalize(g.div(vec2(hw, hh)).add(1e-4)); rn.assign(Tg.mul(rd.x).add(Bg.mul(rd.y)).negate()); });
        const sunT = vec3(dot(sun, Tg), dot(sun, Bg), dot(sun, Ng)).toVar();
        const revC = min(mix(tint, s2.rgb, select(has(TRIM.surround), 0.8, 0.15)), vec3(0.75)).mul(select(is(MODE.round), mix(0.62, 0.32, smoothstep(hh.negate(), hh, g.y)), select(sideX.notEqual(1).and(slope.y.greaterThan(0)), 0.32, 0.62)));

        const fw = s3.w, cols = s1.z, rows = s1.w;
        const inner = vec2(g.x.add(hw).div(hw.mul(2)), g.y.add(hh).div(wh)).toVar();
        const lx = abs(fract(inner.x.mul(cols).add(0.5)).sub(0.5)).mul(hw.mul(2)).div(cols);
        const ly = abs(fract(inner.y.mul(rows).add(0.5)).sub(0.5)).mul(wh).div(rows);
        const bar = select(cont.greaterThan(0.5), fw, select(cols.mul(rows).greaterThan(6), fw.mul(0.35), fw.mul(0.6)));
        const fd = min(min(select(has(LINES), 10, dg.negate().sub(fw.mul(1.3))), lx.sub(bar.mul(0.6))), select(rows.greaterThan(1.5), ly.sub(bar.mul(0.6)), float(10))).toVar();
        splitBars(fd, g, hw, hh, fw, select(has(LINES), 10, dg.negate().sub(fw.mul(1.3))));
        If(has(TRIM.rail), () => { fd.assign(min(fd, abs(g.y).sub(fw.mul(0.7)))); });
        If(has(TRIM.transom), () => { fd.assign(min(fd, abs(g.y.sub(hh.sub(min(wh.mul(0.25), 0.6)))).sub(fw.mul(0.7)))); });
        homeBars(fd, s5.w, g, hw, fw, select(has(LINES), 10, dg.negate().sub(fw.mul(1.3))), min(select(rows.greaterThan(1.5), ly.sub(bar.mul(0.6)), float(10)), select(has(TRIM.rail), abs(g.y).sub(fw.mul(0.7)), float(10))));
        const frameM = float(select(park.or(has(CAPPED)).or(setBack.and(has(PAINTED).not())), float(0), cov(fd).mul(mix(0.4, 1, near)))).toVar();

        const sd = sunT;
        const sh = float(select(sd.z.greaterThan(0.02), cov(sdf(g.add(sd.xy.div(max(sd.z, 0.1)).mul(s1.y)))), float(1))).toVar();
        If(setBack, () => {
          const modelled = has(PAINTED).not().or(has(LINES));
          sh.assign(revealLight(around, s1.y, s4.w).mul(select(modelled.and(park.not()), frameLight({ ...around, cont }, s3.w.max(0.04).min(0.06), select(has(LINES), 1, s1.z), select(has(LINES), 1, s1.w)), 1)));
          oLit.assign(sh);
        });
        If(deck, () => {
          gCol.assign(mix(revC, dk.col, glassM)); gEmis.assign(dk.emis.mul(glassM)); gRough.assign(mix(0.85, dk.rough, glassM)); gMetal.assign(dk.metal.mul(glassM)); gN.assign(mix(rn, Ng, glassM)); gAo.assign(mix(0.6, dk.ao, glassM));
        }).ElseIf(park, () => {
          const lift = max(s6.w, 0), depth = float(30), rh = max(fh.sub(0.3), sill.add(wh).add(0.3)).add(lift), fl = lift.negate();
          const ry = q.y.add(slope.y.mul(recess)).toVar();
          const inter = traceDeck({ x: uv.x.add(slope.x.mul(recess)), y: max(ry.sub(fl), 0), slope, roof: rh.sub(fl), bay, px, amb, key, on }).toVar();
          gCol.assign(mix(revC, vec3(0.02), glassM));
          gEmis.assign(inter.mul(glassM));
          gRough.assign(mix(0.85, 0.9, glassM)); gN.assign(mix(rn, Ng, glassM)); gAo.assign(mix(0.6, 0.3, glassM));
        }).Else(() => {
          const hollow = deep?.glass(g, dg, slope), real = deep ? setBack.or(deep.live) : setBack;
          const s = glz.near(g, slope, min(fd, dg.negate().sub(fw.mul(1.3))), sh), clear = glassM.mul(frameM.oneMinus()).toVar();
          gCol.assign(mix(revC, mix(s.color, min(s3.rgb, vec3(0.7)).mul(select(real, 1, mix(0.4, 1, sh))), frameM), glassM));
          gEmis.assign(s.emissive.mul(clear).add(s.spill.mul(revC).mul(glassM.oneMinus())));
          gRough.assign(mix(0.85, mix(s.roughness, 0.6, frameM), glassM));
          gMetal.assign(s.metalness.mul(clear));
          gN.assign(mix(rn, mix(s.normal, Ng, select(real, frameM, 0)), glassM));
          gAo.assign(mix(0.6, mix(s.ao, 1, frameM), glassM));
          deep?.inside(dg, slope, glassM, frameM, open, farK, sh, hollow, min(mix(tint, s2.rgb, select(has(TRIM.surround), 0.8, 0.1)), vec3(0.75)), rn, Ng, { col: gCol, emis: gEmis, nrm: gN, ao: gAo });
        });
        grid.occlude(gCol, gAo, gEmis);
      });
      const m = mix(open, avg, farK).toVar();
      wear?.windows({ mode, bits: modelled?.worn ?? bits, open: m, continuous: cont, lift: s6.w, bay, id, q, floorH: fh, sill, height: wh, half: ghw, band: select(carved, 0, s4.w), seed, modelled: carved });
      const far = glz.far;
      oCol.assign(mix(oCol, mix(gCol, select(park, dk.farCol, far.color), farK), m));
      oEmis.assign(mix(gEmis, select(park, dk.farEmis, far.emissive), farK).mul(m));
      fill?.cover(m);
      oRough.assign(mix(oRough, mix(gRough, select(park, dk.farRough, far.roughness), farK), m));
      oMetal.assign(mix(oMetal, mix(gMetal, select(park, dk.farMetal, far.metalness), farK), m));
      oAo.assign(mix(oAo, mix(gAo, select(park, 1, far.ao), farK), m));
      oNrm.assign(normalize(mix(oNrm, mix(gN, Ng, farK), m)));
      shadeEmblem({ face: emblem, colour: aC.rgb, col: oCol, emis: oEmis, rough: oRough, metal: oMetal, open: m, farK, facing: vt.z, glass: s5.rgb, key, on, c, slope, recess, hw, wh, cont, px, uv, s1, s3 });
    });
    if (detail >= 2) shadeRoof({ tag: vF.y, uv, du: dux, dv: duy, P, Ng, Tg, Bg, px, nz, nm, tx, layer, noise: tex.noise[0], col: oCol, rough: oRough, metal: oMetal, nrm: oNrm, ao: oAo, lean: vF.x, aged: !!wear });
    wear?.apply();
    shadeStoreFinish({ tag: vF.y, uv, du: dux, dv: duy, px, P, Ng, Tg, Bg, tint, tx, layer, noise: tex.noise[0], amb, on, col: oCol, rough: oRough, metal: oMetal, nrm: oNrm, ao: oAo, emis: oEmis });
    shadeJoinery({ tag: vF.y, uv, Ng, px, nz, tint, noise: tex.noise[0], col: oCol, rough: oRough, metal: oMetal, nrm: oNrm, ao: oAo, aged: !!wear });
    shadeSlats({ tag: vF.y, hang: vF.x, uv, du: dux, dv: duy, Ng, Bg, tint, col: oCol, rough: oRough, metal: oMetal, nrm: oNrm, ao: oAo });
    const up = P.y.sub(groundAt).toVar();
    If(up.lessThan(2.5).and(abs(Ng.y).lessThan(0.5)).and(oMetal.lessThan(0.5)), () => {
      const ao = smoothstep(-0.1, 1.1, up).mul(0.45).add(0.55);
      const grime = smoothstep(0, nz.g.add(0.5).mul(1.3), up).mul(0.22).add(0.78);
      if (!wear) oCol.mulAssign(grime); oAo.mulAssign(ao);
    });
    lightDecks(vF.y, vAo, tint, amb, key, on, oCol, oEmis, oAo, oRough, oMetal);
    glowCeiling(vF.y, oCol, on, oEmis);
    spillLight(table.spill, table.tex, night, { bay, P, N: Ng, col: oCol, metal: oMetal, emis: oEmis });
    washLight(table, on, { P, N: oNrm, layer, col: oCol, rough: oRough, metal: oMetal, ao: oAo, emis: oEmis });
    applyAo(vAo, oCol, oAo, oEmis);
    if (detail >= 2) glowGalleries(P, Ng, oCol, oEmis, on);
    fill?.place(P, Ng, groundAt, vAo);
    return vec4(min(oCol, vec3(0.85)), 1);
  });

  const mat = new THREE.MeshStandardNodeMaterial();
  mat.name = 'buildings';
  fill?.install(mat);
  mat.colorNode = shade();
  mat.roughnessNode = oRough;
  mat.metalnessNode = oMetal;
  mat.emissiveNode = oEmis;
  mat.aoNode = oAo;
  mat.receivedShadowNode = receive(oLit);
  mat.normalNode = T.transformNormalToView(normalize(oNrm));
  return {
    mat, night,
    update() {
      table.flush();
      frame?.update();
      if (!env) return;
      if (!U) { night.value = env.night; sun.value.copy(env.sunDirection); }
    },
  };
}
