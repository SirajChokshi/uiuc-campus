import { variantAllowed } from '../../peaceful-friendly/variants.ts';
import type { XZ } from '../../../../core/data.ts';
import { along, bearing, clamp, cross, DIG, gap, paceScore, readBearing, signal, turn } from '../../packs/explore/rules.ts';
import { notice, Patience, ramp, type Mood } from '../../play-patience/patience.ts';
import type { Site, Switches } from './layout.ts';
import { CARRIERS } from './words.ts';

export const TUNE = {
  hit: 5,
  rough: 16,
  detect: 26,
  tries: 6,
  refuse: 25,
  jam: 1, real: 0.72,
  dwell: 16, stroll: 2.6, bolt: 6.2, scare: 16, grab: 3.5,
  fooled: 15, rivalDig: 8,
  shout: 12,
  spot: 12,
};

export interface Reading { post: number; at: XZ; deg: number; fake: boolean }
export interface Fix { at: XZ; r: number; exact: boolean; fake: boolean }

export type Ev =
  | { t: 'faint' } | { t: 'read'; post: number; deg: number; sloppy: boolean; fake: boolean }
  | { t: 'fix'; fix: Fix } | { t: 'clash' }
  | { t: 'miss'; at: XZ; d: number; warmer?: boolean; decoy: boolean; left: number }
  | { t: 'found'; at: XZ; d: number; quick: boolean }
  | { t: 'lost'; why: 'rival' | 'tries' }
  | { t: 'rival'; what: 'half' | 'close' | 'fooled' | 'back' }
  | { t: 'carrier'; what: 'left' | 'stopped' } | { t: 'carrier'; what: 'bolted' | 'spent'; mood: Mood }
  | { t: 'flat' } | { t: 'crossed' };

export type Phase = 'go' | 'tune' | 'seek' | 'over';

export interface Mover { at: XZ; to: XZ | null; pace: number;   leg: number }

export function step(m: Mover, dt: number) {
  if (!m.to) return;
  const d = gap(m.at, m.to), s = Math.min(d, m.pace * dt);
  if (d > 1e-6) m.at = [m.at[0] + ((m.to[0] - m.at[0]) / d) * s, m.at[1] + ((m.to[1] - m.at[1]) / d) * s];
}
const send = (m: Mover, to: XZ | null, pace = m.pace) => { m.to = to; m.pace = pace; m.leg++; };

export class Hunt {
  readonly site: Site;
  phase: Phase = 'go';
  at = 0;
  reads: Reading[] = [];
  fix: Fix | null = null;
  holes: { at: XZ; d: number }[] = [];
  misses = 0; tries: number;
  t = 0;
  clock = -1;
  events: Ev[] = [];
  outcome: '' | 'found' | 'lost' = '';
  way: '' | 'quick' | 'careful' = '';

  jammed: boolean;
  rival?: Mover & { left: number; total: number; state: 'post' | 'read' | 'go' | 'dig' | 'fooled' | 'done'; wait: number; bluffed: boolean; warned: number; late?: number };
  carrier?: Mover & { stop: number; wait: number; bolted: number; nerves: Patience; seen: boolean;   yaw?: number };
  battery = 0; flat = false;

  charge: number;

  constructor(site: Site, tries = TUNE.tries) {
    this.site = site; this.tries = tries; this.jammed = site.kind === 'decoy' && !!site.decoy;
    const r = site.rival, mine = (gap(site.posts[0], site.posts[1]) + gap(site.posts[1], site.at)) * 1.25;
    this.charge = this.battery = Math.round(mine / 5 + 16);
    if (r) {
      const total = Math.round(mine / 4.3 + 30);
      this.rival = { at: [...r.from], to: null, pace: 3, leg: 0, left: total, total, state: 'post', wait: 0, bluffed: false, warned: 0 };
    }
    if (site.stops) this.carrier = { at: [...site.stops[0]], to: null, pace: TUNE.stroll, leg: 0, stop: 0, wait: TUNE.dwell, bolted: 0, nerves: new Patience({ settle: 20, recover: 1.2, ...CARRIERS[site.flavor]?.temper }), seen: false };
  }

