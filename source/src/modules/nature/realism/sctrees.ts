
import type * as THREE from 'three/webgpu';
import { startupFor } from '../../../core/startup.ts';
import { Lane, MB, streamFor, type Stream } from '../../../core/stream.ts';
import type { Ctx, Quality } from '../../../core/types.ts';
import { focal } from '../climb/closeup/density.ts';
import { fitClose, type Fit } from '../climb/closeup/fit.ts';
import { Sizes, costOf } from '../climb/closeup/plan.ts';
import { Spares } from '../climb/closeup/spare.ts';
import { forgetPixels, shareKey, type Authored, type CloseLook, type CloseSource, type Part } from '../library.ts';
import { once } from '../once.ts';
import { CloseCover } from '../popin/nature-closeup.ts';
import { gpuBytes } from '../residency.ts';
import { handOver } from './sctrees-lean/handoff.ts';
import { Sender } from './sctrees-lean/upload.ts';

interface Drawn { count: number; geo: THREE.BufferGeometry; mesh: THREE.Object3D; commit(): void; data?: Float32Array; stride?: number }
export interface Host<B extends Drawn> { lods: B[][]; authored?: Authored; parts?: Part[] }
interface Tier extends CloseLook { reach: number; mb: number; soft: number; rows: number }
export const CLOSE: Partial<Record<Quality, Tier>> = {
  high: { tex: 1024, relief: 512, reach: 18, mb: 16, soft: 0, rows: 720 },
  ultra: { tex: 2048, relief: 1024, leaf: 512, reach: 24, mb: 52, soft: 12, rows: 1080 },
};
interface Held<B> { batches: B[]; lent: Part[]; maps: Map<THREE.Texture, number>; free: () => void; under?: B[]; sharp: boolean }
type Key = ReturnType<typeof shareKey>;
interface Slot<B extends Drawn> {
  m: Host<B>; src: CloseSource; make: (p: Part[]) => B[]; none?: boolean; cost: { sharp?: Map<Key, number>; soft?: Map<Key, number> };
  fit?: Fit; held?: Held<B>; busy?: Promise<void>; dist: number; seen: number; retry: number; refused: number;
  coming?: { c: Map<Key, number>; sharp: boolean };
}

const LINGER = 8;
const FAST = 9.5;

export class CloseUps<B extends Drawn> {
  private slots: Slot<B>[] = [];
  private byModel = new Map<Host<B>, Slot<B>>();
  private tier: Tier;
  private stream: Stream | null;
  private gpu: THREE.WebGPURenderer;
  private cam: THREE.PerspectiveCamera | undefined;
  private still: boolean;
  private near: (x: number, z: number, reach: number) => Map<Host<B>, number>;
  private changed: () => void;
  private open = false;
  private clock = 0;
  private since = 1;
  private users = new Map<THREE.Texture, number>();
  private keys = new Set<Key>();
  private bytes = 0;
  private loading = 0;
  private cap: number;
  private at = [1e9, 0];
  private last = [1e9, 0];
  private speed = 0;
  private sizes = new Sizes();
  private barks = new Map<string, number>();
  private fitted = new WeakMap<Part[], Fit>();
  private assets: Ctx['assets'];
  private sender: Sender | null;
  private spares = new Spares();
  readonly cover: CloseCover<B>;
  private most: number;

  static on(ctx: Pick<Ctx, 'config'>) { return !!CLOSE[ctx.config.quality]; }
  static of<B extends Drawn>(ctx: Ctx, near: CloseUps<B>['near'], changed: () => void) { return CloseUps.on(ctx) ? new CloseUps<B>(ctx, near, changed) : undefined; }

  private constructor(ctx: Ctx, near: CloseUps<B>['near'], changed: () => void) {
    this.tier = CLOSE[ctx.config.quality]!;
    this.stream = streamFor(ctx); this.gpu = ctx.renderer; this.cam = ctx.camera; this.assets = ctx.assets;
    this.still = !!ctx.config.capture || !this.stream;
    this.near = near; this.changed = changed;
    this.cover = new CloseCover<B>(ctx.renderer);
    this.sender = !this.still && Sender.on(this.gpu) ? new Sender(this.gpu) : null;
    const limit = Number(ctx.config.params.get('streambudget'));
    this.cap = (limit > 0 ? Math.min(this.tier.mb, limit * 0.25) : this.tier.mb) * MB;
    this.most = limit > 0 ? this.cap : this.cap * 1.5;
    void startupFor(ctx.assets).done.then(() => { this.open = true; });
    if (this.still) ctx.chunks.alongside.push((x, z) => this.settle(x, z));
  }

