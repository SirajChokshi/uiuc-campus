import type * as THREE from 'three/webgpu';
import type { Quality } from '../../../core/types.ts';
import type { SignSpot } from '../build.ts';
import { MeshBuf } from '../mesh.ts';
import type { Model } from '../model.ts';
import { distToRing } from '../poly.ts';
import { FacadeAhead } from '../popin-ahead.ts';
import { FacadeSoon } from '../popin/facades-soon.ts';
import { report, Retry } from '../recover.ts';
import type { Owned, Slice } from '../scene.ts';
import { closeCost, facadeCost, shellCost } from '../sites/_close.ts';
import type { FacadeFades } from '../popin/fade-facades.ts';
import { Facade, openingsOf, type FacadeRows } from './facades.ts';

const RANGE: Partial<Record<Quality, { full: number; far: number; tris: number }>> = {
  medium: { full: 0, far: 30, tris: 90_000 },
  high: { full: 35, far: 70, tris: 300_000 },
  ultra: { full: 60, far: 110, tris: 700_000 },
};
const SLACK = 8;
const SURPLUS = 0.3, LEAST = 0.02;

interface Spot { m: Model; group: THREE.Object3D; base: Slice; signs: SignSpot[]; live?: { mesh: THREE.Mesh; full: boolean; tris: number; facade: Facade; drop: () => void }; failed?: boolean; retry?: Retry;   probe?: boolean; guess: number;   cost: [number?, number?] }
interface Work { spot: Spot; full: boolean; buf: MeshBuf; steps: Generator<void>; facade: Facade }

export interface NearHost {
  rows: FacadeRows;
  build(m: Model, buf: MeshBuf, facade: Facade, slice: number): Generator<void>;
  mesh(m: Model, buf: MeshBuf): { mesh: THREE.Mesh; slices: Owned };
  track(o: Owned): () => void; refresh(id: string, s: Slice): void; flush(): void;
  fade?: FacadeFades;
}

export class NearFacades {
  private spots = new Set<Spot>();
  private work: Work | null = null;
  private queue: { spot: Spot; full: boolean }[] = [];
  private range: NonNullable<(typeof RANGE)[Quality]>;
  private host: NearHost;
  private at = [Infinity, Infinity];
  private way = { x: Infinity, z: Infinity, dx: 0, dz: 0 };
  private scale = 1;
  private again = Infinity;
  private tight = false;
  private kept = new Map<Spot, boolean>();
  readonly ahead: FacadeAhead<Spot>;
  private soon: FacadeSoon<Spot>;

  static make(q: Quality, host: NearHost) { const r = RANGE[q]; return r ? new NearFacades(r, host) : undefined; }
  models(m: Model) { return this.range.full > 0 && m.arch !== 'canopy'; }
  private constructor(range: NonNullable<(typeof RANGE)[Quality]>, host: NearHost) { this.range = range; this.host = host; this.ahead = new FacadeAhead<Spot>(range, { spots: this.spots, from: (x, z) => this.share(x, z, true).kept, begun: (s) => (this.work?.spot === s ? this.work.full : s.live?.full), release: (s) => this.release(s) });
    this.soon = new FacadeSoon<Spot>(range, range.full + SLACK, this.ahead.way, { begun: (s) => (this.work?.spot === s ? this.work.full : s.live?.full), extra: (s) => this.extra(s) }); }

  offer(m: Model, group: THREE.Object3D, base: Slice, signs: SignSpot[]) {
    if (m.arch === 'canopy') return () => {};
    const s: Spot = { m, group, base, signs, guess: openingsOf(m), cost: [] };
    this.spots.add(s); this.at[0] = Infinity;
    return () => { this.spots.delete(s); this.drop(s); if (this.work?.spot === s) { this.work.facade.free(); this.work = null; } };
  }

  private drop(s: Spot) {
    const l = s.live;
    if (!l) return;
    s.live = undefined;
    if (this.host.fade?.leave(s, l.mesh, l.drop)) return;
    l.drop(); l.mesh.removeFromParent(); l.mesh.geometry.dispose();
  }

  private steer(x: number, z: number) {
    const W = this.way, dx = x - W.x, dz = z - W.z, d = Math.hypot(dx, dz);
    if (d < 4) return;
    if (d < 60) { W.dx += (dx / d - W.dx) * 0.5; W.dz += (dz / d - W.dz) * 0.5; } else W.dx = W.dz = 0;
    W.x = x; W.z = z;
  }

