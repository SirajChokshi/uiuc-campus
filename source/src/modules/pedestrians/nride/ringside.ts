import type { Ctx, GameEvents } from '../../../core/types.ts';
import type { Anim } from '../../characters/api.ts';
import type { Fighter, MeleeEnd, MeleeService } from '../../player/api.ts';
import type { Agent } from '../agent.ts';
import type { SayKind } from '../api.ts';
import { standingBy } from '../entry-foes/friends.ts';
import { mayFight } from '../peaceful-react/block.ts';
import { far, type Crowd } from '../reactions/crowd.ts';
import { mindOf, type Act, type Moving, type Traits } from '../reactions/mind.ts';
import { angleDiff, clamp, pick, segT, type Sample } from '../util.ts';
import { arenaAt, edgeSpot, onEdge, stands, type Arena } from './arena.ts';
import { CALLS, type Call } from './calls.ts';

export type Part = 'film' | 'plead' | 'scold' | 'egg' | 'watch' | 'call';
type Moment = 'hard' | 'down' | 'slip' | 'hurt';

const TICK = 0.25;
const REACH = 28;
const ROOM = 4.2;
const VIEW = 7;
const spot: Sample = { x: 0, z: 0, dx: 0, dz: 0 };

export function partFor(t: Traits, sport: boolean, roll: number): Part {
  if (sport) return t.nosy > 0.7 && roll < 0.6 ? 'film' : t.social + roll * 0.4 > 0.55 ? 'egg' : 'watch';
  if (t.temper > 0.72 && t.nosy > 0.45 && roll < 0.7) return 'egg';
  if (t.nosy > 0.62 && roll < 0.65) return 'film';
  if (t.temper > 0.6) return 'scold';
  if (t.social > 0.5) return 'plead';
  return 'watch';
}

export function drawnIn(t: Traits, d: number, sport: boolean, roll: number) {
  if (!sport && t.courage < 0.12) return false;
  return roll < 0.6 + t.nosy * 0.6 + (sport ? 0.15 : 0) - d / 45;
}

const MOST: Record<Part, number> = { film: 3, plead: 2, scold: 2, egg: 2, watch: 99, call: 1 };
const REST: Record<Part, readonly Anim[]> = {
  film: ['film'], plead: ['calm_down', 'idle'], scold: ['hands_on_hips', 'angry'], egg: ['idle', 'cheer_pump'], watch: ['idle', 'hands_on_hips', 'idle'], call: ['phone_call'],
};
const SPEAKS: Record<Part, Call> = { film: 'film', plead: 'stop', scold: 'scold', egg: 'egg', watch: 'open', call: 'open' };

function answer(part: Part, m: Moment, sport: boolean): readonly Anim[] {
  if (part === 'call') return [];
  if (part === 'film') return m === 'down' ? ['gasp'] : [];
  switch (m) {
    case 'down':
      if (part === 'egg') return sport ? ['cheer_jump', 'cheer'] : ['cheer_jump', 'gasp'];
      if (sport) return ['clap', 'gasp', 'cheer_pump'];
      return part === 'plead' ? ['gasp', 'startle'] : part === 'scold' ? ['point', 'gasp'] : ['gasp', 'flinch', 'startle'];
    case 'hard':
      if (part === 'egg') return ['cheer_pump', 'cheer', 'clap'];
      if (sport) return ['clap', 'point', 'cheer_pump'];
      return part === 'plead' ? ['flinch', 'gasp'] : part === 'scold' ? ['shake_head', 'point'] : ['gasp', 'flinch', 'point'];
    case 'slip':
      if (part === 'egg') return sport ? ['clap', 'cheer_pump'] : ['laugh', 'clap'];
      return sport ? ['clap', 'nod'] : ['gasp', 'point'];
    case 'hurt':
      if (sport) return ['gasp', 'flinch', 'shake_head'];
      return part === 'egg' ? ['cheer_pump', 'laugh'] : part === 'scold' ? ['shake_head'] : ['gasp', 'flinch'];
    default: { const never: never = m; return never; }
  }
}

interface Fan { a: Agent; act: Act; part: Part; ring: number; fidget: number; moved: number; until: number; arrived: boolean; leg: boolean; legs: number }
interface Bout {
  mid: Moving; sport: boolean; last: number; drawAt: number; reactAt: number; sayAt: number;
  fans: Fan[]; seen: Set<number>; said: Set<string>; pending: number; opened: boolean;
  over: number;
  helper: { a: Agent; act: Act; v: Agent; since: number; knelt: number; up: number; spoke: boolean } | null;
  fallen: Fighter | null;
  arena: Arena | null;
}

