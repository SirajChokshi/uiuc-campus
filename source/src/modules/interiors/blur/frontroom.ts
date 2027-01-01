
import * as THREE from 'three/webgpu';
import type { Quality } from '../../../core/types.ts';
import { gained, meanLight, readRows, scalable, shadowsOnly, skyOf, uvOf, type Reader, type Sample } from './frontroom-relight.ts';

export interface Family {
  tiers: RegExp[];
  reach: number[];
  keep?: number;
  paired?: boolean;
}
export interface Plan {
  families: Family[];
  share: number;
}

const seat = (...v: string[]): Family => ({ tiers: v.map((t) => new RegExp(`^seat_((?:clb|nav|org|up)_\\w)_${t}$`)), reach: [12], paired: true });

export const PLANS: Record<string, Plan> = {
  int_main_library: { share: 1, families: [{ tiers: [/^chairn(?:_s)?$/, /^chair(?:_s)?(?:_z\d)?$/, /^chairf(?:_s)?(?:_z\d)?$/, /^noshadow_chaird(?:_s)?(?:_z\d)?$/], reach: [3, 8, 16], keep: 20 }] },
  int_state_farm_center: { share: 1, families: [seat('hi', '(?:lo|far)')] },
  int_ike_dining: { share: 1, families: [{ tiers: [/^noshadow_chair_level_m?\d+_1$/, /^noshadow_chairlo_level_m?\d+_1$/], reach: [8] }] },
};

const SCALE: Partial<Record<Quality, number>> = { ultra: 1, high: 0.75 };
const HOLD = 1.15;
const STEP = 0.75;
const EACH = ['bakelight', 'skylight'];

const trisOf = (g: THREE.BufferGeometry) => (g.index ? g.index.count : g.attributes.position.count) / 3;
const perCopy = (g: THREE.BufferGeometry) => EACH.filter((k) => (g.attributes[k] as THREE.InstancedBufferAttribute | undefined)?.isInstancedBufferAttribute);
const shown = (o: THREE.Object3D | null) => { for (; o; o = o.parent) if (!o.visible) return false; return true; };
const ratio = (a: number, b: number) => (a > 1e-4 && b > 1e-4 ? Math.min(3, Math.max(1 / 3, a / b)) : 1);
const near1 = (k: number) => Math.abs(Math.log(k)) < 0.12;

function shell(src: THREE.BufferGeometry) {
  const g = new THREE.BufferGeometry();
  g.name = src.name; g.setIndex(src.index); g.userData = { ...src.userData };
  g.boundingBox = src.boundingBox; g.boundingSphere = src.boundingSphere;
  for (const [k, a] of Object.entries(src.attributes)) if (!(a as THREE.InstancedBufferAttribute).isInstancedBufferAttribute) g.setAttribute(k, a);
  return g;
}

interface Member { m: THREE.InstancedMesh; tier: number; side: string; light: [number, number] }
interface Slot { mesh: THREE.InstancedMesh; tier: number; tris: number; lanes: THREE.InstancedBufferAttribute[]; n: number; dirty: boolean }
interface Group {
  parent: THREE.Object3D; fam: Family; slots: Slot[]; base: number;
  n: number; at: Float32Array; mats: Float32Array;
  lanes: Float32Array[];
  now: Int8Array; home: Int8Array;
}

const attached = new WeakMap<THREE.Object3D, Following>();
const lifted = new THREE.Vector3();

export class Following {
  private groups: Group[] = [];
  private made: { dispose(): void }[] = [];
  private eye = new THREE.Vector3(Infinity, 0, 0);
  private mask = -1;
  private budget = 0;
  private scale: number;
  private order: number[] = [];
  private dist = new Float32Array(0);
  private want = new Int8Array(0);
  private owner = new Int16Array(0);

  private constructor(scale: number) { this.scale = scale; }

