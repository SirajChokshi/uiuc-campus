import type { Object3D } from 'three/webgpu';
import type { XZ } from '../../../../core/data.ts';
import { wrapAngle, yawForward } from '../../../../core/geo.ts';
import type { Markers } from '../../fx.ts';
import { dist } from '../../graph.ts';
import { Mingle } from '../../ncol2/mingle.ts';
import type { GaugePanel, Session } from '../../packs.ts';
import { kit, type Plan } from '../../plan.ts';
import { pick, rngFrom } from '../../sites.ts';
import { ahead, type Ground } from './places.ts';
import { ACTS, balloonName, FIZZ_SECONDS, MISS_SECONDS, partyCrowd, partyScore, STRIKES, type Guest, type Ticket } from './rules.ts';
import { quipOf, Stage, staged, type Person } from './stage.ts';

const HOST = 'Pip';
const TREATS = ['Strawberry fizz', 'Lime cooler', 'Mango smoothie', 'Grape slush'];
export const TYPES: Record<string, { who: string; jot: string; yes: string[]; no: string[] }> = {
  dance: { who: 'Dancer', jot: 'Dancing since soundcheck', yes: ['Fuel for the groove!', 'Can’t stop. Won’t stop. Thanks!'], no: ['Wrong flavor for this rhythm!', 'Nope. This beat is sugar-free.'] },
  call: { who: 'Guest on the phone', jot: '“One quick call.” An hour ago', yes: ['Mom, hold on. My drink’s here!', 'Hang on, my advisor… yes! Mine!'], no: ['Dad says that’s not mine.', 'I’m on hold. And no.'] },
  sit: { who: 'Lounging guest', jot: 'Claimed this grass at noon', yes: ['Room service, outdoors. I love this.', 'Thank you for coming down to my level.'], no: ['Not mine. I’m not getting up to argue.', 'Standing people drink that.'] },
  cheer: { who: 'Hype guest', jot: 'Cheering for… something', yes: ['YEAH! MY DRINK! WOOO!', 'This is the greatest sip of my life!'], no: ['WOO! Wait. No. Boo?', 'Wrong cup! Still love the energy!'] },
  pace: { who: 'Pacing guest', jot: 'Waiting on a grade. Go easy', yes: ['Something cold for my nerves. Perfect.', 'Is this good news? I’ll drink it like it is.'], no: ['That’s not helping my stress!', 'No! Unless it contains an A.'] },
};
const WARM = ['Room temperature. Bold choice.', 'It’s mostly feelings now. Thanks, I guess.'];
const PEP = ['Don’t ask their names. I nodded like I knew.', 'If anyone asks, this was a fun game I planned.', 'Hurry! One of them is doing stretches.'];
const BYES = ['Everyone’s happy and nobody knows I forgot their names. Legend.', 'Flawless. I’m introducing you to all my… people.'];
const CHATTER = ['Great party!', 'Where’s Pip got to?', 'Best idea all semester.', 'Has anyone seen the cake?'];

interface Spec { at: XZ; lawn: XZ; crowd: Guest[]; tickets: Ticket[]; reward: number; n: number }
interface Attendee { g: Guest; who: Person; balloon: Object3D; sway: number; ruled: boolean; lift: number; lane?: [XZ, XZ] }

class Party extends Stage {
  p: Spec;
  host!: Person;
  guests: Attendee[] = [];
  k = -1;
  misses = 0;
  busy = false;
  done = false;
  served = 0;
  chosen?: Attendee;
  private fizz = 1;
  private kept = 0; private hinted = false;
  private chat = 5;
  private panel?: GaugePanel;
  mingle: Mingle;
  constructor(s: Session, p: Spec) { super(s); this.p = p; this.mingle = new Mingle(this); }

