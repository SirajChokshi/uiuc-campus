
import * as THREE from 'three/webgpu';
import { yawForward } from '../../../../../core/geo.ts';
import { markRows } from '../../../../../core/gpu-upload.ts';
import { carry } from '../../../../../core/seamless/tripcalm.ts';
import type { Ctx } from '../../../../../core/types.ts';
import { castShade, LAYERS, LOW, RISE, type CastDone, type CastJob, type Pane, type Room, type Shape, type Wall } from '../../../../render/features/homesun-sky/cast.ts';
import type { EstateSpec } from '../../../estate.ts';
import type { FieldWindow, FloorField, Grid } from '../../../hifi-field.ts';
import { shared, T, type N } from '../../../hifi-reflect.ts';
import type { HifiWindow } from '../../../hifi-spec.ts';
import { claimRows, type FieldRows } from '../../field-stack.ts';

export const LOOK = { depth: 0.8, wall: 0.8 };

const CELL = 0.08, SIDE = 320;
const ROAM = 5;
const NAME = 'homesun-cast';
const PASS = 0.8, REDRAW = 20;
const PASSES = /blind|curtain|drape|(^|_)cur_|vane|shutter|rug|carpet|poster|print|(^|_)art(_|$)|decal|sign/i;

const LEAFY = /plant|foliage|leaves|fern|flower|shrub/i;

interface Host { day: N; daylight: { value: number } }
interface Part { mesh: THREE.Mesh; mat: THREE.MeshStandardMaterial; role: string; indoor: boolean; shell: boolean; leaf: boolean; floor: number }
interface Piece { g: THREE.BufferGeometry; m: number[]; box: THREE.Box3; thin: boolean; leafy: boolean }
interface Patch { key: string; floor: number; x0: number; z0: number }

const held = new WeakMap<object, HomeCast>();
const known = new Map<string, Uint8Array>();
const HALF = Uint16Array.from({ length: 256 }, (_, i) => THREE.DataUtils.toHalfFloat(i / 255));

function wanted(ctx: Ctx) {
  if (ctx.config.quality === 'low') return false;
  const spec = (ctx.config.params?.get('fx') ?? '').split(',').map((s) => s.replace(/^ /, '+')).filter(Boolean);
  if (spec[0]?.startsWith('only:')) return [spec[0].slice(5), ...spec.slice(1)].includes(NAME);
  return !spec.includes('none') && !spec.includes(`-${NAME}`);
}

export function carried(s: Uint8Array, nx: number, nz: number, di: number, dj: number) {
  const o = new Uint8Array(s.length), i0 = Math.max(0, -di), i1 = Math.min(nx, nx - di);
  if (i1 > i0) for (let j = Math.max(0, -dj); j < Math.min(nz, nz - dj); j++) {
    const a = ((j + dj) * nx + i0 + di) * LAYERS;
    o.set(s.subarray(a, a + (i1 - i0) * LAYERS), (j * nx + i0) * LAYERS);
  }
  return o;
}

export function holdCast(light: object, ctx: Ctx, es: EstateSpec, fields: FloorField[], listed: HifiWindow[], find: () => FieldWindow[][], root: THREE.Object3D, parts: Part[]) {
  if (!fields.length || !wanted(ctx)) return;
  try { held.set(light, new HomeCast(light as Host, ctx, es, fields, listed, find, root, parts)); } catch (e) { console.warn('[homes] soft shadows', e); }
}
export function castFill(light: object, fill: (f: N) => N, f: N, skip: boolean): N {
  const c = skip ? undefined : held.get(light);
  if (!c) return fill(f);
  const L = light as Host, day = L.day;
  L.day = day.mul(c.gain(f)).toVar();
  try { return fill(f); } finally { L.day = day; }
}
export function followCast(light: object, dt: number, floor: number) { held.get(light)?.update(dt, floor); }
export function dropCast(light: object | undefined) { if (light) held.get(light)?.dispose(); }
export const castOf = (light: object) => held.get(light);

