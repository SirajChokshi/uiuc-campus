import type { XZ } from '../../../../core/data.ts';
import { guardKind } from '../../peaceful-encounters/guard.ts';
import { encountersPeaceful, roadsideAllowed, variantAllowed } from '../../peaceful-encounters/rules.ts';
import { missionAllowed } from '../../peaceful-missions/index.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { Anim, Appearance } from '../../../characters/api.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import type { Markers } from '../../fx.ts';
import { dist, type Path } from '../../graph.ts';
import type { Icon } from '../../icons.ts';
import { fresh, Mouth } from '../../packs/encounters/banter.ts';
import { buzz, grade, look, step, type Env, type Kind, type Offer } from '../../packs/encounters/common.ts';
import { tension } from '../../packs/encounters/extras.ts';
import type { Rng } from '../../packs/encounters/layout.ts';
import { local, type Person, type Stage } from '../../packs/encounters/stage.ts';
import type { Gauge, GaugePanel, Session } from '../../packs.ts';
import { kit, type Plan, type Step } from '../../plan.ts';
import { backIn } from '../../play-fix/garage/roadside.ts';
import { entryTo, snapTo } from './approach.ts';
import { castOf, type Role } from './cast.ts';
import type { CarOpts, Hint, Layout, Line, MarkOpts, Play, Result, Run, Runner, Scene, Spec, Staging, Variant } from './contract.ts';
import { eyeOf, noticed } from './doors.ts';
import { Entrance, scouted, scoutOf } from './entrance.ts';
import { farewell, type Leaver } from './exeunt.ts';
import { chartOf, type Chart, type Launch } from './routes.ts';
import { clamp, Gate, HOW_NOTE, ordinary, roadworthy, scoreFor, SHARE, type How } from './rules.ts';
import { Car } from './runner.ts';
import { castNameFor, keepLook, seatDriver, settleLook } from '../persona.ts';

interface Manager { host?: { car: Vehicle | null }; rng: Rng; forced: string; pacer: { recent: string[] }; live: { st: Stage; seen: number; started: boolean } | null }
const manager = () => (globalThis as { encounters?: Manager }).encounters;

export interface Debug { variant: string; kinds: Record<string, { variants: string[]; choices: readonly string[] }>; last: { id: string; variant: string; choice: string | null; won: boolean; score: number; note: string; seconds: number } | null }
export const debug: Debug = { variant: '', kinds: {}, last: null };
if (typeof window !== 'undefined' && !encountersPeaceful()) (window as unknown as { roadside: Debug }).roadside = debug;

const ids: string[] = [];
const gates = new WeakMap<Manager, Gate>();

function weightOf(id: string, e: { mode: string; speed: number }) {
  if (e.mode !== 'car' || e.speed < 3 || !roadsideAllowed(id)) return 0;
  const m = manager();
  if (!m) return SHARE.weight;
  if (!roadworthy(m.host?.car)) return 0;
  let g = gates.get(m);
  if (!g) gates.set(m, (g = new Gate()));
  return g.open(encountersPeaceful() ? ids.filter(roadsideAllowed) : ids, m.pacer.recent, m.rng) === id ? SHARE.weight : 0;
}

function wanted(params?: URLSearchParams) {
  return debug.variant || params?.get('roadside') || (typeof location !== 'undefined' ? new URLSearchParams(location.search).get('roadside') : '') || '';
}

export class World implements Scene {
  readonly ctx: Ctx;
  readonly st: Stage;
  readonly e: Env;
  readonly rng: Rng;
  readonly chart: Chart;
  readonly runners: Car[] = [];
  run: Live | null = null;
  entry: Entrance | null = null;
  key = 'roadside';
  heir: { car: Runner; p: Person } | null = null;
  offered = false;
  private ticks: ((dt: number) => void)[] = [];
  private folk: Leaver[] = [];
  private from: Launch | null;
  private left = false;

