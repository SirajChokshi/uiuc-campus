import * as THREE from 'three/webgpu';
import type { Ctx, Quality } from '../../../core/types.ts';
import { insetsOf } from '../../../core/insets.ts';
import { PieceArena } from '../arena.ts';
import type { Model } from '../model.ts';
import { report, Retry } from '../recover.ts';
import { finishTints, order, rawMesh, type Owned } from '../scene.ts';
import type { Texels } from '../texels.ts';
import { KeptRoofs, type RoofPiece } from './roofwork-kept.ts';
import { relief, rhythmOf, roofTexels, type Rhythm } from './roofwork-relief.ts';
import { settleRhythms } from '../hillclimb/mem-bheap-rhythm.ts';
import { beforeAway } from './texels-away.ts';
import type { RoofLog } from './roofwork-site.ts';
import { attachWear, fitter } from './weathering.ts';

const REACH: Partial<Record<Quality, { seams: number; single: number; parts: number; cap: number }>> = {
  high: { seams: 36, single: 20, parts: 55, cap: 150000 },
  ultra: { seams: 50, single: 28, parts: 80, cap: 300000 },
};

interface Entry { m: Model; log: RoofLog; y0: number; y1: number; retry?: Retry }

export class NearRoofs {
  private entries = new Map<string, Entry>();
  private rhythms = new Map<number, Rhythm | null>();
  private root = new THREE.Group();
  private job?: Generator<void>;
  private at = new THREE.Vector3(Infinity, 0, 0);
  private eye = new THREE.Vector3();
  private stale = false;
  private retry = new Retry();
  private again = Infinity;
  private kept?: KeptRoofs; private arena?: PieceArena<RoofPiece>;
  private ctx: Ctx; private mat: THREE.Material; private tex: Texels; private hold: (s: Owned) => () => void;
  private reach: NonNullable<(typeof REACH)[Quality]>;

  static make(ctx: Ctx, mat: THREE.Material, tex: Texels, hold: (s: Owned) => () => void) {
    const r = REACH[ctx.config.quality];
    return r ? new NearRoofs(ctx, mat, tex, hold, r) : undefined;
  }
  private constructor(ctx: Ctx, mat: THREE.Material, tex: Texels, hold: (s: Owned) => () => void, reach: NonNullable<(typeof REACH)[Quality]>) {
    this.ctx = ctx; this.mat = mat; this.tex = tex; this.hold = hold; this.reach = reach;
    beforeAway.set(tex, (t) => { try { settleRhythms(t, this.rhythms); } catch { this.tex = roofTexels(t); } });
    this.root.name = 'roofwork';
    ctx.scene.add(this.root);
    if (ctx.config.capture) {
      const before = ctx.scene.onBeforeRender;
      const update = () => this.update();
      ctx.scene.onBeforeRender = function (...args) { before.apply(this, args); if (args[2] === ctx.camera) update(); };
    }
  }

  add(m: Model, log: RoofLog) {
    if (!log.slopes.length && !log.later.length) return () => {};
    const e: Entry = { m, log, y0: m.base, y1: m.masses.reduce((t, q, i) => Math.max(t, m.detail?.[i].roof.top ?? q.y1), m.base) };
    this.entries.set(m.id, e);
    if (this.dist(e, this.at) < this.reach.parts) this.stale = true;
    return () => { if (this.entries.get(m.id) === e) { this.entries.delete(m.id); if (this.dist(e, this.at) < this.reach.parts) this.stale = true; } };
  }
  private dist(e: Entry, p: THREE.Vector3) {
    const b = e.m.box;
    return Math.hypot(Math.max(b.minX - p.x, 0, p.x - b.maxX), Math.max(b.minZ - p.z, 0, p.z - b.maxZ), Math.max(e.y0 - p.y, 0, p.y - e.y1));
  }
  private rhythm = (s: number) => {
    let r = this.rhythms.get(s);
    if (r === undefined) this.rhythms.set(s, (r = rhythmOf(this.tex, s) ?? null));
    return r ?? undefined;
  };

