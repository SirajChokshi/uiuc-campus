import { patrolAllows } from '../../peaceful-missions/jobs/patrol.ts';
import type { XZ } from '../../../../core/data.ts';
import type { GameEvents } from '../../../../core/types.ts';
import { fillPronouns, type Appearance } from '../../../characters/api.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import { dist } from '../../graph.ts';
import { COOL, WARN } from '../../packs/jobs/panel.ts';
import { at, local } from '../../packs/jobs/roads.ts';
import { inView, type Figure, type Shift } from '../../packs/jobs/shift.ts';
import { keeperOf } from '../../play-world/patrol/keeper.ts';
import { isDetained } from '../../play-fix/chase/finale.ts';
import type { CaseRef, MarkKind, Phase, PursuitMark } from './api.ts';
import { bare, DISPATCH, lookOf } from './chain/cast.ts';
import { CarChase } from './chase.ts';
import type { CaseRun, CaseSpec, ChaseOpts, FootChase, FootOpts, MarkOpts, Outcome, Payload, Persona, Scene, Suspect } from './contract.ts';
import { driverFor } from './drive/driver.ts';
import { TRICK_CALLS } from './drive/voice.ts';
import { footChase } from './foot/foot.ts';
import { climbFree, taken } from './hard-play-popin/exit.ts';
import type { Patrol } from './patrol.ts';
import { seatDriver, stampLook } from '../../play-world/persona.ts';

export class Quarry implements Suspect {
  readonly who: Persona; readonly look: Appearance; readonly v: Vehicle; readonly d: Suspect['d'];
  grip: Suspect['grip'] = null; fig: Figure | null = null; gone = false;
  row?: { name: string; vehicle: Vehicle; at: XZ; integrity: number; gap: number; chased: boolean };
  private sc: Live;
  constructor(sc: Live, who: Persona, look: Appearance, v: Vehicle) { this.sc = sc; this.who = who; this.look = stampLook(look, { name: who.name, gender: who.gender, role: 'prankster' }, sc.ctx.services.characters); this.v = v; this.d = driverFor(sc.ctx, v, () => sc.me); }
  get at(): XZ { return at(this.v.position); }
  get gap() { const m = this.sc.me, p = this.v.position; return Math.hypot(m[0] - p.x, m[1] - p.z); }
}

export interface Mark extends PursuitMark { at: XZ; src: XZ | (() => XZ); o: MarkOpts; off: () => void }
let marks = 0;

export class Live implements Scene {
  readonly host: Patrol; readonly spec: CaseSpec; readonly ref: CaseRef;
  play!: CaseRun;
  phase: Phase = 'idle'; phaseTime = 0; t = 0; over = false;
  chase: CarChase | null = null; foot: FootChase | null = null;
    yielded = false;
  list: Quarry[] = []; focused: Quarry | null = null; marks: Mark[] = []; choices: string[] = [];
  private offs: (() => void)[] = []; private found = 0; private forfeit = false;

  constructor(host: Patrol, spec: CaseSpec) { this.host = host; this.spec = spec; this.ref = { index: spec.index, count: spec.count, kind: spec.kind }; }
  get ctx() { return this.host.s.ctx; }
  get sh(): Shift<unknown> { return this.host; }
  get level() { return this.spec.level; }
  get rng() { return this.host.rng; }
  get atlas() { return this.host.atlas; }
  get routes() { return this.host.routes; }
  get ledger() { return this.host.ledger; }
  get backup() { return this.host.backup; }
  get me() { return keeperOf(this.host)?.origin(this.host.s.here) ?? this.host.s.here; }
  get ride() { return this.host.ride; }
  get driving() { return this.host.driving; }
  get view() { return this.host.view; }

  nameOf(s: Suspect | Persona) { return bare('who' in s ? s.who.name : s.name); }
  setPhase(p: Phase) {
    if (p === this.phase || this.over) return;
    const from = this.phase; this.phase = p; this.phaseTime = 0;
    this.emit('pursuit:phase', { phase: p, from });
  }
  goal(text: string, to?: XZ) { if (!this.over) this.host.goal(text, to); }
  aim(to: XZ) { if (!this.over) { this.host.target = to; this.host.hidden = false; } }
  clock(sec: number) { if (!this.over) this.host.s.time = sec; }
  siren(on: boolean) { this.ride.siren = on; }
  seen(p: XZ) { const k = keeperOf(this.host); if (k) return k.seen(p); const d = dist(p, this.me); return d < 70 || (inView(this.ctx, p, 260) && this.host.s.sites.clearLine(at(this.ctx.camera.position), p)); }

