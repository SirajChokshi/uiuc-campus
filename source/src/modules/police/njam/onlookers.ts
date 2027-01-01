import { refused } from '../peaceful-cops/seal.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Anim } from '../../characters/api.ts';
import type { Agent } from '../../pedestrians/agent.ts';
import type { Reaction } from '../../pedestrians/api.ts';
import { calm, far, type Crowd } from '../../pedestrians/reactions/crowd.ts';
import { mindOf, type Act, type Moving, type Traits } from '../../pedestrians/reactions/mind.ts';
import type { Sim } from '../../pedestrians/sim.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { PoliceService } from '../api.ts';

export type Answer = 'ignore' | 'watch' | 'film' | 'cheer' | 'scold' | 'back' | 'cower' | 'run';

export function answer(t: Traits, level: number, gap: number, wild: boolean, roll: number): Answer {
  const heat = Math.min(level, 5) / 5, near = Math.max(0, 1 - gap / 16);
  if (roll > 0.55 + heat * 0.35 + near * 0.3 + t.nosy * 0.2 - (gap > 18 ? 0.2 : 0)) return 'ignore';
  const fright = heat * 0.45 + near * 0.4 + (wild ? 0.25 : 0) - t.courage * 0.6;
  if (fright > 0.5) return t.courage < 0.2 ? 'cower' : 'run';
  if (fright > 0.22) return 'back';
  if (t.temper > 0.72 && level <= 3 && gap < 12) return 'scold';
  if (level <= 3 && t.social > 0.62 && t.courage > 0.45 && t.nosy < 0.6) return 'cheer';
  return t.nosy > 0.45 ? 'film' : 'watch';
}

const POSE: Record<Exclude<Answer, 'ignore' | 'cower'>, Anim> = { watch: 'idle', film: 'film', cheer: 'cheer', scold: 'angry', back: 'calm_down', run: 'catch_breath' };
const KIND: Record<Exclude<Answer, 'ignore' | 'cower'>, Reaction> = { watch: 'watch', film: 'watch', cheer: 'watch', scold: 'watch', back: 'avoid', run: 'avoid' };
const LINES: Partial<Record<Answer, string[]>> = {
  watch: ['Here they come!', 'Is that a chase?!', 'Look at them go!', 'How many cops does one car need?'],
  film: ['I\'m getting all of this.', 'Nobody\'s going to believe this.', 'This is going straight online.'],
  cheer: ['Go, go, go!', 'Floor it!', 'You\'ve got company!'],
  scold: ['Slow down, maniac!', 'People live here!', 'Just pull over already!'],
  back: ['Whoa, get back!', 'Back up, back up!', 'That\'s way too fast.'],
  run: ['Get off the sidewalk!', 'Move, move!', 'I\'m out of here!'],
};

interface Watcher { a: Agent; act: Act; how: Answer; until: number; passed: boolean; said: boolean }

const STEP = 0.2;

export class Onlookers {
  private c: Crowd;
  private police: () => PoliceService | undefined;
  private wait = 0;
  private list: Watcher[] = [];
  private cops: Vehicle[] = [];
  private sayAt = 0;
  private turn = 0;

  constructor(c: Crowd, police: () => PoliceService | undefined) { this.c = c; this.police = police; }

  update(dt: number) {
    if ((this.wait -= dt) > 0) return;
    this.wait = STEP;
    const c = this.c, f = c.f, P = this.police();
    if (!P || f.inside) { this.list.length = 0; return; }
    this.cops.length = 0;
    for (const v of P.units) if (v.siren && Math.abs(v.speed) > 3 && far(v.position, f.x, f.z) < 110) this.cops.push(v);
    this.follow();
    if (!P.level || f.onFoot || !(P.pursuing ?? true)) return;
    const sp = Math.hypot(f.vx, f.vz);
    if (sp < 6 || !this.cops.length) return;
    this.scan(P.level, sp);
  }

