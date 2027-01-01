import { keepPlanned } from '../../peaceful-missions/jobs/variants.ts';
import type { XZ } from '../../../../core/data.ts';
import { wrapAngle } from '../../../../core/geo.ts';
import type { Anim, Appearance } from '../../../characters/api.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import { dist } from '../../graph.ts';
import type { Icon } from '../../icons.ts';
import { Recall } from '../../play-fix/medic/recall.ts';
import { judged } from '../../nplay/goals.ts';
import type { Session } from '../../packs.ts';
import { BAD, COOL, GOOD, WARN } from '../../packs/jobs/panel.ts';
import { local, type Stop } from '../../packs/jobs/roads.ts';
import { inView, Shift, type Figure, type Setup } from '../../packs/jobs/shift.ts';
import type { Role } from '../../play-real/api.ts';
import { enrolled, held, letGo } from '../../play-real/jobs/enrol.ts';
import { ended } from '../../play-world/medic/memory.ts';
import { Scene } from '../../play-world/medic/scene.ts';
import { weigh } from '../../play-real/justice/rules.ts';
import type { Casting, PilotHint, Probed } from '../job.ts';
import { Doors, hurtWords } from './doors.ts';
import { CLOSERS, WHO } from './lines.ts';
import { payShare, shiftScore } from './model.ts';
import { Walker } from './pilot.ts';
import { DEFS } from './registry.ts';
import { Rounds, type Body, type Plan, type Tone, type World } from './rounds.ts';
import { refit, stampLook, wore } from '../persona.ts';

const TONES: Record<Tone, string> = { good: GOOD, warn: WARN, bad: BAD, info: COOL };

class Live implements Body {
  h: Host; fig: Figure; gone = false;
  constructor(h: Host, f: Figure) { this.h = h; this.fig = f; }
  get p() { return this.fig.p; }
  get yaw() { return this.fig.yaw; }
  get moving() { return this.fig.moving; }
  get held() { return held(this.fig.ch); }
  free() { letGo(this.h.s.ctx, this.fig.ch); }
  play(a: Anim, or: Anim = 'idle') { this.fig.play(a, or); }
  act(a: Anim, s?: number) { this.fig.act(a, s); }
  face(q: XZ) { this.fig.face(q); }
  walk(to: XZ | (() => XZ), speed: number, arrive?: () => void, then: Anim = 'idle') { this.fig.walk(typeof to === 'function' ? to : () => to, speed, arrive, then); }
  follow(path: readonly XZ[], speed: number, arrive?: () => void, then: Anim = 'idle') {
    const f = this.fig;
    let i = 0;
    while (i < path.length - 1 && dist(f.p, path[i]) < 0.6) i++;
    if (i >= path.length) { f.play(then, 'idle'); arrive?.(); return; }
    f.walk(() => { while (i < path.length - 1 && dist(f.p, path[i]) < 0.8) i++; return path[i]; }, speed, arrive, then);
    let len = dist(f.p, path[i]);
    for (let j = i + 1; j < path.length; j++) len += dist(path[j - 1], path[j]);
    (f as unknown as { patience: number }).patience = len / f.speed + 5;
  }
  stop(then: Anim = 'idle') { this.fig.goal = undefined; this.fig.arrive = undefined; this.fig.play(then, 'idle'); }
  wait(what: string, stop: Stop, far: number) { this.h.doors.wait(this.fig, what, stop, far); }
  board(done: (kept?: boolean) => void, what = '', balk?: () => void) {
    this.free();
    this.h.doors.board(this.fig, what, (kept) => { this.gone = true; done(kept); }, balk);
  }
  dismiss(bye: Anim = 'wave', wait = 2) {
    if (this.gone) return;
    this.h.doors.forget(this.fig);
    this.gone = true;
    if (!this.fig.callOff()) return;
    this.fig.goal = undefined;
    this.h.dismiss(this.fig, bye, wait);
  }
}

export class Host extends Shift<Plan> implements Probed {
  rounds: Rounds;
  doors: Doors;
  get rearWay() { return this.doors.way; }
  saved = 0;
  private sp = 0; private yaw0 = 0; private off = false; private look = 0; private hud = 0; private grace = 0;
  scene: Scene;
  private walker: Walker;
  private tapped = 0;

