import { outside, outsideEye } from '../../../core/hillclimb/walkin-street.ts';

import * as THREE from 'three/webgpu';
import { CanvasAtlas, type AtlasSlot } from '../../../core/canvas-atlas.ts';
import { outlook } from '../../../core/outlook.ts';
import type { Ctx, Quality } from '../../../core/types.ts';
import type { PlayerService } from '../../player/api.ts';

export interface Tier { top: number; reach: number; size: [number, number]; one: number }
export const TIERS: Partial<Record<Quality, Tier>> = {
  medium: { top: 320, reach: 12, size: [2048, 512], one: 0.3e6 },
  high: { top: 448, reach: 16, size: [2048, 1024], one: 0.5e6 },
  ultra: { top: 600, reach: 20, size: [2048, 1024], one: 0.6e6 },
};

const CW = 512, CH = 64, GUTTER = 4, STAY = 1.25, RIDING = 3;

export interface Strip {
  v: number; w: number; h: number; draw: (g: CanvasRenderingContext2D) => void;
  bare?: { layers: number; tall: number; edge: number; blank: [number, number] };
}

export function bareStrips(idx: number[], start: number, w: number, h: number, held: AtlasSlot[], rows: { paint(g: CanvasRenderingContext2D, tall: number): void }[]): Strip[] {
  const layers = (idx.length - start) / 6 / Math.max(1, held.length);
  return held.map((c, i) => {
    const [u, v] = c.uv(2), tall = c.height / CH;
    return { v: idx[start + i * layers * 6], w, h, draw: (g) => rows[i].paint(g, tall), bare: { layers, tall, edge: 4, blank: [u, v] } };
  });
}
export interface Source { material(map: THREE.Texture): THREE.MeshStandardNodeMaterial }

export function fit(t: Tier, focal: number, w: number, h: number, above: number, tall = 1) {
  const have = Math.min(CW / w, (CH * tall) / h), want = Math.min(t.top, focal / Math.max(2.5, Math.hypot(1.5, Math.max(0, above))));
  if (want < have * 1.5) return null;
  const k = Math.min(want, (t.size[0] - 32) / w, (t.size[1] / 2 - 32) / h, Math.sqrt(t.one / (w * h)));
  if (k < have * 1.4) return null;
  return { w: Math.max(16, Math.round(w * k)), h: Math.max(16, Math.round(h * k)), have, reach: Math.min(t.reach, Math.max(6, (focal / have) * 1.1)) };
}

interface Label { of: Group; s: Strip; key: string; w: number; h: number; have: number; reach: number; at: number; box: number[]; slot?: AtlasSlot;   n: number; quads: number; on: boolean;   ends: number[]; kept?: Float32Array }
interface Group { base: THREE.Mesh; labels: Label[]; box: number[]; copy?: THREE.Mesh; quads: number; ready: boolean; asked: boolean; idle: number; waited: number }

const callsOf = (r: { info: { render: object } }) => (r.info.render as { drawCalls?: number }).drawCalls ?? 0;

