import { personaFor, personLook, spawned } from '../persona.ts';
import type { Object3D } from 'three/webgpu';
import type { XZ } from '../../../core/data.ts';
import type { V3 } from '../../../core/physics.ts';
import { decideGender, type Anim } from '../../characters/api.ts';
import type { CueName } from '../../feedback/api.ts';
import type { Actor } from '../../pedestrians/api.ts';
import type { Markers } from '../fx.ts';
import { dist, type Path } from '../graph.ts';
import type { GaugePanel } from '../packs.ts';
import { quipOf, type Person, type Stage } from '../packs/errands/stage.ts';
import { kit } from '../plan.ts';
import { canToss, clears, FANS_REACH, findStretch, GRAB, HOP_GAP, HOPS, rotation, segDist, sprintTime, Streak, sweetToss, tossArc, offPath, RUNOUT, type MomentKind } from './expressrules.ts';

export interface Door { i: number; who: Person; spec: { name: string }; hue: string; done: boolean; late: boolean }
export interface Courier extends Stage {
  stops: Door[]; taken: boolean; focus: number; tips: number;
  waits(q: Door): boolean;
  deliver(q: Door): void;
}

const GOLD = '#ffc94a';
const ASK = ['Toss it! I’ve got hands!', 'Don’t stop, throw it!', 'I’m open! Over here!', 'Lob it to me!'];
const CAUGHT = ['Nice arm! Tryouts are Tuesday.', 'One-handed! Did anyone see that?', 'What a catch. By me. Mostly me.', 'Special delivery, literally.'];
const GRABS = ['Can you post this?', 'Mail carrier! Take this one!', 'Outgoing! Catch!'];
const GRABBED = ['You’re a lifesaver!', 'Smooth!', 'Tell them it’s from me!'];
const FAN_CALL = ['Ring that bell!', 'Go, mail, go!', 'Give us a ding!'];
const FAN_CHEER = ['WOOO!', 'That’s our courier!', 'Mail legend!'];
const PRAISE = ['Word of your riding is getting around.', 'The whole campus is watching. No pressure.', 'Keep that streak going!'];

interface Hurdle { at: XZ; s: number; o: Object3D; state: 'up' | 'hit' | 'miss' }
interface Moment {
  kind: MomentKind; way: Path; from: number; to: number; door: number; at: XZ; yaw: number;
  cast: Actor[]; props: Object3D[]; hurdles: Hurdle[];
  state: 'wait' | 'live' | 'done'; t: number; limit: number; called: boolean; off: () => void;
}

const xz = (v: V3): XZ => [v.x, v.z];

export class Express {
  private r: Courier;
  private round: number;
  streak = new Streak();
  tosses = 0; laid = 0; won = 0;
  moment: Moment | null = null;
  aim: Door | null = null;
  private flying: Door | null = null;
  private tag = '';
  private used: MomentKind[] = [];
  private again = -1;
  private back: Door | null = null;
  private served = new Set<number>();
  private asked = new Set<number>();
  private everyone: Actor[] = [];
  private crowd: Actor[] = [];
  private crowdFor = -1;
  private hopAt = -9; private clock = 0; private look = 0; private prev: XZ;
  private bursts: { at: XZ; c: string }[] = [];
  private trail: [number, number][] = [];

  constructor(r: Courier, round: number) {
    this.r = r; this.round = round; this.prev = r.here;
    const s = r.s;
    s.prompt({ label: () => this.label(), at: null, reach: false, enabled: () => !!this.label(), run: () => this.act() });
    s.prompt({ label: 'Ring for the fans', action: 'horn', at: null, reach: false, enabled: () => this.fansNear(), run: () => this.ring() });
    s.on('vehicle:horn', (e) => { if (e.vehicle === s.car) this.ring(); });
    s.on('vehicle:hop', (e) => { if (e.vehicle === s.car) this.hopAt = this.clock; });
    s.on('vehicle:fall', (e) => { if (!e.up && this.r.taken && this.streak.drop()) s.hud.toast('Streak lost', 1.6); });
    s.cleanup(() => { for (const a of this.everyone) a.remove(); });
  }

