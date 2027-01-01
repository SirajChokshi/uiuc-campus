import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { reaches } from '../../core/inset-mesh.ts';
import type { InsetCut } from '../../core/insets.ts';
import type { Quality } from '../../core/types.ts';
import { noteAuthored } from './authored.ts';
import { surfacesOf } from './surfaces/index.ts';
import type { MaterialsService } from '../materials/api.ts';
import type { HeroLamp, HeroSpec } from './api.ts';
import { nightGlow } from './day-glow.ts';
import { cutPrepared, strayCopies } from './inset.ts';
import { Occlusion } from './occlusion.ts';
import { Outdoors, isOutdoors } from './outdoors.ts';
import { bakeMerged, type Part } from './bake.ts';
import { Borrowed } from './library.ts';
import { plainBackdrops } from './int-landmarks/backdrops.ts';
import type { FixAt, HeroFix } from './fix.ts';
import { farShell } from './farshells/index.ts';
import { grow } from './foliage.ts';
import { plantHedges } from './popin/parts.ts';
import { dressGlass, glaze, glazingFor, shareWindows, soupOf, type Glazing } from './glass-look.ts';
import { fillPools } from './rendering/pool-water.ts';
import { canFilter, filterStrokes, isMarkings, layMarkings } from './markings.ts';
import { anchorsOf, isCollider, isNoShadow, isShadowNode, shapeOf, type Soup } from './shape.ts';
import { evenLayout, schedule, setSchedule } from './seamless/shared.ts';
import { shareLibrary } from './seamless/variants-library.ts';
import { shareFamily, shareMaps } from './seamless/variants-maps.ts';
import { singleMB, type Textures } from './textures.ts';
import { unfight } from './rendering/unfight.ts';
import { sightOf } from './slim/texpath-mips.ts';
import { litKind, occupancy, paneData } from './windows.ts';

type N = any;
const T: N = TSL;
const WARM = '#ffc98a';
type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;

export class Night {
  readonly night: N = T.uniform(0);
  readonly busy: N = T.uniform(1);
  private glows = new Map<string, N>();
  set(night: number, hour: number) { this.night.value = night; this.busy.value = occupancy(hour); }
  glow(key: string, make: () => N): N {
    let g = this.glows.get(key);
    if (!g) this.glows.set(key, (g = key === 'night' ? shareFamily(make(), { key, slots: ['emissiveNode'] }) : make()));
    return g;
  }
}

export interface Prepared {
  object: THREE.Group;
  tris: number; calls: number;
  mb: number;
  images: Map<object, number>;
  casters: THREE.Mesh[];
  shadow: Soup | null;
  lamps: HeroLamp[];
  box: THREE.Box3;
  outdoors?: Outdoors;
  dispose(): void;
}

export function texturesOf(m: THREE.Material) {
  const out: THREE.Texture[] = [];
  for (const v of Object.values(m)) if ((v as THREE.Texture | null)?.isTexture) out.push(v as THREE.Texture);
  return out;
}
function imageMB(t: THREE.Texture) {
  const own = singleMB(t);
  if (own !== undefined) return own;
  const c = t as THREE.CompressedTexture;
  if (c.isCompressedTexture && c.mipmaps?.length) return (c.mipmaps as unknown as { data: ArrayBufferView }[]).reduce((a, m) => a + m.data.byteLength, 0) / 1048576;
  const im = t.image as { width?: number; height?: number } | null;
  return ((im?.width ?? 0) * (im?.height ?? 0) * 4 * (t.generateMipmaps ? 4 / 3 : 1)) / 1048576;
}
function geoMB(g: THREE.BufferGeometry) {
  let n = g.index?.array.byteLength ?? 0;
  for (const a of Object.values(g.attributes) as Attr[]) n += a.count * a.itemSize * 4;
  return n / 1048576;
}
const trisOf = (g: THREE.BufferGeometry) => Math.floor(((g.index ?? g.attributes.position)?.count ?? 0) / 3);