  constructor(s: Session, c: Setup<Plan>, v: Vehicle) {
    super(s, c, v);
    this.verb = 'ambulance';
    const cast = Scene.join(this as Shift<unknown>);
    const h = this, doors = (this.doors = new Doors(this as Shift<unknown>));
    this.scene = new Scene({
      sh: this as Shift<unknown>,
      make: (at, yaw, look, pose, role, name) => this.body(at, yaw, look, pose, role, name)?.fig ?? null,
      adopt: (f, was, role, name) => {
        const look = this.wearer(was, role, name);
        refit(f.ch, look, s.ctx.services.characters);
        this.enlist(look, role, name);
        const p = enrolled(f.ch), c = this.cast.get(look);
        if (p?.alive && c) { s.ctx.services.real?.person(f.ch, { activity: s.activity, role, ...(name ? { name } : {}) }); c.bound?.(p); }
      },
      wrap: (f) => new Live(this, f),
      jumping: () => this.probing,
    }, cast, c.plan.care);
    const w: World = {
      ahead: this.scene,
      sh: this as Shift<unknown>,
      me: () => s.here, car: () => this.here, yaw: () => this.ride.yaw, driving: () => this.driving,
      get time() { return s.time ?? 0; }, set time(t: number) { s.time = t; },
      unseen: (p) => !inView(s.ctx, p, 160) || h.probing,
      body: (at, yaw, look, pose, role, name) => this.body(at, yaw, look, pose, role, name),
      alight: (look, to, i) => { this.saved++; this.alight(look, to, i); },
      rise: doors.rise, charged: (dt) => doors.charged(dt), refund: () => doors.refund(),
      alightAll: (people, to) => {
        for (const q of people) { q.look = this.wearer(q.look, 'client', q.name); this.enlist(q.look, 'client', q.name); }
        const out = doors.way.alight(people.map((q) => ({ look: q.look, what: hurtWords(q.what) })), to.curb, (f, i) => this.scene.arrived(f, to, i, this.ride));
        if (out) { this.saved += people.length; this.cheer(to); }
        return out;
      },
      prop: () => {},
      mark: (id, at, label, icon, color, kind) => s.marker({ id, at, label, icon, kind: kind ?? 'medic', ...(color ? { color } : {}) }),
      say: (who, text, queue) => { if (queue && this.silence < 0) this.also(who, text); else this.say(who, text); },
      chat: (who, text) => this.chat(who, text),
      tell: (text, note, tone) => { this.panel.callout(text, TONES[tone], note); if (tone === 'bad') { this.panel.flash(BAD); this.touch('warn', 0.7, 200); } else if (tone === 'good') this.touch('checkpoint', 0.5); },
      sound: (n, vol) => this.sound(n, vol),
      pop: (at, col) => { this.pop(at, col); this.feel(0.3, 150); },
      award: (share, what, note) => this.award(this.c.pay * share, what, WARN, note),
      fail: (why) => s.fail(why),
      won: (score, bye) => this.won(score, bye),
    };
    keepPlanned('jobs-medic', c.plan.calls);
    this.rounds = new Rounds(w, c.plan, c.roads, c.level, c.rng, DEFS);
    this.walker = new Walker(this);
  }
  private probing = false;

  get aboard() { return this.rounds.aboard; }
  get loading() { return this.rounds.loading; }

  private cast = new Map<Appearance, Casting>();
  casting(_f: Figure, look: Appearance) { return this.cast.get(look); }
  private enlist(look: Appearance, role: Role, name?: string) {
    this.cast.set(look, { role, name, bound: (p) => { p.opts.judge = (o) => {
      if (o.cause !== 'vehicle' || !o.byPlayer) return false;
      const speed = Math.abs(o.speed ?? o.vehicle?.speed ?? this.ride.speed);
      this.rounds.clip(name ?? '', look, { speed: Number.isFinite(speed) ? speed : 7, force: o.force, down: !!(o.down || o.ko), nudge: weigh(o, false, undefined, this.ride) === 'nudge', again: o.count > 1, staff: role === 'ally' });
      return true;
    }; } });
  }

