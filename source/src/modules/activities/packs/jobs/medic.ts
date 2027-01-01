import type { XZ } from '../../../../core/data.ts';
import { fillPronouns, firstName, nameFor, personaOf, roleGender, type Appearance } from '../../../characters/api.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import { dist } from '../../graph.ts';
import type { Session } from '../../packs.ts';
import { nearbyCare } from '../../play-popin/nearcall.ts';
import { kit } from '../../plan.ts';
import { pick } from '../../sites.ts';
import { BAD, COOL, GOOD, WARN, type Bar } from './panel.ts';
import { local, type Rng, type Roads, type Stop } from './roads.ts';
import { clamp, medicScore, medicSeconds, MEDIC_ABOARD, Patient, medicBudget, topUp, medicLevel, mix, hardness, type MedicLevel } from './rules.ts';
import { NAMES, Shift, shuffled, wageFor, type Figure, type Setup } from './shift.ts';
import { leg, medicJudged } from '../../nplay/goals.ts';
import { RearBoarding } from '../../entry-rear/boarding.ts';
import { uniform } from '../../play-uniforms/uniforms.ts';
import { castLook, kept, part, person, restore, wear, type Look } from './people.ts';

const WHO = 'Nurse Odessa';
const ODESSA = part({ name: WHO, id: 'medic:Odessa', age: 'adult', outfit: 'staff', jobs: ['paramedic', 'nurse'], shirt: '#2f6f8f', backpack: false }, 'nurse');
export const nurse = (C: Parameters<typeof uniform>[0]): Look => {
  const look = castLook(C, ODESSA, { seed: 7311, outfit: 'staff', shirt: '#2f6f8f', backpack: false });
  if (look.occupation === 'paramedic') return look;
  const worn = uniform(C, 'paramedic', look, WHO);
  return restore(worn, { name: WHO, gender: ODESSA.gender, role: ODESSA.role }, C).look;
};
const AILMENTS: { what: string; hello: string; ride: string; thanks: string; outfit: Appearance['outfit'] }[] = [
  { what: 'twisted an ankle celebrating a goal', hello: 'Funny thing. It was an own goal.', ride: 'Do you think the replay caught my good side?', thanks: 'Tell my team I was brave!', outfit: 'athlete' },
  { what: 'crammed for 40 hours straight', hello: 'Is it Tuesday? You look like Tuesday.', ride: 'I solved calculus in a dream. Then it unsolved.', thanks: 'I’m going to sleep until graduation.', outfit: 'student' },
  { what: 'pulled something dancing at a formal', hello: 'The worm. It was the worm.', ride: 'In my head, everyone was clapping.', thanks: 'I’m retiring from the dance floor. Till Friday.', outfit: 'casual' },
  { what: 'wiped out on new rollerblades', hello: 'I swear the sidewalk moved.', ride: 'Who puts wheels on feet? Oh. Right. Me.', thanks: 'Knee pads next time. Elbow pads. Soul pads.', outfit: 'casual' },
  { what: 'lost a wrestling match with a futon', hello: 'My roommate said it was a one-person job.', ride: 'The futon’s fine, by the way. Smug, even.', thanks: 'From now on I sleep on the floor. Loyal floor.', outfit: 'casual' },
  { what: 'ran a 10K on an empty stomach', hello: 'They called it a fun run. Liars.', ride: 'If you pass a waffle, stop. That is an order.', thanks: 'From now on I only sprint to brunch.', outfit: 'athlete' },
  { what: 'jammed a finger catching a frisbee', hello: 'In my defense, I did catch it.', ride: 'Silver lining: nine fully operational fingers.', thanks: 'High five! Actually, let’s not.', outfit: 'athlete' },
  { what: 'carried a whole semester in one trip', hello: 'Organic chemistry. All nine volumes.', ride: 'Knowledge is power. Power is heavy.', thanks: 'E-books from now on. And naps.', outfit: 'student' },
  { what: 'overheated in a stuffy lecture hall', hello: 'Eighty people. One window. Cold air, please!', ride: 'This air vent and I are seeing each other.', thanks: 'Air conditioning. Be still, my heart.', outfit: 'student' },
  { what: 'sprained a wrist hugging a mini fridge', hello: 'I do this every single August.', ride: 'At this point it’s a move-in tradition.', thanks: 'Same time next year?', outfit: 'student' },
];
const OOPS = ['Whoa! I am the fragile cargo!', 'I had one owie. Now I have a set!', 'Is your suspension on a gap year?', 'Less bounce, more care!'];
const CHUMMY = ['So, what are you in for?', 'Carpool buddies! Rough way to meet.', 'Fair warning, I narrate my dreams.'];
const MENDED = ['A dinosaur bandage. I feel invincible.', 'A lollipop? I’m basically cured.', 'Ice pack. Sweet, sweet ice pack.', 'Ten out of ten bedside manner.'];
const CALLS = ['Is that your siren? Please let it be yours.', 'Hurry, a squirrel is circling my granola bar.', 'I’ll be the one waving tragically.'];
const PLACES = /^(dorm|academic|library|stadium|arena|dining|residential)/;

