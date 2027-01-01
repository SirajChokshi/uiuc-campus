import { peacefulStarts } from '../../player/peaceful-start/start.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Anim } from '../../characters/api.ts';
import type { Fighter, MeleeEnd } from '../../player/api.ts';
import type { Agent } from '../agent.ts';
import type { SayKind } from '../api.ts';
import { Aftermath, SAYS, lost } from '../entry-foes/aftermath.ts';
import { headOff, walkOff } from '../entry-foes/leave.ts';
import { Chorus, hushed, together } from '../entry-foes/together.ts';
import { holdBack, standDown } from '../entry-foes/truce.ts';
import { backOff, backingOff } from '../ncol4/backstep.ts';
import { far, type Crowd } from '../reactions/crowd.ts';
import { fresh } from '../reactions/lines.ts';
import { mindOf, type Act } from '../reactions/mind.ts';
import { OFFER_AFTER, beaten, bout, holds, taught, type Bout, type Outcome } from './verdict.ts';
import { WORDS, type Words } from './words.ts';

const STANDOFF = 2.8;
const HEAR = 6;

interface Step { len: number; pose: Anim; flash?: Anim; say?: Words | keyof typeof SAYS; kind?: SayKind;   off?: number; pace?: number;   back?: boolean;   up?: boolean }
interface Scene { a: Agent; act: Act; steps: Step[]; i: number; until: number; then?: () => void;   wary?: boolean }
interface Fight { a: Agent; f: Fighter; b: Bout; at: number; out: Outcome | null }
export interface Offer { a: Agent; label: string }

export interface ParleyHost {
  fighter(a: Agent): Fighter | null;
  squared(): boolean;
  free(): boolean;
  arresting(): boolean;
  health(): number;
  answer(a: Agent, anim: Anim): void;
}

const AFTER: Record<Outcome, Step[]> = {
  conceded: [
    { len: 0.6, pose: 'calm_down', up: true, say: 'conceded', kind: 'panic' },
    { len: 1.8, pose: 'calm_down', up: true, back: true, off: 2.4, pace: 1.7 },
    { len: 0.5, pose: 'calm_down', up: true },
    { len: 1.6, pose: 'catch_breath' },
    { len: 3.5, pose: 'idle', off: 5, pace: 1.6 },
  ],
  truce: [{ len: 2, pose: 'idle', flash: 'nod', say: 'truce' }, { len: 3, pose: 'idle', off: 5, pace: 1.6 }],
  won: [{ len: 2.2, pose: 'hands_on_hips', flash: 'point', say: 'won' }, { len: 3, pose: 'idle', off: 5, pace: 1.5 }],
  chased: [{ len: 2.4, pose: 'angry', flash: 'point', say: 'chased' }],
  floored: [{ len: 0.4, pose: 'calm_down', up: true, say: 'floored', kind: 'pain' }, { len: 1, pose: 'calm_down', up: true, back: true, off: 1.6, pace: 1.7 }],
};
const AGAIN: Record<Outcome, Step[]> = {
  conceded: [{ len: 0.5, pose: 'calm_down', up: true, say: 'againLost' }, { len: 1.4, pose: 'calm_down', up: true, back: true, off: 2, pace: 1.8 }, { len: 3, pose: 'idle', off: 6, pace: 2.4 }],
  floored: [{ len: 0.6, pose: 'calm_down', flash: 'startle', up: true, say: 'againLost', kind: 'panic' }, { len: 1, pose: 'calm_down', up: true, back: true, off: 1.6, pace: 1.8 }, { len: 3, pose: 'idle', off: 8, pace: 3.6 }],
  truce: [{ len: 1.8, pose: 'idle', flash: 'nod', say: 'againTruce' }],
  won: [{ len: 2.2, pose: 'angry', flash: 'point', say: 'againWon' }, { len: 1, pose: 'idle', flash: 'shake_head' }],
  chased: [{ len: 2.2, pose: 'angry', flash: 'point', say: 'againWon' }, { len: 1, pose: 'idle', flash: 'shake_head' }],
};