export class HomeCast {
  enabled = true;
  ms = 0;
  private L: Host; private ctx: Ctx; private es: EstateSpec; private fields: FloorField[]; private G: Grid;
  private claim: FieldRows;
  private nx: number; private nz: number; private cut: boolean;
  private at = shared(new THREE.Vector4(0, 0, 0, 0));
  private look = shared(new THREE.Vector4(LOOK.depth, LOOK.wall, 0, 0));
  private panes: Pane[][] = []; private rooms: Room[][] = []; private pieces: Piece[][] = [];
  private shown: Patch | null = null; private job: Patch | null = null;
  private gather: Generator<void, Shape[]> | null = null; private worker: Worker | null = null;
  private fade = 0; private seenAt = -9; private dead = false; private id: string;
  private now: Uint8Array | null = null; private pass: { from: Uint8Array; to: Uint8Array; mix: Uint8Array; t: number; wait: number } | null = null;
  private next: { p: Patch; s: Uint8Array } | null = null; private live = false; private stood = new THREE.Vector3();

  constructor(L: Host, ctx: Ctx, es: EstateSpec, fields: FloorField[], listed: HifiWindow[], find: () => FieldWindow[][], root: THREE.Object3D, parts: Part[]) {
    this.L = L; this.ctx = ctx; this.es = es; this.fields = fields;
    const G = (this.G = fields[0].G);
    const fx = Math.ceil((G.nx * G.cell) / CELL), fz = Math.ceil((G.nz * G.cell) / CELL);
    this.cut = fx > SIDE || fz > SIDE;
    this.nx = Math.min(SIDE, fx); this.nz = Math.min(SIDE, fz);
    this.claim = claimRows(L, this.nx, this.nz * 2);
    this.id = `${es.origin.join()}|${parts.length}|${G.n}`;

    if (!fields[0].open || typeof fields[0].together !== 'function') { this.dead = true; return; }
    const wins = listed.length ? null : find();
    es.floors.forEach((f, i) => {
      const F = fields[i], mine = es.rooms.filter((r) => r.level === f.level), ids = new Map<string, number>();
      const spaceOf = (id: string) => { const s = F.together(id)[0]?.id ?? id; if (!ids.has(s)) ids.set(s, ids.size); return ids.get(s)!; };
      this.rooms.push(mine.map((r) => ({ space: spaceOf(r.id), rings: r.poly as number[][][] })));
      const list = wins ? wins[i].map((w) => ({ ...w, y: Math.min(f.clear - w.h / 2, Math.max(w.h / 2, 1.4)) }))
        : listed.filter((w) => w.level === f.level).map((w) => { const [nx, nz] = yawForward(w.yaw); return { x: w.p[0], y: w.p[1] - f.y, z: w.p[2], nx, nz, w: w.w, h: w.h }; });
      const panes: Pane[] = [];
      for (const w of list) {
        for (let d = 0.3; d < 1.5; d += 0.2) {
          const x = w.x + w.nx * d, z = w.z + w.nz * d, c = G.at(x, z);
          if (c >= 0 && F.open[c]) { panes.push({ ...w, space: spaceOf(F.roomAt(x, z)!.id) }); break; }
        }
      }
      this.panes.push(panes);
      this.pieces.push([]);
    });
    const inv = root.matrixWorld.clone().invert(), I = new THREE.Matrix4();
    for (const { mesh, mat, role, indoor, shell, leaf, floor } of parts) {
      const g = mesh.geometry;
      if (!indoor || shell || leaf || (role !== 'surface' && role !== 'screen' && role !== 'lamp') || mat.transparent || !g.attributes.position || PASSES.test(mat.name ?? '')) continue;
      if (!g.boundingBox) g.computeBoundingBox();
      const im = mesh as THREE.InstancedMesh;
      for (let n = 0; n < (im.isInstancedMesh ? im.count : 1); n++) {
        const M = inv.clone().multiply(mesh.matrixWorld);
        if (im.isInstancedMesh) { im.getMatrixAt(n, I); M.multiply(I); }
        const box = g.boundingBox!.clone().applyMatrix4(M);
        let i = floor;
        if (i < 0) { i = 0; es.floors.forEach((f, j) => { if (box.min.y > f.y - 0.15) i = j; }); }
        this.pieces[i]?.push({ g, m: M.elements.slice(), box, thin: mat.alphaTest > 0, leafy: LEAFY.test(mat.name ?? '') });
      }
    }
  }