interface Call { name: string; ail: (typeof AILMENTS)[number]; stop: Stop; urgent: boolean; p: Patient; look: Look; fig?: Figure | null; boarding?: boolean; warned?: boolean; chatted?: boolean; rang?: boolean; unmark?: () => void; back: number }
interface Plan { l: MedicLevel; care: Stop; tent: boolean; calls: Call[]; time: number }

const patientRole = (look: Appearance) => (look.outfit === 'athlete' ? 'athlete' : 'patient');
export const patientAt = (place: string, look: Appearance, taken?: Set<string>) => {
  const role = patientRole(look), { gender } = wear(look, { role, place: [place] });
  const name = personaOf({ gender, role, seed: look.seed, names: NAMES.filter((n) => !taken?.has(n)) }).name;
  return person(look, { name, gender, role, place: [place] }, taken, NAMES);
};
export const patientBack = (k: { name: string; look: Appearance; stop: { name: string } }, C?: Parameters<typeof restore>[2], taken?: Set<string>) => {
  const { look } = restore(k.look, { name: k.name, role: roleGender(k.look.role) ? k.look.role! : patientRole(k.look), place: [k.stop.name] }, C);
  let name = nameFor(look.gender, look.seed ?? 0, k.name, NAMES);
  for (let i = 1; name !== k.name && taken?.has(name) && i < 20; i++) name = firstName(look.gender, `${k.name}:${i}`, NAMES.filter((n) => !taken.has(n)));
  taken?.add(name);
  return { look, name };
};
export function patientsBack(calls: { name: string; look: Appearance; stop: { name: string } }[], C?: Parameters<typeof restore>[2]) {
  const taken = new Set(calls.map((k) => k.name));
  for (const k of calls) { const b = patientBack(k, C, taken); k.name = b.name; k.look = kept(k.look, b.look); }
}

