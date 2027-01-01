import { dist } from '../../graph.ts';
import type { Markers } from '../../fx.ts';
import type { PullUp } from '../../packs/roadtrips/routes.ts';
import type { Person } from '../../packs/roadtrips/trip.ts';
import type { Row } from '../../packs/roadtrips/ui.ts';
import { kit } from '../../plan.ts';
import { clockText, type Detour, type Hint, type Surprise, type SurpriseDef, type Tour } from './api.ts';
import { VOICES } from './cast.ts';
import { castLook } from '../persona.ts';

const COLOR = '#5fb3e6', ALT = '#9be7ff';
const HANDY = /^(coffee|tea|books|bakery|dessert|dining|general|apparel)$/;
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

const SWAPS: Record<string, { what: string; kinds: RegExp; offer: string; took: string }> = {
  Imogen: { what: 'fresh printout', kinds: /^(books|general|electronics|convenience|grocery)$/, offer: 'Or we grab a fresh printout at {TO}. Your call!', took: 'A reprint! I’ll just re-sign everything with confidence.' },
  'Uncle Walt': { what: 'new travel mug', kinds: /^(coffee|general|grocery)$/, offer: 'Or {TO} sells travel mugs. Closer, if we’re pressed.', took: 'A fine mug. It’ll never be my thermos, but it’s trying.' },
  Rosalind: { what: 'new notebook', kinds: /^(books|general|grocery|pharmacy)$/, offer: 'There are blank notebooks at {TO}. I could reconstruct my scorn.', took: 'Blank pages. My opinions will have to be born again.' },
  Bram: { what: 'phone grip', kinds: /^(electronics|general|convenience|grocery)$/, offer: 'Backup plan: {TO} has phone grips. Less iconic, way closer.', took: 'Phone grip acquired. My arm will do the rest.' },
};

interface Spot { to: Detour; stop: PullUp; finder: Person | null; off: () => void; held: number; swap: boolean }

class Lost implements Surprise {
  readonly kind = 'lost' as const;
  readonly variant: string;
  over = false;
  readonly busy = true;
  time: number;
  readonly spots: Spot[] = [];
  private t: Tour;
  private rider: number;
  private retry = 0.15;
  private kept = false;

  constructor(t: Tour, variant: string, rider: number, place: string, stop: PullUp, alt?: { name: string; stop: PullUp }) {
    this.t = t; this.variant = variant; this.rider = rider;
    this.time = t.allow(t.way(stop.at), t.crowded ? 35 : 28);
    this.add(stop, `${cap(this.voice.item)} at ${place}`, false);
    if (alt) this.add(alt.stop, `${cap(this.swap.what)} at ${alt.name}`, true);
    t.announce(`Lost ${this.voice.item}`, alt ? `Fetch it from ${place}, or get a ${this.swap.what} nearby` : `Held at ${place} for ${clockText(this.time)}`, COLOR);
    t.say(t.fill(this.voice.lose, place), this.name, !t.crowded);
    if (alt) t.say(t.fill(this.swap.offer, alt.name), this.name);
    if (!t.crowded) t.lead(this.spots[0].to);
  }
  private add(stop: PullUp, name: string, swap: boolean) {
    const to = { at: stop.at, name, color: swap ? ALT : COLOR };
    this.spots.push({ to, stop, swap, held: 0, finder: null, off: this.t.flag(swap ? 'swap' : 'lost', stop.at, name, to.color) });
  }
  get to() { return this.spots[0].to; }
  private get name() { return this.t.riders[this.rider].guest.name; }
  private get voice() { return VOICES[this.name]; }
  private get swap() { return SWAPS[this.name]; }
  private get what() { return `Found the ${this.voice.item}`; }