  private emit(e: Ev) { this.events.push(e); }
  take() { return this.events.splice(0); }

  get beacon(): XZ { return this.carrier?.at ?? this.site.at; }
  get stop(): XZ { return this.carrier ? this.site.stops![this.carrier.stop] : this.site.at; }
  get nextStop(): XZ { const s = this.site.stops!; return s[(this.carrier!.stop + 1) % s.length]; }

  read(i: number) { return this.reads.find((r) => r.post === i); }
  open(i: number) {
    if (this.phase !== 'go' && this.phase !== 'seek') return false;
    if (i >= this.site.posts.length || this.read(i)) return false;
    if (this.carrier) return this.reads.length < 2 && i < 2;
    return i < 2 || this.reads.length >= 2;
  }
  get nextPost() { return [0, 1, 2].find((i) => this.open(i)) ?? -1; }

  tune(i: number) { if (this.open(i)) { this.at = i; this.phase = 'tune'; } }
  leave() { if (this.phase === 'tune') this.phase = this.reads.length >= 2 ? 'seek' : 'go'; }

  hear(heading: number) {
    const p = this.site.posts[this.at], truth = bearing(p, this.beacon), e = Math.abs(turn(truth, heading));
    const real = signal(e) * (this.jammed ? TUNE.real : 1);
    if (!this.jammed) return { v: real, e, fake: false, truth };
    const lie = bearing(p, this.site.decoy!), f = Math.abs(turn(lie, heading)), fake = signal(f) * TUNE.jam;
    return fake > real ? { v: fake, e: f, fake: true, truth: lie } : { v: real, e, fake: false, truth };
  }

  record(heading: number) {
    if (this.phase !== 'tune') return;
    const h = this.hear(heading), p = this.site.posts[this.at];
    if (h.e > TUNE.refuse) { this.emit({ t: 'faint' }); return; }
    const deg = readBearing(heading, h.truth);
    this.reads.push({ post: this.at, at: p, deg, fake: h.fake });
    this.emit({ t: 'read', post: this.at, deg, sloppy: h.e > DIG.lock, fake: h.fake });
    if (this.clock < 0) this.clock = 0;
    if (this.reads.length < 2) { this.phase = 'go'; return; }
    this.phase = 'seek';
    this.solve();
  }

  private solve() {
    this.exposedNow = false;
    const R = this.reads, fakes = R.filter((r) => r.fake).length;
    if (this.carrier) {
      this.carrier.seen = true;
      this.fix = { at: this.stop, r: 8, exact: true, fake: false };
      this.emit({ t: 'fix', fix: this.fix });
      return;
    }
    if (R.length >= 3) {
      this.way = 'careful';
      if (fakes) this.emit({ t: 'clash' });
      for (const r of R) { r.fake = false; r.deg = bearing(r.at, this.site.at); }
      this.fix = { at: this.site.at, r: TUNE.hit, exact: true, fake: false };
    } else {
      const [a, b] = R, x = cross(a.at, a.deg, b.at, b.deg);
      if (fakes === 1) {
        const mid = x && gap(x, this.site.at) < 140 ? x : along(a.at, a.deg, 60);
        this.fix = { at: mid, r: TUNE.rough, exact: false, fake: true };
      } else if (fakes === 2) this.fix = { at: this.site.decoy!, r: 10, exact: false, fake: true };
      else if (this.site.posts.length < 3) this.fix = { at: this.site.at, r: TUNE.hit, exact: true, fake: false };
      else this.fix = { at: this.site.rough, r: TUNE.rough, exact: false, fake: false };
    }
    this.emit({ t: 'fix', fix: this.fix });
  }

