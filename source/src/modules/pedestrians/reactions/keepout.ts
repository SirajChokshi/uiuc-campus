import type { Agent } from '../agent.ts';
import type { WEdge } from '../network.ts';
import { angleDiff, clamp, segT, type Sample } from '../util.ts';
import { calm, far, type Crowd } from './crowd.ts';
import type { Act } from './mind.ts';
import type { Escapes, WayOut } from '../people-unstick/clear/escape.ts';

interface Area { x: number; z: number; r: number }
interface Detour { area: Area; legs: { x: number; z: number }[]; i: number; edge: WEdge | null; s: number; dir?: number }

const tmp: Sample = { x: 0, z: 0, dx: 0, dz: 0 };
const LOOK = 4;

const within = (o: Area, x: number, z: number, pad = 0) => (x - o.x) ** 2 + (z - o.z) ** 2 < (o.r + pad) ** 2;

export class KeepOut {
  private c: Crowd;
  readonly areas: Area[] = [];
  private ways = new Map<Agent, Detour>();
  private t = 0;

  escapes: Escapes | null = null;

  constructor(c: Crowd) { this.c = c; }
  send(a: Agent, area: Area, w: WayOut) { return this.go(a, { area, i: 0, ...w }, false); }
  reset() { this.ways.clear(); }

  add(x: number, z: number, r: number): () => void {
    if (![x, z, r].every(Number.isFinite) || r <= 0) return () => {};
    const o: Area = { x, z, r: clamp(r, 1, 60) };
    this.areas.push(o);
    this.t = 0;
    return () => { const i = this.areas.indexOf(o); if (i >= 0) this.areas.splice(i, 1); };
  }

  get any() { return this.areas.length > 0; }
  has(x: number, z: number, pad = 0) { for (const o of this.areas) if (within(o, x, z, pad)) return true; return false; }
  crosses(ax: number, az: number, bx: number, bz: number) {
    for (const o of this.areas) {
      if (within(o, ax, az)) continue;
      const t = segT(o.x, o.z, ax, az, bx, bz);
      if (within(o, ax + (bx - ax) * t, az + (bz - az) * t)) return true;
    }
    return false;
  }

  way(e: WEdge, s: number, dir: number) {
    const blocked = (k: number) => { for (let i = 1; i <= 10; i += 1.5) { const q = e.line.sample(clamp(s + k * i, 0, e.len), tmp); if (this.has(q.x, q.z, 1)) return true; } return false; };
    return blocked(dir) && !blocked(-dir) ? -dir : dir;
  }

  update(dt: number) {
    if (!this.areas.length || (this.t -= dt) > 0) return;
    this.t = 0.2;
    for (const a of this.ways.keys()) if (!a.alive || a.reaction !== 'detour') this.ways.delete(a);
    for (const a of this.c.sim.agents.slice()) for (const o of this.areas) {
      const dx = a.position.x - o.x, dz = a.position.z - o.z, reach = o.r + LOOK + 2;
      if (dx > reach || dx < -reach || dz > reach || dz < -reach || !calm(a.state)) continue;
      this.mind(a, o, Math.hypot(dx, dz));
    }
  }

  private mind(a: Agent, o: Area, d: number) {
    const c = this.c, p = a.position, act = a.reaction ? a.mind!.act! : null, inside = d < o.r + 0.6;
    if (act?.kind === 'detour') return;
    const follower = !!a.group && a.group.leader !== a;
    if (!inside) {
      if (act?.go && this.crosses(p.x, p.z, act.go.x, act.go.z)) { if (act.kind === 'fight' || act.kind === 'intervene') act.go = null; else c.end(a); return; }
      if (follower || a.state !== 'walk') return;
      if (a.goal) {
        const g = a.goal;
        if (!this.crosses(p.x, p.z, g.x, g.z) || g.free !== undefined) return;
        const to = g.next ?? g;
        const keep = !within(o, to.x, to.z, 1), onWay = !a.spot && !!a.edge && g.then === 'route';
        if (this.escapes?.circling(a) && this.escapes.free(a, o, true)) return;
        if (keep && this.around(a, o, to.x, to.z, onWay ? a.edge : null, a.s, !onWay)) return;
        if (this.escapes?.free(a, o, true)) return;
        if (a.mind?.errand) c.living.done(a);
        c.loosen(a); this.out(a, o);
        return;
      }
      const e = a.edge;
      if (!e) return;
      if (within(o, this.on(a, a.s + LOOK).x, tmp.z, 0.8)) this.leaveWay(a, o);
      else if (a.next && a.next !== e && e.len - a.s < LOOK) {
        const n = a.next, fwd = n.a === (a.dir > 0 ? e.b : e.a), k = Math.min(n.len, LOOK);
        n.line.sample(fwd ? k : n.len - k, tmp);
        if (within(o, tmp.x, tmp.z, 0.8)) this.back(a, o);
      }
      return;
    }
    if (!c.host.visible(p.x, p.z) && a.dist > 30) { c.sim.remove(a); return; }
    if (act?.kind === 'fight') return;
    if (act) c.end(a);
    if (follower) {
      const L = a.group!.leader;
      if (d > o.r - 1 || L.reaction === 'detour' || within(o, L.position.x, L.position.z, 1)) return;
      c.loosen(a); a.state = 'walk';
    }
    if (a.goal?.free !== undefined) return;
    if (a.state !== 'walk' && a.state !== 'cross' && !a.reaction) {
      if (a.state === 'wait') { a.state = 'walk'; this.back(a); return; }
      if (a.state === 'greet') a.state = a.resume;
      a.timer = Math.min(a.timer, 0);
      return;
    }
    if (a.state === 'cross') return;
    if (a.goal?.then === 'route' && d > o.r - 1.5 && !within(o, a.goal.x, a.goal.z, 0.6)) return;
    if (a.edge && !a.goal && a.state === 'walk' && c.mobile(a)) {
      if (this.escapes?.circling(a) ? this.escapes.free(a, o, false, () => this.out(a, o)) : this.over(a, o)) return;
    }
    if (a.alive && a.state === 'walk') this.out(a, o);
  }

