import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { deriveViews } from '../shade/derived.ts';
import { carried, carriedAt, carryAt, carryGaze, faceCarry, lidCarry } from '../pose/carry.ts';
import type { FaceLook } from '../pose/face/index.ts';
import { carryLash, closedLid, creased, grainAt, isLash, type ClosedLid, lashCover, lashWidth, lidOpen, lidSkin } from './sculpted.ts';
import { OFF_LID, carryLid, lidColour, shutLid } from './lid.ts';
import type { Rim } from '../../detail/lids.ts';
import { CURL } from '../../cards.ts';
import { shadeHeroEyes, type HeroPart } from '../face/hero-eyes.ts';
import { livingOf } from '../face/living.ts';
import { EYE_AT, EYE_LID, EYE_RIGHT, EYE_UP, blendOver, eyeDirect, eyeFill, eyeFrame, gaze, layerGraph, layerMaterial, sunk } from './eye.ts';
import { lidsOf, seatedColour, socketOpen, waterline, wetMargin } from './socket.ts';
import { EYE_OPEN, filmRoughness, footprint, meniscus, placeEye, refracted } from './optics.ts';
import { IRIS_RELIEF, acrossIris, atlasShift, deeperIris, irisLayers } from './cornea.ts';
import { plainIris, sampled } from '../../eyes.ts';
import type { FaceForm } from '../shade/face-form.ts';
import { CALM_SIZE } from '../../micro.ts';
import { keyLight, microTex, worn, type Shaded } from '../../shading.ts';
import { control, hasControl } from '../../spec.ts';
import { INV_PI, fleshy, lum, paleness, safeNorm, sat, skinDiffuse, skinFill, spread, sq } from '../shade/light.ts';
import { LOCK, cardAlpha, cardColour, cardSurface, lockFill, lockLight, maneSurface, shellOpen } from './locks.ts';
import { SHELL, TUFT } from './hair-flow.ts';
import { faceStrands, flyAt, flyShade } from './flyaways.ts';
import { strandsOf } from './hair-strands.ts';
import { SKIN_F0, SKIN_F90, ambientGain, bodySpecular, bridge, crowdSpecular, fleshAmbient, fleshLampSpecular, fleshRoughness, fleshSpecular, oilZone, lampSpecular, sebum, skinAmbient, skinBreakup, skinRoughness, skinSheen } from './skin.ts';
import { livingSkin, nape, napeColour, napeGrain, poreZone, toneVector } from '../shade/complexion.ts';
import { complexion, creaseShade, daylight, dimForm, fleshDirect, fleshFill, fleshLamp, fleshTerms, unshaded, type Flesh } from './dermis.ts';
import { headFrame, readRelief, reliefOf as faceRelief } from './relief.ts';
import { gatherLamp, nightTerms, settleNight } from './night.ts';
import { FIBRES, LAYERS, SURF, packedMap } from '../../spec-surface.ts';
import { CLOTH, clothBump, clothCarry, clothDirect, clothFill, clothFolds, clothLit, clothRoughness, clothSet, clothSurface, clothTerms, crowdCloth, crowdClothDirect, crowdClothFill } from '../shade/fabric.ts';
import { makeupOf, type Makeup } from './parts.ts';
import { lifeOf } from './dress.ts';
import { calmWhite, eyeLifeOf, faceCalmOf, rimmed } from './spark.ts';
import { DENIM, denimAxis, denimColour, denimFill, denimLit, denimOf, denimSurface, denimTerms } from './denim.ts';
import { HandLighting, handGraph, handSpecular } from './hand.ts';

type N = any;
const T: N = TSL;
const { float, vec2, vec3, vec4, mix, max, min, abs, step, clamp, dot, normalize, cross, pow, select, smoothstep, int } = T;
const prop = (type: string, name: string): N => T.property(type, name);

const SKIN = prop('float', 'chrSkin'), EYE = prop('float', 'chrEye'), FUZZ = prop('float', 'chrFuzz'), THIN = prop('float', 'chrThin');
const OPEN = prop('float', 'chrOpen'), FLOW = prop('vec3', 'chrFlow'), STRAND = prop('float', 'chrStrand'), SHIFT = prop('float', 'chrShift');
const WEFT = prop('float', 'chrWeft'), LIE = prop('vec2', 'chrLie'), FIBRE = prop('vec3', 'chrFibre');
const MANE = prop('float', 'chrMane'), SCATTER = prop('float', 'chrScatter');
const SOFT = prop('vec3', 'chrSoft'), PITS = prop('float', 'chrPits');
const FORM = prop('vec3', 'chrForm'), OWN = prop('float', 'chrOwn'), GLOSS = prop('float', 'chrGloss');

const onlyEyes = (f: () => void) => T.If(EYE.greaterThan(0.01), f);
const sunlit = (R: N, irr: N, alb: N): N => smoothstep(0.3, 1.5, lum(R.directDiffuse).div(lum(irr).mul(lum(alb)).mul(INV_PI).add(1e-4)));
const upView = (): N => T.cameraViewMatrix.mul(vec4(0, 1, 0, 0)).xyz;
const fillView = (): N => safeNorm(upView().mul(0.75).add(T.cameraViewMatrix.mul(vec4(keyLight, 0)).xyz.mul(0.5)));

class BodyLighting extends THREE.PhysicalLightingModel {
  private s: Record<string, N> = {};
  override start(builder: N) {
    const n = vec3(T.normalView).toVar(), V = vec3(T.positionViewDirection).toVar(), alb = max(T.diffuseContribution, 0).toVar();
    const soft = vec3(SOFT).toVar(), skin = float(SKIN).toVar(), pale = paleness(alb).toVar(), flesh = fleshy(alb).toVar();
    const g = T.normalViewGeometry, p = T.positionView;
    const curve = sat(T.length(g.dFdx()).add(T.length(g.dFdy())).div(T.length(p.dFdx()).add(T.length(p.dFdy())).add(1e-5)).div(90)).toVar();
    const scatter = skin.mul(min(SCATTER, 1.6)).mul(flesh.mul(0.75).add(0.25)).toVar();
    const live = sat(worn('surfLive', 'vec4').y).toVar();
    this.s = { n, V, alb, soft, skin, pale, flesh, scatter, live, day: float(0).toVar(), mid: safeNorm(mix(n, soft, 0.2)).toVar(), nv: clamp(dot(n, V), 0.03, 1).toVar(),
      a: sq(T.roughness).toVar(), w: vec3(0.45, 0.15, 0.1).mul(curve.mul(0.8).add(0.7).mul(scatter).mul(pale.mul(0.6).add(0.4))).add(0.015).toVar() };
    super.start(builder);
  }
  override direct(input: N, builder: N) {
    const { lightDirection: L, lightColor: C, reflectedLight: R } = input, s = this.s;
    const { n, V, alb, skin } = s;
    const nl = dot(n, L).toVar();
    const cavity = mix(1, OPEN, 0.45);
    super.direct({ ...input, lightColor: C.mul(sat(FUZZ).mul(-0.06).add(1)).mul(cavity).mul(EYE.oneMinus()).mul(skin.oneMinus()).mul(sat(MANE).mul(-0.35).add(1)).mul(LOCK.x.mul(0.2).mul(sat(MANE)).add(1)).mul(CLOTH.x.oneMinus()) }, builder);
    T.If(CLOTH.x.greaterThan(0.01), () => clothDirect(L, C, R, n, V, alb, OPEN, WEFT, s.a));
    T.If(skin.greaterThan(0.01), () => {
      const sun = daylight(input);
      if (input.lightNode?.light?.isSunLight) s.day.assign(sun);
      const lit = spread(vec3(dot(s.soft, L), dot(s.mid, L), nl), s.w.mul(sun.mul(0.4).add(0.6))).toVar();
      const shade = creaseShade(OPEN, lit, sun);
      const back = sat(dot(V, L.add(s.soft.mul(0.35)).negate()));
      const glow = THIN.mul(sat(nl.negate().add(0.35))).mul(back.mul(0.75).add(0.25)).mul(s.scatter);
      const thru = vec3(1, 0.32, 0.17).mul(alb.r.add(0.08)).mul(glow.mul(1.4 * INV_PI));
      const d = skinDiffuse(alb, lit, s.pale);
      const plain = max(mix(vec3(lum(d)), d, 0.86), 0).mul(vec3(0.99, 1, 1.02));
      R.directDiffuse.addAssign(C.mul(mix(d, plain, s.live).mul(shade).add(thru)).mul(skin));
      const H = safeNorm(L.add(V));
      R.directSpecular.addAssign(C.mul(bodySpecular(sat(dot(n, H)), sat(nl), s.nv, dot(V, H), s.a, s.pale, s.flesh, OPEN, PITS)).mul(skin).mul(sun.mul(0.4).add(0.6)));
    });
    onlyEyes(() => eyeDirect(L, C, R, EYE));
    T.If(MANE.greaterThan(0.01), () => {
      const h = lockLight(FLOW, n, V, L, SHIFT, alb, float(0.7), OPEN);
      const rim = pow(sat(dot(n, V)).oneMinus(), 2.5).mul(sat(dot(V, L.negate()).mul(0.7).add(0.4)));
      R.directDiffuse.addAssign(C.mul(h.diffuse.mul(0.35).add(alb.sqrt().mul(0.6).add(0.03).mul(rim.mul(INV_PI)).mul(LOCK.x.mul(0.5).add(1)))).mul(MANE).mul(cavity));
      R.directSpecular.addAssign(C.mul(h.spec.mul(mix(vec3(1), max(alb, 0.004).sqrt(), 0.5))).mul(MANE.mul(0.6)).mul(cavity));
    });

    const fuzz = FUZZ.mul(CLOTH.x.oneMinus());
    const h = normalize(L.add(V)), nh = sat(dot(n, h)), nv = max(dot(n, V), 0.08), l1 = sat(nl.add(0.15).div(1.15));
    const sheen = pow(max(float(1).sub(nh.mul(nh)), 1e-4), 2.2).mul(0.9).div(l1.add(nv).sub(l1.mul(nv)).mul(4).add(0.4)).mul(l1);
    const fibre = FIBRE.mul(0.55).add(0.03);
    R.directDiffuse.addAssign(C.mul(fibre).mul(min(sheen, 1.2)).mul(fuzz).mul(0.32).mul(cavity));
    const spill = max(sat(nl.add(0.35).div(1.35)).sub(sat(nl)), 0), through = sat(dot(V, L.negate()).mul(0.6).add(sat(nl.negate()).mul(0.6)));
    R.directDiffuse.addAssign(C.mul(alb).mul(spill.mul(sat(fuzz)).add(through.mul(through).mul(WEFT.mul(CLOTH.x.oneMinus())).mul(alb.sqrt()))).mul(cavity).mul(INV_PI));
    R.directDiffuse.addAssign(C.mul(alb).mul(sat(float(1).sub(nv)).mul(sat(nl)).mul(fuzz).mul(0.35 * INV_PI)));
  }
  override indirect(builder: N) {
    const { irradiance, ambientOcclusion, reflectedLight: R } = builder.context, s = this.s;
    super.indirect(builder);
    const nv = sat(dot(T.normalView, T.positionViewDirection)), rim = pow(nv.oneMinus(), 3), alb = T.diffuseContribution;
    T.If(s.skin.greaterThan(0.01), () => {
      const inside = builder.context.envInside ?? float(0), up = dot(s.mid, upView());
      const lit = sunlit(R, irradiance, s.alb).mul(s.day), toward = dot(s.n, fillView());
      const fill = dimForm(skinFill(irradiance, s.alb, ambientOcclusion, s.pale, up, inside, lit, toward), toward, lit.oneMinus().mul(inside.oneMinus()), s.day);
      R.indirectDiffuse.assign(mix(R.indirectDiffuse, mix(fill, max(mix(vec3(lum(fill)), fill, 0.85), 0).mul(vec3(0.97, 1, 1.05)), s.live), s.skin));
      const sp = R.indirectSpecular;
      R.indirectSpecular.assign(mix(sp, skinAmbient(sp, s.pale, PITS), s.skin));
    });
    T.If(MANE.greaterThan(0.01), () => {
      lockFill(R, irradiance, ambientOcclusion, FLOW, s.n, s.V, fillView(), SHIFT, alb, MANE.mul(0.45), sat(MANE), false);
    });
    onlyEyes(() => eyeFill(irradiance, builder.context.radiance, R, EYE, keyLight));
    T.If(CLOTH.x.greaterThan(0.01), () => clothFill(R, irradiance, ambientOcclusion, s.n, s.V, s.alb, fillView(), sunlit(R, irradiance, s.alb)));
    R.indirectDiffuse.addAssign(irradiance.mul(ambientOcclusion).mul(FIBRE).mul(rim).mul(FUZZ).mul(CLOTH.x.oneMinus()).mul(0.33 * INV_PI));
    R.indirectDiffuse.addAssign(irradiance.mul(ambientOcclusion).mul(alb).mul(rim).mul(SKIN).mul(0.04 * INV_PI));
  }
}

