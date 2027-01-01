import { BAD, WARN } from '../../../packs/jobs/panel.ts';
import { clamp } from '../../../packs/jobs/rules.ts';
import type { PilotHint } from '../../job.ts';
import { GOLD, MARSHAL, type Float, type Host, type Rail, type Spot } from '../api.ts';
import { any, cap, CAP, FOE, PURPLE, Raid, type Plan, type Raider, type Spec } from './kit.ts';

interface Crew { g: Raider; front: boolean; state: 'armed' | 'saved' | 'struck' }

export class Pincer extends Raid {
  private crews: Crew[] = []; private waiting: Raider | null = null;
  private held?: { f: Float; r: Rail }; private fuse = -1; private burn = 10; private after = 0; private scouts: Raider[] = []; private launched = false; private since = 0; private turned = false;
  constructor(h: Host, spot: Spot<Plan>) { super(h, spot, 0.6); this.burn = this.k(11, 9); }

  private spec(f: Float, front: boolean): Spec {
    return { ride: front ? 'raiderVan' : 'raiderCar', f, nerve: 3, lane: front ? 1 : -1, lead: front ? 2 : -3, duck: 1.3, honk: 0.75, box: 1.1, reach: 22, label: front ? 'Topper smashers' : 'Goo crew', weight: 3 };
  }
  override prepare() {
    const f = this.nth(0), t = this.spot.data.enter;
    if (f && t) this.waiting = this.lurk(this.spec(f, true), t, 55);
  }
  override sOf(f: Float) { return this.held?.f === f ? this.held.r.s : f.s; }
  override keeps(f: Float) { return this.held?.f === f; }

  open() {
    const l = this.line();
    if (!l.length) return false;
    const side = this.away();
    [l[0], l[l.length - 1]].forEach((f, i) => {
      const g = this.behind({ ride: 'raiderScooter', f, nerve: 1, duck: 1.5, lane: i ? -side : side, label: 'Scout', weight: 1, honk: 1 }, 26 + i * 8);
      if (g) { g.top = 22; this.scouts.push(g); }
    });
    if (!this.scouts.length && !this.launch()) return false;
    this.sh.alarm('Pincer attack!', 'Scouts marking both ends of the parade', 'notify');
    this.sh.say(MARSHAL, 'Kazoo scouts at both ends! That means a pincer. Get ready to choose!');
    return true;
  }
  private launch() {
    this.launched = true;
    const l = this.line();
    if (!l.length) return false;
    const front = l[0], rear = l[l.length - 1];
    const a = this.send(this.spec(front, true), this.waiting, 28);
    if (a) { a.lane = this.away(); a.top = 22; this.crews.push({ g: a, front: true, state: 'armed' }); }
    if (rear !== front || !a) {
      const b = this.behind({ ...this.spec(rear, !a), lane: -(a?.lane ?? 1) }, 26);
      if (b) { b.top = 22; this.crews.push({ g: b, front: !a, state: 'armed' }); }
    }
    for (const c of this.crews) {
      c.g.hold = true;
      c.g.beaten = () => { c.state = 'saved'; if (!c.front) this.release(); this.sh.cheerUp(c.front ? 'Front float saved!' : 'Rear float saved!', this.armed.length ? 'Now the other one!' : ''); };
      c.g.struck = (how) => { if (how !== 'box' && this.fuse >= 0) c.g.charge = Math.max(0, c.g.charge - 0.06); };
    }
    return this.crews.length > 0;
  }
  override suits() { return false; }
  private get armed() { return this.crews.filter((c) => c.state === 'armed'); }

  private drag(f: Float) {
    if (this.held || this.line().length < 3 || f === this.h.lead || f.speed < 3) return;
    const r = this.h.borrow(f, this.h.path);
    if (r) { r.cruise = f.speed; this.held = { f, r }; }
  }
  private release() { if (this.held) { const f = this.held.f; this.held = undefined; if (!f.out) this.h.rejoin(f); } }

  private strike(c: Crew) {
    const g = c.g, f = g.f;
    c.state = 'struck';
    this.hurt(f, 0.26, c.front ? 'Topper smashed off!' : 'Rear float ambushed!');
    if (c.front && !f.bare) this.h.knock(f, this.h.on(this.sOf(f) + 16, -g.lane * 3).at);
    else this.h.prank(f, true);
    this.puff(f.at, undefined, 120, 3);
    g.leave(false);
    if (!c.front) this.release();
  }

