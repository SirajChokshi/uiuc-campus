
import * as THREE from 'three/webgpu';
import { pacingOf } from '../../../core/pipelines.ts';
import type { Ctx, Quality } from '../../../core/types.ts';
import { Rehearsal } from '../../render/hillclimb/walkin-portal-rehearse.ts';
import { AFTER, BOTH, FAR, MOST, NEAR, NONE, PortalView, TWICE, canSplit, type Backing, type Gate, type Side } from '../../render/hillclimb/walkin-portal-view.ts';
import { Following } from '../blur/frontroom.ts';
import type { Load } from '../hero.ts';
import type { Steps } from '../hero-pace.ts';
import { levelOf, roomIn } from '../hero-spec.ts';
import { doorsOf } from '../int-interiors/inner-doors.ts';
import { inPoly, inRect } from '../geom.ts';
import type { Crossing, Doorway, Shell, WalkIn } from './walkin-api.ts';
import { isSteps, standsAt } from './walkin-dh-open.ts';
import { KeptWalls, Through } from './walkin-cold-sight.ts';
import { lower } from './walkin-dh-ground-slot.ts';
import { looksIn } from './walkin-backout.ts';
import { partsKept, partsOf, solidOf } from './walkin-cross-parts.ts';
import { order, weights, type Entry } from './walkin-portal-first.ts';
import type { Hole } from './walkin-portal-fit.ts';
import { exitShell } from '../../../core/hillclimb/walkin-exit-shell.ts';
import { Intent, intentOf } from './walkin-intent.ts';
import { Floors } from './walkin-mem-floors.ts';
import { DoorGlass } from './walkin-portal-glass.ts';
import type { Lining } from './walkin-portal-line.ts';
import { Handover } from './walkin-portal-peek.ts';
import { isLeaf, leafKit, leafMeshes, lightKit, peopleIn, rigOf, type ClearBox, type Swung } from './walkin-portal-peers.ts';
import { alongOf, asideOf, worldOf } from './walkin-portal-scan.ts';
import { HostShell } from './walkin-portal-shell.ts';
import { DoorWalls } from './walkin-portal-walls.ts';
import { Trail } from './walkin-portal-trail.ts';
import { Trim } from './walkin-portal-trim.ts';
import { blank, levelsWith, stampOf, streetGlass, survey, type Site } from './walkin-portal-site.ts';

type Any = any;

export const LIMITS: Record<Quality, { draws: number; tris: number; windows: number }> = {
  low: { draws: 20, tris: 120e3, windows: 0 }, medium: { draws: 30, tris: 200e3, windows: 4 },
  high: { draws: 40, tris: 300e3, windows: 8 }, ultra: { draws: 40, tris: 400e3, windows: MOST - 1 },
};
const CLOSE = 2.5, EASE = 7;
const SLICE = 3;
const FADE = 0.3;
const LINGER = 1;
const UNDRAWN = 45;
const SETTLING = 10;

interface Job { door: Doorway; load: Load; steps: Steps<Site> | null; site: Site | null; failed: boolean; begun: boolean; tries: number; done: Promise<void>; end: () => void; hurry: boolean; trim: Trim | null; parts: object[] }
interface Ready { door: Doorway; load: Load; run: Rehearsal; idle: number; inside?: boolean; parts: object[] }

const ease = (t: number) => t * t * (3 - 2 * t);
const clamp01 = (t: number) => Math.max(0, Math.min(1, t));

const keyOf = (d: Doorway) => `${d.spec.id}|${d.exit?.id}|${Math.round(d.at.x * 10)},${Math.round(d.at.z * 10)}`;

export function eyeInside(site: Pick<Site, 'axes' | 'fit' | 'levels'>, x: number, y: number, z: number, inside: boolean): boolean {
  const f = site.axes, D = site.fit.door, a = alongOf(f, x, z) - D.back, s = asideOf(f, x, z);
  const beside = Math.max(D.s0 - s, s - D.s1, 0), up = y - f.y;
  if (beside < 1.5 && Math.abs(a) < 6 && up > -1 && up < D.y1 + 2.5) return a < 0;
  for (const l of site.levels) {
    if (y < l.low - 0.5 || y > l.y + l.floor.height + 0.5 || !inRect(l.box, x, z)) continue;
    for (const r of l.rooms) if (inRect(r.box, x, z) && inPoly(r.room.polygon, x, z)) return a < 0 || beside > 1.5;
  }
  return inside && a < 0;
}

export function uncovered(s0: number, s1: number, k: number, pair: boolean, hinge: number): [number, number] {
  const w = (s1 - s0) * k;
  if (pair) { const m = (s0 + s1) / 2; return [m - w / 2, m + w / 2]; }
  return hinge > 0 ? [s1 - w, s1] : [s0, s0 + w];
}

