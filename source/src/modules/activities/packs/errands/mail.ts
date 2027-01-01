import type { Object3D } from 'three/webgpu';
import type { XZ } from '../../../../core/data.ts';
import { wrapAngle } from '../../../../core/geo.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import type { Markers } from '../../fx.ts';
import { dist, type Path } from '../../graph.ts';
import { Express } from '../../ncol2/express.ts';
import { lengthOf } from '../../missions/course.ts';
import type { GaugePanel, Session } from '../../packs.ts';
import { kit, type Plan } from '../../plan.ts';
import { rngFrom, type Site } from '../../sites.ts';
import { clock } from '../../store.ts';
import type { Ground } from './places.ts';
import { residentRole, residents } from './look.ts';
import { mailScore, planMail, shuffle, tipShare, type MailPlan } from './rules.ts';
import { quipOf, Stage, staged, type Person } from './stage.ts';

export const CLERK = 'Odalys';
export const PEOPLE = [
  { name: 'Wren', age: 'grown', what: 'Emergency sweater', nudge: 'Lecture hall AC is arctic again. Hurry with my sweater!', thanks: 'My sweater! It’s summer out and an ice age in.' },
  { name: 'Tomasz', age: 'young', what: 'Bulk cup noodles', nudge: 'I can smell those noodles from here. Probably.', thanks: 'Forty-eight cups. This is my whole personality now.' },
  { name: 'Imani', age: 'grown', what: 'Singing cactus', nudge: 'Don’t jostle the cactus. It has opinions.', thanks: 'Bernard! You’re home. I mean, the specimen is home.' },
  { name: 'Felix', age: 'grown', what: 'Giant foam finger', nudge: 'Bring the finger. My office hours need authority.', thanks: 'At last, a finger worthy of my recommendations.' },
  { name: 'Sunita', age: 'young', what: 'Hammock for six', nudge: 'Six of us are lying on the ground, waiting.', thanks: 'Our hammock! Now we just need two very strong trees.' },
  { name: 'Callum', age: 'young', what: 'Travel tuba', nudge: 'Is the tuba okay? Hum to it if it’s nervous.', thanks: 'Behold, the world’s most portable tuba. Ish.' },
  { name: 'Bao', age: 'young', what: 'Robot elbows', nudge: 'My robot keeps trying to wave with its knees.', thanks: 'Elbows! Now it can finally do the macarena.' },
  { name: 'Rosa', age: 'young', what: 'Mystery gourd', nudge: 'Whatever you do, don’t ask what’s in the gourd.', thanks: 'The gourd arrives! I also don’t know why I ordered it.' },
] as const;
const RELAYS = [
  { what: 'Lucky stapler', short: 'stapler', pass: 'It’s never jammed. Guard it with your life.', thanks: 'The lucky stapler! My group project lives again.' },
  { what: 'Spare charger', short: 'charger', pass: 'I want it back this time!', thanks: 'The charger! I’ve been at 2% since breakfast.' },
  { what: 'Club scepter', short: 'scepter', pass: 'Heads up, the glitter gets everywhere.', thanks: 'The club scepter! By its power I adjourn this meeting.' },
  { what: 'Secret salsa', short: 'salsa', pass: 'Don’t sniff it directly.', thanks: 'The secret salsa! You couldn’t handle the secret.' },
];
const HELLO = ['Hey! Over here!', 'Is it parcel o’clock?', 'Is that mine?', 'Yoo-hoo!'];
const LATE = ['I’d started composing a sad poem about you.', 'Finally. My feet have taken root.', 'Late, but I’ll allow it. Barely.'];
const FAST = ['delivered early', 'zipped over', 'right on cue'];
const WOVEN = ['Weave like that and they’ll name a sidewalk after you.', 'Smooth moves! The parcels felt nothing.', 'Threaded right through. Fancy!'];
const HOPS = ['Nice hop! The parcels screamed a little.', 'Why hop? …Never mind, that looked cool.', 'Airmail. Very fancy.'];
const FELL = ['That parcel didn’t say “fragile,” thank goodness.', 'Walk it off. Actually, ride it off.'];
const OPENERS = ['Fresh batch of deeply questionable parcels!', 'The mail must go through. Even this mail.'];
const HUES = ['#f0a35e', '#7fd1ae', '#c79bf2', '#f48fb1'], RELAY = '#5aa9ff';

