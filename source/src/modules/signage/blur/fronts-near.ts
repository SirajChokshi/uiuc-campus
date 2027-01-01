import { outside, outsideEye } from '../../../core/hillclimb/walkin-street.ts';

import * as THREE from 'three/webgpu';
import { outlook } from '../../../core/outlook.ts';
import type { Ctx, Quality } from '../../../core/types.ts';
import type { PlayerService } from '../../player/api.ts';
import { glowsOf } from '../hillclimb/mem-tex.ts';
import type { SignMaterials } from '../materials.ts';
import type { Atlas, Tile } from '../paint.ts';
import { cellSize, Sheet, type Cell } from './fronts-sheet.ts';

type Index = Uint16Array | Uint32Array;

export interface NearTier {
    top: number;
    closest: number;
    reach: number;
    sheet: [number, number]; one: number;
}

export const NEAR: Partial<Record<Quality, NearTier>> = {
  medium: { top: 360, closest: 3, reach: 10, sheet: [2048, 1024], one: 0.6e6 },
  high: { top: 512, closest: 2.5, reach: 13, sheet: [4096, 1024], one: 1e6 },
  ultra: { top: 640, closest: 2.5, reach: 16, sheet: [4096, 2048], one: 1.6e6 },
};

const GAIN = 1.35;
const STAY = 1.3;
const RIDING = 3;
const SLICE = 2, BURST = 6;
const FILL = 0.8;

export function wanted(t: NearTier, focal: number, above: number) {
  return Math.min(t.top, focal / Math.max(t.closest, Math.hypot(1.5, Math.max(0, above))));
}

export function scaleFor(t: NearTier, w: number, h: number, have: number, want: number) {
  const k = Math.min(want / have, (t.sheet[0] - 32) / w, Math.min(t.sheet[1] / 2 - 32, 1000) / h, Math.sqrt(t.one / (w * h)));
  return k >= GAIN ? k : 0;
}

export const reachFor = (t: NearTier, focal: number, have: number) => Math.min(t.reach, Math.max(6, (focal / have) * 1.2));

interface Page { g: THREE.BufferGeometry; orig: Index }
interface Face {
  page: Page; tile: Tile; uv: number[];
    at: number[];
  owner: number; have: number; box: number[];
}
interface Sign extends Face {
  of: Held; w: number; h: number; k: number; cost: number; reach: number; d: number;
  cell?: Cell; shown: boolean;
    from: number; v0: number; src: number[];
}
interface Copy { mesh: THREE.Mesh; orig: Index; ready: boolean; asked: boolean; idle: number; waited: number }
interface Held { root: THREE.Object3D; box: number[]; signs: Sign[]; hidden: Set<number>; copy?: Copy; dead: boolean }
interface Job { s: Sign; steps: Generator<void, void> }

export type NearHold = ReturnType<NearSigns['add']>;