const isKey = (input: N) => !!input.lightNode?.light?.isSunLight;
const lit = (input: N, f: () => void) => { if (isKey(input)) f(); else T.If(dot(input.lightColor, vec3(1)).greaterThan(1e-4), f); };

const nightly = new Map<N, N>();
function atNight<M extends THREE.PhysicalLightingModel>(make: new (...a: N[]) => M, ...args: N[]): M {
  let Made = nightly.get(make);
  if (!Made) nightly.set(make, (Made = class extends (make as N) {
    private dusk: N = null;
    start(b: N) { this.dusk = nightTerms(b, vec3(T.normalView).toVar(), vec3(T.positionViewDirection).toVar()); super.start(b); }
    direct(input: N, b: N) {
      if (isKey(input)) super.direct(input, b);
      else lit(input, () => gatherLamp(this.dusk, input, OPEN, (i) => super.direct(i, b)));
    }
    indirect(b: N) {
      super.indirect(b);
      const c = b.context;
      settleNight(this.dusk, c.reflectedLight, c.irradiance, c.ambientOcclusion, max(T.diffuseContribution, 0));
    }
  }));
  return new Made(...args);
}

class ClothLighting extends THREE.PhysicalLightingModel {
  private s: N = {};
  override start(builder: N) {
    const n = vec3(T.normalView).toVar(), V = vec3(T.positionViewDirection).toVar(), alb = max(T.diffuseContribution, 0).toVar();
    this.s = clothTerms(n, V, alb, OPEN, WEFT, sq(T.roughness));
    super.start(builder);
  }
  override direct(input: N) {
    const { lightDirection: L, lightColor: C, reflectedLight: R } = input;
    lit(input, () => clothLit(this.s, L, C, R, isKey(input)));
  }
  override indirect(builder: N) {
    const { irradiance, ambientOcclusion, reflectedLight: R } = builder.context, s = this.s;
    super.indirect(builder);
    clothFill(R, irradiance, ambientOcclusion, s.n, s.V, s.alb, fillView(), sunlit(R, irradiance, s.alb).toVar());
  }
}

class DenimLighting extends THREE.PhysicalLightingModel {
  private s: N = {};
  private d!: ReturnType<typeof denimTerms>;
  override start(builder: N) {
    const n = vec3(T.normalView).toVar(), V = vec3(T.positionViewDirection).toVar(), alb = max(T.diffuseContribution, 0).toVar();
    this.s = clothTerms(n, V, alb, OPEN, WEFT, sq(T.roughness));
    this.d = denimTerms(n, V, alb, OPEN);
    super.start(builder);
  }
  override direct(input: N) {
    const { lightDirection: L, lightColor: C, reflectedLight: R } = input;
    lit(input, () => { T.If(DENIM.greaterThan(0.5), () => denimLit(this.d, L, C, R)).Else(() => clothLit(this.s, L, C, R, isKey(input))); });
  }
  override indirect(builder: N) {
    const { irradiance, ambientOcclusion, reflectedLight: R } = builder.context, s = this.s;
    super.indirect(builder);
    const by = sunlit(R, irradiance, s.alb).toVar();
    T.If(DENIM.greaterThan(0.5), () => denimFill(this.d, R, irradiance, ambientOcclusion, fillView(), by))
      .Else(() => clothFill(R, irradiance, ambientOcclusion, s.n, s.V, s.alb, fillView(), by));
  }
}

function skinTerms(n: N, V: N, alb: N, skin: N | null) {
  const soft = vec3(SOFT).toVar(), pale = paleness(alb).toVar(), flesh = fleshy(alb).toVar();
  const g = T.normalViewGeometry, p = T.positionView;
  const curve = sat(T.length(g.dFdx()).add(T.length(g.dFdy())).div(T.length(p.dFdx()).add(T.length(p.dFdy())).add(1e-5)).div(90));
  const scatter = min(SCATTER, 1.6).mul(flesh.mul(0.75).add(0.25)).toVar();
  return { n, V, alb, soft, skin, pale, flesh, live: sat(worn('surfLive', 'vec4').y).toVar(), day: float(0).toVar(), mid: safeNorm(mix(n, soft, 0.2)).toVar(),
    nv: clamp(dot(n, V), 0.03, 1).toVar(), a: sq(T.roughness).toVar(), glow: vec3(1, 0.32, 0.17).mul(alb.r.add(0.08)).mul(THIN.mul(scatter).mul(1.4 * INV_PI)).toVar(),
    w: vec3(0.45, 0.15, 0.1).mul(curve.mul(0.8).add(0.7).mul(skin ? scatter.mul(skin) : scatter).mul(pale.mul(0.6).add(0.4))).add(0.015).toVar() };
}

function skinLit(s: N, input: N) {
  const { lightDirection: L, lightColor: C, reflectedLight: R } = input, { n, V, alb } = s, key = isKey(input);
  const nl = dot(n, L).toVar(), H = safeNorm(L.add(V)).toVar(), nh = sat(dot(n, H)), k = s.skin ?? float(1);
  if (!key) {
    const d = spread(vec3(dot(s.mid, L)), s.w.mul(0.6));
    R.directDiffuse.addAssign(C.mul(skinDiffuse(alb, d, s.pale).mul(mix(float(1), OPEN, 0.7))).mul(k));
    R.directSpecular.addAssign(C.mul(lampSpecular(nh, sat(nl), s.nv, dot(V, H), s.a, s.pale, s.flesh, OPEN, PITS)).mul(k).mul(0.6));
    return;
  }
  const sun = daylight(input).toVar();
  s.day.assign(sun);
  const l = spread(vec3(dot(s.soft, L), dot(s.mid, L), nl), s.w.mul(sun.mul(0.4).add(0.6))).toVar();
  const back = sat(dot(V, L.add(s.soft.mul(0.35)).negate()));
  const thru = s.glow.mul(sat(nl.negate().add(0.35)).mul(back.mul(0.75).add(0.25)));
  const d = skinDiffuse(alb, l, s.pale).toVar();
  const plain = max(mix(vec3(lum(d)), d, 0.86), 0).mul(vec3(0.99, 1, 1.02));
  R.directDiffuse.addAssign(C.mul(mix(d, plain, s.live).mul(creaseShade(OPEN, l, sun)).add(thru)).mul(k));
  R.directSpecular.addAssign(C.mul(bodySpecular(nh, sat(nl), s.nv, dot(V, H), s.a, s.pale, s.flesh, OPEN, PITS)).mul(k).mul(sun.mul(0.4).add(0.6)));
}

function skinAmbientFill(s: N, builder: N, toward: N, sunny: N) {
  const { irradiance, ambientOcclusion, reflectedLight: R } = builder.context, k = s.skin ?? float(1);
  const inside = builder.context.envInside ?? float(0), face = dot(s.n, toward).toVar(), by = sunny.mul(s.day).toVar();
  const fill = dimForm(skinFill(irradiance, s.alb, ambientOcclusion, s.pale, dot(s.mid, upView()), inside, by, face), face, by.oneMinus().mul(inside.oneMinus()), s.day).toVar();
  R.indirectDiffuse.assign(mix(R.indirectDiffuse, mix(fill, max(mix(vec3(lum(fill)), fill, 0.85), 0).mul(vec3(0.97, 1, 1.05)), s.live), k));
  const sp = R.indirectSpecular;
  R.indirectSpecular.assign(mix(sp, skinAmbient(sp, s.pale, PITS), k));
  const rim = sat(dot(s.n, s.V)).oneMinus();
  R.indirectDiffuse.addAssign(irradiance.mul(ambientOcclusion).mul(T.diffuseContribution).mul(rim.mul(rim).mul(rim)).mul(k).mul(0.04 * INV_PI));
}

class FleshLighting extends THREE.PhysicalLightingModel {
  private s!: Flesh;
  private k!: { skin: N; a: N; r: N; gloss: N };
  override start(builder: N) {
    const n = vec3(T.normalView).toVar(), V = vec3(T.positionViewDirection).toVar(), alb = max(T.diffuseContribution, 0).toVar();
    const s = (this.s = fleshTerms(n, V, alb, vec3(SOFT).toVar(), vec3(FORM).toVar(), SCATTER, THIN, sat(OPEN).toVar(), worn('surfSkin', 'vec4')));
    const r = float(GLOSS).toVar();
    this.k = { skin: float(SKIN).toVar(), a: sq(r).toVar(), r, gloss: PITS.mul(mix(1, s.open, 0.6)).mul(s.flesh.mul(0.6).add(0.4)).toVar() };
    super.start(builder);
  }
  override direct(input: N, builder: N) {
    const s = this.s, k = this.k, { lightDirection: L, lightColor: C, reflectedLight: R } = input;
    T.If(k.skin.lessThan(0.99), () => super.direct({ ...input, lightColor: C.mul(mix(1, OPEN, 0.45)).mul(k.skin.oneMinus()) }, builder));
    T.If(k.skin.greaterThan(0.01), () => lit(input, () => {
      const nl = sat(dot(s.n, L)).toVar(), H = safeNorm(L.add(s.V)).toVar(), nh = sat(dot(s.n, H));
      if (!isKey(input)) {
        R.directDiffuse.addAssign(C.mul(fleshLamp(s, L)).mul(k.skin));
        R.directSpecular.addAssign(C.mul(fleshLampSpecular(nh, nl, s.nv, dot(s.V, H), k.a, k.gloss)).mul(k.skin));
        return;
      }
      const sun = daylight(input).toVar(), { C: C0, vis, split } = unshaded(input), own = float(OWN).toVar();
      s.day.assign(sun);
      if (split) s.seen.assign(vis);
      R.directDiffuse.addAssign(C0.mul(fleshDirect(s, L, vis, own, sun)).mul(k.skin));
      R.directSpecular.addAssign(C0.mul(fleshSpecular(nh, nl, s.nv, dot(s.V, H), k.a, k.gloss)).mul(min(vis, own)).mul(k.skin).mul(sun.mul(0.5).add(0.5)));
    }));
  }
  override indirect(builder: N) {
    const { irradiance, ambientOcclusion, reflectedLight: R } = builder.context, s = this.s, k = this.k;
    super.indirect(builder);
    T.If(k.skin.greaterThan(0.01), () => {
      const inside = builder.context.envInside ?? float(0), from = fillView().toVar(), up = upView().toVar();
      const by = max(sunlit(R, irradiance, s.alb), s.seen.mul(0.6)).mul(s.day).toVar(), fn = safeNorm(mix(s.mid, s.soft, 0.6)).toVar();
      R.indirectDiffuse.assign(mix(R.indirectDiffuse, fleshFill(s, irradiance, ambientOcclusion, dot(fn, up), dot(fn, from), inside, by), k.skin));
      R.indirectSpecular.assign(mix(R.indirectSpecular, fleshAmbient(irradiance, s.n, s.V, s.nv, k.r, up, from, ambientOcclusion, k.gloss), k.skin));
    });
  }
}

