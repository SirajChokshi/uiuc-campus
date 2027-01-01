
import * as THREE from 'three/webgpu';
import { doorway } from '../../../core/hillclimb/walkin-view-hooks.ts';
import type { Ctx, Quality } from '../../../core/types.ts';
import { Following } from '../blur/frontroom.ts';
import { inPoly, inRect } from '../geom.ts';
import type { Load } from '../hero.ts';
import type { Steps } from '../hero-pace.ts';
import { levelOf, roomIn } from '../hero-spec.ts';
import type { Crossing, Doorway, Part, Shell, WalkIn } from './walkin-api.ts';
import { Trail } from './walkin-exit-cut-trail.ts';
import { partsKept, partsOf, solidOf } from './walkin-cross-parts.ts';
import { Intent, intentOf } from './walkin-intent.ts';
import { weights } from './walkin-portal-first.ts';
import type { Hole } from './walkin-portal-fit.ts';
import { isLeaf, leafKit, lightKit, peopleIn, rigOf, type ClearBox, type Swung } from './walkin-portal-peers.ts';
import { alongOf, asideOf, worldOf, type Axes } from './walkin-portal-scan.ts';
import { Trim } from './walkin-portal-trim.ts';
import { doorsOf } from '../int-interiors/inner-doors.ts';
import { drawing, type Any, type Backing, type Carve, type Door, type DoorShell, type DoorView, type Hold, type Item, type Opening, type RGB, type Side, type Slab, type ViewSpec } from './walkin-view-door.ts';
import { looksIn } from './walkin-view-side.ts';
import { blank, levelsWith, shellsOf, survey, type BakedDoor, type Site } from './walkin-view-site.ts';

const MOST = 12;
export const LIMITS: Record<Quality, { draws: number; tris: number; windows: number }> = {
  low: { draws: 20, tris: 120e3, windows: 0 }, medium: { draws: 30, tris: 200e3, windows: 4 },
  high: { draws: 40, tris: 300e3, windows: 8 }, ultra: { draws: 40, tris: 400e3, windows: MOST - 1 },
};
const CLOSE = 2.5, EASE = 7;
const SLICE = 3;
const FADE = 0.3;
const EASE_IN = 0.4, EASE_ACROSS = 1.5;
const LINGER = 4, KEEP = 6;
const PATIENCE = 4;

const ease = (t: number) => t * t * (3 - 2 * t);
const clamp01 = (t: number) => Math.max(0, Math.min(1, t));
const toward = (v: number, to: number, by: number) => (v < to ? Math.min(to, v + by) : Math.max(to, v - by));

interface Peeked { level: number; large?: boolean; windows: unknown[] }

export interface Peers {
  doors?: {
    doors(): { door(d: Doorway): BakedDoor | undefined | null; keys(id: string): readonly string[]; building(id: string): { shells?: string[]; peek?: Peeked[] } | undefined } | null;
    gatesOf(d: BakedDoor, windows?: number, o?: { day?: number; ambient?: number; peek?: Peeked; shaped?: boolean }): Opening[];
    insideGateOf(d: BakedDoor): Opening | null;
    backingOf(d: BakedDoor, day?: number, ambient?: number): Backing | null;
    tonesOf(d: BakedDoor, day?: number, ambient?: number): { light: RGB; wall: RGB };
  } | null;
  sides?: { apart: boolean; owns?(r: THREE.Object3D): boolean; side?(o: THREE.Object3D, r: THREE.Object3D, clear: boolean): Side | undefined } | null;
  ahead?: { host?: { usable?: boolean } | null; waits?(o: THREE.Object3D): boolean; ready?(l: Load): boolean; weights?(l: Load): Map<THREE.Object3D, number> | null; extra?: ((d: Doorway, l: Load) => THREE.Mesh[]) | null } | null;
  outer?: { slabs?: Slab[]; swung?: ((d: Doorway) => boolean) | boolean } | null;
  light?: (() => { easing?: boolean } | null | undefined) | null;
  peeks?: (() => boolean) | null;
  lit?: (() => boolean) | null;
  fine?: (() => { usable: boolean; panes?: boolean; ready?(): Promise<boolean> } | null) | null;
}

interface Job { door: Doorway; load: Load; steps: Steps<Site> | null; site: Site | null; failed: boolean; done: Promise<void>; end: () => void; hurry: boolean; trim: Trim | null; parts: object[]; carve: Carve; gone: boolean; carved: boolean; weight?: Map<THREE.Object3D, number> | null }

export interface Lens { exit: unknown; opening: { at: { x: number; y: number; z: number }; nx: number; nz: number; half: number; top: number; lo: number; hi: number }; gone(x: number, y: number, z: number): boolean }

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

