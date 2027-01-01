import { plannedAllowed } from '../../peaceful-missions/jobs/variants.ts';
import { watchMedics } from '../../companions/jobs.ts';
import type { XZ } from '../../../../core/data.ts';
import type { Anim, Appearance } from '../../../characters/api.ts';
import { distance } from '../../controls/units.ts';
import { dist } from '../../graph.ts';
import type { Icon } from '../../icons.ts';
import { BAD, COOL, GOOD, WARN, type Bar } from '../../packs/jobs/panel.ts';
import { local, type Rng, type Roads, type Stop } from '../../packs/jobs/roads.ts';
import { clamp, hardness, mix } from '../../packs/jobs/rules.ts';
import type { Shift } from '../../packs/jobs/shift.ts';
import type { Role } from '../../play-real/api.ts';
import type { Act, Actor, Advice, CallDef, CallRun, CallSpec, Desk, Dest, Errand, ErrandOpts, Lines, Patient, PatientOpts, PatientState, Result } from './api.ts';
import { CHUMMY, GAVE_UP, HURRY, LOW, MENDED, OOPS, THANKS, WHO } from './lines.ts';
import { ASIDE, ASIDE_CAP, Knocked } from '../../play-fix/medic/bystanders.ts';
import { seatsFor } from '../../play-fix/medic/seats.ts';
import { notice, Patience, ramp, Tempers, Voice } from '../../play-patience/patience.ts';
import { driveLen, setBack, walkable } from './places.ts';
import { CLIPPED, clipCost, clipHurt, GAVE_UP_NOTE, JOLT_CAP, JOLTED, joltCost, NUDGE_CAP, NURSE, type Clip } from './temper.ts';
import { allowance, crashCost, destValue, KIT, legTime, LOST, paceKeep, patientScore, RideFeel, shiftScore, strainCost } from './model.ts';
import { castLook } from '../persona.ts';
import { castCall, helperRole, medicName, patientRole } from './people.ts';

export interface Body extends Actor {
  board(done: (kept?: boolean) => void, what?: string, balk?: () => void): void;
  wait?(what: string, stop: Stop, far: number): void;
  dismiss(bye?: Anim, wait?: number): void;
  free?(): void;
}

export type Tone = 'good' | 'warn' | 'bad' | 'info';

export interface Ahead {
  rng(spec: CallSpec): Rng;
  due(c: Open, id: string, p: XZ, open: boolean, need: boolean): boolean;
  body(c: Open, id: string, at: XZ, yaw: number, look: Appearance, pose: Anim, role: Role, name?: string): Body | null;
  prop(c: Open, id: string, what: string, at: XZ, yaw: number): void;
  far(p: XZ): boolean;
  stow(b: Body): void;
  shut(c: Open): void;
}

export interface World {
  sh: Shift<unknown> | null;
  me(): XZ; car(): XZ; yaw(): number; driving(): boolean;
  time: number;
  ahead?: Ahead;
  unseen(p: XZ): boolean;
  body(at: XZ, yaw: number, look: Appearance, pose: Anim, role: Role, name?: string): Body | null;
  alight(look: Appearance, to: Stop, i: number): void;
  alightAll?(people: { look: Appearance; what: string; name: string }[], to: Stop): boolean;
  rise?: number;
  charged?(dt: number): number;
  refund?(): number;
  prop(id: string, at: XZ, yaw: number): (() => void) | void;
  mark(id: string, at: XZ | (() => XZ), label: string, icon: Icon, color?: string, kind?: string): () => void;
  say(who: string, text: string, queue: boolean): void;
  chat(who: string, text: string): boolean;
  tell(text: string, note: string, tone: Tone): void;
  sound(name: string, volume?: number): void;
  pop(at: XZ, color?: string): void;
  award(share: number, what: string, note: string): void;
  fail(why: string): void;
  won(score: number, bye: [string, string] | undefined): void;
}

export interface Plan {
  calls: (CallSpec & { wave: number; fig?: unknown })[];
  care: Dest[];
  seats: number; kits: number; strikes: number;
  time: number;
}

type How = 'park' | 'pass' | 'walk' | 'either';
export interface Task {
  key: object; text: string; at: XZ; how: How; park: XZ; radius: number; dwell: number;
  call: Open | null; optional: boolean; suggest: boolean; priority: number; icon: Icon; color?: string;
  patient?: Pat; dest?: Dest; run(): void;
}

class Pat implements Patient {
  name: string; look: Appearance; state: PatientState = 'waiting'; dest?: Dest; score = 0;
  comfort: number; drain: number; rideDrain = 0.3; fragile: number; seats: number; stop: Stop; pickup: 'auto' | 'manual'; radius: number;
  dests: Dest[]; tag: string; goal: string; bonus: number; priority: number; lines: Lines; data: Record<string, any>;
  call: Open; spot: XZ; pose: Anim; greet: boolean; actor: Body | null = null; tried = false; warned = false; chatted = false;
  own = false;
  hurt = 0; down = 0; alone = 0; standby: boolean; escorting = 0; unmark?: () => void; boarding = 0; done?: (kept?: boolean) => void;
  constructor(call: Open, o: PatientOpts, look: Appearance, dests: Dest[], patience: number) {
    this.call = call; this.name = o.name; this.look = look; this.stop = o.stop ?? call.spec.stop; this.spot = o.at ?? this.stop.curb;
    this.standby = !!o.standby; this.pose = o.pose ?? 'sit_ground'; this.pickup = o.pickup ?? 'auto'; this.greet = o.greet ?? this.pickup === 'auto';
    this.comfort = o.comfort ?? 1; this.drain = 1 / (o.patience ?? patience); this.fragile = o.fragile ?? 1; this.seats = o.seats ?? 1;
    this.radius = o.radius ?? 13; this.dests = o.dests ?? dests; this.tag = o.tag ?? ''; this.goal = o.goal ?? `Pick up ${o.name}`;
    this.bonus = o.bonus ?? 0; this.priority = o.priority ?? 1; this.lines = o.lines ?? {}; this.data = o.data ?? {};
  }
  get what(): string { const s = this.call.spec; return (s.data as { tale?: { what?: string } } | undefined)?.tale?.what ?? `${s.variant} ${s.title}`.toLowerCase(); }
  get p(): XZ { return this.actor && !this.actor.gone ? this.actor.p : this.spot; }
}

interface Job extends ErrandOpts { call: Open; done: boolean; unmark?: () => void; held: number }
interface Extra { call: Open; at: XZ; look: Appearance; pose: Anim; face?: XZ; role: Role; name?: string; ready?: (a: Actor) => void; actor: Body | null; tried: boolean; off: boolean; dismiss(bye?: Anim): void }

