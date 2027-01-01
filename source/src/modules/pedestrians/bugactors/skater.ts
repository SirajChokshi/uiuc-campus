import { peacefulStarts } from '../../player/peaceful-start/start.ts';
import type { Ctx } from '../../../core/types.ts';
import type { SkateService } from '../../skate/api.ts';
import type { Agent } from '../agent.ts';
import type { Ped } from '../api.ts';
import { calmly } from '../peaceful-pdata/calm.ts';
import { calm, far, type Crowd } from '../reactions/crowd.ts';
import { fresh } from '../reactions/lines.ts';
import { mindOf, retort } from '../reactions/mind.ts';
import type { Sim } from '../sim.ts';
import { clamp } from '../util.ts';

declare module '../../../core/types.ts' {
  interface GameEvents {
    'skate:collide': { ped: Ped; speed: number; dx: number; dz: number; glance: boolean };
  }
}

const BAIL_FROM = 4, FALL_FROM = 7.5;
const BERTH = 1.8;
const AHEAD = 1.8;

export const SKATE_LINES = {
  nudge: ['Easy with that board!', 'Hey, watch the wheels!', 'That\'s my foot under your skateboard!'],
  brush: ['Whoa, give me some room!', 'Careful with that thing!', 'You nearly clipped me!'],
  crash: ['Watch where you\'re skating!', 'Brakes! Try the brakes!', 'Learn to ride that thing!', 'Is this a skate park now?', 'Ow! Get that board off me!'],
  again: ['You and that skateboard again?!', 'Pick up the board and walk!'],
  pass: ['Slow that board down!', 'Skate somewhere else!', 'Easy on the wheels!', 'Heads up, people walk here!'],
  sorry: ['Oh! Sorry, didn\'t hear you coming.', 'Whoa, my fault!'],
  witness: ['Skateboards. Every time.', 'Somebody\'s going to get hurt on that thing.', 'Are you two okay?', 'That\'s why you don\'t skate through a crowd!'],
};
type Line = keyof typeof SKATE_LINES;

export type Board = Pick<SkateService, 'riding' | 'phase' | 'session'>;
export interface Collision { ped: Ped; speed: number; dx: number; dz: number; glance: boolean }

const skaters = new WeakMap<Sim, Skater>();

export function watchSkater(ctx: Ctx, c: Crowd) {
  const s = new Skater(c, () => ctx.services.skate);
  ctx.events.on('skate:collide', (e) => s.collide(e));
}

export function skating(c: Crowd) {
  const s = skaters.get(c.sim);
  if (!s?.riding) return false;
  s.pass();
  return true;
}

export const rolling = (sim: Sim) => { const s = skaters.get(sim); return !!s?.riding && !s.down; };

export function berth(sim: Sim, a: Agent, usual: number, rx: number, rz: number, lat: number, ahead: number) {
  if (lat >= BERTH || lat <= -BERTH || ahead < -0.2 || ahead > 13) return usual;
  const s = skaters.get(sim);
  if (!s?.riding || s.down) return usual;
  const p = a.position, k = a.berth || (Math.abs(lat) < 0.12 ? -1 : lat > 0 ? 1 : -1), need = BERTH - lat * k;
  const x = p.x - rz * k * need, z = p.z + rx * k * need;
  if (a.edge && !a.goal && (a.edge.deck || a.edge.through || a.edge.clipped)) return usual;
  return open(sim, a, x, z) ? BERTH : usual;
}

function open(sim: Sim, a: Agent, x: number, z: number) {
  const p = a.position, o = sim.obs, net = sim.net, k = sim.crowd.keepOut;
  if (!o.free(x, z, 0.3) || o.crossesWall(p.x, p.z, x, z) || o.rails?.bars(p, x, z, 0.2)) return false;
  if (k.any && k.crosses(p.x, p.z, x, z)) return false;
  return a.state === 'cross' || !net.roadAt(x, z, 0.2) || !!net.roadAt(p.x, p.z, 0.2);
}