class SkinLighting extends THREE.PhysicalLightingModel {
  private s: N = {};
  private mixed: boolean;
  constructor(mixed: boolean) { super(); this.mixed = mixed; }
  override start(builder: N) {
    const n = vec3(T.normalView).toVar(), V = vec3(T.positionViewDirection).toVar(), alb = max(T.diffuseContribution, 0).toVar();
    this.s = skinTerms(n, V, alb, this.mixed ? float(SKIN).toVar() : null);
    super.start(builder);
  }
  override direct(input: N, builder: N) {
    const s = this.s;
    if (!this.mixed) { lit(input, () => skinLit(s, input)); return; }
    T.If(s.skin.lessThan(0.99), () => super.direct({ ...input, lightColor: input.lightColor.mul(mix(1, OPEN, 0.45)).mul(s.skin.oneMinus()) }, builder));
    T.If(s.skin.greaterThan(0.01), () => lit(input, () => skinLit(s, input)));
  }
  override indirect(builder: N) {
    const { irradiance, reflectedLight: R } = builder.context, s = this.s;
    super.indirect(builder);
    const fill = () => skinAmbientFill(s, builder, fillView(), sunlit(R, irradiance, s.alb));
    if (this.mixed) T.If(s.skin.greaterThan(0.01), fill); else fill();
  }
}

class MixedLighting extends THREE.PhysicalLightingModel {
  private s: N = {};
  private c: N = {};
  private living: boolean;
  constructor(living = false) { super(); this.living = living; }
  override start(builder: N) {
    const n = vec3(T.normalView).toVar(), V = vec3(T.positionViewDirection).toVar(), alb = max(T.diffuseContribution, 0).toVar();
    if (this.living) {
      const soft = vec3(SOFT).toVar();
      this.s = Object.assign(fleshTerms(n, V, alb, soft, soft, SCATTER, THIN, sat(OPEN).toVar(), worn('surfSkin', 'vec4')), { skin: float(SKIN).toVar() });
    } else this.s = skinTerms(n, V, alb, float(SKIN).toVar());
    this.c = clothTerms(n, V, alb, OPEN, WEFT, sq(T.roughness));
    super.start(builder);
  }
  override direct(input: N, builder: N) {
    const { lightDirection: L, lightColor: C, reflectedLight: R } = input, s = this.s, key = isKey(input);
    lit(input, () => {
      T.If(CLOTH.x.greaterThan(0.01), () => clothLit(this.c, L, C, R, key));
      T.If(s.skin.greaterThan(0.01), () => {
        if (!this.living) { skinLit(s, input); return; }
        if (!key) { R.directDiffuse.addAssign(C.mul(fleshLamp(s, L)).mul(s.skin)); return; }
        const sun = daylight(input).toVar(), { C: C0, vis, split } = unshaded(input);
        s.day.assign(sun);
        if (split) s.seen.assign(vis);
        R.directDiffuse.addAssign(C0.mul(fleshDirect(s, L, vis, float(1), sun)).mul(s.skin));
      });
      T.If(CLOTH.x.add(s.skin).lessThan(0.99), () => {
        const cavity = mix(1, OPEN, 0.45).toVar();
        super.direct({ ...input, lightColor: C.mul(cavity).mul(s.skin.oneMinus()).mul(CLOTH.x.oneMinus()).mul(sat(MANE).mul(-0.35).add(1)) }, builder);
        if (key) T.If(MANE.greaterThan(0.01), () => {
          const h = lockLight(FLOW, s.n, s.V, L, SHIFT, s.alb, float(0.7), OPEN);
          const rim = pow(sat(dot(s.n, s.V)).oneMinus(), 2.5).mul(sat(dot(s.V, L.negate()).mul(0.7).add(0.4)));
          R.directDiffuse.addAssign(C.mul(h.diffuse.mul(0.35).add(s.alb.sqrt().mul(0.6).add(0.03).mul(rim.mul(INV_PI)).mul(LOCK.x.mul(0.5).add(1)))).mul(MANE).mul(cavity));
          R.directSpecular.addAssign(C.mul(h.spec.mul(mix(vec3(1), max(s.alb, 0.004).sqrt(), 0.5))).mul(MANE.mul(0.6)).mul(cavity));
        });
      });
    });
  }
  override indirect(builder: N) {
    const { irradiance, ambientOcclusion, reflectedLight: R } = builder.context, s = this.s;
    super.indirect(builder);
    const toward = fillView().toVar(), sunny = sunlit(R, irradiance, s.alb).toVar();
    T.If(s.skin.greaterThan(0.01), () => {
      if (!this.living) { skinAmbientFill(s, builder, toward, sunny); return; }
      const by = max(sunny, s.seen.mul(0.6)).mul(s.day);
      R.indirectDiffuse.assign(mix(R.indirectDiffuse, fleshFill(s, irradiance, ambientOcclusion, dot(s.mid, upView()), dot(s.mid, toward), builder.context.envInside ?? float(0), by), s.skin));
      R.indirectSpecular.assign(mix(R.indirectSpecular, skinAmbient(R.indirectSpecular, s.pale, PITS), s.skin));
    });
    T.If(MANE.greaterThan(0.01), () => lockFill(R, irradiance, ambientOcclusion, FLOW, s.n, s.V, toward, SHIFT, s.alb, MANE.mul(0.45), sat(MANE), false));
    T.If(CLOTH.x.greaterThan(0.01), () => clothFill(R, irradiance, ambientOcclusion, s.n, s.V, s.alb, toward, sunny));
  }
}

class HairLighting extends THREE.PhysicalLightingModel {
  override direct(input: N, builder: N) {
    lit(input, () => this.light(input, builder));
  }
  private light(input: N, builder: N) {
    const { lightDirection: L, lightColor: C, reflectedLight: R } = input;
    T.If(STRAND.lessThan(0.5), () => super.direct(input, builder));
    const n = T.normalView, V = T.positionViewDirection, alb = max(T.diffuseContribution, 0.004);
    const h = lockLight(FLOW, n, V, L, SHIFT, alb, LIE.x, OPEN);
    const lit = C.mul(STRAND);
    R.directDiffuse.addAssign(lit.mul(h.diffuse));
    const coil = pow(sat(dot(n, safeNorm(L.add(V)))), 5).mul(clamp(SHIFT.add(0.4), 0.1, 0.8)).mul(0.02).mul(LIE.x.oneMinus());
    R.directSpecular.addAssign(lit.mul(h.spec.mul(LIE.y).add(coil.mul(OPEN))));
  }
  override indirect(builder: N) {
    const { irradiance, ambientOcclusion, reflectedLight: R } = builder.context;
    super.indirect(builder);
    const alb = max(T.diffuseContribution, 0.004), irr = irradiance.mul(ambientOcclusion);
    R.indirectDiffuse.addAssign(irr.mul(alb).mul(STRAND.mul(0.12 * INV_PI)));
    lockFill(R, irradiance, ambientOcclusion, FLOW, T.normalView, T.positionViewDirection, fillView(), SHIFT, alb,
      LIE.y.mul(OPEN).mul(LIE.x.mul(0.5).add(0.5)), STRAND);
  }
}


class KeptMaterial extends THREE.MeshStandardNodeMaterial {
  override setup(b: N) { deriveViews(b); return super.setup(b); }
  override copy(source: this) {
    super.copy(source);
    for (const k in source) if (/^(surf|tint)/.test(k)) (this as N)[k] = (source as N)[k];
    return this;
  }
}
class WornMaterial extends KeptMaterial {
  night = false;
  override copy(source: this) { super.copy(source); this.night = source.night; return this; }
  override customProgramCacheKey() { return `${super.customProgramCacheKey()}${this.night ? 'n' : ''}`; }
  override setupLightingModel() { return this.night ? atNight(BodyLighting) : new BodyLighting(); }
  override setupSpecular() {
    const fuzz = sat(FUZZ);
    const f0 = vec3(mix(mix(mix(mix(float(0.04), float(0.024), fuzz), float(0.02), MANE), float(SKIN_F0), SKIN), EYE_AT.w.mul(0.012), EYE));
    T.specularColor.assign(f0);
    T.specularColorBlended.assign(mix(f0, T.diffuseColor.rgb, T.metalness));
    T.specularF90.assign(mix(mix(mix(mix(float(1), float(0.4), fuzz), float(0.22), MANE), float(SKIN_F90), SKIN), EYE_AT.w.mul(0.3), EYE));
  }
}
class PartMaterial extends KeptMaterial {
  makeup: Makeup = 'cloth';
  flesh = false;
  night = false;
  denim = false;
  override copy(source: this) { super.copy(source); this.makeup = source.makeup; this.flesh = source.flesh; this.night = source.night; this.denim = source.denim; return this; }
  override customProgramCacheKey() { return `${super.customProgramCacheKey()}:${this.makeup}${this.flesh ? '+' : ''}${this.night ? 'n' : ''}${this.denim ? 'd' : ''}`; }
  override setupLightingModel() {
    const make = <M extends THREE.PhysicalLightingModel>(C: new (...a: N[]) => M, ...a: N[]): M => (this.night ? atNight(C, ...a) : new C(...a));
    if (this.flesh) return make(FleshLighting);
    switch (this.makeup) {
      case 'cloth': return this.denim ? make(DenimLighting) : make(ClothLighting);
      case 'face': return make(SkinLighting, true);
      case 'limb': return make(SkinLighting, false);
      case 'hand': return make(HandLighting);
      case 'mixed': return make(MixedLighting, this.night);
      case 'whole': return make(BodyLighting);
      default: { const never: never = this.makeup; return never; }
    }
  }
  override setupSpecular() {
    if (this.makeup === 'hand') { handSpecular(); return; }
    let f0: N = float(SKIN_F0), f90: N = float(SKIN_F90);
    if (this.makeup === 'cloth') { f0 = mix(float(0.04), float(0.024), sat(FUZZ)); f90 = mix(float(1), float(0.4), sat(FUZZ)); }
    else if (this.makeup === 'face') { f0 = mix(float(0.04), f0, SKIN); f90 = mix(float(1), f90, SKIN); }
    else if (this.makeup === 'mixed') { f0 = mix(mix(mix(float(0.04), float(0.024), sat(FUZZ)), float(0.02), MANE), f0, SKIN); f90 = mix(mix(mix(float(1), float(0.4), sat(FUZZ)), float(0.22), MANE), f90, SKIN); }
    const c = vec3(f0);
    T.specularColor.assign(c); T.specularColorBlended.assign(c); T.specularF90.assign(f90);
  }
}
class HairMaterial extends KeptMaterial {
  night = false;
  override copy(source: this) { super.copy(source); this.night = source.night; return this; }
  override customProgramCacheKey() { return `${super.customProgramCacheKey()}${this.night ? 'n' : ''}`; }
  override setupLightingModel() { return this.night ? atNight(HairLighting) : new HairLighting(); }
  override setupSpecular() {
    const f0 = vec3(0.02);
    T.specularColor.assign(f0); T.specularColorBlended.assign(f0); T.specularF90.assign(float(0.25));
  }
}
class EdgeMaterial extends HairMaterial {
  override setupPosition(builder: N) {
    const p = super.setupPosition(builder);
    T.positionLocal.addAssign(faceStrands(T.positionLocal, T.varyingProperty('vec4', 'vFlow'), T.normalLocal));
    return p;
  }
}

const table = (rows: number[][]) => T.uniformArray(rows[0].map((_, i) => new THREE.Vector4(rows[0][i], rows[1][i], rows[2][i], rows[3][i])), 'vec4').setGroup(T.renderGroup);
const KINDS = table([[...CALM_SIZE, 0.05, 0.05].map((m) => 1 / m),
  FIBRES, [0.13, 0.24, 0.26, 0.2, 0.08, 0.08, 0.12, 0.13, 0, 0], [0.05, 0.12, 0.11, 0.06, 0.03, 0.03, 0.05, 0.025, 0, 0]]);

const THROUGH = T.uniformArray([0.12, 0.02, 0.05, 0, 0.1, 0, 0.3, 0, 0, 0], 'float').setGroup(T.renderGroup);

type Nodes = Partial<Record<'colorNode' | 'normalNode' | 'roughnessNode' | 'metalnessNode' | 'aoNode' | 'maskShadowNode' | 'receivedShadowPositionNode', N>>;
interface Graph { base: N; carry(turn: (d: N) => N, bent?: N): void; finish(c: N): Nodes }
const graphs = new Map<string, Graph>(), finished = new WeakMap<object, Nodes>();

