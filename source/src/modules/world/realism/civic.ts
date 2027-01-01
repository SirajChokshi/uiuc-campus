import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Quality } from '../../../core/types.ts';
import type { MaterialsService } from '../../materials/api.ts';
import { quenchedPart } from '../douse.ts';
import { ShadowSoup, farCascade, type Inst } from '../bake.ts';
import type { Model } from '../model.ts';
import { clamp, hash2, rng } from '../util.ts';
import type { Free } from '../../../core/vacancy.ts';
import type { Item } from '../props.ts';
import { Away, type Gone } from '../vacancy.ts';
import { F as FIN, type Part } from './civic-kit.ts';
import { civicMaterial, type CivicMaterial } from './civic-material.ts';
import { itemSpec, mastSpec, partOf, pedSpec, type Spec } from './civic-models.ts';

type N = any;
const T = TSL as N;

interface Proto { s: Spec; lods: (Part | undefined)[]; near: number; mid: number; far: number; used?: number }
interface Placed extends Inst { p: Proto; cx: number; cz: number; du: number; dv: number; mid: boolean; away?: boolean }

const CELL = 128;

class Batch {
  mesh: THREE.Mesh;
  private pos = new Float32Array(0); private nor = new Int8Array(0); private uv = new Float32Array(0);
  private col = new Uint8Array(0); private aux = new Uint8Array(0); private idx = new Uint32Array(0);
  private nv = 0; private ni = 0;
  held: [Placed, Part][] = [];
  constructor(name: string) {
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry());
    Object.assign(this.mesh, { name, frustumCulled: false, matrixAutoUpdate: false, visible: false, receiveShadow: true });
  }
  reset(nv: number, ni: number) {
    this.nv = this.ni = 0;
    if (this.pos.length >= nv * 3 && this.idx.length >= ni && this.pos.length) return;
    const V = Math.ceil(nv * 1.5) + 2048;
    this.pos = new Float32Array(V * 3); this.nor = new Int8Array(V * 4); this.uv = new Float32Array(V * 2); this.col = new Uint8Array(V * 4); this.aux = new Uint8Array(V * 4);
    this.idx = new Uint32Array(Math.ceil(ni * 1.5) + 8192);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(this.nor, 4, true));
    g.setAttribute('uv', new THREE.BufferAttribute(this.uv, 2)); g.setAttribute('ccol', new THREE.BufferAttribute(this.col, 4, true)); g.setAttribute('caux', new THREE.BufferAttribute(this.aux, 4, true));
    g.setIndex(new THREE.BufferAttribute(this.idx, 1));
    this.mesh.geometry.dispose(); this.mesh.geometry = g;
  }
  add(p: Part, o: Placed) {
    const { c, s } = o, q = p.pos, r = p.nor, P = this.pos, M = this.nor, n = q.length / 3, base = this.nv;
    for (let i = 0; i < n; i++) {
      const a = i * 3, b = (base + i) * 3, e = i * 4, f = (base + i) * 4;
      P[b] = o.x + q[a] * c + q[a + 2] * s; P[b + 1] = o.y + q[a + 1]; P[b + 2] = o.z - q[a] * s + q[a + 2] * c;
      M[f] = r[e] * c + r[e + 2] * s; M[f + 1] = r[e + 1]; M[f + 2] = r[e + 2] * c - r[e] * s;
    }
    shift(this.uv, base * 2, p, o.du, o.dv);
    this.col.set(p.col, base * 4); this.aux.set(p.aux, base * 4);
    for (let i = 0; i < p.idx.length; i++) this.idx[this.ni + i] = p.idx[i] + base;
    this.nv += n; this.ni += p.idx.length;
  }
  commit() {
    const g = this.mesh.geometry;
    this.mesh.visible = this.ni > 0; this.mesh.userData.tris = this.ni / 3;
    if (!this.ni) return;
    g.setDrawRange(0, this.ni);
    const flush = (a: THREE.BufferAttribute, n: number) => { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; };
    for (const k in g.attributes) flush(g.attributes[k] as THREE.BufferAttribute, this.nv);
    flush(g.index!, this.ni);
  }
}
function shift(out: Float32Array, at: number, p: Part, du: number, dv: number) {
  if (!pinned(p)) { for (let i = 0; i < p.uv.length; i += 2) { out[at + i] = p.uv[i] + du; out[at + i + 1] = p.uv[i + 1] + dv; } return; }
  for (let i = 0; i < p.uv.length; i += 2) { const f = p.aux[i * 2], fixed = f === FIN.punched || f === FIN.led; out[at + i] = p.uv[i] + (fixed ? 0 : du); out[at + i + 1] = p.uv[i + 1] + (fixed ? 0 : dv); }
}

