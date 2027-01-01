import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { makeRng } from '../../../../core/load.ts';
import { microTex } from '../../shading.ts';
import { INV_PI, ggx, pow5, safeNorm, sat, sq } from './light.ts';
import { leatherOf } from '../../hillclimb/mem-spare.ts';

type N = any;
const T: N = TSL;
const { float, vec2, vec3, vec4, mix, max, min, abs, clamp, dot, cross, pow, smoothstep, step, int } = T;

const table = (rows: number[][]) => T.uniformArray(rows[0].map((_, i) => new THREE.Vector4(rows[0][i], rows[1][i], rows[2][i], rows[3][i])), 'vec4').setGroup(T.renderGroup);

const FABRIC = table([
  [1, 1, 1, 1, 1, 0, 1, 0, 0, 0],
  [1.0, 0.8, 1.3, 0.15, 0.45, 0, 0.8, 0, 0, 0],
  [0.03, 0.04, 0.02, 0.6, 0.4, 0, 0.06, 0, 0, 0],
  [0.8, 0.9, 1.0, 0.4, 0.3, 0, 0.6, 0, 0, 0],
]);
const YARNS = table([
  [1, 0, 0, 0, 0.6, 0, 1, 0, 0, 0],
  [0, 1, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 1, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 1, 0, 0, 0, 0, 0, 0],
]);
const WEAVE = table([
  [1.2, 1.2, 1.1, 1.0, 0.5, 0, 1.0, 0, 0, 0],
  [0.7, 0.75, 0.55, 0.45, 0.25, 0, 0.55, 0, 0, 0],
  [1 / 0.08, 1 / 0.1, 1 / 0.085, 1 / 0.09, 1 / 0.07, 1, 1 / 0.055, 1, 1, 1],
  [1, 1, 1, 0.7, 0.8, 0, 1, 0, 0, 0],
]);

let yarns: THREE.DataTexture | null = null;
export function yarnTex(): THREE.DataTexture {
  if (yarns) return yarns;
  const S = 256, px = new Uint8Array(S * S * 4), rnd = makeRng(23, 'yarn');
  const wrap = (i: number, n: number) => (i < 0 ? i + n : i >= n ? i - n : i), fr = (x: number) => x - Math.floor(x), arc = (x: number) => Math.sin(Math.PI * fr(x));
  const noise = (nx: number, ny = nx) => {
    const l = Float32Array.from({ length: nx * ny }, rnd), o = new Float32Array(S * S);
    for (let y = 0; y < S; y++) {
      const fy = (y / S) * ny, j = Math.floor(fy), j1 = (j + 1) % ny; let v = fy - j; v = v * v * (3 - 2 * v);
      for (let x = 0; x < S; x++) {
        const fx = (x / S) * nx, i = Math.floor(fx), i1 = (i + 1) % nx; let u = fx - i; u = u * u * (3 - 2 * u);
        const a = l[j * nx + i] + (l[j * nx + i1] - l[j * nx + i]) * u, b = l[j1 * nx + i] + (l[j1 * nx + i1] - l[j1 * nx + i]) * u;
        o[y * S + x] = a + (b - a) * v;
      }
    }
    return (x: number, y: number) => o[y * S + x];
  };
  const wob = noise(8), wob2 = noise(16), slow = noise(4), fuzz = noise(128), fine = noise(64);
  const warp = noise(32, 4), weft = noise(4, 32), warp2 = noise(32, 8), weft2 = noise(8, 32);
  const col = Float32Array.from({ length: 64 }, rnd), row = Float32Array.from({ length: 64 }, rnd);
  const cotton = (x: number, y: number) => {
    const X = (x / S) * 32 + (wob2(x, y) - 0.5) * 0.8, Y = (y / S) * 32 + (wob2(y, x) - 0.5) * 0.8;
    const i = wrap(Math.floor(X), 32), j = wrap(Math.floor(Y), 32);
    const a = arc(X) * (0.55 + 0.45 * col[i]) * (0.6 + 0.8 * warp(x, y)), b = arc(Y) * (0.55 + 0.45 * row[j]) * (0.6 + 0.8 * weft(x, y));
    const over = (i + j) & 1 ? a * (0.7 + 0.3 * arc(Y)) : b * (0.7 + 0.3 * arc(X));
    return over * 0.5 + warp2(x, y) * 0.15 + weft2(x, y) * 0.15 + fuzz(x, y) * 0.2;
  };
  const twill = (x: number, y: number) => {
    const d = (x / S) * 24 + (y / S) * 24 + (wob2(x, y) - 0.5) * 0.6, k = (Math.floor(d) + 24) % 24;
    return arc(d) * (0.6 + 0.4 * col[k]) * 0.55 + warp(x, y) * 0.2 + warp2(x, y) * 0.1 + fuzz(x, y) * 0.15;
  };
  const knit = (x: number, y: number) => {
    const X = (x / S) * 24 + (wob2(x, y) - 0.5) * 0.5, Y = (y / S) * 32, u = Math.abs(fr(X) - 0.5) * 2;
    return arc(Y + u * 0.9) * (0.6 + 0.4 * arc(u)) * (0.7 + 0.3 * col[wrap(Math.floor(X), 24)]) * 0.55 + warp(x, y) * 0.15 + fuzz(x, y) * 0.2 + fine(x, y) * 0.1;
  };
  const micro = leatherOf(microTex());
  const leather = (x: number, y: number) => micro[y * S + x] / 255;
  const h = new Float32Array(S * S);
  [cotton, twill, knit, leather].forEach((f, c) => {
    let sum = 0;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const v = f(x, y) * (0.8 + 0.4 * slow((x + c * 61) & 255, (y + c * 97) & 255)) + (wob(x, y) - 0.5) * 0.08;
      h[y * S + x] = v; sum += v;
    }
    const mid = sum / h.length;
    let dev = 0; for (let i = 0; i < h.length; i++) dev += (h[i] - mid) * (h[i] - mid);
    const k = 0.18 / Math.sqrt(dev / h.length);
    for (let i = 0; i < h.length; i++) px[i * 4 + c] = Math.max(0, Math.min(255, Math.round((0.5 + (h[i] - mid) * k) * 255)));
  });
  const t = new THREE.DataTexture(px, S, S);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return (yarns = t);
}

