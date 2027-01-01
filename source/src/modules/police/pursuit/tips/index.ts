import { suspectGender } from '../../people-cops/persona.ts';
import type { XZ } from '../../../../core/data.ts';
import type { Ped } from '../../../pedestrians/api.ts';
import type {} from '../../../world/api.ts';
import type { Callers, PhoneCall } from '../../api.ts';
import { dist } from '../../nav.ts';
import { channel } from '../../nhome/channel.ts';
import type { Cruiser } from '../../tactics/host.ts';
import type { Chase, ChaseMark, Layer, MakeLayer } from '../api.ts';
import { Dispatch, said } from './lines.ts';
import { Response } from './respond.ts';
import { garbled, reachOf, reckless, TIPS, type Cause } from './rules.ts';

interface Call {
  cause: Cause; car: boolean; reach: number;
  ped: Ped; from: XZ; line: PhoneCall | null; others: Ped[];
  t: number; len: number; waited: number;
  at: XZ; vel: XZ;
  off?: () => void;
}

export class Tips implements Layer {
  readonly name = 'tips';
  call: Call | null = null;
  count = 0;
  private c: Chase;
  private rng: () => number;
  private desk: Dispatch;
  private answer: Response;
  private crowd: Callers | null = null;
  private beat = 0;
  private since = 0;
  private stir = 0;
  private next = 0;
  private crashAt = -99;
  private came: XZ = [0, 0];
  private cameAt = -99;
  private mark: ChaseMark | null = null;
  private markUntil = 0;

  constructor(c: Chase) {
    this.c = c; this.rng = c.ctx.rng('police-tips'); this.desk = new Dispatch(c.ctx.rng('police-tips-radio'));
    this.answer = new Response(c, c.ctx.rng('police-tips-answer'));
    const ev = c.ctx.events, S = c.ctx.services;
    ev.on('vehicle:crash', (e) => {
      const me = S.player?.vehicle;
      if (!me || (e.vehicle !== me && e.other !== me) || e.force < TIPS.crash) return;
      const o = e.vehicle === me ? e.other : e.vehicle;
      if (o && o.driver === 'ai' && Math.hypot(...this.heading()) < 4) return;
      this.crashAt = c.ctx.time;
    });
    ev.on('ped:hit', (e) => {
      if (!e.byPlayer) return;
      if (c.car && (e.cause ?? 'vehicle') === 'vehicle') this.crashAt = c.ctx.time;
      else if (this.call && e.ped === this.call.ped && e.cause === 'punch') { this.close(); this.next = this.now + TIPS.retry; c.toast('You cut off the call', 2); }
    });
    ev.on('world:prop-broken', (e) => { if (e.vehicle && e.vehicle === c.car && e.speed > TIPS.wild) this.crashAt = c.ctx.time; });
    ev.on('interior:enter', () => { this.close(); this.answer.clear(); });
    ev.on('activity:start', () => this.close());
  }

  private get now() { return this.c.ctx.time; }
  private get P() { return this.c.ctx.services.player; }

  reset() {
    this.close(); this.answer.clear(); this.count = 0; this.next = 0; this.crashAt = this.cameAt = -99; this.mark = null; this.since = this.stir = this.beat = 0;
  }
  lost() { this.since = this.stir = 0; }
  found() { this.close(); this.answer.clear(); this.mark = null; }

