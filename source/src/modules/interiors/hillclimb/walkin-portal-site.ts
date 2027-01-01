import * as THREE from 'three/webgpu';
import { yawForward } from '../../../core/geo.ts';
import { isCut } from '../../../core/inset-mesh.ts';
import { GROUP } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { HeroInfo } from '../../heroes/api.ts';
import type {} from '../../buildings/api.ts';
import type {} from '../../landmarks/api.ts';
import { PANE as GLAZED, SURFACES } from '../../landmarks/kit.ts';
import type {} from '../../signage/api.ts';
import { inPoly, inRect } from '../geom.ts';
import type { Load } from '../hero.ts';
import type { Steps } from '../hero-pace.ts';
import { fittingOf } from '../hero-site.ts';
import { levelOf, type HeroLevel } from '../hero-spec.ts';
import type { Doorway } from './walkin-api.ts';
import { drawnAt, lendsTo, spotFor } from './walkin-dh-pair-drawn.ts';
import { finishAt } from './walkin-dh-polish-pave.ts';
import { cleanAt, footOn, reachOut } from './walkin-rest-authored-sill.ts';
import { askLift, askRise, groundBefore, lowest, stampRise, stepsMesh, underFor } from './walkin-dh-open-site.ts';
import { bayOf, bayWindows, bodyLights, join, missing } from './walkin-bay.ts';
import type { Fill } from './walkin-bay-fill.ts';
import { fillBay } from './walkin-bay-line.ts';
import { shellCoords, shellLights } from './walkin-bay-shell.ts';
import { frameFor, type Framed } from './walkin-dh-frame.ts';
import { isLeaf, surveyKit, wholeOf, type ClearBox, type Swung } from './walkin-portal-peers.ts';
import { AHEAD, BEHIND, fitFront, fitting, panesOf, type Asked, type Box, type Fitted, type Hole } from './walkin-portal-fit.ts';
import { lining, type Lining } from './walkin-portal-line.ts';
import { Front, outdoor, ringIn, type Cut, type Span } from './walkin-portal-trim.ts';
import { CLEAR, HUNG, PANE, SOLID, Soup, alongOf, asideOf, gather, readable, worldOf, type Axes, type Kind, type Region } from './walkin-portal-scan.ts';

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
const list = (v: unknown): Obj[] => (Array.isArray(v) ? v.map(obj) : []);
const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

const REACH = 9;

const GLASSY = /glass|glaz|window|(^|_)panes?(_|$|\d)/i;
const NOT_GLASS = /decal|grime|vinyl|poster|sticker|neon|film|print|frost|opaque|spandrel|mirror|stained|rail|canopy|skylight|frame|block|ware|bottle/i;
const STAND = /^emissive_.*(room|furn|inside|interior|_int$|int_|shell|goods|stock|lobby|shop|hall|office|screen|atlas|floor|near|wear|lamp|light|display|stock|menu|counter)/i;
const HANGS = /neon|poster|decal|sticker|vinyl|sign|halo|glow|foliage|leaf|leaves|plant|flower|ivy/i;
const STANDIN_GLASS = /^signage-room-(glass|fade)$|^shop-rooms:glass$/;
const SHOP_GLASS = /^signage-(reglazed-)?windows$/;

const nameOf = (m: THREE.Mesh) => (m.material as THREE.Material).name || m.name || m.parent?.name || '';
const seeThrough = (mat: THREE.Material) => { const m = mat as THREE.MeshPhysicalNodeMaterial; return m.transparent || m.transmission > 0 || !!m.transmissionNode; };

const surfacesOf = (g: THREE.BufferGeometry) => { const s = g.attributes.srf; return s?.itemSize === 4 && g.attributes.color && g.index ? s : null; };

export function outerKind(m: THREE.Mesh): Kind | null {
  const mat = m.material as THREE.MeshStandardMaterial, n = nameOf(m);
  if (mat.name === 'landmark-occluder') return null;
  if (m.geometry && surfacesOf(m.geometry) && !/^shadow/.test(m.name)) return SOLID;
  if (STANDIN_GLASS.test(m.name) || SHOP_GLASS.test(m.name)) return PANE;
  if (/^(shadow|caster)/i.test(m.name) || /caster|shadow/i.test(mat.name)) return null;
  if (seeThrough(mat)) return GLASSY.test(n) && !NOT_GLASS.test(n) ? CLEAR : null;
  if (mat.alphaTest > 0 || mat.alphaHash || mat.alphaToCoverage) return null;
  if (STAND.test(n) || /^(interior|inside|lobby)(_|$)/i.test(n)) return null;
  if (/^signage-signs|^building-signs/.test(m.name) || HANGS.test(n)) return null;
  if (GLASSY.test(n) && !NOT_GLASS.test(n) && !/^emissive/i.test(n)) return PANE;
  return SOLID;
}
const FILM = /film|decal|vinyl|sticker|lettering|frost_band/i;
export function innerKind(m: THREE.Mesh): Kind | null {
  const mat = m.material as THREE.MeshStandardMaterial;
  if (m.name === 'casters' || m.name === 'contact') return null;
  if (seeThrough(mat)) return CLEAR;
  return mat.alphaTest > 0 || mat.alphaHash || FILM.test(mat.name) ? HUNG : SOLID;
}

