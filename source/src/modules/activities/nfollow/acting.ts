import { shownGender } from '../nstory/persona.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Anim } from '../../characters/api.ts';
import { dist } from '../graph.ts';
import { attempt, mover } from '../packs/story/hooks.ts';
import type { Person } from '../packs/story/person.ts';
import type { Stage } from '../packs/story/stage.ts';
import { cueFor, type Cue } from './cues.ts';

const AFOOT: Partial<Record<Anim, Anim>> = { hands_on_hips: 'shrug', stretch: 'shrug', check_watch: 'nod', startle: 'gasp', look_around: 'shake_head' };
const CHEERS = new Set<string>(['cheer', 'cheer_pump', 'cheer_jump', 'clap', 'dance']);
const KEPT = new Set<string>(['drink', 'stretch', 'receive', 'handoff', 'interact', 'pick_up']);
const FIXED = new Set<string>(['sit', 'sit_ground', 'phone', 'drink', 'kneel', 'cower']);
const NEAR = 25;

interface Step { t: number; run: () => void }
interface Played { p: Person; anim: Anim; whole: boolean; t: number; len: number; layered: boolean }
interface Gaze { at: V3; t: number; own: () => V3 | null }

const eyes = (p: Person, out: V3) => { out.x = p.at[0]; out.y = p.y + (shownGender(p) === 'female' ? 1.55 : 1.64); out.z = p.at[1]; return out; };
const moving = (p: Person) => (p.mode === 'walk' ? !p.halted : p.mode === 'follow' && p.speed > 0.4);
const kept = (p: Person) => { const a = p.rig.act; return a && KEPT.has(a.anim) ? Math.max(0, a.t) : 0; };

class Acting {
  private st: Stage;
  private steps: Step[] = [];
  private played = new Map<Person, Played>();
  private gazes = new Map<Person, Gaze>();
  private heads = new Map<Person, V3>();
  private me: V3 = { x: 0, y: 0, z: 0 };
  private who: Person | null = null;
  private begun = false;
  private cue: Cue | null = null;
  private turn = 0;
  private owed = new Map<Person, V3>();
  private left = 0;
  private voice: V3 | null = null;
  private last: Person | null = null;
  private since = 99;
  private n = 0;
  private over = false;
  private run = (dt: number) => { try { this.tick(dt); } catch (e) { console.warn('[story] acting', e); this.end(); } return !this.over; };

  constructor(st: Stage) {
    this.st = st;
    st.set.movers.add(this.run);
    st.s.cleanup(() => this.end());
  }

  private info(a: Anim) { return attempt(() => this.st.ctx.services.characters?.clipInfo?.(a)) ?? null; }
  private here(p: Person | null | undefined): p is Person { return !!p && p.visible && !p.climbing && !p.retired && this.st.set.people.get(p.who.name) === p; }
  private head(p: Person) { let v = this.heads.get(p); if (!v) this.heads.set(p, (v = { x: 0, y: 0, z: 0 })); return eyes(p, v); }
  private after(t: number, run: () => void) { if (t <= 0) run(); else this.steps.push({ t, run }); }
  private scene() { const m = this.st.goal.mode; return m === 'talk' || m === 'choose' || !!mover(this.st.ctx).cameraShotActive; }

  private look(p: Person, at: V3 | null, secs = 0) {
    const { actor, body } = p.rig;
    if (!at) {
      if (!this.gazes.delete(p)) return;
      attempt(() => { if (actor) actor.lookAt?.(null); else body?.lookAt?.(null); });
      return;
    }
    const g: Gaze = { at, t: secs, own: () => (!this.over && this.gazes.get(p) === g ? at : null) };
    this.gazes.set(p, g);
    attempt(() => { if (actor) actor.lookAt?.(at, secs); else body?.lookAt?.(g.own); });
  }

  private play(p: Person, want: Anim, secs?: number) {
    const { actor, body, pose } = p.rig;
    if (kept(p) > 0 || (p.mode === 'stand' && FIXED.has(pose))) return 0;
    const still = p.mode === 'stand';
    let a: Anim = still ? want : AFOOT[want] ?? want, i = this.info(a);
    if (!i) { a = 'talk'; i = this.info(a); }
    const loop = i?.loop ?? true;
    const len = secs ?? (loop ? 1.5 : Math.min(2.4, Math.max(0.9, i!.duration)));
    const got = attempt(() => (actor ? actor.emote?.(a, len, !still) : body?.oneShot?.(a, { seconds: len, upper: !still }))) || 0;
    if (got > 0) { this.played.set(p, { p, anim: a, whole: still, t: got, len: got, layered: true }); return got; }
    if (!still) return 0;
    p.gesture(a, len);
    this.played.set(p, { p, anim: a, whole: false, t: len, len, layered: false });
    return len;
  }

