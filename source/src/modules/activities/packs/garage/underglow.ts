import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Vehicle } from '../../../vehicles/api.ts';

type N = any;
const { abs, cameraPosition, clamp, cos, dot, float, Fn, length, max, min, mix, modelWorldMatrixInverse, positionGeometry, sin, smoothstep, step, texture, uniform, uv, vec3, vec4 } = TSL as N;

export const LIFT = 0.06;
export const SPILL = 0.35, TUCK = 0.1;
export const DAY = 0.09, NIGHT = 0.32;
const EVEN = 0.35, DEEP = 0.2;
const WHITE = new THREE.Color(1, 1, 1);
const luma = (c: THREE.Color) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
const SOFT = 0.1, REACH = 2.5;
const NX = 48, NZ = 96;

export interface Fit {
  mid: number;
  coreX: number; coreZ: number;
  halfX: number; halfZ: number;
  track: number; hub: number; fore: number; aft: number;
  r: number; half: number;
}

const hubOf = (v: Vehicle, name: string) => v.object.children.find((o) => o.name === name)?.position;

export function fitOf(v: Vehicle): Fit {
  const w = v.size.x / 2, l = v.size.z / 2;
  const f = hubOf(v, 'wheel_fr') ?? hubOf(v, 'wheel_fl'), b = hubOf(v, 'wheel_rr') ?? hubOf(v, 'wheel_rl');
  const hub = f && b ? (f.y + b.y) / 2 : 0.34;
  const track = f && b ? Math.max(Math.abs(f.x), Math.abs(b.x)) : w - 0.18;
  const half = Math.min(0.19, Math.max(0.15, hub * 0.44));
  const fore = f?.z ?? -l * 0.62, aft = b?.z ?? l * 0.62, mid = (fore + aft) / 2;
  const coreX = Math.max(0.3, Math.min(w, track + half * 0.6) - 0.22), coreZ = (aft - fore) / 2 + 0.25;
  return { mid, coreX, coreZ, halfX: w + SPILL, halfZ: Math.max(coreZ + 0.3, Math.min(l - Math.abs(mid) - TUCK, coreZ + 0.7)), track, hub, fore, aft, r: hub + 0.02, half };
}

export function pool(F: Fit, x: number, z: number) {
  const d = Math.hypot(Math.max(0, Math.abs(x) - F.coreX) / (F.halfX - F.coreX), Math.max(0, Math.abs(z - F.mid) - F.coreZ) / (F.halfZ - F.coreZ));
  const a = Math.max(0, 1 - d);
  return a * a * (3 - 2 * a);
}

export function strengthAt(night: number) {
  const n = Math.min(1, Math.max(0, night));
  return DAY + (NIGHT - DAY) * n * n;
}

export function even(c: THREE.Color) {
  const top = Math.max(c.r, c.g, c.b);
  if (!(top > 0)) return c;
  c.multiplyScalar(1 / top);
  let y = luma(c);
  if (y < DEEP) { c.lerp(WHITE, (DEEP - y) / (1 - y)); y = DEEP; }
  return c.multiplyScalar(Math.min(1, (EVEN / y) ** 0.7));
}

function hiddenNode(o: N, d: N, r: N, half: N): N {
  const inv = float(1).div(mix(float(1e-5), d.x, step(1e-5, abs(d.x)))).toVar();
  const a = half.negate().sub(o.x).mul(inv).toVar(), b = half.sub(o.x).mul(inv).toVar();
  const t0 = max(min(a, b), 0).toVar(), t1 = min(max(a, b), 1).toVar();
  const p = o.yz.add(d.yz.mul(t0)).toVar(), q = d.yz;
  const s = clamp(dot(p, q).negate().div(max(dot(q, q), 1e-8)), 0, max(t1.sub(t0), 0));
  return smoothstep(r, r.add(SOFT), length(p.add(q.mul(s)))).oneMinus().mul(step(t0, t1));
}

let quad: THREE.PlaneGeometry | undefined;