function inRooms(site: Pick<Site, 'levels'>, x: number, y: number, z: number) {
  for (const l of site.levels) if (y > l.low - 1 && y < l.y + l.h && inRect(l.box, x, z)) for (const r of l.rooms) if (inRect(r.box, x, z) && inPoly(r.room.polygon, x, z)) return true;
  return false;
}

export function uncovered(s0: number, s1: number, k: number, pair: boolean, hinge: number): [number, number] {
  const w = (s1 - s0) * k;
  if (pair) { const m = (s0 + s1) / 2; return [m - w / 2, m + w / 2]; }
  return hinge > 0 ? [s1 - w, s1] : [s0, s0 + w];
}

export function openingAt(h: Hole, f: Axes, show = 1, o: Opening = {} as Opening): Opening {
  const s = (h.s0 + h.s1) / 2;
  o.x = f.x + f.nx * h.front - f.nz * s; o.y = f.y + (h.y0 + h.y1) / 2; o.z = f.z + f.nz * h.front + f.nx * s;
  o.nx = f.nx; o.nz = f.nz; o.hw = (h.s1 - h.s0) / 2; o.hh = (h.y1 - h.y0) / 2;
  o.deep = Math.max(0, h.front - h.back); o.cut = h.cut; o.show = show; o.glass = h.glass || 0;
  o.mask = h.mask; o.lining = undefined; o.dressed = false;
  return o;
}

export function carveOf(d: Doorway, more: readonly string[] = []): Carve {
  const l = levelOf(d.spec, d.exit.inside.level) ?? d.spec.levels[0], ids = [...new Set([...shellsOf(d), ...more])].filter((id) => id !== d.spec.b.id);
  return { building: d.spec.b.id, rooms: d.spec.levels.flatMap((q) => q.rooms.map((r) => ({ polygon: r.room.polygon, y: r.y, height: r.h }))), floorY: l?.y ?? d.in.y, height: l?.h ?? 3.2, shells: ids };
}

export class View implements Shell {
  readonly priority = 1;
  private w: WalkIn; private ctx: Ctx; private D: Door; private P: Peers;
  private jobs = new Map<string, Job>();
  private intent: Intent;
  private limit: (typeof LIMITS)[Quality];
  private c: Crossing | null = null;
  private job_: Job | null = null;
  private site: Site | null = null;
  private v: DoorView | null = null;
  private spec: ViewSpec | null = null;
  private split = { outside: true, inside: false };
  private host: { draw(on: boolean): void; end(inside: boolean): void } | null = null;
  private hid: boolean | null = null;
  private trail = new Trail();
  private inside = false; private trails = false; private bared = false; private staged = false; private dead = false; private fails = 0;
  private shown = 0; private opened = 0; private fade = 1;
  private hold: Hold | null = null; private up = false; private idle = 0;
  private after: { v: DoorView; t: number; inside: boolean } | null = null;
  private gates: Opening[] = []; private gate = {} as Opening; private back = {} as Opening; private panes: Opening[] = [];
  private backing: RGB = [0, 0, 0]; private fine = false; private own = true;
  private room: Backing = { x: 0, z: 0, nx: 0, nz: 1, a0: -10, a1: 0, s0: -5, s1: 5, y0: 0, y1: 3, light: [0, 0, 0], wall: [0, 0, 0], fill: true };
  private sides = new Map<THREE.Object3D, Side | null>();
  private people = new Set<THREE.Object3D>();
  private inner: ReturnType<typeof doorsOf> = [];
  private weight: Map<THREE.Object3D, number> | null = null;
  private kept = new Set<THREE.Object3D>();
  private order: { i: number; k: number; t: number }[] = [];
  private sph = new THREE.Sphere();
  private lens: { site: Site; v: Lens } | null = null;
  private count = 0; private relight = 0; private undrawn = 0; private prune = 0; private look = 0;
  private tint = new THREE.Color();
  readonly stats = { frames: 0, outside: 0, inside: 0, openings: 0, drawn: 0, trimmed: 0, measured: 0, baked: 0, failed: 0 };

  constructor(w: WalkIn, D: Door, P: Peers = {}) {
    this.w = w; this.ctx = w.ctx; this.D = D; this.P = P;
    this.limit = LIMITS[w.ctx.config.quality] ?? LIMITS.high;
    this.intent = intentOf(w) ?? new Intent(w);
    if (P.ahead && !P.ahead.extra) P.ahead.extra = (d, l) => { const j = this.jobs.get(keyOf(d)); return j?.load === l ? j.site?.lining?.meshes ?? [] : []; };
  }

  get usable() { return !this.dead && (this.D.usable || this.D.why === 'starting'); }
  get trailing() { return !!this.site && this.trails; }

