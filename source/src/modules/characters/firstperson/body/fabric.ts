import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { CHEST, HIPS, NECK, foot, fore, hand, shin, thigh, upper } from '../../rig.ts';
import { LAYER, WRINKLE_LAYER, weave } from './weave.ts';

type N = any;
const T: N = TSL;
const { Fn, abs, clamp, cross, dot, float, int, max, min, mix, normalize, property, select, smoothstep, step, texture, vec2, vec3, vec4 } = T;

const X0 = -0.3, Y0 = 0.05, WIDE = 0.6, TALL = 1.5, MW = 256, MH = 640;
export const FOLD_BYTES = (MW * MH * 4 * 4) / 3;

function rng(seed: number) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
const q8 = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));

export function foldField(J: ArrayLike<number>) {
  const H = new Float32Array(MW * MH), wear = new Float32Array(MW * MH), r = rng(23), m = WIDE / MW;
  const jx = (b: number) => J[b * 3], jy = (b: number) => J[b * 3 + 1];
  const fold = (x: number, y: number, ang: number, len: number, w: number, amp: number, bow = 0) => {
    const ca = Math.cos(ang), sa = Math.sin(ang), R = len + w * 4 + Math.abs(bow);
    const i0 = Math.max(0, Math.floor((x - R - X0) / m)), i1 = Math.min(MW - 1, Math.ceil((x + R - X0) / m));
    const j0 = Math.max(0, Math.floor((y - R - Y0) / m)), j1 = Math.min(MH - 1, Math.ceil((y + R - Y0) / m));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const dx = X0 + (i + 0.5) * m - x, dy = Y0 + (j + 0.5) * m - y, u = (dx * ca + dy * sa) / len;
      if (u <= -1 || u >= 1) continue;
      const v = (-dx * sa + dy * ca - bow * u * u) / w;
      if (v < -4 || v > 4) continue;
      H[j * MW + i] += amp * (1 - u * u) ** 1.5 * (Math.exp(-((v - 0.7) ** 2) / 1.6) - 0.9 * Math.exp(-((v + 0.8) ** 2) / 0.7));
    }
  };
  const jit = (k: number) => (r() - 0.5) * 2 * k;

  const hip = jy(HIPS), chest = jy(CHEST), neck = jy(NECK);
  for (let k = 0; k < 6; k++) fold(jit(0.07), hip + 0.05 + k * 0.04 + jit(0.015), jit(0.5), 0.06 + r() * 0.06, 0.012 + r() * 0.006, 0.5 + r() * 0.35, jit(0.025));
  for (let k = 0; k < 7; k++) fold(-0.14 + k * 0.046 + jit(0.015), chest + 0.06 + jit(0.07), Math.PI / 2 + jit(0.45), 0.1 + r() * 0.08, 0.014 + r() * 0.008, 0.6 + r() * 0.35, jit(0.025));
  for (const s of [-1, 1]) for (let k = 0; k < 3; k++) fold(s * (0.11 - k * 0.015), neck - 0.17 - k * 0.05, s * (0.9 - k * 0.2) + jit(0.1), 0.07, 0.011, 0.5, s * 0.01);

  for (const s of [0, 1]) {
    const o = s ? 1 : -1, tx = jx(thigh(s)), ty = jy(thigh(s)), kx = jx(shin(s)), ky = jy(shin(s)), fx = jx(foot(s)), fy = jy(foot(s));
    const mir = (a: number) => (s ? a : Math.PI - a);
    for (let k = 0; k < 6; k++) fold(tx - o * 0.03 + jit(0.01), ty - 0.04 - k * 0.035 + jit(0.008), mir(0.55 - k * 0.09 + jit(0.08)), 0.06 + r() * 0.03, 0.008 + r() * 0.004, 0.8 - k * 0.07, jit(0.01));
    for (let k = 0; k < 3; k++) fold(tx + jit(0.03), (ty + ky) / 2 - 0.03 + jit(0.06), mir(0.7 + jit(0.3)), 0.08, 0.014, 0.45, jit(0.015));
    for (let k = -3; k <= 3; k++) if (k) fold(kx + jit(0.02), ky + k * 0.04 + jit(0.01), mir(jit(0.3)), 0.055 + r() * 0.03, 0.009 + r() * 0.004, 0.9 - Math.abs(k) * 0.15, 0.015 * Math.sign(k));
    for (let k = 0; k < 6; k++) fold(fx + jit(0.015), fy + 0.04 + k * 0.032 + jit(0.008), mir(jit(0.4)), 0.05 + r() * 0.02, 0.011, 0.9 - k * 0.1, jit(0.015));
    const ex = jx(fore(s)), ey = jy(fore(s)), wy = jy(hand(s)), uy = jy(upper(s));
    for (let k = 0; k < 12; k++) { const y = wy + 0.06 + (k / 12) * (uy - wy - 0.14); fold(ex + jit(0.01), y + jit(0.01), mir(jit(0.6)), 0.05, 0.009, 0.5 + 0.5 * Math.exp(-(((y - ey) / 0.08) ** 2)), jit(0.01)); }
    for (let j = 0; j < MH; j++) {
      const y = Y0 + (j + 0.5) * m; if (y > ty + 0.05) break;
      const t = Math.min(1, Math.max(0, (ty - y) / (ty - fy))), cx = tx + (fx - tx) * t;
      for (let i = 0; i < MW; i++) {
        const dx = X0 + (i + 0.5) * m - cx;
        wear[j * MW + i] += 0.7 * Math.exp(-((dx / 0.045) ** 2) - (((y - (ty - 0.17)) / 0.14) ** 2)) + 0.6 * Math.exp(-((dx / 0.04) ** 2) - (((y - ky) / 0.07) ** 2));
      }
    }
  }
  return { H, wear };
}

