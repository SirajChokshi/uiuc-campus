import { peacefulStarts } from '../../player/peaceful-start/start.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { tailed } from '../nreact/tailed.ts';
import { felt } from '../move-crowd/graze.ts';
import type { Agent } from '../agent.ts';
import { line } from '../chatter.ts';
import { resume, traffic, unfinished } from '../ncross/onward.ts';
import { calmly } from '../peaceful-pdata/calm.ts';
import { gaveWay, makeRoom } from '../ncross/siren.ts';
import { stepAside } from '../ncross/creep.ts';
import { brushPast, mayFight } from '../peaceful-react/block.ts';
import { skating } from '../bugactors/skater.ts';
import { hitAt } from './anims.ts';
import { calmBump, chaseAllowed } from '../peaceful-temper/temper.ts';
import { calm, far, type Crowd } from './crowd.ts';
import type { Rolling } from './host.ts';
import { bark } from './lines.ts';
import { bumpLevel, mindOf, retort, type Act } from './mind.ts';
import { startles } from '../ncross/rider.ts';
import { sirenComing } from '../people-search/sirens.ts';

export class Street {
  private c: Crowd;
  private scanT = 0;
  private nearT = 0;
  private level = 0;
  private honks: number[] = [];
  private sirens: Vehicle[] = [];
  private touched = false;
  stunting?: (v: Vehicle) => boolean;

  constructor(c: Crowd) { this.c = c; }
  reset() { this.honks = []; this.sirens = []; this.level = 0; this.touched = false; }

  update(dt: number) {
    const c = this.c, f = c.f;
    if (f.inside) return;
    if (f.onFoot && f.vx * f.vx + f.vz * f.vz > 1 && !skating(c)) this.contact();
    if (!f.onFoot && (this.nearT -= dt) <= 0) { this.nearT = 0.12; this.passing(); }
    if ((this.scanT -= dt) > 0) return;
    this.scanT = 0.25;
    this.listen();
    this.wary();
    tailed(c);
  }


  private contact() {
    const c = this.c, f = c.f, sp = Math.hypot(f.vx, f.vz), ux = f.vx / sp, uz = f.vz / sp;
    const reach = 0.82 + Math.min(sp, 8) * 0.03;
    for (const a of c.sim.agents) {
      if (a.dist > 3) continue;
      const dx = a.position.x - f.x, dz = a.position.z - f.z, d = Math.hypot(dx, dz);
      if (d > 1.9 || d < 1e-3 || Math.abs(a.position.y - f.y) > 1.2) continue;
      const on = (dx * ux + dz * uz) / d;
      if (d > reach) {
        if (sp > 6 && on < 0.1 && on > -0.5 && a.state === 'walk' && !a.mind?.act && c.every('whizz', 9) && c.rng() < 0.7) {
          c.gaze(a, f, 1.5); c.say(a, 'whizz'); c.cue(a, 'shake_head');
        }
        continue;
      }
      if (c.now - (a.mind?.bumped ?? -100) < 1.2) continue;
      const pace = felt(c, a, dx, dz, sp, on);
      if (pace > 0) this.bump(a, dx / d, dz / d, pace, on);
    }
  }