  add(m: Host<B>, make: (p: Part[]) => B[]) {
    const src = m.authored?.close;
    if (!src?.adopt || this.byModel.has(m)) return;
    const s: Slot<B> = { m, src, make, cost: {}, dist: Infinity, seen: 0, retry: 0, refused: 0 };
    this.slots.push(s); this.byModel.set(m, s);
  }

  around<T>(m: Host<B>, change: () => T): T {
    const s = this.byModel.get(m);
    if (!s?.held) return change();
    this.lower(s);
    const r = change();
    if (s.held.lent !== s.m.parts) this.drop(s); else this.lift(s);
    return r;
  }

  private lift(s: Slot<B>) {
    const h = s.held;
    if (!h || h.under) return;
    h.under = s.m.lods[0];
    const moved = handOver(h.under, h.batches);
    if (moved) this.cover.raise(s, h.under, h.batches); else for (const b of h.under) { b.count = 0; b.commit(); }
    s.m.lods[0] = h.batches;
    if (!moved) this.changed();
  }
  private lower(s: Slot<B>) {
    const h = s.held;
    if (!h?.under) return;
    const moved = handOver(h.batches, h.under);
    this.cover.lower(s);
    for (const b of h.batches) { b.count = 0; b.commit(); }
    s.m.lods[0] = h.under; h.under = undefined;
    if (!moved) this.changed();
  }

  private read = (p: string) => this.stream!.read(p, { priority: { lane: Lane.refine, score: 0.1 } });
  private fetch = async (p: string) => { const r = await this.assets.fetch(p); if (!r.ok) throw new Error(`${p}: ${r.status}`); return r.blob(); };

  private fit(s: Slot<B>, now: Part[]) {
    const had = this.fitted.get(now);
    if (had) return had;
    const rows = Math.max(this.tier.rows, this.gpu?.domElement?.height ?? 0), px = focal(rows, this.cam?.fov ?? 60);
    if (s.fit) s.cost = {};
    this.fitted.set(now, (s.fit = fitClose(now, this.tier, px, this.barks, shareKey)));
    return s.fit;
  }

  private scaleOf(s: Slot<B>) {
    const b = s.m.lods[0][0], eye = this.cam?.position;
    if (!b?.data || !b.stride || !eye) return 1;
    let best = Infinity, k = 1;
    for (let i = 0; i < b.count; i++) {
      const o = i * b.stride, d = (b.data[o] - eye.x) ** 2 + (b.data[o + 2] - eye.z) ** 2;
      if (d < best) { best = d; k = Math.max(b.data[o + 4], b.data[o + 5]); }
    }
    return Math.min(2, Math.max(0.5, k));
  }

  private wantsSharp(s: Slot<B>, now: Part[]) {
    if (!this.tier.soft) return true;
    if (s.held?.sharp) return true;
    const f = this.fit(s, now), c = s.cost.sharp;
    if (c ? c.size && this.sharedBy(s, c) : this.twin(s, now, f)) return true;
    if (this.speed > FAST) return false;
    return s.dist < f.reach * this.scaleOf(s);
  }

  private twin(s: Slot<B>, now: Part[], f: Fit) {
    for (const o of this.slots) {
      const h = o.held;
      if (o === s || !h?.sharp || h.lent.length !== now.length || o.fit?.sharp.bark !== f.sharp.bark) continue;
      if (now.every((p, i) => p.map === h.lent[i].map)) return true;
    }
    return false;
  }

  private sharedBy(s: Slot<B>, c: Map<Key, number>) {
    for (const k of c.keys()) if (!this.keys.has(k)) return false;
    if (!s.held) return true;
    for (const [t] of s.held.maps) if (c.has(shareKey(t)) && this.users.get(t) === 1) return false;
    return true;
  }

  private wait(s: Slot<B>, secs: number) { s.retry = this.clock + secs; s.refused = Math.min(s.dist, this.tier.reach); }

  private extra(c: Map<Key, number>) { let more = 0; for (const [k, n] of c) if (!this.keys.has(k)) more += n; return more; }

