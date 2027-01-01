import { firstName, type Gender, nameFor } from '../../../../characters/api.ts';
import type { XZ } from '../../../../../core/data.ts';
import { dist } from '../../../graph.ts';
import type { Icon } from '../../../icons.ts';
import { COOL, GOOD, WARN } from '../../../packs/jobs/panel.ts';
import { pick } from '../../../sites.ts';
import { afootAtStop, stopNote } from '../../../play-fix/garage/pickup.ts';
import { gigDef, type Folk, type Gig, type Hint, type Offer, type Place, type Run, type Setting } from '../contract.ts';
import { clamp, mix, mmss, paceScore } from '../rules.ts';
import { detours } from './detours.ts';
import { Race, type RaceData } from './race.ts';
import { drawNamed, type Namer } from '../../persona.ts';
import { drawFriend, friendGender, friendLook } from '../people.ts';

interface Stop {   credit: number; place: Place; what: string; ask: string; thanks: string; icon: Icon;   wait: number; friend: string; gender?: Gender }
interface Data { stops: Stop[]; par: number; why: string; rival?: string; rivalGender?: Gender }

export const FRIENDS = ['Jules', 'Sam', 'Nico', 'Bea', 'Kofi', 'Lena'];
export const friendNamer: Namer = (g, s, used) => firstName(g, s, FRIENDS.filter((n) => !used.has(n)));
export const friendName = (g: Gender, n: string, used: readonly string[] = []) => nameFor(g, n, n, FRIENDS.filter((q) => !used.includes(q)));
export const RIVALS = ['Vic', 'Dash', 'Marlo', 'Skye'];
export const rivalNamer: Namer = (g, s, used) => firstName(g, s, RIVALS.filter((n) => !used.has(n)));

const FAVORS: Partial<Record<Setting, [string, string, string, Icon]>> = {
  cafe: ['a coffee order', 'My order at {p} is getting cold. Swing by? I’ll owe you.', 'Lifesaver. That latte had a name and everything.', 'coffee'],
  food: ['a takeout order', 'Ooh, {p} just texted that my food is ready. Any chance?', 'You are a hero. A slightly garlic-scented hero.', 'food'],
  library: ['a reserved book', 'They’ll reshelve my book at {p} in ten minutes. Could you grab it?', 'My GPA thanks you. So do I.', 'book'],
  class: ['a forgotten notebook', 'I left my notes at {p}. My whole semester is in that notebook.', 'The notebook! I can stop sweating now.', 'book'],
  lab: ['a lab kit', 'My lab partner is holding my kit outside {p}. Mind grabbing it?', 'Kit secured. Science lives another day.', 'bolt'],
  arts: ['a costume bag', 'My costume is waiting at {p}. Opening night depends on you. No pressure.', 'The show goes on!', 'bag'],
  sport: ['a gym bag', 'My gym bag is at {p}. Warning: it has been there since Tuesday.', 'Brave of you. Truly brave.', 'bag'],
  dorm: ['a charger', 'My roommate has my charger outside {p}. I’m on four percent.', 'Power restored. I live again.', 'bolt'],
  greek: ['a stack of flyers', 'Someone at {p} has the flyers for our fundraiser. Could you swing by?', 'Flyers acquired. The bake sale is saved.', 'bag'],
  home: ['a spare charger', 'My roommate can hand you my charger outside {p}. Worth a detour?', 'Charged and grateful.', 'bolt'],
  shop: ['a parcel', 'My parcel at {p} goes back today. Could you grab it on the way?', 'You beat the return deadline!', 'bag'],
  green: ['a picnic blanket', 'A friend is holding my blanket by {p}. It’s an heirloom. Sort of.', 'Grandma’s blanket is safe!', 'bag'],
};
const PAPERS = ['the registration papers', 'the spare keys', 'the warranty papers', 'the service records'];
const WHY = ['The shop’s holding its last slot of the day.', 'The mechanic goes on lunch soon and does not wait.', 'They squeezed us in before a wedding limo.', 'The loaner desk closes early today.'];