  get passage(): Lens | null {
    const s = this.site, c = this.c;
    if (!s || !c) return null;
    if (this.lens?.site !== s) {
      const f = s.axes, D = s.fit.door;
      this.lens = { site: s, v: {
        exit: c.door.exit,
        opening: { at: worldOf(f, 0, (D.s0 + D.s1) / 2, 0), nx: f.nx, nz: f.nz, half: (D.s1 - D.s0) / 2, top: f.y + D.y1, lo: D.back - 0.1, hi: D.front + Math.max(0.1, D.cut) },
        gone: (x, y, z) => this.inside || (alongOf(f, x, z) < D.back + 0.3 && s.levels.some((l) => y > l.low - 1 && y < l.y + l.floor.height + 1 && inRect(l.box, x, z, 0.5))),
      } };
    }
    return this.lens.v;
  }

  private wake(hurry = false) {
    this.idle = 0;
    if (!this.D.usable || this.ahead()) return;
    if (this.hold) { if (hurry && !this.up) this.hold.hurry(); return; }
    const h = (this.hold = this.D.prepare({ hurry }));
    void this.P.fine?.()?.ready?.()?.catch(() => {});
    this.up = false;
    h.ready.then((ok) => { if (this.hold !== h) return; this.up = ok; if (!ok) { this.hold = null; h.release(); } }, () => { if (this.hold === h) this.hold = null; });
  }
  private ahead() { const h = this.P.ahead?.host; return !!h && h.usable !== false; }
  private sleep() { this.hold?.release(); this.hold = null; this.up = false; }

  private job(d: Doorway, load: Load): Job {
    const k = keyOf(d), had = this.jobs.get(k);
    if (had && had.load === load && (partsKept(load, had.parts) || this.job_ === had)) return had;
    if (had) this.drop(had);
    let end!: () => void;
    const done = new Promise<void>((ok) => { end = ok; });
    const B = this.P.doors?.doors();
    const j: Job = { door: d, load, steps: null, site: null, failed: false, done, end, hurry: false, trim: null, parts: partsOf(load, d.exit.inside), carve: carveOf(d, B?.building(d.spec.id)?.shells), gone: false, carved: false };
    this.jobs.set(k, j);
    const baked = B?.door(d) ?? null;
    const leaves = leafKit ? Promise.resolve().then(() => leafKit!.prepareOpening(d, load)).catch(() => null) : Promise.resolve(null);
    void leaves.then((o) => this.start(j, o as Swung | null, baked));
    return j;
  }
  private drop(j: Job) { j.gone = true; j.steps = null; j.end(); j.site?.lining?.dispose(); }

  private start(j: Job, o: Swung | null, baked: BakedDoor | null) {
    if (j.gone) return;
    let box: ClearBox | null = null;
    try { box = o ? leafKit!.clearBoxOf(j.door, j.load) : null; } catch { box = null; }
    j.steps = survey(this.ctx, j.door, j.load, this.limit.windows > 0, o, box, baked);
  }

  private work(j: Job, ms: number) {
    if (!j.steps) return;
    const t0 = performance.now();
    try {
      do {
        const r = j.steps.next();
        if (r.done) {
          j.site = r.value; j.steps = null; j.trim = new Trim(r.value.outside);
          this.stats.measured++; if (r.value.seen) this.stats.baked++;
          j.weight = this.weigh(j.door, j.load);
          j.end(); return;
        }
      } while (performance.now() - t0 < ms);
    } catch (e) { j.steps = null; j.failed = true; j.end(); console.warn('[walkin] view', e); }
  }

  private wants(d: Doorway) { return this.intent.wants(d.hero) || (this.w as Any).asked?.door?.hero === d.hero; }
  private expect(d: Doorway, load: Load, hurry = false) {
    if (!this.usable || !load?.group) return null;
    const j = this.job(d, load);
    if (!j.carved && !this.w.owner.inside) { j.carved = true; void this.D.carve?.(j.carve)?.catch(() => {}); }
    if (hurry) j.hurry = true;
    this.wake(hurry);
    return j;
  }

  fitted(d: Doorway, load: Load) { if (this.wants(d)) this.expect(d, load); }

  holds(d: Doorway, load: Load, waited: number): boolean {
    if (!this.usable || !load?.group) return false;
    this.intent.take(d);
    const j = this.expect(d, load, true)!;
    return (!j.site && !j.failed) || (!!this.hold && !this.up && waited < PATIENCE);
  }
  left(d: Doorway, load: Load) { return this.jobs.get(keyOf(d))?.load === load && this.hold && !this.up ? this.hold.left ?? null : null; }

