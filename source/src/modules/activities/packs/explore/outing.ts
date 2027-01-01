import { nameControls, redraw } from '../../keys-story/card.ts';
import { named } from '../../keys-story/words.ts';
import type { XZ } from '../../../../core/data.ts';
import { wrapAngle } from '../../../../core/geo.ts';
import type { V3 } from '../../../../core/physics.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { ScoreMood } from '../../../audio/api.ts';
import type { Anim, Appearance, Character, Gender } from '../../../characters/api.ts';
import type { MenuItem } from '../../../hud/api.ts';
import type { Actor } from '../../../pedestrians/api.ts';
import type { Markers } from '../../fx.ts';
import { watchOutings } from '../../play-real/sweep/explore.ts';
import { groundOutings } from '../../play-world/explore/outings.ts';
import { footpaths } from '../../footpath.ts';
import { watchExplore } from '../../companions/explore.ts';
import { dist, Path } from '../../graph.ts';
import { sentences } from '../../lore.ts';
import { outingJudged } from '../../nplay/goals.ts';
import type { PlanScript, Session } from '../../packs.ts';
import { kit, type Plan, type Step } from '../../plan.ts';
import type { Sites } from '../../sites.ts';
import { seedFor } from '../jobs/people.ts';
import { met } from './people.ts';
import { Props, type Prop, type PropKind } from './props.ts';
import { clamp, Gait, headingOf } from './rules.ts';
import { Panel } from './ui.ts';

export interface Goal { at: XZ;   use?: string;   face?: XZ; wait?: boolean; gap?: number; calm?: boolean;   pick?: number;   beat?: string }

export function safely<T>(fn: () => T): T | undefined { try { return fn(); } catch (e) { console.warn('[explore]', e); return undefined; } }
export const toPath = (pts: XZ[]) => new Path((pts.length > 1 ? pts : [pts[0], pts[0]]).map((at) => ({ at, width: 2 })));

nameControls(Panel.prototype);

export function walkRoute(ctx: Ctx, sites: Sites, a: XZ, b: XZ): Path {
  return safely(() => footpaths(ctx, sites).path(a, b, 150)) ?? toPath([a, b]);
}
const walkTrail = (ctx: Ctx, sites: Sites, at: () => XZ, b: XZ) => safely(() => footpaths(ctx, sites).trail(at, b, 150)) ?? [b];
const groundAt = (ctx: Ctx, p: XZ, near?: number) => { const y = ctx.services.world?.groundY(p[0], p[1], near) ?? NaN; return Number.isFinite(y) ? y : ctx.geo.height(p[0], p[1]); };

export class Person {
  name: string; gender: Gender; at: XZ; y: number;
  was: string;
  gone = false;
  private ctx: Ctx; private sites: Sites;
  actor: Actor | null;
  body: Character | null = null;
  private yaw: number; private mode: 'stand' | 'walk' | 'follow' = 'stand';
  private dest: XZ = [0, 0]; private pace = 1.6; private target?: () => XZ; private gap = 2; private trail: XZ[] = [];
  private anim: Anim = 'idle'; private back = 0; private pose: Anim = 'idle';
  private look?: XZ;

  constructor(ctx: Ctx, sites: Sites, name: string, at: XZ, yaw: number, look: Appearance) {
    const who = met(name, look.seed === undefined && !look.identity && !look.model ? { ...look, seed: seedFor(`${at[0]}:${at[1]}`) } : look, ctx.services.characters), { gender, role } = who.look;
    this.was = name; name = who.name; look = who.look; this.gender = gender;
    this.ctx = ctx; this.sites = sites; this.name = name; this.at = [at[0], at[1]]; this.yaw = yaw; this.y = groundAt(ctx, at);
    this.actor = safely(() => ctx.services.pedestrians?.spawnActor?.({ x: at[0], y: this.y, z: at[1] }, yaw, { name, appearance: look, gender, role, indoor: false, greet: false, invulnerable: true, crime: false })) ?? null;
    if (!this.actor && ctx.services.characters) {
      this.body = safely(() => ctx.services.characters.create(look)) ?? null;
      if (this.body) { ctx.scene.add(this.body.object); this.sync(); }
    }
  }
  get stuck() { return !this.actor && !this.body; }
  private sync() { const b = this.body?.object; if (b) { b.position.set(this.at[0], this.y, this.at[1]); b.rotation.y = this.yaw; } }
  private has(a: Anim, fallback: Anim): Anim { return ['idle', 'wave', 'talk', 'cheer', 'phone', 'interact'].includes(a) || safely(() => this.ctx.services.characters?.clipInfo?.(a)) ? a : fallback; }