const uses = new WeakMap<Part, number[]>();
function finishes(p: Part) {
  let v = uses.get(p);
  if (!v) { const seen = new Set<number>(); for (let i = 0; i < p.aux.length; i += 4) if (p.aux[i] !== p.aux[i - 4] || !i) seen.add(p.aux[i]); uses.set(p, (v = [...seen])); }
  return v;
}
const pinned = (p: Part) => finishes(p).some((f) => f === FIN.punched || f === FIN.led);

const SLICE = 6;

export class Civic {
  group = new THREE.Group();
  private cells = new Map<number, Placed[]>();
  placed = new Map<object, Placed>();
  private protos = new Map<string, Proto>();
  private near: Batch; private far: Batch;
  private shadows: ShadowSoup[] = [];
  private look: CivicMaterial | undefined; private makeLook: () => CivicMaterial;
  private night = 0; private time: N = T.uniform(0);
  private sprays: THREE.Mesh[] = [];
  private last = { x: 1e9, y: 0, z: 1e9, dx: 0, dz: 0 };
  home = { x: 1e9, z: 1e9 };
  private caster = { x: 1e9, z: 1e9 };
  private around: Placed[] = [];
  private owed = false;
  signs = new Set<string>();
  private reach = 0; private widest = 0; private shadowReach: number;
  private capture: boolean;
  private budget: number;