  private on(a: Agent, s: number) {
    const e = a.edge!, k = clamp(s, 0, e.len);
    return e.line.sample(a.dir > 0 ? k : e.len - k, tmp);
  }
  private exit(a: Agent, o: Area) {
    let e = a.edge!, dir = a.dir, seen = false;
    const at = (e: WEdge, dir: number, s: number) => e.line.sample(clamp(dir > 0 ? s : e.len - s, 0, e.len), tmp);
    for (let s = a.s, hop = 0; hop < 5; hop++, s = 0) {
      for (; s <= e.len; s += 1) {
        const q = at(e, dir, s);
        if (within(o, q.x, q.z, 1)) seen = true;
        else if (seen && !within(o, q.x, q.z, 2.5)) {
          const raw = dir > 0 ? s : e.len - s;
          if (e.corridor && (raw < e.corridor.from || raw > e.corridor.to) || this.has(q.x, q.z, 1.5)) return null;
          return { edge: e, dir, s, x: q.x, z: q.z };
        }
      }
      const n = dir > 0 ? e.b : e.a, q = at(e, dir, e.len), hx = q.dx * dir, hz = q.dz * dir;
      let next: WEdge | null = null, best = -0.5, sign = 1;
      for (const m of n.edges) {
        if (m === e || m.kind === 'crossing' || m.kind === 'steps' || m.deck || m.through || m.clipped || m.passage) continue;
        const k = m.a === n ? 1 : -1, r = at(m, k, Math.min(3, m.len)), score = (r.x - n.x) * hx + (r.z - n.z) * hz;
        if (score > best) { best = score; next = m; sign = k; }
      }
      if (!next) return null;
      e = next; dir = sign;
    }
    return null;
  }
  private back(a: Agent, o?: Area, counted = false) {
    if (o && this.escapes?.instead(a, o, counted)) return;
    if (a.mind?.errand) this.c.living.done(a);
    if (a.edge && !a.goal) { a.dir = -a.dir; a.s = a.edge.len - a.s; a.next = null; a.veer = a.avoid = 0; }
  }

  private leaveWay(a: Agent, o: Area) {
    if (this.escapes?.circling(a) && this.escapes.free(a, o, true)) return;
    if (!(this.c.mobile(a) && this.over(a, o))) this.back(a, o, true);
  }
  private over(a: Agent, o: Area) {
    const x = this.exit(a, o);
    return !!x && this.around(a, o, x.x, x.z, x.edge, x.s, false, x.dir);
  }

  private open(ax: number, az: number, bx: number, bz: number, y: number) {
    const c = this.c, obs = c.sim.obs;
    return obs.free(bx, bz, 0.35) && obs.clearLine(ax, az, bx, bz, 0.25) && !c.sim.net.roadAt(bx, bz, 0.5, false) && (!this.escapes || this.escapes.walkable(ax, az, bx, bz, y));
  }

  private around(a: Agent, o: Area, x: number, z: number, edge: WEdge | null, s: number, keep: boolean, dir?: number) {
    const c = this.c, p = a.position, from = Math.atan2(p.z - o.z, p.x - o.x), span = angleDiff(from, Math.atan2(z - o.z, x - o.x));
    const rim = o.r + 1.8 + (a.group ? 0.8 : 0) + (a.id % 4) * 0.3;
    for (const turn of Math.abs(span) > 2.4 ? [span, span - Math.sign(span) * Math.PI * 2] : [span]) {
      const n = Math.max(1, Math.ceil(Math.abs(turn) / Math.min(0.5, 2 * Math.sqrt(2 / rim)))), legs: { x: number; z: number }[] = [];
      let px = p.x, pz = p.z, ok = true;
      for (let i = 0; i <= n && ok; i++) {
        const ang = from + (turn * i) / n, lx = i === n ? x : o.x + Math.cos(ang) * rim, lz = i === n ? z : o.z + Math.sin(ang) * rim;
        if (i === 0 && n > 1 && !within(o, p.x, p.z, 1.2)) continue;
        ok = i === n ? c.sim.obs.clearLine(px, pz, lx, lz, 0.2) && !(this.escapes && (this.others(o, lx, lz) || this.others(o, (px + lx) / 2, (pz + lz) / 2))) : this.open(px, pz, lx, lz, p.y) && !this.others(o, lx, lz);
        legs.push({ x: lx, z: lz }); px = lx; pz = lz;
      }
      if (!ok) continue;
            return this.go(a, { area: o, legs, i: 0, edge, s, dir }, keep);
    }
    return false;
  }
  private others(o: Area, x: number, z: number) { return this.areas.some((q) => q !== o && within(q, x, z, 1)); }

