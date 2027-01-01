import { porchHost, type Kept, type PorchHost } from '../../../core/hillclimb/walkin-exit-cutview-host.ts';
import { fittingOf } from '../hero-site.ts';
import type { HeroSpec } from '../hero-spec.ts';
import type { Crossing, Doorway, WalkIn } from './walkin-api.ts';
import { BUDGET, advance, laying, roomsOf, type Mouth, type Space, type Taken } from './walkin-exit-cutview.ts';
import type { Axes } from './walkin-portal-scan.ts';

type Any = any;

const NEAR = 18, GONE = 24;
export const SLICE = 1, HURRY = 2;

interface Site { axes: Axes; fit: { door: Mouth & { cut?: number } } }

export const faceOf = (D: { front: number; back?: number; cut?: number }) => D.front + ((D.back ?? D.front) >= D.front - 0.01 ? Math.min(0.3, Math.max(0, (D.cut ?? 0) - 0.06)) : 0);

export class Keeper {
  private w: WalkIn; private host: PorchHost;
  private spec: HeroSpec | null = null; private rooms: Taken[] = []; private keys: string[] = [];
  private made = new Map<string, Kept>();
  private now: { id: string; d: Doorway; k: Kept } | null = null;
  private job: { id: string; d: Doorway; steps: Generator<void, Space>; ms: number } | null = null;
  private look = 0;
  private warm = false;
  readonly stats = { made: 0, ms: 0, worst: 0, slice: 0, door: '', keys: 0 };

  constructor(w: WalkIn, host: PorchHost = porchHost.offer!) { this.w = w; this.host = host; }

  tick(dt: number) {
    const w = this.w, c = w.now, hero = w.owner.hero ?? c?.door.hero ?? null;
    if (!hero) {
      if (this.spec) this.clear();
      if (!this.warm && w.heading) { this.warm = true; this.host.prepare(); }
      return;
    }
    if (hero.spec !== this.spec) {
      this.clear(); this.spec = hero.spec;
      this.rooms = roomsOf(hero.spec.levels);
      const ids = [hero.spec.b.id, ...(fittingOf(hero.spec)?.joined ?? [])];
      this.keys = [...new Set(ids.flatMap((id) => this.host.keys(id, hero.spec.id)))];
      this.stats.keys = this.keys.length;
      this.warm = true; this.host.prepare();
      return;
    }
    if (!this.keys.length) return;
    const held = this.job ?? this.now;
    if ((this.look -= dt) <= 0 || (c && held?.d.exit !== c.door.exit)) { this.look = 0.3; this.choose(hero, c); }
    const ms = c ? HURRY : SLICE;
    if (this.job) this.work(ms);
    else if (this.now) this.host.follow(ms);
  }

  private work(ms: number) {
    const J = this.job!, t0 = performance.now(), r = advance(J.steps, ms), took = performance.now() - t0;
    J.ms += took; this.stats.ms += took; this.stats.slice = Math.max(this.stats.slice, took);
    if (!r.done) return;
    this.job = null;
    const k: Kept = { ...r.value, keys: this.keys, most: BUDGET[this.w.ctx.config.quality] ?? BUDGET.high };
    this.stats.made++; this.stats.worst = Math.max(this.stats.worst, J.ms);
    if (this.made.size > 4) this.made.delete(this.made.keys().next().value!);
    this.made.set(J.id, k);
    this.put({ id: J.id, d: J.d, k });
  }

  private site(d: Doorway): Site | null {
    const sh = this.w.shell as Any, c = this.w.now;
    if (!sh) return null;
    if (c?.door.exit === d.exit && sh.site?.fit) return sh.site;
    for (const j of (sh.jobs?.values?.() ?? []) as Iterable<Any>) if (j.door?.exit === d.exit && j.site?.fit && Math.hypot(j.door.at.x - d.at.x, j.door.at.z - d.at.z) < 1) return j.site;
    return null;
  }

  private choose(hero: Crossing['door']['hero'], c: Crossing | null) {
    const w = this.w, p = w.ctx.services.player.position, held = (this.job ?? this.now)?.d;
    let d: Doorway | null = c?.door ?? null;
    if (!d && w.owner.hero === hero) {
      let best = Infinity;
      for (const x of hero.spec.exits) {
        const r = Math.abs(x.at.y - p.y) > 3 ? Infinity : Math.hypot(x.at.at[0] - p.x, x.at.at[1] - p.z);
        const mine = held?.exit === x;
        const score = mine ? r - 3 : r;
        if (r > (mine ? GONE : NEAR) || score >= best) continue;
        const q = mine ? held! : w.doorway(hero, x);
        if (q) { best = score; d = q; }
      }
    }
    if (!d) { this.job = null; this.put(null); return; }
    const baked = this.host.mouth(d), site = baked ? null : this.site(d), half = Math.max(0.5, d.width / 2);
    const f: Axes = site ? { ...site.axes } : baked ? { ...baked.axes } : { x: d.at.x, y: d.at.y, z: d.at.z, nx: d.nx, nz: d.nz };
    const D: Mouth = site ? { s0: site.fit.door.s0, s1: site.fit.door.s1, front: faceOf(site.fit.door) } : baked ? { s0: baked.s0, s1: baked.s1, front: baked.front } : { s0: -half, s1: half, front: 0 };
    const id = [f.x, f.y, f.z, D.s0, D.s1, D.front].map((v) => Math.round(v * 10)).join(',');
    if (this.job?.id === id) { this.job.d = d; return; }
    this.job = null;
    if (this.now?.id === id) { this.now.d = d; return; }
    const k = this.made.get(id);
    if (k) this.put({ id, d, k });
    else this.job = { id, d, steps: laying(f, D, this.rooms), ms: 0 };
  }

  private put(n: typeof this.now) {
    if (n === this.now) return;
    this.now = n; this.stats.door = n ? `${n.d.spec.id}:${n.d.exit.id}` : '';
    this.host.set(n?.k ?? null);
  }

  clear() {
    this.job = null;
    this.put(null);
    this.spec = null; this.rooms = []; this.keys = []; this.made.clear(); this.look = 0;
  }
}