function liftShadow(amount: N): N {
  const n = T.normalWorldGeometry, away = sat(float(1).sub(dot(n, keyLight).mul(1.6)));
  return T.positionWorld.add(n.mul(float(amount).mul(away.add(0.2))));
}


const blank = (r: number, g: number, b: number) => sampled(new THREE.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1));
let blanks: { map: THREE.Texture; pack: THREE.Texture; relief: THREE.Texture; strands: THREE.Texture } | null = null;

function fillPack(mat: N, src: THREE.MeshStandardMaterial, usable: boolean, ao = 1) {
  const t = usable ? packedMap(src) : null, has = (m: THREE.Texture | null) => (t && m && (m === t || m.source === t.source) ? 1 : 0);
  mat.surfPack = t ?? blanks!.pack;
  mat.surfPacked = new THREE.Vector4(has(src.aoMap) * (src.aoMapIntensity ?? 1) * ao, has(src.roughnessMap), has(src.metalnessMap), src.roughness ?? 1);
}
function readPack() {
  const w = worn('surfPacked', 'vec4'), t = mix(vec3(1), worn('surfPack', 'texture').sample(T.uv()).xyz, w.xyz);
  return { ao: t.x, rough: t.y.mul(w.w), metal: t.z };
}

const cores = new WeakMap<THREE.BufferGeometry, THREE.Vector4>();
const lashCores = new WeakMap<THREE.BufferGeometry, THREE.Vector4>();

type Kind = 'body' | 'hair' | 'fringe' | 'edge' | 'layer';

export function shadeSpec(geo: THREE.BufferGeometry, src: THREE.MeshStandardMaterial, edge: boolean, bumps: boolean): Shaded | null {
  const d = geo.userData;
  if (!d.surf) return null;
  d.specRich = bumps;
  if (d.heroEyes) return shadeHeroEyes(src, d.heroEyes as HeroPart);
  const map = d.noMaps ? null : src.map ?? null, own = !!(src.vertexColors && geo.attributes.color);
  let kind: Kind;
  if (d.surf === 'layer') kind = 'layer';
  else if (d.surf === 'hair') { if (!map) return null; kind = edge ? 'edge' : d.fringe ? 'fringe' : 'hair'; }
  else if (src.transparent || (!map && !d.surfKnown)) return null;
  else kind = 'body';
  blanks ??= { map: blank(255, 255, 255), pack: blank(255, 255, 255), relief: blank(128, 128, 255), strands: blank(128, 128, 128) };

  const makeup: Makeup = kind === 'body' && d.player ? makeupOf(geo, src) : 'whole';
  const life = kind !== 'layer' && d.player ? (d.skinLife as number | undefined) ?? lifeOf(src) : 0, flesh = life > 0 && makeup === 'face';
  const look = d.faceShapes as FaceLook | undefined, sculpt = !!look && (makeup === 'face' || kind === 'hair' || kind === 'edge' || kind === 'fringe');
  const denim = makeup === 'cloth' ? denimOf(src.userData) : 0;
  const coloured = own && kind !== 'layer', key = `${kind}${+coloured}${kind === 'body' ? +bumps : ''}${makeup === 'whole' ? '' : `-${makeup}`}${flesh ? '-flesh' : ''}${sculpt ? '-sculpted' : ''}${denim ? '-denim' : ''}`;
  let graph = graphs.get(key);
  if (!graph) {
    const tex = worn('surfMap', 'texture'), tint = worn('surfTint', 'vec4');
    const dress = (t: N): N => { const x = t.mul(tint); return coloured ? vec4(x.rgb.mul(T.attribute('color', 'vec3')), x.a) : x; };
    if (makeup === 'cloth') graph = denim ? denimGraph(tex, dress, bumps) : clothGraph(tex, dress, bumps);
    else if (makeup === 'face' || makeup === 'limb') graph = flesh ? fleshGraph(tex, dress, bumps, sculpt) : skinGraph(tex, dress, bumps, makeup === 'face', sculpt);
    else if (makeup === 'hand') graph = handGraph(tex, dress, bumps, 1 / CALM_SIZE[SURF.skin]);
    else if (makeup === 'mixed') graph = mixedGraph(tex, dress);
    else if (kind === 'body') graph = bodyGraph(tex, dress, bumps);
    else if (kind === 'layer') { const base = dress(tex.sample(T.uv())); graph = { base, ...layerGraph(base, worn('surfLook', 'vec4').x) }; }
    else { const texel = tex.sample(T.uv()); graph = { base: dress(texel), ...hairGraph(tex, texel, kind, sculpt) }; }
    graphs.set(key, graph);
  }

  const mat: N = makeup !== 'whole' ? Object.assign(new PartMaterial(), { makeup, flesh }) : kind === 'body' ? new WornMaterial() : kind === 'layer' ? layerMaterial() : kind === 'edge' ? new EdgeMaterial() : new HairMaterial();
  if (life > 0) mat.night = true;
  if (denim) { mat.denim = true; mat.surfDenim = denimAxis(geo, denim); }
  const c = src.color ?? new THREE.Color(1, 1, 1), v4 = (x: number, y: number, z: number, w: number) => new THREE.Vector4(x, y, z, w);
  mat.surfMap = map ?? blanks.map;
  mat.surfTint = v4(c.r, c.g, c.b, kind === 'body' ? 1 : src.opacity ?? 1);
  if (kind === 'layer') {
    mat.surfLook = v4(map || (src.opacity < 1 && geo.attributes.aSurf.getZ(0) === LAYERS.shade) ? 1 : 0, 0, 0, 0);
  } else if (kind === 'body') {
    const authored = !!d.surfAuthored, scale = d.metresPerUv ?? 1, relief = d.noMaps ? null : src.normalMap;
    fillPack(mat, src, !d.noMaps);
    mat.surfRelief = relief ?? blanks.relief;
    const scan = !!d.scan, orc = hasControl(src.userData) && !!src.roughnessMap && !d.noMaps ? 1 : 0;
    if (orc) mat.surfPacked.z = 1;
    mat.surfTune = v4(control(src.userData, 'detail') * (scan && src.userData?.detail === undefined ? 0.6 : 1), control(src.userData, 'scatter'), control(src.userData, 'sheen'), orc);
    const face = d.face as FaceForm | undefined;
    mat.surfScale = v4(scale, face?.eye ?? 0.013, (src.normalScale?.x ?? 1) * +!!relief, (src.normalScale?.y ?? 1) * +!!relief * (d.flipNormal ? -1 : 1));
    mat.surfFace = face ? v4(face.nose.x, face.nose.y, face.nose.z, face.tone || 0.2) : v4(0, 1.6, -0.12, 0.2);
    mat.surfSkin = toneVector(d.skinTone);
    const live = livingOf(src);
    mat.surfLive = v4(live, live, eyeLifeOf(src), faceCalmOf(src));
    if (flesh) { const r = faceRelief(geo); mat.surfDepth = r?.map ?? blanks.relief; mat.surfDepthAt = r?.at ?? v4(0, 0, 0, 0); }
    const [l, r] = face?.lids ?? [{ x: -0.032, y: 1.64, w: 0.012, h: 0.005 }, { x: 0.032, y: 1.64, w: 0.012, h: 0.005 }];
    mat.surfLidL = v4(l.x, l.y, 1 / l.w, 1 / l.h); mat.surfLidR = v4(r.x, r.y, 1 / r.w, 1 / r.h);
    const rims = d.lidRims as (Rim | null)[] | undefined;
    for (const [k, side, o] of [[0, 'L', l], [1, 'R', r]] as const) {
      const m = rims?.[k];
      mat[`surfRim${side}`] = m ? v4(m.x, m.y, m.bend, 1 / m.r) : v4(o.x, o.y + o.h, 0, 0);
      mat[`surfShut${side}`] = m ? v4(m.shutY, m.shutBend, 1, 0) : v4(o.y, 0, 0, 0);
    }

    const ew = src.userData?.eye_wet, dry = !live && typeof ew === 'number' && Number.isFinite(ew) ? 1 - Math.min(1, Math.max(0, ew)) : 0;
    mat.surfLook = v4(authored ? 0 : 1, authored ? 0 : d.surfStated ? 0.42 : 0.5, orc ? 0 : src.metalness ?? 0, d.eyeShell ? 0.5 : -1 - dry);
    const phys = src as THREE.MeshPhysicalMaterial, sheen = phys.sheen > 0 && phys.sheenColor ? phys.sheenColor.clone().multiplyScalar(phys.sheen) : null;
    const gloss = sheen ? Math.max(sheen.r, sheen.g, sheen.b) : 0;
    mat.surfSheen = gloss > 0.01 ? v4(sheen!.r / gloss, sheen!.g / gloss, sheen!.b / gloss, Math.min(1.3, 0.5 + gloss)) : v4(1, 1, 1, 0);
    if (!map && d.eyes) {
      const plain = c.r + c.g + c.b > 2.2 || (c.r === c.g && c.g === c.b && c.r > 0.4);
      mat.surfMap = plainIris(plain ? new THREE.Color(0.16, 0.09, 0.05) : c); mat.surfTint.set(1, 1, 1, 1);
    }
  } else {
    const known = d.hairLook as { mean: number; fill: number } | undefined, width = (map!.image as { width: number } | null)?.width ?? 1024;
    fillPack(mat, src, true, 0.8);
    const orc = hasControl(src.userData) && src.roughnessMap ? 1 : 0;
    if (orc) mat.surfPacked.z = 1;
    const drawn = strandsOf(geo);
    mat.surfStrands = drawn ?? blanks.strands;
    const core = drawn && edge ? cores.get(geo) : undefined;
    if (core) core.y = 2;
    mat.surfTune = v4(Math.min(src.alphaTest || 0.4, 0.4), drawn ? (core ? 2 : 1) : 0, control(src.userData, 'sheen'), orc);
    if (drawn && kind === 'hair') cores.set(geo, mat.surfTune);
    mat.surfScale = v4(width, known ? known.mean : -1, known?.fill ?? 0.2, src.roughnessMap || known ? 1 : 0);
  }
  if (sculpt) {
    const k = kind === 'body' ? look!.tone : look!.lash, tone = d.skinTone as { lum: number; g: number; b: number } | null | undefined;
    if (k) mat.surfSculpt = v4(k[0], k[1], k[2], 1);
    else if (kind !== 'body') mat.surfSculpt = v4(0.018, 0.012, 0.009, 1);
    else if (tone) { const u = tone.lum / (0.2126 + 0.7152 * tone.g + 0.0722 * tone.b); mat.surfSculpt = v4(u, u * tone.g, u * tone.b, 1); }
    else mat.surfSculpt = v4(0.5, 0.3, 0.22, 0);
    if (kind === 'body') {
      const G = look!.grain, u = 1 / look!.unit;
      mat.surfGrain = G ? v4(G[0], G[1], 1, 0) : v4(0, 0, 0, 0);
      mat.surfGrainAxes = G ? v4(G[2] * u, G[3] * u, G[4] * u, G[5] * u) : v4(0, 0, 0, 0);
    }
    if (kind === 'hair') lashCores.set(geo, mat.surfSculpt);
    if (kind === 'edge') { const core = lashCores.get(geo); if (core) core.w = 2; }
  }
  const g = graph;
  return { mat, key: `spec-player-${key}`, base: g.base, carry: g.carry, shared: kind === 'body', finish(base) {
    let done = finished.get(base);
    if (!done) finished.set(base, (done = g.finish(base)));
    Object.assign(mat, done);
    mat.vertexColors = false; mat.opacity = 1;
    mat.map = mat.normalMap = mat.roughnessMap = mat.metalnessMap = mat.aoMap = null;
    if (kind === 'layer') { blendOver(mat, THREE.OneFactor); mat.side = THREE.DoubleSide; mat.userData.weather = false; }
    else if (kind !== 'body') {
      mat.metalness = 0; mat.shadowSide = THREE.DoubleSide;
      mat.surfHair = STRAND;
      if (kind === 'fringe' || kind === 'edge') { blendOver(mat, THREE.SrcAlphaFactor); mat.alphaTest = 0.02; }
      else { mat.transparent = false; mat.depthWrite = true; mat.alphaTest = Math.min(src.alphaTest || 0.4, 0.4); }
    }
  } };
}

