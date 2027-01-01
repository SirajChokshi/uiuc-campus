import { personLook, roleAmong } from '../persona.ts';
import type * as THREE from 'three/webgpu';
import type { V3 } from '../../../core/physics.ts';
import { toward, type Arena, type Cast } from '../packs/quadlife/arena.ts';
import { div, DISPLAY, fade, PANEL, place, SHADE, tag, type Popups } from '../packs/quadlife/board.ts';
import type { Mood, Sheet, Wish } from '../packs/quadlife/recruit.ts';
import { BAD, clamp, GOLDTXT, GOOD } from '../packs/quadlife/score.ts';
import { rivalLook, rivalName } from '../packs/quadlife/people.ts';
import { asLead } from '../play-world/quad/venue.ts';
import { DUEL, Duel, duelDue, RIVALS, RUSH, type Verdict } from './duel.ts';

interface Visitor { c: Cast; mood: Mood; wish: Wish; woken: boolean; state: 'walk' | 'stop' | 'signed' | 'away'; wait: number; life: number; pop: number }
interface Fair extends Arena {
  sheet: Sheet; crowd: Visitor[]; left: number; target: Visitor | null;
  open(v: Visitor): boolean;
  wanted(v: Visitor): boolean;
}
export interface FairKit { pops: Popups; bell: HTMLElement; host: Cast | null; renew(v: Visitor): void; say(t: string, color: string): void }

const RIVAL = '#ff9d5c';
const HOME: [number, number] = [4.4, 1.4];
export const SPOTS: [number, number][] = [[-4.6, -0.3], [-4.6, -4.7], [-5.3, 0.1]];
const TAUNTS = ['Too slow!', 'Mine now', 'Better luck next time'];
const GRIPES = ['Hey!', 'That was mine!', 'Lucky…'];

const gap = (a: Cast, x: number, z: number) => Math.hypot(a.x - x, a.z - z);

export class Showdown {
  duel: Duel | null = null;
  prey: Visitor | null = null;
  due = 0;
  rival: Cast | null;
  who: (typeof RIVALS)[number];
  won = 0; lost = 0; beaten = 0; poached = 0; rushed = 0;
  members: Visitor[] = [];
  private f: Fair; private k: FairKit;
  private opened = 0; private rest = 0; private pitching = false; private deal = 0;
  private mark: { o: HTMLElement; i: HTMLElement }; private markFor = ''; private markA = 0;
  private tally: HTMLElement;
  private ring: THREE.Group; private feet: THREE.Group;

  constructor(f: Fair, k: FairKit, attempt: number) {
    this.f = f; this.k = k;
    const r = RIVALS[attempt % RIVALS.length];
    this.who = { ...r, name: rivalName(r) };
    this.rival = asLead('rival', () => f.person(HOME[0], HOME[1], personLook(rivalLook(f.s.ctx.services.characters, r, 4242 + (attempt % 2) * 97, '#ff7a2e'), { name: this.who.name, role: roleAmong(r.club, 'recruiter') }, f.s.ctx.services.characters), toward(-1, 0), this.who.name));
    if (this.rival) { this.rival.cheer = false; this.rival.rest = 'hands_on_hips'; this.rival.set(this.rival.rest); }
    this.mark = tag(f.ui.layer, `text-align:center;font:italic 800 1.3em/1 ${DISPLAY};text-transform:uppercase;color:${RIVAL};text-shadow:${SHADE}`, this.who.name);
    this.tally = div(k.bell.parentElement!, `order:-1;display:none;padding:.5em .8em;${PANEL};border-left:.25em solid ${RIVAL};text-align:center`);
    this.mark.o.style.zIndex = '12';
    this.ring = f.kit.ring(0.95, 0xff7a2e, f.field, 0.16, 0.22).g; this.ring.visible = false;
    this.feet = f.kit.ring(0.55, 0xff7a2e, f.field, 0.1, 0.15).g; this.feet.visible = false;
    f.synth.warm(['brass', 'tuba']);
  }

  get rushing() { return this.f.sheet.rush; }
  hushes(sec: number) { return sec === 35 || sec === 10; }

  private head(c: Cast, up = 2.3): V3 { return this.f.world(c.x, c.y + up, c.z); }
  private bonus(n: number) { const S = this.f.sheet; S.score += n; return this.f.award(S.score); }

  tick(dt: number) {
    const f = this.f;
    if (!f.sheet.rush && f.left <= RUSH.seconds) this.rush();
    if (f.sheet.rush) return this.fill(dt);
    if (!this.rival) return;
    if (!this.duel) {
      if (!duelDue(f.t, this.opened)) return;
      this.duel = new Duel(this.opened++);
      this.rest = 1.1; this.prey = null;
      f.ui.shout(`${this.who.name} wants your recruits`, `Beat ${this.who.club} to ${DUEL.first} sign-ups`, RIVAL, 2.2);
      f.sfx('whistle', 0.5); f.rumble(0.35, 200); f.accent(0.3);
      f.synth.hit('brass', 0.3, 0, 392); f.synth.hit('brass', 0.3, 0.14, 370);
      this.rival.gesture('point', 1);
      return;
    }
    const end = this.duel.tick(dt);
    if (end) return this.close(end);
    this.chase(this.duel, this.rival, dt);
  }

