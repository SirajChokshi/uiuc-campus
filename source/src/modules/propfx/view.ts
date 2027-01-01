import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { EnvUniforms } from '../render/api.ts';
import { FADE, FIXED, type Pieces } from './pieces.ts';
import { ROW, SHAPES, TRIS, shapeTable } from './shapes.ts';

type N = any;
const T: N = TSL;
const { attribute, float, int, ivec2, vec3, vec4, mix, step, abs, sin, fract, floor, dot, max, textureLoad, varying, positionGeometry, cameraViewMatrix, cameraPosition, smoothstep } = T;

const STRIDE = 16;
const qrot = (q: N, v: N): N => v.add(q.xyz.cross(q.xyz.cross(v).add(v.mul(q.w))).mul(2));
const is = (k: N, n: number): N => step(abs(k.sub(n)), 0.5);

export class DebrisView {
  readonly mesh: THREE.Mesh;
  drawn = 0;
  private geo = new THREE.InstancedBufferGeometry();
  private data: Float32Array;
  private buf: THREE.InstancedInterleavedBuffer;
  private warm = 0;
  private was = false;
  private far: number;

  constructor(cap: number, opts: { far: number; shadows: boolean; env?: EnvUniforms }) {
    this.far = opts.far;
    const tex = new THREE.DataTexture(shapeTable(), ROW, SHAPES, THREE.RGBAFormat, THREE.FloatType);
    tex.minFilter = tex.magFilter = THREE.NearestFilter; tex.generateMipmaps = false; tex.needsUpdate = true;

    const ids = new Float32Array(TRIS * 9);
    for (let i = 0; i < TRIS * 3; i++) ids[i * 3] = i * 2;
    const g = this.geo;
    g.setAttribute('position', new THREE.BufferAttribute(ids, 3));
    this.data = new Float32Array(cap * STRIDE);
    this.buf = new THREE.InstancedInterleavedBuffer(this.data, STRIDE, 1).setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < 4; i++) g.setAttribute(`pf${i}`, new THREE.InterleavedBufferAttribute(this.buf, 4, i * 4));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    g.userData.shared = true;
    g.instanceCount = 0;

    const A = attribute('pf0', 'vec4'), Q = attribute('pf1', 'vec4'), S = attribute('pf2', 'vec4'), C = attribute('pf3', 'vec4');
    const load = (k: number): N => textureLoad(tex, ivec2(int(positionGeometry.x.add(k + 0.5)), int(A.w.add(0.5))));

