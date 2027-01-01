
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Layered } from '../hero-layers.ts';
import { plainCutout, plainPhysical, solid } from '../indoor-variants.ts';

type N = any;
const T: N = TSL;

type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
export interface Even extends THREE.MeshStandardNodeMaterial {
  look: { layers?: Layered };
  heroGain: THREE.Vector2;
  heroSky: THREE.Texture | null;
  heroTint: THREE.Vector2;
}

const MAPS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap'] as const;
const PACKED = new Set<number>([THREE.RGFormat, THREE.RED_GREEN_RGTC2_Format, THREE.RG11_EAC_Format]);

function texel(r: number, g: number, b: number) {
  const t = new THREE.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.name = 'neutral'; t.needsUpdate = true;
  return t;
}
let white: THREE.Texture | null = null, flat: THREE.Texture | null = null, black: THREE.Texture | null = null;

const plain = (t: THREE.Texture | null, most = 0) => !t || (t.isTexture && t.channel <= most && t.mapping === THREE.UVMapping && t.type === THREE.UnsignedByteType && !(t as THREE.VideoTexture).isVideoTexture);

const secondSet = (l: Layered) => l.from !== 'vertex';

function eligible(m: Even) {
  const l = m.look?.layers;
  if (!l || l.glass || l.even || (l.rig.night && !l.rig.shared) || ((m as N).isMeshPhysicalNodeMaterial && !plainPhysical(m))) return false;
  if (l.from === 'map' && (l.channel !== 1 || m.lightMap?.channel !== 1)) return false;
  if (m.transparent || m.blending !== THREE.NormalBlending || (m.alphaTest > 0 && !plainCutout(m)) || m.alphaTestNode || m.maskNode || m.alphaHash || m.alphaToCoverage || m.alphaMap) return false;
  if (m.bumpMap || m.displacementMap || m.envMap || m.flatShading || m.wireframe || m.normalMapType !== THREE.TangentSpaceNormalMap) return false;
  if (m.normalMap && PACKED.has(m.normalMap.format)) return false;
  if (m.colorNode || m.normalNode || m.aoNode || m.emissiveNode || m.roughnessNode || m.metalnessNode || m.opacityNode) return false;
  return MAPS.every((k) => plain(m[k], k === 'aoMap' && secondSet(l) ? 1 : 0));
}