  constructor(st: Stage, e: Env, chart: Chart, from: Launch | null = null) {
    this.st = st; this.ctx = st.ctx; this.e = e; this.rng = e.rng; this.chart = chart; this.from = from;
    st.every((dt) => { if (this.left) return; for (const r of this.runners) r.tick(dt); this.entry?.tick(dt); for (const f of this.ticks) f(dt); });
    const strike = st.strike.bind(st);
    st.strike = (keep?: boolean) => { this.part(0.8); strike(keep); };
    st.own(() => { if (this.offered) this.part(0); else for (const r of this.runners) r.dispose(); });
  }
  get me(): XZ { return this.st.host.here; }
  every(f: (dt: number) => void) { this.ticks.push(f); }

  part(hold: number) {
    if (this.left) return;
    this.left = true;
    if (this.entry?.busy) this.entry.cancel();
    const heir = this.heir && this.run?.result ? { car: this.heir.car as Car, p: this.heir.p } : null;
    farewell({ key: this.key, st: this.st, rng: this.rng, cars: this.runners, folk: this.folk, hold, ticks: this.ticks, heir });
  }
  coming(c: Car, then: () => void, rolling = false) {
    if (!this.entry?.waiting(c)) return false;
    this.entry.defer(then, rolling);
    return true;
  }

  car(o: CarOpts): Runner | null {
    if (!missionAllowed('encounters-roadside')) return null;
    let at = o.at, yaw = o.yaw, entry: Entrance | null = null;
    if (!this.runners.length && !this.run && this.ctx.camera) {
      const q = this.from ? null : snapTo(this.chart, o.at, o.yaw);
      const spot = this.from ?? { at: o.at, center: (q ? [q.x, q.z] : o.at) as XZ, yaw: o.yaw, walk: null };
      const how = scoutOf(this.e)?.entry(spot, !!spot.walk) ?? entryTo(this.chart, this.e.sites, eyeOf(this.st.host), spot, !!spot.walk, this.e.taken);
      if (!how) return null;
      entry = new Entrance(this.st.host, spot, how);
      ({ at, yaw } = entry.start);
    }
    const v = this.st.car(ordinary(o.kind) ? o.kind : 'sedan', at, yaw, { driver: 'ai', kinematic: true, ...(o.color ? { color: o.color } : {}) });
    if (!v) return null;
    const who = this.dress(o.look ?? look(this.rng, 'casual', { backpack: false }), o.name, 'driver');
    seatDriver(this.ctx.services.characters, v, who);
    const c = new Car(this, v, o.name, who);
    this.runners.push(c);
    if (entry) { this.entry = entry; entry.drive(c); }
    return c;
  }
  private dress(a: Appearance, name: string, role: string) {
    const C = this.ctx.services.characters;
    return settleLook(C, keepLook(a, { role, name }, C), { unpacked: true });
  }

  person(name: string, at: XZ, yaw: number, o: { look?: Appearance; pose?: Anim; role?: Role; free?: boolean } = {}): Person {
    const who = this.dress(o.look ?? look(this.rng), name, o.role === 'foe' ? 'driver' : 'caller');
    name = castNameFor(who.gender, who.seed ?? 0, name);
    const entry = !this.run && !this.offered ? this.entry : null, way = entry?.origin(at);
    const car = this.runners[0];
    const start: XZ = way ? way.at : way === null && car ? car.at : at;
    const p = this.st.person(name, start, way?.yaw ?? yaw, who, o.pose ?? 'idle', !!o.free);
    this.folk.push({ p, look: who, pace: o.role === 'foe' ? 2.6 : 1.5 });
    if (entry && way !== undefined) entry.bring(p, at, way === null);
    if (o.role) {
      const role = o.role;
      let tries = 0;
      this.every(() => {
        if (tries > 30) return;
        tries++;
        const c = castOf(this.ctx, p.actor ?? p.ch);
        if (!c) return;
        tries = 99; c.role = role;
        if (role === 'foe') c.opts.ownFight = true;
      });
    }
    return p;
  }
  pick(line: Line) { return typeof line === 'string' ? line : fresh(line, this.rng); }
  sound(name: string, at?: XZ, volume = 1) { this.st.sound(name, at, volume); }
  seen(p: XZ) { return noticed(this.st.host, p, 'car'); }
}

interface Mark { at: () => XZ; o: MarkOpts }
let markId = 0;

