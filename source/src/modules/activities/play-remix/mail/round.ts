import type { Object3D } from 'three/webgpu';
import type { XZ } from '../../../../core/data.ts';
import { wrapAngle } from '../../../../core/geo.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import type { Markers } from '../../fx.ts';
import { dist, type Path } from '../../graph.ts';
import type { Icon } from '../../icons.ts';
import { lengthOf } from '../../missions/course.ts';
import type { GaugePanel, Session } from '../../packs.ts';
import { tipShare } from '../../packs/errands/rules.ts';
import { quipOf, Stage, type Person } from '../../packs/errands/stage.ts';
import { strayed, tagged } from '../../play-fix/errands/mail.ts';
import { kit, type Plan } from '../../plan.ts';
import { enrolled } from '../../play-real/jobs/enrol.ts';
import { laidSpot } from '../../play-world/errands/mail.ts';
import { clock } from '../../store.ts';
import { CAUGHT, fill, HUNCHES, LEADS, MISSES, resident, residentRole, ROUNDS, stopHelper } from './cast.ts';
import { extrasFor, type Extras } from './extras.ts';
import type { Layout } from './plan.ts';
import { Ledger, mark, roundScore, suggest, type Move } from './rules.ts';
import { spawning } from '../persona.ts';
import { clearErrand, errandLook, errandWearer } from '../errand-cast.ts';

export const CLERK = 'Odalys';
const HUES = ['#f0a35e', '#7fd1ae', '#c79bf2', '#f48fb1'], HELP = '#5aa9ff', GREY = '#8a94a3';
const HELLO = ['Hey! Over here!', 'Is it parcel o’clock?', 'Is that mine?', 'Yoo-hoo!'];
const LATE = ['I’d started composing a sad poem about you.', 'Finally. My feet have taken root.', 'Late, but I’ll allow it. Barely.'];
const FAST = ['delivered early', 'zipped over', 'right on cue'];
const WOVEN = ['Weave like that and they’ll name a sidewalk after you.', 'Smooth moves! The parcels felt nothing.'];
const HOPS = ['Nice hop! The parcels screamed a little.', 'Airmail. Very fancy.'];
const FELL = ['That parcel didn’t say “fragile,” thank goodness.', 'Walk it off. Actually, ride it off.'];

interface Stop {
  i: number; who: Person; spec: { name: string; nudge: string }; what: string; hue: string; due: number;
  done: boolean; late: boolean; greeted: boolean; nudged: boolean; warned: boolean; home: XZ; off?: () => void;
  roam: 'none' | 'wait' | 'walk' | 'held' | 'there'; since: number;
}
interface Helper { node: number; who: Person; off?: () => void; used: boolean }

export class MailRound extends Stage {
  L: Layout; book: Ledger; n: number; reward: number;
  clerk!: Person; bike: Vehicle | null = null;
  stops: Stop[] = []; helpers: Helper[] = [];
  taken = false; over = false; bypass = false;
  t = 0; focus = 0; onTime = 0; tips = 0;
    style = 'wise';
  express: Extras | null;
  private move?: Move; private goalAt: () => XZ = () => this.here; private goalKey = '';
  private marks: number[] = []; private rushMark?: number; private bonus = 0; caught = 0;
  private panel?: GaugePanel; private shown: number[] = [];
  private bag?: Object3D; private load = -1; private lean = 0; private bob = 0;
  private way?: Path; private wayFor = ''; private wayAt = 0; private rode = false;
  private pick = 0; private lock = 0; private leanTo = -1; private leaning = 0; private tricks = 0; private trickAt = -9;

  constructor(s: Session, L: Layout, n: number, reward: number, classic: () => Plan | null) {
    super(s); this.L = L; this.book = new Ledger(L.spec); this.n = n; this.reward = reward;
    this.express = extrasFor(s, this, n, classic);
  }

  private get P_() { return this.L.spec.parcels; }
  get left() { return this.stops.filter((q) => !q.done); }
  waits(q: { i: number }) { const p = this.P_[q.i]; return !!this.book.cantGive(q.i) || !!p.lost || (this.stops[q.i].roam !== 'none' && this.stops[q.i].roam !== 'there'); }
  reach() { const tight = this.move?.k === 'get' && this.stacks.length > 0; return this.s.car ? (tight ? 2.6 : 5) : tight ? 1.8 : 2.7; }
  private name(i: number) { return this.stops[i].spec.name; }
  private hand(p: Person, take = false, o: Object3D = this.props.parcel()) { if (this.express) this.express.pass(o, p, take); else this.pass(o, p, take); }

