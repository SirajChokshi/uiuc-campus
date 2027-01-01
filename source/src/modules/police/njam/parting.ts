import { refused } from '../peaceful-cops/seal.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Anim, Gender } from '../../characters/api.ts';
import { suspectGender } from '../people-cops/persona.ts';
import { pronouns } from '../people-cops/words.ts';
import type { Agent } from '../../pedestrians/agent.ts';
import { calm, far, type Crowd } from '../../pedestrians/reactions/crowd.ts';
import { mindOf, type Act, type Moving, type Traits } from '../../pedestrians/reactions/mind.ts';
import type { Sim } from '../../pedestrians/sim.ts';
import type { PoliceService } from '../api.ts';

export type Part = 'ignore' | 'watch' | 'film' | 'cheer' | 'scold' | 'shrink' | 'run';

export function part(t: Traits, level: number, gap: number, roll: number): Part {
  const heat = Math.min(level, 5) / 5, near = Math.max(0, 1 - gap / 14);
  if (gap > 3 && roll > 0.35 + heat * 0.4 + t.nosy * 0.35 + near * 0.2) return 'ignore';
  const fright = heat * 0.6 + near * 0.35 - t.courage * 0.6;
  if (fright > 0.5) return 'run';
  if (fright > 0.25) return 'shrink';
  if (t.temper > 0.7 && gap < 6) return 'scold';
  if (level <= 2 && t.social > 0.65 && t.courage > 0.5) return 'cheer';
  return t.nosy > 0.45 ? 'film' : 'watch';
}

const POSE: Record<Exclude<Part, 'ignore'>, Anim> = { watch: 'idle', film: 'film', cheer: 'cheer', scold: 'angry', shrink: 'calm_down', run: 'catch_breath' };
const WAY = ['{She} went that way!', 'Officer, that way!', 'Over there! Just ran past!', 'That way! Hurry!'];
const LINES: Record<Exclude<Part, 'ignore'>, string[]> = {
  watch: ['Somebody\'s in trouble.', 'What did {she} do?', 'Whoa, a foot chase!'],
  film: ['This is better than TV.', 'Hold still, I\'m filming.', 'I can\'t believe I\'m seeing this.'],
  cheer: ['Run! Run!', 'Keep going!', 'Don\'t look back!'],
  scold: ['Watch where you\'re going!', 'Hey! Slow down!', 'Give it up already!'],
  shrink: ['Whoa! Easy!', 'Don\'t mind me!', 'I\'m staying out of this.'],
  run: ['Out of the way!', 'Get clear!', 'Not getting caught in this!'],
};

interface Watcher { a: Agent; act: Act; how: Part; passed: boolean; until: number }
const STEP = 0.15, LANE = 2.6;

export class Parting {
  gender: () => Gender | null = () => null;
  private c: Crowd;
  private police: () => PoliceService | undefined;
  private wait = 0;
  private list: Watcher[] = [];
  private cops: Moving[] = [];
  private sayAt = 0;
  private turn = 0;
  private tried = new WeakMap<Agent, number>();

  constructor(c: Crowd, police: () => PoliceService | undefined) { this.c = c; this.police = police; }

  update(dt: number) {
    if ((this.wait -= dt) > 0) return;
    this.wait = STEP;
    const c = this.c, f = c.f, P = this.police();
    if (!P || f.inside) { this.list.length = 0; return; }
    this.cops.length = 0;
    for (const o of P.officers ?? []) if (o.state === 'chase' && far(o.position, f.x, f.z) < 50) this.cops.push(o.position);
    this.follow();
    const sp = Math.hypot(f.vx, f.vz);
    if (!P.level || !f.onFoot || sp < 3 || !this.cops.length || !(P.pursuing ?? true)) return;
    this.scan(P.level, sp);
  }

