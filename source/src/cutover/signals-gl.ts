
import * as THREE from 'three/webgpu';
import type { Any } from './api.ts';

type GlCore = Any;
interface GlPiece { id: number; layer: string; model: number; verts: ArrayBuffer; nVerts: number; index: Uint32Array; clusters: Float32Array; nClusters: number; material: Uint32Array; inst: Float32Array; instU: Uint32Array; nInst: number; instModel: Uint32Array; instHidden: Uint8Array }
interface GlView { kind: string; eye: Float32Array; lod: number; minK: number; far: number; carve: { near(x: number, z: number, r: number): boolean; clears(...p: number[]): boolean } | null }
interface GlSubmit { add(p: GlPiece): void; drop(p: GlPiece): void; changed(p: GlPiece, what: string, from: number, n: number): void; prepare(v: GlView): void; stats(): { draws: number; tris: number }; dispose(): void }
const CLUSTER = 12, VERTEX_BYTES = 32, C = { first: 4, count: 5, pass: 6, near: 7, far: 8 }, HIDE = { shown: 0 }, PASS = { opaque: 0 };
const ATTR = { pos: 'position', n: 'normal', uv: 'uv', tint: 'glTint', ids: 'glIds' };
import type { Head } from './signals-heads.ts';

const NONE = 0xffffffff, FAR = 1e8;
const STEP = 2;

interface Lamp { bit: number; lit: number; dark: number; split: boolean; was: boolean }
interface Shape { piece: GlPiece; verts: ArrayBuffer; f: Float32Array; n: Int8Array; index: Uint32Array; bit: Uint8Array; lit: Uint32Array; dark: Uint32Array; lamps: number; was: number; near: number; far: number; r: number }
interface Live extends Head { p: GlPiece; k: number; s: Shape; key: string; mask: number; at: number; show(m: number): void }

const idOf = (u: Uint32Array, i: number) => (u[i * 8 + 7] & 0xffff) | ((u[i * 8 + 3] >>> 24) << 16);
const dyn = (a: THREE.TypedArray, n: number, norm = false) => new THREE.BufferAttribute(a, n, norm).setUsage(THREE.DynamicDrawUsage);
const touch = (a: THREE.BufferAttribute, from: number, n: number) => { a.addUpdateRange(from * a.itemSize, n * a.itemSize); a.needsUpdate = true; };

export async function open(gl: GlCore): Promise<GlSignals | null> {
  const M = await gl.module('signals.js');
  const found: { L: Any; i: number; twin: number; state: number; was: boolean }[] = [];
  for (const L of gl.layers) {
    if (!L.models?.length) continue;
    for (const l of M.light(L)) {
      const rest = { ...L.materials[l.i] }, tex = { ...rest.tex };
      delete rest.emissive; delete tex.emissive;
      found.push({ L, i: l.i, twin: L.materials.push({ ...rest, tex }) - 1, state: l.state, was: l.was });
    }
  }
  if (!found.length) return null;
  return new GlSignals(gl, found, M.SPLIT, M.BEACON, M.anchor);
}

export class GlSignals {
  stats = { materials: 0, models: 0, heads: 0, writes: 0, drawn: 0 };
  private gl: GlCore;
  private found: { L: Any; i: number; twin: number; state: number; was: boolean }[];
  private split: number; private beacon: number;
  private lamps = new Map<number, Lamp>();
  private layers = new Set<string>();
  private shapes = new Map<number, Shape>();
  private named: Any[] = [];
  private widest = new Map<string, number>();
  private heads = new Map<GlPiece, Live[]>();
  private bound: ((h: Head) => void) | null = null;
  private H: Any = null;
  private anchor: Any;
  private hold: (key: string, x: number, z: number, lamps: number) => string = (key) => key;

  private mesh: THREE.Mesh | null = null;
  private A: Record<'pos' | 'n' | 'uv' | 'tint' | 'ids' | 'index', THREE.BufferAttribute> | null = null;
  private capV = 0; private capI = 0;
  private early = new Set<GlPiece>();
  private placed: Live[] = [];
  private stale = true; private relit = new Set<Live>(); private moved = new Set<Live>(); private reindex = true;
  private eye = [NaN, NaN]; private lod = 0; private stretch = 1; private carved: unknown = null;

  constructor(gl: GlCore, found: GlSignals['found'], split: number, beacon: number, anchor?: Any) { this.gl = gl; this.found = found; this.split = split; this.beacon = beacon; this.anchor = anchor;
    let submit: GlSubmit | undefined;
    Object.defineProperty(gl, 'submit', { configurable: true, enumerable: true, get: () => submit, set: (v: GlSubmit) => { submit = v; if (v) this.wrap(v); } });
  }