  private get ride() { return this.r.riding ? this.r.s.ctx.services.vehicles?.ride : null; }
  private open(q: Door) { return !q.done && !this.r.waits(q); }
  private get left() { return this.r.stops.filter((q) => !q.done); }
  private cue(name: CueName, at: V3, strength = 0.5, color = GOLD) { this.r.s.ctx.services.feedback?.cue?.(name, { strength, at, color, skip: ['sound', 'gesture'] }); }

  private label() {
    if (this.aim) return `Toss it to ${this.aim.spec.name}`;
    return this.grabNear() ? 'Catch the outgoing mail' : '';
  }
  private act() { if (this.aim) this.toss(this.aim); else if (this.grabNear()) this.grab(); }

  private findAim() {
    const r = this.r, v = r.s.car, ride = this.ride;
    if (!r.taken || !v || !r.riding || ride?.fallen) return null;
    let best: Door | null = null;
    for (const q of r.stops) {
      if (!this.open(q) || q.late) continue;
      const d = q.who.gap;
      if (d > 30) continue;
      const [x, z] = q.who.at, [mx, mz] = r.here, vel = r.P.velocity;
      const closing = (vel.x * (x - mx) + vel.z * (z - mz)) / (d || 1);
      if (canToss(d, v.speed, closing) && (!best || d < best.who.gap)) best = q;
    }
    return best && r.sites.clearLine(r.here, best.who.at) && !r.sites.fenced(r.here, best.who.at) ? best : null;
  }

  private toss(q: Door) {
    const r = this.r, d = q.who.gap, sweet = sweetToss(d), { len, arc } = tossArc(d);
    this.aim = null; this.tosses++;
    this.flying = q;
    this.reward(sweet ? 'Perfect toss' : 'Fly-by toss', sweet ? 4 : 2);
    q.who.face(); q.who.act('catch');
    const o = r.props.parcel(); o.scale.setScalar(1.5);
    r.sound('swing', 0.9); r.sound('whoosh', 0.5, undefined, 1.3);
    r.fly(o, this.shoulder(), () => this.handsOf(q.who.body), len, arc, false, () => {
      r.sound('pickup', 0.9); r.sound('ooh', 0.4);
      this.cue('trick', q.who.body, 0.6, q.hue);
      this.bursts.push({ at: q.who.at, c: q.hue });
      q.who.say(quipOf(CAUGHT));
    });
    r.deliver(q);
    this.flying = null; this.tag = '';
  }
  said(line: string, tip: number) { return this.tag ? this.tag.replace('$', `$${tip + this.extra}`) : line; }
  private extra = 0;
  private shoulder(): V3 { const p = this.r.P.position; return { x: p.x, y: p.y + 1.5, z: p.z }; }
  private handsOf(b: V3): V3 { return { x: b.x, y: b.y + 1.35, z: b.z }; }

  pass(o: Object3D, p: Person, take = false) {
    if (!take && this.flying?.who === p) { o.removeFromParent(); this.back = this.flying; return; }
    if (take && this.back?.who === p) {
      this.back = null; p.face(); p.act('throw');
      const { len, arc } = tossArc(Math.min(25, p.gap));
      this.r.fly(o, this.handsOf(p.body), () => this.shoulder(), len, arc, false, () => this.r.sound('pickup', 0.8));
      return;
    }
    if (!take) this.back = null;
    this.r.pass(o, p, take);
  }

  private reward(what: string, base: number) {
    const r = this.r, tip = this.streak.hit(base), n = this.streak.n, st = r.s.ctx.state;
    r.tips += tip;
    st.stamina = Math.min(100, st.stamina + 25);
    r.sound('coins', 0.5, undefined, 1 + Math.min(n, 6) * 0.06);
    if (n >= 2) this.cue('combo', r.P.position, Math.min(1, 0.3 + n * 0.1)); else r.rumble(0.25, 90);
    const line = `${what}${n >= 2 ? ` · streak ×${n}` : ''} · +$`;
    if (this.flying) { this.tag = line; this.extra = tip; } else r.s.hud.toast(line + tip, 2);
    if (n === 4) r.quip('streak', 'Text from Odalys', PRAISE);
  }

