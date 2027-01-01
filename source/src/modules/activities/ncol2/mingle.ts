import type { Object3D } from 'three/webgpu';
import type { XZ } from '../../../core/data.ts';
import type { Markers } from '../fx.ts';
import { dist } from '../graph.ts';
import type { GaugePanel } from '../packs.ts';
import { ACTS, balloonName, type Guest, type Ticket } from '../packs/errands/rules.ts';
import { quipOf, type Person, type Stage } from '../packs/errands/stage.ts';
import { Chain, missed, smudge, swapBalloons, turns, type Turn } from './minglerules.ts';

interface Guestling { g: Guest; who: Person; balloon: Object3D; ruled: boolean; lift: number; lane?: [XZ, XZ] }
export interface Host extends Stage {
  p: { lawn: XZ; crowd: Guest[]; tickets: Ticket[]; n: number };
  guests: Guestling[]; k: number; busy: boolean; chosen?: Guestling;
  readonly target: Guestling;
}

const HOST = 'Text from Pip';
const POINT = ['Not them! Over that way.', 'Try over there!', 'That one’s headed that way.', 'Nope, look over there.'];
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

export class Mingle {
  private h: Host;
  plan: Turn[];
  chain = new Chain();
  tips = 0; asked = 0; swaps = 0; doubles = 0;
  seen = new Set<Turn>();
  private at = -1;
  private t = 0;
  private pair = false;
  private spill: ReturnType<typeof smudge> | null = null;
  private out = new Set<number>();
  private pointer: { from: Guestling; t: number } | null = null;
  private flights: { o: Object3D; from: { x: number; y: number; z: number }; to: Guestling; t: number }[] = [];
  private burst = false;

  constructor(h: Host) {
    this.h = h; this.plan = turns(h.p.tickets.length, Math.max(0, h.p.n));
  }
  get turn(): Turn { return this.plan[this.h.k] ?? 'plain'; }
  private get crowd() { return this.h.guests.map((q) => q.g); }
  private idx(q: Guestling) { return this.h.guests.indexOf(q); }
  private get other() { return this.pair ? this.h.guests[this.h.p.tickets[this.h.k + 1].guest] : undefined; }

  tick(dt: number) {
    const h = this.h;
    for (const f of this.flights.slice()) {
      f.t = Math.min(1, f.t + dt / 1.3);
      const b = f.to.who.body, k = f.t * f.t * (3 - 2 * f.t);
      f.o.position.set(f.from.x + (b.x - f.from.x) * k, f.from.y + (b.y + f.to.lift - f.from.y) * k + Math.sin(k * Math.PI) * 2.5, f.from.z + (b.z - f.from.z) * k);
      if (f.t >= 1) { f.o.removeFromParent(); f.to.balloon.visible = true; this.flights.splice(this.flights.indexOf(f), 1); }
    }
    if (h.phase !== 'serve' || h.busy) return;
    if (this.at !== h.k) this.open();
    this.t += dt;
    if (this.pointer && (this.pointer.t -= dt) <= 0) this.pointer = null;
    if (this.spill) for (const i of this.out) h.guests[i].ruled = true;
  }

  private open() {
    const h = this.h, T = h.p.tickets;
    this.at = h.k; this.t = 0; this.pointer = null; this.spill = null;
    this.pair = this.turn === 'double' && this.plan[h.k - 1] !== 'double' && this.plan[h.k + 1] === 'double';
    switch (this.turn) {
      case 'plain': break;
      case 'double':
        if (this.pair) { this.doubles++; this.seen.add('double'); h.tell(HOST, 'Two cups at once! Either order. Don’t mix them up.', true); h.sound('glass_clink', 0.8); }
        break;
      case 'swap': {
        const s = swapBalloons(this.crowd, T[h.k].guest, h.rng, 3, T.slice(h.k + 1).filter((_t, i) => this.plan[h.k + 1 + i] !== 'smudge').map((t) => t.guest));
        if (!s) { this.plan[h.k] = 'plain'; break; }
        this.swaps++; this.seen.add('swap');
        for (const [a, b] of s.trades) { this.trade(a, b); this.trade(b, a); }
        h.guests.forEach((q, i) => { q.g = s.crowd[i]; q.balloon.removeFromParent(); q.balloon = h.props.balloon(q.g.balloon); });
        for (const f of this.flights) f.to.balloon.visible = false;
        T.splice(h.k, 1 + s.later.length, s.ticket, ...s.later);
        h.sound('whoosh', 0.7); h.sound('life_whoop', 0.5);
        h.tell(HOST, 'They swapped balloons! I fixed the clue. Mostly.', true);
        h.guests[s.trades[0][1]].who.say('Trade you!');
        break;
      }
      case 'smudge': {
        const c = this.crowd, g = T[h.k].guest;
        this.spill = smudge(c, g); this.seen.add('smudge');
        T[h.k] = { guest: g, clue: `the guest with the ${balloonName(c[g].balloon)} who ${ACTS[c[g].act].doing}`, tricky: true };
        h.tell(HOST, 'Last cup, and the note’s smudged! Ask the other guests.', true);
        h.sound('splash', 0.5);
        break;
      }
      default: { const never: never = this.turn; return never; }
    }
  }
  private trade(a: number, b: number) {
    const from = this.h.guests[a], o = this.h.props.balloon(from.g.balloon), p = from.balloon.position;
    o.rotation.y = from.balloon.rotation.y; o.position.copy(p);
    this.flights.push({ o, from: { x: p.x, y: p.y, z: p.z }, to: this.h.guests[b], t: 0 });
  }
  hidden(q: Guestling) { return this.flights.some((f) => f.to === q); }