  private wrap(S: GlSubmit) {
    const gl = this.gl;
    if (this.lamps.size) return;
    for (const { L, i, twin, state, was } of this.found) {
      const b = gl.bases[L.name];
      this.lamps.set(b + i, { bit: state === this.split ? this.beacon : 1 << state, lit: b + i, dark: b + twin, split: state === this.split, was });
      this.layers.add(L.name);
    }
    this.stats.materials = this.lamps.size;
    for (const L of gl.layers) for (const m of (L.models ?? []) as Any[]) {
      this.named.push(m);
      if (this.layers.has(L.name) && m.name) this.widest.set(m.name, Math.max(this.widest.get(m.name) ?? 0, m.r ?? 0));
    }
    this.H = (gl.store as Any).hide ?? gl.app.hiding;
    if (this.anchor) this.hold = this.anchor(this.H, this.stats);
    gl.app.signals = {
      stats: this.stats,
      bind: (f: ((h: Head) => void) | null) => { this.bound = f; for (const l of this.heads.values()) for (const h of l) { if (f) f(h); else h.show(h.s.was); } },
      heads: () => [...this.heads.values()].flat(),
    };
    const add = S.add.bind(S), drop = S.drop.bind(S), changed = S.changed.bind(S), prepare = S.prepare.bind(S), dispose = S.dispose.bind(S), stats = S.stats.bind(S);
    S.add = (p) => {
      if (this.layers.has(p.layer)) {
        if (p.model >= 0) {
          if (this.only(p)) {
            if (!this.shapes.has(p.model)) { this.take(p); for (const q of this.early) if (q.instModel.includes(p.model)) this.enter(q); }
            p.nClusters = 0; p.index = new Uint32Array(0);
          }
        } else if (p.nInst) this.enter(p);
      }
      add(p);
    };
    S.drop = (p) => {
      if (p.model >= 0) { if (this.shapes.get(p.model)?.piece === p) this.leave(p.model); }
      else { this.early.delete(p); this.exit(p); }
      drop(p);
    };
    S.changed = (p, what, from, n) => {
      changed(p, what, from, n);
      if (what === 'instances') for (const h of this.heads.get(p) ?? []) if (h.k >= from && h.k < from + n) this.moved.add(h);
    };
    S.prepare = (v) => {
      prepare(v);
      if (v.kind === 'main') this.update(v);
    };
    S.stats = () => { const s = stats(); return this.stats.drawn ? { ...s, draws: s.draws + 1, tris: s.tris + this.stats.drawn } : s; };
    S.dispose = () => { this.dispose(); dispose(); };
  }

  private only(p: GlPiece) {
    if (!p.nClusters) return false;
    const u = new Uint32Array(p.verts), K = p.clusters;
    for (let c = 0; c < p.nClusters; c++) {
      if (K[c * CLUSTER + C.pass] !== PASS.opaque || !this.lamps.has(p.material[c])) return false;
      for (let i = K[c * CLUSTER + C.first], e = i + K[c * CLUSTER + C.count]; i < e; i++) if (!this.lamps.has(idOf(u, p.index[i]))) return false;
    }
    return true;
  }

  private take(p: GlPiece) {
    if (!this.only(p)) return false;
    const u = new Uint32Array(p.verts), K = p.clusters;
    const map = new Int32Array(p.nVerts).fill(-1), index = new Uint32Array(p.index.length);
    let nv = 0, near = Infinity, far = 0, lamps = 0, was = 0;
    for (let i = 0; i < index.length; i++) { const v = p.index[i]; if (map[v] < 0) map[v] = nv++; index[i] = map[v]; }
    for (let c = 0; c < p.nClusters; c++) { near = Math.min(near, K[c * CLUSTER + C.near]); far = Math.max(far, K[c * CLUSTER + C.far]); }
    const verts = new ArrayBuffer(nv * VERTEX_BYTES), o = new Uint32Array(verts), f = new Float32Array(verts);
    const bit = new Uint8Array(nv), lit = new Uint32Array(nv), dark = new Uint32Array(nv);
    for (let v = 0; v < p.nVerts; v++) {
      const w = map[v];
      if (w < 0) continue;
      o.set(u.subarray(v * 8, v * 8 + 8), w * 8);
      const L = this.lamps.get(idOf(u, v))!;
      lamps |= L.bit; if (L.was) was |= L.bit;
      bit[w] = L.split ? (f[w * 8] * f[w * 8 + 2] > 0 ? 64 : 32) : L.bit;
      lit[w] = L.lit; dark[w] = L.dark;
    }
    const d = this.named[p.model], r = Math.max(d?.r ?? 0, this.widest.get(d?.name) ?? 0) || (this.gl.store.models.get(p.model)?.radius ?? 1);
    this.shapes.set(p.model, { piece: p, verts, f, n: new Int8Array(verts), index, bit, lit, dark, lamps, was, near, far, r });
    this.stats.models = this.shapes.size;
    return true;
  }