  update() {
    const cam = this.ctx.camera, now = this.ctx.config.capture;
    if (!now) cam.updateMatrixWorld();
    const eye = this.eye.setFromMatrixPosition(cam.matrixWorld), moved = eye.distanceTo(this.at);
    if (moved > 5 || this.stale || performance.now() >= this.again) {
      if (!this.job || now || moved > 25) { this.at.copy(eye); this.stale = false; this.again = Infinity; this.job = this.build(eye.x, eye.y, eye.z); }
    }
    if (!this.job) return;
    const t = performance.now();
    try { while (now || performance.now() - t < 2.5) if (this.job.next().done) { this.job = undefined; this.retry.tries = 0; break; } }
    catch (err) { report('roofwork', err); this.job = undefined; this.arena?.dispose(); this.kept?.prune(new Set()); this.again = Math.min(this.again, this.retry.fail()); }
  }

  survey() {
    const out: { id: string; dist: number; level: string; want: string; why: string }[] = [];
    for (const e of this.entries.values()) {
      const dist = this.dist(e, this.eye);
      if (dist > this.reach.parts / 2 || !e.log.later.some((l) => Math.hypot(l.x - this.eye.x, l.y - this.eye.y, l.z - this.eye.z) - l.r < this.reach.parts / 2)) continue;
      const shown = !e.retry && !this.retry.tries && !!this.kept;
      out.push({ id: `roof:${e.m.id}`, dist, level: shown ? 'full' : 'none', want: 'full', why: shown ? '' : e.retry || this.retry.tries ? 'build failed' : 'pending' });
    }
    return out;
  }

  private *build(x: number, y: number, z: number): Generator<void> {
    const { seams, single, parts, cap } = this.reach, p = new THREE.Vector3(x, y, z);
    const list = [...this.entries.values()].map((e) => ({ e, d: this.dist(e, p) })).filter((o) => o.d < parts).sort((a, b) => a.d - b.d);
    const kept = (this.kept ??= new KeptRoofs(fitter(), insetsOf(this.ctx)));
    const arena = (this.arena ??= new PieceArena<RoofPiece>({
      finish: finishTints, track: this.hold, place: (q) => order(q.m.c[0], q.m.c[1]),
      raw: (q) => { const mesh = rawMesh(q, this.mat); attachWear(mesh.geometry); mesh.name = 'roofwork-near'; mesh.castShadow = false; return mesh; },
    }, this.root));
    const pieces: RoofPiece[] = [];
    kept.prune(new Set(list.map((o) => o.e)));
    kept.begin();
    let left = cap;
    for (const { e, d } of list) {
      if (e.retry && !e.retry.due()) { this.again = Math.min(this.again, e.retry.at); continue; }
      const from = pieces.length, had = left;
      kept.start();
      try {
        const shown: number[] = [], later = e.log.later, was = kept.holds(e);
        for (let i = 0; i < later.length; i++) { const l = later[i]; if (Math.hypot(l.x - x, l.y - y, l.z - z) - l.r < parts) shown.push(i); }
        let q: RoofPiece | undefined, both = false;
        const late = kept.together(e), h = late ? undefined : kept.partsOf(e, e.m, e.log, shown);
        if (d < seams && left > 0 && e.log.slopes.length) {
          const buf = kept.start(), i1 = buf.ni;
          yield* relief(buf, e.log, this.rhythm, x, y, z, single, seams, left);
          left -= (buf.ni - i1) / 3;
          both = kept.join(e, e.log, shown);
          q = kept.finish(e.m);
        }
        const now = both ? undefined : h ?? kept.partsOf(e, e.m, e.log, shown);
        if (now?.piece) pieces.push(now.piece);
        if (q) pieces.push(q);
        e.retry = undefined;
        if (q || (now?.piece && now !== was)) yield;
      } catch (err) {
        report(`roofwork of ${e.m.id}`, err);
        pieces.length = from; left = had; kept.undo(e);
        this.again = Math.min(this.again, (e.retry ??= new Retry()).fail());
      }
    }
    kept.settle();
    arena.sync(pieces);
  }
}
