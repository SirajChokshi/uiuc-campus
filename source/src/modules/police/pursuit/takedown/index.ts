
import type { XZ } from '../../../../core/data.ts';
import { yawForward } from '../../../../core/geo.ts';
import '../../../audio/api.ts';
import type { Takedown, Vehicle } from '../../../vehicles/api.ts';
import type { GaugeThreat, Tactic } from '../../api.ts';
import { clamp, dist, isStreet } from '../../nav.ts';
import { watchBumps, type Incoming } from '../../nchase/incoming.ts';
import type { Handover } from '../../tactics/bumps.ts';
import type { Cruiser } from '../../tactics/host.ts';
import { sharedSpins } from '../../tactics/jolt.ts';
import { roomBeside, sides, type Unit } from '../../tactics/pacer.ts';
import { PRESSURE } from '../../tactics/pressure.ts';
import type { Chase, Layer, MakeLayer } from '../api.ts';
import { Intent, jammed, Tracks, type Dodge, type Maneuver, type Target, type Way } from './drive.ts';
import { Hem } from './hem.ts';
import { choose, ENGAGE, Pressure, RULES, TUNE, type Move } from './pressure.ts';
import { carry, PinProbe, resume, type Carried } from './shared.ts';
import { Strike } from './strike.ts';

export { ENGAGE, RULES, TUNE };

const NAME = 'takedown', RANK = 20;
const HEAVY = new Set(['bus', 'truck', 'firetruck', 'ambulance']);
export const heavy = (v: Vehicle) => HEAVY.has(v.kind) || v.size.z > 6.5;

const GO: Record<Move, string[]> = {
  pit: ['Lining up a spin-out. This will be dazzling!', 'Setting up a twirl. Watch and learn!', 'Going for the merry-go-round move!'],
  ram: ['Going in for a love tap!', 'Bumper tap coming up. Sorry in advance, insurance!', 'Warming up the nudge. Hold my juice box.'],
  box: ['Boxed special! Surround the sandwich!', 'Forming the hug. Everybody squeeze gently!', 'Operation Corral is a go!'],
  pin: ['I am going to park {him} myself.', 'Pinning {him} in place. Gently. Mostly gently.', 'Nowhere to go. Moving in to pin.'],
};
const BEATEN: Record<Dodge, string> = { swerve: '{She} swerved off! I missed!', brake: '{She} slammed the brakes. I went wide!', away: '{She} pulled away from me!', boost: '{She} floored it right past us!' };
const CREDIT: Record<Dodge, string> = { swerve: 'Dodged', brake: 'Brake check', away: 'Got clear', boost: 'Broke out' };
const HIT = { pit: ['Look at {him} twirl! Just like the training video!', 'Textbook twirl! I have waited six years for this.'], ram: ['Nudge delivered! Everybody okay back there?', 'That is going on the maintenance report.'] };

function slow(v: Vehicle, to: number, by: number) {
  const b = v.body;
  if (!b || !b.isValid() || v.handling?.airborne) return;
  const l = b.linvel(), sp = Math.hypot(l.x, l.z);
  if (sp <= to + 0.05) return;
  const k = Math.max(to, sp - by) / sp;
  b.setLinvel({ x: l.x * k, y: l.y, z: l.z * k }, true);
}

const way = (s: number) => (s > 0 ? 'right' : 'left');

export const make: MakeLayer = (c) => new PoliceTakedown(c);

export class PoliceTakedown implements Layer, Handover {
  readonly name = NAME;
  readonly pressure = new Pressure();
  car: Vehicle | null = null;
  td: Takedown | null = null;
  now: Maneuver<Cruiser> | null = null;
  enabled = true;
  want: Move | null = null;
  log: string[] = [];
  last: string[] = [];
  private c: Chase;
  private tracks = new Tracks();
  private foes: Vehicle[] = [];
  private noPit = 0;
  private downFor = 0;
  private owed: { left: number; kind: 'pit' | 'ram'; by: Vehicle | null } | null = null;
  private kept: Carried | null = null;
  private until = 0;
  private stale = false;
  private probe: PinProbe;
  private rng: () => number;
  private think = 0;
  private crawled = 0;
  private score = 0;
  private prev: Move | null = null;
  private n = 0;
  private told = false;
  private cap = 0;
  private alone = 0;
  private q = {} as Target;
  private intent = new Intent();
  private road: Way;
  private view = { now: null as Incoming | null };
  private seen: { u: Cruiser; kind: 'pit' | 'ram'; side: number; phase: Incoming['phase'] } | null = null;