  update(dt: number) {
    const c = this.c, w = c.h.wanted;
    if (!w.searching || c.level < TIPS.from) return;
    if (c.idle || c.scripted || c.h.seen) { this.close(); this.answer.clear(); this.mark = null; return; }
    this.since += dt; this.answer.tick(dt);
    if (this.mark && this.now < this.markUntil) c.marks.push(this.mark);
    const k = this.call;
    if (k) this.hold(k, dt);
    if ((this.beat -= dt) > 0) { if (this.call && this.call.t >= this.call.len) this.finish(this.call); return; }
    this.beat = TIPS.beat;
    const sp = c.speed;
    if (sp >= Math.hypot(...this.came) || this.now - this.cameAt > 1) { this.came = [this.P.velocity.x, this.P.velocity.z]; this.cameAt = this.now; }
    if (this.call) { this.watch(this.call); if (this.call.t >= this.call.len) this.finish(this.call); return; }
    if (this.since < TIPS.grace || this.now < this.next || this.count >= (TIPS.most[c.level] ?? 0)) { this.stir = 0; return; }
    const cause = this.exposed() ? this.cause(sp) : null;
    if (!cause) { this.stir = Math.max(0, this.stir - TIPS.beat); return; }
    this.stir = cause === 'crash' ? TIPS.notice : this.stir + TIPS.beat;
    if (this.stir >= TIPS.notice - 1e-6) this.dial(cause);
  }

  steer(u: Cruiser, dt: number) { return this.answer.steer(u, dt); }

  private heading(): XZ { return this.now - this.cameAt <= 1.5 ? this.came : [this.P.velocity.x, this.P.velocity.z]; }

  private exposed() {
    const c = this.c, t = c.tac, p = this.P;
    if ((p.mode !== 'foot' && p.mode !== 'drive') || p.dead || !c.h.canReport()) return false;
    if (t.disguised || t.cover >= 0.7 || t.respray?.busy || t.deck?.tucked || t.veil?.crouched || t.refuge?.kind === 'garage') return false;
    return c.cover.hidden < TIPS.hidden;
  }

  private cause(sp: number): Cause | null {
    const c = this.c, v = c.car, p = this.P, { x, z } = p.position;
    if (v) {
      if (this.now - this.crashAt < TIPS.echo) return 'crash';
      if (sp < TIPS.wild) return null;
      const hit = c.ctx.geo?.nearestRoad(x, z, 30), s = hit ? null : c.h.roads.snap(x, z, 30);
      const road = hit?.road ?? s?.edge.road, d = hit ?? s;
      const off = road && d ? d.dist - road.width / 2 : c.tac.refuge ? 0 : 99;
      const wrong = !!road?.oneway && !!d && off < 0 && (d.dx * p.velocity.x + d.dz * p.velocity.z) / sp < -0.7;
      return reckless({ speed: sp, limit: road?.speedLimit ?? 0, drift: v.handling?.drift ?? 0, off: c.tac.refuge ? 0 : off, wrong });
    }
    const board = (c.ctx.services as { skate?: { riding: boolean } }).skate?.riding;
    if (p.mode === 'drive' || board) return sp > TIPS.ride ? 'ride' : null;
    return sp > Math.min(c.h.sprint, 7.5) * TIPS.sprint ? 'sprint' : null;
  }

  private dial(cause: Cause) {
    const c = this.c, h = c.h, S = c.ctx.services, { x, y, z } = this.P.position, car = !!c.car;
    const len = TIPS.delay[0] + this.rng() * (TIPS.delay[1] - TIPS.delay[0]);
    if (c.status.left < len + TIPS.spare || dist(x, z, h.known[0], h.known[1]) < (car ? TIPS.news.car : TIPS.news.foot)) return;
    const reach = reachOf(cause, c.cover.hidden, S.env?.night ?? 0);
    if (!this.crowd) { const ask: { callers?: Callers } = {}; c.ctx.events.emit('police:callers', ask); this.crowd = ask.callers ?? null; }
    const vel = cause === 'crash' ? this.heading() : ([this.P.velocity.x, this.P.velocity.z] as XZ), sp = Math.hypot(...vel) || 1;
    const near: { ped: Ped; cost: number }[] = [];
    for (const ped of S.pedestrians?.near(x, z, reach) ?? []) {
      const q = ped.position;
      if (Math.abs(q.y - y) > 4) continue;
      let cost = 0;
      if (this.crowd) { if (!this.crowd.present(ped)) continue; cost = this.crowd.cost(ped); if (cost >= 30) continue; }
      else if (ped.state === 'down' || ped.state === 'hit') continue;
      const d = dist(q.x, q.z, x, z) || 1, ahead = ((q.x - x) * vel[0] + (q.z - z) * vel[1]) / (d * sp);
      near.push({ ped, cost: cost + d - ahead * reach * 0.4 });
    }
    near.sort((a, b) => a.cost - b.cost);
    const [ped, ...others] = near.slice(0, 5).map((n) => n.ped).filter((n) => h.obs.sees(n.position.x, n.position.z, x, z));
    if (!ped) return;
    const k: Call = this.call = { cause, car, reach, ped, from: [ped.position.x, ped.position.z], line: this.crowd?.open(ped, len, said(cause, this.rng, suspectGender(this.c.ctx.services))) ?? null, others, t: 0, len, waited: 0, at: [x, z], vel: [vel[0], vel[1]] };
    k.off = S.hud?.addMarker({ id: 'police:tipster', at: () => k.from, kind: 'witness', icon: 'bell', color: '#e5484d', label: 'Calling the police' });
    this.stir = 0; this.crashAt = -99;
    c.toast(car ? 'A bystander is calling in your car!' : 'A bystander saw you running and is calling it in!', len);
    c.cue('warn', 0.4);
    c.ctx.events.emit('police:moment', { kind: 'calling', at: k.from, text: cause });
  }

