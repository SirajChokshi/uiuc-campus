import { phrase } from '../keys-offers/words.ts';
import type { XZ } from '../../../core/data.ts';
import type { Actor } from '../../pedestrians/api.ts';
import type { Markers } from '../fx.ts';
import { dist, type Path } from '../graph.ts';
import type { MeterView } from '../missions/cards.ts';
import type { Contract, RiderKind } from '../missions/gigs.ts';
import { turn } from '../missions/gigs/deck.ts';
import { accent, at, type ExtraHost } from '../missions/gigs/extras.ts';
import type { Job } from '../missions/jobs.ts';
import type { Meter } from '../missions/meter.ts';
import { COLORS, kit, type Plan, type Step } from '../plan.ts';
import { handRoles } from '../play-uniforms/gender.ts';

export type Arrival = 'quick' | 'hello' | 'calm';

const GOLD = '#ff9f1c';
export const REACHED = 25;
export const HELLO = 65;
export const WATCHED = 35, EASY = 25 / 2.237;

const ABOUT: Record<RiderKind, { how: Arrival[]; text: string[]; thanks?: string }> = {
  regular: { how: ['hello', 'quick'], text: ['I’m outside. Give me a honk!', 'In a bit of a rush today!'] },
  hurry: { how: ['quick'], text: ['Please hurry! I’ll tip extra!', 'So late! Bonus if you’re quick!'], thanks: 'Perfect timing!' },
  errand: { how: ['quick', 'hello'], text: ['Ready when you are!', 'Got a list. Come get me!'], thanks: 'Great, let’s go!' },
  thrill: { how: ['quick'], text: ['Come get me fast!', 'Show me what that car can do!'], thanks: 'Now THAT’S an entrance!' },
  gentle: { how: ['calm'], text: ['Please pull up gently.', 'I’m ready. Nice and easy, please.'], thanks: 'That was lovely. Thanks!' },
  vip: { how: ['quick', 'calm'], text: ['Kindly be prompt.', 'I appreciate a careful arrival.'], thanks: 'Splendid.' },
  star: { how: ['hello'], text: ['Announce me with your horn, darling!', 'Honk twice! Or once. I’m flexible.'], thanks: 'My chariot!' },
};
const ASK: Record<Arrival, string> = { quick: 'Quick! I’ll tip extra.', hello: 'Honk so I know it’s you!', calm: 'Please pull up gently.' };
const THANKS: Record<Arrival, string> = { quick: 'So quick! Thanks!', hello: 'I heard you!', calm: 'Lovely and gentle!' };
const WON: Record<Arrival, string> = { quick: 'Quick pickup', hello: 'Friendly hello', calm: 'Gentle arrival' };

export const arrivalFor = (k: RiderKind, n: number, leg: number): Arrival => ABOUT[k].how[(n + leg) % ABOUT[k].how.length];
export function arrivalText(k: RiderKind, how: Arrival, n: number, leg: number) {
  const a = ABOUT[k], i = a.how.indexOf(how);
  if (i < 0) return ASK[how];
  return a.how.length > 1 ? a.text[i] : turn(a.text, n, leg, 3);
}
export const arrivalPrize = (tip: number) => Math.min(12, Math.max(5, Math.round(tip * 0.25)));
export function quickTime(way: Path, n: number, turning = false) {
  const t = kit.paceProfile(way, n > 0 ? 22 : 17, 11).reduce((a, v) => a + 5 / v, 0);
  return Math.ceil(Math.max(8, t + 2.5 + (turning ? 4 : 0)));
}

export interface ArrivalHost extends ExtraHost { meter: Meter; scale(v: number): number; guest(): Actor | undefined }
interface Wait {
  h: ArrivalHost; s: Step; c: Contract; way: () => Path | undefined; how: Arrival; text: string; n: number;
  view: MeterView; t: number; limit: number; prize: number; phase: 'wait' | 'on' | 'won' | 'lost'; burst: boolean; fast: number;
}

export class Arrivals {
  private w?: Wait;
  private offs: (() => void)[] = [];

  enter(h: ArrivalHost, plan: Plan, s: Step, job: Job | undefined, way: () => Path | undefined, n: number) {
    this.end();
    handRoles(h.d.ctx.services?.pedestrians);
    const i = plan.steps.indexOf(s), down = plan.steps[i + 1], c = down && job?.deals.get(down), k = c?.soul?.rider;
    if (i < 0 || !c || !k || job!.deals.has(s) || s.type !== 'stop') return;
    const leg = i >> 1, span = dist(h.d.here(), s.at);
    let how = arrivalFor(k, n, leg);
    if (how === 'hello' && span < HELLO + 15) how = 'quick';
    const view: MeterView = { eyebrow: `Next: ${c.who} · ${c.tag}`, stars: '', color: COLORS.taxi, gauges: how === 'quick' ? [{ name: 'Hurry', value: 1 }] : [], tip: down.site ? `Going to ${down.site.name}` : '', note: '' };
    this.w = { h, s, c, way, how, text: arrivalText(k, how, n, leg), n, view, t: 0, limit: 0, prize: arrivalPrize(c.tip), phase: 'wait', burst: false, fast: 0 };
    h.meter.waiting = () => (this.w && this.w.phase !== 'wait' ? this.w.view : null);
    const ev = h.d.ctx.events;
    if (how === 'hello') this.offs.push(ev.on('vehicle:horn', (e) => { if (this.w?.phase === 'on' && e.vehicle === h.d.car() && dist(h.d.here(), s.at) < HELLO) this.win(); }));
    if (how === 'calm') this.offs.push(ev.on('vehicle:crash', (e) => { const car = h.d.car(); if (car && e.force >= 4 && (e.vehicle === car || e.other === car)) this.lose('Too rough for a bonus'); }));
  }