const fill = (t: string, p: Place) => t.replace('{p}', p.name);

export const rushScore = (t: number, par: number, favors: number, of: number) => clamp(paceScore(t, par, 0.3) * (of ? 0.92 : 1) + (of ? (favors / of) * 0.14 : 0));

class Rush implements Gig {
  private r: Run; private o: Offer<Data>; private d: Data;
  private open: { s: Stop; off: () => void; f: Folk | null; held: number }[] = [];
  private got = 0; private par = 0; private asked = false; private late = false; private t = 0;
  private must: boolean; private lean = false; private turned = false;
  constructor(r: Run, o: Offer<Data>) { this.r = r; this.o = o; this.d = o.data; this.must = o.variant === 'papers'; this.par = o.data.par;
    for (const s of this.d.stops) s.friend = friendName(friendGender(s.friend, s.place.name), s.friend, this.d.stops.map((q) => q.friend)); }

  begin() { for (const s of this.d.stops) this.r.expect?.(s.place.curb, s.place.yaw + Math.PI / 2, { name: s.friend, look: friendLook(s.friend, s.place.name, 'friend', 0, s.gender), anim: 'idle', role: 'extra' }); }
  haul() {
    const r = this.r;
    r.later(3.5, () => this.ask());
    if (this.must) this.ask();
  }
  private ask() {
    if (this.asked || !this.d.stops.length) return;
    this.asked = true;
    const r = this.r, who = this.o.client.name;
    for (const s of this.d.stops) this.open.push({ s, off: r.mark(s.place.lane, this.must ? `${s.friend}: ${s.what}` : `Favor: ${s.what}`, { color: this.must ? r.s.color : COOL, icon: 'star' }), f: null, held: 0 });
    if (this.must) {
      const [a, b] = this.d.stops;
      r.also(who, b ? `Wait, the shop needs ${a.what}. ${a.friend} at ${a.place.name} has to dig for them. ${b.friend} at ${b.place.name} has a copy ready.` : `Wait, the shop needs ${a.what}. ${a.friend} has them at ${a.place.name}.`);
      r.goal(b ? `Get ${a.what} from ${a.friend} or ${b.friend}` : `Get ${a.what} from ${a.friend}`, a.place.lane);
    } else {
      r.also(who, this.d.stops[0].ask);
      r.call('A favor on the way', 'Optional stop for a tip');
    }
  }

  drive(dt: number) {
    const r = this.r;
    this.t += dt;
    if (!this.late && this.t > this.par) { this.late = true; r.bad('Running late', 'The early bonus is slipping'); r.chat(this.o.client.name, 'No panic. Medium panic.'); }
    if (this.must && this.open.length > 1) {
      const [a, b] = this.open, A = this.o.place.lane;
      const gain = (q: typeof a) => dist(A, q.s.place.lane) - dist(r.me, q.s.place.lane);
      const [mine, other] = this.lean ? [b, a] : [a, b];
      if (gain(other) > gain(mine) + 25) this.lean = !this.lean;
      r.aim(this.open[this.lean ? 1 : 0].s.place.lane);
    }
    if (this.must && this.open.length && !this.turned && r.driving && r.near(r.lot.at, 14)) {
      this.turned = true;
      r.bad('Not yet', `The shop needs ${this.open[0].s.what} first`);
      r.say('Dez (text)', `Can’t take it without ${this.open[0].s.what}. Go grab them!`);
    }
    for (const q of [...this.open]) {
      const p = q.s.place, d = dist(r.me, p.lane);
      if (!q.f && d < 280) q.f = r.person(p.curb, p.yaw + Math.PI / 2, { name: q.s.friend, look: friendLook(q.s.friend, p.name, 'friend', 0, q.s.gender), anim: 'wave', role: 'extra' });
      const v = r.driving ? r.car! : null;
      if ((v && d < 13 && Math.abs(v.speed) < 4) || (!v && r.car && d < 18 && afootAtStop(dist(r.carAt, p.lane), r.car.speed, d))) {
        if (q.held === 0 && q.s.wait > 3) { q.f?.bubble('Hang on, it’s in here somewhere…'); q.f?.play('look_around'); }
        q.held += dt;
        if (q.held >= q.s.wait) { this.take(q); break; }
      } else if (d > 20) q.held = 0;
    }
  }
  private take(q: (typeof this.open)[number]) {
    const r = this.r;
    this.got++;
    q.off();
    q.f?.leave({ bye: 'handoff', delay: 1.5 });
    r.choose(`${this.must ? 'papers' : 'favor'}:${this.d.stops.indexOf(q.s)}`);
    this.open = this.open.filter((x) => x !== q);
    if (this.must) {
      for (const x of this.open) { x.off(); x.f?.leave(); if (!x.f) r.forget?.(x.s.place.curb); }
      this.open = [];
      r.good('Got them', `On to ${r.lot.name}`);
      r.goal(`Drive it to ${r.lot.name}`, r.lot.at);
    } else { this.par += q.s.credit; if (this.t < this.par) this.late = false; r.tip(0.15, 'Favor done'); }
    r.say(this.o.client.name, q.s.thanks);
    const next = this.open[0];
    if (next) r.also(this.o.client.name, `One more, if you’re feeling generous. ${next.s.ask}`);
  }
  arrived() { return !this.must || this.got > 0 || !this.d.stops.length; }