export class Live implements Run {
  readonly s: Session;
  readonly ride: Vehicle;
  readonly plan: Plan;
  t = 0; choice: string | null = null; over = false; afoot = false;
  target: Car | null = null;
  play: Play | null = null;
  result: Result | null = null;
  private w: World;
  private step: Step;
  private mouth: Mouth;
  private marks: Mark[] = [];
  private trails: { path: Path; color: string }[] = [];
  private timers: { t: number; fn: () => void }[] = [];
  private honks: (() => void)[] = [];
  private holds: ((dt: number) => boolean)[] = [];
  private box: GaugePanel | null = null;
  private said = ''; private flashed = ''; private flashLeft = 0; private away = 0; private closing = -1;

  constructor(w: World, s: Session, plan: Plan, st: Step) {
    this.w = w; this.s = s; this.plan = plan; this.step = st; this.ride = s.car!;
    this.mouth = new Mouth(s, w.rng, 2.5);
    s.on('vehicle:horn', (e) => { if (e.vehicle === s.car && !this.over) for (const f of this.honks) f(); });
  }
  get ctx() { return this.w.ctx; }
  get st() { return this.w.st; }
  get e() { return this.w.e; }
  get rng() { return this.w.rng; }
  get chart() { return this.w.chart; }
  get me() { return this.w.me; }
  get runners() { return this.w.runners; }
  get driving() { return !!this.s.car; }
  car(o: CarOpts) { return this.w.car(o); }
  person(name: string, at: XZ, yaw: number, o?: Parameters<World['person']>[3]) { return this.w.person(name, at, yaw, o); }
  pick(l: Line) { return this.w.pick(l); }
  sound(n: string, at?: XZ, v?: number) { this.w.sound(n, at, v); }
  seen(p: XZ) { return this.w.seen(p); }

  chased(c: Car) {
    if (!missionAllowed('encounters-roadside')) return;
    this.target = c; this.step.at = c.at;
    c.unmark?.();
    c.unmark = this.mark(() => c.at, { label: c.name, car: true, mapOnly: true });
    tension(this.s, 0.8, 'chase');
  }

  goal(text: string, to?: XZ | Runner | null) {
    this.step.text = text;
    if (to === undefined) return;
    if (to && !Array.isArray(to)) { this.target = to as Car; this.step.at = to.at; return; }
    this.target = null;
    if (to) this.step.at = [to[0], to[1]];
  }
  progress(text: string) { this.said = text; }
  flash(text: string, seconds = 2.5) { this.flashed = text; this.flashLeft = seconds; }
  panel(title: string | null, gauges: Gauge[] = [], line?: string, aside?: string) {
    if (title === null) { this.box = null; this.s.gauges = null; return; }
    if (!this.box) this.s.gauges = this.box = { title, gauges };
    Object.assign(this.box, { title, gauges, line, aside });
  }
  clock(sec: number | undefined) { this.s.time = sec; }
  toast(text: string, sec = 3) { this.s.hud.toast(text, sec); }
  say(who: string, l: Line) { this.mouth.cut(who, l); }
  chat(who: string, l: Line) { return this.mouth.chat(who, l); }
  choose(c: string) { if (!this.over) this.choice = c; }
  mark(at: XZ | (() => XZ), o: MarkOpts) {
    if (!missionAllowed('encounters-roadside')) return () => {};
    const m: Mark = { at: typeof at === 'function' ? at : () => at, o };
    this.marks.push(m);
    const off = this.s.marker({ id: `encounters:roadside-${++markId}`, at: m.at, kind: o.car ? 'rival' : 'pursuit', label: o.label, color: o.color ?? this.s.color, icon: o.car ? 'car' : o.icon ?? 'flag' });
    return () => { off(); this.marks = this.marks.filter((x) => x !== m); };
  }
  trail(path: Path, color = '#4fc3ff') {
    const t = { path, color }; this.trails.push(t);
    return () => { this.trails = this.trails.filter((x) => x !== t); };
  }
  act(label: string | (() => string), ready: () => boolean, fn: () => void) {
    return this.s.prompt({ label, at: null, priority: 3, enabled: () => !this.over && ready(), run: fn });
  }
  later(t: number, fn: () => void) { this.timers.push({ t, fn }); }
  onHonk(fn: () => void) { this.honks.push(fn); }