function declared(d: Doorway) {
  const raw = obj(d.hero.e?.extra?.interior), all = list(raw.exits).filter((q) => Array.isArray(q.at));
  const order = [...all.filter((q) => q.main === true), ...all.filter((q) => q.main !== true)], i = d.spec.exits.indexOf(d.exit);
  const x = (i >= 0 && order.length === d.spec.exits.length ? order[i] : list(raw.exits).find((q) => String(q.id) === d.exit.id)) ?? {};
  const p = { ...obj(obj(d.hero.e?.extra).portal), ...obj(raw.portal), ...obj(x.portal) };
  return { height: Math.max(1.9, Math.min(4, num(p.height, num(x.height, d.height)))), width: num(p.width, d.width), node: typeof p.node === 'string' ? p.node : '', leaves: num(p.leaves, d.width > 1.4 ? 2 : 1), hinge: String(p.hinge ?? ''), color: typeof obj(p.frame).color === 'string' ? String(obj(p.frame).color) : typeof p.color === 'string' ? p.color : '#6b6660' };
}

export const shellsOf = (d: Doorway) => [d.spec.b.id, ...(fittingOf(d.spec)?.joined ?? [])];

export function modelsAt(ctx: Ctx, d: Doorway): HeroInfo[] {
  const H = ctx.services.heroes, ids = shellsOf(d), out = new Set<HeroInfo>();
  if (!H) return [];
  for (const id of ids) { const h = H.get(id); if (h) out.add(h); }
  for (const h of H.list) if (h.spec.inset && ids.includes(h.spec.inset.building)) out.add(h);
  return [...out];
}

export function stampOf(ctx: Ctx, d: Doorway) {
  let k = '';
  for (const h of modelsAt(ctx, d)) k += `${h.object?.id ?? 0}.${h.object?.children.length ?? 0}.${h.object?.parent?.visible ? 1 : 0};`;
  const l = ctx.services.landmarks?.get(d.spec.b.id);
  return (l ? `${k}L${l.lod}` : k) + stampRise(d);
}

const axesOf = (d: Doorway): Axes => ({ x: d.at.x, y: d.at.y, z: d.at.z, nx: d.nx, nz: d.nz });

export function levelsWith(d: Doorway, l: HeroLevel): HeroLevel[] {
  const s = d.spec, i = s.levels.indexOf(l);
  return s.levels.filter((q) => q === l || (l.sees ? l.sees.includes(q.level) : Math.abs(s.levels.indexOf(q) - i) <= 1 && (q.sealed === l.sealed || !q.sealed || s.stairs.some((k) => (k.at.level === q.level && k.to.level === l.level) || (k.at.level === l.level && k.to.level === q.level)))));
}

const find = (o: THREE.Object3D, name: string) => (name ? o.getObjectByName(name) ?? o.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(name)) : undefined);

function meshesUnder(root: THREE.Object3D, skip: (o: THREE.Object3D) => boolean = () => false, out: THREE.Mesh[] = []) {
  if (!root.visible || skip(root)) return out;
  if (readable(root)) out.push(root);
  for (const c of root.children) meshesUnder(c, skip, out);
  return out;
}

export interface Blank { g: THREE.BufferGeometry; at: number[]; was: number[] }

export interface Site {
  axes: Axes; fit: Fitted; level: HeroLevel; levels: HeroLevel[];
  others: { axes: Axes; hole: Hole }[];
  leaves: THREE.Object3D | null;
  swung: Swung | null;
  blanks: Blank[];
  outside: Cut[];
  lining?: Lining | null;
  framed?: Framed | null;
  shut: boolean;
  room: { a0: number; a1: number; s0: number; s1: number; y0: number; y1: number };
  color: THREE.Color; pair: boolean; hinge: number;
  of: string; blind: boolean;
}

