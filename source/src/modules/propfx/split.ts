import * as THREE from 'three/webgpu';
import { TAPS, type Burst, type Debris } from './debris.ts';
import type { Material, Prop } from './events.ts';
import { divide, type Chunk } from './fracture.ts';
import { Joined, joinable } from './joined.ts';
import { clamp } from './kinds.ts';
import { FADE, FLY, FREE, SHAPE, type Piece, type Pieces, type Stuff } from './pieces.ts';
import type { Splitter } from './system.ts';

type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
const MOST_TRIS = 12000, MOST_MESHES = 4;
const MOST_JOINED = 8000;

interface Source { mesh: THREE.Mesh; mat: THREE.Material; rel: THREE.Matrix4; first: number; idx: Uint32Array }
export interface Elsewhere {
  readonly gone: boolean;
  add(i: number, into: THREE.Matrix4): void;
  put(i: number, p: Piece, y: number): void;
  hide(i: number): void;
  done(): void;
  free(): void;
}
export interface Outside { outside?: () => { chunks: Chunk[]; draw(): Elsewhere | null } | null }
interface Cut { src: Source[]; chunks: Chunk[]; draw?: () => Elsewhere | null }
interface Part { piece: Piece; id: number; root: THREE.Group | null;   at: Float64Array }
interface Breakup { away?: Elsewhere; pieces: Part[]; joined: Joined[]; geos: THREE.BufferGeometry[]; gone: boolean; unwatch: (() => void)[] }
const LIFE = 14;

const STUFF: Partial<Record<Material, Stuff>> = {
  cardboard: { bounce: 0.15, friction: 7, drag: 1.2, wind: 0.3 }, stone: { bounce: 0.15, friction: 9, drag: 0.05 }, plastic: { bounce: 0.35, friction: 6, drag: 0.3 },
};
const SAME = new THREE.Matrix4(), LO = new THREE.Vector3(), HI = new THREE.Vector3(), MID = new THREE.Vector3();
const SOLID: Stuff = { bounce: 0.22, friction: 8, drag: 0.35 };
const TAP = { wood: 'wood', stone: 'stone', glass: 'glass', metal: 'metal' } as const;

function span(g: THREE.BufferGeometry) {
  const total = g.index ? g.index.count : g.attributes.position?.count ?? 0, a = Math.max(0, g.drawRange.start);
  return [a, Math.max(0, Math.floor((Math.min(total, a + g.drawRange.count) - a) / 3) * 3)] as const;
}

function usable(o: THREE.Object3D): o is THREE.Mesh {
  const m = o as THREE.Mesh & { isInstancedMesh?: boolean; isSkinnedMesh?: boolean; isBatchedMesh?: boolean };
  if (!m.isMesh || m.isInstancedMesh || m.isSkinnedMesh || m.isBatchedMesh || Array.isArray(m.material) || !m.visible) return false;
  const g = m.geometry as THREE.BufferGeometry & { isInstancedBufferGeometry?: boolean };
  if (!g || g.isInstancedBufferGeometry || !g.attributes.position || Object.keys(g.morphAttributes).length) return false;
  if ((g.index && !g.index.array) || g.attributes.wcell) return false;
  for (const k in g.attributes) if (!g.attributes[k].array?.length || (g.attributes[k] as THREE.InstancedBufferAttribute).isInstancedBufferAttribute) return false;
  return true;
}