  constructor(c: Chase) {
    this.c = c;
    this.probe = new PinProbe(c.ctx);
    this.rng = c.ctx.rng?.('police-takedown') ?? Math.random;
    this.road = {
      tracks: this.tracks,
      bodies: (u) => this.bodies(u as Cruiser),
      clear: (u, x, z) => this.open(u as Cruiser, x, z),
      along: (x, z, fx, fz) => {
        const s = c.h.onStreet(x, z, 3);
        if (!s) return null;
        const k = s.dx * fx + s.dz * fz < 0 ? -1 : 1;
        return [s.dx * k, s.dz * k];
      },
    };
    if (c.tac.bumper) c.tac.bumper.handover = this;
    if (c.tac.box) c.tac.box.handover = this;
    const ev = c.ctx.events;
    if (!ev?.on) return;
    ev.on('takedown:pitwarn', (e) => {
      const n = this.now;
      if (e.takedown === this.td && n instanceof Strike && n.u.v === e.by) n.pitwarn(e.flank === 'right' ? 1 : -1, e.seconds);
    });
    ev.on('takedown:escaped', (e) => { if (e.takedown === this.td && this.now instanceof Hem) this.now.escaped(this.target(e.target)); });
    ev.on('takedown:hit', (e) => { if (e.takedown === this.td) this.struck(e.kind === 'pit' ? 'pit' : 'ram', e.by, e.damage); });
    ev.on('takedown:pinned', (e) => { if (e.takedown === this.td) this.held('pin', e.by); });
    ev.on('takedown:boxed', (e) => { if (e.takedown === this.td) this.held('box', e.by); });
    ev.on('takedown:disabled', (e) => { if (e.takedown === this.td) this.disabled(e.cause, e.by); });
    ev.on('takedown:released', (e) => { if (e.takedown === this.td) this.release(); });
    ev.on('vehicle:exit', (e) => { if (this.car && e.vehicle === this.car) this.release(); });
    ev.on('vehicle:repaired', (e) => { if (e.vehicle === this.car) this.kept = null; });
  }

  get on() { return !!this.car; }
  get integrity() { return this.td ? this.td.integrity : this.kept?.integrity ?? 1; }
  wear(k: number) {
    const had = !!this.td, td = this.engage();
    if (!td) return;
    if (k < td.integrity) td.hurt((td.integrity - k) * ENGAGE.toughness);
    if (!had && !td.down) this.let();
  }
  get striker() { return this.now instanceof Strike && !this.now.done ? this.now.u : null; }
  holds(u: Unit) { return this.now instanceof Hem && this.now.has(u); }
  drop() {
    const n = this.now;
    if (!n) return;
    if (n.live && !(n instanceof Hem && n.caught) && n.units.some((u) => this.c.holder(u) === 'bait')) { this.mark('beaten bait'); this.pressure.beat(); }
    else if (n.phase !== 'after') this.pressure.lapse();
    this.end();
  }

  reset() {
    this.release(); this.pressure.reset();
    if (this.log.length) this.last = this.log;
    this.log = []; this.want = this.prev = null; this.told = false; this.score = this.crawled = this.think = 0;
  }
  lost() { this.end(); }
  found() { this.pressure.found(); }

  private get S() { return this.c.ctx.services; }
  private mark(s: string) { if (this.log.length < 100) this.log.push(`${this.c.ctx.time.toFixed(1)} ${s}`); }
  private say(u: Cruiser | null | undefined, lines: string[]) { this.c.radio(lines[this.n++ % lines.length], u); }
  private moment(kind: string, text?: string) { const p = this.S.player.position; this.c.ctx.events.emit('police:moment', { kind, at: [p.x, p.z] as XZ, text }); }
  private unit(v: Vehicle | null) { return v ? this.c.h.cars.find((k) => k.v === v) : undefined; }

