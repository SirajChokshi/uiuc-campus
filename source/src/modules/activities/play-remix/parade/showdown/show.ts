import type { XZ } from '../../../../../core/data.ts';
import type { Vehicle } from '../../../../vehicles/api.ts';
import { dist } from '../../../graph.ts';
import { BAD, GOOD, WARN } from '../../../packs/jobs/panel.ts';
import { clamp, mix } from '../../../packs/jobs/rules.ts';
import type { PilotHint } from '../../job.ts';
import { GOLD, MARSHAL, RIVALS, type Act, type Host, type Incident, type Mark, type Pickup, type Spot } from '../api.ts';
import type { RideLook } from '../looks.ts';
import { tuning } from '../rules.ts';
import { across, type Layout } from './layout.ts';
import { Raid, type Raider } from './raid.ts';
import { card, condition, Favour, form, heat, JUDGE, titleFor, verdict, WORTH, type Feat, type Form, type Heat, type Variant } from './rules.ts';
import { Stage, type Prop, type Section } from './stage.ts';

export const LEAST = 28, MOST = 41.5, BOW = 3;
const REACH = 18;

interface Base { kind: Feat; worth: number; got: number; state: 'wait' | 'on' | 'done'; t: number; fuse: number; bonus?: boolean; m?: Mark; off?: () => void; pin?: () => void }
export interface Volley extends Base {
  kind: 'volley'; at: () => XZ; post: () => XZ; need: number; hits: number; warn: number; up: number; puff: number;
    burst: number; gap: number; cue: number;
  call: string; hint: string; won: string; lost: string; foe: boolean; prop?: Prop;
}
export type Ask = 'cheer' | 'honk' | 'chant';
export interface Hype extends Base { kind: 'hype'; c: Section; ask: Ask; need: number; n: number; steal: boolean; cool: number }
export interface Assault extends Base { kind: 'raid'; n: number; rides: RideLook[]; share: number; gang: Raider[]; lag: number }
export type Task = Volley | Hype | Assault;

export interface Beat {
  goal: string; call?: string; note?: string; say?: [string, string]; alarm?: boolean;
  tasks: Task[];
    open?: number; every?: number;
    max: number; min?: number;
  tick?(dt: number): void;
}
export interface Script { beats: Beat[]; open: string; good: string; poor: string;   rival(): number }

export interface Plan { rides: RideLook[]; stage(s: Show): void; script(s: Show): Script }

const base = (fuse: number) => ({ worth: 0, got: 0, state: 'wait' as const, t: 0, fuse });

export class Show implements Incident {
  h: Host; L: Layout; v: Variant; where: string; title: string; st: Stage; raid: Raid;
  F: Form; heat: Heat; fav: Favour; script!: Script;
  crates: Pickup[] = [];
  private i = -1; private bt = 0; private fed = -9; private rest = 0; private out = -1; private final = 0; private puff = 0; private dry = 0; private encores = 0;
  private spare: Task[] = []; private plan: Plan; private tapped = 0;

  constructor(h: Host, spot: Spot, plan: Plan) {
    this.h = h; this.L = spot.data as Layout; this.v = spot.variant as Variant; this.where = spot.place.name; this.title = titleFor(this.v, spot.place.kind);
    this.st = new Stage(h, this.L); this.raid = new Raid(this.st);
    this.F = this.read(); this.heat = heat(h.hard, this.F); this.fav = new Favour(this.F.start);
    this.plan = plan;
    this.raid.onBeat = (q) => {
      this.st.burst(this.raid.at(q), 1.2); this.st.roar(this.raid.at(q));
      h.sfx('whoop'); h.sfx('kazooSad', 0.7); h.sh.feel(0.4, 160);
      h.sh.panel.callout(h.sh.any(['Raider sent packing!', 'Confetti’d!', 'Shoo, kazoo!']), GOOD, '', true);
      h.mood(0.015);
    };
  }
  private read() { return form(this.h.standing, condition(this.h.healthy, tuning(this.h.level).floats), this.h.tags, this.h.history); }