  private chase(D: Duel, r: Cast, dt: number) {
    const f = this.f, [mx, mz] = f.me;
    if (this.prey && !f.wanted(this.prey)) this.prey = null;
    if (!this.prey) {
      r.halt();
      if ((this.rest -= dt) > 0) return;
      const v = f.crowd.filter((q) => f.wanted(q) && q.mood === 'keen' && gap(q.c, mx, mz) > 3.5).sort((a, b) => gap(a.c, mx, mz) - gap(b.c, mx, mz))[0];
      if (!v) return;
      this.prey = v; this.pitching = false; v.pop = 1;
      this.due = D.deadline(gap(v.c, mx, mz), gap(r, v.c.x, v.c.z));
    }
    const v = this.prey, d = gap(r, v.c.x, v.c.z);
    this.due -= dt;
    v.life = Math.max(v.life, 3);
    if (v.state === 'stop') v.wait = Math.max(v.wait, 1);
    if (this.due <= 0) return this.poach(D, r, v);
    if (d > 1.25 && !(this.pitching && d < 2)) {
      this.pitching = false;
      r.go(v.c.x, v.c.z, D.pace(d - 1.2, this.due), dt, { through: true });
    } else {
      r.halt(); r.face(v.c.x, v.c.z, dt * 2);
      if (!this.pitching) { this.pitching = true; r.gesture('handoff', DUEL.pitch, true); }
      if (v.state === 'walk' && this.due <= DUEL.pitch + 0.3) { v.state = 'stop'; v.wait = 2; }
    }
  }

  private poach(D: Duel, r: Cast, v: Visitor) {
    const f = this.f;
    D.score('theirs'); this.poached++;
    f.sheet.skip();
    v.state = 'signed'; v.wait = 0.8; v.pop = 1; v.c.c.lookAt?.(null);
    v.c.halt(); v.c.gesture('nod', 0.8, false);
    if (f.target === v) f.target = null;
    r.halt(); r.gesture('cheer_pump', 0.8, true);
    this.k.pops.add(this.head(r), 'Poached!', RIVAL, TAUNTS[this.poached % TAUNTS.length]);
    if (!f.synth.hit('tuba', 0.35, 0, 98)) f.sfx('error', 0.4);
    f.rumble(0.3, 140);
    this.prey = null; this.rest = DUEL.rest;
  }

  signed(v: Visitor) {
    const f = this.f, D = this.duel;
    if (f.sheet.rush) this.rushed++;
    if (D && v === this.prey && this.rival) {
      D.score('mine'); this.beaten++;
      this.prey = null; this.rest = DUEL.rest;
      const note = this.bonus(DUEL.beat);
      this.k.say(`Beat ${this.who.name} to it! +${DUEL.beat}`, GOOD);
      this.rival.halt(); this.rival.gesture('shake_head', 0.7, true);
      this.k.pops.add(this.head(this.rival), GRIPES[this.beaten % GRIPES.length], RIVAL, '', false);
      f.accent(0.25);
      if (note) f.ui.shout(note, '', GOLDTXT, 1.2);
    }
    if (this.members.length < SPOTS.length && (v.mood === 'star' || f.sheet.signed % 3 === 1)) this.members.push(v);
    this.members.forEach((m, i) => { if (m !== v && m.c.v === 0 && (f.sheet.signed + i) % 2 === 0) m.c.gesture('clap', 1); });
  }

  private close(end: Verdict) {
    const f = this.f, D = this.duel!, r = this.rival!, tally = `${D.mine}–${D.theirs}`;
    this.duel = null; this.prey = null;
    if (end === 'won') {
      this.won++;
      const note = this.bonus(DUEL.prize);
      f.ui.shout(`You beat ${this.who.name}!`, `${tally} · +${DUEL.prize}${note ? ` · ${note}` : ''}`, GOLDTXT, 1.8);
      f.burst('confetti', f.here3(2.2), { count: 30, scale: 0.8 });
      f.sfx('cheer', 0.45); f.sfx('level_up', 0.3); f.rumble(0.5, 220); f.accent(0.4);
      this.k.host?.gesture('cheer_jump', 1.5);
      for (const m of this.members) m.c.gesture('cheer_jump', 1.4);
      r.halt(); r.gesture('shrug', 1.2, true);
    } else if (end === 'lost') {
      this.lost++;
      f.ui.shout(`${this.who.name} takes this one`, `${tally}${this.opened < DUEL.starts.length ? ' · Rematch soon' : ''}`, BAD, 1.6);
      f.synth.hit('tuba', 0.35, 0, 110); f.synth.hit('tuba', 0.35, 0.2, 87);
    } else f.ui.shout('Dead even', `${tally} with ${this.who.name}`, '#fff', 1.3);
  }

