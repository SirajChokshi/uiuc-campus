
import * as THREE from 'three/webgpu';
import { yawForward } from '../../../core/geo.ts';
import type { Ctx } from '../../../core/types.ts';
import type { BuildingShell } from '../../buildings/api.ts';
import type { Load } from '../hero.ts';
import type { Steps } from '../hero-pace.ts';
import type { Doorway } from './walkin-api.ts';
import { Breach } from './walkin-dh-frame-cut.ts';
import { opens } from './walkin-bay.ts';
import { FILL, LEAF, TRIM, UNKNOWN, WALL, archOf, headAt, maskOf, outerOf, planning, ringOf, type Outer, type Plan, type Seek } from './walkin-dh-frame-fit.ts';
import { hangIn, type Span } from './walkin-dh-frame-leaf.ts';
import { GRAIN_M, GRAIN_MEAN, grainOf } from './walkin-dh-look-grain.ts';
import type { Face, Family, P3 } from './walkin-dh-look-shape.ts';
import { lender, lenderAt, lends, meanOf, type Donor } from './walkin-dh-look-survey.ts';
import { Light, laying, own as made, settle, wear, type Made } from './walkin-dh-look-wear.ts';
import { knowOf } from './walkin-dh-look.ts';
import { floorUnder, takers, type Rise } from './walkin-dh-open.ts';
import { reworked } from './walkin-dh-union-hook.ts';
import { cleanAt } from './walkin-rest-authored-sill.ts';
import { entryOf } from './walkin-leaf.ts';
import { obj, recordOf, str } from './walkin-leaf-hint.ts';
import type { Found } from './walkin-leaf-find.ts';
import { MASK_H, MASK_W, type Asked, type Fitted } from './walkin-portal-fit.ts';
import { alongOf, asideOf, gather, worldOf, type Axes, type Kind, type Soup } from './walkin-portal-scan.ts';
import { Depths, INNER, Soup as Near, gather as gatherNear, placed, plain, reaches, worldBox, type Region, type Src } from './walkin-sill-probe.ts';

type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;

const SHELL_FILL = new Set([13, 42]), SHELL_LEAF = 17, SHELL_TRIM = new Set([0, 11, 14, 16, 18]);
const MARK_FILL = new Set([8, 18]), MARK_LEAF = 9, MARK_TRIM = new Set([0, 7, 16]);
const FILLS = /glass|glaz|window|pane/i, LEAVES = /(^|_)(door|leaf|leaves)($|_|s)/i, WALLS = /brick|stone|lime|stucco|conc|ashlar|masonry|granite|render|siding|clad|wall/i;
const RAW = /backing|void|filler|placeholder|unfinished|occlu|blocker|shell_out|outside|exterior|(^|_)out(brick|stone|side)|roof|underside|blackout/i;

const vert = (m: THREE.Mesh, at: number) => (m.geometry.index ? m.geometry.index.array[at] : at);
const markOf = (s: Attr, v: number) => Math.round(s.normalized ? s.getX(v) * (32767 / 1024) : s.getX(v));

export function kindsOf(S: Soup, shells: readonly BuildingShell[]): (t: number) => number {
  const per = S.meshes.map((m): ((v: number) => number) | number => {
    const g = m.geometry, T = g?.attributes?.aTint as Attr | undefined, K = g?.attributes?.srf as Attr | undefined;
    if (T && g.attributes.aFace) {
      const sh = shells.find((q) => q.index === g.index?.array), A = T.array as Uint8Array;
      return (v) => {
        const l = A[v * 4 + 3];
        if (l === SHELL_LEAF) return LEAF;
        if (SHELL_FILL.has(l)) return FILL;
        const w = sh?.windows(v);
        if (w && w.sill < 0.05 && w.height > w.floorH - 0.15) return FILL;
        if (w === null) return TRIM;
        const c = sh?.cladding(v);
        if (c === 'trim' || c === 'none' || (!c && SHELL_TRIM.has(l))) return TRIM;
        return WALL;
      };
    }
    if (K?.itemSize === 4 && g.attributes.color) return (v) => { const k = markOf(K, v); return MARK_FILL.has(k) ? FILL : k === MARK_LEAF ? LEAF : MARK_TRIM.has(k) ? TRIM : WALL; };
    const n = (m.material as THREE.Material)?.name || m.name || '';
    return WALLS.test(n) ? WALL : FILLS.test(n) ? FILL : LEAVES.test(n) ? LEAF : UNKNOWN;
  });
  return (t) => { const p = per[S.src[t]]; return typeof p === 'number' ? p : p ? p(vert(S.meshes[S.src[t]], S.at[t])) : UNKNOWN; };
}