  board(p: Person, done: () => void) {
    const car = this.s.car ?? this.ride;
    let t = 0, state: 'go' | 'in' | 'stuck' = 'go';
    p.play('idle'); p.face = null;
    if (p.rides) p.board(car, false, (ok) => { state = ok ? 'in' : 'stuck'; });
    else {
      const side = dist(local(car, 1.5, 0), p.pos) < dist(local(car, -1.5, 0), p.pos) ? 1 : -1;
      p.goTo(local(car, side * (car.size.x / 2 + 0.4), 0), 4, () => { state = 'in'; });
    }
    this.riders.add(p);
    this.holds.push((dt) => {
      if (!this.riders.has(p)) return false;
      t += dt; this.brake(car, dt);
      const a = p.actor;
      if (state === 'go' && a?.vehicle === car && a.state === 'ride') state = 'in';
      if (state === 'go' && t < 7) return true;
      if (p.rides) { if (state !== 'in') p.board(car, true, () => {}); } else { p.stop(); p.show(false); }
      this.sound('car_door', this.me);
      done();
      return false;
    });
  }
  private brake(car: Vehicle, dt: number) {
    const b = car.body;
    if (!b?.isValid() || !b.isDynamic() || Math.abs(car.speed) < 2) { this.s.hold(car); return; }
    const u = b.linvel(), sp = Math.hypot(u.x, u.z) || 1, k = Math.max(0, sp - 14 * dt) / sp;
    b.setLinvel({ x: u.x * k, y: u.y, z: u.z * k }, true);
  }
  private riders = new Set<Person>();
  unload() { for (const p of [...this.riders]) this.alight(p); }

  alight(p: Person) {
    this.riders.delete(p);
    if (p.rides) { if (p.actor!.vehicle) p.alight((v) => { if (this.s.live) this.s.hold(v); }); else p.stop(); }
    else if (!p.hidden) p.stop();
    else { const c = this.s.car ?? this.ride; p.place(local(c, c.size.x / 2 + 0.6, 0), c.yaw); p.show(true); }
    p.face = () => this.me;
  }

  winFor(r: Runner, how: How, o: Partial<Result> & { par?: number; extra?: number } = {}) {
    const score = o.score ?? clamp(scoreFor(how, r.t, o.par) + (o.extra ?? 0));
    this.win({ score, note: o.note ?? HOW_NOTE[how], bonus: o.bonus ?? (score >= 0.8 ? kit.five(this.plan.reward * 0.25) : 0), pay: o.pay, finale: o.finale, delay: o.delay });
  }
  win(r: Result) {
    if (this.over) return;
    this.over = true; this.result = r;
    if (r.pay !== undefined) this.plan.reward = r.pay;
    if (r.finale) this.plan.finale = r.finale;
    this.s.bonus += r.bonus ?? 0; this.s.note = r.note ?? '';
    grade(this.s, r.score);
    this.s.time = undefined; this.panel(null); this.step.progress = '';
    for (const c of this.runners) if (c.chasing) c.leave();
    buzz(this.s, 0.5, 250);
    this.closing = r.delay ?? 2.5;
  }
  fail(why: string) { if (this.over) return; this.over = true; this.s.fail(why); }

  tick(dt: number): boolean {
    if (this.closing >= 0) {
      for (const p of [...this.riders]) {
        const car = this.s.car;
        if (car && Math.abs(car.speed) > 6 && this.closing > 0.5) { this.brake(car, dt); continue; }
        this.alight(p); this.closing = Math.max(this.closing, 2);
      }
      return (this.closing -= dt) <= 0;
    }
    if (this.over || !this.s.live) return false;
    this.t += dt;
    const car = this.s.car;
    if (!this.afoot && !roadworthy(car)) {
      if (this.away === 0) { this.toast('Get back in a car!', 3); this.s.eco.cue('error', 0.5); }
      if ((this.away += dt) > 10) { this.fail('You walked away from the chase'); return false; }
    } else this.away = 0;
    if (car && car.health < 30) car.health = 30;
    if (this.timers.length) {
      for (const q of this.timers) q.t -= dt;
      const due = this.timers.filter((q) => q.t <= 0);
      if (due.length) { this.timers = this.timers.filter((q) => q.t > 0); for (const q of due) if (!this.over) q.fn(); }
    }
    if (this.holds.length) this.holds = this.holds.filter((h) => h(dt));
    if (!this.over) this.play?.tick(dt);
    if (this.over) return false;
    const c = this.target;
    if (c) this.step.at = c.at;
    this.flashLeft -= dt;
    const fleeing = this.runners.find((r) => r.chasing && r.escape > 0);
    this.step.progress = this.away > 0 ? backIn(this.away) : fleeing ? `Losing them! ${Math.ceil(fleeing.escapeIn)}s` : this.flashLeft > 0 ? this.flashed
      : this.said;
    return false;
  }

