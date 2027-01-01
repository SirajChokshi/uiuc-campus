
import * as THREE from 'three/webgpu';
import { remakeOf } from '../../../../core/kept-images.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { Host } from '../../../render/features.ts';
import type { Rect } from '../../geom.ts';
import { daylight, type FloorLight } from '../../hero-daylight.ts';
import { glowsByDay } from '../../hero-glazing.ts';
import type { Layered } from '../../hero-layers.ts';
import type { LiveLight } from '../../hero-live.ts';
import { sealedIn } from '../../hero-open.ts';
import type { Steps } from '../../hero-pace.ts';
import { roomIn, type HeroLevel, type HeroRoom, type HeroSpec } from '../../hero-spec.ts';
import { HUNG } from '../../hero-stacked.ts';
import { closeGaps, dirOf, drawProbe, probeTexture, readPic, type Pic, type Probe, type RGB, type Surface } from './probe.ts';
import { TIERS, poolMaterial } from './surface.ts';

type Lit = THREE.MeshStandardMaterial & { look?: { layers?: Layered }; heroGain?: THREE.Vector2; heroSky?: THREE.Texture | null };
type Raw = Record<string, unknown>;
const obj = (v: unknown): Raw => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Raw) : {});
const list = (v: unknown): Raw[] => (Array.isArray(v) ? v.map(obj) : []);

const NAMED = /(^|[_\-. ])(water|pool|poolwater)($|[_\-. \d])/i;
const NOT = /fall|cooler|fountain|bottle|jug|tank|dispenser|heater|tower|stain|mark/i;
const SWIM = /pool|aquatic|natator|swim|lido/i;
const AIRY = /\b(roof ?top|roof (deck|garden|terrace)|open[- ]air|patio|sun deck|courtyard|outdoor)\b/i;

export const isPoolSheet = (m: THREE.Material) => {
  const s = m as THREE.MeshPhysicalMaterial;
  return !!s.isMeshStandardMaterial && (s.transparent || s.transmission > 0) && NAMED.test(s.name) && !NOT.test(s.name);
};
export const isPoolRoom = (r: { kind?: string; name?: string }) => /^(pool|swimming|natatorium|aquatic)/i.test(r.kind ?? '') || (SWIM.test(r.name ?? '') && !/bar|game|billiard/i.test(`${r.kind} ${r.name}`));

export function openAir(raw: unknown, l: HeroLevel, r: HeroRoom) {
  const s = obj(raw), id = r.room.id;
  if (list(obj(s.fit).allow).some((a) => a.kind === 'open' && Array.isArray(a.rooms) && a.rooms.map(String).some((x) => x === id || x === r.source))) return true;
  const lv = list(s.levels).find((q) => q.level === l.level), rm = list(s.rooms).find((q) => String(q.id) === id);
  if ([lv, rm].some((q) => q && (q.openAir === true || q.outdoor === true || q.open_air === true))) return true;
  return AIRY.test(r.room.name ?? '') || AIRY.test(l.name ?? '');
}

export function sheetOf(m: THREE.Mesh) {
  const g = m.geometry, P = g.attributes.position, ix = g.index, n = ix ? ix.count : P?.count ?? 0;
  if (!P || (m as THREE.InstancedMesh).isInstancedMesh) return null;
  const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), N = new THREE.Vector3(), E = new THREE.Vector3();
  const box = new THREE.Box3(), mid = new THREE.Vector3(), levels = new Map<number, number>();
  let flat = 0, all = 0;
  for (let t = 0; t + 2 < n; t += 3) {
    A.fromBufferAttribute(P, ix ? ix.getX(t) : t).applyMatrix4(m.matrixWorld);
    B.fromBufferAttribute(P, ix ? ix.getX(t + 1) : t + 1).applyMatrix4(m.matrixWorld);
    C.fromBufferAttribute(P, ix ? ix.getX(t + 2) : t + 2).applyMatrix4(m.matrixWorld);
    N.subVectors(C, B).cross(E.subVectors(A, B));
    const a = N.length() / 2;
    if (a < 1e-6) continue;
    all += a;
    if (N.y / (2 * a) < 0.95) continue;
    flat += a;
    box.expandByPoint(A).expandByPoint(B).expandByPoint(C);
    mid.addScaledVector(A, a / 3).addScaledVector(B, a / 3).addScaledVector(C, a / 3);
    const k = Math.round(A.y * 20);
    levels.set(k, (levels.get(k) ?? 0) + a);
  }
  if (flat < 1 || flat < all * 0.9) return null;
  mid.divideScalar(flat);
  mid.y = [...levels].sort((p, q) => q[1] - p[1])[0][0] / 20;
  return { box, mid, area: flat };
}