  private adopt(v: Vehicle, stars: number) {
    const svc = this.S.takedown;
    if (!svc || svc.of(v)) return;
    this.car = v; this.kept = null; this.noPit = 0;
    sharedSpins.add(v);
    watchBumps(this.c.ctx, this.view);
    this.mark(`engage ${stars}`);
  }
  private release() {
    const v = this.car, td = this.td;
    this.end();
    this.td = null; this.car = null; this.kept = this.owed = null;
    if (!v) return;
    this.tracks.clear(); this.view.now = null;
    sharedSpins.delete(v);
    if (this.c.tac.bumper) watchBumps(this.c.ctx, this.c.tac.bumper as unknown as { now: Incoming | null });
    td?.release();
  }
  private engage() {
    const svc = this.S.takedown, v = this.car;
    if (this.td || !svc || !v || svc.of(v)) return this.td;
    this.foes.length = 0; this.stale = false; this.owed = null; this.alone = this.downFor = this.until = 0;
    this.td = svc.engage(v, { attackers: () => this.attackers(), tag: 'police', ...ENGAGE, holdEnds: true, wreckEnds: true });
    if (this.kept) resume(svc, this.td, this.kept, this.c.ctx.time, ENGAGE.toughness);
    this.kept = null;
    return this.td;
  }
  private let(keep = true) {
    const td = this.td, svc = this.S.takedown;
    if (!td) return;
    this.kept = keep && svc ? carry(svc, td, this.c.ctx.time) : null;
    this.td = null; this.owed = null; this.stale = false;
    td.release();
  }
  private tend() {
    const n = this.now, td = this.td;
    if (n && n.units.some((u) => n.armed(u))) {
      if (this.engage()) this.until = Math.max(this.until, this.c.ctx.time + TUNE.linger);
      else { this.mark('lapse taken'); this.pressure.lapse(); this.end(); }
    } else if (td && !td.down && td.state === 'free' && !this.owed && this.c.ctx.time >= this.until) this.let();
  }
  private attackers() {
    const out = this.foes, n = this.now;
    out.length = 0;
    if (!n || !this.td || this.c.h.wanted.searching) return out;
    for (const k of n.units) if (n.armed(k)) out.push(k.v);
    return out;
  }
  private end() {
    const n = this.now;
    if (!n) return;
    this.now = null;
    if (n instanceof Strike && n.pending && this.td) this.stale = true;
    for (const u of n.units) this.c.free(u, NAME);
    n.end();
  }

  private target(v: Vehicle): Target {
    const P = this.S.player, inp = this.c.ctx.input, q = this.q;
    q.x = v.position.x; q.z = v.position.z; q.vx = P.velocity.x; q.vz = P.velocity.z;
    q.hw = v.size.x / 2; q.hl = v.size.z / 2; q.yaw = v.yaw;
    q.steer = inp.axis('left', 'right');
    q.braking = inp.value('back') > 0.5 || !!v.handling?.handbrake;
    q.gas = inp.value('forward') > 0.5 || inp.value('back') > 0.5;
    q.boosting = !!v.handling?.boosting || (inp.held('sprint') && inp.value('forward') > 0.5);
    q.backing = inp.held('sprint') && inp.value('back') > 0.5;
    return q;
  }