function asNodes(m: THREE.MeshStandardMaterial): THREE.MeshStandardNodeMaterial {
  if ((m as unknown as THREE.NodeMaterial).isNodeMaterial) return m as unknown as THREE.MeshStandardNodeMaterial;
  const out = (m as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial ? new THREE.MeshPhysicalNodeMaterial() : new THREE.MeshStandardNodeMaterial();
  for (const k in m) (out as N)[k] = (m as N)[k];
  return out;
}

export const libKey = (m: { name: string; userData: Record<string, unknown> }) =>
  typeof m.userData.lib === 'string' ? m.userData.lib : m.name.startsWith('lib_') ? m.name.slice(4).split('__')[0].replace(/\.\d+$/, '') : '';

function windowGlow(night: Night, strips: boolean, all = false): N {
  return night.glow(`window:${strips ? 'strips' : 'panes'}${all ? ':all' : ''}`, () => {
    const { share, seed } = schedule();
    return makeWindowGlow(T.materialEmissive, all ? T.float(1) : share, night, strips, seed);
  });
}

function makeWindowGlow(base: N, share: N, night: Night, strips: boolean, seed: N) {
  const w = T.attribute('pane', 'vec4');
  let rank = w.z, up = w.w;
  if (strips) {
    const c = T.floor(w.xy), n = c.x.mul(12.9898).add(c.y.mul(78.233)).add(seed);
    const h = T.fract(T.sin(n).mul(43758.5453)), strip = w.z.lessThan(0), f = T.fract(w.xy);
    const frame = T.step(0.06, f.x).mul(T.step(0.1, f.y));
    rank = strip.select(h.add(frame.oneMinus().mul(2)), w.z);
    up = strip.select(f.y, w.w);
  }
  const on = T.step(rank.add(0.0001), share.mul(night.busy));
  const v = T.fract(rank.mul(91.7).add(0.37)), t = T.fract(rank.mul(37.3).add(0.11));
  const at = v.mul(0.45).add(0.2), dusk = T.smoothstep(at, at.add(0.08), night.night);
  const tint = T.mix(T.vec3(1.0, 0.86, 0.68), T.vec3(0.84, 0.93, 1.08), T.smoothstep(0.65, 0.95, t));
  const bright = T.mix(0.55, 1.2, v).mul(T.mix(0.8, 1.1, up));
  return base.mul(tint).mul(bright).mul(on).mul(dusk);
}

export interface Look { id?: string; level?: number; revision?: unknown; spec: HeroSpec; night: Night; share: number; seed: number; quality: Quality; sharp: number; wait?: boolean; lib?: MaterialsService; textures?: Textures; far?: boolean;   beyond?: number;   pace?: () => Promise<void>;   source?: (m: THREE.Material) => number | undefined; building?: string;   cuts?: readonly InsetCut[]; fix?: HeroFix & { at: FixAt }; say: (s: string) => void }
interface Used { m: THREE.Material; lib: boolean; win: boolean; glass?: Glazing; paint?: boolean }

const glowless = (m: { emissive?: THREE.Color }) => !m.emissive || m.emissive.r + m.emissive.g + m.emissive.b <= 0;
const color = (c: string | undefined) => { const o = new THREE.Color(WARM); if (c) o.setStyle(c); return o; };

export async function prepare(src: THREE.Object3D, L: Look): Promise<Prepared> {
  const p = await build(src, L);
  const shell = farShell(L);
  return shell ? shell(p) : p;
}

async function build(src: THREE.Object3D, L: Look): Promise<Prepared> {
  if (L.fix?.model) try { await L.fix.model(src, L.fix.at); } catch (e) { L.say(`fix failed on LOD ${L.fix.at.level}: ${(e as Error)?.message ?? e}`); }
  src.updateMatrixWorld(true);
  const lamps: HeroLamp[] = anchorsOf(src).filter((a) => a.name.startsWith('anchor_light')).map((a) => ({ at: a.at, color: a.extras.color as string | undefined, intensity: a.extras.intensity as number | undefined, range: a.extras.range as number | undefined }));
  const under = (o: THREE.Object3D | null, f: (n: string) => boolean) => { for (; o && o !== src; o = o.parent) if (f(o.name)) return true; return false; };
  const meshes: THREE.Mesh[] = [];
  src.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && m.geometry?.attributes.position?.count && !Array.isArray(m.material)) meshes.push(m); });
  const proxied = new Set(meshes.filter((m) => under(m, isShadowNode)));
  const shadow = proxied.size ? shapeOf(src, (m) => proxied.has(m)) : null;
  const shown = meshes.filter((m) => !proxied.has(m) && !under(m, isCollider));
  if (!shown.length) throw new Error('model has no visible meshes');

  plainBackdrops(shown, L.id, L.level, L.revision);
  const win = L.spec.windows === false ? null : L.spec.windows ?? {};
  const own: THREE.Material[] = [], borrowed = new Set<THREE.Material>();
  const mat = (m: THREE.Mesh) => m.material as THREE.MeshPhysicalMaterial;
  const keys = [...new Set(shown.map((m) => libKey(mat(m))).filter(Boolean))];
  const occlusion = new Occlusion();
  const scope = keys.length && L.lib ? await Borrowed.open(L.lib, keys, L.sharp, L.building, L.wait) : null;
  const family = (m: THREE.MeshStandardMaterial) => { if (libKey(m) && m.name) return `lib:${m.name}`; const i = L.source?.(m); return i === undefined ? m.uuid : `${i}|${m.normalScale?.y < 0}|${m.flatShading}`; };
  const twin = new Map<string, THREE.MeshPhysicalMaterial>();
  for (const m of shown) { const s = mat(m), f = family(s); if (!twin.has(f) || (s.vertexColors && m.geometry.attributes.color)) twin.set(f, s); }

  const aniso = L.quality === 'low' ? 2 : L.quality === 'medium' ? 4 : 8;
  const images = new Map<object, number>(), used = new Map<string, Used>(), authored: Record<string, Record<string, number>> = {};
  const glow = (n: THREE.MeshStandardNodeMaterial, kind: 'night' | 'window', r: Used, name: string) => {
    const given = !glowless(n), strength = given ? n.emissiveIntensity : 1;
    if (!given) { n.emissive = color(win?.color); n.emissiveIntensity = 1.2; }
    if (kind === 'night') { n.emissiveNode = nightGlow(L.night, name); return; }
    n.emissiveIntensity = Math.sqrt(Math.min(Math.max(strength, 0.25), 4)) * (win?.intensity ?? 1.2) * (n.emissiveMap ? 1.35 : 1);
    r.win = true;
  };
  const use = (s: THREE.MeshPhysicalMaterial): Used => {
    const fam = family(s), hit = used.get(fam);
    if (hit) return hit;
    const kind = s.emissive ? litKind(s.name, !!win?.auto) : null, lit = kind === 'night' || (kind === 'window' && win) ? kind : null;
    const r: Used = { m: s, lib: false, win: false };
    used.set(fam, r);
    const key = libKey(s), glass = key ? null : glazingFor(s, kind, L, !!win, () => soupOf(shown.filter((m) => family(mat(m)) === fam)));
    if (glass?.over) r.glass = glass;
    else if (glass) { const n = asNodes(s); if ((n as unknown) !== s) own.push(n); glaze(n, glass); r.m = n; r.glass = glass; return r; }
    const got = key ? occlusion.lend(scope?.at(key), s) : undefined;
    if (got && got.look.resolve(got.key)) {
      const opts = {
        ...(s.color && s.color.getHex() !== 0xffffff && { color: s.color.getHex() }),
        ...(s.vertexColors && { vertexColors: true }),
        ...(s.transparent && { opacity: s.opacity }),
      };
      r.lib = true;
      if (s.side === THREE.FrontSide && !kind) { r.m = got.look.get(got.key, opts); return r; }
      const m = got.look.clone(got.key, opts);
      m.side = s.side; m.emissive.copy(s.emissive); m.emissiveIntensity = kind === 'window' && !win ? 0 : s.emissiveIntensity;
      own.push(m); borrowed.add(m); r.m = m;
      if (lit) glow(m, lit, r, s.name);
      return r;
    }
    if (key) L.say(`library material ${key} not found`);
    noteAuthored(authored, s);
    if (s.transmission > 0) { s.transmission = 0; s.transmissionMap = null; s.transparent = true; s.opacity = Math.min(s.opacity, 0.35); }
    if (s.transparent) s.depthWrite = false;
    if (lit) { const n = asNodes(s); if ((n as unknown) !== s) own.push(n); r.m = n; glow(n, lit, r, s.name); }
    else if (kind === 'window') s.emissiveIntensity = 0;
    if (isMarkings(s.name, s.userData)) { r.paint = true; layMarkings(r.m); }
    return r;
  };

  const object = new THREE.Group();
  object.matrixAutoUpdate = false; object.userData.authored = authored;
  const casters: THREE.Mesh[] = [], made = new Set<THREE.BufferGeometry>(), kept = new Set<THREE.BufferGeometry>(), loose: THREE.InstancedMesh[] = [];
  let tris = 0, calls = 0;
  const cell = win?.cell ?? [3, 4], striped = new Set<THREE.Material>(), scheduled = new Set<THREE.Material>();
  const light = (g: THREE.BufferGeometry, m: THREE.MeshStandardNodeMaterial) => {
    const p = paneData(g.attributes.position.array, g.index!.array, cell, L.seed);
    g.setAttribute('pane', new THREE.BufferAttribute(p.data, 4));
    if (p.strips) striped.add(m);
    setSchedule(m, L.share, L.seed);
    m.emissiveNode = windowGlow(L.night, striped.has(m));
  };
  const add = (mesh: THREE.Mesh, cast: boolean, n = 1) => {
    mesh.matrixAutoUpdate = false; mesh.updateMatrix();
    mesh.receiveShadow = true; mesh.castShadow = false;
    if (cast && !(mesh.material as THREE.Material).transparent) casters.push(mesh);
    tris += trisOf(mesh.geometry) * n; calls++;
    if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
    object.add(mesh);
  };
  const layout = (r: Used, g: THREE.BufferGeometry): [string, number][] => {
    const l: [string, number][] = [['position', 3]], m = r.m;
    if (g.attributes.normal) l.push(['normal', 3]);
    if (r.lib) l.push(['uv', 2], ...occlusion.layout(m));
    else { const ch = new Set(texturesOf(m).map((t) => t.channel)); for (const c of [0, 1, 2, 3]) if (ch.has(c)) l.push([c ? `uv${c}` : 'uv', 2]); }
    if (m.vertexColors) l.push(['color', (m.transparent || m.alphaTest > 0) && (g.attributes.color?.itemSize ?? 4) === 4 ? 4 : 3]);
    return l;
  };

  const groups = new Map<string, { r: Used; name: string; cast: boolean; out: boolean; parts: Part[] }>();
  const cuts = L.cuts ?? [], toWorld = new THREE.Matrix4().makeTranslation(L.spec.origin[0], L.spec.origin[1], L.spec.origin[2]);
  const out: THREE.Mesh[] = [];
  for (const mesh of shown) {
    if (L.pace) await L.pace();
    const s = twin.get(family(mat(mesh)))!, r = use(s), cast = !r.paint && !under(mesh, isNoShadow), stays = under(mesh, isOutdoors), inst = mesh as THREE.InstancedMesh;
    if (inst.isInstancedMesh && (inst.count > 16 || trisOf(mesh.geometry) * inst.count > 20000 || inst.instanceColor)) {
      if (cuts.length) {
        const stray = strayCopies(inst, cuts, toWorld);
        if (stray.length) {
          const tinted = !!inst.instanceColor && !r.m.vertexColors && !r.lib;
          const k = `${r.m.uuid}|${cast}|${!!mesh.geometry.attributes.normal}|${tinted}|${stays}`;
          let grp = groups.get(k);
          if (!grp) {
            let q = r;
            if (tinted) { const m = r.m.clone(); m.vertexColors = true; own.push(m); q = { ...r, m }; }
            groups.set(k, (grp = { r: q, name: s.name, cast, out: stays, parts: [] }));
          }
          for (const c of stray) grp.parts.push({ g: mesh.geometry, ...c });
          if (!inst.count) continue;
        }
      }
      inst.matrixWorld.decompose(inst.position, inst.quaternion, inst.scale);
      inst.removeFromParent(); inst.children.length = 0;
      inst.material = r.m;
      if (r.lib || r.win || r.glass) {
        const g = bakeMerged([{ g: inst.geometry, m: new THREE.Matrix4() }], layout(r, inst.geometry), r.lib);
        made.add(g); inst.geometry = g;
        if (r.glass && !r.win) { const c = (r.m as THREE.MeshStandardNodeMaterial).clone(); dressGlass(g, c, r.glass, L.night, cell, striped, true); own.push(c); inst.material = c; }
        if (r.win) {
          const c = (r.m as THREE.MeshStandardNodeMaterial).clone();
          light(g, c);
          c.emissiveNode = L.night.glow(`copies:${cell[0]}:${cell[1]}`, () => {
            const h = T.fract(T.sin(T.dot(T.floor(T.positionWorld.div(T.vec3(cell[0], cell[1], cell[0]))), T.vec3(12.9898, 78.233, 37.719))).mul(43758.5453));
            return windowGlow(L.night, false, true).mul(T.step(h, schedule().share.mul(L.night.busy)));
          });
          own.push(c); inst.material = c; if (r.lib) borrowed.add(c);
        }
      } else kept.add(inst.geometry);
      inst.computeBoundingSphere(); loose.push(inst);
      add(inst, cast, inst.count);
      if (stays) out.push(inst);
      continue;
    }
    const k = `${r.m.uuid}|${cast}|${!!mesh.geometry.attributes.normal}|${stays}`;
    let grp = groups.get(k);
    if (!grp) groups.set(k, (grp = { r, name: s.name, cast, out: stays, parts: [] }));
    if (inst.isInstancedMesh) for (let i = 0; i < inst.count; i++) { const m = new THREE.Matrix4(); inst.getMatrixAt(i, m); grp.parts.push({ g: mesh.geometry, m: m.premultiply(mesh.matrixWorld) }); }
    else grp.parts.push({ g: mesh.geometry, m: mesh.matrixWorld.clone() });
  }
  const redress: (() => void)[] = [];
  for (const { r, name, cast, out: stays, parts } of groups.values()) {
    if (L.pace) await L.pace();
    let mesh: THREE.Mesh;
    const filter = r.paint && canFilter(r.m);
    if (parts.length === 1 && !filter && !r.lib && !r.win && !r.glass && !parts[0].tint && !(cuts.length && reaches(parts[0].g, cuts, toWorld.clone().multiply(parts[0].m)))) {
      mesh = new THREE.Mesh(parts[0].g, r.m);
      parts[0].m.decompose(mesh.position, mesh.quaternion, mesh.scale);
      kept.add(parts[0].g);
    } else {
      const g = bakeMerged(parts, layout(r, parts[0].g), r.lib);
      if (r.win || r.glass?.kind === 'window') scheduled.add(r.m);
      if (r.win) light(g, r.m as THREE.MeshStandardNodeMaterial);
      if (r.glass) dressGlass(g, r.m as THREE.MeshStandardNodeMaterial, r.glass, L.night, cell, striped);
      const split = filter ? filterStrokes(g, r.m, name) : null;
      if (split) {
        made.add(split.strokes.geometry); own.push(split.strokes.material as THREE.Material); redress.push(split.dress);
        add(split.strokes, false);
        if (stays) out.push(split.strokes);
        if (!split.rest) continue;
      }
      const left = split?.rest ?? g;
      made.add(left); mesh = new THREE.Mesh(left, r.m);
    }
    mesh.name = name;
    add(mesh, cast);
    if (stays) out.push(mesh);
  }
  if (L.pace) await L.pace();
  shareWindows(object.children.filter((o) => scheduled.has((o as THREE.Mesh).material as THREE.Material)), cell, L.seed, L.id, L.share, L.revision);
  if (cuts.length) cutPrepared(object, cuts, L.spec.origin, made);
  const apart = unfight(object, made).catch(() => 0);
  for (const m of meshes) if (!kept.has(m.geometry)) m.geometry.dispose();
  let mb = 0;
  const surfaces = await surfacesOf(object, [...used.values()].filter((r) => !r.lib).map((r) => r.m), L);
  for (const g of [...made, ...kept]) mb += geoMB(g);
  const plain = new Set<THREE.Material>([...[...used.values()].filter((r) => !r.lib).map((r) => r.m), ...own.filter((m) => !borrowed.has(m))]);
  grow(object, plain, own);
  calls += plantHedges(object, L.level, plain, own, made, casters, out);
  fillPools(object, plain, own, made, casters, L.quality, !!L.far, L.night.night);
  const undress = await L.textures?.dress(plain, !!L.far, L.fix?.sharp, L.far && L.beyond ? sightOf(object, plain, L.quality, L.beyond) : undefined);
  for (const m of plain) for (const t of texturesOf(m)) { t.anisotropy = aniso; if (!images.has(t.source)) images.set(t.source, imageMB(t)); }
  await surfaces(plain, own);

  await occlusion.dress(object, L.textures, !!L.far, (t) => { t.anisotropy = aniso; if (!images.has(t.source)) images.set(t.source, imageMB(t)); });
  tris += await apart;
  if (scope) shareLibrary(object, (m) => borrowed.has(m) || occlusion.holds(m), own);
  evenLayout(object, plain);
  for (const f of redress) f();
  shareMaps(object, plain);
  object.updateMatrixWorld(true);
  return {
    object, tris, calls, mb, images, casters, shadow: shadow?.idx.length ? shadow : null, lamps, box: new THREE.Box3().setFromObject(object), ...(out.length > 0 && { outdoors: new Outdoors(object, out, () => () => {}) }),
    dispose: disposal(object, made, loose, own, undress, scope, occlusion),
  };
}

function disposal(object: THREE.Group, made: Set<THREE.BufferGeometry>, loose: THREE.InstancedMesh[], own: THREE.Material[], undress: (() => void) | undefined, scope: Borrowed | null, occlusion: Occlusion) {
  return () => {
    object.removeFromParent();
    for (const g of made) g.dispose();
    for (const m of loose) m.dispose();
    for (const m of own) m.dispose();
    undress?.();
    occlusion.dispose();
    scope?.release();
  };
}
