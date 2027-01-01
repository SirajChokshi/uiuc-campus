import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { Batch, type N } from '../shading.ts';
import { spare } from '../../../core/hillclimb/mem/spare.ts';
import type { Bird } from './flock.ts';
import { BONES, COLS, ROWS, VERTEX, blankAtlas, buildBody, painter } from './model.ts';
import { POSE, Rig } from './pose.ts';
import { BREEDS, KINDS, type Kind } from './species.ts';
import { packFixed } from '../../../core/hillclimb/mem/tmaps.ts';

const T: N = TSL;
const RANGE = 60;
const SHADOW = 14;

export class BirdView {
  readonly batch: Batch;
  private data: Float32Array; private bones: THREE.DataTexture; private atlas: THREE.DataTexture;
  private painting: (() => boolean) | null;
  private cap: number; private casts: boolean;
  private warming = 240;
  private bounds = new THREE.Box3();
  private rigs = Object.fromEntries(KINDS.map((k) => [k, new Rig(BREEDS[k])])) as Record<Kind, Rig>;
  private frustum = new THREE.Frustum(); private pm = new THREE.Matrix4(); private ball = new THREE.Sphere(new THREE.Vector3(), 1.5);

  constructor(cap: number, fine: boolean) {
    this.cap = cap; this.casts = fine;
    this.data = new Float32Array(cap * POSE);
    this.bones = new THREE.DataTexture(this.data, BONES * 3, cap, THREE.RGBAFormat, THREE.FloatType);
    this.bones.needsUpdate = true;
    const A = blankAtlas(fine ? 256 : 128);
    const t = (this.atlas = new THREE.DataTexture(A.data, A.w, A.h, THREE.RGBAFormat, THREE.UnsignedByteType));
    t.colorSpace = THREE.SRGBColorSpace; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4;
    t.mipmaps = A.levels as unknown as THREE.CompressedTextureMipmap[]; t.generateMipmaps = false; t.needsUpdate = true;
    const paint = painter(A);
    this.painting = () => { if (!paint(3)) return false; t.needsUpdate = true; packFixed(t); return true; };

    const body = buildBody(fine), g = new THREE.BufferGeometry(), buf = new THREE.InterleavedBuffer(body.data, VERTEX);
    g.setAttribute('position', new THREE.InterleavedBufferAttribute(buf, 3, 0));
    g.setAttribute('normal', new THREE.InterleavedBufferAttribute(buf, 3, 3));
    g.setAttribute('uv', new THREE.InterleavedBufferAttribute(buf, 2, 6));
    g.setAttribute('skin', new THREE.InterleavedBufferAttribute(buf, 4, 8));
    g.setIndex(new THREE.BufferAttribute(body.index, 1));
    this.batch = new Batch(g, this.material(), cap, false);
    this.batch.mesh.name = 'nature:birds';
    this.batch.mesh.receiveShadow = true;
    this.batch.geo.boundingSphere = new THREE.Sphere();
    this.batch.mesh.frustumCulled = true;
    this.batch.mesh.userData.noOcclude = true;
  }
  private material() {
    const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.8, metalness: 0, side: THREE.DoubleSide });
    m.userData.weather = 'moving';
    const A = T.attribute('iA', 'vec4'), I = T.attribute('iB', 'vec4'), S = T.attribute('skin', 'vec4'), row = T.int(I.w.add(0.5));
    const P = T.vec4(T.positionGeometry, 1);
    const bone = (i: N) => {
      const x = i.add(0.5).floor().mul(3), r = [0, 1, 2].map((k) => T.textureLoad(this.bones, T.ivec2(T.int(x.add(k)), row)).toVar());
      return { p: T.vec3(T.dot(r[0], P), T.dot(r[1], P), T.dot(r[2], P)), n: T.vec3(T.dot(r[0].xyz, T.normalGeometry), T.dot(r[1].xyz, T.normalGeometry), T.dot(r[2].xyz, T.normalGeometry)) };
    };
    const a = bone(S.x), b = bone(S.y);
    m.positionNode = A.xyz.add(T.mix(a.p, b.p, S.z));
    const tile = I.y.add(0.5).floor(), col = T.mod(tile, COLS), line = tile.sub(col).div(COLS).round();
    const v = T.varying(T.vec4(T.uv().add(T.vec2(col, line)).div(T.vec2(COLS, ROWS)), S.w, I.z));
    const n = T.varying(T.mix(a.n, b.n, S.z)).normalize();
    const tex = T.texture(this.atlas, v.xy);
    m.colorNode = T.vec4(tex.rgb, tex.a);
    m.alphaTest = 0.4;
    m.maskNode = T.interleavedGradientNoise(T.screenCoordinate.xy).lessThan(v.w);
    m.roughnessNode = T.mix(0.82, 0.15, v.z);
    m.normalNode = T.cameraViewMatrix.mul(T.vec4(n, 0)).xyz.normalize().mul(T.faceDirection);
    return m;
  }

  draw(birds: readonly Bird[], cam: THREE.Camera) {
    if (this.painting?.()) { this.painting = null; spare(this.atlas); }
    cam.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(this.pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse), cam.coordinateSystem);
    const eye = cam.position, B = this.batch;
    B.count = 0;
    let near = false;
    this.bounds.makeEmpty();
    for (const b of birds) {
      if (B.count >= this.cap || this.painting) break;
      const c = this.ball.center.set(b.x, b.y + 0.1, b.z), dist = c.distanceTo(eye);
      const a = b.alpha * (1 - THREE.MathUtils.smoothstep(dist, RANGE - 12, RANGE));
      if (a < 0.02 || !this.frustum.intersectsSphere(this.ball)) continue;
      if (dist < SHADOW) near = true;
      this.bounds.expandByPoint(c);
      const rig = this.rigs[b.kind], i = KINDS.indexOf(b.kind), row = B.count, o = B.next(), D = B.data;
      rig.pose(b.d); rig.write(this.data, row * POSE, b.d);
      D[o] = b.x; D[o + 1] = b.y; D[o + 2] = b.z; D[o + 3] = b.yaw;
      D[o + 4] = BREEDS[b.kind].size * b.d.scale; D[o + 5] = i; D[o + 6] = a >= 1 ? 2 : a; D[o + 7] = row;
    }
    if (B.count) this.bones.needsUpdate = true;
    else if (this.warming > 0) {
      near = true;
      const o = B.next();
      const c = cam.getWorldDirection(this.ball.center).multiplyScalar(4).add(eye);
      this.bounds.expandByPoint(c);
      B.data.fill(0, o, o + B.stride); B.data[o] = c.x; B.data[o + 1] = c.y; B.data[o + 2] = c.z; B.data[o + 4] = 0.1;
    }
    if (this.warming > 0) this.warming--;
    B.mesh.castShadow = this.casts && near;
    if (B.count) { const s = this.bounds.getBoundingSphere(B.geo.boundingSphere!); s.radius += 3; }
    B.commit();
  }
}