  begin() {
    this.host = this.greeter(HOST, this.cast(61, undefined, 'young', HOST));
    this.offer('Take the drinks', this.host, 3.6, () => { this.k = 0; this.host.stop(); this.host.idle('idle'); this.pass(this.props.drink(0), this.host, true); }, () => this.k < 0);
    this.tell(HOST, this.p.n > 0 && !this.s.retried ? 'New guests. Same terrible memory.' : 'Psst! I have a social emergency.');
  }
  private gather() {
    const { at, lawn, crowd } = this.p;
    const back = kit.yawTo(at, lawn), mid = this.s.ground(lawn);
    const spots: XZ[] = [], start = this.rng() * 6.28;
    this.place(this.props.table(), lawn, back + Math.PI);
    const order = crowd.map((_g, i) => i).sort((a, b) => Number(!!ACTS[crowd[a].act].moves) - Number(!!ACTS[crowd[b].act].moves));
    const used: XZ[] = [];
    for (const gi of order) {
      const outer = !!ACTS[crowd[gi].act].moves;
      let spot: XZ | undefined;
      for (let i = 0; i < 160 && !spot; i++) {
        const q = ahead(lawn, start + i * 2.4 + gi, (outer ? 12 : 5) + ((i * 0.37) % 1) * (outer ? 3 : 6.5) + Math.floor(i / 60) * 3), gap = i < 100 ? 4.6 : 3.4;
        if (used.every((o) => dist(o, q) >= gap) && this.standable(q) && this.clear(lawn, q)) spot = q;
      }
      spots[gi] = spot ?? this.beside(lawn, 5 + gi * 0.5, gi * 2.4);
      used.push(spots[gi]);
    }
    const local = (q: XZ): [number, number, number] => [q[0] - mid.x, this.s.ground(q).y - mid.y, q[1] - mid.z];
    const rugs: { at: [number, number, number]; yaw: number }[] = [];
    this.guests = crowd.map((g, i) => {
      const a = ACTS[g.act], spot = spots[i], face = ahead(spot, kit.yawTo(spot, ahead(lawn, back + Math.PI, 30)) + (this.rng() - 0.5) * 2, 3);
      const who = this.person('Guest', spot, this.cast(900 + i * 17 + this.p.n * 7, undefined, 'young', 'Guest', TYPES[a.id]?.who ?? 'guest'), a.moves ? 'idle' : a.anim, face, false);
      const seated = a.anim === 'sit_ground';
      if (seated) rugs.push({ at: local(spot), yaw: kit.yawTo(spot, face) });
      const q: Attendee = { g, who, balloon: this.props.balloon(g.balloon), sway: i * 1.3, ruled: false, lift: seated ? 0.7 : 1.05 };
      if (a.moves) q.lane = [spot, this.beside(spot, 6, kit.yawTo(lawn, spot) + (i % 2 ? 1.7 : -1.7))];
      this.resume(q);
      return q;
    });
    const posts = [-1, 0, 1].map((k) => ahead(lawn, back + k * 0.9, 15)).filter((q) => this.standable(q) && used.every((o) => dist(o, q) > 1.5));
    if (rugs.length || posts.length > 1) { const d = this.props.dressing(rugs, posts.length > 1 ? posts.map(local) : []); d.position.set(mid.x, mid.y, mid.z); }
    this.offer(() => this.mingle.label(`Give the ${TREATS[this.k % 4].toLowerCase()}`), null, 0, () => { if (this.chosen) this.give(this.chosen); }, () => this.phase === 'serve' && !this.busy && !!this.chosen,
      { why: () => (this.phase === 'serve' && !this.busy && !this.chosen ? (this.guests.some((q) => q.ruled && q.who.gap < 3) ? 'They already turned it down' : '') : '') });
    const murmur = this.s.ctx.services.audio?.loop('amb_cafe', { at: this.s.ground(lawn, 1.5), volume: 0.7 });
    this.s.cleanup(() => murmur?.stop());
    if (this.guests.some((q) => !q.who.actor)) this.s.fail('Nobody showed up to the party');
  }
  open() { this.phase = 'serve'; this.panel = this.gauges('Note on the cup', 'Freshness'); this.sound('paper', 0.8); }
  private choose() {
    let best: Attendee | undefined, low = Infinity;
    for (const q of this.guests) {
      const d = q.who.gap;
      if (q.ruled || d > 3) continue;
      const off = Math.abs(wrapAngle(kit.yawTo(this.here, q.who.at) - this.P.cameraYaw)), cost = d + off * 1.5 - (q === this.chosen ? 0.4 : 0);
      if (cost < low) { low = cost; best = q; }
    }
    this.chosen = this.busy || this.phase !== 'serve' ? undefined : best;
  }
  private resume(q: Attendee) { if (q.lane) q.who.pace(q.lane[0], q.lane[1], 1.2); else q.who.idle(ACTS[q.g.act].anim); }
  get target() { return this.guests[this.p.tickets[Math.min(this.k, this.p.tickets.length - 1)].guest]; }
  get tickets() { return this.p.tickets.length; }