  constructor(M: Model, drawn: number[], lib: MaterialsService, q: Quality, scale: number, shadows: number, o: { capture?: boolean; flowing?: boolean } = {}) {
    this.makeLook = () => civicMaterial(lib, q);
    this.shadowReach = shadows; this.capture = !!o.capture; this.budget = 260000 * scale;
    this.near = new Batch('world.civic'); this.far = new Batch('world.civic_far');
    this.group.name = 'world.civics'; this.group.matrixAutoUpdate = false;
    if (shadows) { this.shadows = [new ShadowSoup('world.civic_shadow', (c) => !farCascade(c)), new ShadowSoup('world.civic_shadow_far', farCascade)]; for (const s of this.shadows) this.group.add(s.mesh); }
    const skip = new Set(drawn), F = M.F;
    let water: THREE.Material | undefined;
    const put = (s: Spec | undefined, at: { x: number; y: number; z: number; yaw: number }) => {
      if (!s) return;
      if (s.marks) for (const q of s.build(0, true).signs) this.signs.add(q.key);
      let p = this.protos.get(s.key);
      if (!p) {
        const near = clamp(s.size * 9, 14, 70) * scale, mid = Math.min(clamp(s.size * 30, 45, 200) * scale, s.reach * scale);
        p = { s, lods: [], near: Math.min(near, mid), mid, far: s.reach * scale };
        this.protos.set(s.key, p);
        this.reach = Math.max(this.reach, p.far); this.widest = Math.max(this.widest, p.mid);
      }
      const c = Math.cos(at.yaw), sn = Math.sin(at.yaw), cx = s.cx ?? 0;
      const it: Placed = { x: at.x, y: at.y, z: at.z, c, s: sn, sx: 1, sy: 1, p, cx: at.x + cx * c, cz: at.z - cx * sn, du: hash2(at.x * 10, at.z * 10, 1) * 3, dv: hash2(at.x * 10, at.z * 10, 2) * 3, mid: false };
      const key = this.key(Math.floor(at.x / CELL), Math.floor(at.z / CELL));
      let l = this.cells.get(key); if (!l) this.cells.set(key, (l = [])); l.push(it);
      this.placed.set(at, it);
      if (s.spray && o.flowing !== false) {
        water ??= this.water();
        const [y, spread, drop, rise] = s.spray, m = new THREE.Mesh(jets(spread, drop, rise), water);
        m.name = 'world.civic_water'; m.visible = false; m.position.set(at.x, at.y + y, at.z); m.updateMatrix(); m.matrixAutoUpdate = false;
        this.group.add(m); this.sprays.push(m);
      }
      return it;
    };
    F.items.forEach((it, i) => { if (it.off || skip.has(i)) return; const q = put(itemSpec(it), it); if (q && !q.p.s.spray) q.owner = it; });
    let base = F.items.length + F.barriers.length;
    F.poles.forEach((p, i) => { if (!skip.has(base + i)) put(mastSpec(p), p); });
    base += F.poles.length;
    F.peds.forEach((p, i) => { const d = skip.has(base + i); if (!(d && p.more?.model)) put(pedSpec(p, d), p); });
  }
  private key(i: number, j: number) { return (i + 512) * 1024 + j + 512; }
  private *within(x: number, z: number, r: number) {
    for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++) for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) { const l = this.cells.get(this.key(i, j)); if (l) yield* l; }
  }
  private lod(p: Proto, l: number) { p.used = this.clock; return (p.lods[l] ??= partOf(p.s, l)); }
  private clock = 0;
  private fill(b: Batch, list: [Placed, Part][]) {
    if (list.length === b.held.length && list.every(([o, p], i) => b.held[i][0] === o && b.held[i][1] === p)) return;
    b.held = list;
    if (list.length) {
      if (!this.look) { this.look = this.makeLook(); this.look.night.value = this.night; for (const q of [this.near, this.far]) { q.mesh.material = this.look.mat; this.group.add(q.mesh); } }
      for (const [, p] of list) this.look.need(finishes(p));
    }
    let nv = 0, ni = 0;
    for (const [, p] of list) { nv += p.pos.length / 3; ni += p.idx.length; }
    b.reset(nv, ni);
    for (const [o, p] of list) b.add(p, o);
    b.commit();
  }

  settle(x: number, z: number) {
    for (const o of this.within(x, z, 120)) { const d = Math.hypot(o.cx - x, o.cz - z); if (d < o.p.mid) this.lod(o.p, 1); if (d < o.p.near) this.lod(o.p, 0); }
    this.last.x = 1e9;
  }

  update(eye: { x: number; y: number; z: number }, dx = 0, dz = 0, half = Math.PI) {
    if (!this.protos.size) return;
    const { x, y, z } = eye, cull = half < 2.8 && (dx !== 0 || dz !== 0), L = this.last, moved = Math.hypot(x - L.x, z - L.z);
    if (!this.owed && moved < 2 && Math.abs(y - L.y) < 4 && (cull ? dx * L.dx + dz * L.dz > 0.97 : !L.dx && !L.dz)) return;
    const jump = Math.hypot(x - this.home.x, z - this.home.z) > 150;
    this.last = { x, y, z, dx: cull ? dx : 0, dz: cull ? dz : 0 };
    let fresh = false;
    if (Math.hypot(x - this.home.x, z - this.home.z) > 16) {
      this.home = { x, z }; fresh = true;
      if (++this.clock % 16 === 0) for (const p of this.protos.values()) if (this.clock - (p.used ?? 0) > 40) p.lods[0] = undefined;
      for (const o of this.around) o.mid = false;
      this.around = [];
      for (const o of this.within(x, z, this.widest + 24)) if (Math.hypot(o.cx - x, o.cz - z) < o.p.mid) { o.mid = true; this.around.push(o); }
    }
    if (fresh) {
      const list: [Placed, Part][] = [];
      for (const o of this.within(x, z, this.reach + 24)) {
        if (o.mid || o.away) continue;
        const d = Math.hypot(o.cx - x, o.cz - z);
        if (d < o.p.far) { const p = this.lod(o.p, 2); if (p.idx.length) list.push([o, p]); }
      }
      this.fill(this.far, list);
      for (const s of this.sprays) s.visible = Math.hypot(s.position.x - x, s.position.z - z) < 150;
    }

    const t0 = performance.now(), free = jump || this.capture, cosA = Math.cos(half + 0.32), sinA = Math.sin(half + 0.32);
    const was = this.owed;
    this.owed = false;
    const cand: [number, Placed][] = [];
    for (const o of this.around) {
      if (o.away) continue;
      const ox = o.cx - x, oz = o.cz - z;
      if (cull && Math.abs(ox * dz - oz * dx) * cosA - (ox * dx + oz * dz) * sinA > o.p.s.size + 5) continue;
      cand.push([Math.hypot(ox, oz, Math.max(0, y - o.y - o.p.s.size)), o]);
    }
    cand.sort((a, b) => a[0] / a[1].p.near - b[0] / b[1].p.near);
    let spent = 0;
    const list: [Placed, Part][] = [];
    for (const [d, o] of cand) {
      const p = o.p;
      let l = d < p.near && spent < this.budget ? 0 : 1;
      if (!p.lods[l] && l < 2 && !free && performance.now() - t0 > SLICE) { this.owed = true; l = p.lods[1] ? 1 : 2; }
      const g = this.lod(p, l);
      if (!l) spent += g.idx.length / 3;
      if (g.idx.length) list.push([o, g]);
    }
    this.fill(this.near, list);
    if (Math.hypot(x - this.caster.x, z - this.caster.z) > 8 || (was && !this.owed)) { this.caster = { x, z }; this.cast(x, z); }
  }

  private cast(x: number, z: number) {
    const [near, far] = this.shadows;
    if (!near) return;
    near.reset(); far.reset();
    for (const o of this.within(x, z, this.shadowReach + 10)) {
      const d = Math.hypot(o.cx - x, o.cz - z);
      if (d > this.shadowReach || d > o.p.far || o.away) continue;
      if (d < 45) near.add(o.p.lods[1] ?? this.lod(o.p, 2), o); else if (d < 110) near.add(this.lod(o.p, 2), o);
      if (o.p.s.tall) far.add(this.lod(o.p, 2), o);
    }
    near.commit(); far.commit();
  }

  detach(at: object, out = false) {
    const o = this.placed.get(at);
    if (!o) return null;
    const part = out ? quenchedPart(this.lod(o.p, 0)) : this.lod(o.p, 0);
    if (!this.look) this.fill(this.far, [[o, part]]);
    this.look!.need(finishes(part));
    const b = new Batch('world.loose');
    b.reset(part.pos.length / 3, part.idx.length); b.add(part, { ...o, x: 0, y: 0, z: 0, c: 1, s: 0 }); b.commit();
    const m = b.mesh, g = m.geometry;
    g.boundingBox = new THREE.Box3().setFromArray(part.pos); g.boundingSphere = g.boundingBox.getBoundingSphere(new THREE.Sphere());
    Object.assign(m, { material: this.look!.mat, frustumCulled: true, castShadow: this.shadows.length > 0, matrixAutoUpdate: true });
    const away = (v: boolean) => { o.away = v; this.last.x = this.home.x = this.caster.x = 1e9; };
    away(true);
    return { mesh: m, free: () => { g.dispose(); away(false); } };
  }

  private gone = new Away<Placed>();
  vacate(v: Free | null, left: Gone) { if (this.gone.set(v, (x, z, r) => this.within(x, z, r), (o) => o.owner as Item | undefined, (o) => o.p.s.size, left)) this.last.x = this.home.x = this.caster.x = 1e9; }

  setTime(t: number) { this.time.value = t; }
  setNight(n: number) { this.night = n; if (this.look) this.look.night.value = n; }

  private water() {
    const m = new THREE.MeshStandardNodeMaterial({ color: 0xd4e4ee, roughness: 0.5, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true });
    const uv = T.uv(), a = uv.y.sub(this.time.mul(1.6)).mul(22);
    const streak = T.smoothstep(0.15, 0.9, T.sin(a).mul(0.25).add(T.sin(a.mul(0.37)).mul(0.2)).add(T.sin(a.mul(2.1)).mul(0.12)).add(0.5));
    m.opacityNode = streak.mul(0.35).add(0.12).mul(T.smoothstep(0.1, 1, T.abs(uv.x)).oneMinus());
    m.name = 'world.civic_water'; m.userData.weather = false;
    return m;
  }
}