export function planMedic(roads: Roads, care: ReturnType<Roads['careSites']>, from: XZ, level: number, rng: Rng, rough: boolean): Setup<Plan> | null {
  const start = roads.origin(from);
  if (!start) return null;
  const l = medicLevel(level), k = hardness(level);
  const reach = roads.sites.graph('car').reachFrom(start.center, 1300);
  const real = care.filter((c) => dist(c.at, start.center) < 1100).sort((a, b) => dist(a.at, start.center) - dist(b.at, start.center));
  let base: Stop | null = null, tent = false;
  for (const c of real.slice(0, 3)) {
    const d = roads.dropAt(c, start.center);
    if (d && reach(d.center) < 1300) { base = d; break; }
  }
  const drive = (a: XZ, b: XZ) => (rough ? roads.length(a, b, true) : roads.drive(a, b));
  let budget = 60;
  const vet = (ok: (s: Stop) => boolean) => (s: Stop) => budget-- > 0 && ok(s);
  const cap = l.spread * 1.45 + 60;
  let opener: Stop | null = null;
  const near = rough ? null : nearbyCare(roads, start, base, cap, PLACES, rng, drive);
  if (near) base = near.care;
  if (!base && !rough) {
    opener = roads.find(start.center, 140, 340, rng, { avoid: [start.lane], kinds: PLACES, rough: true, accept: vet((s) => within(drive(start.center, s.center), 140, 400 + k * 100)) });
    if (opener) {
      const from0 = opener.center, handy = vet((s) => drive(from0, s.center) < cap);
      budget = 20;
      base = roads.find(from0, 120, 320, rng, { avoid: [start.lane, opener.lane], rough: true, accept: (s) => handy(s) && !!tentSpot(roads, s) });
      if (!base) opener = null;
    }
  }
  if (opener || !base) {
    tent = true;
    base ??= roads.find(start.center, 120, 320, rng, { rough: true, accept: (s) => !!tentSpot(roads, s) }) ?? roads.find(start.center, 80, 400, rng, { rough: true });
    if (!base) return null;
    base.name = 'the medic tent';
  }
  const names = new Set<string>(), ails = shuffled(AILMENTS, rng), calls: Call[] = [], home = base.center;
  for (let i = 0; i < l.patients; i++) {
    const origin = i === 0 && dist(start.center, home) > 450 ? ([(start.center[0] * 0.45 + home[0] * 0.55), start.center[1] * 0.45 + home[1] * 0.55] as XZ) : home;
    const o = { avoid: [base.lane, start.lane, ...calls.map((c) => c.stop.lane)], kinds: rough ? undefined : PLACES, rough: true };
    const far = origin !== home ? 260 : l.spread, prev = calls[i - 1]?.stop.center;
    budget = 25;
    const stop = (i === 0 ? opener ?? near?.first : null) ?? (rough ? null : roads.find(origin, 120, far, rng, { ...o, accept: vet((s) => drive(s.center, home) < cap + (origin !== home ? dist(origin, home) : 0) && (!prev || drive(prev, s.center) < cap + 150)) })) ?? roads.find(origin, 120, far, rng, o);
    if (!stop) break;
    const back = Math.max(120, roads.length(stop.center, home, rough));
    const ail = ails[i % ails.length];
    const { name, look } = patientAt(stop.name, kit.student(rng, { outfit: ail.outfit, backpack: false }), names);
    calls.push({ name, ail, stop, back, urgent: false, p: new Patient(), look });
  }
  if (!calls.length) return null;
  const leads = new Map(calls.map((c) => [c, drive(start.center, c.stop.center)]));
  calls.sort((a, b) => leads.get(a)! - leads.get(b)!);
  calls[0].urgent = level >= 3 && calls.length > 1;
  if (level >= 8 && calls.length > 3) calls[3].urgent = true;
  const lead = roads.length(start.center, calls[0].stop.center, rough);
  let total = lead;
  for (let i = 0; i < calls.length; i += l.seats) {
    const trip = calls.slice(i, i + l.seats), first = trip[0];
    total += (i ? first.back : 0) + (trip.length - 1) * l.spread * 0.6 + trip[trip.length - 1].back;
  }
  const time = medicBudget(lead + calls[0].back, level);
  const queue = [...calls], spent = new Map(calls.map((c) => [c, 0])), care0 = base.center;
  let pos: XZ | null = null, held: Call[] = [];
  const ride = (d: number) => { const sec = medicSeconds(d); for (const c of queue) spent.set(c, spent.get(c)! + sec); for (const c of held) spent.set(c, spent.get(c)! + sec * MEDIC_ABOARD); };
  while (queue.length || held.length) {
    if (queue.length && held.length < l.seats) {
      const p: XZ | null = pos, ways = new Map(p ? queue.map((c) => [c, Math.min(drive(p, c.stop.center), dist(p, c.stop.center) * 3 + 150)]) : []), cost = (c: Call) => rank(c, ways.get(c)!);
      const c: Call = p ? queue.reduce((m, q) => (cost(q) < cost(m) ? q : m)) : queue[0];
      ride(p ? ways.get(c)! : lead);
      queue.splice(queue.indexOf(c), 1); held.push(c); pos = c.stop.center;
    } else { ride(held[held.length - 1].back); held = []; pos = care0; }
  }
  l.drain = 1 / Math.max(70, Math.max(...spent.values()) * mix(2.1, 1.6, k) + 15);
  for (const c of calls) c.p.condition = c.urgent ? Math.min(0.95, Math.max(0.6, spent.get(c)! * l.drain * mix(1.7, 1.45, k))) : 1;
  const face = roads.origin(from, calls[0].stop.lane) ?? start;
  return { level, start: face, rng, roads, pay: wageFor(total / kit.PACE.traffic + calls.length * 12, level), plan: { l, care: base, tent, calls, time } };
}

