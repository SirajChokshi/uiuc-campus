import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { BANDS, CUFF, FABRIC, PATTERN, type Dress } from '../body/dress.ts';
import { LAYER, TILE, WRINKLE_LAYER, weave } from '../body/weave.ts';
import type { Frame } from '../types.ts';
import { PER } from './bones.ts';
import { ArmLighting, CAST, FUZZ, GLOSS, LIFT, NAIL, NAIL_F0, OPEN, ROSY, rosiness, SCATTER, SKIN, SKIN_F0, SOFT, THIN, TONE, lum, sat } from './dermis.ts';
import { FOLD, foldOpen, poseRods } from './fold.ts';
import { dropHalo, expectArms, holdHalo, showHalo } from './halo.ts';
import type { Maps } from './maps.ts';
import { MORPH } from './mesh.ts';
import { PORE_TILE, pores } from './pores.ts';
import { easedShadow } from './sunlit.ts';
import { KEY, follow } from './surround.ts';

type N = any;
const T: N = TSL;
const { Fn, float, int, ivec2, vec2, vec3, vec4, mix, max, min, abs, step, clamp, dot, cross, normalize, pow, smoothstep, floor, fract, texture, textureLoad, attribute, uniform } = T;
const qrot = (q: N, v: N) => v.add(cross(q.xyz, cross(q.xyz, v).add(v.mul(q.w))).mul(2));

export const EXTRA = PER * 4;
const RODS = EXTRA + 4;
export const TABLE = RODS + FOLD * 2;

const ROUGH = T.property('float', 'fpRough'), BENT = T.property('vec3', 'fpBent');

class ArmMaterial extends THREE.MeshStandardNodeMaterial {
  override setupLightingModel() { return new ArmLighting(); }
  override setupSpecular() {
    const f0 = vec3(mix(mix(mix(float(0.04), float(0.024), FUZZ), float(SKIN_F0), SKIN), float(NAIL_F0), NAIL));
    T.specularColor.assign(f0); T.specularColorBlended.assign(f0);
    T.specularF90.assign(mix(mix(mix(float(1), float(0.5), SKIN), float(0.8), NAIL), float(0.4), FUZZ));
  }
}

function frame(uv: N) {
  const n = T.normalViewGeometry, p = T.positionView;
  const q0 = p.dFdx().toVar(), q1 = p.dFdy().toVar(), s0 = uv.dFdx().toVar(), s1 = uv.dFdy().toVar();
  const q1p = cross(q1, n), q0p = cross(n, q0);
  const t = q1p.mul(s0.x).add(q0p.mul(s1.x)).toVar(), b = q1p.mul(s0.y).add(q0p.mul(s1.y)).toVar();
  const det = max(dot(t, t), dot(b, b));
  const k = det.max(1e-30).inverseSqrt().mul(T.sign(dot(cross(q0, q1), n))).toVar();
  const tt = t.mul(k).toVar(), bb = b.mul(k).toVar();
  return (xy: N): N => normalize(tt.mul(xy.x).add(bb.mul(xy.y)).add(n.mul(max(float(1).sub(dot(xy, xy)), 0.1).sqrt())));
}

export interface Shading {
  material: THREE.MeshStandardNodeMaterial; table: Float32Array; upload(): void; dress(d: Dress, cuff: number, girth?: number, snug?: number): void; dispose(): void;
  follow(f: Frame, object: THREE.Object3D, limbs: readonly { elbow: THREE.Vector3; wrist: THREE.Vector3; hand: THREE.Quaternion }[]): void;
}

const FIBRE = [0.8, 0.55, 1, 0.05, 0.15, 0, 0.5], RELIEF = [0.35, 0.5, 0.7, 0.4, 0.2, 0.2, 0.3], GRAIN = [0.12, 0.25, 0.22, 0.1, 0.05, 0.05, 0.1];