export class Open implements Desk {
  r: Rounds; spec: CallSpec & { fig?: unknown }; run: CallRun = {}; t = 0; hold = false; bonus = 0; over = false;
  patients: Pat[] = []; jobs: Job[] = []; extras: Extra[] = []; props: { id: string; at: XZ; yaw: number }[] = [];
    held?: (() => void)[]; own?: Rng;
  slack = 0; shared = false; timers: { t: number; fn: () => void }[] = []; marks: (() => void)[] = []; lead: number;
  constructor(r: Rounds, spec: CallSpec, lead: number) { this.r = r; this.spec = castCall(spec); this.lead = lead; }
  get data() { return this.spec.data; }
  get roads() { return this.r.roads; }
  get level() { return this.r.level; }
  get hard() { return hardness(this.r.level); }
  get rng() { return this.own ?? this.r.rng; }
  get sh() { return this.r.w.sh; }
  get me() { return this.r.w.me(); }
  get car() { return this.r.w.car(); }
  get carYaw() { return this.r.w.yaw(); }
  get driving() { return this.r.w.driving(); }
  get feel() { return this.r.feel; }
  get time() { return this.r.w.time; }
  get care() { return this.r.plan.care; }
  get aboard() { return this.r.aboard; }
  get seats() { return this.r.plan.seats; }
  get free() { return this.r.free; }
  get loading() { return !!this.r.loading; }
  get kits() { return this.r.kits; }
  set kits(n: number) { this.r.kits = Math.max(0, n); }

  patient(o: PatientOpts): Patient {
    const role = o.look?.role || patientRole(this.spec.variant, this.spec.venue?.name, o.outfit);
    const look: Appearance = castLook({ seed: Math.floor(this.rng() * 1e6), outfit: o.outfit ?? 'student', backpack: false, ...o.look }, { role, name: o.name, gender: this.spec.people?.[o.name] });
    const name = medicName(look.gender!, look.seed ?? 0, o.name);
    const p = new Pat(this, name === o.name ? o : { ...o, name }, look, [...this.care], Math.max(80, (this.lead + this.spec.work) * mix(2.3, 1.8, this.hard)));
    if (!o.at) p.spot = setBack(this.roads, p.stop);
    this.patients.push(p);
    if (!p.standby) this.pin(p);
    this.r.dirty = true;
    return p;
  }
  private out(f: () => void) { if (this.held) this.held.push(f); else f(); }
  private pinLater(f: () => () => void): () => void {
    if (!this.held) return f();
    let off: (() => void) | undefined, gone = false;
    this.held.push(() => { if (!gone) off = f(); });
    return () => { gone = true; off?.(); };
  }
  pin(p: Pat) { p.unmark = this.pinLater(() => this.r.w.mark(`jobs-patient-${++this.r.ids}`, () => (p.pickup === 'auto' ? p.stop.lane : p.p), `${p.name}${p.tag ? ` · ${p.tag}` : ''}`, this.spec.icon ?? 'cross', undefined, 'medic')); }
  wake(p: Patient) { const q = p as Pat; if (q.standby && q.state === 'waiting') { q.standby = false; this.pin(q); this.r.dirty = true; } }
  board(p: Patient) { return this.r.board(p as Pat); }
  escort(p: Patient, speed = 3.4) { const q = p as Pat; if (q.state === 'waiting') { q.escorting = speed; q.pickup = 'manual'; q.greet = false; this.r.dirty = true; } }
  release(p: Patient, score: number, bye: Anim = 'wave') {
    const q = p as Pat;
    if (q.state !== 'waiting') return;
    q.state = 'done'; q.score = clamp(score + q.bonus); q.unmark?.(); q.escorting = 0;
    q.actor?.dismiss(bye); q.actor = null; this.r.dirty = true;
  }
  soothe(p: Patient, by: number) { const q = p as Pat; q.comfort = clamp(q.comfort + by, 0.001, 1); if (q.comfort > 0.35) q.warned = false; }
  errand(o: ErrandOpts): Errand {
    const j: Job = { ...o, call: this, done: false, held: 0 };
    j.unmark = this.pinLater(() => this.r.w.mark(`jobs-errand-${++this.r.ids}`, o.at, o.label ?? o.text, o.icon ?? this.spec.icon ?? 'cross', o.color, 'medic'));
    this.jobs.push(j); this.r.dirty = true;
    return { get done() { return j.done; }, get text() { return j.text; }, set text(t: string) { j.text = t; }, cancel: () => { j.done = true; j.unmark?.(); this.r.dirty = true; } };
  }
  extra(at: XZ, o: Parameters<Desk['extra']>[1] = {}) {
    const role = o.look?.role || (o.group || o.name ? helperRole(o.group, o.outfit) : patientRole(this.spec.variant, this.spec.venue?.name, o.outfit));
    const look = castLook({ seed: Math.floor(this.rng() * 1e6), outfit: o.outfit ?? 'casual', backpack: false, ...o.look }, { role, name: o.name, gender: o.name ? this.spec.people?.[o.name] : undefined });
    const name = o.name && medicName(look.gender, look.seed ?? 0, o.name);
    const e: Extra = { call: this, at, look, pose: o.pose ?? 'idle', face: o.face, role: o.role ?? 'extra', name, ready: o.ready, actor: null, tried: false, off: false,
      dismiss(bye) { e.off = true; e.actor?.dismiss(bye); e.actor = null; } };
    this.extras.push(e);
    return e;
  }
  prop(id: string, at: XZ, yaw = 0) { this.props.push({ id, at, yaw }); }
  mark(at: XZ | (() => XZ), label: string, o: { icon?: Icon; color?: string } = {}) { const off = this.pinLater(() => this.r.w.mark(`jobs-mark-${++this.r.ids}`, at, label, o.icon ?? 'cross', o.color)); this.marks.push(off); return off; }
  private text(t: string | readonly string[]) { return typeof t === 'string' ? t : this.any(t); }
  radio(t: string | readonly string[]) { const s = this.text(t); this.out(() => this.r.w.say(WHO, s, true)); }
  say(who: string, t: string | readonly string[]) { const s = this.text(t); this.out(() => this.r.w.say(who, s, false)); }
  chat(who: string, t: string | readonly string[]) { return this.held ? false : this.r.w.chat(who, this.text(t)); }
  any<T>(list: readonly T[]): T { return list[Math.floor(this.rng() * list.length)]; }
  tell(text: string, note = '', tone: Tone = 'info') { this.out(() => this.r.w.tell(text, note, tone)); }
  sound(name: string, volume?: number) { this.out(() => this.r.w.sound(name, volume)); }
  addTime(sec: number) { this.out(() => { this.r.w.time += sec; }); }
  award(share: number, what: string, note = '') { this.out(() => this.r.w.award(share, what, note)); }
  chose(choice: string, option: string) { this.r.choices.push({ kind: this.spec.kind, choice, option }); }
  later(t: number, fn: () => void) { this.timers.push({ t, fn }); }
  drive(a: XZ, b: XZ) { return this.r.drive(a, b); }
  finish(r: Partial<Result> = {}) { this.r.close(this, r); }
}