  update(dt: number) {
    const c = this.c, h = c.h, w = h.wanted, L = c.level, v = c.car, P = this.pressure, E = c.tac.evasion;
    const ok = this.enabled && !!v && Number.isFinite(RULES[L]?.build) && !c.scripted && !heavy(v) && (c.allows('pit') || c.allows('ram') || c.allows('box'));
    if (this.car && (!ok || this.car !== v)) this.release();
    if (!ok) return;
    if (!this.car) { if (c.idle) return; this.adopt(v, L); }
    if (!this.car) return;
    const td = this.td;
    this.view.now = null;
    if (c.idle) { this.end(); this.tend(); return; }
    const q = this.target(v), sp = c.speed;

    let gap = Infinity, near = 0, any = Infinity;
    for (const k of h.cars) {
      if (k.mode !== 'chase' && k.mode !== 'parked') continue;
      const d = dist(k.d.x, k.d.z, q.x, q.z);
      if (d < any) any = d;
      if (k.mode !== 'chase' || !(k.sees || (h.seen && d < 15))) continue;
      if (d < TUNE.reach) near++;
      if (d < gap) gap = d;
    }
    if (td && this.owed && !td.down) this.charge(td);
    if (td?.down) { this.stall(v, dt, any); return; }

    if (h.seen) this.tracks.add(q.x, q.z);
    this.crawled = sp < 5 ? this.crawled + dt : 0;
    const share = E.share(L);
    if (share - this.score > 0.02 && !this.now) P.moved(share - this.score);
    this.score = share;

    const off = w.searching || !h.everSeen || E.off >= 0;
    const n = this.now;
    if (n) {
      const gone = n.units.some((u) => !this.usable(u) || c.holder(u) !== NAME);
      if (n.done) this.end();
      else if (off || gone || (c.belief.dark > 1.5 && n.phase !== 'hold')) { if (n.phase !== 'after') { this.mark('off'); P.lapse(); } this.end(); }
      else {
        if (n.live) this.intent.watch(q, dt);
        if (n instanceof Strike && n.kind === 'pit' && n.live && td?.pitReady?.by !== n.u.v) { this.noPit = this.c.ctx.time + TUNE.pitAgain; n.shaken(q); }
        n.tick(dt, q);
        if (n.done) this.end();
      }
    }
    this.tend();
    if (off) { P.tick(dt, 0, Infinity, 0); return; }
    P.tick(dt, L, gap, near, !!this.now);

    const B = c.tac.bumper, X = c.tac.box;
    if (B.want) { this.want = B.want; B.want = null; }
    if (X.want) { this.want = 'box'; X.want = false; }

    if (!this.told && L >= 3 && P.level > 0.6) {
      this.told = true;
      c.radio('All units, you are cleared for a takedown.');
      c.teach('takedown-build', 'Police are setting up takedowns. Watch for the warning and dodge', 3.5);
    }
    if (!this.now && ((P.due && B.rest <= 0) || this.want) && h.seen && (this.think -= dt) <= 0) { this.think = 0.25; this.begin(v, L); }
    this.show();
  }

  private usable(k: Cruiser) { return k.mode === 'chase' && k.v.kinematic !== false && !k.pulling && this.c.h.cars.includes(k); }
  private spare(k: Cruiser) {
    const t = this.c.tac, by = this.c.holder(k);
    return this.usable(k) && !k.d.shoved && !t.cuts.cut.has(k) && !t.cutoff.posts.has(k) && (!by || by === NAME || by === 'squad' || by === 'sweep');
  }
  private take(k: Cruiser) {
    if (!this.c.claim(k, NAME, RANK)) return false;
    this.c.release(k);
    return true;
  }