  static async of(id: string, q: Quality, all: readonly THREE.Mesh[], plans = PLANS, read: Reader = readRows): Promise<Following | null> {
    const plan = plans[id], scale = SCALE[q];
    if (!plan || !scale) return null;
    const found = plan.families.map((fam) => {
      const out: Member[] = [];
      for (const o of all) {
        const m = o as THREE.InstancedMesh;
        if (!m.isInstancedMesh || !m.parent || !m.count || Array.isArray(m.material) || m.instanceColor) continue;
        for (let tier = 0; tier < fam.tiers.length; tier++) {
          const hit = fam.tiers[tier].exec(m.name);
          if (hit) { out.push({ m, tier, side: hit[1] ?? '', light: [0, 0] }); break; }
        }
      }
      return out;
    });
    await measure(found.flatMap((ms, i) => (plan.families[i].paired ? [] : ms)), read);
    const f = new Following(scale);
    let spent = 0;
    found.forEach((ms, i) => { if (new Set(ms.map((x) => x.tier)).size > 1) spent += f.gather(plan.families[i], ms); });
    if (!f.groups.length) return null;
    f.budget = spent * plan.share * scale;
    const total = f.groups.reduce((n, G) => n + G.n, 0);
    f.dist = new Float32Array(total); f.want = new Int8Array(total); f.owner = new Int16Array(total);
    let b = 0;
    f.groups.forEach((G, i) => { G.base = b; f.owner.fill(i, b, b + G.n); b += G.n; });
    return f;
  }

  static async attach(id: string, q: Quality, root: THREE.Object3D, all: readonly THREE.Mesh[], made: { dispose(): void }[]) {
    const f = await Following.of(id, q, all).catch((err) => { console.warn(`[interiors] ${id}`, err); return null; });
    if (f) { attached.set(root, f); made.push(f); }
  }
  static follow(root: THREE.Object3D | undefined, at: { x: number; y: number; z: number } | undefined, up = 0) {
    const f = root && attached.get(root);
    if (f && at) f.follow(lifted.set(at.x, at.y + up, at.z));
  }

