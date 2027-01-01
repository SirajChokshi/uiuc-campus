
import * as THREE from 'three/webgpu';
import type { Ctx } from '../../../core/types.ts';
import type {} from '../../buildings/api.ts';
import type {} from '../../landmarks/api.ts';
import type { Carve } from '../carve.ts';
import { clearingOf } from '../clearing.ts';
import type { Load } from '../hero.ts';
import type { Steps } from '../hero-pace.ts';
import { fittingOf } from '../hero-site.ts';
import { lower } from './walkin-dh-ground-slot.ts';
import type { Crossing, Doorway, WalkIn } from './walkin-api.ts';
import { flights } from './walkin-dh-view-hook.ts';
import { entryOf, type Opening } from './walkin-leaf.ts';
import { hintOf, obj, recordOf, str } from './walkin-leaf-hint.ts';
import { bare, like } from './walkin-sill-build.ts';
import { fit, reachOf, type Fill, type Hole, type Quad } from './walkin-sill-fit.ts';
import { gather, GLASS, INNER, OUTER, placed, plain, reaches, Soup, toFrame, toWorld, worldBox, type Frame, type Region, type Src } from './walkin-sill-probe.ts';

type Any = any;
const fin = (...v: unknown[]) => v.every((n) => typeof n === 'number' && Number.isFinite(n));

export interface Shown {
  door: Doorway; load: Load;
  key: string;
  of: object;
  cut?: { x: number; z: number; nx: number; nz: number; s0: number; s1: number; lo: number; hi: number; back: number; front: number };
  split?: { back: number; lined: boolean };
  inside: boolean;
  own?: THREE.Object3D | null;
  on: boolean;
}

export function shownBy(w: WalkIn): Shown | null {
  const sh = (w as { shell?: Any }).shell;
  if (!sh) return null;
  const j = sh.job, D = j?.shape?.door;
  if (j?.door && j.load && D && fin(D.x, D.z, D.nx, D.nz, D.s0, D.s1, D.lo, D.hi, D.back, D.front)) {
    const N = sh.now;
    if (N?.away) return null;
    return { door: j.door, load: j.load, of: j, key: `${N?.key ?? N?.mode ?? 0}`, cut: { ...D }, inside: !!N?.inside, own: j.reveal ?? null, on: true };
  }
  const site = sh.view ? sh.site : undefined, c: Crossing | null = w.now;
  if (site?.fit?.door && site.axes && c) {
    const A = site.axes, H = site.fit.door, inside = !!sh.inside;
    if (!fin(A.x, A.y, A.z, A.nx, A.nz, H.s0, H.s1, H.y0, H.y1, H.front, H.back)) return null;
    const lined = !inside && H.front - H.back > 0.01;
    return {
      door: c.door, load: c.load, of: site, key: inside ? 'in' : 'out',
      cut: { x: A.x, z: A.z, nx: A.nx, nz: A.nz, s0: H.s0, s1: H.s1, lo: A.y + H.y0, hi: A.y + H.y1, back: H.back - 0.4, front: H.front + Math.max(0, H.cut ?? 0) },
      split: inside ? undefined : { back: H.back, lined: lined || !!site.framed }, inside,
      on: inside || ((sh.opened ?? 1) > 0 && (sh.shown ?? 1) > 0.5),
    };
  }
  if ('job' in sh || sh.view) return null;
  if (c && !c.inside && c.load.group.parent) return { door: c.door, load: c.load, of: c.load, key: 'any', inside: false, on: true };
  return null;
}

const GLASSY = /glass|glaz|window|(^|_)panes?(_|$|\d)/i, NOT_GLASS = /decal|vinyl|poster|sticker|neon|print|frost|opaque|spandrel|mirror|stained|rail|frame|block|ware|bottle/i;
const SKIP = /^(shadow|caster)|:taken$|decal|grime|glow|neon|halo|signage-signs|building-signs|signage-fixture-prop|foliage|leaves|plant|flower|ivy/i;
const STANDIN = /^emissive_.*(room|furn|inside|interior|goods|stock|lobby|shop|near)/i;

function kindOf(m: THREE.Mesh, base: number): number {
  const mat = m.material as THREE.MeshPhysicalMaterial, n = mat.name || m.name || '';
  if (SKIP.test(m.name) || SKIP.test(mat.name) || m.name === 'contact') return -1;
  if (base === OUTER && STANDIN.test(n)) return -1;
  if (mat.transparent || mat.transmission > 0) return base === INNER || (GLASSY.test(n) && !NOT_GLASS.test(n)) ? base | GLASS : -1;
  if (mat.alphaTest > 0 || mat.alphaHash || mat.alphaToCoverage) return -1;
  return GLASSY.test(n) && !NOT_GLASS.test(n) && !m.userData.glazing ? base | GLASS : base;
}