  async prepare(_d: Doorway, load: Load) {
    if (this.dead || !load?.group) return false;
    return this.D.usable || (this.D.why === 'starting' && !!(await this.D.whenUsable?.()));
  }

  tick(dt: number) {
    if (this.after && !this.c) this.linger(dt);
    const c = this.c;
    if (c && !this.site) {
      const j = this.job(c.door, c.load);
      this.work(j, SLICE * 2);
      if (j.site) this.begin(c, j);
      else if (j.failed) { this.c = null; this.finish(); }
      return;
    }
    if ((this.prune -= dt) <= 0) {
      this.prune = 1;
      for (const [k, j] of this.jobs) if (j !== this.job_ && (j.door.hero.got !== j.load || !partsKept(j.load, j.parts))) { this.drop(j); this.jobs.delete(k); }
    }
    if (c) return;
    let busy = false;
    for (const j of this.jobs.values()) {
      if (!this.wants(j.door)) continue;
      busy = true;
      if (j.steps) { this.work(j, j.hurry ? SLICE * 2 : SLICE); break; }
    }
    if (this.hold && !busy && !this.after && (this.idle += dt) > KEEP) this.sleep();
    if ((this.look -= dt) > 0) return;
    this.look = 0.3;
    const d = this.intent.door, C = this.w as Any;
    if (d?.hero.got && !d.hero.cols?.length && !this.jobs.has(keyOf(d))) {
      const f = C.rowFits?.get(d) ?? C.fitted?.(d);
      if (f?.ok && f.load === d.hero.got && (!f.shell || f.shell === this)) this.expect(f.door, f.load);
    }
  }

  rest() {
    if (this.c) this.close(this.c);
    this.finish();
    this.sleep();
    for (const j of this.jobs.values()) this.drop(j);
    this.jobs.clear(); this.intent.clear();
  }

  open(c: Crossing) {
    if (this.own) this.finish();
    this.c = c;
    this.wake(true);
    const j = this.job(c.door, c.load);
    if (j.site) this.begin(c, j);
  }

  private begin(c: Crossing, j: Job) {
    const s = j.site!, d = c.door, F = s.fit;
    this.job_ = j; this.site = s;
    this.host = this.take(d);
    this.hid = null;
    this.inside = c.inside; this.trails = false; this.staged = false; this.trail.reset();
    this.shown = this.opened = c.inside ? 1 : 0;
    this.kept.clear(); this.count = this.relight = this.undrawn = 0;
    this.inner = doorsOf(d.spec);
    this.weight = this.P.ahead?.weights?.(c.load) ?? j.weight ?? null;
    const fine = this.P.fine?.(), K = s.baked ? this.P.doors : null, most = Math.min(MOST - 1, this.limit.windows);
    this.fine = !!fine?.usable;
    const glass = this.fine && !!fine!.panes;
    if (K) {

      const peek = s.baked!.peeked && glass && this.P.peeks?.() ? K.doors()?.building(d.spec.id)?.peek?.find((p) => p.level === s.level.level) : undefined;
      const [first, ...more] = K.gatesOf(s.baked!, s.baked!.peeked && !peek ? 0 : most, { peek, shaped: true });
      this.gate = { ...first, show: 0 };
      this.panes = more;
      this.back = K.insideGateOf(s.baked!)!;
      this.room = K.backingOf(s.baked!) ?? this.room;
    } else {
      this.gate = openingAt(F.door, s.axes, 0);
      this.panes = [...F.windows.map((h) => openingAt(h, s.axes)), ...s.others.map((o) => openingAt(o.hole, o.axes))].slice(0, most);
      this.back = openingAt({ ...F.way, y0: F.way.y0 - 0.02, front: F.inner, back: F.inner, cut: 0.45, glass: 0, door: true }, s.axes);
      this.room = { ...s.room, x: s.axes.x, z: s.axes.z, nx: s.axes.nx, nz: s.axes.nz, light: [0, 0, 0], wall: [0, 0, 0], fill: true };
    }
    if (glass) for (const p of this.panes) { p.pane = 'auto'; p.cut = Math.max(p.cut ?? 0, 0.1); }
    this.gates = [this.gate];
    this.split = { outside: true, inside: false };
    this.hide(this.inside);
    const own = (this.own = !this.P.light?.());
    const spec: ViewSpec = {
      interior: c.load.group, openings: this.gates, eye: this.inside ? 'inside' : 'outside', split: this.split,
      carve: j.carve, backing: this.fine ? this.room : this.backing,
      before: (x, y, z) => this.frame(x, y, z),
      side: (o, root, clear) => this.sideOf(o, root, clear),
      trim: (l, clear) => this.trim(l, clear),
      waits: (o) => this.waits(o),
      holds: (x, y, z) => inRooms(s, x, y, z),
    };
    if (own) {
      this.fade = c.inside ? 1 : 0;
      spec.fade = this.fade;
      if (this.P.lit?.()) { spec.occupy = true; spec.insideFade = 1; }
    }
    this.tone(s);
    doorway.tune?.(spec);
    const was = this.after;
    this.after = null;
    const v = (this.v = this.D.show(spec));
    was?.v.close();
    this.spec = v.spec ?? spec;
    v.onEnd?.((why) => { if (this.v === v && why !== 'closed') this.lost(why === 'failed'); });
    if (this.v !== v) { doorway.view = null; return; }
    if (this.P.sides) this.P.sides.apart = true;
    doorway.live = true; doorway.door = d; doorway.eyeInside = this.inside; doorway.view = v;
    doorway.tell('begin');
    if (!c.inside && drawing(this.D, v)) this.stage(c, s);
    if (!s.seen && !c.inside) this.probe(s);
  }