export class Ringside {
  private c: Crowd;
  private melee: () => MeleeService | undefined;
  bout: Bout | null = null;
  private ticked = -100;
  private gen = 0;

  constructor(c: Crowd, melee: () => MeleeService | undefined) { this.c = c; this.melee = melee; }

  private get allowed() { const c = this.c; return c.f.onFoot && !c.f.inside && c.sim.wanted < 3; }
  private foes() { return (this.melee()?.hostile ?? []).filter((f) => !f.body?.officer && far(f.position, this.c.f.x, this.c.f.z) < 14); }

  private stir(f: Fighter | undefined) {
    if (!mayFight()) return null;
    const c = this.c;
    if (!f || f.body?.officer || !this.allowed) return null;
    let b = this.bout;
    if (b && b.over >= 0) {
      const keep = b.sport === f.scripted ? b.fans.filter((w) => this.holds(w)) : [];
      this.dismiss(b, keep.length > 0);
      b = this.bout = this.open(f);
      for (const w of keep) { w.act.look = b.mid; w.until = Infinity; w.act.pose = pick(c.rng, REST[w.part]); b.fans.push(w); b.seen.add(w.a.id); }
    }
    b ??= this.bout = this.open(f);
    b.last = c.now;
    this.wake();
    return b;
  }

  private open(f: Fighter): Bout {
    const c = this.c, p = f.position;
    return {
      mid: { x: (p.x + c.f.x) / 2, y: c.f.y, z: (p.z + c.f.z) / 2 }, sport: f.scripted, last: c.now,
      drawAt: c.now + 0.6, reactAt: 0, sayAt: c.now + (f.scripted ? 3 : 2),
      fans: [], seen: new Set(), said: new Set(), pending: 0, opened: false, over: -1, helper: null, fallen: null, arena: f.scripted ? arenaAt(c, p.x, p.z) : null,
    };
  }

  crime(ped: unknown) { const b = this.bout; if (b?.sport && b.over < 0 && this.foes().some((f) => f.ped === ped)) b.sport = false; }

  private wake() {
    if (this.c.now - this.ticked < 1.5) return;
    if (this.ticked > -100 && this.bout) { this.bout.seen.clear(); this.bout.pending = 0; }
    const g = ++this.gen;
    this.ticked = this.c.now;
    const loop = () => {
      if (g !== this.gen) return;
      this.ticked = this.c.now;
      this.tick();
      if (this.bout) this.c.after(TICK, null, loop); else this.ticked = -100;
    };
    this.c.after(TICK, null, loop);
  }

  hit(e: GameEvents['melee:hit']) {
    const b = this.stir(e.fighter);
    if (!b || e.outcome === 'blocked' || e.outcome === 'ko' || e.outcome === 'knockdown') return;
    if (e.by === 'opponent') this.react(b, 'hurt');
    else if (e.heavy || e.counter || e.combo >= 3 || this.c.rng() < 0.35) this.react(b, 'hard');
  }
  windup(e: GameEvents['melee:windup']) { this.stir(e.fighter); }
  evade(e: GameEvents['melee:evade']) { const b = this.stir(e.fighter); if (b) this.react(b, 'slip'); }
  down(e: GameEvents['melee:knockdown']) {
    const b = this.stir(e.fighter);
    if (b && !e.ko) this.react(b, 'down');
  }
  end(e: GameEvents['melee:end']) {
    const b = this.bout;
    if (!b || b.over >= 0 || e.fighter.body?.officer || this.foes().some((f) => f !== e.fighter)) return;
    this.close(b, e.reason, e.fighter);
  }

  private holds(w: { a: Agent; act: Act }) { return w.a.alive && w.a.mind?.act === w.act && w.a.state === w.act.show; }
  private keep(act: Act) { act.len = act.t + 2.5; act.check = 5; act.scene = null; }
  private gesture(w: Fan, anim: Anim, t = 1.6) { this.c.flash(w.act, anim, t); w.fidget = Math.max(w.fidget, this.c.now + 2.5); }

  private react(b: Bout, m: Moment) {
    const c = this.c, big = m === 'down';
    if (c.now < b.reactAt && !(big && c.now > b.reactAt - 1)) return;
    b.reactAt = c.now + (big ? 1.6 : 1.3);
    let speaker: Fan | null = null;
    for (const w of b.fans) {
      if (!this.holds(w) || w.act.go) continue;
      const list = answer(w.part, m, b.sport);
      if (!list.length || c.rng() > (big ? 0.9 : 0.65)) continue;
      const anim = pick(c.rng, list);
      c.after((big ? 0.35 : 0.1) + c.r(0, 0.35), null, () => { if (this.holds(w) && !w.act.go) this.gesture(w, anim, big ? 2 : 1.4); });
      if (!speaker || w.part === 'egg') speaker = w;
    }
    if (b.sport && big && b.fans.length >= 3 && c.every('ringCheer', 6)) c.out.sound?.(null, 'cheer');
    if (speaker && (big || c.rng() < 0.75)) {
      const w = speaker, what: Call = b.sport && (m === 'hard' || m === 'down') ? 'cheer' : m;
      c.after(big ? 0.5 : 0.25, null, () => { if (this.holds(w) && b.over < 0) this.say(b, w.a, what, big); });
    }
  }

