
import * as THREE from 'three/webgpu';
import { ahead, type AheadHost, type AheadRun, type Approach } from '../../../core/hillclimb/walkin-ahead-host.ts';
import { pacingOf } from '../../../core/pipelines.ts';
import { Following } from '../blur/frontroom.ts';
import type { Load } from '../hero.ts';
import { sealedIn } from '../hero-open.ts';
import { levelOf, roomIn, type HeroLevel } from '../hero-spec.ts';
import type { Drawing } from './walkin-ahead-peers.ts';
import type { Crossing, Doorway, Open, Part, WalkIn } from './walkin-api.ts';
import { partsKept, partsOf, solidOf } from './walkin-cross-parts.ts';
import { Intent, intentOf } from './walkin-intent.ts';
import { Floors, type Sender } from './walkin-mem-floors.ts';
import { order, weights, type Entry } from './walkin-portal-first.ts';

const LINGER = 1.5, FORGET = 15;
const CLOSE = 5;
const TOLD = 1;
const BRIEF = 0.6, LITTLE = 0.5;
const AGAIN = 1;
const FEW = 40;

interface Fit { key: Doorway; door: Doorway; load: Load; ok: boolean }
interface Core { asked?: { door?: Doorway } | null; rowFits?: Map<Doorway, Fit>; fitted?(d: Doorway): Fit | null }
interface Leaves { prepareOpening?(d: Doorway, l: Load): Promise<unknown>; entryOf?(d: Doorway, l: Load): { rig: { twins?: { m: THREE.Mesh }[] } | null } | null }
const AWAY: Approach = { at: 'away', due: Infinity, far: Infinity };

const one = <T>(found: () => Record<string, unknown>): T => { try { return (Object.values(found())[0] as T | undefined) ?? ({} as T); } catch { return {} as T; } };
const leaves = one<Leaves>(() => import.meta.glob('./walkin-leaf.ts', { eager: true }));

export function seenFrom(s: Pick<Doorway['spec'], 'levels' | 'stairs'>, l: HeroLevel, shut = l.sealed) {
  const i = s.levels.indexOf(l);
  return (q: HeroLevel) => q === l || (l.sees ? l.sees.includes(q.level) : Math.abs(s.levels.indexOf(q) - i) <= 1 && (q.sealed === l.sealed || (!q.sealed && !shut) || s.stairs.some((k) => (k.at.level === q.level && k.to.level === l.level) || (k.at.level === l.level && k.to.level === q.level))));
}

export function meshesAt(d: Doorway, load: Load): THREE.Mesh[] {
  const l = levelOf(d.spec, d.exit.inside.level) ?? d.spec.levels[0], off = new Set<THREE.Object3D>(), list: THREE.Mesh[] = [];
  if (l) {
    const named = ahead.levels?.(d, load), sees = seenFrom(d.spec, l, sealedIn(l, roomIn(l, d.in.x, d.in.z, d.in.y)));
    for (const q of d.spec.levels) { const n = load.nodes.get(q.level); if (n && !(named ? named.includes(q.level) : sees(q))) off.add(n); }
  }
  load.group.updateMatrixWorld(true);
  const walk = (o: THREE.Object3D) => {
    if (off.has(o) || (!o.visible && o !== load.group)) return;
    const m = o as THREE.Mesh;
    if (m.isMesh && m.geometry?.attributes.position) list.push(m);
    for (const k of o.children) walk(k);
  };
  walk(load.group);
  return list;
}

function entryAt(d: Doorway, load: Load): Entry {
  const l = levelOf(d.spec, d.exit.inside.level) ?? d.spec.levels[0], r = roomIn(l, d.in.x, d.in.z, d.in.y);
  return {
    eye: new THREE.Vector3(d.in.x, d.in.y + 1.6, d.in.z), look: new THREE.Vector3(-d.nx, 0, -d.nz), walls: load.v && load.i ? solidOf(load) : null,
    floor: Math.min(l.low ?? l.y, d.in.y), top: Math.max(l.y + l.h, r ? r.y + r.h : -Infinity, d.in.y + 3), wide: 0,
  };
}

interface Ready { door: Doorway; load: Load; run: AheadRun; idle: number; inside: boolean; parts: object[]; weights: Map<THREE.Object3D, number> | null; look: number; held: number; extra: Set<object> }

export class Gate implements Drawing {
  readonly stats = { begun: 0, held: 0, inTime: 0, late: 0 };
  private w: WalkIn;
  private C: Core;
  private H: AheadHost;
  private intent: Intent;
  private now: Ready | null = null;
  private floors: { load: Load; hero: Open; f: Floors; sends: Set<Sender & { step(): void }> } | null = null;
  private measuring = new WeakMap<Load, Doorway>();
  private off = false;