  volley(o: Partial<Volley> & Pick<Volley, 'at' | 'call' | 'hint' | 'won' | 'lost'>): Volley {
    const t: Volley = { ...base(7), kind: 'volley', post: o.at, need: 3, hits: 0, warn: 1.2, up: 3, puff: 0, foe: false, burst: 99, gap: 0, cue: 0, ...o };
    t.fuse = t.fuse * this.heat.fuse + Math.floor((t.need - 1) / t.burst) * t.gap;
    return t;
  }
  solo(fuse = 5): Volley {
    return this.volley({ at: () => this.st.rivalAt, need: 4 + this.heat.hits, burst: 2, gap: 1.1, fuse, warn: 1.3, foe: true, up: 3.5, call: 'Kazoo solo incoming!', hint: 'Drown out the solo [Fire]', won: 'Solo drowned out!', lost: 'The judges liked that solo' });
  }
  salute(need = 4, fuse = 6, call = 'Salute your float!'): Volley {
    const t: Volley = this.volley({ at: () => { const l = this.h.healthy.filter((f) => !f.out && !f.away); const f = l[Math.floor(Math.min(t.hits, t.need - 1) / t.burst) % 2]; return f && dist(f.at, this.h.here) < 34 ? f.at : this.h.lead.at; }, need, burst: 2, gap: 1, fuse, up: 4.5, warn: 0.8, call, hint: 'Fire a volley over your float [Fire]', won: 'What a salute!', lost: 'A very quiet salute' });
    return t;
  }
  dazzle(need = 3, fuse = 7, call = 'The judges want a show!'): Volley {
    const post = this.h.on(this.L.halt + 16).at;
    return this.volley({ at: () => this.L.at, post: () => post, need, burst: 2, gap: 0.9, fuse, up: 5, warn: 0.8, call, hint: 'Fire confetti over the judges [Fire]', won: 'Judges dazzled!', lost: 'The judges yawn' });
  }
  get decoy() { return this.st.real('kazoo') ? 'giant kazoo' : 'rival balloons'; }
  pop(p: Prop, fuse = 7): Volley {
    const k = this.st.real('kazoo');
    return this.volley({ at: () => p.at, post: () => p.post, prop: p, need: 3, fuse, warn: 0.3, foe: true, up: k ? 1.4 : 3, call: `Pop the ${this.decoy}!`, hint: `Pop the ${this.decoy} [Fire]`, won: k ? 'Kazoo popped!' : 'Balloons popped!', lost: k ? 'The kazoo stays up' : 'Their balloons stay up' });
  }
  hype(c: Section, ask: Ask, fuse = 9, steal = false): Hype {
    return { ...base(fuse * this.heat.fuse), kind: 'hype', c, ask, steal, n: 0, cool: 0, need: ask === 'honk' ? 1 : (ask === 'chant' ? 3 : 1) + (steal ? 1 : 0) };
  }
  assault(n: number, rides: RideLook[], fuse = 10, share = 1): Assault {
    return { ...base(fuse), kind: 'raid', n, rides, share, gang: [], lag: 0 };
  }


  prepare() {
    this.st.stand(); this.st.score(this.F.start);
    this.plan.stage(this);
    this.raid.prepare(this.plan.rides);
    const a = this.L.start + 60, b = this.L.halt + 14, n = 5;
    for (let i = 0; i < n; i++) { const s = mix(a, b, i / (n - 1)); this.crate(s, (i % 2 ? -1 : 1) * this.L.side * clamp(this.h.on(s).width / 2 - 1.8, 1.5, 3.2)); }
    this.crate(this.L.halt + 4, -this.L.side * 2.8);
  }
  private crate(s: number, side: number) { this.crates.push(this.h.crate(this.h.on(s, side).at)); }

  begin() {
    const h = this.h;
    this.F = this.read(); this.heat = heat(h.hard, this.F); this.fav = new Favour(this.F.start);
    this.script = this.plan.script(this);
    const all = this.script.beats.flatMap((b) => b.tasks);
    for (const k of ['volley', 'hype', 'raid'] as Feat[]) {
      const mine = all.filter((t) => t.kind === k), w = (t: Task) => (t.kind === 'raid' ? t.share : t.kind === 'volley' ? t.need : 1);
      const sum = mine.reduce((a, t) => a + w(t), 0);
      for (const t of mine) t.worth = (WORTH[k] * w(t)) / sum;
    }
    h.hold(this.L.halt);
    h.mark(this.L.at, 'Judges’ stand', '#ffffff');
    if (h.cannon.ammo < h.cannon.max) { h.cannon.refill(); h.sh.sound('collect', 0.5); }
    h.sh.panel.callout(this.title, GOLD, `${this.where} · ${this.F.note || `Judges start at ${card(this.F.start)}`}`);
    h.sfx('fanfare'); h.sfx('drumRoll', 0.8); h.sfx('cheer', 0.8);
    h.sh.say(MARSHAL, this.script.open);
    if (this.F.lines[0]) h.sh.also(...this.F.lines[0]);
    this.st.roar(h.here, 60);
    this.rest = 1.5;
  }