  private person(at: XZ, face: XZ, anim: Anim, k: number, role = 'student'): Actor | null {
    const { pedestrians: peds, characters } = this.r.s.ctx.services, seed = 3100 + this.everyone.length * 13 + k;
    const gender = decideGender({ role, seed }), { name } = personaFor({ gender, role, seed });
    const look = personLook(this.r.cast(seed, gender, 'young', name, role), { gender, role, name, seed }, characters);
    let a: Actor | null = null;
    try { a = peds?.spawnActor?.(at, kit.yawTo(at, face), { ...spawned(look, name), gender: look.gender, role: look.role, anim, greet: false, invulnerable: true, crime: false, indoor: false }) ?? null; } catch { a = null; }
    if (a) { a.play(anim); this.everyone.push(a); }
    return a;
  }
  private send(a: Actor, delay: number) {
    const i = this.everyone.indexOf(a);
    if (i >= 0) this.everyone.splice(i, 1);
    if (a.dismiss) void a.dismiss({ delay }); else a.remove();
  }
  private verge(way: Path, s: number, side: number, d = 3.2): XZ | null {
    const c = way.sample(s).at, sites = this.r.sites;
    for (const k of [side, -side]) for (const off of [d, d + 1, d + 2]) {
      const p = offPath(way, s, k * off);
      if (!sites.blocked(p, 0.7) && !sites.onRoadway(p) && sites.clearLine(c, p) && !sites.fenced(c, p)) return p;
    }
    return null;
  }

  private lay() {
    const r = this.r, q = r.stops[r.focus];
    if (!q || !this.open(q) || q.late || !this.ride) return;
    const second = this.again === q.i;
    if (this.served.has(q.i) && !second) return;
    this.served.add(q.i); this.again = -1;
    const way = r.route(r.here, q.who.at, true), sites = r.sites;
    const kinds = rotation(this.laid, this.round, this.ride.kind !== 'moped', this.used);
    const fits = (p: XZ) => !sites.onRoadway(p) && !sites.blocked(p, 0.5);
    const split = !second && way.length > 260;
    for (let i = 0; i < kinds.length; i++) {
      const f = (split && findStretch(way, 0, [kinds[i]], fits, way.length / 2 + 10)) || findStretch(way, 0, [kinds[i]], fits, way.length - RUNOUT);
      if (!f) continue;
      const mid = (f.from + f.to) / 2, c = way.sample(mid), yaw = Math.atan2(-c.dx, -c.dz);
      const m: Moment = { ...f, way, door: q.i, at: c.at, yaw, cast: [], props: [], hurdles: [], state: 'wait', t: 0, limit: 0, called: false, off: () => {} };
      if (!this.stage(m, mid)) { this.clear(m, true); continue; }
      m.off = r.s.marker({ id: 'errands-mail-moment', at: m.at, kind: 'stop', icon: 'star', label: NAMES[m.kind], color: GOLD });
      this.moment = m; this.laid++; this.used.push(m.kind);
      if (split && f.to < way.length / 2 + 10) this.again = q.i;
      return;
    }
  }
  private stage(m: Moment, mid: number) {
    const r = this.r, side = this.laid % 2 ? 1 : -1, back = m.way.sample(mid - 15).at;
    switch (m.kind) {
      case 'grab': {
        const p = this.verge(m.way, mid, side), a = p && this.person(p, back, 'wave', 1);
        if (!a) return false;
        m.cast.push(a); m.at = p!;
        const o = letter(r); o.scale.setScalar(1.5); m.props.push(o);
        return true;
      }
      case 'fans': {
        for (const [k, ds] of [[side, -2], [side, 1.5], [-side, 0]] as const) {
          const p = this.verge(m.way, mid + ds, k, 3.6);
          if (!p || m.cast.some((a) => dist(xz(a.position), p) < 1.5)) continue;
          const a = this.person(p, m.at, 'clap', k + 2, 'fan');
          if (a) m.cast.push(a);
        }
        return m.cast.length >= 2;
      }
      case 'hops':
        for (let i = 0; i < HOPS; i++) {
          const s = m.from + 4 + i * HOP_GAP, c = m.way.sample(s), o = r.place(hurdle(r), c.at, Math.atan2(-c.dx, -c.dz));
          m.hurdles.push({ at: c.at, s, o, state: 'up' }); m.props.push(o);
        }
        m.at = m.hurdles[0].at;
        return true;
      case 'sprint': {
        m.at = m.way.sample(m.from).at;
        m.limit = sprintTime(m.to - m.from, this.ride?.cruise, this.ride?.sprint);
        this.trail = [];
        for (let s = m.from; s <= m.to; s += 3) this.trail.push(m.way.sample(s).at as [number, number]);
        const p = this.verge(m.way, m.to, side), a = p && this.person(p, m.at, 'hands_on_hips', 3, 'fan');
        if (a) m.cast.push(a);
        return true;
      }
      default: { const never: never = m.kind; return never; }
    }
  }
  private clear(m: Moment, now = false) {
    m.off(); m.state = 'done';
    for (const o of m.props) if (o.parent) { if (now) o.removeFromParent(); else this.r.vanish(o); }
    for (const a of m.cast) this.send(a, now ? 0 : 2.5);
    if (this.moment === m) this.moment = null;
  }
  private finish(m: Moment, what: string, base: number) {
    this.won++; this.reward(what, base); this.bursts.push({ at: this.r.here, c: GOLD });
    this.cue('checkpoint', this.r.P.position, 0.5);
    this.clear(m);
  }