  private begin(v: Vehicle, L: number) {
    const c = this.c, h = c.h, q = this.q, sp = c.speed, P = this.pressure;
    const [fx, fz] = yawForward(v.yaw);
    const slow = this.want ? sp < 6 : this.crawled > 0.8;
    if (!slow && (sp < 9 || (q.vx * fx + q.vz * fz) / sp < 0.8)) return;
    const far = h.cars.filter((k) => this.spare(k) && dist(k.d.x, k.d.z, q.x, q.z) < (slow ? 22 : 55)), cars = slow ? far : far.filter((k) => dist(k.d.x, k.d.z, q.x, q.z) < 35);
    if (!cars.length) return;
    const al = (k: Cruiser) => (k.d.x - q.x) * fx + (k.d.z - q.z) * fz, lat = (k: Cruiser) => -(k.d.x - q.x) * fz + (k.d.z - q.z) * fx;
    const facing = (k: Cruiser) => { const [ux, uz] = yawForward(k.d.yaw), d = dist(k.d.x, k.d.z, q.x, q.z) || 1; return (ux * (q.x - k.d.x) + uz * (q.z - k.d.z)) / d; };
    const same = (k: Cruiser) => { const [ux, uz] = yawForward(k.d.yaw); return ux * fx + uz * fz; };
    const gap = (k: Cruiser) => dist(k.d.x, k.d.z, q.x, q.z);

    let striker: Cruiser | null = null, lead: Cruiser | null = null, mate: Cruiser | null = null, pinner: Cruiser | null = null, open: number[] = [];
    if (slow) {
      cars.sort((a, b) => gap(a) - gap(b));
      const reach = cars.filter((k) => facing(k) > 0.6 && this.open(k, q.x, q.z) && !jammed(k.d, q.x, q.z, this.bodies(k)));
      if (this.want ? this.want === 'pin' : P.mayHold(L) && c.allows('box')) pinner = reach.find((k) => this.probe.holds(v, k.v)) ?? null;
      lead = cars.find((k) => al(k) > q.hl * 1.2 && (reach.includes(k) || gap(k) < 9)) ?? null;
      mate = cars.find((k) => k !== lead && al(k) < q.hl * 0.5 && (reach.includes(k) || gap(k) < 9)) ?? null;
    } else {
      const back = cars.filter((k) => k.d.speed > 5 && al(k) < 3 && (al(k) > -6 ? same(k) > 0.8 : facing(k) > 0.6)).sort((a, b) => al(b) - al(a));
      striker = back[0] ?? null;
      const s = h.onStreet(q.x, q.z, 2), k0 = striker ?? cars[0];
      if (s && isStreet(s.edge.road) && Math.abs(s.dx * fx + s.dz * fz) > 0.85) {
        const r = roomBeside(s, q.x, q.z, fx, fz, k0.d.hw);
        r.left -= 1.6; r.right += 1.6;
        const busy = this.bodies(k0);
        open = sides(r, k0.d.hw + q.hw + 0.8).filter((o) => !busy.some((b) => {
          const [a, l] = [(b.x - q.x) * fx + (b.z - q.z) * fz, -(b.x - q.x) * fz + (b.z - q.z) * fx];
          return a > -12 && a < 30 && Math.abs(l - o * 3) < b.hw + 1.2;
        }));
        if (h.roads.ahead(s, s.dx * fx + s.dz * fz > 0, 50)) {
          const lined = far.filter((k) => same(k) > 0.8 && k.d.speed > 5 && Math.abs(lat(k)) < 10);
          const tail = lined.filter((k) => al(k) < 3).sort((a, b) => al(b) - al(a));
          lead = lined.find((k) => al(k) > 6 && al(k) < 30 && k.d.speed > sp * 0.5) ?? (open.length && tail[0] && al(tail[0]) > -25 ? tail.shift()! : null);
          mate = tail[0] ?? null;
        }
      }
    }
    const can = (m: 'pit' | 'ram' | 'box') => c.allows(m);
    const kind = this.want ?? choose(P, L, { speed: sp, striker: !!striker, room: open.length > 0, pair: !!lead && !!mate, wall: !!pinner, slow, last: this.prev, rested: c.ctx.time < this.noPit }, this.rng(), can);
    if (!kind) return;
    if ((kind === 'box' && !(lead && mate)) || (kind === 'pin' && !pinner) || ((kind === 'pit' || kind === 'ram') && !striker)) return;
    const u = (kind === 'box' ? lead : kind === 'pin' ? pinner : striker)!;
    const lean = lat(u);
    let side = open.length > 1 ? (lean < 0 ? -1 : 1) : open[0] ?? (lean < 0 ? -1 : 1);
    if (kind === 'box' && !slow && al(u) > 0 && open.length === 1) side = -open[0];
    if (!this.take(u)) return;
    if (kind === 'box' && !this.take(mate!)) { c.free(u, NAME); return; }
    if (this.stale) this.let();
    this.want = null; this.prev = kind;
    const K = PRESSURE[L], rules = { warn: P.warn(L) + (slow ? 0.4 : 0), turn: P.turn(L), brake: P.brake(L), top: K.top, accel: K.accel, wheel: P.wheel(L) };
    const ev = {
      warn: () => this.warned(u, kind),
      beaten: (how: Dodge) => this.beat(u, how),
      lapsed: (why: string) => { this.mark(`lapse ${why}`); P.lapse(); },
    };
    this.mark(`${kind}${slow ? ' still' : ''} ${gap(u).toFixed(0)}`);
    if (kind === 'box' || kind === 'pin') this.now = new Hem(kind, u, kind === 'box' ? mate : null, side, slow, rules, ev);
    else this.now = new Strike(kind, u, side, rules, ev, kind === 'ram' && open.length > 0 && L >= 3 && this.rng() < 0.7);
  }

