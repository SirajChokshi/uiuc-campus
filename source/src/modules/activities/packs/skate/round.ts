import { skateHost } from '../../play-real/sweep/others.ts';
import type { Actor } from '../../../pedestrians/api.ts';
import type { SkateService, TrickKind } from '../../../skate/api.ts';
import type { Markers } from '../../fx.ts';
import { dist } from '../../graph.ts';
import { MEDAL_COLOR } from '../../missions/career.ts';
import type { Session } from '../../packs.ts';
import type { Step } from '../../plan.ts';
import { rngFrom } from '../../sites.ts';
import { farewell, headline, Patter, type Voice } from './banter.ts';
import { Board } from './board.ts';
import { hostLook, hostOf } from './hosts.ts';
import { launchFrom, take } from '../../play-world/skate/course.ts';
import type { Park } from './park.ts';
import { fmt, JAM, Jam, JUDGES, LESSON, Lesson, medalOf, MEDALS, rankOf, title, type Call, type Hint, type Trick } from './rules.ts';
import type { Venue } from './venues.ts';
import { basicHints, mountHints } from '../../keys-skate/hints.ts';

export const recordKey = (id: string) => `skate.best.${id}`;
export const rulesOf = (kind: Game['kind']) => (kind === 'jam' ? JAM : LESSON);
export interface Game { kind: 'school' | 'jam'; who: string; venue: Venue; voice: Voice; text: string }

const MOUNT: Hint[] = mountHints([[['B'], ['RB'], 'Get back on']]);
const BASICS: Hint[] = basicHints([[['Space', 'E'], ['A', 'X'], 'Ollie, then flip'], [['E'], ['X'], 'Hold to manual'], [['E'], ['X'], 'Grind beside a ledge'], [['Shift'], ['B'], 'Grab in the air'], [['A', 'D'], ['LS'], 'Spin in the air']]);
const STRAY = 8, PATIENCE = 16, QUIET = 3.5;
let tries = 0;

export class Round {
  phase: 'arrive' | 'count' | 'play' | 'over' = 'arrive';
  park: Park | null = null;
  lesson: Lesson | null = null;
  readonly jam = new Jam();
  readonly game: Game;
  private s: Session; private K: SkateService; private step: Step;
  private ui: Board; private host: Actor | null = null;
  private t = 0; private away = 0; private off = 0; private stuck = 0; private hold = 0; private look = 0; private glow = 0;
  private afoot = false; private teach = false; private talk: Patter; private wins: number; private speaks = 0; private greeted = 0; private herald = -9;
  private rng: () => number; private won = false; private faded = false;

  constructor(s: Session, g: Game, step: Step) {
    this.s = s; this.game = g; this.step = step; this.K = s.ctx.services.skate;
    this.wins = s.completions(s.activity.id);
    this.rng = rngFrom(`skate:${s.activity.id}:${this.wins}:${tries++}:${Math.floor(s.ctx.time * 10)}`);
    this.talk = new Patter(g.voice, this.rng);
    this.ui = new Board(s.ctx.ui, s.color, this.rules.ladder, s.eco.num(recordKey(s.activity.id)), g.kind === 'jam' ? 'pts' : 'landed');
    s.cleanup(() => this.end());
    void this.arrive().catch((e) => { console.warn('[skate] arrive', e); s.fail('The session couldn’t start'); });
  }

  private later: (() => void) | null = null; private coming = false; private walked = 0;
  private get rules() { return rulesOf(this.game.kind); }
  private get playing() { return this.phase === 'play'; }
  get score() { return this.lesson ? this.lesson.done : this.jam.score; }

