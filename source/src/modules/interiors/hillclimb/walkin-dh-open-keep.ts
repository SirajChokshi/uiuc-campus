import type { Load } from '../hero.ts';
import { atOnce, Pace } from '../hero-pace.ts';
import type { Raised } from './walkin-dh-open-lift.ts';
import { liftFloor, raiseOf, type Entry } from './walkin-leaf.ts';
import type { Rig } from './walkin-leaf-rig.ts';

const jobs = new WeakMap<Rig, { y: number; now?: () => void }>();
const same = (a: number, b: number) => (a !== a && b !== b) || Math.abs(a - b) < 0.01;

export function raise(e: Entry, load: Load, rig: Rig, ahead = false) {
  const y = liftFloor(e), had = jobs.get(rig);
  if (!had && y !== y) return;
  if (had && same(had.y, y)) { if (!ahead) had.now?.(); return; }
  const job: { y: number; now?: () => void } = { y };
  jobs.set(rig, job);
  let done = false;
  const put = (R: Raised | null) => {
    if (done) return;
    done = true; job.now = undefined;
    if (jobs.get(rig) !== job || e.gone) { for (const c of R?.cuts ?? []) c.g.dispose(); return; }
    const on = rig.hung, k = rig.k;
    rig.drop(); rig.lift(R);
    if (on && rig.hang()) rig.pose(k);
  };
  const steps = raiseOf(e, load);
  if (!ahead) { put(atOnce(steps)); return; }
  job.now = () => { job.now = undefined; put(atOnce(steps)); };
  new Pace().run((function* () { while (!done && jobs.get(rig) === job) { const r = steps.next(); if (r.done) { put(r.value); return; } yield; } })())
    .catch((err) => { done = true; job.now = undefined; console.warn('[walkin] leaf', err); });
}

export function holdShut(rig: Rig): boolean {
  if (!rig.raised || !(rig.hung || rig.hang())) return false;
  if (rig.k !== 0) rig.pose(0); else rig.sync();
  return true;
}

export class Kept {
  private now: { rig: Rig; e: Entry; load: Load } | null = null;
  take(rig: Rig, e: Entry, load: Load, stays: boolean) {
    this.drop();
    if (stays && holdShut(rig)) this.now = { rig, e, load }; else rig.drop();
  }
  give(rig: Rig) { if (this.now?.rig === rig) this.now = null; else this.drop(); }
  drop() { this.now?.rig.drop(); this.now = null; }
  tend(inside: Load | null | undefined) {
    const k = this.now;
    if (!k) return;
    if (inside !== k.load || k.e.rig !== k.rig || Number.isNaN(liftFloor(k.e))) this.drop(); else k.rig.sync();
  }
}
