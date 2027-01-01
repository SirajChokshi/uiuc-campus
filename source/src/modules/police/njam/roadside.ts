import { refused } from '../peaceful-cops/seal.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Ped } from '../../pedestrians/api.ts';
import type { Appearance } from '../../characters/api.ts';
import { motorist, suspectGender, voiceFor } from '../people-cops/persona.ts';
import { pronouns } from '../people-cops/words.ts';
import { leeway, runway, stripTaken } from '../../traffic/behavior/lane.ts';
import type { Mood } from '../../traffic/behavior/mood.ts';
import { CAR } from '../../traffic/graph.ts';
import { clamp, sample } from '../../traffic/path.ts';
import type { Agent, Sim } from '../../traffic/sim.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { OfficerInfo, PoliceService } from '../api.ts';

const P = sample();
const STEP = 0.15, PATIENCE = 9, ROOM = 6;
const LINES = ['Hey! Get out of the road!', 'Is that a police chase?!', 'Whoa, what\'s going on?', 'Are you trying to get run over?!', 'Go on, officer, get {him}!'];

interface Runner { x: number; y: number; z: number; vx: number; vz: number; seen: number }
interface Watch { a: Agent; from: number; mode: 'hold' | 'slow'; last: number; cap: number; spoke: boolean; at: number }

export function enters(lat: number, side: number, along: number, half: number) {
  if (Math.abs(lat) < half) return 0;
  if (lat * side >= 0 || Math.abs(side) < 1.8 || Math.abs(side) < Math.abs(along) * 0.6) return Infinity;
  return (Math.abs(lat) - half) / Math.abs(side);
}

export class Roadside {
  private sim: Sim;
  private police: () => PoliceService | undefined;
  private say: (a: Agent, text: string) => void;
  private wait = 0;
  private then = 0;
  private cops = new Map<OfficerInfo, Runner>();
  private all: Runner[] = [];
  private me: Runner = { x: 0, y: 0, z: 0, vx: 0, vz: 0, seen: 0 };
  private list = new Map<Agent, Watch>();
  private rested = new WeakMap<Agent, number>();
  private near: Agent[] = [];
  private others: Agent[] = [];
  private grab = (a: Agent) => { this.near.push(a); };
  private grab2 = (a: Agent) => { this.others.push(a); };
  private saidAt = -99;

  constructor(sim: Sim, police: () => PoliceService | undefined, say: (a: Agent, text: string) => void = () => {}) { this.sim = sim; this.police = police; this.say = say; }

  get busy() { return this.list.size > 0; }

  update(dt: number) {
    if ((this.wait -= dt) > 0) return;
    this.wait = STEP;
    const sim = this.sim, now = sim.time, span = now - this.then, F = this.police(), b = sim.life.player;
    this.then = now;
    this.all.length = 0;
    let level = 0;
    if (F && F.level > 0 && (F.pursuing ?? true) && b?.kind === 'player') {
      const me = this.me;
      me.x = b.x; me.y = b.y ?? NaN; me.z = b.z; me.vx = b.vx; me.vz = b.vz;
      for (const o of F.officers ?? []) {
        const p = o.position;
        if (o.state !== 'chase' || Math.hypot(p.x - me.x, p.z - me.z) > 45) continue;
        let r = this.cops.get(o);
        if (!r) this.cops.set(o, (r = { x: p.x, y: p.y, z: p.z, vx: 0, vz: 0, seen: -9 }));
        const fresh = now - r.seen < 0.5 && span > 0, vx = fresh ? (p.x - r.x) / span : 0, vz = fresh ? (p.z - r.z) / span : 0;
        const ok = vx * vx + vz * vz < 200;
        r.vx = ok ? vx : 0; r.vz = ok ? vz : 0; r.x = p.x; r.y = p.y; r.z = p.z; r.seen = now;
        this.all.push(r);
      }
      if (this.all.length) { this.all.unshift(me); level = F.level; }
    }
    for (const [o, r] of this.cops) if (now - r.seen > 2) this.cops.delete(o);

    for (const w of this.list.values()) this.keep(w, level);
    if (!level) return;
    this.near.length = 0;
    sim.around(this.me.x, this.me.z, 70, this.grab);
    for (const a of this.near) {
      const m = a.mood;
      if (!m || a.cls !== CAR || !a.ambient || a.dead || this.list.has(a) || (this.rested.get(a) ?? 0) > now || !this.free(a, m)) continue;
      if (a.v < 1 && a.wait !== 'none' && a.wait !== 'ped') continue;
      const at = this.crossing(a, false);
      if (at < Infinity) { this.hold({ a, from: now, mode: 'hold', last: now, cap: 0, spoke: false, at }); continue; }
      this.slow(a, m, level);
    }
  }