  detect(p: XZ) {
    if (!this.fix || this.carrier) return 0;
    const k = (q: XZ, reach: number) => clamp(1 - Math.max(0, gap(p, q) - TUNE.hit * 0.6) / reach);
    const real = k(this.site.at, this.flat ? TUNE.detect * 0.6 : TUNE.detect);
    return this.jammed ? Math.max(real, k(this.site.decoy!, TUNE.detect)) : real;
  }

  hot(p: XZ) { return !!this.fix && !this.carrier && (gap(p, this.site.at) <= TUNE.hit - 0.5 || (this.jammed && gap(p, this.site.decoy!) <= TUNE.hit - 0.5)); }

  get crossed() { return !!this.fix?.fake && this.reads.some((r) => !r.fake); }
  get exposed() { return this.exposedNow; }
  private exposedNow = false;
  private doubt(me: XZ) {
    const f = this.fix;
    if (this.phase !== 'seek' || !f || this.exposedNow || !this.crossed || gap(me, f.at) > f.r) return;
    this.expose();
  }
  private expose() { this.exposedNow = true; this.emit({ t: 'crossed' }); }
  discard() {
    if (this.phase !== 'seek' || !this.crossed) return;
    this.reads = this.reads.filter((r) => !r.fake);
    this.fix = null; this.way = ''; this.phase = 'go'; this.exposedNow = false;
  }

  canDig(p: XZ) { return this.phase === 'seek' && !this.carrier && !!this.fix && (gap(p, this.fix.at) < this.fix.r + 20 || this.detect(p) > 0); }

  dig(p: XZ) {
    if (this.phase !== 'seek' || this.carrier) return;
    const d = gap(p, this.site.at);
    if (!this.way) this.way = 'quick';
    if (d <= TUNE.hit) { this.win(p, d); return; }
    const decoy = !!this.site.decoy && this.jammed && gap(p, this.site.decoy) <= TUNE.hit + 3;
    const before = this.holes[this.holes.length - 1];
    this.misses++; this.tries--;
    this.holes.push({ at: [...p], d });
    if (decoy) this.unplug();
    this.emit({ t: 'miss', at: [...p], d, warmer: before ? d < before.d : undefined, decoy, left: this.tries });
    if (this.tries <= 0) { this.outcome = 'lost'; this.phase = 'over'; this.emit({ t: 'lost', why: 'tries' }); }
    else if (!this.exposedNow && this.crossed) this.expose();
  }

  private unplug() {
    if (!this.jammed) return;
    this.jammed = false;
    const had = this.reads.length;
    this.reads = this.reads.filter((r) => !r.fake);
    if (this.reads.length < had) {
      this.fix = null; this.way = '';
      if (this.phase !== 'tune') this.phase = 'go';
    }
  }

  private win(at: XZ, d: number) {
    const quick = this.way !== 'careful' && !this.flat;
    this.outcome = 'found'; this.phase = 'over';
    if (this.rival) { this.rival.state = 'done'; send(this.rival, null); }
    if (this.carrier) send(this.carrier, null);
    this.emit({ t: 'found', at: [...at], d, quick });
  }