    const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.8, metalness: 0 });
    m.name = 'propfx.debris';
    m.userData.weather = 'moving';
    m.positionNode = A.xyz.add(qrot(Q, load(0).xyz.mul(S.xyz)));

    const P0 = load(0), N0 = load(1);
    const kind = floor(S.w.add(0.01)), seed = fract(S.w).mul(1.2), acc = N0.w;
    const wood = is(kind, 1), metal = is(kind, 2), glass = is(kind, 3), plastic = is(kind, 4), label = is(kind, 6), stone = is(kind, 7), print = is(kind, 8), bottle = is(kind, 9);
    const second = wood.mul(vec3(0.62, 0.45, 0.26)).add(metal.mul(vec3(0.45, 0.45, 0.46))).add(glass.mul(vec3(0.6, 0.72, 0.75)))
      .add(plastic.mul(C.rgb.mul(0.6).add(0.12))).add(label.mul(vec3(0.6, 0.6, 0.62))).add(stone.mul(C.rgb.mul(1.3)))
      .add(bottle.mul(vec3(0.32, 0.42, 0.4))).add(vec3(0.07, 0.15, 0.03).mul(is(kind, 0)));
    const col = mix(C.rgb, second, acc.saturate()).mul(P0.w);
    const rough = float(0.85).sub(metal.mul(mix(0.4, 0.55, acc))).sub(glass.mul(0.77)).sub(plastic.mul(0.4)).sub(label.mul(0.5)).sub(bottle.mul(mix(0.4, 0.7, acc)));
    const shine = metal.mul(mix(0.25, 0.85, acc)).add(label.mul(mix(0.5, 0.8, acc)));
    const look = wood.add(print.mul(5)).add(stone.mul(2)).add(glass.add(bottle.mul(acc)).mul(3)).add(label.mul(acc.oneMinus()).mul(4));

    const vN = varying(vec4(qrot(Q, N0.xyz.div(max(S.xyz, 0.004))).normalize(), look));
    const vC = varying(vec4(col, rough));
    const vL = varying(vec4(P0.xyz, seed));
    const vM = varying(vec3(shine, C.w, S.x));

    const L = vL.xyz, sd = vL.w.mul(37);
    const grain = sin(L.z.mul(9).add(sd).add(sin(L.x.mul(3).add(sd)).mul(1.5))).mul(0.5).add(0.5)
      .mul(sin(L.z.mul(23).add(L.y.mul(5)).add(sd)).mul(0.3).add(0.7));
    const lines = step(0.45, fract(L.z.mul(5))).mul(step(abs(L.x), 0.75)).mul(step(abs(L.z), 0.7)).mul(step(0.3, fract(sin(floor(L.z.mul(5)).add(floor(L.x.mul(6)).mul(7)).add(sd)).mul(91.7))));
    const mottle = sin(L.x.mul(11).add(sd)).mul(sin(L.y.mul(13).add(L.z.mul(7)))).mul(0.5).add(0.5);
    const band = step(abs(L.x.sub(0.1)), 0.22);
    const k = floor(vN.w.add(0.5)), isWood = is(k, 1), isGlass = is(k, 3);
    const n = vN.xyz.normalize();
    const facing = abs(dot(n, cameraPosition.sub(T.positionWorld).normalize()));
    let c: N = vC.rgb;
    c = c.mul(mix(1, grain.mul(0.45).add(0.75), isWood)).mul(mix(1, lines.mul(-0.35).add(1), is(k, 5)));
    c = c.mul(mix(1, mottle.mul(0.4).add(0.8), is(k, 2)));
    c = mix(c, vec3(0.7), is(k, 4).mul(band).mul(0.8));
    c = mix(c, c.mul(1.8).add(0.15), isGlass.mul(smoothstep(0.15, 0.7, facing.oneMinus())));
    m.colorNode = vec4(c, 1);
    m.roughnessNode = mix(vC.w, vC.w.mul(grain.mul(0.3).add(0.85)), isWood).clamp(0.05, 1);
    m.metalnessNode = vM.x;
    m.normalNode = cameraViewMatrix.mul(vec4(n, 0)).xyz.normalize();
    m.maskNode = T.interleavedGradientNoise(floor(T.screenCoordinate.xy)).add(0.001).lessThan(vM.y);
    (m as N).maskShadowNode = vM.y.greaterThan(0.5).and(vM.z.greaterThan(0.12));
    if (opts.env?.sunDirection) (m as N).receivedShadowPositionNode = T.positionWorld.add((opts.env.sunDirection as N).mul(0.03));

    const o = (this.mesh = new THREE.Mesh(g, m));
    o.name = 'propfx:debris';
    o.frustumCulled = false; o.matrixAutoUpdate = false; o.receiveShadow = true; o.castShadow = opts.shadows;
    o.userData.noOcclude = true;
    this.warm = 1;
    o.onAfterRender = () => { if (this.warm > 0 && ++this.warm > 3) this.warm = 0; };
  }

  sync(P: Pieces, e: { x: number; y: number; z: number }) {
    if (!P.count && !this.was && !this.warm && !this.mesh.visible) return;
    const D = this.data, far2 = this.far * this.far;
    let n = 0, o = 0;
    for (let i = 0; i < P.count; i++) {
      const p = P.all[i];
      if (p.delay > 0 || p.part) continue;
      const dx = p.x - e.x, dy = p.y - e.y, dz = p.z - e.z, d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > far2) continue;
      const d = Math.sqrt(d2), size = Math.max(p.sx, p.sy, p.sz);
      if (size < d * 0.0016) continue;
      let a = p.life < FADE ? p.life / FADE : 1;
      const clear = p.state === FIXED ? 0.5 : 1 + size * 4;
      if (d < clear * 1.8) a = Math.min(a, (d - clear * 0.7) / (clear * 1.1));
      if (d > this.far * 0.85) a = Math.min(a, (this.far - d) / (this.far * 0.15));
      if (a <= 0.01) continue;
      D[o] = p.x; D[o + 1] = p.y; D[o + 2] = p.z; D[o + 3] = p.shape;
      D[o + 4] = p.qx; D[o + 5] = p.qy; D[o + 6] = p.qz; D[o + 7] = p.qw;
      D[o + 8] = p.sx; D[o + 9] = p.sy; D[o + 10] = p.sz; D[o + 11] = p.finish + p.seed * 0.8;
      D[o + 12] = p.r; D[o + 13] = p.g; D[o + 14] = p.b; D[o + 15] = Math.min(1, a) * 1.01;
      n++; o += STRIDE;
    }
    this.drawn = n; this.was = P.count > 0;
    if (!n && this.warm > 0) {
      D.fill(0, 0, STRIDE); D[0] = e.x; D[1] = e.y - 20; D[2] = e.z; D[7] = 1; D[8] = D[9] = D[10] = 0.01;
      n = 1;
    }
    this.geo.instanceCount = n; this.mesh.visible = n > 0;
    if (n) { this.buf.clearUpdateRanges(); this.buf.addUpdateRange(0, n * STRIDE); this.buf.needsUpdate = true; }
  }
}