  gain(f: N): N {
    const { vec2, vec4, float, mix, max, smoothstep, saturate, dot, If } = T;
    const co = Math.cos(this.es.yaw), si = Math.sin(this.es.yaw), o = this.es.origin, A = this.at, K = this.look;
    const { top, stack: { node, W, rows } } = this.claim;
    const out = float(1).toVar();
    If(A.w.greaterThan(0), () => {
      const p = T.positionWorld.sub(T.vec3(o[0], o[1], o[2])), n = T.normalWorldGeometry;
      const flat = (v: N) => vec2(v.x.mul(co).sub(v.z.mul(si)), v.x.mul(si).add(v.z.mul(co)));
      const y = p.y.sub(A.z).toVar();
      If(y.greaterThan(-0.12).and(y.lessThan(K.w)), () => {
        const nf = flat(n).toVar(), fl = flat(f.flow).toVar();
        const up = smoothstep(0.45, 0.8, n.y).toVar();
        const toward = dot(nf, fl).div(max(T.length(nf).mul(T.length(fl)), 1e-3));
        const take = mix(smoothstep(-0.4, 0.35, toward).mul(K.y).mul(smoothstep(-0.6, -0.2, n.y)), 1, up).toVar();
        const q = flat(p).add(nf.mul(0.14)).sub(A.xy).div(CELL).toVar();
        const inside = T.step(0, q.x).mul(T.step(0, q.y)).mul(T.step(q.x, this.nx)).mul(T.step(q.y, this.nz));
        const c = q.clamp(vec2(0.5), vec2(this.nx - 0.5, this.nz - 0.5)).add(vec2(0, top));
        const st = c.div(vec2(W, rows)).toVar();
        const a = node.sample(st).level(0).toVar(), b = node.sample(st.add(vec2(0, this.nz / rows))).level(0).toVar();
        const t = y.sub(LOW).div(RISE).clamp(0, LAYERS - 1).toVar();
        const w = (i: number) => vec4(...[0, 1, 2, 3].map((j) => saturate(float(1).sub(T.abs(t.sub(i + j))))));
        const s = dot(a, w(0)).add(dot(b, w(4))).mul(inside).mul(smoothstep(LOW + RISE * (LAYERS - 1), LOW + RISE * (LAYERS - 1) + 0.4, y).oneMinus()).toVar();
        out.assign(float(1).sub(s.mul(take).mul(K.x).mul(A.w)));
      });
    });
    return out;
  }

  private patch(floor: number): Patch | null {
    if (!this.panes[floor]?.length || !this.pieces[floor]?.length) return null;
    const G = this.G;
    if (!this.cut) return { key: `${this.id}|${floor}`, floor, x0: G.x0, z0: G.z0 };
    const o = this.es.origin, P = this.ctx.services.player.position, co = Math.cos(this.es.yaw), si = Math.sin(this.es.yaw);
    const dx = P.x - o[0], dz = P.z - o[2], x = dx * co - dz * si, z = dx * si + dz * co;
    const sx = this.nx * CELL, sz = this.nz * CELL;
    const place = (v: number, lo: number, size: number, all: number) => lo + Math.round(Math.min(Math.max(0, all - size), Math.max(0, Math.round(v / 4) * 4 - size / 2 - lo)) / CELL) * CELL;
    const x0 = place(x, G.x0, sx, G.nx * G.cell), z0 = place(z, G.z0, sz, G.nz * G.cell);
    const was = this.job ?? this.shown;
    if (was && was.floor === floor && Math.hypot(was.x0 - x0, was.z0 - z0) < ROAM) return was;
    return { key: `${this.id}|${floor}|${x0.toFixed(1)},${z0.toFixed(1)}`, floor, x0, z0 };
  }