  private extra(s: Spot) {
    const guess = shellCost(s.m, (s.base.end - s.base.start) / 3) * 0.5 + s.guess * 40;
    if (s.cost[0] !== undefined && s.cost[1] !== undefined) return Math.max(0, s.cost[1] - s.cost[0]);
    return guess * this.scale;
  }

  private plan(x: number, z: number, foresees = false) {
    this.at = [x, z]; this.queue = []; this.again = Infinity; this.tight = false;
    for (const s of this.spots) {
      s.probe = false;
      if (s.failed && s.retry) { if (s.retry.due()) s.failed = false; else this.again = Math.min(this.again, s.retry.at); }
    }
    this.ahead.begin(foresees);
    const { kept, spent } = this.share(x, z, false);
    this.kept = new Map(kept.map((k) => [k.s, k.near]));
    if (foresees && this.range.full > 0) this.spare(x, z, kept, spent);
    this.ahead.extend(x, z, kept, spent);
    if (foresees) this.soon.plan(x, z, kept, spent);
    for (const { s, near } of kept) if (s.live?.full !== near && !(this.work?.spot === s && this.work.full === near)) this.queue.push({ spot: s, full: near });
  }

  private spare(x: number, z: number, kept: { s: Spot; near: boolean }[], spent: number) {
    const { far, tris } = this.range, W = this.way, n = Math.hypot(W.dx, W.dz), later = new Set<Spot>();
    if (n > 0.5 && kept.some((k) => !k.near && !k.s.live && this.work?.spot !== k.s)) {
      for (let i = 1; i <= 4; i++) {
        const u = (i * far) / (4 * n);
        for (const k of this.share(x + W.dx * u, z + W.dz * u, true).kept) if (k.near && !k.s.live) later.add(k.s);
      }
    }
    let room = Math.min(Math.max(spent * SURPLUS, tris * LEAST), Math.max(0, tris - spent));
    const asked: { k: { s: Spot; near: boolean }; more: number; rank: number }[] = [];
    for (const k of kept) {
      if (k.near) continue;
      const begun = !!k.s.live?.full || (this.work?.spot === k.s && this.work.full);
      if (!begun && (k.s.live || this.work?.spot === k.s || !later.has(k.s))) continue;
      const more = this.extra(k.s);
      asked.push({ k, more, rank: begun ? more / 2 : more });
    }
    for (const { k, more } of asked.sort((p, q) => p.rank - q.rank)) if (more <= room) { room -= more; k.near = true; }
  }

  private share(x: number, z: number, ahead: boolean) {
    const list: { s: Spot; d: number }[] = [], { full, far } = this.range;
    for (const s of this.spots) {
      if (s.failed && !s.live) continue;
      const b = s.m.box, d = Math.hypot(Math.max(b.minX - x, 0, x - b.maxX), Math.max(b.minZ - z, 0, z - b.maxZ)), lim = far + (s.live ? SLACK : 0);
      const real = d > lim ? d : Math.max(d, distToRing(s.m.poly[0], x, z));
      if (real > lim) { if (!ahead) this.release(s); continue; }
      if (s.failed) continue;
      list.push({ s, d: s.live ? real - SLACK : real });
    }
    list.sort((a, b) => a.d - b.d);
    let spent = 0;
    const kept: { s: Spot; near: boolean }[] = [];
    for (const { s, d } of list) {
      const near = full > 0 && d < full, known = s.cost[near ? 1 : 0];
      let est = s.live?.full === near ? s.live.tris : known ?? shellCost(s.m, (s.base.end - s.base.start) / 3) * (near ? 1.6 : 1.1) + s.guess * (near ? 80 : 40) + closeCost(s.m, near);
      if (spent + est > this.range.tris && d > 10) {
        if (!ahead) this.tight = true;
        if (ahead || known !== undefined || d >= (full || far) || spent + est / 4 > this.range.tris) { if (!ahead) this.release(s); continue; }
        est /= 4;
        s.probe = true;
      }
      spent += est;
      kept.push({ s, near });
    }
    return { kept, spent };
  }