  private wearer(look: Appearance, role: Role, name?: string) {
    return stampLook(look, { role: name === 'Nurse' ? 'nurse' : role === 'client' ? 'patient' : 'helper', name }, this.s.ctx.services.characters);
  }
  override person(p: XZ, yaw: number, look: Appearance, anim: Anim = 'idle', or?: Anim): Figure | null {
    const k = this.cast.get(look), who = this.wearer(look, k?.role ?? 'client', k?.name);
    if (k) this.cast.set(who, k);
    const f = super.person(p, yaw, who, anim, or);
    wore(f?.ch, who);
    return f;
  }
  private body(at: XZ, yaw: number, look: Appearance, pose: Anim, role: Role, name?: string) {
    look = this.wearer(look, role, name);
    this.enlist(look, role, name);
    const f = this.person(at, yaw, look, pose, 'idle');
    return f ? new Live(this, f) : null;
  }

  rear(p: XZ): XZ {
    const back = -(this.ride.size.z / 2 + 0.6), a = local(this.here, this.ride.yaw, back, 0.5), b = local(this.here, this.ride.yaw, back, -0.5);
    return dist(a, p) < dist(b, p) ? a : b;
  }

  private cheer(to: Stop) {
    const n = this.scene.nurse(to.name);
    if (n) { n.face(this.here); n.play('clap', 'wave'); n.after(3, () => n.play('idle')); }
  }

  private alight(look: Appearance, to: Stop, i: number) {
    if (!i) this.cheer(to);
    this.later(i * 0.45 + 0.01, () => {
      const door = this.rear(to.curb), b = this.body(door, this.ride.yaw + Math.PI, look, 'idle', 'client');
      if (!b) return;
      const f = b.fig;
      f.leave(this.ride, () => this.scene.arrived(f, to, i, this.ride));
    });
  }

  dismiss(f: Figure | null | undefined, bye: Anim = 'wave', wait = 2.5) { if (f) this.scene.dismiss(f, bye, wait); }

  start() {
    this.ride.siren = true;
    this.action({ label: () => this.rounds.act()?.label() ?? '', ready: () => !!this.rounds.act(), run: () => this.rounds.act()?.run() });
    this.s.cleanup(() => { if (!this.rounds.over) this.rounds.stop(); if (!this.scene.closed) this.scene.close(false, this.doors.retire()); });
    this.rounds.start();
    this.scene.open(() => this.rounds.stage());
    this.show();
  }

  crashed(force: number) { this.rounds.crash(force); }

  private sense(dt: number) {
    const v = this.ride;
    if (dt <= 0) return;
    let a = (v.speed - this.sp) / dt, lat = (wrapAngle(v.yaw - this.yaw0) / dt) * v.speed;
    if (Math.abs(v.speed - this.sp) > 6) this.rounds.feel.hush(0.4);
    this.sp = v.speed; this.yaw0 = v.yaw;
    if (v.handling) { a = v.handling.accel; lat = v.handling.lateral; }
    if (v.speed < -0.5) a = -a;
    if ((this.look -= dt) <= 0) { this.look = 0.25; this.off = /grass|dirt|gravel|mud|mulch|soil|sand|field/.test(this.S.world?.surfaceAt(v.position.x, v.position.z, v.position.y) ?? 'asphalt'); }
    this.rounds.feel.tick(dt, v.speed, a, lat, this.off);
  }

  private recall = new Recall();
  parkedOff(dt: number) { this.recall.away(this.s.step, this.verb, dt); }
  private lastAt: XZ | null = null;
  tick(dt: number) {
    this.recall.back(this.s.step);
    const here = this.here;
    if (this.lastAt && dist(here, this.lastAt) > 40) { this.probing = true; this.rounds.dirty = true; }
    this.lastAt = here;
    this.sense(dt);
    if (this.rounds.loading && this.driving) this.still(dt);
    this.rounds.tick(dt);
    if (!this.rounds.over) this.scene.tick(dt, () => this.rounds.stage());
    this.probing = false;
    if (!this.s.live || this.closing) return;
    const f = this.rounds.focus;
    const back = !this.driving && !this.rounds.afoot, led = !this.driving && !f ? this.rounds.led : undefined;
    if (led) this.goal(`Walk ${led.name} back to the ambulance`, this.here);
    else if (back) this.goal('Get back in the ambulance', this.here);
    else if (this.rounds.loading && this.driving) {   }
    else if (f) this.goal(f.text, f.how === 'walk' && this.driving && dist(this.here, f.park) > 30 ? f.park : f.at);
    else if (!this.driving) this.goal('Get back in the ambulance', this.here);
    else if (!this.rounds.loading && !this.rounds.over) this.goal('Stand by for the next call');
    if ((this.hud -= dt) <= 0) { this.hud = 0.25; this.show(); }
  }

