import * as THREE from 'three/webgpu';
import type { Building } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import type {} from '../../materials/api.ts';
import type { Face } from './walkin-dh-steps-plan.ts';
import { piece, readable, type Attr, type Corner } from './walkin-leaf-cut.ts';
import { toWorld, type Depths, type Frame, type Soup } from './walkin-sill-probe.ts';

export type Stuff = 'stone' | 'concrete' | 'wood' | 'tile';

const WOOD = /wood|oak|maple|walnut|birch|cherry|parq|plank|timber|teak|mahogany|laminat|deck|boards|ash_|pine/i;
const STONE = /stone|marble|marb|granite|terr|slate|travert|limestone|lime|flag|quartz|sandst|bluestone/i;
const CONC = /conc|cement|screed|epoxy|pave|paving|slab|resin/i;
const TILE = /tile|ceramic|porcelain|mosaic|quarry|brick|check|terracotta/i;
const SOFT = /carpet|carp|rug|(^|[_\s])(door|ent)?mat($|[_\s\d])|doormat|entmat|fabric|cloth|linen|velvet|leather|grass|turf|rubber|vinyl|lino|vct/i;
const ODD = /emissive|sign|poster|(^|[_\s])art([_\s.]|$)|print|(^|[_\s])pics?([_\s.]|$)|letter|decal|screen|menu|neon|logo|mirror|notice|plant|leaf|foliage|(^|[_\s])lights?([_\s.]|$)|lamp|glow|glass|exit|mural|gfx|atlas|props|(^|[_\s])kit([_\s.]|$)|misc|furn|detail|clutter|metal|steel|alu|chrome|inox|brass|gold|ceil/i;

const BUSY = /check|mosaic|pattern|inlay|border|medallion|encaustic/i;

type Mat = THREE.MeshStandardMaterial & { look?: { vertex?: boolean; layers?: { from: string; day: string; glass?: boolean } } };

const said = (m: THREE.Material) => {
  const s = m.userData?.surface, tex = ((m as Mat).map?.name ?? '').split('/').pop() ?? '';
  return `${typeof s === 'string' ? s : ''} ${m.name} ${tex}`;
};

export function stuffOf(m: THREE.Material): Stuff | null {
  const s = typeof m.userData?.surface === 'string' ? (m.userData.surface as string) : '';
  const n = `${m.name} ${((m as Mat).map?.name ?? '').split('/').pop() ?? ''}`;
  if (/carpet|fabric|rubber|vinyl|metal|glass|atlas|foliage|leather/i.test(s)) return null;
  if (/wood/i.test(s)) return 'wood';
  if (/stone|marble|granite|terrazzo/i.test(s)) return 'stone';
  if (/concrete/i.test(s)) return 'concrete';
  if (/tile|ceramic|brick/i.test(s)) return 'tile';
  if (SOFT.test(n) || ODD.test(n)) return null;
  return WOOD.test(n) ? 'wood' : STONE.test(n) ? 'stone' : CONC.test(n) ? 'concrete' : TILE.test(n) ? 'tile' : null;
}

export function lends(m: THREE.Mesh): boolean {
  const mat = m.material as Mat, g = m.geometry;
  if ((m as THREE.InstancedMesh).isInstancedMesh) return false;
  if (!mat?.isMeshStandardMaterial || mat.transparent || mat.alphaTest > 0 || m.userData.glazing || m.userData.walkinSill || m.userData.walkinSteps || mat.look?.layers?.glass) return false;
  if (mat.emissive && mat.emissive.r + mat.emissive.g + mat.emissive.b > 0.05 && mat.emissiveIntensity > 0) return false;
  if (mat.metalness > 0.5) return false;
  return readable(g) && !!g.attributes.normal && g.attributes.position.array instanceof Float32Array && g.groups.length <= 1;
}

const tiled = (m: THREE.Mesh) => {
  const mat = m.material as Mat, map = mat.map ?? mat.normalMap, U = m.geometry.attributes.uv as Attr | undefined;
  return !map || (!!U && U.array instanceof Float32Array && map.wrapS === THREE.RepeatWrapping && map.wrapT === THREE.RepeatWrapping && !map.channel);
};