  private probe(s: Site) {
    const D = s.fit.door;
    void this.D.face?.(openingAt(D, s.axes))?.then((a) => {
      if (typeof a === 'number' && a > -0.5 && a < 1.5) D.cut = Math.max(0.1, a + 0.08);
    }, () => {});
  }

  private take(d: Doorway) {
    const keys = this.P.doors?.doors()?.keys(d.spec.id) ?? [], H = (this.w as Any).host;
    if (H) {
      if (keys.length) H.also?.([...keys]);
      return { draw: (on: boolean) => H.draw(on), end: () => H.release?.() };
    }
    const sh: DoorShell | null = this.D.shell(shellsOf(d), keys.length ? { keys: [...keys] } : undefined);
    if (!sh || sh.usable === false) return { draw: () => {}, end: () => {} };
    return { draw: (on: boolean) => sh.scenery(on), end: (now: boolean) => sh.release(now) };
  }
  private hide(on: boolean) { if (on !== this.hid) { this.hid = on; this.host?.draw(on); } }

  private lost(failed: boolean) {
    const c = this.c;
    this.stats.failed++;
    if (failed && ++this.fails >= 3) this.dead = true;
    this.v = null;
    if (!c) return;
    doorway.view = null;
    this.close(c);
    if (!c.inside) this.w.showOnly(c.door.hero, false);
  }

  private stage(c: Crossing, s: Site) {
    const g = this.w.showOnly(c.door.hero, true);
    if (!g) return;
    this.staged = true;
    if (doorway.stage?.(c.door, c.load) || lightKit?.prepare(this.w, c.door.hero, c.door.exit.inside.level, c.door)) { g.updateMatrixWorld(true); return; }
    for (const q of c.door.spec.levels) { const n = c.load.nodes.get(q.level); if (n) n.visible = s.levels.includes(q); }
    g.updateMatrixWorld(true);
    this.light(c, s);
    Following.follow(g, c.door.in, 1.6);
  }
  private light(c: Crossing, s: Site) {
    if (lightKit || doorway.stage) return;
    const L = c.load.light, room = (this.ctx.services.env as Any)?.room;
    c.load.panes?.update?.();
    if (!L) return;
    if (!room?.sunLeak) { L.update(s.level, c.door.in); return; }
    const leak = room.sunLeak.value, a = (room.ambient.value as THREE.Vector3).clone(), d = (room.day.value as THREE.Vector3).clone();
    L.update(s.level, c.door.in);
    room.sunLeak.value = leak; room.ambient.value.copy(a); room.day.value.copy(d);
  }

  private weigh(d: Doorway, load: Load) {
    if (this.ahead()) return null;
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
    if (list.length <= this.limit.draws / 2) return null;
    const r = roomIn(l, d.in.x, d.in.z, d.in.y);
    return weights(list, { eye: new THREE.Vector3(d.in.x, d.in.y + 1.6, d.in.z), look: new THREE.Vector3(-d.nx, 0, -d.nz), walls: load.v && load.i ? solidOf(load) : null,
      floor: Math.min(l.low ?? l.y, d.in.y), top: Math.max(l.y + l.h, r ? r.y + r.h : -Infinity, d.in.y + 3), wide: 0 });
  }

