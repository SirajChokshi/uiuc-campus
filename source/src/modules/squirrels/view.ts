import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Quality } from '../../core/types.ts';
import { markRows } from '../../core/gpu-upload.ts';
import { spare } from '../../core/hillclimb/mem/spare.ts';
import type { EnvUniforms } from '../render/api.ts';
import type { Built, Part } from './build.ts';
import type { Pixels } from './fur.ts';
import { K, LAYOUT } from './mesh.ts';
import type { Poser } from './pose.ts';
import { B, BONES, FOOD_AT } from './skeleton.ts';
import { SNACKS, looseSnacks, type Loose } from './bits.ts';
import type { Snack } from './sim.ts';

type N = any;
const T: N = TSL;
const { attribute, float, int, ivec2, vec2, vec3, vec4, mix, step, max, clamp, abs, dot, normalize, texture, textureLoad, varying, positionGeometry, normalGeometry, cameraViewMatrix, smoothstep, uniform } = T;

export interface Drawn {
  x: number; y: number; z: number;
  orient: THREE.Quaternion; size: number;
  poser: Poser;
  alpha: number;
  fox: number; tone: number;
  yaw: number;
}

interface Tier { near: number; mid: number; far: number; shadow: number }
export const TIERS: Record<Quality, Tier> = {
  low: { near: 0, mid: 10, far: 45, shadow: 0 },
  medium: { near: 5, mid: 14, far: 50, shadow: 10 },
  high: { near: 6, mid: 16, far: 55, shadow: 14 },
  ultra: { near: 6.5, mid: 18, far: 60, shadow: 16 },
};
const NONE: readonly Snack[] = [];
const INST = 8, ZOOM0 = Math.tan((55 * Math.PI) / 360);

