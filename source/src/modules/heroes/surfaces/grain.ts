
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Quality } from '../../../core/types.ts';
import { GRAIN_SPAN, grainMap } from './grain-map.ts';
import { byMaterial, coverOf, edgeOf } from './measure.ts';
import { gainOf, isBrick, isCoursed, jointsOf, measured, measuredJoints } from './relief.ts';

type N = any;
const T: N = TSL;
const { Fn, If, float, vec2, vec3, vec4, mix, max, min, abs, step, select, smoothstep, normalize } = T;

export type Kind = 'stone' | 'paint' | 'finishes';

const LOOK: Record<Kind | 'baked', [tone: number, slope: number]> = { stone: [0.09, 0.08], paint: [0.025, 0.03], finishes: [0.03, 0.035], baked: [0.05, 0.05] };
const FINE = 1.2, BROAD = 3.3;
export const ENOUGH = 400;
const FADE: Partial<Record<Quality, [number, number]>> = { high: [22, 32], ultra: [30, 42] };
const FURTHER = 1.8;

const NEVER = /glass|glaz|window|pane(?!l)|mirror|skylight|spandrel|sign|letter|inscri|decal|plaque|mural|logo|seal|medal|atlas|sheet|interior|lobby|inside|room|foliage|leaf|leaves|hedge|juniper|grass|turf|sedum|ivy|plant|water|(?<!rain)screen|emissive|light|lamp|marble|polish|enamel|gloss|chrome|frost|field|mark|solar|fabric|cloth|awning|canvas/i;
const STONE = /brick|mason|stone|lime|sand|ashlar|rock|rubble|granite|concrete|conc(?:$|_)|cast|precast|stucco|plaster|render|terra|trim|dressed|clad|rainscreen|pave|paving|paver|sett|cobble|gravel|mulch|slate|shingle|tile|roofing|board|membrane|far_surfaces/i;
const PAINT = /paint|coated|parts|finish|sash|soffit|panel|wood|cedar|siding|oak|joinery/i;
const METAL = /metal|steel|iron|alu|bronze|brass|copper|zinc|seam|louver|anodi|galv/i;

export function kindOf(name: string, extras?: Record<string, unknown>): Kind | null {
  const x = extras?.grain;
  if (x === false) return null;
  if (x === 'stone' || x === 'paint') return x;
  const n = name.toLowerCase().replace(/__.*/, '');
  if (n === 'shr_sc_paint_finishes') return 'finishes';
  if (NEVER.test(n) || n.startsWith('lib_')) return null;
  if (/paint/.test(n) && !/brick|board|shingle/.test(n)) return 'paint';
  if (METAL.test(n)) return null;
  if (STONE.test(n)) return 'stone';
  return PAINT.test(n) ? 'paint' : null;
}

const BAKED = 80;
const BODY = /facade|body|shell|surface|opaque|far|bake|ornament|atlas/i;

export function isBaked(name: string, extras?: Record<string, unknown>) {
  if (extras?.grain === false) return false;
  const n = name.toLowerCase().replace(/__.*/, '');
  if (n.startsWith('lib_') || n.startsWith('shr_') || METAL.test(n) || NEVER.test(n.replace(/atlas/g, ''))) return false;
  return BODY.test(n) || kindOf(n, extras) !== null;
}

interface Graph { key: string; color: N; lean: N }

export class Grained extends THREE.MeshStandardMaterial {
  grain = new THREE.Vector4();
  relief = new THREE.Vector4();
  graph: Graph | null = null;
  override customProgramCacheKey() { return `${super.customProgramCacheKey()}|grain${this.graph?.key ?? ''}`; }
  override copy(src: this) { super.copy(src); if (src.grain) { this.grain.copy(src.grain); this.relief.copy(src.relief); this.graph = src.graph; } return this; }
}

class GrainedNodes extends THREE.MeshStandardNodeMaterial {
  graph: Graph | null = null;
  override setupVariants(b?: N) {
    (super.setupVariants as N).call(this, b);
    if (this.graph) T.normalView.assign(normalize(T.normalView.add(T.cameraViewMatrix.mul(vec4(this.graph.lean, 0)).xyz)));
  }
}

let hooked = false;
function hook() {
  if (hooked) return;
  hooked = true;
  const lib = Object.getPrototypeOf(THREE.StandardNodeLibrary.prototype) as { fromMaterial(m: THREE.Material): THREE.NodeMaterial }, convert = lib.fromMaterial;
  lib.fromMaterial = function (m) {
    const g = m instanceof Grained ? m.graph : null;
    if (!g) return convert.call(this, m);
    const n = new GrainedNodes();
    for (const k in m) (n as N)[k] = (m as N)[k];
    n.colorNode = g.color;
    return n;
  };
}
const graphs = new Map<string, Graph>();