  private grabNear() {
    const m = this.moment, v = this.r.s.car;
    return !!m && m.kind === 'grab' && !!v && !!this.ride && !this.ride.fallen && v.speed >= GRAB.speed && dist(m.at, this.r.here) < GRAB.reach;
  }
  private grab() {
    const m = this.moment!, a = m.cast[0], o = m.props[0], r = this.r;
    m.props = [];
    a.face(r.here); a.play('throw'); a.say(quipOf(GRABBED));
    r.sound('paper', 1); r.sound('swing', 0.7, undefined, 1.2);
    r.fly(o, { x: o.position.x, y: o.position.y, z: o.position.z }, () => this.shoulder(), 0.4, 0.7, false, () => r.sound('pickup', 0.8));
    this.finish(m, 'Outgoing mail caught', 3);
  }
  private fansNear() { const m = this.moment; return !!m && m.kind === 'fans' && !!this.ride && dist(m.at, this.r.here) < FANS_REACH; }
  private ring() {
    if (!this.fansNear()) return;
    const m = this.moment!;
    m.cast.forEach((a, i) => { a.face(this.r.here); a.play(i % 2 ? 'cheer_jump' : 'cheer'); if (!i) a.say(quipOf(FAN_CHEER)); });
    this.r.sound('cheer', 0.6); this.r.sound('applause', 0.4);
    this.r.fx('confetti', { x: m.at[0], y: this.r.P.position.y + 2.5, z: m.at[1] }, { count: 30 });
    this.finish(m, 'Crowd pleaser', 3);
  }