function jets(spread: number, drop: number, rise: number) {
  const R = rng(19), P: number[] = [], U: number[] = [], I: number[] = [], S = 14;
  for (let i = 0; i < 28; i++) {
    const core = i < 8, a = (i / 28) * Math.PI * 14, c = Math.cos(a), s = Math.sin(a);
    const up = rise * (core ? 0.9 + R() * 0.2 : 0.5 + R() * 0.45), far = spread * (core ? 0.08 + R() * 0.2 : 0.7 + R() * 0.4);
    const v = Math.sqrt(19.6 * up), end = (v + Math.sqrt(v * v + 19.6 * drop)) / 9.8, seed = R() * 10, w0 = 0.015 + rise * 0.02;
    for (const k of [0, 1]) {
      const b = P.length / 3;
      for (let j = 0; j <= S; j++) {
        const t = (end * j) / S, r = far * (j / S), y = v * t - 4.9 * t * t, w = w0 * (1 + (2.5 * j) / S), dy = (v - 9.8 * t) * end, l = Math.hypot(far, dy) || 1;
        const [ox, oy, oz] = k ? [(-c * dy) / l, far / l, (-s * dy) / l] : [-s, 0, c];
        for (const q of [-1, 1]) { P.push(c * r + ox * w * q, y + oy * w * q, s * r + oz * w * q); U.push(q, t + seed); }
        if (j) { const o = b + j * 2; I.push(o - 2, o - 1, o, o - 1, o + 1, o); }
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals();
  return g;
}