interface Spec { n: number; post: XZ; stops: Site[]; mail: MailPlan; crew: (typeof PEOPLE)[number][]; reward: number; away: XZ }
interface Stop { i: number; who: Person; spec: Spec['crew'][number]; site: Site; what: string; hue: string; due: number; done: boolean; late: boolean; greeted: boolean; nudged?: boolean; warned: boolean; off: () => void; home: XZ }

class Round extends Stage {
  m: Spec;
  clerk!: Person;
  bike: Vehicle | null = null;
  stops: Stop[] = [];
  taken = false; over = false;
  t = 0; focus = 0; onTime = 0; tips = 0;
  private lock = 0; private pick = 0; private leanTo = -1; private leaning = 0;
  private panel?: GaugePanel;
  private bag?: Object3D; private load = 0; private lean = 0; private bob = 0;
  private way?: Path; private wayFor = -1; private wayAt = 0; private rode = false;
  bypass = false;
  private relay = RELAYS[0]; private tricks = 0; private trickAt = -9;
  express: Express;
  constructor(s: Session, m: Spec) { super(s); this.m = m; this.express = new Express(this, m.n); }

  begin() {
    const { m } = this, yaw = kit.yawTo(m.post, m.stops[m.mail.seq[0]].at);
    this.clerk = this.greeter(CLERK, this.cast(51, undefined, 'grown', CLERK));
    const c = this.clerk.at, side = kit.yawTo(this.here, c);
    this.place(this.props.mailCart(), this.beside(c, 1.4, side + 1.57), side + 1.57);
    if (!this.riding) {
      const vs = this.s.ctx.services.vehicles;
      this.bike = this.lend('bike', this.beside(this.here, 3.5, side - 1.1), yaw, { color: '#27466e', driver: 'none', label: 'Mail bike' });
      const v = this.bike;
      if (v) { vs.setDamageRules?.(v, { floor: 60 }); this.s.cleanup(() => { if (vs.all.includes(v)) vs.setDamageRules?.(v, null); }); }
    }
    this.relay = RELAYS[Math.max(0, PEOPLE.indexOf(m.crew[0])) % RELAYS.length];
    this.stops = m.stops.map((site, i) => {
      const spec = m.crew[i], relay = m.mail.relay?.[1] === i;
      const who = this.person(spec.name, this.onWay(site.at), this.cast(700 + PEOPLE.indexOf(spec) * 31, undefined, spec.age, spec.name, residentRole(spec.name, site.name)), 'phone', m.post);
      const what = relay ? this.relay.what : spec.what, hue = relay ? RELAY : HUES[i], mine = () => who.at;
      const q: Stop = { i, who, spec, site, what, hue, due: m.mail.due[i], done: false, late: false, greeted: false, warned: false, home: who.at, off: this.s.marker({ id: `errands-mail-${i}`, at: mine, kind: 'parcel', icon: spec.name[0], label: `${what} for ${spec.name}`, color: hue }) };
      const open = () => this.taken && !q.done;
      const label = () => (this.waits(q) ? `Ask ${spec.name} about the ${this.relay.short}` : `Hand over: ${what}`);
      this.offer(label, who, 3.4, () => this.deliver(q), () => open() && !this.s.car);
      this.offer(label, who, 6.5, () => this.deliver(q), () => open() && !!this.s.car, { mounted: true });
      return q;
    });
    this.offer('Grab the parcels', this.clerk, 3.8, () => this.take(), () => !this.taken, { mounted: true });
    this.s.cleanup(() => this.bag?.removeFromParent());
    const live = (v: Vehicle) => this.taken && v === this.s.car && this.left.length > 0;
    this.s.on('vehicle:weave', (e) => { if (live(e.vehicle) && e.chain >= 2) this.trick(`Smooth weave ×${e.chain}`, WOVEN); });
    this.s.on('vehicle:hop', (e) => { if (live(e.vehicle) && e.vehicle.speed > 5 && !this.express.hopping) this.trick('Airmail!', HOPS); });
    this.s.on('vehicle:fall', (e) => { if (e.up && this.taken && this.left.length) this.quip('fell', `Text from ${CLERK}`, FELL, 30); });
    this.tell(CLERK, this.s.completions(this.s.activity.id) && !this.s.retried ? 'You again! The parcels missed you.' : quipOf(OPENERS));
  }
  private trick(what: string, lines: readonly string[]) {
    if (this.tricks >= 5 || this.t - this.trickAt < 8) return;
    this.tricks++; this.trickAt = this.t; this.tips += 2;
    this.sound('coins', 0.4); this.rumble(0.2, 80);
    this.s.hud.toast(`${what} · +$2 tip`, 1.8);
    if (this.tricks % 2) this.quip('trick', `Text from ${CLERK}`, lines, 15);
  }