  private scan(level: number, sp: number) {
    const c = this.c, f = c.f, net = c.sim.net, ux = f.vx / sp, uz = f.vz / sp;
    const reach = Math.min(75, 22 + sp * 2.8 + level * 3), wide = 18 + level * 2;
    const wild = sp > 24 || !net.roadAt(f.x, f.z, 1, false);
    const cap = Math.round(10 + 14 * c.budget);
    let busy = 0;
    for (const w of this.list) if (!w.passed || w.a.dist < 25) busy++;
    for (const a of c.sim.agents) {
      if (a.dist > reach + 5) continue;
      const ox = a.position.x - f.x, oz = a.position.z - f.z, ahead = ox * ux + oz * uz, side = oz * ux - ox * uz, gap = Math.abs(side);
      if (ahead < -4 || ahead > reach || gap > wide || Math.abs(a.position.y - f.y) > 3 || !calm(a.state)) continue;
      const m = mindOf(a);
      if (ahead > reach * (0.6 + 0.4 * m.nosy)) continue;
      c.gaze(a, f, 1.5);
      if (c.now < m.cool || busy >= cap) continue;
      const k = a.reaction;
      if (k ? k !== 'glance' && k !== 'meet' && k !== 'shelter' && k !== 'play' : !c.free(a)) continue;
      if (a.state === 'sit' || a.state === 'wait' || m.rider || net.roadAt(a.position.x, a.position.z, 0.2, false)) continue;
      if (c.sim.obs.crossesWall(f.x, f.z, a.position.x, a.position.z)) { m.cool = c.now + 1.5; continue; }
      m.cool = c.now + 20;
      let how = answer(m, level, gap, wild, c.rng());
      if (how === 'ignore') continue;
      const s = side < 0 ? -1 : 1, nx = -uz * s, nz = ux * s;
      if (how === 'cower') {
        if (a.dist < 40) { c.cower(a, f.x, f.z, c.r(2.5, 4)); c.out.reacted?.(a, 'cower'); continue; }
        how = 'run';
      }
      if (this.take(a, how, nx, nz, Math.max(0, ahead) / sp)) busy++;
    }
  }

  private take(a: Agent, how: Exclude<Answer, 'ignore' | 'cower'>, nx: number, nz: number, eta: number) {
    const c = this.c, len = eta + c.r(4, 7);
    const act = c.start(a, KIND[how], len, POSE[how], { look: c.f, show: how === 'film' ? 'phone' : 'idle' });
    if (!act) return false;
    const w: Watcher = { a, act, how, until: c.now + 16, passed: false, said: false };
    this.list.push(w);
    const p = a.position;
    if (how === 'run' || how === 'back' || (how !== 'cheer' && c.sim.net.roadAt(p.x, p.z, 1.6, true))) {
      const d = how === 'run' ? c.r(6, 9) : how === 'back' ? c.r(2, 3.2) : c.r(1, 1.8), v = how === 'run' ? 4.2 : how === 'back' ? 2.6 : 1.8;
      for (let k = d; k >= 0.9; k *= 0.6) if (this.away(a, act, nx, nz, k, v)) break;
    }
    if (!act.go) c.flash(act, how === 'back' || how === 'run' ? 'startle' : how === 'watch' ? 'point' : how === 'film' ? 'gasp' : POSE[how]);
    return true;
  }

  private away(a: Agent, act: Act, nx: number, nz: number, d: number, v: number) {
    const c = this.c, p = a.position;
    if (!act.loose && !c.mobile(a)) return false;
    for (const turn of [0, 0.6, -0.6]) {
      const cs = Math.cos(turn), sn = Math.sin(turn), x = p.x + (nx * cs - nz * sn) * d, z = p.z + (nx * sn + nz * cs) * d;
      if (c.spaced(a, x, z, 0.9) && c.clear(a, x, z)) return c.walk(a, act, { x, z }, v);
    }
    return false;
  }

  private follow() {
    const c = this.c, f = c.f;
    let n = 0;
    for (const w of this.list) {
      const { a, act } = w;
      if (!a.alive || a.mind?.act !== act) continue;
      this.list[n++] = w;
      const p = a.position, d = far(p, f.x, f.z), ahead = (p.x - f.x) * f.vx + (p.z - f.z) * f.vz;
      if (!w.said && d < 16 && c.now > this.sayAt) {
        w.said = true;
        const all = LINES[w.how]!;
        if (c.say(a, all[this.turn % all.length], w.how === 'run' || w.how === 'back' ? 'panic' : w.how === 'cheer' ? 'greet' : 'annoyed')) { this.turn++; this.sayAt = c.now + 9; }
      }
      if (!w.passed && ahead < 0) {
        w.passed = true;
        if (!act.go && d < 9 && (w.how === 'back' || w.how === 'run')) c.flash(act, 'duck');
        else if (!act.go && w.how === 'watch') c.flash(act, 'point');
        else if (!act.go && w.how === 'scold') c.flash(act, 'shake_head');
      }
      if (!w.passed || c.now > w.until) continue;
      let look: Moving = f, best = 45;
      if (d > 15) for (const v of this.cops) {
        const q = v.position, e = far(q, p.x, p.z);
        if (e < best && (p.x - q.x) * -Math.sin(v.yaw) + (p.z - q.z) * -Math.cos(v.yaw) > -10) { best = e; look = q; }
      }
      if (look !== f) { act.look = look; act.len = Math.max(act.len, act.t + 2.5); }
      else if (d > 15 && act.look !== f) act.look = null;
    }
    this.list.length = n;
  }
}

export function watchChases(ctx: Ctx, sim: Sim) {
  if (refused('watchChases')) return;
  const c = sim.crowd, o = new Onlookers(c, () => ctx.services.police), up = c.update.bind(c);
  c.update = (dt, vehicles) => {
    if (sim.wanted > 0) o.update(dt);
    up(dt, vehicles);
  };
}