function drawnDoor(ctx: Ctx, d: Doorway, f: Axes): Asked['drawn'] {
  const S = ctx.services, ids = shellsOf(d), led = d.how === 'lead', wide = led ? 2.6 : 1.3, deep = led ? 3.2 : AHEAD;
  let best: Asked['drawn'], score = led ? 4 : 2.5;
  const offer = (at: readonly number[], yaw: number, width: number, bonus = 0) => {
    const [fx, fz] = yawForward(yaw), a = alongOf(f, at[0], at[1]), s = asideOf(f, at[0], at[1]);
    if (fx * f.nx + fz * f.nz < (led ? 0.8 : 0.95) || a < -BEHIND || a > deep || Math.abs(s) > wide || width < 0.5) return;
    const k = Math.abs(s) + Math.abs(a) * 0.3 - bonus;
    if (k < score) { score = k; best = { s, a, width }; }
  };
  const spot = spotFor(d.spec, d.exit), lends = lendsTo(ctx, d.spec, d.exit, d.door);
  if (spot) {
    const near: { at: [number, number]; width: number }[] = [];
    for (const id of ids) for (const q of S.signage?.forBuilding(id) ?? []) {
      if (Math.hypot(q.center[0] - spot.at[0], q.center[1] - spot.at[1]) > q.width / 2 + 12) continue;
      const o = q.drawnDoor;
      if (o?.drawn) near.push({ at: o.at, width: o.width });
    }
    const l = modelsAt(ctx, d).length ? null : S.buildings?.drawnLeaves?.(d.spec.b.id, spot.at, spot.at);
    if (l) near.push({ at: l.at, width: l.width });
    const hit = drawnAt(near, spot.at), at = hit?.at ?? spot.at;
    return { s: asideOf(f, at[0], at[1]), a: alongOf(f, at[0], at[1]), width: hit?.width || d.width };
  }
  if (led && surveyKit) try {
    const q = surveyDoor(ctx, d);
    if (q && q.source !== 'record' && !q.outside.ways?.length) offer(q.outside.at, q.outside.yaw, q.outside.width ?? d.width, 1);
  } catch {   }
  for (const id of ids) for (const q of S.signage?.forBuilding(id) ?? []) {
    if (Math.hypot(q.center[0] - f.x, q.center[1] - f.z) > q.width / 2 + 12) continue;
    const o = q.drawnDoor;
    if (o?.drawn && (!lends || lends(o.at, q.business))) offer(o.at, o.yaw, o.width);
  }
  if (!best && !modelsAt(ctx, d).length) { const l = S.buildings?.drawnLeaves?.(d.spec.b.id, d.door.at, d.exit.at.at); if (l && (!lends || lends(l.at))) offer(l.at, l.yaw, l.width); }
  return best;
}
const surveyDoor = (ctx: Ctx, d: Doorway) => surveyKit!.surveyDoor(ctx, d.spec, d.exit, d.door);

function outerMeshes(ctx: Ctx, d: Doorway, ranges: Map<THREE.Mesh, [number, number]>): THREE.Mesh[] {
  const shells = shellsOf(d).map((id) => ctx.services.buildings?.shell?.(id)).filter((q) => !!q);
  const out: THREE.Mesh[] = [], mine = new Set(modelsAt(ctx, d).map((h) => h.object).filter((o): o is THREE.Object3D => !!o));
  for (const o of mine) meshesUnder(o, undefined, out);
  for (const c of ctx.scene.children) {
    if (!c.visible) continue;
    if (c.name.startsWith('buildings:')) {
      for (const o of c.children) {
        if (!o.visible || !readable(o) || !o.geometry.attributes.aFace) continue;
        const b = o.geometry.boundingSphere;
        if (b && Math.hypot(b.center.x + o.matrixWorld.elements[12] - d.at.x, b.center.z + o.matrixWorld.elements[14] - d.at.z) > b.radius + 10) continue;
        const mine = shells.filter((q) => q.index === o.geometry.index?.array);
        if (mine.length === 1) { ranges.set(o, [mine[0].start, mine[0].end]); out.push(o); } else if (mine.length || !shells.length) out.push(o);
      }
    } else if (/^(signage|landmarks):/.test(c.name)) meshesUnder(c, (o) => /^signage-fixture-prop|glow|signs/.test(o.name), out);
    else if (c.name === 'landmarks') { const l = ctx.services.landmarks?.get(d.spec.b.id); const g = l && c.children.find((o) => o.name === `landmark:${l.key}`); if (g) meshesUnder(g, undefined, out); }
    else if (c.name === 'shop-rooms') meshesUnder(c, (o) => (o as THREE.Mesh).isMesh && !STANDIN_GLASS.test(o.name), out);
  }
  return out;
}

function* gatherOut(meshes: readonly THREE.Mesh[], f: Axes, R: Region, ranges: Map<THREE.Mesh, [number, number]>): Steps<Soup> {
  const soup = yield* gather(meshes, f, R, outerKind, new Soup(), ranges);
  for (let t = 0; t < soup.n; t++) {
    const k = surfaceAt(soup, t);
    if (k === SURFACES.foliage || k === SURFACES.facade) soup.kind[t] = HUNG;
  }
  return soup;
}

const surfaceAt = (soup: Soup, t: number) => { const g = soup.meshes[soup.src[t]]?.geometry, S = g && surfacesOf(g); return S ? Math.round(S.getX(g.index!.getX(soup.at[t]))) : -1; };