  constructor(w: WalkIn, H: AheadHost) {
    this.w = w; this.C = w as unknown as Core; this.H = H;
    this.intent = intentOf(w) ?? new Intent(w);
    ahead.waits = (m) => !!this.now && !this.now.inside && this.now.run.waits(m);
    ahead.pending = () => !!this.now && !this.now.inside && !this.now.run.over;
    ahead.ready = (l) => (this.now?.load === l ? this.now.run.ready || this.now.inside : true);
    ahead.weights = (l) => (this.now?.load === l ? this.now.weights : null);
  }

  part(): Part {
    const safe = <A extends unknown[], R>(f: (...a: A) => R, or: R) => (...a: A): R => {
      if (this.off) return or;
      try { return f(...a); } catch (e) { this.fail(e); return or; }
    };
    return {
      readying: safe((d, l) => { if (this.intent.wants(d.hero) || this.C.asked?.door?.hero === d.hero) this.start(d, l); }, undefined),
      hold: safe((d, l, t) => this.hold(d, l, t), false),
      left: safe((_d, l) => this.left(l), null),
      opened: safe((c) => this.opened(c), undefined),
      crossed: safe((c) => this.crossed(c), undefined),
      tick: safe((dt) => this.tick(dt), undefined),
    };
  }

  private fail(e: unknown) {
    console.warn('[walkin] getting interiors ready to draw is off', e);
    this.off = true;
    try { this.rest(); } catch {   }
  }


  private tried = new WeakSet<Load>();
  private guess: { d: Doorway; t: number } | null = null;
  private coming: { d: Doorway; t: number } | null = null;
  expect(d: Doorway) { this.coming = { d, t: TOLD }; }
  private tapped = false;

  private tap() {
    const prep = (this.w as unknown as { siding?: { prep?: { todo?: { m: THREE.Mesh; pass: string }[]; work?(near?: boolean): void } } }).siding?.prep;
    if (this.tapped || !prep || typeof prep.work !== 'function' || !this.H.people) return;
    this.tapped = true;
    const work = prep.work.bind(prep);
    prep.work = (near) => {
      if (prep.todo?.length) this.H.people!(prep.todo.filter((t) => t.pass === 'in').map((t) => t.m));
      work(near);
    };
  }
  private light: { load: Load; hero: Open; run: AheadRun } | null = null;

  private sample(d: Doorway, load: Load) {
    if (this.tried.has(load) || this.now?.load === load || this.H.memory.pressure() > 0 || (this.light && !this.light.run.ready) || d.hero.cols?.length) return;
    this.tried.add(load);
    if (this.H.samples) { this.H.sample?.(meshesAt(d, load)); return; }
    this.light?.run.release();
    const run = this.H.run(load.group, { first: meshesAt(d, load), kinds: true });
    if (!run) { this.light = null; return; }
    run.haste = 'later';
    this.light = { load, hero: d.hero, run };
  }
  private unlight() { this.light?.run.release(); this.light = null; }

  begin(d: Doorway, load: Load, sure: boolean) {
    if (this.off || !this.H.usable) return;
    if (!sure) {
      this.guess = { d, t: TOLD };
      try { this.sample(d, load); } catch (e) { this.fail(e); }
      return;
    }
    const R = this.now;
    if (R?.load === load && R.door.exit.inside.level === d.exit.inside.level) { this.intent.expect(R.door, 40); return; }
    if (this.intent.door && this.intent.door.hero !== d.hero && this.C.asked) return;
    const go = () => {
      const O = this.w.owner;
      if (this.off || d.hero.got !== load || O.hero || O.inside || O.transit || O.fading) return;
      try {
        const f = this.fit(d, load);
        if (!f?.ok) return;
        if (this.intent.door && this.intent.door.hero !== d.hero) this.intent.take(f.door);
        this.intent.expect(this.intent.door ?? f.door, 40);
        this.start(f.door, load);
      } catch (e) { console.warn('[walkin]', e); }
    };
    if (this.known(d, load) || !leaves.prepareOpening) { go(); return; }
    if (this.measuring.get(load) === d) return;
    this.measuring.set(load, d);
    void leaves.prepareOpening(d, load).catch(() => null).then(() => { this.measuring.delete(load); go(); });
  }

  done(load: Load) { return this.now?.load === load && this.now.run.ready; }