  private offerAt(label: () => string, who: Person, run: () => void, open: () => boolean) {
    this.offer(label, who, 3.4, run, () => this.taken && open() && !this.s.car);
    this.offer(label, who, 6.5, run, () => this.taken && open() && !!this.s.car, { mounted: true });
  }

  override person(...a: Parameters<Stage['person']>) {
    const C = this.s.ctx.services.characters, look = errandWearer(a[0], a[2], C);
    clearErrand(this.world, a[0], look, !this.people.length, C);
    return spawning(this.s.ctx.services.pedestrians, () => super.person(a[0], a[1], look, a[3], a[4], a[5]));
  }
  private lookOf(seed: number, name: string, role: string, age: 'young' | 'grown', gender?: unknown) {
    return errandLook(seed, name, role, age, gender, this.s.ctx.services.characters);
  }
  begin() {
    const { L } = this, first = L.spots[L.spec.parcels[0].to].at, yaw = kit.yawTo(L.spots[0].at, first);
    this.clerk = this.greeter(CLERK, this.lookOf(51, CLERK, 'clerk', 'grown'));
    const c = this.clerk.at, side = kit.yawTo(this.here, c);
    this.place(this.props.mailCart(), this.beside(c, 1.4, side + 1.57), side + 1.57);
    if (!this.riding) {
      const vs = this.s.ctx.services.vehicles;
      const v = (this.bike = this.lend('bike', this.beside(this.here, 3.5, side - 1.1), yaw, { color: '#27466e', driver: 'none', label: 'Mail bike' }));
      if (v) { vs.setDamageRules?.(v, { floor: 60 }); this.s.cleanup(() => { if (vs.all.includes(v)) vs.setDamageRules?.(v, null); }); }
    }
    this.stops = this.P_.map((p, i) => {
      const sp = L.spots[p.to], w = (sp.who = resident(sp.who!, sp.name, sp.who!.seed)), what = L.labels[i].what;
      const who = this.person(w.name, this.onWay(sp.at), this.lookOf(w.seed, w.name, residentRole(sp.name), w.role, w.gender), p.lost ? 'talk' : 'phone', L.spots[0].at);
      const q: Stop = { i, who, spec: w, what, hue: HUES[i % 4], due: p.due, done: false, late: false, greeted: false, nudged: false, warned: false, home: this.world ? this.world.home(who) : who.at, roam: p.roams ? 'wait' : 'none', since: 0 };
      this.offerAt(() => (p.lost ? `Get ${w.name}’s signature` : this.book.cantGive(i) ? `Talk to ${w.name}` : `Hand over: ${what}`), who, () => this.deliver(q), () => !q.done && true);
      return q;
    });
    L.spots.forEach((sp, node) => {
      if (!sp.helper) return;
      const on = this.onWay(sp.at), laid = laidSpot(this.world?.sc, sp.at), at = laid?.at ?? this.beside(on, 3, kit.yawTo(on, L.spots[0].at) + 1.57), who = this.person(sp.helper.name, at, this.lookOf(2300 + node * 17, sp.helper.name, 'helper', 'young', stopHelper(sp.helper).gender), 'idle', L.spots[0].at);
      const real = enrolled(who.actor);
      if (real) real.role = 'ally';
      if (sp.cart) { const y = kit.yawTo(at, L.spots[0].at); this.place(this.props.mailCart(), laid?.cart ?? this.beside(at, 1.6, y + 1.57), y + 1.57); }
      const h: Helper = { node, who, used: false };
      this.helpers.push(h);
      const stock = () => this.stock(node);
      if (sp.cart && this.L.spec.cap < 9) this.lay(h, at);
      else if (sp.cart) this.offerAt(() => { const i = this.pickUp(node); return i < 0 ? `Check the parcels with ${who.name}` : `Take ${L.labels[i].what} for ${this.name(i)}`; }, who, () => this.collect(h), () => stock().length > 0);
      else this.offerAt(() => (node === L.spec.decoy ? `Look for ${this.lostName()} here` : `Ask ${who.name} about ${this.lostName()}`), who, () => this.ask(h), () => this.book.canAsk(node));
    });
    this.offer(this.L.spec.kind === 'bag' ? 'Take the mailbag' : 'Grab the parcels', this.clerk, 3.8, () => this.take(), () => !this.taken, { mounted: true });
    this.s.cleanup(() => this.bag?.removeFromParent());
    const live = (v: Vehicle) => this.taken && v === this.s.car && !this.book.over;
    if (!this.express) this.s.on('vehicle:horn', (e) => { if (live(e.vehicle)) this.cycle(); });
    this.s.on('vehicle:weave', (e) => { if (live(e.vehicle) && e.chain >= 2) this.trick(`Smooth weave ×${e.chain}`, WOVEN); });
    this.s.on('vehicle:hop', (e) => { if (live(e.vehicle) && e.vehicle.speed > 5 && !this.express?.hopping) this.trick('Airmail!', HOPS); });
    this.s.on('vehicle:fall', (e) => { if (e.up && this.taken && !this.book.over) this.quip('fell', `Text from ${CLERK}`, FELL, 30); });
    this.tell(CLERK, `${ROUNDS[L.spec.kind].title} today! ${this.s.completions(this.s.activity.id) ? 'Glad it’s you.' : 'I need a rider.'}`);
  }