  private give(q: Attendee) {
    if (this.mingle.take(q)) return;
    const t = this.p.tickets[this.k], who = q.who;
    if (q !== this.guests[t.guest]) {
      this.misses++; q.ruled = true; this.chosen = undefined;
      who.act('shake_head');
      if (this.misses >= STRIKES) { this.s.fail('Pip’s cover is blown and so is the party'); return; }
      if (this.s.time !== undefined) this.s.time = Math.max(3, this.s.time - MISS_SECONDS);
      const last = STRIKES - this.misses === 1;
      this.refuse(`Wrong guest${this.mingle.miss(q)} · −${MISS_SECONDS} s`);
      this.rumble(0.5, 220);
      if (last) this.tell(`Text from ${HOST}`, 'People are whispering! I’m sweating through my disguise!', true);
      else this.tell(TYPES[ACTS[q.g.act].id].who, quipOf(TYPES[ACTS[q.g.act].id].no), true);
      return;
    }
    this.mingle.served(q);
    this.busy = true; this.served++; this.kept += this.fizz; this.chosen = undefined;
    const seated = ACTS[q.g.act].anim === 'sit_ground';
    if (!seated) { who.stop(); who.idle('idle'); }
    this.pass(this.props.drink(this.k), who, false, seated);
    this.after(0.5, () => {
      this.cheerAt(who, 20);
      this.sound('collect', 0.8, undefined, 1 + this.k * 0.08); this.rumble(0.35, 140);
      if (!seated) who.idle('drink');
    });
    const type = TYPES[ACTS[q.g.act].id];
    this.tell(type.who, quipOf(this.fizz > 0.15 ? type.yes : WARM), true);
    this.after(2.8, () => this.resume(q));
    if (this.k + 1 >= this.tickets) {
      this.settle(partyScore(this.misses, this.kept / this.tickets), this.p.reward, this.misses ? `${this.misses} wrong ${this.misses === 1 ? 'guess' : 'guesses'}` : 'Every drink right first time'); this.mingle.settle();
      this.s.plan.finale = [HOST, this.misses ? 'Close enough! They think the mix-ups were performance art.' : quipOf(BYES)];
      this.s.time = undefined; this.s.gauges = null; this.panel = undefined;
      this.after(0.7, () => {
        for (const o of this.guests) if (o !== q && o.who.gap < 14 && !o.lane && o.lift > 1) { o.who.face(); o.who.idle('cheer_jump'); }
        this.sound('cheer', 0.5);
      });
      this.after(2, () => { this.done = true; });
      return;
    }
    this.after(1.1, () => {
      this.k++; this.busy = false; this.fizz = 1; this.hinted = false;
      for (const o of this.guests) o.ruled = false;
      this.sound('paper', 0.8);
      if (this.p.tickets[this.k].tricky && !t.tricky) this.hinted = true;
    });
  }

