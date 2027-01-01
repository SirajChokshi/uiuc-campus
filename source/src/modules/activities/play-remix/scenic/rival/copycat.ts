import type { XZ } from '../../../../../core/data.ts';
import type { Markers } from '../../../fx.ts';
import { dist, type Path } from '../../../graph.ts';
import { clamp, local, relative, short } from '../../../packs/roadtrips/routes.ts';
import type { Row } from '../../../packs/roadtrips/ui.ts';
import { clockText, type Detour, type Hint, type Reaction, type Stop, type Tag, type Tour } from '../api.ts';
import { BAD, CALM, Contest, free, go, GOOD, open } from './contest.ts';
import { FOOLED, KIP, ofKip } from './guides.ts';
import { Van } from './van.ts';

const NEAR = 22, LOST = 110, SLIP = 65;

export class Copycat extends Contest {
  readonly variant = 'copycat';
  readonly what = 'Lose Copycat Kip';
  readonly bait: Detour;
  gap = NEAR;
  phase: 'tail' | 'dash' | 'gloat' = 'tail';
  prey: Stop | null = null;
  time = 0;
  private marks: Set<Stop>;
  private offBait: () => void;
  private pace: number;
  private reach: number;
  private last = new Map<Stop, number>();
  private closing = 0;

  constructor(t: Tour, name: string, at: XZ) {
    super(t, KIP, Van.behind(t));
    const k = t.big ? 1 : 0.6;
    this.pace = t.big ? 13 : 11; this.reach = 120 * k;
    this.bait = { at, name: `Decoy: ${name}`, color: CALM };
    this.place = name;
    this.lure = t.route(t.here, at);
    this.marks = new Set(free(t));
    this.time = t.allow(t.way(at), 45);
    this.offBait = t.flag('rival-bait', at, this.bait.name, CALM);
    this.van.follow(this.gap, this.pace);
    t.announce('Copycat on your tail!', ofKip(`Lure Kip to ${name}, or outrun {him}`), KIP.color);
    this.shout(KIP.hello, '', !t.crowded);
    this.guest(this.calm ? ofKip('{He}’s copying us. Lead {him} somewhere boring.') : ofKip('A copycat? Floor it and lose {him}!'));
    if (!t.crowded) t.lead(this.bait);
  }
  private place: string;
  private lure: Path | null;

  protected step(dt: number) {
    const t = this.t, me = t.here;
    this.time -= dt;
    if (this.phase === 'gloat') {
      if (this.due(this.time, t.at, dt, 0)) { this.settle(0); t.announce('Kip got the shot', ofKip('{He} copied your route'), BAD); }
      return;
    }
    if (this.phase === 'dash') {
      const s = this.prey!;
      if (!open(s)) { this.settle(0.5); return; }
      if (!this.due(this.time, s, dt, 1)) return;
      this.snatch(s);
      t.announce(`Kip snatched ${s.name}`, this.over ? ofKip('{He} copied your route') : ofKip('Grab another sight while {he} gloats'), BAD);
      this.shout(KIP.gloat, s.name, true);
      this.guest(this.voice.beaten);
      return;
    }

    const sp = Math.abs(t.trip.car.speed), gain = sp > this.pace ? (sp - this.pace) * 1.3 : -Math.min(4, (this.pace - sp) * 0.5 + 0.5);
    this.gap = clamp(this.gap + gain * dt, NEAR, LOST + 10);
    this.van.follow(this.gap, this.pace);

    if (dist(me, this.bait.at) < 40) {
      this.settle(1, 12, this.bait.at);
      t.cheer(this.calm ? 0.1 : 0.06); t.reward(2);
      t.trip.feelGood('Kip took the bait!', ofKip(`{He}’s touring ${this.place} now`), GOOD, 'coins');
      t.trip.pop(this.bait.at, KIP.color);
      this.shout(FOOLED, this.place, true);
      this.guest(this.voice.beat);
      return;
    }
    if (this.gap >= LOST) {
      this.settle(1);
      t.cheer(this.calm ? 0.03 : 0.1); t.reward(3);
      t.trip.feelGood(ofKip('Lost {him}!'), 'Kip has no idea where to go', GOOD, 'coins');
      this.shout(KIP.sulk, '', true);
      this.guest(this.voice.beat);
      return;
    }
    if (this.time <= 0) {
      this.settle(0.3);
      t.announce('Kip got bored', ofKip('{He} wandered off to copy someone else'), CALM);
      return;
    }

    if ((this.closing -= dt) > 0) return;
    this.closing = 0.5;
    for (const s of this.marks) {
      if (!open(s)) continue;
      const d = dist(me, s.stop.at), was = this.last.get(s) ?? d;
      this.last.set(s, d);
      if (this.age < 6 || this.gap > SLIP || d > was - 1) continue;
      if (t.trip.target === this.bait.at && this.lure && this.lure.project(s.stop.at).d < this.reach && this.lure.project(me).d < 40) continue;
      if (d < (s === t.heading ? this.reach : this.reach * 0.6)) { this.dash(s, d); return; }
    }
  }

  private dash(s: Stop, d: number) {
    this.phase = 'dash'; this.prey = s;
    this.time = Math.max(2.5, (Math.max(0, d - 24) / 20) + (this.gap - NEAR) / 8);
    this.offBait();
    this.van.go(s.stop.at, this.time);
    this.van.honk();
    this.t.announce('Kip’s cutting in!', ofKip(`{He}’s racing you to ${s.name}`), KIP.color);
    this.shout(['Ooh, {TO}! Race you!', 'I call dibs on {TO}!'], s.name, true);
  }