export class Skater {
  private c: Crowd;
  private board: () => Board | undefined;
  private scan = -1;

  constructor(c: Crowd, board: () => Board | undefined) {
    this.c = c; this.board = board;
    skaters.set(c.sim, this);
  }

  get riding() { return !!this.board()?.riding; }
  get down() { return this.board()?.phase === 'bail'; }
  private say(a: Agent, what: Line, force = false) {
    return this.c.say(a, fresh(this.c.rng, SKATE_LINES[what]), what === 'sorry' ? 'greet' : 'annoyed', force);
  }

  pass() {
    const c = this.c, f = c.f;
    if (c.now < this.scan && this.scan - c.now < 1) return;
    this.scan = c.now + 0.1;
    const sp = Math.hypot(f.vx, f.vz);
    if (sp < 3 || this.down || calmly()) return;
    const ux = f.vx / sp, uz = f.vz / sp, reach = sp * AHEAD;
    for (const a of c.sim.agents) {
      if (a.dist > reach + 2 || !calm(a.state)) continue;
      const p = a.position, ox = p.x - f.x, oz = p.z - f.z, ahead = ox * ux + oz * uz, lat = oz * ux - ox * uz, off = Math.abs(lat);
      if (ahead < -1.5 || ahead > reach || off > 2.2 || Math.abs(p.y - f.y) > 1.5) continue;
      if (ahead < 1) {
        if (sp > 7 && off < 1.9 && !a.mind?.act && c.every('whizz', 9) && c.rng() < 0.7) { c.gaze(a, f, 1.5); this.say(a, 'pass'); c.cue(a, 'shake_head'); }
        continue;
      }
      if (off > 1.3) continue;
      const t = ahead / sp;
      if (a.state === 'cross' || (a.state === 'walk' && a.speed > 0.4)) continue;
      const k = a.reaction;
      if (k && k !== 'glance' && k !== 'meet' && k !== 'watch') continue;
      const facing = -(Math.sin(a.yaw) * ux + Math.cos(a.yaw) * uz) < -0.3;
      if (t > (a.state === 'phone' ? 0.8 : facing ? AHEAD : 1.2)) continue;
      const m = mindOf(a);
      c.gaze(a, f, 2);
      if (a.state === 'sit' || !c.mobile(a)) continue;
      const first = off < 0.12 ? (a.id % 2 ? 1 : -1) : Math.sign(lat);
      for (const s of [first, -first]) {
        const d = 1.7 - lat * s, x = p.x - uz * s * d, z = p.z + ux * s * d;
        if (d > 2.2 || !open(c.sim, a, x, z)) continue;
        const act = c.start(a, 'aside', Math.max(1.4, t + 1), m.temper > 0.6 ? 'angry' : 'idle');
        if (!act) break;
        c.walk(a, act, { x, z }, clamp(d / Math.max(t - 0.3, 0.3), 1.6, 3));
        if (t < 0.7) c.flash(act, 'startle');
        if (sp > 7 && m.temper > 0.5 && c.every('whizz', 9)) this.say(a, 'pass');
        break;
      }
    }
  }