  private scan(level: number, sp: number) {
    const c = this.c, f = c.f, ux = f.vx / sp, uz = f.vz / sp, reach = 8 + sp * 2.2, wide = 10 + level * 2;
    const cap = Math.round(6 + 10 * c.budget);
    let busy = 0;
    for (const w of this.list) if (!w.passed) busy++;
    for (const a of c.sim.agents) {
      if (a.dist > reach + 6) continue;
      const p = a.position, ox = p.x - f.x, oz = p.z - f.z, ahead = ox * ux + oz * uz, side = oz * ux - ox * uz, gap = Math.abs(side);
      if (ahead < 1 || ahead > reach || gap > wide || Math.abs(p.y - f.y) > 2 || !calm(a.state)) continue;
      const m = mindOf(a), inWay = gap < LANE;
      if (!inWay && ahead > reach * (0.55 + 0.45 * m.nosy)) continue;
      c.gaze(a, f, 1.5);
      if (a.state === 'cross' || a.state === 'sit' || a.state === 'wait' || m.rider) continue;
      const k = a.reaction;
      if (k ? !(k === 'glance' || k === 'meet' || k === 'shelter' || k === 'play' || (inWay && (k === 'avoid' || k === 'watch' || k === 'point'))) : !c.free(a)) continue;
      if (inWay ? m.act && this.list.some((w) => w.act === m.act && w.act.go) : c.now < m.cool || busy >= cap) continue;
      if (inWay && (this.tried.get(a) ?? 0) > c.now) continue;
      if (c.sim.obs.crossesWall(f.x, f.z, p.x, p.z) || c.sim.net.roadAt(p.x, p.z, 0.2, false)) { this.tried.set(a, c.now + 1); if (!inWay) m.cool = c.now + 1; continue; }
      let how = part(m, level, gap, c.rng());
      if (how === 'ignore') { m.cool = c.now + 6; continue; }
      const s = gap < 0.2 ? (a.id % 2 ? 1 : -1) : Math.sign(side);
      let to: { x: number; z: number } | null = null;
      if (inWay || how === 'run' || how === 'shrink') {
        const out = inWay ? LANE + 0.6 - gap : 0, more = how === 'run' ? c.r(5, 8) : how === 'shrink' ? c.r(1.2, 2.2) : 0;
        to = this.aside(a, -uz * s, ux * s, out + more) ?? (more ? this.aside(a, -uz * s, ux * s, Math.max(out, 1.2)) : null) ?? (inWay ? this.aside(a, uz * s, -ux * s, LANE + 0.6 + gap) : null);
        if (how === 'run' && !to) how = 'shrink';
        if (inWay && !to) { this.tried.set(a, c.now + 1); continue; }
      }
      const eta = ahead / sp;
      const act = c.start(a, how === 'run' || how === 'shrink' ? 'avoid' : 'watch', eta + c.r(3.5, 6), POSE[how], { look: f, show: how === 'film' ? 'phone' : 'idle' });
      if (!act) continue;
      m.cool = c.now + 15;
      if (to) c.walk(a, act, to, how === 'run' ? 4.4 : eta < 1.2 ? 3.4 : 2.4);
      if (how === 'run' || how === 'shrink' || (inWay && eta < 1.5)) c.flash(act, 'startle');
      else if (how === 'film') c.flash(act, 'gasp');
      this.list.push({ a, act, how, passed: false, until: c.now + 14 });
      busy++;
      if (a.dist < 14) this.say(a, LINES[how], how === 'run' || how === 'shrink' ? 'panic' : how === 'cheer' ? 'greet' : 'annoyed');
    }
  }

  private say(a: Agent, all: string[], kind: 'panic' | 'greet' | 'annoyed') {
    const c = this.c;
    if (c.now < this.sayAt || !c.say(a, pronouns(all[this.turn % all.length], this.gender()), kind)) return false;
    this.turn++; this.sayAt = c.now + 7;
    return true;
  }

  private aside(a: Agent, nx: number, nz: number, d: number) {
    const c = this.c, p = a.position;
    if (d < 0.4 || (!a.mind?.act?.loose && !c.mobile(a))) return null;
    for (const turn of [0, 0.5, -0.5]) {
      const cs = Math.cos(turn), sn = Math.sin(turn), x = p.x + (nx * cs - nz * sn) * d, z = p.z + (nx * sn + nz * cs) * d;
      if (c.spaced(a, x, z, 0.8) && c.clear(a, x, z)) return { x, z };
    }
    return null;
  }

  private follow() {
    const c = this.c, f = c.f;
    let n = 0;
    for (const w of this.list) {
      const { a, act } = w;
      if (!a.alive || a.mind?.act !== act) continue;
      this.list[n++] = w;
      const p = a.position;
      if (!w.passed && ((p.x - f.x) * f.vx + (p.z - f.z) * f.vz < 0 || far(p, f.x, f.z) > 30)) {
        w.passed = true;
        const m = a.mind!;
        if (!act.go && (w.how === 'watch' || w.how === 'scold' || w.how === 'shrink') && m.courage > 0.35 && this.cops.length) {
          c.flash(act, 'point');
          this.say(a, WAY, 'annoyed');
        }
      }
      if (w.passed && c.now < w.until && this.cops.some((o) => far(o, p.x, p.z) < 15)) act.len = Math.max(act.len, act.t + 2);
    }
    this.list.length = n;
  }
}

export function partForChases(ctx: Ctx, sim: Sim) {
  if (refused('partForChases')) return;
  const c = sim.crowd, o = new Parting(c, () => ctx.services.police), up = c.update.bind(c);
  o.gender = () => suspectGender(ctx.services);
  c.update = (dt, vehicles) => {
    if (sim.wanted > 0) o.update(dt);
    up(dt, vehicles);
  };
}