  private warned(u: Cruiser, kind: Move) {
    this.mark('warn'); this.intent.start();
    const tactic: Tactic = kind === 'pin' ? 'box' : kind;
    this.c.ctx.events.emit('police:tactic', { tactic, at: [u.d.x, u.d.z] });
    if (kind !== 'pit') {
      this.S.audio?.play('siren_chirp', { at: u.v.position, volume: 0.9 });
      this.c.cue('warn', 0.8);
    }
    this.say(u, GO[kind]);
    this.moment('takedown-warn', kind);
    if (kind === 'ram') this.c.teach('takedown-dodge', 'Swerve hard or brake hard to dodge a takedown', 3);
  }

  private beat(u: Cruiser, how: Dodge) {
    const c = this.c, L = c.level;
    if (!this.intent.meant(how)) {
      this.mark(`spoiled ${how}`); this.pressure.lapse(TUNE.rest);
      return;
    }
    this.mark(`beaten ${how}`);
    this.pressure.beat();
    c.quiet(TUNE.quiet);
    c.radio(BEATEN[how], u);
    if (this.now instanceof Strike) this.S.audio?.play('screech', { at: u.v.position, volume: 0.5 });
    c.credit(CREDIT[how], RULES[L].credit);
    this.score = c.tac.evasion.share(L);
    this.moment('takedown-beaten', how);
  }

  private struck(kind: 'pit' | 'ram', by: Vehicle | null, damage: number) {
    const n = this.now, now = this.c.ctx.time;
    this.mark(`hit ${kind} ${damage.toFixed(2)}`);
    if (kind === 'pit') { this.noPit = now + TUNE.pitRest; this.stale = false; }
    this.until = Math.max(this.until, now + TUNE.after);
    if (n instanceof Strike && n.lining) { n.landed(); return; }
    if (!(n instanceof Strike) || !n.live) return;
    n.landed();
    this.c.tac.evasion.shaken(kind === 'pit' ? 3 : 1.5);
    const L = this.c.level, was = this.td!.integrity, left = this.pressure.worn(L, kind, was);
    if (left < was) this.owed = { left, kind, by };
    this.pressure.land(L, left);
    this.moment('takedown', kind);
    this.say(this.unit(by), HIT[kind]);
  }

  private charge(td: Takedown) {
    const o = this.owed!;
    this.owed = null;
    if (o.left <= 0) td.finish(o.kind === 'pit' ? 'pit' : 'wreck', o.by);
    else if (td.integrity > o.left) td.hurt((td.integrity - o.left) * ENGAGE.toughness, o.by);
  }

  private held(kind: 'pin' | 'box', by: Vehicle | null) {
    const n = this.now;
    if (!(n instanceof Hem)) return;
    this.mark(`held ${kind}`);
    n.landed();
    this.say(this.unit(by), ['Suspect vehicle is stopped. Moving in.', 'Got {him} boxed up. Nobody is going anywhere.']);
    this.moment('takedown', kind);
  }

  private disabled(cause: string, by: Vehicle | null) {
    this.mark(`down ${cause}`);
    this.cap = this.c.speed; this.downFor = 0;
    if (this.now instanceof Hem && this.now.caught) return;
    this.end();
    this.say(this.unit(by), ['{His} engine is toast. Moving in.', 'Suspect vehicle disabled.']);
    this.moment('takedown-down', cause);
  }