const pos = (a: XZ | (() => XZ)) => (typeof a === 'function' ? a() : a);
const yawTo = (a: XZ, b: XZ) => Math.atan2(-(b[0] - a[0]), -(b[1] - a[1]));

export class Rounds {
  w: World; plan: Plan; roads: Roads; level: number; rng: Rng; defs: Record<string, CallDef>;
  feel = new RideFeel();
  kits: number; ids = 0; t = 0; wave = -1; lost = 0; over = false; dirty = true;
  bold = false;
  piloted = false;
  open: Open[] = [];
  queue: Plan['calls'] = [];
  results: { kind: string; variant: string; place: string; score: number; weight: number; secs: number }[] = [];
  choices: { kind: string; choice: string; option: string }[] = [];
  tasks: Task[] = [];
  focus: Task | null = null;
  loading: Pat | null = null;
  private think = 0; private still = 0; private joltAt = -9; private met = false; private bye?: [string, string];
  private destMarks = new Map<string, () => void>();
  private legs = new Map<string, number>();
  private dwell = new Map<object, number>();
  private ordered = new Set<number>(); private quiet = 0; private roughAt = -9; private gap = 0; private order: number[] = [];

  constructor(w: World, plan: Plan, roads: Roads, level: number, rng: Rng, defs: Record<string, CallDef>) {
    this.w = w; this.plan = plan; this.roads = roads; this.level = level; this.rng = rng; this.defs = defs; this.kits = plan.kits;
    this.order = [...new Set(plan.calls.map((c) => c.wave))];
  }

  get all() { return this.open.flatMap((c) => c.patients); }
  get aboard() { return this.all.filter((p) => p.state === 'aboard'); }
  get free() { return seatsFor(this.plan.seats, this.all); }
  private room(p: Pat) { return p.seats <= seatsFor(this.plan.seats, this.all, p); }
  get weakest() { return this.aboard.reduce<Pat | undefined>((w, p) => (!w || p.comfort < w.comfort ? p : w), undefined); }
  get led() { return this.all.find((p) => p.escorting && p.state === 'waiting'); }
  get afoot() {
    const me = this.w.me();
    return this.tasks.some((t) => (t.how === 'walk' || t.how === 'either') && dist(t.at, me) < 160) || this.open.some((c) => c.run.afoot?.() || c.patients.some((p) => p.escorting && p.state !== 'aboard' && p.state !== 'done' && p.state !== 'lost'));
  }

  drive(a: XZ, b: XZ) {
    const d0 = dist(a, b);
    if (d0 < 80) return d0;
    const k = `${Math.round(a[0] / 80)},${Math.round(a[1] / 80)},${Math.round(b[0] / 20)},${Math.round(b[1] / 20)}`;
    let r = this.legs.get(k);
    if (r === undefined) { r = driveLen(this.roads, a, b) / d0; if (this.legs.size > 800) this.legs.clear(); this.legs.set(k, r); }
    return d0 * r;
  }

  private opening = 0;
  start() { this.prepare(); this.nextWave(); this.refresh(); }

  waiting = new Map<CallSpec, Open>();
  private prepare() {
    const A = this.w.ahead;
    if (!A) return;
    for (const spec of this.plan.calls) {
      if (!plannedAllowed('jobs-medic', spec)) continue;
      const c = new Open(this, spec, legTime(spec.stop.leg));
      c.shared = this.plan.calls.filter((q) => q.wave === spec.wave).length > 1;
      c.held = []; c.own = A.rng(spec);
      try { c.run = this.defs[spec.kind].make(c); c.run.start?.(); } catch (e) { console.warn(`[activities] medic ${spec.kind}`, e); continue; }
      for (const p of c.patients) p.own = p.drain === 1 / Math.max(80, (c.lead + spec.work) * mix(2.3, 1.8, c.hard));
      this.waiting.set(spec, c);
    }
  }
  stage() { if (this.w.ahead && !this.over) this.lay(this.w.ahead); }

  private nextWave() {
    this.wave++;
    if (this.wave >= this.order.length) { this.end(); return; }
    this.queue = this.plan.calls.filter((c) => c.wave === this.order[this.wave]);
    this.begin(this.queue.shift()!);
  }

  private begin(spec: Plan['calls'][number]) {
    if (!plannedAllowed('jobs-medic', spec)) { if (this.queue.length) this.begin(this.queue.shift()!); else if (!this.open.length) this.nextWave(); return; }
    const lead = legTime(this.roads.router ? this.roads.length(this.w.car(), spec.stop.center) : this.drive(this.w.car(), spec.stop.center));
    const early = this.waiting.get(spec), c = early ?? new Open(this, spec, lead);
    c.shared = this.plan.calls.filter((q) => q.wave === spec.wave).length > 1;
    const need = allowance(lead + spec.work, this.level);
    if (this.wave === 0 && !this.open.length && !this.results.length) this.opening = need;
    else if (this.open.length) this.w.time += Math.round(allowance(spec.work + lead * 0.5, this.level) * 0.7);
    else this.w.time = need + Math.min(25, this.w.time * 0.4);
    this.open.push(c);
    this.w.sound('police_radio', 0.7);
    this.w.say(WHO, spec.radio, true);
    if (this.results.length || this.open.length > 1) this.w.tell(spec.title, spec.venue.name, this.defs[spec.kind].slot === 'finale' ? 'warn' : 'info');
    if (early) {
      this.waiting.delete(spec);
      const k = Math.max(80, (c.lead + spec.work) * mix(2.3, 1.8, c.hard)) / Math.max(80, (lead + spec.work) * mix(2.3, 1.8, c.hard));
      for (const p of c.patients) if (p.own) p.drain *= k;
      c.lead = lead;
      const held = c.held ?? []; c.held = undefined;
      for (const f of held) f();
    } else {
      c.run = this.defs[spec.kind].make(c);
      c.run.start?.();
    }
    this.dirty = true;
  }