  private play(m: Moment, dt: number) {
    const r = this.r, me = r.here, on = m.way.project(me, m.from - 60, m.to + 30), d = dist(me, m.at);
    if (r.focus !== m.door && m.state === 'wait' && d > 40) { this.clear(m, d > 70); return; }
    if (!m.called && d < 32) {
      m.called = true;
      const a = m.cast[0];
      if (m.kind === 'grab') a.say(quipOf(GRABS));
      if (m.kind === 'fans') { a.say(quipOf(FAN_CALL)); for (const f of m.cast) f.play('cheer'); }
      r.sound('ping', 0.5);
    }
    const passed = on.s > m.to + 8 && on.d < 15;
    switch (m.kind) {
      case 'grab': {
        const a = m.cast[0], b = a.position, o = m.props[0];
        o.position.set(b.x, b.y + 4.2 + Math.sin(this.clock * 5) * 0.1, b.z); o.rotation.y = this.clock * 2.5;
        if (passed || (m.called && d > 45)) this.clear(m);
        return;
      }
      case 'fans': if (passed || (m.called && d > 45)) this.clear(m); return;
      case 'hops': {
        for (const h of m.hurdles) {
          if (h.state !== 'up' || on.s < h.s) continue;
          if (segDist(h.at, this.prev, me) > 3.5) { h.state = 'miss'; continue; }
          m.state = 'live';
          if (clears(!!this.ride?.hopping, this.clock - this.hopAt)) {
            h.state = 'hit'; r.sound('checkpoint', 0.5, undefined, 1 + m.hurdles.indexOf(h) * 0.12);
            this.bursts.push({ at: h.at, c: GOLD }); this.cue('trick', r.P.position, 0.4);
          } else { h.state = 'miss'; r.sound('impact_soft', 0.6); }
          r.vanish(h.o);
        }
        if (m.hurdles.every((h) => h.state !== 'up') || passed) {
          const n = m.hurdles.filter((h) => h.state === 'hit').length;
          if (n >= 2) this.finish(m, n === HOPS ? 'Clean hops' : `${n} of ${HOPS} hops`, n + 1);
          else { if (n) r.s.hud.toast(`Only ${n} of ${HOPS} hops`, 1.6); this.clear(m); }
        } else if (m.called && d > 90) this.clear(m, true);
        return;
      }
      case 'sprint':
        if (m.state === 'wait') {
          if (segDist(m.at, this.prev, me) < 4 && this.ride) { m.state = 'live'; r.sound('go', 0.6); this.cue('go', r.P.position, 0.5); r.s.ctx.state.stamina = Math.max(r.s.ctx.state.stamina, 60); }
          else if (passed || (m.called && d > 50)) this.clear(m);
          return;
        }
        m.t += dt;
        if (on.s >= m.to && on.d < 8) { for (const a of m.cast) { a.play('cheer_jump'); a.say('Express!'); } this.finish(m, 'Express sprint', 4); }
        else if (m.t > m.limit || on.d > 15) { r.s.hud.toast('Express time ran out', 1.6); this.clear(m); }
        return;
      default: { const never: never = m.kind; return never; }
    }
  }

  private gather() {
    const left = this.left;
    if (left.length !== 1 || this.crowdFor >= 0) return;
    const q = left[0];
    this.crowdFor = q.i;
    if (q.late || q.who.gap < 60) return;
    const c = q.who.at, yaw = kit.yawTo(c, this.r.here);
    for (const k of [-1.3, 1.3, 2.4, -2.4]) {
      const p: XZ = [c[0] - Math.sin(yaw + k) * 3.2, c[1] - Math.cos(yaw + k) * 3.2], s = this.r.sites;
      if (s.blocked(p, 0.7) || s.onRoadway(p) || !s.clearLine(c, p) || s.fenced(c, p)) continue;
      const a = this.person(p, c, 'idle', 5);
      if (a) this.crowd.push(a);
      if (this.crowd.length === 3) break;
    }
  }
  private sendOff() {
    const q = this.r.stops[this.crowdFor];
    if (!q || !this.crowd.length) return;
    if (!q.done) {
      if (q.late) { for (const a of this.crowd) this.send(a, 0); this.crowd = []; }
      else if (q.who.gap < 35 && this.crowd[0].state !== 'removed' && !this.asked.has(-1)) { this.asked.add(-1); for (const a of this.crowd) { a.face(this.r.here); a.play('clap'); } }
      return;
    }
    this.r.sound('applause', 0.6); this.r.sound('cheer', 0.5);
    this.crowd.forEach((a, i) => { a.face(this.r.here); a.play(i % 2 ? 'cheer' : 'cheer_jump'); this.r.fx('confetti', { x: a.position.x, y: a.position.y + 2.4, z: a.position.z }, { count: 24 }); this.send(a, 4 + i); });
    this.crowd[0].say(this.streak.best >= 4 ? 'What a run!' : 'Hooray for the mail!');
    this.crowd = [];
  }

  tick(dt: number) {
    const r = this.r;
    this.clock += dt;
    if (!r.taken) return;
    this.aim = this.findAim();
    this.sendOff();
    if (!this.left.length) { if (this.moment) this.clear(this.moment); return; }
    if (this.moment) this.play(this.moment, dt);
    this.prev = r.here;
    if ((this.look -= dt) > 0) return;
    this.look = 0.3;
    this.gather();
    if (!this.moment && this.ride && r.speed > 3) this.lay();
    for (const q of r.stops) if (this.open(q) && !q.late && this.ride && q.who.gap < 28 && r.speed > 6 && !this.asked.has(q.i)) { this.asked.add(q.i); q.who.say(quipOf(ASK)); }
  }