const within = (d: number, lo: number, hi: number) => d >= lo && d < hi;
const rank = (c: Call, d: number) => (d + 150) * (c.urgent ? 0.3 : 0.4 + c.p.condition);

function tentSpot(roads: Roads, s: Stop): XZ | null {
  const side = dist(local(s.center, s.yaw, 0, 5), s.curb) < dist(local(s.center, s.yaw, 0, -5), s.curb) ? 1 : -1;
  for (const sd of [side, -side]) { const p = roads.verge(s.center, s.yaw, s.width, sd, 3); if (p) return p; }
  return null;
}

export class MedicShift extends Shift<Plan> {
  kits: number;
  focus: Call | null = null;
  private met = false; private quality = 0; private jolted = false; private wear = 0; private joltAt = -9; private pitched = false; private think = 0.5; private rethink = 0; private loading: Call | null = null; private homeward = false; private beatAt = 0; private nurse: Figure | null = null;
  private rearWay: RearBoarding;

  constructor(s: Session, c: Setup<Plan>, v: Vehicle) { super(s, c, v); this.verb = 'ambulance'; this.kits = this.L.l.kits; this.rearWay = new RearBoarding(this); nurse(s.ctx.services.characters);
    patientsBack(this.L.calls, this.S.characters); }

  get waiting() { return this.L.calls.filter((c) => !c.p.saved && !c.p.aboard); }
  get aboard() { return this.L.calls.filter((c) => c.p.aboard); }
  get saved() { return this.L.calls.filter((c) => c.p.saved).length; }
  private get weakest() { return this.aboard.reduce<Call | undefined>((w, c) => (!w || c.p.condition < w.p.condition ? c : w), undefined); }

  start() {
    patientsBack(this.L.calls, this.S.characters);
    const { calls, care, tent } = this.L, first = calls[0];
    this.ride.siren = true;
    this.sound('police_radio', 0.7);
    this.say(WHO, `${calls.length === 1 ? '' : `${calls.length} calls! `}${first.name} ${first.ail.what}.${first.urgent ? fillPronouns(' Get {him} first!', first.look.gender) : ''}${calls.length > this.L.l.seats ? ` Only ${this.L.l.seats} seats.` : ''}`);
    for (const c of calls) c.unmark = this.s.marker({ id: `jobs-patient-${c.name}`, at: c.stop.lane, kind: 'medic', icon: 'cross', label: `Patient: ${c.name}`, ...(c.urgent ? { color: BAD } : {}) });
    this.s.marker({ id: 'jobs-care', at: care.lane, kind: 'hospital', icon: 'cross', color: COOL, label: tent ? 'Medic tent' : care.name });
    this.action({ label: () => `Look after ${this.weakest?.name ?? ''} (${this.kits} left)`, ready: () => this.kits > 0 && (this.weakest?.p.condition ?? 1) < 0.8, run: () => this.treat(),
      refusal: () => (!this.weakest ? '' : !this.kits ? 'No first-aid kits left' : `${this.weakest.name} is doing fine for now`) });
    this.focus = first;
    this.choose(); this.show();
  }

  private treat() {
    const c = this.weakest;
    if (!c || !this.kits) return;
    this.kits--; c.p.treat(); c.warned = false;
    this.sound('drawer', 0.6); this.sound('heal'); this.touch('heal', 0.7, 160);
    this.panel.callout(`${c.name} feels better`, GOOD, this.kits ? `${this.kits} ${this.kits === 1 ? 'kit' : 'kits'} left` : 'That was the last kit');
    this.chat(c.name, MENDED, -3);
    this.show();
  }

