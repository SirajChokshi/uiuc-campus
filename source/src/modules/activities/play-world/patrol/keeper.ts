import type * as THREE from 'three/webgpu';
import type { XZ } from '../../../../core/data.ts';
import type { Appearance } from '../../../characters/api.ts';
import type { SpawnOpts, Vehicle, VehicleKind } from '../../../vehicles/api.ts';
import { dist, type Path } from '../../graph.ts';
import { at } from '../../packs/jobs/roads.ts';
import type { Figure, Shift } from '../../packs/jobs/shift.ts';
import type { CaseKind } from '../../play-popin/pursuit/api.ts';
import type { Atlas, CaseSpec, Chain, Driver, Routes } from '../../play-popin/pursuit/contract.ts';
import { forget, held, letGo } from '../../play-real/jobs/enrol.ts';
import { shiftPerson } from '../../play-real/jobs/shift.ts';
import { rngFrom } from '../../sites.ts';
import type { Area, Clearing, Keep, QuestSet, QuestWorld, SetOpts } from '../api.ts';
import { Car, Scenery, Walker, type Leaver, type Street } from './leave.ts';
import { chooseUnseen, hiddenAlong, noticed, unsettled } from './sight.ts';
import { driverOf, fitsLook, seatDriver, seedOf, stampLook } from '../persona.ts';

export const AFTER_CATCH = 9, AFTER_BLOCK = 10, FOR_RETRY = 25;
const LOT = 20;
const NOWHERE: Area = { at: [1e7, 1e7], r: 0 };

interface Lot { set: QuestSet; opts: SetOpts; items: Map<Leaver, Keep<Leaver>> }

const pumps = new WeakMap<QuestWorld, Map<Leaver, Lot>>();
function pump(w: QuestWorld) {
  let all = pumps.get(w);
  if (all) return all;
  const list = (all = new Map<Leaver, Lot>()), update = w.update.bind(w);
  pumps.set(w, list);
  w.update = (dt) => {
    update(dt);
    if (dt <= 0 || !list.size) return;
    for (const [l, lot] of list) {
      try {
        if (!l.alive()) { list.delete(l); lot.items.delete(l); owners.get(l)?.lost(l); continue; }
        if (l.tick(dt)) { list.delete(l); lot.items.delete(l); lot.set.release(l.id, 'now'); l.drop(); owners.get(l)?.lost(l); }
      } catch (e) { console.warn('[patrol] leaving', e); list.delete(l); lot.set.release(l.id, 'now'); }
    }
  };
  return list;
}
function settle(w: QuestWorld, lot: Lot) {
  if (!lot.set.held) return;
  const pts = [...lot.items.keys()].filter((l) => l.alive()).map((l): XZ => [l.at[0], l.at[1]]);
  if (pts.length) w.take({ ...lot.opts, area: pts.length > 1 ? { path: pts, r: LOT } : { at: pts[0], r: LOT } });
  lot.set.done();
}

interface Spot { at: XZ; yaw: number }
interface Who { readonly v: Vehicle; readonly d: Driver; readonly look: Appearance; fig: Figure | null }
interface Cast { role: string; who: Who; spot: Spot }
interface Again { spec: CaseSpec; key: string; layout: string; draws: number[]; from: XZ; turn: number; only: string }

const again = new WeakMap<QuestWorld, Again>();
const keepers = new WeakMap<object, Keeper>();
let serial = 0;

export const keeperOf = (sh: object | undefined): Keeper | undefined => (sh ? keepers.get(sh) : undefined);

export const caseKey = (s: Pick<CaseSpec, 'kind' | 'place'>) => `patrol:${s.kind}:${s.place.name}:${Math.round(s.place.stop.center[0])},${Math.round(s.place.stop.center[1])}`;
export const caseLayout = (s: CaseSpec) => `${s.who.name}|${s.car}|${s.color}|${s.partner.who.name}|${s.partner.car}|${s.partner.color}`;