const ROUTED: Step[] = [{ len: 0.3, pose: 'calm_down', up: true }, { len: 1.5, pose: 'calm_down', up: true, back: true, off: 2.4, pace: 2 }, { len: 4, pose: 'idle', off: 7, pace: 2.2 }];
const PRESSED: Step[] = [{ len: 0.7, pose: 'calm_down', up: true, say: 'pressed', kind: 'panic' }];

const all = new WeakMap<Crowd, Parley>();
export const parleyOf = (c: Crowd) => all.get(c);

export class Parley {
  private c: Crowd;
  private h: ParleyHost;
  private fights = new Map<Agent, Fight>();
  private scenes = new Map<Agent, Scene>();
  private after: Aftermath;
  private get memories() { return this.after.all; }
  private forgave = new WeakSet<Agent>();
  private held = new WeakSet<Act>();
  private swung = -100;
  private chorus = new Chorus();
  private scan = 0;
  offer: Offer | null = null;

  constructor(c: Crowd, h: ParleyHost) { this.c = c; this.h = h; this.after = new Aftermath(c); all.set(c, this); }


  engaged(a: Agent, f: Fighter) {
    if (f.scripted || a.npc || a.state === 'npc' || !peacefulStarts()) return;
    const b = bout();
    for (const k of this.fights.values()) if (k.f.health > 0) { b.taken = k.b.taken; b.asked = k.b.asked; }
    const alone = !this.fighting, was = this.after.of(a);
    this.fights.set(a, { a, f, b, at: this.c.now, out: null });
    if (was) {
      this.after.forget(was);
      if (alone && !lost(was.out)) this.c.after(0.6, a, () => { if (this.fights.has(a)) this.say(a, 'rematch'); });
    }
  }
  swing() {
    this.swung = this.c.now;
    for (const k of this.fights.values()) { k.b.lull = 0; k.b.unanswered = 0; k.b.taken = 0; k.b.passed = 0; }
  }
  landed(a: Agent, damage = 0) {
    const k = this.fights.get(a);
    if (!k) return;
    k.b.unanswered++;
    for (const o of this.fights.values()) o.b.taken += damage;
  }
  passed(a: Agent) { const k = this.fights.get(a); if (k) k.b.passed++; }
  yield(a: Agent) { const k = this.fights.get(a); if (k) { k.out = 'conceded'; this.chorus.echoes('conceded', this.c.now); } }
  withdraw(a: Agent) { return !!this.after.of(a) && this.play(a, ROUTED, undefined, true); }
  settling(a: Agent) { const s = this.scenes.get(a); return !!s && a.mind?.act === s.act; }

  quit(a: Agent): MeleeEnd | null {
    const k = this.fights.get(a);
    if (!k) return null;
    const { b, f } = k, now = this.c.now, dt = Math.min(0.1, Math.max(0, now - k.at)), me = this.c.f, p = a.position;
    k.at = now;
    b.age += dt; b.lull += dt; b.left = f.health / f.maxHealth;
    const dx = me.x - p.x, dz = me.z - p.z, d = Math.hypot(dx, dz) || 1;
    b.away = !this.h.squared() && (me.vx * dx + me.vz * dz) / d > 1.5 ? b.away + dt : 0;
    if (holds(b) || taught(b)) holdBack(f);
    if (!b.asked && !k.out && f.state !== 'circle' && f.state !== 'approach') return null;
    k.out = together(k, this.fights.values());
    return k.out ? 'gave_up' : null;
  }