  suspect(p: XZ, yaw: number, who: 'main' | 'partner' = 'main'): Suspect | null {
    const a = who === 'main' ? this.spec : this.spec.partner;
    const k = keeperOf(this.host), o = { color: a.color, driver: 'ai' as const, kinematic: true };
    if (!k && !this.seen(p)) this.ctx.services.traffic?.clear?.(p[0], p[1], 25);
    const v = k ? k.car(who, a.car, p, yaw, o) : this.host.car(a.car, p, yaw, o);
    if (!v) return null;
    const look = lookOf(this.ctx, a.who, a.look);
    seatDriver(this.ctx.services.characters, v, look, { name: a.who.name, role: 'prankster' });
    const q = new Quarry(this, a.who, look, v);
    this.list.push(q); k?.enlist(q);
    this.focused ??= q;
    return q;
  }
  focus(s: Suspect | null) { this.focused = s as Quarry | null; }
  dismiss(s: Suspect) {
    const q = s as Quarry;
    if (q.gone) return;
    q.gone = true;
    if (this.focused === q) this.focused = null;
    q.grip?.release(); q.grip = null;
    const k = keeperOf(this.host);
    if (k) { k.suspect(q, 'fled'); return; }
    if (!q.fig && q.v.health > 0) { q.d.speed = 14; q.d.go(null); }
    this.host.coast(q);
  }
  climbOut(s: Suspect, done: (f: Figure | null) => void) {
    const v = s.v, sh = this.host;
    let waited = 0, called = false;
    const once = done;
    done = (f) => { if (!called) { called = true; once(f); } };
    sh.later(10, () => done(s.fig && sh.stage.figs.has(s.fig) ? s.fig : null));
    const tryOut = () => {
      if (s.d.state !== 'still' && (waited += 0.2) < 5) { sh.later(0.2, tryOut); return; }
      const c = at(v.position), side = v.size.x / 2 + 0.7;
      const spots = [local(c, v.yaw, 0.3, -side), local(c, v.yaw, 0.3, side), local(c, v.yaw, -(v.size.z / 2 + 0.8)), local(c, v.yaw, v.size.z / 2 + 0.8)].filter((q) => dist(q, sh.here) > 2.8 && !sh.s.sites.blocked(q, 0.3));
      const spot = spots.find((q) => !taken(this.ctx, v, q)) ?? spots[0];
      const look = stampLook(s.look, { name: s.who.name, role: 'prankster' }, this.ctx.services.characters);
      const out = climbFree(sh, v, look, done), f = out ?? (spot ? sh.person(spot, v.yaw, look) : null);
      s.fig = f;
      if (!f) { done(null); return; }
      v.unoccupied = true;
      if (!out) f.leave(v, () => done(f));
    };
    tryOut();
  }

  pursue(s: Suspect, o: ChaseOpts = {}) {
    this.chase?.cancel();
    this.view.suspicion = null; this.view.timing = null;
    this.setPhase('chase');
    if (o.noLeads) this.forfeit = true;
    this.yielded = false;
    return (this.chase = new CarChase(this, s, o));
  }
  ended(c: CarChase) { if (this.chase === c) { this.chase = null; this.backup.clear(); } }

  get leadOpen() { return !this.forfeit && this.found < 1 && this.spec.index < this.spec.count - 1; }

  run(s: Suspect, o: FootOpts = {}) {
    this.chase?.cancel();
    this.view.suspicion = null; this.view.timing = null;
    s.d.halt();
    this.setPhase('foot');
    this.clock(Math.max(this.host.time, 75));
    const toward = o.toward ?? this.atlas.groundNear(s.at) ?? undefined;
    this.foot = footChase(this, s, toward ?? null, (r) => {
      const f = this.foot; this.foot = null; f?.end();
      this.view.escape = 0;
      if (this.over) return;
      if (o.done) o.done(r); else this.finish(r);
    }, o.from);
    this.emit('pursuit:bail', { suspect: s.who.name, vehicle: s.v, at: s.at, toward: this.foot.toward ?? toward?.name ?? '' });
  }

  finish(o: Outcome) { if (!this.over) { this.settled = true; this.host.closeCase(this, o); } }
  private settled = false;

