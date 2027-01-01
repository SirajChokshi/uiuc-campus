import type * as THREE from 'three/webgpu';
import type { Steps } from '../hero-pace.ts';
import { build, type Leaves, type More, type Report } from './walkin-dh-look.ts';
import { settle } from './walkin-dh-look-wear.ts';
import { mouths } from './walkin-dh-polish-pit.ts';
import { fillOf } from './walkin-rest-authored-plan.ts';
import { stepHooks, type Block, type Dress, type Dressed } from './walkin-dh-steps-hook.ts';
import type { Layout } from './walkin-dh-steps-plan.ts';
import type { Flight } from './walkin-dh-view-hook.ts';
import { entryOf } from './walkin-leaf.ts';
import { toWorld, type Frame } from './walkin-sill-probe.ts';

export const handed = new Map<string, { x: number; z: number; nx: number; nz: number; meshes: THREE.Mesh[]; report: Report }>();
export const tally = { built: 0, left: 0, ms: 0, worst: 0 };
const guards = new WeakMap<Layout, Block[]>();

export function follow() {
  for (const h of handed.values()) for (const m of h.meshes) {
    const src = lent.get(m);
    if (src && m.parent && m.material !== src.material) m.material = src.material;
  }
}
const lent = new WeakMap<THREE.Mesh, THREE.Mesh>();

export function isHanded(f: Flight) {
  if (handed.has(f.id)) return true;
  for (const h of handed.values()) if (Math.hypot(h.x - f.x, h.z - f.z) < 1 && h.nx * f.nx + h.nz * f.nz > 0.8) return true;
  return false;
}

export function flightOf(d: Pick<Dress, 'step' | 'frame' | 'layout' | 'ask' | 'walled' | 'ground'>): { f: Flight; o: More; mid: number } | null {
  const L = d.layout, F: Frame = d.frame;
  if (!L || !L.risers?.length || (L.kind !== 'steps' && L.kind !== 'sill' && L.kind !== 'ramp')) return null;
  const mid = (L.s0 + L.s1) / 2, c = toWorld(F, mid, 0, 0), dir = L.side === 'out' ? 1 : -1;
  let risers = L.risers.map((r) => ({ t: r.t, y: F.y + r.y }));
  const o: More = { side: L.side, sunk: L.sunk, sill: L.kind === 'sill', split: 0, walled: d.walled, through: L.sunk };
  if (L.kind === 'steps') {
    const up = L.inY > L.outY;
    let y = L.outY;
    for (const r of L.risers) { if ((r.y - y) * (up ? 1 : -1) < -1e-3) return null; y = r.y; }
    if (L.side === 'out') { o.a0 = L.a0; o.a1 = Math.max(L.a1, risers[0].t); } else { o.a1 = L.a1; o.a0 = Math.min(L.a0, risers[risers.length - 1].t); }
  } else {
    risers = [{ t: dir * (L.landing + L.tread / 2), y: F.y + L.inY }];
    o.slope = L.tread; o.a0 = L.a0; o.a1 = L.a1;
  }
  const mouth = mouths.get(L);
  if (mouth) o.mouth = [mouth[0] - mid, mouth[1] - mid];
  if (L.side === 'out') {
    if ((d.ask?.front ?? 0) > 0.3) o.passage = d.ask.front;
    if (!L.sunk && d.ground) {
      let low = L.outY;
      for (const a of [L.a0 + 0.1, (L.a0 + L.a1) / 2, L.a1 - 0.05]) for (const s of [L.s0, mid, L.s1]) { const g = d.ground(a, s); if (g < low) low = g; }
      o.drop = Math.min(0.6, L.outY - low);
    }
  }
  return { f: { id: d.step?.id ?? `${c.x.toFixed(1)},${c.z.toFixed(1)}`, kind: 'authored', x: c.x, z: c.z, nx: F.nx, nz: F.nz, width: L.s1 - L.s0, outY: F.y + L.outY, inY: F.y + L.inY, risers }, o, mid };
}

export function* dress(d: Dress): Steps<Dressed[] | undefined> {
  const q = flightOf(d);
  if (!q) { tally.left++; return undefined; }
  if (d.door?.spec && d.door.exit && fillOf(d.door.spec.id, d.door.exit.id, d.wish)) q.o.plain = true;
  let leaves: Leaves = {};
  try { const e = entryOf(d.door, d.load); if (e?.opening) leaves = { own: e.opening.own, gone: e.found?.gone }; } catch {   }
  const W = yield* build(d.ctx, q.f, d.door, d.load, q.o, leaves);
  if (!W) { tally.left++; return undefined; }
  const frame: Frame = { x: q.f.x, y: Math.min(q.f.inY, q.f.outY), z: q.f.z, nx: q.f.nx, nz: q.f.nz };
  const all = W.pieces;
  const host = all.find((m) => !m.outdoors && m.src)?.src ?? (d.donor >= 0 && d.soup ? d.soup.srcs[d.soup.src[d.donor]]?.mesh : undefined) ?? d.load.walls?.[0];
  const out: Dressed[] = [];
  for (const m of all) {
    if (m.src) lent.set(m.mesh, m.src);
    if (!m.src) settle(m, frame, !m.outdoors && host?.parent && !(host as THREE.InstancedMesh).isInstancedMesh ? host : undefined);
    if (m.src && m.mesh.material !== m.src.material) { const mat = m.mesh.material; Object.defineProperty(m.mesh, 'material', { get: () => mat, set: () => {}, configurable: true, enumerable: true }); }
    const own = m.own;
    if (own) m.mesh.geometry.addEventListener('dispose', () => own.dispose());
    out.push(m.src ? { mesh: m.mesh, src: m.src } : { mesh: m.mesh });
  }
  const F = d.frame;
  guards.set(d.layout, W.guards.map((g): Block => {
    const dx = g.c.x - F.x, dz = g.c.z - F.z, a = dx * F.nx + dz * F.nz, s = dz * F.nx - dx * F.nz, y = g.c.y - F.y;
    return [s - g.s.x / 2, y - g.s.y / 2, a - g.s.z / 2, s + g.s.x / 2, y + g.s.y / 2, a + g.s.z / 2];
  }));
  handed.delete(q.f.id);
  const rec = { x: q.f.x, z: q.f.z, nx: q.f.nx, nz: q.f.nz, meshes: out.map((m) => m.mesh), report: W.report };
  handed.set(q.f.id, rec);
  rec.meshes[0]?.geometry.addEventListener('dispose', () => { if (handed.get(q.f.id) === rec) handed.delete(q.f.id); });
  if (handed.size > 32) handed.delete(handed.keys().next().value!);
  tally.built++; tally.ms += W.report.ms; tally.worst = Math.max(tally.worst, W.report.ms);
  return out;
}

export function solid(d: Dress, blocks: Block[]): Block[] | undefined {
  const mine = guards.get(d.layout), L = d.layout;
  if (!mine) return undefined;
  return [...blocks.filter((b) => b[3] > L.s0 + 0.02 && b[0] < L.s1 - 0.02), ...mine];
}

export function hookIn() {
  if (!stepHooks.dress.includes(dress)) stepHooks.dress.push(dress);
  if (!stepHooks.solid.includes(solid)) stepHooks.solid.push(solid);
}
hookIn();
