
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Part } from '../../../detail/bind.ts';
import { NB } from '../../../rig.ts';
import { source, type Attr } from '../authored.ts';
import { carried, carriedAt } from '../carry.ts';
import { ATTR } from '../folds/layout.ts';
import type { Binding, N, Vertex } from '../lane.ts';
import { RANGE } from '../slots.ts';
import { angles, drive, readings, specOf, type Spec, type Wrap } from './data.ts';

const T: N = TSL;
const { Fn, If, atan, clamp, cross, dot, float, floor, int, max, min, normalize, property, select, smoothstep, texture, vec2, vec3, vec4 } = T;

export const BAKED = 256;
const WRAPS = 2, MAPS = WRAPS * 2;
export const WIDE = 128, TALL = 192;
const STEEP = 1.6, FULL = 0.01;
const MOST = 0.9;
const FIRST = RANGE.folds[0] + 6;

function bytes(s: string) {
  const b = atob(s), out = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) out[i] = b.charCodeAt(i);
  return out;
}

export function reliefPixels(h: Float32Array, w: number, rows: number, W: Wrap, out: Uint8Array, o: number) {
  const at = (x: number, y: number) => h[Math.min(rows - 1, Math.max(0, y)) * w + ((x + w) % w)];
  const du = (2 * Math.PI * W.r) / w, dv = (W.y1 - W.y0) / rows;
  const q = (v: number) => Math.round((0.5 + 0.5 * Math.max(-1, Math.min(1, v))) * 255);
  for (let y = 0; y < rows; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, p = o + i * 4;
    out[p] = q((at(x + 1, y) - at(x - 1, y)) / (2 * du) / STEEP);
    out[p + 1] = q((at(x, y + 1) - at(x, y - 1)) / (2 * dv) / STEEP);
    out[p + 2] = q(h[i] / (2 * FULL));
    out[p + 3] = 255;
  }
}

export const FRAME_COUNT = WRAPS * 2 + 1;
let frames: THREE.Vector4[] = Array.from({ length: FRAME_COUNT }, () => new THREE.Vector4(0, 0, 1, 0));
export const shareFrames = (all: THREE.Vector4[], from: number) => { frames = all.slice(from, from + FRAME_COUNT); };
let tex: THREE.DataArrayTexture | null = null, held = '';

function sheet() {
  if (tex) return tex;
  tex = new THREE.DataArrayTexture(new Uint8Array(WIDE * TALL * 4 * MAPS).fill(128), WIDE, TALL, MAPS);
  tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true; tex.anisotropy = 4; tex.needsUpdate = true;
  return tex;
}

function load(S: Spec) {
  const R = S.relief!;
  if (R.w !== WIDE || R.h !== TALL) throw new Error(`cloth_sim relief maps are ${WIDE}x${TALL}`);
  frames[WRAPS * 2].set(R.bump ?? 1.5, R.shade ?? 0.22, R.dark ?? 0.1, R.lift ?? 0.07);
  if (held === R.data) return;
  const size = WIDE * TALL, raw = bytes(R.data), px = (sheet().image.data as Uint8Array).fill(128), h = new Float32Array(size);
  R.wraps.slice(0, WRAPS).forEach((W, m) => {
    [W.map, W.more].forEach((k, j) => {
      if (k === undefined || k < 0 || raw.length < (k + 1) * size) return;
      for (let i = 0; i < size; i++) h[i] = ((raw[k * size + i] - 128) / 127) * W.depth;
      reliefPixels(h, WIDE, TALL, W, px, (m * 2 + j) * size * 4);
    });
    frames[m * 2].set(W.x, W.z, W.side, W.y0);
    frames[m * 2 + 1].set(1 / (W.y1 - W.y0), W.r, W.lean ?? 0, 0);
  });
  tex!.needsUpdate = true;
  held = R.data;
}

export interface Relief { spec: Spec; A: Float32Array }
const baked = new WeakSet<object>();
export const bakedGeo = (g: THREE.BufferGeometry) => baked.has(g.attributes);

export function layRelief(p: Part, C: Attr) {
  const A = p.g.attributes[ATTR]?.array as Float32Array | undefined;
  if (!A || p.kind !== 'body' || p.g.userData.surf !== 'body') return 0;
  let n = 0;
  for (let i = 0; i < p.n; i++) {
    const m = Math.round(C.getX(i) * 8) - 1;
    if (m < 0 || m >= WRAPS) continue;
    A[i * 4] = 0;
    A[i * 4 + 1] = BAKED + Math.min(1, Math.max(0, C.getW(i) || 0)) * 8;
    A[i * 4 + 2] = m;
    A[i * 4 + 3] = Math.max(0.001, Math.min(1, C.getY(i) || 0));
    n++;
  }
  if (n) baked.add(p.g.attributes);
  return n;
}

export function bindRelief(b: Binding): Relief | null {
  const specs = b.parts.map((_, m) => specOf(b.skins[m]?.material)), first = specs.find((S) => S?.relief);
  if (!first) return null;
  load(first);
  let spec: Spec | null = null;
  for (let m = 0; m < b.parts.length; m++) {
    const S = specs[m], C = source(b.skins[m], '_simmask', b.parts[m].n);
    if (S?.relief && C && layRelief(b.parts[m], C)) spec ??= S;
  }
  return spec ? { spec, A: readings() } : null;
}