const empty = () => [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
const grow = (b: number[], x: number, y: number, z: number) => { b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.min(b[2], z); b[3] = Math.max(b[3], x); b[4] = Math.max(b[4], y); b[5] = Math.max(b[5], z); };
const away = (b: number[], p: THREE.Vector3) => Math.hypot(Math.max(b[0] - p.x, 0, p.x - b[3]), Math.max(b[1] - p.y, 0, p.y - b[4]), Math.max(b[2] - p.z, 0, p.z - b[5]));

export class NearLabels {
  readonly stats = { shown: 0, painted: 0 };
  private ctx: Ctx; private src: Source; private t: Tier;
  private atlas?: CanvasAtlas; private mat?: THREE.MeshStandardNodeMaterial;
  private groups = new Set<Group>(); private live = new Set<Label>(); private queue: Label[] = [];
  private eye = new THREE.Vector3(); private at = new THREE.Vector3(Infinity, 0, 0); private last = new THREE.Vector3();
  private focal: number; private stale = true; private burst = 0; private ids = 0; private broken = false;

  static make(ctx: Ctx, src: Source) {
    const t = TIERS[ctx.config.quality];
    return t && typeof document !== 'undefined' ? new NearLabels(ctx, src, t) : undefined;
  }

  constructor(ctx: Ctx, src: Source, t: Tier) {
    this.ctx = ctx; this.src = src; this.t = t;
    const h = ctx.renderer.getDrawingBufferSize?.(new THREE.Vector2()).y || 1080;
    this.focal = Math.min(2400, Math.max(700, h / 2 / Math.tan(THREE.MathUtils.degToRad(Math.min(75, Math.max(50, ctx.camera.fov || 56))) / 2)));
    if (ctx.config.capture) {
      const before = ctx.scene.onBeforeRender;
      ctx.scene.onBeforeRender = (...args) => { before.apply(ctx.scene, args); if (args[2] === ctx.camera) this.update(0); };
    }
  }

  add(base: THREE.Mesh, strips: Strip[]): () => void {
    const g: Group = { base, labels: [], box: empty(), quads: 0, ready: this.ctx.config.capture, asked: false, idle: 0, waited: 0 }, geo = base.geometry, P = geo.attributes.position.array as Float32Array, I = geo.index!.array, U = geo.attributes.uv.array;
    const where = new Map<number, number>();
    for (let i = 0; i + 5 < I.length; i += 3) {
      const v = I[i];
      if (I[i + 1] === v + 1 && I[i + 2] === v + 2 && I[i + 3] === v && I[i + 4] === v + 2 && I[i + 5] === v + 3) where.set(v, i);
    }
    for (const s of strips) {
      const at = where.get(s.v), quads = s.bare?.layers ?? 1;
      if (at === undefined) continue;
      let whole = true;
      for (let q = 1; q < quads; q++) whole &&= where.get(s.v + q * 4) === at + q * 6;
      if (!whole) continue;
      const box = empty();
      for (let k = 0; k < 4; k++) grow(box, P[(s.v + k) * 3], P[(s.v + k) * 3 + 1], P[(s.v + k) * 3 + 2]);
      const f = fit(this.t, this.focal, s.w, s.h, box[1] - this.ctx.geo.height(box[0], box[2]) - 1.8, s.bare?.tall);
      if (!f) continue;
      const ends = Array.from({ length: 8 }, (_, i) => U[s.v * 2 + i]), mid = [0, 1].map((c) => (ends[c] + ends[c + 2] + ends[c + 4] + ends[c + 6]) / 4);
      g.labels.push({ of: g, s, key: String(this.ids++), ...f, at, box, n: g.quads, quads, on: false, ends: ends.map((e, i) => +(e > mid[i & 1])) });
      g.quads += quads;
      grow(g.box, box[0], box[1], box[2]); grow(g.box, box[3], box[4], box[5]);
    }
    if (g.labels.length) { this.groups.add(g); this.stale = true; }
    return () => {
      this.groups.delete(g);
      for (const l of g.labels) this.hide(l);
      this.queue = this.queue.filter((l) => l.of !== g);
      if (g.copy) { g.copy.removeFromParent(); g.copy.geometry.dispose(); g.copy = undefined; }
    };
  }

  private there(l: Label) { const I = l.of.base.geometry.index!.array; return l.of.base.visible && I[l.at] !== I[l.at + 1]; }

  update(dt: number) {
    if (this.broken || !this.groups.size) return;
    const ctx = this.ctx, now = ctx.config.capture;
    if (!now) ctx.camera.updateMatrixWorld();
    const eye = outsideEye(this.eye.setFromMatrixPosition(ctx.camera.matrixWorld));
    if (eye.distanceTo(this.last) > 25) this.burst = 1;
    this.last.copy(eye);
    this.burst = Math.max(0, this.burst - dt);
    for (const l of this.live) if (this.there(l) !== l.on) this.set(l, !l.on);
    for (const g of this.groups) {
      if (g.ready || !g.copy?.visible) continue;
      if (++g.waited > 90 || (!g.asked && ++g.idle > 2)) this.settle(g);
      g.asked = false;
    }
    if (this.stale || eye.distanceToSquared(this.at) > 1) this.plan();
    if (!this.queue.length) return;
    const car = (ctx.services as { player?: PlayerService }).player?.vehicle;
    if (!now && ((car && Math.abs(car.speed) > RIDING) || (outlook.thin && !outside.at))) return;
    const t0 = performance.now();
    try {
      do { const l = this.queue.shift(); if (l) this.show(l); } while (this.queue.length && (now || performance.now() - t0 < (this.burst > 0 ? 6 : 1.5)));
    } catch (err) {
      console.warn('buildings: close-up signs off', err);
      this.broken = true;
      for (const l of [...this.live]) this.hide(l);
    }
  }

  private plan() {
    this.at.copy(this.eye); this.stale = false;
    const near: [Label, number][] = [];
    for (const g of this.groups) {
      if (away(g.box, this.eye) > this.t.reach * STAY) continue;
      if (!g.base.parent) { this.stale = true; continue; }
      for (const l of g.labels) { const d = away(l.box, this.eye); if (d <= l.reach * (l.slot ? STAY : 1)) near.push([l, l.slot ? d - 1.5 : d]); }
    }
    near.sort((a, b) => a[1] - b[1]);
    let left = this.t.size[0] * this.t.size[1] * 0.7;
    const pick = new Set<Label>();
    for (const [l] of near) { const c = (l.w + 24) * (l.h + 24); if (c <= left) { left -= c; pick.add(l); } }
    for (const l of [...this.live]) if (!pick.has(l)) this.hide(l);
    this.queue = [...pick].filter((l) => !l.slot);
  }

  private show(l: Label) {
    if (!this.atlas) {
      this.atlas = new CanvasAtlas(this.ctx.renderer, { width: this.t.size[0], height: this.t.size[1], anisotropy: 8, gutter: GUTTER, name: 'building-signs-near', pack: { mask: 7, gain: 1.2 } });
      this.mat = this.src.material(this.atlas.texture);
      this.mat.polygonOffsetFactor = -3; this.mat.polygonOffsetUnits = -6;
    }
    const bare = l.s.bare, tall = CH * (bare?.tall ?? 1), edge = bare?.edge ?? 1;
    const slot = this.atlas.acquire(l.key, l.w, l.h, (g, w, h) => { g.scale(w / CW, h / tall); l.s.draw(g); });
    if (!slot) return;
    this.atlas.flush();
    l.slot = slot;
    const copy = (l.of.copy ??= this.make(l.of)), uv = copy.geometry.attributes.uv as THREE.BufferAttribute;
    const [u0, v0, u1, v1] = slot.uv(0), du = ((u1 - u0) / CW) * edge, dv = ((v1 - v0) / tall) * edge;
    const quad = l.ends.map((e, i) => (i & 1 ? (e ? v1 - dv : v0 + dv) : e ? u1 - du : u0 + du));
    for (let q = 0; q < l.quads; q++) (uv.array as Float32Array).set(quad, (l.n + q) * 8);
    uv.needsUpdate = true;
    this.live.add(l); this.stats.shown++; this.stats.painted++;
    this.set(l, this.there(l));
  }

  private hide(l: Label) {
    if (!l.slot) return;
    this.atlas!.release(l.slot); l.slot = undefined;
    this.live.delete(l); this.stats.shown--;
    this.set(l, false);
  }

  private set(l: Label, on: boolean) {
    l.on = on;
    const m = l.of.copy!, I = m.geometry.index!;
    for (let q = l.n; q < l.n + l.quads; q++) { const b = q * 4; (I.array as Uint32Array).set(on ? [b, b + 1, b + 2, b, b + 2, b + 3] : [0, 0, 0, 0, 0, 0], q * 6); }
    I.needsUpdate = true;
    m.visible = on || l.of.labels.some((q) => q.on);
    this.cover(l);
  }

  private cover(l: Label) {
    const bare = l.s.bare, off = l.on && l.of.ready;
    if (!bare || off === !!l.kept) return;
    const uv = l.of.base.geometry.attributes.uv as THREE.BufferAttribute, a = uv.array as Float32Array, from = l.s.v * 2, n = l.quads * 8;
    if (off) { l.kept = a.slice(from, from + n); for (let i = 0; i < n; i += 2) a.set(bare.blank, from + i); }
    else { a.set(l.kept!, from); l.kept = undefined; }
    uv.addUpdateRange(from, n); uv.needsUpdate = true;
  }

  private settle(g: Group) {
    g.ready = true;
    g.copy!.onBeforeRender = g.copy!.onAfterRender = THREE.Object3D.prototype.onBeforeRender;
    for (const l of g.labels) this.cover(l);
  }

  private make(g: Group) {
    const src = g.base.geometry.attributes, geo = new THREE.BufferGeometry();
    for (const [name, a] of Object.entries(src)) {
      const n = a.itemSize, out = new Float32Array(g.quads * 4 * n);
      for (const l of g.labels) out.set((a.array as Float32Array).subarray(l.s.v * n, (l.s.v + l.quads * 4) * n), l.n * 4 * n);
      geo.setAttribute(name, new THREE.BufferAttribute(out, n));
    }
    geo.setIndex(new THREE.BufferAttribute(new Uint32Array(g.quads * 6), 1));
    geo.computeBoundingSphere(); geo.computeBoundingBox();
    const m = new THREE.Mesh(geo, this.mat!);
    m.name = 'building-signs-near'; m.receiveShadow = true; m.renderOrder = 1; m.visible = false;
    if (!g.ready) {
      let calls = 0;
      m.onBeforeRender = (r) => { calls = callsOf(r); };
      m.onAfterRender = (r, _scene, cam) => {
        if (cam !== this.ctx.camera) return;
        g.asked = true; g.idle = 0;
        if (callsOf(r) > calls) queueMicrotask(() => { if (g.copy === m && !g.ready) this.settle(g); });
      };
    }
    g.base.parent!.add(m);
    return m;
  }
}