export const CLOTH = T.property('vec4', 'chrCloth');
export const YARN = T.property('float', 'chrYarn');

export function clothCarry(a: N, detail: N): N {
  const left = mix(float(1), float(0.55), a.y).mul(smoothstep(0.95, 1, a.y).oneMinus()).mul(min(detail, 1.5));
  return T.varying(vec3(T.normalGeometry.x, T.normalGeometry.z, left), 'vCloth');
}

export function clothSurface(kind: N, carry: N, p: N, sheen: N, metal: N, bumps: boolean) {
  const k = int(clamp(kind.add(0.5), 0, 9)), f = FABRIC.element(k), w = WEAVE.element(k);
  const on = f.x.mul(sat(metal).oneMinus());
  let yarn: N = float(0), grain: N = float(0), height: N = null;
  if (bumps) {
    const tex = yarnTex(), pick = YARNS.element(k), q = p.mul(w.z);
    const side = smoothstep(0.3, 0.7, abs(carry.x).div(abs(carry.x).add(abs(carry.y)).add(1e-3)));
    const A = dot(T.texture(tex, q.xy), pick), B = dot(T.texture(tex, q.zy.add(vec2(0.37, 0.21))), pick);
    const px = T.length(p.dFdx()).add(T.length(p.dFdy())).mul(w.z).mul(32);
    const seen = smoothstep(0.9, 2.4, px).oneMinus().mul(mix(float(0.75), float(1), smoothstep(0.1, 0.5, px)));
    yarn = mix(A, B, side).sub(dot(pick, vec4(0.5))).mul(carry.z.mul(seen).mul(on));
    grain = yarn.mul(w.y);
    height = yarn.mul(w.x);
  }
  return { on, f, w, yarn, grain, height, sheen: f.y.mul(sheen) };
}
type Surface = ReturnType<typeof clothSurface>;

export function clothSet(c: Surface) {
  CLOTH.assign(vec4(c.on, c.sheen, c.f.z, c.f.w)); YARN.assign(c.yarn);
}

export const clothFolds = (nm: N, c: Surface): N => nm.mul(float(1).add(c.w.w.mul(c.on).mul(0.4).mul(smoothstep(0.1, 0.5, T.length(nm)).oneMinus())));

export function clothBump(n: N, c: Surface): N {
  if (!c.height) return n;
  const p = T.positionView, dx = safeNorm(p.dFdx().mul(1000)), dy = safeNorm(p.dFdy().mul(1000));
  const r1 = cross(dy, n), r2 = cross(n, dx), det = dot(dx, r1).mul(T.faceDirection);
  const s = c.height.mul(0.6);
  const g = r1.mul(s.dFdx()).add(r2.mul(s.dFdy())).mul(T.sign(det));
  return mix(n, safeNorm(n.mul(max(abs(det), 0.05)).sub(g)), c.on);
}

export function clothRoughness(r0: N, c: Surface): N {
  const matte = clamp(r0.mul(0.3).add(0.62), 0.8, 0.95);
  const glossy = clamp(r0.mul(0.5).add(0.25), 0.45, 0.7);
  return mix(r0, mix(matte, glossy, sat(c.f.z.mul(1.6))).add(c.yarn.mul(-0.2)), c.on);
}

const fibreOf = (alb: N): N => mix(alb, max(alb, 0.002).sqrt(), 0.6).add(0.02);

function roughDiffuse(L: N, V: N, nl0: N, nv: N, rough: N): N {
  const nl = sat(nl0), lv = dot(L, V).sub(nl0.mul(nv)), t = mix(float(1), max(nl, nv), step(0, lv)), sigma = rough.mul(0.6);
  return max(nl.mul(float(1).sub(sigma.mul(0.35)).add(sigma.mul(0.4).mul(lv).div(t.add(0.05)))), 0).mul(1.12 * INV_PI);
}