export function roomOf(spec: Pick<HeroSpec, 'levels'>, x: number, y: number, z: number) {
  for (let i = spec.levels.length - 1; i >= 0; i--) {
    const l = spec.levels[i];
    if (y < Math.min(l.low, l.y) - 0.5 || y > l.y + Math.max(l.h, 3)) continue;
    const r = roomIn(l, x, z, y, HUNG);
    if (r) return { l, r };
  }
  return null;
}

const rgb = (c: THREE.Color, k = 1): RGB => [c.r * k, c.g * k, c.b * k];
const IDENT = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const COPIES = 30000;

class Pics {
  private got = new Map<object, Pic | null>();
  private edge: number;
  constructor(edge: number) { this.edge = edge; }
  async wake(ts: Iterable<THREE.Texture>) {
    for (const t of ts) {
      const img = t.image as ImageBitmap | undefined;
      if (!img?.width || typeof img.close === 'function' || this.got.has(t.source) || (t as THREE.CompressedTexture).isCompressedTexture) continue;
      const again = remakeOf(t.source);
      if (!again) continue;
      try { const b = await again(); this.got.set(t.source, readPic(t, this.edge, b)); b.close(); } catch { this.got.set(t.source, null); }
    }
  }
  of(t: THREE.Texture | null | undefined, edge = this.edge) {
    if (!t) return null;
    if (!this.got.has(t.source)) this.got.set(t.source, readPic(t, edge));
    return this.got.get(t.source)!;
  }
}

function* surfaces(meshes: THREE.Mesh[], skip: Set<THREE.Mesh>, zone: THREE.Box3, floor: FloorLight, fill: number, pics: Pics, glowOf: (m: THREE.Material) => RGB): Steps<Surface[]> {
  const out: Surface[] = [], box = new THREE.Box3(), one = new THREE.Box3(), I = new THREE.Matrix4();
  const around = (x: number, z: number) => floor.at(x, z);
  let spent = 0;
  const order = meshes.filter((m) => !skip.has(m) && m.visible).map((m) => {
    const g = m.geometry;
    if (!g.boundingBox) g.computeBoundingBox();
    return { m, r: g.boundingBox ? g.boundingBox.getSize(new THREE.Vector3()).length() * m.matrixWorld.getMaxScaleOnAxis() : 0 };
  }).sort((a, b) => b.r - a.r);
  for (const { m, r } of order) {
    const mat = m.material as Lit, lay = mat.look?.layers, g = m.geometry;
    if (!lay || lay.glass || mat.transparent || mat.alphaTest > 0 || !g.attributes.position || (m as THREE.SkinnedMesh).isSkinnedMesh) continue;
    const im = m as THREE.InstancedMesh;
    let copies: THREE.Matrix4[] | null = null;
    if (im.isInstancedMesh) {
      const tris = (g.index?.count ?? g.attributes.position.count) / 3, lamp = mat.name.startsWith('emissive_');
      if (!lamp && (r < 1.2 || spent > COPIES)) continue;
      copies = [];
      for (let i = 0; i < im.count && (lamp || spent < COPIES); i++) {
        im.getMatrixAt(i, I);
        const M = new THREE.Matrix4().multiplyMatrices(m.matrixWorld, I);
        if (!one.copy(g.boundingBox!).applyMatrix4(M).intersectsBox(zone)) continue;
        copies.push(M); spent += tris;
      }
      if (!copies.length) continue;
    } else if (!box.copy(g.boundingBox!).applyMatrix4(m.matrixWorld).intersectsBox(zone)) continue;
    yield;
    const tex = mat.map ?? mat.emissiveMap;
    if (tex?.matrixAutoUpdate) tex.updateMatrix();
    const map = pics.of(mat.map), lamps = lay.from === 'map' ? pics.of(mat.lightMap, 384) : null, day = lay.day === 'map' ? pics.of(mat.heroSky, 384) : null;
    const color = rgb(mat.color, mat.map && !map ? 0.5 : 1);
    if (mat.metalness > 0.5 && !mat.metalnessMap) for (let c = 0; c < 3; c++) color[c] *= 0.6;
    const byDay = glowsByDay(m), emit = rgb(mat.emissive, mat.emissiveIntensity);
    const each = !!(g.attributes.bakelight as THREE.InstancedBufferAttribute | undefined)?.isInstancedBufferAttribute;
    const vertex = lay.from === 'vertex' && !each, vertexDay = lay.day === 'vertex' && !each;
    out.push({
      mesh: m, copies, color, map, mapXf: tex ? Array.from(tex.matrix.elements) : IDENT,
      lamps, day, channel: lay.channel, gain: [mat.heroGain?.x ?? 1, mat.heroGain?.y ?? 1], vertex, vertexDay,
      around: (!lamps && !vertex) || lay.day === 'around' ? around : null,
      glow: byDay ? [0, 0, 0] : emit, skyGlow: byDay ? glowOf(mat) : [0, 0, 0],
      glowMap: mat.emissiveMap ? pics.of(mat.emissiveMap) : null, fill,
    });
  }
  return out;
}

