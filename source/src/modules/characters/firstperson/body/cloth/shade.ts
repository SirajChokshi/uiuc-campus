import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { coverFill, easedShadow } from '../../arms/sunlit.ts';
import { SH, SW } from './bake.ts';
import { ClothMaterial, COVERED, MATTE, EASE, FIBRE, OPEN, RESPONSE, YARN } from './light.ts';
import { ARM_SPAN, FH, FW, foldTexture, weaveTexture } from './relief.ts';

type N = any;
const T: N = TSL;
const { Fn, float, int, ivec2, vec2, vec3, vec4, mix, max, min, abs, step, clamp, dot, cross, normalize, smoothstep, floor, fract, texture, textureLoad, attribute, uniform } = T;
const qrot = (q: N, v: N) => v.add(cross(q.xyz, cross(q.xyz, v).add(v.mul(q.w))).mul(2));

export const STATIONS = 32, FROM = -0.08;
export const PER = STATIONS * 2 + 4;
export const SHEET_BYTES = (SW * SH * 10 * 4) / 3;

export interface Look { kind: number; layer: number; tile: number; relief: number; grain: number; rough: number; rib: number; wear: number; seam: number; thread: THREE.Color; deep: number; sheen: number; own: number;   soft?: number;   gain?: readonly number[]; lift?: number;   matte?: boolean }

export interface ClothShade {
  material: THREE.MeshStandardNodeMaterial; table: Float32Array; sheet: Uint8Array; bump: Uint8Array;
  upload(): void; paint(): void;
  set(which: number, o: Look): void;
  dispose(): void;
}

function sheets(data: Uint8Array, srgb: boolean, k = 1) {
  const t = new THREE.DataArrayTexture(data, SW / k, SH / k, 2);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}