export function retryTurn(w: QuestWorld | undefined, turn: number, level: number, retried: boolean) {
  const a = w && again.get(w);
  return a && !a.only && a.spec.level === level && (retried || a.turn === turn - 1) && standing(w!, a) ? a.turn : turn;
}
const standing = (w: QuestWorld, a: Again) => { const c = w.find(a.key)?.get<Car>('main'); return !!c?.home && c.mode === 'wait'; };

export class Keeper {
  readonly st: Street;
  private sh: Shift<unknown>;
  private lot: Lot | null = null;
  private spec: CaseSpec | null = null;
  private cast: Cast[] = [];
  private rooms: { set: QuestSet; t: number }[] = [];
  private mine = new Set<Leaver>();
  private draws: number[] | null = null; private replay: number[] | null = null; private drawn = 0;
  private opening: { draws: number[]; from: XZ } | null = null;
  private turn: number; private only: string;
  private closed = false; private quitting = false; private fresh = true; private ticked = -1; private cleared = false;
    reused = 0;

  constructor(sh: Shift<unknown>, w: QuestWorld, routes: Routes, turn = 0, only: readonly CaseKind[] = []) {
    this.sh = sh; this.turn = turn; this.only = only.join(',');
    this.st = { ctx: sh.s.ctx, w, sites: sh.s.sites, routes, rng: rngFrom('patrol-leave') };
    keepers.set(sh, this);
    const rng = sh.rng;
    sh.rng = () => {
      if (this.replay && this.drawn < this.replay.length) return this.replay[this.drawn++];
      const x = rng(); this.draws?.push(x); return x;
    };
    const stage = sh.stage, clear = stage.clear.bind(stage);
    stage.clear = () => { this.cleared = true; clear(); if (this.mine.size) sh.s.ctx.scene.add(stage.root); };
  }

  private get set() { return this.lot?.set ?? null; }


  seen(p: XZ, r = 3) {
    const sh = this.sh, ride = sh.ride;
    return noticed(this.st.ctx, this.st.w, this.st.sites, sh.s.here, p, r, this.fresh && unsettled(this.st.ctx, ride) ? ride : null);
  }

  chain(chain: Chain, atlas: Atlas): Chain {
    chooseUnseen(chain, atlas, (p) => this.seen(p));
    const next = chain.next, w = this.st.w;
    chain.next = (i, from, l) => {
      const a = again.get(w);
      if (i === 0 && a) {
        again.delete(w);
        const slot = chain.slots[0];
        if (slot && slot.kind === a.spec.kind && chain.slots.length === a.spec.count && a.spec.level === this.sh.level && a.only === this.only && a.turn === this.turn && standing(w, a) && dist(from, a.spec.place.stop.center) < 700) {
          this.replay = a.draws; this.drawn = 0;
          this.opening = { draws: a.draws, from: a.from };
          return { ...a.spec };
        }
      }
      return next(i, from, l);
    };
    return chain;
  }

  origin(me: XZ) { return this.replay && this.opening ? this.opening.from : me; }

  open(spec: CaseSpec) {
    if (this.lot) this.shut();
    const opts: SetOpts = { key: caseKey(spec), layout: caseLayout(spec), area: { at: spec.place.stop.center, r: LOT } };
    const w = this.st.w, old = w.find(opts.key)?.data.lot as Lot | undefined;
    if (old && this.replay) {
      w.take(opts);
      for (const [l, k] of old.items) { if (old.set.get(l.id) === l) old.set.keep(l.id, k); else old.items.delete(l); }
      this.lot = old;
    } else {
      if (old?.opts.layout === opts.layout) opts.layout += `:${++serial}`;
      const set = w.take(opts);
      this.lot = set.data.lot = { set, opts, items: new Map() };
    }
    this.spec = spec;
    if (!this.replay) { this.draws = []; this.opening = spec.index === 0 ? { draws: this.draws, from: this.sh.s.here } : null; }
  }
  staged() { this.draws = null; this.replay = null; this.fresh = false; }

