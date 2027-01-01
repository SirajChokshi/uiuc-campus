import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { EnvUniforms } from '../render/api.ts';
import { CARD } from './budget.ts';
import { BAKE_RANGE, VIEWS } from './impostor.ts';
import { SIDE, type ClearanceMap } from './clearance.ts';
import { EASE, FIT, OPEN, STOP } from './fit.ts';
import { sprayTone } from './realism/seasonal-shade.ts';
import { inView } from './realism/trees-clear.ts';
import { lampLight } from './realism/trees-lamps.ts';
import { dissolveKeeps } from './popin/nature-dissolve.ts';
import { handoverMask, handoverPlace, handsOver } from './rendering/meadow-fade.ts';

export type N = any;
export const { attribute, uniform, varying, vec2, vec3, vec4, float, sin, cos, abs, mix, max, min, clamp, floor, mod, step, smoothstep, length, normalize, texture, positionGeometry, normalGeometry, uv, cameraViewMatrix, screenCoordinate, interleavedGradientNoise, atan, renderGroup, normalView, positionViewDirection, diffuseColor, specularColor, specularColorBlended, specularF90 } = TSL as N;

const { faceDirection, positionWorld, select } = TSL as N;
const shared = (v: unknown) => uniform(v).setGroup(renderGroup);

export const env = {
  time: shared(0) as N,
  eye: shared(new THREE.Vector3()) as N,
  wind: vec2(0.6, -0.5) as N,
  sun: shared(new THREE.Vector3(0.5, 0.7, 0.4)) as N,
  wet: float(0) as N,
  snow: float(0) as N,
};

export function bindEnv(u: EnvUniforms | undefined) {
  if (!u) return;
  const w: N = u.wind;
  env.wind = w.xz.mul(0.22).clamp(-2.2, 2.2);
  env.wet = u.wetness;
  env.snow = u.snow;
}

const toView = (n: N) => cameraViewMatrix.mul(vec4(n, 0)).xyz.normalize();

export const STRIDE = 12;

export class Batch {
  readonly mesh: THREE.Mesh;
  readonly geo: THREE.InstancedBufferGeometry;
  private buf!: THREE.InstancedInterleavedBuffer;
  data!: Float32Array;
  count = 0;
  shadowOnly = false;
  settled = false;

  readonly tris: number;
  readonly stride: number;

  constructor(src: THREE.BufferGeometry, mat: THREE.Material | Dress, cap = 64, shadow: boolean | 'only' = true, fitted = false) {
    this.stride = fitted ? STRIDE + FIT : STRIDE;
    this.tris = (src.index?.count ?? src.attributes.position.count) / 3;
    this.geo = new THREE.InstancedBufferGeometry();
    for (const k in src.attributes) if (!(shadow === 'only' && (k === 'crown' || k === 'card'))) this.geo.setAttribute(k, src.attributes[k]);
    this.geo.setIndex(src.index);
    this.geo.instanceCount = 0;
    this.alloc(cap);
    this.mesh = new THREE.Mesh(this.geo, 'own' in mat ? mat.material : mat);
    this.mesh.frustumCulled = false;
    this.mesh.userData.placements = { at: 'iA', scale: 'iB' };
    if ('own' in mat) { this.mesh.userData.dress = mat.own; this.mesh.userData.placements.bounded = this.mesh.userData.reorder = true; }
    this.mesh.matrixAutoUpdate = false;
    this.mesh.castShadow = !!shadow;
    this.mesh.receiveShadow = shadow !== 'only';
    if (shadow === 'only') {
      this.mesh.onBeforeShadow = () => { this.geo.instanceCount = this.count; };
      this.mesh.onAfterShadow = () => { this.geo.instanceCount = 0; };
      this.shadowOnly = true;
    }
    this.mesh.visible = false;
  }