  board(p: Pat) {
    if (p.state !== 'waiting' || p.standby || this.over || p.call.over || !this.room(p)) return false;
    if (this.open.length > 1 && !this.ordered.has(this.wave)) { this.ordered.add(this.wave); this.choices.push({ kind: p.call.spec.kind, choice: 'order', option: p.call.spec.kind }); }
    p.state = 'boarding'; p.boarding = -dist(p.p, this.w.car()) / 2 - (this.loading ? 15 : 0); p.escorting = 0; p.unmark?.();
    this.loading = p; this.dirty = true;
    this.w.sound('handbrake', 0.4);
    const inside = (p.done = (kept?: boolean) => {
      if (p.state !== 'boarding' || this.over) return;
      const owed = this.w.refund?.() ?? 0;
      if (owed > 0) this.w.time += owed;
      p.state = 'aboard'; p.actor = null; p.done = undefined;
      this.loading = this.all.find((q) => q.state === 'boarding') ?? null;
      this.feel.hush(1);
      if (!kept) this.w.sound('car_door', 0.8); this.w.sound('checkpoint', 0.7); this.w.pop(this.w.car());
      if (p.lines.hello) this.w.say(p.name, p.lines.hello, false);
      const pal = this.aboard.find((q) => q !== p);
      if (pal && !this.met) { this.met = true; p.call.later(4, () => { if (pal.state === 'aboard') this.w.chat(pal.name, pal.call.any(CHUMMY)); }); }
      this.w.tell(`${p.name} is aboard`, this.free <= 0 && this.all.some((q) => q.state === 'waiting') ? 'Ambulance full' : p.dests.length > 1 ? 'Choose where to take them' : '', this.free <= 0 ? 'warn' : 'info');
      p.call.run.boarded?.(p);
      this.focus = null; this.heading = ''; this.dirty = true;
    });
    const balk = p.pickup === 'auto' ? () => {
      if (p.state !== 'boarding' || this.over || p.call.over) return;
      p.state = 'waiting'; p.done = undefined; p.call.pin(p);
      this.loading = this.all.find((q) => q.state === 'boarding') ?? null;
      this.dirty = true;
    } : undefined;
    if (p.actor && !p.actor.gone) p.actor.board(inside, p.what, balk); else inside();
    return true;
  }

  private options(p: Pat) { const o = p.dests.filter((d) => (d.room ?? 1) > 0); return o.length ? o : p.dests.length ? p.dests.slice(0, 1) : this.plan.care.slice(0, 1); }
  private takes(p: Pat, d: Dest) { return this.options(p).find((q) => q.id === d.id); }

  private drop(d: Dest) {
    const group = this.aboard.filter((p) => this.takes(p, d)).sort((a, b) => this.takes(b, d)!.worth - this.takes(a, d)!.worth || a.comfort - b.comfort).slice(0, Math.max(1, d.room ?? 99));
    if (!group.length) return;
    let gain = 0, pay = 0;
    const out = !!this.w.alightAll?.(group.map((p) => ({ look: p.look, what: p.what, name: p.name })), d.stop);
    group.forEach((p, i) => {
      const mine = this.takes(p, d)!;
      p.state = 'done'; p.dest = mine; p.score = patientScore(p.comfort, mine.worth, p.bonus, p.hurt);
      gain += mine.time ?? 0; pay += mine.pay ?? 0;
      if (p.dests.length > 1 && !i) this.choices.push({ kind: p.call.spec.kind, choice: 'dest', option: d.kind === 'clinic' || d.kind === 'tent' ? d.kind : d.id.split(':')[0] });
      if (!out) this.w.alight(p.look, d.stop, i);
    });
    if (d.room !== undefined) d.room = Math.max(0, d.room - group.length);
    this.temper.soothe(10 * group.length, this.t);
    const kit = d.kits && this.kits < 3 ? d.kits : 0;
    this.kits += kit;
    this.w.time += gain;
    this.w.pop(d.stop.lane, COOL); this.w.sound('collect', 0.8);
    const first = group[0], thanks = first.dest?.thanks ?? first.lines.thanks ?? first.call.any(THANKS);
    this.bye = [first.name, thanks];
    this.w.say(first.name, thanks, false);
    const note = [gain ? `+${gain}s` : '', kit ? '+1 kit' : ''].filter(Boolean).join(' · ');
    const what = group.length > 1 ? `${group.length} dropped off` : `${first.name} dropped off`;
    if (pay) this.w.award(pay, what, note); else this.w.tell(what, note, 'good');
    this.heading = '';
    for (const p of group) if (!p.call.over) p.call.run.dropped?.(p, p.dest!);
    this.focus = null; this.dirty = true;
  }

  private lose(p: Pat) {
    p.state = 'lost'; p.score = LOST; p.unmark?.(); p.escorting = 0; this.lost++;
    p.actor?.dismiss('idle', 1); p.actor = null;
    this.w.tell(`${p.name} gave up waiting`, this.lost < this.plan.strikes ? GAVE_UP_NOTE[this.plan.strikes - this.lost > 1 ? 0 : 1] : '', 'bad');
    this.w.say(WHO, p.call.any(GAVE_UP).replace('{n}', p.name), false);
    this.dirty = true;
    if (this.lost >= this.plan.strikes) { this.over = true; this.w.fail('Too many patients gave up waiting'); return; }
    p.call.run.lost?.(p);
  }

  close(c: Open, r: Partial<Result>) {
    if (c.over || this.over) return;
    const mean = c.patients.length ? c.patients.reduce((t, p) => t + p.score, 0) / c.patients.length : 1;
    const par = (c.lead + c.spec.work) * (c.shared ? 1.6 : 1.15) + c.slack;
    const score = clamp((r.score ?? mean * paceKeep(c.t, par)) + c.bonus);
    this.results.push({ kind: c.spec.kind, variant: c.spec.variant, place: c.spec.venue.name, score, weight: c.spec.weight ?? 1, secs: c.t });
    if (r.bye) { this.bye = r.bye; this.w.say(r.bye[0], r.bye[1], false); }
    if (r.title) this.w.tell(r.title, r.note ?? '', score > 0.6 ? 'good' : 'warn');
    this.shut(c);
    this.open = this.open.filter((q) => q !== c);
    this.focus = null; this.dirty = true;
    for (const q of this.open) {
      const going = q.patients.some((p) => p.state === 'aboard' || p.state === 'boarding'), car = this.w.car();
      const left = going ? legTime(this.drive(car, q.spec.end)) : legTime(this.drive(car, q.spec.stop.center)) + q.spec.work;
      this.w.time = Math.max(this.w.time, allowance(left, this.level));
    }
    if (this.queue.length) this.begin(this.queue.shift()!);
    else if (!this.open.length) { if (this.wave + 1 >= this.order.length) this.end(); else this.gap = 1.5; }
  }