  private hold(k: Call, dt: number) {
    const s = k.line?.keep(dt) ?? 'on';
    if (s === 'gone') k.line = null;
    else k.from = [k.ped.position.x, k.ped.position.z];
    k.t += dt;
    if (s !== 'wait' || (k.waited += dt) < TIPS.patience) return;
    k.line?.end(); k.line = null; k.waited = 0;
    const o = k.others.find((n) => this.crowd!.present(n) && this.crowd!.cost(n) < 30);
    if (!o) return;
    k.others.splice(k.others.indexOf(o), 1);
    k.ped = o; k.from = [o.position.x, o.position.z]; k.line = this.crowd!.open(o, k.len - k.t, said(k.cause, this.rng, suspectGender(this.c.ctx.services)));
  }

  private watch(k: Call) {
    if (!this.exposed() || !!this.c.car !== k.car) return;
    const { x, z } = this.P.position, r = k.reach * TIPS.follow * (1 - this.c.cover.hidden);
    if (dist(k.from[0], k.from[1], x, z) > r || !this.c.h.obs.sees(k.from[0], k.from[1], x, z)) return;
    k.at = [x, z];
    if (this.c.speed > 2) k.vel = [this.P.velocity.x, this.P.velocity.z];
  }

  private finish(k: Call) {
    const c = this.c, h = c.h, g = garbled(k.at, k.vel, k.car, this.rng);
    this.close(2);
    let at = g.at;
    if (k.car) { const s = h.onStreet(at[0], at[1], 12); if (s && h.onStreet(k.at[0], k.at[1], 3)) at = [s.x, s.z]; }
    else at = h.obs.nearestFree(at[0], at[1], 0.5, 10);
    if (!h.obs.sees(k.at[0], k.at[1], at[0], at[1])) at = k.at;
    c.tip(at, g.vel);
    if (h.known !== at) return;
    this.count++; this.next = this.now + TIPS.gap;
    h.wanted.escape = Math.max(0, h.wanted.escape - TIPS.setback);
    for (const u of h.cars) if (u.mode === 'search' && !c.holder(u)) u.d.setPath([]);
    this.answer.send(at, g.vel, k.car);
    this.mark = { kind: 'tip', at, label: 'Tip-off' }; this.markUntil = this.now + TIPS.marked;
    c.marks.push(this.mark);
    c.radio(this.desk.line(k.cause, k.car, channel(h).moment(), this.now));
    c.teach('tips', k.car ? 'Reckless driving gets reported. Ease off near people' : 'Sprinting past people gets reported. Slow to a jog', 4);
  }

  private close(linger = 0) {
    const k = this.call;
    if (!k) return;
    this.call = null; k.line?.end(linger); k.off?.();
  }
}

export const make: MakeLayer = (c) => new Tips(c);