  bump(a: Agent, nx: number, nz: number, sp: number, on: number) {
    const c = this.c, f = c.f, level = calmBump(bumpLevel(sp, on));
    if (!level || a.state === 'down' || a.state === 'hit' || a.state === 'flee' || a.state === 'dodge' || a.state === 'cower') return;
    const k = a.mind?.act?.kind;
    if (k === 'fight' || k === 'shove' || k === 'rise') return;
    const m = mindOf(a);
    if (c.now - m.bumped > 30) m.bumps = 0;
    m.bumped = c.now; m.bumps += level === 'brush' ? 0.6 : 1;
    if (level !== 'brush') m.grudge = c.now;
    if (!mayFight()) m.grudge = -100;
    c.gaze(a, f, 2.5);
    if (a.state === 'sit' || a.state === 'cross') {
      c.out.reacted?.(a, 'bump');
      c.say(a, level === 'brush' ? bark(c.rng, 'sorry') : line(c.rng, 'bump'));
      return;
    }
    if (level === 'bowl' && c.mobile(a)) {
      c.out.reacted?.(a, 'bump'); c.out.jolt?.(0.3);
      c.trouble.topple(a, nx * 3.4, nz * 3.4, 'bowled');
      for (const b of c.people(a.position.x, a.position.z, 7)) if (b !== a && c.free(b) && b.state !== 'sit' && c.rng() < 0.5) {
        const act = c.start(b, 'startle', c.r(1.5, 2.5), 'idle', { look: a.position });
        if (act) c.flash(act, 'gasp');
      }
      return;
    }
    const answer = retort(m, level, Math.ceil(m.bumps), c.rng());
    const hard = level !== 'brush';
    if (k === 'talk') c.talk.end();
    if (!mayFight()) { brushPast(c, a, nx, nz, on); return; }
    const friends = a.group?.members.filter((b) => b !== a) ?? [];
    const act = c.start(a, 'bump', hard ? 0.6 : 0.3, 'idle');
    if (!act) return;
    const push = level === 'shove' ? 4.6 : 3.2;
    const side = nx * f.vz - nz * f.vx > 0 ? -1 : 1, slip = (1 - on) * 0.8;
    if (hard) { act.px = (nx - nz * side * slip) * push; act.pz = (nz + nx * side * slip) * push; }
    else if (c.mobile(a) && c.clear(a, a.position.x - nz * side * 0.9, a.position.z + nx * side * 0.9)) c.walk(a, act, { x: a.position.x - nz * side * 0.9, z: a.position.z + nx * side * 0.9 }, 1.6);
    c.cue(a, null, hard ? 1 : 0.5);
    if (hard) { c.flash(act, 'stagger', 0.5); c.out.jolt?.(level === 'shove' ? 0.22 : 0.12); }
    act.n = ['sorry', 'complain', 'confront', 'shove', 'fight', 'flee'].indexOf(answer);
    if (hard) for (const b of friends) if (b.state === 'walk' && c.mobile(b)) {
      if (answer === 'fight' && mindOf(b).courage > 0.7 && c.trouble.canFight(b)) c.trouble.intervene(b, false);
      else c.gaze(b, f, 3);
    }
  }


  private passing() {
    const c = this.c;
    for (const car of c.host.cars) {
      stepAside(c, car);
      if (!car.player || Math.abs(car.speed) < (car.small ? 6 : 9)) continue;
      if (this.stunting?.(car.v) && c.every('stunt', 8)) for (const a of c.people(car.x, car.z, 25, car.y).slice(0, 6)) {
        if (c.free(a) && a.dist > 6 && c.start(a, 'watch', 3, mindOf(a).social > 0.5 ? 'clap' : 'film', { look: car.v.position })) c.say(a, 'stunt');
      }
      const off = !car.small && !c.sim.net.roadAt(car.x, car.z, 0.5, false);
      for (const a of c.sim.agents) {
        if (a.dist > 9 || !calm(a.state)) continue;
        const ox = a.position.x - car.x, oz = a.position.z - car.z, lf = ox * car.mx + oz * car.mz, lr = Math.abs(oz * car.mx - ox * car.mz) - car.hw;
        if (Math.abs(lf) > car.hl + 1.5 || Math.abs(a.position.y - car.y) > 2.5 || lr < 0) continue;
        if (lr < (car.small ? 1.1 : off ? 3.5 : 1.7)) {
          if (!car.small && !off && a.state !== 'cross' && Math.abs(car.speed) < 14 && !c.sim.net.roadAt(a.position.x, a.position.z, 0.8, false)) continue;
          if (startles(c, a, car, lr)) this.close(a, car);
        }
      }
    }
  }