  collide({ ped, speed, dx, dz, glance }: Collision) {
    const c = this.c, f = c.f;
    if (((ped as Agent | undefined)?.far ?? -1) >= 0) c.sim.far.promote(ped as Agent, 4);
    const a = c.sim.agents.find((b) => b === ped);
    if (!a || !a.alive || a.npc || f.inside || !calm(a.state)) return;
    const k = a.mind?.act?.kind;
    if (k === 'fight' || k === 'shove' || k === 'rise' || k === 'intervene') return;
    const m = mindOf(a), hard = !glance && speed > BAIL_FROM;
    if (!hard && c.now - m.bumped < 1.2) return;
    if (c.now - m.bumped > 30) m.bumps = 0;
    m.bumped = c.now; m.bumps += hard ? 1 : 0.6;
    if (hard) m.grudge = c.now;
    c.gaze(a, f, 3);
    const p = a.position, ox = p.x - f.x, oz = p.z - f.z, d = Math.hypot(ox, oz) || 1, lat = oz * dx - ox * dz;
    const side = Math.abs(lat) < 0.05 ? (a.id % 2 ? 1 : -1) : Math.sign(lat);
    if (a.state === 'sit' || a.state === 'cross') {
      c.out.reacted?.(a, 'bump');
      if (hard) c.out.jolt?.(0.15);
      this.say(a, hard ? 'crash' : glance ? 'brush' : 'nudge', hard);
      return;
    }
    if (k === 'talk') c.talk.end();
    let px = ox / d - dz * side * 0.6, pz = oz / d + dx * side * 0.6;
    const l = Math.hypot(px, pz) || 1;
    px /= l; pz /= l;
    if (hard && speed > FALL_FROM && c.mobile(a) && peacefulStarts()) {
      c.out.reacted?.(a, 'bump'); c.out.jolt?.(0.3);
      c.trouble.topple(a, px * 3.6, pz * 3.6, 'skated');
      this.witness(a, true);
      return;
    }
    if (!hard) {
      c.out.reacted?.(a, 'bump');
      c.cue(a, null, 0.5);
      if (a.state === 'walk' && glance) { this.say(a, 'brush'); return; }
      const act = c.start(a, 'startle', 1.3, 'shake_head');
      if (act) { act.px = -dz * side * 2.5; act.pz = dx * side * 2.5; this.say(a, glance ? 'brush' : 'nudge'); }
      return;
    }
    const answer = retort(m, 'shove', Math.ceil(m.bumps), c.rng());
    const friends = a.group?.members.filter((b) => b !== a) ?? [];
    const act = c.start(a, 'bump', 0.7, 'idle');
    if (!act) return;
    const push = peacefulStarts() ? 4.8 : 3.2;
    act.px = px * push; act.pz = pz * push;
    c.cue(a, null, 1);
    c.flash(act, 'stagger', 0.5);
    c.out.jolt?.(0.22);
    act.phase = 1;
    for (const b of friends) c.gaze(b, f, 3);
    const again = m.bumps > 1;
    c.after(0.55, a, () => {
      if (a.mind?.act !== act) return;
      if (again && (answer === 'flee' || answer === 'shove' || answer === 'fight')) {
        act.phase = 0; act.n = ['sorry', 'complain', 'confront', 'shove', 'fight', 'flee'].indexOf(answer);
        return;
      }
      if (answer === 'sorry') { c.start(a, 'startle', 1.3, 'apologize'); this.say(a, 'sorry', true); return; }
      this.say(a, again ? 'again' : 'crash', true);
      if (answer === 'complain') c.start(a, 'startle', 1.8, 'shake_head');
      else { const n = c.start(a, 'confront', 3, 'angry'); if (n) c.flash(n, 'point'); }
    });
    if (speed > 6) this.witness(a, false);
  }

  private witness(a: Agent, fell: boolean) {
    const c = this.c;
    let n = 0;
    const list = c.people(a.position.x, a.position.z, 8, a.position.y).sort((u, v) => far(u.position, a.position.x, a.position.z) - far(v.position, a.position.x, a.position.z));
    for (const b of list) {
      if (n >= (fell ? 3 : 1)) break;
      if (b === a || !c.free(b) || b.state === 'sit' || c.rng() < 0.4) continue;
      const act = c.start(b, 'startle', c.r(1.8, 3), 'idle', { look: a.position });
      if (!act) continue;
      c.flash(act, 'gasp');
      if (fell && !n) c.after(0.8, b, () => { if (b.mind?.act === act) this.say(b, 'witness'); });
      n++;
    }
  }
}