  private helper(q: Guestling) { return !!this.spill && !this.spill.fits(q.g); }
  private left() { return this.spill ? this.h.guests.filter((q, i) => this.spill!.fits(q.g) && !this.out.has(i) && !q.ruled).length : 0; }

  label(base: string) { const q = this.h.chosen; return q && this.helper(q) ? 'Ask who this is for' : this.pair ? 'Give them their drink' : base; }

  take(q: Guestling) {
    const h = this.h, T = h.p.tickets;
    if (this.pair && q === this.other) [T[h.k], T[h.k + 1]] = [T[h.k + 1], T[h.k]];
    if (!this.helper(q)) return false;
    const i = this.idx(q), goal = h.target;
    this.asked++; this.out.add(i); q.ruled = true; h.chosen = undefined;
    const wrong = h.guests.map((_o, j) => j).filter((j) => this.spill!.fits(h.guests[j].g) && h.guests[j] !== goal && !this.out.has(j) && !h.guests[j].ruled);
    if (wrong.length) this.out.add(wrong[0]);
    if (!q.lane && q.lift > 1) { q.who.face(goal.who.at); q.who.act('point'); }
    this.pointer = { from: q, t: 3 };
    h.sound('confirm', 0.6);
    h.tell('Helpful guest', this.left() <= 1 ? 'Easy. That’s the only one left!' : quipOf(POINT), true);
    return true;
  }

  miss(q: Guestling) {
    this.chain.drop();
    const why = this.spill ? '' : missed(this.crowd, this.h.p.tickets[this.h.k], this.idx(q));
    return why ? ` · ${why}` : '';
  }
  served(q: Guestling) {
    const h = this.h, tip = this.chain.serve(this.spill ? this.t - 8 : this.t);
    this.pair = false; this.spill = null; this.pointer = null;
    if (!tip) return;
    this.tips += tip; this.burst = true;
    h.s.hud.toast(`Quick service ×${this.chain.n} · +$${tip}`, 1.8);
    h.s.ctx.services.feedback?.cue?.('combo', { strength: 0.5, at: q.who.body, color: '#e879f9', skip: ['sound', 'gesture'] });
    for (const o of h.guests) if (o !== q && !o.lane && o.lift > 1 && dist(o.who.at, q.who.at) < 9) o.who.act('clap', 1.5);
  }
  settle() {
    const s = this.h.s;
    s.bonus += this.tips;
    if (this.chain.best >= 3) s.note += ` · quick ×${this.chain.best}`;
  }

  private traits(t: Ticket) {
    const g = this.h.guests[t.guest].g;
    return [t.clue.includes('balloon') ? balloonName(g.balloon) : '', t.clue.includes(ACTS[g.act].doing) ? ACTS[g.act].label.toLowerCase() : ''].filter(Boolean).join(' + ');
  }
  panel(p: GaugePanel) {
    const h = this.h;
    if (h.busy || this.at !== h.k) return;
    if (this.chain.n >= 2) p.aside = `${p.aside} ×${this.chain.n}`;
    if (h.s.car) return;
    if (this.pair) {
      p.title = 'Two drinks, either first';
      p.line = cap(this.traits(h.p.tickets[h.k]));
      p.note = `Or: ${this.traits(h.p.tickets[h.k + 1])}`;
    } else if (this.spill) {
      const n = this.left();
      p.title = 'Smudged note';
      p.line = cap(n <= 1 ? this.spill.full : this.spill.text);
      p.note = n <= 1 ? 'Only one guest left' : `${n} guests fit · ask anyone else for a hint`;
    } else if (this.turn === 'swap' && this.t < 6) p.title = 'Balloons swapped!';
  }

  view(fx: Markers) {
    const h = this.h;
    if (this.burst) { this.burst = false; const b = h.target.who.body; fx.burst(b.x, b.y + 1.5, b.z, '#e879f9'); }
    if (h.busy || !this.spill) return;
    if (this.pointer) {
      const a = this.pointer.from.who.at, b = h.target.who.at, d = dist(a, b), pts: [number, number][] = [];
      for (let s = 1; s <= Math.min(d - 1, 7); s += 1.5) pts.push([a[0] + ((b[0] - a[0]) * s) / d, a[1] + ((b[1] - a[1]) * s) / d]);
      if (pts.length > 1) fx.guide(pts, '#e879f9', 0.8);
    }
  }
}