  private say(b: Bout, a: Agent, what: Call, urgent = false, force = false) {
    const c = this.c;
    const busy = !!c.out.busy?.();
    if (c.now < b.sayAt - (urgent && !busy ? 1.5 : 0)) return false;
    const all = CALLS[what], fresh = all.filter((l) => !b.said.has(l)), text = pick(c.rng, fresh.length ? fresh : all);
    const kind: SayKind = b.sport || what === 'egg' || what === 'tend' || what === 'slip' ? 'greet' : 'annoyed';
    if (!c.say(a, text, kind, force)) return false;
    b.said.add(text);
    b.sayAt = c.now + (busy ? c.r(6, 8) : c.r(3.6, 5));
    return true;
  }

  tick() {
    const b = this.bout, c = this.c;
    if (!b) return;
    b.fans = b.fans.filter((w) => this.holds(w));
    if (b.over >= 0) { this.after(b); return; }
    const foes = this.foes();
    if (!this.allowed) { this.dismiss(b); return; }
    if (!foes.length) { this.close(b, 'escaped', null); return; }
    if (c.now - b.last > 12) { this.close(b, 'released', null); return; }
    if (b.arena && !stands(c, b.arena)) { this.close(b, 'released', null); return; }
    let x = c.f.x, z = c.f.z;
    for (const f of foes) { x += f.position.x; z += f.position.z; }
    b.mid.x = x / (foes.length + 1); b.mid.y = c.f.y; b.mid.z = z / (foes.length + 1);
    this.adopt(b);
    if (c.now >= b.drawAt) { b.drawAt = c.now + 1; this.draw(b); }
    if (!b.arena) { this.settle(b); this.holdBack(b); }
    for (const w of b.fans) this.mind(b, w, foes);
    if (c.now >= b.sayAt + (b.opened ? 1.5 : 0.5) && b.fans.length) {
      const ready = b.fans.filter((w) => !w.act.go && w.part !== 'call' && w.a.dist < 16);
      if (ready.length) {
        const w = pick(c.rng, ready);
        const what: Call = b.sport ? (w.part === 'film' ? 'film' : 'cheer') : !b.opened ? 'open' : w.part === 'watch' ? 'stop' : SPEAKS[w.part];
        if (this.say(b, w.a, what)) {
          b.opened = true;
          if (w.part === 'plead' || w.part === 'scold' || w.part === 'watch') this.gesture(w, w.part === 'plead' ? 'calm_down' : 'point');
          else if (w.part === 'egg') this.gesture(w, 'cheer_pump');
        }
      }
    }
  }

  private inView(b: Bout) { let n = 0; for (const w of b.fans) { const q = w.act.go ?? w.a.position; if (w.leg || this.off(b, q.x, q.z) < 0.7) n++; } return n; }

  private get cap() { return Math.round(4 + 5 * this.c.budget); }

  private adopt(b: Bout) {
    const c = this.c;
    for (const a of c.acting) {
      const k = a.reaction;
      if (k !== 'film' && k !== 'gape' && k !== 'report') continue;
      const act = a.mind!.act!, s = act.scene as { kind?: string } | null;
      if (b.over >= 0 && c.sim.net.roadAt(a.position.x, a.position.z, 0.4, false)) continue;
      if ((s && s.kind !== 'brawl') || far(a.position, b.mid.x, b.mid.z) > REACH || b.fans.some((w) => w.a === a)) continue;
      const part = k === 'report' ? 'call' : this.cast(b, a, k === 'film' ? 'film' : null);
      act.look = b.mid;
      if (part !== 'film' && k === 'film') { act.kind = 'gape'; a.state = act.show = 'idle'; }
      act.pose = pick(c.rng, REST[part]);
      this.join(b, a, act, part);
    }
  }

  private cast(b: Bout, a: Agent, want: Part | null): Part {
    const part = want ?? partFor(mindOf(a), b.sport, this.c.rng());
    const most = b.sport && part === 'egg' ? 99 : MOST[part];
    return b.fans.filter((w) => w.part === part).length < most ? part : 'watch';
  }