export function landmarkDoor(soup: Soup, mid: number, half: number, top: number): (Box & { a: number }) | null {
  const T = soup.t, parts: (Box & { a: number })[] = [];
  for (let t = 0; t < soup.n; t++) {
    if (soup.face[t] === -1) continue;
    const k = surfaceAt(soup, t);
    if (k !== GLAZED && k !== SURFACES.glass && k !== SURFACES.wood) continue;
    const o = t * 9, a0 = Math.min(T[o], T[o + 3], T[o + 6]), a1 = Math.max(T[o], T[o + 3], T[o + 6]);
    if (a1 - a0 > 0.25) continue;
    const q = { s0: Math.min(T[o + 1], T[o + 4], T[o + 7]), s1: Math.max(T[o + 1], T[o + 4], T[o + 7]), y0: Math.min(T[o + 2], T[o + 5], T[o + 8]), y1: Math.max(T[o + 2], T[o + 5], T[o + 8]), a: (a0 + a1) / 2 };
    if (q.s1 - q.s0 < 0.15 || q.y1 - q.y0 < 0.15 || q.y0 > top + 0.3 || q.y1 < 0.1 || q.s1 < mid - half - 0.6 || q.s0 > mid + half + 0.6) continue;
    parts.push(q);
  }
  const seed = parts.filter((q) => q.s0 < mid + 0.4 && q.s1 > mid - 0.4 && q.y0 < 1.6 && q.y1 > 0.6).sort((p, q) => q.a - p.a)[0];
  if (!seed) return null;
  const b = { ...seed }, left = parts.filter((q) => q !== seed && Math.abs(q.a - seed.a) < 0.2);
  for (let more = true; more;) {
    more = false;
    for (let i = left.length - 1; i >= 0; i--) {
      const q = left[i];
      if (q.s0 > b.s1 + 0.3 || q.s1 < b.s0 - 0.3 || q.y0 > b.y1 + 0.25 || q.y1 < b.y0 - 0.25) continue;
      b.s0 = Math.min(b.s0, q.s0); b.s1 = Math.max(b.s1, q.s1); b.y0 = Math.min(b.y0, q.y0); b.y1 = Math.max(b.y1, q.y1);
      left.splice(i, 1); more = true;
    }
  }
  const w = b.s1 - b.s0;
  if (w < 0.7 || w > Math.max(2 * half + 1, 3) || b.y0 > 0.9 || b.y1 < 1.7 || Math.abs((b.s0 + b.s1) / 2 - mid) > 0.8) return null;
  return { s0: b.s0 - 0.1, s1: b.s1 + 0.1, y0: 0, y1: Math.max(Math.min(top, 2.2), Math.min(b.y1 + 0.1, top + 0.2)), a: b.a };
}

export interface Peeked { c: readonly number[]; n: readonly number[]; hw: number }

export function streetGlass(m: THREE.Mesh) {
  const mat = m.material as THREE.Material;
  if (!mat || !seeThrough(mat) || isLeaf(m) || (m.name !== 'peek:glass' && outerKind(m) !== CLEAR)) return false;
  let r: THREE.Object3D = m;
  while (r.parent && !(r.parent as THREE.Scene).isScene) r = r.parent;
  return /^(heroes|peek|signage|landmarks|buildings)/.test(r.name);
}

function barsOf(soup: Soup, t: number) {
  const m = soup.meshes[soup.src[t]], g = m.geometry, R = g.attributes.room;
  if (!R || !g.index || !SHOP_GLASS.test(m.name)) return 1;
  const v = R.getY(g.index.getX(soup.at[t]));
  return v < 0.5 ? 0 : Math.max(1, Math.round(v));
}

export function blanksIn(soup: Soup, b: Box, a0: number, a1: number, take: (k: number) => boolean, into = new Map<THREE.BufferGeometry, Blank>()) {
  const T = soup.t, e = 0.06;
  for (let t = 0; t < soup.n; t++) {
    if (!take(soup.kind[t])) continue;
    let ok = true;
    for (let k = t * 9; k < t * 9 + 9 && ok; k += 3) ok = T[k] >= a0 && T[k] <= a1 && T[k + 1] >= b.s0 - e && T[k + 1] <= b.s1 + e && T[k + 2] >= b.y0 - 0.1 && T[k + 2] <= b.y1 + e;
    if (!ok) continue;
    const o = t * 9;
    if (Math.max(T[o + 2], T[o + 5], T[o + 8]) < b.y0 + 0.08) continue;
    const m = soup.meshes[soup.src[t]] as THREE.InstancedMesh | undefined, g = m?.geometry;
    if (!m || !g?.index || m.isInstancedMesh || isCut(g) || g.userData.saved || g.userData.ranges) continue;
    let q = into.get(g);
    if (!q) into.set(g, (q = { g, at: [], was: [] }));
    const i = soup.at[t], I = g.index.array;
    q.at.push(i); q.was.push(I[i], I[i + 1], I[i + 2]);
  }
  return into;
}

function dropWithin(soup: Soup, b: Box, a0: number, a1: number, of: Set<THREE.Object3D>) {
  const T = soup.t;
  for (let t = 0; t < soup.n; t++) {
    if (!of.has(soup.meshes[soup.src[t]])) continue;
    const o = t * 9, a = (T[o] + T[o + 3] + T[o + 6]) / 3, s = (T[o + 1] + T[o + 4] + T[o + 7]) / 3, y = (T[o + 2] + T[o + 5] + T[o + 8]) / 3;
    if (a > a0 && a < a1 && s > b.s0 - 0.03 && s < b.s1 + 0.03 && y < b.y1) soup.kind[t] = CLEAR;
  }
}