function fibreSheen(nl0: N, nv: N, nh: N): N {
  const l1 = sat(nl0.add(0.2).div(1.2)), D = pow(max(float(1).sub(sq(nh)), 1e-4), 2.0).mul(0.9);
  const vis = float(1).div(l1.add(nv).sub(l1.mul(nv)).mul(4).add(0.4));
  return min(D.mul(vis).mul(l1), 1.2).mul(0.45).add(pow(nv.oneMinus(), 2.5).mul(l1).mul(0.2));
}

const foldShade = (alb: N, open: N): N => mix(vec3(1), mix(alb, vec3(1), 0.6), sat(float(1).sub(open).mul(0.9)));

export function clothDirect(L: N, C: N, R: N, n: N, V: N, alb: N, open: N, through: N, a: N) {
  const f = CLOTH, y = YARN;
  const nl0 = dot(n, L).toVar(), nl = sat(nl0).toVar(), nv = clamp(dot(n, V), 0.03, 1).toVar();
  const H = safeNorm(L.add(V)), nh = sat(dot(n, H)).toVar(), vh = sat(dot(V, H));
  const cavity = foldShade(alb, open).mul(f.x).toVar();
  const yarn = clamp(y.mul(2).add(1), 0.3, 1.8);
  const back = sat(dot(V, L.negate()).mul(0.6).add(sat(nl0.negate()).mul(0.6)));
  const thru = alb.mul(back.mul(back).mul(through).mul(alb.sqrt())).mul(INV_PI);
  const sh = fibreOf(alb).mul(fibreSheen(nl0, nv, nh)).mul(f.y).mul(yarn);
  R.directDiffuse.addAssign(C.mul(alb.mul(roughDiffuse(L, V, nl0, nv, f.w)).add(thru).add(sh)).mul(cavity));
  const F = mix(float(0.04), float(0.3), pow5(vh.oneMinus()));
  const g = ggx(nh, nl, nv, max(a, 0.2)).mul(F).mul(f.z).mul(clamp(y.mul(2.5).add(1), 0.3, 1.6));
  R.directSpecular.addAssign(C.mul(mix(vec3(1), max(alb, 0.004).sqrt(), 0.3)).mul(g).mul(cavity));
}

function fillShape(face: N, ao: N, sunlit: N): N {
  const k = sunlit.oneMinus();
  const form = mix(float(1), clamp(face.mul(1.0).add(1.1), 0.45, 1.7), k);
  return form.mul(mix(float(1), ao.mul(0.5).add(0.5), k)).mul(1.08);
}
const fillRim = (nv: N, face: N): N => pow(nv.oneMinus(), 2.5).mul(sat(face.mul(0.7).add(0.5))).mul(0.55 * INV_PI);

export function clothFill(R: N, irr: N, ao: N, n: N, V: N, alb: N, toward: N, sunlit: N) {
  const f = CLOTH, face = dot(n, toward).toVar();
  const sh = irr.mul(fibreOf(alb)).mul(fillRim(sat(dot(n, V)), face).mul(ao).mul(f.y).mul(clamp(YARN.mul(2).add(1), 0.3, 1.8)));
  R.indirectDiffuse.assign(mix(R.indirectDiffuse, R.indirectDiffuse.mul(fillShape(face, ao, sunlit)).add(sh), f.x));
  R.indirectSpecular.assign(mix(R.indirectSpecular, R.indirectSpecular.mul(f.z.mul(0.6)), f.x));
}

export const crowdCloth = (fuzz: N): N => smoothstep(0.2, 0.45, fuzz);

export function crowdClothDirect(L: N, C: N, R: N, n: N, V: N, alb: N, open: N, fuzz: N) {
  const nl0 = dot(n, L).toVar(), nv = clamp(dot(n, V), 0.03, 1).toVar(), nh = sat(dot(n, safeNorm(L.add(V))));
  const sh = fibreOf(alb).mul(fibreSheen(nl0, nv, nh)).mul(fuzz.mul(1.25));
  R.directDiffuse.addAssign(C.mul(alb.mul(roughDiffuse(L, V, nl0, nv, float(0.8))).add(sh)).mul(foldShade(alb, open)).mul(crowdCloth(fuzz)));
}
export function crowdClothFill(R: N, irr: N, ao: N, n: N, V: N, alb: N, toward: N, sunlit: N, fuzz: N) {
  const on = crowdCloth(fuzz), face = dot(n, toward).toVar();
  const sh = irr.mul(fibreOf(alb)).mul(fillRim(sat(dot(n, V)), face).mul(ao).mul(fuzz.mul(1.25)));
  R.indirectDiffuse.assign(mix(R.indirectDiffuse, R.indirectDiffuse.mul(fillShape(face, ao, sunlit)).add(sh), on));
  R.indirectSpecular.mulAssign(mix(float(1), float(0.02), on));
}