  private shut(c: Open) {
    c.over = true;
    try { c.run.end?.(); } catch (e) { console.warn('[activities] medic end', e); }
    for (const p of c.patients) { p.unmark?.(); if (p.actor && p.state === 'waiting') p.actor.dismiss('idle', 1); }
    for (const j of c.jobs) { j.done = true; j.unmark?.(); }
    for (const e of c.extras) if (!e.off) e.dismiss('idle');
    for (const m of c.marks) m();
    this.w.ahead?.shut(c);
    if (this.loading?.call === c) this.loading = null;
  }

  get score() {
    const w = this.results.reduce((t, r) => t + r.weight, 0) || 1;
    return shiftScore(this.results.reduce((t, r) => t + r.score * r.weight, 0) / w);
  }
  private end() { this.over = true; this.tasks = []; this.focus = null; this.clearMarks(); this.w.won(this.score, this.bye); }
  private clearMarks() { for (const m of this.destMarks.values()) m(); this.destMarks.clear(); }
  stop() { this.over = true; for (const c of this.open) { c.over = true; try { c.run.end?.(); } catch (e) { console.warn('[activities] medic end', e); } } this.open = []; this.tasks = []; }

  treat() {
    const p = this.weakest;
    if (!p || !this.kits) return;
    this.kits--; p.call.soothe(p, KIT);
    this.w.sound('heal'); this.w.tell(`${p.name} feels better`, this.kits ? `${this.kits} left` : 'That was the last kit', 'good');
    this.w.chat(p.name, p.call.any(MENDED));
  }

  act(): Act | null {
    for (const c of [this.focus?.call, ...this.open]) if (c && !c.over && c.run.act?.ready()) return c.run.act;
    const p = this.weakest;
    if (!p || !this.kits || p.comfort >= 0.7) return null;
    return { label: () => `Look after ${p.name} (${this.kits} left)`, ready: () => true, run: () => this.treat(), auto: (bold) => !bold && p.comfort < 0.5 };
  }

  private clipped = -99; private brushed = -99; private knocked = new Knocked<Appearance>();
  readonly temper = new Patience({ settle: 8, recover: 1.2 });
  private riders = new Tempers<Pat>((p) => ({ fuse: clamp(p.fragile, 0.7, 1.5) }));
  private voice = new Voice();
  clip(who: string, look?: Appearance, c: Clip = { speed: 7, down: true }) {
    if (this.over || this.t - this.clipped < (c.nudge ? 4 : 3) || (c.nudge && this.t - this.brushed < 4)) return;
    if (c.nudge) this.brushed = this.t; else this.clipped = this.t;
    const p = this.all.find((q) => q.look === look && q.state === 'waiting');
    const aside = !!look && !p && !c.staff;
    const cost = clipCost({ ...c, again: c.again && this.knocked.again(look, !c.nudge) }) * (aside ? ASIDE : 1);
    const before = this.temper.strain(this.t);
    const felt = this.temper.note(cost, this.t, 1, c.nudge ? NUDGE_CAP : aside ? ASIDE_CAP : before < 15 ? 95 : undefined);
    if (p) { const h = clipHurt(cost); p.call.soothe(p, -h.comfort); p.bonus -= h.score; }
    if (felt.mood === 'done') { this.over = true; this.w.fail('Nurse Odessa pulled you off the road'); return; }
    const name = who || 'Someone';
    if (c.nudge) { this.w.chat(name, this.voice.say(CLIPPED[felt.mood])); return; }
    const car = this.w.car(), at = { x: car[0], z: car[1] };
    for (const q of this.all) if (q !== p && q.state === 'waiting' && !q.standby && q.actor) {
      const seen = notice({ x: q.p[0], z: q.p[1] }, q.actor.yaw, at, ramp(cost, 40, 90, 0.4, 0.9));
      if (seen > 0.2) q.call.soothe(q, -0.04 * seen);
    }
    this.w.tell(`${name} got clipped`, p ? `Comfort −${Math.round(clipHurt(cost).comfort * 100)}%` : '', felt.mood === 'easy' ? 'warn' : 'bad');
    if (felt.mood === 'cross' || !who) this.w.say(WHO, this.voice.say(NURSE[felt.mood]), false);
    else this.w.say(name, this.voice.say(CLIPPED[felt.mood]), false);
  }
  private gripe(p: Pat, cost: number) {
    const { mood } = this.riders.of(p).note(cost, this.t, 1, JOLT_CAP);
    return this.voice.say(mood === 'easy' ? p.lines.ouch ?? OOPS : JOLTED[mood === 'sore' ? 'sore' : 'cross']);
  }

  crash(force: number) {
    if (this.over || force < 4 || this.t - this.joltAt < 2) return;
    this.joltAt = this.t; this.feel.hush(0.6);
    for (const c of [...this.open]) c.run.crashed?.(force);
    const on = this.aboard;
    if (!on.length) return;
    let most = 0;
    for (const p of on) { const k = crashCost(force, p.fragile, this.level); most = Math.max(most, k); p.hurt += k; p.call.soothe(p, -k); }
    this.w.tell('Rough ride!', `Comfort −${Math.round(most * 100)}%`, 'bad');
    this.w.sound('impact_plastic', 0.5);
    const p = on[0];
    this.w.chat(p.name, this.gripe(p, joltCost(force)));
  }