  over(a: Agent, why: MeleeEnd, onWay: boolean): boolean {
    const k = this.fights.get(a), c = this.c;
    this.fights.delete(a);
    if (!k || !peacefulStarts() || why === 'released' || why === 'gone' || why === 'player_down') return false;
    const out: Outcome = why === 'ko' ? 'floored' : why === 'escaped' ? 'chased' : k.out ?? (this.h.health() < 30 ? 'won' : 'truce');
    mindOf(a).grudge = c.now;
    this.after.note(a, out);
    if (why === 'gave_up' && !this.fighting) standDown(c);
    if (onWay || c.sim.wanted >= 3 || !c.f.onFoot) return false;
    const steps = this.chorus.echoes(out, c.now) ? hushed(AFTER[out]) : AFTER[out];
    if (!this.play(a, steps, out === 'floored' ? () => c.flee(a, c.f.x, c.f.z, 7) : undefined, out === 'conceded')) return false;
    if (k.b.asked) c.after(0.2, null, () => this.h.answer(a, out === 'conceded' ? 'nod' : 'calm_down'));
    return true;
  }


  private get fighting() { for (const k of this.fights.values()) if (k.f.health > 0) return true; return false; }

  private find(): Offer | null {
    const c = this.c, me = c.f;
    if (!me.onFoot || me.inside || c.out.busy?.() || !this.h.free() || this.h.arresting()) return null;
    let best: Offer | null = null, near = HEAR;
    for (const k of this.fights.values()) {
      const d = far(k.a.position, me.x, me.z);
      if (k.b.asked || k.f.health <= 0 || k.b.age < OFFER_AFTER || d > near) continue;
      near = d; best = { a: k.a, label: beaten(k.b) ? 'Let them go' : 'Call off the fight' };
    }
    if (best || this.fighting) return best;
    for (const a of c.acting) {
      const r = a.reaction;
      if (r !== 'confront' && !peacefulStarts()) continue;
      if ((r !== 'confront' && r !== 'shove' && r !== 'intervene') || this.forgave.has(a) || a.mind!.act!.len > 60) continue;
      const d = far(a.position, me.x, me.z);
      if (d > near || Math.abs(a.position.y - me.y) > 2) continue;
      near = d; best = { a, label: r === 'intervene' && !this.own(a) ? 'Back off' : 'Apologize' };
    }
    return best;
  }

  private own(a: Agent) { const m = mindOf(a); return this.c.now - m.bumped < 30 && m.bumps > 0; }

  accept() {
    const o = this.find(), c = this.c;
    this.offer = null;
    if (!o) return;
    if (this.fights.has(o.a)) { for (const k of this.fights.values()) k.b.asked = true; standDown(c); return; }
    for (const a of [...c.acting]) {
      const r = a.reaction;
      if (a !== o.a && !(r === 'intervene' && !this.forgave.has(a))) continue;
      const sorry = a.reaction !== 'intervene' || this.own(a), m = mindOf(a);
      this.forgave.add(a);
      if (sorry && !a.hits) { m.grudge = -100; m.bumps = 0; }
      m.cool = c.now + 40;
      this.play(a, [{ len: 0.6, pose: 'idle' }, { len: 1.8, pose: 'idle', flash: sorry ? 'nod' : 'point', say: sorry ? 'forgiven' : 'stoodDown', kind: sorry ? 'greet' : 'annoyed' }]);
    }
    this.h.answer(o.a, o.label === 'Apologize' ? 'apologize' : 'calm_down');
  }


  private say(a: Agent, w: Words | keyof typeof SAYS, kind: SayKind = 'annoyed') {
    const c = this.c, text = fresh(c.rng, w in SAYS ? SAYS[w as keyof typeof SAYS] : WORDS[w as Words]);
    if (far(a.position, c.f.x, c.f.z) > 22) return;
    a.lastSaid = c.now; c.floor(a, 2.6); c.host.quiet(3);
    if (c.out.shout) c.out.shout(a, text, kind); else c.sim.say(a, text, kind);
  }