  private close(a: Agent, car: Rolling) {
    const c = this.c, m = mindOf(a);
    if (c.now < m.cool || a.state === 'cross') return;
    m.cool = c.now + 6;
    if (a.state === 'sit') { c.say(a, car.small ? 'bikeMiss' : 'nearMiss'); c.gaze(a, car.v.position, 3); return; }
    const timid = m.courage < 0.35 && !car.small;
    const act = c.start(a, 'startle', c.r(2, 3.2), timid ? 'catch_breath' : 'angry', { look: car.v.position });
    if (!act) return;
    c.flash(act, car.small ? 'startle' : 'flinch');
    const dx = a.position.x - car.x, dz = a.position.z - car.z, d = Math.hypot(dx, dz) || 1;
    act.px = (dx / d) * 3; act.pz = (dz / d) * 3;
    c.say(a, car.small ? 'bikeMiss' : timid ? 'shaken' : 'nearMiss', timid ? 'panic' : 'annoyed');
  }

  dodged(a: Agent) {
    const c = this.c, m = mindOf(a);
    let car: Vehicle | undefined, best = 30;
    for (const v of c.vehicles) {
      if (v.driver === 'none') continue;
      const d = far(v.position, a.position.x, a.position.z) - (v.driver === 'player' ? 15 : 0);
      if (d < best) { best = d; car = v; }
    }
    if (!car || car.driver !== 'player') return false;
    const small = car.kind === 'bike' || car.kind === 'scooter', off = !small && !c.sim.net.roadAt(a.threatX, a.threatZ, 1, false);
    if (off && m.courage < 0.45) return false;
    const inRoad = !!c.sim.net.roadAt(a.position.x, a.position.z, 0.2, false);
    const timid = m.courage < 0.3, leg = unfinished(c.sim, a);
    if (leg && inRoad && !traffic(c.sim, a, leg)) {
      resume(c.sim, a, leg); m.cool = c.now + 6;
      c.out.reacted?.(a, 'startle'); c.gaze(a, car.position, 1.5); c.cue(a, 'shake_head');
      c.say(a, small ? 'bikeMiss' : timid ? 'shaken' : 'nearMiss', timid ? 'panic' : 'annoyed');
      return true;
    }
    if (leg) c.host.setEdge(a, leg.e, leg.dir, leg.s);
    a.state = 'walk'; if (!leg) a.edge = null;
    const act = c.start(a, 'startle', inRoad ? (leg ? 0.5 : 1.3) : c.r(2.2, 3.4), timid ? 'catch_breath' : 'angry', { look: car.position });
    if (!act) return false;
    act.loose = act.moved = true; m.cool = c.now + 6; act.n = !inRoad && !leg && m.temper > 0.7 ? 1 : 0;
    c.say(a, small ? 'bikeMiss' : timid ? 'shaken' : 'nearMiss', timid ? 'panic' : 'annoyed');
    return true;
  }

  bell(v: Vehicle) {
    const c = this.c, p = v.position;
    if (!(c.out.light?.(v) ?? (v.kind === 'bike' || v.kind === 'scooter'))) return false;
    if (c.f.inside || far(p, c.f.x, c.f.z) > 50) return true;
    const fx = -Math.sin(v.yaw), fz = -Math.cos(v.yaw), sp = Math.abs(v.speed || 0), reach = Math.min(24, 12 + sp * 2);
    const mine = v.driver === 'player', obs = c.sim.obs;
    let spoke = false;
    for (const a of c.people(p.x, p.z, reach, p.y)) {
      const k = a.reaction;
      if (!calm(a.state) || a.state === 'sit' || (k && k !== 'aside' && k !== 'meet' && k !== 'glance')) continue;
      const dx = a.position.x - p.x, dz = a.position.z - p.z, ahead = dx * fx + dz * fz, lat = dz * fx - dx * fz;
      if (ahead < 0.5 || ahead > reach || Math.abs(lat) > 1.8) continue;
      if (a.state === 'cross') { c.gaze(a, p, 1.5); continue; }
      if (!c.mobile(a) && !a.mind?.act?.loose) continue;
      const first = Math.abs(lat) < 0.15 ? (a.id % 2 ? 1 : -1) : Math.sign(lat), onRoad = !!c.sim.net.roadAt(a.position.x, a.position.z, 0.5, false);
      for (const s of [first, -first]) {
        const move = 1.6 - lat * s + (a.id % 3) * 0.12, x = a.position.x - fz * s * move, z = a.position.z + fx * s * move;
        if (!c.spaced(a, x, z, 0.7) || !obs.free(x, z, 0.3) || !obs.clearLine(a.position.x, a.position.z, x, z, 0.2) || (!onRoad && c.sim.net.roadAt(x, z, 0, false))) continue;
        const soon = sp > 1 ? ahead / sp : 1.2;
        const act = c.start(a, 'aside', Math.min(3.5, Math.max(1.4, soon + 0.8)), 'idle', { look: p });
        if (!act) break;
        c.walk(a, act, { x, z }, ahead < 8 ? 2.4 : 1.8);
        if (mine && !spoke && a.dist < 16 && (a.mind!.social > 0.5 || c.rng() < 0.3)) { spoke = c.say(a, 'bell', 'greet'); if (spoke) c.flash(act, 'wave', 1.2); }
        break;
      }
    }
    return true;
  }