function graphOf(fade: [number, number], mapped: boolean, finishes: boolean, raised: boolean, baked = false, joints = false): Graph {
  const key = `${fade[1]}|${mapped}|${finishes}|${raised}${baked ? '|baked' : ''}${joints ? '|joints' : ''}`;
  let g = graphs.get(key);
  if (g) return g;
  const map = T.texture(grainMap());
  const lean = T.property('vec3');
  const color = Fn(() => {
    const base = vec3(T.materialColor).toVar();
    lean.assign(vec3(0));
    const P = T.materialReference('grain', 'vec4');
    const w = T.positionWorld, dist = T.length(T.positionView).toVar();
    const dx = w.dFdx().toVar(), dy = w.dFdy().toVar();
    const foot = max(min(T.length(dx), T.length(dy)), 1e-5).toVar();
    let shown: N, swatch: N = null;
    if (baked) {
      const at = T.uv(), ux = at.dFdx(), uy = at.dFdy();
      const texels = T.sqrt(abs(ux.x.mul(uy.y).sub(ux.y.mul(uy.x))).div(max(T.length(dx.cross(dy)), 1e-12))).mul(P.x).toVar();
      swatch = mix(float(0.5), float(1), smoothstep(1, 3, texels)).toVar();
      shown = smoothstep(BAKED, BAKED * 1.5, texels).oneMinus().mul(smoothstep(fade[0], fade[1], dist).oneMinus()).toVar();
    } else shown = smoothstep(0.5, 1.5, float(1).div(max(foot.mul(P.x), 1e-4))).mul(smoothstep(fade[0], fade[1], dist).oneMinus()).toVar();
    let p: N, gx: N, gy: N, U: N, V: N;
    if (mapped) {
      const uv = T.uv(), n = T.normalWorldGeometry;
      p = uv.mul(P.w).toVar(); gx = uv.dFdx().mul(P.w).toVar(); gy = uv.dFdy().mul(P.w).toVar();
      const r1 = dy.cross(n), r2 = n.cross(dx), side = T.sign(dx.dot(r1));
      const t = r1.mul(gx.x).add(r2.mul(gy.x)).mul(side).toVar(), s = r1.mul(gx.y).add(r2.mul(gy.y)).mul(side).toVar();
      const k = T.inverseSqrt(max(max(t.dot(t), s.dot(s)), 1e-30)).toVar();
      U = t.mul(k); V = s.mul(k);
    } else {
      const n = abs(baked ? dx.cross(dy) : T.normalWorldGeometry), top = n.y.greaterThan(max(n.x, n.z)), across = n.x.greaterThan(n.z);
      U = select(across.and(top.not()), vec3(0, 0, 1), vec3(1, 0, 0)).toVar();
      V = select(top, vec3(0, 0, 1), vec3(0, 1, 0)).toVar();
      const on = (v: N) => vec2(v.dot(U), v.dot(V)).mul(P.w).toVar();
      p = on(w); gx = on(dx); gy = on(dy);
    }
    If(shown.greaterThan(0.01), () => {
      const spin = (v: N) => vec2(v.x.mul(0.8).sub(v.y.mul(0.6)), v.x.mul(0.6).add(v.y.mul(0.8))).mul(1 / BROAD);
      const a = map.sample(p).grad(gx, gy).sub(0.5).mul(2 * GRAIN_SPAN).toVar();
      const b = map.sample(spin(p)).grad(spin(gx), spin(gy)).sub(0.5).mul(2 * GRAIN_SPAN).toVar();
      let k: N = swatch ? shown.mul(swatch) : shown;
      if (finishes) { const uv = T.uv(); k = shown.mul(step(uv.y, 0.5)).mul(mix(float(1), float(1.8), step(0.75, uv.x))); }
      base.mulAssign(max(a.z.mul(0.9).add(b.w.mul(0.5)).mul(P.y).mul(k).add(1), 0.5));
      const s = a.xy.add(b.xy.mul(0.4)).mul(P.z).mul(k);
      lean.assign(U.mul(s.x).add(V.mul(s.y)));
    });
    if (raised) {
      const Q = T.materialReference('relief', 'vec4'), own = T.materialReference('map', 'texture'), at = T.uv();
      const ux = at.dFdx().toVar(), uy = at.dFdy().toVar();
      const near = smoothstep(fade[0] * FURTHER, fade[1] * FURTHER, dist).oneMinus().toVar();
      If(near.greaterThan(0.01), () => {
        const d = max(Q.y, foot.mul(Q.z).mul(0.5)).toVar();
        const high = (o: N) => { const c = own.sample(at.add(o)).grad(ux, uy).rgb.toVar(); return joints ? T.sqrt(max(c.dot(vec3(0.2126, 0.7152, 0.0722)), 0)) : c.x.sub(c.z).div(c.x.add(c.y).add(c.z).add(0.02)); };
        const a = high(vec2(0, d)).toVar(), b = high(vec2(d.mul(0.866), d.mul(-0.5))).toVar(), c = high(vec2(d.mul(-0.866), d.mul(-0.5))).toVar();
        const rise = vec2(b.sub(c).mul(1.155), a.mul(2).sub(b).sub(c).mul(0.667));
        const s = T.clamp(rise.mul(Q.x).negate(), vec2(-0.5), vec2(0.5)).mul(near).toVar();
        lean.addAssign(U.mul(s.x).add(V.mul(s.y)));
      });
    }
    return vec4(base, 1);
  })();
  graphs.set(key, (g = { key, color, lean }));
  return g;
}