  private free(a: Agent, m: Mood) {
    const l = a.lane;
    return !m.curb && !l.src && !a.held.length && !l.edge.internal && !l.edge.roundabout && !a.passing && a.push <= 0 && a.pull <= this.sim.time && (m.act === 'none' || m.act === 'gawk');
  }

  private rel(a: Agent, r: Runner) {
    let lon = (r.x - a.x) * a.dx + (r.z - a.z) * a.dz, x = a.x, z = a.z, fx = a.dx, fz = a.dz;
    if (lon > 6) {
      this.sim.life.ops.ahead(a, lon, P);
      fx = P.dx; fz = P.dz; x = P.x; z = P.z;
      lon += (r.x - x) * fx + (r.z - z) * fz;
    }
    return { lon, lat: (r.z - z) * fx - (r.x - x) * fz, along: r.vx * fx + r.vz * fz, side: r.vz * fx - r.vx * fz };
  }

  private crossing(a: Agent, holding: boolean) {
    let best = Infinity;
    const reach = holding ? 60 : clamp(18 + a.v * 3.5, 25, 65), run = runway(a, 70);
    for (const r of this.all) {
      if (Math.abs(r.y - a.y) > 4) continue;
      const { lon, lat, along, side } = this.rel(a, r), gap = lon - a.hl;
      if (gap < -1 || gap > reach || lon > run + 2) continue;
      const t = enters(lat, side, along, a.hw + (holding ? 1.5 : 0.6));
      if (t > (holding ? 4 : 2.6)) continue;
      if (t === 0 && !holding && along > 2 && Math.abs(along) > Math.abs(side) * 1.5) continue;
      const meet = gap + along * t;
      if (!holding) {
        if (a.v > 3 && meet < (a.v * a.v) / 16 - 1) continue;
        if (meet > 10 + a.v * (t + 2)) continue;
      }
      best = Math.min(best, Math.max(0, meet));
    }
    return best;
  }

  private hold(w: Watch) {
    const a = w.a, m = a.mood!, now = this.sim.time;
    w.mode = 'hold'; w.last = now; w.from = now;
    this.list.set(a, w);
    a.intend = null;
    m.act = 'panic'; m.cap = Infinity; m.until = now + 1; m.coolAt = now + 2.5;
    const need = (a.v * a.v) / (2 * Math.max(1, w.at - ROOM * 0.5));
    if (need > 5 && a.v > 8) this.sim.life.listen?.('skid', a);
    if (m.t.temper > 0.5 && !m.honks && w.at < 30) { m.honks = 1; m.honkAt = now + 0.3; m.honkStyle = m.t.temper > 0.8 ? 1 : 0; }
    this.sim.life.cue('yield', a);
    this.brake(w, m);
  }

  private brake(w: Watch, m: Mood) {
    const a = w.a, now = this.sim.time, room = w.at - ROOM;
    m.until = now + 1;
    if (a.v < 0.8) { m.cap = 0; return; }
    const need = (a.v * a.v) / (2 * Math.max(0.8, room));
    if (need > 6.5 || room < 1) { m.cap = 0; m.brake = clamp(need, 5, 9); m.brakeUntil = now + 0.4; m.floor = 0; return; }
    m.cap = Math.max(0.6, Math.min(a.v * 0.7, Math.sqrt(5 * room)));
    m.brake = clamp(need, 2, 7); m.brakeUntil = now + 0.4; m.floor = 0.5;
  }