export function blank(list: readonly Blank[], on: boolean) {
  for (const q of list) {
    const ix = q.g.index, I = ix?.array as Uint16Array | Uint32Array | undefined;
    if (!ix || !I) continue;
    for (let k = 0; k < q.at.length; k++) {
      const i = q.at[k];
      if (on) { I[i + 1] = I[i + 2] = I[i]; } else if (I[i] === q.was[k * 3] && I[i + 1] === I[i]) { I[i + 1] = q.was[k * 3 + 1]; I[i + 2] = q.was[k * 3 + 2]; }
    }
    ix.clearUpdateRanges(); ix.needsUpdate = true;
  }
}

function covered(soup: Soup, b: Box, a0: number, a1: number, gone: Map<THREE.BufferGeometry, Blank>) {
  const T = soup.t, skip = new Map<THREE.BufferGeometry, Set<number>>();
  for (const [g, q] of gone) skip.set(g, new Set(q.at));
  let hit = 0, n = 0;
  const near: number[] = [];
  for (let t = 0; t < soup.n; t++) {
    if (soup.kind[t] !== SOLID) continue;
    const o = t * 9;
    if (Math.max(T[o], T[o + 3], T[o + 6]) < a0 || Math.min(T[o], T[o + 3], T[o + 6]) > a1) continue;
    if (Math.max(T[o + 1], T[o + 4], T[o + 7]) < b.s0 || Math.min(T[o + 1], T[o + 4], T[o + 7]) > b.s1) continue;
    const m = soup.meshes[soup.src[t]];
    if (m && skip.get(m.geometry)?.has(soup.at[t])) continue;
    near.push(o);
  }
  for (let i = 1; i < 6; i++) for (let j = 0; j < 6; j++) {
    const s = b.s0 + ((b.s1 - b.s0) * i) / 6, y = 0.5 + j * 0.25;
    n++;
    for (const o of near) {
      const x0 = T[o + 1], y0 = T[o + 2], x1 = T[o + 4] - x0, y1 = T[o + 5] - y0, x2 = T[o + 7] - x0, y2 = T[o + 8] - y0, det = x1 * y2 - x2 * y1;
      if (Math.abs(det) < 1e-10) continue;
      const u = ((s - x0) * y2 - x2 * (y - y0)) / det, v = (x1 * (y - y0) - (s - x0) * y1) / det;
      if (u >= 0 && v >= 0 && u + v <= 1) { hit++; break; }
    }
  }
  return hit / n;
}