  private get beat(): Beat | undefined { return this.script.beats[this.i]; }
  private get tasks() { return [...(this.beat?.tasks ?? []), ...this.spare].filter((t) => t.state === 'on'); }
  get playing() { return this.out < 0; }

  private next() {
    const h = this.h;
    this.i++; this.bt = 0; this.fed = -9;
    const b = this.beat;
    if (!b) return;
    if (b.call) { if (b.alarm) h.sh.alarm(b.call, b.note ?? '', 'notify'); else { h.sh.panel.callout(b.call, GOLD, b.note ?? ''); h.sh.sound('objective', 0.6); } }
    if (b.say) h.sh.say(...b.say);
    this.feed(b);
  }
  private feed(b: Beat) {
    let n = b.tasks.filter((t) => t.state === 'on').length;
    for (const t of b.tasks) if (t.state === 'wait' && n < (b.open ?? 99) && this.bt - this.fed >= (b.every ?? 0)) { this.start(t); this.fed = this.bt; n++; }
  }

  private start(t: Task) {
    const h = this.h;
    t.state = 'on'; t.t = 0;
    switch (t.kind) {
      case 'volley':
        t.cue = t.warn;
        t.m = { at: t.at, r: 3, up: t.up, weight: 2, label: t.call, live: () => t.state === 'on' && t.t >= t.cue, hit: () => this.shot(t) };
        t.off = h.cannon.target(t.m);
        if (t.foe && !t.prop) { this.st.gloat(h.looks.anim('kazoo')); h.sfx('kazoo', 0.8); }
        else h.sh.sound('countdown', 0.5);
        if (!this.beat?.call || this.bt > 1 || t.bonus) h.sh.panel.callout(t.call, t.foe ? RIVALS.shirt : GOLD, t.bonus ? 'Encore' : `${t.need} shots`, !!t.prop);
        break;
      case 'hype':
        if (t.steal && !t.c.stolen) { this.st.steal(t.c); this.st.purple(t.c.at, 0.8); }
        else if (!t.c.stolen) t.c.people.forEach((f) => this.st.pose(f, 'wave'));
        t.pin = h.mark(t.c.post, t.c.stolen ? 'Win back the crowd' : 'Hype the crowd', GOLD);
        break;
      case 'raid':
        if (t.gang.length) for (const q of t.gang) q.held = false; else this.send(t, false);
        if (!t.gang.length) { this.credit(t, 1); this.close(t); return; }
        t.pin = h.mark(() => this.raid.at(t.gang.find((q) => this.raid.live(q)) ?? t.gang[0]), 'Raiders', RIVALS.shirt);
        h.sfx('raid');
        break;
      default: { const never: never = t; void never; }
    }
  }

  private send(t: Assault, held: boolean) { t.gang = this.raid.launch(t.n, t.rides, this.heat.tough, this.heat.damage * t.share, held, 1.5); }

  private credit(t: Task, got: number) {
    got = clamp(got);
    if (got <= t.got) return;
    this.fav.gain(t.kind, (got - t.got) * t.worth); t.got = got;
  }
  private close(t: Task) {
    if (t.state === 'done') return;
    t.state = 'done'; t.off?.(); t.pin?.();
    if (!t.bonus) this.fav.close(t.worth, t.got);
    if (t.kind === 'raid') for (const q of t.gang) this.raid.leave(q);
  }