const perCopy = (a: Attr) => (a as THREE.InstancedBufferAttribute).isInstancedBufferAttribute === true || (a as N).data?.isInstancedInterleavedBuffer === true;
const apart = (a: Attr) => !(a as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute;
const isFloat = (a: Attr, n: number) => apart(a) && a.itemSize === n && a.array instanceof Float32Array && !a.normalized;
const isWide = (a: Attr) => apart(a) && a.itemSize === 4 && a.array instanceof Uint16Array && a.normalized;

function bounded(a: Attr) {
  if (a.normalized) return true;
  for (let i = 0; i < a.count; i++) for (let c = 0; c < 3; c++) { const v = a.getComponent(i, c); if (!(v >= 0 && v <= 1)) return false; }
  return true;
}

function fits(o: THREE.Mesh, m: Even) {
  const g = o.geometry as THREE.InstancedBufferGeometry, A = g.attributes, im = o as THREE.InstancedMesh, l = m.look.layers!;
  if (!A.position || !A.normal || A.tangent || g.isInstancedBufferGeometry || Object.keys(g.morphAttributes).length) return false;
  if ((o as THREE.SkinnedMesh).isSkinnedMesh || (o as THREE.BatchedMesh).isBatchedMesh || im.instanceColor || im.morphTexture) return false;
  if (A.position.itemSize !== 3 || A.normal.itemSize !== 3 || !A.position.array) return false;
  if ((l.from === 'map' || m.aoMap?.channel === 1) && !A.uv1) return false;
  if (l.night?.from === 'vertex' && (!A.nightlight || perCopy(A.nightlight))) return false;
  if (l.from === 'vertex' && (!A.bakelight || (l.day === 'vertex' && !A.skylight) || (l.day === 'none' && perCopy(A.bakelight)))) return false;
  const used = [A.position, A.normal, A.uv, secondSet(l) ? A.uv1 : undefined, m.vertexColors ? A.color : undefined];
  if (used.some((a) => a && (perCopy(a) || !a.array))) return false;
  if ((A.uv && A.uv.itemSize !== 2) || (secondSet(l) && A.uv1 && A.uv1.itemSize !== 2)) return false;
  if (m.alphaTest > 0 && m.vertexColors && !solid(A.color)) return false;
  return !m.vertexColors || !A.color || (A.color.itemSize >= 3 && bounded(A.color));
}

function floats(a: Attr | undefined, n: number, count: number): THREE.BufferAttribute {
  if (a && isFloat(a, n)) return a as THREE.BufferAttribute;
  const out = new Float32Array(count * n);
  if (a) {
    const src = a.array, k = !apart(a) ? 0 : !a.normalized ? 1 : src instanceof Uint16Array ? 1 / 65535 : src instanceof Uint8Array ? 1 / 255 : 0;
    if (k) for (let i = 0; i < out.length; i++) out[i] = src[i] * k;
    else for (let i = 0; i < count; i++) for (let c = 0; c < n; c++) out[i * n + c] = a.getComponent(i, c);
  }
  return new THREE.BufferAttribute(out, n);
}

function colours(a: Attr | undefined, count: number): THREE.BufferAttribute {
  if (a && isWide(a)) return a as THREE.BufferAttribute;
  const out = new Uint16Array(count * 4).fill(65535);
  if (a) {
    const src = a.array, s = a.itemSize;
    if (apart(a) && a.normalized && src instanceof Uint8Array) for (let i = 0; i < count; i++) for (let c = 0; c < 3; c++) out[i * 4 + c] = src[i * s + c] * 257;
    else for (let i = 0; i < count; i++) for (let c = 0; c < 3; c++) out[i * 4 + c] = Math.round(a.getComponent(i, c) * 65535);
  }
  return new THREE.BufferAttribute(out, 4, true);
}

const laid = new WeakMap<THREE.BufferGeometry, Map<string, THREE.BufferGeometry>>();

function layout(src: THREE.BufferGeometry, l: Layered, tinted: boolean) {
  const A = src.attributes, count = A.position.count, tint = tinted && !!A.color, day = l.day === 'vertex';
  const dusk = l.from === 'vertex' && !!l.rig.night, key = `${l.from === 'vertex' ? (day ? 'v2' : 'v1') : 'm'}${+tint}${dusk ? (l.night ? 'n' : 'd') : ''}`;
  let by = laid.get(src);
  const hit = by?.get(key);
  if (hit) return hit;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', floats(A.position, 3, count));
  g.setAttribute('normal', floats(A.normal, 3, count));
  g.setAttribute('uv', floats(A.uv, 2, count));
  g.setAttribute('color', colours(tint ? A.color : undefined, count));
  if (secondSet(l)) g.setAttribute('uv1', floats(A.uv1, 2, count));
  else { g.setAttribute('bakelight', A.bakelight); g.setAttribute('skylight', day ? A.skylight : floats(undefined, 3, count)); }
  if (dusk) g.setAttribute('nightlight', l.night ? A.nightlight : floats(undefined, 3, count));
  g.name = src.name; g.setIndex(src.index); g.groups = src.groups; g.userData = src.userData;
  g.drawRange.start = src.drawRange.start; g.drawRange.count = src.drawRange.count;
  if (!src.boundingSphere) src.computeBoundingSphere();
  g.boundingSphere = src.boundingSphere; g.boundingBox = src.boundingBox;
  if (!by) {
    const all = (by = new Map<string, THREE.BufferGeometry>());
    laid.set(src, all);
    src.addEventListener('dispose', () => { for (const c of all.values()) c.dispose(); });
  }
  by.set(key, g);
  return g;
}

export function evenOut(meshes: readonly THREE.Mesh[]) {
  const users = new Map<Even, THREE.Mesh[]>();
  for (const o of meshes) {
    const m = o.material as Even;
    if (!m || Array.isArray(m) || !eligible(m)) continue;
    const u = users.get(m);
    if (u) u.push(o); else users.set(m, [o]);
  }
  white ??= texel(255, 255, 255); flat ??= texel(128, 128, 255); black ??= texel(0, 0, 0);
  let n = 0;
  for (const [m, list] of users) {
    if (!list.every((o) => fits(o, m))) continue;
    const l = m.look.layers!, joins = l.day === 'none' && l.from !== 'around';
    for (const o of list) o.geometry = layout(o.geometry, l, m.vertexColors);
    m.heroTint.set(m.aoMap?.channel === 1 ? 1 : 0, l.day === 'none' ? 0 : 1);
    if (!m.normalMap) m.normalScale.set(0, 0);
    for (const k of MAPS) m[k] ??= k === 'normalMap' ? flat : white;
    m.vertexColors = false;
    if (joins) {
      m.heroGain.y = 0;
      if (l.from === 'map') m.heroSky = black;
    }
    const night = l.rig.night && l.from !== 'around' && !l.night ? { night: { from: l.from, t: l.from === 'map' ? black : null, k: 0, key: '' } } : {};
    m.look = { ...m.look, layers: { ...l, ...night, day: joins ? l.from : l.day, even: true } };
    m.needsUpdate = true;
    n++;
  }
  return n;
}

export function evenColor() { T.diffuseColor.rgb.mulAssign(T.attribute('color', 'vec3')); }

export function evenOcclusion(b: N, l: Layered) {
  if (!secondSet(l)) return false;
  const at = T.mix(T.uv(0), T.uv(1), T.materialReference('heroTint', 'vec2').x);
  let ao = T.replaceDefaultUV(at, T.materialAO);
  if (b.context.ao) ao = ao.mul(b.context.ao);
  T.ambientOcclusion.assign(ao);
  b.context.ambientOcclusion = T.ambientOcclusion;
  return true;
}