  waits(q: Stop) { const r = this.m.mail.relay; return !!r && r[1] === q.i && !this.stops[r[0]].done; }
  open() { return this.m.mail.seq.map((i) => this.stops[i]).filter((q) => !q.done); }
  get left() { return this.stops.filter((q) => !q.done); }
  reach() { return this.s.car ? 5 : 2.7; }

  private take() {
    this.taken = true;
    this.pass(this.props.parcel(), this.clerk, true);
    this.clerk.stop(); this.clerk.idle('idle');
    const { mail } = this.m, r = mail.relay, u = this.stops[mail.urgent];
    this.focus = mail.seq[0]; this.lock = 6;
    this.panel = this.gauges('Mail round', ...mail.seq.map((i) => this.name(this.stops[i])));
    this.after(0.4, () => this.rebag());
    const ride = this.bike && !this.s.car ? `Grab the mail bike (${this.key('vehicle')}). ` : '';
    this.tell(CLERK, `${ride}Weird parcels, tight clocks. Beat them for tips!`, true);
    if (r) this.tell(CLERK, `${this.stops[r[0]].spec.name} has ${this.stops[r[1]].spec.name}’s ${this.relay.short}, so go to ${this.stops[r[0]].spec.name} first.`);
    else this.tell(CLERK, `${u.spec.name} has class soon. Don’t dawdle!`);
  }
  private name(q: Stop) {
    const r = this.m.mail.relay;
    return `${q.spec.name} · ${r?.[1] === q.i ? `waits on ${this.stops[r[0]].spec.name}` : r?.[0] === q.i ? `has the ${this.relay.short}` : q.i === this.m.mail.urgent ? 'off to class' : q.what.toLowerCase()}`;
  }
  private rebag() {
    const n = this.left.filter((q) => !this.waits(q)).length, k = (this.P.character?.height || 1.75) / 1.78;
    if (this.bag && n === this.load) return;
    const first = !this.bag;
    this.bag?.removeFromParent();
    this.load = n; this.bag = this.props.satchel(n);
    this.bag.scale.setScalar(0.88 * k);
    if (first) this.appear(this.bag);
    this.wear(0);
  }
  private wear(dt: number) {
    const b = this.bag, P = this.P;
    if (!b) return;
    const v = this.riding ? this.s.car : null;
    const body = v ? v.object.children.find((o) => o.name === 'character') ?? v.object : !P.vehicle ? P.character?.object : undefined;
    if (!body) { b.removeFromParent(); return; }
    if (b.parent !== body) body.add(b);
    if (v && body === v.object) {
      const lean = this.s.ctx.services.vehicles?.ride?.lean ?? 0, y = (v.seat?.y ?? 0.95) + 0.4;
      b.position.set(-Math.sin(lean) * y, Math.cos(lean) * y, (v.seat?.z ?? 0.15) + 0.1); b.rotation.set(-0.5, 0, lean, 'ZXY');
      return;
    }
    const seat = v ? this.s.ctx.services.characters?.seatOffset?.('ride') : null;
    const stand = v?.kind === 'scooter';
    const sp = v ? 0 : Math.min(7.5, this.speed), k = v ? 1 : (P.character.height || 1.75) / 1.78;
    this.lean += ((v && !stand ? 0.6 : sp * 0.035) - this.lean) * Math.min(1, dt * 8); this.bob += dt * sp * 2.6;
    const up = 0.28 * k, back = 0.2 * k, c = Math.cos(this.lean), s = Math.sin(this.lean), hip = (seat?.y ?? 0.9) + 0.02;
    b.position.set(0, hip * k + up * c + back * s + Math.abs(Math.sin(this.bob)) * 0.012 * Math.min(1, sp / 4), back * c - up * s);
    b.rotation.set(-this.lean, 0, 0);
  }
  deliver(q: Stop) {
    const r = this.m.mail.relay;
    if (this.waits(q)) {
      this.refuse(`${this.stops[r![0]].spec.name} still has the ${this.relay.short}`); q.who.act('shrug');
      this.quip('nofm', q.spec.name, `Empty-handed? ${this.stops[r![0]].spec.name} has it at ${this.stops[r![0]].site.name}.`, 8);
      this.focus = r![0]; this.lock = 10; return;
    }
    q.done = true; q.off();
    const share = tipShare(q.due - this.t, q.due), tip = Math.round(this.m.reward * 0.12 * share);
    if (share > 0) { this.onTime++; this.tips += tip; }
    q.who.stop(); q.who.idle('idle');
    this.express.pass(this.props.parcel(), q.who);
    this.s.hud.toast(this.express.said(share > 0 ? `${q.what} ${share >= 1 ? quipOf(FAST) : 'on time'} · +$${tip} tip` : `${q.what} delivered late · no tip`, tip), 2.5);
    this.after(0.45, () => { if (share > 0.8) { this.sound('coins', 0.5); this.rumble(0.35, 140); } this.rebag(); });
    const last = !this.left.length;
    if (r?.[0] === q.i) {
      this.sound('coins', 0.4);
      this.tell(q.spec.name, `Take this ${this.relay.short} to ${this.stops[r[1]].spec.name}. ${this.relay.pass}`, true);
      this.after(1, () => this.express.pass(this.props.parcel(), q.who, true));
    } else {
      const line = share > 0 ? (r?.[1] === q.i ? this.relay.thanks : q.spec.thanks)
        : q.i === this.m.mail.urgent ? 'Hand it over while I run! Thanks!' : quipOf(LATE);
      if (last) { this.s.hush(); this.s.plan.finale = [q.spec.name, line]; } else this.tell(q.spec.name, line, true);
    }
    this.after(1.1, () => q.who.act(share > 0.8 ? 'cheer_pump' : share > 0 ? 'nod' : 'shrug', 1.5));
    if (last) {
      const n = this.stops.length;
      this.settle(mailScore(this.onTime, n), this.m.reward, this.express.note(`${this.onTime} of ${n} on time`), this.tips);
      this.s.gauges = null; this.panel = undefined; this.s.time = undefined;
      this.after(1, () => { this.over = true; });
      return;
    }
    this.focus = this.next(); this.lock = 5; this.pick = 0;
    if (this.panel) this.panel.gauges = this.open().map((o) => ({ name: this.name(o), value: Math.max(0, (o.due - this.t) / o.due) }));
    const b = q.site.buildingId ? this.sites.geo.buildings.get(q.site.buildingId) : undefined;
    const door = b ? this.sites.entrances(b).map((e) => e.at).sort((x, y) => dist(x, q.who.at) - dist(y, q.who.at))[0] : undefined;
    this.after(3, () => q.who.walk(door && dist(door, q.who.at) < 60 ? door : this.sites.nearby(q.who.at, 15, 30, kit.yawTo(this.here, q.who.at)), 1.5));
  }
  private next() {
    const open = this.stops.filter((q) => !q.done && !this.waits(q));
    return open.sort((a, b) => (a.late === b.late ? (a.late ? a.who.gap - b.who.gap : a.due - b.due) : a.late ? 1 : -1))[0]?.i ?? 0;
  }