  private join(b: Bout, a: Agent, act: Act, part: Part) {
    const c = this.c, m = mindOf(a);
    const ring = (part === 'plead' || part === 'egg' ? 5.2 : part === 'call' ? 8 : 5.6) + (1 - m.courage) * 1.2 + c.r(0, 1.2);
    const w: Fan = { a, act, part, ring, fidget: c.now + c.r(1.5, 4), moved: -10, until: Infinity, arrived: false, leg: false, legs: 0 };
    b.fans.push(w); b.seen.add(a.id);
    this.keep(act);
    this.place(b, w, true);
    return w;
  }

  private take(b: Bout, a: Agent, loose = a.state === 'sit') {
    const c = this.c, part = this.cast(b, a, null), film = part === 'film';
    const act = c.start(a, film ? 'film' : 'gape', 3, pick(c.rng, REST[part]), { look: b.mid, show: film ? 'phone' : 'idle', loose });
    return act ? this.join(b, a, act, part) : null;
  }

  private able(a: Agent) {
    const c = this.c, k = a.reaction;
    if (k ? k !== 'glance' && k !== 'meet' && k !== 'avoid' && k !== 'watch' : !c.free(a)) return false;
    if (k && (a.mind!.pending || (k === 'watch' && a.mind!.act!.look !== c.f))) return false;
    return a.state !== 'wait' && a.mind?.rider !== 'on' && !a.hits && c.now - mindOf(a).grudge > 40;
  }
  private sees(a: Agent, at: Moving) { return !this.c.sim.obs.crossesWall(a.position.x, a.position.z, at.x, at.z); }

  private draw(b: Bout) {
    const c = this.c, { x, z } = b.arena ?? b.mid, y = b.mid.y;
    let room = this.cap - b.fans.length - b.pending;
    if (room <= 0) return;
    const list = c.people(x, z, b.arena ? b.arena.r + 24 : REACH, y).filter((a) => !b.seen.has(a.id) && !a.npc);
    const cost = (a: Agent) => far(a.position, x, z) + this.off(b, a.position.x, a.position.z) * 5;
    list.sort((p, q) => cost(p) - cost(q));
    let now = 0;
    for (const a of list) {
      if (room <= 0 || now >= (b.fans.length ? 4 : 7)) break;
      if (!this.able(a)) continue;
      const m = mindOf(a), p = a.position, d = far(p, x, z), thin = b.fans.length + b.pending < 4;
      if (b.arena && d < b.arena.r + 1) continue;
      if (!b.arena && d > 16 && a.state === 'walk' && (a.velocity.x * (x - p.x) + a.velocity.z * (z - p.z)) / d > 0.7) { c.gaze(a, b.mid, 2); continue; }
      if (!this.sees(a, b.mid)) continue;
      b.seen.add(a.id);
      c.gaze(a, b.mid, 6);
      if (!drawnIn(m, b.arena ? d - b.arena.r : d, b.sport, c.rng() * (thin ? 0.5 : 1))) continue;
      if (a.state === 'sit' && (d > 14 || m.nosy < 0.6 || !c.mobile(a))) continue;
      if (a.jogger && m.nosy < 0.7) continue;
      room--; now++; b.pending++;
      c.after(c.r(0, 0.4) + d * 0.02, null, () => {
        b.pending--;
        if (this.bout !== b || b.over >= 0 || !a.alive || !this.able(a)) return;
        const w = this.take(b, a);
        if (!w || w.act.go) return;
        if (w.part !== 'film') this.gesture(w, b.sport ? 'point' : pick(c.rng, ['gasp', 'point', 'startle'] as const));
      });
    }
  }

  private settle(b: Bout) {
    const c = this.c, { x, y, z } = b.mid;
    if (b.fans.length >= this.cap - 1) return;
    for (const a of c.people(x, z, 16, y)) {
      if (a.state !== 'flee' || b.seen.has(a.id) || a.hits || a.airborne || a.edge?.deck || a.edge?.kind === 'crossing') continue;
      const p = a.position, m = mindOf(a);
      if (m.panic > 0.5 || far(p, x, z) < 6.5 + (1 - m.courage) * 2.5 || far({ x: a.threatX, z: a.threatZ }, x, z) > 12) continue;
      if (c.sim.net.roadAt(p.x, p.z, 0.6, false) || !c.mobile(a) || !this.sees(a, b.mid)) continue;
      b.seen.add(a.id);
      if (c.rng() > 0.25 + m.nosy * 0.6 + (b.fans.length < 4 ? 0.25 : 0)) continue;
      a.state = 'walk'; a.timer = 20; a.next = null; a.stuck = 0; m.panic = 0;
      const w = this.take(b, a, true);
      if (w && !w.act.go) this.gesture(w, 'gasp');
      if (b.fans.length >= this.cap - 1) return;
    }
  }