export function skyShare(p: Probe) {
  const d = new THREE.Vector3();
  let open = 0, n = 0;
  for (let y = 0; y < p.n; y += 2) for (let x = 0; x < p.n; x += 2) {
    if (dirOf(4, x, y, p.n, d).y < 0.8) continue;
    open += 1 - p.lamps[((4 * p.n + y) * p.n + x) * 4 + 3]; n++;
  }
  return n ? open / n : 0;
}

function wallAt(p: Probe, f: number) {
  const ds: number[] = [], d = new THREE.Vector3(), ax = f < 2 ? 0 : f < 4 ? 2 : 1;
  let n = 0;
  for (let y = 0; y < p.n; y += 2) for (let x = 0; x < p.n; x += 2) {
    dirOf(f, x, y, p.n, d);
    if (f < 4 && (d.y < 0.05 || d.y > 0.5)) continue;
    n++;
    const o = ((f * p.n + y) * p.n + x) * 4;
    if (p.lamps[o + 3] > 0.5) ds.push(Math.abs(d.getComponent(ax)) * p.day[o + 3]);
  }
  if (ds.length < n * 0.25) return null;
  ds.sort((a, b) => a - b);
  return ds[Math.floor(ds.length * 0.7)];
}

export function boxOf(p: Probe, eye: THREE.Vector3, sheet: THREE.Box3, room: Rect, top: number, open: boolean) {
  const far = open ? 30 : 12;
  const side = (f: number, edge: number) => wallAt(p, f) ?? (open ? far : Math.min(far, Math.max(1, edge)));
  const lo = new THREE.Vector3(Math.min(eye.x - side(1, eye.x - room.x0), sheet.min.x - 0.5), sheet.min.y - 1, Math.min(eye.z - side(3, eye.z - room.z0), sheet.min.z - 0.5));
  const hi = new THREE.Vector3(Math.max(eye.x + side(0, room.x1 - eye.x), sheet.max.x + 0.5), eye.y + Math.max(1, side(4, top - eye.y)), Math.max(eye.z + side(2, room.z1 - eye.z), sheet.max.z + 0.5));
  return { lo, hi };
}

type Inner = { floors?: FloorLight[]; fillE?: number };