export class Portal implements Shell {
  private w: WalkIn; private ctx: Ctx;
  readonly view: PortalView;
  private shade: { readonly weight: number } | null;
  private jobs = new Map<string, Job>();
  private prep: Ready | null = null;
  private floors: { load: Load; hero: Doorway['hero']; f: Floors } | null = null;
  private weighed: { door: Doorway; load: Load; w: Map<THREE.Object3D, number> | null; parts: object[] } | null = null;
  private weight: Map<THREE.Object3D, number> | null = null;
  private walls: DoorWalls | null; private walled: { door: Doorway; load: Load } | null = null;
  private intent: Intent;
  private frames = -1; private still = 0;
  private people = new Set<THREE.Object3D>(); private count = 0;
  private lens: { site: Site; v: Lens } | null = null;
  private c: Crossing | null = null;
  private site: Site | null = null;
  private host: HostShell | null = null;
  private peek: Handover | null = null;
  private whole = false; private graded = false;
  private inside = false; private trails = false; private trail = new Trail();
  private gates: Gate[] = [];
  private room: Backing = { x: 0, z: 0, nx: 0, nz: 1, a0: -10, a1: 0, s0: -5, s1: 5, y0: 0, y1: 3, light: new THREE.Color(), wall: new THREE.Color(), fill: true };
  private sky = new THREE.Color();
  private sides = new Map<THREE.Object3D, Side>();
  private shown = 0; private opened = 0; private ready = false;
  private bared = false;
  private lining: Lining | null = null;
  private outdoors: Trim | null = null; private glass: DoorGlass | null = null;
  private leaves: THREE.Object3D[] = [];
  private inner: ReturnType<typeof doorsOf> = [];
  private unhook: (() => void) | null = null; private see: ((on: boolean) => void) | null = null; private sight: Through | null = null; private keptWalls = new KeptWalls();
  private look = 0; private prune = 0; private idle = 0; private relight = 0; private undrawn = 0;
  private frustum = new THREE.Frustum(); private m4 = new THREE.Matrix4(); private crop = new THREE.Matrix4(); private sph = new THREE.Sphere();
  private order: { i: number; k: number; t: number }[] = [];
  private kept = new Set<THREE.Object3D>();
  private limit: (typeof LIMITS)[Quality];
  static of(w: WalkIn) { return w.ctx.renderer && w.ctx.scene && w.ctx.camera && canSplit(w.ctx.renderer) ? new Portal(w) : null; }

  constructor(w: WalkIn) {
    this.w = w; this.ctx = w.ctx;
    this.limit = LIMITS[w.ctx.config.quality] ?? LIMITS.high;
    this.intent = intentOf(w) ?? new Intent(w);
    this.walls = DoorWalls.of(w.ctx.renderer);
    const shade = (this.shade = lightKit?.shadeOf?.(w.ctx) ?? null);
    this.view = new PortalView(w.ctx.renderer, w.ctx.scene, w.ctx.camera, shade ? () => shade.dim() : undefined);
    this.view.warm = true;
    this.view.begin = () => this.frame();
    this.view.veil = (items, draw) => { if (this.glass && !this.inside && this.opened > 0) this.glass.draw(items, draw); else draw(); };
    this.view.plain = () => !this.c || !this.site || !this.splits();
    this.view.side = (o, clear) => this.sideOf(o, clear);
    this.view.trim = (l, clear) => this.trim(l, clear);
  }


  get usable() { return this.view.usable; }

  get trailing() { return !!this.site && this.trails; }

  get passage(): Lens | null {
    const s = this.site, c = this.c;
    if (!s || !c) return null;
    if (this.lens?.site !== s) {
      const f = s.axes, D = s.fit.door, at = worldOf(f, 0, (D.s0 + D.s1) / 2, 0);
      this.lens = { site: s, v: {
        exit: c.door.exit,
        opening: { at, nx: f.nx, nz: f.nz, half: (D.s1 - D.s0) / 2, top: f.y + D.y1, lo: D.back - 0.1, hi: D.front + Math.max(0.1, D.cut) },
        gone: (x, y, z) => this.inside || (alongOf(f, x, z) < D.back + 0.3 && s.levels.some((l) => y > l.low - 1 && y < l.y + l.floor.height + 1 && inRect(l.box, x, z, 0.5))),
      } };
    }
    return this.lens.v;
  }

  private job(d: Doorway, load: Load): Job {
    const had = this.jobs.get(keyOf(d));
    if (had && had.load === load && (partsKept(load, had.parts) || (this.c?.load === load && this.site === had.site && !!had.site))) return had;
    if (had) { had.end(); had.site?.lining?.dispose(); had.site?.framed?.dispose(); }
    return this.again(d, load, 0);
  }
  private again(d: Doorway, load: Load, tries: number): Job {
    const old = this.jobs.get(keyOf(d))?.site?.lining;
    if (old && old !== this.lining) old.dispose();
    const was = this.jobs.get(keyOf(d))?.site; if (was && was !== this.site) was.framed?.dispose();
    if (this.view.warm && !this.site) this.view.attach();
    let end!: () => void;
    const done = new Promise<void>((ok) => { end = ok; });
    const j: Job = { door: d, load, steps: null, site: null, failed: false, begun: false, tries, done, end, hurry: false, trim: null, parts: partsOf(load, d.exit.inside) };
    this.jobs.set(keyOf(d), j);
    if (leafKit) leafKit.prepareOpening(d, load).then((o) => this.start(j, o), () => this.start(j, null)); else this.start(j, null);
    return j;
  }
  private start(j: Job, o: Swung | null) {
    if (j.begun) return;
    j.begun = true;
    let box: ClearBox | null = null;
    try { box = o ? leafKit!.clearBoxOf(j.door, j.load) : null; } catch { box = null; }
    const peek = Handover.find(this.w.owner.peek, j.door.spec.id, j.door.exit.at.level);
    if (this.outdoors && this.c?.load === j.load && keyOf(this.c.door) === keyOf(j.door)) j.trim = this.outdoors;
    j.steps = survey(this.ctx, j.door, j.load, this.limit.windows > 0 && !peek, o, box, peek ? peek.windows : null, !!j.trim);
  }
  private stale(j: Job) {
    const s = j.site;
    if (!s) return false;
    if (s.blind || stampOf(this.ctx, j.door) !== s.of) return true;
    return !s.fit.seen && j.tries < 2;
  }