export function* survey(ctx: Ctx, d: Doorway, load: Load, windows: boolean, swung: Swung | null = null, clear: ClearBox | null = null, peek: readonly Peeked[] | null = null, trimmed = false): Steps<Site> {
  const peeked = !!peek;
  const f = axesOf(d);
  if (swung && swung.nx * f.nx + swung.nz * f.nz < 0.999) { f.nx = swung.nx; f.nz = swung.nz; }
  const hidden = !!ctx.services.buildings?.isHidden?.(d.spec.b.id);
  const say = declared(d), level = levelOf(d.spec, d.exit.at.level) ?? d.spec.levels[0], levels = levelsWith(d, level);
  const ask: Asked = { width: Math.max(0.8, Math.min(say.width, 4)), height: say.height, drawn: drawnDoor(ctx, d, f), windows: [], led: d.how === 'lead' };
  const windowsOn = (g: Axes, reach: number): Asked['windows'] => {
    const o: Asked['windows'] = [];
    for (const w of d.spec.windows) {
      if (w.level !== level.level || !w.n || -(w.n[0] * g.nx + w.n[1] * g.nz) < 0.97) continue;
      const a = alongOf(g, ...w.at), s = asideOf(g, ...w.at), y = w.y - g.y;
      if (a < -2.5 || a > 2.5 || Math.abs(s) - w.w / 2 > reach || y - w.h / 2 > 3.5) continue;
      o.push({ a, s0: Math.max(-reach, s - w.w / 2), s1: Math.min(reach, s + w.w / 2), y0: Math.max(0, y - w.h / 2), y1: Math.min(4.8, y + w.h / 2) });
    }
    return o;
  };
  if (windows) ask.windows = windowsOn(f, REACH);
  if (swung) {
    const a = alongOf(f, swung.at.x, swung.at.z), s = asideOf(f, swung.at.x, swung.at.z), hw = swung.width / 2;
    ask.swung = { a, s0: s - hw, s1: s + hw, y0: swung.floor - f.y, y1: swung.top - f.y };
    ask.width = swung.width; ask.height = swung.height;
    if (clear && clear.nx * f.nx + clear.nz * f.nz > 0.99) {
      const ca = alongOf(f, clear.center.x, clear.center.z), cs = asideOf(f, clear.center.x, clear.center.z), cy = clear.center.y - f.y;
      ask.swung.clear = { s0: cs - clear.half.x, s1: cs + clear.half.x, y0: cy - clear.half.y, y1: cy + clear.half.y, a0: ca - clear.half.z, a1: ca + clear.half.z };
    }
  }
  const roomyOn = (g: Axes) => (a: number, s: number) => { const p = worldOf(g, a, s, 0); return level.rooms.some((r) => inRect(r.box, p.x, p.z) && inPoly(r.room.polygon, p.x, p.z)); };
  ask.roomy = roomyOn(f);
  let lo = -2.5, hi = 2.5;
  const far = ask.drawn ? Math.max(AHEAD, ask.drawn.a + 0.5) : AHEAD;
  if (ask.drawn) { lo = Math.min(lo, ask.drawn.s - ask.drawn.width / 2 - 1); hi = Math.max(hi, ask.drawn.s + ask.drawn.width / 2 + 1); }
  for (const w of ask.windows) { lo = Math.min(lo, w.s0 - 0.5); hi = Math.max(hi, w.s1 + 0.5); }
  yield;
  const of = hidden ? '' : stampOf(ctx, d);
  const ranges = new Map<THREE.Mesh, [number, number]>(), outer = hidden ? [] : outerMeshes(ctx, d, ranges);
  const modelled = modelsAt(ctx, d).some((h) => h.object && (!h.spec.inset || ctx.services.heroes?.cuts?.(f.x - f.nx * 0.5, f.y + 1, f.z - f.nz * 0.5) !== false));
  if (windows && (!modelled || outer.some((m) => STANDIN_GLASS.test(m.name)))) {
    let r0 = 0, r1 = 0;
    for (const r of level.rooms) for (const [x, z] of r.room.polygon[0] ?? []) if (alongOf(f, x, z) > -3) { const s = asideOf(f, x, z); r0 = Math.min(r0, s); r1 = Math.max(r1, s); }
    lo = Math.min(lo, Math.max(-REACH, r0 - 0.5)); hi = Math.max(hi, Math.min(REACH, r1 + 0.5));
  }
  if (peeked) for (const h of modelsAt(ctx, d)) for (const o of h.object?.children ?? []) {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.geometry.index || Array.isArray(m.material) || outerKind(m) === null) continue;
    ranges.set(m, [0, m.geometry.index.count]);
    if (!outer.includes(m) && !hidden) outer.push(m);
  }
  const rise = askRise(ctx, d, f, ask);
  if (swung) yield* askLift(d, load, f, rise);
  const R: Region = { a0: -BEHIND - 1.5, a1: far + 0.3, s0: lo, s1: hi, y0: lowest(rise, -0.3), y1: 5 };

  load.group.updateMatrixWorld(true);
  const off = new Set<THREE.Object3D>();
  for (const q of d.spec.levels) { const n = load.nodes.get(q.level); if (n && !levels.includes(q)) off.add(n); }
  let leaves = swung ? null : find(load.group, say.node) ?? null;
  const taken = new Set<THREE.Object3D>(swung?.meshes ?? []);
  const leafMeshes = leaves ? meshesUnder(leaves) : [];
  const leafSoup = leaves ? yield* gather(leafMeshes, f, { a0: -2, a1: 2, s0: -4, s1: 4, y0: -1, y1: 5 }, innerKind) : null;
  yield;
  const inner = meshesUnder(load.group, (o) => off.has(o) || o === leaves || o.name.startsWith('hinge:') || isLeaf(o) || !!o.userData.walkinSill || stepsMesh(o));
  const inn = yield* gather(inner, f, { ...R, a0: -BEHIND - 1, a1: far + 1 }, (m) => ((m as THREE.InstancedMesh).isInstancedMesh ? null : innerKind(m)));
  if (ask.swung) dropWithin(inn, ask.swung, ask.swung.a - 0.3, ask.swung.a + 0.3, taken);
  yield;
  const out = yield* gatherOut(outer, f, R, ranges);
  yield;
  if (!out.n && !ask.drawn && !hidden && ctx.physics) {
    const o = worldOf(f, AHEAD, 0, 1.2), h = ctx.physics.raycast(o, { x: -f.nx, y: 0, z: -f.nz }, AHEAD + BEHIND, GROUP.static);
    if (h && h.tag?.kind !== 'interior') ask.drawn = { s: 0, a: AHEAD - h.dist, width: ask.width };
  }
  const panesIn = (o: Soup, l: number, h: number) => panesOf(o, (t) => barsOf(o, t), (t) => STANDIN_GLASS.test(o.meshes[o.src[t]].name)).filter((p) => p.clear || (p.bars > 0 && p.y0 < 3.5 && p.s0 > l + 0.02 && p.s1 < h - 0.02));
  const panes = windows ? panesIn(out, lo, hi) : [];
  yield;
  if (!ask.drawn && !modelsAt(ctx, d).length && ctx.services.landmarks?.get(d.spec.b.id)) {
    const S = ask.swung, q = landmarkDoor(out, S ? (S.s0 + S.s1) / 2 : 0, ask.width / 2, S ? S.y1 : ask.height);
    if (q) ask.facade = q;
  }
  const F = yield* fitting(ask, out, inn, leafSoup, panes);
  yield;
  const fills: Fill[] = [];
  if (windows && !hidden && F.seen && !(ask.led && ask.drawn && Math.abs(ask.drawn.s - (F.way.s0 + F.way.s1) / 2) > 0.3)) try {
    const B = bayOf(F.door), strips = missing(R, B).map(([s0, s1]) => ({ ...R, s0, s1 }));
    for (const G of strips) join(out, yield* gatherOut(outer, f, G, ranges), R);
    const coords = shellCoords(out, shellsOf(d).map((id) => ctx.services.buildings?.shell?.(id)).filter((q) => !!q));
    const more = [...(coords ? shellLights(out, coords, B) : []), ...bodyLights(out, B, (t) => { const k = surfaceAt(out, t); return k === GLAZED || k === SURFACES.glass || k === SURFACES.curtain; })];
    const P = strips.length ? panesIn(out, -Infinity, Infinity) : panes;
    if (more.length || P.length) {
      for (const G of strips) join(inn, yield* gather(inner, f, { ...G, a0: -BEHIND - 1, a1: far + 1 }, (m) => ((m as THREE.InstancedMesh).isInstancedMesh ? null : innerKind(m))), R);
      F.windows.push(...(yield* bayWindows(ask, F, out, inn, P, more, fills)));
    }
  } catch (e) { console.warn('[walkin] bay', e); }
  yield;
  let framed: Framed | null = null;
  const clean = !hidden && !ctx.config?.capture && cleanAt(d);
  if (clean) reachOut(F, out, rise);
  if (!hidden) try { const own = new Set(swung?.own ?? []); framed = yield* frameFor({ ctx, d, load, f, ask, rise, out, inn, inner, modelled, ids: shellsOf(d), skip: (m) => own.has(m), kind: innerKind }, F); } catch (e) { console.warn('[walkin] frame', e); }

  const others: Site['others'] = [];
  if (windows && !hidden) {
    const fronts: Axes[] = [];
    const near = d.spec.windows.filter((w) => w.level === level.level && w.n && -(w.n[0] * f.nx + w.n[1] * f.nz) < 0.97 && -(w.n[0] * f.nx + w.n[1] * f.nz) > -0.3)
      .map((w) => ({ w, r: Math.hypot(w.at[0] - f.x, w.at[1] - f.z) - w.w / 2 })).filter((q) => q.r < 6).sort((p, q) => p.r - q.r);
    for (const { w } of near) {
      const nx = -w.n![0], nz = -w.n![1];
      if (fronts.length < 2 && !fronts.some((g) => g.nx * nx + g.nz * nz > 0.97)) fronts.push({ x: w.at[0], y: f.y, z: w.at[1], nx, nz });
    }
    for (const g of fronts) {
      const A: Asked = { width: 1, height: 2, windows: windowsOn(g, 7), roomy: roomyOn(g) };
      if (!A.windows.length) continue;
      const G: Region = { a0: -2.5, a1: 2, s0: Math.min(...A.windows.map((w) => w.s0)) - 0.5, s1: Math.max(...A.windows.map((w) => w.s1)) + 0.5, y0: -0.3, y1: 5 };
      const o = yield* gatherOut(outer, g, G, ranges);
      const P = panesIn(o, G.s0, G.s1);
      if (!P.length) continue;
      const i = yield* gather(inner, g, G, (m) => ((m as THREE.InstancedMesh).isInstancedMesh ? null : innerKind(m)));
      for (const hole of yield* fitFront(A, o, i, P)) others.push({ axes: g, hole });
      yield;
    }
  }

  if (!F.leaved) leaves = null;
  const a0 = F.inner - 0.4, a1 = Math.max(F.inner, F.door.front) + 0.4;
  const gone = swung ? new Map<THREE.BufferGeometry, Blank>() : blanksIn(inn, F.way, a0, a1, () => true);
  if (!leaves && leafSoup) blanksIn(leafSoup, F.way, a0, a1, () => true, gone);
  const left = swung ? 0 : covered(inn, F.way, a0, a1, gone) + (!leaves && leafSoup ? covered(leafSoup, F.way, a0, a1, gone) : 0);
  const outside = trimmed ? [] : yield* outdoors(d, load, f, F, level, levels, peek ?? [], (o) => o === leaves || isLeaf(o) || o.name.startsWith('hinge:') || !!o.userData.walkinSill || stepsMesh(o));

  let lined: Lining | null = null;
  const under = underFor(rise, F, f) ?? (clean && F.meet !== undefined ? { foot: F.meet, built: false, flush: false, level: true } : undefined);
  const finish = F.leaved ? finishAt(ctx, d) : undefined;
  const gapOver = F.leaved && F.foot !== undefined && F.head !== undefined && F.way.y1 - F.head >= 0.06 && F.door.front - F.door.back <= 0.01;
  const low = under ?? (gapOver ? { foot: F.foot!, built: true, flush: true } : undefined);
  if (low?.flush) try { const own = new Set(swung?.own ?? []); lined = yield* lining(inner, f, F, low.foot, (m) => own.has(m), low, finish); } catch (e) { console.warn('[walkin] portal lining', e); }
  if (F.door.front - F.door.back > 0.01) {
    const p = worldOf(f, F.door.front + 0.15, (F.door.s0 + F.door.s1) / 2, 0);
    let ground = d.out.y;
    try { const g = ctx.services.world?.groundY?.(p.x, p.z, f.y + 0.5); if (typeof g === 'number' && Math.abs(g - d.out.y) < 0.5) ground = g; } catch {   }
    const own = new Set(swung?.own ?? []);
    try { lined = yield* lining(inner, f, F, under ? ground - f.y : groundBefore(F, out, ground - f.y, ctx, f), (m) => own.has(m), under, finish); } catch (e) { console.warn('[walkin] portal lining', e); }
    if (lined && lined.foot < F.door.y0) F.door.y0 = lined.foot - 0.02;
  }
  if (clean) footOn(F, out, rise);
  if (fills.length) try { const own = new Set(swung?.own ?? []); lined = yield* fillBay(inner, f, F.door, fills, lined, (m) => own.has(m)); } catch (e) { console.warn('[walkin] bay', e); }

  let r0 = Infinity, q0 = Infinity, q1 = -Infinity;
  for (const r of level.rooms) for (const [x, z] of r.room.polygon[0] ?? []) { const a = alongOf(f, x, z), s = asideOf(f, x, z); r0 = Math.min(r0, a); q0 = Math.min(q0, s); q1 = Math.max(q1, s); }
  if (!(r0 < -1)) { r0 = -8; q0 = -4; q1 = 4; }
  const room = { a0: Math.max(r0, -30), a1: Math.max(F.door.front, F.inner) + 0.5, s0: Math.min(q0, F.door.s0 - 0.5), s1: Math.max(q1, F.door.s1 + 0.5), y0: f.y + Math.min(0, F.foot ?? 0), y1: Math.max(level.y + level.h, f.y + F.door.y1 + 0.2) };
  const color = new THREE.Color(/^#[0-9a-f]{3,8}$/i.test(say.color) ? say.color : '#6b6660');
  return { axes: f, fit: F, others, level, levels, leaves, swung, lining: lined, framed, blanks: [...gone.values()], outside, shut: left > 0.3, room, color, pair: (swung ? swung.leaves.length : say.leaves) > 1 || F.way.s1 - F.way.s0 > 1.4, hinge: say.hinge === 'left' ? 1 : -1, of, blind: hidden };
}