  private shot(t: Volley) {
    if (t.state !== 'on' || !this.playing) return;
    const h = this.h, p = t.at();
    t.hits++; this.credit(t, (t.hits / t.need) * 0.85);
    h.sh.sound('checkpoint', 0.4, undefined, 0.9 + t.hits * 0.12);
    if (t.prop?.o) { const o = t.prop.o, k0 = o.scale.y, k1 = t.prop.size * (1 - 0.6 * (t.hits / t.need)); h.sh.stage.animate(0.3, (k) => { o.scale.y = mix(k0, k1, k); }); }
    else if (t.foe) for (const f of this.st.riders) f.act('flinch');
    if (t.hits < t.need) {
      if (t.hits % t.burst === 0) {
        t.cue = t.t + t.gap; this.st.burst(p, 0.8, undefined, t.up + 1);
        if (t.foe) this.st.gloat('cower', 'idle'); else { this.st.roar(p, 30); h.sh.sound('cheer', 0.5); }
        h.later(t.gap, () => { if (t.state === 'on') { h.sh.sound('countdown_go', 0.5); if (t.foe) this.st.gloat(h.looks.anim('kazoo')); } });
      }
      return;
    }
    this.credit(t, this.quick(t, t.t - t.warn)); this.close(t);
    this.st.burst(p, 1.8, undefined, t.up + 1); this.st.burst(p, 1, GOLD, t.up + 3);
    this.st.roar(p, 45); this.st.judge('pleased'); h.cheer(); h.mood(0.02);
    h.sfx('roar', 0.8); h.sfx(t.prop ? 'pop' : t.foe ? 'kazooSad' : 'drumHit'); h.sh.feel(0.5, 200); h.sh.accent(3);
    h.sh.panel.callout(t.won, GOLD, `Judges ${card(this.fav.shown)}`, !!t.prop);
    if (t.prop?.o) {
      const o = t.prop.o, k0 = o.scale.x;
      h.sh.stage.animate(0.4, (k) => o.scale.set(k0 * (1 - k) + 0.01, o.scale.y * (1 - k) + 0.01, k0 * (1 - k) + 0.01), () => { o.visible = false; });
      if (h.looks.has('kazooFlat')) h.dress('kazooFlat', t.prop.at, o.rotation.y, { kind: 'exempt' }).scale.setScalar(t.prop.size);
    } else if (t.foe) { this.st.gloat('cower', 'idle'); this.st.rival?.battered?.(true); }
  }
  private quick(t: Task, took: number) { return mix(1, 0.8, clamp((took / t.fuse - 0.5) / 0.5)); }
  private flop(t: Volley) {
    const h = this.h;
    this.close(t);
    if (t.bonus) return;
    this.st.judge('sour'); h.sh.sound('ooh', 0.6);
    if (t.foe) { this.st.purple(t.at(), 1.6, t.up); h.sfx('kazooTaunt'); if (!t.prop) this.st.gloat('laugh'); }
    h.sh.panel.callout(t.lost, BAD, '', !!t.prop);
  }

  private near(t: Hype) { return dist(this.h.here, t.c.post) < REACH || dist(this.h.here, t.c.at) < REACH; }
  private cheer(t: Hype, how: 'cheer' | 'honk') {
    if (t.state !== 'on' || !this.playing || t.cool > 0) return;
    const h = this.h, right = (t.ask === 'honk') === (how === 'honk');
    t.n++; t.cool = 0.45;
    if (t.n < t.need) {
      this.credit(t, (t.n / t.need) * 0.8);
      h.sh.sound('cheer', 0.5, undefined, 0.9 + t.n * 0.12); h.sh.feel(0.25, 100);
      t.c.people.forEach((f) => f.act('cheer_jump', 1));
      h.sh.panel.callout(t.c.stolen ? 'They’re coming round!' : t.n === 1 ? 'Hey!' : 'Hey hey!', GOLD, `${t.n}/${t.need}`, true);
      return;
    }
    this.credit(t, (right ? 1 : 0.7) * this.quick(t, t.t)); this.close(t);
    this.st.win(t.c); this.st.spray(); this.st.burst(t.c.at, 1.2);
    h.cheer(); h.mood(0.02); h.sh.sound('cheer', 1); h.sh.sound(how === 'honk' ? 'horn_double' : 'applause', 0.6); h.sh.feel(0.3, 180);
    h.sh.panel.callout(t.steal ? 'Crowd won back!' : right ? 'The crowd roars!' : 'Polite applause', right ? GOLD : GOOD, right ? '' : t.ask === 'honk' ? 'They wanted a honk' : 'They wanted a cheer', true);
    h.sh.chat(t.c.fans.short, t.c.fans.line, 0.5);
  }