export async function dressPools(ctx: Ctx, spec: HeroSpec, raw: unknown, light: LiveLight | null, meshes: THREE.Mesh[], made: { dispose(): void }[], run: <T>(s: Steps<T>) => T | Promise<T>) {
  const host = (ctx.services?.env as unknown as { host?: Host } | undefined)?.host, inner = light as unknown as Inner | null;
  if (!light || !host || !inner?.floors) return;
  try {
    const sheets = new Map<HeroRoom, { l: HeroLevel; ms: THREE.Mesh[]; box: THREE.Box3; mid: THREE.Vector3; area: number }>();
    for (const m of meshes) {
      if (Array.isArray(m.material) || !isPoolSheet(m.material)) continue;
      const s = sheetOf(m), at = s && roomOf(spec, s.mid.x, s.mid.y, s.mid.z);
      if (!s || !at || !isPoolRoom(at.r.room)) continue;
      const had = sheets.get(at.r);
      if (!had) sheets.set(at.r, { l: at.l, ms: [m], ...s });
      else { had.ms.push(m); had.box.union(s.box); if (s.area > had.area) { had.mid = s.mid; had.area = s.area; } }
    }
    if (!sheets.size) return;
    const q = ctx.config.quality, tier = TIERS[q] ?? TIERS.high, pics = new Pics(tier.steps ? 64 : 32), fill = inner.fillE ?? 0.1;
    const skip = new Set([...sheets.values()].flatMap((s) => s.ms));
    const wanted = new Set<THREE.Texture>();
    const now = daylight(ctx.services.env?.sunDirection?.y ?? 0.6, host.state.weather, ctx.services.env?.daylight?.color).day;
    const glowOf = (m: THREE.Material): RGB => { const e = (m as Lit).emissive, k = (m as Lit).emissiveIntensity; return now[1] > 0.1 ? [Math.min(4, (e.r / now[0]) * k), Math.min(4, (e.g / now[1]) * k), Math.min(4, (e.b / now[2]) * k)] : [1, 1, 1]; };
    for (const [r, s] of sheets) {
      const floor = inner.floors[spec.levels.indexOf(s.l)];
      if (!floor) continue;
      const src = s.ms[0].material as Lit, pic = pics.of(src.map);
      const eye = s.mid.clone(); eye.y += 0.6;
      const declared = openAir(raw, s.l, r), pad = declared ? 25 : 6;
      const zone = new THREE.Box3(new THREE.Vector3(r.box.x0 - pad, s.mid.y - 1, r.box.z0 - pad), new THREE.Vector3(r.box.x1 + pad, r.y + r.h + (declared ? 40 : 8), r.box.z1 + pad));
      const hollow = new THREE.Box3(new THREE.Vector3(s.box.min.x, s.box.min.y - 1, s.box.min.z), new THREE.Vector3(s.box.max.x, s.mid.y + (declared ? 2.5 : Math.min(7, (r.y + r.h - s.mid.y) * 0.6)), s.box.max.z)).translate(eye.clone().negate());
      const near = new THREE.Box3();
      for (const m of meshes) {
        const t = (m.material as Lit).map;
        if (!t || (m as THREE.InstancedMesh).isInstancedMesh) continue;
        if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
        if (m.geometry.boundingBox && near.copy(m.geometry.boundingBox).applyMatrix4(m.matrixWorld).intersectsBox(zone)) wanted.add(t);
      }
      await pics.wake(wanted);
      const around = await run(surfaces(meshes, skip, zone, floor, fill, pics, glowOf));
      const probe = await run(drawProbe(around, eye, tier.probe, hollow));
      const shut = sealedIn(s.l, r), open = !shut && (declared || skyShare(probe) > 0.5);
      const { lo, hi } = boxOf(probe, eye, s.box, r.box, r.y + r.h, open);
      if (!open) closeGaps(probe, !shut);
      const tex = probeTexture(probe);
      const here = floor.at(s.mid.x, s.mid.z), tint = rgb(src.color);
      if (pic) for (let c = 0; c < 3; c++) tint[c] *= pic.mean[c];
      else if (src.map) tint.splice(0, 3, 0.2, 0.55, 0.6);
      const mat = poolMaterial({
        quality: q, host, rig: light.rig, sun: light.sun && !shut, probe: tex, size: tier.probe, eye, lo, hi, open,
        tint, opacity: src.opacity, glow: rgb(src.emissive, src.emissiveIntensity * 0.16), lamps: here.lamps, day: here.day, fill,
      });
      made.push(tex, mat);
      for (const m of s.ms) {
        m.material = mat; m.castShadow = false; m.receiveShadow = light.sun && !shut;
        m.renderOrder = -0.5;
      }
    }
  } catch (e) { console.warn('[interiors] pool water stays glass', e); }
}
