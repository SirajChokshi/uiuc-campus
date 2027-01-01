
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { worn } from '../../shading.ts';
import { INV_PI, lum, sat, sq } from '../shade/light.ts';

type N = any;
const T: N = TSL;
const { If, abs, atan, clamp, cross, dot, float, floor, fract, max, min, mix, select, smoothstep, step, texture, vec2, vec3 } = T;

export const SIZE = 512;
export const THREADS = 64;
const ROUND = 20, TALL = 0.023;
export const LOOK = { grain: 0.18, relief: 0.12, diffuse: 1.05, wrap: 0.12, fuzz: 0.1 };

export function denimOf(x: Record<string, unknown> | undefined) {
  const v = x?.denim;
  return typeof v === 'number' && Number.isFinite(v) ? Math.min(1.5, Math.max(0, v)) : 0;
}

function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export function twillPixels() {
  const S = SIZE, n = THREADS, per = S / n, r = rng(71);
  const tone = Float32Array.from({ length: n }, () => r() * 2 - 1), thick = Float32Array.from({ length: n }, () => 0.8 + 0.3 * r());
  const weft = Float32Array.from({ length: n }, () => r() * 2 - 1);
  const K = 16, slub = Float32Array.from({ length: n * K }, () => r() * 2 - 1);
  const along = (i: number, y: number) => {
    const f = (y / S) * K + i * 0.37, k = Math.floor(f), t = f - k, e = t * t * (3 - 2 * t);
    return slub[i * K + (k % K)] * (1 - e) + slub[i * K + ((k + 1) % K)] * e;
  };
  const G = 8, lat = [0, 1, 2].map(() => Float32Array.from({ length: G * G }, () => r() * 2 - 1));
  const slow = (l: number, x: number, y: number) => {
    const fx = (x / S) * G, fy = (y / S) * G, i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j;
    const a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v), at = (p: number, q: number) => lat[l][(q % G) * G + (p % G)];
    return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
  };
  const H = new Float32Array(S * S), C = new Float32Array(S * S);
  const fuzz = Float32Array.from({ length: S * S }, () => r() - 0.5);
  const F = (x: number, y: number) => fuzz[((y + S) % S) * S + ((x + S) % S)];
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const fx = ((((x + 0.5) / per + 0.6 * slow(0, x, y)) % n) + n) % n, fy = ((((y + 0.5) / per + 0.6 * slow(1, x, y)) % n) + n) % n;
    const i = Math.min(n - 1, Math.floor(fx)), j = Math.min(n - 1, Math.floor(fy)), u = fx - i - 0.5, v = fy - j - 0.5;
    const ph = (((fy - i) % 4) + 4) % 4, over = Math.min(1, Math.max(0, Math.min(ph - 0.15, 3.35 - ph) * 2.2));
    const sl = along(i, y), w = 0.5 * thick[i] * (1 + 0.2 * sl);
    const crown = Math.sqrt(Math.max(0, 1 - (u / w) ** 2)), pick = Math.sqrt(Math.max(0, 1 - (v / 0.55) ** 2));
    const hw = crown * (0.35 + 0.65 * over), hf = pick * (0.75 - 0.5 * over);
    const o = y * S + x, top = Math.min(1, Math.max(0, (hw - hf) * 4 + 0.5));
    const f = (F(x, y) + F(x + 1, y) + F(x, y + 1) + F(x + 1, y + 1) + F(x - 1, y) + F(x, y - 1)) / 6;
    const clear = 0.75 + 0.4 * slow(2, x, y);
    H[o] = Math.max(hw, hf) * clear + 0.3 * f;
    const warp = 0.08 * tone[i] + 0.16 * sl + 0.2 * (crown - 0.6) - 0.1;
    const pale = 0.32 + 0.1 * weft[j] + 0.15 * (pick - 0.6);
    C[o] = (warp * top + pale * (1 - top)) * clear + 0.9 * f;
  }
  let mean = 0, hm = 0;
  for (let o = 0; o < S * S; o++) { mean += C[o]; hm += H[o]; }
  mean /= S * S; hm /= S * S;
  let dev = 0;
  for (let o = 0; o < S * S; o++) dev += (C[o] - mean) ** 2;
  const k = 0.17 / Math.sqrt(dev / (S * S));
  const px = new Uint8Array(S * S * 4), q = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));
  const h = (x: number, y: number) => H[((y + S) % S) * S + ((x + S) % S)];
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const o = (y * S + x) * 4;
    px[o] = q(0.5 + (h(x + 1, y) - h(x - 1, y)) * 0.8);
    px[o + 1] = q(0.5 + (h(x, y + 1) - h(x, y - 1)) * 0.8);
    px[o + 2] = q(0.5 + (C[y * S + x] - mean) * k);
    px[o + 3] = q(0.5 + (H[y * S + x] - hm) * 0.6);
  }
  return px;
}

let twill: THREE.DataTexture | null = null;
function twillTex() {
  if (twill) return twill;
  twill = new THREE.DataTexture(twillPixels(), SIZE, SIZE, THREE.RGBAFormat);
  twill.wrapS = twill.wrapT = THREE.RepeatWrapping;
  twill.magFilter = THREE.LinearFilter; twill.minFilter = THREE.LinearMipmapLinearFilter;
  twill.generateMipmaps = true; twill.anisotropy = 8; twill.needsUpdate = true;
  return twill;
}

