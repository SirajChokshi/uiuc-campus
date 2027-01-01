
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';

type N = any;
const T: N = TSL;
const { float, vec2, vec3, vec4, mix, max, normalize } = T;

const NAMED = /(?:^|[^a-z])(?:foliage|juniper)/i;
const LIT = /^(?:emissive|window)_/i;

export function isFoliage(name: string, extras?: Record<string, unknown>) {
  return typeof extras?.foliage === 'boolean' ? extras.foliage : NAMED.test(name) && !LIT.test(name);
}

interface Look { tag: string; normal: N }
const GLOW: N = vec2(0.8, 0.4);
const LIFT = 0.3;
const LEAF: N = float(1);
const LOOKS = new Map<string, Look>();

function lookOf(volume: boolean): Look {
  const tag = volume ? 'v' : 'c';
  let l = LOOKS.get(tag);
  if (l) return l;
  const seen = vec3(T.materialNormal), w = T.cameraWorldMatrix.mul(vec4(volume ? seen.mul(T.faceDirection) : seen, 0)).xyz;
  const soft = normalize(vec3(w.x, w.y.mul(0.7).add(volume ? 0.15 : 0.45), w.z));
  LOOKS.set(tag, (l = { tag, normal: T.cameraViewMatrix.mul(vec4(soft, 0)).xyz }));
  return l;
}

class LeafLight extends THREE.PhysicalLightingModel {
  leaf = LEAF;
  glow = GLOW;
  override start(b: N) {
    const sun = b.lightsNode?.getLightNodes(b).find((n: N) => n.light?.isSunLight)?.light;
    if (!sun) return super.start(b);
    const was = b.context.shadowPositionWorld;
    b.context.shadowPositionWorld = (was ?? T.positionWorld).add(normalize(T.lightPosition(sun)).mul(LIFT));
    try { super.start(b); } finally { b.context.shadowPositionWorld = was; }
  }
  override direct(input: N, b: N) {
    const { lightDirection, lightColor, reflectedLight, lightNode } = input, sun = !!lightNode?.light?.isSunLight;
    const nl = T.normalView.dot(lightDirection), albedo = T.diffuseColor.rgb, pass = sun ? this.glow.x : float(1);
    const wrap = max(nl.add(0.7).div(1.7).sub(max(nl, 0)), 0).mul(0.5);
    const back = max(T.positionViewDirection.dot(lightDirection.negate()), 0);
    const peak = max(max(albedo.r, albedo.g), max(albedo.b, 0.02));
    const hue = mix(albedo, albedo.mul(albedo).div(peak), 0.55).mul(1.5);
    const through = pass.mul(0.8).add(sun ? 0.2 : 0).mul(max(nl.negate().add(0.4), 0).mul(0.32).add(back.pow(2.5).mul(this.glow.y.mul(1.2).add(0.5))));
    reflectedLight.directDiffuse.addAssign(lightColor.mul(albedo.mul(wrap).add(hue.mul(through))).mul(1 / Math.PI));
    super.direct(sun ? { ...input, lightColor: lightColor.mul(pass.mul(0.6).add(0.4)) } : input, b);
  }
}

export class LeafMaterial extends THREE.MeshStandardNodeMaterial {
  look!: Look;
  leaf = LEAF;
  glow = GLOW;
  override setupLightingModel() { return new LeafLight(); }
  override setupNormal(): N { return this.look.normal; }
  override setupSpecular() {
    T.specularColor.assign(vec3(0.012)); T.specularColorBlended.assign(vec3(0.012)); T.specularF90.assign(0.15);
  }
  override customProgramCacheKey() { return `${super.customProgramCacheKey()}|leaf${this.look.tag}`; }
}

const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), V = new THREE.Vector3();
export function agreement(g: THREE.BufferGeometry) {
  const p = g.attributes.position, n = g.attributes.normal, idx = g.index, at = (i: number) => (idx ? idx.getX(i) : i);
  if (!p || !n) return 1;
  const tris = Math.floor((idx ?? p).count / 3), step = Math.max(1, Math.floor(tris / 512));
  let sum = 0, count = 0;
  for (let t = 0; t < tris; t += step) {
    const i = at(t * 3);
    A.fromBufferAttribute(p, i); B.fromBufferAttribute(p, at(t * 3 + 1)).sub(A); C.fromBufferAttribute(p, at(t * 3 + 2)).sub(A);
    B.cross(C);
    if (B.lengthSq() === 0) continue;
    sum += B.normalize().dot(V.fromBufferAttribute(n, i).normalize()); count++;
  }
  return count ? sum / count : 1;
}

export function leafy(src: THREE.MeshStandardMaterial, g: THREE.BufferGeometry): LeafMaterial {
  const x = src.userData ?? {}, m = new LeafMaterial();
  (m as THREE.Material).copy(src);
  m.userData = { ...x, foliage: true, weather: x.weather ?? 'moving' };
  const keep = x.keep_backface_normal ?? x.two_sided_geometry;
  m.look = lookOf(keep === undefined ? agreement(g) < 0.92 : !!keep);
  m.side = THREE.DoubleSide; m.shadowSide = THREE.DoubleSide;
  m.metalness = 0; m.metalnessMap = null;
  if (!m.roughnessMap) m.roughness = Math.max(m.roughness, 0.8);
  return m;
}

export const isCard = (m: THREE.MeshStandardMaterial) => !!m?.isMeshStandardMaterial && !(m as unknown as THREE.NodeMaterial).isNodeMaterial && !!m.map && m.alphaTest > 0 && isFoliage(m.name ?? '', m.userData);

export function grow(root: THREE.Object3D, mats: Set<THREE.Material>, own: THREE.Material[]) {
  const made = new Map<THREE.Material, LeafMaterial>();
  for (const c of root.children as THREE.Mesh[]) {
    const src = c.material as THREE.MeshStandardMaterial;
    let m = made.get(src);
    if (!m) {
      if (!mats.has(src) || !isCard(src)) continue;
      made.set(src, (m = leafy(src, c.geometry)));
      mats.delete(src); mats.add(m); own.push(m);
    }
    c.material = m;
  }
}