  private async arrive() {
    const { s, K } = this, { ctx } = s, S = ctx.services, v = this.game.venue, yaw = v.yaw;
    if (s.car) S.vehicles?.exit();
    K.dismount?.({ stop: true });
    const { course, host, walking } = take(s, { id: s.activity.id, kind: this.game.kind, venue: v, who: this.game.who });
    this.park = course.park;
    this.host = host; this.coming = walking;
    const from = launchFrom(ctx, v, s.here);
    if (from) await s.teleport(from.at, from.yaw);
    else {
      this.faded = true;
      await s.hud.fade(1, 0.3);
      if (!s.live) return;
      await s.teleport(course.start, yaw);
    }
    if (!s.live) return;
    if (!walking) this.host?.play('wave'); skateHost(s, this.host, this.game.who, hostLook(s.activity.id, hostOf(this.game.kind, this.game.who), s.ctx.services.characters));
    if (this.game.kind === 'school') this.lesson = new Lesson(this.park.pieces.length > 0, this.rng, this.wins > 0);
    if (this.lesson) this.ui.encore = LESSON.limit - LESSON.ladder[2];
    K.session = this.lesson ? { dodge: true } : JUDGES;
    this.listen();
    let on = !!K.mount?.();
    for (let i = 0; !on && i < 90; i++) {
      await new Promise<void>((r) => { this.later = r; });
      if (!s.live) return;
      on = !!K.mount?.();
    }
    if (!on) { s.fail('No room to skate here'); return; }
    K.held = true;
    this.teach = !this.lesson && (this.wins === 0 || s.retried);
    this.describe();
    this.phase = 'count'; this.t = 3;
    if (this.faded) { this.faded = false; await s.hud.fade(0, 0.35); }
  }

  private listen() {
    const { s } = this;
    s.on('skate:trick', (e) => {
      if (!this.playing || !this.lesson) return;
      const t = { name: e.name, kind: e.kind ?? 'flip', spin: e.spin };
      const was = rankOf(this.score, this.rules.ladder), c = this.lesson.call;
      if (this.lesson.trick(t)) this.nailed(was, c, e.name, t.kind);
    });
    s.on('skate:combo', (e) => {
      if (this.lesson) { this.lesson.end(); return; }
      if (!this.playing) return;
      const was = rankOf(this.score, this.rules.ladder), record = e.points > this.jam.best, got = this.jam.bank(e);
      if (!this.climbed(was) && got >= 1200) {
        this.ui.shout(`+${fmt(got)}`, record ? `Best combo yet · ${e.count} tricks` : `${e.count} trick combo`, '#f7bb45', 1.3);
        this.cheerUp();
      }
    });
    s.on('skate:bail', () => {
      this.lesson?.end();
      if (!this.playing) return;
      if (this.talk.free(s.elapsed)) this.say(this.talk.ouch.draw());
    });
  }

  private nailed(was: number, c: Call, name: string, kind: TrickKind) {
    const { s } = this, L = this.lesson!;
    this.stuck = 0;
    if (this.score >= LESSON.limit) { this.finish(); return; }
    if (!this.climbed(was)) {
      const encore = was === 3;
      this.sound('checkpoint', 0.7);
      s.ctx.input.rumble(0.25, 110);
      const p = s.ctx.services.player.position;
      s.ctx.services.fx?.burst('sparks', { x: p.x, y: p.y + 0.3, z: p.z }, { count: 10, scale: 0.5, color: s.color });
      const head = headline(c.id, c.id === 'spin' ? 'spin' : kind, this.rng);
      if (!encore) this.ui.shout(head, name, s.color, 0.9);
      else if (s.elapsed - this.herald > 1.6) this.ui.shout(head, `${name} · ${LESSON.limit - this.score} to go`, MEDAL_COLOR.gold, 1);
      if (this.talk.free(s.elapsed)) { this.host?.play('clap', 1.6); this.say(this.talk.after(L.call)); }
    }
  }

  greet() {
    const { hello, again } = this.game.voice;
    const line = this.wins > 0 ? again[(this.wins - 1) % again.length] : hello;
    this.s.say(this.game.who, line);
    this.greeted = this.s.ctx.time + 3.5 + line.length / 18;
  }

  private climbed(was: number) {
    const { s } = this, r = rankOf(this.score, this.rules.ladder);
    if (r <= was) return false;
    const m = MEDALS[r - 1];
    this.ui.shout(`${title(m)}!`, r < 3 ? `Next: ${title(MEDALS[r])} at ${fmt(this.rules.ladder[r])}` : this.lesson ? `Encore! ${LESSON.limit - this.score} bonus calls left` : 'Top of the board', MEDAL_COLOR[m], r === 3 && this.lesson ? 2.8 : 1.8);
    this.sound('unlock_reward', 0.45 + r * 0.1);
    if (r > 1) this.sound(r > 2 ? 'cheer' : 'applause', 0.4 + r * 0.1);
    s.ctx.input.rumble(0.25 + r * 0.1, 160 + r * 50);
    s.ctx.services.player.cameraAccent?.({ fov: 2 + r, seconds: 0.9 });
    this.host?.play('cheer', 2);
    if (r === 3 && this.lesson) { this.herald = s.elapsed; this.step.text = 'Keep the encore going'; }
    const words = this.game.voice.medals[m];
    if (words && (this.lesson || s.elapsed > this.speaks + QUIET)) this.say(this.talk.pick(words));
    return true;
  }