  get hopping() { return this.moment?.kind === 'hops'; }
  get guides() { return !!this.moment && this.moment.door === this.r.focus; }

  panel(p: GaugePanel) {
    const m = this.moment, pad = this.r.s.ctx.input.usingPad, n = this.streak.n;
    if (n >= 2) p.line = `Tips $${this.r.tips} · streak ×${n}`;
    if (!m || this.r.blocked()) return;
    const d = Math.round(dist(m.at, this.r.here));
    if (m.state === 'wait' && d > 90) return;
    const key = { use: pad ? 'X' : 'E', hop: pad ? 'A' : 'Space', bell: pad ? 'LS' : 'H', run: pad ? 'B' : 'Shift' };
    switch (m.kind) {
      case 'grab': p.note = `Outgoing mail ahead · catch it with ${key.use}`; break;
      case 'fans': p.note = `Fans ahead · ring the bell (${key.bell})`; break;
      case 'hops': p.note = m.state === 'live' ? `Hops ${m.hurdles.filter((h) => h.state === 'hit').length}/${HOPS}` : `Hurdles ahead · hop with ${key.hop}`; break;
      case 'sprint': p.note = m.state === 'live' ? `Express sprint · ${Math.max(0, m.limit - m.t).toFixed(1)} s` : `Express stretch ahead · sprint with ${key.run}`; break;
      default: { const never: never = m.kind; return never; }
    }
  }
  note(base: string) { return this.streak.best >= 3 ? `${base} · best streak ×${this.streak.best}` : base; }

  view(fx: Markers) {
    for (const b of this.bursts.splice(0)) { const g = this.r.s.ground(b.at, 1.2); fx.burst(g.x, g.y, g.z, b.c); }
    const m = this.moment;
    if (!m) return;
    switch (m.kind) {
      case 'grab': fx.beacon(m.at[0], m.at[1], 1.6, GOLD, 'delivery', false); break;
      case 'fans': fx.beacon(m.at[0], m.at[1], 3, GOLD, 'intro', false); break;
      case 'hops': for (const h of m.hurdles) if (h.state === 'up') fx.cue(h.at[0], h.at[1], GOLD, 'dash'); break;
      case 'sprint': {
        const end = m.way.sample(m.to).at;
        if (m.state === 'wait') fx.gate(m.at[0], m.at[1], m.yaw, 4, GOLD, 'next', 0);
        fx.gate(end[0], end[1], m.yaw, 4, GOLD, m.state === 'live' ? 'finish' : 'after', 0);
        fx.guide(this.trail, GOLD, 1.1);
        break;
      }
      default: { const never: never = m.kind; return never; }
    }
  }
}

const NAMES: Record<MomentKind, string> = { grab: 'Outgoing mail', fans: 'Cheering fans', hops: 'Hop hurdles', sprint: 'Express stretch' };

const letter = (r: Stage) => r.props.make('ncol2-letter', (p) => {
  p.box(0xfaf6ea, 0, 0, 0, 0.62, 0.42, 0.05);
  p.box(0xe8550a, 0.19, 0.1, 0, 0.13, 0.13, 0.07);
  for (const y of [-0.04, -0.11]) p.box(0x27466e, -0.08, y, 0, 0.3, 0.03, 0.07);
}, true);

const hurdle = (r: Stage) => r.props.make('ncol2-hurdle', (p) => {
  for (const s of [-1, 1]) { p.box(0x24272c, s * 1.5, 0.03, 0, 0.4, 0.06, 0.4); p.cyl(0xff6a13, s * 1.5, 0.05, 0, 0.16, 0.6, 0.03); p.cyl(0xffffff, s * 1.5, 0.3, 0, 0.115, 0.1, 0.095); }
  for (let i = 0; i < 6; i++) p.rod(i % 2 ? 0xffc531 : 0x27466e, [-1.35 + i * 0.45, 0.22, 0], [-0.9 + i * 0.45, 0.22, 0], 0.07);
  p.box(0xffc531, 0, 0.03, -1.6, 2.4, 0.02, 0.25);
}, true);