function hairGraph(tex: N, texel: N, kind: 'hair' | 'fringe' | 'edge', lashes = false): Omit<Graph, 'base'> {
  const soft = kind !== 'hair';
  const a = T.attribute('aSurf', 'vec4');
  const raw = T.varyingProperty('vec4', 'vFlow');
  const lash = lashes ? step(raw.w, -3) : null;
  const v = lash ? mix(raw, vec4(0, 0, 0, 0.8), lash) : raw;
  const len = T.length(v.xyz), strand = step(0.4, len);
  return {
    carry(turn) {
      const l = T.length(a.xyz), flow = vec4(T.transformNormalToView(turn(a.xyz.add(vec3(0, 1e-3, 0)))).mul(select(l.greaterThan(0.5), l, float(0))), a.w);
      raw.assign(lashes ? mix(flow, carryLash(a, faceCarry()?.x ?? float(0)), isLash(a)) : flow);
    },
    finish(c) {
      const nrm = T.normalViewGeometry, s = worn('surfScale', 'vec4'), pack = readPack(), tune = worn('surfTune', 'vec4');
      const px = T.uv().mul(s.x), lod = max(T.log2(max(max(T.length(px.dFdx()), T.length(px.dFdy())), 1)), 0);
      const fly = kind === 'edge' ? flyAt(len, v) : null, deep = fly ? mix(v.w, fly.open, fly.on) : v.w;
      const open = deep.mul(shellOpen(pack.ao, sat(tune.y))), shine = mix(float(1), clamp(float(1.65).sub(pack.rough.mul(1.08)), 0.55, 1.45), s.w).mul(tune.z.mul(mix(float(1), pack.metal.mul(2), tune.w)));
      const hair = cardSurface(texel, tex.sample(T.uv()).bias(3), worn('surfStrands', 'texture').sample(T.uv()), sat(tune.y), fly ? step((TUFT + SHELL) / 2, len).mul(fly.on.oneMinus()) : step((TUFT + SHELL) / 2, len), step((1 + TUFT) / 2, len).mul(step(len, (TUFT + SHELL) / 2)), max(s.y, 0), step(0, s.y), open, shine, lod, tune.x);
      const filled = c.a.mul(mix(float(1), min(lod, 5).mul(s.z).add(1), strand));
      const loose = fly && flyShade(fly, nrm, hair.lock.y.add(1));
      const cover = cardAlpha(kind, filled, c.a, lod, tune.x, strand, hair, step(1.5, tune.y), nrm);
      const alpha = fly && loose ? mix(cover, loose.alpha, fly.on) : cover;
      const width = lash ? lashWidth(raw) : null;
      return {
        colorNode: T.Fn(() => {
          const t = v.xyz.sub(nrm.mul(dot(v.xyz, nrm))).toVar();
          FLOW.assign(normalize(t.add(cross(nrm, vec3(0.31, 0.12, 0.94)).mul(1e-3))));
          STRAND.assign(strand); OPEN.assign(open);
          LIE.assign(vec2(sat(len.sub(CURL).div(1 - CURL)), hair.shine));
          SHIFT.assign(hair.shift); LOCK.assign(hair.lock);
          const rgb = cardColour(c.rgb.mul(mix(1, deep, 0.15)), hair, strand);
          const col = fly && loose ? rgb.mul(mix(float(1), loose.tone, fly.on)) : rgb;
          if (!lash) return vec4(col, alpha);
          const drawn = lashCover(raw, float(width).toVar(), lash), dye = worn('surfSculpt', 'vec4');
          const far = smoothstep(2.0, 2.5, T.positionView.z.negate());
          const own = kind === 'hair' ? drawn.alpha.mul(1.6).mul(mix(float(1), far, step(1.5, dye.w))) : kind === 'edge' ? drawn.alpha.mul(far.oneMinus()) : drawn.alpha;
          return vec4(mix(col, dye.xyz.mul(drawn.tone), lash), mix(alpha, own, lash));
        })(),
        normalNode: nrm, roughnessNode: mix(float(0.85), float(0.7), strand), metalnessNode: float(0), aoNode: mix(open, mix(float(0.4), float(1), open), strand),
        ...(soft ? {} : { maskShadowNode: texel.a.mul(worn('surfTint', 'vec4').w).greaterThan(0.55).and(strand.greaterThan(0.5)) }),
        receivedShadowPositionNode: liftShadow(strand.mul(0.035).add(0.005)),
      };
    } };
}

function bodyGraph(tex: N, dress: (t: N) => N, bumps: boolean): Graph {
  const a = T.attribute('aSurf', 'vec4'), sheen = worn('surfSheen', 'vec4'), tune = worn('surfTune', 'vec4');
  const is = (k: number) => step(abs(a.x.sub(k)), 0.5), kind = int(clamp(a.x.add(0.5), 0, 9)), row = KINDS.element(kind);
  const skinA = is(SURF.skin), eyeA = is(SURF.eye);
  const surf = T.varying(vec4(skinA, eyeA, mix(THROUGH.element(kind), a.y, skinA), a.z), 'vSurf');
  const weave = mix(a.y.oneMinus(), float(1), skinA).mul(tune.x), stated = step(0.01, sheen.w);
  const look4 = T.varying(vec4(row.x, mix(row.y, sheen.w, stated.mul(step(0.01, row.y))).mul(tune.z), row.z.mul(weave), row.w.mul(weave)), 'vKind');

  const extra = T.varyingProperty('vec4', 'vKind2');
  const clothAt = vec2(extra.z, extra.w.mul(step(0.01, surf.y).oneMinus()).mul(step(0.01, surf.x).oneMinus()));
  const head = carriedAt;
  const g = gaze(true), at = extra.zw.mul(step(0.01, surf.y)), e = eyeFrame(g, at), uv = T.uv(), scale = worn('surfScale', 'vec4');
  let seen: N = tex.sample(uv), under: N = null, across: N = null;
  if (bumps) {
    const ux = uv.dFdx(), uy = uv.dFdy();
    seen = tex.sample(uv.add(sunk(e, at, ux, uy, scale.y).mul(step(0.5, surf.y)))).grad(ux, uy);
    const shift = atlasShift(e, ux, uy, scale.y), move = refracted(e, at);
    under = deeperIris(tex, dress, uv, ux, uy, shift, move, at, surf.y);
    across = acrossIris(tex, dress, uv, ux, uy, atlasShift(e, ux, uy, scale.y, 0.12), move, at, surf.y);
  }
  const texel = seen, authored = dress(seen);
  return { base: authored, carry(turn, bent) {
    const lid = lidCarry();
    const carried = lid ? carryLid(lid, mix(worn('surfRimL', 'vec4'), worn('surfRimR', 'vec4'), step(0, T.positionGeometry.x))) : vec2(0, OFF_LID);
    extra.assign(vec4(mix(min(a.x, 7), float(SURF.hair), is(SURF.hair)), mix(a.w, float(0), eyeA), mix(mix(clothCarry(a, tune.x), carried, skinA), vec2(a.y, a.w), eyeA)));
    g.carry(turn); carryAt(bent ?? T.positionGeometry);
  }, finish(c) {
    const [skin, eye, thin] = [surf.x, surf.y, surf.z.mul(surf.x)], set = worn('surfLook', 'vec4'), pack = readPack(), face = worn('surfFace', 'vec4');
    const lidAt = mix(worn('surfLidL', 'vec4'), worn('surfLidR', 'vec4'), step(face.x, head.x));
    const f = head.sub(face.xyz), onFace = smoothstep(0.05, 0.1, f.z).oneMinus().mul(smoothstep(-0.13, -0.09, f.y)).mul(smoothstep(0.12, 0.16, f.y).oneMinus()).mul(smoothstep(0.07, 0.1, abs(f.x)).oneMinus());
    const onlySkin = smoothstep(0.9, 1, skin);
    const side = step(0, head.x), rimAt = mix(worn('surfRimL', 'vec4'), worn('surfRimR', 'vec4'), side), shutAt = mix(worn('surfShutL', 'vec4'), worn('surfShutR', 'vec4'), side);
    const eyelid = shutLid(head.xy.sub(lidAt.xy).mul(lidAt.zw), head.xy, extra.z.mul(onlySkin), mix(float(OFF_LID), extra.w, onlySkin), rimAt, shutAt, onFace, footprint(scale.y).mul(scale.y).mul(rimAt.w));
    const open = mix(surf.w.mul(pack.ao), max(surf.w.mul(pack.ao), 0.95), eyelid.cover.mul(0.85)), mane = sat(extra.x.sub(7.5)), fuzz = look4.y.mul(mix(float(1), pack.metal.mul(2), tune.w));
    const passes = mix(float(1), pack.metal, tune.w);
    const zone = oilZone(f, onFace);
    const pores = poreZone(f, head.xy.sub(lidAt.xy), onFace), back = nape(f).mul(skin);
    const cloth = clothSurface(extra.x, clothAt, head, mix(tune.z, sheen.w, stated).mul(mix(float(1), pack.metal.mul(2), tune.w)), pack.metal.mul(set.z), bumps);
    let grain: N = cloth.grain, slope: N = null, rvar: N = float(0), pits: N = float(1);
    if (bumps) {
      const layer = int(min(extra.x, 7).add(0.5)), far = smoothstep(2, 6, T.positionView.z.negate()).oneMinus();
      const m = T.texture(microTex(), uv.mul(look4.x.mul(scale.x))).depth(layer);
      const on = far.mul(min(tune.x, 1)).mul(eye.add(mane).oneMinus()).max(0);
      const relief = mix(float(1), pores, skin);
      grain = m.z.sub(0.5).mul(look4.w).mul(far).mul(mane.oneMinus()).mul(relief);
      slope = m.xy.sub(0.5).mul(2).mul(look4.z.mul(far)).mul(mane.oneMinus()).mul(skin.mul(0.5).add(1)).mul(relief).mul(back.oneMinus());
      const broken = skinBreakup(m, microTex(), uv.mul(scale.x), on);
      rvar = mix(m.z.sub(0.5).mul(-0.12).add(m.w.sub(0.5).mul(0.06)).mul(on), broken.shift, skin);
      pits = broken.through;
      grain = mix(grain, cloth.grain, cloth.on); slope = slope.mul(cloth.on.oneMinus()); rvar = rvar.mul(cloth.on.oneMinus());
    }
    const live = sat(worn('surfLive', 'vec4').x);
    const lids = lidsOf(head, lidAt, face.x, scale.y, footprint(scale.y));
    const sparkle = sat(worn('surfLive', 'vec4').z);
    lids.tear = lids.tear.mul(max(live.mul(-0.85).add(1), sparkle.mul(0.5)));

    const raw = worn('surfRelief', 'texture').sample(uv).xy.mul(2).sub(1);
    const nm = raw.mul(mix(float(1), pores, skin.mul(onFace))).mul(scale.zw).mul(eyelid.cover.mul(-0.5).add(1)).mul(back.mul(-0.5).add(1));
    const bent = clothFolds(nm.mul(mane.mul(-0.5).add(1)), cloth);
    const map = (xy: N): N => T.normalMap(vec3(xy, max(float(1).sub(dot(xy, xy)), 0.02).sqrt()).mul(0.5).add(0.5));
    const nrm = clothBump(map(slope ? bent.add(slope.mul(eyelid.cover.mul(-0.4).add(1))) : bent), cloth);
    const r0 = select(extra.y.greaterThan(0.01), extra.y, mix(pack.rough, max(pack.rough, set.y), skin));
    const alb0 = max(c.rgb, 0), pale = paleness(alb0), flesh = fleshy(alb0);
    const satin = skinRoughness(r0, pale, flesh, open, zone, passes);
    const lidLevel = max(T.log2(float(0.001).div(max(scale.x, 0.01)).mul(2048)), 0);
    const pore = bumps ? T.texture(microTex(), head.xy.mul(look4.x)).depth(int(SURF.skin)).level(1).z.sub(0.5).mul(0.08).mul(smoothstep(0.4, 1.2, T.positionView.z.negate()).oneMinus()) : float(0);
    return {
      colorNode: T.Fn(() => {
        const lived0 = mix(c.rgb, livingSkin(authored.rgb, c.rgb, worn('surfSkin', 'vec4'), f, head.xy.sub(lidAt.xy), passes), skin.mul(live.mul(-0.6).add(1)));
        const lived1 = vec3(lived0).toVar();
        T.If(back.greaterThan(0.01), () => { lived1.assign(napeColour(lived0, authored.rgb, worn('surfSkin', 'vec4'), f, back).mul(napeGrain(f).mul(back).mul(0.1).mul(smoothstep(1, 2.5, T.positionView.z.negate()).oneMinus()).add(1))); });
        const lived = mix(lived1, lived1.mul(vec3(1.0, 0.78, 0.76)), waterline(head, lidAt, onFace, footprint(scale.y).mul(scale.y)).mul(skin).mul(eyelid.closing.oneMinus()).mul(0.6));
        clothSet(cloth);
        SKIN.assign(skin); EYE.assign(eye); FUZZ.assign(mix(fuzz, float(0.15), mane)); MANE.assign(mane.mul(min(tune.z, 1.5)));
        THIN.assign(sat(thin.sub(0.15).div(0.85)).mul(passes));
        SCATTER.assign(tune.y.mul(mix(float(0.35), float(1), passes))); OPEN.assign(open); WEFT.assign(surf.z.mul(skin.oneMinus()));
        SOFT.assign(safeNorm(mix(T.normalViewGeometry, map(nm), 0.7))); PITS.assign(pits.mul(skinSheen(tune.z, passes)));
        const fall = safeNorm(vec3(f.x, f.y.sub(0.16), f.z.sub(0.12)));
        const down = e.r.mul(fall.x).add(e.u.mul(fall.y)).sub(e.f.mul(fall.z));
        FLOW.assign(safeNorm(down.sub(T.normalViewGeometry.mul(dot(down, T.normalViewGeometry)))));
        SHIFT.assign(clamp(lum(alb0).sqrt().sub(0.3).mul(1.5), -0.25, 0.25));
        maneSurface(tex, texel.rgb, mane, SHIFT);
        const seen = placeEye(e, at, lids.at, scale.y, lidAt.w, bumps);
        EYE_RIGHT.assign(e.r); EYE_UP.assign(e.u); EYE_AT.assign(vec4(seen.at, seen.iris, smoothstep(set.w.sub(0.05), set.w.add(0.05), e.d).mul(min(set.w.add(2), 1))));
        EYE_LID.assign(vec2(lids.lid.mul(mix(float(1), surf.w, set.x.oneMinus().mul(0.5))), lids.tear));
        const plain = vec3(lived.mul(grain.add(1))).toVar();
        T.If(eyelid.cover.greaterThan(0.01), () => {
          const dye = clamp(c.rgb.div(max(authored.rgb, 1e-3)), 0.5, 2);
          plain.assign(lidColour(plain, max(dress(tex.sample(uv).level(lidLevel)).rgb, 0).mul(dye), worn('surfSkin', 'vec4'), eyelid, pore));
        });
        const alb = plain, fibre = mix(vec3(lum(alb)), alb, 0.75).sqrt();
        FIBRE.assign(mix(fibre, sheen.xyz.mul(max(lum(fibre), 0.25)), stated.mul(0.5)));
        const out = vec3(alb).toVar();
        IRIS_RELIEF.assign(0);
        T.If(eye.greaterThan(0.01), () => {
          const iris = under ? mix(irisLayers(max(alb, 0), under, across, seen.at, EYE_OPEN.w), max(alb, 0), sparkle) : max(alb, 0);
          out.assign(mix(alb, calmWhite(rimmed(seatedColour(iris, seen.at, seen.d, seen.iris, face.w, lids, EYE_OPEN.w), max(alb, 0), seen.at, face.w, sparkle), seen.at, sparkle), eye));
        });
        return vec4(out, 1);
      })(),
      roughnessNode: clamp(mix(mix(mix(clothRoughness(r0, cloth), satin, skin).add(rvar).max(mane.mul(0.72)), float(0.3), wetMargin(head, lidAt, onFace).mul(skin).mul(eyelid.closing.oneMinus()).mul(0.6).mul(live.oneMinus())), filmRoughness(e.d), eye), 0.05, 1),
      metalnessNode: pack.metal.mul(set.z).mul(skin.oneMinus()),
      aoNode: mix(open, float(1), eye.mul(0.3)),
      normalNode: normalize(mix(nrm, meniscus(e.coat, e.u, lids.tear), eye)),
      receivedShadowPositionNode: liftShadow(skin.mul(thin.mul(0.03).add(0.015)).add(0.012)).add(keyLight.mul(thin.mul(0.04))),
    };
  } };
}