  crashed(force: number) {
    const on = this.aboard;
    if (!on.length || force < 4 || this.closing || this.s.elapsed - this.joltAt < 2) return;
    this.joltAt = this.s.elapsed;
    const was = on[0].p.condition;
    for (const c of on) c.p.jolt(force, this.L.l);
    this.jolted = true; this.think = 0; this.wear += was - on[0].p.condition;
    const lost = Math.round((was - on[0].p.condition) * 100);
    this.panel.callout('Rough ride!', BAD, lost ? `Patients −${lost}%` : '');
    if (lost >= 6) this.panel.flash(BAD);
    this.feel(Math.min(0.8, 0.3 + lost / 20), 200); this.sound('impact_plastic', 0.5);
    this.remark('jolt', pick(on, this.rng).name, OOPS, 8);
  }

  private choose() {
    const here = this.here, wait = this.waiting, on = this.aboard.length, care = this.L.care, weak = this.weakest;
    let next = this.focus && wait.includes(this.focus) ? this.focus : undefined;
    const drain = this.L.l.drain * MEDIC_ABOARD, reserve = weak ? weak.p.condition + this.kits * 0.25 : 9;
    const tooFar = (c: Call) => !!weak && reserve < (medicSeconds(dist(here, c.stop.lane) * 1.3) + medicSeconds(c.back)) * drain * 1.2;
    if (next && tooFar(next) && dist(here, next.stop.lane) > 40) next = undefined;
    const home = on > 0 && weak!.p.condition < 0.2 && !this.kits;
    if (!next && !home && !this.homeward && wait.length && on < this.L.l.seats && !this.loading) {
      const fits = wait.filter((c) => !tooFar(c));
      if (fits.length) {
        const road = this.s.sites.graph('car').reachFrom(here, 1500), cost = (c: Call) => rank(c, Math.min(1600, Math.max(dist(c.stop.lane, here), road(c.stop.center))));
        next = fits.map((c) => ({ c, k: cost(c) })).sort((a, b) => a.k - b.k)[0].c;
      }
    }
    this.focus = this.loading ?? (on >= this.L.l.seats || !next || home ? null : next);
    this.homeward = !this.focus && on > 0;
    if (this.focus) this.goal(`${this.focus.urgent ? 'Hurry to' : 'Pick up'} ${this.focus.name}`, this.focus.stop.lane);
    else if (on) this.goal(`Rush ${on === 1 ? weak!.name : 'everyone'} to ${care.name}`, care.lane);
  }

  private extend(from: XZ, before: number) {
    const f = this.focus, to = f ? this.c.roads.length(from, f.stop.center) + f.back : before;
    const owed = this.rearWay.refund(), grant = topUp(this.time + owed, before, to, this.level);
    this.addTime(grant + owed);
    return grant;
  }

  tick(dt: number) {
    const { l, care, calls, tent } = this.L, here = this.here;
    let worst = 1;
    const worn = this.rearWay.charged(dt), room = this.aboard.length < l.seats;
    for (const c of calls) {
      if (c.p.saved || c.boarding) continue;
      c.p.tick(worn, l);
      worst = Math.min(worst, c.p.condition);
      if (c.p.condition <= 0) { this.s.fail(`${c.name} waited too long and another crew took over`); return; }
      const d = dist(c.stop.lane, here);
      if (!c.p.aboard && c.fig === undefined && d < 200) c.fig = this.person(c.stop.curb, kit.yawTo(c.stop.curb, c.stop.lane), c.look, 'sit_ground');
      if (c.fig && c.fig.anim === 'sit_ground' && d < this.rearWay.rise) { const f = c.fig; f.play('idle'); f.after(0.7, () => { if (!c.boarding) { f.play('wave'); f.face(this.here); } }); }
      if (c.fig && !c.p.aboard) this.rearWay.wait(c.fig, c.ail.what, c.stop, room ? d : Infinity);
      if (!c.warned && c.p.condition < 0.28) {
        c.warned = true; this.think = 0;
        if (c.p.aboard) { this.alarm(`${c.name} needs help`, this.kits ? 'Use a first-aid kit' : `Head for ${care.name}`, 'notify'); this.remark('low', c.name, this.kits ? 'First aid? A hug? Anything?' : 'Are we there yet? My bones are asking.', 6); }
        else { this.alarm(`${c.name} is still waiting`, c.stop.name, 'notify'); this.remark(`low${c.name}`, WHO, `${c.name}’s still waiting out there. Move it!`, 999); }
      }
    }
    if (worst < 0.2 && (this.beatAt -= dt) <= 0) { this.beatAt = 1.2 + worst * 6; this.sound('heartbeat', 0.6); }
    if (tent && !this.pitched && dist(care.lane, here) < 260) {
      this.pitched = true;
      const p = tentSpot(this.c.roads, care);
      if (p) {
        const yaw = kit.yawTo(care.lane, p);
        this.put('tent', p, yaw);
        this.nurse = this.person(local(p, yaw, -2.2, 2.5), yaw + Math.PI, nurse(this.S.characters));
      }
    }

    if (this.loading) this.still(dt);
    else {
      const near = this.aboard.length < l.seats ? this.waiting.find((c) => dist(c.stop.lane, here) < 13) : undefined;
      if (near) { if (this.parked(near.stop.lane, 13, dt)) this.pickUp(near); }
      else if (this.aboard.length && this.parked(care.lane, 14, dt)) this.deliver();
      if (!this.s.live || this.closing) return;
    }
    if ((this.think -= dt) <= 0) { this.think = 0.25; if ((this.rethink -= 1) <= 0) { this.rethink = 2; this.choose(); this.chatter(); } this.show(); }
  }