  private holdBack(b: Bout) {
    const c = this.c, { x, y, z } = b.mid;
    for (const a of c.people(x, z, 8, y)) {
      if (a.state !== 'walk' || a.npc || a.mind?.act || a.mind?.rider === 'on') continue;
      const p = a.position, d = far(p, x, z), v = Math.hypot(a.velocity.x, a.velocity.z);
      if (d > ROOM) {
        if (v < 0.3) continue;
        const ex = p.x + (a.velocity.x / v) * 5, ez = p.z + (a.velocity.z / v) * 5, t = segT(x, z, p.x, p.z, ex, ez);
        if (Math.hypot(p.x + (ex - p.x) * t - x, p.z + (ez - p.z) * t - z) > 3.2) continue;
      }
      if (a.group && a.group.leader !== a && d > ROOM) continue;
      if (b.fans.length < this.cap + 3) {
        const w = this.take(b, a);
        if (w) { if (!w.act.go) this.gesture(w, 'startle'); continue; }
      }
      const follower = !!a.group && a.group.leader !== a;
      if (a.edge && !a.goal && !follower) {
        const e = a.edge;
        e.line.sample(a.dir > 0 ? a.s : e.len - a.s, spot);
        if ((spot.dx * (x - p.x) + spot.dz * (z - p.z)) * a.dir <= 0) continue;
        if (a.mind?.errand) c.living.done(a);
        a.dir = -a.dir; a.s = e.len - a.s; a.next = null; a.veer = a.avoid = 0;
      } else if (d < ROOM) { b.seen.add(a.id); c.flee(a, x, z, 3); }
    }
  }

  private off(b: Bout, x: number, z: number) { return Math.abs(angleDiff(Math.atan2(this.c.f.fz, this.c.f.fx), Math.atan2(z - b.mid.z, x - b.mid.x))); }

  private blocks(b: Bout, x: number, z: number) {
    const f = this.c.f, dx = x - b.mid.x, dz = z - b.mid.z, ahead = dx * f.fx + dz * f.fz;
    return ahead < -1 && ahead > -11 && Math.abs(dx * f.fz - dz * f.fx) < 2.6;
  }

  private place(b: Bout, w: Fan, first: boolean) {
    const c = this.c, { a, act } = w, p = a.position, { x, z } = b.mid, d = far(p, x, z);
    w.moved = c.now; w.leg = false;
    if (b.arena) {
      const o = b.arena, edge = onEdge(o, p.x, p.z);
      if ((edge && this.off(b, p.x, p.z) < 0.8) || (!act.loose && !c.mobile(a))) return;
      const next = edgeSpot(c, o, a, (a.id % 5) * 0.3);
      if (!next || (edge && this.off(b, next.to.x, next.to.z) > this.off(b, p.x, p.z) - 0.2)) return;
      w.legs++; w.leg = next.leg && w.legs < 8;
      c.walk(a, act, next.to, clamp(2 + far(p, next.to.x, next.to.z) * 0.15, 2.4, 3.8));
      return;
    }
    const inRoad = !!c.sim.net.roadAt(p.x, p.z, 0.4, false), off = this.off(b, p.x, p.z);
    const fits = d > ROOM + 0.6 && d < w.ring + 2.5 && !inRoad;
    if (fits && off < 0.7 && (!first || c.spaced(a, p.x, p.z, 1))) { if (first) act.go = null; return; }
    if (!act.loose && !c.mobile(a)) return;
    const base = Math.atan2(p.z - z, p.x - x), view = Math.atan2(c.f.fz, c.f.fx);
    let best: { x: number; z: number } | null = null, leg = false;
    const low = fits ? 1.5 + off * VIEW : Infinity;
    const tries: { ang: number; r: number; cost: number }[] = [];
    for (let k = 0; k < 20; k++) {
      const ang = view + (k % 2 ? 1 : -1) * (Math.floor(k / 2) + 0.3) * 0.31, turn = Math.abs(angleDiff(base, ang));
      for (const r of [w.ring, w.ring + 2]) tries.push({ ang, r, cost: turn * w.ring * 1.1 + Math.max(0, turn - 1.4) * 12 + Math.max(0, Math.abs(angleDiff(view, ang)) - 0.3) * VIEW + (r - w.ring) });
    }
    tries.sort((u, v) => u.cost - v.cost);
    for (const q of tries) {
      if (q.cost >= low) break;
      const tx = x + Math.cos(q.ang) * q.r, tz = z + Math.sin(q.ang) * q.r;
      if (this.blocks(b, tx, tz) || !c.spaced(a, tx, tz, 1.6)) continue;
      const turn = angleDiff(base, q.ang);
      if (Math.abs(turn) > 0.8 && d < 16) {
        const ang = base + Math.sign(turn) * 0.75, r = Math.max(w.ring, Math.min(d, w.ring + 3)), lx = x + Math.cos(ang) * r, lz = z + Math.sin(ang) * r;
        if (!c.sim.obs.free(tx, tz, 0.35) || c.sim.net.roadAt(tx, tz, 0.6, false) || !c.clear(a, lx, lz)) continue;
        best = { x: lx, z: lz }; leg = true;
      } else {
        if (!c.clear(a, tx, tz)) continue;
        best = { x: tx, z: tz };
      }
      break;
    }
    if (!best && !fits) best = this.kerb(b, w);
    if (!best && !fits && d > w.ring + 3) {
      for (const k of [0.7, 0.45]) for (const s of [0, 0.35, -0.35]) {
        if (best) break;
        const len = (d - w.ring) * k, ang = base + Math.PI + s, tx = p.x + Math.cos(ang) * len, tz = p.z + Math.sin(ang) * len;
        if (c.spaced(a, tx, tz, 1.3) && c.clear(a, tx, tz)) { best = { x: tx, z: tz }; leg = true; }
      }
    }
    if (!best) {
      if (d < ROOM) c.retreat(a, act, x, z, w.ring - d, 3);
      return;
    }
    const walk = far(p, best.x, best.z);
    if (walk < 0.8) return;
    w.legs++; w.leg = leg && w.legs < 6;
    c.walk(a, act, best, d < ROOM + 0.6 ? 3.2 : leg ? 3.2 : clamp(1.8 + walk * 0.2, 2, 3.8));
  }