  memo<T>(name: string, make: () => T): T {
    const s = this.set;
    if (!s) return make();
    const k = `plan:${name}`;
    if (this.replay && k in s.data) return s.data[k] as T;
    return (s.data[k] = make()) as T;
  }

  room(p: XZ, r: number, c: Clearing = { traffic: 'closed' }, t = 2) {
    const w = this.st.w;
    const set = w.take({ key: `patrol:room:${++serial}`, area: NOWHERE });
    set.clear({ ...c, stay: false }, { at: [p[0], p[1]], r });
    this.rooms.push({ set, t });
    return set;
  }
  clear(area: Area, c: Clearing) { this.set?.clear({ ...c, stay: false }, area); }
  watches(p: XZ) { return this.st.w.seen(p, 1); }
  free(f: Figure) { letGo(this.st.ctx, f.ch); }
  tick(dt: number) {
    if (!this.rooms.length) return;
    this.rooms = this.rooms.filter((q) => { if ((q.t -= dt) > 0) return true; q.set.done(); return false; });
  }

  spot(role: string): Spot | null {
    const c = this.set?.reused ? this.set.get<Car>(role) : undefined;
    return c?.home && c.mode === 'wait' ? c.home : null;
  }

  car(role: string, kind: VehicleKind, p: XZ, yaw: number, o: SpawnOpts): Vehicle | null {
    const was = this.spot(role);
    if (was) {
      const old = this.set!.get<Car>(role)!, v = old.v;
      this.forget(old);
      this.sh.stage.cars.add(v);
      v.unoccupied = false; v.indicator = null; v.driver = 'ai';
      v.setKinematic(!!o.kinematic);
      this.reused++;
      this.taken.set(v, { role, spot: was });
      return v;
    }
    this.room(p, 20);
    const v = this.sh.car(kind, p, yaw, o);
    if (v) this.taken.set(v, { role, spot: { at: [p[0], p[1]], yaw } });
    return v;
  }
  private taken = new Map<Vehicle, { role: string; spot: Spot }>();
  enlist(who: Who) { seatDriver(this.st.ctx.services.characters, who.v, who.look, { role: 'suspect' }); const t = this.taken.get(who.v); if (t) { this.taken.delete(who.v); this.cast.push({ ...t, who }); } }

  person(role: string, p: XZ, yaw: number, asked: Appearance, anim: Figure['anim']): Figure | null {
    const id = `${role}:out`, had = this.set?.reused ? this.set.get<Walker>(id) : undefined, sh = this.sh;
    const look = stampLook(asked, { role: asked.outfit === 'police' ? 'officer' : 'suspect' }, this.st.ctx.services.characters);
    const old = had && fitsLook(had.f.ch, look) ? had : undefined;
    let f: Figure | null = null;
    if (old?.home && old.waiting && !held(old.f.ch) && dist(old.f.p, p) < 1.5) {
      this.forget(old);
      f = old.f;
      f.callOff(); f.goal = undefined; f.each = undefined; f.yaw = yaw;
      sh.root.add(f.ch.object); sh.stage.figs.add(f);
      forget(f.ch); shiftPerson(sh, f, look);
      f.place(); f.play(anim);
      this.reused++;
    } else f = sh.person(p, yaw, look, anim);
    if (f) this.stood.set(f, { at: [p[0], p[1]], yaw });
    return f;
  }
  private stood = new Map<Figure, Spot>();
  private done = new WeakSet<Who>();

  private forget(l: Leaver) {
    l.gone = true;
    this.lot?.items.delete(l); pump(this.st.w).delete(l);
    this.set?.release(l.id, 'now');
    owners.get(l)?.lost(l);
  }
  lost(l: Leaver) {
    this.mine.delete(l);
    if (this.cleared && !this.mine.size) this.sh.root.removeFromParent();
  }


  private lotAt(p: XZ): Lot {
    if (this.lot) return this.lot;
    const opts: SetOpts = { key: `patrol:after:${Math.round(p[0])},${Math.round(p[1])}`, layout: String(++serial), area: { at: [p[0], p[1]], r: LOT } };
    const set = this.st.w.take(opts);
    return (set.data.lot = { set, opts, items: new Map() } as Lot);
  }

