import { peacefulStarts } from '../../player/peaceful-start/start.ts';
import { mates as canWalk } from '../people-pdata9/members.ts';
import type { Anim } from '../../characters/api.ts';
import type { Agent, Group } from '../agent.ts';
import type { SayKind } from '../api.ts';
import { wayOut } from '../bugpeds/spurs.ts';
import { brawling } from '../melee/brawls.ts';
import { parleyOf } from '../ntrap/parley.ts';
import { calm, far, type Crowd } from '../reactions/crowd.ts';
import { fresh } from '../reactions/lines.ts';
import { mindOf, type Act, type Traits } from '../reactions/mind.ts';
import { angleDiff, clamp, pick, segT } from '../util.ts';
import { Call } from './muster.ts';
import { CRIES, type Cry } from './words.ts';

export type Manner = 'plead' | 'scold' | 'cheer';
type Phase = 'wait' | 'watch' | 'defend' | 'tend' | 'follow';

const TICK = 0.2;
const LONGEST = 75, CHASE = 16;
const CLEAR = 2.3;

const REST: Record<Manner, Anim> = { plead: 'calm_down', scold: 'angry', cheer: 'cheer_pump' };
const MOVES: Record<Manner, readonly Anim[]> = { plead: ['gasp', 'flinch', 'shake_head'], scold: ['point', 'shake_head', 'point'], cheer: ['clap', 'point', 'cheer'] };

export const defends = (t: Traits, fighting: boolean) => peacefulStarts() && t.courage > 0.55 && t.courage + t.temper > (fighting ? 1.62 : 1.3);

export function mannerOf(t: Traits, fighting: boolean): Manner {
  if (t.temper > 0.6 && t.courage > 0.35) return fighting && t.nosy > 0.6 ? 'cheer' : 'scold';
  return 'plead';
}

interface Pal { a: Agent; act: Act | null; phase: Phase; manner: Manner; at: number; fidget: number; moved: number; slot: number; trail: number; knelt: boolean; bold: boolean }
interface Party { v: Agent; pals: Pal[]; since: number; fighting: boolean; out: boolean; hit: number; sayAt: number; said: boolean; tender: Pal | null; left: number; trail: number[];   over: boolean }

const all = new WeakMap<Crowd, Friends>();
export function friendsOf(c: Crowd) {
  let f = all.get(c);
  if (!f) all.set(c, (f = new Friends(c)));
  return f;
}
export const standingBy = (c: Crowd, v: Agent) => all.get(c)?.tends(v) ?? false;

const gap = (a: Agent, b: { x: number; z: number }) => far(a.position, b.x, b.z);
const lying = (a: Agent) => a.state === 'down' || a.state === 'hit';

export class Friends {
  private c: Crowd;
  private known = new WeakMap<Agent, Agent[]>();
  private parties: Party[] = [];
  private held = new Map<Agent, Pal>();
  private next = 0;
  private lately = new Map<Agent, { with: Agent[]; at: number }>();
  private scan = 0;

  readonly call: Call;
  constructor(c: Crowd) { this.c = c; this.call = new Call(c, this); }
  reset() { this.call.begin(); this.lately.clear(); this.scan = 0; this.parties = []; this.held.clear(); this.known = new WeakMap(); this.next = 0; }

  note(a: Agent) {
    if (a.npc) return;
    let list: Agent[] = [];
    const party = this.parties.find((p) => p.v === a || p.pals.some((q) => q.a === a));
    if (party) list = [party.v, ...party.pals.map((q) => q.a)];
    else if (a.group) list = a.group.members;
    else if (a.spot && !a.spot.anchor && (a.spot.kind === 'chat' || a.spot.kind === 'lawn' || a.spot.kind === 'party')) list = this.c.people(a.position.x, a.position.z, 4, a.position.y).filter((b) => b.spot === a.spot);
    if (!list.length) { const l = this.lately.get(a); if (l && this.c.now - l.at < 8) list = l.with; }
    list = list.filter((b) => b !== a && b.alive && !b.npc);
    if (list.length && peacefulStarts()) this.known.set(a, list.slice(0, 3)); else this.known.delete(a);
  }

