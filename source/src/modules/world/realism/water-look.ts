import * as THREE from 'three/webgpu';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import type { MeshData } from '../mesh.ts';
import { noise, rng } from '../util.ts';
import type { BankMesh } from './water-bank.ts';
import { clumpBatch } from './water-edge-plants.ts';
import { TURF } from './water-edge-shore.ts';
import { T, uf, type N, type WaterU } from './water-surface.ts';
import { SKIN, type WaterSkins } from './water-tex.ts';

const { If, float, vec2, vec3, vec4, mix, max, smoothstep, saturate, dot, abs, sin, cos, normalize, texture } = T;
const toView = (n: N) => normalize(T.cameraViewMatrix.mul(vec4(n, 0)).xyz);

export function packBank(m: BankMesh): MeshData | null {
  if (!m.idx.length) return null;
  const n = m.pos.length / 3, nor = new Int8Array(n * 3), col = new Uint8Array(n * 4);
  for (let i = 0; i < n * 3; i++) nor[i] = Math.round(m.nor[i] * 127);
  for (let i = 0; i < n; i++) {
    col[i * 4] = Math.max(0, Math.min(255, (m.aux[i * 4] + 0.5) * 127));
    col[i * 4 + 1] = m.aux[i * 4 + 1] * 255; col[i * 4 + 2] = m.aux[i * 4 + 2] * 255; col[i * 4 + 3] = m.aux[i * 4 + 3];
  }
  return { pos: new Float32Array(m.pos), nor, uv: new Float32Array(m.uv), col, idx: new Uint32Array(m.idx) };
}

class Shaded extends THREE.MeshStandardNodeMaterial {
  pre: () => void = () => {};
  override setupDiffuseColor(builder: THREE.NodeBuilder) { this.pre(); super.setupDiffuseColor(builder); }
}
function shaded(name: string, f: (o: { col: N; nrm: N; rough: N; ao: N; metal: N }) => void) {
  const o = { col: T.property('vec3', 'lkC'), nrm: T.property('vec3', 'lkN'), rough: T.property('vec3', 'lkR'), ao: T.property('float', 'lkO') };
  const m = new Shaded();
  m.name = name;
  const props = { col: o.col, nrm: o.nrm, rough: { assign: (v: N) => o.rough.assign(vec3(v, o.rough.y, 0)) }, ao: o.ao, metal: { assign: (v: N) => o.rough.assign(vec3(o.rough.x, v, 0)) } };
  m.pre = () => { o.rough.assign(vec3(0.8, 0, 0)); o.ao.assign(1); f(props); };
  m.colorNode = o.col; m.normalNode = toView(o.nrm); m.roughnessNode = o.rough.x; m.metalnessNode = o.rough.y; m.aoNode = o.ao;
  return m;
}

function weatherize(U: WaterU, col: N, rough: N, h: N, up: N, n: N, gloss: N | number = 0.5) {
  const wet = max(smoothstep(0.02, 0.16, h.add(n.y.sub(0.5).mul(0.12))).oneMinus(), U.wet.mul(0.6)).toVar();
  col.assign(col.mul(mix(vec3(1), vec3(0.5, 0.5, 0.48), wet)));
  rough.assign(mix(rough, gloss, wet.mul(0.8)));
  const scum = smoothstep(0.0, 0.1, abs(h.sub(0.01).add(n.x.sub(0.5).mul(0.08)))).oneMinus();
  col.assign(mix(col, vec3(0.04, 0.045, 0.018), scum.mul(0.45)));
  const lie = smoothstep(0.2, 0.7, U.snow.mul(1.4).sub(n.x.mul(0.4))).mul(smoothstep(0.5, 0.85, up)).mul(smoothstep(0.03, 0.12, h)).toVar();
  col.assign(mix(col, vec3(0.8, 0.83, 0.88), lie)); rough.assign(mix(rough, 0.75, lie));
}