  private alloc(cap: number) {
    const old = this.data;
    const S = this.stride;
    this.data = new Float32Array(cap * S);
    if (old) { this.data.set(old); this.geo.dispose(); }
    this.buf = new THREE.InstancedInterleavedBuffer(this.data, S, 1);
    if (!this.settled) this.buf.setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('iA', new THREE.InterleavedBufferAttribute(this.buf, 4, 0));
    this.geo.setAttribute('iB', new THREE.InterleavedBufferAttribute(this.buf, 4, 4));
    this.geo.setAttribute('iC', new THREE.InterleavedBufferAttribute(this.buf, 4, 8));
    if (S > STRIDE) {
      this.geo.setAttribute('iD', new THREE.InterleavedBufferAttribute(this.buf, 4, 12));
      this.geo.setAttribute('iE', new THREE.InterleavedBufferAttribute(this.buf, 4, 16));
    }
  }

  next() {
    if ((this.count + 1) * this.stride > this.data.length) this.alloc((this.data.length / this.stride) * 2);
    return this.count++ * this.stride;
  }
  push(src: Float32Array, o: number, fit?: Float32Array, f = 0) {
    const d = this.next();
    for (let k = 0; k < STRIDE; k++) this.data[d + k] = src[o + k];
    if (fit) for (let k = 0; k < FIT; k++) this.data[d + STRIDE + k] = fit[f + k];
    return d;
  }
  load(src: Float32Array, n: number) {
    if (n * this.stride > this.data.length) this.alloc(2 ** Math.ceil(Math.log2(n)));
    if (this.settled) this.buf.setUsage(THREE.StaticDrawUsage);
    this.data.set(src.subarray(0, n * this.stride));
    this.count = n;
    this.commit();
  }
  commit() {
    this.geo.instanceCount = this.shadowOnly ? 0 : this.count;
    this.mesh.visible = this.count > 0;
    if (!this.count) return;
    this.buf.clearUpdateRanges();
    this.buf.addUpdateRange(0, this.count * this.stride);
    this.buf.needsUpdate = true;
  }
}

const rotY = (v: N, c: N, s: N) => vec3(v.x.mul(c).add(v.z.mul(s)), v.y, v.z.mul(c).sub(v.x.mul(s)));

class FoliageLighting extends THREE.PhysicalLightingModel {
  m: FoliageMaterial;
  constructor(m: FoliageMaterial) { super(); this.m = m; }
  override direct(input: N, builder: N) {
    const { lightDirection, lightColor, reflectedLight, lightNode } = input;
    const { leaf, glow } = this.m;
    const sun = !!lightNode?.light?.isSunLight;
    const nl = normalView.dot(lightDirection), albedo = diffuseColor.rgb;
    if (!sun) return super.direct({ ...input, lightColor: lampLight(input, nl, leaf, this.m.open) }, builder);
    const pass = glow.x;
    const wrap = max(nl.add(0.7).div(1.7).sub(max(nl, 0)), 0).mul(0.5);
    const back = max(positionViewDirection.dot(lightDirection.negate()), 0);
    const peak = max(max(albedo.r, albedo.g), max(albedo.b, 0.02));
    const hue = mix(albedo, albedo.mul(albedo).div(peak), 0.55).mul(1.5);
    const through = pass.mul(0.8).add(0.2).mul(max(nl.negate().add(0.4), 0).mul(0.32).add(back.pow(2.5).mul(glow.y.mul(1.2).add(0.5))));
    reflectedLight.directDiffuse.addAssign(lightColor.mul(albedo.mul(wrap).add(hue.mul(through))).mul(leaf.mul(1 / Math.PI)));
    super.direct({ ...input, lightColor: lightColor.mul(mix(float(1), pass.mul(0.6).add(0.4), leaf)) }, builder);
  }
}
export class MatteMaterial extends THREE.MeshStandardNodeMaterial {
  override setupSpecular() {
    const f0 = mix(float(0.012), float(0.03), env.wet);
    specularColor.assign(vec3(f0)); specularColorBlended.assign(vec3(f0));
    specularF90.assign(mix(float(0.15), float(0.5), env.wet));
  }
}
class FoliageMaterial extends MatteMaterial {
  leaf: N = float(1);
  glow: N = vec2(1, 0.3);
  open: N = float(1);
  override setupLightingModel() { return new FoliageLighting(this); }
}
const foliage = (roughness: number) => {
  const m = new FoliageMaterial({ roughness, metalness: 0, side: THREE.DoubleSide });
  m.shadowSide = THREE.DoubleSide;
  return m;
};