  private slow(a: Agent, m: Mood, level: number) {
    if (a.v < 5 || m.roll > 0.45 + level * 0.12) return;
    const { lon, lat } = this.rel(a, this.me);
    if (lon < 10 || lon > 25 + a.v * 2.5 || Math.abs(lat) > 16 || Math.abs(this.me.y - a.y) > 4) return;
    const now = this.sim.time, cap = Math.max(4, Math.min(a.v, this.sim.life.ops.cruise(a, a.lane.edge)) * (0.6 - level * 0.04 + m.t.nerve * 0.1));
    this.list.set(a, { a, from: now, mode: 'slow', last: now, cap, spoke: false, at: lon });
    m.act = 'swerve'; m.cap = cap; m.until = now + 1;
    this.sim.life.cue('gawk', a);
  }

  private keep(w: Watch, level: number) {
    const a = w.a, m = a.mood, now = this.sim.time;
    if (a.dead || !m || m.curb || m.act !== (w.mode === 'hold' ? 'panic' : 'swerve')) { this.list.delete(a); return; }
    if (!level || a.lane.src || a.passing || now - w.from > PATIENCE) return this.drop(w, m, 8);
    const at = this.crossing(a, w.mode === 'hold');
    if (w.mode === 'slow') {
      if (at < Infinity) return this.hold(Object.assign(w, { at }));
      const { lon, lat } = this.rel(a, this.me);
      if (lon < -12 || Math.abs(lat) > 25) return this.drop(w, m, 10);
      m.until = now + 1;
      if (Math.abs(lat) < a.hw + 3 && lon < 25 && now > m.nudgeUntil && a.shift === 0) {
        const dir = lat > 0 ? -1 : 1, by = Math.min(0.8, leeway(a, dir));
        this.others.length = 0;
        this.sim.around(a.x, a.z, 40, this.grab2);
        if (by > 0.25 && !stripTaken(a, dir * (by + 0.3), this.others, this.sim.bodies, -4, 20, this.sim.life.player)) { m.nudgeGoal = dir * by; m.nudgeUntil = now + 3; m.quick = false; }
      }
      return;
    }
    if (at < Infinity) { w.at = at; w.last = now; }
    else if (now - w.last > 1.2) return this.drop(w, m, 3);
    else w.at = Math.max(0, w.at - a.v * STEP);
    this.brake(w, m);
    if (!w.spoke && now - this.saidAt > 12 && Math.hypot(this.me.x - a.x, this.me.z - a.z) < 17) {
      w.spoke = true; this.saidAt = now;
      this.say(a, LINES[a.id % LINES.length]);
    }
  }

  private drop(w: Watch, m: Mood, rest: number) {
    m.act = 'none'; m.cap = Infinity; m.brakeUntil = 0;
    this.list.delete(w.a);
    this.rested.set(w.a, this.sim.time + rest);
  }
}

export function mindRunners(ctx: Ctx, sim: Sim) {
  if (refused('mindRunners')) return;
  const police = () => ctx.services.police, life = sim.life, up = life.update.bind(life);
  const o = new Roadside(sim, police, (a, text) => {
    const v = (a.body as { v?: Vehicle } | null)?.v;
    if (!v || v.kind === 'police') return;
    const look = motorist(ctx.services.characters, v);
    const voice = voiceFor(look, look.seed ?? v.id);
    const ped: Ped & { appearance: Appearance } = { id: v.id, position: v.position, state: 'drive', appearance: look, role: look.role, ...voice };
    ctx.events.emit('ped:say', { text: pronouns(text, suspectGender(ctx.services)), x: v.position.x, y: v.position.y + v.size.y + 0.6, z: v.position.z, ped, kind: 'annoyed', ...voice });
  });
  life.update = (dt) => {
    up(dt);
    if (o.busy || (police()?.level ?? 0) > 0) o.update(dt);
  };
}
