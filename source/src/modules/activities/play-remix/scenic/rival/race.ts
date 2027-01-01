import { dist } from '../../../graph.ts';
import type { Row } from '../../../packs/roadtrips/ui.ts';
import { clockText, type Hint, type Reaction, type Stop, type Tag, type Tour } from '../api.ts';
import { BAD, CALM, Contest, free, go, open, roads } from './contest.ts';
import { MARV, ofMarv } from './guides.ts';
import { Van } from './van.ts';

export function wanted(t: Tour, s: Stop) {
  return t.wants ? t.wants(s) : s.fan === 0;
}

export class Race extends Contest {
  readonly variant = 'race';
  readonly what = 'Outdo Megaphone Marv';
  readonly stop: Stop;
  readonly other: Stop | null;
  time: number;
  grace = 0;
  private from: number;
  private conceded = false;

  constructor(t: Tour, stop: Stop, other: Stop | null) {
    super(t, MARV, Van.start(t, stop.stop.at));
    this.stop = stop; this.other = other;
    this.from = other ? t.way(other.stop.at) : 0;
    const d = roads(t)(stop);
    this.time = t.allow(d, t.crowded ? 14 : 10);
    this.van.go(stop.stop.at, this.time);
    t.announce('Rival tour!', other ? `Race Marv to ${stop.name}, or skip to ${other.name}` : `Beat Marv to ${stop.name}`, MARV.color);
    this.shout(MARV.hello, stop.name, !t.crowded);
    this.guest(this.voice.rival, stop.name);
    if (!t.crowded) t.aim(stop);
  }

  protected step(dt: number) {
    const t = this.t;
    if (this.conceded) {
      this.grace -= dt;
      if (!open(this.other!) || this.due(this.grace, this.other, dt, 0)) this.lose();
      return;
    }
    if (!open(this.stop)) { this.settle(0.5); return; }
    const was = this.time;
    this.time -= dt;
    if (this.time < 10 && this.time > 0 && Math.ceil(was) !== Math.ceil(this.time)) t.trip.sound('timer_tick', 0.5);
    if (!this.due(this.time, this.stop, dt)) return;
    this.take(this.stop);
    const o = this.other, rest = o && open(o) ? t.way(o.stop.at) : Infinity;
    if (o && rest < this.from * 0.7 && this.from - rest > 60) {
      this.conceded = true; this.grace = t.allow(rest, 8);
      t.announce('Marv got there', `Finish your detour to ${o.name}`, CALM);
      this.shout(MARV.gloat, this.stop.name);
      t.aim(o);
      return;
    }
    this.lose();
  }

  private lose() {
    this.settle(0, 6);
    this.t.cheer(-0.06);
    this.t.announce('Beaten to it', this.stop.shut ? `Marv’s crowd has ${this.stop.name}` : `Marv beat you to ${this.stop.name}`, BAD);
    this.shout(MARV.gloat, this.stop.name, true);
    this.guest(this.voice.beaten);
  }

  visited(s: Stop): Reaction | void {
    if (s === this.stop) return this.win(s, `Beat Marv by ${clockText(Math.max(1, this.time))}!`);
    const wise = s === this.other || wanted(this.t, s);
    this.settle(wise ? (this.calm ? 0.9 : 0.8) : 0.5, 4);
    this.t.reward(1);
    this.t.cheer(this.calm ? 0.06 : -0.02, 0);
    return { note: wise ? 'Let Marv have it · a calm, clear shot' : ofMarv('You let Marv have {his} sight'), color: CALM, who: this.who,
      line: this.calm ? ofMarv('Let {him} shout. We got the peaceful shot.') : 'We dodged that race? …Okay, nice photo though.' };
  }

  tag(s: Stop): Tag | undefined {
    if (s === this.stop && !this.conceded) return { right: `Marv ${clockText(this.time)}`, color: MARV.color, icon: 'street_race', pull: 1200, offer: true, label: `${s.name} · race Marv` };
    if (s === this.other) return { right: this.conceded ? clockText(this.grace) : 'Skip race', color: CALM, icon: 'photo', offer: true, pull: this.conceded ? 1200 : 100, label: `${s.name} · skip the race` };
    return undefined;
  }
  rows(): Row[] { return [{ text: MARV.firm, right: this.conceded ? 'Conceded' : this.t.trip.ui.far(Math.round(dist(this.van.at, this.stop.stop.at) / 10) * 10) }]; }
  note() {
    if (this.conceded) return `Reach ${this.other!.name} in ${clockText(this.grace)}`;
    return this.other && open(this.other) ? `Race Marv to ${this.stop.name} or concede for ${this.other.name}` : `Outrun Marv to ${this.stop.name}`;
  }
  protected unfinished() { return 0.5; }
  hint(): Hint { return go(this.conceded ? this.other! : this.stop); }
}

export function openRace(t: Tour): Race | null {
  const k = t.big ? 1 : 0.6;
  const s = t.pick(350 * k, 800 * k, { prefer: (q) => (wanted(t, q) ? -150 : 0) });
  if (!s) return null;
  let pool = free(t).filter((q) => q !== s);
  if (!pool.length) { const m = t.more(150 * k, 700 * k); if (m) pool = [m]; }
  const d = t.way(s.stop.at);
  const cost = (q: Stop) => t.way(q.stop.at) - (wanted(t, q) ? 250 : 0) - Math.min(400, dist(q.stop.at, s.stop.at)) * 0.5 + (t.way(q.stop.at) > d ? 300 : 0);
  const o = pool.sort((a, b) => cost(a) - cost(b))[0] ?? null;
  return new Race(t, s, o);
}
