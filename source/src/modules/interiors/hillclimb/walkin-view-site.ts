
import * as THREE from 'three/webgpu';
import { yawForward } from '../../../core/geo.ts';
import { GROUP } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import { inPoly, inRect } from '../geom.ts';
import type { Load } from '../hero.ts';
import type { Steps } from '../hero-pace.ts';
import { fittingOf } from '../hero-site.ts';
import { levelOf, type HeroLevel } from '../hero-spec.ts';
import type { Doorway } from './walkin-api.ts';
import { AHEAD, BEHIND, fitting, type Asked, type Box, type Fitted, type Hole } from './walkin-portal-fit.ts';
import { lining, type Lining } from './walkin-portal-line.ts';
import { isLeaf, surveyKit, wholeOf, type ClearBox, type Swung } from './walkin-portal-peers.ts';
import { CLEAR, HUNG, SOLID, Soup, alongOf, asideOf, gather, readable, worldOf, type Axes, type Kind, type Region } from './walkin-portal-scan.ts';
import { Front, outdoor, ringIn, type Cut, type Span } from './walkin-portal-trim.ts';
import type { Any } from './walkin-view-door.ts';

export type BakedHole = Hole & { parts?: (Box & { bars: number })[]; shape?: (Box & { bars: number })[] };
export interface BakedDoor {
  axes: Axes; modelled?: boolean; peeked?: boolean;
  fit?: Omit<Fitted, 'door' | 'windows'> & { door: BakedHole; windows: BakedHole[]; shut?: boolean; pair?: boolean; hinge?: number; color?: string; room?: Region };
  others?: { axes: Axes; hole: BakedHole }[]; ground?: number;
  leaf?: unknown;
}

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
const list = (v: unknown): Obj[] => (Array.isArray(v) ? v.map(obj) : []);
const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

const REACH = 9;

const seeThrough = (mat: THREE.Material) => { const m = mat as THREE.MeshPhysicalNodeMaterial; return m.transparent || m.transmission > 0 || !!m.transmissionNode; };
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
  shut: boolean;
  room: { a0: number; a1: number; s0: number; s1: number; y0: number; y1: number };
  color: THREE.Color; pair: boolean; hinge: number;
  seen: boolean;
  baked: BakedDoor | null;
}

function drawnDoor(ctx: Ctx, d: Doorway, f: Axes): Asked['drawn'] {
  const S: Any = ctx.services, ids = shellsOf(d), led = d.how === 'lead', wide = led ? 2.6 : 1.3, deep = led ? 3.2 : AHEAD;
  let best: Asked['drawn'], score = led ? 4 : 2.5;
  const offer = (at: readonly number[], yaw: number, width: number, bonus = 0) => {
    const [fx, fz] = yawForward(yaw), a = alongOf(f, at[0], at[1]), s = asideOf(f, at[0], at[1]);
    if (fx * f.nx + fz * f.nz < (led ? 0.8 : 0.95) || a < -BEHIND || a > deep || Math.abs(s) > wide || width < 0.5) return;
    const k = Math.abs(s) + Math.abs(a) * 0.3 - bonus;
    if (k < score) { score = k; best = { s, a, width }; }
  };
  if (led && surveyKit) try {
    const q = surveyDoor(ctx, d);
    if (q && q.source !== 'record' && !q.outside.ways?.length) offer(q.outside.at, q.outside.yaw, q.outside.width ?? d.width, 1);
  } catch {   }
  try {
    for (const id of ids) for (const q of S.signage?.forBuilding?.(id) ?? []) {
      if (q.center && Math.hypot(q.center[0] - f.x, q.center[1] - f.z) > q.width / 2 + 12) continue;
      const o = q.drawnDoor;
      if (o?.drawn) offer(o.at, o.yaw, o.width);
    }
    if (!best && !S.heroes?.get?.(d.spec.b.id)) { const l = S.buildings?.drawnLeaves?.(d.spec.b.id, d.door.at, d.exit.at.at); if (l) offer(l.at, l.yaw, l.width); }
  } catch {   }
  return best;
}
const surveyDoor = (ctx: Ctx, d: Doorway) => surveyKit!.surveyDoor(ctx, d.spec, d.exit, d.door);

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
    if (!m || !g?.index || m.isInstancedMesh || g.userData.saved || g.userData.ranges) continue;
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