  private chatter() {
    if (this.silence < 5 || this.loading || !this.target || dist(this.here, this.target) < 80) return;
    const on = this.aboard, c = on.find((o) => !o.chatted), f = this.focus;
    if (c) c.chatted = this.chat(c.name, c.ail.ride);
    else if (!on.length && f && !f.rang) f.rang = this.chat(`${f.name} (calling)`, CALLS);
  }

  private rear(side: number): XZ { return local(this.here, this.ride.yaw, -(this.ride.size.z / 2 + 0.6), side * 0.5); }
  private back(p: XZ): XZ { const a = this.rear(1), b = this.rear(-1); return dist(a, p) < dist(b, p) ? a : b; }

  private pickUp(c: Call) {
    c.boarding = true; this.loading = c;
    this.sound('handbrake', 0.4); this.feel(0.2); this.show();
    const inside = () => {
      c.boarding = false; c.p.aboard = true; this.loading = null;
      const kept = this.rearWay.keeps(c.fig); if (!kept) this.drop(c.fig); c.fig = null; c.unmark?.();
      if (!kept) this.sound('car_door', 0.8); this.sound('checkpoint', 0.7); this.pop(c.stop.lane); this.feel(0.3, 150);
      const pal = this.aboard.find((o) => o !== c);
      this.say(c.name, c.ail.hello);
      if (pal && !this.met) { this.met = true; this.retort(3.8, pal.name, this.any(CHUMMY)); }
      this.think = 0.25;
      this.choose(); this.show();
      const t = this.extend(c.stop.center, c.back);
      const full = this.aboard.length === this.L.l.seats && this.waiting.length > 0;
      this.panel.callout(`${c.name} is aboard`, full ? WARN : COOL, `+${t}s${full ? ' · Ambulance full' : ''}`);
    };
    const f = c.fig;
    if (f && this.rearWay.board(f, c.ail.what, c.stop.curb, inside, () => { c.boarding = false; this.loading = null; this.show(); })) return;
    if (f) { const goal = this.back(f.p); this.takeIn(f, goal, clamp(dist(f.p, goal) / 1.8, 2.6, 4.6), inside); }
    else inside();
  }

