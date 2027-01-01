

import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Frame } from '../types.ts';

type N = any;
const T: N = TSL;
const { Fn, float, vec2, vec3, vec4, mix, smoothstep, texture, uniform } = T;

const EASE = 0.09;
const LEAN = 0.6;
const GROUND = 0.75;

const AT = uniform(new THREE.Vector4(0, 0, 0, 1)), AHEAD = uniform(new THREE.Vector3(0, 0, -1));
const EASED = uniform(new THREE.Vector4(1, 1, 0, 0)).setGroup(T.renderGroup);

const NEAR: [number, number, number][] = [[0.2, 0, 0], [0.4, 0, 0.1], [0.1, 0.2, -0.2], [0.25, -0.2, 0.15], [0.3, 0.25, -0.2], [0.2, 0, 0.45]];
const SEEN: [number, number][] = [];
for (const s of [-1, 1]) for (const y of [-0.9, -0.7, -0.5, -0.35]) for (const x of [0.3, 0.55, 0.8]) SEEN.push([x * s, y]);
const LOW = SEEN.map(() => uniform(new THREE.Vector3()));

export function groundBehind(cam: THREE.PerspectiveCamera, x: number, y: number, floor: number, far: number, out: THREE.Vector3) {
  const e = cam.matrixWorld.elements;
  out.set(x, y, 0.5).unproject(cam).sub(cam.position);
  const drop = Math.max(e[13] - floor, 0.2), flat = Math.hypot(out.x, out.z) || 1e-6;
  const t = Math.min(out.y < -1e-4 ? drop / -out.y : Infinity, far / flat);
  return out.set(e[12] + out.x * t, floor, e[14] + out.z * t);
}

export class Easing {
  mid = 1; value = 1;
  snap(v: number) { this.mid = this.value = v; }
  step(goal: number, dt: number) {
    const k = 1 - Math.exp(-Math.max(dt, 0) / EASE);
    this.mid += (goal - this.mid) * k; this.value += (this.mid - this.value) * k;
    return this.value;
  }
}

interface Cascades { mats: THREE.Matrix4[]; data: THREE.Vector4[]; strength: N; coarse: boolean; shadowNode: N }

class Probe {
  private out = new THREE.RenderTarget(1, 1, { type: THREE.UnsignedByteType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false });
  private quad: THREE.QuadMesh | null = null;
  private map: THREE.Texture | null = null;
  private state = {};
  private px = new Uint8Array(4);
  private fb: WebGLFramebuffer | null = null;
  private reading = false;
  private era = 0;
  readonly ease = [new Easing(), new Easing()];
  goal = [1, 1]; day = 0; known = false; owed = false; live = false;
  cs: Cascades; now: boolean;

  constructor(cs: Cascades, now: boolean) { this.cs = cs; this.now = now; this.out.texture.name = 'firstperson.sunlit'; }

  cut() { this.era++; this.known = false; }

  private build(map: THREE.Texture) {
    (this.quad?.material as THREE.Material | undefined)?.dispose();
    this.map = map;
    const m = uniform(this.cs.mats[0]), depth = texture(map);
    const lit = (p: N): N => {
      const q = m.mul(vec4(p, 1)).xyz;
      const e = T.max(T.abs(q.x.sub(0.5)), T.abs(q.y.sub(0.5)));
      return mix(float(depth.sample(vec2(q.x, q.y.oneMinus())).depth(T.int(0)).compare(q.z)), float(1), T.step(0.5, e));
    };
    const mat = new THREE.NodeMaterial();
    mat.name = 'firstperson.sunlit'; mat.depthTest = mat.depthWrite = false; mat.blending = THREE.NoBlending;
    mat.fragmentNode = Fn(() => {
      const f = AHEAD, r = vec3(f.z.negate(), 0, f.x).toVar();
      const at = (x: number, y: N | number, z: number) => AT.xyz.add(r.mul(x)).add(f.mul(z)).add(vec3(0, y, 0));
      const mean = (l: N[]) => l.reduce((s, v) => s.add(v)).mul(1 / l.length);
      const half = LOW.length / 2;
      const arm = (s: number) => {
        const near = mean(NEAR.map(([x, y, z]) => lit(at(s ? x : -x, y, z)))), low = mean(LOW.slice(s * half, (s + 1) * half).map((p: N) => lit(p)));
        return smoothstep(LEAN - 0.3, LEAN + 0.3, mix(near, low, GROUND));
      };
      return vec4(arm(0), arm(1), 0, 1);
    })();
    this.quad = new THREE.QuadMesh(mat);
  }

  private take(px: ArrayLike<number>) {
    for (let s = 0; s < 2; s++) { this.goal[s] = px[s] / 255; if (!this.known) this.ease[s].snap(this.goal[s]); }
    this.known = true;
    this.show();
  }
  show() {
    const s = this.cs.strength?.value ?? 1;
    EASED.value.set(1 + (this.ease[0].value - 1) * s, 1 + (this.ease[1].value - 1) * s, this.live && this.known ? 1 : 0, this.day);
  }