  tick(dt: number) {
    const was = this.time;
    this.time -= dt;
    if (this.time < 10 && this.time > 0 && Math.ceil(was) !== Math.ceil(this.time)) this.t.trip.sound('timer_tick', 0.5);
    const again = (this.retry -= dt) <= 0;
    if (again) this.retry = 1;
    let close = false, spawned = false;
    for (const s of this.spots) {
      const d = dist(this.t.here, s.to.at);
      if (again && !s.finder && !spawned) { s.finder = this.t.extra(castLook(kit.student(this.t.dice), { role: 'finder' }), s.stop.curb, 'wave'); if (s.finder) { spawned = true; this.retry = 0.2; } }
      if (d < 45) close = true;
      s.held = d < 20 && Math.abs(this.t.trip.car.speed) < 5 ? s.held + dt : 0;
      if (s.held > 0.3) { this.collect(s); return; }
    }
    if (this.time <= 0 && !close) {
      this.t.score(this.what, 0);
      this.t.cheer(-0.06, this.rider);
      this.t.announce('Gone for good', `Nobody’s holding the ${this.voice.item} now`, '#ff6b6b');
      this.t.say(this.voice.forget, this.name);
      this.close();
    }
  }
  private collect(s: Spot) {
    this.kept = !s.swap;
    this.t.score(this.what, s.swap ? 0.85 : 1);
    this.t.cheer(s.swap ? 0.05 : 0.12, this.rider);
    this.t.reward(s.swap ? 1 : this.spots.length > 1 ? 3 : 2);
    this.t.trip.feelGood(s.swap ? 'Good enough' : 'Recovered!', s.swap ? `${this.name} settles for a ${this.swap.what}` : `${this.name} has the ${this.voice.item} back`, '#6fdc9a', 'coins');
    this.t.trip.pop(s.stop.curb, s.to.color);
    s.finder?.play('cheer');
    this.t.say(s.swap ? this.swap.took : this.voice.found, this.name, true);
    this.close();
  }
  private close() {
    this.over = true;
    for (const s of this.spots) { s.off(); this.t.dismiss(s.finder); s.finder = null; }
    this.t.refresh();
  }
  detour() { return this.over ? null : this.to; }
  alt() { return this.over ? null : this.spots[1]?.to ?? null; }
  rows(): Row[] {
    return this.spots.map((s) => ({ text: s.swap ? `Or: ${this.swap.what}` : cap(this.voice.item), right: s.swap ? this.t.trip.ui.far(dist(this.t.here, s.to.at)) : clockText(this.time), state: this.t.trip.target === s.to.at ? 'on' : '' }));
  }
  note() {
    const d = Math.min(...this.spots.map((s) => dist(this.t.here, s.to.at)));
    if (d < 45) return 'Pull up to collect it';
    return this.spots.length > 1 ? `Far: the real ${this.voice.item} · Near: a ${this.swap.what}` : `Detour for the ${this.voice.item} · ${this.t.trip.ui.far(d)}`;
  }
  paint(fx: Markers) { for (const s of this.spots) fx.beacon(s.to.at[0], s.to.at[1], 5, s.to.color, 'bag'); }
  hint(): Hint { return { to: (this.spots[1] && this.t.crowded ? this.spots[1] : this.spots[0]).to.at }; }
  farewell(): [string, string] | undefined { return this.kept && this.t.dice() < 0.4 ? [this.name, `And my ${this.voice.item} made it home too. Five stars.`] : undefined; }
  end(won: boolean) { if (this.over) return; if (won) this.t.score(this.what, 0); this.close(); }
}

export const lost: SurpriseDef = {
  kind: 'lost', variants: ['found', 'back', 'swap'],
  prepare(t, v) {
    const k = t.big ? 1 : 0.6, look = (a: number, b: number, kinds?: RegExp) => () => { t.aside(a * k, b * k, kinds); };
    return v === 'swap' ? [look(360, 560), look(120, 280)] : [look(220, 520, HANDY), look(220, 480)];
  },
  open(t, v) {
    const k = t.big ? 1 : 0.6, rider = t.riders.length > 1 && t.dice() < 0.5 ? 1 : 0;
    if (v === 'back') {
      const s = t.done.filter((q) => dist(q.stop.at, t.here) > 180 * k && t.way(q.stop.at) < 750 * k).sort((a, b) => t.way(a.stop.at) - t.way(b.stop.at))[0];
      if (s) return new Lost(t, 'back', rider, s.name, s.stop);
    }
    if (v === 'swap') {
      const far = t.aside(360 * k, 560 * k), alt = far && (t.aside(120 * k, 280 * k, SWAPS[t.riders[rider].guest.name].kinds) ?? t.aside(120 * k, 280 * k));
      if (far && alt && dist(far.stop.at, alt.stop.at) > 120 && t.way(alt.stop.at) < t.way(far.stop.at) * 0.75) return new Lost(t, 'swap', rider, far.name, far.stop, alt);
    }
    const p = t.aside(220 * k, 520 * k, HANDY) ?? t.aside(220 * k, 480 * k);
    return p ? new Lost(t, 'found', rider, p.name, p.stop) : null;
  },
};