export function makeShading(maps: Maps, o: { morph: boolean; masked: boolean; metresPerUv: number; rich: boolean; green: number }): Shading {
  const table = new Float32Array(TABLE * 4);
  for (let i = 3; i < EXTRA * 4; i += 8) table[i] = 1;
  const poses = new THREE.DataTexture(table, TABLE, 1, THREE.RGBAFormat, THREE.FloatType);
  poses.minFilter = poses.magFilter = THREE.NearestFilter; poses.generateMipmaps = false; poses.needsUpdate = true;
  const bandData = new Uint16Array(BANDS * 4), bands = new THREE.DataTexture(bandData, BANDS, 1, THREE.RGBAFormat, THREE.HalfFloatType);
  bands.minFilter = bands.magFilter = THREE.LinearFilter; bands.generateMipmaps = false; bands.needsUpdate = true;

  const gain = uniform(new THREE.Vector3(1, 1, 1)), palmGain = uniform(new THREE.Vector3(1, 1, 1)), nailGain = uniform(new THREE.Vector3(1, 1, 1));
  const accent = uniform(new THREE.Color(1, 1, 1));
  const cloth0 = uniform(new THREE.Vector4(0, 30, 0.3, 0.1));
  const cloth1 = uniform(new THREE.Vector4(0.8, 0.9, 0, 0));
  const cuffZ = uniform(9);
  const inside = uniform(new THREE.Vector3(9, 1, 0));

  const mat = new ArmMaterial();
  mat.metalness = 0; mat.roughness = 0.5;
  mat.userData.weather = 'moving';
  mat.userData.receiver = 'face';
  const form = maps.form;
  if (form) expectArms();

  const vMask = T.varyingProperty('vec4', 'vFpMask'), vInfo = T.varyingProperty('vec4', 'vFpInfo'), vAt = T.varyingProperty('vec4', 'vFpAt');
  const fetch = (i: N) => textureLoad(poses, ivec2(int(i), 0));
  mat.positionNode = Fn(() => {
    const raw = floor(attribute('aBones', 'vec4').mul(255).add(0.5)).toVar(), w = attribute('aWeights', 'vec4');
    const cloth = step(63.5, raw.x).toVar(), bi = raw.sub(cloth.mul(64)).toVar(), side = step(PER - 0.5, bi.x).toVar();
    const ex = fetch(side.add(EXTRA)).toVar();
    let p: N = T.positionGeometry, n: N = T.normalGeometry;
    if (o.morph) {
      const a = attribute('aMorph0', 'vec4'), b = attribute('aMorph1', 'vec4'), c = attribute('aMorph2', 'vec4');
      p = p.add(a.xyz.mul(ex.x).add(vec3(b.zw, c.x).mul(ex.y)).mul(MORPH)).toVar();
      n = normalize(n.add(vec3(a.w, b.xy).mul(ex.x).add(c.yzw.mul(ex.y)).mul(2))).toVar();
    }
    const z = p.z.sub(inside.x), r = max(T.length(p.xy), 1e-4);
    const most = mix(inside.y.mul(mix(float(0.6), float(0.35), smoothstep(0.02, 0.06, z))), inside.z.mul(mix(float(0.95), float(0.7), smoothstep(0.0, 0.03, z))), step(0.001, inside.z));
    const k = mix(float(1), min(most.div(r), 1), smoothstep(-0.025, 0.005, z));
    p = vec3(p.xy.mul(k), min(p.z, inside.x.add(0.07))).toVar();
    let sp: N = null, sn: N = null;
    for (const c of ['x', 'y', 'z', 'w']) {
      const i = bi[c].mul(2), q = fetch(i).toVar(), t = fetch(i.add(1)).xyz;
      const A = qrot(q, p).add(t).mul(w[c]), B = qrot(q, n).mul(w[c]);
      sp = sp ? sp.add(A) : A; sn = sn ? sn.add(B) : B;
    }
    vMask.assign(attribute('aMask', 'vec4'));
    const sn1 = normalize(sn.add(vec3(0, 1e-6, 0))).toVar(), at = vec3(sp).toVar();
    const sky = form ? foldOpen(fetch, RODS, side, at, sn1, bi, w, T.positionGeometry.z.add(cloth), normalize(KEY.xyz)) : { open: float(1), sun: float(1) };
    const zone = attribute('aFlush', 'vec4');
    vInfo.assign(vec4(cloth, mix(sky.open, ex.z, cloth), max(ex.x, ex.y.mul(0.6)), zone.x));
    vAt.assign(vec4(T.positionGeometry.z, mix(zone.y, zone.z, ex.x).sub(0.5).mul(2), sky.sun, side));
    T.normalLocal.assign(sn1);
    return at;
  })();

  const uv = T.uv(), cloth = step(0.5, vInfo.x), isSkin = cloth.oneMinus();
  const col = texture(maps.color, uv).rgb, orm = texture(maps.orm, uv).rgb, nrm = texture(maps.normal, uv).xyz.mul(2).sub(1);
  const detail = weave();
  const nail = o.masked ? smoothstep(0.3, 0.7, vMask.x) : maps.nails ? orm.b.mul(smoothstep(0.2, 0.5, vMask.x)) : float(0);
  const palm = vMask.w;

  const flush = vInfo.w.mul(isSkin);
  const punch = THREE.MathUtils.clamp(0.15 / Math.max(maps.spread ?? 1, 0.02), 1.1, 1.45);
  const rel = clamp(lum(col).div(0.2126 * maps.skin.r + 0.7152 * maps.skin.g + 0.0722 * maps.skin.b), 0.4, 2);
  const toned0 = col.mul(pow(rel, punch - 1)).mul(mix(gain, palmGain, palm)).mul(mix(vec3(1), vec3(1.04, 0.92, 0.92), flush.mul(0.7)));
  const toned = max(toned0, 0).mul(0.9);

  const fine = o.rich ? texture(pores(), uv.mul((form?.handScale ?? o.metresPerUv) / PORE_TILE)) : vec4(0.5);
  const wide = o.rich ? texture(pores(), vec2(uv.x.mul(0.8).sub(uv.y.mul(0.6)), uv.x.mul(0.6).add(uv.y.mul(0.8))).mul((form?.handScale ?? o.metresPerUv) / 0.055)) : vec4(0.5);
  const slow = wide.w.sub(0.5);
  const roughK = THREE.MathUtils.clamp(0.08 / Math.max(maps.roughSpread ?? 0.05, 0.01), 0.8, 2.5);
  const faint = maps.faint ?? 1, depth = maps.depth ?? 0, added = 0.7 + 0.3 * faint;

  const layer = o.rich ? int(cloth0.x.add(0.5)) : null;
  const grain = o.rich ? texture(detail, uv.mul(cloth0.y)).depth(layer) : vec4(0.5);
  const wrinkle = o.rich ? texture(detail, uv.mul(1 / 0.32)).depth(int(WRINKLE_LAYER)) : vec4(0.5);
  const along = vMask.x, cuff = vMask.y, lining = vMask.w, y = uv.y;
  const bandAt = (t: N) => texture(bands, vec2(float(t).mul((BANDS - 1) / BANDS).add(0.5 / BANDS), 0.5)).rgb;
  let clothC: N = mix(bandAt(along.mul(0.8)), bandAt(0.97), smoothstep(0.4, 0.6, cuff));
  const is = (k: number) => step(abs(cloth1.z.sub(k)), 0.5);
  const band = (v: N, a: number, b: number) => step(a, v).mul(step(v, b));
  const stripes = step(0.55, fract(y.mul(20))).mul(is(PATTERN.stripes));
  const pa = step(0.6, fract(uv.x.mul(12))), pb = step(0.6, fract(y.mul(12))), plaid = is(PATTERN.plaid);
  const trim = max(band(y, 0.04, 0.055), band(y, 0.067, 0.08)).mul(is(PATTERN.trim)).add(step(y, 0.016).mul(is(PATTERN.edge)));
  clothC = mix(clothC, accent, max(stripes, trim));
  clothC = mix(clothC, mix(clothC.mul(float(1).sub(pa.add(pb).mul(0.28))), vec3(0.75), band(fract(y.mul(6)), 0.1, 0.13).mul(0.3)), plaid);
  const rib = T.sin(uv.x.mul((2 * Math.PI) / 0.0045)), ribbed = cuff.mul(cloth1.w).mul(lining.oneMinus());
  const deep = vInfo.y.mul(0.6).add(0.7).mul(cuff.oneMinus());
  const crease = wrinkle.z.sub(0.5).mul(deep);
  clothC = clothC.mul(grain.z.sub(0.5).mul(cloth0.w.mul(2)).add(1)).mul(grain.w.sub(0.5).mul(0.08).add(1)).mul(crease.mul(0.5).add(1)).mul(rib.mul(0.08).mul(ribbed).add(1));
  const stitch = band(y, 0.012, 0.0135).mul(step(0.4, fract(uv.x.mul(250)))).mul(cloth1.w.oneMinus()).mul(lining.oneMinus());
  clothC = clothC.mul(float(1).sub(stitch.mul(0.25))).mul(mix(1, 0.7, lining));

  mat.colorNode = Fn(() => {
    const bend = frame(uv);
    const nl = float(nail).mul(isSkin).toVar(), bare = nl.oneMinus();
    const h = fine.z.sub(0.5).add(wide.z.sub(0.5).mul(0.35)).toVar(), patch = slow.add(fine.w.sub(0.5).mul(0.4)).toVar();
    const onHand = smoothstep(0.12, 0.0, vAt.x);
    const micro = mix(float(0.55), float(1), onHand).mul(palm.mul(-0.4).add(1)).mul(bare).mul(added).toVar();
    const curve = nrm.z.mul(bare).toVar();
    const pit = sat(curve.negate()), ridge = sat(curve);
    const shape = vAt.y.mul(bare).mul(onHand).toVar(), knob = sat(shape), dip = sat(shape.negate());

    const below = cuffZ.sub(vAt.x);
    const under = mix(float(0.4), float(1), smoothstep(-0.004, 0.035, below));
    const wrist = smoothstep(-0.05, -0.025, vAt.x).mul(step(cuffZ, 0.08)).mul(0.8).toVar();
    const skinOpen = max(sat(pow(mix(orm.r, float(1), wrist), 1.5 - 0.2 * depth).mul(float(1).sub(vMask.z.mul(0.5 - 0.15 * depth).mul(wrist.oneMinus()))).mul(mix(float(1), vInfo.y, 0.75 - 0.1 * depth)).mul(under).mul(dip.mul(-0.28).add(1)).mul(pit.mul(-0.2).add(1)).mul(h.mul(0.18).mul(micro).add(1))), 0.38).toVar();

    const mottled = toned.mul(vec3(0.03, -0.05, -0.05).mul(patch).add(1)).mul(h.mul(0.08).mul(micro).add(1)).mul(shape.mul(0.1).add(1));
    const plate = col.mul(nailGain), pl = lum(plate);
    const nailC = mix(vec3(pl), plate, 1.15).mul(vec3(1.0, 0.95, 0.95));
    const s = mix(mottled.mul(mix(vec3(0.94, 0.9, 0.89), vec3(1), skinOpen)), nailC, nl);

    SKIN.assign(isSkin.mul(bare)); NAIL.assign(nl);
    THIN.assign(sat(vMask.y.sub(0.35).div(0.65)).mul(isSkin)); FUZZ.assign(cloth1.x.mul(cloth));
    CAST.assign(vAt.z);
    OPEN.assign(mix(skinOpen, vMask.z.mul(sat(crease.mul(0.8).add(1))), cloth));

    const r0 = orm.g.sub(maps.rough).mul(roughK).add(0.52).sub(knob.mul(0.12)).add(dip.mul(0.06)).add(palm.mul(0.08)).sub(flush.mul(0.04)).sub(ridge.mul(0.06 * added)).add(pit.mul(0.1 * added))
      .sub(h.mul(0.12).mul(micro)).sub(patch.mul(0.16 * added)).add(skinOpen.oneMinus().mul(0.12 * added));
    ROUGH.assign(clamp(mix(mix(clamp(r0, 0.32, 0.8), clamp(orm.g, 0.28, 0.4).add(patch.mul(0.04)), nl), cloth1.y.add(grain.z.sub(0.5).mul(-0.1)), cloth), 0.08, 1));
    GLOSS.assign(clamp(float(0.9).add(h.mul(0.6).mul(micro)).add(patch.mul(1.2)).add(curve.mul(0.35)).add(knob.mul(0.9)).sub(dip.mul(0.6)), 0.25, 2.2));

    const g2 = grain.xy.sub(0.5).mul(2);
    const mapped = vec2(nrm.x, nrm.y.mul(o.green)).mul(mix(float(1.35 - 0.1 * faint), float(0.6), nl)).toVar();
    const w2 = wide.xy.sub(0.5).mul(2);
    const skinN = mapped.add(fine.xy.sub(0.5).mul(2).add(vec2(w2.x.mul(0.8).add(w2.y.mul(0.6)), w2.y.mul(0.8).sub(w2.x.mul(0.6))).mul(0.5)).mul(micro.mul(0.25)));
    const clothN = g2.mul(cloth0.z).add(wrinkle.xy.sub(0.5).mul(2).mul(deep).mul(1.1)).add(vec2(T.cos(uv.x.mul((2 * Math.PI) / 0.0045)).mul(0.35).mul(ribbed), 0));
    BENT.assign(bend(mix(skinN, clothN, cloth)));
    SOFT.assign(bend(mapped.mul(0.7)));
    return vec4(mix(s, clothC, cloth), 1);
  })();
  mat.roughnessNode = ROUGH;
  mat.aoNode = OPEN;
  mat.normalNode = BENT;
  (mat as N).receivedShadowNode = easedShadow(float(1), vAt.w);

  const L = (c: THREE.Color) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  let halo: ReturnType<typeof holdHalo> | null = null;
  return {
    material: mat, table,
    upload() { if (form) poseRods(form, table, RODS); poses.needsUpdate = true; },
    follow(f, object, limbs) {
      follow(f);
      halo ??= holdHalo(object);
      for (let s = 0; s < 2; s++) {
        const l = limbs[s];
        halo.ends[s * 2].lerpVectors(l.elbow, l.wrist, 0.2);
        halo.ends[s * 2 + 1].set(0, -0.01, -0.12).applyQuaternion(l.hand).add(l.wrist);
      }
      if (f.view === 'drive') dropHalo(halo); else showHalo(halo, f.camera);
    },
    dress(d, cuff, girth = 0, snug = 0) {
      inside.value.set(girth > 0 ? cuff : 9, girth > 0 ? girth : 1, snug);
      const src = maps.skin, to = d.skin;
      const g = gain.value.set(to.r / src.r, to.g / src.g, to.b / src.b).clampScalar(0.03, 4);
      SCATTER.value = THREE.MathUtils.clamp(d.scatter, 0.4, 1.4); LIFT.value = d.answer; ROSY.value = rosiness(to); TONE.value = Math.max(L(to) * 0.9, 0.02);
      const k = L(to) / L(src);
      if (k < 1) {
        const lift = Math.pow(k, 0.9) / k;
        palmGain.value.set(g.x * lift, g.y * lift * (1 + (lift - 1) * 0.1), g.z * lift * (1 + (lift - 1) * 0.15));
      } else palmGain.value.copy(g).lerp(new THREE.Vector3(1, 1, 1), 0.3);
      const nk = Math.pow(THREE.MathUtils.clamp(k, 0.05, 3), 0.45);
      nailGain.value.set(nk * (1 + (g.x / k - 1) * 0.25), nk * (1 + (g.y / k - 1) * 0.25), nk * (1 + (g.z / k - 1) * 0.25));
      for (let i = 0; i < BANDS; i++) for (let c = 0; c < 4; c++) bandData[i * 4 + c] = THREE.DataUtils.toHalfFloat(c < 3 ? d.bands[i * 3 + c] : 1);
      bands.needsUpdate = true;
      accent.value.copy(d.accent);
      const f = THREE.MathUtils.clamp(Math.round(d.fabric), 0, 6), l = LAYER[f];
      cloth0.value.set(l, 1 / TILE[l], RELIEF[f], GRAIN[f]);
      cloth1.value.set(FIBRE[f], d.rough, d.pattern, d.cuff === CUFF.rib && f !== FABRIC.leather ? 1 : 0);
      cuffZ.value = cuff;
    },
    dispose() { if (halo) dropHalo(halo); mat.dispose(); poses.dispose(); bands.dispose(); },
  };
}