const reliefOf = (uv: N): N => worn('surfRelief', 'texture').sample(uv).xy.mul(2).sub(1);
const bentBy = (xy: N): N => T.normalMap(vec3(xy, max(float(1).sub(dot(xy, xy)), 0.02).sqrt()).mul(0.5).add(0.5));
const kindOf = (a: N): N => int(clamp(a.x.add(0.5), 0, 9));
const isKind = (a: N, k: number): N => step(abs(a.x.sub(k)), 0.5);

function clothGraph(tex: N, dress: (t: N) => N, bumps: boolean): Graph {
  const a = T.attribute('aSurf', 'vec4'), sheen = worn('surfSheen', 'vec4'), tune = worn('surfTune', 'vec4'), kind = kindOf(a), row = KINDS.element(kind);
  const stated = step(0.01, sheen.w), head = carriedAt, uv = T.uv(), authored = dress(tex.sample(uv));
  const surf = T.varying(vec4(THROUGH.element(kind), mix(row.y, sheen.w, stated.mul(step(0.01, row.y))).mul(tune.z), mix(tune.z, sheen.w, stated), a.z), 'vSurf');
  const extra = T.varying(vec4(a.x, a.w, clothCarry(a, tune.x)), 'vKind2');
  return { base: authored, carry(_turn, bent) { carryAt(bent ?? T.positionGeometry); carryGaze(vec3(0, 0, -1)); }, finish(c) {
    const pack = readPack(), scale = worn('surfScale', 'vec4'), open = surf.w.mul(pack.ao), gain = mix(float(1), pack.metal.mul(2), tune.w);
    const cloth = clothSurface(extra.x, extra.zw, head, surf.z.mul(gain), float(0), bumps, true);
    const r0 = select(extra.y.greaterThan(0.01), extra.y, pack.rough);
    return {
      colorNode: T.Fn(() => { clothSet(cloth); FUZZ.assign(surf.y.mul(gain)); OPEN.assign(open); WEFT.assign(surf.x); return vec4(c.rgb.mul(cloth.grain.add(1)), 1); })(),
      roughnessNode: clamp(clothRoughness(r0, cloth), 0.05, 1),
      metalnessNode: float(0),
      aoNode: open,
      normalNode: normalize(clothBump(bentBy(clothFolds(reliefOf(uv).mul(scale.zw), cloth)), cloth)),
      receivedShadowPositionNode: liftShadow(float(0.012)),
    };
  } };
}

function denimGraph(tex: N, dress: (t: N) => N, bumps: boolean): Graph {
  const a = T.attribute('aSurf', 'vec4'), sheen = worn('surfSheen', 'vec4'), tune = worn('surfTune', 'vec4'), kind = kindOf(a), row = KINDS.element(kind);
  const stated = step(0.01, sheen.w), head = carriedAt, uv = T.uv(), authored = dress(tex.sample(uv));
  const surf = T.varying(vec4(THROUGH.element(kind), mix(row.y, sheen.w, stated.mul(step(0.01, row.y))).mul(tune.z), mix(tune.z, sheen.w, stated), a.z), 'vSurf');
  const extra = T.varying(vec4(a.x, a.w, clothCarry(a, tune.x)), 'vKind2');
  return { base: authored, carry(_turn, bent) { carryAt(bent ?? T.positionGeometry); carryGaze(vec3(0, 0, -1)); }, finish(c) {
    const pack = readPack(), scale = worn('surfScale', 'vec4'), open = surf.w.mul(pack.ao), gain = mix(float(1), pack.metal.mul(2), tune.w);
    const twill = denimSurface(extra.x, head, bumps), off = twill.on.oneMinus();
    const cloth = clothSurface(extra.x, vec2(extra.z, extra.w.mul(off)), head, surf.z.mul(gain), float(0), bumps, true);
    const r0 = select(extra.y.greaterThan(0.01), extra.y, pack.rough);
    const nm = reliefOf(uv).mul(scale.zw);
    return {
      colorNode: T.Fn(() => {
        clothSet(cloth); DENIM.assign(twill.on);
        FUZZ.assign(surf.y.mul(gain)); OPEN.assign(open); WEFT.assign(surf.x);
        return vec4(denimColour(c.rgb.mul(cloth.grain.add(1)), twill.read(), authored.rgb), 1);
      })(),
      roughnessNode: mix(clamp(clothRoughness(r0, cloth), 0.05, 1), float(1), twill.on),
      metalnessNode: float(0),
      aoNode: open,
      normalNode: normalize(twill.bump(clothBump(bentBy(clothFolds(nm, cloth)), cloth))),
      receivedShadowPositionNode: liftShadow(float(0.012)),
    };
  } };
}

const sculptedLid = (extra: N, onlySkin: N) => closedLid(vec4(extra.x.mul(onlySkin), extra.y, extra.z, extra.w.mul(onlySkin)), carried()[0].mul(onlySkin));
function leanLid(n: N, closed: ClosedLid | null, up: N = upView()): N {
  if (!closed) return n;
  const g = T.normalViewGeometry;
  return safeNorm(n.add(safeNorm(up.sub(g.mul(dot(up, g)))).mul(closed.lean)));
}
function paintClosed(out: N, closed: ClosedLid, c: N, authored: N, tex: N, dress: (t: N) => N, uv: N, scale: N) {
  const lidLevel = max(T.log2(float(0.003).div(max(scale.x, 0.01)).mul(2048)), 0);
  out.assign(creased(out, closed.crease));
  T.If(closed.shut.greaterThan(0.05).and(abs(closed.h).lessThan(0.022)).and(abs(closed.s.sub(0.5)).lessThan(1.1)), () => {
    const dye = clamp(c.rgb.div(max(authored.rgb, 1e-3)), 0.5, 2);
    const tone = worn('surfSculpt', 'vec4');
    const G = worn('surfGrain', 'vec4'), A = worn('surfGrainAxes', 'vec4'), q = grainAt(closed);
    const at = G.xy.add(A.xy.mul(q.x)).add(A.zw.mul(q.y));
    const fine = lum(tex.sample(at).level(0.5).rgb), broad = lum(tex.sample(at).level(4).rgb);
    const grainOf = mix(float(1), clamp(fine.div(max(broad, 1e-3)), 0.85, 1.15), G.z.mul(smoothstep(1.5, 3, T.positionView.z.negate()).oneMinus()));
    out.assign(lidSkin(out, max(dress(tex.sample(uv).level(lidLevel)).rgb, 0).mul(dye), vec4(tone.xyz.mul(dye), tone.w), closed, grainOf));
  });
}