  private work(j: Job, ms: number) {
    if (!j.steps) return;
    exitShell.restore?.();
    const t0 = performance.now();
    try {
      do {
        const r = j.steps.next();
        if (r.done) { j.site = r.value; j.steps = null; j.trim ??= new Trim(j.site.outside); j.end(); return; }
      } while (performance.now() - t0 < ms);
    } catch (e) { j.steps = null; j.failed = true; j.end(); console.warn('[walkin] portal', e); }
  }

   
  private rehearse(d: Doorway, load: Load): Rehearsal | null {
    const had = this.prep;
    if (had && had.load === load && had.door.exit.inside.level === d.exit.inside.level && partsKept(load, had.parts)) {
      if (had.run.over || Math.hypot(had.door.at.x - d.at.x, had.door.at.z - d.at.z) < 12) { had.idle = 0; return had.run; }
    }
    this.unprep();
    const { renderer, scene, camera } = this.ctx;
    if (!Rehearsal.needed(renderer)) return null;
    const E = this.entry(d, load), O = order(this.meshesAt(d, load), E);
    const parts = partsOf(load, d.exit.inside);
    this.weighed = { door: d, load, w: O.weights ?? this.rank(O.first, E), parts };
    const run = new Rehearsal(renderer, scene, camera, load.group, O.first, [...this.view.meshes, ...leafMeshes(d, load)], O.later);
    this.prep = { door: d, load, run, idle: 0, parts }; this.still = 0;
    this.view.rehearsal = run; this.view.warm = false;
    this.view.attach();
    return run;
  }
  private meshesAt(d: Doorway, load: Load) {
    const l = levelOf(d.spec, d.exit.inside.level) ?? d.spec.levels[0], seen = levelsWith(d, l), off = new Set<THREE.Object3D>(), list: THREE.Mesh[] = [];
    for (const q of d.spec.levels) { const n = load.nodes.get(q.level); if (n && !seen.includes(q)) off.add(n); }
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
  private entry(d: Doorway, load: Load): Entry {
    const l = levelOf(d.spec, d.exit.inside.level) ?? d.spec.levels[0], r = roomIn(l, d.in.x, d.in.z, d.in.y);
    return {
      eye: new THREE.Vector3(d.in.x, d.in.y + 1.6, d.in.z), look: new THREE.Vector3(-d.nx, 0, -d.nz), walls: load.v && load.i ? solidOf(load) : null,
      floor: Math.min(l.low ?? l.y, d.in.y), top: Math.max(l.y + l.h, r ? r.y + r.h : -Infinity, d.in.y + 3),
      wide: Handover.find(this.w.owner.peek, d.spec.id, d.exit.at.level)?.takes ? 6 : 0,
    };
  }
  private rank(list: readonly THREE.Mesh[], E: Entry) { return list.length > this.limit.draws / 2 ? weights(list, E) : null; }
  private weigh(d: Doorway, load: Load) {
    const had = this.weighed;
    if (had && had.load === load && Math.hypot(had.door.at.x - d.at.x, had.door.at.z - d.at.z) < 6 && Math.abs(had.door.at.y - d.at.y) < 2 && partsKept(load, had.parts)) return had.w;
    const list = this.meshesAt(d, load);
    return (this.weighed = { door: d, load, w: this.rank(list, this.entry(d, load)), parts: partsOf(load, d.exit.inside) }).w;
  }
  private gatherWalls(d: Doorway, load: Load, staged: boolean) {
    if (!this.walls) return;
    this.walled = { door: d, load };
    if (staged) { this.walls.gather(load); return; }
    const seen = new Set(levelsWith(d, levelOf(d.spec, d.exit.inside.level) ?? d.spec.levels[0]).map((q) => q.level));
    this.walls.gather(load, (n) => seen.has(n) || !d.spec.levels.some((q) => q.level === n));
  }
  private handOn(load: Load) {
    const run = this.prep?.load === load ? this.prep.run : null;
    if (run && load.parts && this.floors?.load !== load) { this.floors?.f.end(); this.floors = { load, hero: this.prep!.door.hero, f: new Floors(this.ctx, this.prep!.door.spec, load) }; }
    if (!run || run.over) return null;
    run.entered(SETTLING); this.prep!.inside = true;
    return (o: object) => run.waits(o);
  }
  private unfloor() { this.floors?.f.end(); this.floors = null; }
  private unprep() {
    if (!this.prep) return;
    this.prep.run.release(); this.prep = null; this.view.rehearsal = null;
  }

  gate(d: Doorway, load: Load) {
    if (this.intent.wants(d.hero) || (this.w as Any).asked?.door?.hero === d.hero) this.expect(d, load);
  }
  private expect(d: Doorway, load: Load) {
    if (!this.view.usable || !load?.group || this.w.owner.inside || d.hero.cols?.length) return;
    this.intent.take(d);
    this.job(d, load);
    this.rehearse(d, load);
  }
  private due(d: Doorway) {
    const P = this.ctx.services.player, p = P.position, v = Math.hypot(P.velocity?.x ?? 0, P.velocity?.z ?? 0);
    return Math.max(0, Math.hypot(p.x - d.at.x, p.z - d.at.z) - 1.5) / Math.max(v, 2);
  }
  holds(d: Doorway, load: Load, waited: number): boolean {
    if (!this.view.usable || !load?.group) return false;
    this.intent.take(d);
    const j = this.job(d, load);
    if (!j.site && !j.failed) { j.hurry = true; if (this.still > UNDRAWN) this.work(j, Infinity); }
    const run = this.rehearse(d, load);
    if (run && !run.ready) {
      run.paused = false; run.due = this.due(d);
      if (!this.view.attached) this.view.attach();
      if (waited > 0 || this.near(d)) run.hurry = true;
      if (this.still > UNDRAWN) run.stop();
    }
    return (!j.site && !j.failed && j.tries === 0) || (!!run && !run.ready);
  }
  left(_d: Doorway, load: Load) { return this.prep?.load === load ? this.prep.run.left : null; }
  private near(d: Doorway) { const p = this.ctx.services.player.position; return Math.hypot(p.x - d.at.x, p.z - d.at.z) < 5; }

  private tend(dt: number) {
    const pace = pacingOf(this.ctx.renderer), f = pace?.frames ?? 0;
    if (f !== this.frames) { this.frames = f; this.still = 0; } else if (dt > 0) this.still++;
    this.intent.follow(dt);
    if (!this.c) {
      const d = this.intent.door, C = this.w as Any;
      if (d?.hero.got && !d.hero.cols?.length && (this.prep?.load !== d.hero.got || this.look <= dt)) {
        let f = C.rowFits?.get(d);
        if (!f && C.rowFits) for (const q of C.rowFits.values()) if (q.ok && q.load === d.hero.got && q.door.exit === d.exit) { f = q; break; }
        if (!f && C.fitted) f = C.fitted(d);
        if (f?.ok && f.load === d.hero.got) this.expect(f.door, f.load);
      }
    }
    if (this.weighed && this.weighed.door.hero.got !== this.weighed.load) this.weighed = null;
    const F = this.floors;
    if (F && (this.w.owner.hero !== F.hero || F.hero.got !== F.load)) this.unfloor();
    else if (F) F.f.update(dt, F.hero.here?.l, !!this.prep && !this.prep.run.over);
    const P = this.prep;
    if (!P) return;
    if (P.door.hero.got !== P.load) { this.unprep(); return; }
    if (this.still > UNDRAWN && !P.run.over) P.run.stop();
    if (!P.inside && !this.c && this.w.owner.hero === P.door.hero && !P.run.over) P.run.stop();
    if (this.c?.load === P.load || this.intent.wants(P.door.hero) || (P.inside && this.w.owner.hero === P.door.hero && !P.run.over)) {
      P.idle = 0; P.run.paused = false;
      if (!P.inside) P.run.due = this.due(P.door);
      if (P.run.ready && !this.c && this.walled?.load !== P.load && !P.door.hero.cols?.length) this.gatherWalls(P.door, P.load, false);
      return;
    }
    if ((P.idle += dt) > LINGER && !P.run.over) { P.run.paused = true; P.run.hurry = false; }
    if (P.idle > 15) this.unprep();
  }

  rest() {
    if (this.c) this.close(this.c);
    this.unprep(); this.unfloor(); this.weighed = null; this.intent.clear();
    this.walls?.drop(); this.walled = null;
    for (const j of this.jobs.values()) { j.begun = true; j.end(); j.site?.lining?.dispose(); j.site?.framed?.dispose(); }
    this.jobs.clear();
    this.view.free();
    this.idle = this.look = this.still = 0;
  }

  private forget() { for (const [k, j] of this.jobs) if (j.door.hero.got !== j.load || (j.parts.length && (!j.site || j.site !== this.site) && !partsKept(j.load, j.parts))) { j.end(); j.site?.lining?.dispose(); j.site?.framed?.dispose(); this.jobs.delete(k); } }

  tick(dt: number) {
    const c = this.c;
    if (!this.view.usable) { this.unprep(); this.unfloor(); for (const j of this.jobs.values()) j.end(); if (this.view.attached && !this.site) this.view.detach(); return; }
    this.tend(dt);
    this.walls?.carry(!!this.w.owner.hero);
    if (this.walls?.gathering) {
      if (this.walled && this.walled.door.hero.got === this.walled.load) { if (c || this.intent.wants(this.walled.door.hero)) this.walls.step(); } else { this.walls.drop(); this.walled = null; }
    }
    if (c && (this.prune -= dt) <= 0) { this.prune = 1; this.forget(); }
    if (c && !this.site) {
      const j = this.job(c.door, c.load);
      this.work(j, SLICE * 2);
      if (j.site) this.begin(c, j.site);
      return;
    }
    if (c) { this.refresh(c, dt); return; }
    const busy = !!this.prep && !this.prep.run.over && !this.prep.run.paused;
    if (busy) this.view.attach();
    else if (this.view.attached && !this.view.warm) this.view.detach();
    if (busy) this.idle = 0;
    if ((this.idle += dt) > 20 && this.view.bytes > 64) this.view.free();
    for (const j of this.jobs.values()) if (j.steps && this.intent.wants(j.door.hero)) { this.work(j, j.hurry ? SLICE * 2 : SLICE); break; }
    if ((this.look -= dt) > 0) return;
    this.look = 0.3;
    this.forget();
    const d = this.intent.door;
    if (d) for (const j of this.jobs.values()) if (j.door.exit === d.exit && j.load === d.hero.got && j.tries <= 6 && this.stale(j)) { this.again(j.door, j.load, j.tries + 1); break; }
  }

  private refresh(c: Crossing, dt: number) {
    if (this.inside || this.host?.hidden) return;
    let j = this.jobs.get(keyOf(c.door));
    if (!j) return;
    if (j.site && j.site === this.site) {
      if ((this.look -= dt) > 0) return;
      this.look = 0.5;
      if (!this.stale(j) || j.tries > 6) return;
      j = this.again(c.door, c.load, j.tries + 1);
    }
    this.work(j, SLICE);
    if (j.site && j.site !== this.site) {
      const bared = this.bared;
      this.bare(false);
      this.site?.framed?.dispose();
      this.site = j.site;
      this.bare(bared);
      this.dress(j);
    }
  }

  prepare(d: Doorway, load: Load) {
    return Promise.resolve(this.view.usable && !!load?.group);
  }

  open(c: Crossing) {
    this.c = c; this.idle = 0;
    const s = this.job(c.door, c.load).site;
    if (s) this.begin(c, s);
  }

  private begin(c: Crossing, s: Site) {
    this.site = s; this.host = new HostShell(this.ctx, c.door, c.inside);
    this.dress(this.job(c.door, c.load));
    const peek = Handover.find(this.w.owner.peek, c.door.spec.id, s.level.level);
    this.peek = peek?.takes ? peek : null; this.whole = false; this.graded = !!this.peek?.open; this.inner = doorsOf(c.door.spec);
    this.shown = this.opened = 0; this.kept.clear(); this.count = 0;
    this.inside = c.inside; this.trails = false; this.trail.reset();
    const run = c.inside ? null : this.rehearse(c.door, c.load);
    this.weight = this.weigh(c.door, c.load);
    this.ready = !run || run.ready;
    if (run && !run.ready) run.hurry = true;
    if (c.inside) { this.shown = 1; this.opened = 1; }
    else { this.stage(c, s); if (c.load.group.parent) this.gatherWalls(c.door, c.load, true); }
    this.hook();
    this.view.attach();
  }

  private dress(j: Job) {
    if (this.lining && this.lining !== j.site!.lining) this.lining.dispose();
    this.lining = j.site!.lining ?? null;
    if (this.outdoors !== j.trim) { this.outdoors?.set(false); this.outdoors = j.trim; }
    this.glass?.dispose();
    this.glass = new DoorGlass(j.site!.axes, j.site!.fit.door, streetGlass);
  }

  private stage(c: Crossing, s: Site) {
    const g = this.w.showOnly(c.door.hero, true);
    if (!g) return;
    if (lightKit?.prepare(this.w, c.door.hero, c.door.exit.inside.level, c.door)) { g.updateMatrixWorld(true); return; }
    for (const q of c.door.spec.levels) { const n = c.load.nodes.get(q.level); if (n) n.visible = s.levels.includes(q); }
    g.updateMatrixWorld(true);
    this.light(c, s);
    Following.follow(g, c.door.in, 1.6);
  }

  private light(c: Crossing, s: Site) {
    if (lightKit) return;
    const L = c.load.light, room = (this.ctx.services.env as Any)?.room;
    c.load.panes?.update?.();
    if (!L) return;
    if (!room?.sunLeak) { L.update(s.level, c.door.in); return; }
    const leak = room.sunLeak.value, a = (room.ambient.value as THREE.Vector3).clone(), d = (room.day.value as THREE.Vector3).clone();
    L.update(s.level, c.door.in);
    room.sunLeak.value = leak; room.ambient.value.copy(a); room.day.value.copy(d);
  }

  private eyeIn(c: Crossing) { const e = this.ctx.camera.position; return eyeInside(this.site!, e.x, e.y, e.z, c.inside); }
  private sideAt(c: Crossing, x: number, y: number, z: number) {
    const s = this.site!, e = eyeInside(s, x, y, z, c.inside);
    if (!c.inside && this.trail.on && (this.trails || this.opened > 0)) {
      const f = s.axes, m = this.ctx.camera.matrixWorld.elements, l = Math.hypot(m[8], m[10]) || 1;
      if (this.trail.inside(s.fit.door, alongOf(f, x, z), asideOf(f, x, z), y - f.y, -(m[8] * f.nx + m[10] * f.nz) / l, e, this.trails, !s.shut)) return (this.trails = true);
    }
    if (e === c.inside) { this.trails = false; return e; }
    if (!this.trails && this.opened > 0) {
      const f = s.axes, D = s.fit.door, q = asideOf(f, x, z), a = alongOf(f, x, z) - D.back;
      const turn = ((this.w as Any).fit?.turn ?? 0) + alongOf(f, c.door.at.x, c.door.at.z) - D.back;
      const apart = c.inside ? turn > 0.2 : turn < -0.2;
      if (apart && Math.abs(a) < Math.abs(turn) + 1 && q > D.s0 - 0.2 && q < D.s1 + 0.2) this.trails = true;
      else if (c.inside) this.trails = looksIn(s, x, y, z, this.ctx.services.player.position);
    }
    return this.trails ? e : c.inside;
  }

  crossing(c: Crossing) { if (this.c === c) { if (!c.inside && this.site) this.keptWalls.keep(true); this.host?.before(); this.outdoors?.set(false); } }

  hides(c: Crossing) { return !this.site || this.c !== c || this.eyeIn({ ...c, inside: true }); }

  crossed(c: Crossing) {
    const s = this.site;
    if (!s || !this.host) return;
    this.shown = this.opened = 1; this.ready = true;
    const led = this.trails && !this.inside;
    this.inside = this.eyeIn(c); this.trails = this.inside !== c.inside;
    this.trail.crossed(c.inside, led);
    if (!c.inside && !this.inside) { const e = this.ctx.camera.position; this.inside = this.sideAt(c, e.x, e.y, e.z); }
    if (c.inside) { this.host.entered(this.inside); this.walls?.entered(c.load, this.handOn(c.load)); this.walls?.outside(!this.inside); }
    else { this.walls?.end(); this.host.left(this.inside); this.stage(c, s); }
  }

  update(c: Crossing, dt: number) {
    const s = this.site;
    if (!s || !this.host) return;
    if (!this.view.usable) { this.close(c); if (!c.inside) this.w.showOnly(c.door.hero, false); return; }
    if ((this.undrawn += dt) > 0.5) { const e = this.ctx.camera.position; this.inside = this.sideAt(c, e.x, e.y, e.z); this.host.set(c.inside, this.inside); }
    this.see?.(!this.inside); this.keptWalls.keep(c.inside && !this.inside);
    if (this.inside) this.outdoors?.set(false);
    if (c.inside && this.walls) { this.walls.outside(!this.inside); this.walls.follow(this.ctx.camera, pacingOf(this.ctx.renderer)); }
    this.host.follow();
    if (!c.inside) {
      if (!c.load.group.parent) this.stage(c, s);
      if ((this.relight -= dt) <= 0) { this.relight = 0.5; this.light(c, s); }
      for (const q of this.inner) q.update(dt, this.ctx.services.player.position);
      Following.follow(c.load.group, this.ctx.camera.position);
    }
    if (!this.ready && (this.prep?.run.ready ?? true)) this.ready = true;
    if ((this.count -= dt) <= 0) { this.count = 0.25; this.people = new Set(peopleIn(this.w, c.door.hero)); }
    const want = c.open > 0 || c.inside || this.trails ? 1 : 0;
    if (this.ready) this.shown = clamp01(this.shown + (want ? dt : -dt) / FADE);
    if (s.swung) this.opened = this.swung(c, s) ? 1 : 0;
    else {
      const near = Math.abs(c.depth) < 1.2 || this.trails;
      this.opened = near ? 1 : clamp01(this.opened + (want && this.ready ? dt / 0.3 : -dt / 0.35));
    }
    if (this.peek?.open) this.graded = true;
    this.bare(this.opened > 0);
  }

  private swung(c: Crossing, s: Site) {
    const rig = rigOf(c.door, c.load);
    if (rig) return rig.open ?? rig.hung;
    this.findLeaves(s);
    return this.leaves.length > 0;
  }

  private findLeaves(s: Site) {
    this.leaves.length = 0;
    const seen = new Set<THREE.Object3D>();
    for (const m of s.swung!.meshes) {
      const p = m.parent;
      if (!p || seen.has(p)) continue;
      seen.add(p);
      for (const o of p.children) if (isLeaf(o)) this.leaves.push(o);
    }
  }

  private bare(on: boolean) {
    const s = this.site;
    if (!s || on === this.bared) return;
    this.bared = on;
    if (s.leaves) s.leaves.visible = !on;
    blank(s.blanks, on);
  }
  close(c: Crossing) {
    const s = this.site;
    if (s) {
      this.bare(false);
      this.host?.end(c.inside && this.w.owner.hero === c.door.hero);
    }
    this.site?.framed?.set(false);
    this.outdoors?.set(false); this.lining?.set(false); this.glass?.dispose(); this.outdoors = this.glass = this.lining = null;
    this.unhook?.(); this.unhook = null;
    this.walls?.end();
    this.view.detach();
    this.c = this.site = this.host = this.peek = this.lens = null; this.trails = false; this.people.clear();
    this.sides.clear(); this.kept.clear(); this.leaves.length = 0; this.gates.length = 0; this.inner = [];
    this.bared = false; this.weight = null;
  }

   
  private splits() { return !!this.site && (!this.inside || (this.site.shut && this.opened > 0)); }

  private hook() {
    const r: Any = this.ctx.renderer, pipe = r.drawingPipeline, { scene, camera } = this.ctx;
    if (!pipe || typeof pipe.project !== 'function') return;
    const project = pipe.project;
    let on = true;
    const hook = (o: Any, cam: Any, order: number, list: Any, clip: Any) => (on && o === scene ? this.project(project, pipe, o, cam, order, list, clip, cam === camera) : project.call(pipe, o, cam, order, list, clip));
    pipe.project = hook;
    const O = pipe.occlusion;
    const sight = (this.sight = typeof O?.hidesAt === 'function' ? new Through(O, this.bounds(this.site!), (o) => this.through(o)) : null);
    const see = (want: boolean) => sight?.set(want);
    this.see = see; see(!this.inside);
    this.unhook = () => {
      on = false;
      if (pipe.project === hook) pipe.project = project;
      see(false); this.see = this.sight = null; this.keptWalls.keep(false);
    };
  }

  private bounds(s: Site) {
    const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (const l of s.levels) {
      b[0] = Math.min(b[0], l.box.x0 - 1); b[2] = Math.min(b[2], l.box.z0 - 1); b[3] = Math.max(b[3], l.box.x1 + 1); b[5] = Math.max(b[5], l.box.z1 + 1);
      b[1] = Math.min(b[1], l.low - 1); b[4] = Math.max(b[4], l.y + l.floor.height + 1);
    }
    return b;
  }

  private project(project: Any, pipe: Any, o: Any, cam: Any, order: number, list: Any, clip: Any, main: boolean) {
    const c = this.c, s = this.site;
    if (!c || !s || !this.host) return project.call(pipe, o, cam, order, list, clip);
    const g = c.load.group;
    if (clip?.shadowPass) {
      if (this.host.hidden || !g.visible || !g.parent) return project.call(pipe, o, cam, order, list, clip);
      g.visible = false;
      try { return project.call(pipe, o, cam, order, list, clip); } finally { g.visible = true; }
    }
    if (!main) return project.call(pipe, o, cam, order, list, clip);
    const e = cam.matrixWorld.elements;
    this.inside = this.sideAt(c, e[12], e[13], e[14]); this.undrawn = 0;
    if (this.inside !== this.host.hidden) { this.host.set(c.inside, this.inside); exitShell.follow?.(); }
    lower.eye?.(c, this.inside);
    if (c.inside) this.walls?.outside(!this.inside);
    this.see?.(!this.inside); this.keptWalls.keep(c.inside && !this.inside);
    if (this.inside) this.outdoors?.set(false);
    if (this.lining) this.lining.set(!this.inside && this.ready && (s.swung ? this.swung(c, s) : this.opened > 0));
    if (s.framed) s.framed.set(!this.inside && this.ready && (s.swung ? this.swung(c, s) : this.opened > 0), () => leafMeshes(c.door, c.load).filter((m) => !isLeaf(m)));
    if (!this.splits() || !g.parent || !g.visible) return project.call(pipe, o, cam, order, list, clip);
    const walls = pipe.occlusion?.enclosed, was = walls?.enabled;
    if (walls) walls.enabled = false;
    try { return this.sight && !this.inside ? this.sight.gather(() => project.call(pipe, o, cam, order, list, clip)) : project.call(pipe, o, cam, order, list, clip); } finally { if (walls) walls.enabled = was; }
  }

  private through(o: THREE.Object3D) {
    const c = this.c, s = this.site;
    if (!c || !s) return true;
    if (isLeaf(o) || isSteps(o)) return true;
    let root = o;
    while (root.parent && root.parent !== this.ctx.scene) root = root.parent;
    if (root === c.load.group) return true;
    return root.name === 'character' || this.rootSide(root, c, s) !== NEAR;
  }

  private gateOf(h: Hole, show: number, flip = false, f = this.site!.axes): Gate {
    const p = worldOf(f, h.front, (h.s0 + h.s1) / 2, (h.y0 + h.y1) / 2), k = flip ? -1 : 1;
    return { x: p.x, y: p.y, z: p.z, nx: f.nx * k, nz: f.nz * k, hw: (h.s1 - h.s0) / 2, hh: (h.y1 - h.y0) / 2, deep: Math.max(0, h.front - h.back), cut: h.cut, show, glass: h.glass, mask: h.mask };
  }

  private frame() {
    const c = this.c, s = this.site;
    this.sides.clear();
    if (!c || !s) return false;
    if (!this.inside && this.ready) exitShell.restore?.();
    this.outdoors?.set(!this.inside && this.ready);
    this.whole = false;
    if (!this.splits() || !this.ready) return false;
    const F = s.fit, G = this.gates, env = this.ctx.services.env, U = env?.uniforms;
    G.length = 0;
    if (this.inside) {
      G.push(this.gateOf({ ...F.way, y0: F.way.y0 - 0.02, front: F.inner, back: F.inner, cut: 0.45, glass: 0, door: true }, 1, true));
    } else {
      const show = this.shown;
      if (s.swung) this.opened = this.swung(c, s) ? 1 : 0;
      if (this.opened > 0) {
        const D = F.door;
        const [s0, s1] = s.swung || this.opened >= 1 ? [D.s0, D.s1] : uncovered(D.s0, D.s1, ease(this.opened), s.pair, s.hinge);
        const g = this.gateOf({ ...D, s0, s1 }, s.swung || this.opened >= 1 ? 1 : show);
        g.dressed = !!this.lining?.shown || !!s.framed?.shown;
        G.push(g);
      } else if (s.swung && this.limit.windows > 0 && F.door.front - F.door.back < 0.01) {
        G.push(this.gateOf({ ...F.way, front: F.inner, back: F.inner, cut: -Math.max(0.12, s.swung.reach + 0.05), glass: 0, door: false }, show));
      }
      if (this.peek) {
        const L = this.peek.gates(c.door.at);
        this.whole = G.length + L.length <= MOST && show >= 1;
        const e = this.ctx.camera.matrixWorld.elements, away = Math.hypot(e[12] - s.axes.x, e[14] - s.axes.z);
        const dim = this.graded && !this.shade ? this.peek.dim(env?.night ?? 0) * clamp01((away - 1.5) / 4) : 0;
        for (const g of L) { if (G.length >= MOST) break; g.show = show; g.dim = dim; G.push(g); }
      } else {
        const most = Math.min(MOST, G.length + this.limit.windows);
        for (const h of F.windows) if (G.length < most) G.push(this.gateOf(h, show));
        for (const o of s.others) if (G.length < most) G.push(this.gateOf(o.hole, show, false, o.axes));
      }
    }
    const R = this.room, day = env?.daylight?.level ?? 1;
    Object.assign(R, s.room); R.x = s.axes.x; R.z = s.axes.z; R.nx = s.axes.nx; R.nz = s.axes.nz; R.fill = !this.inside;
    const k = 0.12 + 0.2 * day;
    R.light.setRGB(k, k * 0.93, k * 0.85);
    const amb = U?.ambientColor.value as THREE.Vector3 | undefined;
    const a = amb ? Math.min(2, 0.3 * amb.x + 0.6 * amb.y + 0.1 * amb.z) : 0.4;
    const lit = Math.max(0.08, a * 0.9 + k * 0.5);
    R.wall.copy(s.color).lerp(GREY, 0.5).multiplyScalar(lit);
    if (amb) this.sky.setRGB(amb.x * 1.3, amb.y * 1.3, amb.z * 1.4); else this.sky.setRGB(0.5, 0.6, 0.7);
    this.view.shading = !this.inside && (this.shade?.weight ?? 0) > 0;
    return this.view.set(G, R, this.sky);
  }

  private sideOf(o: THREE.Object3D, clear: boolean): Side {
    const c = this.c, s = this.site;
    if (!c || !s) return NEAR;
    if (isLeaf(o)) return BOTH;
    if (isSteps(o)) return this.inside ? BOTH : standsAt(o, s.axes, s.fit.door.back) === 'in' ? FAR : TWICE;
    if (this.outdoors?.hides(o)) return NONE;
    if (this.whole && this.peek && !this.inside) for (let n: THREE.Object3D | null = o, copy = this.peek.copy; copy && n; n = n.parent) if (n === copy) return NONE;
    let root = o;
    while (root.parent && root.parent !== this.ctx.scene) root = root.parent;
    let k = this.sides.get(root);
    if (k === undefined) this.sides.set(root, (k = this.rootSide(root, c, s)));
    if (k === AFTER && clear) return NEAR;
    return k;
  }

  private rootSide(root: THREE.Object3D, c: Crossing, s: Site): Side {
    const mine = root === c.load.group;
    if (root === (this.ctx.services.player as Any).character?.object || root.userData.walkinShared || root.name.startsWith('walkin')) return BOTH;
    if (!this.splits()) return NEAR;
    if (this.inside) return mine ? NEAR : AFTER;
    if (mine) return FAR;
    const n = root.name;
    if (this.people.has(root)) return FAR;
    if (n === 'character') {
      const e = root.matrixWorld.elements, x = e[12], y = e[13], z = e[14];
      const D = s.fit.door, a = alongOf(s.axes, x, z), q = asideOf(s.axes, x, z);
      if (a > D.back - 0.8 && a < D.front + 0.8 && q > D.s0 - 0.3 && q < D.s1 + 0.3 && Math.abs(y - s.axes.y) < 1.5) return BOTH;
      for (const l of s.levels) if (y > l.low - 1 && y < l.y + l.h && inRect(l.box, x, z)) for (const r of l.rooms) if (inRect(r.box, x, z) && inPoly(r.room.polygon, x, z)) return FAR;
      return NEAR;
    }
    if (n === 'crowd') return c.inside || c.door.hero.crowd?.size ? TWICE : NEAR;
    return NEAR;
  }

  private trim(list: { object: THREE.Object3D; geometry: THREE.BufferGeometry }[], clear: boolean) {
    const c = this.c, s = this.site;
    if (!c || !s || !list.length) return;
    const cam = this.ctx.camera, R = this.view.cover, e = cam.matrixWorld.elements;
    const sx = 2 / Math.max(1e-3, R.z - R.x), sy = 2 / Math.max(1e-3, R.w - R.y);
    this.crop.set(sx, 0, 0, -((R.x + R.z) / 2) * sx, 0, sy, 0, -((R.y + R.w) / 2) * sy, 0, 0, 1, 0, 0, 0, 0, 1);
    this.m4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).premultiply(this.crop);
    this.frustum.setFromProjectionMatrix(this.m4, cam.coordinateSystem, (cam as Any).reversedDepth);
    const O = this.order; O.length = 0;
    const run = this.prep?.load === c.load && !this.prep.run.over ? this.prep.run : null;
    const W = this.inside ? null : this.weight;
    let tris = 0;
    for (let i = 0; i < list.length; i++) {
      const { object: o, geometry: g } = list[i] as { object: Any; geometry: Any };
      if (run?.waits(o)) continue;
      let b: THREE.Sphere | null = o.boundingSphere !== undefined ? o.boundingSphere : g.boundingSphere;
      if (!b) { if (o.boundingSphere === null) o.computeBoundingSphere(); else g.computeBoundingSphere(); b = o.boundingSphere ?? g.boundingSphere; }
      const t = ((g.index ? g.index.count : g.attributes.position?.count ?? 0) / 3) * (o.isInstancedMesh ? o.count : 1);
      if (!o.frustumCulled || !b || g.isInstancedBufferGeometry || b.radius > 2000 || o.userData.walkinRest || this.person(o)) { O.push({ i, k: Infinity, t: 0 }); continue; }
      this.sph.copy(b).applyMatrix4(o.matrixWorld);
      if (!this.frustum.intersectsSphere(this.sph)) continue;
      const d = Math.max(0.5, Math.hypot(this.sph.center.x - e[12], this.sph.center.y - e[13], this.sph.center.z - e[14]) - this.sph.radius * 0.5);
      const w = W?.get(o);
      O.push({ i, k: (w === undefined ? (W ? 0.01 : 1) * (this.sph.radius / d) : Math.sqrt(w) + 1e-3 * (this.sph.radius / d)) * (this.kept.has(o) ? 1.3 : 1), t });
      tris += t;
    }
    const away = Math.abs(alongOf(s.axes, e[12], e[14]) - s.fit.door.back);
    const give = this.inside ? 1 : clamp01((away - CLOSE) / (EASE - CLOSE));
    const share = clear ? 0.2 : 0.8, most = give <= 0 ? Infinity : ((this.limit.draws - 3) * share) / give, cap = give <= 0 ? Infinity : this.limit.tris / give;
    let n = 0;
    if (O.length > most || tris > cap) {
      O.sort((a, b) => b.k - a.k);
      let used = 0, m = 0;
      for (const q of O) {
        if (q.k !== Infinity && (m >= most || (used + q.t > cap && m > 6))) continue;
        used += q.t; O[m++] = q;
      }
      O.length = m;
      O.sort((a, b) => a.i - b.i);
    }
    if (!clear) this.kept.clear();
    for (const q of O) { const it = list[q.i]; list[n++] = it; this.kept.add(it.object); }
    list.length = n;
  }

  private person(o: THREE.Object3D) {
    let root = o;
    while (root.parent && root.parent !== this.ctx.scene) root = root.parent;
    return root.name === 'character';
  }
}

const GREY = new THREE.Color(0.5, 0.48, 0.45);

export interface Lens { exit: unknown; opening: { at: { x: number; y: number; z: number }; nx: number; nz: number; half: number; top: number; lo: number; hi: number }; gone(x: number, y: number, z: number): boolean }