  update(dt: number) {
    if (this.k < 0) this.attend(this.host);
    const cam = this.s.ctx.camera.position, far = dist(this.here, this.p.lawn);
    if (!this.guests.length && far < 110) this.gather();
    this.mingle.tick(dt);
    this.choose();
    for (const q of this.guests) {
      q.sway += dt;
      const b = q.who.body, o = q.balloon;
      o.visible = far < 150 && !this.mingle.hidden(q);
      if (!o.visible) continue;
      const [fx, fz] = yawForward(q.who.yaw);
      o.position.set(b.x - fz * 0.3 - fx * 0.1, b.y + q.lift + Math.sin(q.sway * 1.7) * 0.04, b.z + fx * 0.3 - fz * 0.1);
      o.rotation.set(Math.sin(q.sway) * 0.04, Math.atan2(cam.x - b.x, cam.z - b.z), 0);
      o.scale.setScalar(o.scale.x + ((q === this.chosen ? 1.08 : 1) - o.scale.x) * Math.min(1, dt * 10));
    }
    const p = this.panel;
    if (!p) return;
    if (!this.busy) {
      this.fizz = Math.max(0, this.fizz - dt / FIZZ_SECONDS);
      if ((this.chat -= dt) <= 0) { this.chat = 8 + this.rng() * 6; pick(this.guests.filter((q) => q !== this.target), this.rng).who.say(pick(CHATTER, this.rng)); }
    }
    if (!this.busy && this.k >= 2 && this.fizz < 0.55) this.quip('pep', `Text from ${HOST}`, 'Still looking? Act natural. You’re a waiter now.');
    const t = this.p.tickets[this.k], g = this.target.g, left = STRIKES - this.misses;
    const traits = [t.clue.includes('balloon') ? balloonName(g.balloon) : '', t.clue.includes(ACTS[g.act].doing) ? ACTS[g.act].label.toLowerCase() : ''].filter(Boolean).join(' + ');
    p.title = this.busy ? 'Delivered' : this.hinted ? 'Match balloon AND activity' : `${TREATS[this.k % 4]} goes to`;
    p.gauges[0].value = this.busy ? 1 : this.fizz;
    p.aside = `${'♥'.repeat(left)}${'♡'.repeat(this.misses)}`;
    p.line = this.busy ? (this.fizz > 0.8 ? 'Speedy service!' : 'Nailed it!') : traits[0].toUpperCase() + traits.slice(1);
    p.note = this.s.car ? `Serve on foot (${this.key('vehicle')})` : left === 1 ? 'One mix-up left before the party ends' : this.k === 0 && !this.misses ? 'Only one guest matches' : this.busy ? '' : TYPES[ACTS[g.act].id].jot;
    this.mingle.panel(p);
  }
  view(fx: Markers) {
    this.mingle.view(fx);
    if (this.chosen) { const [x, z] = this.chosen.who.at; fx.icon('coffee', x, this.chosen.who.body.y + this.chosen.lift + 1.0, z, 0.13); }
    if (this.k < 0) this.point(fx, this.host.at);
    else if (this.phase === 'walk') fx.beacon(this.p.lawn[0], this.p.lawn[1], 4, this.s.color, this.s.icon);
  }
}

export function findParty(g: Ground) { return g.base((g.find(/^mcfarland/i, /^south quad$/i) ?? g.fallback(3)).at, 4); }

export function planParty(g: Ground, at: XZ, n: number, rng: () => number): Plan | null {
  if (n <= 0) rng = rngFrom('errands-party-first');
  const lawn = g.lawn(at, g.m(45), g.m(90), rng) ?? g.lawn(at, g.m(40), g.m(220), rng);
  if (!lawn) return null;
  const hard = n > 0, orders = 5;
  const { crowd, tickets } = partyCrowd(hard ? 11 : 10, orders, rng, !hard);
  const walk = kit.along(g.sites, 'walk', at, lawn, n < 0) / kit.PACE.walk;
  const time = Math.ceil(walk * 1.3 + 15 + orders * 20), reward = kit.wage(walk + orders * 12, 0.85);
  const p: Spec = { at, lawn, crowd, tickets, reward, n };
  return staged((s) => new Party(s, p), [
    { text: `Take ${HOST}’s drinks`, at, tick: (r) => { r.phase = 'take'; r.s.step.at = r.host.at; r.go(r.host.at, false, false, 2.8); r.s.step.progress = r.blocked() || undefined; return r.k >= 0; } },
    { text: 'Rush the drinks to the party', at: lawn, time, enter: (r) => { r.tell(HOST, r.p.n > 0 ? 'Forgot the names again. Clues are on the cups!' : 'I forgot everyone’s name, so I wrote clues on the cups!', true); }, tick: (r) => { if (r.silence > 1 && dist(r.here, lawn) > 35) r.quip('pep0', HOST, PEP);
      r.phase = 'walk'; r.go(lawn, true);
      r.s.step.progress = r.s.car ? 'Serve on foot' : undefined;
      return r.onFoot && dist(r.here, lawn) < 18 && r.guests.length > 0;
    } },
    { text: 'Match each cup to its guest', at: lawn, quiet: true, enter: (r) => { r.open(); r.s.marker({ id: 'errands-party', at: lawn, kind: 'goal', icon: 'target', label: 'Pip’s party' }); }, hide: (r) => dist(r.here, lawn) < 35, tick: (r) => {
      r.s.step.progress = `${r.served}/${orders}`;
      if (r.busy) { r.hold(); return r.done; }
      r.go(r.target.who.at); if (r.chosen === r.target) r.aim.mode = 'use';
    } },
  ], { reward, finale: [HOST, 'Everyone’s happy and nobody knows I forgot their names. Legend.'], script: { timeout: 'The ice melted and the party moved on', crowd: 0.5 } });
}