let made: THREE.DataTexture | null = null;
function foldMap(J: ArrayLike<number>) {
  if (made) return made;
  const { H, wear } = foldField(J), d = new Uint8Array(MW * MH * 4);
  const at = (i: number, j: number) => H[Math.min(MH - 1, Math.max(0, j)) * MW + Math.min(MW - 1, Math.max(0, i))];
  for (let j = 0; j < MH; j++) for (let i = 0; i < MW; i++) {
    const k = (j * MW + i) * 4;
    d[k] = q8(0.5 + (at(i + 1, j) - at(i - 1, j)) * SLOPE_IN); d[k + 1] = q8(0.5 + (at(i, j + 1) - at(i, j - 1)) * SLOPE_IN);
    d[k + 2] = q8(0.5 + H[j * MW + i] * 0.4); d[k + 3] = q8(wear[j * MW + i]);
  }
  made = new THREE.DataTexture(d, MW, MH);
  made.magFilter = THREE.LinearFilter; made.minFilter = THREE.LinearMipmapLinearFilter; made.generateMipmaps = true; made.anisotropy = 4; made.needsUpdate = true;
  return made;
}
const SLOPE_IN = 1.6;

interface Graph { colorNode: N; normalNode: N; aoNode: N; roughnessNode: N }
const graphs = new WeakMap<object, Graph>();