  private step(t: Task, dt: number) {
    t.t += dt;
    switch (t.kind) {
      case 'volley':
        if (t.foe && (t.puff -= dt) <= 0) { t.puff = t.t < t.warn ? 0.4 : 0.9; this.st.purple(t.at(), t.prop ? 0.2 : 0.45, t.up + 1); }
        if (t.t > t.warn + t.fuse) this.flop(t);
        return;
      case 'hype':
        t.cool -= dt;
        if (t.t > t.fuse) {
          this.close(t);
          if (!t.bonus) { this.h.sh.sound('ooh', 0.4); this.h.sh.panel.callout(t.c.stolen ? 'The kazoos keep that crowd' : 'That crowd lost interest', BAD, '', true); if (!t.c.stolen) t.c.people.forEach((f) => this.st.pose(f, 'idle')); }
        }
        return;
      case 'raid': {
        const got = t.gang.reduce((a, q) => a + (q.beaten ? 1 - 0.5 * (q.dealt / (q.cap || 1)) : (0.4 * q.hits) / q.need), 0) / t.gang.length;
        this.credit(t, got);
        const left = t.gang.some((q) => this.raid.live(q));
        if (t.lag < 3.5 && t.t < 1e3 && t.gang.every((q) => q.state === 'come')) { t.lag += dt; t.t -= dt; }
        if (left && t.t < t.fuse) return;
        this.close(t);
        if (t.gang.every((q) => q.beaten)) { this.h.sh.cheerUp('Last raid beaten off!', `Judges ${card(this.fav.shown)}`); this.st.judge('pleased'); this.h.sh.sound('applause', 0.8); }
        else { this.h.sh.panel.callout('Raiders got through', BAD, 'The judges saw everything'); this.h.sh.sound('ooh', 0.7); this.st.judge('sour'); }
        return;
      }
      default: { const never: never = t; void never; }
    }
  }

  private encore() {
    const h = this.h;
    const c = this.st.sections.filter((x) => dist(x.post, h.here) < 40).sort((a, b) => dist(a.post, h.here) - dist(b.post, h.here))[0];
    let t: Task;
    const n = this.encores++, early = this.i < this.script.beats.length - 1;
    if (c && (early || n % 2 || h.cannon.ammo < 6)) t = this.hype(c, n % 2 ? 'honk' : 'chant', 6);
    else if (early && dist(h.here, h.lead.at) > 40) return;
    else if (dist(h.here, this.L.at) < 40) t = this.dazzle(2, 5, 'Encore for the judges!');
    else if (!early && dist(h.here, this.st.rivalAt) < 38) t = { ...this.solo(5), need: 2, warn: 0.8 };
    else t = { ...this.salute(2, 5, 'One more volley!'), warn: 0.5 };
    t.bonus = true; t.worth = this.fav.redeem(0.04);
    this.spare.push(t); this.start(t);
  }


  tick(dt: number) {
    const h = this.h;
    this.st.score(this.playing ? this.fav.shown : this.final);
    this.st.tick(dt); this.raid.tick(dt);
    if (!this.playing) { this.bow(dt); return; }
    this.st.roll(this.script.rival());
    const left = this.L.halt - h.lead.s, due = Math.max(4, 26 - h.age);
    h.pace(clamp((left / due / tuning(h.level).speed) * 1.1, 0.4, 1.4));
    this.supply(dt);

    this.raid.creep();
    for (const t of this.tasks) this.step(t, dt);
    const b = this.beat;
    if (b) {
      this.bt += dt; b.tick?.(dt); this.feed(b);
      const busy = b.tasks.some((t) => t.state !== 'done');
      const after = this.script.beats.slice(this.i + 1).reduce((a, x) => a + x.max * 0.9 + 0.7, 0);
      const lag = Math.max(0, ...b.tasks.map((t) => (t.kind === 'raid' ? t.lag : 0)));
      const limit = Math.min(b.max + lag, Math.max(5, this.bt + MOST - after - h.age));
      if (!busy || this.bt > limit - 4) for (const t of this.script.beats[this.i + 1]?.tasks ?? []) if (t.kind === 'raid' && !t.gang.length && t.state === 'wait') this.send(t, true);
      if (busy && this.bt > limit) for (const t of b.tasks) { if (t.state === 'on') { t.t = 1e3; this.step(t, 0); } else this.close(t); }
      if (b.tasks.every((t) => t.state === 'done')) {
        if (this.bt < (b.min ?? 0) - 3 && h.age < MOST - after && !this.spare.some((t) => t.state === 'on')) this.encore();
        if ((this.bt >= (b.min ?? 0) || h.age > MOST - after) && (this.rest += dt) > 0.7) { this.rest = 0; this.clearSpare(); this.next(); }
      }
    } else if (this.i < 0) { if ((this.rest -= dt) <= 0) { this.rest = 0; this.next(); } }
    else if (h.age >= LEAST && (!this.spare.some((t) => t.state === 'on') || h.age > LEAST + 3)) this.finish();
    else if (h.age < LEAST - 2.5 && !this.spare.some((t) => t.state === 'on')) this.encore();
    if (this.playing && h.age > MOST) this.finish();
  }
  private clearSpare() { for (const t of this.spare) this.close(t); this.spare = []; }