  private kerb(b: Bout, w: Fan) {
    const c = this.c, p = w.a.position, { x, z } = b.mid, d = far(p, x, z), spots: { x: number; z: number; cost: number }[] = [];
    for (const e of c.sim.net.edgesNear(x, z, 13)) {
      if (e.kind === 'crossing' || e.kind === 'steps' || e.cross || e.deck || e.through || e.clipped || e.passage) continue;
      const s0 = e.line.project(x, z);
      for (let k = -12; k <= 12; k += 2) {
        if (s0 + k < 0 || s0 + k > e.len) continue;
        e.line.sample(s0 + k, spot);
        const r = far(spot, x, z), t = segT(x, z, p.x, p.z, spot.x, spot.z);
        if (r < ROOM + 1 || r > 13 || this.blocks(b, spot.x, spot.z)) continue;
        if (Math.hypot(p.x + (spot.x - p.x) * t - x, p.z + (spot.z - p.z) * t - z) < Math.min(ROOM - 0.4, d - 0.3)) continue;
        spots.push({ x: spot.x, z: spot.z, cost: far(p, spot.x, spot.z) * 0.8 + Math.abs(r - w.ring) * 1.5 + this.off(b, spot.x, spot.z) * 3 });
      }
    }
    spots.sort((u, v) => u.cost - v.cost);
    return spots.find((q) => c.spaced(w.a, q.x, q.z, 1.4) && c.clear(w.a, q.x, q.z)) ?? null;
  }

  private mind(b: Bout, w: Fan, foes: readonly Fighter[]) {
    const c = this.c, { a, act } = w, p = a.position, d = far(p, b.mid.x, b.mid.z);
    this.keep(act);
    if (b.arena) {
      if (act.go) return;
      if (w.leg || (c.now - w.moved > 4 && w.legs < 8 && (!onEdge(b.arena, p.x, p.z) || (this.off(b, p.x, p.z) > 1.1 && this.inView(b) < 4)))) this.place(b, w, false);
      if (act.go) return;
      if (far(p, b.arena.x, b.arena.z) > b.arena.r + 10) { c.end(a); return; }
      this.fidget(b, w);
      return;
    }
    let near = far(p, c.f.x, c.f.z);
    for (const f of foes) near = Math.min(near, far(p, f.position.x, f.position.z));
    if (d > 34) { c.end(a); return; }
    if (near < ROOM - 0.8 && (!act.go || far(act.go, b.mid.x, b.mid.z) < ROOM) && c.now - w.moved > 0.8) {
      this.place(b, w, false);
      if (!act.go && near < 2.4) { b.seen.add(a.id); c.flee(a, b.mid.x, b.mid.z, 4); return; }
    } else if (!act.go && w.leg) this.place(b, w, false);
    else if (!act.go && c.now - w.moved > 3 && (d > w.ring + 4.5 || this.blocks(b, p.x, p.z) || (this.off(b, p.x, p.z) > 1 && w.legs < 6 && this.inView(b) < 4))) this.place(b, w, false);
    if (act.go) return;
    if (d > 14 && this.off(b, p.x, p.z) > 0.85) { c.end(a); return; }
    this.fidget(b, w);
  }