function graph(m: N, J: ArrayLike<number>): Graph {
  const color = m.colorNode, normal = m.normalNode ?? T.materialNormal, ao = m.aoNode ?? T.materialAO, rough = m.roughnessNode ?? T.materialRoughness;
  const a = T.attribute('aSurf', 'vec4');
  const is = (k: number) => step(abs(a.x.sub(k)), 0.5);
  const give = is(0).add(is(1)).add(is(2).mul(0.8)).add(is(6)).add(is(4).mul(0.6)).add(is(3).mul(0.3));
  const v = T.varying(vec4(T.positionGeometry, give.add(is(1).mul(2))), 'vFpCloth');
  const BUMP = property('vec3', 'fpClothBump'), CAV = property('float', 'fpClothCav'), ON = property('float', 'fpClothOn');
  const folds = foldMap(J), yarn = weave();
  const colorNode = Fn(() => {
    const base = vec4(color).toVar(), p = v.xyz;
    const denim = step(1.5, v.w).toVar(), on = clamp(v.w.sub(denim.mul(2)), 0, 1).toVar();
    const q = vec2(p.x.add(p.z.mul(0.35)), p.y).toVar();
    const F = texture(folds, q.sub(vec2(X0, Y0)).div(vec2(WIDE, TALL))).toVar();
    const layer = int(denim.mul(LAYER[1]).add(0.5));
    const W = texture(yarn, q.mul(mix(float(24), float(11), denim))).depth(layer).toVar();
    const C = texture(yarn, q.mul(3.1)).depth(int(WRINKLE_LAYER)).toVar();
    const S = texture(yarn, vec2(q.x.mul(14), q.y.mul(0.8))).depth(int(1)).w;
    const k = on.mul(mix(float(0.8), float(1.15), denim)).toVar();
    const h = F.z.sub(0.5).mul(2.5).mul(k).add(C.z.sub(0.5).mul(0.6).mul(k)).toVar();
    const g = F.xy.sub(0.5).mul(mix(float(1.5), float(2.1), denim)).add(C.xy.sub(0.5).mul(-0.5)).add(W.xy.sub(0.5).mul(mix(float(-0.5), float(-0.9), denim))).mul(on).toVar();
    const n = T.normalViewGeometry, pv = T.positionView, p1 = pv.dFdx(), p2 = pv.dFdy();
    const q2 = cross(p2, n), q1 = cross(n, p1), det = dot(p1, q2);
    const grad = q2.mul(dot(g, q.dFdx())).add(q1.mul(dot(g, q.dFdy()))).div(select(det.lessThan(0), min(det, -1e-12), max(det, 1e-12)));
    const bump = grad.mul(-0.012).toVar();
    BUMP.assign(bump.mul(min(float(1), float(0.7).div(max(T.length(bump), 1e-4)))));
    const trough = clamp(h.negate(), 0, 1).toVar(), crest = clamp(h, 0, 1).toVar();
    CAV.assign(trough); ON.assign(on);
    const lum = dot(base.rgb, vec3(0.2126, 0.7152, 0.0722)).toVar();
    const tame = mix(float(1), min(float(1), float(0.55).div(max(lum, 0.01)).mul(0.6).add(0.4)), on);
    let c = base.rgb.mul(tame);
    const deep = denim.mul(smoothstep(0.08, 0.3, lum).oneMinus()).mul(0.4).toVar();
    c = c.mul(W.z.sub(0.5).mul(mix(float(0.25), float(0.7), deep)).add(S.sub(0.5).mul(mix(denim.mul(0.2), float(0.5), deep))).mul(on).add(1));
    c = c.mul(trough.mul(mix(float(-0.32), float(-0.5), deep)).add(1));
    const fade = F.w.mul(deep).mul(S.mul(0.4).add(0.25)).add(crest.mul(mix(float(0.1), float(0.6), deep)));
    c = c.add(c.mul(0.8).add(vec3(0.006, 0.009, 0.014)).mul(fade));
    return vec4(c, base.a);
  })();
  return {
    colorNode,
    normalNode: normalize(vec3(normal).add(BUMP)),
    aoNode: float(ao).mul(CAV.mul(-0.35).add(1)),
    roughnessNode: mix(float(rough), max(float(rough), 0.88), ON),
  };
}

export function clothed(mat: THREE.Material, g: THREE.BufferGeometry, J: ArrayLike<number>): THREE.Material {
  const m = mat as N;
  if (!m.isMeshStandardNodeMaterial || !m.colorNode || !g.attributes.aSurf || g.userData.surf !== 'body' || !(m.surfTint && m.map)) return mat;
  if (m.surfMap) return mat;
  let G = graphs.get(m.colorNode);
  if (!G) graphs.set(m.colorNode, (G = graph(m, J)));
  const c = m.clone();
  for (const k in m) if (/^(surf|tint)/.test(k)) c[k] = m[k];
  Object.assign(c, G);
  return c;
}