  struck(a: Agent, out: boolean) {
    if (!peacefulStarts()) return;
    const c = this.c, now = c.now;
    const had = this.parties.find((p) => p.v === a);
    if (had) { had.out ||= out; return; }
    const list = this.known.get(a);
    this.known.delete(a);
    if (!list || !c.f.onFoot || c.f.inside || c.sim.wanted >= 3) return;
    const old = this.parties.find((p) => p.pals.some((q) => q.a === a));
    if (old) {
      if (brawling(old.v) && !old.out && old.fighting) return;
      this.drop(old, false);
    }
    const fighting = brawling(a) && a.mind?.act?.kind === 'fight';
    const p: Party = { v: a, pals: [], since: now, fighting, out, hit: a.lastHit, sayAt: now + (fighting ? 1.7 : 0.5), said: false, tender: null, left: -1, trail: [], over: false };
    const able = list.filter((b) => this.able(b) && gap(b, a.position) < 12);
    const heat = (b: Agent) => mindOf(b).courage + mindOf(b).temper;
    const champion = old || fighting ? undefined : able.filter((b) => !b.hits && defends(mindOf(b), fighting)).sort((u, v) => heat(v) - heat(u))[0];
    able.forEach((b, i) => {
      const m = mindOf(b);
      const q: Pal = { a: b, act: null, phase: 'wait', manner: mannerOf(m, fighting), at: now + 0.12 + c.r(0, 0.25), fidget: now + c.r(1.5, 3), moved: -10, slot: i, trail: 0, knelt: false, bold: b === champion };
      if (!this.hold(p, q)) return;
      p.pals.push(q);
    });
    for (const q of old?.pals ?? []) if (q.a !== a && this.holds(q)) c.flee(q.a, c.f.x, c.f.z, 5);
    if (!p.pals.length) return;
    this.parties.push(p);
    if (this.parties.length > 3) this.drop(this.parties[0], true);
  }

  beside(a: Agent) {
    const p = this.parties.find((p) => p.v === a || p.pals.some((q) => q.a === a));
    return p && !p.out && p.left < 0 ? p.pals.filter((q) => q.a !== a && !q.a.hits && (q.phase === 'wait' || q.phase === 'watch') && this.holds(q)).map((q) => q.a) : [];
  }
  enlist(a: Agent, go: () => Act | null) {
    const q = this.held.get(a), p = q && this.parties.find((p) => p.pals.includes(q));
    if (!q || !p || !this.holds(q) || !peacefulStarts()) return null;
    this.held.delete(a); q.act = null;
    const act = go();
    if (!act) { this.hold(p, q); return null; }
    q.phase = 'defend'; q.bold = false; p.said = true; p.sayAt = this.c.now + 4;
    return act;
  }

  letGo(a: Agent) {
    for (const p of this.parties) {
      const q = p.pals.find((q) => q.a === a);
      if (q) { this.forget(p, q); p.pals.splice(p.pals.indexOf(q), 1); }
    }
  }

  claims(b: Agent) { return this.held.has(b) && this.holds(this.held.get(b)!); }
  tends(v: Agent) { return this.parties.some((p) => p.v === v && p.pals.some((q) => this.holds(q))); }

  tick(a: Agent, act: Act) {
    if (!this.held.size) return false;
    const q = this.held.get(a);
    if (!q || q.act !== act) return false;
    act.len = act.t + 3;
    return true;
  }

  private able(b: Agent) {
    const k = b.reaction;
    if (!b.alive || b.npc || b.passage || b.mind?.rider || brawling(b) || !calm(b.state) || b.state === 'cross') return false;
    if (k === 'fight' || k === 'intervene' || k === 'shove' || k === 'talk' || k === 'rise') return false;
    return !!b.mind?.act?.loose || this.c.mobile(b);
  }
  private holds(q: Pal) { return !!q.act && q.a.alive && q.a.mind?.act === q.act && q.a.state === q.act.show; }

  private hold(p: Party, q: Pal) {
    const c = this.c, b = q.a;
    mindOf(b).grudge = c.now;
    const act = c.start(b, 'help', 5, 'idle', { look: p.v.position, other: p.v, loose: true });
    if (!act) return false;
    q.act = act; q.knelt = false; q.moved = -10;
    this.held.set(b, q);
    return true;
  }