function under(o: THREE.Object3D, base: number, box: THREE.Box3, out: Src[], skip?: (o: THREE.Object3D) => boolean) {
  if (!o.visible || skip?.(o)) return;
  if (plain(o)) {
    const kind = kindOf(o, base);
    if (kind >= 0) { const M = placed(o); if (reaches(o, M, box)) out.push({ mesh: o, kind, M }); }
  }
  for (const c of o.children) under(c, base, box, out, skip);
}

const clears = new WeakMap<object, Carve | null>();
const inRing = (r: readonly (readonly number[])[], x: number, z: number) => {
  for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length]; if ((b[0] - a[0]) * (z - a[1]) - (b[1] - a[1]) * (x - a[0]) < 0) return false; }
  return true;
};
function groundOf(ctx: Ctx, sh: Shown, f: Frame) {
  const W = ctx.services.world, spec = sh.door.spec;
  if (!W?.groundY && !ctx.geo) return undefined;
  let C = (sh.of as { clear?: Carve | null }).clear;
  if (C === undefined || (sh.of as { clear?: unknown }).clear === undefined || sh.inside) {
    const lowered = lower.bare?.(spec);
    if (lowered || !clears.has(spec)) { const F = fittingOf(spec) ?? lowered; let c: Carve | null = null; try { c = F ? clearingOf(spec, F) : null; } catch { c = null; } clears.set(spec, c); }
    C = clears.get(spec) ?? null;
  }
  const near = C ? [...C.prisms, ...C.zones.flatMap((z) => z.prisms)].filter((q) => q.box.x1 > f.x - 4 && q.box.x0 < f.x + 4 && q.box.z1 > f.z - 4 && q.box.z0 < f.z + 4) : [];
  return (s: number, a: number) => {
    const p = toWorld(f, s, 0, a), y = W?.groundY ? W.groundY(p.x, p.z, f.y) : ctx.geo.height(p.x, p.z);
    for (const q of near) if (y >= q.lo && y <= q.hi && p.x >= q.box.x0 && p.x <= q.box.x1 && p.z >= q.box.z0 && p.z <= q.box.z1 && inRing(q.ring, p.x, p.z)) return NaN;
    return y - f.y;
  };
}

function outside(ctx: Ctx, d: Doorway, box: THREE.Box3): Src[] {
  const out: Src[] = [], S = ctx.services, ids = [d.spec.b.id, ...(fittingOf(d.spec)?.joined ?? [])];
  const models = new Set<THREE.Object3D>();
  for (const h of S.heroes?.list ?? []) if (h.object && (ids.some((i) => S.heroes!.get(i) === h) || (h.spec.inset && ids.includes(h.spec.inset.building)) || (h as Any).ids?.some?.((i: string) => ids.includes(i)))) models.add(h.object);
  for (const m of models) { let top = m; let vis = true; for (; top.parent; top = top.parent) vis &&= top.visible; if (vis) under(m, OUTER, box, out); }
  const shells = ids.map((i) => S.buildings?.shell?.(i)).filter((q) => !!q);
  for (const c of ctx.scene.children) {
    if (!c.visible) continue;
    const n = c.name;
    if (n.startsWith('buildings:')) {
      if (!shells.length && models.size) continue;
      for (const o of c.children) {
        if (!o.visible || !plain(o)) continue;
        const mine = shells.filter((q) => q.index === o.geometry.index?.array);
        if (!mine.length && shells.length && !o.userData.walkinCarve) continue;
        const M = placed(o);
        if (!reaches(o, M, box)) continue;
        if (mine.length) for (const q of mine) out.push({ mesh: o, kind: OUTER, M, from: q.start, to: q.end });
        else out.push({ mesh: o, kind: OUTER, M });
      }
    } else if (n.startsWith('signage:') && n !== 'signage:rooms') under(c, OUTER, box, out);
    else if (n === 'landmarks') { const l = S.landmarks?.get(d.spec.b.id), g = l && c.children.find((o) => o.name === `landmark:${l.key}`); if (g) under(g, OUTER, box, out); }
  }
  return out;
}

export interface Sill { group: THREE.Object3D[]; fill: Fill; frame: Frame; show(on: boolean): void; dispose(): void; ms: number }