  draw(fx: Markers) {
    if (this.over) return;
    const me = this.me, col = this.s.color, icon: Icon = this.s.icon;
    for (const c of this.runners) if (c.chasing && c.gap > 22) fx.icon(icon, c.v.position.x, c.v.position.y + c.v.size.y + 1.3, c.v.position.z, clamp(c.gap * 0.014, 0.5, 2.4));
    for (const { at, o } of this.marks) {
      if (o.mapOnly) continue;
      const [x, z] = at();
      if (o.ring) fx.beacon(x, z, o.ring, o.color ?? col, o.icon ?? icon); else fx.cue(x, z, o.color ?? col, o.icon ?? icon);
    }
    for (const { path, color } of this.trails) {
      const on = path.project(me);
      if (on.d > 30 || path.length - on.s < 12) continue;
      const k0 = Math.ceil((on.s + 8) / 2) * 2, pts: XZ[] = [];
      for (let k = k0; k <= Math.min(path.length - 2, on.s + 60); k += 2) pts.push(path.sample(k).at);
      fx.guide(pts, color, 1.6, k0);
    }
    this.play?.draw?.(fx);
  }

  hint(choice: string): Hint {
    if (this.over) return { wait: true };
    const h = this.play?.pilot?.(choice);
    if (h) return h;
    const c = this.target?.chasing ? this.target : this.runners.find((r) => r.chasing);
    if (c) return { chase: c, keep: c.tactics?.pilot?.(false)?.keep };
    return { to: this.step.at };
  }
}

export function roadside<V extends Variant, L extends Layout<V>>(spec: Spec<V, L>): Kind<L> {
  const may = (v: string) => roadsideAllowed(spec.id) && variantAllowed(spec.id, v);
  const open = () => roadsideAllowed(spec.id) && spec.choices.every(may) && spec.variants.some((v) => may(v.id));
  ids.push(spec.id);
  if (!encountersPeaceful() || open()) debug.kinds[spec.id] = { variants: spec.variants.filter((v) => may(v.id)).map((v) => v.id), choices: spec.choices };
  const activity = `encounters-${spec.id}`;
  return guardKind<L>({
    id: spec.id, kind: spec.kind, name: spec.name, description: spec.description, color: spec.color, icon: spec.icon, reward: spec.reward,
    weight: (e) => (open() ? weightOf(spec.id, e) : 0),
    layout(e) {
      if (!open() || e.mode !== 'car' || (e.ride && !ordinary(e.ride)) || !chartOf(e.sites)) return null;
      const host = manager()?.host as Stage['host'] | undefined;
      if (host?.ctx?.camera && host.sites === e.sites) e = scouted(e, host, chartOf(e.sites)!);
      const all = encountersPeaceful() ? spec.variants.filter((v) => may(v.id)) : spec.variants;
      const only = all.find((v) => v.id === wanted());
      if (only) return spec.layout(e, only);
      const fit = all.filter((v) => v.fits?.(e) ?? true), pool = fit.length ? fit : all;
      const first = fresh(all, e.rng), lead = pool.includes(first) ? first : pool[Math.floor(e.rng() * pool.length)];
      return spec.layout(e, lead) ?? pool.filter((v) => v !== lead).slice(0, 1).map((v) => spec.layout(e, v))[0] ?? null;
    },
    draft: (l) => spec.draft(l),
    stage(l, st, e): Offer | null {
      if (!open() || !may(l.v.id)) return null;
      const chart = chartOf(e.sites);
      if (!chart || !st.ctx.services.takedown || !roadworthy(st.host.car)) return null;
      const w = new World(st, e, chart, (l as Layout & { from?: Launch }).from ?? null), sg = spec.stage(l, w);
      if (!sg) return null;
      w.key = `roadside:${spec.id}:${l.v.id}`; w.heir = sg.heir ?? null; w.offered = true;
      w.entry?.tick(0);
      return offer(spec as unknown as Spec<Variant, Layout>, l, w, sg, activity);
    },
  });
}

