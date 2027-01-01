
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { hasDrawn } from '../../../core/pipelines.ts';
import type { Fx } from '../system.ts';
import { BACK, FRONT, LIFE, STRIDE, type Marks } from './marks.ts';
import { BAND, H, paintPattern, W } from './pattern.ts';
import { keepWallMarks } from './wallmarks.ts';

type N = any;
const T: N = TSL;
const { Fn, abs, float, max, mix, smoothstep, varying, vec2, vec3, vec4 } = T;

const REPEAT = 2.4;
const RANGE = 70;

class MarkView {
  readonly mesh: THREE.Mesh;
  private marks: Marks;
  private geo: THREE.InstancedBufferGeometry;
  private buf: THREE.InstancedInterleavedBuffer;
  private time: N = T.uniform(0);
  private seen = -1;
  private warm = 600;

  constructor(marks: Marks, pixels: Uint8Array) {
    this.marks = marks;
    const tex = new THREE.DataTexture(pixels, W, H, THREE.RGBAFormat);
    tex.wrapS = THREE.RepeatWrapping; tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter; tex.needsUpdate = true;

    const box = new THREE.BoxGeometry(2, 2, 1).translate(0, 0, 0.5), g = (this.geo = new THREE.InstancedBufferGeometry());
    g.setAttribute('position', box.attributes.position); g.setIndex(box.index);
    this.buf = new THREE.InstancedInterleavedBuffer(marks.data, STRIDE, 1);
    const [A, B, C, D, E] = [0, 1, 2, 3, 4].map((i) => { g.setAttribute(`wm${i}`, new THREE.InterleavedBufferAttribute(this.buf, 4, i * 4)); return T.attribute(`wm${i}`, 'vec4'); });
    g.instanceCount = 0;

    const n = vec3(B.x, 0, B.y), right = vec3(B.y, 0, B.x.negate()), q: N = T.positionGeometry;
    const age = this.time.sub(D.x).div(LIFE);
    const fade = smoothstep(0.6, 1, age).oneMinus().mul(smoothstep(RANGE * 0.7, RANGE, T.length(A.xyz.sub(T.cameraPosition))).oneMinus());
    const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.8, metalness: 0 });
    const on = T.step(0.001, fade);
    m.positionNode = A.xyz.add(right.mul(q.x.mul(A.w)).add(vec3(0, q.y.mul(B.z), 0)).add(n.mul(mix(-BACK, FRONT, q.z))).mul(on));
    const vA = varying(A), vB = varying(B), vC = varying(vec4(C.rgb, C.a.mul(fade))), vD = varying(D), vE = varying(E);

    const out: N = Fn(({ camera }: N) => {
      const sceneZ = T.depthToViewZ(T.viewportDepthTexture(), T.cameraNear, T.cameraFar, camera);
      const pv: N = T.positionView;
      const hit = T.cameraWorldMatrix.mul(vec4(pv.mul(sceneZ.div(pv.z)), 1)).xyz.toVar();
      const N3 = vec3(vB.x, 0, vB.y), R3 = vec3(vB.y, 0, vB.x.negate());
      const rel = hit.sub(vA.xyz).toVar();
      const s = rel.dot(R3).div(vA.w), t = rel.y.div(vB.z), o = rel.dot(N3);
      const face = T.cross(rel.dFdx(), rel.dFdy()).normalize();
      const facing = smoothstep(0.55, 0.8, abs(face.dot(N3)));
      const inside = T.step(abs(s), 1).mul(T.step(abs(t), 1)).mul(smoothstep(-BACK, -BACK + 0.08, o)).mul(smoothstep(FRONT - 0.06, FRONT, o).oneMinus());

      const blow = T.step(0.5, vB.w);
      const along = s.mul(vA.w).add(vA.w).add(vD.y).div(REPEAT);
      const streakUv = vec2(along, t.mul(-0.5).add(0.5).clamp(0.02, 0.98).mul(BAND / H));
      const cell = vec2(s.mul(0.5).add(0.5).clamp(0.01, 0.99), t.mul(-0.5).add(0.5).clamp(0.01, 0.99));
      const blowUv = vec2(cell.x.add(vB.w.sub(1)).mul(0.5), cell.y.mul(256).add(BAND).div(H));
      const p = T.texture(tex, mix(streakUv, blowUv, blow)).toVar();

      const ends = mix(mix(vD.z, float(1), smoothstep(-1, -0.2, s)), mix(vD.w, float(1), smoothstep(0.2, 1, s).oneMinus()), T.step(0, s));
      const paint = p.r, bare = p.b.mul(vE.w);
      const grime = p.g.mul(mix(1, mix(0.55, 1, vE.w), blow));
      const cover = max(max(paint, grime), bare);
      const sum = max(paint.add(grime).add(bare), 0.001);
      const col = vC.rgb.mul(p.a).mul(paint).add(vec3(0.03, 0.028, 0.026).mul(grime)).add(vE.rgb.mul(p.a).mul(bare)).div(sum);
      return vec4(col, cover.mul(vC.a).mul(ends).mul(inside).mul(facing).saturate());
    })().toVar();

    m.colorNode = out.rgb;
    m.opacityNode = out.a;
    m.normalNode = T.cameraViewMatrix.mul(vec4(vB.x, 0, vB.y, 0)).xyz;
    m.userData.weather = false;
    Object.assign(m, {
      transparent: true, depthWrite: false,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      blendEquationAlpha: THREE.AddEquation, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    });
    const mesh = (this.mesh = new THREE.Mesh(g, m));
    mesh.name = m.name = 'fx:wallmarks';
    mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.renderOrder = 5; mesh.visible = false;
    mesh.castShadow = false; mesh.receiveShadow = true;
  }

  sync(now: number) {
    const k = this.marks;
    this.mesh.visible = k.count > 0 && now < k.until;
    if (!this.mesh.visible) {
      if (this.warm > 0) {
        this.warm = this.warm < 600 && hasDrawn(this.mesh) ? 0 : this.warm - 1;
        this.mesh.visible = this.warm > 0; this.geo.instanceCount = 1; this.seen = -1;
      }
      return;
    }
    this.warm = 0;
    this.time.value = now;
    if (this.seen === k.version) return;
    this.seen = k.version;
    this.geo.instanceCount = k.count;
    this.buf.clearUpdateRanges(); this.buf.addUpdateRange(0, k.count * STRIDE); this.buf.needsUpdate = true;
  }
}

export class WallMarkView {
  private s: Fx;
  private parent: THREE.Object3D;
  private marks: Marks;
  private pixels = new Uint8Array(W * H * 4);
  private painting = paintPattern(this.pixels);
  private view: MarkView | null = null;
  private wait = 0;

  constructor(s: Fx, parent: THREE.Object3D) { this.s = s; this.parent = parent; this.marks = keepWallMarks(s); }

  clear() { this.marks.clear(); }

  sync(now: number) {
    if (!this.view) {
      const wanted = this.marks.count > 0;
      if (!wanted && ++this.wait % 4) return;
      while (!this.painting.next().done) if (!wanted) return;
      this.view = new MarkView(this.marks, this.pixels);
      this.parent.add(this.view.mesh);
    }
    this.view.sync(now);
    if (this.s.indoors) this.view.mesh.visible = false;
  }
}
