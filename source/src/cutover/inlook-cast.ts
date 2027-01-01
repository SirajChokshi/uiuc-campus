import * as THREE from 'three/webgpu';
import type { Building, Polygon, XZ } from '../core/data.ts';
import { boundsOf, inPolygon } from '../core/geo.ts';
import type { Ctx } from '../core/types.ts';
import type { Any } from './api.ts';
import { collide } from './collide.ts';
import type { Seen } from './inlook-side.ts';




const FAR = 600, GROVE = 90;
const RIM = 6;
const TURNED = Math.cos((4 * Math.PI) / 180);
const SLACK = 0.08;
const AGAIN = 1;
const CUBOID = 1, TRIMESH = 6;

export interface Beam { x: number; z: number; rise: number; reach: number }

export function beamOf(d: { x: number; y: number; z: number }): Beam | null {
  const l = Math.hypot(d.x, d.y, d.z), flat = Math.hypot(d.x, d.z);
  if (!(d.y > 0.01 * l)) return null;
  const rise = d.y / Math.max(flat, 1e-3);
  return { x: flat > 1e-3 ? d.x / flat : 1, z: flat > 1e-3 ? d.z / flat : 0, rise, reach: Math.min(FAR, 120 / Math.max(rise, 0.1)) };
}

export class Swath {
  x: number; y: number; z: number; r: number; b: Beam;
  constructor(x: number, y: number, z: number, r: number, b: Beam) { this.x = x; this.y = y; this.z = z; this.r = r; this.b = b; }

  holds(x: number, z: number, r: number, top: number, far = this.b.reach) {
    const dx = x - this.x, dz = z - this.z, along = dx * this.b.x + dz * this.b.z, wide = this.r + r;
    if (along < -wide || along > far + wide) return false;
    const ahead = Math.max(0, along - wide);
    if (top < this.y + ahead * this.b.rise * (1 - SLACK)) return false;
    return Math.abs(dx * this.b.z - dz * this.b.x) <= wide + Math.max(0, along) * SLACK;
  }
}

export class Soup {
  pos = new Float32Array(3 * 4096);
  idx = new Uint32Array(3 * 8192);
  v = 0; i = 0;

  private room(v: number, i: number) {
    if ((this.v + v) * 3 > this.pos.length) { const p = new Float32Array(Math.max(this.pos.length * 2, (this.v + v) * 3)); p.set(this.pos.subarray(0, this.v * 3)); this.pos = p; }
    if (this.i + i > this.idx.length) { const q = new Uint32Array(Math.max(this.idx.length * 2, this.i + i)); q.set(this.idx.subarray(0, this.i)); this.idx = q; }
  }
  point(x: number, y: number, z: number) { const o = this.v * 3; this.pos[o] = x; this.pos[o + 1] = y; this.pos[o + 2] = z; return this.v++; }
  tri(a: number, b: number, c: number) { this.idx[this.i++] = a; this.idx[this.i++] = b; this.idx[this.i++] = c; }
  need(v: number, t: number) { this.room(v, t * 3); }

  mesh(P: ArrayLike<number>, I: ArrayLike<number>, m: THREE.Matrix4 | null) {
    this.room(P.length / 3, I.length);
    const base = this.v;
    if (m) for (let k = 0; k < P.length; k += 3) { at.set(P[k], P[k + 1], P[k + 2]).applyMatrix4(m); this.point(at.x, at.y, at.z); }
    else { this.pos.set(P, base * 3); this.v += P.length / 3; }
    for (let k = 0; k < I.length; k++) this.idx[this.i++] = base + I[k];
  }

  box(h: { x: number; y: number; z: number }, m: THREE.Matrix4) {
    this.need(8, 12);
    const base = this.v;
    for (let k = 0; k < 8; k++) { at.set(k & 1 ? h.x : -h.x, k & 2 ? h.y : -h.y, k & 4 ? h.z : -h.z).applyMatrix4(m); this.point(at.x, at.y, at.z); }
    for (const k of BOX) this.idx[this.i++] = base + k;
  }

  lump(x: number, y: number, z: number, r: number, h: number, turn: number) {
    this.need(6, 8);
    const base = this.point(x, y + h, z), c = Math.cos(turn) * r, s = Math.sin(turn) * r;
    this.point(x, y - h, z);
    this.point(x + c, y, z + s); this.point(x - s, y, z + c); this.point(x - c, y, z - s); this.point(x + s, y, z - c);
    for (let k = 0; k < 4; k++) { const a = base + 2 + k, b = base + 2 + ((k + 1) & 3); this.tri(base, b, a); this.tri(base + 1, a, b); }
  }
}
const at = new THREE.Vector3();
const BOX = [0, 1, 3, 0, 3, 2, 4, 6, 7, 4, 7, 5, 0, 4, 5, 0, 5, 1, 2, 3, 7, 2, 7, 6, 0, 2, 6, 0, 6, 4, 1, 5, 7, 1, 7, 3];