  canBluff() { const r = this.rival; return !!r && !r.bluffed && this.phase !== 'over' && this.phase !== 'tune' && r.state !== 'dig' && r.state !== 'done'; }
  bluff() {
    const r = this.rival;
    if (!r || !this.canBluff()) return;
    r.bluffed = true; r.state = 'fooled';
    r.wait = TUNE.fooled + this.detour(r.at);
    send(r, this.site.rival!.wild, 5);
    this.emit({ t: 'rival', what: 'fooled' });
  }
  private detour(p: XZ) {
    const P = this.site.posts, last = this.reads[this.reads.length - 1]?.at ?? P[0];
    const next = this.fix ? this.fix.at : P[this.nextPost] ?? this.site.at;
    return clamp((gap(last, p) + gap(p, next) - gap(last, next)) / 4.3, 0, 45);
  }
  private race(dt: number) {
    const r = this.rival!, R = this.site.rival!;
    if (r.state === 'done') return;
    if (r.state === 'fooled') {
      if (this.clock < 0 || (r.wait -= dt) > 0) return;
      r.state = 'go'; send(r, this.site.at, this.paceFor(r));
      this.emit({ t: 'rival', what: 'back' });
      return;
    }
    if (this.clock < 0) return;
    r.left -= dt;
    if (r.state === 'post') {
      if (!r.to) send(r, R.post, clamp(gap(r.at, R.post) / Math.max(4, r.total * 0.3), 1.6, 5));
      if (gap(r.at, R.post) < 2.5 || r.left < r.total * 0.75) { r.state = 'read'; r.wait = clamp(r.left - r.total * 0.6, 2, 8); send(r, null); }
    } else if (r.state === 'read') {
      if ((r.wait -= dt) <= 0) { r.state = 'go'; send(r, this.site.at, this.paceFor(r)); }
    } else if (r.state === 'go') {
      const d = gap(r.at, this.site.at);
      r.late = (r.late ?? 0) + (r.left <= 4 ? dt : 0);
      if (d < 3 || (r.left <= TUNE.rivalDig && d < 8) || r.late > 12) { r.state = 'dig'; send(r, null); r.left = Math.max(r.left, Math.min(4, TUNE.rivalDig)); }
      else {
        const want = this.paceFor(r);
        if (want > r.pace + 1.2) send(r, this.site.at, Math.min(6.5, want + 0.8));
        r.left = Math.max(r.left, 4);
      }
    }
    if (r.warned === 0 && r.left < r.total / 2) { r.warned = 1; this.emit({ t: 'rival', what: 'half' }); }
    if (r.warned === 1 && r.left < 15) { r.warned = 2; this.emit({ t: 'rival', what: 'close' }); }
    if (r.left <= 0) {
      r.state = 'done'; send(r, null);
      this.outcome = 'lost'; this.phase = 'over';
      this.emit({ t: 'lost', why: 'rival' });
    }
  }
  private paceFor(r: Mover & { left: number }) { return clamp((gap(r.at, this.site.at) * 1.2) / Math.max(4, r.left - TUNE.rivalDig), 1.8, 6.5); }

  canGrab() { return !!this.carrier && this.carrier.seen && this.phase === 'seek'; }
  grab(p: XZ) {
    const c = this.carrier;
    if (!c || !this.canGrab() || gap(p, c.at) > TUNE.grab + 2) return;
    this.way = c.to ? 'quick' : 'careful';
    this.win(c.at, 0);
  }
  private wander(dt: number, me: XZ, speed: number) {
    const c = this.carrier!, stops = this.site.stops!;
    c.bolted = Math.max(0, c.bolted - dt);
    const go = (pace: number) => { c.stop = (c.stop + 1) % stops.length; send(c, stops[c.stop], pace); };

    const d = speed > 5.6 && c.seen && !c.bolted && variantAllowed('explore-treasure', 'chase') ? gap(me, c.at) : Infinity;
    if (d < TUNE.scare && d > 7) {
      const seen = notice({ x: c.at[0], z: c.at[1] }, c.yaw, { x: me[0], z: me[1] }, 0.7, 30);
      const rush = ramp(d, TUNE.scare, 7, 0.6, 1) * ramp(speed, 5.6, 7.5, 0.7, 1);
      const f = c.nerves.note(36 + 12 * rush, this.t, Math.max(0.85, seen));
      if (f.before >= 55) {
        c.bolted = 20;
        this.emit({ t: 'carrier', what: 'spent', mood: 'done' });
      } else {
        const pace = ramp(f.before, 0, 65, TUNE.bolt, TUNE.bolt - 1.4) * (0.92 + 0.08 * rush);
        c.bolted = ramp(f.before, 0, 65, 12, 8);
        if (c.to) send(c, c.to, pace); else go(pace);
        this.emit({ t: 'carrier', what: 'bolted', mood: f.before < 15 ? 'easy' : f.before < 38 ? 'sore' : 'cross' });
        return;
      }
    }
    if (c.to) {
      if (gap(c.at, c.to) < 1.8) { send(c, null); c.wait = TUNE.dwell; if (c.seen) this.emit({ t: 'carrier', what: 'stopped' }); }
    } else if ((c.wait -= dt) <= 0) {
      if (this.phase === 'tune') { c.wait = 1; return; }
      go(TUNE.stroll);
      if (c.seen) this.emit({ t: 'carrier', what: 'left' });
    }
    if (this.fix) this.fix.at = this.stop;
  }