  private say(p: Party, a: Agent, what: Cry, kind: SayKind = 'annoyed', urgent = false) {
    const c = this.c;
    if (!urgent && c.now < p.sayAt) return false;
    const text = fresh(c.rng, CRIES[what]);
    if (!c.say(a, text, kind, urgent)) return false;
    p.sayAt = c.now + c.r(4, 6);
    return true;
  }

  update() {
    if (!peacefulStarts()) { for (const p of this.parties.slice()) this.drop(p, true); return; }
    if (this.c.now >= this.scan) { this.scan = this.c.now + 0.5; this.recall(); }
    if (!this.parties.length || this.c.now < this.next) return;
    this.next = this.c.now + TICK;
    for (const p of this.parties.slice()) this.run(p);
  }

  private recall() {
    const c = this.c;
    if (!c.trouble.brawl) return;
    for (const [a, l] of this.lately) if (c.now - l.at > 8 || !a.alive) this.lately.delete(a);
    if (!c.f.onFoot) return;
    for (const a of c.sim.agents) {
      if (a.dist > 8 || !a.group) continue;
      const l = this.lately.get(a);
      if (l && l.with.length >= a.group.members.length) l.at = c.now;
      else this.lately.set(a, { with: a.group.members.slice(), at: c.now });
    }
  }

  private run(p: Party) {
    const c = this.c, v = p.v, now = c.now;
    p.pals = p.pals.filter((q) => {
      if (q.phase === 'defend' ? q.a.alive : this.holds(q)) return true;
      this.forget(p, q);
      return false;
    });
    if (!p.pals.length) { this.drop(p, false); return; }
    if (!v.alive || c.sim.wanted >= 3 || c.f.inside || (p.left < 0 && now - p.since > LONGEST)) { this.drop(p, true); return; }
    const k = v.reaction, busy = brawling(v) || lying(v) || k === 'rise' || k === 'intervene' || k === 'fight';
    if (p.fighting && !p.out && !p.over && !brawling(v) && parleyOf(c)?.settling(v) && !p.pals.some((q) => brawling(q.a))) this.settle(p);
    else if (p.over && brawling(v)) { p.over = false; p.sayAt = now + 1; }
    if (!busy && p.left < 0) {
      p.left = now;
      const q = p.tender ?? p.pals.find((q) => this.holds(q));
      if (q && !p.over) this.say(p, q.a, v.state === 'flee' ? 'go' : 'walk', v.state === 'flee' ? 'panic' : 'annoyed', true);
      if (v.state === 'walk') this.away(v);
    } else if (busy && p.left >= 0 && (brawling(v) || lying(v))) { p.left = -1; p.trail = []; }
    if (p.left >= 0) {
      const n = p.trail.length;
      if (!n || Math.hypot(p.trail[n - 2] - v.position.x, p.trail[n - 1] - v.position.z) > 1.5) p.trail.push(v.position.x, v.position.z);
    }
    const blow = v.lastHit > p.hit; p.hit = v.lastHit;
    if (p.out && lying(v) && !p.tender && p.left < 0) {
      const near = p.pals.filter((q) => this.holds(q)).sort((x, y) => gap(x.a, v.position) - gap(y.a, v.position))[0];
      if (near) {
        p.tender = near; near.phase = 'tend'; near.at = now + 0.5; near.moved = -10;
        near.act!.go = null; near.act!.pose = 'idle'; c.flash(near.act!, 'gasp');
        if (now - p.since > 1) this.say(p, near.a, 'down', 'panic', true);
      }
    }
    for (const q of p.pals.slice()) this.mind(p, q, blow);
  }

  private settle(p: Party) {
    const c = this.c;
    p.over = true; p.said = true; p.sayAt = c.now + 2.8;
    for (const q of p.pals) {
      if (!this.holds(q)) continue;
      const act = q.act!;
      q.phase = 'watch'; q.bold = false; q.fidget = c.now + c.r(1, 2.5);
      act.pose = 'idle'; act.poseUntil = 0; act.look = p.v.position;
    }
  }

