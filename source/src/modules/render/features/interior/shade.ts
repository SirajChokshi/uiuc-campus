import * as THREE from 'three/webgpu';
import { redoWhenExact } from '../../../../core/held-uploads.ts';
import { shadowDepthType } from '../../budget/shmem/depth16.ts';
import { T, vec2, vec4, float, mix, smoothstep, saturate, type N } from '../../tsl.ts';

type Clip = Parameters<THREE.StandardDrawingPipeline['project']>[4];
const TAPS: [number, number][] = [[-0.7, -0.3], [0.3, -0.7], [0.7, 0.3], [-0.3, 0.7]];
const UP = new THREE.Vector3(0, 1, 0), ZERO = new THREE.Vector3();

class Only extends THREE.StandardDrawingPipeline {
  roots: THREE.Object3D[] = [];
  scene: THREE.Object3D | null = null;
  override project(o: THREE.Object3D, cam: THREE.Camera, order: number, list: unknown, clip: Clip) {
    if (o !== this.scene) { super.project(o, cam, order, list, clip); return; }
    for (const r of this.roots) if (r.visible) super.project(r, cam, 0, list, clip);
  }
}

const occludes = (m: N) => !m.isMeshBasicMaterial && !m.isMeshBasicNodeMaterial && m.blending !== THREE.AdditiveBlending && !(m.transmission > 0) && !(m.transparent && m.alphaTest <= 0 && !m.alphaHash);

export class RoomShadow {
  private r: N;
  private target: THREE.RenderTarget;
  private depth: THREE.DepthTexture;
  private light = new THREE.DirectionalLight().shadow as N;
  private mat = new THREE.NodeMaterial() as N;
  private pipe = new Only();
  private matrix: N;
  private basis = new THREE.Matrix4();
  private inv = new THREE.Matrix4();
  private c = new THREE.Vector3();
  private mid = new THREE.Vector3();
  private fwd = new THREE.Vector3();
  private wait = 0;
  private draw: N;
  private size: number;
  private radius: number;

  constructor(renderer: THREE.WebGPURenderer, size: number, radius: number) {
    const r = (this.r = renderer);
    this.size = size; this.radius = radius;
    this.matrix = T.uniform(this.light.matrix).setGroup(T.renderGroup);
    this.depth = new THREE.DepthTexture(size, size, shadowDepthType(renderer));
    this.depth.compareFunction = r.reversedDepthBuffer ? THREE.GreaterEqualCompare : THREE.LessEqualCompare;
    this.target = new (THREE.RenderTarget as N)(size, size, { count: 0 });
    this.target.depthTexture = this.depth;
    r.initRenderTarget(this.target);
    const m = this.mat;
    m.colorNode = vec4(0, 0, 0, 1); m.isShadowPassMaterial = true; m.name = 'ShadowMaterial'; m.blending = THREE.NoBlending; m.fog = false;
    const cam: THREE.OrthographicCamera = this.light.camera;
    cam.left = cam.bottom = -radius; cam.right = cam.top = radius;
    cam.near = 1; cam.far = radius * 3 + 12;
    cam.coordinateSystem = r.coordinateSystem; (cam as N)._reversedDepth = !!r.reversedDepthBuffer;
    cam.updateProjectionMatrix();
    this.draw = (o: N, scene: N, view: N, g: N, mat: N, grp: N, lights: N, clip: N, pass: N) => {
      if (!o.isMesh || !occludes(mat) || (o.isInstancedMesh && !o.count)) return;
      o.onBeforeShadow(r, o, view, cam, g, m, grp);
      r.renderObject(o, scene, view, g, mat, grp, lights, clip, pass);
      o.onAfterShadow(r, o, view, cam, g, m, grp);
    };
  }

