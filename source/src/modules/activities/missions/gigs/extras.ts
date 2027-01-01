import { personLook, spawned } from '../../persona.ts';
import type { XZ } from '../../../../core/data.ts';
import type { Anim, Appearance } from '../../../characters/api.ts';
import type { CueName } from '../../../feedback/api.ts';
import type { Actor } from '../../../pedestrians/api.ts';
import type { Markers } from '../../fx.ts';
import { dist, type Path } from '../../graph.ts';
import { kit } from '../../plan.ts';
import type { Director } from '../../session.ts';
import type { Deck } from './deck.ts';
import * as L from './lines.ts';
import { hostLook, hostOf, regular } from '../regulars.ts';
import { rivalHeld, rivalPerson, walkOnPerson } from '../../play-real/jobs/gigs.ts';
import { rivalPace, segDist, strings } from './stunts.ts';
import { enlist, partWith, waitingRival } from '../../play-world/gigs/rivals.ts';

const GOLD = '#ffc94a';
export const at = (a: { position: { x: number; z: number } }): XZ => [a.position.x, a.position.z];

export interface ExtraHost {
  d: Director;
  deck: Deck;
  say(who: string, text: string, urgent?: boolean): boolean;
  pay(v: number, pickup?: boolean): number;
  cheer(title: string, paid: number, tail?: string): void;
}

export function accent(d: Director, cue: CueName, sound: string, o: { at?: XZ; pitch?: number; volume?: number; strength?: number } = {}) {
  const { ctx } = d, where = o.at && d.ground(o.at, 1.2), volume = o.volume ?? 0.6, pitch = o.pitch ?? 1;
  ctx.services.audio?.play(sound, { volume, pitch });
  if (ctx.services.feedback?.cue) ctx.services.feedback.cue(cue, { strength: o.strength ?? 0.3, at: where, color: GOLD, skip: ['sound'] });
  else ctx.input.rumble?.(0.15, 50);
}

export function walkOn(d: Director, p: XZ, yaw: number, appearance: Appearance, anim: Anim = 'wave', unseen = true): Actor | null {
  try {
    const C = d.ctx.services.characters, name = hostOf(appearance ?? {})?.name, look = personLook(regular(C, appearance), { name }, C), who = spawned(look, name);
    return walkOnPerson(d, d.ctx.services.pedestrians?.spawnActor?.(p, yaw, { ...who, gender: who.gender, role: who.role, anim, indoor: false, greet: false, invulnerable: true, crime: false, unseen }) ?? null, look, unseen);
  } catch { return null; }
}
export function sendAway(a: Actor | null | undefined, delay = 0, run = false) {
  if (!a || partWith(a, delay, run)) return;
  if (a.dismiss) void a.dismiss({ delay, run }); else a.remove();
}

export type ExtraKind = Exclude<L.StuntKind, 'jog'> | 'wind';
interface Bit { at: XZ; age: number }
interface Rival { a: Actor; way: Path; base: number; ended: boolean; lead: number; ahead: boolean; next: number; still: number; mark: XZ; tries: number; order: number; unmark: () => void }

const DONE: Record<string, string> = { Coins: 'Every last coin', Notes: 'All the notes' };

export class Extra {
  readonly kind: ExtraKind;
  private h: ExtraHost;
  private bits: Bit[] = [];
  private rival?: Rival;
  private got = 0;
  private each = 0;
  private prize: number;
  private goal: XZ;
  private chime = 0;
  private t = 0;
  private wind: number;
  private bursts: XZ[] = [];
  label: string;
  private foe: string;

  private constructor(h: ExtraHost, kind: ExtraKind, goal: XZ, prize: number, dash: boolean) {
    this.h = h; this.kind = kind; this.goal = goal; this.prize = prize;
    this.wind = kind === 'wind' ? 18 : dash ? 6 : 0;
    this.label = dash ? 'Notes' : 'Coins';
    this.foe = dash ? 'Classmate' : L.RIVAL;
  }

  static make(h: ExtraHost, kind: ExtraKind, way: Path, goal: XZ, prize: number, o: { dash?: boolean; pace?: number }): Extra | undefined {
    const e = new Extra(h, kind, goal, prize, !!o.dash), sites = h.d.sites, V = h.d.ctx.services.vehicles;
    const clear = (p: XZ) => !sites.onRoadway(p) && !sites.blocked(p, 0.7) && !(V?.near(p[0], p[1], 2.2).length);
    let spots: XZ[] = [];
    switch (kind) {
      case 'trail': spots = strings(way, { groups: way.length > 170 ? 2 : 1, each: 5, gap: 3.6 }, clear); break;
      case 'wind': spots = strings(way, { groups: way.length > 260 ? 3 : 2, each: 3, gap: 5 }, clear); break;
      case 'race': return e.startRival(way, o.pace ?? 5.2, !!o.dash) ? e : undefined;
      default: { const never: never = kind; return never; }
    }
    if (spots.length < 3) return undefined;
    e.bits = spots.map((p) => ({ at: p, age: -1 }));
    e.each = kind === 'wind' ? 0 : Math.max(1, Math.floor((prize * 0.6) / spots.length));
    e.prize = kind === 'wind' ? 0 : Math.max(2, prize - e.each * spots.length);
    return e;
  }