export function bankMaterial(U: WaterU, K: WaterSkins, rich: boolean) {
  const Z = texture(U.noise);
  const aux = T.attribute('wcol', 'vec4');
  const m = shaded('dirt', (o) => {
    const P = T.positionWorld.toVar(), st = T.uv().toVar(), gx = st.dFdx().toVar(), gy = st.dFdy().toVar(), ng = T.normalWorldGeometry.toVar();
    const h = aux.x.mul(255 / 127).sub(0.5).toVar(), fade = aux.y, stones = aux.z, face = aux.w.mul(255);
    const n1 = Z.sample(P.xz.add(P.y).div(13)).level(0).toVar(), n2 = Z.sample(P.xz.add(P.y.mul(1.3)).div(3.1)).grad(gx.div(3.1), gy.div(3.1)).toVar();
    const col = vec3(0).toVar(), nrm = ng.toVar(), rough = float(0.9).toVar(), gloss = float(0.5).toVar();
    const rot = (v: N) => vec2(v.x.mul(0.8).sub(v.y.mul(0.6)), v.x.mul(0.6).add(v.y.mul(0.8)));
    If(face.lessThan(0.5).or(face.greaterThan(TURF - 0.5)), () => {
      const turf = saturate(face.sub(TURF).div(200)).toVar();
      const s1 = K.inv(SKIN.mud).toVar(), s2 = K.inv(SKIN.pebbles).toVar(), r = rot(st).toVar(), rx = rot(gx).toVar(), ry = rot(gy).toVar();
      const a = K.color(SKIN.mud, st.mul(s1), gx.mul(s1), gy.mul(s1)).toVar(), an = K.detail(SKIN.mud, st.mul(s1), gx.mul(s1), gy.mul(s1)).toVar();
      if (rich) {
        const s3 = s1.mul(0.43), a2 = K.color(SKIN.silt, r.mul(s3.mul(0.9)), rx.mul(s3), ry.mul(s3));
        a.rgb.assign(mix(a.rgb, a2.rgb.mul(0.75), smoothstep(0.35, 0.7, n1.x).mul(0.6)));
      }
      const b = K.color(SKIN.pebbles, r.mul(s2), rx.mul(s2), ry.mul(s2)).toVar(), bn = K.detail(SKIN.pebbles, r.mul(s2), rx.mul(s2), ry.mul(s2)).toVar();
      const k = smoothstep(0.45, 0.58, stones.add(n2.x.sub(0.5).mul(0.7)).add(b.w.sub(a.w).mul(0.6))).toVar();
      const d = mix(an, bn, k).toVar(), e1 = an.xy.mul(2).sub(1), e2 = bn.xy.mul(2).sub(1);
      const e = mix(e1, vec2(e2.x.mul(0.8).add(e2.y.mul(0.6)), e2.y.mul(0.8).sub(e2.x.mul(0.6))), k);
      If(face.greaterThan(TURF - 0.5), () => {
        const soil = a.rgb.mul(vec3(0.85, 0.78, 0.7)), grit = b.rgb.mul(vec3(0.62, 0.6, 0.56));
        col.assign(mix(soil, grit, k).mul(d.w.mul(0.5).add(0.6)).mul(mix(0.8, 1.15, n1.y)));
        rough.assign(max(d.z, 0.8));
        nrm.assign(normalize(ng.add(vec3(e.x, 0, e.y).mul(0.9))));
        gloss.assign(0.8);
        const n3 = Z.sample(P.xz.div(0.83)).grad(gx.div(0.83), gy.div(0.83)).toVar();
        const fray = n2.x.mul(0.45).add(n1.y.mul(0.2)).add(n3.y.mul(0.2)).add(mix(a.w, b.w, k).mul(0.15)).sub(0.5).toVar();
        const reach = fade.sub(mix(0.65, 0.1, turf)).add(fray.mul(mix(0.7, 0.45, turf))).toVar();
        reach.greaterThan(0).and(fade.greaterThan(0.02)).discard();
        col.mulAssign(mix(1, 0.75, smoothstep(-0.15, 0, reach)));
      }).Else(() => {
        col.assign(mix(a.rgb, b.rgb, k).mul(d.w.mul(0.5).add(0.6)).mul(mix(0.8, 1.2, n1.y)));
        rough.assign(max(d.z, 0.7));
        nrm.assign(normalize(ng.add(vec3(e.x, 0, e.y).mul(1.1))));
        const fray = n2.x.mul(0.5).add(n1.y.mul(0.3)).add(mix(a.w, b.w, k).mul(0.2));
        fade.mul(1.3).sub(0.3).greaterThan(fray.mul(0.9)).discard();
        col.mulAssign(mix(float(1), float(0.8), smoothstep(0.5, 1, fade)));
      });
    }).Else(() => {
      const s = K.inv(SKIN.concrete).toVar(), c = K.color(SKIN.concrete, st.mul(s), gx.mul(s), gy.mul(s)).toVar(), d = K.detail(SKIN.concrete, st.mul(s), gx.mul(s), gy.mul(s)).toVar();
      const sq = vec2(2.3, 14), streak = Z.sample(st.div(sq)).grad(gx.div(sq), gy.div(sq)).y;
      If(face.greaterThan(2.5), () => {
        const l = c.r.div(0.25);
        col.assign(mix(vec3(0.11, 0.075, 0.055), vec3(0.17, 0.085, 0.04), smoothstep(0.4, 0.75, streak)).mul(l).mul(0.9));
        rough.assign(0.7); o.metal.assign(0.25);
      }).Else(() => {
        col.assign(c.rgb.mul(mix(0.7, 1.05, streak))); rough.assign(max(d.z, 0.75));
        nrm.assign(normalize(ng.add(vec3(d.x.sub(0.5), d.y.sub(0.5), d.x.sub(d.y)).mul(0.8))));
      });
      col.mulAssign(mix(0.6, 1, smoothstep(0, 0.2, h)));
    });
    weatherize(U, col, rough, h, ng.y, n2, gloss);
    o.col.assign(col); o.nrm.assign(nrm); o.rough.assign(rough);
  });
  m.userData.weather = false;
  return m;
}