  private snatch(s: Stop, here = false) {
    this.t.cheer(-0.05);
    if (!here) this.take(s);
    this.offBait();
    const rest = this.t.unvisited.filter((q) => q !== s && !q.held);
    if (this.t.left < 1 || !rest.length) { this.settle(0, 6); return; }
    this.phase = 'gloat';
    this.time = this.t.allow(Math.min(...rest.map((q) => this.t.way(q.stop.at))), 10);
  }

  stunt(size: number) { if (this.phase === 'tail') this.gap = Math.min(LOST, this.gap + 12 * size); }

  visited(s: Stop): Reaction | void {
    if (this.phase === 'gloat') {
      this.settle(0.4);
      return { note: 'Salvaged a shot while Kip gloated', color: CALM };
    }
    if (this.phase === 'dash') {
      if (s === this.prey) return this.win(s, 'Nipped in ahead of Kip!', 1, 0.7);
      return;
    }
    if (!this.marks.has(s)) {
      if (this.t.left === 0 || ![...this.marks].some(open)) this.settle(0.4);
      return;
    }
    if (this.gap > SLIP) return this.win(s, 'Slipped in ahead of Kip!', 1, 0.8);
    this.prey = s;
    this.snatch(s, true);
    return { note: this.over ? 'Kip photobombed your shot' : 'Photobombed! Grab another while Kip gloats', color: BAD, who: KIP.name, line: this.t.fill(this.one(KIP.gloat), s.name) };
  }

  tag(s: Stop): Tag | undefined {
    if (this.phase === 'dash') return s === this.prey ? { right: `Kip ${clockText(this.time)}`, color: KIP.color, icon: 'street_race', pull: 800, offer: true } : undefined;
    if (this.phase === 'tail' && this.marks.has(s)) return { right: 'Tailed', color: KIP.color, icon: 'tour', pull: -300, label: `${s.name} · Kip would copy this` };
    return undefined;
  }
  detour() { return this.phase === 'tail' && !this.over ? this.bait : null; }
  rows(): Row[] {
    if (this.phase === 'gloat') return [{ text: 'Kip is gloating', right: clockText(this.time), state: 'bad' }];
    if (this.phase === 'dash') return [];
    return [
      { text: this.bait.name, right: this.t.trip.ui.far(Math.round(dist(this.t.here, this.bait.at) / 10) * 10), state: this.t.trip.target === this.bait.at ? 'on' : '' },
      { text: 'Shake off Kip', right: `${Math.round(((this.gap - NEAR) / (LOST - NEAR)) * 100)}%` },
    ];
  }
  note() {
    if (this.phase === 'gloat') return `Snap another sight in ${clockText(this.time)}`;
    if (this.phase === 'dash') return `Kip is cutting in at ${this.prey!.name}!`;
    return ofKip(`Lure Kip to ${this.place} or speed away to lose {him}`);
  }
  override paint(fx: Markers) {
    super.paint(fx);
    if (this.phase === 'tail') fx.beacon(this.bait.at[0], this.bait.at[1], 8, CALM, 'tour');
  }
  protected override cleanup() { this.offBait(); }
  protected unfinished() { return this.phase === 'gloat' ? 0.4 : 0.3; }
  hint(): Hint | undefined {
    if (this.phase === 'tail') return { to: this.bait.at };
    if (this.phase === 'dash') return go(this.prey!);
    return undefined;
  }
}

export function openCopycat(t: Tour): Copycat | null {
  const k = t.big ? 1 : 0.6, pool = free(t);
  if (!pool.length || pool.every((s) => dist(s.stop.at, t.here) < 130 * k)) return null;
  let best = null as { name: string; at: XZ } | null, top = -Infinity;
  const me = t.here, yaw = t.trip.car.yaw, geo = t.trip.s.ctx.geo;
  const weigh = (name: string, at: XZ) => {
    const r = t.route(me, at);
    if (!r) { if (!geo) best = { name, at }; return; }
    const c = r.sample(Math.min(25, r.length)).at, ahead = relative(me, yaw, c)[0] > 8;
    const clear = Math.min(150, ...pool.map((s) => r.project(s.stop.at).d));
    const score = clear - Math.abs(r.length - 320 * k) * 0.5 - (ahead ? 0 : 200) - (dist(me, at) < 100 * k ? 500 : 0);
    if (score > top) { top = score; best = { name, at }; }
  };
  for (let i = 0; i < (geo ? 6 : 1); i++) { const p = t.aside(160 * k, 360 * k); if (p) weigh(p.name, p.stop.at); }
  for (const s of t.done) if (dist(s.stop.at, me) > 120 * k && dist(s.stop.at, me) < 500 * k) weigh(s.name, s.stop.at);
  if (geo && top < 0) for (const a of [0, 0.6, -0.6, 1.2, -1.2]) for (const r of [200 * k, 300 * k]) {
    const q = local(me, yaw, Math.cos(a) * r, Math.sin(a) * r), h = geo.nearestRoad(q[0], q[1], 60);
    if (!h || h.road.kind === 'service' || t.unvisited.some((s) => dist(s.stop.at, [h.x, h.z]) < 70)) continue;
    weigh(h.road.name ? short(h.road.name) : 'this empty curb', [h.x, h.z]);
  }
  return best ? new Copycat(t, best.name, best.at) : null;
}