  private stacks: { i: number; at: XZ; body: { x: number; y: number; z: number }; o: Object3D }[] = [];
  private lay(h: Helper, at: XZ) {
    const y = kit.yawTo(at, this.L.spots[0].at);
    this.stock(h.node).forEach((i, k) => {
      const big = this.P_[i].size > 1;
      let q = this.beside(at, 5, y + [-1.3, -0.45, 0.45, 1.3][k % 4]);
      for (let j = 1; j < 24 && this.stacks.some((o) => dist(o.at, q) < 3.5); j++) q = this.beside(at, 5 + (j % 3) * 1.5, y + j * 0.7);
      const o = this.props.make(`stack${big ? 2 : 1}${i % 4}`, (b) => {
        const c = parseInt(HUES[i % 4].slice(1), 16), w = big ? 0.7 : 0.45, t = big ? 0.5 : 0.32;
        b.box(0x6b4a2e, 0, 0.05, 0, w + 0.15, 0.1, w);
        b.soft(0xb98a55, 0, 0.1 + t / 2, 0, w, t, w * 0.8, 0.02);
        b.box(c, 0, 0.1 + t / 2, 0, w + 0.01, 0.08, w * 0.8 + 0.01); b.box(c, 0, 0.1 + t / 2, 0, 0.1, t + 0.01, w * 0.8 + 0.01);
        if (big) { b.soft(0xc49a66, 0.03, 0.1 + t + 0.16, 0, 0.45, 0.32, 0.4, 0.02); b.box(c, 0.03, 0.1 + t + 0.16, 0, 0.46, 0.07, 0.41); }
      });
      this.place(o, q, y + k);
      const body = this.s.ground(q, 0.5), st = { i, at: q, body, o };
      this.stacks.push(st);
      const label = () => `Take ${this.P_[i].rush ? 'rush: ' : ''}${this.stops[i].what} (${this.P_[i].size} slot${big ? 's' : ''}) for ${this.name(i)} at ${this.L.spots[this.P_[i].to].name}`;
      const open = () => this.taken && this.book.waiting(i) && this.nearest(i);
      const fits = () => open() && !this.book.cantGet(i), full = () => (open() && this.book.cantGet(i) ? 'No room in the bag for that one' : '');
      this.offer(label, () => body, 2.6, () => this.collect(h, i), () => fits() && !this.s.car, { why: full });
      this.offer(label, () => body, 3.6, () => this.collect(h, i), () => fits() && !!this.s.car, { mounted: true, why: full });
    });
  }

  private nearest(i: number) {
    let best = -1, low = Infinity;
    for (const s of this.stacks) {
      if (!this.book.waiting(s.i)) continue;
      const d = dist(s.at, this.here) + (this.book.cantGet(s.i) ? 1.5 : 0) - (this.move?.k === 'get' && this.move.p === s.i ? 1 : 0);
      if (d < low) { low = d; best = s.i; }
    }
    return best === i;
  }

  private trick(what: string, lines: readonly string[]) {
    if (this.tricks >= 5 || this.t - this.trickAt < 8) return;
    this.tricks++; this.trickAt = this.t; this.tips += 2;
    this.sound('coins', 0.4); this.rumble(0.2, 80);
    this.s.hud.toast(`${what} · +$2 tip`, 1.8);
    if (this.tricks % 2) this.quip('trick', `Text from ${CLERK}`, lines, 15);
  }

  private lostName() { const i = this.P_.findIndex((p) => p.lost); return i < 0 ? '' : this.name(i); }
  private stock(node: number) { return this.P_.map((_p, i) => i).filter((i) => this.P_[i].from === node && this.book.waiting(i)); }
  private pickUp(node: number) {
    const m = this.move;
    if (m?.k === 'get' && this.P_[m.p].from === node && !this.book.cantGet(m.p)) return m.p;
    const ok = this.stock(node).filter((i) => !this.book.cantGet(i));
    return ok.sort((a, b) => this.P_[a].due - this.P_[b].due)[0] ?? -1;
  }