export function donor(S: Soup, D: Depths): number {
  const by = new Map<number, number>(), each = new Map<number, number>(), fit = new Map<number, number>();
  for (const t of D.tri) {
    if (t < 0) continue;
    const i = S.src[t];
    let w = fit.get(i);
    if (w === undefined) {
      const m = S.srcs[i].mesh, mat = m.material as Mat, n = said(mat);
      const k = stuffOf(mat);
      w = !lends(m) || !tiled(m) ? 0 : k ? (BUSY.test(n) ? 1.5 : k === 'tile' ? 3 : 4) : SOFT.test(n) || ODD.test(n) ? 0 : /floor|flr/i.test(n) ? 2 : 0;
      fit.set(i, w);
    }
    if (!w) continue;
    by.set(i, (by.get(i) ?? 0) + w); each.set(t, (each.get(t) ?? 0) + w);
  }
  let src = -1, bw = 0, best = -1;
  for (const [s, w] of by) if (w > bw) { bw = w; src = s; }
  bw = 0;
  for (const [t, w] of each) if (S.src[t] === src && w > bw) { bw = w; best = t; }
  return best;
}

export function mark<T extends THREE.Object3D>(o: T, name: string, shared: boolean): T {
  o.name = `walkin-steps:${name}`;
  o.userData = { walkinSteps: true, walkinSill: true, walkinRest: true, noOcclude: true, ...(shared && { walkinShared: true }) };
  return o;
}

interface Laid { P: THREE.Vector3; n: THREE.Vector3; k: number; X: THREE.Vector3; Y: THREE.Vector3; q: number[] }

function corners(f: Frame, list: readonly Face[], flip = false): Laid[] {
  const out: Laid[] = [];
  for (const F of list) {
    let P = F.p.map(([s, y, a]) => { const w = toWorld(f, s, y, a); return new THREE.Vector3(w.x, w.y, w.z); }), K = F.k, Q = F.p;
    const want = new THREE.Vector3(f.nx * F.n[2] - f.nz * F.n[0], F.n[1], f.nz * F.n[2] + f.nx * F.n[0]);
    const n = new THREE.Vector3().subVectors(P[2], P[0]).cross(new THREE.Vector3().subVectors(P[3], P[1])).normalize();
    if (n.lengthSq() < 0.5) continue;
    if (n.dot(want) < 0) { P = P.reverse(); K = [...K].reverse(); Q = [...Q].reverse(); n.negate(); }
    const across = new THREE.Vector3(-f.nz, 0, f.nx);
    const X = Math.abs(across.dot(n)) > 0.7 ? new THREE.Vector3(f.nx, 0, f.nz) : across;
    const Y = new THREE.Vector3().crossVectors(n, X).normalize();
    for (const c of flip ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]) out.push({ P: P[c], n, k: K[c], X, Y, q: Q[c] });
  }
  return out;
}

export function wear(S: Soup, t: number, f: Frame, list: readonly Face[], shared: boolean): { mesh: THREE.Mesh; src: THREE.Mesh } | null {
  if (t < 0 || !list.length) return null;
  const { mesh: src, M } = S.srcs[S.src[t]], g = src.geometry, at = S.at[t], ix = g.index?.array, mat = src.material as Mat;
  const ids = [0, 1, 2].map((k) => (ix ? ix[at + k] : at + k));
  if (ids.some((i) => i >= g.attributes.position.count)) return null;
  const D = [0, 3, 6].map((k) => { const w = toWorld(f, S.t[t * 9 + k], S.t[t * 9 + k + 1], S.t[t * 9 + k + 2]); return new THREE.Vector3(w.x, w.y, w.z); });
  const e1 = D[1].clone().sub(D[0]), e2 = D[2].clone().sub(D[0]);
  const U = g.attributes.uv as Attr | undefined;
  const X0 = new THREE.Vector3(-f.nz, 0, f.nx), Y0 = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), X0);
  let lay: ((x: number, y: number) => [number, number]) | null = null;
  if (U && (mat.map || mat.normalMap)) {
    const p = e1.dot(X0), q = e1.dot(Y0), r = e2.dot(X0), s = e2.dot(Y0), det = p * s - r * q;
    if (Math.abs(det) > 1e-6) {
      const u0 = U.getX(ids[0]), v0 = U.getY(ids[0]), du1 = U.getX(ids[1]) - u0, dv1 = U.getY(ids[1]) - v0, du2 = U.getX(ids[2]) - u0, dv2 = U.getY(ids[2]) - v0;
      lay = (x, y) => { const a = (s * x - r * y) / det, b = (p * y - q * x) / det; return [u0 + a * du1 + b * du2, v0 + a * dv1 + b * dv2]; };
    }
  }
  const inv = M.clone().invert(), N = new THREE.Matrix3().getNormalMatrix(inv), C = corners(f, list, M.determinant() < 0);
  const cut: Corner[] = C.map(() => ({ t: at / 3, w: [1 / 3, 1 / 3, 1 / 3] }));
  const geo = piece(g, [], cut), A = geo.attributes.position as Attr, B = geo.attributes.normal as Attr, V = geo.attributes.uv as Attr | undefined;
  const col = geo.attributes.color as Attr | undefined, shade = col && mat.vertexColors ? col : (geo.attributes.bakelight as Attr | undefined);
  const o = new THREE.Vector3(f.x, f.y, f.z), v = new THREE.Vector3();
  C.forEach((c, i) => {
    v.copy(c.P).applyMatrix4(inv); A.setXYZ(i, v.x, v.y, v.z);
    v.copy(c.n).applyMatrix3(N).normalize(); B.setXYZ(i, v.x, v.y, v.z);
    if (lay && V) { v.subVectors(c.P, o); const [a, b] = lay(v.dot(c.X), v.dot(c.Y)); V.setXY(i, a, b); }
    if (shade) for (let j = 0; j < 3; j++) shade.setComponent(i, j, Math.min(shade.normalized ? 1 : 9, shade.getComponent(i, j) * c.k));
  });
  geo.computeBoundingBox(); geo.computeBoundingSphere();
  const m = mark(new THREE.Mesh(geo, src.material), 'flight', shared);
  m.castShadow = false; m.receiveShadow = src.receiveShadow; m.renderOrder = src.renderOrder; m.layers.mask = src.layers.mask;
  m.raycast = () => {};
  m.matrixAutoUpdate = false;
  if (src.matrixAutoUpdate) src.updateMatrix();
  m.matrix.copy(src.matrix);
  return { mesh: m, src };
}