const GUESS = 0.35;

export const sameDoor = (B: BakedDoor | null | undefined, d: Doorway): B is BakedDoor & { fit: NonNullable<BakedDoor['fit']> } =>
  !!B?.fit && B.axes.nx * d.nx + B.axes.nz * d.nz > 0.99 && Math.hypot(B.axes.x - d.at.x, B.axes.z - d.at.z) < 1.5 && Math.abs(B.axes.y - d.at.y) < 1;

export function* survey(ctx: Ctx, d: Doorway, load: Load, windows: boolean, swung: Swung | null = null, clear: ClearBox | null = null, baked: BakedDoor | null = null): Steps<Site> {
  const B = sameDoor(baked, d) ? baked : null, K = B?.fit ?? null;
  const f: Axes = B ? { ...B.axes } : axesOf(d);
  if (!B && swung && swung.nx * f.nx + swung.nz * f.nz < 0.999) { f.nx = swung.nx; f.nz = swung.nz; }
  const hidden = !!ctx.services.buildings?.isHidden?.(d.spec.b.id);
  const say = declared(d), level = levelOf(d.spec, d.exit.at.level) ?? d.spec.levels[0], levels = levelsWith(d, level);
  const ask: Asked = { width: Math.max(0.8, Math.min(say.width, 4)), height: say.height, drawn: K ? undefined : drawnDoor(ctx, d, f), windows: [], led: d.how === 'lead' };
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
  if (windows && !K) ask.windows = windowsOn(f, REACH);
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
  const far = K ? Math.max(AHEAD, K.door.front + 0.5) : ask.drawn ? Math.max(AHEAD, ask.drawn.a + 0.5) : AHEAD;
  if (ask.drawn) { lo = Math.min(lo, ask.drawn.s - ask.drawn.width / 2 - 1); hi = Math.max(hi, ask.drawn.s + ask.drawn.width / 2 + 1); }
  if (K) for (const b of [K.door, K.way]) { lo = Math.min(lo, b.s0 - 1); hi = Math.max(hi, b.s1 + 1); }
  yield;
  const R: Region = { a0: -BEHIND - 1.5, a1: far + 0.3, s0: lo, s1: hi, y0: -0.3, y1: 5 };

  load.group.updateMatrixWorld(true);
  const off = new Set<THREE.Object3D>();
  for (const q of d.spec.levels) { const n = load.nodes.get(q.level); if (n && !levels.includes(q)) off.add(n); }
  let leaves = swung ? null : find(load.group, say.node) ?? null;
  const taken = new Set<THREE.Object3D>(swung?.meshes ?? []);
  const leafMeshes = leaves ? meshesUnder(leaves) : [];
  const leafSoup = leaves ? yield* gather(leafMeshes, f, { a0: -2, a1: 2, s0: -4, s1: 4, y0: -1, y1: 5 }, innerKind) : null;
  yield;
  const inner = meshesUnder(load.group, (o) => off.has(o) || o === leaves || o.name.startsWith('hinge:') || isLeaf(o) || !!o.userData.walkinSill);
  const inn = yield* gather(inner, f, { ...R, a0: -BEHIND - 1, a1: far + 1 }, (m) => ((m as THREE.InstancedMesh).isInstancedMesh ? null : innerKind(m)));
  if (ask.swung) dropWithin(inn, ask.swung, ask.swung.a - 0.3, ask.swung.a + 0.3, taken);
  yield;
  let F: Fitted;
  const others: Site['others'] = [];
  if (K) {
    F = { ...K, door: { ...K.door }, way: { ...K.way }, windows: windows ? K.windows : [] };
    if (windows) others.push(...(B!.others ?? []));
  } else {
    if (!ask.drawn && !hidden && ctx.physics) {
      const o = worldOf(f, AHEAD, 0, 1.2), h = ctx.physics.raycast(o, { x: -f.nx, y: 0, z: -f.nz }, AHEAD + BEHIND, GROUP.static);
      if (h && h.tag?.kind !== 'interior') ask.drawn = { s: 0, a: AHEAD - h.dist, width: ask.width };
    }
    F = yield* fitting(ask, new Soup(), inn, leafSoup);
    F.door.cut = Math.max(F.door.cut, GUESS);
    yield;
  }

  if (!F.leaved) leaves = null;
  const a0 = F.inner - 0.4, a1 = Math.max(F.inner, F.door.front) + 0.4;
  const gone = swung ? new Map<THREE.BufferGeometry, Blank>() : blanksIn(inn, F.way, a0, a1, () => true);
  if (!leaves && leafSoup) blanksIn(leafSoup, F.way, a0, a1, () => true, gone);
  const left = swung ? 0 : covered(inn, F.way, a0, a1, gone) + (!leaves && leafSoup ? covered(leafSoup, F.way, a0, a1, gone) : 0);
  const outside = yield* outdoors(d, load, f, F, level, levels, (o) => o === leaves || isLeaf(o) || o.name.startsWith('hinge:') || !!o.userData.walkinSill);

  let lined: Lining | null = null;
  if (F.door.front - F.door.back > 0.01) {
    const p = worldOf(f, F.door.front + 0.15, (F.door.s0 + F.door.s1) / 2, 0);
    let ground = d.out.y;
    try { const g = ctx.services.world?.groundY?.(p.x, p.z, f.y + 0.5); if (typeof g === 'number' && Math.abs(g - d.out.y) < 0.5) ground = g; } catch {   }
    if (B?.ground !== undefined && Math.abs(B.ground - d.out.y) < 0.5) ground = B.ground;
    const own = new Set(swung?.own ?? []);
    try { lined = yield* lining(inner, f, F, ground - f.y, (m) => own.has(m)); } catch (e) { console.warn('[walkin] portal lining', e); }
    if (lined && lined.foot < F.door.y0) F.door.y0 = lined.foot - 0.02;
  }

  let r0 = Infinity, q0 = Infinity, q1 = -Infinity;
  for (const r of level.rooms) for (const [x, z] of r.room.polygon[0] ?? []) { const a = alongOf(f, x, z), s = asideOf(f, x, z); r0 = Math.min(r0, a); q0 = Math.min(q0, s); q1 = Math.max(q1, s); }
  if (!(r0 < -1)) { r0 = -8; q0 = -4; q1 = 4; }
  const room = K?.room ? { ...K.room } : { a0: Math.max(r0, -30), a1: Math.max(F.door.front, F.inner) + 0.5, s0: Math.min(q0, F.door.s0 - 0.5), s1: Math.max(q1, F.door.s1 + 0.5), y0: f.y, y1: Math.max(level.y + level.h, f.y + F.door.y1 + 0.2) };
  const tint = K?.color ?? say.color, color = new THREE.Color(/^#[0-9a-f]{3,8}$/i.test(tint) ? tint : '#6b6660');
  return { axes: f, fit: F, others, level, levels, leaves, swung, lining: lined, blanks: [...gone.values()], outside, shut: K?.shut && !!swung === !!B!.leaf ? true : left > 0.3, room, color, pair: K?.pair ?? ((swung ? swung.leaves.length : say.leaves) > 1 || F.way.s1 - F.way.s0 > 1.4), hinge: K?.hinge ?? (say.hinge === 'left' ? 1 : -1), seen: F.seen, baked: B };
}

function* outdoors(d: Doorway, load: Load, f: Axes, F: Fitted, level: HeroLevel, levels: HeroLevel[], skip: (o: THREE.Object3D) => boolean): Steps<Cut[]> {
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