  private known(d: Doorway, load: Load) {
    const f = this.C.rowFits?.get(d);
    if (f?.load === load) return f;
    for (const q of this.C.rowFits?.values() ?? []) if (q.load === load && (q.door === d || (q.ok && q.door.exit === d.exit))) return q;
    return undefined;
  }
  private fit(d: Doorway, load: Load) { return this.known(d, load) ?? this.C.fitted?.(d) ?? null; }


  private extras(d: Doorway, load: Load): THREE.Mesh[] {
    const out: THREE.Mesh[] = [];
    try { for (const t of leaves.entryOf?.(d, load)?.rig?.twins ?? []) out.push(t.m); } catch {   }
    try { for (const m of ahead.extra?.(d, load) ?? []) out.push(m); } catch {   }
    return out;
  }

  private start(d: Doorway, load: Load): Ready | null {
    if (!this.H.usable || !load?.group || this.w.owner.inside || d.hero.cols?.length) return this.now?.load === load ? this.now : null;
    const had = this.now;
    if (had && had.load === load && had.door.exit.inside.level === d.exit.inside.level && partsKept(load, had.parts)) {
      if (had.run.over || Math.hypot(had.door.at.x - d.at.x, had.door.at.z - d.at.z) < 12) { had.idle = 0; had.run.paused = false; return had; }
    }
    this.drop();
    Following.follow(load.group, d.in, 1.6);
    const E = entryAt(d, load), O = order(meshesAt(d, load), E), own = this.extras(d, load);
    const run = this.H.run(load.group, { first: O.first, own, later: O.later, shadows: true, indoors: true });
    if (!run) return null;
    run.due = this.due(d);
    this.stats.begun++;
    return (this.now = { door: d, load, run, idle: 0, inside: false, parts: partsOf(load, d.exit.inside), weights: O.weights ?? (O.first.length > FEW / 2 ? weights(O.first, E) : null), look: AGAIN, held: 0, extra: new Set(own) });
  }

  private drop() { this.now?.run.release(); this.now = null; }

  private far(d: Doorway) { const p = this.w.ctx.services.player.position; return Math.hypot(p.x - d.at.x, p.z - d.at.z); }
  private speed() { const v = this.w.ctx.services.player.velocity; return Math.hypot(v?.x ?? 0, v?.z ?? 0); }
  private due(d: Doorway) { return Math.max(0, this.far(d) - 1.5) / Math.max(this.speed(), 2); }

  private hold(d: Doorway, load: Load, waited: number): boolean {
    if (this.off || !this.H.usable || !load?.group) return false;
    this.intent.take(d);
    const R = this.start(d, load);
    if (!R) return false;
    R.run.due = this.due(d);
    if (!R.run.ready) {
      if (waited > 0 || (this.far(d) < CLOSE && this.speed() > 0.8 && (this.H.backlog ?? 0) < 1)) R.run.haste = 'now';
      if (waited > 0 && !R.held) { R.held = waited; this.stats.held++; }
      const left = R.run.left;
      if (waited < BRIEF || R.run.costly || left === null || left > LITTLE) return true;
      R.run.waive();
    }
    return !this.H.awake;
  }

  private left(load: Load) {
    const R = this.now;
    if (R?.load !== load) return null;
    const a = R.run.left, owed = Math.max(this.H.backlog ?? 0, this.H.left);
    return a === null ? (owed > 0 ? owed : null) : Math.max(a, owed);
  }

  private opened(c: Crossing) {
    if (c.inside) { this.enter(c); return; }
    const R = this.start(c.door, c.load);
    if (!R) return;
    if (R.run.ready) this.stats.inTime++; else { this.stats.late++; R.run.haste = 'now'; }
  }

  private crossed(c: Crossing) {
    if (c.inside) this.enter(c);
    else if (this.now?.load === c.load) { this.now.inside = false; this.now.idle = 0; }
  }

  private enter(c: { door: Doorway; load: Load }) {
    const R = this.now;
    if (R?.load === c.load && !R.inside) {
      R.inside = true; R.run.paused = false;
      if (!R.run.ready) R.run.waive();
      R.run.haste = 'later';
    }
    if (c.load.parts && this.floors?.load !== c.load) this.follow(c.door.hero, c.load);
  }