  private eyeIn(c: Crossing, inside = c.inside) { const e = this.ctx.camera.position; return eyeInside(this.site!, e.x, e.y, e.z, inside); }
  private sideAt(c: Crossing, x: number, y: number, z: number) {
    const s = this.site!, e = eyeInside(s, x, y, z, c.inside);
    if (!c.inside && this.trail.on && (this.trails || this.opened > 0)) {
      const f = s.axes, m = this.ctx.camera.matrixWorld.elements, l = Math.hypot(m[8], m[10]) || 1;
      if (this.trail.inside(s.fit.door, alongOf(f, x, z), asideOf(f, x, z), y - f.y, -(m[8] * f.nx + m[10] * f.nz) / l, e, this.trails, !s.shut)) return (this.trails = true);
    }
    if (e === c.inside) { this.trails = false; return e; }
    if (!this.trails && this.opened > 0) {
      if (c.inside) this.trails = looksIn(s, x, y, z, this.ctx.services.player.position);
      else {
        const f = s.axes, D = s.fit.door, q = asideOf(f, x, z), a = alongOf(f, x, z) - D.back;
        const turn = ((this.w as Any).fit?.turn ?? 0) + alongOf(f, c.door.at.x, c.door.at.z) - D.back;
        if (turn < -0.2 && Math.abs(a) < Math.abs(turn) + 1 && q > D.s0 - 0.2 && q < D.s1 + 0.2) this.trails = true;
      }
    }
    return this.trails ? e : c.inside;
  }

  crossing(c: Crossing) { if (this.c === c) this.job_?.trim?.set(false); }

  crossed(c: Crossing) {
    const s = this.site;
    if (!s || this.c !== c) return;
    this.shown = this.opened = 1;
    const led = this.trails && !this.inside;
    this.inside = this.eyeIn(c); this.trails = this.inside !== c.inside;
    this.trail.crossed(c.inside, led);
    if (!c.inside && !this.inside) { const e = this.ctx.camera.position; this.inside = this.sideAt(c, e.x, e.y, e.z); }
    this.hide(this.inside);
    this.staged = false;
    if (!c.inside) this.stage(c, s);
  }

  update(c: Crossing, dt: number) {
    const s = this.site, v = this.v;
    if (!s || !v || this.c !== c) return;
    if (v.state === 'failed' || v.state === 'replaced' || !this.D.usable) { this.lost(v.state !== 'replaced'); return; }
    if ((this.undrawn += dt) > 0.5) { const e = this.ctx.camera.position; this.turn(this.sideAt(c, e.x, e.y, e.z)); }
    const live = drawing(this.D, v);
    if (!c.inside && live) {
      if (!this.staged || !c.load.group.parent) this.stage(c, s);
      if ((this.relight -= dt) <= 0) { this.relight = 0.5; this.light(c, s); this.tone(s); }
      for (const q of this.inner) q.update(dt, this.ctx.services.player.position);
      Following.follow(c.load.group, this.ctx.camera.position);
    }
    if ((this.count -= dt) <= 0) { this.count = 0.25; this.people = new Set(peopleIn(this.w, c.door.hero)); }
    const ready = live && (c.inside || this.trails || (this.P.ahead?.ready?.(c.load) ?? true));
    const want = c.open > 0 || c.inside || this.trails ? 1 : 0;
    if (ready) this.shown = clamp01(this.shown + (want ? dt : -dt) / FADE);
    const hung = this.swung(c, s);
    if (hung !== null) this.opened = hung ? 1 : 0;
    else this.opened = Math.abs(c.depth) < 1.2 || this.trails ? 1 : clamp01(this.opened + (want && ready ? dt / 0.3 : -dt / 0.35));
    this.bare(this.opened > 0);
    if (live) this.ease(dt, c.inside);
  }

  private ease(dt: number, inside: boolean) {
    const S = this.spec ?? this.after?.v.spec;
    if (!S || !this.own) return;
    if (S.insideFade !== undefined) this.fade = toward(this.fade, inside ? 1 : 0, dt / EASE_ACROSS);
    else this.fade = toward(this.fade, this.after && !inside ? 0 : 1, dt / EASE_IN);
    S.fade = ease(this.fade);
  }

  private swung(c: Crossing, s: Site): boolean | null {
    if (!s.swung) return null;
    const told = doorway.swung ?? this.P.outer?.swung;
    if (typeof told === 'function') return !!told(c.door);
    return rigOf(c.door, c.load)?.hung ?? false;
  }

  private bare(on: boolean) {
    const s = this.site;
    if (!s || on === this.bared) return;
    this.bared = on;
    if (s.leaves) s.leaves.visible = !on;
    blank(s.blanks, on);
  }

  close(c: Crossing) {
    if (this.c !== c) return;
    const s = this.site, v = this.v;
    this.v = this.spec = null;
    if (s) {
      this.bare(false);
      this.job_?.trim?.set(false);
      s.lining?.set(false);
      this.host?.end(c.inside && this.w.owner.hero === c.door.hero);
      if (this.P.sides) this.P.sides.apart = false;
      doorway.live = false; doorway.door = null;
      if (v) this.leave(v, c);
      doorway.tell('end');
    }
    if (!s) this.finish();
    this.c = this.site = this.job_ = this.host = this.lens = null; this.trails = this.staged = false;
    this.people.clear(); this.sides.clear(); this.kept.clear(); this.inner = []; this.weight = null; this.panes = [];
  }