  tick(dt: number) {
    if (this.over) return;
    this.t += dt;
    if (this.opening) { if (this.w.time < this.opening) this.w.time = this.opening; this.opening = 0; }
    if (this.gap > 0 && (this.gap -= dt) <= 0) { this.nextWave(); if (this.over) return; }
    if (this.queue.length && this.open.length) {
      const d = dist(this.w.car(), this.queue[0].stop.center);
      if ((d > 130 || this.waiting.has(this.queue[0]) || this.w.unseen(this.queue[0].stop.curb)) && (this.open[0].t > 18 || d < 260 || this.open[0].patients.some((p) => p.state === 'aboard'))) this.begin(this.queue.shift()!);
    }
    const me = this.w.me(), car = this.w.car(), worn = this.w.charged?.(dt) ?? dt;
    for (const c of [...this.open]) {
      if (c.over) continue;
      c.t += worn;
      if (c.timers.length) for (const q of c.timers.filter((q) => (q.t -= dt) <= 0)) { c.timers.splice(c.timers.indexOf(q), 1); if (!c.over && !this.over) q.fn(); }
      if (c.over || this.over) continue;
      c.run.tick?.(dt);
      if (this.over) return;
      if (c.over) continue;
      for (const p of c.patients) {
        if (p.state === 'boarding') { if ((p.boarding += dt) > 20) { p.actor?.dismiss('idle', 0); p.done?.(); } continue; }
        if ((p.state !== 'waiting' && p.state !== 'aboard') || p.standby) continue;
        const on = p.state === 'aboard';
        const hurt = on ? strainCost(this.feel.strain, p.fragile, this.level) * dt : 0;
        p.hurt += hurt;
        p.comfort -= p.drain * (on ? p.rideDrain : 1) * worn + hurt;
        if (p.comfort <= 0) { p.comfort = 0; this.lose(p); if (this.over) return; continue; }
        if (!p.warned && p.comfort < 0.25) {
          p.warned = true; this.dirty = true;
          this.w.tell(on ? `${p.name} needs help` : `${p.name} is still waiting`, on ? (this.kits ? 'Use a first-aid kit' : 'Head for a drop-off') : p.stop.name, 'bad');
          this.w.sound('notify', 0.8);
          if (on) this.w.chat(p.name, c.any(LOW)); else this.w.chat(WHO, c.any(HURRY).replace('{n}', p.name));
        }
        if (on) continue;
        const a = p.actor;
        if (a?.held) { if ((p.down += dt) > 10) { p.down = 0; a.free?.(); } } else p.down = 0;
        if (a && p.greet && dist(a.p, me) < (this.w.rise ?? 45)) { p.greet = false; a.play('wave'); a.face(me); }
        if (a?.wait && p.pickup === 'auto' && !a.held) {
          const far = dist(p.stop.lane, car);
          if (far < 120 || a.moving) a.wait(p.what, p.stop, p.seats <= this.free && p.radius >= 10 ? far : Infinity);
        }
        if (p.escorting) this.escort(p, me, car, dt);
      }
      if (!c.over && !c.hold && c.patients.length && c.patients.every((p) => p.state === 'done' || p.state === 'lost')) this.close(c, {});
      if (this.over) return;
    }
    if (this.feel.strain > 1.3 && this.t - this.roughAt > 10) {
      const p = this.aboard.find((q) => q.fragile >= 1);
      if (p) { this.roughAt = this.t; this.w.chat(p.name, this.gripe(p, ramp(this.feel.strain, 1.3, 2.5, 15, 30))); }
    }
    if (this.w.driving() !== this.seated) { this.seated = !this.seated; this.dirty = true; this.focus = null; }
    if ((this.think -= dt) <= 0 || this.dirty) { this.think = 0.25; this.spawn(me); this.refresh(); this.chatter(); }
    this.trigger(dt);
    if (!this.over && this.open.length && !this.loading && this.w.driving() && !this.tasks.length && !this.open.some((c) => c.timers.length || c.run.act?.ready() || c.run.advise?.(false)) && !this.all.some((p) => p.escorting && p.state === 'waiting')) {
      if ((this.idle += dt) > 20) { this.idle = 0; for (const c of [...this.open]) { for (const p of c.patients) if (p.state === 'waiting') { p.standby = false; c.release(p, 0.6); } this.close(c, c.patients.length ? {} : { score: 0.6 }); } }
    } else this.idle = 0;
  }
  private idle = 0; private seated = true;

  private escort(p: Pat, me: XZ, car: XZ, dt: number) {
    if (!p.actor || p.actor.gone) { if (p.tried || dist(me, car) < 11) { p.tried = true; this.board(p); } return; }
    const a = p.actor, d = dist(a.p, car);
    p.alone = this.w.driving() ? p.alone + dt : 0;
    if (d < 11 || (this.w.driving() && (d < 90 || p.alone > 6))) { if (this.room(p)) this.board(p); else if (a.moving && d < 11) a.stop(); return; }
    if (a.held) return;
    if (dist(a.p, me) > 3.5) {
      if (!a.moving) {
        const way = walkable(this.roads, a.p, me) ? null : this.roads.sites.graph('walk').route(a.p, me);
        if (way && way.length < dist(a.p, me) * 2.5 + 20) a.follow(way.points.slice(0, 4).map((q) => q.at), p.escorting);
        else a.walk(() => this.w.me(), p.escorting);
      }
    }
    else if (a.moving && dist(a.p, me) < 2) a.stop();
  }

  private lay(A: Ahead) {
    const each = (c: Open, open: boolean) => {
      c.patients.forEach((p, i) => {
        if (p.state !== 'waiting' || p.escorting) return;
        if (p.actor) { if (!p.actor.held && A.far(p.spot) && A.far(p.actor.p)) { A.stow(p.actor); p.actor = null; p.tried = false; if (c.spec.fig && !(c.spec.fig as { ch?: { object: { parent: unknown } } }).ch?.object.parent) c.spec.fig = undefined; } return; }
        if (p.tried || !A.due(c, `p${i}`, p.spot, open, true)) return;
        p.tried = true;
        p.actor = A.body(c, `p${i}`, p.spot, yawTo(p.spot, p.stop.lane), p.look, p.pose, 'client', p.name);
        if (!c.spec.fig && p.actor) c.spec.fig = p.actor.fig;
      });
      c.extras.forEach((e, i) => {
        if (e.off) return;
        if (e.actor) { if (!e.ready && !e.actor.held && A.far(e.at)) { A.stow(e.actor); e.actor = null; e.tried = false; } return; }
        if (e.tried || !A.due(c, `e${i}`, e.at, open, false)) return;
        e.tried = true;
        e.actor = A.body(c, `e${i}`, e.at, yawTo(e.at, e.face ?? c.spec.stop.lane), e.look, e.pose, e.role, e.name);
        if (e.actor) e.ready?.(e.actor);
      });
      if (c.props.length) c.props = c.props.filter((q) => {
        const id = `s:${q.id}:${Math.round(q.at[0])},${Math.round(q.at[1])}`;
        if (!A.due(c, id, q.at, open, false)) return true;
        A.prop(c, id, q.id, q.at, q.yaw);
        return false;
      });
    };
    for (const c of this.open) each(c, true);
    for (const c of this.waiting.values()) each(c, false);
  }

  private spawn(me: XZ) {
    if (this.w.ahead) { this.lay(this.w.ahead); return; }
    const due = (p: XZ, late = false) => { const d = dist(p, me); return d < 240 && (d > 130 || this.w.unseen(p) || (late && d > 60)); };
    for (const c of this.open) {
      for (const p of c.patients) {
        if (p.state !== 'waiting' || p.tried || p.escorting || !due(p.spot, c.t > 3)) continue;
        p.tried = true;
        p.actor = this.w.body(p.spot, yawTo(p.spot, p.stop.lane), p.look, p.pose, 'client', p.name);
        if (!c.spec.fig && p.actor) c.spec.fig = p.actor.fig;
      }
      for (const e of c.extras) {
        if (e.tried || e.off || !due(e.at, c.t > 3)) continue;
        e.tried = true;
        e.actor = this.w.body(e.at, yawTo(e.at, e.face ?? c.spec.stop.lane), e.look, e.pose, e.role, e.name);
        if (e.actor) e.ready?.(e.actor);
      }
      if (c.props.length) c.props = c.props.filter((q) => { if (!due(q.at)) return true; const off = this.w.prop(q.id, q.at, q.yaw); if (off) c.marks.push(off); return false; });
    }
  }