  private box() {
    let best: Pickup | undefined, d = Infinity;
    for (const c of this.crates) if (!c.taken) { const e = dist(c.at, this.h.here) + (this.sOf(c.at) < this.h.pos - 4 ? 60 : 0); if (e < d) { d = e; best = c; } }
    return best && { c: best, d };
  }
  private supply(dt: number) {
    const g = this.h.cannon;
    if (g.ammo > 0) { this.dry = 0; return; }
    this.dry += dt;
    const b = this.box();
    if (this.dry > (b && b.d < 60 ? 5 : 2)) {
      this.dry = 0; g.refill(5);
      this.h.sh.sound('collect', 0.7); this.h.sh.panel.callout('The crew tosses you confetti', GOOD, '+5 shots', true);
    }
  }

  private finish() {
    const h = this.h;
    for (const b of this.script.beats) for (const t of b.tasks) this.close(t);
    this.clearSpare();
    for (const q of this.raid.active) this.raid.leave(q);
    this.final = this.fav.score(this.raid.dealt); this.out = 0;
    const won = this.final >= 0.55;
    h.shift(won ? 0.3 : -0.3);
    this.st.roll(this.L.rival);
    h.sh.panel.callout(`The judges say… ${card(this.final)}`, won ? GOLD : RIVALS.shirt, won ? 'That beats the kazoos!' : 'The kazoos have the edge');
    h.sfx(won ? 'win' : 'kazooFanfare'); h.sfx('whistle');
    this.st.judges.forEach((f) => this.st.pose(f, won ? 'cheer' : 'hands_on_hips'));
    this.st.gloat(won ? 'cower' : 'dance', won ? 'idle' : 'cheer');
    for (const c of this.st.sections) { c.calm = 0; c.people.forEach((f, i) => this.st.pose(f, won ? (i % 2 ? 'cheer_jump' : 'cheer') : 'clap')); }
    if (won) for (const f of h.healthy) if (!f.out) h.cheer(f);
  }
  private bow(dt: number) {
    this.out += dt;
    if ((this.puff -= dt) <= 0) {
      this.puff = 0.6;
      if (this.final >= 0.55) { this.st.burst(this.L.at, 1.2, undefined, 5); this.st.burst(this.h.lead.at, 1, GOLD, 5); }
      else this.st.purple(this.st.rivalAt, 1.2, 4);
    }
    if (this.out < BOW) return;
    const r = verdict(this.final, this.F, this.script.good, this.script.poor);
    this.h.done({ score: this.final, title: r.title, note: `Judges’ score ${card(this.final)}`, say: r.say, tags: [this.final >= 0.55 ? 'showdown-won' : 'showdown-lost'] });
  }


  private where1(t: Task): XZ {
    if (t.kind === 'volley') return t.post();
    if (t.kind === 'hype') return t.c.post;
    const q = this.foe(t); return q ? this.raid.at(q) : this.h.lead.at;
  }
  private foe(t: Assault) {
    let best: Raider | undefined, d = Infinity;
    for (const q of t.gang) if (this.raid.live(q) && q.wait <= 0) { const e = dist(this.raid.at(q), this.h.here) - (q.state === 'come' ? 0 : 15); if (e < d) { d = e; best = q; } }
    return best;
  }
  private focus(): Task | undefined {
    let best: Task | undefined, low = Infinity;
    for (const t of this.tasks) {
      const v = dist(this.where1(t), this.h.here) + (t.fuse - t.t) * 3 + (t.bonus ? 50 : 0);
      if (v < low) { low = v; best = t; }
    }
    return best;
  }
  private crowd() { return this.tasks.find((t): t is Hype => t.kind === 'hype' && this.near(t)); }