export class Underglow {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicNodeMaterial>;
  readonly hue: { value: THREE.Color } = uniform(new THREE.Color());
  readonly strength: { value: number } = uniform(DAY);
  private v: Vehicle;
  private tex: THREE.DataTexture;
  private data = new Uint8Array(NX * NZ * 4).fill(255);
  private hubs: N = uniform(new THREE.Vector4());
  private clear: N = uniform(new THREE.Vector4());
  private size: N = uniform(new THREE.Vector2());
  private fitted: THREE.Object3D | undefined;
  private w = 0; private l = 0;

  constructor(v: Vehicle) {
    this.v = v;
    this.tex = new THREE.DataTexture(this.data, NX, NZ);
    this.tex.magFilter = this.tex.minFilter = THREE.LinearFilter;
    this.fit();
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    m.colorNode = this.hue as N;
    const lit = texture(this.tex, uv()).a.mul(this.strength as N);
    m.opacityNode = Fn(() => {
      const H = vec4(this.hubs).toVar(), C = vec4(this.clear).toVar();
      const P = vec3(positionGeometry.x.mul(this.size.x), LIFT, positionGeometry.z.mul(this.size.y)).toVar();
      const eye = modelWorldMatrixInverse.mul(vec4(cameraPosition, 1)).xyz;
      const E = vec3(eye.x.mul(this.size.x), eye.y.add(LIFT), eye.z.mul(this.size.y));
      const V = E.sub(P).toVar(), down = V.mul(float(LIFT).div(max(V.y, 1e-4)));
      const G = P.sub(down.mul(min(float(1).div(max(length(down), 1e-4)), 1))).toVar();
      const d = V.mul(min(float(REACH).div(max(length(V), 1e-4)), 1)).toVar();
      const side = mix(float(-1), float(1), step(0, G.x.add(d.x.mul(0.3)))).mul(H.x).toVar();
      const cs = cos(C.z).toVar(), sn = sin(C.z).toVar();
      const back = (q: N) => vec3(q.x.mul(cs).sub(q.z.mul(sn)), q.y, q.z.mul(cs).add(q.x.mul(sn)));
      const front = hiddenNode(back(G.sub(vec3(side, H.y, H.z))).toVar(), back(d).toVar(), C.x, C.y);
      const rear = hiddenNode(G.sub(vec3(side, H.y, H.w)).toVar(), d, C.x, C.y);
      return lit.mul(max(front, rear).oneMinus());
    })();
    quad ??= new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.mesh = new THREE.Mesh(quad, m);
    this.mesh.name = 'garage_glow';
    this.mesh.position.set(0, LIFT, this.clear.value.w);
    this.mesh.renderOrder = 9;
    this.mesh.scale.set(this.size.value.x, 1, this.size.value.y);
    v.object.add(this.mesh);
  }

  private fit() {
    const v = this.v, mark = v.object.children.find((o) => o.name === 'wheel_fr');
    if (this.w === v.size.x && this.l === v.size.z && mark === this.fitted) return;
    this.w = v.size.x; this.l = v.size.z; this.fitted = mark;
    const F = fitOf(v);
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
      const x = ((i + 0.5) / NX - 0.5) * 2 * F.halfX, z = F.mid + ((j + 0.5) / NZ - 0.5) * 2 * F.halfZ;
      this.data[(j * NX + i) * 4 + 3] = Math.round(255 * pool(F, x, z));
    }
    this.tex.needsUpdate = true;
    this.hubs.value.set(F.track, F.hub, F.fore - F.mid, F.aft - F.mid);
    this.clear.value.set(F.r, F.half, 0, F.mid);
    this.size.value.set(F.halfX * 2, F.halfZ * 2);
    if (this.mesh) { this.mesh.scale.set(F.halfX * 2, 1, F.halfZ * 2); this.mesh.position.z = F.mid; }
  }

  update(night: number) {
    this.fit();
    this.clear.value.z = this.v.steer ?? 0;
    this.strength.value = strengthAt(night);
  }

  remove() {
    this.mesh.removeFromParent();
    this.mesh.material.dispose();
    this.tex.dispose();
  }
}