  settle(dt: number) {
    if (this.closing || (!this.driving && !this.afoot)) this.scene.cast.tend(dt);
    if (this.rounds.afoot) this.grace = 25 + dist(this.s.here, this.here) / 3;
    else if (this.driving) this.grace = 0; else this.grace -= dt;
    this.afoot = this.grace > 0 && !this.s.car;
  }

  private show() {
    const r = this.rounds;
    this.s.step.progress = `${r.results.length}/${this.L.calls.length} calls`;
    this.panel.bars(r.bars());
    this.panel.say(r.overshoot ? 'Brake to a stop in the ring' : r.hint());
    const last = r.open.some((c) => DEFS[c.spec.kind].slot === 'finale');
    this.music(last ? 0.7 : r.open.length > 1 ? 0.55 : 0.4);
  }

  private won(score: number, bye?: [string, string]) {
    this.holdEnd = true; this.ride.siren = false; this.show();
    const pct = (v: number) => `${Math.round(v * 100)}%`;
    const rs = this.rounds.results, mean = rs.reduce((t, r) => t + r.score * r.weight, 0) / (rs.reduce((t, r) => t + r.weight, 0) || 1);
    judged(this.s, [{ label: 'Care given', v: mean, best: 1, step: 0.02, show: pct, aim: (v) => `${pct(v)}+` }], ([m]) => shiftScore(m), score);
    this.finish(`${rs.length} ${rs.length === 1 ? 'call' : 'calls'} handled`, bye ?? [WHO, this.any(CLOSERS)], score, payShare(score), 2.2);
  }

  giveUp() { this.doors.callOff(); if (!this.rounds.over) this.rounds.stop(); }

  retire(won = true) {
    if (!won) { this.s.say = () => {}; this.giveUp(); }
    ended(this.c.roads, this.L, won);
    this.scene.close(won, this.doors.retire());
  }

  paint() {
    if (this.closing) return;
    const r = this.rounds, me = this.s.here;
    for (const t of r.tasks) {
      const main = t === r.focus;
      if (!main && !t.dest && dist(t.at, me) > 220) continue;
      const col = t.color ?? this.s.color, icon: Icon = t.icon;
      if (t.how === 'walk') {
        if (main && this.driving && dist(this.here, t.park) > 30) this.beacon(t.key, t.park, 4.5, col, icon);
        else this.beacon(t.key, t.at, Math.max(1.6, t.radius * 0.7), col, icon, main);
      } else this.beacon(t.key, t.at, main ? 4.5 : 3.5, col, icon, main);
    }
    if (!this.driving && !r.afoot) this.cue('back', this.here);
  }

  pilot(): PilotHint {
    const halt = (keys: string[] = [], moment?: string): PilotHint => ({ goal: this.here, stop: true, keys, moment });
    if (this.closing) return halt();
    this.rounds.piloted = true;
    const a = this.rounds.advise(), keys: string[] = [];
    const now = this.s.elapsed;
    if (a.press && now - this.tapped > 1) { this.tapped = now; keys.push('KeyE'); }
    const f = this.rounds.focus, moment = f?.call && dist(this.s.here, f.at) < (f.how === 'walk' ? 14 : 26) ? `${f.call.spec.kind}${f.dest ? '-drop' : ''}` : undefined;
    if (!this.driving) return { handled: true, keys: this.walker.keys(a.walk, !!a.wait && !a.walk), moment };
    if (a.walk) return halt(this.walker.leave(), moment);
    if (a.wait || !a.to) return halt(keys, moment);
    return { goal: a.to, cruise: a.cruise ?? 20, stop: a.stop ?? true, gentle: a.gentle, keys, moment };
  }

  probe() {
    const c = this.rounds.open[0];
    if (!c) return;
    const s = c.spec.stop, p = local(s.lane, s.yaw, -20);
    this.probing = true;
    this.S.traffic?.clear?.(p[0], p[1], 20);
    this.ride.place(p[0], this.S.world.groundY(p[0], p[1]) + 0.1, p[1], s.yaw, 0);
  }
  probeFail() { this.s.fail('Another crew scooped up your patients'); }
}
