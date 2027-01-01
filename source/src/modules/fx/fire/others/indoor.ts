import * as THREE from 'three/webgpu';
import type { Fire, FirePose, FireService } from '../api.ts';
import type { FireWorld } from '../layer.ts';
import { authoredFires, isChandelier, type AuthoredFire } from './authored.ts';
import { KINDS } from './kinds.ts';
import { otherFire } from './light.ts';
import { isModelLight, modelFires } from './models.ts';
import type { Attr } from './pieces.ts';

const NEAR = 40;
const MOST_CANDLES = 24, MOST_FIRES = 6;

interface Spot { of: AuthoredFire; copy: number; fire: Fire | null; x: number; y: number; z: number; d: number; on: boolean; fresh: boolean; dx: number; dy: number; dz: number; ax: number; ay: number; az: number }
interface Lit { mesh: THREE.Mesh; src: THREE.BufferGeometry; own: THREE.BufferGeometry | null; spots: Spot[]; shown: boolean; gone: boolean; dirty: boolean; count: number; fires: AuthoredFire[] | null; version: number; fixed: AuthoredFire[] | null; painted: Attr | null; scale: number; loose: boolean; away: number; free: () => void; freed?: () => void; full: number; glow: number }

const lit = new Set<Lit>();
const known = new WeakMap<THREE.Mesh, Lit>();
const m4 = new THREE.Matrix4(), v = new THREE.Vector3();

const copiesOf = (m: THREE.Mesh) => ((m as THREE.InstancedMesh).isInstancedMesh ? (m as THREE.InstancedMesh).count : 1);
const yawOf = (M: THREE.Matrix4) => Math.atan2(M.elements[8], M.elements[10]);
const frameOf = (m: THREE.Mesh, k: number) => {
  const im = m as THREE.InstancedMesh;
  if (!im.isInstancedMesh) return m4.copy(m.matrixWorld);
  im.getMatrixAt(k, m4);
  return m4.premultiply(m.matrixWorld);
};
const versionOf = (m: THREE.Mesh) => ((m as THREE.InstancedMesh).isInstancedMesh ? (m as THREE.InstancedMesh).instanceMatrix.version : 0);
const spot = (of: AuthoredFire, copy: number): Spot => ({ of, copy, fire: null, x: 0, y: 0, z: 0, d: 0, on: false, fresh: false, dx: 0, dy: 0, dz: 0, ax: 0, ay: 0, az: 0 });
const glowOf = (m: THREE.Mesh) => (m.material as THREE.MeshStandardMaterial).emissiveIntensity ?? 0;
const scaleOf = (m: THREE.Mesh) => (copiesOf(m) ? frameOf(m, 0) : m4.copy(m.matrixWorld)).getMaxScaleOnAxis();

export function shownIn(o: THREE.Object3D, scene: THREE.Object3D) {
  for (let p: THREE.Object3D | null = o; p; p = p.parent) {
    if (!p.visible) return false;
    if (p === scene) return true;
  }
  return false;
}

function own(src: THREE.BufferGeometry) {
  const g = new THREE.BufferGeometry(), n = src.attributes.position.count, ix = src.index, count = ix ? ix.count : n;
  g.name = src.name; g.groups = src.groups.slice(); g.userData = { ...src.userData };
  g.boundingBox = src.boundingBox; g.boundingSphere = src.boundingSphere;
  for (const [k, a] of Object.entries(src.attributes)) g.setAttribute(k, a);
  const a = n > 65535 ? new Uint32Array(count) : new Uint16Array(count);
  for (let i = 0; i < count; i++) a[i] = ix ? ix.getX(i) : i;
  g.setIndex(new THREE.BufferAttribute(a, 1));
  return g;
}

function measure(l: Lit, painted: Attr | null) {
  if (l.fixed) {
    l.spots = l.fixed.map((of) => {
      const s = spot(of, 0), a = of.anchored;
      if (a) { s.ax = a.x; s.ay = a.y; s.az = a.z; }
      return s;
    });
    l.count = 1;
    return;
  }
  const m = l.mesh, n = copiesOf(m);
  const scale = (n ? frameOf(m, 0) : m4.copy(m.matrixWorld)).clone();
  scale.setPosition(0, 0, 0);
  l.scale = scale.getMaxScaleOnAxis();
  const fires = isModelLight((m.material as THREE.Material).name) ? modelFires(m, l.src, scale) : authoredFires(l.src, scale, painted), back = scale.clone().invert(), yaw0 = yawOf(scale);
  l.fires = fires.map((f) => { const foot = v.set(f.at.x, f.at.y, f.at.z).applyMatrix4(back); return { ...f, yaw: f.yaw - yaw0, at: { x: foot.x, y: foot.y, z: foot.z } }; });
  l.spots = [];
  for (let c = 0; c < n; c++) for (const f of l.fires) l.spots.push(spot(f, c));
  for (const s of l.spots) place(l, s);
  l.count = n; l.version = versionOf(m);
}