  private go(a: Agent, w: Detour, keep: boolean) {
    const c = this.c, act = c.start(a, 'detour', 120, 'idle', { x: w.legs[0].x, z: w.legs[0].z });
    if (!act) return false;
    act.moved = true;
    if (keep || w.edge) { act.back = 'walk'; act.loose = false; } else { act.loose = true; c.loosen(a); }
    this.ways.set(a, w);
    a.stuck = 0;
    act.go = w.legs[0]; act.speed = Math.max(1.3, a.pace); act.lx = act.go.x; act.lz = act.go.z;
    return true;
  }

  private out(a: Agent, o: Area) {
    const c = this.c, p = a.position, base = far(p, o.x, o.z) < 0.05 ? a.id : Math.atan2(p.z - o.z, p.x - o.x);
    if (a.reaction) c.end(a);
    if (!a.alive) return;
    if (a.edge && !c.mobile(a)) return;
    const rim = o.r + 2 + c.r(0, 1.5);
    let best: { x: number; z: number; edge: WEdge; dir: number; s: number } | null = null, cost = Infinity;
    for (let k = 0; k < 12; k++) {
      const ang = base + (k * Math.PI) / 6, h = c.sim.net.nearest(o.x + Math.cos(ang) * (rim + 2), o.z + Math.sin(ang) * (rim + 2), 4 + o.r * 0.3, (e) => e.kind !== 'crossing' && e.kind !== 'steps' && !e.deck && !e.through && !e.clipped && !e.passage);
      if (!h || this.has(h.x, h.z, 1.5)) continue;
      const len = Math.hypot(h.x - p.x, h.z - p.z);
      if (len > cost) continue;
      const q = h.edge.line.sample(h.s, tmp), dir = this.way(h.edge, h.s, (h.x - o.x) * q.dx + (h.z - o.z) * q.dz >= 0 ? 1 : -1);
      const ahead = h.edge.line.sample(clamp(h.s + dir * 5, 0, h.edge.len), tmp);
      if (this.has(ahead.x, ahead.z, 1) || this.crosses(p.x, p.z, h.x, h.z) || !this.open(p.x, p.z, h.x, h.z, p.y)) continue;
      if (this.escapes && !this.escapes.leadsOn(h.edge, dir, dir > 0 ? h.s : h.edge.len - h.s)) continue;
      cost = len; best = { x: h.x, z: h.z, edge: h.edge, dir, s: dir > 0 ? h.s : h.edge.len - h.s };
    }
    if (best) {
      c.host.release(a);
      if (this.go(a, { area: o, legs: [{ x: best.x, z: best.z }], i: 0, edge: best.edge, s: best.s, dir: best.dir }, false)) return;
    }
    if (!this.escapes?.free(a, o, false, () => this.aside(a, o, base, rim))) this.aside(a, o, base, rim);
  }

  private aside(a: Agent, o: Area, base: number, rim: number) {
    const c = this.c, p = a.position;
    for (let k = 0; k < 12; k++) {
      const ang = base + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.5, x = o.x + Math.cos(ang) * rim, z = o.z + Math.sin(ang) * rim;
      if (this.has(x, z, 1) || !this.open(p.x, p.z, x, z, p.y)) continue;
      this.go(a, { area: o, legs: [{ x, z }], i: 0, edge: null, s: 0 }, false);
      return;
    }
  }

  tick(a: Agent, act: Act) {
    if (this.escapes?.tick(a, act)) return;
    const c = this.c, w = this.ways.get(a);
    if (!w) return c.end(a);
    if (act.go && act.stuck < 1.4 && act.t < act.len) return;
    if (!act.go && w.i < w.legs.length - 1 && this.areas.includes(w.area)) {
      act.go = w.legs[++w.i]; act.lx = act.go.x; act.lz = act.go.z;
      return;
    }
    this.ways.delete(a);
    if (act.go) { act.go = null; c.loosen(a); act.loose = true; return c.end(a); }
    if (w.edge && w.i === w.legs.length - 1) c.host.setEdge(a, w.edge, w.dir ?? a.dir, w.s);
    else if (w.edge) { c.loosen(a); act.loose = true; }
    c.end(a);
  }
}