  update(dt: number) {
    this.wear(dt); this.express.tick(dt);
    if (!this.taken) { this.attend(this.clerk); return; }
    if (!this.left.length) return;
    this.t += dt; this.lock -= dt;
    for (const q of this.stops) if (!q.done) this.watch(q);
    if ((this.pick -= dt) <= 0) {
      const span = Math.min(1, 0.4 - this.pick); this.pick = 0.4; this.steer(span); this.guideLine(); if (this.express.guides && this.riding) this.bypass = true;
      const f = this.stops[this.focus];
      if (!f.done && !f.nudged && !f.late && this.silence > 7 && f.who.gap > 90 && this.m.mail.relay?.[1] !== f.i) f.nudged = this.quip(`nudge${f.i}`, `Text from ${f.spec.name}`, f.spec.nudge);
    }
    const p = this.panel, f = this.stops[this.focus];
    if (p) {
      this.open().forEach((q, k) => { if (p.gauges[k]) p.gauges[k].value = Math.max(0, (q.due - this.t) / q.due); });
      const left = f.due - this.t, r = this.m.mail.relay;
      p.aside = f.done ? '' : `${f.spec.name}${left > 0 ? ` ${clock(Math.ceil(left))}` : ' late'}`;
      p.line = this.tips ? `Tips $${this.tips}` : 'Deliver early for tips';
      p.note = this.blocked() || (r && this.focus === r[0] ? `${f.spec.name} has ${this.stops[r[1]].spec.name}’s ${this.relay.short} · ${f.site.name}`
        : f.late && f.i === this.m.mail.urgent ? `${f.spec.name} left for class. Catch them!` : this.t > 12 && this.t < 24 && this.riding && this.left.length > 1 && !this.s.completions(this.s.activity.id) ? 'Any order. Ride to whoever you like' : `Heading to ${f.site.name}`);
      this.express.panel(p);
    }
  }
  private watch(q: Stop) {
    const d = q.who.gap, urgent = q.i === this.m.mail.urgent, w = q.who;
    if (!q.greeted && d < 35) { q.greeted = true; if (w.hold === 'none') { w.idle('wave'); w.face(); } w.say(this.waits(q) ? `Got my ${this.relay.short}?` : quipOf(HELLO)); }
    if (!q.late && !this.waits(q)) {
      if (w.hold === 'none' && d < 16 && this.speed < 5 && (this.onFoot || this.riding)) w.follow(3.5, this.s.car ? 2.2 : 1.4);
      else if (w.hold === 'follow' && (d > 28 || dist(w.at, q.home) > 14)) { w.rest = 'wave'; w.walk(q.home, 1.8); }
    }
    if (!q.warned && this.t > q.due - 12) { q.warned = true; if (!q.late && d > 50) { this.sound('timer_tick', 1.2, undefined, 0.8); if (urgent) this.quip('warn', `Text from ${q.spec.name}`, 'Class starts NOW-ish. Pedal like you mean it!'); } }
    if (this.t > q.due && !q.late) {
      q.late = true;
      if (urgent) { w.rest = 'idle'; w.walk(this.m.away, 2.4); this.sound('message', 0.8); this.tell(`Text from ${q.spec.name}`, 'I’m off to class! Chase me down if you’re quick!'); }
      else { this.sound('back', 0.8); this.s.hud.toast(`${q.what} is running late`, 2.5); }
      if (this.focus === q.i && this.lock <= 0 && d > 60) this.focus = this.next();
    }
    if (q.late && urgent && d < 14 && w.hold !== 'follow') { w.follow(4, 1.5); w.say('You caught me!'); }
  }

