import type { XZ } from '../../../../../core/data.ts';
import type { Anim } from '../../../../characters/api.ts';
import { footpaths } from '../../../footpath.ts';
import type { Markers } from '../../../fx.ts';
import { dist } from '../../../graph.ts';
import type { Person } from '../../../packs/encounters/stage.ts';
import { cue } from '../../../packs/veo/feedback.ts';
import { LIMIT, Voice } from '../../../play-patience/patience.ts';
import { goodwill, REACT } from '../temper.ts';
import { AMBER, type BikeCtx, type BikeRun, type CastOpts, LEAD, type Meter, type PilotHint } from '../api.ts';
import { castLook } from '../../persona.ts';
import { leadLook } from '../robin.ts';

export const GOOD = '#5dffa0', BAD = '#ff6b5e';
export const REACH = 3.4;
const GIVE_UP = 45;

export const pick = <T>(l: readonly T[], rng: () => number): T => l[Math.floor(rng() * l.length) % l.length];
export const credit = (slips: number) => Math.max(0.25, 1 - 0.3 * slips);
export const brisk = (t: number, par: number, slow: number) => 1 - 0.7 * Math.max(0, Math.min(1, (t - par) / (slow - par)));

export interface Steps {
  offer: string;
  hello?: string;
  needsHost?: boolean;
  seek(): { at: XZ; text: string; own?: boolean };
  tick?(dt: number): void;
  meter(): Meter;
  draw?(fx: Markers): void;
  pilot(): PilotHint;
  score(): number;
  praise: string; tease: string;
}

export class Task {
  readonly b: BikeCtx;
  readonly home: XZ;
  host: Person | null = null;
  met = false; done = false;
  t = 0;
  slips = 0;
  private rest = 0;
  private pops: [XZ, string][] = [];
  private taken: XZ[] = [];
  private final = 1;
  private gaveUp = false;
  private riled = 0;
  private floored = 0;
  private voice: Voice;

  constructor(b: BikeCtx) { this.b = b; this.home = [b.at[0], b.at[1]]; this.voice = new Voice(b.rng); }

  get me(): XZ { return this.b.s.here; }
  get live() { return this.b.phase === 'offer' && !this.done; }
  near(p: XZ, r = REACH) { return dist(this.me, p) <= r; }

  spot(min: number, max: number, turn = this.b.rng() * Math.PI * 2, apart = 4, from: XZ = this.home): XZ {
    const { b } = this, S = b.s.sites, F = footpaths(b.s.ctx, S), y = b.bike.position.y;
    const solid = F.live && dist(this.me, this.home) < 100;
    let best: XZ | null = null;
    for (let i = 0; i < 40; i++) {
      const a = turn + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.4, r = min + (max - min) * ((i * 0.618 + 0.5) % 1);
      const q: XZ = [from[0] + Math.cos(a) * r, from[1] + Math.sin(a) * r];
      if (S.blocked(q, 0.8) || S.onRoadway(q) || !S.clearLine(this.home, q) || S.fenced(this.home, q)) continue;
      if (/water|construction/.test(b.ground.areaAt(q)) || b.ground.props(q, 1.6, /./).length) continue;
      if (this.taken.some((o) => dist(o, q) < apart)) continue;
      if (solid) {
        const qy = F.ground(q[0], q[1], y);
        if (Math.abs(qy - y) > 0.8 || F.touches(q[0], q[1], qy, 0.6)) continue;
        const d = dist(this.home, q), k = Math.min(0.5, 1.4 / (d || 1)), s: XZ = [this.home[0] + (q[0] - this.home[0]) * k, this.home[1] + (q[1] - this.home[1]) * k];
        if (F.sweep(s, q, y, qy, 0.4) !== Infinity) { best ??= q; continue; }
      }
      this.taken.push(q);
      return q;
    }
    const q = best ?? b.around(from, min, max);
    this.taken.push(q);
    return q;
  }