  private play(a: Agent, steps: Step[], then?: () => void, wary = false) {
    const act = this.c.start(a, 'rise', 30, steps[0].pose);
    if (!act) return false;
    const s: Scene = { a, act, steps, i: 0, until: 0, then, wary };
    this.scenes.set(a, s);
    this.enter(s);
    return true;
  }

  private enter(s: Scene) {
    const c = this.c, { a, act } = s, st = s.steps[s.i];
    act.t = 0; act.go = null; s.until = st.len; act.pose = st.pose; act.poseUntil = 0;
    this.after.yield(a, !!st.up);
    if (st.flash) c.flash(act, st.flash);
    if (st.say) this.say(a, st.say, st.kind);
    if (st.back && st.off) { this.backAway(a, act, st.off, st.pace ?? 1.6); return; }
    if (st.off && s.i === s.steps.length - 1 && this.after.of(a) && walkOff(c, a, act, st.off, st.pace ?? 1.6)) { s.until = Math.max(st.len, 5); return; }
    if (st.off && !c.retreat(a, act, c.f.x, c.f.z, st.off, st.pace) && !c.retreat(a, act, c.f.x, c.f.z, st.off / 2, st.pace) && st.pose === 'idle') act.t = st.len;
  }

  private backAway(a: Agent, act: Act, d: number, pace: number) {
    const c = this.c, me = c.f, p = a.position, base = Math.atan2(p.z - me.z, p.x - me.x);
    if (!c.cut(a)) return;
    const road = !!c.sim.net.roadAt(p.x, p.z, 0.8, false);
    for (const k of [1, 0.6]) for (const off of [0, 0.4, -0.4, 0.8, -0.8]) {
      const x = p.x + Math.cos(base + off) * d * k, z = p.z + Math.sin(base + off) * d * k;
      if (!c.clear(a, x, z, road)) continue;
      c.walk(a, act, { x, z }, pace);
      backOff(a, act, me.x, me.z, c.now);
      if (backingOff(act)) mindOf(a).cue = null; else act.go = null;
      return;
    }
  }

  private finish(s: Scene) {
    const c = this.c, { a } = s;
    this.scenes.delete(a);
    this.after.yield(a, false);
    if (s.then) { s.then(); return; }
    c.end(a);
    if (this.after.of(a)) this.after.leave(a); else headOff(c, a);
  }

  tick(a: Agent, act: Act): boolean {
    if (this.scenes.size) {
      const s = this.scenes.get(a);
      if (s && s.act === act) {
        const c = this.c, me = c.f, st = s.steps[s.i];
        if (s.wary && s.i > 0 && !st.up && far(a.position, me.x, me.z) < 2.2 && Math.hypot(me.vx, me.vz) > 2.5) { this.scenes.delete(a); c.flee(a, me.x, me.z, 6); return true; }
        if (act.t >= s.until || (st.off && st.pose === 'idle' && !act.go) || !me.onFoot) {
          if (++s.i >= s.steps.length || !me.onFoot) this.finish(s); else this.enter(s);
        }
        return true;
      }
    }
    if (!peacefulStarts()) return false;
    if (this.memories.length && (act.kind === 'bump' || act.kind === 'confront' || act.kind === 'shove' || act.kind === 'intervene') && this.cowed(a, act)) return true;
    return act.kind === 'intervene' && act.phase === 1 && act.n === 1 && this.hold(a, act);
  }

  private cowed(a: Agent, act: Act) {
    const m = this.after.of(a), c = this.c, me = c.f;
    if (!m || !lost(m.out) || !me.onFoot || this.fighting || act.len > 60) return false;
    if (act.kind === 'bump' && act.phase === 0 && act.t < act.len) return true;
    this.after.met(m);
    mindOf(a).bumps = 0;
    return this.play(a, PRESSED, () => c.flee(a, me.x, me.z, 6));
  }