  choose(choice: string, option: string, good?: boolean) {
    this.choices.push(`${choice}:${option}`);
    if (good === false && !(choice in TRICK_CALLS)) this.forfeit = true;
    this.emit('pursuit:choice', { choice, option, good });
  }
  lead(why: string, n = 1) {
    n = this.forfeit ? 0 : Math.min(n, Math.max(1, n) - this.found);
    if (n <= 0) return;
    this.found += n; this.ledger.leads += n; this.emit('pursuit:lead', { leads: this.ledger.leads, alarms: this.ledger.alarms, change: 'lead', why });
  }
  alarm(why: string, n = 1) { if (n <= 0) return; this.ledger.alarms += n; this.emit('pursuit:lead', { leads: this.ledger.leads, alarms: this.ledger.alarms, change: 'alarm', why }); }
  emit<K extends Extract<keyof GameEvents, `pursuit:${string}`>>(name: K, e: Payload<K>) { this.ctx.events.emit(name, { ...this.ref, ...e } as GameEvents[K]); }

  mark(src: XZ | (() => XZ), o: MarkOpts) {
    const id = `jobs-pursuit-${++marks}`, color = o.color ?? (o.kind === 'roadblock' || o.kind === 'backup' || o.kind === 'post' ? COOL : WARN);
    const p = typeof src === 'function' ? src() : src, pos: XZ = [p[0], p[1]];
    const kind: MarkKind = o.kind;
    const un = this.host.s.marker({ id, at: () => pos, kind: kind === 'suspect' || kind === 'accomplice' ? 'rival' : 'pursuit', icon: kind === 'suspect' || kind === 'accomplice' ? 'car' : o.icon ?? 'shield', label: o.label, color });
    const m: Mark = { id, kind, at: pos, label: o.label, color, src, o, off: () => { un(); this.marks = this.marks.filter((x) => x !== m); } };
    this.marks.push(m);
    return m.off;
  }
  later(t: number, fn: () => void) { this.host.later(t, () => { if (!this.over) fn(); }); }
  onEnd(fn: () => void) { this.offs.push(fn); }
  radio(text: string, queue = false) { if (queue) this.host.also(DISPATCH, text); else this.host.say(DISPATCH, text); }
  speak(s: Suspect | Persona, said: string, queue = false) { const g = 'who' in s ? s.look.gender ?? s.who.gender : s.gender, text = g ? fillPronouns(said, g) : said; if (queue) this.host.also(this.nameOf(s), text); else this.host.say(this.nameOf(s), text); }

  tick(dt: number) {
    if (!patrolAllows(this.spec.kind)) return;
    this.t += dt; this.phaseTime += dt;
    const all = this.ctx.services.vehicles?.all;
    if (all) for (const q of this.list) if (!q.gone && !q.fig && !all.includes(q.v)) {
      q.gone = true;
      if (this.focused === q || this.chase?.suspect === q) { this.focused = null; this.finish({ caught: false, why: 'The driver slipped away' }); return; }
    }
    this.play.tick(dt);
    if (this.over) return;
    this.chase?.tick(dt);
    if (this.over) return;
    if (this.foot) { this.foot.tick(dt); if (this.foot) this.view.escape = this.foot.escape; }
    if (this.over) return;
    for (const q of this.list) if (!q.gone) q.d.tick(dt);
    for (const m of this.marks) if (typeof m.src === 'function') { const p = m.src(); m.at[0] = p[0]; m.at[1] = p[1]; }
  }

  dispose(keep: Suspect | undefined, last: boolean) {
    this.chase?.cancel();
    this.foot?.end(); this.foot = null;
    this.over = true;
    for (const f of this.offs.splice(0)) f();
    for (const m of [...this.marks]) m.off();
    this.view.suspicion = null; this.view.timing = null; this.view.escape = 0;
    const k = keeperOf(this.host);
    for (const q of this.list) {
      if (q.gone) continue;
      if (q.fig) q.fig.each = undefined;
      if (k) {
        q.gone = true;
        k.suspect(q, q === keep || isDetained(q) ? 'caught' : this.settled ? 'fled' : 'left');
        continue;
      }
      if (q === keep || q.fig || q.d.state !== 'drive') { q.gone = true; q.d.halt(); this.host.coast(q, last); } else this.dismiss(q);
    }
    k?.shut();
  }
}