export function* build(ctx: Ctx, sh: Shown, o: Opening | null): Steps<Sill | null> {
  const t0 = { ms: 0 };
  let t = performance.now();
  const lap = () => { t0.ms += performance.now() - t; };
  const d = sh.door, load = sh.load, H0 = hintOf(d);
  const f: Frame = o ? { x: o.at.x, y: o.floor, z: o.at.z, nx: o.nx, nz: o.nz } : { x: H0.x, y: H0.y, z: H0.z, nx: H0.nx, nz: H0.nz };
  const hw = o ? o.width / 2 : Math.min(H0.width, 3) / 2, top = o ? o.height : H0.height;
  const H: Hole = { hw, top, s0: -hw, s1: hw, hi: top, back: -0.4, front: 0.4, ground: groundOf(ctx, sh, f) };
  const C = sh.cut;
  if (C && C.nx * f.nx + C.nz * f.nz > 0.95) {
    const [cs, , ca] = toFrame(f, C.x, f.y, C.z);
    H.s0 = cs + C.s0; H.s1 = cs + C.s1; H.hi = C.hi - f.y; H.back = ca + C.back; H.front = Math.max(0.1, ca + C.front);
    if (sh.split) { H.front = 0; H.ground = undefined; }
  }
  const { a0, a1 } = reachOf(H), R: Region = [-hw - 0.7, -1.2, a0, hw + 0.7, top + 0.7, a1], box = worldBox(f, R), deep: Region = [R[0], R[1], -1.6, R[3], R[4], R[5]], innerBox = worldBox(f, deep);

  const e = o ? entryOf(d, load) : null, gone = new Map<THREE.Mesh, { g: THREE.BufferGeometry; set: Set<number> }>();
  if (e?.found) for (const [s, set] of e.found.gone) gone.set(s.mesh, { g: s.g, set });
  const inner: Src[] = [];
  const skip = (q: THREE.Object3D) => !!q.userData.walkinLeaf || !!q.userData.walkinSill || q.name.startsWith('hinge:');
  for (const c of load.group.children) under(c, INNER, innerBox, inner, skip);
  lap(); yield; t = performance.now();
  const outer = sh.split ? [] : outside(ctx, d, box);
  if (sh.own?.parent && plain(sh.own)) outer.push({ mesh: sh.own, kind: OUTER, M: placed(sh.own) });
  lap(); yield; t = performance.now();

  const S = new Soup();
  const timed = function* (s: Steps): Steps { for (;;) { const r = s.next(); if (r.done) return; lap(); yield; t = performance.now(); } };
  yield* timed(gather(S, inner, f, deep, (s) => {
    const q = gone.get(s.mesh);
    if (!q) return undefined;
    return s.mesh.geometry === q.g ? (_v, i) => !q.set.has(i / 3) : undefined;
  }));
  yield* timed(gather(S, outer, f, R));
  if (!S.n) return null;
  const g = fit(S, H);
  let F: Fill;
  for (;;) { const r = g.next(); if (r.done) { F = r.value; break; } lap(); yield; t = performance.now(); }
  for (const q of flights.values()) if (q.risers.length && q.nx * f.nx + q.nz * f.nz > 0.8) {
    const [s, , a] = toFrame(f, q.x, f.y, q.z);
    if (Math.abs(s) < Math.max(1, q.width / 2) && Math.abs(a) < 3) { F.sill = []; F.spans = []; break; }
  }
  if (sh.split) {
    F.lining = [];
    F.gaps = F.gaps.filter((q) => {
      q.width = Math.min(q.width, q.side === 'left' ? -hw - H.s0 : q.side === 'right' ? H.s1 - hw : H.hi - top);
      if (q.width < 0.02 || sh.split!.lined) return false;
      const a = (q.a0 = q.a1 = -0.01), w = q.width;
      if (q.side === 'head') F.lining.push({ n: [0, 0, 1], p: [[-hw - 0.1, top, a], [hw + 0.1, top, a], [hw + 0.1, top + w, a], [-hw - 0.1, top + w, a]] });
      else { const k = q.side === 'left' ? -1 : 1; F.lining.push({ n: [0, 0, 1], p: [[k * hw, 0, a], [k * (hw + w), 0, a], [k * (hw + w), top, a], [k * hw, top, a]] }); }
      return true;
    });
  }
  if (!F.sill.length && !F.lining.length) return { group: [], fill: F, frame: f, show() {}, dispose() {}, ms: t0.ms };

  const made: { m: THREE.Mesh; parent: THREE.Object3D; src?: THREE.Mesh }[] = [];
  const p = recordOf(d).portal, said = str(obj(p.frame).color) || str(p.color), tint = /^#[0-9a-f]{6}$/i.test(said) ? said : '#5c5853';
  const add = (quads: Quad[], donor: number, name: string, color: string) => {
    if (!quads.length) return;
    const L = like(S, donor, f, quads, name);
    if (L?.src.parent) { made.push({ m: L.mesh, parent: L.src.parent, src: L.src }); return; }
    const m = bare(f, quads, name, color)!;
    m.position.sub(new THREE.Vector3().setFromMatrixPosition(placed(load.group)));
    made.push({ m, parent: load.group });
  };
  add(F.sill, F.floorLike >= 0 ? F.floorLike : F.jambLike, 'floor', '#6d6a66');
  add(F.lining, F.jambLike >= 0 ? F.jambLike : F.floorLike, 'jamb', tint);
  lap();
  let on = false;
  return {
    group: made.map((q) => q.m), fill: F, frame: f, ms: t0.ms,
    show(v) {
      if (v) for (const q of made) if (q.src && q.m.material !== q.src.material) q.m.material = q.src.material;
      if (v === on) return;
      on = v;
      for (const q of made) { if (v) { q.parent.add(q.m); q.m.updateMatrixWorld(true); } else q.m.removeFromParent(); }
    },
    dispose() { for (const q of made) { q.m.removeFromParent(); q.m.geometry.dispose(); } made.length = 0; },
  };
}