  private heading = '';
  private bestDest(on: Pat[], car: XZ): Dest | null {
    let best: Dest | null = null, top = -Infinity;
    const seen = new Set<string>();
    for (const p of on) for (const d of this.options(p)) {
      if (seen.has(d.id)) continue;
      seen.add(d.id);
      const secs = legTime(this.drive(car, d.stop.center));
      let v = 0, n = 0;
      const worth = (q: Pat, m: Dest, s: number) => destValue(q.comfort, q.drain * q.rideDrain, s, m.worth, q.bonus, (m.time ?? 0) * (this.w.time < 60 ? 0.012 : 0.006) + (m.pay ?? 0) * 1.5 + (m.kits && this.kits < 2 ? 0.04 : 0));
      for (const q of [...on].sort((a, b) => (this.takes(b, d)?.worth ?? 0) - (this.takes(a, d)?.worth ?? 0) || a.comfort - b.comfort)) {
        const m = this.takes(q, d);
        if (m && n < Math.max(1, d.room ?? 99)) { n++; if (!this.bold) v += worth(q, m, secs); continue; }
        if (!this.bold) v += Math.max(...this.options(q).map((o) => worth(q, o, secs + legTime(this.drive(d.stop.center, o.stop.center))))) - 0.05;
      }
      if (this.bold) v = -secs + (d.id === this.heading ? 1000 : 0);
      else if (d.id === this.heading) v += 0.15;
      if (v > top) { top = v; best = d; }
    }
    this.heading = best?.id ?? '';
    return best;
  }

  refresh() {
    this.dirty = false;
    const car = this.w.car(), tasks: Task[] = [], free = this.free, on = this.aboard;
    for (const c of this.open) {
      for (const p of c.patients) if (p.state === 'waiting' && !p.standby && p.pickup === 'auto' && p.seats <= free)
        tasks.push({ key: p, text: p.goal, at: p.stop.lane, how: 'park', park: p.stop.lane, radius: p.radius, dwell: 0, call: c, optional: false, suggest: true, priority: p.priority * (0.6 + p.comfort * 0.6), icon: c.spec.icon ?? 'cross', color: p.comfort < 0.25 ? BAD : undefined, patient: p, run: () => this.board(p) });
      for (const j of c.jobs) {
        if (j.done || (j.enabled && !j.enabled())) continue;
        const at = pos(j.at), how = j.how ?? 'park';
        tasks.push({ key: j, text: j.text, at, how, park: j.park ?? (how === 'walk' ? c.spec.stop.lane : at), radius: j.radius ?? (how === 'walk' ? 3.5 : how === 'pass' ? 9 : 13), dwell: j.dwell ?? 0, call: c, optional: !!j.optional, suggest: !j.optional || !!j.suggest?.(), priority: j.priority ?? 1, icon: j.icon ?? c.spec.icon ?? 'cross', color: j.color,
          run: () => { if (!j.repeat) { j.done = true; j.unmark?.(); } this.dirty = true; j.run(); } });
      }
    }
    const best = on.length ? this.bestDest(on, car) : null, live = new Set<string>();
    for (const p of on) for (const d of this.options(p)) {
      if (live.has(d.id)) continue;
      live.add(d.id);
      const who = on.filter((q) => this.takes(q, d));
      if (!this.destMarks.has(d.id)) this.destMarks.set(d.id, this.w.mark(`jobs-care-${++this.ids}`, d.stop.lane, `${d.name[0].toUpperCase()}${d.name.slice(1)} · ${d.perk}`, d.icon ?? 'check', d.color ?? (d.kind === 'tent' ? WARN : COOL), 'hospital'));
      const weak = Math.min(...who.map((q) => q.comfort));
      tasks.push({ key: d, text: `Take ${who.length > 1 ? 'everyone' : who[0].name} to ${d.name}`, at: d.stop.lane, how: 'park', park: d.stop.lane, radius: 14, dwell: 0, call: who[0].call, optional: d.id !== best?.id, suggest: d.id === best?.id, priority: weak < 0.3 ? 0.5 : 1.5, icon: d.icon ?? 'check', color: d.color ?? (d.kind === 'tent' ? WARN : d.id === best?.id ? GOOD : COOL), dest: d, run: () => this.drop(d) });
    }
    for (const [id, off] of this.destMarks) if (!live.has(id)) { off(); this.destMarks.delete(id); }
    this.tasks = tasks;
    const same = (t: Task) => !!this.focus && (t.key === this.focus.key || (!!t.dest && t.dest.id === this.focus.dest?.id));
    const home = tasks.find((t) => t.dest && t.suggest);
    const cost = (t: Task) => {
      if (this.bold) return dist(car, t.park) + 120;
      if (!home) return (dist(car, t.park) + 120) * t.priority;
      if (t === home) return 300 * (t.priority < 1 ? 0.3 : 1);
      const detour = dist(car, t.park) + dist(t.park, home.park) - dist(car, home.park);
      return (detour + (t.how === 'walk' ? 260 : 90)) * t.priority;
    };
    let pool = tasks.filter((t) => t.suggest);
    if (!this.w.driving()) {
      const me = this.w.me(), led = this.all.find((p) => p.escorting && p.state === 'waiting');
      pool = pool.filter((t) => (t.how === 'walk' || t.how === 'either') && dist(t.at, me) < 90 && (!led || t.call === led.call));
      if (led || !pool.length) { this.focus = pool[0] ?? null; return; }
    }
    let pick = pool.find(same) ?? null;
    const low = pool.reduce<Task | null>((m, t) => (!m || cost(t) < cost(m) ? t : m), null);
    if (!pick || (low && low !== pick && cost(low) < cost(pick) * 0.5 && dist(car, pick.park) > 100 && this.w.driving())) pick = low;
    this.focus = pick ?? (on.length ? tasks.find((t) => t.dest) ?? null : null);
  }