  follow(target: () => XZ, gap = 2.4, top = 5.5) {
    this.mode = 'follow'; this.target = target; this.gap = gap; this.pace = top; this.pose = 'idle'; this.back = 0; this.look = undefined;
    if (this.actor) safely(() => { this.actor!.play('idle'); this.actor!.follow(target, { gap, speed: top, catchUp: false }); });
    else this.trail = walkTrail(this.ctx, this.sites, () => this.at, target());
  }
  walk(to: XZ, pace: number, then?: () => void) {
    this.mode = 'walk'; this.dest = to; this.pace = pace; this.look = undefined; this.back = 0;
    this.then = then;
    if (this.actor) {
      const p = safely(() => this.actor!.walkTo(to, { speed: pace, within: 1.2 }));
      const arrive = () => { if (!this.gone && this.mode === 'walk' && this.dest === to) this.arrived(); };
      if (p) p.then(arrive, arrive); else arrive();
    } else this.trail = walkTrail(this.ctx, this.sites, () => this.at, to);
  }
  private then?: () => void;
  private arrived() { const f = this.then; this.then = undefined; this.mode = 'stand'; f?.(); }
  stand(face?: XZ, pose: Anim = 'idle') {
    this.mode = 'stand'; this.then = undefined; this.look = face; this.pose = this.has(pose, 'idle'); this.back = 0; this.anim = this.pose;
    if (this.actor) safely(() => { this.actor!.stop(); if (face) this.actor!.face(face); this.actor!.play(this.pose); });
  }
  face(p: XZ) { this.look = p; if (this.actor) safely(() => this.actor!.face(p)); }
  gesture(a: Anim, secs = 1.8, fallback: Anim = 'wave') {
    this.anim = this.has(a, fallback); this.back = secs;
    if (this.actor) safely(() => this.actor!.play(this.anim));
  }
  say(t: string) {
    if (this.actor) safely(() => this.actor!.say(t));
    else if (this.body) this.ctx.events.emit('ped:say', { text: t, x: this.at[0], y: this.y + 1.95, z: this.at[1], name: this.name, kind: 'greet' });
  }
  jump(to: XZ) {
    this.at = [to[0], to[1]]; this.y = groundAt(this.ctx, to); this.trail = [];
    if (this.actor) safely(() => this.actor!.teleport?.(to));
    this.sync();
  }
  update(dt: number) {
    if (this.gone) return;
    if (this.back > 0 && (this.back -= dt) <= 0) { this.anim = this.pose; if (this.actor) safely(() => this.actor!.play(this.pose)); }
    if (this.actor) { const p = this.actor.position; this.at[0] = p.x; this.at[1] = p.z; this.y = p.y; this.yaw = this.actor.yaw; return; }
    if (!this.body) { if (this.mode === 'follow') this.at = [...this.target!()]; else if (this.mode === 'walk') { this.at = [...this.dest]; this.arrived(); } return; }
    let v = 0;
    if (this.mode === 'follow') { const g = this.target!(), last = this.trail[this.trail.length - 1] ?? this.at; if (dist(last, g) > 1.2 && dist(this.at, g) > this.gap) this.trail.push([g[0], g[1]]); }
    const next = this.trail[0], left = this.mode === 'follow' ? dist(this.at, this.target!()) - this.gap : next ? 9 : 0;
    if (next && this.mode !== 'stand' && left > 0.2) {
      const d = dist(this.at, next), want = this.mode === 'follow' ? clamp(1 + left, 0, this.pace) : this.pace, s = Math.min(d, want * dt);
      if (d > 0.01) { this.yaw += wrapAngle(kit.yawTo(this.at, next) - this.yaw) * Math.min(1, dt * 9); this.at[0] += ((next[0] - this.at[0]) / d) * s; this.at[1] += ((next[1] - this.at[1]) / d) * s; v = want; }
      if (d - s < 0.2) this.trail.shift();
      this.y = groundAt(this.ctx, this.at, this.y);
    } else if (this.mode === 'walk' && !next) this.arrived();
    else if (this.look && this.mode === 'stand') this.yaw += wrapAngle(kit.yawTo(this.at, this.look) - this.yaw) * Math.min(1, dt * 6);
    this.sync();
    if (v > 0.3) this.body.play(v > 2.8 ? 'run' : 'walk', v); else this.body.play(this.back > 0 || this.mode === 'stand' ? (this.back > 0 ? this.anim : this.pose) : 'idle');
    this.body.update(dt);
  }
  remove() {
    if (this.gone) return;
    this.gone = true;
    if (this.actor) safely(() => this.actor!.remove());
    if (this.body) { this.body.object.removeFromParent(); this.body.dispose(); }
    this.actor = null; this.body = null;
  }
}