function chord(o: N) {
  const b = o.dot(env.sun), oo = o.dot(o);
  return max(max(b.mul(b).sub(oo).add(1), 0).sqrt().sub(b), 0);
}
function throughCrown(o: N, path: N, toEye: N, density: number) {
  const r2 = o.dot(o), facing = abs(o.dot(toEye)).div(max(r2, 0.01).sqrt());
  return vec2(path.mul(-density).exp(), facing.oneMinus().mul(smoothstep(0.2, 1.1, r2)));
}

function weather(albedo: N, nWorld: N) {
  const wet = albedo.mul(mix(float(1), float(0.72), env.wet));
  return mix(wet, vec3(0.8, 0.83, 0.88), env.snow.mul(smoothstep(0.3, 0.85, nWorld.y)).mul(0.75));
}

export const fadeRange = (a0 = -2, a1 = -1, b0 = 1e6, b1 = 1e6 + 1): N => uniform(new THREE.Vector4(a0, a1, b0, b1));

export const stagger = (seed: number) => 1 + 0.15 * seed;
const staggered = (dist: N, seed: N) => dist.mul(seed.mul(0.15).add(1));
const fadeMask = (dist: N, range: N, seed: N) => fadeAt(varying(staggered(dist, seed)), range);
function fadeAt(d: N, range: N) {
  const noise = interleavedGradientNoise(screenCoordinate.xy);
  const fin = clamp(d.sub(range.x).div(max(range.y.sub(range.x), 1e-3)), 0, 1), fout = clamp(d.sub(range.z).div(max(range.w.sub(range.z), 1e-3)), 0, 1);
  return noise.lessThan(fin).and(noise.greaterThanEqual(fout));
}

function unfolded(offset: N, at: N, dist: N, range: N, seed: N): N {
  const d = staggered(dist, seed), end = range.z.add(max(range.w.sub(range.z), 1e-3));
  return at.add(d.lessThan(range.x.sub(0.01)).or(d.greaterThan(end.add(0.01))).select(vec3(0), offset));
}

const clear = { tex: null as THREE.DataTexture | null, view: shared(new THREE.Vector4(0, 0, -1, 1)) as N, span: shared(new THREE.Vector2()) as N, keep: null as N };

function outdoors(): N {
  if (clear.keep) return clear.keep;
  const t = (clear.tex = new THREE.DataTexture(new Uint8Array(SIDE * SIDE * 4), SIDE, SIDE, THREE.RGBAFormat, THREE.UnsignedByteType));
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.needsUpdate = true;
  const y = positionWorld.y, q: N = texture(t, positionWorld.xz.mul(clear.view.w)).mul(clear.span.y).add(clear.span.x);
  const within = (lo: N, hi: N) => step(lo, y).mul(step(y, hi));
  const off = abs(positionWorld.xz.sub(clear.view.xy));
  return (clear.keep = max(within(q.x, q.y), within(q.z, q.w)).mul(step(max(off.x, off.y), clear.view.z)).lessThan(0.5));
}

export function bindClearance(m: ClearanceMap) {
  outdoors();
  clear.view.value.set(m.x, m.z, m.half, 1 / (m.cell * SIDE));
  clear.span.value.set(m.datum, m.unit * 255);
  clear.tex!.image.data = new Uint8Array(m.data.buffer);
  clear.tex!.needsUpdate = true;
}

function lifted(y: N, code: N, usual: N): N {
  const top = floor(code.add(0.5).div(65536)), rest = code.sub(top.mul(65536)), up = floor(rest.add(0.5).div(256));
  const base = max(rest.sub(up.mul(256)).div(20), 0.05), to = up.div(20), end = max(top.mul(0.25), max(base, to).add(0.1));
  const h = select(y.lessThan(base), y.mul(to.div(base)), to.add(y.sub(base).mul(end.sub(to).div(end.sub(base)))));
  return select(code.greaterThan(0).and(y.greaterThan(0)), h, usual);
}