  private startRival(way: Path, pace: number, dash: boolean) {
    if (way.length < 70) return false;
    const d = this.h.d, look: Appearance = hostLook({ seed: dash ? 7311 : 9077, outfit: 'athlete', backpack: dash, shirt: '#d8264f' }), yaw = kit.yawTo(d.here(), way.sample(15).at);
    let a: Actor | null = waitingRival(d);
    for (const turn of [2.6, -2.6, 3.14, 2.1, -2.1]) {
      if (a) break;
      const cam = d.ctx.services.player.cameraYaw + turn, q: XZ = [d.here()[0] - Math.sin(cam) * 11, d.here()[1] - Math.cos(cam) * 11];
      if (!d.sites.blocked(q, 0.8) && d.sites.clearLine(q, d.here()) && !d.sites.fenced(q, d.here())) a = enlist(d, 'rival', q, yaw, 'idle', () => walkOn(d, q, yaw, look, 'run', false), true);
    }
    a ??= enlist(d, 'rival', way.sample(30).at, yaw, 'idle', () => walkOn(d, way.sample(30).at, yaw, look, 'idle'), true);
    if (!a) return false;
    const p = at(a);
    const unmark = d.eco.hud.addMarker({ id: 'activities.rival', at: () => at(a), kind: 'stop', label: this.foe, color: '#ff5c7a', icon: 'star' });
    this.rival = { a, way, base: pace, ended: false, lead: -5, ahead: true, next: 0.5, still: 0, mark: p, tries: 0, order: 0, unmark };
    rivalPerson(this.rival, this.foe);
    this.run(this.rival, pace * 1.5);
    a.say(dash ? 'Last one there takes notes!' : this.h.deck.draw(L.RIVAL_LINES.pass));
    return true;
  }
  private run(r: Rival, pace: number) {
    const n = ++r.order;
    void r.a.walkTo(this.goal, { speed: pace, run: true, within: 4 }).then((ok) => {
      if (this.rival !== r || r.ended || n !== r.order) return;
      if (ok || dist(at(r.a), this.goal) < 12) this.beaten(r);
      else if (r.tries++ < 3) r.next = -1;
      else this.dropRival();
    });
  }
  private beaten(r: Rival) {
    r.ended = true;
    r.unmark();
    r.a.face(this.h.d.here()); r.a.play('cheer');
    const dash = this.foe !== L.RIVAL, line = dash ? 'They got there first. Still counts if you hurry!' : `${this.h.deck.draw(L.RIVAL_LINES.lost)} Deliver anyway.`;
    this.h.say(dash ? L.BUDDY : this.foe, line, true);
    this.h.d.ctx.services.audio?.play('error', { volume: 0.4 });
  }
  private dropRival() { const r = this.rival; if (!r) return; this.rival = undefined; r.unmark(); sendAway(r.a); }

  get note(): string {
    const r = this.rival;
    if (this.kind !== 'race') return this.kind === 'wind' || this.got >= this.bits.length ? '' : `Optional: ${this.label} ${this.got}/${this.bits.length}`;
    if (!r) return '';
    if (r.ended) return `${this.foe} got there first`;
    const who = this.foe === L.RIVAL ? this.foe : 'your classmate';
    return r.lead > 3 ? `Catch up to ${who}` : r.lead < -3 ? `Ahead of ${who}. Keep it up!` : `Neck and neck with ${who}`;
  }
  get spots(): XZ[] { return this.bits.filter((b) => b.age < 0).map((b) => b.at); }
  get rivalAt(): XZ | undefined { return this.rival && at(this.rival.a); }

  tick(dt: number, prev: XZ, p: XZ) {
    this.t += dt; this.chime -= dt;
    if (this.rival) { this.chase(this.rival, dt, p); return; }
    const d = this.h.d, reach = d.car() ? 3.5 : 2.8;
    for (const b of this.bits) {
      if (b.age >= 0) { b.age += dt; continue; }
      if (segDist(b.at, prev, p) < reach) this.take(b);
    }
  }