function toneOf(S: Soup, t: number): THREE.Color | null {
  const m = t >= 0 ? S.meshes[S.src[t]] : undefined;
  if (!m?.geometry) return null;
  const g = m.geometry, v = vert(m, S.at[t]), T = g.attributes.aTint as Attr | undefined, C = g.attributes.color as Attr | undefined, mat = m.material as THREE.MeshStandardMaterial;
  if (T) {
    const A = T.array as Uint8Array, c = new THREE.Color().setRGB((A[v * 4] / 255) ** 2.2, (A[v * 4 + 1] / 255) ** 2.2, (A[v * 4 + 2] / 255) ** 2.2);
    const g = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
    return c.lerp(new THREE.Color(g, g, g), 0.5).multiplyScalar(0.6);
  }
  const c = new THREE.Color(1, 1, 1);
  if (g.attributes.srf && C) return c.setRGB(C.getX(v), C.getY(v), C.getZ(v));
  if (!mat?.color) return null;
  if (mat.map) { const k = meanOf(mat.map); if (!k) return null; c.copy(k); }
  c.multiply(mat.color);
  if (C && mat.vertexColors) c.multiply(new THREE.Color(C.getX(v), C.getY(v), C.getZ(v)));
  return c;
}

function stuffOf(S: Soup, O: Outer | null, shells: readonly BuildingShell[]): Family {
  const m = O && O.jamb >= 0 ? S.meshes[S.src[O.jamb]] : undefined;
  if (!m?.geometry) return 'stone';
  const g = m.geometry, v = vert(m, S.at[O!.jamb]);
  const sh = g.attributes.aTint ? shells.find((q) => q.index === g.index?.array) : undefined;
  if (sh) { const c = sh.cladding(v); return c === 'brick' ? 'brick' : c === 'boards' ? 'wood' : c === 'stone' ? 'stone' : 'concrete'; }
  const K = g.attributes.srf as Attr | undefined;
  if (K?.itemSize === 4) { const k = markOf(K, v); return k === 1 ? 'brick' : k === 9 ? 'wood' : k === 2 || k === 3 ? 'stone' : 'concrete'; }
  const n = (m.material as THREE.Material).name || m.name;
  return /brick/i.test(n) ? 'brick' : /wood|oak|timber/i.test(n) ? 'wood' : /stone|lime|marb|granite/i.test(n) ? 'stone' : 'concrete';
}

function leafTris(F: Found): number[] {
  const out: number[] = [], v = new THREE.Vector3();
  for (const h of F.shares) {
    if (h.leaf < 0) continue;
    const g = h.src.g, P = g?.attributes.position as Attr | undefined, I = g?.index?.array;
    if (!P?.array?.length || (g.index && !I?.length)) continue;
    const M = placed(h.src.mesh);
    for (const t of h.tris) for (let c = 0; c < 3; c++) {
      v.fromBufferAttribute(P, I ? I[t * 3 + c] : t * 3 + c).applyMatrix4(M);
      out.push(asideOf(F.f, v.x, v.z), v.y - F.f.y, alongOf(F.f, v.x, v.z));
    }
  }
  return out;
}