  cast(name: string, at: XZ, o: CastOpts = {}) { const { gender, role } = name === LEAD ? leadLook(o.look ?? {}) : castLook(o.look ?? {}, { role: o.look?.role || 'bystander', name, gender: o.look?.gender, seed: name });
    return (this.host = this.b.person(name, at, { role: 'extra', own: true, ...o, look: { ...o.look, gender, role } })); }
  get upset() { return !!this.host && this.b.busy(this.host); }
  emote(a: Anim) { if (this.host && !this.upset) this.host.gesture(a); }
  pose(a: Anim) { if (this.host && !this.upset) this.host.play(a); }
  quip(text: string, cross = false) { if (this.host && !this.upset) this.host.say(text, cross ? 'annoyed' : 'greet'); }

  act(label: string | (() => string), at: () => XZ | null, run: () => void, r = REACH, pause = 0.7) {
    this.b.prompt(label, () => { const p = this.live && this.rest <= 0 && !this.b.s.car && !(this.steps?.needsHost && this.upset) ? at() : null; return !!p && this.near(p, r); }, () => {
      if (!this.live || this.rest > 0) return;
      this.rest = pause; run();
    });
  }
  wait(s: number) { this.rest = Math.max(this.rest, s); }
  get ready() { return this.rest <= 0; }

  pop(p: XZ, c = GOOD) { this.pops.push([[p[0], p[1]], c]); }
  hit(p: XZ = this.home, sound = 'collect') { this.pop(p); this.b.sound(sound, 0.6); if (this.host) this.b.soothe(this.host, 8); }
  slip(text?: string) { this.slips++; cue(this.b.s.ctx, 'warn'); if (text) this.b.s.hud.toast(text, 2); }
  toast(text: string) { this.b.s.hud.toast(text, 2.2); }

  private steps!: Steps;
  release(text: string) {
    if (this.done) return;
    this.final = Math.min(this.gaveUp ? 0.3 : 1, this.steps.score(), goodwill(this.riled));
    this.done = true;
    this.toast(text);
    cue(this.b.s.ctx, 'home');
    this.pop(this.b.at, AMBER);
    this.b.free();
  }

  run(steps: Steps): BikeRun {
    this.steps = steps;
    const b = this.b;
    b.prompt('Ask Robin for a remote unlock', () => this.live && this.t > GIVE_UP && !b.s.car && this.near(this.home), () => { this.gaveUp = true; this.release('Robin unlocked it remotely'); });
    return {
      offer: steps.offer,
      seek: () => (this.done ? null : steps.seek()),
      tick: (dt) => {
        if (!this.live) return;
        this.rest -= dt;
        const to = steps.seek().at;
        if (!this.met && (this.near(to, 11) || this.near(this.home, 11))) {
          this.met = true;
          if (!this.upset) { if (steps.hello) this.quip(steps.hello); this.emote('wave'); }
        }
        if (this.host && steps.needsHost) {
          const k = this.b.strain(this.host);
          if (k > this.riled) this.riled = k;
          if (k >= LIMIT) { this.host.say(this.voice.say(REACT.done), 'annoyed'); this.gaveUp = true; this.release(`${this.host.name} walked off. The Veo is yours`); return; }
        }
        if (!this.met) return;
        this.t += dt;
        if (steps.needsHost && this.upset) { if ((this.floored += dt) > 10) { this.gaveUp = true; this.release(`${this.host!.name} is in no state to help`); } return; }
        this.floored = 0;
        steps.tick?.(dt);
      },
      meter: () => (this.done ? (b.phase === 'offer' ? { name: 'Recovery', value: this.final, aside: 'Free', line: 'Hop on the Veo' } : null) : steps.meter()),
      draw: (fx) => {
        for (const [p, c] of this.pops.splice(0)) { const g = b.s.ground(p); fx.burst(g.x, g.y, g.z, c); }
        if (this.live && this.near(this.home, 70)) steps.draw?.(fx);
      },
      score: () => (this.done ? this.final : Math.min(steps.score(), goodwill(this.riled))),
      finish: (k) => (k >= 0.8 ? steps.praise : steps.tease),
      pilot: () => (this.done ? null : steps.pilot()),
    };
  }
}