  private steer(dt: number) {
    const v = this.P.velocity, err = (q: Stop) => Math.abs(wrapAngle(kit.yawTo(this.here, q.who.at) - Math.atan2(-v.x, -v.z)));
    const cur = this.stops[this.focus];
    let alt: Stop | undefined;
    if (this.lock <= 0 && this.speed >= 3 && this.way && this.wayFor === this.focus && cur.who.gap >= 60 && err(cur) >= 1.1 && this.way.project(this.here).d > 10) {
      alt = this.stops.filter((q) => !q.done && q !== cur && !this.waits(q)).sort((a, b) => err(a) - err(b))[0];
      if (alt && err(alt) >= 0.45) alt = undefined;
    }
    this.leaning = alt && alt.i === this.leanTo ? this.leaning + Math.min(dt, 1) : 0;
    this.leanTo = alt?.i ?? -1;
    if (alt && this.leaning >= 3) { this.focus = alt.i; this.lock = 10; this.leaning = 0; this.leanTo = -1; }
  }

  private guideLine() {
    const q = this.stops[this.focus], me = this.here, goal = q.who.at, now = this.s.ctx.time;
    const fresh = this.wayFor !== q.i;
    const moved = fresh || !this.way || (now > this.wayAt && this.leanTo < 0 && (this.way.project(me).d > 10 || dist(this.way.points[this.way.points.length - 1].at, goal) > 15));
    if (moved) { this.way = this.route(me, goal, true); this.wayAt = now + 3; }
    if (!this.riding) { this.bypass = false; this.wayFor = q.i; this.rode = false; return; }
    const mounted = !this.rode; this.rode = true;
    if (!fresh && !mounted) return;
    this.wayFor = q.i;
    let drive: XZ[] = [];
    try { drive = this.s.ctx.services.world?.route(me, goal, 'drive') ?? []; } catch { drive = []; }
    const car = drive.length > 1 ? lengthOf([me, ...drive, goal]) : 0;
    this.bypass = !!this.way && car > this.way.length * 1.5 + 40;
  }