export interface Tree { x: number; y: number; z: number; height: number; radius: number; trunk?: number; species?: string; evergreen?: boolean }
const FORMS: Record<string, [number, number, number, number]> = {
  oak: [0.24, 0.42, 0, 1], maple: [0.24, 0.4, 0.1, 1.05], elm: [0.26, 0.68, 0, 0.95], ginkgo: [0.22, 0.3, 0.6, 0.85], locust: [0.3, 0.55, 0, 0.7],
  spruce: [0.06, 0.1, 1, 1.1], pine: [0.2, 0.25, 0.8, 0.95], redbud: [0.3, 0.55, 0, 0.9], cypress: [0.16, 0.2, 0.7, 0.9],
};
const CLUMPS = 14;

export function crown(s: Soup, t: Tree) {
  const [clear, waist, cone, full] = FORMS[t.species ?? ''] ?? (t.evergreen ? FORMS.pine : FORMS.maple);
  const lo = t.y + t.height * clear, tall = t.height * (1 - clear), R = t.radius;
  let seed = (Math.round(t.x * 10) * 73856093) ^ (Math.round(t.z * 10) * 19349663);
  const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) | 0) >>> 8) / 16777216;
  const size = Math.max(0.5, Math.min(R, tall * 0.6) * 0.36 * full);
  for (let k = 0; k < CLUMPS; k++) {
    const u = 0.12 + (0.76 * (k + rnd())) / CLUMPS;
    const round = Math.sqrt(Math.max(0, 1 - ((u - waist) / (u < waist ? waist + 0.25 : 1.1 - waist)) ** 2));
    const wide = R * (round + (1 - u * 0.9 - round) * cone);
    const a = k * 2.4 + rnd(), d = Math.max(0, wide - size * 0.7) * (k % 3 === 0 ? 0.3 : 0.75 + 0.25 * rnd());
    s.lump(t.x + Math.cos(a) * d, lo + u * tall, t.z + Math.sin(a) * d, size * (0.8 + 0.4 * rnd()), size * (0.7 + 0.3 * rnd()), a);
  }
  const w = Math.max(0.1, t.trunk ?? t.height * 0.02), top = lo + tall * 0.4;
  s.need(8, 4);
  for (const [ox, oz] of [[w, 0], [0, w]]) {
    const q = s.point(t.x - ox, t.y, t.z - oz);
    s.point(t.x + ox, t.y, t.z + oz); s.point(t.x + ox * 0.6, top, t.z + oz * 0.6); s.point(t.x - ox * 0.6, top, t.z - oz * 0.6);
    s.tri(q, q + 1, q + 2); s.tri(q, q + 2, q + 3);
  }
}

export function covers(P: ArrayLike<number>, I: ArrayLike<number>, x: number, y: number, z: number) {
  for (let k = 0; k < I.length; k += 3) {
    const a = I[k] * 3, b = I[k + 1] * 3, c = I[k + 2] * 3;
    const ax = P[a], az = P[a + 2], bx = P[b] - ax, bz = P[b + 2] - az, cx = P[c] - ax, cz = P[c + 2] - az, px = x - ax, pz = z - az;
    const d = bx * cz - cx * bz;
    if (Math.abs(d) < 1e-6) continue;
    const u = (px * cz - cx * pz) / d, v = (bx * pz - px * bz) / d;
    if (u < 0 || v < 0 || u + v > 1) continue;
    if (P[a + 1] + u * (P[b + 1] - P[a + 1]) + v * (P[c + 1] - P[a + 1]) > y) return true;
  }
  return false;
}

interface Shell { P: Float32Array | null; I: Uint32Array | null; m: THREE.Matrix4 | null; half: Any; x: number; z: number; r: number; top: number }
interface Site { id: string; own: Set<string>; x: number; y: number; z: number; r: number; rooms: Polygon[]; spots: [number, number, number][] }

const sound = (p: Any): p is Polygon => Array.isArray(p?.[0]) && p[0].length > 2;
const G = globalThis as Any;

export class Casters {
  readonly stats = { shells: 0, trees: 0, triangles: 0, ms: 0, builds: 0 };
  enabled = true;
  ahead: () => Seen | null = () => null;
  private ctx: Ctx;
  private env: Any;
  private cs: Any = null;
  private mesh: THREE.Mesh;
  private soup = new Soup();
  private known = new WeakMap<object, Shell>();
  private site: Site | null = null;
  private lit = new THREE.Vector3();
  private sig = NaN;
  private wait = 0;
  private drawn = false;
  private stale = true;