  step(dt: number) {
    if (this.held) {
      const { f, r } = this.held, l = this.line(), tail = l[l.length - 1];
      if (f.out || !tail) this.release();
      else r.cruise = tail.s - r.s < 42 ? Math.max(2, tail.speed * 0.3) : tail.speed;
    }
    for (const sc of this.scouts) if (sc.live && this.retarget(sc)) {
      sc.station(dt);
      if (sc.set && sc.duck <= 0) { this.hurt(sc.f, 0.008 * dt); if (sc.cool <= 0) { sc.cool = 1; this.spray(sc.at, sc.f.at); } }
    }
    if (!this.launched) {
      if (this.t > 7 || (this.t > 5.5 && !this.scouts.some((g) => g.live))) {
        if (!this.launch()) { this.timeUp(); return; }
        this.since = this.t;
        this.toot(this.crews[0].g.at);
      }
      return;
    }
    for (const c of this.armed) {
      const g = c.g;
      if (g.f.out || (g.f.away && !this.keeps(g.f))) {
        const other = this.crews.find((q) => q !== c)?.g.f, l = this.line().filter((f) => f !== other);
        const f = c.front ? l[0] : l[l.length - 1];
        if (!f) { c.state = g.f.out ? 'struck' : 'saved'; g.leave(false); continue; }
        g.f = f;
      }
      g.station(dt);
      if (!c.front && g.arrived && this.crews.length > 1) this.drag(g.f);
      if (this.fuse < 0) continue;
      g.charge += dt / this.burn;
      if (g.cool <= 0) { g.cool = 0.6; this.spray(g.at, g.f.at, c.front ? GOLD : undefined, 14 + Math.round(30 * g.charge), 2.2); }
      if (g.charge >= 1) this.strike(c);
    }
    const armed = this.armed;
    if (this.fuse < 0 && armed.length && ((armed.every((c) => c.g.set) && this.t - this.since > 4) || this.t - this.since > 7)) {
      this.fuse = this.t; this.burn = Math.min(this.burn, CAP - 1.5 - this.t);
      for (const sc of this.scouts) sc.leave(false);
      for (const c of armed) c.g.hold = false;
      this.sh.alarm(armed.length > 1 ? 'Pick a float!' : 'Stop them!', armed.length > 1 ? 'Both crews strike at once · get in close' : cap(armed[0].g.f.name), 'buzzer');
      this.sh.say(FOE, any(['Eeny, meeny, miny... both!', 'Can’t be in two places at once, can you?'], this.h.rng));
    }
    if (!armed.length && (this.after += dt) > 0.8) this.timeUp();
  }

  timeUp() {
    for (const c of this.armed) if (this.fuse >= 0 && c.g.charge > 0.6) this.strike(c); else c.state = 'saved';
    this.release();
    const saved = this.crews.filter((c) => c.state === 'saved').length, n = this.crews.length;
    if (!n) { this.finish(0.8, 'Pincer fizzled', this.mostly, 'All scouts, no pincer. Typical.'); return; }
    if (saved === n) this.finish(1, n > 1 ? 'Both floats saved!' : 'Ambush broken!', this.mostly, 'Two places at once! Are you twins? Tell me later.');
    else if (saved > 0) {
      const c = this.crews.find((q) => q.state === 'saved')!;
      this.finish(0.65, c.front ? 'You saved the front' : 'You saved the rear', c.front ? 'The rear float took the hit' : 'The front float took the hit', 'Tough call. I’d have made the same one. Probably.');
    } else this.finish(0.1, 'Caught in the pincer', 'Both ends of the parade got hit', 'They came from the front AND the back. Classic pincer. I read about those.');
  }
  override close() { this.release(); }

  private focusCrew() {
    const g = this.pick((q) => (this.scouts.includes(q) ? 500 : q.d));
    return this.crews.find((c) => c.g === g && c.state === 'armed');
  }
  goal() {
    const a = this.armed;
    if (!this.launched) return 'Drive off the scouts before the pincer';
    if (a.length > 1) return this.fuse < 0 ? 'Raiders are splitting across two floats' : 'Choose: save the front float or the rear';
    return a.length ? `Save ${a[0].g.f.name}` : 'Regroup with the parade';
  }
  hint() {
    const a = this.armed;
    if (!this.launched) return 'Fire [Fire] or honk [H] at the scouts';
    if (!a.length) return '';
    if (this.fuse < 0) return 'Front crew wants the topper, rear crew brings goo · pick your spot';
    const what = a.length > 1 ? 'Get in close to either crew' : 'Get in close';
    return `${what} · fire [Fire], honk [H] or box them in`;
  }
  override target() { return (this.focusCrew()?.g ?? this.armed[0]?.g ?? this.active[0])?.at; }
  override paint() {
    for (const c of this.armed) this.sh.beacon(c.g, c.g.at, 5, this.fuse >= 0 ? BAD : PURPLE, c.front ? 'collectibles' : 'cross', true);
    for (const g of this.scouts) if (g.live) this.flag(g, !this.launched);
  }
  bar() {
    const a = this.armed;
    if (this.launched && !a.length) return undefined;
    if (this.fuse < 0) return { label: 'Pincer', value: 1, color: PURPLE, text: 'Crews closing in' };
    const k = Math.max(...a.map((c) => c.g.charge));
    return { label: 'Pincer strikes in', value: clamp(1 - k), color: k > 0.6 ? BAD : WARN, text: `${Math.ceil((1 - k) * this.burn)} s`, urgent: k > 0.5 };
  }
  override pilot(): PilotHint {
    const c = this.focusCrew();
    if (!c) return super.pilot();
    const g = c.g, s = this.sOf(g.f), keys = this.keys(g);
    if (s < this.h.pos - 40 || (this.turned && s < this.h.pos - 8)) { this.turned = true; return this.h.drive(g.at, { keep: 12, cruise: 20, keys }); }
    this.turned = false;
    return this.escort(s + g.lead + 8, Math.max(g.f.speed, 3), -g.lane * 3.4, keys);
  }
}