function reshape(p: N, h: N): N {
  const D = attribute('iD', 'vec4'), E = attribute('iE', 'vec4');
  const U = E.xy, V = vec2(U.y.negate(), U.x), o = vec2(p.xz.dot(U), p.xz.dot(V));
  const ease = smoothstep(E.z, E.z.add(EASE), h), code = mix(D.yw, D.xz, step(0, o)), q = floor(code.mul(0.5));
  const give = code.sub(q.mul(2)).mul(ease.oneMinus()), a = abs(o);
  const back = max(a.sub(E.w), 0).mul(give);
  const stop = q.div(STOP).add(ease.mul(OPEN)).add(step(q, 0.5).mul(1e4));
  const held = o.sign().mul(max(back, a.sub(stop)));
  return p.sub(vec3(U.mul(held.x).add(V.mul(held.y)), 0).xzy);
}

export interface Look { map: THREE.Texture; flipBack?: boolean; cutout: boolean; range: N; mode?: 'fade' | 'shrink' | 'shadow';
  tree?: boolean }

const graphs = new Map<string, N>(), finishes = new Map<string, N>();

export interface Dress { material: THREE.Material; own: { map: THREE.Texture; range: THREE.Vector4 } }
const mapOf = (f: N) => f.object.userData.dress.map, rangeOf = (f: N) => f.object.userData.dress.range;
function ownMap(first: THREE.Texture, read: (f: N) => THREE.Texture): N {
  const t = texture(first, uv());
  t.mergeable = false;
  return t.onObjectUpdate(read);
}
const kindOf = (t?: THREE.Texture) => (t ? `${t.type},${t.format},${t.colorSpace},${t.minFilter},${t.magFilter}` : '');