  private hold(a: Agent, act: Act) {
    const c = this.c, me = c.f, d = far(a.position, me.x, me.z);
    if (this.forgave.has(a) || this.fighting || c.now - this.swung < 1.5 || !me.onFoot || d > 5 || c.sim.wanted >= 3 || Math.abs(me.y - a.position.y) > 2) return false;
    if (!this.held.has(act)) {
      this.held.add(act);
      act.len = STANDOFF + 0.3;
      c.after(1.4, a, () => {
        if (a.mind?.act !== act || act.phase !== 1) return;
        act.pose = 'guard'; act.poseUntil = 0;
        this.say(a, 'dare');
      });
    }
    return act.t < STANDOFF;
  }

  update(dt: number) {
    if (!peacefulStarts()) { this.fights.clear(); this.offer = this.find(); return; }
    if (!this.c.acting.size && !this.fights.size && !this.memories.length) { this.offer = null; return; }
    if (this.memories.length) this.after.update(this.unheld);
    for (const [a, k] of this.fights) if (!a.alive || (k.f.health > 0 && this.h.fighter(a) !== k.f)) this.fights.delete(a);
    for (const [a, s] of this.scenes) if (!a.alive || a.mind?.act !== s.act) this.scenes.delete(a);
    this.offer = this.find();
    if (this.memories.length && (this.scan -= dt) <= 0) { this.scan = 0.4; this.recall(); }
  }

  private unheld = (a: Agent) => !this.fights.has(a) && a.state !== 'down' && a.state !== 'hit' && (!a.reaction || a.reaction === 'rise' || a.reaction === 'glance' || a.reaction === 'avoid');

  private recall() {
    const c = this.c, me = c.f;
    for (const m of this.memories) {
      const { a } = m;
      if (this.settling(a) || !this.after.watch(m)) continue;
      if (!me.onFoot || this.fighting || c.sim.wanted >= 3 || Math.abs(a.position.y - me.y) > 2 || a.state === 'sit' || !c.mobile(a)) continue;
      if (!c.free(a) && a.reaction !== 'glance' && a.reaction !== 'avoid') continue;
      const wary = lost(m.out), pressed = wary && m.met >= 2;
      this.after.met(m);
      if (pressed) this.play(a, PRESSED, () => c.flee(a, me.x, me.z, 6));
      else this.play(a, AGAIN[m.out], undefined, wary);
    }
  }
}

export function connectParley(ctx: Ctx, c: Crowd) {
  const S = ctx.services, ev = ctx.events;
  const P = new Parley(c, {
    fighter: (a) => S.player.melee?.fighter(a) ?? null,
    squared: () => !!S.player.melee?.target,
    free: () => S.player.mode === 'foot' && !S.player.dead && !S.player.performing && !S.player.boarding,
    arresting: () => (S.police?.level ?? 0) > 0 && !!S.police?.officers?.some((o) => far(o.position, c.f.x, c.f.z) < 6),
    health: () => ctx.state.health,
    answer(a, anim) {
      const p = S.player, dx = a.position.x - p.position.x, dz = a.position.z - p.position.z, d = Math.hypot(dx, dz) || 1;
      ctx.input.rumble?.(0.1, 50);
      if ((-Math.sin(p.yaw) * dx - Math.cos(p.yaw) * dz) / d > 0.5) c.out.gesture?.(a, anim, 1.2);
    },
  });
  ev.on('melee:engage', (e) => P.engaged(e.ped as Agent, e.fighter));
  ev.on('melee:swing', (e) => { if (e.by === 'player') P.swing(); });
  ev.on('melee:hit', (e) => { if (e.by !== 'opponent' || !e.ped) return; if (e.outcome !== 'blocked') P.landed(e.ped as Agent, e.damage); else P.passed(e.ped as Agent); });
  ev.on('melee:evade', (e) => { if (e.ped) P.passed(e.ped as Agent); });
  ev.on('police:busted', () => standDown(c));
  ctx.interactions.add({ label: () => P.offer?.label ?? '', at: null, priority: 4, enabled: () => !!P.offer, run: () => P.accept() });
}