const KEY: Record<Stuff, string> = { stone: 'limestone', concrete: 'concrete', wood: 'wood', tile: 'granite' };
const TONE: Record<Stuff, number> = { stone: 0xb9b2a3, concrete: 0x9a978f, wood: 0x7a5a3c, tile: 0x8d8a86 };
const plain = new Map<Stuff, THREE.Material>();

export function outdoorStuff(b: Pick<Building, 'facade' | 'kind' | 'style' | 'yearBuilt'> | undefined, inner: Stuff | null): Stuff {
  const F = b?.facade, m = `${F?.material ?? ''} ${F?.trimMaterial ?? ''}`, kind = b?.kind ?? '';
  if (kind === 'house' && (/siding|wood|clapboard/i.test(m) || inner === 'wood')) return 'wood';
  if (/stone|lime|granite|marble|sandst|ashlar/i.test(m)) return 'stone';
  if (/brick|masonry/i.test(m) && (/academic|library|religious|museum/i.test(kind) || /georgian|classic|gothic|beaux|revival|romanesque/i.test(b?.style ?? '') || (b?.yearBuilt ?? 2000) < 1945)) return 'stone';
  return 'concrete';
}

export function stuffMat(ctx: Ctx, stuff: Stuff, indoors: boolean): THREE.Material {
  const lib = ctx.services?.materials;
  try {
    if (lib?.get) return lib.get(indoors && stuff === 'wood' ? 'floor_wood' : indoors && stuff === 'tile' ? 'floor_terrazzo' : KEY[stuff], { vertexColors: true, ...(indoors && { weather: false }) });
  } catch {   }
  let m = plain.get(stuff);
  if (!m) plain.set(stuff, (m = new THREE.MeshStandardNodeMaterial({ color: TONE[stuff], vertexColors: true, roughness: 0.8, name: `walkin-steps-${stuff}` })));
  return m;
}

export function cast(f: Frame, list: readonly Face[], mat: THREE.Material, shared: boolean, name = 'flight'): THREE.Mesh {
  const C = corners(f, list), pos = new Float32Array(C.length * 3), nor = new Float32Array(C.length * 3), uv = new Float32Array(C.length * 2), col = new Float32Array(C.length * 3);
  const o = new THREE.Vector3(f.x, f.y, f.z), v = new THREE.Vector3();
  C.forEach((c, i) => {
    v.subVectors(c.P, o);
    pos.set([v.x, v.y, v.z], i * 3); nor.set([c.n.x, c.n.y, c.n.z], i * 3);
    uv[i * 2] = v.dot(c.X); uv[i * 2 + 1] = v.dot(c.Y);
    col.fill(Math.min(1, c.k), i * 3, i * 3 + 3);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeBoundingBox(); g.computeBoundingSphere();
  const m = mark(new THREE.Mesh(g, mat), name, shared);
  m.position.copy(o); m.receiveShadow = true; m.castShadow = false; m.raycast = () => {};
  m.updateMatrix(); m.updateMatrixWorld(true);
  return m;
}