export function plantMaterial(o: Look): Dress {
  const mode = o.mode ?? 'fade', hand = mode === 'shrink' && handsOver(o.range.value), key = `${mode}|${o.cutout}|${!!o.tree}${hand ? '|hand' : ''}`;
  const own = { map: o.map, range: o.range.value };
  let g = graphs.get(key);
  if (!g) {
    const range: N = uniform(own.range).onObjectUpdate(rangeOf);
    const A = attribute('iA', 'vec4'), B = attribute('iB', 'vec4'), C = attribute('iC', 'vec4'), T = attribute('tint', 'vec4');
    const c = cos(A.w), s = sin(A.w);
    const dist = length(A.xyz.sub(env.eye));
    const leaf = step(0, T.w), amp = abs(T.w);
    const scale = mode === 'shrink' ? B.xyz.mul(smoothstep(range.z, range.w, dist).oneMinus()) : B.xyz;
    const K = mode === 'shadow' ? null : attribute('crown', 'vec4');
    const body = rotY(positionGeometry.mul(scale), c, s);
    let local: N = body, extent: N = float(1);
    if (mode === 'fade') {
      const F = attribute('card', 'vec4'), size = floor(F.w.div(262144)), code = F.w.sub(size.mul(262144)), hi = floor(code.div(512));
      extent = size.mul(0.5).mul(B.y);
      const fx = hi.div(511).mul(2).sub(1), fz = code.sub(hi.mul(512)).div(511).mul(2).sub(1);
      const v = normalize(env.eye.sub(A.xyz));
      const n0 = normalize(rotY(vec3(fx, max(float(1).sub(fx.mul(fx)).sub(fz.mul(fz)), 0.001).sqrt(), fz), c, s));
      const facing = n0.dot(v), n = n0.mul(step(0, facing).mul(2).sub(1));

      const k = smoothstep(0, 0.2, abs(facing)).mul(mix(float(0.2), float(0.6), smoothstep(12, 90, dist)));
      const o = rotY(F.xyz.mul(scale), c, s), t = normalize(mix(n, v, k)), axis = n.cross(t), d = n.dot(t);
      local = body.add(o.mul(d.sub(1))).add(axis.cross(o)).add(axis.mul(axis.dot(o).div(d.add(1))));
    }
    const phase = B.w.mul(6.283).add(A.x.mul(0.05)).add(A.z.mul(0.04)), t = env.time;
    const gust = sin(t.mul(0.9).add(phase)).mul(0.5).add(sin(t.mul(2.1).add(phase.mul(1.7))).mul(0.25)).add(0.6);
    const fl = sin(t.mul(7).add(positionGeometry.x.mul(3.1)).add(positionGeometry.y.mul(2.3)).add(positionGeometry.z.mul(2.7))).mul(leaf).mul(amp).mul(0.12).mul(length(env.wind));
    const off = env.wind.mul(gust.mul(amp));
    const blown = local.add(vec3(off.x.add(fl), fl.mul(0.7), off.y.sub(fl)));
    const placed = o.tree ? reshape(vec3(blown.x, lifted(body.y, C.w, body.y).add(blown.y.sub(body.y)), blown.z), local.y) : blown;
    g = { pos: mode === 'fade' ? unfolded(placed, A.xyz, dist, range, B.w) : hand ? handoverPlace(placed, A.xyz, dist, range, B.w) : A.xyz.add(placed) };
    if (mode !== 'shadow') {
      const tree = mode === 'fade';
      const nW = varying(normalize(rotY(normalGeometry.div(max(B.xyz, vec3(0.001))), c, s))).normalize();
      const o3 = rotY(K.xyz, c, s), path = chord(o3), toEye = normalize(env.eye.sub(A.xyz.add(local)));
      const light = varying(vec3(throughCrown(o3, path, toEye, tree ? 1.0 : 1.5), K.w)), glow = light.xy;
      Object.assign(g, {
        tint: varying(T.xyz.mul(mix(vec3(1), tree ? C.xyz.mul(sprayTone(K, positionGeometry.sub(attribute('card', 'vec4').xyz), B.w)) : C.xyz, leaf))), nW, glow, open: light.z,
        normal: toView(nW), rough: mix(float(0.92), float(0.6), env.wet), leaf: (g.leafV = varying(leaf)),
        ao: mix(float(tree ? 0.45 : 0.6), float(1), light.z),

        lift: varying(leaf.mul(tree ? path.mul(extent).mul(smoothstep(-0.1, 0.5, toEye.dot(env.sun.negate())).mul(0.9).add(0.2)).add(extent.mul(0.1).add(0.3)) : path.mul(0.5).add(0.12))),
        mask: tree ? fadeMask(dist, range, B.w).and(dissolveKeeps()).and(outdoors()).and(inView(env.eye, g.leafV)) : null,
      });
    }
    if (hand) g.mask = handoverMask(dist, range, B.w);
    graphs.set(key, g);
  }
  const fk = `${key}|${kindOf(o.map)}`;
  let f = finishes.get(fk);
  if (!f) {
    finishes.set(fk, (f = {}));
    if (mode === 'shadow') { if (o.cutout) f.color = vec4(0, 0, 0, ownMap(o.map, mapOf).a); }
    else {
      const tex = ownMap(o.map, mapOf);
      f.color = vec4(weather(tex.rgb.mul(g.tint), g.nW), o.cutout ? tex.a : float(1));
    }
  }
  if (mode === 'shadow') {
    if (f.m) return { material: f.m, own };
    const m: THREE.MeshBasicNodeMaterial = (f.m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide }));
    m.shadowSide = THREE.DoubleSide;
    m.positionNode = g.pos;
    if (o.cutout) { m.colorNode = f.color; m.alphaTest = 0.5; }
    if (o.tree) m.maskNode = outdoors();
    return { material: m, own };
  }
  const side = o.flipBack ? 'flipped' : 'm';
  if (f[side]) return { material: f[side], own };
  const m: FoliageMaterial = (f[side] = foliage(0.9));
  m.positionNode = g.pos;
  m.colorNode = f.color;
  m.normalNode = o.flipBack ? (g.flipped ??= g.normal.mul(faceDirection)) : g.normal;
  m.roughnessNode = g.rough;
  m.aoNode = g.ao;
  (m as N).receivedShadowPositionNode = (g.shade ??= positionWorld.add(env.sun.mul(g.lift)));
  m.leaf = g.leaf;
  m.glow = g.glow;
  m.open = g.open;
  if (o.cutout) m.alphaTest = 0.5;
  if (g.mask) m.maskNode = g.mask;
  return { material: m, own };
}