  goal() {
    if (!this.playing) return 'Await the judges’ verdict';
    return this.beat?.goal ?? (this.i < 0 ? `Win over the judges at ${this.where}` : 'Take your encore');
  }
  hint() {
    if (!this.playing) return this.final >= 0.55 ? 'Soak it in' : 'The kazoos are taking a bow';
    const c = this.crowd();
    if (c) return c.ask === 'honk' ? `Honk [H] for ${c.c.fans.name}` : c.need > 1 ? `${c.c.stolen ? 'Win them back' : 'Keep chanting'} [E] · ${c.n}/${c.need}` : 'Cheer for the crowd [E]';
    const t = this.focus();
    if (!t) return this.h.cannon.ammo < 5 && this.box() ? 'Grab a green crate of confetti' : 'Get ready for the next round';
    if (t.kind !== 'hype' && this.h.cannon.ammo <= 1) return this.box() ? 'Out of confetti · grab a green crate' : 'The crew is fetching more confetti';
    switch (t.kind) {
      case 'volley': {
        const secs = `${Math.max(0, Math.ceil(t.warn + t.fuse - t.t))} s`;
        if (t.t < t.warn) return `${t.foe ? 'Get ready… ' : ''}${t.hint}`;
        if (t.t < t.cue) return t.foe ? `They’re ducking… wait for it · ${t.need - t.hits} more` : `Wait for the cue… ${t.need - t.hits} more`;
        return dist(this.h.here, t.at()) > this.h.cannon.range + 2 ? `Get closer · ${t.hint} · ${secs}` : `${t.hint} · ${t.need - t.hits} more · ${secs}`;
      }
      case 'hype': return `Drive up to ${t.c.fans.name} · ${t.ask === 'honk' ? '[H]' : '[E]'} · ${Math.max(0, Math.ceil(t.fuse - t.t))} s`;
      case 'raid': {
        const n = t.gang.filter((q) => this.raid.live(q)).length;
        return `Blast the raiders off your floats [Fire] · ${n} left`;
      }
      default: { const never: never = t; return never; }
    }
  }
  target() { const t = this.playing ? this.focus() : undefined; return t && this.where1(t); }
  bar() {
    const v = this.playing ? this.fav.shown : this.final;
    return { label: 'Judges’ favour', value: v, text: card(v), color: v >= 0.55 ? GOLD : v >= 0.3 ? WARN : RIVALS.shirt, urgent: this.playing && v < 0.15 };
  }
  paint() {
    if (!this.playing) return;
    const sh = this.h.sh, f = this.focus();
    if (dist(this.h.here, this.L.at) < 120) sh.cue(this.L, this.L.at, '#ffffff', 'intro');
    for (const t of this.tasks) {
      if (t.kind === 'hype') { sh.beacon(t, t.c.post, 5, t.c.stolen ? RIVALS.shirt : GOLD, 'intro', t === f); sh.cue(t.c, t.c.at, GOLD, 'intro'); }
      else if (t.kind === 'volley') {
        const col = t.foe ? RIVALS.shirt : GOLD;
        if (t.prop || t.foe || t.at() === this.L.at) sh.beacon(t, t.post(), 5, col, 'bolt', t === f);
        else sh.cue(t, t.at(), col, 'bolt');
      } else for (const q of t.gang) if (this.raid.live(q) && q.wait <= 0) sh.beacon(q, this.raid.at(q), 3.5, q.state === 'come' ? RIVALS.shirt : BAD, 'street_race', q === this.foe(t));
    }
  }
  act(): Act | undefined {
    const c = this.playing ? this.crowd() : undefined;
    return c && { label: c.c.stolen ? 'Win back the crowd' : c.ask === 'chant' ? 'Lead the chant' : 'Cheer for the crowd', run: () => this.cheer(c, 'cheer') };
  }
  honk() { const c = this.playing ? this.crowd() : undefined; if (c) this.cheer(c, 'honk'); return !!c; }
  crashed(_force: number, other?: Vehicle) {
    if (!other) return false;
    if (this.raid.owns(other)) { this.raid.bump(other, this.h.age + 1); return true; }
    return other === this.st.rival?.v;
  }