function follow(l: Lit) {
  const m = l.mesh, n = copiesOf(m), old = l.spots, next: Spot[] = [];
  for (let c = 0; c < n; c++) for (const f of l.fires!) {
    v.set(f.at.x, f.at.y, f.at.z).applyMatrix4(frameOf(m, c));
    const i = old.findIndex((s) => s.of === f && Math.hypot(s.x - v.x, s.y - v.y, s.z - v.z) < 0.05);
    const s = i >= 0 ? old.splice(i, 1)[0] : spot(f, c);
    s.copy = c; s.x = v.x; s.y = v.y; s.z = v.z;
    next.push(s);
  }
  for (const s of old) s.fire?.stop(true);
  l.spots = next; l.count = n; l.version = versionOf(m);
}

export function lightAuthored(mesh: THREE.Mesh, made: { dispose(): void }[], painted: Attr | null, held = false) {
  if (known.has(mesh)) return 1;
  if (isChandelier(mesh) || !copiesOf(mesh) || !(mesh.geometry.attributes.position as Attr | undefined)?.array) return 0;
  const l: Lit = { mesh, src: mesh.geometry, own: null, spots: [], shown: false, gone: false, dirty: false, count: 0, fires: null, version: 0, fixed: null, painted, scale: 1, loose: !held, away: 0, free: () => {}, full: glowOf(mesh), glow: 1 };
  mesh.updateWorldMatrix(true, false);
  measure(l, painted);
  return adopt(l, made);
}

export function lightSpots(mesh: THREE.Mesh, fires: AuthoredFire[], freed?: () => void) {
  if (known.has(mesh)) return 1;
  const l: Lit = { mesh, src: mesh.geometry, own: null, spots: [], shown: false, gone: false, dirty: false, count: 0, fires: null, version: 0, fixed: fires, painted: null, scale: 1, loose: true, away: 0, free: () => {}, full: 0, glow: 1 };
  l.freed = freed;
  measure(l, null);
  return adopt(l, []);
}

function adopt(l: Lit, made: { dispose(): void }[]) {
  if (!(l.fixed ?? l.fires)?.length) return 0;
  l.own = own(l.src);
  const free = (l.free = () => drop(l));
  l.own.addEventListener('dispose', free);
  l.src.addEventListener('dispose', free);
  const im = l.mesh as THREE.InstancedMesh;
  if (im.isInstancedMesh) im.addEventListener('dispose', free);
  l.mesh.geometry = l.own;
  known.set(l.mesh, l);
  lit.add(l);
  made.push({ dispose: free });
  if ((l.mesh as THREE.InstancedMesh).isInstancedMesh) hide(l);
  return (l.fixed ?? l.fires)!.length;
}

function drop(l: Lit, away = false) {
  if (l.gone) return;
  l.gone = true;
  for (const s of l.spots) s.fire?.stop(true);
  if (l.mesh.geometry.index === l.own!.index) l.mesh.geometry = l.src;
  l.own!.removeEventListener('dispose', l.free);
  l.src.removeEventListener('dispose', l.free);
  const im = l.mesh as THREE.InstancedMesh;
  if (im.isInstancedMesh) im.removeEventListener('dispose', l.free);
  if (l.fixed && !away) { l.own!.dispose(); l.src.dispose(); }
  else {
    for (const k of Object.keys(l.own!.attributes)) l.own!.deleteAttribute(k);
    l.own!.dispose();
  }
  lit.delete(l);
  known.delete(l.mesh);
  l.freed?.();
}

function place(l: Lit, s: Spot) {
  const a = s.of.anchor, P = l.src.attributes.position as Attr;
  if (a !== undefined && P.array) { s.dx = P.getX(a) - s.ax; s.dy = P.getY(a) - s.ay; s.dz = P.getZ(a) - s.az; }
  v.set(s.of.at.x + s.dx, s.of.at.y + s.dy, s.of.at.z + s.dz).applyMatrix4(frameOf(l.mesh, s.copy));
  s.x = v.x; s.y = v.y; s.z = v.z;
}

function pose(l: Lit, s: Spot, p: FirePose) {
  if (s.copy >= copiesOf(l.mesh)) return false;
  p.x = s.x; p.y = s.y; p.z = s.z;
  p.yaw = s.of.yaw + yawOf(frameOf(l.mesh, s.copy));
  return l.shown && l.glow > 0.05 && !l.gone;
}