  private rest<T extends Leaver>(lot: Lot, id: string, l: T) {
    const set = lot.set, w = this.st.w;
    l.id = set.get(id) ? `${id}:${++serial}` : id;
    this.mine.add(l); owners.set(l, this);
    const k: Keep<Leaver> = {
      build: () => l, at: (q) => q.at, size: l.size, after: 'stay', blocks: false,
      alive: (q) => q.alive(),
      drop: (q) => { lot.items.delete(q); pump(w).delete(q); q.drop(); this.lost(q); },
    };
    lot.items.set(l, k);
    set.keep(l.id, k);
    pump(w).set(l, lot);
    if (lot !== this.lot) settle(w, lot);
    return l;
  }

  private take(v: Vehicle, d?: Driver) {
    this.sh.stage.cars.delete(v);
    this.st.ctx.services.traffic?.release(v);
    return new Car(this.st, v, d);
  }
  private walker(f: Figure) {
    this.sh.stage.figs.delete(f);
    f.each = undefined; f.watch(null);
    const w = new Walker(this.st, f, () => this.lost(w));
    return w;
  }

  suspect(who: Who, how: 'caught' | 'fled' | 'left') {
    if (this.done.has(who)) return;
    this.done.add(who);
    const i = this.cast.findIndex((c) => c.who === who), c = i >= 0 ? this.cast.splice(i, 1)[0] : null;
    const S = this.st.ctx.services, v = who.v, d = who.d;
    const role = c?.role ?? 'extra', f = who.fig && this.sh.stage.figs.has(who.fig) ? who.fig : null;
    if (!S.vehicles.all.includes(v)) { this.sh.stage.cars.delete(v); if (f) this.send(f, null, how, `${role}:out`); return; }
    const p = at(v.position), set = this.lotAt(p), car = this.take(v, d);
    const untouched = how === 'left' && this.quitting && !!c && set === this.lot && !!this.opening && dist(p, c.spot.at) < 1.5 && Math.abs(v.speed) < 0.5 && (!f || this.stood.has(f));
    if (untouched) car.home = c!.spot;
    this.rest(set, role, car);
    const join = (g: Figure) => {
      if (!this.sh.stage.figs.has(g)) return;
      const w = this.send(g, car, how, `${role}:out`, set === this.lot ? set : car);
      if (untouched) w.home = this.stood.get(g)!;
    };
    if (f) { if (d.state !== 'parked') d.halt(); car.park(); join(f); return; }
    switch (how) {
      case 'fled':
        if (!car.drivable) car.park();
        else if (d.state === 'drive') { car.leave(0, true); car.setOff(); }
        else car.leave(d.state === 'parked' ? 1 : 5, d.state === 'parked');
        break;
      case 'caught':
        d.halt(); car.leave(AFTER_CATCH + 6);
        break;
      case 'left':
        if (d.state === 'drive' && !d.arrived) { car.leave(0, true); car.setOff(); } else car.leave(untouched ? FOR_RETRY : 3);
        break;
      default: { const never: never = how; void never; }
    }
    if (how !== 'fled' && !untouched) { car.crew = () => who.fig; car.onCrew = join; }
  }

  private send(f: Figure, car: Car | null, how: 'caught' | 'fled' | 'left', id: string, home?: Lot | Car) {
    const put = (w: Walker) => { if (home instanceof Car) return (home.rider = w); return this.rest(home ?? this.lotAt(f.p), id, w); };
    const running = !!f.goal && f.speed > 3, free = f.callOff() && !boarding.has(f), w = this.walker(f);
    if (!free) {
      w.aboard(car);
      return put(w);
    }
    if (how === 'fled' && (running || !car || dist(car.at, f.p) > 30)) w.flee(running ? 4.2 : 3);
    else {
      if (f.goal) { f.goal = undefined; f.play('idle'); }
      const wait = car?.home ? FOR_RETRY : how === 'caught' ? AFTER_CATCH : how === 'fled' ? 0.3 : 2.5;
      w.leave(wait, car, how === 'fled' ? 3.5 : 1.5);
    }
    if (car && !w.car && car.mode !== 'parked') car.park();
    return put(w);
  }