  private leave(v: DoorView, c: Crossing) {
    const S = v.spec, inside = c.inside && this.w.owner.hero === c.door.hero;
    this.after = { v, t: 0, inside };
    if (!this.easing()) { this.finish(); return; }
    S.eye = inside ? 'inside' : 'outside'; S.split = { outside: true, inside: false }; S.keep = undefined;
    S.openings = [{ ...this.gate, show: 0 }];
    S.interior = c.load.group;
    S.before = () => doorway.tune?.(S); S.side = S.trim = S.waits = undefined;
  }
  private easing() {
    const A = this.after;
    if (!A) return false;
    if (doorway.holding) return true;
    if (!this.own) return !!this.P.light?.()?.easing;
    return A.inside ? this.fade < 1 : this.fade > 0;
  }
  private linger(dt: number) {
    const A = this.after!;
    A.t += dt;
    this.ease(dt, A.inside);
    if (A.t > LINGER || !this.easing() || (A.v.state && A.v.state !== 'drawing')) this.finish();
  }
  private finish() {
    const A = this.after;
    if (!A) return;
    this.after = null;
    if (doorway.view === A.v) doorway.view = null;
    A.v.close();
  }

  private turn(inside: boolean) {
    this.inside = inside;
    this.hide(inside);
    if (doorway.eyeInside !== inside) { doorway.eyeInside = inside; doorway.tell('side'); }
  }

  private tone(s: Site) {
    const env: Any = this.ctx.services.env, day = env?.daylight?.level ?? 1, amb = env?.uniforms?.ambientColor?.value as THREE.Vector3 | undefined;
    const a = amb ? Math.min(2, 0.3 * amb.x + 0.6 * amb.y + 0.1 * amb.z) : 0.4, R = this.room;
    if (s.baked && this.P.doors) Object.assign(R, this.P.doors.tonesOf(s.baked, day, a));
    else {
      const k = 0.12 + 0.2 * day, t = this.tint.copy(s.color).lerp(GREY, 0.5).multiplyScalar(Math.max(0.08, a * 0.9 + k * 0.5));
      R.light = [k, k * 0.93, k * 0.85]; R.wall = [t.r, t.g, t.b];
    }
    for (let i = 0; i < 3; i++) this.backing[i] = R.light[i] * 0.72;
  }

  private frame(x: number, y: number, z: number) {
    const c = this.c, s = this.site, S = this.spec;
    if (!c || !s || !S) return;
    this.sides.clear(); this.undrawn = 0;
    if (!c.inside && !this.staged) this.stage(c, s);
    this.turn(this.sideAt(c, x, y, z));
    const inside = this.inside, F = s.fit, G = this.gates, hung = this.swung(c, s);
    if (hung !== null) this.opened = hung ? 1 : 0;
    this.stats.frames++; this.stats[inside ? 'inside' : 'outside']++;
    this.job_?.trim?.set(!inside);
    s.lining?.set(!inside && this.opened > 0);
    G.length = 0;
    if (inside) G.push(this.back);
    else {
      const D = F.door, g = this.gate;
      if (this.opened > 0) {
        const whole = hung !== null || this.opened >= 1;
        const [s0, s1] = whole ? [D.s0, D.s1] : uncovered(D.s0, D.s1, ease(this.opened), s.pair, s.hinge);
        openingAt({ ...D, s0, s1 }, s.axes, whole ? 1 : this.shown, g);
        g.dressed = !!s.lining?.shown; g.lining = g.dressed ? null : this.room.wall;
      } else if (s.swung && this.limit.windows > 0 && D.front - D.back < 0.01) {
        openingAt({ ...F.way, front: F.inner, back: F.inner, cut: -Math.max(0.12, s.swung.reach + 0.05), glass: 0, door: false }, s.axes, this.shown, g);
      } else openingAt(D, s.axes, 0, g);
      G.push(g);
      if (this.shown > 0) for (const p of this.panes) { p.show = this.shown; G.push(p); }
    }
    this.stats.openings = G.length;
    this.split.inside = s.shut && this.opened > 0;
    S.eye = inside ? 'inside' : 'outside';
    S.openings = G;
    const slabs = this.P.outer?.slabs;
    if (slabs?.length) S.keep = inside ? undefined : slabs.slice(0, 4);
    doorway.tune?.(S);
  }

  private waits(o: THREE.Object3D) {
    return !!this.P.ahead?.waits?.(o) || (!this.inside && !!this.job_?.trim?.hides(o));
  }