  private load(s: Slot<B>) {
    const now = s.m.parts;
    if (s.busy || s.none || !now?.length) return s.busy;
    if (this.clock < s.retry && !(s.dist < s.refused * 0.6)) return;
    let sharp = this.wantsSharp(s, now);
    if (sharp && s.cost.sharp && !s.held?.sharp && !this.fits(s, s.cost.sharp, true)) {
      if (s.held || !this.tier.soft) { this.wait(s, 3); return; }
      sharp = false;
    }
    if (s.held && s.held.sharp === sharp) return;
    const kind = sharp ? 'sharp' : 'soft', known = s.cost[kind];
    if (known && !known.size && !sharp) { this.wait(s, 3); return; }
    if (known && !this.fits(s, known, sharp)) { this.wait(s, 3); return; }
    const look = this.fit(s, now)[kind];
    this.loading++;
    if (known) s.coming = { c: known, sharp };
    return (s.busy = (async () => {
      const free: (() => void)[] = [], done = () => { for (const f of free.splice(0)) f(); };
      try {
        const live = this.stream && !this.still, files = new Map<string, Promise<Blob>>();
        const read = (p: string) => { let f = files.get(p); if (!f) files.set(p, (f = live ? this.read(p) : this.fetch(p))); return f; };
        if (!s.cost[kind] && (this.bytes > 0 || live)) {
          const guess = await costOf(s.src, now, look, this.sizes, read, shareKey).catch(() => null);
          if (guess) {
            s.cost[kind] = guess;
            if (!this.fits(s, guess, sharp)) { if (!sharp || s.held || !this.tier.soft) this.wait(s, 3); return; }
            s.coming = { c: guess, sharp };
          }
        }
        const parts = await s.src.enrich(now, look, { free, read: live ? read : undefined });
        if (!parts) {
          done();
          if (sharp) s.none = true; else { s.cost.soft = new Map(); this.wait(s, 3); }
          return;
        }
        if (now !== s.m.parts) { done(); return; }
        const maps = new Map<THREE.Texture, number>(), had = new Set(now.map((p) => p.map));
        for (const p of parts) for (const t of [p.map, p.relief?.map]) if (t && !had.has(t)) maps.set(t, gpuBytes(t));
        const cost = (s.cost[kind] = new Map([...maps].map(([t, n]) => [shareKey(t), n])));
        s.coming = { c: cost, sharp };
        if (this.sender) {
          if (!this.fits(s, cost, sharp, false, false)) { done(); if (!sharp || s.held || !this.tier.soft) this.wait(s, 3); return; }
          await Promise.all([...maps.keys()].map((t) => (this.users.has(t) ? undefined : this.sender!.send(t, () => forgetPixels(t)) || undefined)));
          if (now !== s.m.parts) { done(); return; }
        }
        s.coming = undefined;
        if (!this.fits(s, cost, sharp, true)) { done(); if (!sharp || s.held || !this.tier.soft) this.wait(s, 3); return; }
        s.src.adopt!(parts.filter((p, i) => p.geo !== now[i].geo));
        for (const t of maps.keys()) if (!this.users.has(t) && !this.sender?.has(t)) once(this.gpu, t, () => forgetPixels(t));
        const batches = s.make(parts);
        let more = 0;
        for (const [t, n] of maps) { if (!this.users.has(t)) more += n; this.users.set(t, (this.users.get(t) ?? 0) + 1); this.keys.add(shareKey(t)); }
        this.bytes += more;
        if (s.held) this.drop(s);
        s.held = { batches, lent: now, maps, free: done, sharp };
        s.seen = this.clock;
        this.lift(s);
        this.trim();
      } catch (err) {
        done();
        console.warn('nature: close-up skipped', s.src.entry.id, err);
        s.retry = this.clock + 30; s.refused = 0;
      } finally { this.loading--; s.busy = undefined; s.coming = undefined; }
    })());
  }

  private own(s: Slot<B>, keep?: Map<Key, number>) {
    let n = 0;
    if (s.held) for (const [t, b] of s.held.maps) if (this.users.get(t) === 1 && !keep?.has(shareKey(t))) n += b;
    return n;
  }

  private softBytes() {
    let n = 0;
    const seen = new Set<THREE.Texture>();
    for (const o of this.slots) if (o.held && !o.held.sharp) for (const [t, b] of o.held.maps) if (!seen.has(t)) { seen.add(t); n += b; }
    return n;
  }

  private owed(s: Slot<B>, c: Map<Key, number>, soft = false) {
    let n = 0;
    for (const o of this.slots) {
      if (o === s || !o.coming || (soft && o.coming.sharp)) continue;
      for (const [k, b] of o.coming.c) if (!this.keys.has(k) && !c.has(k)) n += b;
    }
    return n;
  }

  private fits(s: Slot<B>, c: Map<Key, number>, sharp: boolean, take = false, ahead = !take && !this.still) {
    const more = this.extra(c), owed = ahead ? this.owed(s, c) : 0, freed = this.own(s, c) - owed, base = this.bytes - freed;
    if (!more) return true;
    if (!sharp) {
      const limit = Math.min(this.tier.soft * MB, this.cap), held = this.softBytes() + (ahead ? this.owed(s, c, true) : 0);
      if (held + more > limit && held > 0) {
        const far = this.slots.filter((o) => o !== s && o.held && !o.held.sharp && o.dist > s.dist * 1.3 + 3).sort((a, b) => b.dist - a.dist);
        let left = held;
        const gone: Slot<B>[] = [];
        for (const o of far) { if (left + more <= limit) break; gone.push(o); left -= this.own(o); }
        if (left > 0 && left + more > limit) return false;
        if (take) for (const o of gone) { this.drop(o); this.wait(o, LINGER); }
      }
      return base + more <= this.cap || base <= 0;
    }
    if (base <= 0 || base + more <= this.cap) return true;
    const gone = this.room(s, more - freed, owed);
    if (!gone) return false;
    if (take) for (const o of gone) { this.drop(o); this.wait(o, LINGER); }
    return true;
  }