  private follow(hero: Open, load: Load) {
    this.unfollow();
    const ctx = this.w.ctx, pace = pacingOf(ctx.renderer) as (ReturnType<typeof pacingOf> & { backlog?: number }) | undefined, sends = new Set<Sender & { step(): void }>();
    const send = (root: THREE.Object3D, level: THREE.Object3D, list: THREE.Mesh[], sure: boolean, most: number): Sender | null => {
      const run = this.H.run(root, sure ? { first: list } : { first: [], later: list });
      if (!run) return null;
      run.due = sure ? 3 : Infinity;
      const s = {
        get over() { return run.over; }, get sent() { return run.sent; },
        stop() { run.release(); sends.delete(s); },
        step() { if (level.visible || run.sent >= most || run.over) s.stop(); },
      };
      sends.add(s);
      return s;
    };
    this.floors = { load, hero, sends, f: new Floors(ctx, hero.spec, load, { ahead: null, drew: (o) => !!pace?.drew(o), busy: () => (pace?.backlog ?? 0) > 0, send, now: () => performance.now() }) };
  }
  private unfollow() { if (!this.floors) return; this.floors.f.end(); for (const s of [...this.floors.sends]) s.stop(); this.floors = null; }

  private tick(dt: number) {
    const w = this.w, O = w.owner;
    this.intent.follow(dt);
    if (!this.tapped) this.tap();
    if (this.light && (this.light.hero.got !== this.light.load || O.hero)) this.unlight();
    if (this.guess && ((this.guess.t -= dt) < 0 || !this.guess.d.hero.loading)) this.guess = null;
    if (this.coming && ((this.coming.t -= dt) < 0 || !this.coming.d.hero.loading)) this.coming = null;
    if (!this.now && !this.guess && !this.coming && !this.floors && !w.now && !O.hero && !this.intent.door && !w.heading) { this.H.approach(AWAY); this.H.tick(dt); return; }
    if (!this.H.usable) return;
    const d = this.intent.door ?? w.heading ?? null, coming = !!d && !O.inside && !w.now;
    if (coming) {
      const l = d.hero.got;
      if (l && !d.hero.cols?.length && this.now?.load !== l) { const f = this.fit(d, l); if (f?.ok && f.load === l) this.start(f.door, l); }
    }
    if (O.hero?.got && (this.now?.load === O.hero.got ? !this.now.inside : !!O.hero.got.parts && this.floors?.load !== O.hero.got)) {
      if (this.now?.load === O.hero.got) this.enter(this.now); else this.follow(O.hero, O.hero.got);
    }
    const F = this.floors;
    if (F && (O.hero !== F.hero || F.hero.got !== F.load)) this.unfollow();
    else if (F) { for (const s of F.sends) s.step(); F.f.update(dt, F.hero.here?.l, !!this.now && !this.now.run.over); }

    let at: Approach = O.inside || O.hero ? { at: 'inside', due: 0, far: 0 } : AWAY;
    const toward = (k: Approach['at'], q: Doorway) => { if (at.at !== 'inside') at = { at: k, due: this.due(q), far: this.far(q), of: q.hero, still: this.speed() < 0.8 }; };
    if (w.now && !w.now.inside) toward('open', w.now.door);
    else if (coming && d.hero.loading) toward(this.C.asked ? 'wait' : 'come', d);
    const R = this.now;
    if (R) {
      if (R.door.hero.got !== R.load) this.drop();
      else if (w.now?.load === R.load || d?.hero === R.door.hero || (R.inside && O.hero === R.door.hero)) {
        R.idle = 0; R.run.paused = false;
        if (!R.inside) {
          R.run.due = this.due(R.door);
          if (R.run.haste === 'now' && !this.C.asked && !w.now && (this.far(R.door) > CLOSE * 1.5 || this.speed() < 0.8)) R.run.haste = 'soon';
          if ((R.look -= dt) <= 0) { R.look = AGAIN; this.refresh(R); }
        }
      } else if ((R.idle += dt) > LINGER) {
        R.run.paused = true; if (R.run.haste === 'now') R.run.haste = 'soon';
        if (R.idle > FORGET) this.drop();
      }
    }
    if (at.at === 'away' && this.coming) toward('come', this.coming.d);
    if (at.at === 'away' && this.guess) toward('maybe', this.guess.d);
    this.H.approach(at);
    this.H.tick(dt);
  }

  private refresh(R: Ready) {
    const more = this.extras(R.door, R.load).filter((m) => !R.extra.has(m));
    for (const m of more) R.extra.add(m);
    if (more.length) void this.H.prepare(more[0].parent ?? more[0], more, { first: true });
    R.run.more(meshesAt(R.door, R.load));
  }

  rest() {
    this.drop(); this.unfollow(); this.unlight(); this.guess = this.coming = null;
    this.H.rest();
  }

  report() {
    const R = this.now;
    return { ...this.stats, at: R?.door.spec.id ?? null, ready: !!R?.run.ready, over: !!R?.run.over, haste: R?.run.haste ?? null, sentMB: Math.round((R?.run.sent ?? 0) / 1048576), host: this.H.stats() };
  }
}