  private stop(q: Played) {
    this.played.delete(q.p);
    const { actor, body, act } = q.p.rig;
    if (q.layered) attempt(() => { if (actor) actor.emote?.(null); else body?.oneShot?.(null); });
    else if (act?.anim === q.anim) act.t = 0;
  }

  private hush() {
    this.steps = [];
    const at = this.voice;
    if (at) attempt(() => this.st.ctx.events.emit('characters:speak', { at, text: '', seconds: 0 }));
    this.voice = null;
    if (this.who) { this.last = this.who; this.since = 0; }
    this.who = this.cue = null; this.begun = false; this.turn++; this.owed.clear();
  }

  line(name: string, text: string, secs: number): boolean {
    const st = this.st, p = st.set.people.get(name);
    const was = this.who && this.played.get(this.who);
    this.hush();
    if (was && (was.p !== p || was.anim === 'talk')) this.stop(was);
    if (!this.here(p) || st.d(p.at) > NEAR) return false;
    const { actor, body, pose, feet } = p.rig;
    if (!actor?.emote && !body?.oneShot) return false;
    if (p.mode === 'stand' && FIXED.has(pose)) return false;
    const c = cueFor(name, text, this.n++), P = mover(st.ctx);
    this.who = p; this.cue = c; this.left = secs;
    this.track();
    const at = (this.voice = actor?.position ?? feet);
    attempt(() => st.ctx.events.emit('characters:speak', { at, text, seconds: Math.max(0.8, secs - 0.4), tone: c.tone }));

    const crowd = [...st.set.people.values()].filter((q) => q !== p && this.here(q) && q.watch && dist(q.at, p.at) < 10)
      .sort((a, b) => dist(a.at, p.at) - dist(b.at, p.at));
    const to = this.listener(p, text, c, crowd);
    const onFoot = !P.vehicle && P.mode === 'foot', finale = p.mode === 'stand' && CHEERS.has(pose);
    if (to) this.look(p, this.head(to), secs);
    else if (onFoot && !finale && (!moving(p) || this.aside(p))) this.look(p, this.me, moving(p) ? Math.min(secs, 2.2) : secs);

    this.after(0.15, () => this.open(p, c, 0));

    crowd.forEach((q, i) => {
      const mine = q === to;
      this.after(0.12 + (i % 3) * 0.12, () => { if (!this.here(q)) return; if (moving(q)) this.owed.set(q, this.head(p)); else this.look(q, this.head(p), this.left); });
      if (!mine && (i > 2 || (i > 0 && (this.n + i) % 2))) return;
      const when = Math.max(0.6, Math.min(secs - 1.1, c.late ? secs * 0.62 : secs * 0.42)) + i * 0.25;
      this.after(when, () => this.react(q, i && !mine && c.back !== 'laugh' && c.back !== 'clap' ? 'nod' : c.back));
    });

    if (onFoot && st.d(p.at) < 8) {
      const when = Math.max(0.7, Math.min(secs - 1.1, c.late ? secs * 0.68 : secs * 0.48));
      this.after(when, () => { if (this.scene()) this.answer(c.back); });
    }
    return true;
  }

  private aside(p: Person) {
    const dx = this.me.x - p.at[0], dz = this.me.z - p.at[1], d = Math.hypot(dx, dz) || 1;
    return (-Math.sin(p.yaw) * dx - Math.cos(p.yaw) * dz) / d > -0.6;
  }

  private open(p: Person, c: Cue, waited: number) {
    if (!this.here(p) || this.who !== p) return;
    const hold = kept(p);
    if (hold > 0) {
      if (c.act === 'stretch' || this.left - hold < 1.3) { this.after(hold + 0.05, () => { this.begun = true; this.chat(p, this.left); }); return; }
      this.after(hold + 0.05, () => this.open(p, c, 9));
      return;
    }
    if (p.rig.actor?.vehicle && waited < 2.5) { this.after(0.15, () => this.open(p, c, waited + 0.15)); return; }
    if (p.mode === 'walk' && !p.halted && waited < 2.2 && this.left > 1.6 && this.st.d(p.at) < 16 && (this.scene() || this.st.goal.mode === 'wait')) {
      this.after(0.1, () => this.open(p, c, waited + 0.1));
      return;
    }
    this.deliver(p, c, this.left);
  }

  private chat(p: Person, len: number) {
    if (len < 0.6 || !this.here(p) || this.who !== p) return;
    if (p.mode === 'stand') this.play(p, 'talk', len);
    else if (p.speed < 3.5) this.play(p, 'talk', Math.min(len, 2.2));
  }