  tick(dt: number, me: XZ, speed = 0, drive: (m: Mover, dt: number) => void = step) {
    if (this.phase === 'over') return;
    this.t += dt;
    if (this.clock >= 0) this.clock += dt;
    if (this.rival) { drive(this.rival, dt); this.race(dt); }
    if (this.carrier) { drive(this.carrier, dt); this.wander(dt, me, speed); }
    if (this.jammed) this.doubt(me);
    if (this.site.kind === 'faint' && this.clock >= 0 && !this.flat && (this.battery -= dt) <= 0) { this.battery = 0; this.flat = true; this.emit({ t: 'flat' }); }
  }

  advise(me: XZ, sw: Partial<Switches> = {}): Advice {
    const S = this.site;
    if (this.phase === 'over') return { do: 'wait' };
    if (this.phase === 'tune') {
      const p = S.posts[this.at], lie = sw.fool && this.jammed && this.reads.length < 2;
      return { do: 'record', face: lie ? S.decoy! : this.beacon, from: p };
    }
    if (sw.bluff && this.canBluff() && this.reads.length === 1) return { do: 'bluff', at: this.rival!.at };
    if (this.phase === 'go') { const i = this.nextPost; return { do: 'post', i, at: S.posts[i] }; }
    const c = this.carrier;
    if (c) {
      if (gap(me, c.at) < 12 || sw.chase) return { do: 'grab', at: c.at, calm: !sw.chase || !variantAllowed('explore-treasure', 'chase') };
      const meet = c.to || c.wait > gap(me, c.at) / 4.5 ? this.stop : this.nextStop;
      return gap(me, meet) < 4 ? { do: 'wait', face: c.at } : { do: 'walk', at: meet };
    }
    const f = this.fix!;
    if (!f.exact && (sw.careful || (f.fake && this.holes.length)) && this.open(2)) return { do: 'post', i: 2, at: S.posts[2] };
    if (f.fake) return { do: 'dig', at: gap(f.at, S.decoy!) < 1 ? S.decoy! : f.at };
    return { do: 'dig', at: S.at };
  }
}

export type Advice =
  | { do: 'wait'; face?: XZ } | { do: 'walk'; at: XZ } | { do: 'post'; i: number; at: XZ }
  | { do: 'record'; face: XZ; from: XZ } | { do: 'dig'; at: XZ } | { do: 'bluff'; at: XZ }
  | { do: 'grab'; at: XZ; calm: boolean };

export function huntScore(misses: number, lost: number, t: number, par: number) {
  return clamp(1 - misses * 0.12 - lost * 0.3 - (1 - paceScore(t, par, par * 2.2)) * 0.35);
}

export function purse(h: Hunt) {
  if (h.outcome !== 'found') return 0;
  let v = 0;
  if (h.rival) v += 20;
  if (h.site.kind === 'faint' && !h.flat) v += 15;
  if (h.carrier && h.way === 'quick') v += 10;
  if (h.site.kind === 'decoy' && !h.misses) v += 10;
  return v;
}