function* outdoors(d: Doorway, load: Load, f: Axes, F: Fitted, level: HeroLevel, levels: HeroLevel[], peek: readonly Peeked[], skip: (o: THREE.Object3D) => boolean): Steps<Cut[]> {
  const door = F.inner;
  const frontOf = (l: HeroLevel) => {
    const rings = l.rooms.map((r) => ringIn(f, r.room.polygon[0] ?? []));
    const spans: Span[] = [];
    for (const w of d.spec.windows) {
      if (w.level !== l.level || !w.n || -(w.n[0] * f.nx + w.n[1] * f.nz) < 0.95) continue;
      const s = asideOf(f, ...w.at);
      spans.push({ s0: s - w.w / 2, s1: s + w.w / 2, a: alongOf(f, ...w.at) });
    }
    if (l === level) {
      for (const o of peek) if (o.n[0] * f.nx + o.n[1] * f.nz > 0.95) { const s = asideOf(f, o.c[0], o.c[2]); spans.push({ s0: s - o.hw, s1: s + o.hw, a: alongOf(f, o.c[0], o.c[2]) }); }
      for (const h of F.windows) spans.push({ s0: h.s0, s1: h.s1, a: h.front });
      spans.push({ s0: F.way.s0, s1: F.way.s1, a: door, door: true });
    }
    return new Front(rings, spans, door);
  };
  const fronts = [...levels].sort((a, b) => a.y - b.y).map((l) => ({ y: l.y - f.y - 0.3, front: frontOf(l) }));
  if (!fronts.length) return [];
  const frontAt = (y: number) => { let q = fronts[0]; for (const p of fronts) if (y >= p.y) q = p; return q.front; };
  const off = new Set<THREE.Object3D>();
  for (const q of d.spec.levels) { const n = load.nodes.get(q.level); if (n && !levels.includes(q)) off.add(n); }
  const on = new Set<THREE.Object3D>(levels.flatMap((q) => load.nodes.get(q.level) ?? []));
  const list: THREE.Mesh[] = [];
  const walk = (o: THREE.Object3D) => {
    if (off.has(o) || skip(o) || (!o.visible && o !== load.group && !on.has(o))) return;
    if (readable(o) && o.name !== 'casters') list.push(o);
    for (const c of o.children) walk(c);
  };
  walk(load.group);
  return yield* outdoor(list, f, frontAt, fronts[0].front.from, wholeOf);
}