export function makeShade(): ClothShade {
  const table = new Float32Array(PER * 4 * 4);
  const poses = new THREE.DataTexture(table, PER, 4, THREE.RGBAFormat, THREE.FloatType);
  poses.minFilter = poses.magFilter = THREE.NearestFilter; poses.generateMipmaps = false; poses.needsUpdate = true;
  const sheet = new Uint8Array(SW * SH * 8), bump = new Uint8Array(SW * SH * 2), paint = sheets(sheet, true), relief = sheets(bump, false, 2);

  const U = [0, 1].map(() => ({ a: uniform(new THREE.Vector4(0, 15, 0.5, 0.2)), b: uniform(new THREE.Vector4(1, 0.85, 0, 0)), c: uniform(new THREE.Vector4(0, 0, 0, 0)), d: uniform(new THREE.Vector4(1, 1, 0, 0)), f: uniform(new THREE.Vector4(1, 0, 0.8, 0.1)), g: uniform(new THREE.Vector4(1, 1, 1, 0)) }));
  const folds = foldTexture(), weave = weaveTexture();
  const mat = new ClothMaterial() as N;
  mat.metalness = 0; mat.roughness = 0.85; mat.userData.weather = 'moving'; mat.userData.receiver = 'face';

  const vA = T.varyingProperty('vec4', 'vClA'), vB = T.varyingProperty('vec4', 'vClB'), vC = T.varyingProperty('vec4', 'vClC');
  mat.positionNode = Fn(() => {
    const L = attribute('aBones', 'vec4'), I = attribute('aInfo', 'vec4'), B = attribute('aBend', 'vec4'), p = T.positionGeometry, n = T.normalGeometry;
    const row = int(L.x.add(0.5)), get = (i: N) => textureLoad(poses, ivec2(int(i), row));
    const st = get(STATIONS * 2).toVar(), sag = get(STATIONS * 2 + 1).toVar();
    const s = p.z.add(st.w.mul(smoothstep(0.0, 0.25, p.z).oneMinus())).toVar();
    const f = clamp(s.sub(FROM).div(sag.w).mul(STATIONS - 1), 0, STATIONS - 1.001).toVar(), i0 = floor(f).toVar(), t = f.sub(i0).toVar();
    const q0 = get(i0.mul(2)).toVar(), c0 = get(i0.mul(2).add(1)).toVar(), q1 = get(i0.mul(2).add(2)).toVar(), c1 = get(i0.mul(2).add(3)).toVar();
    const q = normalize(mix(q0, q1, t)).toVar(), c = mix(c0, c1, t).toVar();
    const rad = normalize(vec3(p.x, p.y, 1e-5)).toVar();
    const local = vec3(p.xy, 0).add(rad.mul(clamp(B.x.mul(st.x).add(B.y.mul(st.y)), -0.015, 0.015))).mul(c.w).mul(st.z).toVar();
    const out = qrot(q, rad).toVar();

    const pull = T.length(sag.xyz).max(1e-5).toVar(), hang = max(dot(out, sag.xyz.div(pull)), 0).mul(min(B.w, 1.2)).mul(I.x.oneMinus()).toVar();
    let at: N = c.xyz.add(qrot(q, local)).add(sag.xyz.mul(hang.mul(0.8).add(min(B.w, 1).mul(0.3))));
    let nn: N = qrot(q, n);
    const hq = get(STATIONS * 2 + 2).toVar(), hc = get(STATIONS * 2 + 3).toVar();
    const rq = normalize(mix(q, hq, B.z)).toVar(), held = hc.xyz.add(qrot(hq, vec3(0, 0, p.z.sub(hc.w))));
    at = mix(at.sub(qrot(q, local)), held, B.z).add(qrot(rq, local));
    nn = qrot(rq, n);
    vA.assign(vec4(L.y, L.z, L.w, L.x));
    vB.assign(vec4(I.x, I.y, I.z, B.w));
    vC.assign(vec4(st.x, st.y, I.w, 0));
    T.normalLocal.assign(nn);
    return at;
  })();

  const leg = step(1.5, vA.w), pick = (k: 'a' | 'b' | 'c' | 'd' | 'f' | 'g') => mix(U[0][k], U[1][k], leg);
  const BENT = T.property('vec3', 'clBent'), ROUGH = T.property('float', 'clRough');
  mat.colorNode = Fn(() => {
    const A = pick('a').toVar(), B = pick('b').toVar(), C = pick('c').toVar(), D = pick('d').toVar(), G = pick('g').toVar(), soft = D.w;
    const uv = T.uv(), cuff = vB.x, lining = vB.y, give = vB.w;
    const layer = int(floor(vA.w.add(0.5))), kind = int(leg);
    const suv = vec2(vA.x, vA.z);
    const base = min(texture(paint, suv).depth(kind).rgb.mul(G.xyz), 1).toVar(), own = texture(relief, suv).depth(kind).toVar();
    const fuv = vec2(vA.x, vA.y).toVar();
    const F = texture(folds, fuv).depth(layer).toVar();
    const wide = max(soft, leg), e = mix(float(1 / FW), float(3 / FW), wide), g = mix(float(1 / FH), float(3 / FH), wide);
    const hOf = (x: N) => x.x.sub(0.5).add(x.y.sub(0.5).mul(vC.x)).add(x.z.sub(0.5).mul(vC.y));
    const elbow = smoothstep(0.2, 0.06, abs(vA.y.sub(ARM_SPAN.joint / ARM_SPAN.long))).mul(leg.oneMinus()).mul(step(0.01, give));
    const deep = give.mul(elbow.mul(0.85).add(1)).toVar();
    const h = hOf(F).mul(deep).toVar();
    const hx = hOf(texture(folds, fuv.add(vec2(e, 0))).depth(layer)).mul(deep), hy = hOf(texture(folds, fuv.add(vec2(0, g))).depth(layer)).mul(deep);
    const tiles = floor(mix(float(0.28), float(0.44), leg).mul(A.y).add(0.5)).max(1);
    const W = texture(weave, vec2(vA.x.mul(tiles), uv.y.mul(A.y))).depth(int(A.x.add(0.5))).toVar();
    const rib = T.sin(vA.x.mul(Math.PI * 2 * 56)), ribbed = cuff.mul(B.z).mul(lining.oneMinus()).toVar();

    const y = uv.y, dash = step(0.35, fract(vA.x.mul(mix(float(70), float(110), leg))));
    const line = (v: N, at: number, w: number) => smoothstep(w, w * 0.4, abs(v.sub(at)));
    const hem = max(line(y, 0.008, 0.0012), line(y, 0.016, 0.0012)).mul(dash).mul(B.z.oneMinus()).mul(C.w).toVar();
    const edge = line(y, 0.05, 0.002).mul(D.y).mul(C.w);
    const side = min(abs(vA.x.sub(0.25)), abs(vA.x.sub(0.75)));
    const seam = line(side, 0, 0.006).mul(C.w).toVar(), top = line(vA.x, 0.262, 0.003).mul(step(0.35, fract(y.mul(160)))).mul(C.w).mul(leg).toVar();
    const stitch = max(hem, top).mul(lining.oneMinus()).toVar();

    const lum = dot(base, vec3(0.2126, 0.7152, 0.0722)).toVar();
    const trough = clamp(h.mul(mix(float(-2.6), float(-3.2), soft)), 0, 1).toVar(), crest = clamp(h.mul(mix(float(2.6), float(3.2), soft)), 0, 1).toVar();
    const wear = F.w.mul(B.w).mul(smoothstep(0.1, 0.35, lum).oneMinus()).toVar();
    const yarn = W.z.sub(0.5).mul(A.w).toVar();
    const tame = mix(float(1), min(float(1), float(0.55).div(max(lum, 0.01)).mul(0.6).add(0.4)), step(0.01, soft));
    let c: N = base.mul(tame).mul(yarn.add(1));
    c = c.mul(rib.mul(0.1).mul(ribbed).add(1));
    c = mix(c, c.mul(1.8).add(vec3(0.008, 0.012, 0.022)).mul(W.z.add(0.5)), wear.mul(0.45).add(crest.mul(B.w).mul(0.2).mul(leg.oneMinus())).min(0.7));
    c = c.mul(trough.mul(mix(float(-0.3), float(-0.18), soft)).add(1)).mul(crest.mul(mix(float(0.12), float(0.09), soft)).add(1));
    c = c.mul(seam.mul(-0.35).add(1)).mul(edge.mul(-0.3).add(1));
    c = mix(c, mix(c.mul(0.7), C.xyz, step(0.01, C.x)), stitch.mul(0.6));
    c = c.mul(mix(float(1), mix(float(0.8), float(0.45), leg), lining));

    const n = T.normalViewGeometry, pv = T.positionView, q0 = pv.dFdx().toVar(), q1 = pv.dFdy().toVar(), s0 = uv.dFdx().toVar(), s1 = uv.dFdy().toVar();
    const q1p = cross(q1, n), q0p = cross(n, q0), tt = q1p.mul(s0.x).add(q0p.mul(s1.x)).toVar(), bb = q1p.mul(s0.y).add(q0p.mul(s1.y)).toVar();
    const k = max(dot(tt, tt), dot(bb, bb)).max(1e-30).inverseSqrt().mul(T.sign(dot(cross(q0, q1), n))).toVar();
    const fold = vec2(h.sub(hx), h.sub(hy)).mul(D.x.mul(mix(float(6), float(4.2), soft))).toVar();
    const slope = mix(fold, fold.div(T.length(fold).mul(1.2).add(1)), max(soft, leg)).add(W.xy.sub(0.5).mul(2).mul(A.z)).add(own.xy.mul(2).sub(1).mul(D.z)).add(vec2(T.cos(vA.x.mul(Math.PI * 2 * 56)).mul(0.4).mul(ribbed), 0)).toVar();
    const sl = slope.mul(min(float(1), mix(float(0.9), float(0.55), wide).div(max(T.length(slope), 1e-4))));
    BENT.assign(normalize(tt.mul(k).mul(sl.x).add(bb.mul(k).mul(sl.y)).add(n)));
    OPEN.assign(vB.z.mul(own.z).mul(trough.mul(mix(float(-0.45), float(-0.25), soft)).add(1)));
    EASE.assign(vec2(soft, G.w));
    ROUGH.assign(clamp(B.y.add(W.z.sub(0.5).mul(-0.15)), 0.3, 1));
    FIBRE.assign(pick('f')); YARN.assign(yarn); MATTE.assign(B.x);
    COVERED.assign(mix(coverFill(clamp(vA.w, 0, 1)), float(1), leg));
    return vec4(c, 1);
  })();
  mat.normalNode = BENT; mat.roughnessNode = ROUGH; mat.aoNode = OPEN;
  mat.receivedShadowNode = easedShadow(mix(float(1), smoothstep(1.3, 0.9, T.cameraPosition.y.sub(T.positionWorld.y)), leg), mix(clamp(vA.w, 0, 1), smoothstep(-0.15, 0.15, T.positionView.x), leg));

  return {
    material: mat, table, sheet, bump,
    upload() { poses.needsUpdate = true; },
    paint() { paint.needsUpdate = true; relief.needsUpdate = true; },
    set(which, o) {
      const u = U[which], R = RESPONSE[o.kind] ?? RESPONSE[0];
      u.a.value.set(o.layer, 1 / o.tile, o.relief, o.grain); u.b.value.set(o.matte ? 1 : 0, o.rough, o.rib, o.wear);
      u.c.value.set(o.thread.r, o.thread.g, o.thread.b, o.seam); u.d.value.set(o.deep, which ? 0 : 1, o.own, o.soft ?? 0);
      const g = o.gain ?? [1, 1, 1]; u.g.value.set(g[0], g[1], g[2], o.lift ?? 0);
      u.f.value.set(R[0] * o.sheen, R[1], R[2], R[3]);
    },
    dispose() { mat.dispose(); poses.dispose(); paint.dispose(); relief.dispose(); },
  };
}