  private room(s: Slot<B>, more: number, owed = 0) {
    const far = this.slots.filter((o) => o !== s && o.held && o.dist > s.dist * 1.3 + 3).sort((a, b) => b.dist - a.dist);
    const gone: Slot<B>[] = [], left = new Map<THREE.Texture, number>();
    let bytes = this.bytes;
    for (const o of far) {
      if ((bytes === 0 && !owed) || bytes + more <= this.cap) break;
      gone.push(o);
      for (const [t, n] of o.held!.maps) { const u = (left.get(t) ?? this.users.get(t)!) - 1; left.set(t, u); if (!u) bytes -= n; }
    }
    return (bytes > 0 || owed > 0) && bytes + more > this.cap ? null : gone;
  }

  private drop(s: Slot<B>) {
    const h = s.held;
    if (!h) return;
    this.lower(s); s.held = undefined;
    h.batches.forEach((b, i) => {
      b.mesh.removeFromParent();
      const lent = h.lent[i]?.geo;
      if (lent && b.geo !== lent && b.geo.attributes) {
        for (const k of Object.keys(b.geo.attributes)) if (b.geo.attributes[k] === lent.attributes[k]) b.geo.deleteAttribute(k);
        if (b.geo.index === lent.index) b.geo.setIndex(null);
      }
      b.geo.dispose();
    });
    for (const [t, n] of h.maps) { const u = this.users.get(t)! - 1; if (u) this.users.set(t, u); else { this.users.delete(t); this.keys.delete(shareKey(t)); this.bytes -= n; } }
    if (this.still) h.free();
    else { this.spares.add(h.maps, h.free, this.clock, () => s.dist); this.trim(); }
  }

  private trim() {
    const asked = (t: THREE.Texture) => this.slots.some((o) => o.coming?.c.has(shareKey(t)));
    this.spares.trim(this.clock, Math.max(0, this.most - this.bytes), this.users, this.loading ? asked : undefined);
  }

  private wanted(x: number, z: number) {
    const d = this.near(x, z, this.tier.reach), out: Slot<B>[] = [];
    for (const s of this.slots) {
      s.dist = d.get(s.m) ?? Infinity;
      if (!s.none && s.dist < this.tier.reach * (s.held ? 1.3 : 1)) { s.seen = this.clock; out.push(s); }
    }
    return out.sort((a, b) => a.dist - b.dist);
  }

  private async settle(x: number, z: number) {
    this.at = [x, z];
    if (!this.slots.length) return;
    this.open = true; this.clock += LINGER * 2;
    const list = this.wanted(x, z);
    for (const s of this.slots) {
      s.retry = 0;
      if (s.held && (!list.includes(s) || (this.tier.soft && s.held.sharp && s.dist >= s.fit!.reach * this.scaleOf(s)))) this.drop(s);
    }
    for (let i = 0; i < list.length && this.bytes < this.cap; i += 3) await Promise.all(list.slice(i, i + 3).map((s) => this.load(s)));
  }

  update(dt: number, x: number, z: number) {
    if (!this.open || !this.slots.length) return;
    if (this.still) { if (Math.hypot(x - this.at[0], z - this.at[1]) > 20) void this.settle(x, z); return; }
    this.sender?.step();
    if ((this.since += dt) < 0.5) return;
    const moved = Math.hypot(x - this.last[0], z - this.last[1]) / this.since;
    this.speed = moved > 80 ? 0 : this.speed + (moved - this.speed) * 0.6;
    this.last = [x, z];
    this.clock += this.since; this.since = 0;
    this.queue = this.wanted(x, z);
    for (const s of this.slots) if (s.held && this.clock - s.seen > LINGER) this.drop(s);
    this.trim();
    this.pump();
  }

  private queue: Slot<B>[] = [];
  private pump() {
    for (const s of this.queue) {
      if (this.loading >= 2) break;
      if (!s.busy) void this.load(s)?.then(() => this.pump());
    }
  }

  stats() { return { models: this.slots.filter((s) => s.held).map((s) => s.src.entry.id), mb: Math.round(this.bytes / MB), loading: this.loading }; }
}