  private mind(p: Party, q: Pal, blow: boolean) {
    const c = this.c, v = p.v, now = c.now, a = q.a;
    if (q.phase === 'defend') {
      const k = a.reaction;
      if (brawling(a) || k === 'intervene' || k === 'fight' || k === 'rise' || lying(a)) return;
      if (a.state !== 'walk' && a.state !== 'idle' && a.state !== 'flee') { p.pals.splice(p.pals.indexOf(q), 1); return; }
      if (a.state === 'flee') { if (p.left < 0 || gap(a, v.position) > 14) return; a.state = 'walk'; a.timer = 20; a.next = null; }
      if (!this.hold(p, q)) { p.pals.splice(p.pals.indexOf(q), 1); return; }
      q.phase = 'watch'; q.manner = 'scold';
    }
    const act = q.act!;
    if (p.left >= 0) { this.follow(p, q, act); return; }
    if (q.phase === 'follow') { q.phase = 'watch'; act.go = null; act.pose = REST[q.manner]; }
    switch (q.phase) {
      case 'wait':
        if (now < q.at) return;
        if (q.bold && this.stepIn(p, q)) return;
        q.phase = 'watch'; act.pose = REST[q.manner];
        c.cue(a, 'startle', 0.8);
        c.flash(act, q.manner === 'plead' ? 'gasp' : 'point');
        this.place(p, q, act);
        return;
      case 'tend': this.tend(p, q, act); return;
      case 'watch': {
        if (p.over) {
          if (now >= p.sayAt && this.say(p, a, 'walk')) p.sayAt = Infinity;
          if (now - q.moved > 1 && (gap(a, c.f) < CLEAR || (!act.go && gap(a, v.position) > this.keep(q) + 1.5))) this.place(p, q, act);
          if (!act.go && now > q.fidget) { q.fidget = now + c.r(3, 5); c.flash(act, pick(c.rng, ['shrug', 'shake_head', 'nod'] as const)); }
          return;
        }
        if (!p.said && now >= p.sayAt) { p.said = this.say(p, a, 'shock', q.manner === 'plead' ? 'panic' : 'annoyed', true); if (!p.said) p.sayAt = now + 0.4; }
        const d = gap(a, v.position), me = gap(a, c.f);
        act.look = q.manner === 'scold' && !p.out ? c.f : v.position;
        if (now - q.moved > 1 && (me < CLEAR || (!act.go && d > this.keep(q) + 2.5))) this.place(p, q, act);
        if (act.go) return;
        if (blow && now > q.fidget - 1.5) { c.flash(act, lying(v) ? 'gasp' : pick(c.rng, MOVES[q.manner])); q.fidget = now + c.r(2, 3.5); }
        else if (now > q.fidget) {
          q.fidget = now + c.r(2.2, 4);
          c.flash(act, pick(c.rng, MOVES[q.manner]));
          if (p.said && p.fighting && !p.out) this.say(p, a, q.manner, q.manner === 'plead' ? 'panic' : 'annoyed');
        }
        return;
      }
      default: { const never: never = q.phase; void never; }
    }
  }

  private stepIn(p: Party, q: Pal) {
    const c = this.c, t = c.trouble, a = q.a;
    q.bold = false;
    if (c.out.busy?.() || c.count('intervene') > 0 || c.count('fight') > (p.fighting ? 1 : 0)) return false;
    if (!p.fighting && !t.canFight(a)) return false;
    this.held.delete(a); q.act = null;
    t.intervene(a, p.fighting || mindOf(a).temper > 0.7);
    if (a.reaction !== 'intervene') { this.hold(p, q); return true; }
    q.phase = 'defend'; p.said = true; p.sayAt = c.now + 4;
    return true;
  }

  private keep(q: Pal) { return (q.manner === 'plead' ? 3.6 : 3.1) + q.slot * 0.5; }

  private open(a: Agent, x: number, z: number) {
    const c = this.c, p = a.position;
    return c.clear(a, x, z) || (!!c.sim.net.roadAt(p.x, p.z, 0.6, false) && !c.sim.net.roadAt(x, z, 0, false) && c.clear(a, x, z, true));
  }