  private leave(model: number) {
    this.shapes.delete(model); this.stats.models = this.shapes.size;
    for (const [p, l] of this.heads) if (l.some((h) => p.instModel[h.k] === model)) {
      for (const h of l) if (p.instModel[h.k] === model) this.gone(h);
      const rest = l.filter((h) => h.alive);
      if (rest.length) this.heads.set(p, rest); else this.heads.delete(p);
    }
  }

  private keyAt(p: GlPiece, k: number): string {
    for (const [key, e] of (this.H?.kept?.(p.id)?.keys ?? []) as Iterable<[string, { i: number[] }]>) for (let j = 0; j < e.i.length; j += 2) if (k >= e.i[j] && k < e.i[j] + e.i[j + 1]) return key;
    return '';
  }

  private enter(p: GlPiece) {
    const had = this.heads.get(p) ?? [], list: Live[] = [];
    let waits = false;
    for (let k = 0; k < p.nInst; k++) {
      const s = this.shapes.get(p.instModel[k]);
      if (!s) { if (!waits && !this.gl.store.models.has(p.instModel[k])) waits = true; continue; }
      if (had.some((h) => h.k === k)) continue;
      const K = this.H?.kept?.(p.id), f: Float32Array = K?.if_ ?? p.inst, o = k * 16, key = this.hold(this.keyAt(p, k), f[o + 3], f[o + 11], s.lamps), self = this;
      const h: Live = {
        p, k, s, key, x: f[o + 3], y: f[o + 7], z: f[o + 11], yaw: Math.atan2(f[o + 2], f[o]), lamps: s.lamps,
        mask: s.was, alive: true, at: -1,
        get gone() { return !!key && !!self.H?.gone(key); },
        show(m) { if (!h.alive || m === h.mask) return; h.mask = m; self.stats.writes++; if (h.at >= 0) self.relit.add(h); },
      };
      list.push(h);
    }
    if (waits) this.early.add(p); else this.early.delete(p);
    if (!list.length) return;
    this.heads.set(p, had.length ? [...had, ...list] : list); this.stats.heads += list.length; this.stale = true;
    if (this.bound) for (const h of list) this.bound(h);
  }

  private gone(h: Live) { (h as { alive: boolean }).alive = false; this.stats.heads--; this.stale = true; }
  private exit(p: GlPiece) {
    const l = this.heads.get(p);
    if (!l) return;
    for (const h of l) this.gone(h);
    this.heads.delete(p);
  }

  private room(nv: number, ni: number) {
    if (nv <= this.capV && ni <= this.capI) return;
    this.free();
    const V = (this.capV = Math.max(4096, 2 ** Math.ceil(Math.log2(nv)))), I = (this.capI = Math.max(16384, 2 ** Math.ceil(Math.log2(ni))));
    const A = (this.A = { pos: dyn(new Float32Array(V * 3), 3), n: dyn(new Float32Array(V * 4), 4), uv: dyn(new Float32Array(V * 2), 2), tint: dyn(new Uint8Array(V * 4), 4, true), ids: dyn(new Uint16Array(V * 2), 2), index: dyn(new Uint32Array(I), 1) });
    const g = new THREE.BufferGeometry();
    for (const k of ['pos', 'n', 'uv', 'tint', 'ids'] as const) g.setAttribute(ATTR[k], A[k]);
    g.setIndex(A.index);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    g.setDrawRange(0, 0);
    const any = this.gl.materials[[...this.lamps.keys()][0]];
    const m: THREE.Mesh = (this.mesh = this.gl.kit.mesh(g, { pass: PASS.opaque, variant: any.kind.variant, instanced: false, packed: false }));
    m.name = 'gl.signals'; m.castShadow = false;
  }

  private free() {
    if (this.mesh) this.gl.kit.free(this.mesh);
    this.mesh = null; this.A = null; this.capV = this.capI = 0;
  }

  private lay() {
    let nv = 0, ni = 0;
    for (const l of this.heads.values()) for (const h of l) { nv += h.s.bit.length; ni += h.s.index.length; }
    this.placed = []; this.relit.clear(); this.moved.clear(); this.stale = false; this.reindex = true;
    if (!nv) { if (this.mesh) this.mesh.visible = false; this.stats.drawn = 0; return; }
    this.room(nv, ni);
    const A = this.A!, uv = A.uv.array as Float32Array, tint = new Uint32Array((A.tint.array as Uint8Array).buffer);
    let at = 0;
    for (const l of this.heads.values()) for (const h of l) {
      h.at = at;
      const s = h.s, u = new Uint32Array(s.verts);
      for (let i = 0; i < s.bit.length; i++) { uv[(at + i) * 2] = s.f[i * 8 + 4]; uv[(at + i) * 2 + 1] = s.f[i * 8 + 5]; tint[at + i] = u[i * 8 + 6]; }
      this.place(h); this.light(h);
      this.placed.push(h); at += s.bit.length;
    }
    for (const k of ['pos', 'n', 'uv', 'tint', 'ids'] as const) { A[k].clearUpdateRanges(); touch(A[k], 0, at); }
  }