export const lingering: { people: Person[]; props: Props; t: number }[] = [];
export function clearLingering() { for (const l of lingering.splice(0)) { for (const p of l.people) p.remove(); l.props.dispose(); } }

export abstract class Outing {
  readonly s: Session; readonly ctx: Ctx; readonly props: Props; readonly ui: Panel;
  people: Person[] = [];
  t = 0;
  target: XZ | null = null;
  done = false;
  private queue: [string, string][] = [];
  private left = 0; private timers: { t: number; f: () => void }[] = []; private bursts: XZ[] = [];
  private prev: XZ; private moved = 0;
  kept = false;
  gait = new Gait();
  abstract goal(): Goal;

  constructor(s: Session) {
    this.s = s; this.ctx = s.ctx; this.prev = s.here;
    this.props = new Props(this.ctx.config.quality);
    s.cleanup(() => this.dispose());
    this.ctx.scene.add(this.props.root);
    this.ui = new Panel(this.ctx.ui, s.color);
    if (s.car) this.ctx.services.vehicles?.exit();
  }
  get P() { return this.ctx.services.player; }
  get here() { return this.s.here; }
  get onFoot() { return this.P.mode === 'foot' && !this.s.indoors; }
  get speed() { const v = this.P.velocity; return Math.hypot(v.x, v.z); }
  get heading() { return headingOf(this.P.cameraYaw); }
  d(p: XZ) { return dist(this.s.here, p); }
  route(a: XZ, b: XZ) { return walkRoute(this.ctx, this.s.sites, a, b); }
  key() { return named(this.ctx.input, 'interact', this.ctx.input.usingPad ? 'X' : 'E', 'foot'); }