  private deliver() {
    const group = this.aboard, { care, calls } = this.L;
    let worst = 1;
    for (const c of group) leg(this.s, c.p.condition);
    for (const c of group) { c.p.aboard = false; c.p.saved = true; worst = Math.min(worst, c.p.condition); this.quality += Math.min(1, c.p.condition / mix(0.5, 0.4, hardness(this.level))) / calls.length; }
    const left = calls.length - this.saved;
    this.pop(care.lane, COOL); this.sound('collect', 0.8); this.feel(0.3, 150);
    if (this.nurse) { const n = this.nurse; n.face(this.here); n.play('clap', 'wave'); n.after(3, () => n.play('idle')); }
    const stepped = this.rearWay.alight(group.map((c) => ({ look: c.look, what: c.ail.what })), care.curb, (f, i) => {
      const to = local(care.curb, care.yaw, i * 1.6 - 1.6);
      f.walk(() => to, 1.6, () => this.dismiss(f, 'wave', 2 + i)); f.around(this.ride);
    });
    if (!stepped) group.forEach((c, i) => this.later(i * 0.45 + 0.01, () => {
      const side = dist(this.rear(1), care.curb) < dist(this.rear(-1), care.curb) ? 1 : -1, door = this.rear(side), f = this.person(door, this.ride.yaw + Math.PI, c.look);
      if (!f) return;
      const to = local(care.curb, care.yaw, i * 1.6 - 1.6);
      f.leave(this.ride, () => { f.walk(() => to, 1.8, () => this.dismiss(f, 'wave', 2 + i)); f.around(this.ride); });
    }));
    if (!left) {
      this.combo.hit(!this.jolted);
      if (this.combo.top >= 2) this.award(this.c.pay * 0.05, 'Smooth shift', GOOD); else this.cheerUp(group.length > 1 ? 'Patients delivered' : `${group[0].name} delivered`);
      this.holdEnd = true; this.ride.siren = false; this.show();
      medicJudged(this.s, this.quality, mix(0.5, 0.4, hardness(this.level)), this.wear / Math.max(1, Math.ceil(calls.length / this.L.l.seats)), medicScore);
      this.finish(calls.length > 1 ? `${calls.length} patients safe` : `${group[0].name} is safe`, [group[0].name, group[0].ail.thanks], medicScore(this.quality, this.wear / Math.max(1, Math.ceil(calls.length / this.L.l.seats))), 1, 1.4 + group.length * 0.4);
      return;
    }
    this.focus = null; this.homeward = false; this.choose();
    const t = this.extend(care.center, 0);
    this.say(group[0].name, group[0].ail.thanks);
    const clean = !this.jolted && worst > 0.3;
    this.jolted = false;
    const n = this.combo.hit(clean);
    if (n) this.award(this.c.pay * 0.04 * Math.min(n, 5), `Smooth delivery ×${n}`, WARN, `+${t}s`);
    else this.panel.callout(clean ? 'Smooth delivery' : 'Delivered', clean ? GOOD : COOL, `+${t}s`);
    this.show();
  }

  giveUp() { this.rearWay.callOff(); super.giveUp(); }

  private show() {
    const { calls, l } = this.L, on = this.aboard;
    this.s.step.progress = `${this.saved}/${calls.length} safe`;
    const list = [...on, ...this.waiting.sort((a, b) => Number(b === this.focus) - Number(a === this.focus) || a.p.condition - b.p.condition)].slice(0, 5);
    this.panel.bars(list.map((c): Bar => ({ label: `${c.p.aboard ? '● ' : c === this.focus ? '▸ ' : ''}${c.name}`, value: c.p.condition, urgent: c.p.condition < 0.28, text: `${c.p.aboard ? 'Aboard · ' : c.urgent ? 'Priority · ' : ''}${Math.ceil(c.p.condition * 100)}%` })));
    const help = !on.length ? '' : this.kits ? ` · ${this.kits} ${this.kits === 1 ? 'kit' : 'kits'}, [E] to use` : ' · No kits left';
    const seats = calls.length > 1 ? `Seats ${on.length}/${Math.min(l.seats, calls.length)}` : '';
    this.panel.say(this.loading ? `${this.loading.name} is climbing in` : on.length ? `${seats || 'Drive gently'}${help}` : `${seats ? `${seats} · ` : ''}Stop in the ring by a patient`);
  }

  paint() {
    if (this.closing) return;
    const here = this.here;
    for (const c of this.L.calls) {
      if (c.p.saved || c.p.aboard || c.boarding) continue;
      const d = dist(c.stop.lane, here), col = c.p.condition < 0.28 ? BAD : this.s.color;
      if (c === this.focus || (d < 200 && this.aboard.length < this.L.l.seats)) this.beacon(c, c.stop.lane, c === this.focus ? 4.5 : 3.5, col, 'cross', c === this.focus);
    }
    if (!this.focus || this.aboard.length) this.beacon('care', this.L.care.lane, 5, this.focus ? COOL : GOOD, 'check');
  }
}