  private trigger(dt: number) {
    const car = this.w.car(), me = this.w.me(), driving = this.w.driving();
    let near: Task | null = null, nd = Infinity;
    for (const t of this.tasks) {
      if (t.call?.over) continue;
      const at = (t.key as Job).run && (t.key as Job).at ? pos((t.key as Job).at) : t.at;
      t.at = at; if (t.how !== 'walk') t.park = (t.key as Job).park ?? at;
      if (!driving && (t.how === 'walk' || t.how === 'either')) {
        if (dist(me, at) < (t.how === 'either' ? 4 : t.radius)) {
          const h = (this.dwell.get(t.key) ?? 0) + dt;
          this.dwell.set(t.key, h);
          if (h >= t.dwell) { this.dwell.delete(t.key); t.run(); this.refresh(); return; }
        } else this.dwell.delete(t.key);
        continue;
      }
      if (!driving || t.how === 'walk') continue;
      const d = dist(car, at);
      if (d >= t.radius) continue;
      if (this.piloted && t.patient && t.radius < 10 && this.aim && dist(this.aim, at) > 8) continue;
      if (t.how === 'pass') { t.run(); this.refresh(); return; }
      if (d < nd) { nd = d; near = t; }
    }
    const picky = !!near?.patient && near.radius < 10;
    this.overshoot = !!near && this.feel.speed >= (picky ? 2 : 4);
    if (near?.key !== this.at) { this.at = near?.key ?? null; this.still = 0; }
    this.still = near && !this.overshoot && !this.loading ? this.still + dt : 0;
    if (near && this.still >= (picky ? 0.7 : 0.3)) { this.still = 0; near.run(); this.refresh(); }
  }
  overshoot = false;
  private at: object | null = null;
  dwelt(t: Task) { return t.dwell ? clamp((this.dwell.get(t.key) ?? 0) / t.dwell) : 0; }

  private chatter() {
    if ((this.quiet += 0.25) < 6 || this.loading || !this.focus || dist(this.w.car(), this.focus.park) < 80) return;
    const p = this.aboard.find((q) => !q.chatted && q.lines.ride);
    if (p && this.w.chat(p.name, p.lines.ride!)) { p.chatted = true; this.quiet = 0; }
  }

  bars(): Bar[] {
    const f = this.focus?.call, calls = [...this.open].sort((a, b) => Number(b === f) - Number(a === f));
    const out: Bar[] = calls.flatMap((c) => c.run.bars?.() ?? []);
    const ps = this.all.filter((p) => (p.state === 'waiting' && !p.standby) || p.state === 'aboard' || p.state === 'boarding')
      .sort((a, b) => Number(b === this.focus?.patient) - Number(a === this.focus?.patient) || a.comfort - b.comfort);
    for (const p of ps) out.push({ label: `${p.state === 'aboard' ? '● ' : p === this.focus?.patient ? '▸ ' : ''}${p.name}`, value: p.comfort, urgent: p.comfort < 0.25, text: `${p.state === 'aboard' ? 'Aboard · ' : ''}${p.tag ? `${p.tag} · ` : ''}${Math.ceil(p.comfort * 100)}%` });
    return out.slice(0, 6);
  }

  hint(): string {
    if (this.loading) return `${this.loading.name} is climbing in`;
    const f = this.focus, driving = this.w.driving(), own = (f?.call ?? this.led?.call ?? (driving ? this.open[0] : undefined))?.run.hint?.();
    if (own) return own;
    if (!driving) return f && (f.how === 'walk' || f.how === 'either') ? (this.dwelt(f) > 0 ? 'Stay close…' : 'Walk up to them') : 'Get back in the ambulance [F]';
    if (!f) return this.gap > 0 ? 'Stand by for the next call' : '';
    if (f.how === 'walk') return dist(this.w.car(), f.park) < 30 ? 'Get out [F] and go on foot' : 'Park nearby, then go on foot';
    const used = this.plan.seats - this.free;
    if (f.dest) {
      const riders = this.aboard.filter((q) => this.takes(q, f.dest!));
      const alt = this.tasks.find((t) => t.dest && t !== f && t.call === f.call && riders.every((q) => this.takes(q, t.dest!)));
      const kit = this.kits && (this.weakest?.comfort ?? 1) < 0.7 ? ' · [E] first aid' : '';
      const far = (t: Task) => distance(dist(this.w.car(), t.at) * 1.25);
      return alt ? `${far(f)}, ${f.dest.perk}. Or ${alt.dest!.name}: ${far(alt)}, ${alt.dest!.perk}${kit}` : `Seats ${used}/${this.plan.seats} · Drive smoothly${kit}`;
    }
    const other = this.open.find((c) => c !== f.call);
    return other ? `Or first: ${other.spec.title} at ${other.spec.venue.name}` : f.how === 'pass' ? 'Drive through the ring' : 'Stop in the ring';
  }

  private aim?: XZ;
  advise(): Advice & { press?: boolean } { const a = this.decide(); this.aim = a.to; return a; }
  private decide(): Advice & { press?: boolean } {
    const a = this.w.driving() ? this.act() : null, press = !!a?.auto?.(this.bold);
    if (this.loading || this.over) return { wait: true };
    const c = this.focus?.call ?? this.led?.call ?? (this.w.driving() ? this.open[0] : undefined), own = c?.run.advise?.(this.bold);
    if (own && (own.to || own.walk || own.wait)) return { ...own, press };
    const base = this.usual();
    const other = own ?? this.open.find((q) => q !== c && q.patients.some((p) => p.state === 'aboard'))?.run.advise?.(this.bold);
    if (!other || !base.to) return { ...base, press };
    return { ...base, ...(other.cruise ? { cruise: Math.min(other.cruise, own ? 99 : base.cruise ?? 99) } : {}), ...(other.gentle !== undefined ? { gentle: other.gentle } : {}), ...(own?.stop !== undefined ? { stop: own.stop } : {}), press };
  }
  private usual(): Advice {
    const esc = this.all.find((p) => p.escorting && p.state === 'waiting'), f = this.focus;
    if (esc && !this.w.driving() && !f) return { walk: local(this.w.car(), this.w.yaw(), -5) };
    if (!f && !this.w.driving()) return {};
    if (!f) return { wait: true };
    const gentle = this.aboard.some((p) => p.fragile > 1.2) && !this.bold;
    if (f.how === 'walk' || (f.how === 'either' && !this.w.driving())) {
      if (!this.w.driving()) return dist(this.w.me(), f.at) < f.radius * 0.6 ? { wait: true } : { walk: f.at };
      return dist(this.w.car(), f.park) < 10 || dist(this.w.car(), f.at) < 18 ? { walk: f.at } : { to: f.park, gentle };
    }
    return { to: f.at, stop: f.how !== 'pass', gentle, cruise: gentle ? 15 : 21 };
  }
}

watchMedics(Open.prototype);