  private sideOf(o: THREE.Object3D, root: THREE.Object3D, clear: boolean): Side | undefined {
    const c = this.c;
    if (!c) return undefined;
    if (isLeaf(o)) return 'both';
    let k = this.sides.get(root);
    if (k === undefined) this.sides.set(root, (k = this.rootSide(o, root, clear, c) ?? null));
    return k ?? undefined;
  }
  private rootSide(o: THREE.Object3D, root: THREE.Object3D, clear: boolean, c: Crossing): Side | undefined {
    if (root === c.load.group || root === (this.ctx.services.player as Any)?.character?.object || root.userData.walkinShared || root.name.startsWith('walkin')) return undefined;
    if (this.inside) return this.fine ? undefined : 'both';
    const P = this.P.sides, said = P?.side?.(o, root, clear);
    if (said) return said;
    if (root.userData.walkinInside || root.name === 'crowd:inside' || P?.owns?.(root)) return 'inside';
    if (this.people.has(root)) return 'inside';
    if (root.name === 'crowd') return P?.apart || !(c.inside || c.door.hero.crowd?.size) ? 'outside' : undefined;
    return undefined;
  }

  private trim(list: Item[], clear: boolean) {
    const s = this.site;
    if (!s || this.inside || !list.length) return;
    const e = this.ctx.camera.matrixWorld.elements;
    const give = clamp01((Math.abs(alongOf(s.axes, e[12], e[14]) - s.fit.door.back) - CLOSE) / (EASE - CLOSE));
    if (!clear) this.stats.drawn = list.length;
    if (give <= 0) { if (!clear) this.kept.clear(); return; }
    const most = ((this.limit.draws - 3) * (clear ? 0.2 : 0.8)) / give, cap = this.limit.tris / give;
    const O = this.order, W = this.weight;
    O.length = 0;
    let tris = 0;
    for (let i = 0; i < list.length; i++) {
      const { object: o, geometry: g } = list[i] as { object: Any; geometry: Any };
      let b: THREE.Sphere | null = o.boundingSphere !== undefined ? o.boundingSphere : g.boundingSphere;
      if (!b) { if (o.boundingSphere === null) o.computeBoundingSphere(); else g.computeBoundingSphere(); b = o.boundingSphere ?? g.boundingSphere; }
      if (!o.frustumCulled || !b || g.isInstancedBufferGeometry || b.radius > 2000 || o.userData.walkinRest || o.userData.walkinSill || this.person(o)) { O.push({ i, k: Infinity, t: 0 }); continue; }
      const t = ((g.index ? g.index.count : g.attributes.position?.count ?? 0) / 3) * (o.isInstancedMesh ? o.count : 1);
      this.sph.copy(b).applyMatrix4(o.matrixWorld);
      const d = Math.max(0.5, Math.hypot(this.sph.center.x - e[12], this.sph.center.y - e[13], this.sph.center.z - e[14]) - this.sph.radius * 0.5);
      const w = W?.get(o), r = this.sph.radius / d;
      O.push({ i, k: (w === undefined ? (W ? 0.01 : 1) * r : Math.sqrt(w) + 1e-3 * r) * (this.kept.has(o) ? 1.3 : 1), t });
      tris += t;
    }
    if (O.length > most || tris > cap) {
      O.sort((a, b) => b.k - a.k);
      let used = 0, m = 0;
      for (const q of O) {
        if (q.k !== Infinity && (m >= most || (used + q.t > cap && m > 6))) continue;
        used += q.t; O[m++] = q;
      }
      if (!clear) this.stats.trimmed = O.length - m;
      O.length = m;
      O.sort((a, b) => a.i - b.i);
    }
    if (!clear) { this.kept.clear(); this.stats.drawn = O.length; }
    for (let n = 0; n < O.length; n++) { const it = list[O[n].i]; list[n] = it; this.kept.add(it.object); }
    list.length = O.length;
  }
  private person(o: THREE.Object3D) {
    let root = o;
    while (root.parent && root.parent !== this.ctx.scene) root = root.parent;
    return root !== this.c?.load.group;
  }
}

const GREY = new THREE.Color(0.5, 0.48, 0.45);

export function viewPart(w: WalkIn, D: Door, P: Peers = {}): Part & { shell: View } {
  const v = new View(w, D, P);
  return {
    shell: v,
    readying: (d, l) => v.fitted(d, l),
    hold: (d, l, t) => v.holds(d, l, t),
    left: (d, l) => v.left(d, l),
    crossing: (c) => v.crossing(c),
    tick: (dt) => v.tick(dt),
    rest: () => v.rest(),
  };
}