  render(scene: THREE.Scene, eye: THREE.Camera, floorY: number, toSun: THREE.Vector3, casters: THREE.Object3D[], people: (x: number, y: number, z: number) => number, now: boolean) {
    const r = this.r, R = this.radius, cam: THREE.OrthographicCamera = this.light.camera, texel = (2 * R) / this.size;
    eye.getWorldDirection(this.fwd);
    const fl = Math.hypot(this.fwd.x, this.fwd.z) || 1, lead = (R * 0.5) / fl;
    const mid = this.mid.setFromMatrixPosition(eye.matrixWorld);
    mid.set(mid.x + this.fwd.x * lead, floorY + 1, mid.z + this.fwd.z * lead);
    const roots = this.pipe.roots;
    roots.length = 0;
    let seen = false;
    for (const o of scene.children) {
      if (o.name !== 'character' || !o.visible) continue;
      const e = o.matrixWorld.elements;
      if (Math.abs(e[12] - mid.x) >= R * 1.2 || Math.abs(e[14] - mid.z) >= R * 1.2) continue;
      const k = people(e[12], e[13], e[14]);
      if (k) roots.push(o);
      if (k > 1) seen = true;
    }
    if (seen && this.wait > 1) this.wait = 1;
    if (this.wait-- > 0 && !now) return;
    this.wait = seen ? 1 : 7;
    roots.push(...casters);

    this.basis.lookAt(toSun, ZERO, UP);
    this.inv.copy(this.basis).transpose();
    const c = this.c.copy(mid).applyMatrix4(this.inv);
    c.x = Math.round(c.x / texel) * texel; c.y = Math.round(c.y / texel) * texel; c.z += R * 1.5 + 6;
    cam.position.copy(c.applyMatrix4(this.basis));
    cam.quaternion.setFromRotationMatrix(this.basis);
    cam.updateMatrixWorld();
    this.light._updateMatrix(cam, this.light.matrix, this.light._frustum);

    const s = scene as N, bg = scene.background, bgN = s.backgroundNode, over = scene.overrideMaterial, name = scene.name;
    const prev = r.getRenderTarget(), face = r.getActiveCubeFace(), mip = r.getActiveMipmapLevel();
    const pipe = r.drawingPipeline, fn = r.getRenderObjectFunction(), mrt = r.getMRT(), clear = r.autoClear, clearD = r.autoClearDepth, opaque = r.opaque;
    this.pipe.scene = scene;
    try {
      r.autoClear = r.autoClearDepth = r.opaque = true;
      r.drawingPipeline = this.pipe; r.setMRT(null);
      scene.background = null; s.backgroundNode = null;
      scene.overrideMaterial = this.mat; scene.name = 'Shadow Map / interior';
      r.setRenderObjectFunction(this.draw);
      r.setRenderTarget(this.target);
      r.render(scene, cam);
      redoWhenExact(() => { this.wait = 0; });
    } finally {
      scene.background = bg; s.backgroundNode = bgN; scene.overrideMaterial = over; scene.name = name;
      r.setRenderObjectFunction(fn); r.drawingPipeline = pipe; r.setRenderTarget(prev, face, mip); r.setMRT(mrt);
      r.autoClear = clear; r.autoClearDepth = clearD; r.opaque = opaque;
      roots.length = 0;
    }
  }

  visible(p: N, n: N, toSun: N): N {
    const texel = (2 * this.radius) / this.size;
    const q = this.matrix.mul(vec4(p.add(n.mul(texel * 1.5 + 0.01)).add(toSun.mul(texel + 0.015)), 1)).xyz.toVar();
    const st = vec2(q.x, q.y.oneMinus()).toVar();
    const edge = T.max(T.abs(q.x.sub(0.5)), T.abs(q.y.sub(0.5)));
    const sum = T.add(...TAPS.map(([x, y]) => T.texture(this.depth, T.clamp(st.add(vec2((x * 1.25) / this.size, (y * 1.25) / this.size)), 0, 1)).compare(q.z))).mul(1 / TAPS.length);
    return mix(mix(float(0.05), float(1), saturate(sum)), float(1), smoothstep(0.4, 0.49, edge));
  }
}