  bars() {
    const left = this.par - this.t;
    if (this.r.phase !== 'haul') return [];
    const out = [{ label: left > 0 ? 'Early bonus' : 'Late', value: left > 0 ? left / this.par : clamp(1 + left / this.par), text: mmss(Math.abs(left)), color: left > 15 ? GOOD : WARN, urgent: left < 10 && left > 0 }];
    const q = this.open.find((x) => x.held > 0 && x.s.wait > 3);
    if (q) out.push({ label: `${q.s.friend} is looking`, value: q.held / q.s.wait, text: `${Math.ceil(q.s.wait - q.held)}s`, color: COOL, urgent: false });
    return out;
  }
  hint() {
    if (this.r.phase !== 'haul' || !this.open.length) return '';
    if (this.must) return this.open.length > 1 ? this.open.map((q) => stopNote(q.s.friend, q.s.wait)).join(' · ') : 'Pull up and wait';
    return `Optional: stop at ${this.open[0].s.place.name} for ${this.open[0].s.what}`;
  }
  draw(fx: Parameters<NonNullable<Gig['draw']>>[0]) {
    if (this.r.phase !== 'haul') return false;
    for (const q of this.open) this.r.beacon(fx, q.s.place.lane, 4, this.must ? this.r.s.color : COOL, q.s.icon);
    if (!this.must || !this.open.length) this.r.beacon(fx, this.r.lot.at, 4);
    return true;
  }
  pilot(bold: boolean): Hint | null {
    if (this.r.phase !== 'haul') return null;
    const q = this.must ? this.open[bold && this.open[1] ? 1 : 0] : bold ? undefined : this.open[0];
    if (!q) return { to: this.r.lot.at, cruise: bold ? 24 : 17 };
    return { to: q.s.place.lane, cruise: 17, moment: dist(this.r.me, q.s.place.lane) < 30 ? 'stop' : undefined };
  }
  grade() {
    const n = this.must ? 0 : this.d.stops.length, score = rushScore(this.t, this.par, this.got, n), early = this.t <= this.par;
    return {
      score, note: early ? 'Ahead of time' : 'Fashionably late',
      rows: [['Drive', `${mmss(this.t)} (aim ${mmss(this.par)})`], ...(n ? [['Favors', `${this.got}/${n}`] as [string, string]] : [])] as [string, string][],
      finale: this.got && n && early ? 'Early and you ran errands? I’m framing this receipt.' : early ? 'Beat the clock! The mechanic looked genuinely surprised.' : 'It got here. That’s the main thing. Mostly.',
    };
  }
}