  private lane(s: number, lean = 0) {
    const q = this.h.on(s), room = clamp(q.width / 2 - 1.3, 2.2, 3.4);
    const r = this.st.rival;
    if (r && Math.abs(this.st.rivalS - s) < 12) return this.L.side * Math.min(room, 2.4);
    const f = this.h.healthy.find((c) => Math.abs(c.s - s) < 14);
    if (!f) return clamp(lean, -room, room);
    const x = across(q, f.at);
    return clamp(x + (x > 0.3 ? -1 : x < -0.3 ? 1 : this.L.side) * 3, -room, room);
  }
  private go(s: number, keys: string[], cruise = 14, stop = true, lean = 0): PilotHint {
    const h = this.h;
    s = clamp(s, 5, h.path.length - 3);
    if (!stop) s = Math.min(h.path.length - 1, Math.max(s, h.pos + 25));
    const goal = h.on(s, this.lane(s, lean)).at, hint = h.drive(goal, { cruise, keys, stop });
    if (dist(h.on(h.pos).at, h.here) > 14 || s < h.pos - 6) return hint;
    if (stop && s - h.pos < 6) return this.park(keys);
    const pts: XZ[] = [];
    for (let u = h.pos + 7; u < Math.min(s, h.pos + 70); u += 5) pts.push(h.on(u, this.lane(u, lean)).at);
    if (s - h.pos <= 70) pts.push(goal);
    return { ...hint, goal, path: pts.length ? pts : [goal], cruise, stop, keys };
  }
  private park(keys: string[]): PilotHint {
    const h = this.h, lead = h.lead, tail = Math.min(...h.healthy.map((f) => f.s));
    const inWay = h.pos > tail - 8 && h.pos < lead.s + 22 && Math.abs(across(h.on(h.pos), h.here)) < 2.4;
    if (inWay && lead.speed > 0.5) {
      const s = Math.min(this.L.rival - 12, Math.max(h.pos + 12, lead.s + 14));
      if (s > h.pos + 6) return this.go(s, keys, 8, true, this.L.side * 2.6);
    }
    return { goal: h.here, stop: true, keys };
  }
  private sOf(p: XZ) { return this.h.path.project(p, Math.max(0, this.L.start - 200)).s; }

  pilot(): PilotHint {
    const h = this.h, keys = [...h.cannon.keys()], c = this.crowd();
    if (!this.playing) return { goal: h.here, stop: true, keys: [], moment: this.out > 1 ? 'verdict' : undefined };
    if (c && c.cool <= 0 && h.age - this.tapped > 0.3) { this.tapped = h.age; keys.push(c.ask === 'honk' ? 'KeyH' : 'KeyE'); }
    const t = this.focus(), b = this.box(), lean = this.L.side * 2.4, front = this.L.rival - 12;
    const moment = t && t.t > 1.5 && dist(this.where1(t), h.here) < 35 ? t.kind : undefined;
    const out = (p: PilotHint) => ({ ...p, moment });
    if (b && b.d < 80 && (h.cannon.ammo <= 1 || (!t && h.cannon.ammo < 6))) {
      const s = this.sOf(b.c.at);
      return out(s > h.pos ? this.go(s + 10, keys, 14, false, across(h.on(s), b.c.at)) : h.drive(b.c.at, { cruise: 12, keys, stop: false }));
    }
    if (!t) {
      const ahead = this.beat?.tasks.find((x) => x.state === 'wait') ?? this.script.beats[this.i + 1]?.tasks[0];
      if (!ahead || ahead.kind === 'raid') return out(this.park(keys));
      const s = Math.min(front, this.sOf(this.where1(ahead)) - (ahead.kind === 'volley' ? 18 : 10));
      return out(s > h.pos + 6 ? this.go(s, keys, 11, true, lean) : this.park(keys));
    }
    const p = this.where1(t), s = this.sOf(p);
    if (t.kind === 'hype') {
      if (this.near(t)) return out(s - h.pos > -4 ? this.go(Math.max(h.pos + 8, s + 6), keys, 5, true, lean) : this.park(keys));
      return out(this.go(s, keys, 15, true, lean));
    }
    const d = dist(t.kind === 'volley' ? t.at() : p, h.here);
    if (d < 26 || (s < h.pos && d < 34)) return out(this.park(keys));
    if (s < h.pos) return out(this.go(s + 14, keys));
    return out(this.go(Math.min(s - 16, front), keys, 15, true, lean));
  }
}
export const say = (who: 'm' | 'j' | 'r', text: string): [string, string] => [who === 'm' ? MARSHAL : who === 'j' ? JUDGE : RIVALS.short, text];