  private fidget(b: Bout, w: Fan) {
    const c = this.c, act = w.act;
    if (!w.arrived) {
      w.arrived = true;
      if (w.part !== 'film' && w.part !== 'call' && act.poseUntil < c.now) this.gesture(w, b.sport ? 'clap' : w.part === 'egg' ? 'cheer_pump' : w.part === 'plead' ? 'calm_down' : 'point');
      return;
    }
    if (c.now < w.fidget || w.part === 'call' || w.part === 'film') return;
    w.fidget = c.now + c.r(2.5, 5);
    if (c.rng() < 0.4) act.pose = pick(c.rng, REST[w.part]);
    else this.gesture(w, w.part === 'egg' ? pick(c.rng, ['clap', 'cheer_pump'] as const) : w.part === 'plead' ? 'calm_down' : w.part === 'scold' ? pick(c.rng, ['shake_head', 'point'] as const) : pick(c.rng, ['point', 'talk', 'shake_head'] as const));
  }


  private close(b: Bout, why: MeleeEnd, f: Fighter | null) {
    const c = this.c, ko = why === 'ko' && !!f;
    b.over = c.now;
    b.fans = b.fans.filter((w) => this.holds(w));
    if (ko) {
      b.fallen = f;
      if (!b.sport) c.after(0.8, null, () => { if (this.bout === b) { const n = b.fans.length; this.adopt(b); for (const w of b.fans.slice(n)) { w.act.look = f.position; this.linger(b, w, true); } if (!b.helper) this.tend(b, f); } });
      if (!b.sport) this.tend(b, f);
    }
    for (const w of b.fans) {
      if (ko) w.act.look = b.sport ? c.f : f.position;
      this.linger(b, w, ko);
    }
    if (ko && b.sport && b.fans.length >= 2) c.out.sound?.(null, b.fans.length > 3 ? 'applause' : 'cheer');
    const w = b.fans.find((q) => q.part !== 'call' && q.a.dist < 16);
    if (!w || b.helper || why === 'gone' || why === 'released') return;
    const what: Call = ko ? (b.sport ? 'won' : 'out') : why === 'player_down' ? 'lost' : 'over';
    if (b.sport && what === 'over') return;
    c.after(ko ? 0.6 : 1, null, () => { if (this.holds(w)) { b.sayAt = 0; this.say(b, w.a, what, true); } });
  }

  private linger(b: Bout, w: Fan, ko: boolean) {
    const c = this.c;
    w.act.go = null;
    w.until = c.now + (ko ? (b.arena ? c.r(7, 9) : c.r(3, 6.5)) : c.r(0.6, 2.2));
    this.keep(w.act);
    if (w.part === 'call') return;
    if (b.sport && ko) { w.act.pose = pick(c.rng, ['clap', 'cheer', 'cheer_jump', 'cheer_pump'] as const); w.act.poseUntil = 0; return; }
    if (w.part === 'film') { if (!ko) w.act.pose = 'phone'; return; }
    w.act.pose = 'idle';
    const anim: Anim = ko ? (w.part === 'egg' ? 'cheer_pump' : w.part === 'scold' ? 'shake_head' : 'gasp') : pick(c.rng, ['shrug', 'shake_head'] as const);
    c.after(c.r(0.3, 0.7), null, () => { if (this.holds(w)) this.gesture(w, anim, 1.8); });
    if (ko) c.after(c.r(2.6, 3.4), null, () => { if (this.holds(w) && b.over >= 0 && !w.act.go) this.gesture(w, w.part === 'plead' ? 'calm_down' : 'shake_head', 1.6); });
  }

  private tend(b: Bout, f: Fighter) {
    const c = this.c, v = f.ped as Agent;
    if (!v?.alive || v.npc || v.state !== 'down' || standingBy(c, v)) return;
    const at = v.position;
    const score = (a: Agent) => { const m = mindOf(a); return far(a.position, at.x, at.z) - m.social * 4 - m.courage * 2; };
    const pool = b.fans.filter((w) => w.part !== 'egg' && w.part !== 'call').map((w) => w.a);
    for (const a of c.people(at.x, at.z, 14, at.y)) if (c.free(a) && a.state !== 'sit' && a.state !== 'wait' && !a.hits && mindOf(a).courage > 0.3) pool.push(a);
    pool.sort((p, q) => score(p) - score(q));
    for (const a of pool.slice(0, 4)) {
      if (far(a.position, at.x, at.z) > 16 || !(a.mind?.act?.loose || c.mobile(a))) continue;
      const to = this.beside(a, at);
      if (!to) continue;
      const act = c.start(a, 'help', 12, 'kneel', { look: at, other: v, loose: true });
      if (!act) continue;
      c.walk(a, act, to, 4.6);
      b.fans = b.fans.filter((w) => w.a !== a);
      b.helper = { a, act, v, since: c.now, knelt: -1, up: -1, spoke: false };
      return;
    }
  }