function offer(spec: Spec<Variant, Layout>, l: Layout, w: World, sg: Staging, activity: string): Offer {
  const { st, ctx } = w, host = st.host, reach = sg.reach ?? 90;
  let open = true;
  const coming = () => !!w.entry?.busy;
  const may = () => roadsideAllowed(spec.id) && variantAllowed(spec.id, l.v.id);
  const near = () => may() && open && !coming() && roadworthy(host.car) && dist(host.here, sg.at()) < reach;
  const unprompt = ctx.interactions.add({
    label: sg.label, at: null, priority: 3,
    enabled: () => { const L = manager()?.live; return !!L && L.st === st && !L.started && L.seen >= 0 && !host.active && near() && Math.abs(host.car!.speed) > 8; },
    run: () => { if (may()) host.start(activity); },
  });
  const shut = () => { if (open) { open = false; unprompt(); } };
  st.own(shut);
  const notice = sg.notice ?? 130;
  const veil = (on: boolean) => {
    o.notice = on ? -1 : notice; o.close = on ? -1 : reach + 20;
    for (const b of st.root.children) if ((b as { isSprite?: boolean }).isSprite) b.layers.set(on ? 31 : 0);
  };
  let veiled = coming(), closed = false;
  const won = () => {
    if (closed) return;
    closed = true;
    for (const r of w.runners) if (r.chasing) r.leave();
    w.part(sg.after?.() ?? 8);
  };
  const o: Offer = {
    at: () => {
      if (!coming()) return sg.at();
      const p = w.entry!.at, me = host.here, d = dist(p, me);
      return d > 240 ? [me[0] + ((p[0] - me[0]) / d) * 240, me[1] + ((p[1] - me[1]) / d) * 240] : p;
    },
    label: sg.label, radius: reach, within: near, close: veiled ? -1 : reach + 20, notice: veiled ? -1 : notice, life: sg.life ?? 25, lift: 2.6,
    call: sg.call, bye: sg.bye,
    tick: (dt) => {
      if (veiled) { veiled = coming(); veil(veiled); if (!veiled) (manager()?.live as { anchor?(): void } | null)?.anchor?.(); }
      if (!veiled) sg.tick?.(dt);
    },
    over: () => !may() || !!w.entry?.failed || !!sg.over?.() || w.runners.some((r) => !st.alive(r.v) || r.overdue),
    leave() { shut(); w.part(0.5); return 1; },
    after() { won(); return 1; },
    plan(): Plan {
      if (!may()) return { reward: 0, steps: [step('', sg.at(), 3, { tick: (s) => { s.fail('The moment has passed'); } })] };
      let run: Live | null = null;
      const go = step(sg.goal, sg.at(), 12, {
        quiet: true,
        tick: (_s, dt) => run?.tick(dt) ?? false,
        draw: (_s, fx) => run?.draw(fx),
        hide: () => !!run?.over,
      });
      const plan: Plan = {
        reward: sg.reward, steps: [go], ...(sg.time ? { time: sg.time } : {}),
        script: {
          police: false, traffic: 0.5, crowd: 0.6, timeout: sg.timeout ?? 'They got away',
          begin(s) {
            shut();
            if (!roadworthy(s.car)) { s.fail('You need a car for this'); return; }
            if (coming()) w.entry!.finish();
            run = w.run = new Live(w, s, plan, go);
            s.data.roadside = run;
            run.play = sg.begin(run);
          },
          end(_s, ok) {
            if (!run) return;
            run.over = true;
            run.play?.end?.(ok);
            debug.last = { id: spec.id, variant: l.v.id, choice: run.choice, won: ok, score: run.result?.score ?? 0, note: run.result?.note ?? '', seconds: Math.round(run.t) };
            run.unload();
            if (ok) won(); else w.part(0.8);
          },
        },
      };
      return plan;
    },
  };
  return o;
}