function raw(a: Attr) {
  return (a as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute
    ? { array: (a as THREE.InterleavedBufferAttribute).data.array, stride: (a as THREE.InterleavedBufferAttribute).data.stride, off: (a as THREE.InterleavedBufferAttribute).offset }
    : { array: a.array, stride: a.itemSize, off: 0 };
}

export class Parts implements Splitter {
  readonly root = new THREE.Group();
  private rnd: () => number;
  private most: number;
  private D: Debris;
  private cuts = new Map<Prop, Cut>();
  private known = new WeakMap<THREE.BufferGeometry, { tris: number; chunks: Chunk[] | null }>();
  private live: Breakup[] = [];
  calls = 0; count = 0;
  far = 75;

  constructor(D: Debris, most: number) { this.D = D; this.rnd = D.rnd; this.most = most; this.root.name = 'propfx.parts'; }

  can(p: Prop, pending: number) {
    if (!p.view || this.most <= 0 || pending >= 2) return false;
    let fresh = pending;
    for (const b of this.live) { const p = b.pieces[0].piece; if (p.state === FLY || p.life > LIFE - 5) fresh++; }
    if (fresh >= this.most) return false;
    const c = this.cut(p, 5 + ((this.rnd() * 2) | 0));
    if (!c) return false;
    this.cuts.set(p, c);
    return true;
  }

  private cut(p: Prop, want: number): Cut | null {
    const view = p.view!, src: Source[] = [];
    const outside = (view as Outside).outside;
    if (outside) { const o = outside(); return o && { src, chunks: o.chunks, draw: o.draw }; }
    let count = 0, bad = false;
    view.updateMatrixWorld(true);
    const inv = view.matrixWorld.clone().invert();
    view.traverse((o) => {
      if (bad || !(o as THREE.Mesh).isMesh) return;
      if (!usable(o)) { bad = true; return; }
      const g = o.geometry, [a, n] = span(g);
      if (!n) return;
      if ((count += n / 3) > MOST_TRIS || src.length >= MOST_MESHES) { bad = true; return; }
      const idx = new Uint32Array(n);
      for (let i = 0; i < n; i++) idx[i] = g.index ? g.index.getX(a + i) : a + i;
      src.push({ mesh: o, mat: o.material as THREE.Material, rel: new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld), first: count - n / 3, idx });
    });
    if (bad || !src.length) return null;
    const one = src.length === 1 && src[0].rel.equals(SAME) ? src[0].mesh.geometry : null, had = one && this.known.get(one);
    if (had && had.tris === count) return had.chunks && { src, chunks: had.chunks };
    const P = new Float32Array(count * 9);
    for (const s of src) {
      const pos = s.mesh.geometry.attributes.position, e = s.rel.elements;
      for (let i = 0, o = s.first * 9; i < s.idx.length; i++, o += 3) {
        const k = s.idx[i], x = pos.getX(k), y = pos.getY(k), z = pos.getZ(k);
        P[o] = e[0] * x + e[4] * y + e[8] * z + e[12]; P[o + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; P[o + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
      }
    }
    const chunks = divide({ pos: P, count }, want, this.rnd);
    if (one) this.known.set(one, { tris: count, chunks });
    return chunks && { src, chunks };
  }

  split(P: Pieces, p: Prop, b: Burst) {
    const c = this.cuts.get(p), view = p.view;
    this.cuts.delete(p);
    if (!c || !view) return 0;
    this.room();
    view.updateWorldMatrix(true, false);
    const world = view.matrixWorld.clone(), wq = view.getWorldQuaternion(new THREE.Quaternion());
    const out: Breakup = { pieces: [], joined: [], geos: [], gone: false, unwatch: [] };
    if (c.draw) { const a = c.draw(); if (!a) return 0; out.away = a; }

    const per: { geo: THREE.BufferGeometry; ranges: Map<number, [number, number, number, number]>; src: Source; all: Joined | null }[] = [];
    let budget = MOST_JOINED;
    for (const o of this.live) for (const j of o.joined) budget -= j.size;
    for (const s of c.src) {
      const end = s.first + s.idx.length / 3, map = new Int32Array(s.mesh.geometry.attributes.position.count).fill(-1), all = new Uint32Array(s.idx.length), order = new Uint32Array(s.idx.length), owner = new Int16Array(map.length).fill(-1), ranges = new Map<number, [number, number, number, number]>();
      let ni = 0, nv = 0;
      c.chunks.forEach((ch, ci) => {
        const from = ni, v0 = nv;
        for (const t of ch.tris) if (t >= s.first && t < end) for (let k = (t - s.first) * 3, stop = k + 3; k < stop; k++) {
          const v = s.idx[k];
          if (map[v] < 0 || owner[v] !== ci) { order[nv] = v; map[v] = nv++; owner[v] = ci; }
          all[ni++] = map[v];
        }
        if (ni > from) { ranges.set(ci, [from, ni - from, v0, nv]); }
      });
      if (!ni) continue;
      const geo = new THREE.BufferGeometry();
      for (const [name, a] of Object.entries(s.mesh.geometry.attributes)) {
        const { array, stride, off } = raw(a), n = a.itemSize, dst = new (array.constructor as new (n: number) => THREE.TypedArray)(nv * n);
        for (let i = 0; i < nv; i++) { const a = order[i] * stride + off; for (let j = 0; j < n; j++) dst[i * n + j] = array[a + j]; }
        const made = new THREE.BufferAttribute(dst, n, a.normalized);
        if ((a as THREE.BufferAttribute).gpuType) made.gpuType = (a as THREE.BufferAttribute).gpuType;
        geo.setAttribute(name, made);
      }
      geo.setIndex(new THREE.BufferAttribute(ni === all.length ? all : all.slice(0, ni), 1));
      out.geos.push(geo);
      let joined: Joined | null = null;
      if (ranges.size > 1 && nv <= budget && joinable(s.mesh.geometry, s.mat, s.rel)) {
        budget -= nv;
        joined = new Joined(geo, s.mesh, s.mat, new THREE.Matrix4().multiplyMatrices(world, s.rel));
        out.joined.push(joined); this.root.add(joined.mesh);
      }
      per.push({ geo, ranges, src: s, all: joined });
      const drop = () => { out.gone = true; for (const x of out.pieces) if (x.root) x.root.visible = false; for (const j of out.joined) j.mesh.visible = false; };
      const from = s.mesh.geometry, layered = !!from.attributes.aux;
      from.addEventListener('dispose', drop); s.mat.addEventListener('dispose', drop);
      if (layered) s.mesh.addEventListener('removed', drop);
      out.unwatch.push(() => { from.removeEventListener('dispose', drop); s.mat.removeEventListener('dispose', drop); s.mesh.removeEventListener('removed', drop); });
    }

    c.chunks.forEach((ch, ci) => {
      const piece = P.spawn(SHAPE.board);
      if (!piece) { for (const j of out.joined) { const r = per.find((x) => x.all === j)!.ranges.get(ci); if (r) { j.add(ci, r[2], r[3], SAME); j.hide(ci); } } return; }
      const A = ch.axes, center = new THREE.Vector3(...ch.center);
      const frame = new THREE.Matrix4().makeBasis(new THREE.Vector3(A[0], A[1], A[2]), new THREE.Vector3(A[3], A[4], A[5]), new THREE.Vector3(A[6], A[7], A[8])).setPosition(center);
      const back = frame.clone().invert();
      let root: THREE.Group | null = null;
      out.away?.add(ci, back);
      for (const { geo, ranges, src, all } of per) {
        const r = ranges.get(ci);
        if (!r) continue;
        if (all) { all.add(ci, r[2], r[3], new THREE.Matrix4().multiplyMatrices(back, src.rel)); continue; }
        root ??= new THREE.Group();
        const g = new THREE.BufferGeometry();
        for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]);
        g.setIndex(geo.index); g.setDrawRange(r[0], r[1]);
        const rel = new THREE.Matrix4().multiplyMatrices(back, src.rel), e = Math.hypot(...ch.half) + 0.05;
        g.boundingSphere = new THREE.Sphere(center.clone().applyMatrix4(src.rel.clone().invert()), e / Math.max(0.05, src.rel.getMaxScaleOnAxis() * 0.5));
        const m = new THREE.Mesh(g, src.mat);
        m.matrixAutoUpdate = false; m.matrix.copy(rel); m.matrixWorldNeedsUpdate = true;
        m.castShadow = src.mesh.castShadow; m.receiveShadow = src.mesh.receiveShadow; m.layers.mask = src.mesh.layers.mask;
        m.userData.noOcclude = true;
        root.add(m); out.geos.push(g);
      }
      const at = center.applyMatrix4(world), full = new THREE.Quaternion().setFromRotationMatrix(frame).premultiply(wq);
      piece.qx = full.x; piece.qy = full.y; piece.qz = full.z; piece.qw = full.w;
      [piece.sx, piece.sy, piece.sz] = ch.half;
      P.place(piece, at.x, Math.max(at.y, b.floor + piece.sy), at.z, b.floor);
      piece.stuff = STUFF[b.kind.material] ?? SOLID; piece.owner = b.owner; piece.seed = this.rnd();
      piece.life = LIFE + this.rnd() * 4;
      if (ci < 4) piece.tap = TAPS.indexOf(TAP[b.kind.material as keyof typeof TAP] ?? 'plastic');
      this.D.use(b); this.D.fling(piece, 1.15, 0.5, 1);
      const on = piece.vx * b.dx + piece.vz * b.dz, add = Math.max(0, Math.min(b.speed, 24) * (0.75 + this.rnd() * 0.3) - on);
      piece.vx += b.dx * add * 0.7; piece.vz += b.dz * add * 0.7;
      piece.vx += (at.x - b.x) * 1.8; piece.vz += (at.z - b.z) * 1.8; piece.vy += clamp(at.y - b.floor, 0, 1.2) * 0.6;
      const w = clamp(0.3 / piece.sx, 0.3, 0.9), tip = 1.5 + b.speed * 0.12;
      piece.wx = piece.wx * w + b.dz * tip; piece.wy *= w; piece.wz = piece.wz * w - b.dx * tip;
      const part: Part = { piece, id: ci, root, at: new Float64Array(7).fill(Infinity) };
      piece.part = part;
      if (root) {
        root.position.set(piece.x, piece.y, piece.z); root.quaternion.copy(full);
        this.root.add(root);
      }
      out.pieces.push(part);
    });
    if (!out.pieces.length) { this.free(out); return 0; }
    this.live.push(out);
    return out.pieces.length;
  }

  private room() {
    const on = this.live.filter((b) => b.pieces.some((x) => this.alive(x) && x.piece.life > FADE));
    for (let i = 0; i <= on.length - this.most; i++) for (const x of on[i].pieces) if (this.alive(x)) this.D.P.dismiss(x.piece);
  }
  private alive(x: Part) { return x.piece.state !== FREE && x.piece.part === x; }

  private free(b: Breakup) {
    for (const j of b.joined) j.mesh.removeFromParent();
    for (const x of b.pieces) { x.root?.removeFromParent(); if (this.alive(x)) { this.D.P.dismiss(x.piece, 0); } }
    for (const f of b.unwatch) f();
    b.away?.free();
    for (const g of b.geos) g.dispose();
    b.pieces.length = 0; b.geos.length = 0;
  }

  settle() { if (this.cuts.size) this.cuts.clear(); }

  sync(e: THREE.Vector3) {
    if (!this.live.length && !this.count) return;
    this.calls = this.count = 0;
    for (let i = this.live.length - 1; i >= 0; i--) {
      const b = this.live[i];
      let any = false;
      if (b.gone || b.away?.gone) { this.free(b); this.live.splice(i, 1); continue; }
      LO.set(Infinity, Infinity, Infinity); HI.set(-Infinity, -Infinity, -Infinity);
      let seen = false;
      for (const x of b.pieces) {
        const r = x.root, live = this.alive(x), p = x.piece;
        const d = live ? Math.hypot(p.x - e.x, p.y - e.y, p.z - e.z) : 0, on = live && d > 0.9 + p.sx * 1.5 && d < this.far;
        const y = p.life < FADE ? p.y - (1 - p.life / FADE) * (p.sy * 2 + 0.12) : p.y;
        if (live) { any = true; this.count++; }
        if (r) {
          if (!live) r.removeFromParent();
          else {
            r.position.set(p.x, y, p.z); r.quaternion.set(p.qx, p.qy, p.qz, p.qw);
            r.visible = on;
            if (on) this.calls += r.children.length;
          }
        }
        if (!b.joined.length && !b.away) continue;
        const A = x.at;
        if (!on) { if (!Number.isNaN(A[0])) { A[0] = NaN; for (const j of b.joined) j.hide(x.id); b.away?.hide(x.id); } continue; }
        seen = true;
        const R = p.sx + p.sz + 0.1;
        LO.x = Math.min(LO.x, p.x - R); LO.y = Math.min(LO.y, y - R); LO.z = Math.min(LO.z, p.z - R);
        HI.x = Math.max(HI.x, p.x + R); HI.y = Math.max(HI.y, y + R); HI.z = Math.max(HI.z, p.z + R);
        if (A[0] === p.x && A[1] === y && A[2] === p.z && A[3] === p.qx && A[4] === p.qy && A[5] === p.qz && A[6] === p.qw) continue;
        A[0] = p.x; A[1] = y; A[2] = p.z; A[3] = p.qx; A[4] = p.qy; A[5] = p.qz; A[6] = p.qw;
        for (const j of b.joined) j.put(x.id, p, y);
        b.away?.put(x.id, p, y);
      }
      if (!any) { this.free(b); this.live.splice(i, 1); continue; }
      b.away?.done();
      if (b.joined.length) {
        MID.addVectors(LO, HI).multiplyScalar(0.5);
        const reach = LO.distanceTo(HI) / 2;
        for (const j of b.joined) { j.done(seen, MID, reach); if (seen) this.calls++; }
      }
    }
  }
}