  view(fx: Markers) {
    this.express.view(fx);
    if (!this.taken) { this.point(fx, this.clerk.at); return; }
    const cam = this.s.ctx.camera.position;
    for (const q of this.left) {
      if (this.waits(q)) continue;
      const d = q.who.gap, icon = q.i === this.m.mail.urgent ? 'dash' : 'delivery';
      if (this.bypass && q.i === this.focus && d > 45) {
        const b = q.who.body, k = 30 / d;
        fx.icon(icon, cam.x + (b.x - cam.x) * k, cam.y + (b.y + 4 - cam.y) * k + 0.5, cam.z + (b.z - cam.z) * k, 0.6);
      } else if (q.i === this.focus || d < 120) this.point(fx, q.who.at, q.hue, icon);
    }
    if (this.bypass && this.way && this.left.length) {
      const on = this.way.project(this.here);
      if (on.d > 8) return;
      const pts: [number, number][] = [], k0 = Math.ceil((on.s + 5) / 2);
      for (let k = k0; k * 2 < Math.min(this.way.length - 2, on.s + 40); k++) pts.push(this.way.sample(k * 2).at as [number, number]);
      fx.guide(pts, this.stops[this.focus].hue, 0.9, k0 * 2);
    }
  }
}

export function findPost(g: Ground) { return g.base((g.find(/^coble hall$/i, /student services/i) ?? g.fallback(1)).at, 4); }

export function planRound(g: Ground, post: XZ, n: number, rng: () => number): Plan | null {
  const rough = n < 0;
  if (n <= 0) rng = rngFrom('errands-mail-first');
  const stops = g.ring(post, g.big ? 4 : 3, g.m(90), g.m(n > 0 ? 280 : 240), g.m(90), rng, rough);
  if (stops.length < 2) return null;
  const legs = [post, ...stops.map((q) => q.at)].map((a) => {
    const walk = rough ? undefined : g.sites.graph('walk').reachFrom(a, 1500);
    return stops.map(({ at: b }) => (a === b ? 0 : g.len(a, b, rough, walk?.(b))));
  });
  const mail = planMail(legs, Math.max(0, n), rng, true);
  const u = stops[mail.urgent], reward = kit.wage(mail.ideal + 5, 0.9);
  const m: Spec = { n: Math.max(0, n), post, stops, mail, crew: residents(shuffle(PEOPLE, rng), stops.map((q) => q.name)), reward, away: g.sites.nearby(u.at, 60, 80, kit.yawTo(post, u.at) + 1.6) };
  return staged((s) => new Round(s, m), [
    { text: `Grab ${CLERK}’s parcels`, at: post, tick: (r) => { r.phase = 'take'; r.s.step.at = r.clerk.at; r.go(r.clerk.at, false, false, 3); r.s.step.progress = r.blocked() || undefined; return r.taken; } },
    { text: 'Deliver the parcels, any order', at: stops[mail.seq[0]].at, time: mail.limit, hide: (r) => r.bypass || !r.left.length, tick: (r) => {
      r.phase = 'round';
      const done = r.stops.length - r.left.length;
      if (done === r.stops.length) { r.s.step.progress = `${done}/${r.stops.length}`; r.hold(); return r.over; }
      const q = r.stops[r.focus];
      if (dist(r.s.step.at, q.who.at) > 3) r.s.step.at = q.who.at;
      r.s.step.progress = r.s.car && !r.riding ? 'Mail goes by bike or on foot' : `${done}/${r.stops.length} · ${q.spec.name}`;
      const want = mail.seq.map((i) => r.stops[i]).find((o) => !o.done && !r.waits(o))!;
      r.go(want.who.at, true, true, r.reach());
    } },
  ], { reward, script: { timeout: 'The parcels gave up and went home', traffic: 0.6, crowd: 0.7 } });
}