const hex = (s: string) => (/^#[0-9a-f]{6}$/i.test(s) ? new THREE.Color(s) : null);

function recordAt(ctx: Ctx, d: Doorway, f: Axes, ask: Asked, modelled: boolean): { rec?: Seek['rec']; tone?: THREE.Color } {
  const box = (x: number, y: number, z: number, w: number, h: number) => { const s = asideOf(f, x, z); return { s0: s - w / 2, s1: s + w / 2, y0: y - f.y, y1: y - f.y + h, a: alongOf(f, x, z), sure: true }; };
  try {
    if (!modelled) {
      const q = ctx.services.buildings?.drawnDoor?.(d.spec.b.id, d.door.at, d.exit.at.at);
      if (q && q.leaf !== 'overhead') {
        const [nx, nz] = yawForward(q.yaw);
        if (nx * f.nx + nz * f.nz > 0.9) return { rec: box(q.at[0], q.y, q.at[1], q.width, q.height), tone: q.color !== undefined ? new THREE.Color(q.color) : undefined };
      }
    } else {
      const o = takers.outer?.(d);
      if (o && o.y !== undefined && o.width && o.height) return { rec: { ...box(o.x, o.y, o.z, o.width, o.height), sure: true, held: true } };
    }
  } catch {   }
  const q = ask.drawn;
  return q ? { rec: { s0: q.s - q.width / 2, s1: q.s + q.width / 2, y0: 0, y1: ask.height, a: q.a } } : {};
}

export function revealOf(P: Plan, low: number): Face[] {
  const r = ringOf(P.O, 0.004, low, 24), out: Face[] = [];
  const path = [r[0], ...r.slice(2).reverse(), r[1]];
  for (let i = 0; i + 1 < path.length; i++) {
    const [s0, y0] = path[i], [s1, y1] = path[i + 1], ds = s1 - s0, dy = y1 - y0, l = Math.hypot(ds, dy);
    if (l < 1e-4) continue;
    out.push({ slot: 'cheek', p: [[s0, y0, P.l0], [s1, y1, P.l0], [s1, y1, P.l1], [s0, y0, P.l1]], n: [dy / l, -ds / l, 0], k: [0.62, 0.62, 0.9, 0.9] });
  }
  const B = P.fill;
  if (B) {
    const a = P.l1, n = 24, at = (i: number) => P.O.s0 + ((P.O.s1 - P.O.s0) * i) / n;
    const face = (s0: number, s1: number, y0: number, y1: number) => { if (s1 - s0 > 1e-3 && Math.min(y0, y1) < B.y1) out.push({ slot: 'cheek', p: [[s0, y0, a], [s1, y1, a], [s1, B.y1 + 0.01, a], [s0, B.y1 + 0.01, a]], n: [0, 0, 1], k: [0.8, 0.8, 0.95, 0.95] }); };
    for (let i = 0; i < n; i++) face(at(i), at(i + 1), headAt(P.O, at(i)), headAt(P.O, at(i + 1)));
    face(B.s0 - 0.01, P.O.s0, low, low); face(P.O.s1, B.s1 + 0.01, low, low);
  }
  return out;
}

const lum = (c: THREE.Color) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;

function* dress(A: Around, P: Plan, faces: Face[], tone: THREE.Color | null, stuff: Family): Steps<Made | null> {
  const { ctx, d, f, inner, skip } = A, O = P.O, know = knowOf(ctx, d);
  const R: Region = [O.s0 - 2.5, P.floor - 0.4, P.a0 - 3, O.s1 + 2.5, O.y1 + 1, P.l1 + 0.3], box = worldBox(f, R), list: Src[] = [];
  for (const m of inner) {
    if (skip(m) || !plain(m) || !lends(m)) continue;
    const M = placed(m);
    if (reaches(m, M, box)) list.push({ mesh: m, kind: INNER, M });
  }
  const S = new Near();
  yield* gatherNear(S, list, f, R);
  const fl = new Depths(1, 0, 2, O.s0 - 0.5, O.s1 + 0.5, P.a0 - 2.5, P.a0 - 0.2, 0.2).paint(S, 1, P.floor - 0.6, P.floor + 0.15, undefined, 0.85);
  const floor = lender(S, fl, /floor|tile|terr|conc|stone|wood|carp/i, 1, know, true);
  yield;
  const W = new Depths(2, 0, 1, O.s0 - 1.5, O.s1 + 1.5, P.floor + 0.3, O.y1 + 0.6, 0.1).paint(S, 1, P.a0 - 0.6, P.l1 + 0.2, undefined, 0.7);
  const rim = (c: number) => { const s = W.uAt(c % W.w), y = W.vAt(Math.floor(c / W.w)); return s > O.s0 - 0.3 && s < O.s1 + 0.3 && y < O.y1 + 0.3; };
  const tally = new Map<number, number>();
  for (let c = 0; c < W.tri.length; c++) { const t = W.tri[c]; if (t >= 0 && rim(c)) tally.set(S.src[t], (tally.get(S.src[t]) ?? 0) + 1); }
  const cands: Donor[] = [];
  for (const [src] of [...tally].sort((p, q) => q[1] - p[1]).slice(0, 4)) {
    const t = W.tri.find((q, c) => q >= 0 && S.src[q] === src && rim(c))!;
    cands.push(lenderAt(S, t, 2, know));
  }
  yield;
  const usable = (D: Donor) => !D.mapped || (D.tiled && !!laying(D));
  const close = (D: Donor) => !tone || !D.color || Math.hypot(D.color.r - tone.r, D.color.g - tone.g, D.color.b - tone.b) < 0.12 + 0.5 * lum(tone);
  const lamp = floor ?? cands[0] ?? null;
  const pull = (p: P3): P3 => [Math.max(O.s0 + 0.2, Math.min(O.s1 - 0.2, p[0])), Math.max(P.floor + 0.8, Math.min(O.y1 - 0.3, p[1])), Math.min(p[2], P.a0 - 0.5)];
  const pick = cands.find((D) => usable(D) && D.mapped && D.family === stuff && close(D));
  if (pick) {
    const m = wear(pick, f, faces, new Light(pick, pull), 'frame');
    if (!m.bare.length) return m;
    m.mesh.geometry.dispose();
  }
  const c = (tone ?? cands[0]?.color ?? new THREE.Color('#5c5853')).clone(), l = lum(c);
  if (l > 0.3) c.multiplyScalar(0.3 / l); else if (l < 0.025) c.lerp(new THREE.Color(0.04, 0.04, 0.04), 0.8);
  c.multiplyScalar(1 / GRAIN_MEAN);
  const g = grainOf(stuff), k = 1 / GRAIN_M[stuff];
  const q = ctx.config?.quality;
  return made(f, [{ faces, stuff: { color: c, rough: stuff === 'wood' ? 0.55 : 0.8, metal: 0, map: g.map, normal: g.normal, scale: [k, k] } }], lamp, lamp ? new Light(lamp, pull) : null, null, 'frame', q === 'high' || q === 'ultra');
}

export class Framed {
  readonly plan: Plan;
  readonly outer: Outer | null;
  private breach: Breach;
  private reveal: Made;
  private host: THREE.Object3D;
  private leaves: object | null;
  private on = false;

  constructor(plan: Plan, outer: Outer | null, breach: Breach, reveal: Made, host: THREE.Object3D, leaves: object | null, span: Span | null) {
    this.plan = plan; this.outer = outer; this.breach = breach; this.reveal = reveal; this.host = host; this.leaves = leaves;
    if (leaves) hangIn(leaves, span);
  }
  get shown() { return this.on; }
  get cut() { return this.breach.count; }
  get wears() { return (this.reveal.mesh.material as THREE.Material).name; }

  set(on: boolean, more?: () => Iterable<THREE.Mesh>) {
    if (on && more) this.breach.also(more());
    this.breach.set(on);
    const { mesh, src } = this.reveal;
    if (on && src && !this.reveal.own && mesh.material !== src.material) mesh.material = src.material;
    if (on === this.on) return;
    this.on = on;
    if (on) { (src?.parent ?? this.host).add(mesh); mesh.updateMatrixWorld(true); } else mesh.removeFromParent();
  }
  dispose() {
    this.set(false); this.breach.dispose();
    this.reveal.mesh.geometry.dispose(); this.reveal.own?.dispose();
    if (this.leaves) hangIn(this.leaves, null);
  }
}

export interface Around { ctx: Ctx; d: Doorway; load: Load; f: Axes; ask: Asked; rise: Rise | null; out: Soup; inn: Soup; inner: readonly THREE.Mesh[]; modelled: boolean; ids: string[]; skip: (m: THREE.Mesh) => boolean; kind: (m: THREE.Mesh) => Kind | null }

export function* frameFor(A: Around, F: Fitted): Steps<Framed | null> {
  const { ctx, d, load, f, ask, rise: R, out, inn } = A;
  if (!F.seen || !out.n || ctx.config?.capture) return null;
  const W = F.way, D = F.door;
  if (Math.min(D.s1, W.s1) - Math.max(D.s0, W.s0) < 0.5 * (W.s1 - W.s0)) return null;
  const floor = R?.risers.length ? floorUnder(R, F.inner) : W.y0;
  const head = F.head ?? R?.taken ?? W.y1;
  const shells = A.ids.map((i) => ctx.services.buildings?.shell?.(i)).filter((q): q is BuildingShell => !!q);
  const { rec, tone: said } = recordAt(ctx, d, f, ask, A.modelled);
  const O = outerOf(out, { way: W, inner: F.inner, rec, floor, kind: kindsOf(out, shells) });
  yield;
  if (!O && !F.leaved) return null;
  try { if (reworked.has(d, load)) return null; } catch {   }
  let found: Found | null = null;
  try { found = F.leaved ? entryOf(d, load)?.found ?? null : null; } catch { found = null; }
  let flat = false;
  try { flat = str(recordOf(d).portal.shape) === 'flat'; } catch {   }
  const arch = found && !flat ? archOf(leafTris(found), found.s0, found.s1) ?? undefined : undefined;
  const glass = F.windows.length ? (s: number, y: number) => F.windows.some((h) => opens(h, s, y)) : undefined;
  const G = { way: W, inner: F.inner, door: D, floor, head, glass, arch };
  let P = yield* planning(G, O, inn);
  if (!P) return null;
  if (P.cut && (W.s0 - P.O.s0 > 0.1 || P.O.s1 - W.s1 > 0.1 || P.O.y1 - head > 0.1)) {
    const deep = yield* gather(A.inner, f, { a0: P.a0 - 8, a1: P.a0 + 0.1, s0: P.O.s0 - 3.5, s1: P.O.s1 + 3.5, y0: floor - 1, y1: P.O.y1 + 3 }, (m) => ((m as THREE.InstancedMesh).isInstancedMesh ? null : A.kind(m)));
    const raw = deep.meshes.map((m) => RAW.test((m.material as THREE.Material).name || m.name));
    P = yield* planning({ ...G, deep, raw: (t) => raw[deep.src[t]] }, O, inn);
    if (!P) return null;
  }
  yield;

  const edge = D.front + D.cut;
  const deep = D.front - D.back > 0.01;
  D.s0 = P.O.s0; D.s1 = P.O.s1; D.y1 = P.O.y1;
  if (O) {
    if (deep && O.face > D.front) D.front = O.face;
    D.cut = Math.max(edge - D.front, O.face - D.front + 0.12, 0.06);
  }
  if (P.fill) { D.s0 = P.fill.s0; D.s1 = P.fill.s1; D.y1 = P.fill.y1; delete D.mask; }
  else if (P.O.arched) D.mask = maskOf(P.O, D, MASK_W, MASK_H); else delete D.mask;

  if (!P.cut) return null;
  F.framed = true;


  const low = R?.risers.length && floor > W.y0 + 0.1 && cleanAt(d) ? W.y0 - 0.05 : Math.max(floor, W.y0) + 0.03;
  const near = new Set<THREE.Mesh>();
  for (let t = 0; t < inn.n; t++) {
    const o = t * 9, T = inn.t;
    if (Math.max(T[o], T[o + 3], T[o + 6]) < P.a0 || Math.min(T[o], T[o + 3], T[o + 6]) > P.a1) continue;
    if (Math.max(T[o + 1], T[o + 4], T[o + 7]) < D.s0 || Math.min(T[o + 1], T[o + 4], T[o + 7]) > D.s1) continue;
    if (Math.max(T[o + 2], T[o + 5], T[o + 8]) < low || Math.min(T[o + 2], T[o + 5], T[o + 8]) > D.y1) continue;
    const m = inn.meshes[inn.src[t]];
    if (m) near.add(m);
  }
  const breach = new Breach(f, ringOf(P.O, 0.012, low), P.a0, P.a1, [...near]);
  yield* breach.prepare();

  let framed: THREE.Color | null = null, wooden = false;
  try { const p = recordOf(d).portal, fr = obj(p.frame); framed = hex(str(fr.color)) ?? hex(str(p.color)); wooden = /wood/.test(str(fr.material) || str(p.material)); } catch { framed = null; }
  const tone = P.own ? framed ?? said ?? null : (O && toneOf(out, O.jamb)) || said || framed;
  const stuff: Family = P.own ? (wooden ? 'wood' : 'concrete') : stuffOf(out, O, shells);
  const foot = Math.min(floor, D.y0 + 0.02) - 0.02;
  const reveal = yield* dress(A, P, revealOf(P, foot), tone, stuff);
  if (!reveal) { breach.dispose(); return null; }
  if (!reveal.src) settle(reveal, f, [...near].find((m) => m.parent && !(m as THREE.InstancedMesh).isInstancedMesh));
  reveal.mesh.name = 'walkin-line:frame';
  reveal.mesh.userData = { walkinSill: true, walkinRest: true, noOcclude: true };

  const c = worldOf(f, F.inner, (P.O.s0 + P.O.s1) / 2, 0);
  return new Framed(P, O, breach, reveal, load.group, found, O && !P.own ? { x: c.x, z: c.z, width: P.O.s1 - P.O.s0, foot: f.y + floor, head: f.y + P.head } : null);
}