  private rush() {
    const f = this.f;
    this.duel = null; this.prey = null;
    f.sheet.rush = true;
    for (const v of f.crowd) {
      if (!f.open(v)) continue;
      if (v.mood === 'busy') { v.woken = true; v.mood = 'keen'; v.pop = 1; }
      else if (v.mood === 'nope') { v.state = 'away'; v.wait = 1; }
    }
    this.k.bell.style.visibility = 'hidden';
    const short = f.ladder.bronze - f.points;
    f.ui.shout('Closing rush!', short > 0 ? `Any sign counts. ${Math.ceil(short)} more for bronze` : 'Any sign counts. Grab everyone!', GOLDTXT, 2);
    f.sfx('whistle', 0.6); f.sfx('cheer', 0.4); f.rumble(0.45, 250); f.accent(0.4); f.music(1, 'drive');
    [523, 659, 784].forEach((hz, i) => f.synth.hit('brass', 0.28, i * 0.1, hz));
    this.k.host?.gesture('cheer_jump', 1.5);
  }

  private fill(dt: number) {
    const f = this.f;
    for (const v of f.crowd) if (v.state === 'walk' && (v.mood === 'nope' || v.mood === 'busy')) v.mood = 'keen';
    if ((this.deal -= dt) > 0) return;
    this.deal = RUSH.every;
    if (f.crowd.filter((v) => f.wanted(v)).length >= RUSH.crowd) return;
    const [x, z] = f.me;
    const v = f.crowd.filter((q) => q.state === 'away' && !this.members.includes(q)).sort((a, b) => Math.abs(gap(a.c, x, z) - 5) - Math.abs(gap(b.c, x, z) - 5))[0];
    if (!v) return;
    this.k.renew(v);
    if (v.mood !== 'star') v.mood = 'keen';
    v.pop = 1;
  }

  steer(v: Visitor, dt: number) {
    if (v.state !== 'away') return false;
    const i = this.members.indexOf(v);
    if (i < 0) return false;
    v.wait = 9;
    const [x, z] = SPOTS[i], c = v.c;
    if (gap(c, x, z) > 0.15) c.go(x, z, 2.2, dt);
    else { c.halt(); c.face(this.f.me[0], this.f.me[1], dt); }
    return true;
  }

  banner() { return `<span style="color:${GOLDTXT};font:italic 800 1.5em/1.6 ${DISPLAY};text-transform:uppercase">Closing rush</span><span>Any sign counts</span>`; }

  view(dt: number) {
    const f = this.f, r = this.rival, live = f.phase === 'play';
    if (r && (!this.duel || !live)) {
      if (gap(r, HOME[0], HOME[1]) > 0.2) r.go(HOME[0], HOME[1], 3, dt);
      else { r.halt(); r.face(f.me[0], f.me[1], dt); }
    }
    const D = live ? this.duel : null, v = D ? this.prey : null;
    this.ring.visible = !!v;
    if (v) {
      this.ring.position.set(v.c.x, v.c.y + 0.08, v.c.z);
      this.ring.scale.setScalar(0.75 + 0.9 * clamp(this.due / 3, 0, 1));
    }
    this.feet.visible = !!D && !!r;
    if (r && D) this.feet.position.set(r.x, r.y + 0.06, r.z);
    this.markA = clamp(this.markA + (D ? dt * 5 : -dt * 5), 0, 1);
    fade(this.mark.o, this.markA);
    const sig = D ? `${D.mine}:${D.theirs}` : '';
    if (sig !== this.markFor) {
      this.markFor = sig;
      this.tally.style.display = D ? '' : 'none';
      if (D) this.tally.innerHTML = `<div style="font:700 1.1em ${DISPLAY};text-transform:uppercase;letter-spacing:.03em;color:#dfe4eb">Duel · first to ${DUEL.first}</div><div style="display:flex;justify-content:space-between;align-items:center;font:italic 800 1.7em/1.3 ${DISPLAY};text-transform:uppercase"><span style="color:${GOOD}">You ${D.mine}</span><span style="color:${RIVAL}">${D.theirs} ${this.who.name}</span></div>`;
    }
  }

  overlay() {
    const r = this.rival;
    if (!r || this.markA <= 0) return;
    const p = this.f.screen(this.head(r, 2.0));
    place(this.mark.o, { x: clamp(p.x, 0.1, 0.9), y: clamp(p.y, 0.3, 0.9), on: true });
  }

  finish() {
    this.duel = null; this.prey = null;
    const f = this.f, who = f.s.plan.finale?.[0];
    if (this.rival && f.points >= f.ladder.bronze) { this.rival.rest = this.won > this.lost ? 'hands_on_hips' : 'cheer'; this.rival.set(this.rival.rest); }
    if (who && this.won === DUEL.starts.length) f.s.plan.finale = [who, `You beat ${this.who.club} twice! They’ll be talking about this all year.`];
    else if (who && this.won) f.s.plan.finale = [who, `Did you see ${this.who.name}’s face? Best fair we’ve ever had.`];
  }
}