  update(dt: number, floor: number) {
    if (this.dead) return;
    const t = this.ctx.time, snap = this.ctx.config.capture || t - this.seenAt > 1;
    const P = this.ctx.services.player.position, moved = this.stood.distanceToSquared(P as THREE.Vector3) > 9;
    this.stood.copy(P as THREE.Vector3);
    this.seenAt = t; this.live = !snap && !moved;
    if (this.job && floor >= 0 && this.job.floor !== floor) this.stop();
    if (this.next && (!this.live || this.next.p.floor !== floor || this.fade <= 0 || !this.enabled)) {
      const { p, s } = this.next; this.next = null;
      if (p.floor === floor) this.put(p, s);
    }
    const day = THREE.MathUtils.smoothstep(this.L.daylight.value, 0.02, 0.2);
    if (floor >= 0 && this.enabled && day > 0) {
      const want = this.patch(floor);
      if (this.job && want?.key === this.shown?.key) this.stop();
      if (want && want.key !== (this.job ?? this.next?.p ?? this.shown)?.key) this.start(want);
      if (this.gather) this.work();
    }
    if (this.pass) this.ease(this.live ? Math.max(0, dt) : 1);
    const goal = this.enabled && floor >= 0 && this.shown?.floor === floor ? 1 : 0;
    this.fade = snap || (moved && floor >= 0 && this.shown?.floor !== floor) ? goal : THREE.MathUtils.clamp(this.fade + (goal ? 2 : -2) * Math.max(0, dt), 0, 1);
    (this.at.value as THREE.Vector4).w = this.fade * day;
    const K = this.look.value as THREE.Vector4;
    K.x = LOOK.depth; K.y = LOOK.wall;
  }

  private start(p: Patch) {
    this.stop(); this.next = null;
    const had = known.get(p.key);
    if (had) { this.put(p, had); return; }
    this.job = p; this.gather = this.collect(p);
    carry((ms) => { if (this.job === p && this.gather && !this.dead) this.work(ms); return this.job === p && !!this.gather; });
  }
  private stop() { this.worker?.terminate(); this.worker = null; this.gather = null; this.job = null; }

  private *collect(p: Patch): Generator<void, Shape[]> {
    const x1 = p.x0 + this.nx * CELL, z1 = p.z0 + this.nz * CELL, out: Shape[] = [], seen = new Map<THREE.BufferGeometry, Shape>();
    for (const q of this.pieces[p.floor]) {
      if (q.box.max.x < p.x0 || q.box.min.x > x1 || q.box.max.z < p.z0 || q.box.min.z > z1) continue;
      let s = seen.get(q.g);
      if (!s) {
        const A = q.g.attributes.position, I = q.g.index;
        if (!A?.array || (I && !I.array)) continue;
        const pos = new Float32Array(A.count * 3);
        for (let i = 0; i < A.count; i++) {
          pos[i * 3] = A.getX(i); pos[i * 3 + 1] = A.getY(i); pos[i * 3 + 2] = A.getZ(i);
          if (i % 20000 === 19999) yield;
        }
        const index = I ? (I.array instanceof Uint16Array ? I.array.slice() : Uint32Array.from(I.array as ArrayLike<number>)) : null;
        seen.set(q.g, (s = { pos, index, m: q.m }));
        yield;
      }
      out.push({ pos: s.pos, index: s.index, m: q.m, thin: q.thin, leafy: q.leafy });
    }
    return out;
  }