  private gather(fam: Family, found: Member[]) {
    const by = new Map<string, Member[]>();
    for (const x of found) {
      const mapped = !!(x.m.material as THREE.MeshStandardMaterial).lightMap;
      const k = `${x.m.parent!.id}|${(x.m.material as THREE.Material).id}|${perCopy(x.m.geometry).join()}|${x.side}|${mapped && !fam.paired ? x.tier : ''}`;
      const l = by.get(k);
      if (l) l.push(x); else by.set(k, [x]);
    }
    let spent = 0;
    for (const members of by.values()) {
      const src = members[0].m, mat = src.material as THREE.MeshStandardMaterial, each = perCopy(src.geometry), mapped = !!mat.lightMap, relit = mapped && !fam.paired;
      if (members.some((x) => !x.m.matrix.equals(src.matrix))) continue;
      if (relit ? members.some((x) => !(x.light[0] > 0)) : !mapped && !each.length && src.geometry.attributes.bakelight) continue;
      const pick = (t: number) => {
        const ok = (x: Member) => x.tier === t && x.side === members[0].side;
        const own = members.filter(ok);
        const pool = own.length || fam.paired ? own : mapped ? found.filter((x) => ok(x) && x.m.material === mat && x.light[0] > 0) : found.filter((x) => ok(x) && (x.m.material as THREE.Material).name === mat.name);
        return pool.reduce<Member | undefined>((a, x) => (!a || x.m.count > a.m.count ? x : a), undefined);
      };
      const picks = fam.tiers.map((_, t) => pick(t)).filter((x): x is Member => !!x);
      if (picks.length < 2) continue;
      const n = members.reduce((s, x) => s + x.m.count, 0);
      const G: Group = { parent: src.parent!, fam, slots: [], base: 0, n, at: new Float32Array(n * 3), mats: new Float32Array(n * 16), lanes: each.map(() => new Float32Array(n * 3)), now: new Int8Array(n), home: new Int8Array(n) };
      const mean = (j: number) => members.reduce((s, x) => s + x.light[j] * x.m.count, 0) / n;
      for (const p of picks) {
        const g = each.length ? shell(p.m.geometry) : p.m.geometry;
        if (g !== p.m.geometry) this.made.push(g);
        let dress: THREE.Material = mat;
        if (relit && p.tier !== members[0].tier) {
          const a = ratio(mean(0), p.light[0]), b = ratio(mean(1), p.light[1]);
          if (!near1(a) || !near1(b)) this.made.push((dress = gained(mat, a, b)));
        }
        const mesh = new THREE.InstancedMesh(g, dress, n);
        mesh.name = p.m.name; mesh.userData = { ...src.userData, reorder: true };
        mesh.position.copy(src.position); mesh.quaternion.copy(src.quaternion); mesh.scale.copy(src.scale);
        mesh.castShadow = false; mesh.receiveShadow = src.receiveShadow; mesh.renderOrder = src.renderOrder; mesh.layers.mask = src.layers.mask;
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        const lanes = each.map((k) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); return a; });
        G.slots.push({ mesh, tier: p.tier, tris: trisOf(g), lanes, n: 0, dirty: true });
      }
      if (!src.geometry.boundingSphere) src.geometry.computeBoundingSphere();
      const end = G.slots.length - 1, c = src.geometry.boundingSphere!.center, mid = new THREE.Vector3(), M = new THREE.Matrix4(), box = new THREE.Box3();
      let i = 0;
      for (const x of members) {
        for (let k = 0; k < x.m.count; k++, i++) {
          x.m.getMatrixAt(k, M); M.toArray(G.mats, i * 16);
          each.forEach((name, j) => { const a = x.m.geometry.attributes[name]; G.lanes[j].set([a.getX(k), a.getY(k), a.getZ(k)], i * 3); });
          mid.copy(c).applyMatrix4(M).applyMatrix4(x.m.matrixWorld); mid.toArray(G.at, i * 3); box.expandByPoint(mid);
          G.now[i] = G.home[i] = Math.max(0, G.slots.findIndex((s) => s.tier >= x.tier));
          spent += Math.max(0, trisOf(x.m.geometry) - G.slots[end].tris);
        }
      }
      const ball = box.getBoundingSphere(new THREE.Sphere());
      ball.radius += src.geometry.boundingSphere!.radius * 1.5;
      ball.center.applyMatrix4(src.matrixWorld.clone().invert());
      for (const s of G.slots) { s.mesh.boundingSphere = ball.clone(); G.parent.add(s.mesh); s.mesh.updateMatrixWorld(true); }
      for (const x of members) if (x.m.castShadow) shadowsOnly(x.m); else x.m.removeFromParent();
      fill(G);
      this.groups.push(G);
    }
    return spent;
  }

  follow(eye: { x: number; y: number; z: number }) {
    let mask = 0;
    for (let i = 0; i < this.groups.length; i++) if (shown(this.groups[i].parent)) mask = (mask * 31 + i + 1) | 0;
    if (mask === this.mask && Math.hypot(eye.x - this.eye.x, eye.y - this.eye.y, eye.z - this.eye.z) < STEP) return;
    this.mask = mask; this.eye.set(eye.x, eye.y, eye.z);
    const D = this.dist, W = this.want, order = this.order;
    order.length = 0;
    let left = this.budget;
    for (const G of this.groups) {
      const end = G.slots.length - 1, far = G.fam.reach[G.fam.reach.length - 1] * this.scale * HOLD, keep = G.fam.keep ?? 0, on = shown(G.parent);
      for (let i = 0; i < G.n; i++) {
        const j = G.base + i, d = on ? Math.hypot(G.at[i * 3] - eye.x, G.at[i * 3 + 1] - eye.y, G.at[i * 3 + 2] - eye.z) : Infinity;
        W[j] = d < keep ? G.home[i] : end;
        left -= G.slots[W[j]].tris - G.slots[end].tris;
        if (d < far) { D[j] = d; order.push(j); }
      }
    }
    order.sort((p, q) => D[p] - D[q]);
    for (const j of order) {
      const G = this.groups[this.owner[j]], i = j - G.base, from = G.slots[W[j]].tris;
      for (let k = 0; k < W[j]; k++) {
        const s = G.slots[k], cost = s.tris - from;
        if (cost <= left && D[j] < G.fam.reach[s.tier] * this.scale * (G.now[i] <= k ? HOLD : 1)) { W[j] = k; left -= cost; break; }
      }
    }
    for (const G of this.groups) {
      let moved = false;
      for (let i = 0; i < G.n; i++) {
        const to = W[G.base + i];
        if (to === G.now[i]) continue;
        G.slots[G.now[i]].dirty = G.slots[to].dirty = moved = true;
        G.now[i] = to;
      }
      if (moved) fill(G);
    }
  }

  dispose() {
    for (const G of this.groups) for (const s of G.slots) { s.mesh.removeFromParent(); s.mesh.dispose(); }
    for (const m of this.made) m.dispose();
    this.groups = []; this.made = [];
  }
}