function tex(p: Pixels, wrap: boolean) {
  const t = new THREE.DataTexture(p.levels[0].data, p.w, p.h, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.mipmaps = p.levels as unknown as THREE.CompressedTextureMipmap[]; t.generateMipmaps = false;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  if (wrap) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.needsUpdate = true;
  return spare(t, undefined, () => { p.levels = []; });
}

function shared(m: Part) { return { buf: new THREE.InterleavedBuffer(m.data, LAYOUT.stride), index: new THREE.BufferAttribute(m.index, 1) }; }
function geometry({ buf, index }: ReturnType<typeof shared>) {
  const g = new THREE.InstancedBufferGeometry();
  const A = (n: Exclude<keyof typeof LAYOUT, 'stride'>, size: number) => g.setAttribute(n, new THREE.InterleavedBufferAttribute(buf, size, LAYOUT[n]));
  A('position', 3); A('normal', 3); A('aCoat', 4); A('aTex', 4); A('aBones', 4); A('aWeights', 4);
  g.setIndex(index);
  return g;
}

const lin = (hex: number) => { const c = new THREE.Color(hex); return vec3(c.r, c.g, c.b); };
const qrot = (q: N, v: N) => v.add(q.xyz.cross(q.xyz.cross(v).add(v.mul(q.w))).mul(2));

class Batch {
  geo: THREE.InstancedBufferGeometry; mesh: THREE.Mesh; data: Float32Array; buf: THREE.InstancedInterleavedBuffer; n = 0; tris: number;
  constructor(g: THREE.InstancedBufferGeometry, mat: THREE.Material, cap: number, name: string) {
    this.geo = g; this.data = new Float32Array(cap * INST); this.tris = g.index!.count / 3;
    g.instanceCount = 0;
    g.boundingBox = new THREE.Box3(new THREE.Vector3(-1e5, -1e5, -1e5), new THREE.Vector3(1e5, 1e5, 1e5)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    this.buf = new THREE.InstancedInterleavedBuffer(this.data, INST).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('iA', new THREE.InterleavedBufferAttribute(this.buf, 4, 0));
    g.setAttribute('iB', new THREE.InterleavedBufferAttribute(this.buf, 4, 4));
    this.mesh = new THREE.Mesh(g, mat); this.mesh.name = name;
    this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.matrixAutoUpdate = false; this.mesh.receiveShadow = true;
  }
  push(x: number, y: number, z: number, w: number, a: number, b: number, c: number, d: number) {
    const o = this.n++ * INST, D = this.data;
    if (o >= D.length) { this.n--; return; }
    D[o] = x; D[o + 1] = y; D[o + 2] = z; D[o + 3] = w; D[o + 4] = a; D[o + 5] = b; D[o + 6] = c; D[o + 7] = d;
  }
  commit() {
    this.geo.instanceCount = this.n; this.mesh.visible = this.n > 0;
    if (this.n) { this.buf.clearUpdateRanges(); this.buf.addUpdateRange(0, this.n * INST); this.buf.needsUpdate = true; }
  }
}

export class SquirrelView {
  readonly group = new THREE.Group();
  readonly tier: Tier;
  drawCalls = 0; triangles = 0; drawn = 0;
  private data: Float32Array;
  private bones: THREE.DataTexture;
  private lods: (Batch | null)[]; private shade: Batch | null = null; private batches: Batch[]; private idle = false;
  private sun: N;
  private frustum = new THREE.Frustum(); private pm = new THREE.Matrix4(); private sphere = new THREE.Sphere(new THREE.Vector3(), 0.45); private eye = new THREE.Vector3();
  private order: { d: Drawn; dist: number; seen: boolean }[] = [];

  private loose: Loose[] = []; private turn = new THREE.Quaternion(); private euler = new THREE.Euler(); private off = new THREE.Vector3();

  constructor(model: Built, quality: Quality, cap: number, env?: EnvUniforms) {
    this.tier = TIERS[quality] ?? TIERS.high;
    this.group.name = 'squirrels';
    this.spare = cap;
    this.data = new Float32Array(BONES * 8 * (cap + SNACKS + 1));
    this.bones = new THREE.DataTexture(this.data, BONES * 2, cap + SNACKS + 1, THREE.RGBAFormat, THREE.FloatType);
    this.bones.minFilter = this.bones.magFilter = THREE.NearestFilter; this.bones.generateMipmaps = false; this.bones.needsUpdate = true;
    this.sun = env?.sunDirection ?? uniform(new THREE.Vector3(0.4, 0.8, 0.3));
    const cards = tex(model.cards, false), coat = tex(model.coat, true), geos = model.parts.map(shared);
    this.lods = [0, 1, 2].map((i) => {
      const g = geos[i - model.skipped];
      return g ? new Batch(geometry(g), this.material(i, cards, coat, env), cap, `squirrels:lod${i}`) : null;
    });
    this.batches = this.lods.filter((b) => b !== null);
    for (const b of this.batches) this.group.add(b.mesh);
    if (this.tier.shadow > 0) {
      const sm = new THREE.MeshBasicNodeMaterial();
      sm.positionNode = this.skin(true).p;
      const s = (this.shade = new Batch(geometry(geos[geos.length - 1]), sm, cap, 'squirrels:shadow'));
      s.mesh.castShadow = true; s.mesh.receiveShadow = false;
      s.mesh.onBeforeShadow = () => { s.geo.instanceCount = s.n; };
      s.mesh.onAfterShadow = () => { s.geo.instanceCount = 0; };
      this.group.add(s.mesh);
    }
  }

  private skin(cheap: boolean): { p: N; n: N } {
    const A = attribute('iA', 'vec4'), bi = attribute('aBones', 'vec4'), bw = attribute('aWeights', 'vec4'), row = int(A.w.add(0.5));
    let p: N = null, n: N = null;
    for (const c of cheap ? ['x', 'y'] : ['x', 'y', 'z', 'w']) {
      const x = bi[c].add(0.5).floor().mul(2);
      const q = textureLoad(this.bones, ivec2(int(x), row)).toVar(), t = textureLoad(this.bones, ivec2(int(x.add(1)), row)).toVar();
      const w = cheap ? bw[c].div(max(bw.x.add(bw.y), 0.001)) : bw[c];
      const pp = qrot(q, positionGeometry).mul(t.w).add(t.xyz).mul(w), nn = qrot(q, normalGeometry).mul(w);
      p = p ? p.add(pp) : pp; n = n ? n.add(nn) : nn;
    }
    return { p: p.add(A.xyz), n: normalize(n) };
  }

  private material(lod: number, cards: THREE.Texture, coatTex: THREE.Texture, env?: EnvUniforms) {
    const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.85, metalness: 0, side: lod < 2 ? THREE.DoubleSide : THREE.FrontSide });
    m.userData.weather = false;
    m.name = `squirrel${lod}`;
    m.userData.weather = 'moving';
    const { p, n } = this.skin(lod === 2);
    const C = attribute('aCoat', 'vec4'), X = attribute('aTex', 'vec4'), I = attribute('iB', 'vec4');
    m.positionNode = p;

    const fox = I.z;
    const gray = mix(lin(0x77726c), lin(0x7f6a55), fox), warm = mix(lin(0x94724f), lin(0x9a6a42), fox);
    const pale = mix(lin(0xc2b9aa), lin(0xb98a5c), fox), frost = mix(lin(0xbdb8b0), lin(0xbf9a70), fox);
    let col: N = mix(mix(gray, warm, C.y), pale, C.x);
    col = col.mul(mix(float(1), float(0.4), C.z));
    const grizzle = C.x.oneMinus();
    const furry = step(X.z, 1.5);
    const v1 = varying(vec4(mix(C.xyz, col.mul(I.w), furry), C.w)), v2 = varying(vec4(frost.mul(I.w), X.w.mul(furry)));
    const v3 = varying(vec4(n, grizzle)), v4 = varying(vec4(I.xy, X.z, abs(normalGeometry.x)));
    const vCol = v1.xyz, vAo = v1.w, vFrost = v2.xyz, amount = v2.w, vN = v3.xyz.normalize(), griz = v3.w, kind = v4.z;
    const isFur = step(kind, K.card + 0.5), isCard = step(0.5, kind).mul(isFur), isGloss = step(abs(kind.sub(K.gloss)), 0.5);
    const noise = T.interleavedGradientNoise(T.screenCoordinate.xy);
    const keep = noise.greaterThanEqual(v4.x).and(noise.lessThan(v4.y));

    const card = lod < 2 ? texture(cards, X.xy).toVar() : null;
    let strand: N, band: N, tipv: N, clump: N;
    if (lod < 2) {
      const rest = varying(positionGeometry), side = v4.w;
      const d1 = texture(coatTex, vec2(rest.y.add(rest.x.mul(0.5)), rest.z).mul(14)), d2 = texture(coatTex, vec2(rest.x, rest.z.add(rest.y.mul(0.3))).mul(14));
      const det = mix(d2, d1, smoothstep(0.45, 0.75, side)).toVar();
      strand = mix(det.r, card.r, isCard); band = mix(det.b, mix(card.g, card.b, 0.5), isCard);
      tipv = mix(det.r.mul(0.8).add(det.b.mul(0.4)), clamp(card.b.mul(0.7).add(card.g.mul(0.6)).sub(0.15), 0, 1), isCard); clump = mix(det.g, float(0.5), isCard);
    } else { strand = float(0.5); band = float(0.5); tipv = float(0.6); clump = float(0.5); }
    const depth = mix(float(0.12), mix(float(0.6), float(0.4), isCard), griz);
    let c: N = vCol.mul(mix(float(1), float(1).sub(depth).add(strand.mul(0.6).add(band.mul(0.4)).mul(depth).mul(2)).mul(clump.mul(0.24).add(0.88)), isFur));
    const fr = lod < 2 ? clamp(amount.mul(1.9).sub(tipv.oneMinus().mul(1.1)), 0, 1).mul(0.9) : amount.mul(0.3);
    c = mix(c, vFrost.mul(strand.mul(0.3).add(0.8)), fr).mul(mix(float(1), vAo, 0.6));
    m.colorNode = vec4(c, lod < 2 ? card.a : 1);
    if (lod < 2) m.alphaTest = 0.5;
    m.maskNode = keep;
    m.normalNode = cameraViewMatrix.mul(vec4(vN, 0)).xyz.normalize();
    m.roughnessNode = mix(float(0.88), float(0.12), isGloss);
    m.aoNode = vAo;
    if (this.tier.shadow > 0) (m as N).receivedShadowPositionNode = T.positionWorld.add(this.sun.mul(0.2));
    if (env?.lightColor) {
      const V = T.cameraPosition.sub(T.positionWorld).normalize(), rim = clamp(dot(vN, V).oneMinus(), 0, 1);
      const back = clamp(dot(V, this.sun).negate().mul(0.5).add(0.5), 0, 1), lit = smoothstep(-0.4, 0.6, dot(vN, this.sun));
      const glow = rim.mul(rim).mul(rim).mul(lit).mul(mix(float(0.03), float(0.16), back.mul(back))).mul(isFur).mul(vAo);
      m.emissiveNode = c.mul((env.lightColor as N).min(6)).mul(glow);
    }
    return m;
  }

  private spare: number;
  private warming = 150;
  private warm(b: Batch) { if (this.warming > 0) b.push(this.eye.x, this.eye.y - 50, this.eye.z, this.spare + SNACKS, 2, 0, 0, 0); }

  private snacks(snacks: readonly Snack[], row: number) {
    const n = snacks.length ? looseSnacks(snacks, this.loose) : 0, D = this.data;
    if (!n) return 0;
    const b = this.batches.find((q) => q.n > 0 && q.n < this.spare) ?? this.lods[1]!;
    for (let i = 0; i < n; i++) {
      const o = this.loose[i], k = (row + i) * BONES * 8, f = k + B.food * 8;
      D.fill(0, k, k + BONES * 8);
      const q = this.turn.setFromEuler(this.euler.set(o.spin, o.yaw, 0, 'YXZ'));
      const t = this.off.set(FOOD_AT[0], FOOD_AT[1], FOOD_AT[2]).applyQuaternion(q).multiplyScalar(-o.size);
      q.toArray(D, f); D[f + 4] = t.x; D[f + 5] = t.y; D[f + 6] = t.z; D[f + 7] = o.size;
      b.push(o.x, o.y, o.z, row + i, -1, 1, 0, 1);
    }
    return n;
  }

  sync(list: readonly Drawn[], cam: THREE.PerspectiveCamera, snacks: readonly Snack[] = NONE) {
    const B3 = this.batches;
    if (!list.length && !snacks.length && !this.warming && this.idle) return;
    cam.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(this.pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse), cam.coordinateSystem);
    const eye = this.eye.setFromMatrixPosition(cam.matrixWorld), t = this.tier;
    const zoom = Math.tan((cam.fov * Math.PI) / 360) / ZOOM0;
    for (let i = 0; i < B3.length; i++) B3[i].n = 0;
    if (this.shade) this.shade.n = 0;
    const O = this.order;
    let seen = 0, best = -1, bestD = t.near;
    for (let i = 0; i < list.length && seen < this.spare; i++) {
      const d = list[i];
      if (d.alpha <= 0.002) continue;
      const c = this.sphere.center.set(d.x, d.y + 0.1, d.z), dist = c.distanceTo(eye) * zoom;
      if (dist > t.far) continue;
      const vis = this.frustum.intersectsSphere(this.sphere);
      if (!vis && !(this.shade && dist < 6)) continue;
      const e = (O[seen] ??= { d, dist: 0, seen: false });
      e.d = d; e.dist = dist; e.seen = vis;
      if (vis && dist < bestD) { bestD = dist; best = seen; }
      seen++;
    }
    this.drawCalls = this.triangles = this.drawn = 0;
    for (let row = 0; row < seen; row++) {
      const { d, dist, seen: vis } = O[row];
      d.poser.write(this.data, row * BONES * 8, d.orient, d.size);
      const a = d.alpha * (1 - THREE.MathUtils.smoothstep(dist, t.far * 0.85, t.far));
      if (this.shade && dist < t.shadow && a > 0.5) this.shade.push(d.x, d.y, d.z, row, 0, 1, 0, 1);
      if (!vis) continue;
      this.drawn++;
      this.lods[row === best && this.lods[0] ? 0 : dist < t.mid ? 1 : 2]!.push(d.x, d.y, d.z, row, -1, a, d.fox, d.tone);
    }
    const rows = seen + (seen < this.spare ? this.snacks(snacks, seen) : 0);
    if (rows) markRows(this.bones, 0, rows, true);
    for (let i = 0; i < B3.length; i++) {
      const b = B3[i];
      if (b.n) { this.drawCalls++; this.triangles += b.tris * b.n; } else this.warm(b);
      b.commit();
    }
    if (this.shade) { if (!this.shade.n) this.warm(this.shade); this.shade.commit(); this.shade.geo.instanceCount = 0; }
    if (this.warming > 0) this.warming--;
    this.idle = !rows && !this.warming;
  }
}