  private work(slice = 1.5) {
    const now = this.ctx.config.capture, end = now ? Infinity : performance.now() + slice;
    let r = this.gather!.next();
    while (!r.done && performance.now() < end) r = this.gather!.next();
    if (!r.done) return;
    this.gather = null;
    const p = this.job!, f = this.es.floors[p.floor], walls: Wall[] = [], posts: Wall[] = [];
    for (const b of this.es.boxes) {
      const lo = b.c[1] - b.s[1] / 2 - f.y, hi = b.c[1] + b.s[1] / 2 - f.y, w = { x: b.c[0], z: b.c[2], hw: b.s[0] / 2, hd: b.s[2] / 2, yaw: b.yaw };
      if ((b.kind === 'wall' || b.kind === 'solid') && hi > 1.7 && lo < 1) walls.push(w);
      else if (b.kind === 'column' && hi > 1.8 && lo < 0.5 && Math.min(w.hw, w.hd) > 0.12) posts.push(w);
    }
    const job: CastJob = { x0: p.x0, z0: p.z0, cell: CELL, nx: this.nx, nz: this.nz, y: f.y, clear: f.clear, rooms: this.rooms[p.floor], walls, posts, panes: this.panes[p.floor], shapes: r.value, cut: this.cut };
    const done = (d: CastDone) => {
      this.ms = d.ms;
      known.set(p.key, d.shade);
      if (known.size > 6) known.delete(known.keys().next().value!);
      if (this.job === p && !this.dead) { this.stop(); this.put(p, d.shade); }
    };
    if (now || typeof Worker === 'undefined') { done(castShade(job)); return; }
    const here = () => { this.worker?.terminate(); this.worker = null; if (this.job === p && !this.dead) done(castShade(job)); };
    try {
      const w = (this.worker = new Worker(new URL('./cast-worker.ts', import.meta.url), { type: 'module' }));
      w.onmessage = (e: MessageEvent<{ done?: CastDone; err?: string }>) => { if (e.data.done) done(e.data.done); else { console.warn('[homes] soft shadows', e.data.err); this.stop(); this.dead = true; } };
      w.onerror = (e) => { e.preventDefault(); here(); };
      w.postMessage(job);
    } catch { here(); }
  }

  private put(p: Patch, s: Uint8Array) {
    const was = this.shown, seen = this.live && !!was && this.fade > 0;
    if (seen && was.floor !== p.floor) { this.next = { p, s }; return; }
    this.pass = null;
    if (seen && this.now && was.key !== p.key) {
      const from = carried(this.now, this.nx, this.nz, Math.round((p.x0 - was.x0) / CELL), Math.round((p.z0 - was.z0) / CELL));
      this.pass = { from, to: s, mix: from.slice(), t: 0, wait: 0 };
      s = from;
    }
    this.now = s; this.show(p, s);
  }

  private ease(dt: number) {
    const P = this.pass!;
    P.t = Math.min(1, P.t + dt / PASS); P.wait += dt;
    if (P.t >= 1) { this.pass = null; this.now = P.to; this.show(this.shown!, P.to); return; }
    if (P.wait < 1 / REDRAW) return;
    P.wait = 0;
    const m = Math.round(P.t * P.t * (3 - 2 * P.t) * 256), { from, to, mix } = P;
    for (let i = 0; i < mix.length; i++) mix[i] = from[i] + (((to[i] - from[i]) * m) >> 8);
    this.now = mix; this.show(this.shown!, mix);
  }

  private show(p: Patch, s: Uint8Array) {
    const { nx, nz } = this, { top: H, stack: { W, data, tex } } = this.claim;
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const a = (j * nx + i) * LAYERS, b = ((H + j) * W + i) * 4, c = b + nz * W * 4;
      for (let l = 0; l < 4; l++) { data[b + l] = HALF[s[a + l]]; data[c + l] = HALF[s[a + 4 + l]]; }
    }
    markRows(tex, H, H + this.claim.rows);
    const F = this.es.floors, f = F[p.floor];
    if (this.shown?.floor !== p.floor) this.fade = 0;
    this.shown = p;
    (this.at.value as THREE.Vector4).set(p.x0, p.z0, f.y, 0);
    (this.look.value as THREE.Vector4).w = F[p.floor + 1] ? F[p.floor + 1].y - f.y - 0.12 : f.h;
  }

  dispose() { this.dead = true; this.stop(); this.pieces = []; held.delete(this.L); }
}