function fill(G: Group) {
  for (const s of G.slots) s.n = 0;
  for (let i = 0; i < G.n; i++) {
    const at = G.now[i], s = G.slots[at], k = s.n++;
    if (!s.dirty) continue;
    const A = s.mesh.instanceMatrix.array as Float32Array;
    for (let e = 0; e < 16; e++) A[k * 16 + e] = G.mats[i * 16 + e];
    for (let j = 0; j < s.lanes.length; j++) {
      const to = s.lanes[j].array as Float32Array, from = G.lanes[j];
      for (let e = 0; e < 3; e++) to[k * 3 + e] = from[i * 3 + e];
    }
  }
  for (const s of G.slots) {
    s.mesh.count = s.n;
    if (!s.dirty) continue;
    s.dirty = false;
    if (!s.n) continue;
    s.mesh.instanceMatrix.needsUpdate = true;
    for (const a of s.lanes) a.needsUpdate = true;
  }
}

async function measure(found: Member[], read: Reader) {
  const maps = new Map<THREE.Texture, { v0: number; v1: number; at: Sample | null }>();
  const layers = (x: Member) => [(x.m.material as THREE.MeshStandardMaterial).lightMap!, skyOf(x.m.material as THREE.Material)];
  const lit = found.filter((x) => scalable(x.m.material as THREE.Material) && uvOf(x.m.geometry, layers(x)[0]!));
  for (const x of lit) {
    const [t, sky] = layers(x), U = uvOf(x.m.geometry, t!);
    let v0 = 1, v1 = 0;
    for (let i = 0; i < U.count; i++) { const v = U.getY(i); if (v < v0) v0 = v; if (v > v1) v1 = v; }
    for (const q of [t, sky]) if (q) { const r = maps.get(q); if (r) { r.v0 = Math.min(r.v0, v0); r.v1 = Math.max(r.v1, v1); } else maps.set(q, { v0, v1, at: null }); }
  }
  await Promise.all([...maps].map(async ([t, r]) => { r.at = await read(t, r.v0, r.v1); }));
  const memo = new Map<string, number>();
  for (const x of lit) {
    const [t, sky] = layers(x);
    if (sky && !maps.get(sky)!.at) continue;
    [t, sky].forEach((q, j) => {
      const at = q && maps.get(q)!.at;
      if (!q || !at) return;
      const id = `${x.m.geometry.id}|${q.id}`;
      let v = memo.get(id);
      if (v === undefined) memo.set(id, (v = meanLight(x.m.geometry, t!, at)));
      x.light[j] = v;
    });
  }
}