  take() {
    if (this.taken) return;
    this.taken = true;
    this.pass(this.props.parcel(), this.clerk, true);
    this.clerk.stop(); this.clerk.idle('idle');
    const boss = enrolled(this.clerk.actor);
    if (boss) boss.role = 'ally';
    const R = ROUNDS[this.L.spec.kind];
    this.panel = this.gauges(R.title);
    this.after(0.4, () => this.rebag());
    this.tell(CLERK, `${this.bike && !this.s.car ? `Grab the mail bike (${this.key('vehicle')}). ` : ''}${R.brief}`, true);
    if (this.L.why) this.tell(CLERK, this.L.why);
    const hurry = this.P_.findIndex((p) => p.rush);
    if (hurry >= 0 && this.L.spec.kind !== 'chain') this.tell(CLERK, `${this.name(hurry)}’s parcel is urgent. Plan around that one!`);
    const S = this.L.spec;
    if (this.book.found === 0) {
      const a = this.L.spots[S.leads[0]], b = S.sure !== undefined ? this.L.spots[S.sure] : undefined;
      this.tell(CLERK, b ? `${this.lostName()} isn’t at ${a.name}. ${a.helper!.name} next door might guess, or ride further to ${b.helper!.name}, who always knows.` : `${this.lostName()} isn’t at ${a.name}. Ask ${a.helper!.name} there.`);
    }
    this.refresh();
  }

  private collect(h: Helper, pick?: number) {
    const i = pick === undefined ? this.pickUp(h.node) : this.book.cantGet(pick) ? -1 : pick;
    if (i < 0) {
      const j = pick ?? this.stock(h.node)[0], why = this.book.cantGet(j);
      this.refuse(why === 'feud' ? `Deliver the ${this.stops[this.P_[j].feud!].what.toLowerCase()} first. These two can’t mix` : 'Your bag is full. Deliver something first');
      h.who.act('shrug'); return;
    }
    this.book.apply({ k: 'get', p: i });
    const st = this.stacks.find((s) => s.i === i);
    if (st) { this.vanish(st.o); this.fly(this.props.parcel(), st.body, () => this.hands(), 0.45, 0.5, false, () => this.sound('pickup', 0.7)); this.rumble(0.25, 90); }
    else this.hand(h.who, true);
    const p = this.P_[i];
    this.s.hud.toast(`Took ${this.stops[i].what}${this.L.spec.cap < 9 ? ` · bag ${this.book.load}/${this.L.spec.cap}` : ''}`, 2);
    if (!h.used) { h.used = true; h.who.say(p.feud !== undefined ? 'Keep that well away from the other one!' : 'Choose wisely!'); }
    this.after(0.4, () => this.rebag());
    this.refresh();
    if (!this.stock(h.node).length) this.after(3, () => h.who.walk(this.sites.nearby(h.who.at, 15, 30, kit.yawTo(this.here, h.who.at)), 1.5));
  }

  private ask(h: Helper) {
    h.used = true; h.who.face(); h.who.act('point');
    this.lead(h.who.name, h.node);
    this.refresh();
  }
  private lead(by: string, at: number) {
    const was = this.book.found, i = this.P_.findIndex((p) => p.lost), real = this.L.spots[this.P_[i].to].name;
    this.book.ask(at);
    if (was === 1 && this.stops[i].off) { this.stops[i].off!(); this.stops[i].off = undefined; }
    const vague = this.book.found === 1, other = vague ? this.L.spots[this.L.spec.decoy!].name : real, guess = this.L.spec.lucky ? real : other, alt = this.L.spec.lucky ? other : real;
    this.sound('discover', 0.7);
    this.tell(by, fill(quipOf(vague ? HUNCHES : was === 1 ? MISSES : LEADS), this.name(i), guess, alt), true);
    this.s.hud.toast(vague ? `${this.name(i)} is at ${guess} or ${alt}` : `${this.name(i)} is at ${real}`, 3);
  }