  horn(v: Vehicle) {
    const c = this.c, p = v.position;
    if (c.f.inside || far(p, c.f.x, c.f.z) > 50) return;
    const mine = v.driver === 'player';
    if (!mine && !c.every('aiHorn', 6)) return;
    this.honks = this.honks.filter((t) => c.now - t < 10);
    if (mine) this.honks.push(c.now);
    const pestering = mine && this.honks.length >= 3;
    let n = 0, spoke = c.sim.agents.some((a) => a.lastSaid === c.now && far(a.position, p.x, p.z) < 26);
    const list = c.people(p.x, p.z, 22, p.y).sort((a, b) => far(a.position, p.x, p.z) - far(b.position, p.x, p.z));
    for (const a of list) {
      if (!calm(a.state)) continue;
      c.gaze(a, p, 2.5);
      const k = a.mind?.act?.kind;
      if (k && k !== 'watch' && k !== 'startle') continue;
      if (a.state === 'cross') continue;
      const m = mindOf(a), chatty = !spoke && far(a.position, p.x, p.z) < 17;
      if (c.rng() > (pestering ? 0.85 : mine ? 0.55 : 0.25) || n >= 6) continue;
      const jolly = !pestering && (m.social > 0.6 || (a.ch === 'night' && m.social > 0.35));
      const cross = pestering ? m.temper > 0.25 : m.temper > 0.6;
      const kind = jolly ? 'hornHi' : pestering ? 'hornAgain' : 'hornSide';
      if (chatty && (jolly || cross)) spoke = c.say(a, kind, jolly ? 'greet' : 'annoyed');
      if (a.state === 'sit') continue;
      const d = far(a.position, p.x, p.z);
      c.after(0.05 + d * 0.012 + c.r(0, 0.2), a, () => {
        if (!c.free(a)) return;
        const anim = jolly ? (a.ch === 'night' || c.rng() < 0.3 ? 'cheer_jump' : 'wave') : cross ? (pestering ? 'hands_on_hips' : 'angry') : 'idle';
        const act = c.start(a, 'watch', cross || jolly ? c.r(2, 3) : c.r(1.2, 2.2), anim, { look: p });
        if (act && d < 9 && m.courage < 0.3) c.flash(act, 'startle');
      });
      n++;
    }
  }

  sirenNear(x: number, z: number) {
    for (const v of this.sirens) if (sirenComing(v, x, z)) return true;
    return false;
  }