  private cheerUp() {
    if (!this.talk.free(this.s.elapsed)) return;
    this.host?.play('clap', 1.6);
    this.say(this.talk.cheers.draw());
  }
  private say(line: string) {
    const { s } = this, secs = Math.min(4.2, 1.6 + line.length / 22);
    s.hush();
    s.hud.subtitle(this.game.who, line, secs);
    this.speaks = s.elapsed + secs;
    this.talk.hold(this.speaks + (this.lesson ? QUIET : QUIET * 3));
  }
  private sound(n: string, volume = 1) { this.s.ctx.services.audio?.play(n, { volume }); }

  private card() {
    const pad = this.s.ctx.input.usingPad, c = this.lesson?.call;
    if (!this.playing) this.ui.asking(null);
    else if (this.afoot) this.ui.asking(this.game.who, 'Grab your board', MOUNT, pad);
    else if (c) this.ui.asking(c.chain && this.lesson!.linked ? `${this.lesson!.linked} of ${c.chain} chained` : this.score >= LESSON.ladder[2] ? `Encore · ${LESSON.limit - this.score} to go` : `${this.game.who} calls`, c.text, c.hints, pad);
    else if (this.teach && (this.s.time ?? 0) > JAM.seconds - 10) this.ui.asking('Link tricks for bigger scores', '', BASICS, pad);
    else this.ui.asking(null);
  }

  tick(dt: number) {
    const { s, K } = this;
    this.ui.on = this.phase === 'play' || this.phase === 'over';
    this.ui.set(this.score, this.lesson || !this.playing ? 0 : K.combo?.points ?? 0);
    const c = this.playing ? this.lesson?.call : undefined;
    this.card();
    this.ui.tick(dt);
    if (this.host && (this.look -= dt) <= 0) { this.look = 0.5; if (this.coming && (this.walked += 0.5) > 2 && !(this.host.speed! > 0.2)) this.coming = false; if (!this.coming) this.host.face(s.here); }
    const target = this.playing && (c?.id === 'grind' || c?.id === 'into') && K.phase !== 'grind' && K.phase !== 'manual' ? 1 : 0;
    this.glow += (target - this.glow) * (1 - Math.exp(-6 * dt));
    switch (this.phase) {
      case 'arrive':
        if (this.later) { const r = this.later; this.later = null; r(); }
        if ((this.t += dt) > 20) s.fail('The session couldn’t start');
        return false;
      case 'count': {
        const before = this.t;
        this.t -= dt;
        if (this.t <= 0) {
          this.phase = 'play'; K.held = false;
          this.talk.hold(s.elapsed + Math.max(0, this.greeted - s.ctx.time));
          s.time = this.rules.seconds;
          this.ui.shout('Go!', this.lesson ? '' : this.game.text, s.color, 1);
          this.sound('countdown_go');
          s.ctx.input.rumble(0.4, 160);
          s.ctx.services.audio?.setIntensity?.(0.6, 'drive');
        } else if (before === 3 || Math.ceil(before) !== Math.ceil(this.t)) {
          this.ui.shout(String(Math.ceil(this.t)), this.game.text, '#fff', 0.95);
          this.sound('countdown');
          s.ctx.input.rumble(0.18, 60);
        }
        this.describe();
        return false;
      }
      case 'play': this.play(dt); return false;
      case 'over':
        if ((this.t -= dt) > 0) return false;
        if (!this.won) s.fail(`${this.summary()}. Bronze needs ${fmt(this.rules.ladder[0])}`);
        return this.won;
      default: { const never: never = this.phase; return never; }
    }
  }

  private describe() {
    this.step.progress = this.away > 0 ? `Get back! ${Math.ceil(STRAY - this.away)}` : this.afoot ? 'Off the board' : '';
  }