  deliver(q: Stop) {
    const i = q.i, p = this.P_[i], no = this.book.cantGive(i);
    if (no === 'gone') return;
    if (no) {
      q.who.act('shrug');
      if (no === 'early') this.refuse(`${q.what} has to come after ${this.name(p.after!)}’s ${this.stops[p.after!].what.toLowerCase()}`);
      else this.refuse(`${q.what} is still at ${this.L.spots[p.from].name}`);
      return;
    }
    const stumbled = !!p.lost && this.book.found < 1;
    const caught = q.roam === 'walk' || q.roam === 'held';
    if (stumbled) this.book.found = 2;
    this.book.apply({ k: 'give', p: i });
    q.done = true; q.off?.(); q.off = undefined;
    const left = q.due - this.t, share = tipShare(left, q.due);
    let tip = Math.round(this.reward * (0.4 / this.stops.length) * share);
    this.marks.push(mark(left, q.due));
    if (p.rush) this.rushMark = this.marks[this.marks.length - 1];
    if (share > 0) this.onTime++;
    if (caught || stumbled) { this.caught++; this.bonus += 0.05; tip += Math.round(this.reward * 0.06); }
    this.tips += tip;
    q.who.stop(); q.who.idle('idle');
    this.hand(q.who);
    const line = caught ? `Caught ${q.spec.name} on the move · +$${tip} tip` : stumbled ? `Found ${q.spec.name} on your own · +$${tip} tip` : share > 0 ? `${q.what} ${share >= 1 ? quipOf(FAST) : 'on time'} · +$${tip} tip` : `${q.what} delivered late · no tip`;
    this.s.hud.toast(this.express ? this.express.said(line, tip) : line, 2.5);
    if (p.lost) { this.after(0.6, () => { q.who.act('interact', 1); this.sound('paper', 0.8); }); }
    this.after(0.45, () => { if (share > 0.8) { this.sound('coins', 0.5); this.rumble(0.35, 140); } this.rebag(); });
    const said = caught ? quipOf(CAUGHT) : share > 0 ? this.L.labels[i].thanks : quipOf(LATE);
    this.after(1.1, () => q.who.act(share > 0.8 ? 'cheer_pump' : share > 0 ? 'nod' : 'shrug', 1.5));
    if (this.book.over) {
      this.s.hush(); this.s.plan.finale = [q.spec.name, said];
      const note = `${this.onTime} of ${this.stops.length} on time${this.caught ? ` · ${this.caught} sharp find${this.caught > 1 ? 's' : ''}` : ''}`;
      this.settle(roundScore(this.marks, Math.min(0.1, this.bonus), this.rushMark), this.reward, this.express ? this.express.note(note) : note, this.tips);
      this.s.gauges = null; this.panel = undefined; this.s.time = undefined;
      for (const h of this.helpers) { h.off?.(); h.off = undefined; }
      this.after(1.2, () => { this.over = true; });
      return;
    }
    this.tell(q.spec.name, said, true);
    this.refresh();
    this.after(3, () => q.who.walk(this.sites.nearby(q.who.at, 15, 30, kit.yawTo(this.here, q.who.at)), 1.5));
  }

  private nearNode() { let b = 0, d = Infinity; this.L.spots.forEach((s, i) => { const e = dist(s.at, this.here); if (e < d) { d = e; b = i; } }); return b; }
  private helper(node: number) { return this.helpers.find((h) => h.node === node); }
  private target(m: Move): Person {
    if (m.k === 'give') return this.stops[m.p].who;
    const node = m.k === 'get' ? this.P_[m.p].from : m.at;
    return this.helper(node)?.who ?? this.stops[this.P_.findIndex((p) => p.to === node)].who;
  }

  private refresh() {
    const b = this.book;
    for (const q of this.stops) {
      const p = this.P_[q.i], show = !q.done && !(p.lost && b.found < 1);
      if (show && !q.off) q.off = this.s.marker({ id: `errands-mail-${q.i}`, at: () => q.who.at, kind: 'parcel', icon: q.spec.name[0], label: p.lost && b.found === 1 ? `${q.spec.name} might be here` : `${q.what} for ${q.spec.name}`, color: q.hue });
    }
    for (const h of this.helpers) {
      const cart = !!this.L.spots[h.node].cart, show = cart ? this.stock(h.node).length > 0 : b.canAsk(h.node);
      if (show && !h.off) h.off = this.s.marker({ id: `errands-mail-h${h.node}`, at: h.who.at, kind: 'parcel', icon: cart ? '+' : '?', label: cart ? `Parcels with ${h.who.name}` : b.found === 1 ? `${this.lostName()} might be here` : h.node === this.L.spec.sure ? `${h.who.name} knows where ${this.lostName()} is` : `Ask ${h.who.name} about ${this.lostName()}`, color: HELP });
      else if (!show && h.off) { h.off(); h.off = undefined; }
    }
    if (this.panel) {
      this.shown = this.left.slice().sort((x, y) => x.due - y.due).map((q) => q.i);
      this.panel.gauges = this.shown.map((i) => ({ name: this.label(i), value: Math.max(0, (this.stops[i].due - this.t) / this.stops[i].due) }));
    }
    if (!b.over) this.aimFor(suggest(b, this.nearNode(), this.t, this.style === 'naive'));
  }