function skinGraph(tex: N, dress: (t: N) => N, bumps: boolean, face: boolean, sculpt = false): Graph {
  const a = T.attribute('aSurf', 'vec4'), tune = worn('surfTune', 'vec4'), kind = kindOf(a), row = KINDS.element(kind), skinA = isKind(a, SURF.skin);
  const uv = T.uv(), scale = worn('surfScale', 'vec4'), authored = dress(tex.sample(uv)), head = carriedAt;
  const surf = T.varying(vec4(skinA, row.x, a.y, a.z), 'vSurf'), look4 = T.varying(vec4(row.z.mul(tune.x), row.w.mul(tune.x), a.w, a.x), 'vKind');
  const extra = face ? T.varyingProperty('vec4', 'vKind2') : null;
  return { base: authored, carry(_turn, bent) {
    if (sculpt) extra.assign(faceCarry() ?? vec4(0, 0, 0.03, 0));
    else if (face) {
      const lid = lidCarry();
      const carried = lid ? carryLid(lid, mix(worn('surfRimL', 'vec4'), worn('surfRimR', 'vec4'), step(0, T.positionGeometry.x))) : vec2(0, OFF_LID);
      extra.assign(vec4(carried, 0, 0));
    }
    carryAt(bent ?? T.positionGeometry);
  }, finish(c) {
    const skin = face ? surf.x : float(1), thin = surf.z.mul(skin), set = worn('surfLook', 'vec4'), pack = readPack();
    const passes = mix(float(1), pack.metal, tune.w), at = worn('surfFace', 'vec4'), f = head.sub(at.xyz);
    const lidAt = mix(worn('surfLidL', 'vec4'), worn('surfLidR', 'vec4'), step(at.x, head.x));
    const onFace = smoothstep(0.05, 0.1, f.z).oneMinus().mul(smoothstep(-0.13, -0.09, f.y)).mul(smoothstep(0.12, 0.16, f.y).oneMinus()).mul(smoothstep(0.07, 0.1, abs(f.x)).oneMinus());
    const onlySkin = smoothstep(0.9, 1, skin), side = step(0, head.x), rimAt = mix(worn('surfRimL', 'vec4'), worn('surfRimR', 'vec4'), side), shutAt = mix(worn('surfShutL', 'vec4'), worn('surfShutR', 'vec4'), side);
    const px = footprint(scale.y).mul(scale.y);
    const closed = sculpt ? sculptedLid(extra, onlySkin) : null;
    const plainLid = face && !closed ? shutLid(head.xy.sub(lidAt.xy).mul(lidAt.zw), head.xy, extra.x.mul(onlySkin), mix(float(OFF_LID), extra.y, onlySkin), rimAt, shutAt, onFace, px.mul(rimAt.w)) : null;
    const eyelid = closed ?? plainLid;
    const open = closed ? lidOpen(surf.w.mul(pack.ao), closed) : eyelid ? mix(surf.w.mul(pack.ao), max(surf.w.mul(pack.ao), 0.95), eyelid.cover.mul(0.85)) : surf.w.mul(pack.ao);
    const lean = (n: N): N => leanLid(n, closed);
    const zone = face ? oilZone(f, onFace) : float(0), pores = face ? poreZone(f, head.xy.sub(lidAt.xy), onFace) : float(0.7), back = face ? nape(f).mul(skin) : float(0);
    let grain: N = float(0), slope: N = null, rvar: N = float(0), pits: N = float(1);
    if (bumps) {
      const far = smoothstep(2, 6, T.positionView.z.negate()).oneMinus(), on = far.mul(min(tune.x, 1)).max(0);
      const m = T.texture(microTex(), uv.mul(surf.y.mul(scale.x))).depth(int(look4.w.add(0.5)));
      const relief = face ? mix(float(1), pores, skin) : pores;
      grain = m.z.sub(0.5).mul(look4.y).mul(far).mul(relief);
      slope = m.xy.sub(0.5).mul(2).mul(look4.x.mul(far)).mul(skin.mul(0.5).add(1)).mul(relief);
      if (face) slope = slope.mul(back.oneMinus()).mul(eyelid!.cover.mul(closed ? -0.8 : -0.4).add(1));
      if (closed) grain = grain.mul(closed.cover.oneMinus());
      const broken = skinBreakup(m, microTex(), uv.mul(scale.x), on);
      rvar = face ? mix(m.z.sub(0.5).mul(-0.12).add(m.w.sub(0.5).mul(0.06)).mul(on), broken.shift, skin) : broken.shift;
      pits = broken.through;
    }
    const live = sat(worn('surfLive', 'vec4').x);
    const nm = face ? reliefOf(uv).mul(mix(float(1), pores, skin.mul(onFace))).mul(scale.zw).mul(eyelid!.cover.mul(closed ? -0.9 : -0.5).add(1)).mul(back.mul(-0.5).add(1)) : reliefOf(uv).mul(scale.zw);
    const r0 = select(look4.z.greaterThan(0.01), look4.z, mix(pack.rough, max(pack.rough, set.y), skin));
    const alb0 = max(c.rgb, 0), satin = skinRoughness(r0, paleness(alb0), fleshy(alb0), open, zone, passes);
    const rough = (face ? mix(r0, satin, skin) : satin).add(rvar);
    return {
      colorNode: T.Fn(() => {
        let lived: N = c.rgb;
        if (eyelid) {
          const lived0 = mix(c.rgb, livingSkin(authored.rgb, c.rgb, worn('surfSkin', 'vec4'), f, head.xy.sub(lidAt.xy), passes), skin.mul(live.mul(-0.6).add(1)));
          const lived1 = vec3(lived0).toVar();
          T.If(back.greaterThan(0.01), () => { lived1.assign(napeColour(lived0, authored.rgb, worn('surfSkin', 'vec4'), f, back).mul(napeGrain(f).mul(back).mul(0.1).mul(smoothstep(1, 2.5, T.positionView.z.negate()).oneMinus()).add(1))); });
          lived = mix(lived1, lived1.mul(vec3(1.0, 0.78, 0.76)), waterline(head, lidAt, onFace, px).mul(skin).mul(eyelid.closing.oneMinus()).mul(0.6));
        }
        SKIN.assign(skin); THIN.assign(sat(thin.sub(0.15).div(0.85)).mul(passes));
        SCATTER.assign(tune.y.mul(mix(float(0.35), float(1), passes))); OPEN.assign(open);
        SOFT.assign(lean(safeNorm(mix(T.normalViewGeometry, bentBy(nm), 0.7)))); PITS.assign(pits.mul(skinSheen(tune.z, passes)));
        const out = vec3(lived.mul(grain.add(1))).toVar();
        if (closed) paintClosed(out, closed, c, authored, tex, dress, uv, scale);
        else if (plainLid) {
          const lidLevel = max(T.log2(float(0.001).div(max(scale.x, 0.01)).mul(2048)), 0);
          const pore = bumps ? T.texture(microTex(), head.xy.mul(surf.y)).depth(int(SURF.skin)).level(1).z.sub(0.5).mul(0.08).mul(smoothstep(0.4, 1.2, T.positionView.z.negate()).oneMinus()) : float(0);
          T.If(plainLid.cover.greaterThan(0.01), () => {
            const dye = clamp(c.rgb.div(max(authored.rgb, 1e-3)), 0.5, 2);
            out.assign(lidColour(out, max(dress(tex.sample(uv).level(lidLevel)).rgb, 0).mul(dye), worn('surfSkin', 'vec4'), plainLid, pore));
          });
        }
        return vec4(out, 1);
      })(),
      roughnessNode: clamp(eyelid ? mix(rough, float(0.3), wetMargin(head, lidAt, onFace).mul(skin).mul(eyelid.closing.oneMinus()).mul(0.6).mul(live.oneMinus())) : rough, 0.05, 1),
      metalnessNode: float(0),
      aoNode: open,
      normalNode: normalize(lean(bentBy(slope ? nm.add(slope) : nm))),
      receivedShadowPositionNode: liftShadow(skin.mul(thin.mul(0.03).add(0.015)).add(0.012)).add(keyLight.mul(thin.mul(0.04))),
    };
  } };
}

function fleshGraph(tex: N, dress: (t: N) => N, bumps: boolean, sculpt = false): Graph {
  const a = T.attribute('aSurf', 'vec4'), tune = worn('surfTune', 'vec4'), row = KINDS.element(kindOf(a)), skinA = isKind(a, SURF.skin);
  const uv = T.uv(), scale = worn('surfScale', 'vec4'), authored = dress(tex.sample(uv)), head = carriedAt;
  const surf = T.varying(vec4(skinA, row.x, a.y, a.z), 'vSurf'), look4 = T.varying(vec4(row.z.mul(tune.x), row.w.mul(tune.x), a.w, a.x), 'vKind');
  const extra = T.varyingProperty('vec4', 'vKind2'), g = gaze(true);
  return { base: authored, carry(turn, bent) {
    if (sculpt) extra.assign(faceCarry() ?? vec4(0, 0, 0.03, 0));
    else {
      const lid = lidCarry();
      const carried = lid ? carryLid(lid, mix(worn('surfRimL', 'vec4'), worn('surfRimR', 'vec4'), step(0, T.positionGeometry.x))) : vec2(0, OFF_LID);
      extra.assign(vec4(carried, 0, 0));
    }
    g.carry(turn);
    carryAt(bent ?? T.positionGeometry);
  }, finish(c) {
    const skin = surf.x, thin = surf.z.mul(skin), set = worn('surfLook', 'vec4'), pack = readPack();
    const passes = mix(float(1), pack.metal, tune.w), at = worn('surfFace', 'vec4'), f = head.sub(at.xyz);
    const lidAt = mix(worn('surfLidL', 'vec4'), worn('surfLidR', 'vec4'), step(at.x, head.x)), eye = head.xy.sub(lidAt.xy);
    const onFace = smoothstep(0.05, 0.1, f.z).oneMinus().mul(smoothstep(-0.13, -0.09, f.y)).mul(smoothstep(0.12, 0.16, f.y).oneMinus()).mul(smoothstep(0.07, 0.1, abs(f.x)).oneMinus());
    const onlySkin = smoothstep(0.9, 1, skin), side = step(0, head.x), rimAt = mix(worn('surfRimL', 'vec4'), worn('surfRimR', 'vec4'), side), shutAt = mix(worn('surfShutL', 'vec4'), worn('surfShutR', 'vec4'), side);
    const px = footprint(scale.y).mul(scale.y);
    const closed = sculpt ? sculptedLid(extra, onlySkin) : null;
    const plainLid = closed ? null : shutLid(eye.mul(lidAt.zw), head.xy, extra.x.mul(onlySkin), mix(float(OFF_LID), extra.y, onlySkin), rimAt, shutAt, onFace, px.mul(rimAt.w));
    const eyelid = (closed ?? plainLid)!;
    const rel = readRelief(worn('surfDepth', 'texture'), worn('surfDepthAt', 'vec4'), head), fr = headFrame(g.ahead, g.up), relOn = rel.on.mul(onlySkin);
    const o = socketOpen(surf.w.mul(pack.ao).mul(mix(float(1), mix(float(1), rel.open, 0.5), relOn)), head, lidAt, onFace.mul(skin));
    const open = closed ? lidOpen(o, closed) : mix(o, max(o, 0.95), eyelid.cover.mul(0.85));
    const lean = (n: N): N => leanLid(n, closed, g.up);
    const zone = sebum(f, onFace), pores = max(poreZone(f, eye, onFace), 0.5), back = nape(f).mul(skin);
    let grain: N = float(0), slope: N = null, rvar: N = float(0), pits: N = float(1);
    if (bumps) {
      const far = smoothstep(2, 6, T.positionView.z.negate()).oneMinus(), on = far.mul(min(tune.x, 1)).max(0);
      const m = T.texture(microTex(), uv.mul(surf.y.mul(scale.x).mul(0.6))).depth(int(look4.w.add(0.5)));
      const relief = mix(float(1), pores, skin);
      grain = m.z.sub(0.5).mul(look4.y).mul(far).mul(relief);
      slope = m.xy.sub(0.5).mul(2).mul(look4.x.mul(far)).mul(1.6).mul(relief).mul(back.oneMinus()).mul(eyelid.cover.mul(closed ? -0.8 : -0.4).add(1));
      if (closed) grain = grain.mul(closed.cover.oneMinus());
      const broken = skinBreakup(m, microTex(), uv.mul(scale.x), on);
      rvar = broken.shift.mul(0.6).mul(skin);
      pits = mix(float(1), broken.through, 0.6);
    }
    const dry = sat(worn('surfLive', 'vec4').w);
    const nm = reliefOf(uv).mul(scale.zw).mul(dry.mul(0.3).add(1)).mul(eyelid.cover.mul(closed ? -0.9 : -0.5).add(1)).mul(back.mul(-0.5).add(1));
    const r0 = select(look4.z.greaterThan(0.01), look4.z, mix(pack.rough, max(pack.rough, set.y), skin));
    const ridge = bridge(f, onFace).mul(skin);
    const rough = fleshRoughness(r0, fleshy(max(c.rgb, 0)), open, zone.mul(dry.mul(-0.5).add(1)), passes).add(rvar.mul(dry.add(1))).add(ridge.mul(0.12)).add(dry.mul(0.1));
    return {
      colorNode: T.Fn(() => {
        const lived0 = mix(c.rgb, complexion(authored.rgb, c.rgb, worn('surfSkin', 'vec4'), f, eye), skin);
        const lived1 = vec3(lived0).toVar();
        T.If(back.greaterThan(0.01), () => { lived1.assign(napeColour(lived0, authored.rgb, worn('surfSkin', 'vec4'), f, back).mul(napeGrain(f).mul(back).mul(0.1).mul(smoothstep(1, 2.5, T.positionView.z.negate()).oneMinus()).add(1))); });
        const lived = mix(lived1, lived1.mul(vec3(1.0, 0.78, 0.76)), waterline(head, lidAt, onFace, px).mul(skin).mul(eyelid.closing.oneMinus()).mul(0.6));
        SKIN.assign(skin); THIN.assign(sat(thin.sub(0.15).div(0.85)).mul(passes));
        SCATTER.assign(tune.y.mul(mix(float(0.35), float(1), passes))); OPEN.assign(open);
        SOFT.assign(lean(safeNorm(mix(T.normalViewGeometry, bentBy(nm), 0.3)))); PITS.assign(pits.mul(skinSheen(tune.z, passes)).mul(ridge.mul(-0.45).add(1)).mul(dry.mul(-0.4).add(1)));
        FORM.assign(closed ? lean(safeNorm(mix(T.normalViewGeometry, fr.out(rel.form), relOn.mul(closed.cover.oneMinus()).mul(min(abs(closed.crease).mul(2), 1).oneMinus())))) : safeNorm(mix(T.normalViewGeometry, fr.out(rel.form), relOn)));
        const own = float(1).toVar(), Lh = fr.into(T.cameraViewMatrix.mul(vec4(keyLight, 0)).xyz).toVar();
        T.If(relOn.greaterThan(0.01).and(T.positionView.z.greaterThan(-8)), () => { own.assign(mix(float(1), rel.reach(Lh), relOn.mul(0.85).mul(eyelid.cover.oneMinus()))); });
        OWN.assign(own);
        GLOSS.assign(clamp(mix(rough, float(0.3), wetMargin(head, lidAt, onFace).mul(eyelid.closing.oneMinus()).mul(0.5)), 0.2, 1));
        const out = vec3(lived.mul(grain.add(1))).toVar();
        if (closed) paintClosed(out, closed, c, authored, tex, dress, uv, scale);
        else if (plainLid) {
          const lidLevel = max(T.log2(float(0.001).div(max(scale.x, 0.01)).mul(2048)), 0);
          const pore = bumps ? T.texture(microTex(), head.xy.mul(surf.y)).depth(int(SURF.skin)).level(1).z.sub(0.5).mul(0.08).mul(smoothstep(0.4, 1.2, T.positionView.z.negate()).oneMinus()) : float(0);
          T.If(plainLid.cover.greaterThan(0.01), () => {
            const dye = clamp(c.rgb.div(max(authored.rgb, 1e-3)), 0.5, 2);
            out.assign(lidColour(out, max(dress(tex.sample(uv).level(lidLevel)).rgb, 0).mul(dye), worn('surfSkin', 'vec4'), plainLid, pore));
          });
        }
        return vec4(out, 1);
      })(),
      roughnessNode: clamp(mix(r0, max(rough, 0.7), skin), 0.05, 1),
      metalnessNode: float(0),
      aoNode: open,
      normalNode: normalize(lean(bentBy(slope ? nm.add(slope) : nm))),
      receivedShadowPositionNode: liftShadow(skin.mul(thin.mul(0.03).add(0.015)).add(0.012)).add(keyLight.mul(thin.mul(0.04))),
    };
  } };
}