  private take(b: Bit) {
    const d = this.h.d;
    b.age = 0; this.got++;
    if (this.each) this.h.pay(this.each, true);
    if (this.wind) d.ctx.state.stamina = Math.min(100, d.ctx.state.stamina + this.wind);
    if (this.chime <= 0) {
      this.chime = 0.07;
      const sound = this.kind === 'wind' ? 'pickup' : this.label === 'Notes' ? 'paper' : 'coins';
      accent(d, 'tick', sound, { volume: sound === 'paper' ? 1.2 : 0.5, pitch: 0.95 + (this.got % 6) * 0.05 });
      if (sound === 'paper') d.ctx.services.audio?.play('coins', { volume: 0.3, pitch: 1.2 });
    }
    if (this.got < this.bits.length) return;
    if (this.kind === 'wind') { this.h.cheer('Second wind', 0, 'Stamina topped up'); accent(d, 'heal', 'heal', { volume: 0.4 }); return; }
    const paid = this.h.pay(this.prize);
    this.bursts.push(b.at);
    accent(d, 'combo', 'collect', { at: b.at, strength: 0.6 });
    this.h.cheer(DONE[this.label], paid);
    const notes = this.label === 'Notes', lines = notes ? L.NOTES_DONE : L.STUNT_DONE[this.kind as L.StuntKind];
    if (lines) this.h.say(notes ? L.BUDDY : L.DISPATCH, this.h.deck.draw(lines));
  }

  private chase(r: Rival, dt: number, p: XZ) {
    if (r.ended || rivalHeld(r)) return;
    if (r.next === -1) { r.next = 1; this.run(r, r.base); return; }
    if ((r.next -= dt) > 0) return;
    r.next = 0.5;
    const q = at(r.a), mine = r.way.project(p), theirs = r.way.project(q);
    r.lead = mine.d > 25 ? dist(p, this.goal) - dist(q, this.goal) : theirs.s - mine.s;
    if (dist(q, r.mark) < 0.8) { if ((r.still += 0.5) > 5) { this.dropRival(); return; } } else r.still = 0;
    r.mark = q;
    if (this.t < 3.5) { this.run(r, r.lead < 8 ? r.base * 1.5 : r.base); return; }
    const ahead = r.ahead ? r.lead > -3 : r.lead > 3;
    if (ahead !== r.ahead) {
      r.ahead = ahead;
      if (dist(p, q) < 17) r.a.say(this.h.deck.draw(ahead ? L.RIVAL_LINES.pass : L.RIVAL_LINES.passed));
      if (!ahead) accent(this.h.d, 'tick', 'checkpoint', { volume: 0.35, pitch: 1.2 });
    } else if (ahead && this.t > 14 && this.t < 14.5 && dist(p, q) < 17) r.a.say(this.h.deck.draw(L.RIVAL_LINES.taunt));
    this.run(r, rivalPace(r.base, r.lead));
  }

  arrive() {
    const r = this.rival;
    if (!r || r.ended || this.t < 8) return;
    r.ended = true;
    r.unmark();
    r.a.stop(); r.a.face(this.h.d.here());
    const S = this.h.d.ctx.services;
    r.a.play(S.characters?.clipInfo?.('catch_breath') ? 'catch_breath' : 'idle');
    if (dist(at(r.a), this.h.d.here()) < 18) r.a.say(this.h.deck.draw(L.RIVAL_LINES.won)); else if (this.foe === L.RIVAL) this.h.say(this.foe, this.h.deck.draw(L.RIVAL_LINES.won), true);
    const paid = this.h.pay(this.prize);
    accent(this.h.d, 'combo', 'cheer', { strength: 0.7, volume: 0.5 });
    this.h.cheer(`Beat ${this.foe === L.RIVAL ? this.foe : 'your classmate'}`, paid);
  }

  draw(fx: Markers, p: XZ) {
    for (const b of this.bursts.splice(0)) { const g = this.h.d.ground(b); fx.burst(g.x, g.y, g.z, GOLD); }
    const r = this.rival;
    if (r && !r.ended) { const q = at(r.a); if (dist(q, p) < 90) fx.cue(q[0], q[1], '#ff5c7a', 'street_race'); }
    const col = this.kind === 'wind' ? '#5fd6ff' : GOLD;
    this.bits.forEach((b, i) => {
      if (b.age > 0.3) return;
      fx.token(b.at[0], b.at[1], col, i * 2, b.age, 75);
    });
  }

  end() {
    const r = this.rival;
    if (r) { this.rival = undefined; r.unmark(); if (!r.ended) r.a.stop(); sendAway(r.a, r.ended ? 3 : 0.5, !r.ended); }
    this.bits = [];
  }
}