  private label(i: number) {
    const p = this.P_[i], q = this.stops[i], no = this.book.cantGive(i);
    const tag = p.lost && this.book.found < 2 ? 'whereabouts unknown' : no === 'early' ? `after ${this.name(p.after!)}` : no === 'missing' ? (this.book.cantGet(i) === 'feud' ? 'keep apart' : this.L.spec.cap < 9 ? `${p.size} slot${p.size > 1 ? 's' : ''}, ${Math.round(this.L.spec.legs[p.from][p.to] / 10) * 10} m` : 'to collect')
      : q.roam === 'walk' || q.roam === 'held' ? 'on the move' : tagged(p.roams ? '' : this.L.labels[i].tag, q.what);
    return `${q.spec.name} · ${p.rush && !tag.startsWith('rush') ? `rush, ${tag}` : tag}`;
  }

  private aimFor(m: Move | undefined) {
    this.move = m;
    if (!m) return;
    const who = this.target(m), st = m.k === 'get' ? this.stacks.find((s) => s.i === m.p) : undefined;
    this.goalAt = st ? () => st.at : () => who.at;
    this.goalKey = m.k === 'ask' ? `a${m.at}` : `${m.k}${m.p}`;
    this.focus = m.k === 'give' ? m.p : -1;
    this.lock = 6; this.pick = 0;
  }

  private cycle() {
    const opts = this.book.moves();
    if (opts.length < 2) return;
    const k = opts.findIndex((o) => JSON.stringify(o) === JSON.stringify(this.move));
    this.aimFor(opts[(k + 1) % opts.length]); this.lock = 15;
    this.sound('waypoint', 0.6);
  }

  text() {
    const m = this.move;
    if (!m) return ROUNDS[this.L.spec.kind].goal;
    if (m.k === 'ask') return this.book.found === 1 ? `Look for ${this.lostName()}` : `Ask ${this.target(m).name} where ${this.lostName()} went`;
    if (m.k === 'get') return this.stacks.length ? `Choose parcels at ${this.L.spots[this.P_[m.p].from].name}` : `Collect the ${this.stops[m.p].what.toLowerCase()}`;
    const p = this.P_[m.p], q = this.stops[m.p];
    if (p.lost) return this.book.found === 1 ? `Look for ${q.spec.name}` : `Get ${q.spec.name}’s signature`;
    if (q.roam === 'walk' || q.roam === 'held') return `Catch ${q.spec.name} on the move`;
    const tag = this.L.labels[m.p].tag;
    return tag.startsWith('#') ? `Deliver ${tag} to ${q.spec.name}` : p.rush ? `Rush delivery to ${q.spec.name}` : `Deliver to ${q.spec.name}`;
  }
  get goal() { return this.goalAt(); }
  get count() { return `${this.book.count}/${this.stops.length}`; }

  update(dt: number) {
    this.wear(dt);
    this.express?.tick(dt);
    if (!this.taken) { this.attend(this.clerk); return; }
    if (this.book.over) return;
    this.t += dt; this.lock -= dt;
    for (const q of this.stops) if (!q.done) this.watch(q);
    if ((this.pick -= dt) <= 0) {
      const span = Math.min(1, 0.4 - this.pick); this.pick = 0.4;
      this.steer(span); this.guideLine();
      if (this.express?.guides && this.riding) this.bypass = true;
      const f = this.stops[this.focus];
      if (f && !f.done && !f.nudged && !f.late && this.silence > 8 && f.who.gap > 90 && !this.L.labels[f.i].tag) f.nudged = this.quip(`nudge${f.i}`, `Text from ${f.spec.name}`, f.spec.nudge);
    }
    const p = this.panel;
    if (!p) return;
    this.shown.forEach((i, k) => { const q = this.stops[i]; if (p.gauges[k]) p.gauges[k].value = Math.max(0, (q.due - this.t) / q.due); });
    const f = this.stops[this.focus], cap = this.L.spec.cap;
    p.aside = f ? `${f.spec.name}${f.due > this.t ? ` ${clock(Math.ceil(f.due - this.t))}` : ' late'}` : '';
    p.line = cap < 9 ? `Bag ${this.book.load}/${cap}${this.tips ? ` · Tips $${this.tips}` : ''}` : this.tips ? `Tips $${this.tips}` : 'Deliver early for tips';
    p.note = this.blocked() || this.hint();
    if (cap >= 9 || this.express?.guides) this.express?.panel(p);
  }

