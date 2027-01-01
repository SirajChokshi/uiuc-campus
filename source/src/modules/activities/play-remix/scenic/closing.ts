import { dist } from '../../graph.ts';
import { clockText, type Reaction, type Stop, type Surprise, type SurpriseDef, type Tag, type Tour } from './api.ts';
import { closingAt, VOICES } from './cast.ts';

const COLOR = '#ff9f43';

class Closing implements Surprise {
  readonly kind = 'closing' as const;
  readonly variant: string;
  over = false;
  readonly busy = true;
  readonly stop: Stop;
  time: number;
  private t: Tour;
  private what: string;
  private by: Stop | null;
  private rider: number;
  private squeezed = false;

  constructor(t: Tour, variant: string, stop: Stop, by: Stop | null) {
    this.t = t; this.variant = variant; this.stop = stop; this.by = by;
    this.what = closingAt(stop.site.name, stop.flavor, t.dice());
    this.rider = stop.fan >= 0 && t.riders[stop.fan] ? stop.fan : 0;
    const direct = t.allow(t.way(stop.stop.at), 10);
    this.time = by ? Math.max(direct + 8, t.allow(t.way(by.stop.at) + t.way(stop.stop.at, by.stop.at), 12)) : direct;
    t.announce(this.what, `${stop.name} · ${clockText(this.time)} left`, COLOR);
    t.say(t.fill(this.voice.hurry, stop.name), this.name, true);
    t.aim(stop);
  }
  private get name() { return this.t.riders[this.rider].guest.name; }
  private get voice() { return VOICES[this.name]; }

  tick(dt: number) {
    const was = this.time;
    this.time -= dt;
    if (this.time < 10 && this.time > 0 && Math.ceil(was) !== Math.ceil(this.time)) this.t.trip.sound('timer_tick', 0.6);
    if (this.time > 0 || this.t.at === this.stop) return;
    this.over = true;
    const gone = this.t.shut(this.stop);
    this.t.score(this.what, 0);
    this.t.cheer(-0.06, this.rider);
    this.t.announce('Too late', gone ? `${this.stop.name} has closed` : `You missed it at ${this.stop.name}`, '#ff6b6b');
    this.t.say(this.voice.missed, this.name);
  }

  tag(s: Stop): Tag | undefined {
    if (s === this.stop) return { right: clockText(this.time), color: COLOR, icon: 'dash', pull: 1200, offer: true, label: `${s.name} · ${this.what.toLowerCase()}` };
    if (s === this.by && !this.squeezed) return { right: 'On the way +$', color: '#ffd166', pull: 0, offer: true, label: `${s.name} · on the way` };
    return undefined;
  }
  note() { return this.by && !this.squeezed ? `Beat closing at ${this.stop.name} · squeeze in ${this.by.name}?` : `Reach ${this.stop.name} in ${clockText(this.time)}`; }

  visited(s: Stop): Reaction | void {
    if (s !== this.stop) { this.squeezed = true; return; }
    this.over = true;
    this.t.score(this.what, 1);
    if (this.squeezed) this.t.score('Squeezed in a stop', 1, 0.5);
    this.t.cheer(0.08, this.rider);
    this.t.reward(this.squeezed ? 3 : 2);
    return { note: this.squeezed ? 'Squeezed in both stops!' : `Just in time · ${clockText(this.time)} to spare`, color: '#6fdc9a', who: this.name, line: this.voice.made };
  }
  end(won: boolean) { if (!this.over && won) this.t.score(this.what, 0); this.over = true; }
}