export function impostorMaterial(albedoTex: THREE.Texture, normalTex: THREE.Texture, grid: THREE.Vector2, range: N, shadowOnly = false, thin?: N) {
  const m = foliage(0.92);
  const A = attribute('iA', 'vec4'), B = attribute('iB', 'vec4'), C = attribute('iC', 'vec4');
  const toEye = env.eye.sub(A.xyz);
  const dist = length(toEye);
  const dir = normalize((shadowOnly ? env.sun.xz : toEye.xz).add(vec2(1e-4, 0)));
  const right = vec2(dir.y, dir.x.negate());
  const rank = staggered(dist, B.w), vis = step(range.x, rank).mul(step(rank, range.w));
  const q = positionGeometry;
  const sway = env.wind.mul(q.y.mul(q.y).mul(0.25)).mul(sin(env.time.mul(0.9).add(B.w.mul(6.283))).mul(0.5).add(0.6));
  let grow: N = vis, wide: N = vis;
  if (thin) {
    const k = dist.div(clamp(B.y.add(B.x.mul(2)), CARD[0], CARD[1]).mul(thin.x));
    grow = vis.mul(smoothstep(0.85, 1, k).oneMinus());
    wide = grow.mul(float(1).add(thin.y.mul(smoothstep(0.2, 0.7, k))));
  }
  const xz = right.mul(q.x.mul(B.x)).add(sway).mul(wide);
  m.positionNode = A.xyz.add(reshape(vec3(xz.x, q.y.mul(B.y).mul(grow), xz.y), B.y.mul(0.6)));

  const ang = atan(dir.x, dir.y).sub(A.w).div((Math.PI * 2) / VIEWS).add(VIEWS * 8);
  const view = floor(shadowOnly ? ang.add(0.5) : ang);
  const cellOf = (v: N) => {
    const cell = B.z.mul(VIEWS).add(mod(v, VIEWS));
    return vec2(mod(cell, grid.x).add(q.x.mul(0.5).add(0.5)), floor(cell.div(grid.x).add(0.001)).add(q.y.oneMinus())).div(vec2(grid.x, grid.y));
  };
  const st = varying(cellOf(view));
  const tex = texture(albedoTex, st);
  m.alphaTest = 0.5;
  if (shadowOnly) { m.colorNode = vec4(0, 0, 0, tex.a); m.maskNode = outdoors(); return m; }
  const st2 = varying(cellOf(view.add(1))), w = varying(smoothstep(0.2, 0.8, ang.sub(view)));
  const tex2 = texture(albedoTex, st2), nm0 = texture(normalTex, st), nm1 = texture(normalTex, st2);
  const w0 = w.oneMinus().mul(tex.a.add(0.02)), w1 = w.mul(tex2.a.add(0.02)), f = w1.div(w0.add(w1));
  const rgb = mix(tex.rgb, tex2.rgb, f), nm = mix(nm0, nm1, f), cover = min(mix(tex.a, tex2.a, w).mul(w.mul(w.oneMinus()).mul(0.8).add(1)), 1);
  const basis = varying(vec4(right, dir));
  const n = nm.xyz.mul(2).sub(1);
  const nW = normalize(vec3(basis.x.mul(n.x).add(basis.z.mul(n.z)), n.y, basis.y.mul(n.x).add(basis.w.mul(n.z))));
  const albedo = weather(rgb.mul(BAKE_RANGE).mul(mix(vec3(1), varying(C.xyz), nm.w)), nW);
  m.colorNode = vec4(albedo, cover);
  m.normalNode = toView(nW);
  m.leaf = nm.w;
  const e = varying(vec2(q.x.mul(1.3), q.y.sub(0.62).mul(2.7)));
  const front = max(float(0.7).sub(e.dot(e).mul(0.8)), 0).sqrt();
  const o = vec3(basis.x.mul(e.x).add(basis.z.mul(front)), e.y, basis.y.mul(e.x).add(basis.w.mul(front)));
  m.glow = throughCrown(o, chord(o), vec3(basis.z, 0, basis.w), 1.0);
  m.maskNode = fadeMask(dist, range, B.w).and(outdoors());
  return m;
}

export function quadGeometry() {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
}

export const treeKit = { env, rotY, toView, lifted, reshape, outdoors, weather, chord, throughCrown, fadeMask, fadeAt, staggered, unfolded };