function eligible(m: THREE.MeshStandardMaterial) {
  if (!m.isMeshStandardMaterial || m instanceof Grained || (m as unknown as THREE.NodeMaterial).isNodeMaterial || (m as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial) return false;
  if (m.transparent || m.opacity < 1 || m.alphaTest > 0 || m.alphaHash || m.alphaMap || m.emissiveMap || m.bumpMap || m.displacementMap || m.lightMap) return false;
  if (m.emissive.r + m.emissive.g + m.emissive.b > 0 || m.userData?.weather === false) return false;
  if (m.normalMap && m.normalMapType !== THREE.TangentSpaceNormalMap) return false;
  return m.map ? m.map.channel === 0 : m.roughness >= 0.4 && m.metalness < 0.3;
}

export function reliefsOf(mats: Iterable<THREE.Material>, read: (t: THREE.Texture) => number = gainOf, joints: (t: THREE.Texture) => number = jointsOf) {
  const out = new Map<THREE.Material, number>();
  for (const m of mats as Iterable<THREE.MeshStandardMaterial>) {
    const t = m.map;
    if (!t || m.normalMap || !eligible(m) || kindOf(m.name ?? '', m.userData) !== 'stone') continue;
    const brick = isBrick(m.name ?? '', m.userData);
    if (!brick && !isCoursed(m.name ?? '', m.userData)) continue;
    if (t.rotation || t.offset.x || t.offset.y || t.repeat.x !== 1 || t.repeat.y !== 1) continue;
    const g = (brick ? read : joints)(t);
    if (g > 0) out.set(m, g);
  }
  return out;
}

export async function readReliefs(mats: Iterable<THREE.Material>, owed?: THREE.Material[]) {
  const out = new Map<THREE.Material, number>(), due: [THREE.MeshStandardMaterial, boolean][] = [];
  for (const m of mats as Iterable<THREE.MeshStandardMaterial>) {
    const ask = (b: boolean) => () => { due.push([m, b]); return 0; };
    reliefsOf([m], ask(true), ask(false));
  }
  const gains = await Promise.all(due.map(([m, b]) => (b ? measured : measuredJoints)(m.map!)));
  due.forEach(([m, b], i) => { const g = gains[i]; if (g !== undefined && g > 0) out.set(m, g); if (b && g !== 0) owed?.push(m); });
  return out;
}

export function takesRelief(root: THREE.Object3D, m: THREE.Material) {
  const t = (m as THREE.MeshStandardMaterial).map, meshes = (root.children as THREE.Mesh[]).filter((o) => o.isMesh && o.material === m);
  if (!t || !meshes.length) return false;
  const c = coverOf(meshes, t);
  return c.tiles && c.repeats > 1e-3;
}

export function grain(root: THREE.Object3D, mats: Set<THREE.Material>, own: THREE.Material[], quality: Quality, reliefs?: ReadonlyMap<THREE.Material, number>, far = false) {
  const fade = FADE[quality];
  if (!fade) return;
  for (const [src, meshes] of byMaterial(root, mats)) {
    if (!eligible(src)) continue;
    const kind = kindOf(src.name ?? '', src.userData);
    const shell = far && !!src.map && !src.normalMap && !src.roughnessMap && src.roughness >= 0.5 && src.metalness < 0.1 && kind !== 'finishes' && isBaked(src.name ?? '', src.userData);
    if (!kind && !shell) continue;
    let density = 0, repeats = 1, relief = 0, baked = false;
    if (src.map) {
      const c = coverOf(meshes, src.map);
      const edge = edgeOf(src.map);
      const pictured = !kind || (!c.tiles && kind !== 'finishes' && !src.userData?.grain);
      if (pictured) {
        if (!shell || c.area < 200 || c.repeats * edge >= BAKED) continue;
        baked = true; density = edge;
      } else {
        density = c.repeats * edge;
        relief = (c.tiles && reliefs?.get(src)) || 0;
        if ((density >= ENOUGH && !relief) || !(c.repeats > 1e-3)) continue;
        repeats = c.repeats;
      }
    }
    const [tone, slope] = LOOK[baked ? 'baked' : kind!], g = graphOf(fade, !!src.map && !baked, kind === 'finishes', relief > 0, baked, relief > 0 && !isBrick(src.name ?? '', src.userData));
    const m = new Grained();
    (m as THREE.Material).copy(src);
    const wide = baked ? 1.3 : density > 0 ? THREE.MathUtils.clamp(Math.sqrt(160 / density), 0.8, 1.6) : 1;
    const some = baked || density < ENOUGH ? 1 : 0;
    m.grain.set(density, tone * some, (src.normalMap || relief ? slope * 0.6 : slope) * some, 1 / (FINE * wide * repeats));
    if (relief) m.relief.set(relief, Math.max(1 / edgeOf(src.map!), 0.008 * repeats) / 2, repeats, 0);
    hook();
    m.graph = g;
    mats.delete(src); mats.add(m); own.push(m);
    for (const o of meshes) o.material = m;
  }
}