  private unseen(x: number, z: number) {
    const me = this.c.f, dx = x - me.x, dz = z - me.z, d = Math.hypot(dx, dz) || 1;
    if (!me.fx && !me.fz) return 0;
    const ahead = (dx * me.fx + dz * me.fz) / d, across = Math.abs(dx * me.fz - dz * me.fx);
    return Math.max(0, 0.75 - ahead) * 5 + (ahead > 0 && across < 1 ? 3 : 0);
  }

  private place(p: Party, q: Pal, act: Act) {
    const c = this.c, a = q.a, v = p.v.position, me = c.f, r = this.keep(q);
    q.moved = c.now;
    const here = Math.atan2(a.position.z - v.z, a.position.x - v.x), off = Math.atan2(v.z - me.z, v.x - me.x);
    let best: { x: number; z: number } | null = null, low = Infinity;
    for (let i = 0; i < 12; i++) for (const rr of [r, r + 1.5]) {
      const ang = here + (i * Math.PI) / 6, x = v.x + Math.cos(ang) * rr, z = v.z + Math.sin(ang) * rr;
      if (far(me, x, z) < CLEAR + 0.9) continue;
      const t = segT(me.x, me.z, a.position.x, a.position.z, x, z), by = Math.hypot(a.position.x + (x - a.position.x) * t - me.x, a.position.z + (z - a.position.z) * t - me.z);
      const cost = gap(a, { x, z }) + Math.abs(angleDiff(off, ang)) * 0.8 + this.unseen(x, z) + (by < Math.min(1.2, gap(a, me) - 0.2) ? 6 : 0) + (rr - r);
      if (cost < low && c.spaced(a, x, z, 1.1) && this.open(a, x, z)) { low = cost; best = { x, z }; }
    }
    if (best) { if (gap(a, best) > 0.7) c.walk(a, act, best, 3.4); }
    else if (gap(a, me) < CLEAR + 0.5) c.retreat(a, act, me.x, me.z, 2.5, 3.2);
  }

  private tend(p: Party, q: Pal, act: Act) {
    const c = this.c, a = q.a, v = p.v, now = c.now, d = gap(a, v.position);
    act.look = v.position;
    if (now < q.at) return;
    if (!lying(v)) {
      if (q.knelt || act.go) { q.knelt = false; act.go = null; act.pose = 'idle'; c.flash(act, 'nod'); }
      return;
    }
    if (q.knelt || act.go) return;
    if (d < 1.7 || (q.moved > 0 && d < 2.6)) {
      q.knelt = true; act.poseUntil = 0; act.pose = d < 2 ? 'kneel' : 'calm_down';
      this.say(p, a, 'tend', 'greet', true);
      return;
    }
    if (now - q.moved < 1.5) return;
    q.moved = now;
    const at = v.position, me = c.f;
    let best: { x: number; z: number } | null = null, low = Infinity;
    for (let i = 0; i < 12; i++) {
      const ang = (i * Math.PI) / 6, x = at.x + Math.cos(ang) * 1.1, z = at.z + Math.sin(ang) * 1.1, m = far(me, x, z);
      const cost = gap(a, { x, z }) * 0.5 + Math.max(0, 1.6 - m) * 6 + this.unseen(x, z) * 0.6;
      if (cost < low && c.clear(a, x, z, true)) { low = cost; best = { x, z }; }
    }
    if (best) c.walk(a, act, best, 4.2);
    else if (d < 5) { q.knelt = true; act.pose = 'calm_down'; this.say(p, a, 'tend', 'greet', true); }
    else { p.tender = null; q.phase = 'watch'; act.pose = REST[q.manner]; }
  }