  constructor(ctx: Ctx) {
    this.ctx = ctx; this.env = ctx.services.env;
    const mat = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
    mat.shadowSide = THREE.DoubleSide;
    const m = (this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat));
    m.name = 'env.inlookCasters';
    m.visible = false; m.castShadow = true; m.receiveShadow = false; m.frustumCulled = false;
    m.matrixAutoUpdate = false; m.raycast = () => {};
    ctx.scene.add(m);
  }

  tick(dt: number) {
    const cs = this.env.indoor?.rig?.sun?.cascades;
    if (cs?.soft && cs !== this.cs) this.join(cs);
    if (!this.site) return;
    const env = this.env;
    if (!env.within || (env.inside && env.building && env.building.id !== this.site.id)) { this.drop(); return; }
    if ((this.wait -= dt) > 0) return;
    this.wait = AGAIN;
    if (this.signature() !== this.sig || this.turned()) { this.stale = true; this.cs.dirty = true; }
  }

  set(on: boolean) { this.enabled = on; if (this.cs) this.cs.dirty = true; }

  private join(cs: Any) {
    this.cs = cs; this.stale = true;
    const S = cs.soft, was = S.around;
    S.around = (i: number, draw: () => void) => {
      const on = this.enabled && !cs.coarse && i < cs.splits.length - 1 && this.follow();
      this.mesh.visible = on;
      try { if (was) was(i, draw); else draw(); } finally { this.mesh.visible = false; }
    };
  }

  private drop() {
    this.site = null; this.stale = true; this.drawn = false;
    this.mesh.geometry.dispose(); this.mesh.geometry = new THREE.BufferGeometry();
    Object.assign(this.stats, { shells: 0, trees: 0, triangles: 0 });
  }

  private turned() { return this.env.host.state.keyDir.dot(this.lit) < TURNED; }

  private signature() {
    const n = (G.__cut?.notes?.collide ?? {}) as Any;
    return (n.standing ?? 0) * 64 + (n.hidden ?? 0) + (G.__inside?.hidden?.size ?? 0) * 1e7;
  }

  private follow() {
    const env = this.env, pre = env.inside ? null : this.ahead(), st = env.inside ? (this.ctx.services as Any).interiors?.inside : null;
    const b: Building | null = pre ? pre.survey && pre.building : env.inside && env.shell ? env.building ?? st?.building : null;
    if (!b || !sound(b.polygon)) return false;
    if (this.site?.id !== b.id) { this.site = this.siteOf(b, st?.building?.id === b.id ? st : null, pre?.survey); this.stale = true; }
    if (this.stale || this.turned()) this.build(this.site!);
    return this.drawn;
  }

  private siteOf(b: Building, st: Any, survey?: Any): Site {
    const I: Any = this.ctx.services.interiors, A = st ? I.authoredSurvey : survey, own = new Set<string>([b.id]);
    const extra = A ? (this.ctx.assets.get(A.id)?.extra as Any)?.interior : null;
    if (extra?.doors !== 'inner' && Array.isArray(extra?.alsoBuildings)) for (const id of extra.alsoBuildings) own.add(String(id));
    const carve = G.__door?.view?.spec?.carve;
    if (carve?.building === b.id) for (const id of carve.shells ?? []) own.add(id);
    const base = Number.isFinite(b.baseY) ? b.baseY : 0, rooms: Polygon[] = [], spots: [number, number, number][] = [];
    let lo = base;
    if (A?.rooms?.length) {
      for (const r of A.rooms) if (sound(r.room?.polygon)) {
        rooms.push(r.room.polygon); lo = Math.min(lo, r.y);
        if (r.spot?.at) spots.push([r.spot.at[0], (r.spot.y ?? r.y) + 1.2, r.spot.at[1]]);
      }
    } else for (const f of st?.interior?.floors ?? []) for (const r of f.rooms ?? []) if (sound(r.polygon)) {
      rooms.push(r.polygon);
      const y = base + (f.y ?? 0), ring = r.polygon[0];
      lo = Math.min(lo, y);
      const c = ring.reduce((s: XZ, p: XZ) => [s[0] + p[0] / ring.length, s[1] + p[1] / ring.length], [0, 0] as XZ);
      if (inPolygon(r.polygon, c[0], c[1])) spots.push([c[0], y + 1.2, c[1]]);
    }
    const B = boundsOf([b.polygon, ...rooms].flatMap((p) => p[0]));
    const step = Math.max(1, Math.ceil(spots.length / 24));
    return { id: b.id, own, x: (B.minX + B.maxX) / 2, y: lo, z: (B.minZ + B.maxZ) / 2, r: Math.min(200, Math.hypot(B.maxX - B.minX, B.maxZ - B.minZ) / 2) + RIM, rooms, spots: spots.filter((_, k) => k % step === 0) };
  }

  private shellOf(c: Any): Shell | null {
    const had = this.known.get(c);
    if (had) return had;
    const kind = c.shapeType();
    if (kind !== TRIMESH && kind !== CUBOID) return null;
    const t = c.translation(), q = c.rotation();
    const moved = kind === CUBOID || t.x !== 0 || t.y !== 0 || t.z !== 0 || q.w !== 1;
    const m = moved ? new THREE.Matrix4().compose(new THREE.Vector3(t.x, t.y, t.z), new THREE.Quaternion(q.x, q.y, q.z, q.w), new THREE.Vector3(1, 1, 1)) : null;
    const box = new THREE.Box3();
    let P: Float32Array | null = null, I: Uint32Array | null = null, half: Any = null;
    if (kind === CUBOID) { half = c.halfExtents(); box.set(at.set(-half.x, -half.y, -half.z), new THREE.Vector3(half.x, half.y, half.z)); }
    else { P = c.vertices(); I = c.indices(); for (let k = 0; k < P!.length; k += 3) box.expandByPoint(at.set(P![k], P![k + 1], P![k + 2])); }
    if (box.isEmpty()) return null;
    if (m) box.applyMatrix4(m);
    const s: Shell = { P, I, m, half, x: (box.min.x + box.max.x) / 2, z: (box.min.z + box.max.z) / 2, r: Math.hypot(box.max.x - box.min.x, box.max.z - box.min.z) / 2, top: box.max.y };
    this.known.set(c, s);
    return s;
  }

  private encloses(s: Shell, site: Site) {
    if (!s.P || s.m || Math.hypot(s.x - site.x, s.z - site.z) > s.r + site.r) return false;
    let n = 0;
    const most = Math.max(1, site.spots.length * 0.25);
    for (const [x, y, z] of site.spots) if (y < s.top && covers(s.P, s.I!, x, y, z) && ++n >= most) return true;
    return false;
  }

  private build(site: Site) {
    const t0 = performance.now(), ctx = this.ctx, S: Any = ctx.services, d: THREE.Vector3 = this.env.host.state.keyDir;
    this.stale = false; this.wait = AGAIN; this.lit.copy(d); this.sig = this.signature();
    const beam = beamOf(d), soup = this.soup;
    soup.v = soup.i = 0;
    let shells = 0, trees = 0;
    if (beam) {
      const swath = new Swath(site.x, site.y, site.z, site.r, beam), gone = new Set<string>([...site.own, ...(G.__inside?.hidden ?? [])]), skip = new Set<Any>();
      const C: Any = collide;
      for (const id of gone) for (const c of (C.hosted ?? C.find)(id)) skip.add(c);
      const ph: Any = ctx.physics;
      ph?.world?.forEachCollider((c: Any) => {
        const tag = ph.tagOf(c);
        if (!tag?.id || (tag.kind !== 'building' && tag.kind !== 'landmark') || gone.has(tag.id) || skip.has(c) || !c.isEnabled() || c.isSensor() || c.parent()) return;
        const s = this.shellOf(c);
        if (!s || !swath.holds(s.x, s.z, s.r, s.top) || this.encloses(s, site)) return;
        if (s.P) soup.mesh(s.P, s.I!, s.m); else soup.box(s.half, s.m!);
        shells++;
      });
      const nat = S.nature;
      if (typeof nat?.treesNear === 'function') {
        const far = Math.min(GROVE, beam.reach), mid = far / 2;
        for (const t of nat.treesNear(site.x + beam.x * mid, site.z + beam.z * mid, site.r + mid + 10) as Tree[]) {
          if (!(t.height > 3 && t.radius > 0.5) || (nat.season === 'winter' && !t.evergreen) || !swath.holds(t.x, t.z, t.radius, t.y + t.height, far)) continue;
          if (site.rooms.some((p) => inPolygon(p, t.x, t.z))) continue;
          crown(soup, t); trees++;
        }
      }
    }
    const g = new THREE.BufferGeometry();
    this.drawn = soup.i > 0;
    if (this.drawn) {
      g.setAttribute('position', new THREE.BufferAttribute(soup.pos.slice(0, soup.v * 3), 3));
      g.setIndex(new THREE.BufferAttribute(soup.idx.slice(0, soup.i), 1));
      g.computeBoundingSphere();
    }
    this.mesh.geometry.dispose(); this.mesh.geometry = g;
    if (this.stats.builds++) for (let i = 0; i < this.cs.splits.length; i++) this.cs.redraw?.(i);
    Object.assign(this.stats, { shells, trees, triangles: soup.i / 3, ms: +(performance.now() - t0).toFixed(1) });
  }
}