function start(fire: FireService, l: Lit, s: Spot) {
  const open = s.of.kind === 'candle' || s.of.kind === 'lantern' || s.of.kind === 'wok' || s.of.kind === 'tandoor' || s.of.kind === 'grill' || s.of.kind === 'smoker';
  return otherFire(fire, s.of.kind, (o) => pose(l, s, o), undefined, {
    owner: s, patches: s.of.patches, floor: s.y - 0.05, light: 0, ...(open ? {} : { ceiling: s.y + s.of.tall * 1.25 + 0.05 }),
  });
}

function hide(l: Lit) {
  const ix = l.own!.index!, src = l.src.index;
  for (let i = 0; i < ix.count; i++) ix.array[i] = src ? src.getX(i) : i;
  const off = (l.mesh as THREE.InstancedMesh).isInstancedMesh ? l.fires! : l.spots.filter((s) => s.on).map((s) => s.of);
  for (const f of off) for (const t of f.tris) { const a = ix.array[t]; ix.array[t + 1] = a; ix.array[t + 2] = a; }
  ix.needsUpdate = true;
  l.dirty = false;
}

const near: { l: Lit; s: Spot }[] = [];

export function stepIndoor(fire: FireService, w: FireWorld, scene: THREE.Object3D, dt = 1 / 30) {
  near.length = 0;
  for (const l of lit) {
    l.shown = shownIn(l.mesh, scene) && l.mesh.geometry.index === l.own!.index;
    if (l.loose) {
      l.away = l.shown ? 0 : l.away + dt;
      if (l.away > 20 && !l.mesh.parent?.parent) { drop(l, true); continue; }
    }
    if (l.fires && l.shown && !(l.mesh as THREE.InstancedMesh).isInstancedMesh && Math.abs(scaleOf(l.mesh) - l.scale) > l.scale * 0.05) {
      for (const s of l.spots) s.fire?.stop(true);
      measure(l, l.painted);
      l.dirty = true;
    }
    if (l.fires && (copiesOf(l.mesh) !== l.count || versionOf(l.mesh) !== l.version)) follow(l);
    if (l.fires) {
      const now = glowOf(l.mesh);
      l.full = Math.max(l.full, now);
      l.glow = l.full > 0 ? Math.min(1, (now / l.full) * 1.5) : 1;
    }
    for (const s of l.spots) {
      if (l.shown && l.glow > 0.05) {
        place(l, s);
        s.d = Math.hypot(s.x - w.cam.x, (s.y - w.cam.y) * 2, s.z - w.cam.z);
        if (s.d < NEAR) { near.push({ l, s }); continue; }
      }
      if (s.fire) { s.fire.stop(true); s.fire = null; }
      if (s.on) { s.on = false; l.dirty = true; }
    }
  }
  near.sort((a, b) => a.s.d - b.s.d);
  let candles = 0, hearths = 0;
  for (const { l, s } of near) {
    const room = KINDS[s.of.kind].fuel === 'candle' ? ++candles <= MOST_CANDLES : ++hearths <= MOST_FIRES;
    if (!room) {
      s.fire?.stop(true); s.fire = null;
      if (s.on) { s.on = false; l.dirty = true; }
      continue;
    }
    if (!s.fire?.burning) { s.fire = start(fire, l, s); s.fresh = true; }
    else if (s.fresh) { s.fresh = false; (s.fire as Fire & { prewarm?: boolean }).prewarm = true; }
    s.fire.heat = (KINDS[s.of.kind].spec?.heat ?? 1) * l.glow;
    const drawn = ((s.fire as Fire & { lod?: number }).lod ?? 0) > 0;
    if (drawn !== s.on) { s.on = drawn; l.dirty = true; }
  }
  for (const l of lit) if (l.dirty) { if ((l.mesh as THREE.InstancedMesh).isInstancedMesh) l.dirty = false; else hide(l); }
  near.length = 0;
}

export function clearIndoor() {
  for (const l of lit) {
    for (const s of l.spots) { s.fire = null; s.on = false; }
    hide(l);
  }
}

export function indoorFires() {
  const out: { kind: string; x: number; y: number; z: number; yaw: number; tall: number; flames: number; mesh: THREE.Mesh }[] = [];
  for (const l of lit) for (const s of l.spots) if (s.on) out.push({ kind: s.of.kind, x: s.x, y: s.y, z: s.z, yaw: s.of.yaw + yawOf(frameOf(l.mesh, s.copy)), tall: s.of.tall, flames: s.of.patches.length, mesh: l.mesh });
  return out;
}