  private hint() {
    const m = this.move;
    if (!m) return '';
    if (m.k === 'ask') return this.book.found === 1 ? 'Two possible places. Pick one to search' : this.L.spec.sure !== undefined ? `${this.L.spots[this.L.spec.leads[0]].helper!.name} is near but unsure · ${this.L.spots[this.L.spec.sure].helper!.name} knows for sure` : `${this.lostName()} has to sign in person`;
    const p = this.P_[m.p], q = this.stops[m.p];
    if (m.k === 'get') return this.L.spec.cap < 9 ? `Suggested: ${q.spec.name}’s parcel (${p.size} slot${p.size > 1 ? 's' : ''})` : `Collect the ${q.what.toLowerCase()}`;
    if (p.lost && this.book.found === 1) return 'Two possible places. Pick one to search';
    if (p.roams && (q.roam === 'walk' || q.roam === 'held')) return `${q.spec.name} is ${this.L.roam[m.p]}, toward ${this.L.spots[p.roams.dest].name}`;
    if (p.rush) return 'Rush parcel! Be on time for gold';
    if (p.feud !== undefined && this.book.waiting(p.feud)) return `Then collect the ${this.stops[p.feud].what.toLowerCase()}`;
    const next = this.P_.findIndex((o) => o.after === m.p);
    if (next >= 0) return `${this.L.labels[m.p].tag} of the set · ${this.name(next)} comes next`;
    return `Heading to ${this.L.spots[p.roams && q.roam === 'there' ? p.roams.dest : p.to].name}`;
  }

  private setOff(q: Stop) {
    const r = this.P_[q.i].roams!, dest = this.onWay(this.L.spots[r.dest].at);
    q.roam = 'walk'; q.home = dest; q.since = this.t;
    q.who.rest = 'idle';
    q.who.walk(dest, r.speed, () => { if (!q.done) { q.roam = 'there'; q.home = q.who.at; q.greeted = false; this.relabel(); } }, 2);
  }
  private relabel() { if (this.panel) this.shown.forEach((i, k) => { if (this.panel!.gauges[k]) this.panel!.gauges[k].name = this.label(i); }); }

  private watch(q: Stop) {
    const d = q.who.gap, w = q.who, p = this.P_[q.i], ready = !this.book.cantGive(q.i);
    if (p.lost && this.book.found < 2) {
      if (d < 12 && !q.greeted) { q.greeted = true; w.face(); w.say('Is that for me?'); }
      return;
    }
    if (p.roams) {
      if (q.roam === 'wait' && this.t > p.roams.leave) {
        this.setOff(q); this.relabel();
        this.sound('message', 0.7);
        this.tell(`Text from ${q.spec.name}`, `I’m ${this.L.roam[q.i]}. Catch me on the way to ${this.L.spots[p.roams.dest].name}!`);
      } else if (q.roam === 'walk' && ready && d < 16) { q.roam = 'held'; w.follow(3, this.s.car ? 2.2 : 1.4); w.say('You found me!'); }
      else if (q.roam === 'held' && d > 30) this.setOff(q);
      else if (q.roam === 'walk' && ((w.hold === 'none' && this.t - q.since > 1) || this.t - q.since > 150)) { q.roam = 'there'; q.home = w.at; w.stop(); this.relabel(); }
      if (q.roam === 'walk' || q.roam === 'held') { this.clocks(q, d); return; }
    }
    if (!q.greeted && d < 35) { q.greeted = true; if (w.hold === 'none') { w.idle('wave'); w.face(); } w.say(ready ? quipOf(HELLO) : 'Not yet!'); }
    if (ready) {
      if (!q.late && w.hold === 'none' && d < 16 && this.speed < 5 && (this.onFoot || this.riding)) w.follow(3.5, this.s.car ? 2.2 : 1.4);
      else if (w.hold === 'follow' && strayed(d, dist(w.at, q.home))) { w.rest = 'wave'; w.walk(q.home, 1.8); }
    }
    this.clocks(q, d);
  }
  private clocks(q: Stop, d: number) {
    if (!q.warned && this.t > q.due - 12) { q.warned = true; if (d > 50) this.sound('timer_tick', 1.2, undefined, 0.8); }
    if (this.t > q.due && !q.late) {
      q.late = true; this.sound('back', 0.8); this.s.hud.toast(`${q.what} is running late`, 2.5);
      if (this.focus === q.i && this.lock <= 0 && d > 60) this.aimFor(suggest(this.book, this.nearNode(), this.t, this.style === 'naive'));
    }
  }