export function poseRelief(t: Float32Array, out: number, R: Relief, w: number) {
  const S = R.spec, g = (S.gain ?? 1) * w, of = (i: number | undefined) => (i !== undefined && S.drivers[i] ? drive(S.drivers[i], R.A) * g : 0);
  angles(t, out, R.A);
  S.relief!.wraps.slice(0, WRAPS).forEach((W, m) => {
    const o = out + (NB + FIRST) * 8 + m * 4;
    t[o] = of(W.a); t[o + 1] = of(W.b);
  });
}

export const REGION0 = 64;

export function reliefVertex(v: Vertex, a: N, region: N) {
  const r = floor(a.z.add(0.5)).toVar();
  region.assign(int(r.add(REGION0)));
  const [q, t] = v.slot(FIRST);
  const s = select(r.greaterThan(0.5), t, q).toVar();
  v.spare.assign(vec2(s.x.mul(a.w), s.y.mul(a.y.sub(BAKED)).mul(1 / 8)));
}

const SLOPE: N = property('vec3', 'simSlope'), CAVITY: N = property('float', 'simCavity');

export function reliefShade(mat: THREE.MeshStandardNodeMaterial, region: N, was: { color: N; normal: N; ao: N }, FRAMES: N, from: number) {
  const LOOK = FRAMES.element(int(from + WRAPS * 2));
  const m = mat as N, map = sheet(), [ka, kb] = carried(), at = carriedAt;
  const plainColor = m.colorNode, plainNormal = m.normalNode, plainAo = m.aoNode;
  const on = region.greaterThan(int(REGION0 - 1));
  m.colorNode = Fn(() => {
    const r = clamp(region.sub(int(REGION0)), int(0), int(WRAPS - 1)).toVar();
    const F0 = FRAMES.element(r.mul(int(2)).add(int(from))).toVar(), F1 = FRAMES.element(r.mul(int(2)).add(int(from + 1))).toVar();
    const dy = at.y.sub(F0.w).toVar(), ox = at.x.sub(F0.x).mul(F0.z).toVar(), oz = at.z.sub(F0.y.add(F1.z.mul(dy))).toVar();
    const uv = vec2(atan(ox, oz).mul(1 / (2 * Math.PI)), clamp(dy.mul(F1.x), 0.5 / TALL, 1 - 0.5 / TALL)).toVar();
    const n = T.normalViewGeometry, pv = T.positionView;
    const p1 = pv.dFdx().toVar(), p2 = pv.dFdy().toVar(), a1 = at.dFdx().toVar(), a2 = at.dFdy().toVar();
    const step = (g: N): N => vec2(g.x.sub(floor(g.x.add(0.5))), g.y);
    const g1 = step(uv.dFdx()).toVar(), g2 = step(uv.dFdy()).toVar();
    const near = smoothstep(10, 16, pv.z.negate()).oneMinus().toVar();
    const out = vec4(0).toVar();
    SLOPE.assign(vec3(0)); CAVITY.assign(0);
    If(on, () => {
      const base = vec4(was.color).toVar();
      out.assign(base);
      const a = ka.mul(near).toVar(), b = kb.mul(near).toVar();
      If(a.add(b).greaterThan(0.004), () => {
        const l = r.mul(int(2)), read = (i: N, k: N) => texture(map, uv).depth(i).grad(g1, g2).xyz.sub(0.5).mul(2).mul(k);
        const f = read(l, a).toVar();
        If(b.greaterThan(0.004), () => { f.addAssign(read(l.add(int(1)), b)); });
        const t = f.x.mul(STEEP).mul(F1.y).div(max(ox.mul(ox).add(oz.mul(oz)), 1e-4)).toVar();
        const g = vec3(t.mul(oz).mul(F0.z), f.y.mul(STEEP), t.mul(ox).negate()).toVar();
        const q2 = cross(p2, n).toVar(), q1 = cross(n, p1), det = dot(p1, q2).toVar();
        const keep = (p: N, d: N): N => clamp(T.length(p).div(max(T.length(d), 1e-7)), 0.6, 1.6);
        const grad = q2.mul(dot(g, a1).mul(keep(p1, a1))).add(q1.mul(dot(g, a2).mul(keep(p2, a2)))).div(select(det.lessThan(0), min(det, -1e-12), max(det, 1e-12)));
        const k = smoothstep(0.15, 0.5, dot(base.rgb, vec3(0.2126, 0.7152, 0.0722))).mul(-0.3).add(1).toVar();
        const bump = grad.mul(LOOK.x.mul(k).negate()).toVar(), e = T.length(bump).div(MOST).toVar();
        SLOPE.assign(bump.div(e.mul(e).add(1).sqrt()));
        const h = f.z.mul(2).mul(k).toVar(), low = clamp(h.negate(), 0, 1.5).toVar(), high = clamp(h, 0, 1.5);
        CAVITY.assign(low);
        out.assign(vec4(base.rgb.mul(float(1).sub(low.mul(LOOK.z)).add(high.mul(LOOK.w))), base.a));
      });
    }).Else(() => { out.assign(vec4(plainColor)); });
    return out;
  })();
  m.normalNode = select(on, normalize(vec3(was.normal).add(SLOPE)), plainNormal);
  m.aoNode = select(on, float(was.ao).mul(CAVITY.mul(LOOK.y).negate().add(1)), plainAo);
}