export function denimAxis(g: THREE.BufferGeometry, k: number) {
  const P = g.attributes.position, S = g.attributes.aSurf;
  let x0 = 9, x1 = -9, z0 = 9, z1 = -9;
  for (let i = 0; i < P.count; i++) {
    if (Math.round(S.getX(i)) !== 1) continue;
    const y = P.getY(i);
    if (y < 0.3 || y > 0.7) continue;
    const x = Math.abs(P.getX(i)), z = P.getZ(i);
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
  }
  return x1 > x0 ? new THREE.Vector4((x0 + x1) / 2, (z0 + z1) / 2, k, 0) : new THREE.Vector4(0.1, 0.04, k, 0);
}

export const DENIM = T.property('float', 'chrDenim');

const SLOPE = T.property('vec3', 'chrTwill');

export function denimSurface(kind: N, p: N, bumps: boolean) {
  const A = worn('surfDenim', 'vec4'), on = step(abs(kind.sub(1)), 0.5).mul(min(A.z, 1));
  if (!bumps) return { on, read: (): N => float(0), bump: (n: N): N => n };
  const read = (): N => {
    const side = select(p.x.lessThan(0), float(-1), float(1)).toVar();
    const ox = p.x.sub(A.x.mul(side)), oz = p.z.sub(A.y);
    const uv = vec2(atan(oz, ox.mul(side)).mul(ROUND / (Math.PI * 2)), p.y.mul(1 / TALL)).toVar();
    const fix = (g: N): N => vec2(g.x.sub(floor(g.x.div(ROUND).add(0.5)).mul(ROUND)), g.y);
    const a = fix(uv.dFdx()).toVar(), b = fix(uv.dFdy()).toVar();
    const n = T.normalViewGeometry, pv = T.positionView, p1 = pv.dFdx().toVar(), p2 = pv.dFdy().toVar();
    const foot = max(T.length(a), T.length(b)).mul(THREADS);
    const seen = smoothstep(0.8, 2.0, foot).oneMinus().mul(on).mul(A.z).toVar();
    const out = float(0).toVar();
    SLOPE.assign(vec3(0));
    If(seen.greaterThan(0.01), () => {
      const t = texture(twillTex(), fract(uv)).grad(a, b).sub(0.5).mul(seen).toVar();
      out.assign(t.z.mul(LOOK.grain * 2));
      const q2 = cross(p2, n).toVar(), q1 = cross(n, p1), det = dot(p1, q2).toVar();
      const inv = select(det.lessThan(0), min(det, -1e-12), max(det, 1e-12));
      const grad = q2.mul(dot(t.xy, a)).add(q1.mul(dot(t.xy, b))).div(inv).mul((LOOK.relief * TALL) / THREADS * 2).toVar();
      SLOPE.assign(grad.mul(min(float(1), float(0.6).div(max(T.length(grad), 1e-4)))));
    });
    return out;
  };
  return { on, read, bump: (n: N): N => T.normalize(n.sub(SLOPE)) };
}

export function denimColour(c: N, grain: N, raw: N): N {
  const faded = smoothstep(0.02, 0.12, lum(c));
  const thread = smoothstep(0.75, 1.0, raw.x.div(max(raw.z, 1e-3)));
  const k = grain.mul(mix(float(0.75), float(1.2), faded)).mul(thread.oneMinus());
  return max(mix(c, vec3(lum(c)), sat(k).mul(0.5)).mul(k.add(1)), 0);
}

export function denimTerms(n: N, V: N, alb: N, open: N) {
  return {
    n, V, alb,
    nv: clamp(dot(n, V), 0.03, 1).toVar(),
    cavity: mix(vec3(1), mix(alb, vec3(1), 0.6), sat(float(1).sub(open).mul(0.7))).toVar(),
    fuzz: mix(alb, max(alb, 0.002).sqrt(), 0.35).mul(LOOK.fuzz).toVar(),
  };
}

export function denimLit(t: ReturnType<typeof denimTerms>, L: N, C: N, R: N) {
  const nl = dot(t.n, L).toVar();
  const d = sat(nl.add(LOOK.wrap).div(1 + LOOK.wrap)).toVar();
  const back = dot(L, t.V).sub(nl.mul(t.nv)), most = mix(float(1), max(d, t.nv), step(0, back));
  const rough = max(d.mul(back.mul(0.22).div(most.add(0.05)).add(0.82)), 0).toVar();
  const body = rough.div(rough.mul(0.25).add(0.9)).mul(LOOK.diffuse * INV_PI);
  const edge = sq(sq(t.nv.oneMinus())).mul(sat(nl.add(0.3))).mul(INV_PI);
  R.directDiffuse.addAssign(C.mul(t.alb.mul(body).add(t.fuzz.mul(edge))).mul(t.cavity));
}

export function denimFill(t: ReturnType<typeof denimTerms>, R: N, irr: N, ao: N, toward: N, sunlit: N) {
  const { n, nv } = t;
  const face = dot(n, toward), k = sunlit.oneMinus();
  const form = mix(float(1), clamp(face.mul(0.85).add(1.1), 0.6, 1.5), k);
  const rim = sq(sq(nv.oneMinus())).mul(INV_PI).mul(ao);
  R.indirectDiffuse.assign(R.indirectDiffuse.mul(form).mul(1.1).add(irr.mul(t.fuzz).mul(rim)));
  R.indirectSpecular.assign(vec3(0));
}