  private stall(v: Vehicle, dt: number, gap: number) {
    const c = this.c, n = this.now;
    this.downFor += dt;
    if (n && (n.done || n.units.some((u) => !this.usable(u) || c.holder(u) !== NAME))) this.end();
    this.alone = gap > 30 || c.h.wanted.searching ? this.alone + dt : 0;
    if (this.alone > 5 || (this.downFor > 10 && (this.td!.cause === 'pin' || this.td!.cause === 'box'))) { this.end(); this.let(false); this.alone = this.noPit = 0; this.pressure.lapse(4); return; }
    c.tac.evasion.shaken(1);
    this.cap = Math.max(0, this.cap - TUNE.stall * dt);
    slow(v, this.cap, 20 * dt);
  }

  grip(fill: number) {
    const td = this.td, n = this.now;
    if (!this.car || this.c.car !== this.car) return fill;
    if (td?.down) {
      if (this.alone > 0) return fill;
      if (this.cap >= 2) return Math.max(fill, 1e-6);
      return Math.max(fill, td.cause === 'pin' || td.cause === 'box' ? TUNE.grip : TUNE.gripDown);
    }
    return n instanceof Hem && n.live && (td?.holdKind || n.phase !== 'hold' || n.t < 1.5) ? 0 : fill;
  }
  braced(k: Cruiser) { return !!this.now && this.now.has(k) && this.now.phase !== 'close' && this.now.phase !== 'after'; }
  steer(k: Cruiser, dt: number) {
    const n = this.now;
    if (!n || !this.car || !n.has(k)) return false;
    return n.drive(k, dt, this.target(this.car), this.road);
  }

  private bodies(k: Cruiser) {
    const v = this.car;
    const cars = this.c.h.cars;
    return this.c.h.bodies(k, true).filter((b) => (!v || b.x !== v.position.x || b.z !== v.position.z) && !cars.some((o) => o.v.position.x === b.x && o.v.position.z === b.z));
  }
  private open(k: Cruiser, x: number, z: number) {
    const h = this.c.h, d = k.d;
    if (!h.obs.clear(d.x, d.z, x, z, d.hw * 0.8, false)) return false;
    const l = dist(d.x, d.z, x, z);
    return l < 1 || !!h.onStreet(x, z, 1.5) || !d.probe?.((x - d.x) / l, (z - d.z) / l, Math.min(l, 8) + d.hl);
  }

  private show() {
    const c = this.c, n = this.now, hold = this.td?.hold ?? 0, P = this.pressure;
    if (n instanceof Strike && n.phase !== 'after') {
      const phase = n.phase === 'close' ? 'close' : n.phase === 'warn' ? 'hold' : 'strike', side = n.kind === 'pit' || n.swipe ? n.side : 0;
      let s = this.seen;
      if (!s || s.u !== n.u) s = this.seen = { u: n.u, kind: n.kind, side, phase };
      s.side = side; s.phase = phase;
      this.view.now = s;
    } else this.seen = null;
    if (n?.live) {
      let kind: GaugeThreat, side = n.out, fuse = n.fuse, text: string;
      if (n instanceof Hem) {
        fuse = hold > 0 ? 1 - hold : n.phase === 'warn' ? n.fuse : 1;
        if (n.caught) return;
        if (n.still) { kind = 'pinned'; side = 0; text = n.kind === 'pin' ? 'They are pinning you! Drive off or boost' : 'Boxing you in! Drive off or boost'; }
        else if (n.phase === 'hold') { kind = 'pinned'; side = 0; text = 'Boxed in! Boost to break out'; }
        else { kind = 'box'; text = `Boxed in! Steer ${way(side)} or boost`; }
      } else if (n.kind === 'pit') { kind = 'pit'; text = 'PIT incoming! Swerve or brake'; }
      else { kind = 'ram'; text = `Bump coming! Steer ${way(side)} or brake`; }
      c.warn({ kind, side, fuse: clamp(fuse, 0, 1), text });
    } else if (P.calm > 0 && !c.status.help) c.help('They are regrouping. Go!');
  }
}