  private place(h: Live) {
    const m = h.p.inst, o = h.k * 16, s = h.s, P = this.A!.pos.array as Float32Array, N = this.A!.n.array as Float32Array;
    for (let i = 0; i < s.bit.length; i++) {
      const a = i * 8, b = h.at + i, x = s.f[a], y = s.f[a + 1], z = s.f[a + 2];
      const nx = s.n[i * 32 + 12] / 127, ny = s.n[i * 32 + 13] / 127, nz = s.n[i * 32 + 14] / 127;
      for (let r = 0; r < 3; r++) {
        const q = o + r * 4;
        P[b * 3 + r] = m[q] * x + m[q + 1] * y + m[q + 2] * z + m[q + 3];
        N[b * 4 + r] = m[q] * nx + m[q + 1] * ny + m[q + 2] * nz;
      }
    }
  }

  private light(h: Live) {
    const s = h.s, I = this.A!.ids.array as Uint16Array, N = this.A!.n.array as Float32Array;
    for (let i = 0; i < s.bit.length; i++) {
      const id = h.mask & s.bit[i] ? s.lit[i] : s.dark[i], b = h.at + i;
      I[b * 2] = id & 0xffff; I[b * 2 + 1] = 0; N[b * 4 + 3] = (id >>> 16) / 127;
    }
  }

  private inRange(h: Live, v: GlView) {
    const m = h.p.inst, o = h.k * 16, s = h.s;
    if (h.p.instHidden[h.k] !== HIDE.shown || h.p.instU[o + 12] === NONE) return false;
    const x = m[o + 3], y = m[o + 7], z = m[o + 11], d = Math.hypot(x - v.eye[0], z - v.eye[2]);
    const near = Math.max(s.near, m[o + 14]), far = Math.min(s.far, m[o + 15]);
    if (v.carve?.near(x, z, 0) && v.carve.clears(x, y + 2, z, x, y + 3, z, x + 1, y + 2, z)) return false;
    if (v.far > 0 && d - s.r > v.far) return false;
    const G = this.gl.shared.glcull;
    if (G?.culler && G.settings?.prop) {
      const k = G.settings.prop, st: number = G.culler.stretch ?? 1, scale = k.lod * (v.lod / (this.gl.config.lod || 1)) * st ** 1.2;
      if (d * scale < near || (far < FAR && d * scale >= far) || (k.far && d >= k.far)) return false;
      return !k.px || d < (s.r * 1800) / (k.px * st);
    }
    return d * v.lod >= near && d * v.lod < far && s.r >= d * v.minK;
  }

  private update(v: GlView) {
    if (this.stale) this.lay();
    if (!this.mesh || !this.A || !this.placed.length) return;
    const A = this.A;
    for (const h of this.moved) { this.place(h); this.light(h); this.relit.delete(h); touch(A.pos, h.at, h.s.bit.length); touch(A.n, h.at, h.s.bit.length); touch(A.ids, h.at, h.s.bit.length); this.reindex = true; }
    this.moved.clear();
    for (const h of this.relit) { this.light(h); touch(A.ids, h.at, h.s.bit.length); }
    this.relit.clear();
    const stretch = this.gl.shared.glcull?.culler?.stretch ?? 1;
    if (!this.reindex && Math.hypot(v.eye[0] - this.eye[0], v.eye[2] - this.eye[1]) < STEP && v.lod === this.lod && stretch === this.stretch && v.carve === this.carved) return;
    this.reindex = false; this.eye[0] = v.eye[0]; this.eye[1] = v.eye[2]; this.lod = v.lod; this.stretch = stretch; this.carved = v.carve;
    const out = A.index.array as Uint32Array;
    let n = 0;
    for (const h of this.placed) {
      if (!this.inRange(h, v)) continue;
      const I = h.s.index;
      for (let i = 0; i < I.length; i++) out[n++] = h.at + I[i];
    }
    if (n) { A.index.clearUpdateRanges(); touch(A.index, 0, n); }
    this.mesh.geometry.setDrawRange(0, n);
    this.mesh.visible = n > 0;
    this.stats.drawn = n / 3;
  }

  dispose() {
    this.free();
    this.heads.clear(); this.shapes.clear(); this.early.clear(); this.placed = []; this.bound = null;
    if (this.gl.app.signals?.stats === this.stats) delete this.gl.app.signals;
  }
}