  private follow(p: Party, q: Pal, act: Act) {
    const c = this.c, a = q.a, v = p.v, d = gap(a, v.position), running = v.state === 'flee';
    if (q.phase !== 'follow') { q.phase = 'follow'; q.trail = 0; q.knelt = false; act.go = null; act.pose = 'idle'; act.look = v.position; if (p.tender === q) p.tender = null; }
    const L = v.group?.leader ?? v;
    if (!running && d < 5 && (L.state === 'walk' || L.state === 'wait') && L.edge && !L.mind?.act && this.join(L, a)) { this.forget(p, q); p.pals.splice(p.pals.indexOf(q), 1); return; }
    if (c.now - p.left > CHASE || d > 25 || (v.state !== 'flee' && v.state !== 'walk' && v.state !== 'wait' && v.state !== 'cross' && c.now - p.left > 6)) {
      this.forget(p, q); p.pals.splice(p.pals.indexOf(q), 1);
      if (running) c.flee(a, c.f.x, c.f.z, 4); else c.end(a);
      return;
    }
    const T = p.trail, side = (q.slot % 2 ? -1 : 1) * (0.8 + (q.slot >> 1) * 0.5);
    while (q.trail < T.length - 2 && Math.hypot(T[q.trail] - a.position.x, T[q.trail + 1] - a.position.z) < 2.5) q.trail += 2;
    let x = v.position.x, z = v.position.z;
    const sp = Math.hypot(v.velocity.x, v.velocity.z), fx = sp > 0.3 ? v.velocity.x / sp : -Math.sin(v.yaw), fz = sp > 0.3 ? v.velocity.z / sp : -Math.cos(v.yaw);
    const direct = d < 8 && !c.sim.obs.crossesWall(a.position.x, a.position.z, x, z);
    if (direct || q.trail >= T.length - 2) {
      q.trail = Math.max(0, T.length - 2);
      const lead = sp > 0.3 ? 1.6 : -0.4, sx = x + fx * lead - fz * side, sz = z + fz * lead + fx * side;
      if (c.sim.obs.free(sx, sz, 0.3)) { x = sx; z = sz; } else { x += fx * lead; z += fz * lead; }
    } else { x = T[q.trail]; z = T[q.trail + 1]; }
    if (sp <= 0.3 && d < 1.8) { act.go = null; return; }
    const pace = clamp(Math.max(sp, 1.6) + (d - 1.5) * 1.2, 1.4, 6.2);
    const stuck = act.stuck;
    c.walk(a, act, { x, z }, pace);
    act.stuck = stuck;
  }

  private join(L: Agent, b: Agent) {
    const g: Group = L.group ?? { members: [L], leader: L };
    if (g.members.length > 3 || !g.members.every((m) => canWalk(m, b))) return false;
    this.c.drop(b);
    L.group = g; L.lane = Math.max(L.lane, 0.8);
    const i = g.members.length;
    g.members.push(b);
    b.group = g; b.state = 'walk'; b.timer = 30; b.pace = L.pace; b.edge = L.edge; b.dir = L.dir; b.s = L.s; b.goal = null; b.next = null; b.stuck = 0;
    b.slotX = b.formX = i === 1 ? -0.8 : i === 2 ? -1.55 : 0; b.slotZ = b.formZ = i === 3 ? -1.1 : -0.15;
    return true;
  }

  private away(a: Agent) {
    const e = a.edge, me = this.c.f;
    if (!e || a.mind?.errand || a.group || a.mind?.act) return;
    const t = e.line.project(a.position.x, a.position.z), q = e.line.sample(t), along = (a.position.x - me.x) * q.dx + (a.position.z - me.z) * q.dz;
    if (Math.abs(along) < 0.5) return;
    const dir = wayOut(this.c.sim.net, e, along > 0 ? 1 : -1);
    if (dir === a.dir) return;
    const goal = a.goal;
    this.c.host.setEdge(a, e, dir, dir > 0 ? t : e.len - t);
    a.goal = goal;
  }

  private forget(p: Party, q: Pal) {
    if (this.held.get(q.a) === q) this.held.delete(q.a);
    if (p.tender === q) p.tender = null;
  }

  private drop(p: Party, release: boolean) {
    const c = this.c, i = this.parties.indexOf(p);
    if (i >= 0) this.parties.splice(i, 1);
    for (const q of p.pals) {
      const live = this.holds(q);
      this.forget(p, q);
      if (!live || !release) continue;
      if (c.f.onFoot && gap(q.a, c.f) < 15) c.flee(q.a, c.f.x, c.f.z, 5); else c.end(q.a);
    }
  }
}
