import type { Infeat } from '../modules/render/infeat.ts';
import type { Any } from './api.ts';



const NEXT = 1, USUAL = 2, MAYBE = 4;
const EASE = { still: [3, 60], moving: [12, 250], near: [2, 40] } as const;
const MOST = 10;
export const ROOM = 800_000;
const USUAL_SHARE = 0.06;

interface Job { m: Any; share: number; order: number; body?: boolean }

const codeOf = (p: Any) => `${p.vertexProgram?.id},${p.fragmentProgram?.id}`;

export class Twins {
  readonly stats = { twins: 0, twinUsual: 0 };
  private I: Any;
  private feat: Infeat;
  private jobs: Job[] = [];
  private shares = new Map<string, number>();
  private pipes = new Map<string, { p: Any; usual: boolean }>();
  private body: Any[] = [];
  private next = 0;
  private off = false;

  static join(I: Any, feat: Infeat): Twins | null {
    const F = I?.folk, M = I?.maker;
    if (!F || !M || !I.q || !Array.isArray(F.jobs) || typeof M.within !== 'function' || typeof F.tick !== 'function' || typeof I.q.want !== 'function') return null;
    return new Twins(I, feat);
  }

  private constructor(I: Any, feat: Infeat) {
    this.I = I; this.feat = feat;
    const F = I.folk, M = I.maker, within = M.within, tick = F.tick, show = F.showBody, self = this;
    let now: Any = null;
    M.within = function (order: number, kind: string | undefined, f: (one: (m: Any, at?: number) => Any[]) => Any) {
      if (!now) return within.call(this, order, kind, f);
      const job = now;
      return within.call(this, order, kind, (one: Any) => f((m, at) => { const got = one(m, at); self.note(job, m); return got; }));
    };
    F.tick = function (still: boolean, near: boolean) {
      const shift = F.jobs.shift;
      F.jobs.shift = function () { return (now = shift.call(this)); };
      try { tick.call(F, still, near); } finally { delete F.jobs.shift; now = null; }
      if (self.off) return;
      try { self.tick(still, near); } catch (e) { self.off = true; console.warn('[infeat] could not prepare people ahead', e); }
    };
    if (typeof show === 'function') F.showBody = function () {
      show.call(F);
      if (I.doors?.door?.kind === 'generated') for (const p of self.body) I.q.want(p, NEXT);
    };
    const q = I.q, affords = q.affords;
    if (typeof affords === 'function') q.affords = function (order: number, chars: number, more = 0) { return affords.call(this, order, chars, more - ROOM); };
    feat.lent = true;
  }

  private note(job: Any, m: Any) {
    if (!m || m.geometry?.isInstancedBufferGeometry || m.parent || !this.feat.takes(m.material)) return;
    if (job.into) { this.jobs.unshift({ m, share: 0, order: MAYBE, body: true }); return; }
    this.jobs.push({ m, share: job.share ?? 0, order: job.order ?? MAYBE });
  }

  private get coming() { return this.I.doors?.door?.kind === 'generated'; }

  private tick(still: boolean, near: boolean) {
    const t0 = performance.now(), M = this.I.maker, q = this.I.q;
    if (!this.jobs.length || t0 < this.next || !M.ready) return;
    const coming = this.coming;
    if (!coming && this.I.folk.sampling) return;
    let built = false;
    while (this.jobs.length && !built && performance.now() - t0 < 4) {
      const j = this.jobs.shift()!;
      if (this.stats.twins >= MOST && !j.body) continue;
      if (!j.m.geometry?.attributes?.position) continue;
      const A = M.ahead, v = A.view, twin = this.feat.twin(v);
      if (!twin) return;
      A.view = twin;
      let pipes: Any[];
      try { pipes = M.within(MAYBE, 'generated', (one: Any) => one(j.m)); } finally { A.view = v; }
      built = M.built;
      if (built) this.stats.twins++;
      if (j.body) { this.body.push(...pipes); if (coming) for (const p of pipes) q.want(p, NEXT); continue; }
      for (const p of pipes) {
        const k = codeOf(p), share = (this.shares.get(k) ?? 0) + j.share;
        this.shares.set(k, share);
        let e = this.pipes.get(k);
        if (!e) this.pipes.set(k, (e = { p, usual: false }));
        if (!e.usual && (j.order <= USUAL || share >= USUAL_SHARE)) { e.usual = true; this.stats.twinUsual++; q.want(p, USUAL); }
        if (coming && e.usual) q.want(p, NEXT);
      }
    }
    if (built) { const [ease, least] = near ? EASE.near : still ? EASE.still : EASE.moving; this.next = performance.now() + Math.max(least, (performance.now() - t0) * ease); }
  }

  expect() {
    if (!this.coming || this.off) return;
    for (const e of this.pipes.values()) if (e.usual) this.I.q.want(e.p, NEXT);
  }
}