function mixedGraph(tex: N, dress: (t: N) => N): Graph {
  const a = T.attribute('aSurf', 'vec4'), sheen = worn('surfSheen', 'vec4'), tune = worn('surfTune', 'vec4'), kind = kindOf(a), row = KINDS.element(kind);
  const skinA = isKind(a, SURF.skin), stated = step(0.01, sheen.w), uv = T.uv(), scale = worn('surfScale', 'vec4'), seen = tex.sample(uv), authored = dress(seen);
  const g = gaze(true), head = carriedAt;
  const surf = T.varying(vec4(skinA, sat(isKind(a, SURF.hair)), mix(THROUGH.element(kind), a.y, skinA), a.z), 'vSurf');
  const extra = T.varying(vec4(min(a.x, 7), a.w, mix(tune.z, sheen.w, stated), mix(row.y, sheen.w, stated.mul(step(0.01, row.y))).mul(tune.z)), 'vKind2');
  return { base: authored, carry(turn, bent) { g.carry(turn); carryAt(bent ?? T.positionGeometry); }, finish(c) {
    const [skin, mane, thin] = [surf.x, surf.y, surf.z.mul(surf.x)], set = worn('surfLook', 'vec4'), pack = readPack(), at = worn('surfFace', 'vec4');
    const lidAt = mix(worn('surfLidL', 'vec4'), worn('surfLidR', 'vec4'), step(at.x, head.x)), f = head.sub(at.xyz);
    const gain = mix(float(1), pack.metal.mul(2), tune.w), passes = mix(float(1), pack.metal, tune.w), open = surf.w.mul(pack.ao);
    const cloth = clothSurface(extra.x, vec2(0), head, extra.z.mul(gain), float(0), false);
    const nm = reliefOf(uv).mul(scale.zw), nrm = bentBy(clothFolds(nm.mul(mane.mul(-0.5).add(1)), cloth));
    const r0 = select(extra.y.greaterThan(0.01), extra.y, mix(pack.rough, max(pack.rough, set.y), skin));
    const alb0 = max(c.rgb, 0), satin = skinRoughness(r0, paleness(alb0), fleshy(alb0), open, float(0), passes);
    return {
      colorNode: T.Fn(() => {
        const out = vec3(c.rgb).toVar();
        T.If(skin.greaterThan(0.01).and(f.y.greaterThan(-0.25)), () => {
          out.assign(mix(c.rgb, livingSkin(authored.rgb, c.rgb, worn('surfSkin', 'vec4'), f, head.xy.sub(lidAt.xy), passes), skin.mul(sat(worn('surfLive', 'vec4').x).mul(-0.6).add(1))));
        });
        clothSet(cloth);
        SKIN.assign(skin); FUZZ.assign(mix(extra.w.mul(gain), float(0.15), mane)); MANE.assign(mane.mul(min(tune.z, 1.5)));
        THIN.assign(sat(thin.sub(0.15).div(0.85)).mul(passes));
        SCATTER.assign(tune.y.mul(mix(float(0.35), float(1), passes))); OPEN.assign(open); WEFT.assign(surf.z.mul(skin.oneMinus()));
        SOFT.assign(safeNorm(mix(T.normalViewGeometry, bentBy(nm), 0.7))); PITS.assign(skinSheen(tune.z, passes));
        const e = eyeFrame(g, vec2(0)), fall = safeNorm(vec3(f.x, f.y.sub(0.16), f.z.sub(0.12)));
        const down = e.r.mul(fall.x).add(e.u.mul(fall.y)).sub(e.f.mul(fall.z));
        FLOW.assign(safeNorm(down.sub(T.normalViewGeometry.mul(dot(down, T.normalViewGeometry)))));
        SHIFT.assign(clamp(lum(alb0).sqrt().sub(0.3).mul(1.5), -0.25, 0.25));
        maneSurface(tex, seen.rgb, mane, SHIFT);
        return vec4(out, 1);
      })(),
      roughnessNode: clamp(mix(clothRoughness(r0, cloth), satin, skin).max(mane.mul(0.72)), 0.05, 1),
      metalnessNode: float(0),
      aoNode: open,
      normalNode: normalize(nrm),
      receivedShadowPositionNode: liftShadow(skin.mul(thin.mul(0.03).add(0.015)).add(0.012)).add(keyLight.mul(thin.mul(0.04))),
    };
  } };
}

class CrowdLighting extends THREE.PhysicalLightingModel {
  override direct(input: N, builder: N) {
    const { lightDirection: L, lightColor: C, reflectedLight: R } = input;
    const n = T.normalView, V = T.positionViewDirection, alb = T.diffuseContribution, nl = dot(n, L).toVar(), cavity = mix(1, OPEN, 0.45).toVar();
    const woven = crowdCloth(FUZZ), fuzz = FUZZ.mul(woven.oneMinus());
    super.direct({ ...input, lightColor: C.mul(FUZZ.mul(-0.06).add(1)).mul(cavity).mul(SKIN.oneMinus()).mul(woven.oneMinus()) }, builder);
    crowdClothDirect(L, C, R, n, V, alb, OPEN, FUZZ);
    const pale = paleness(alb), lit = spread(vec3(nl), vec3(0.48, 0.17, 0.11).mul(pale.mul(0.45).add(0.55)).add(0.015));
    const h = normalize(L.add(V)), nh = sat(dot(n, h)), nv = max(dot(n, V), 0.08), l1 = sat(nl.add(0.15).div(1.15));
    const sheen = pow(max(float(1).sub(nh.mul(nh)), 1e-4), 2.2).mul(0.9).div(l1.add(nv).sub(l1.mul(nv)).mul(4).add(0.4)).mul(l1);
    const spill = max(sat(nl.add(0.35).div(1.35)).sub(sat(nl)), 0).add(sat(nv.oneMinus()).mul(sat(nl)).mul(0.35));
    R.directDiffuse.addAssign(C.mul(skinDiffuse(alb, lit, pale).mul(SKIN).add(alb.mul(spill.mul(fuzz)).mul(INV_PI)).add(FIBRE.mul(0.55).add(0.03).mul(min(sheen, 1.2)).mul(fuzz).mul(0.32))).mul(cavity));
    R.directSpecular.addAssign(C.mul(crowdSpecular(nh, sat(nl), nv, dot(V, h), sq(T.roughness), pale, alb)).mul(SKIN).mul(cavity));
  }
  override indirect(builder: N) {
    const { irradiance, ambientOcclusion, reflectedLight: R } = builder.context;
    super.indirect(builder);
    const alb = T.diffuseContribution, pale = paleness(alb), inside = builder.context.envInside ?? float(0);
    R.indirectDiffuse.assign(mix(R.indirectDiffuse, skinFill(irradiance, alb, ambientOcclusion, pale, dot(T.normalView, upView()), inside, sunlit(R, irradiance, alb), dot(T.normalView, fillView())), SKIN));
    R.indirectSpecular.mulAssign(mix(float(1), ambientGain(pale), SKIN));
    crowdClothFill(R, irradiance, ambientOcclusion, T.normalView, T.positionViewDirection, alb, fillView(), sunlit(R, irradiance, alb), FUZZ);
    const rim = pow(sat(dot(T.normalView, T.positionViewDirection)).oneMinus(), 3);
    R.indirectDiffuse.addAssign(irradiance.mul(ambientOcclusion).mul(FIBRE.mul(FUZZ).mul(crowdCloth(FUZZ).oneMinus()).mul(0.33).add(alb.mul(SKIN).mul(0.08))).mul(rim).mul(INV_PI));
  }
}
class CrowdMaterial extends THREE.MeshStandardNodeMaterial {
  override setupLightingModel() { return new CrowdLighting(); }
  override setupSpecular() {
    const f0 = vec3(mix(mix(float(0.04), float(0.024), FUZZ), float(SKIN_F0), SKIN));
    T.specularColor.assign(f0); T.specularColorBlended.assign(f0); T.specularF90.assign(mix(mix(float(1), float(0.4), FUZZ), float(SKIN_F90), SKIN));
  }
}
export function crowdLook() {
  return { mat: new CrowdMaterial() as THREE.MeshStandardNodeMaterial, paint: (c: N, skin: N, fuzz: N, open: N): N => T.Fn(() => {
    SKIN.assign(skin); FUZZ.assign(fuzz); OPEN.assign(open); FIBRE.assign(mix(vec3(lum(c)), c, 0.75).sqrt());
    return vec4(c, 1);
  })() };
}