  private deliver(p: Person, c: Cue, room: number) {
    this.begun = true;
    if (room < 0.6) return;
    const turn = ++this.turn, then = (t: number, run: () => void) => this.after(t, () => { if (turn === this.turn && this.here(p)) run(); });
    const act = (tries = 0) => {
      const len = this.play(p, c.act);
      if (!len && tries < 5 && this.left > 1.2) { then(0.2, () => act(tries + 1)); return; }
      then(len - 0.1, () => this.chat(p, this.left));
    };
    if (c.late && room > 2.8) {
      const lead = room * 0.42;
      this.chat(p, lead + 0.1);
      then(lead, () => act());
    } else act();
  }

  private listener(p: Person, text: string, c: Cue, crowd: Person[]) {
    const named = crowd.find((q) => new RegExp(`(^|[,.!?] )${q.who.name}[,.!?]`).test(text));
    if (named) return named;
    const prev = this.last;
    return c.reply && prev && prev !== p && this.since < 1.5 && crowd.includes(prev) ? prev : null;
  }

  private react(q: Person, a: Anim) {
    if (!this.here(q) || moving(q) || this.played.has(q)) return;
    const { pose, act } = q.rig;
    if (act && act.t > 0) return;
    if (CHEERS.has(pose) && (a === 'nod' || a === 'clap' || a === 'cheer_pump')) return;
    this.play(q, a);
  }

  private answer(a: Anim) {
    const P = mover(this.st.ctx), v = P.velocity;
    if (P.vehicle || P.dead || P.boarding || P.traversing || Math.hypot(v.x, v.z) > 0.5) return;
    if (P.performing && P.performing !== 'idle' && P.performing !== 'talk') return;
    const b: Anim = a === 'clap' || a === 'cheer_pump' || a === 'wave' ? 'nod' : a === 'startle' ? 'gasp' : a;
    const i = this.info(b);
    if (!i) return;
    attempt(() => P.character?.oneShot?.(b, { seconds: i.loop ? 1.4 : Math.min(1.8, i.duration), upper: true }));
  }

  private track() {
    const P = this.st.P.position;
    this.me.x = P.x; this.me.y = P.y + 1.6; this.me.z = P.z;
  }

  private tick(dt: number) {
    const st = this.st;
    if (st.handed || st.s.live === false) { this.end(); return; }
    this.since += dt;
    if (this.who) {
      this.left -= dt;
      this.track();
      const p = this.who;
      if (st.speaker !== p.who.name || !this.here(p)) {
        const q = this.played.get(p);
        if (q && q.t > 0.4) this.stop(q);
        if (this.left > 0.3) for (const l of [...this.gazes.keys()]) this.look(l, null);
        this.hush();
      } else {
        const { act } = p.rig;
        if (act?.anim === 'talk' && this.played.get(p)?.layered !== false) act.t = 0;
        if (this.begun && p.mode === 'stand' && !this.played.has(p) && this.left > 0.8 && !kept(p) && !FIXED.has(p.rig.pose)) this.chat(p, this.left);
      }
    }
    for (const q of this.played.values()) {
      if ((q.t -= dt) <= 0) this.played.delete(q.p);
      else if (kept(q.p) > 0) this.stop(q);
      else if (q.whole && (q.p.mode !== 'stand' || q.p.climbing)) {
        this.stop(q);
        if (q.p === this.who && this.cue && q.len - q.t < 0.6 && this.left > 1.6) { this.turn++; this.begun = false; this.open(q.p, this.cue, 0); }
      }
    }
    for (const [q, at] of this.owed) if (!moving(q)) { this.owed.delete(q); if (this.here(q) && this.left > 0.5) this.look(q, at, this.left); }
    if (this.steps.length) {
      let due: Step[] | null = null;
      for (const s of this.steps) if ((s.t -= dt) <= 0) (due ??= []).push(s);
      if (due) { this.steps = this.steps.filter((s) => s.t > 0); for (const s of due) s.run(); }
    }
    if (this.gazes.size) {
      for (const [p, g] of this.gazes) if ((g.t -= dt) <= 0) this.look(p, null);
      for (const [p, v] of this.heads) eyes(p, v);
    }
  }
  private end() {
    if (this.over) return;
    this.hush();
    this.over = true;
    this.st.set.movers.delete(this.run);
    for (const q of [...this.played.values()]) this.stop(q);
    for (const p of [...this.gazes.keys()]) this.look(p, null);
  }
}

const shows = new WeakMap<Stage, Acting>();

export function perform(st: Stage, name: string, text: string, secs: number) {
  return !!attempt(() => {
    if (!st.set.movers || !st.ctx?.services?.player || !st.s?.cleanup) return false;
    let a = shows.get(st);
    if (!a) shows.set(st, (a = new Acting(st)));
    return a.line(name, text, secs);
  });
}