  private steer(dt: number) {
    if (this.style === 'naive') return;
    const v = this.P.velocity, err = (at: XZ) => Math.abs(wrapAngle(kit.yawTo(this.here, at) - Math.atan2(-v.x, -v.z)));
    let alt: Move | undefined;
    if (this.lock <= 0 && this.speed >= 3 && this.way && this.wayFor === this.goalKey && dist(this.goal, this.here) >= 60 && err(this.goal) >= 1.1 && this.way.project(this.here).d > 10) {
      alt = this.book.moves().sort((a, b) => err(this.target(a).at) - err(this.target(b).at))[0];
      if (alt && err(this.target(alt).at) >= 0.45) alt = undefined;
    }
    const id = alt ? this.people.indexOf(this.target(alt)) : -1;
    this.leaning = alt && id === this.leanTo ? this.leaning + Math.min(dt, 1) : 0;
    this.leanTo = id;
    if (alt && this.leaning >= 3) { this.aimFor(alt); this.lock = 10; this.leaning = 0; this.leanTo = -1; }
  }

  private guideLine() {
    const me = this.here, goal = this.goal, now = this.s.ctx.time, fresh = this.wayFor !== this.goalKey;
    if (fresh || !this.way || (now > this.wayAt && this.leanTo < 0 && (this.way.project(me).d > 10 || dist(this.way.points[this.way.points.length - 1].at, goal) > 15))) { this.way = this.route(me, goal, true); this.wayAt = now + 3; }
    if (!this.riding) { this.bypass = false; this.wayFor = this.goalKey; this.rode = false; return; }
    const mounted = !this.rode; this.rode = true;
    if (!fresh && !mounted) return;
    this.wayFor = this.goalKey;
    let drive: XZ[] = [];
    try { drive = this.s.ctx.services.world?.route(me, goal, 'drive') ?? []; } catch { drive = []; }
    const car = drive.length > 1 ? lengthOf([me, ...drive, goal]) : 0;
    this.bypass = !!this.way && car > this.way.length * 1.5 + 40;
  }

  private rebag() {
    const n = Math.min(4, this.book.load), k = (this.P.character?.height || 1.75) / 1.78;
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
    const sp = v ? 0 : Math.min(7.5, this.speed), k = v ? 1 : (P.character.height || 1.75) / 1.78;
    this.lean += ((v && v.kind !== 'scooter' ? 0.6 : sp * 0.035) - this.lean) * Math.min(1, dt * 8); this.bob += dt * sp * 2.6;
    const up = 0.28 * k, back = 0.2 * k, c = Math.cos(this.lean), s = Math.sin(this.lean), hip = (seat?.y ?? 0.9) + 0.02;
    b.position.set(0, hip * k + up * c + back * s + Math.abs(Math.sin(this.bob)) * 0.012 * Math.min(1, sp / 4), back * c - up * s);
    b.rotation.set(-this.lean, 0, 0);
  }

  view(fx: Markers) {
    this.express?.view(fx);
    if (!this.taken) { this.point(fx, this.clerk.at); return; }
    if (this.book.over) return;
    const cam = this.s.ctx.camera.position, aim = this.move && this.target(this.move);
    const show = (who: Person, hue: string, icon: Icon) => {
      const d = who.gap;
      if (this.bypass && who === aim && d > 45) { const b = who.body, k = 30 / d; fx.icon(icon, cam.x + (b.x - cam.x) * k, cam.y + (b.y + 4 - cam.y) * k + 0.5, cam.z + (b.z - cam.z) * k, 0.6); }
      else if (who === aim || d < 120) this.point(fx, who.at, hue, icon);
    };
    for (const q of this.stops) if (q.off && !this.book.cantGive(q.i)) show(q.who, q.hue, q.roam === 'walk' ? 'dash' : 'delivery');
    for (const s of this.stacks) if (this.book.waiting(s.i) && !this.book.cantGet(s.i) && dist(s.at, this.here) < 60) fx.cue(s.at[0], s.at[1], this.stops[s.i].hue, 'delivery');
    for (const h of this.helpers) if (h.off && !(this.stacks.length && dist(h.who.at, this.here) < 60)) show(h.who, this.L.spots[h.node].cart && this.pickUp(h.node) < 0 ? GREY : HELP, 'bag');
    const m = this.move, r = m?.k === 'give' && this.stops[m.p].roam === 'walk' ? this.stops[m.p] : undefined;
    if (r && dist(r.home, this.here) < 200) fx.cue(r.home[0], r.home[1], r.hue, 'check');
    if (this.bypass && this.way) {
      const on = this.way.project(this.here);
      if (on.d > 8) return;
      const pts: [number, number][] = [], k0 = Math.ceil((on.s + 5) / 2);
      for (let k = k0; k * 2 < Math.min(this.way.length - 2, on.s + 40); k++) pts.push(this.way.sample(k * 2).at as [number, number]);
      fx.guide(pts, this.stops[this.focus]?.hue ?? HELP, 0.9, k0 * 2);
    }
  }
}
