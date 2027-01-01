
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';

type N = any;
const T: N = TSL;
const { float, vec3, mix, max, smoothstep, materialReference } = T;

export interface Ceiling { rough: number; relief: number; shine: number; wall: number; wallRelief: number }
export interface Repairs { ceiling: Ceiling; paint: N; grain: N }

interface Values {
  fixA: THREE.Vector4;
  fixB: THREE.Vector4;
  fixMid: THREE.Vector4;
}
type Fixed = THREE.MeshStandardNodeMaterial & { fix?: Values };
interface Nodes { rough: N; metal: N; normal: N }

let repairs: Repairs | null = null;
const made = new WeakMap<object, Nodes>();
const ref = (k: string): N => materialReference(`fix.${k}`, 'vec4');
const SM: N = THREE.MeshStandardNodeMaterial.prototype;
const stock: () => void = SM.setupSpecular;

function facing() {
  const R = repairs!, painted = ref('fixA').w, on = R.paint.mul(painted);
  return { on, down: smoothstep(0.35, 0.7, T.normalWorldGeometry.y.negate()).mul(on) };
}

function specular(this: N) {
  stock.call(this);
  const keep = mix(float(1), float(repairs!.ceiling.shine), facing().down).toVar();
  T.specularColor.assign(T.specularColor.mul(keep)); T.specularColorBlended.assign(T.specularColorBlended.mul(keep)); T.specularF90.assign(T.specularF90.mul(keep));
}

export function carryRepairs(r: Repairs) { repairs = r; }
export const repairsSpecular = (b: N): boolean => b.material?.setupSpecular === specular;

export function carry(m: Fixed): void {
  if (!repairs || !m.roughnessNode || !m.normalNode || !m.metalnessNode || (m as N).constructor !== THREE.MeshStandardNodeMaterial) return;
  const { ceiling: f } = repairs;
  let n = made.get(m.roughnessNode);
  if (!n) {
    const A = ref('fixA'), { on, down } = facing(), rough: N = m.roughnessNode;
    n = {
      rough: mix(max(rough, max(A.x, on.mul(f.wall))), float(f.rough), down),
      metal: (m.metalnessNode as N).mul(A.z).mul(A.w.oneMinus()),
      normal: T.normalize(mix(T.normalViewGeometry, m.normalNode, mix(mix(A.y, float(f.wallRelief), on), float(f.relief), down))),
    };
    made.set(m.roughnessNode, n);
  }
  m.fix = { fixA: new THREE.Vector4(0, 1, 1, 0), fixB: new THREE.Vector4(1, 1, 0, 0), fixMid: new THREE.Vector4(1, 1, 1, 0) };
  m.roughnessNode = n.rough; m.metalnessNode = n.metal; m.normalNode = n.normal;
  (m as N).setupSpecular = specular;
}

export const carries = (m: unknown): boolean => !!(m as Fixed | undefined)?.fix;

export function repaired(albedo: N): N {
  const B = ref('fixB'), a: N = albedo.toVar(), soft: N = mix(ref('fixMid').xyz, a, B.x);
  return mix(a, mix(vec3(T.luminance(soft)), soft, B.y), mix(float(1), repairs!.grain, B.z));
}

export function softenOn(m: Fixed, contrast: number, saturation = 1, mid?: THREE.Color, grain = false) {
  m.fix!.fixB.set(contrast, saturation, grain ? 1 : 0, 0);
  if (mid) m.fix!.fixMid.set(mid.r, mid.g, mid.b, 0);
}
export function matteOn(m: Fixed) { m.fix!.fixA.w = 1; }
export function calmOn(m: Fixed, least: number, relief: number, bare: boolean) { m.fix!.fixA.set(least, relief, bare ? 1 : 0, 0); }