  private beside(a: Agent, at: Moving) {
    const c = this.c, f = c.f, cx = f.x - f.fx * 4, cz = f.z - f.fz * 4;
    let best: { x: number; z: number } | null = null, low = Infinity;
    for (let k = 0; k < 12; k++) {
      const ang = (k * Math.PI) / 6, x = at.x + Math.cos(ang) * 1.15, z = at.z + Math.sin(ang) * 1.15, me = far(f, x, z);
      if (me < 1.5) continue;
      const t = segT(f.x, f.z, cx, cz, x, z), hidden = Math.hypot(cx + (x - cx) * t - f.x, cz + (z - cz) * t - f.z) < 0.7;
      const u = segT(f.x, f.z, a.position.x, a.position.z, x, z), past = Math.hypot(a.position.x + (x - a.position.x) * u - f.x, a.position.z + (z - a.position.z) * u - f.z) < 0.6;
      const cost = far(a.position, x, z) * 0.5 + (hidden ? 4 : 0) + (past ? 3 : 0);
      if (cost < low && c.clear(a, x, z, true)) { low = cost; best = { x, z }; }
    }
    return best;
  }

  private after(b: Bout) {
    const c = this.c, f = c.f;
    for (const w of b.fans) {
      if (b.arena && !stands(c, b.arena)) { b.arena = null; for (const q of b.fans) q.until = Math.min(q.until, c.now + c.r(1.5, 4)); }
      if (c.now > w.until || f.inside) { c.end(w.a); c.gaze(w.a, b.fallen?.position ?? f, 2); continue; }
      this.keep(w.act);
      if (!b.sport && !w.act.go && far(w.a.position, f.x, f.z) < 2.6 && c.now - w.moved > 1) {
        w.moved = c.now;
        if (!c.retreat(w.a, w.act, f.x, f.z, 3, 2.8)) c.flee(w.a, f.x, f.z, 4);
      }
    }
    const h = b.helper;
    if (h) {
      if (!this.holds(h)) b.helper = null;
      else {
        const lying = h.v.alive && h.v.state === 'down';
        h.act.len = h.act.t + 2.5;
        const gap = far(h.a.position, h.v.position.x, h.v.position.z);
        if (h.knelt < 0 && !h.act.go) { h.knelt = c.now; h.act.phase = 1; h.act.t = 0; if (gap > 2.4) h.act.pose = 'idle'; }
        if (h.knelt >= 0) h.act.t = 1;
        if (!h.spoke && lying && gap < 5 && c.now - h.since > 1) { b.sayAt = 0; h.spoke = this.say(b, h.a, 'tend', true, !c.out.busy?.()); }
        if (!lying && h.up < 0) { h.up = c.now; h.act.go = null; h.act.phase = 1; if (h.knelt < 0) h.knelt = c.now; h.act.pose = 'idle'; h.act.look = { x: h.v.position.x, y: h.v.position.y, z: h.v.position.z }; }
        if ((h.up >= 0 && c.now - h.up > 2.4) || c.now - h.since > 12 || f.inside) { c.end(h.a); b.helper = null; }
      }
    }
    if (!b.helper && c.now - b.over > 1 && !b.fans.some((w) => this.holds(w))) this.bout = null;
  }

  private dismiss(b: Bout, keepFans = false) {
    if (b.helper && this.holds(b.helper)) this.c.end(b.helper.a);
    b.helper = null;
    if (!keepFans) { for (const w of b.fans) if (this.holds(w)) this.c.end(w.a); this.bout = null; }
  }
}

export function watchFights(ctx: Ctx, c: Crowd) {
  const r = new Ringside(c, () => ctx.services.player?.melee), ev = ctx.events;
  ev.on('melee:hit', (e) => r.hit(e));
  ev.on('melee:windup', (e) => r.windup(e));
  ev.on('melee:evade', (e) => r.evade(e));
  ev.on('melee:knockdown', (e) => r.down(e));
  ev.on('melee:end', (e) => r.end(e));
  ev.on('ped:hit', (e) => { if (e.byPlayer && r.bout) r.crime(e.ped); });
  return r;
}