export const rush = gigDef<Data>({
  kind: 'rush', variants: ['favor', 'papers', 'race'], focus: 'haul',
  plan(b) {
    let variant = b.variant ?? pick(['favor', 'favor', 'papers', 'race'], b.rng);
    const place = b.atlas.find({ from: b.from, near: 70, far: b.driving ? 380 : 180, avoid: b.taken, like: ['dorm', 'class', 'library', 'home'] }, b.rng);
    if (!place) return null;
    const car = b.car(), A: XZ = place.lane, Z = b.lot.at, D = b.atlas.drive(A, Z), why = pick(WHY, b.rng);
    const k = b.rng(), used = new Set<string>(), stops: Stop[] = [];
    const friend = (p: Place) => { const q = drawFriend(friendNamer, k, p.name, used); used.add(q.name); return { friend: q.name, gender: q.gender }; };
    let extra = 0;
    if (variant === 'race' && D < 500) variant = 'favor';
    if (variant === 'race') {
      const c = b.client, rival = drawNamed(rivalNamer, b.rng(), { role: 'rival driver' });
      return {
        kind: 'rush', variant, title: 'Last bay standing', pitch: 'race another driver to the shop', place, car, client: c, work: 20, rate: 1.1, gold: 'win the race cleanly',
        intro: `${c.whose} ${car.name} is by ${place.name}. ${b.lot.name} has one bay left and I may have promised it twice.`,
        handover: 'Floor it. Responsibly. Mostly floor it.',
        data: { stops: [], par: Math.round(D / 13 + 15), why, rival: rival.name, rivalGender: rival.gender },
      };
    }
    if (variant === 'papers') {
      const what = pick(PAPERS, b.rng);
      const find = detours(b, A), near = find(80, 0, 250, { like: ['dorm', 'home', 'greek', 'class'] });
      const more = (near?.extra ?? 0) / b.atlas.scale, other = near && find(more + 150, more + 60, more + 280, { like: ['cafe', 'food', 'library', 'shop'], avoid: [near.place.lane] });
      const far = other && near && other.extra > near.extra + 30 * b.atlas.scale && other.extra < near.extra + 400 * b.atlas.scale ? other : null;
      if (near) stops.push({ credit: 0, place: near.place, what, ask: '', thanks: 'Found them! Under a pizza box, obviously.', icon: 'book', wait: far ? 9 : 2, ...friend(near.place) });
      if (far) stops.push({ credit: 0, place: far.place, what, ask: '', thanks: 'In and out. That’s why I keep a backup friend.', icon: 'book', wait: 1.5, ...friend(far.place) });
      if (near) extra = Math.max(near.extra / 12 + stops[0].wait, far ? far.extra / 12 + 1.5 : 0) + 6;
    } else {
      const n = D > 1100 ? 2 : 1, find = detours(b, A);
      for (let i = 0; i < n; i++) {
        const w = find(150, 30, 300, { like: ['cafe', 'food', 'library', 'shop'], avoid: stops.map((s) => s.place.lane), along: n === 2 ? (i ? [0.5, 0.8] : [0.2, 0.5]) : [0.25, 0.75] });
        if (!w || w.extra > 450 * b.atlas.scale) continue;
        const p = w.place;
        const [what, ask, thanks, icon] = FAVORS[p.setting] ?? FAVORS.shop!;
        const credit = Math.round(w.extra / 12 + 8);
        stops.push({ credit, place: p, what, ask: fill(ask, p), thanks, icon, wait: 1.2, ...friend(p) });
      }
    }
    const par = Math.round(D / mix(12.5, 14.5, b.hard) + 14 + extra);
    const c = b.client;
    return {
      kind: 'rush', variant: variant === 'papers' && stops.length ? 'papers' : 'favor', title: 'Beat the clock', pitch: 'a quick run with stops on the way',
      place, car, client: c, work: 15 + extra, gold: 'arrive early; favors help',
      intro: `${c.whose} ${car.name} is parked by ${place.name}. ${why} Get it to ${b.lot.name} sharpish.`,
      handover: 'Keys are in it. Go, go, go! But, like, legally.',
      data: { stops, par, why },
    };
  },
  make: (r, o) => (o.variant === 'race' ? new Race(r, o as unknown as Offer<RaceData>) : new Rush(r, o)),
});