  private listen() {
    const c = this.c, f = c.f;
    this.sirens.length = 0;
    for (const v of c.vehicles) if (v.siren && Math.abs(v.position.x - f.x) < 110 && Math.abs(v.position.z - f.z) < 110) this.sirens.push(v);
    if (!this.sirens.length) return;
    let watching = c.count('watch');
    for (const v of this.sirens) {
      const p = v.position, fx = -Math.sin(v.yaw), fz = -Math.cos(v.yaw), moving = Math.abs(v.speed) > 4;
      const chase = c.sim.wanted >= 2 && !f.onFoot && (c.out.chasing?.() ?? true) && v.driver !== 'player';
      if (!moving) {
        if (v.driver !== 'player' && c.sim.wanted === 0 && c.every('unit', 90) && !c.trouble.seenAt(p.x, p.z)) c.trouble.scene(p.x, p.z, p.y, 7, 'lights');
        continue;
      }
      for (const a of c.people(p.x, p.z, 32, p.y)) {
        if (a.dist > 60 || !calm(a.state)) continue;
        const ox = a.position.x - p.x, oz = a.position.z - p.z, ahead = ox * fx + oz * fz;
        if (ahead < -8) continue;
        c.gaze(a, chase ? f : p, 1.5);
        const m = mindOf(a);
        if (!c.free(a) || c.now < m.cool) continue;
        m.cool = c.now + 20;
        if (Math.abs(oz * fx - ox * fz) < 3.5 && ahead > 0 && c.sim.net.roadAt(a.position.x, a.position.z, 0, false)) { if (!calmly() && !gaveWay(c.sim, a) && !makeRoom(c.sim, a, p.x, p.z, fx, fz)) c.flee(a, p.x, p.z, 3); continue; }
        if (a.state === 'wait') { c.say(a, 'siren', 'annoyed'); continue; }
        if (watching > 10 * c.budget + 3 || c.rng() > 0.25 + m.nosy * 0.55) continue;
        const film = (chase || c.sim.wanted >= 2) && m.nosy > 0.5;
        const act = c.start(a, 'watch', c.r(3, 5.5), film ? 'film' : c.rng() < 0.25 ? 'point' : 'idle', { look: chase ? f : p, show: film ? 'phone' : 'idle' });
        if (!act) continue;
        watching++;
        if (c.every('sirenSay', 7)) c.say(a, chase ? 'chase' : 'siren', 'annoyed');
      }
    }
  }

  spill(x: number, y: number, z: number) {
    const c = this.c;
    if (!c.every('spill', 8)) return;
    const list = c.people(x, z, 14, y).filter((a) => c.free(a)).sort((a, b) => far(a.position, x, z) - far(b.position, x, z));
    list.slice(0, 3).forEach((a, i) => {
      const act = c.start(a, 'watch', i ? 2.5 : 4, i ? 'gasp' : 'talk');
      if (act && !i) { c.say(a, 'spill', 'greet', true); if (c.mobile(a)) { const to = c.standOff(a, x, z, 2.2); if (to && far(a.position, x, z) > 3.5) c.walk(a, act, to, 2.4); } }
    });
  }


  private wary() {
    const c = this.c, f = c.f, L = c.sim.wanted;
    if (L !== this.level) { if (L > this.level) this.touched = false; this.level = L; }
    if (L <= 0 || !f.onFoot) return;
    const r = L === 1 ? 7 : L === 2 ? 11 : 16;
    for (const a of c.people(f.x, f.z, r)) {
      if (!calm(a.state)) continue;
      c.gaze(a, f, 1.5);
      const k = a.reaction;
      if (k ? k !== 'glance' && k !== 'meet' && k !== 'shelter' && k !== 'play' : !c.free(a)) continue;
      const m = mindOf(a);
      if (c.now < m.cool) continue;
      const d = far(a.position, f.x, f.z), bolt = L >= 3 || (L === 2 && m.courage < 0.2 && d < 6), stuck = a.state === 'sit';
      if (stuck && !bolt && L === 1) continue;
      if (this.touched && !(L >= 3 && d < 10) && c.rng() > 0.3 + L * 0.2 - m.courage * 0.25) { m.cool = c.now + 4; continue; }
      m.cool = c.now + 25; this.touched = true;
      if (bolt || stuck) {
        if (L >= 4 && m.courage < 0.15) c.cower(a, f.x, f.z, c.r(2, 4)); else { c.flee(a, f.x, f.z, c.r(6, 10)); if (L >= 4) c.trouble.infect(a, 0.5); }
        if (c.every('wantedSay', 5)) c.say(a, 'fleeWanted', 'panic');
        continue;
      }
      if (L === 2 && m.courage > 0.65 && f.others?.some((o) => far(o.position, f.x, f.z) < 30)) {
        if (c.start(a, 'point', 3, 'point') && c.every('wantedSay', 4)) c.say(a, 'pointOut', 'annoyed');
        continue;
      }
      if (L === 2 && m.nosy > 0.7 && d > 5) { c.trouble.report(a); continue; }
      const act = c.start(a, 'avoid', c.r(2, 3.2), L === 1 ? 'idle' : 'calm_down');
      if (!act) continue;
      if (d < (L === 1 ? 4 : 8)) c.retreat(a, act, f.x, f.z, L === 1 ? 1.6 : 3.2, L === 1 ? 1.4 : 2.1);
      if (c.every('wantedSay', 8)) c.say(a, L === 1 ? 'wary' : 'avoid', 'annoyed');
    }
  }