  private release(s: Spot) {
    if (this.ahead.spares(s)) return;
    if (this.work?.spot === s) { this.work.facade.free(); this.work = null; }
    if (!s.live) return;
    this.drop(s); s.base.replaced = false; this.host.refresh(s.m.id, s.base);
  }

  update(x: number, z: number, ms: number) {
    this.steer(x, z); this.ahead.way.follow(x, z);
    const t = performance.now();
    if (Math.hypot(x - this.at[0], z - this.at[1]) > 4 || (t >= this.again && !this.work && !this.queue.length)) this.plan(x, z, ms !== Infinity);
    do {
      if (!this.work) {
        const next = this.queue.shift();
        if (!next) { if (ms === Infinity && this.again === 0) { this.plan(x, z); continue; } return; }
        if (!this.spots.has(next.spot)) continue;
        const buf = new MeshBuf(8192), { m, signs } = next.spot;
        let facade: Facade | undefined;
        try {
          facade = new Facade(this.host.rows, m, next.full, signs);
          this.work = { ...next, buf, facade, steps: this.host.build(m, buf, facade, ms === Infinity ? Infinity : 8000) };
        } catch (err) { facade?.free(); this.fail(next.spot, err); continue; }
      }
      const w = this.work;
      try {
        if (!w.steps.next().done) continue;
        this.finish(w);
      } catch (err) { if (w.spot.live?.facade !== w.facade) w.facade.free(); this.fail(w.spot, err); }
      this.work = null;
    } while (performance.now() - t < ms);
  }

  private fail(s: Spot, err: unknown) {
    report(`facade of ${s.m.id} failed`, err);
    s.failed = true;
    this.again = Math.min(this.again, (s.retry ??= new Retry()).fail());
  }

  survey(x: number, z: number, reach: number) {
    const out: { id: string; dist: number; level: string; want: string; why: string }[] = [];
    const name = (full: boolean | undefined) => (full === undefined ? 'flat' : full ? 'full' : 'coarse');
    for (const s of this.spots) {
      if (s.base.hidden) continue;
      const b = s.m.box, d = Math.hypot(Math.max(b.minX - x, 0, x - b.maxX), Math.max(b.minZ - z, 0, z - b.maxZ));
      if (d > reach) continue;
      const dist = Math.max(d, distToRing(s.m.poly[0], x, z));
      if (dist > reach) continue;
      const owed = this.kept.get(s), level = name(s.live?.full);
      const want = owed !== undefined ? name(owed) : s.failed || dist < (this.range.full || this.range.far) / 2 ? name(this.range.full > 0) : 'flat';
      const why = s.failed ? 'build failed' : owed === undefined ? (this.tight ? 'over budget' : 'not planned') : this.work?.spot === s || this.queue.some((q) => q.spot === s) ? 'pending' : s.live && !s.live.mesh.parent ? 'detached' : '';
      out.push({ id: s.m.id, dist, level, want, why });
    }
    return out;
  }
  offered() { return new Set([...this.spots].map((s) => s.m.id)); }

  private finish({ spot: s, full, buf, facade }: Work) {
    if (!buf.ni) { s.failed = true; this.release(s); return; }
    const tris = facadeCost(s.m, buf.ni / 3, full), plain = shellCost(s.m, (s.base.end - s.base.start) / 3), guessed = plain * (full ? 1.6 : 1.1) + s.guess * (full ? 80 : 40);
    const fresh = s.cost[full ? 1 : 0] === undefined;
    s.cost[full ? 1 : 0] = tris;
    if (fresh && this.tight) this.again = 0;
    if (s.probe) {
      s.probe = false;
      let used = tris - (s.live?.tris ?? 0);
      for (const o of this.spots) used += o.live?.tris ?? 0;
      if (used > this.range.tris) { facade.free(); return; }
    }
    if (guessed > 0) this.scale += (Math.min(4, Math.max(0.25, tris / guessed)) - this.scale) * 0.2;
    const k = this.host.mesh(s.m, buf);
    s.retry = undefined;
    this.drop(s);
    const untrack = this.host.track(k.slices);
    s.live = { mesh: k.mesh, full, tris, facade, drop: () => { untrack(); facade.free(); } };
    s.group.add(k.mesh);
    s.base.replaced = true; this.host.refresh(s.m.id, s.base);
    this.host.flush();
  }
}
