import type { XZ } from '../../../../core/data.ts';
import type { Markers } from '../../fx.ts';
import { dist } from '../../graph.ts';
import { COOL } from '../../packs/jobs/panel.ts';
import { local } from '../../packs/jobs/roads.ts';
import { pick } from '../../sites.ts';
import type { Folk, Place, Run } from './contract.ts';
import { friendLook } from './people.ts';

const ASKS = [
  'My friends outside {p} don’t believe you got the car. Cruise past and honk?',
  'The group chat is gathered by {p}. Give them a victory drive-by if you like.',
  'Half my floor is hanging out at {p}. Parade the car past them?',
];
const THANKS = ['Did you hear them? Legendary.', 'That drive-by is going in the yearbook.', 'They lost their minds. Worth every cent.'];

export class Encore {
  private r: Run; private p: Place; private off: () => void; private crowd: Folk[] = [];
  private honked = false; done = false;
  private constructor(r: Run, p: Place) {
    this.r = r; this.p = p;
    this.off = r.mark(p.center, 'Victory drive-by', { color: COOL, icon: 'star' });
    r.also(r.offer.client.name, pick(ASKS, r.rng).replace('{p}', p.name));
    r.call('Victory drive-by', `Optional: cruise past ${p.name}`);
    r.on('vehicle:horn', (e) => { if (!this.done && e.vehicle === r.car && r.near(p.center, 45)) this.honked = true; });
  }
  static offer(r: Run): Encore | null {
    const a: XZ = r.carAt, z = r.lot.at;
    if (dist(a, z) < 700) return null;
    const p = r.atlas.detour(a, z, r.rng, { lo: 70, hi: 240, like: ['dorm', 'greek', 'green', 'cafe', 'class', 'home'], along: [0.3, 0.7] });
    return p ? new Encore(r, p) : null;
  }
  get at(): XZ { return this.p.lane; }
  get hint() { return this.done ? '' : `Optional: drive past ${this.p.name}. Honk [H] for a bigger tip`; }
  tick() {
    if (this.done) return;
    const r = this.r, p = this.p, d = dist(r.me, p.center);
    if (!this.crowd.length && d < 280) {
      for (const k of [-1.6, 0, 1.7]) {
        const q = local(p.curb, p.yaw, k, 0.6);
        const f = r.sites.blocked(q, 0.3) ? null : r.person(q, p.yaw + Math.PI / 2, { look: friendLook(undefined, p.name, 'friend', Math.round(Math.abs(q[0] * 31 + q[1]))), anim: 'wave', role: 'extra' });
        if (f) this.crowd.push(f);
      }
    }
    if (r.driving && d < 14) {
      this.done = true; this.off();
      r.choose(this.honked ? 'encore:honk' : 'encore');
      r.tip(this.honked ? 0.15 : 0.1, this.honked ? 'Honked in style' : 'Victory lap');
      r.sound('cheer', 0.8);
      r.burst('confetti', r.s.ground(p.curb, 2.2), { count: 40 });
      for (const f of this.crowd) f.leave({ bye: 'cheer', delay: 4 });
      r.say(r.offer.client.name, pick(THANKS, r.rng));
    } else if (dist(r.me, r.lot.at) < 200) { this.done = true; this.off(); for (const f of this.crowd) f.leave(); }
  }
  draw(fx: Markers) { if (!this.done) fx.gate(this.p.center[0], this.p.center[1], this.p.yaw, 11, COOL, 'next', 0); }
}