  draw(frame: N) {
    const r = frame.renderer, map = this.cs.shadowNode.shadowMap?.depthTexture;
    if (!this.owed || !map || r._precompilationState) return false;
    this.owed = false;
    if (this.reading) return true;
    frame.updateBeforeNode(this.cs.shadowNode);
    if (!(this.cs.data[0].x < 0)) return true;
    if (map !== this.map) this.build(map);
    const R = (THREE as N).RendererUtils, be = r.backend, gl: WebGL2RenderingContext | undefined = this.now ? be.gl : undefined;
    R.resetRendererState(r, this.state);
    try { r.setRenderTarget(this.out); this.quad!.render(r); } finally { R.restoreRendererState(r, this.state); }
    const tex = gl && be.get(this.out.texture).textureGPU;
    if (gl && tex) {
      const was = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING);
      this.fb ??= gl.createFramebuffer();
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.fb);
      gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, this.px);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, was);
      this.take(this.px);
    } else {
      const era = this.era;
      this.reading = true;
      (r.readRenderTargetPixelsAsync(this.out, 0, 0, 1, 1) as Promise<ArrayLike<number>>).then((px) => { this.reading = false; if (era === this.era) this.take(px); }, () => { this.reading = false; });
    }
    return true;
  }
}

let probe: Probe | null = null;

EASED.updateBeforeType = THREE.NodeUpdateType.OBJECT;
EASED.updateBefore = (frame: N) => { probe?.draw(frame); };

export function findSun(ctx: Frame['ctx'] | undefined) {
  if (probe || !ctx?.renderer) return;
  const cs: Cascades | undefined = (ctx.services?.env as N)?.sun?.cascades;
  if (cs?.mats?.length && cs.shadowNode) probe = new Probe(cs, !!ctx.config?.capture);
}

export function easedShadow(share: N = float(1), side: N = smoothstep(-0.15, 0.15, T.positionView.x)): N {
  return Fn(([own]: N[]) => {
    const v = vec4(EASED).toVar(), k = v.z.mul(share).toVar(), out = float(mix(v.x, v.y, side)).toVar();
    T.If(k.lessThan(0.999), () => { out.assign(mix(float(own), out, k)); });
    return out;
  });
}

const COVER = 0.7;
export const coverFill = (side: N): N => mix(float(1), float(COVER), mix(EASED.x, EASED.y, side).oneMinus().mul(EASED.z).mul(EASED.w));

const last = new THREE.Vector3();

export function followSun(f: Frame, on: boolean) {
  if (!probe) { findSun(f.ctx); if (!probe) return; }
  const p = probe as Probe, live = on && !p.cs.coarse && !f.ctx?.services?.env?.indoors;
  if (!live) { if (p.live) p.cut(); p.live = p.owed = false; p.show(); return; }
  p.live = true;
  const c = f.ctx?.services?.env?.uniforms?.lightColor?.value;
  p.day = c ? THREE.MathUtils.smoothstep(0.2126 * c.x + 0.7152 * c.y + 0.0722 * c.z, 0.6, 2.5) : 0;
  if (f.fresh || last.distanceToSquared(f.eye) > 25) p.cut();
  last.copy(f.eye);
  const fx = -Math.sin(f.yaw), fz = -Math.cos(f.yaw), v = f.player?.velocity;
  const lead = EASE * 1.5 + (p.now ? 0 : 0.04);
  let lx = (v?.x ?? 0) * lead, lz = (v?.z ?? 0) * lead;
  const l = Math.hypot(lx, lz);
  if (l > 1.5) { lx *= 1.5 / l; lz *= 1.5 / l; }
  const y = f.eye.y - 0.35, feet = f.player?.position?.y ?? f.eye.y - 1.6;
  AT.value.set(f.eye.x + fx * 0.35 + lx, y, f.eye.z + fz * 0.35 + lz, 1);
  const floor = Math.min(feet, f.eye.y - 0.5) + 0.15;
  for (let i = 0; i < SEEN.length; i++) { const o = groundBehind(f.camera, SEEN[i][0], SEEN[i][1], floor, 6, LOW[i].value); o.x += lx; o.z += lz; }
  AHEAD.value.set(fx, 0, fz);
  if (p.known) for (let s = 0; s < 2; s++) p.ease[s].step(p.goal[s], f.dt);
  p.owed = true; p.show();
}

let bodyShare: N = null;
export function easeBody<M extends THREE.Material>(mat: M, own: THREE.Material): M {
  const m = mat as N;
  if (!m.isMeshStandardNodeMaterial || m.receivedShadowNode) return mat;
  let c = m;
  if (mat === own) { if (!m.graph && !m.surfMap && !m.surfTint) return mat; c = m.clone(); for (const k in m) if (/^(surf|tint)/.test(k)) c[k] = m[k]; }
  bodyShare ??= easedShadow(smoothstep(1.3, 0.9, T.cameraPosition.y.sub(T.positionWorld.y)));
  c.receivedShadowNode = bodyShare;
  return c;
}
