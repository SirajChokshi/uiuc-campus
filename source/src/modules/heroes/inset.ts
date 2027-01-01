import * as THREE from 'three/webgpu';
import type { Building, Business, XZ } from '../../core/data.ts';
import { centroid, inPolygon } from '../../core/geo.ts';
import { cutGeometry } from '../../core/inset-mesh.ts';
import { cutSoup, joinSoups, lining, type InsetCut, type Insets } from '../../core/insets.ts';
import type { InteriorsEntrance as Door } from '../interiors/api.ts';
import type { HeroDoor, HeroInsetInfo } from './api.ts';
import { wallNear } from './doors.ts';
import type { Soup } from './shape.ts';

const SNAP = 3;
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const key = (s: string | undefined) => (s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');

export const cutsNear = (all: Insets, id: string, x: number, z: number, r: number) => (all.any ? all.around(x, z, Math.max(r * 3, 150), id) : []);

export function strayCopies(inst: THREE.InstancedMesh, cuts: readonly InsetCut[], toWorld: THREE.Matrix4) {
  const out: { m: THREE.Matrix4; tint?: THREE.Color }[] = [], M = new THREE.Matrix4(), W = new THREE.Matrix4(), box = new THREE.Box3(), col = new THREE.Color();
  if (!inst.geometry.boundingBox) inst.geometry.computeBoundingBox();
  let kept = 0;
  for (let i = 0; i < inst.count; i++) {
    inst.getMatrixAt(i, M);
    box.copy(inst.geometry.boundingBox!).applyMatrix4(W.multiplyMatrices(toWorld, inst.matrixWorld).multiply(M));
    const q = [box.min.x, box.min.y, box.min.z, box.max.x, box.max.y, box.max.z];
    if (cuts.some((c) => c.touches(q))) { let tint: THREE.Color | undefined; if (inst.instanceColor) inst.getColorAt(i, (tint = new THREE.Color())); out.push({ m: inst.matrixWorld.clone().multiply(M), tint }); continue; }
    if (kept !== i) { inst.setMatrixAt(kept, M); if (inst.instanceColor) { inst.getColorAt(i, col); inst.setColorAt(kept, col); } }
    kept++;
  }
  if (out.length) { inst.count = kept; inst.instanceMatrix.needsUpdate = true; if (inst.instanceColor) inst.instanceColor.needsUpdate = true; }
  return out;
}

export function cutPrepared(object: THREE.Object3D, cuts: readonly InsetCut[], origin: readonly number[], made: Set<THREE.BufferGeometry>) {
  const at = new THREE.Matrix4().makeTranslation(origin[0], origin[1], origin[2]);
  for (const o of object.children) {
    const m = o as THREE.Mesh;
    if (!m.isMesh || (m as THREE.InstancedMesh).isInstancedMesh) continue;
    const was = m.geometry, r = cutGeometry(was, cuts, { matrix: at.clone().multiply(m.matrix), flat: { pane: 4 } });
    if (!r) continue;
    m.geometry = r.geometry;
    if (made.delete(was)) was.dispose();
    made.add(r.geometry);
  }
}

export const hostCollision = (s: Soup, cuts: readonly InsetCut[], list: readonly Building[]) => {
  const on = cuts.filter((c) => c.opens), rest = cutSoup(s, on);
  const inner = on.flatMap((c) => list.filter((b) => b.id === c.building).map((b) => lining(c, (x, z) => inPolygon(b.polygon, x, z), b.baseY + b.height, b.baseY - 3)));
  return inner.length ? joinSoups([rest, ...inner]) : rest;
};

export const tenantNames = (c: InsetCut, all: readonly Business[]) => c.tenants.map((t) => all.find((b) => b.id === t)?.name).filter((n): n is string => !!n);
const named = (door: string | undefined, names: string[]) => { const d = key(door); return !!d && names.some((n) => { const k = key(n); return !!k && (d === k || (Math.min(d.length, k.length) >= 4 && (d.includes(k) || k.includes(d)))); }); };

export interface InsetDoors {
  cut: InsetCut; origin: readonly number[]; b: Building; old: Door[]; doors: HeroDoor[]; names: string[];
  terrain: (x: number, z: number) => number;
  fit?: (l: Door[]) => Door[];
  spared: Set<Door>;
  say: (s: string) => void;
}

export function insetDoors(s: InsetDoors): Door[] {
  const [ox, oy, oz] = s.origin, { cut } = s;
  const within = (e: Door) => cut.has(e.at[0], (e.doorY ?? s.terrain(...e.at)) + 1, e.at[1], 0.3);
  const mine = s.doors.map((d) => {
    const three = d.at.length >= 3;
    if (d.building && d.building !== s.b.id) s.say(`door names building ${d.building}; it leads into ${s.b.id}`);
    return { d, at: [ox + d.at[0], oz + (d.at as number[])[three ? 2 : 1]] as XZ, y: three ? oy + d.at[1] : undefined };
  });
  const took = new Map<number, Door>(), taken = new Set<Door>();
  const pair = (cost: (m: (typeof mine)[number], e: Door) => number) => {
    const pairs = mine.flatMap((m, i) => (took.has(i) ? [] : s.old.filter((e) => e?.at && !taken.has(e) && !s.spared.has(e)).map((e) => ({ i, e, c: cost(m, e) })))).filter((p) => p.c < Infinity);
    for (const p of pairs.sort((p, q) => p.c - q.c)) if (!took.has(p.i) && !taken.has(p.e)) { took.set(p.i, p.e); taken.add(p.e); }
  };
  pair((m, e) => { const r = m.d.replaces; if (!r || !num(r[0]) || !num(r[1])) return Infinity; const g = gap([ox + r[0], oz + r[1]], e.at); return g <= SNAP ? g : Infinity; });
  pair((m, e) => (within(e) ? gap(m.at, e.at) : Infinity));
  pair((m, e) => (named(e.name, s.names) ? gap(m.at, e.at) : Infinity));

  cut.doors = [];
  const fresh = mine.map((m, i): Door => {
    const o = took.get(i), d = m.d;
    let e: Door = { ...o, at: m.at, yaw: num(d.yaw) ? d.yaw : o && num(o.yaw) ? o.yaw : wallNear(s.b, m.at).yaw };
    delete e.inferred;
    if (!o) e.main = false;
    const name = typeof d.name === 'string' && d.name ? d.name : s.names.length === 1 || !o?.name ? s.names[0] : o.name;
    if (name) e.name = name;
    if (typeof d.kind === 'string') e.kind = d.kind; else if (!o && s.names.length) e.kind = 'storefront';
    for (const k of ['width', 'height'] as const) if (num(d[k]) && d[k]! > 0) e[k] = d[k];
    delete e.doorY;
    if (m.y !== undefined) { if (Math.abs(m.y - s.terrain(...m.at)) > 0.5) e.doorY = Math.round(m.y * 100) / 100; }
    else if (s.fit) e = { ...(s.fit([e])[0] ?? e) };
    cut.doors.push({ at: e.at, said: m.at, yaw: e.yaw, y: e.doorY ?? m.y });
    return e;
  });
  const gone = s.old.filter((e) => e?.at && !taken.has(e) && !s.spared.has(e) && within(e));
  if (gone.some((e) => e.main) && fresh.length && !fresh.some((e) => e.main)) fresh[0].main = true;
  for (const e of fresh) s.spared.add(e);
  return [...s.old.filter((e) => !taken.has(e) && !gone.includes(e)), ...fresh];
}

export function spread(c: InsetCut) {
  const ring = c.volumes.flatMap((v) => v.polygon), [x, z] = centroid(c.volumes[0].polygon);
  return { x, z, r: Math.max(...ring.map(([a, b]) => Math.hypot(a - x, b - z))) };
}

export function infoOf(c: InsetCut): HeroInsetInfo {
  return { id: c.id, building: c.building, host: c.host, tenants: c.tenants, volumes: c.volumes, get shown() { return c.open; } };
}
