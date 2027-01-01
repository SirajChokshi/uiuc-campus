
import type { XZ } from '../../../core/data.ts';
import type { V3 } from '../../../core/physics.ts';
import type { InteriorFloor } from '../api.ts';
import type { Plan } from '../plan.ts';
import type { Spare } from './floor-spare.ts';

const REACH = 30;
const SETTLE = 1.5;
const EVERY = 0.5;
const MOST = 2;

interface Layout { b: { id: string }; L: { floors: InteriorFloor[] } }
interface Here<R> { R: R; plan: Plan; kit: string[] }
export interface Foreseen<R, S> { id: string; p: Promise<S>; of: { R: R; f: InteriorFloor }; at: XZ; now: boolean; drop?: boolean; keys?: string[] }

export interface FloorHost<R, S> {
  stage(R: R, f: InteriorFloor, at: XZ, job: Foreseen<R, S>): Promise<S>;
  models(R: R, st: S, at: XZ): string[];
  surfaces?(R: R, st: S): void;
  spare: Spare;
  settled(): Promise<unknown>;
  leads?(l: Here<R>, link: Plan['links'][number], i: number): boolean;
}

const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export function nextFloors(plan: Pick<Plan, 'links' | 'index'>, count: number, here: XZ, heading: number, home?: number, leads: (link: Plan['links'][number], i: number) => boolean = () => true): { i: number; link: Plan['links'][number] }[] {
  let link: Plan['links'][number] | undefined, best = REACH;
  for (const k of plan.links) { const d = gap(k.spot, here); if (d < best) { best = d; link = k; } }
  if (!link) return [];
  const i = plan.index, out: number[] = [];
  const add = (j: number | undefined) => { if (j !== undefined && j >= 0 && j < count && j !== i && !out.includes(j) && out.length < MOST && leads(link!, j)) out.push(j); };
  const lift = link.kind === 'elevator';
  if (lift) add(home);
  for (const d of [heading, -heading]) if (lift || (d > 0 ? link.up : link.down)) add(i + d);
  return out.map((j) => ({ i: j, link: link! }));
}

export class FloorsAhead<R extends Layout, S> {
  private host: FloorHost<R, S>;
  private jobs: Foreseen<R, S>[] = [];
  private on: Here<R> | null = null;
  private from: { R: R; i: number } | null = null;
  private heading = 1;
  private wait = 0;
  private busy = false;
  private moving = false;
  private failed = new Set<InteriorFloor>();
  private given = '';
  private left: string[] = [];
  private all = false;

  constructor(host: FloorHost<R, S>) { this.host = host; }

  get pending(): readonly Foreseen<R, S>[] { return this.jobs; }

  update(dt: number, l: Here<R>, p: V3, home?: number) {
    if (this.on !== l) {
      if (this.from?.R !== l.R) { this.clear(); this.heading = 1; }
      else if (this.from.i !== l.plan.index) this.heading = l.plan.index > this.from.i ? 1 : -1;
      this.on = l; this.from = { R: l.R, i: l.plan.index }; this.wait = SETTLE; this.given = '';
    }
    if ((this.wait -= dt) > 0) return;
    this.wait = EVERY;
    if (this.hold()) return;
    const { plan, R } = l, floors = R.L.floors;
    const next = nextFloors(plan, floors.length, plan.frame.toLocal(p.x, p.z), this.heading, home, (k, i) => this.host.leads?.(l, k, i) ?? true);
    if (!next.length) {
      if (this.left.length && !this.jobs.length) { this.left = []; void this.host.spare.set([]); }
      return;
    }
    const want = next.map(({ i, link }) => ({ f: floors[i], at: plan.frame.toWorld(link.at[0], link.at[1]) })).filter((w) => !this.failed.has(w.f) && !this.back?.has(R, w.f, w.at));
    const same = (j: Foreseen<R, S>, w: { f: InteriorFloor; at: XZ }) => j.of.R === R && j.of.f === w.f && gap(j.at, w.at) < 0.01;
    const kept = want.flatMap((w) => this.jobs.find((j) => same(j, w)) ?? []);
    for (const j of this.jobs) if (!kept.includes(j)) j.drop = true;
    this.jobs = kept;
    const missing = want.find((w) => !kept.some((j) => same(j, w)));
    this.all = !missing;
    if (missing && !this.busy) this.start(R, missing.f, missing.at);
    else if (!missing) this.give();
  }

  private start(R: R, f: InteriorFloor, at: XZ) {
    const job: Foreseen<R, S> = { id: R.b.id, of: { R, f }, at, now: false, p: null! };
    job.p = this.host.stage(R, f, at, job);
    this.jobs.push(job); this.busy = true;
    job.p.then((st) => {
      if (job.drop || job.now) return;
      job.keys = this.host.models(R, st, at);
      this.give();
      if (this.jobs[0] === job && this.host.surfaces) {
        const go = () => { if (!job.drop && !job.now) this.host.surfaces!(R, st); };
        this.host.settled().then(go, go);
      }
    }, () => {
      if (!job.drop) this.failed.add(f);
      this.jobs = this.jobs.filter((j) => j !== job);
    }).catch((e) => console.warn('[interiors]', e)).finally(() => { this.busy = false; });
  }

  private give() {
    const ready = this.jobs.filter((j) => j.keys), id = `${this.all}:${ready.map((j) => `${j.of.f.level}@${j.at}`).join()}`;
    if (id === this.given) return;
    this.given = id;
    if (this.all) this.left = [];
    void this.host.spare.set(ready.flatMap((j) => j.keys!), this.host.settled(), this.left);
  }

  take(R: R, f: InteriorFloor, at?: XZ, prev?: Here<R>): Promise<S> | undefined {
    const job = at && !this.back?.has(R, f, at) && this.jobs.find((j) => j.of.R === R && j.of.f === f && gap(j.at, at) < 0.01);
    for (const j of this.jobs) if (j !== job) j.drop = true;
    this.jobs = []; this.on = null;
    if (prev?.R !== R) { this.clear(); return undefined; }
    this.left = this.hold() ? [] : [...new Set([...prev.kit, ...prev.plan.items.flatMap((q) => q.model ?? [])])];
    void this.host.spare.set([], undefined, [...this.left, ...((job && job.keys) || [])]);
    if (!job) return undefined;
    job.now = true;
    return job.p.catch(() => this.host.stage(R, f, at, job));
  }

  back: { has(R: R, f: InteriorFloor, at: XZ): boolean; } | null = null;

  hold: () => boolean = () => false;
  shed() {
    for (const j of this.jobs) j.drop = true;
    this.jobs = []; this.left = []; this.given = ''; this.all = false;
  }

  passing(unload: () => void) { this.moving = true; try { unload(); } finally { this.moving = false; } }

  clear() {
    if (this.moving) return;
    for (const j of this.jobs) j.drop = true;
    this.jobs = []; this.on = null; this.from = null; this.given = ''; this.failed.clear(); this.left = [];
    if (this.host.spare.size) void this.host.spare.set([]);
  }
}
