import { clamp } from '../../../packs/jobs/rules.ts';
import { MARSHAL, type Host, type Spot } from '../api.ts';
import { any, PURPLE, Raid, type Plan, type Raider, type Spec } from './kit.ts';

const TAUNTS = ['Beep beep! Coming through!', 'Your float needs more purple!', 'We practiced this in a parking lot!', 'Kazoo formation, go go go!'];
const WAVES = 3;

export class Swarm extends Raid {
  private wave = 0; private waiting: Raider | null = null; private total = 0; private last = 0;
  constructor(h: Host, spot: Spot<Plan>) { super(h, spot, 0.56); }

  private spec(i: number, lane: number, nerve: number, boss = false): Spec | null {
    const f = this.nth(i);
    return f ? { ride: 'raiderScooter', f, nerve, lane, lead: i % 2 ? -2 : 3, duck: 1.4, honk: 0.75, box: 1.1, reach: this.k(32, 26), label: boss ? 'Scooter captain' : 'Scooter raider' } : null;
  }
  override prepare() {
    const t = this.spot.data.enter, s = this.spec(0, 1, 2, true);
    if (t && s) { this.waiting = this.lurk(s, t, 60); if (this.waiting) this.wear(this.waiting, 'balloons', 0.4, 0.7, 0.8); }
  }
  private launch() {
    this.wave++; this.last = this.t;
    const side = this.away(), hard = this.h.level >= 6 ? 1 : 0;
    const add = (g: Raider | null) => { if (g) { this.total++; g.top = 21; g.struck = (how) => { if (how !== 'box') g.charge = 0; }; } return g; };
    if (this.wave === 1) {
      add(this.behind(this.spec(0, side, 2)!, 30));
      add(this.behind(this.spec(1, -side, 1 + hard)!, 36));
    } else if (this.wave === 2) {
      add(this.behind(this.spec(-1, side, 1)!, 30));
      add(this.behind(this.spec(0, -side, 1 + hard)!, 36));
      this.sh.alarm('More scooters!', 'Another wave from behind', 'horn_moped');
      this.taunt(TAUNTS);
    } else {
      const g = add(this.send(this.spec(0, side, 2, true)!, this.waiting, 30));
      if (g && g !== this.waiting) this.wear(g, 'balloons', 0.4, 0.7, 0.8);
      this.sh.alarm('Scooter captain!', g?.state === 'in' ? 'Coming out of a side street' : 'Closing in from behind', 'horn_double');
      this.sh.chat(MARSHAL, 'Here comes their captain. That’s a shower curtain, not a cape.', 0);
    }
  }
  open() {
    this.launch();
    if (!this.total) return false;
    this.sh.alarm('Scooter raid!', 'Raiders coming up from behind', 'notify');
    this.toot(this.active[0].at);
    this.sh.say(MARSHAL, this.h.tags.has('pranks-foiled') ? 'Scooters on our tail! They brought friends this time.' : 'Kazoo scooters behind us! Keep them off the floats!');
    return true;
  }
  step(dt: number) {
    const live = this.active.length, since = this.t - this.last;
    if (this.wave < WAVES && (since > 8 || (!live && since > 4) || (live === 1 && since > 5.5))) {
      if (this.line().length) this.launch(); else this.wave = WAVES;
    }
    const rate = this.k(0.02, 0.021);
    for (const g of this.active) {
      if (!this.retarget(g)) continue;
      g.station(dt, Math.sin(this.t * 0.9 + g.max + g.lane) * 3);
      if (!g.set || g.duck > 0 || g.boxed > 0.3) continue;
      g.charge = Math.min(1, g.charge + dt / this.k(1.2, 0.8));
      if (g.charge < 1) continue;
      this.hurt(g.f, rate * dt, 'Scooters pestering the float!');
      if (g.cool <= 0) { g.cool = 0.8; this.spray(g.at, g.f.at); this.sh.sound('spray', 0.35, g.r.v.position, 1.3); }
      if ((g.n += dt) > 8) g.leave(false);
    }
    if (this.wave >= WAVES && (!this.active.length || (this.harm >= 1 && this.t > 20))) this.timeUp();
  }
  timeUp() {
    const share = this.total ? this.hows.length / this.total : 0;
    if (share >= 0.5 && this.harm < 0.85) {
      const s = this.harm < 0.2 && share === 1 ? 1 : clamp(0.45 + 0.55 * share - this.harm * 0.5, 0.4, 0.95);
      this.finish(s, share === 1 ? 'Scooter raid smashed!' : 'Raid mostly stopped', this.mostly, any(['They scooted. Aggressively, but away.', 'Somebody check on that cape. Actually, don’t.'], this.h.rng));
    } else this.finish(0.1 + share * 0.3, 'The scooters ran riot', 'The floats took a pestering', 'Outmaneuvered by people on scooters. That’s going in no report.');
  }
  goal() { return 'Drive the scooter raiders off the floats'; }
  hint() { return this.active.length ? 'Get close · fire [Fire], honk [H] or box them in' : 'More scooters on the way · stay with the floats'; }
  bar() {
    const left = this.active.length;
    return { label: 'Scooter raid', value: clamp((this.wave - 1 + (left ? 0.4 : 1)) / WAVES), color: PURPLE, text: `Wave ${this.wave}/${WAVES}${left ? ` · ${left} riding` : ''}` };
  }
}