class Either implements Surprise {
  readonly kind = 'closing' as const;
  readonly variant = 'either';
  over = false;
  readonly busy = true;
  readonly stops: [Stop, Stop];
  readonly times: [number, number];
  private what: string[];
  private t: Tour;
  constructor(t: Tour, near: Stop, far: Stop) {
    this.t = t; this.stops = [near, far];
    this.what = this.stops.map((s) => closingAt(s.site.name, s.flavor, t.dice()));
    this.times = [t.allow(t.way(near.stop.at), 12), t.allow(t.way(far.stop.at), 12)];
    t.announce('Pick one', `${near.name} or ${far.name}. There’s only time for one`, COLOR);
    t.say(t.fill(this.voice.hurry, near.name), undefined, true);
    t.say(`Or ${far.name}, which pays better. We only have time for one.`);
    t.aim(near);
  }
  private get voice() { return VOICES[this.t.riders[0].guest.name]; }
  tick(dt: number) {
    for (let i = 0; i < 2; i++) {
      const was = this.times[i];
      if (was <= 0) continue;
      if (this.t.at === this.stops[i] && was > 0) continue;
      this.times[i] -= dt;
      if (this.stops[i] === this.t.heading && was < 10 && was > 0 && Math.ceil(was) !== Math.ceil(this.times[i])) this.t.trip.sound('timer_tick', 0.6);
      const rest = this.stops[1 - i];
      if (this.times[i] <= 0 && this.times[1 - i] > 0) {
        const gone = this.stops[i];
        this.t.announce('Too late', `${gone.name} has ended · ${clockText(this.times[1 - i])} left at ${rest.name}`, COLOR);
        if (this.t.heading === gone && !this.t.crowded) this.t.aim(rest);
      }
    }
    if (this.times.some((x) => x > 0)) return;
    this.over = true;
    for (const s of this.stops) this.t.shut(s);
    this.t.score('Chose an event', 0);
    this.t.cheer(-0.06);
    this.t.announce('Too late', 'Both events are over', '#ff6b6b');
    this.t.say(this.voice.missed);
  }
  tag(s: Stop): Tag | undefined {
    const i = this.stops.indexOf(s);
    if (i < 0 || this.times[i] <= 0) return undefined;
    return { right: `${clockText(this.times[i])}${i ? ' +$' : ''}`, color: i ? '#ffd166' : COLOR, icon: 'dash', pull: 1000, offer: true, label: `${s.name} · ${this.what[i].toLowerCase()}` };
  }
  note() {
    const i = this.times.findIndex((x) => x <= 0);
    if (i >= 0) return `Reach ${this.stops[1 - i].name} in ${clockText(this.times[1 - i])}`;
    return `Choose ${this.stops[0].name} or ${this.stops[1].name} (bigger tip)`; }
  visited(s: Stop): Reaction | void {
    const i = this.stops.indexOf(s);
    if (i < 0 || this.times[i] <= 0) return;
    this.over = true;
    this.t.shut(this.stops[1 - i]);
    this.t.score('Chose an event', 1);
    this.t.cheer(0.08); this.t.reward(i ? 4 : 1);
    return { note: i ? 'The big one, and a bigger tip!' : `Made it to ${s.name}`, color: '#6fdc9a', line: this.voice.made };
  }
  end(won: boolean) { if (!this.over && won) this.t.score('Chose an event', 0); this.over = true; }
}

export const closing: SurpriseDef = {
  kind: 'closing', variants: ['dash', 'enroute', 'either'],
  open(t, v) {
    const k = t.big ? 1 : 0.6;
    if (v === 'either') {
      const near = t.pick(200 * k, 550 * k);
      const far = near && t.pick(450 * k, 800 * k, { not: [near], prefer: (q) => Math.min(600, dist(q.stop.at, near.stop.at)) * 0.5 });
      if (near && far && dist(far.stop.at, near.stop.at) > 200 * k) return t.way(far.stop.at) >= t.way(near.stop.at) ? new Either(t, near, far) : new Either(t, far, near);
    }
    if (v === 'enroute' && t.left >= 2) {
      const free = t.unvisited.filter((s) => !t.claimed(s));
      for (const far of [...free].sort((a, b) => t.way(b.stop.at) - t.way(a.stop.at))) {
        const d = t.way(far.stop.at);
        if (d < 450 * k || d > 1100) continue;
        const by = free.find((s) => s !== far && t.way(s.stop.at) > 120 * k && t.way(s.stop.at) + t.way(far.stop.at, s.stop.at) < d * 1.4 + 80);
        if (by) return new Closing(t, v, far, by);
      }
    }
    const s = t.pick(300 * k, (t.done.length ? 750 : 600) * k, { prefer: (q) => (q.fan >= 0 ? 250 : 0) });
    return s ? new Closing(t, 'dash', s, null) : null;
  },
};