  tick(dt: number, p: XZ) {
    const w = this.w;
    if (!w) return;
    const d = w.h.d, car = d.car(), left = dist(p, w.s.at);
    if (w.phase === 'wait') {
      w.t += dt;
      const way = w.way();
      if ((!way || !car) && w.t < 1.5) return;
      if (left < REACHED + 20) { this.end(); return; }
      if (way && car) {
        const q = way.sample(Math.min(30, way.length)).at, far = dist(p, q) || 1;
        const turning = ((q[0] - p[0]) * -Math.sin(car.yaw) + (q[1] - p[1]) * -Math.cos(car.yaw)) / far < -0.5;
        w.limit = quickTime(way, w.n, turning);
      } else w.limit = Math.ceil(Math.max(8, (left * 1.3) / 11 + 3));
      w.phase = 'on'; w.t = 0;
      d.ctx.services.audio?.play('message', { volume: 0.35 });
    } else w.t += dt;

    const spare = w.limit - w.t;
    if (w.phase === 'on' && car) {
      switch (w.how) {
        case 'quick':
          if (left < REACHED) this.win();
          else if (spare <= 0) this.lose('Quick pickup missed');
          else if (spare < 4 && Math.ceil(spare) !== Math.ceil(spare + dt)) d.ctx.services.audio?.play('timer_tick', { volume: 0.4 });
          break;
        case 'calm':
          if (left < WATCHED && Math.abs(car.speed) > EASY + 0.5) w.fast += dt;
          if (w.fast > 0.6) this.lose('Came in too fast');
          else if (left < w.s.radius + 4) this.win();
          break;
        case 'hello': if (left < w.s.radius) this.lose('No honk this time'); break;
        default: { const never: never = w.how; void never; }
      }
    }
    if (w.how === 'quick') w.view.gauges[0].value = w.phase === 'won' ? 1 : Math.max(0, spare / w.limit);
    if (w.phase === 'on') w.view.note = this.note(w, left, spare);
  }

  private note(w: Wait, left: number, spare: number) {
    const pay = `(+$${w.h.scale(w.prize)})`, key = phrase('horn', 'drive', (k) => `Press ${k}`, () => (w.h.d.ctx.input?.usingPad ? 'Click the left stick' : 'Press H'));
    const said = `“${w.text}” `;
    switch (w.how) {
      case 'quick': return `${said}Arrive in ${Math.ceil(spare)} s ${pay}`;
      case 'hello': return left < HELLO ? `Now! ${key} to honk hello ${pay}` : `${said}${key} when close ${pay}`;
      case 'calm': return left < WATCHED + 50 ? `Ease below 25 mph near ${w.c.who} ${pay}` : `${said}Ease in below 25 mph ${pay}`;
      default: { const never: never = w.how; return never; }
    }
  }

  private win() {
    const w = this.w!;
    if (w.phase !== 'on') return;
    w.phase = 'won'; w.burst = true;
    const d = w.h.d, a = w.h.guest(), paid = w.h.pay(w.prize);
    accent(d, 'pickup', 'coins', { volume: 0.5, strength: 0.4 });
    w.h.cheer(WON[w.how], paid, `${w.c.who} is impressed`);
    w.view.note = `${WON[w.how]}! Pull up for ${w.c.who}`;
    if (a) { a.face(d.here()); a.say(ABOUT[w.c.soul!.rider!].thanks ?? THANKS[w.how]); }
  }
  private lose(why: string) {
    const w = this.w;
    if (w?.phase !== 'on') return;
    w.phase = 'lost';
    w.view.note = `${why}. ${w.c.who} is still waiting`;
  }

  draw(fx: Markers) {
    const w = this.w;
    if (!w) return;
    if (w.burst) { w.burst = false; const g = w.h.d.ground(w.s.at); fx.burst(g.x, g.y, g.z, GOLD); }
    const a = w.phase === 'on' ? w.h.guest() : undefined;
    if (!a) return;
    const [x, z] = at(a), far = dist(w.h.d.here(), [x, z]);
    if (far > 130) return;
    const g = w.h.d.ground([x, z], 3.3);
    fx.icon(w.how === 'quick' ? 'bolt' : 'taxi', g.x, g.y, g.z, Math.min(1.1, 0.4 + far * 0.01));
  }

  end() {
    if (this.w) this.w.h.meter.waiting = undefined;
    this.w = undefined;
    for (const f of this.offs.splice(0)) f();
  }
  get greeted() { return this.w?.phase === 'won'; }
  get on() { return !!this.w; }
  get state() { return this.w ? { how: this.w.how, phase: this.w.phase, limit: this.w.limit, t: this.w.t } : null; }
}