  tick(a: Agent, act: Act) {
    const c = this.c, f = c.f, d = far(a.position, f.x, f.z), over = act.t >= act.len;
    switch (act.kind) {
      case 'bump': {
        if (!over) return;
        const answer = (['sorry', 'complain', 'confront', 'shove', 'fight', 'flee'] as const)[act.n];
        if (act.phase === 1) return c.end(a);
        switch (answer) {
          case 'sorry': c.next(act, 1.3, 'apologize'); c.say(a, 'sorry', 'greet'); return;
          case 'complain': c.next(act, 1.6, 'shake_head'); c.say(a, a.mind!.bumps > 1 ? 'shoved' : line(c.rng, 'bump')); return;
          case 'confront': { c.say(a, 'confront', 'annoyed', true); const n = c.start(a, 'confront', 3.5, 'angry'); if (n) c.flash(n, 'point'); return; }
          case 'shove': c.say(a, 'confront', 'annoyed', true); c.start(a, 'shove', 2.5, 'guard'); return;
          case 'fight': if (c.trouble.canFight(a)) c.trouble.intervene(a, true, 'standUp'); else c.start(a, 'confront', 3, 'angry'); return;
          case 'flee': c.say(a, 'avoid', 'panic'); c.flee(a, f.x, f.z, 6); return;
          default: { const never: never = answer; void never; }
        }
        return;
      }
      case 'confront':
        if (d > 7 || !f.onFoot || (over && act.phase === 1)) return c.end(a);
        if (!over) return;
        c.next(act, 0.8, 'shrug');
        return;
      case 'shove':
        if (!peacefulStarts()) return c.end(a);
        if (act.phase === 0) {
          if (over || !f.onFoot || d > 5) return c.end(a);
          if (d > 1.25) {
            if (act.check <= 0) { act.check = 0.25; if (!this.approach(a, act, 0.8, 2.2)) return c.end(a); }
            return;
          }
          act.go = null; c.next(act, 0.9, 'angry'); c.flash(act, 'shove');
          c.say(a, 'shoveBack', 'annoyed', true);
          c.after(hitAt('shove', 0.25), a, () => { if (a.mind?.act === act && far(a.position, f.x, f.z) < 1.8) c.out.strike?.(a, 0); });
          return;
        }
        if (over && !c.start(a, 'confront', 1.8, 'hands_on_hips')) c.end(a);
        return;
      case 'startle':
        if (act.n === 1 && act.t > 0.5) {
          act.n = 0;
          if (!chaseAllowed()) return;
          const k = 3 / (far(a.position, act.lx, act.lz) || 1), x = a.position.x + (act.lx - a.position.x) * k, z = a.position.z + (act.lz - a.position.z) * k;
          if (!c.sim.net.roadAt(a.position.x, a.position.z, 0.3, false) && c.clear(a, x, z)) c.walk(a, act, { x, z }, 3.2);
        }
        if (over) c.end(a);
        return;
      default:
        if (over && (!act.go || act.t > act.len + 2)) c.end(a);
    }
  }

  approach(a: Agent, act: Act, gap: number, speed: number) {
    const c = this.c, f = c.f, dx = a.position.x - f.x, dz = a.position.z - f.z, d = Math.hypot(dx, dz) || 1;
    const x = f.x + (dx / d) * gap, z = f.z + (dz / d) * gap;
    if (act.go && far(act.go, x, z) < 0.3) { act.speed = speed; return true; }
    if (!c.cut(a) || c.sim.obs.crossesWall(a.position.x, a.position.z, x, z)) return false;
    act.go = { x, z }; act.speed = speed; act.moved = true;
    return true;
  }
}