export class Copies {
  mesh: THREE.Mesh<THREE.InstancedBufferGeometry>;
  data = new Float32Array(0);
  count = 0;
  private src: THREE.BufferGeometry;
  private tris: number;
  constructor(name: string, src: THREE.BufferGeometry, mat: THREE.Material, shadow: boolean) {
    this.src = src; this.tris = (src.index?.count ?? src.attributes.position.count) / 3;
    this.mesh = new THREE.Mesh(new THREE.InstancedBufferGeometry(), mat);
    Object.assign(this.mesh, { name, frustumCulled: false, matrixAutoUpdate: false, castShadow: shadow, receiveShadow: true, visible: false });
    this.mesh.userData.placements = { at: 'iA', scale: 'iB' };
    this.alloc(256);
  }
  private alloc(cap: number) {
    const old = this.data, g = new THREE.InstancedBufferGeometry();
    this.data = new Float32Array(cap * 8); this.data.set(old.subarray(0, Math.min(old.length, this.data.length)));
    for (const k in this.src.attributes) g.setAttribute(k, this.src.attributes[k]);
    g.setIndex(this.src.index);
    const buf = new THREE.InstancedInterleavedBuffer(this.data, 8, 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('iA', new THREE.InterleavedBufferAttribute(buf, 4, 0)); g.setAttribute('iB', new THREE.InterleavedBufferAttribute(buf, 4, 4));
    this.mesh.geometry.dispose(); this.mesh.geometry = g;
  }
  push(x: number, y: number, z: number, yaw: number, sx: number, sy: number, sz: number, seed: number, water: number) {
    if ((this.count + 1) * 8 > this.data.length) this.alloc(this.data.length / 4);
    const d = this.data, o = this.count++ * 8;
    d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = yaw; d[o + 4] = sx; d[o + 5] = sy; d[o + 6] = sz;
    d[o + 7] = Math.floor(seed * 255) + 0.5 + Math.max(-0.45, Math.min(0.45, (water - y) / 8));
  }
  commit() {
    const g = this.mesh.geometry, buf = (g.attributes.iA as THREE.InterleavedBufferAttribute).data;
    g.instanceCount = this.count; this.mesh.visible = this.count > 0; this.mesh.userData.tris = this.count * this.tris;
    buf.clearUpdateRanges(); buf.addUpdateRange(0, Math.max(8, this.count * 8)); buf.needsUpdate = true;
  }
}

const iA: N = T.attribute('iA', 'vec4'), iB: N = T.attribute('iB', 'vec4');
const seedOf = (v: N) => T.floor(v).div(255), levelOf = (v: N) => T.fract(v).sub(0.5).mul(8);

export const makeEye = (reach: number) => ({ at: T.uniform(new THREE.Vector3()).setGroup(T.renderGroup), reach: uf(reach) });
export type Eye = ReturnType<typeof makeEye>;
const grow = (E: Eye) => smoothstep(E.reach.mul(0.75), E.reach, T.length(iA.xz.sub(E.at.xz))).oneMinus();
const turn = (v: N, c: N, s: N) => vec3(v.x.mul(c).add(v.z.mul(s)), v.y, v.z.mul(c).sub(v.x.mul(s)));

export function stoneMaterial(U: WaterU, K: WaterSkins, E: Eye | null, block: boolean) {
  const Z = texture(U.noise), c = cos(iA.w), s = sin(iA.w), g = E ? grow(E) : float(1);
  const seed = seedOf(iB.w);
  const vN = T.varying(normalize(turn(T.normalGeometry.div(iB.xyz), c, s)));
  const vL = T.varying(vec4(T.positionGeometry.mul(iB.xyz), seed)), vLN = T.varying(T.normalGeometry);
  const vX = T.varying(vec4(T.positionGeometry.y.mul(iB.y).sub(levelOf(iB.w)), c, s, T.uv().x));
  const m = shaded('limestone', (o) => {
    const st = K.inv(SKIN.stone).mul(1.3).toVar(), q = vL.xyz.add(vec3(vL.w.mul(17), vL.w.mul(7), vL.w.mul(31))).toVar();
    const w0 = abs(normalize(vLN)).pow(4).toVar(), w = w0.div(dot(w0, vec3(1))).toVar();
    const u1 = q.zy.mul(st), u2 = q.xz.mul(st), u3 = q.xy.mul(st);
    const c1 = K.color(SKIN.stone, u1), c2 = K.color(SKIN.stone, u2), c3 = K.color(SKIN.stone, u3);
    const d1 = K.detail(SKIN.stone, u1).toVar(), d2 = K.detail(SKIN.stone, u2).toVar(), d3 = K.detail(SKIN.stone, u3).toVar();
    const n = Z.sample(T.positionWorld.xz.add(T.positionWorld.y).div(2.7)).toVar();
    const tint = block ? mix(vec3(1.05, 1.0, 0.9), vec3(0.85, 0.82, 0.75), vL.w) : mix(vec3(0.5, 0.47, 0.43), vec3(0.85, 0.78, 0.68), vL.w.mul(vL.w));
    const col = c1.rgb.mul(w.x).add(c2.rgb.mul(w.y)).add(c3.rgb.mul(w.z)).mul(tint).toVar();
    const bump = vec3(0, d1.y.sub(0.5), d1.x.sub(0.5)).mul(w.x).add(vec3(d2.x.sub(0.5), 0, d2.y.sub(0.5)).mul(w.y)).add(vec3(d3.x.sub(0.5), d3.y.sub(0.5), 0).mul(w.z));
    const d = d1.mul(w.x).add(d2.mul(w.y)).add(d3.mul(w.z)).toVar(), nw = normalize(vN.add(turn(bump.mul(2.2), vX.y, vX.z)));
    const moss = smoothstep(0.55, 0.8, n.x.add(vL.w.mul(0.25)).sub(block ? 0.15 : 0)).mul(smoothstep(0.3, 0.9, vN.y));
    col.assign(mix(col, vec3(0.05, 0.065, 0.02), moss.mul(0.6)));
    if (block) col.mulAssign(mix(0.62, 1, smoothstep(0.0, 0.5, vX.x.add(n.y.mul(0.2)))));
    const ao = vX.w.mul(d.w.mul(0.4).add(0.6)).toVar(), rough = float(0.85).toVar();
    col.mulAssign(ao.mul(0.6).add(0.4));
    weatherize(U, col, rough, vX.x, nw.y, n);
    o.col.assign(col); o.nrm.assign(nw); o.rough.assign(rough); o.ao.assign(ao);
  });
  m.userData.weather = false;
  m.positionNode = iA.xyz.add(turn(T.positionGeometry.mul(iB.xyz).mul(g), c, s));
  return m;
}

function n3(x: number, y: number, z: number, s: number) { return noise(x + y * 1.7, z - y * 2.3, s) * 0.5 + noise(y * 1.1 + z * 0.7, x - z * 0.4, s + 1) * 0.5; }

export function stoneShape(variant: number, detail: number) {
  const g0 = new THREE.IcosahedronGeometry(1, detail); g0.deleteAttribute('normal'); g0.deleteAttribute('uv');
  const g = mergeVertices(g0), P = g.attributes.position, R = rng(100 + variant), uv = new Float32Array(P.count * 2);
  const cuts = Array.from({ length: 7 }, () => ({ n: new THREE.Vector3(R() - 0.5, R() - 0.4, R() - 0.5).normalize(), d: 0.62 + R() * 0.3 }));
  const v = new THREE.Vector3(), sx = 0.85 + R() * 0.3, sz = 0.6 + R() * 0.25;
  for (let i = 0; i < P.count; i++) {
    v.fromBufferAttribute(P, i).normalize();
    let r = 1 + (n3(v.x * 1.6 + 9, v.y * 1.6 + 9, v.z * 1.6 + 9, variant) - 0.5) * 0.5;
    for (const c of cuts) { const d = v.dot(c.n) * r; if (d > c.d) r *= 1 + ((c.d - d) / d) * 0.85; }
    r += (n3(v.x * 5 + 9, v.y * 5 + 9, v.z * 5 + 9, variant + 7) - 0.5) * 0.1;
    P.setXYZ(i, v.x * r * sx, v.y * r * 0.75 + 0.25, v.z * r * sz);
    uv[i * 2] = Math.min(1, Math.max(0.35, 0.55 + v.y * 0.9));
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.computeVertexNormals();
  return g;
}

export function blockShape(detailed: boolean) {
  const g0 = new THREE.BoxGeometry(1, 1, 1, detailed ? 6 : 1, detailed ? 3 : 1, detailed ? 3 : 1);
  if (!detailed) {
    const P = g0.attributes.position, uv = g0.attributes.uv;
    for (let i = 0; i < P.count; i++) { P.setY(i, P.getY(i) + 0.5); uv.setXY(i, 0.75 + 0.25 * P.getY(i), 0); }
    return g0;
  }
  g0.deleteAttribute('normal'); g0.deleteAttribute('uv');
  const g = mergeVertices(g0), P = g.attributes.position, uv = new Float32Array(P.count * 2);
  const B = [0.05, 0.14, 0.12];
  for (let i = 0; i < P.count; i++) {
    const c = [P.getX(i) * 2, P.getY(i) * 2, P.getZ(i) * 2];
    const k = n3(c[0] * 3 + 5, c[1] * 2 + 5, c[2] * 2 + 5, 77), f = n3(c[0] * 9 + 5, c[1] * 5 + 5, c[2] * 5 + 5, 78);
    const inner = c.map((t, a) => {
      const m = Math.abs(t), fromEnd = Math.round((1 - m) * (a ? 1.5 : 3));
      const u = fromEnd === 0 ? 1 : fromEnd === 1 ? 1 - B[a] * 1.6 : m * 1.3;
      return Math.sign(t) * u;
    });
    const edges = c.filter((t) => Math.abs(t) > 0.99).length, cut = edges > 1 ? 0.35 + k * 0.6 : 0;
    let [x, y, z] = inner.map((t, a) => (t * (1 - B[a] * cut * 0.8)) / 2);
    x += (f - 0.5) * 0.01; y += (f - 0.5) * 0.04; z += (k - 0.5) * 0.12 + (f - 0.5) * 0.08;
    P.setXYZ(i, x, y + 0.5, z);
    uv[i * 2] = edges > 1 ? 0.55 : 0.9 + 0.1 * f;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.computeVertexNormals();
  return g;
}

export const plantBatch = (U: WaterU, E: Eye, detailed: boolean) => clumpBatch(U, grow(E), detailed);