const empty = () => [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
const grow = (b: number[], x: number, y: number, z: number) => {
  if (x < b[0]) b[0] = x; if (y < b[1]) b[1] = y; if (z < b[2]) b[2] = z;
  if (x > b[3]) b[3] = x; if (y > b[4]) b[4] = y; if (z > b[5]) b[5] = z;
};
const join = (b: number[], c: number[]) => { grow(b, c[0], c[1], c[2]); grow(b, c[3], c[4], c[5]); };
const away = (b: number[], p: { x: number; y: number; z: number }) => Math.hypot(Math.max(b[0] - p.x, 0, p.x - b[3]), Math.max(b[1] - p.y, 0, p.y - b[4]), Math.max(b[2] - p.z, 0, p.z - b[5]));
const mid = (b: number[], a: number) => (b[a] + b[a + 3]) / 2;

export function facesOf(g: THREE.BufferGeometry, atlas: Atlas, n: number): Face[] {
  const P = atlas.pages[n], idx = g.index?.array as Index | undefined, pos = g.attributes.position?.array as Float32Array, uv = g.attributes.uv?.array as Float32Array;
  if (!P || !idx || !pos || !uv) return [];
  const page: Page = { g, orig: (g.userData.saved as Index | undefined) ?? idx.slice() };
  const tiles = atlas.tiles.filter((t) => t.page === n);
  const ROW = 64, rows: number[][] = [];
  tiles.forEach((t, i) => { for (let r = Math.floor(t.y / ROW); r <= Math.floor((t.y + t.h) / ROW); r++) (rows[r] ??= []).push(i); });
  const owner = new Int32Array(idx.length / 3).fill(-1);
  for (const r of (g.userData.ranges ?? []) as { owner: number; start: number; count: number }[]) owner.fill(r.owner, r.start / 3, (r.start + r.count) / 3);
  const found = new Map<number, Face>(), len = new Map<Face, [number, number]>();
  const I = page.orig;
  for (let i = 0; i + 2 < I.length; i += 3) {
    const a = I[i] * 2, b = I[i + 1] * 2, c = I[i + 2] * 2;
    const x = ((uv[a] + uv[b] + uv[c]) / 3) * P.w, y = (1 - (uv[a + 1] + uv[b + 1] + uv[c + 1]) / 3) * P.h;
    const k = rows[Math.floor(y / ROW)]?.find((j) => { const t = tiles[j]; return x >= t.x && x <= t.x + t.w && y >= t.y && y <= t.y + t.h; });
    if (k === undefined) continue;
    let f = found.get(k);
    if (!f) { found.set(k, (f = { page, tile: tiles[k], uv: atlas.uv(tiles[k]), at: [], owner: owner[i / 3], have: 0, box: empty() })); len.set(f, [0, 0]); }
    const L = len.get(f)!;
    f.at.push(i);
    for (let e = 0; e < 3; e++) {
      const p = I[i + e], q = I[i + ((e + 1) % 3)];
      grow(f.box, pos[p * 3], pos[p * 3 + 1], pos[p * 3 + 2]);
      const du = Math.abs(uv[p * 2] - uv[q * 2]) * P.w, dv = Math.abs(uv[p * 2 + 1] - uv[q * 2 + 1]) * P.h;
      if (du > dv * 4 && du > 0) { L[0] += du; L[1] += Math.hypot(pos[p * 3] - pos[q * 3], pos[p * 3 + 1] - pos[q * 3 + 1], pos[p * 3 + 2] - pos[q * 3 + 2]); }
    }
  }
  const out: Face[] = [];
  for (const [f, [px, m]] of len) if (m > 1e-3) { f.have = px / m; out.push(f); }
  return out;
}

const callsOf = (r: { info: { render: object } }) => (r.info.render as { drawCalls?: number }).drawCalls ?? 0;

function cover(f: Face, off: boolean) {
  const g = f.page.g, I = g.index!, arr = I.array as Index, orig = (g.userData.saved ??= f.page.orig) as Index;
  for (const i of f.at) { arr[i] = orig[i]; arr[i + 1] = off ? orig[i] : orig[i + 1]; arr[i + 2] = off ? orig[i] : orig[i + 2]; }
  I.needsUpdate = true;
}

export class NearSigns {
  readonly stats = { shown: 0, texels: 0, painted: 0, dropped: 0 };
  private ctx: Ctx; private mats: Pick<SignMaterials, 'atlas'>; private t: NearTier; private aniso: number;
  private sheet?: Sheet; private mat?: THREE.MeshStandardNodeMaterial;
  private held = new Set<Held>();
  private live = new Set<Sign>();
  private queue: Sign[] = [];
  private job?: Job;
  private eye = new THREE.Vector3(); private at = new THREE.Vector3(Infinity, 0, 0); private last = new THREE.Vector3();
  private size = new THREE.Vector2();
  private focal = 0; private stale = true; private burst = 0; private speed = 0; private broken = false;

  static make(ctx: Ctx, mats: SignMaterials, aniso: number) {
    const t = NEAR[ctx.config.quality];
    return t && typeof document !== 'undefined' ? new NearSigns(ctx, mats, t, aniso) : undefined;
  }

  constructor(ctx: Ctx, mats: Pick<SignMaterials, 'atlas'>, t: NearTier, aniso: number) {
    this.ctx = ctx; this.mats = mats; this.t = t; this.aniso = aniso;
    ctx.canvas?.addEventListener?.('webglcontextrestored', () => { if (this.sheet) { this.sheet.lost = true; this.reset(); } });
    if (ctx.config.capture) {
      const before = ctx.scene.onBeforeRender;
      ctx.scene.onBeforeRender = (...args) => { before.apply(ctx.scene, args); if (args[2] === ctx.camera) this.update(0); };
    }
  }

  private measure() {
    const cam = this.ctx.camera, h = this.ctx.renderer.getDrawingBufferSize?.(this.size).y || 1080;
    this.focal = Math.min(2400, Math.max(700, (h / 2) / Math.tan(THREE.MathUtils.degToRad(Math.min(75, Math.max(50, cam.fov || 56))) / 2)));
  }

  add(root: THREE.Object3D, atlas: Atlas, meshes: (THREE.Mesh | undefined)[]) {
    if (!this.focal) this.measure();
    const h: Held = { root, box: empty(), signs: [], hidden: new Set(), dead: false };
    if (!this.broken) meshes.forEach((m, i) => {
      if (!m) return;
      for (const f of facesOf(m.geometry, atlas, i)) {
        const b = f.box, above = b[1] - this.ctx.geo.height(mid(b, 0), mid(b, 2)) - 1.8;
        const k = scaleFor(this.t, f.tile.w, f.tile.h, f.have, wanted(this.t, this.focal, above));
        if (!k) continue;
        const w = Math.round(f.tile.w * k), hh = Math.round(f.tile.h * k), [cw, ch] = cellSize(w, hh);
        h.signs.push({ ...f, of: h, w, h: hh, k, cost: cw * ch, reach: reachFor(this.t, this.focal, f.have), d: Infinity, shown: false, from: 0, v0: 0, src: [] });
        join(h.box, b);
      }
    });
    if (h.signs.length) { this.held.add(h); this.stale = true; }
    return {
      hide: (owner: number, on: boolean) => {
        if (on) h.hidden.add(owner); else h.hidden.delete(owner);
        this.stale = true;
        for (const s of h.signs) if (s.owner === owner && s.shown) this.apply(s);
      },
      drop: () => {
        h.dead = true; this.held.delete(h);
        for (const s of h.signs) this.release(s);
        this.unmake(h);
        this.queue = this.queue.filter((s) => s.of !== h);
      },
    };
  }

  update(dt: number) {
    if (this.broken || !this.held.size) return;
    const ctx = this.ctx, now = ctx.config.capture, cam = ctx.camera;
    if (this.sheet?.lost) this.reset();
    if (!now) cam.updateMatrixWorld();
    const eye = outsideEye(this.eye.setFromMatrixPosition(cam.matrixWorld));
    const step = eye.distanceTo(this.last);
    this.last.copy(eye);
    if (step > 25) { this.burst = 1.5; this.speed = 0; } else if (dt > 0) this.speed += (step / dt - this.speed) * Math.min(1, dt * 4);
    this.burst = Math.max(0, this.burst - dt);

    for (const s of this.live) {
      const c = s.of.copy!;
      if (c.ready) continue;
      if (++c.waited > 90 || (!c.asked && ++c.idle > 2)) this.settle(s.of);
      c.asked = false;
      break;
    }
    if (this.stale || eye.distanceToSquared(this.at) > 1) this.plan();

    const car = (ctx.services as { player?: PlayerService }).player?.vehicle;
    if (!now && car && (Math.abs(car.speed) > RIDING || this.speed > RIDING)) return;
    if (!now && outlook.thin && !outside.at) return;
    const next = this.job?.s ?? this.queue[0];
    if (!next) return;
    const t0 = performance.now(), slice = outside.at ? SLICE : this.burst > 0 ? BURST : next.d < 6 ? SLICE * 2 : SLICE;
    try {
      while (now || performance.now() - t0 < slice) {
        if (!this.job) {
          if (!this.queue.length) return;
          if (!this.sheet) {
            this.sheet = new Sheet(ctx.renderer.backend ? ctx.renderer : null, this.t.sheet[0], this.t.sheet[1], this.aniso);
            this.mat = this.mats.atlas(this.sheet.texture, true);
            if (!now) return;
          }
          const s = this.queue.shift()!;
          const cell = this.place(s);
          if (!cell) continue;
          s.cell = cell;
          this.sheet.pack?.light(glowsOf(s.page.g, s.page.orig, s.at));
          this.job = { s, steps: this.sheet.fill(cell, s.tile) };
        }
        if (this.job.steps.next().done) { const s = this.job.s; this.job = undefined; this.show(s); }
      }
    } catch (err) {
      console.warn('signage: close-up signs off', err);
      this.broken = true; this.reset();
    }
  }

  private plan() {
    this.at.copy(this.eye); this.stale = false;
    const t = this.t, near: Sign[] = [];
    for (const h of this.held) {
      if (away(h.box, this.eye) > t.reach * STAY) continue;
      if (!h.root.parent) { this.stale = true; continue; }
      for (const s of h.signs) {
        s.d = away(s.box, this.eye);
        if (s.d <= s.reach * (s.cell ? STAY : 1) && !h.hidden.has(s.owner)) near.push(s);
      }
    }
    const rank = (s: Sign) => (s.cell ? s.d - 1.5 : s.d);
    near.sort((a, b) => rank(a) - rank(b));
    let left = t.sheet[0] * t.sheet[1] * FILL;
    const pick = new Set<Sign>();
    for (const s of near) if (s.cost <= left) { left -= s.cost; pick.add(s); }
    for (const s of [...this.live]) if (!pick.has(s)) this.release(s);
    if (this.job && !pick.has(this.job.s)) this.release(this.job.s);
    this.queue = [...pick].filter((s) => !s.cell);
  }

  private place(s: Sign): Cell | null {
    const room = this.sheet!.room;
    let cell = room.take(s.w, s.h);
    if (cell) return cell;
    const farther = [...this.live].filter((q) => q.d > s.d + 2).sort((a, b) => b.d - a.d);
    for (let n = 1; n <= farther.length; n++) if (room.fits(s.w, s.h, farther.slice(0, n).map((q) => q.cell!))) {
      for (const q of farther.slice(0, n)) this.release(q);
      return room.take(s.w, s.h);
    }
    for (const f of [0.8, 0.65]) if (s.k * f >= GAIN && (cell = room.take(Math.round(s.w * f), Math.round(s.h * f)))) return cell;
    return null;
  }

  private show(s: Sign) {
    const h = s.of, c = (h.copy ??= this.make(h));
    const uv = c.mesh.geometry.attributes.uv as THREE.BufferAttribute, out = uv.array as Float32Array, inp = s.page.g.attributes.uv.array as Float32Array;
    const [u0, v0, u1, v1] = s.uv, [U0, V0, U1, V1] = this.sheet!.uv(s.cell!);
    s.src.forEach((v, i) => {
      out[(s.v0 + i) * 2] = U0 + ((inp[v * 2] - u0) / (u1 - u0)) * (U1 - U0);
      out[(s.v0 + i) * 2 + 1] = V0 + ((inp[v * 2 + 1] - v0) / (v1 - v0)) * (V1 - V0);
    });
    uv.needsUpdate = true;
    c.mesh.visible = true;
    s.shown = true; this.live.add(s);
    this.stats.shown++; this.stats.texels += s.cell!.w * s.cell!.h; this.stats.painted++;
    this.apply(s);
  }

  private make(h: Held): Copy {
    const first = h.signs[0].page.g.attributes, names = Object.keys(first), data = names.map(() => [] as number[]), idx: number[] = [];
    let n = 0;
    for (const s of h.signs) {
      const src = s.page.g.attributes, I = s.page.orig, seen = new Map<number, number>();
      s.from = idx.length; s.v0 = n; s.src = [];
      for (const i of s.at) for (let e = 0; e < 3; e++) {
        const v = I[i + e];
        let to = seen.get(v);
        if (to === undefined) {
          seen.set(v, (to = n++)); s.src.push(v);
          names.forEach((name, a) => { const A = src[name]; for (let k = 0; k < A.itemSize; k++) data[a].push(A.array[v * A.itemSize + k]); });
        }
        idx.push(to);
      }
    }
    const g = new THREE.BufferGeometry(), Kind = n < 65535 ? Uint16Array : Uint32Array, orig = Kind.from(idx);
    names.forEach((name, a) => g.setAttribute(name, new THREE.Float32BufferAttribute(data[a], first[name].itemSize)));
    g.setIndex(new THREE.BufferAttribute(new Kind(orig.length), 1));
    g.computeBoundingSphere(); g.computeBoundingBox();
    const mesh = new THREE.Mesh(g, this.mat!);
    mesh.name = 'signage-signs-near'; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; mesh.renderOrder = 1;
    const c: Copy = { mesh, orig, ready: this.ctx.config.capture, asked: false, idle: 0, waited: 0 };
    if (!c.ready) {
      let calls = 0;
      mesh.onBeforeRender = (r) => { calls = callsOf(r); };
      mesh.onAfterRender = (r, _scene, cam) => {
        if (cam !== this.ctx.camera) return;
        c.asked = true; c.idle = 0;
        if (callsOf(r) > calls) queueMicrotask(() => { if (h.copy === c && !c.ready) this.settle(h); });
      };
    }
    h.root.add(mesh);
    return c;
  }

  private settle(h: Held) {
    const c = h.copy!;
    c.ready = true;
    c.mesh.onBeforeRender = c.mesh.onAfterRender = THREE.Object3D.prototype.onBeforeRender;
    for (const s of h.signs) if (s.shown) this.apply(s);
  }

  private apply(s: Sign) {
    const c = s.of.copy!, I = c.mesh.geometry.index!, arr = I.array as Index, off = s.of.hidden.has(s.owner);
    for (let i = s.from, e = s.from + s.at.length * 3; i < e; i++) arr[i] = s.shown && !off ? c.orig[i] : 0;
    I.needsUpdate = true;
    if (!s.of.dead && (c.ready || off)) cover(s, s.shown || off);
  }

  private release(s: Sign) {
    if (!s.cell) return;
    if (this.job?.s === s) { this.job = undefined; this.sheet!.pack?.drop(); }
    const area = s.cell.w * s.cell.h;
    this.sheet!.room.free(s.cell); s.cell = undefined;
    if (!s.shown) return;
    s.shown = false; this.live.delete(s);
    this.stats.shown--; this.stats.texels -= area; this.stats.dropped++;
    if (s.of.dead) return;
    this.apply(s);
    if (!s.of.signs.some((q) => q.shown)) s.of.copy!.mesh.visible = false;
  }

  private unmake(h: Held) {
    if (!h.copy) return;
    h.copy.mesh.removeFromParent(); h.copy.mesh.geometry.dispose(); h.copy = undefined;
  }

  private reset() {
    for (const h of this.held) { for (const s of h.signs) this.release(s); this.unmake(h); }
    this.queue = [];
    this.mat?.dispose(); this.sheet?.dispose();
    this.mat = this.sheet = undefined;
    this.stale = true;
  }
}