  cruiser(v: Vehicle, helped: boolean) {
    if (!this.st.ctx.services.vehicles.all.includes(v)) { this.sh.stage.cars.delete(v); return; }
    const car = this.take(v);
    if (v.kinematic) { const { x, y, z } = v.position; v.setKinematic(false); v.place(x, y + 0.05, z, v.yaw, Math.max(0, Math.min(12, v.speed))); }
    v.driver = 'ai';
    driverOf(this.st.ctx.services.characters, v, { seed: seedOf(`cruiser:${v.id}`), outfit: 'police' }, { role: 'officer' });
    car.siren = helped ? 6 : 0;
    if (!helped) v.siren = false;
    car.d.halt();
    if (helped) car.leave(7); else { car.leave(0); car.setOff(); }
    this.rest(this.lotAt(car.at), 'cruiser', car);
  }

  roadblock(p: XZ, cars: Vehicle[], cop: Figure | null, props: { root: THREE.Object3D; tick(): void; remove(): void } | null, helped: boolean) {
    const set = this.lotAt(p), wait = helped ? AFTER_BLOCK : 3;
    const left = cars.filter((v) => this.st.ctx.services.vehicles.all.includes(v)).map((v, i) => {
      const car = this.take(v);
      car.siren = helped ? 8 : 0.01;
      car.leave(wait + 2 + i * 3);
      return this.rest(set, `block${i}`, car);
    });
    if (cop && this.sh.stage.figs.has(cop)) {
      const w = this.walker(cop);
      cop.callOff();
      const near = [...left].sort((a, b) => dist(a.at, cop.p) - dist(b.at, cop.p))[0] ?? null;
      w.leave(wait, near, 1.8);
      this.rest(set, 'officer', w);
    }
    if (props) {
      const stage = this.sh.stage;
      this.rest(set, 'barricades', new Scenery(this.st, props.root, (dt) => {
        props.tick();
        const now = this.st.ctx.time;
        if (this.closed && now !== this.ticked) { this.ticked = now; stage.tick(dt); }
      }, () => props.remove()));
    }
  }

  shut() {
    for (const c of [...this.cast]) this.suspect(c.who, 'left');
    for (const l of [...this.mine]) if (l instanceof Car) l.greet();
    const { spec, lot, opening } = this, w = this.st.w;
    if (this.quitting && spec && lot && opening) {
      const a: Again = { spec, key: lot.opts.key, layout: lot.opts.layout ?? '', draws: opening.draws, from: opening.from, turn: this.turn, only: this.only };
      if (standing(w, a)) again.set(w, a);
    }
    this.staged();
    if (lot) settle(w, lot);
    this.lot = null; this.spec = null; this.opening = null;
  }

  ending(won: boolean) { this.quitting = !won; }

  close() {
    this.shut();
    for (const q of this.rooms.splice(0)) q.set.done();
    for (const v of [...this.sh.stage.cars]) this.cruiser(v, false);
    for (const f of [...this.sh.stage.figs]) this.send(f, null, 'left', 'extra:out');
    this.closed = true;
  }
}

const owners = new WeakMap<Leaver, Keeper>();
const boarding = new WeakSet<Figure>();
export function callOff(f: Figure) { const free = f.callOff(); if (!free) boarding.add(f); return free; }

export const sameLayout = <T>(sh: object, name: string, make: () => T): T => { const k = keeperOf(sh); return k ? k.memo(name, make) : make(); };

export function along(sh: object, routes: Routes, path: Path, s: number, role = 'main', most = 140) {
  const k = keeperOf(sh);
  if (!k) return s;
  const was = k.spot(role);
  if (was) { const q = path.project(was.at); return q.d < 8 ? q.s : s; }
  return hiddenAlong(routes, path, s, (p) => k.seen(p), most) ?? s;
}