  say(who: string, text: string, now = false) {
    for (const p of this.people) if (p.was && p.was !== p.name) { if (who === p.was) who = p.name; text = text.replace(new RegExp(`\\b${p.was.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'g'), p.name); }
    if (now) { this.queue = []; this.left = 0; }
    let part = '';
    for (const q of sentences(text)) { if (part && part.length + q.length > 130) { this.queue.push([who, part]); part = q; } else part = part ? `${part} ${q}` : q; }
    if (part) this.queue.push([who, part]);
  }
  chat(who: string, text: string) { if (!this.talking) this.say(who, text); }
  get talking() { return this.left > 0 || this.queue.length > 0; }
  hush() { this.queue = []; if (this.left > 0) this.s.hud.subtitle('', ''); this.left = 0; }
  after(t: number, f: () => void) { this.timers.push({ t, f }); }

  sound(n: string, volume = 1, at?: XZ, pitch = 1) { this.ctx.services.audio?.play(n, { volume, pitch, ...(at ? { at: this.s.ground(at, 1) } : {}) }); }
  music(v: number, mood: ScoreMood) { safely(() => this.ctx.services.audio?.setIntensity?.(v, mood)); }
  emote(a: Anim, secs: number, upper = false) { if (this.onFoot) safely(() => this.P.character?.oneShot?.(a, { seconds: secs, upper })); }
  frame(at: V3, seconds = 2.5, distance?: number) { safely(() => this.P.focusCamera?.(at, { seconds, distance })); }
  burst(at: XZ) { this.bursts.push(at); }
  lamp(at: V3, color: string, power: number, range: number) { const off = this.ctx.services.env?.addLamp(at, color, power, range); if (off) this.s.cleanup(off); return off ?? (() => {}); }

  prop(kind: PropKind, at: XZ, yaw = 0, color?: number): Prop { return this.props.make(kind, this.s.ground(at), yaw, color); }
  person(name: string, at: XZ, look: Appearance, face = this.here) {
    const q = this.s.sites.blocked(at, 0.5) ? this.s.sites.open(at, 12, 0.6) : at, p = new Person(this.ctx, this.s.sites, name, q, kit.yawTo(q, face), look);
    this.people.push(p);
    return p;
  }
  use(label: string | (() => string), at: XZ | (() => XZ) | null, radius: number, can: () => boolean, run: () => void, perStep = true) {
    const off = this.s.prompt({ label, at: !at ? null : typeof at === 'function' ? () => this.s.ground(at()) : this.s.ground(at), radius, priority: at ? 8 : -5, enabled: () => this.onFoot && can(), run });
    if (perStep) this.s.cleanupStep(off);
    return off;
  }
  menu(title: string, items: { label: string; detail?: string; disabled?: boolean; run?: () => void }[]) {
    const step = this.s.step;
    const list: MenuItem[] = items.map((i) => ({ ...i, run: () => { if (this.s.live && this.s.step === step) safely(() => i.run?.()); } }));
    this.ctx.input.clear();
    this.s.hud.menu(title, list);
  }
  penalty(secs: number) { if (this.s.time !== undefined) this.s.time = Math.max(1, this.s.time - secs); }
  settle(score: number, note: string) { outingJudged(this.s, this, score); this.s.score = clamp(score); this.s.note = note; this.s.bonus = Math.round(this.s.plan.reward * 0.35 * clamp((score - 0.4) / 0.6)); }

  frameTick(dt: number) {
    this.t += dt;
    this.moved = dist(this.prev, this.here); this.prev = this.here;
    if (this.moved > 80) { this.s.fail('Exploring is done on your own two feet'); return; }
    this.left -= dt;
    if (this.left <= 0 && this.queue.length) {
      const [w, t] = this.queue.shift()!;
      this.left = clamp(2 + t.length / 17, 2.6, 9);
      this.s.hud.subtitle(w, t, this.left + 0.3);
    }
    if (this.timers.length) for (const q of [...this.timers]) if ((q.t -= dt) <= 0 && this.s.live) { this.timers.splice(this.timers.indexOf(q), 1); q.f(); }
    for (const p of this.people) p.update(dt);
    const inp = this.ctx.input, v = this.speed;
    if (this.onFoot) this.gait.update(dt, v, inp.held('sprint') || inp.pressed('sprint'), inp.usingPad, v > 1); else this.gait.rushing = v > 1;
    this.tick(dt);
  }
  tick(_dt: number) {}
  draw(_fx: Markers) {}
  render(fx: Markers) {
    redraw(this.ui);
    for (const b of this.bursts.splice(0)) { const g = this.s.ground(b); fx.burst(g.x, g.y, g.z, this.s.color); }
    this.props.glow.begin(this.ctx.camera);
    this.draw(fx);
    this.props.glow.end();
  }
  linger() {
    this.kept = true; this.props.glow.begin(this.ctx.camera); this.props.glow.end();
    lingering.push({ people: this.people, props: this.props, t: 0 });
  }
  close() {}
  private dispose() {
    safely(() => this.close());
    this.ctx.services.player.focusCamera?.(null);
    this.ui?.remove();
    if (this.kept) return;
    if (this.left > 0) this.s.hud.subtitle('', '');
    for (const p of this.people) p.remove();
    this.props.dispose();
  }
}

export interface Beat<T extends Outing> { text: string; at?: XZ; time?: number; lore?: string[]; enter(o: T): void; tick?(o: T, dt: number): boolean | void; exit?(o: T): void; beacon?: boolean; radius?: number }

export function outingPlan<T extends Outing>(start: XZ, reward: number, beats: Beat<T>[], make: (s: Session) => T, extra: PlanScript = {}, keep = false): Plan {
  let o: T | undefined;
  const steps = beats.map((b): Step => {
    const step: Step = { type: 'custom', text: b.text, at: b.at ?? start, radius: b.radius ?? 3, time: b.time, lore: b.lore, quiet: true, script: {
      hide: () => !o?.target,
      enter: () => { o!.target = b.at ?? null; o!.done = false; b.enter(o!); },
      tick: (_s, dt) => { const r = b.tick?.(o!, dt) || o!.done; if (o!.target) step.at = o!.target; return r; },
      draw: (s, fx) => { if (b.beacon && o?.target) fx.beacon(o.target[0], o.target[1], 2.2, s.color, s.icon, false); },
      exit: () => { if (o) b.exit?.(o); },
    } };
    return step;
  });
  return { reward, steps, script: { police: false, fastTravel: false, crowd: 0.7, ...extra,
    begin(s) { clearLingering(); o = s.data.explore = make(s); },
    tick: (_s, dt) => o?.frameTick(dt),
    draw: (_s, fx) => o?.render(fx),
    end: (_s, won) => { if (o && won && keep) o.linger(); },
  } };
}
export const sample = (at: XZ, reward: number, timed = false): Plan => ({ reward, ...(timed ? { time: 300 } : {}), steps: [{ type: 'custom', text: 'Explore', at, radius: 3 }] });
watchOutings(Outing.prototype, Person.prototype, Props.prototype);
groundOutings(Outing, Person);

watchExplore(Outing.prototype, Person.prototype);