  private play(dt: number) {
    const { s, K, lesson } = this, v = this.game.venue, left = s.time ?? 0;
    const strayed = dist(s.here, v.at) > v.len / 2 + 28 || s.indoors || !!s.car;
    if (strayed && (this.away === 0 || Math.ceil(this.away) !== Math.ceil(this.away + dt))) {
      if (this.away === 0) this.ui.shout('Head back', 'You left the session', '#ef5a62', 1.6);
      s.ctx.input.rumble(0.2, 70);
      if (this.away > STRAY - 5) this.sound('timer_tick', 0.6);
    }
    this.away = strayed ? this.away + dt : 0;
    if (this.away > STRAY) { s.fail('You left the session'); return; }
    this.off = K.riding ? 0 : this.off + dt;
    if (this.off > 1) this.afoot = true; else if (K.riding) this.afoot = false;
    if (lesson) {
      const held = K.phase === 'grind' || K.phase === 'manual' ? K.phase : null;
      this.hold = held ? this.hold + dt : 0;
      if (held && this.hold > 0.45) {
        const was = rankOf(this.score, this.rules.ladder), t: Trick = { name: title(held), kind: held }, c = lesson.call;
        if (lesson.holding(t)) this.nailed(was, c, t.name, held);
        if (!this.playing) return;
      }
      if (K.riding && (this.stuck += dt) > PATIENCE && !held && K.phase !== 'air') {
        this.stuck = 0;
        lesson.swap();
        this.ui.shout('Try this one', 'No worries', '#dfe4ea', 1.2);
        this.sound('click', 0.6);
        this.say(this.talk.swap.draw());
      }
    }
    this.describe();
    if (left <= Math.max(0.2, dt * 2.5)) { K.bank?.(); if (this.playing) this.finish(); }
  }

  private summary() { return this.lesson ? `${this.score} ${this.score === 1 ? 'call' : 'calls'} landed` : `${fmt(this.score)} points`; }

  private finish() {
    const { s } = this, r = rankOf(this.score, this.rules.ladder), m = medalOf(this.score, this.rules.ladder);
    const key = recordKey(s.activity.id), best = s.eco.num(key), fresh = best > 0 && this.score > best;
    if (m && this.score > best) s.eco.set(key, this.score);
    const left = s.time ?? 0, cleared = !!this.lesson && this.score >= LESSON.limit;
    this.phase = 'over'; this.t = 1.8; s.time = undefined;
    this.won = !!m;
    const line = `${this.summary()}${fresh ? ' · New best' : ''}${cleared ? ' · Full encore' : ''}`;
    this.step.progress = line;
    this.step.text = 'Session over';
    this.ui.shout(cleared ? 'All cleared!' : 'Time!', m ? line : `${line} · Bronze needs ${fmt(this.rules.ladder[0])}`, m ? MEDAL_COLOR[m] : '#ef5a62', 1.8);
    s.ctx.input.rumble(m ? 0.45 : 0.25, 200);
    if (m) {
      s.award = m; s.note = line; s.bonus += Math.round(s.plan.reward * [0, 0, 0.3, 0.6][r]);
      s.plan.finale = [this.game.who, farewell(this.game.voice, { medal: m, before: medalOf(best, this.rules.ladder), cleared, left, seconds: this.rules.seconds }, this.rng)];
      this.host?.play('cheer', 3);
      this.sound('cheer', 0.7);
    } else { this.sound('error', 0.5); this.say(this.talk.pick(this.game.voice.lost)); }
  }

  draw(fx: Markers) {
    if (!this.playing) return;
    if (this.away > 0) fx.beacon(this.game.venue.at[0], this.game.venue.at[1], 4, this.s.color, this.s.icon);
    else if (this.glow > 0.03) for (const p of this.park?.pieces ?? []) {
      const d = dist(p.at, this.s.here);
      fx.icon(this.s.icon, p.at[0], p.top + 1.2 + Math.sin(this.s.elapsed * 2.4) * 0.08, p.at[1], Math.min(0.45, Math.max(0.16, d * 0.022)) * this.glow);
    }
  }
  get marked() { return this.playing && this.away > 0; }

  private end() {
    const { ctx, hud } = this.s;
    if (this.faded) void hud.fade(0, 0.3);
    if (this.phase !== 'over' && this.speaks > this.s.elapsed) hud.subtitle('', '');
    ctx.services.audio?.setIntensity?.(null);
    this.K.held = false;
    this.K.session = null;
    this.ui.remove();
  }
}
