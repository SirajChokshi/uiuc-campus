import { refused } from '../peaceful-cops/seal.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Anim, Character, Gender } from '../../characters/api.ts';
import { readFrom } from '../people-cops/persona.ts';
import { pronouns } from '../people-cops/words.ts';
import type { Agent } from '../../pedestrians/agent.ts';
import { LOWEST } from '../../pedestrians/levels.ts';
import type { Reaction } from '../../pedestrians/api.ts';
import { calm, far, type Crowd } from '../../pedestrians/reactions/crowd.ts';
import { mindOf, type Act } from '../../pedestrians/reactions/mind.ts';
import type { Sim } from '../../pedestrians/sim.ts';
import type { OfficerInfo, PoliceService } from '../api.ts';

const STEP = 0.1, LANE = 1.8, CLEAR = 2.5;
const LINES = ['Sorry, officer! Go ahead, {address}.', 'Whoa! Go ahead!', 'Coming through, I guess!', 'Careful!', 'Don\'t mind me, officer!'];
const DROP: ReadonlySet<Reaction> = new Set(['glance', 'meet', 'shelter', 'play', 'aside', 'avoid', 'watch', 'point', 'startle']);
const KEEP: ReadonlySet<Reaction> = new Set(['report', 'film', 'gawk', 'gape']);

interface Cop { o: OfficerInfo; x: number; z: number; ux: number; uz: number; sp: number; seen: number }

export class MakeWay {
  gender: (o: OfficerInfo) => Gender | null = (o) => readFrom(null, (o as { ch?: Character }).ch?.appearance, (o as { ch?: Character }).ch) ?? o.gender ?? null;
  private c: Crowd;
  private police: () => PoliceService | undefined;
  private wait = 0;
  private then = 0;
  private cops = new Map<OfficerInfo, Cop>();
  private tried = new WeakMap<Agent, number>();
  private sayAt = 0;

  constructor(c: Crowd, police: () => PoliceService | undefined) { this.c = c; this.police = police; }

  update(dt: number) {
    if ((this.wait -= dt) > 0) return;
    this.wait = STEP;
    const c = this.c, f = c.f, now = c.now, span = now - this.then, P = this.police();
    this.then = now;
    if (!P?.level || f.inside || !(P.pursuing ?? true)) { this.cops.clear(); return; }
    for (const o of P.officers ?? []) {
      const p = o.position;
      if (o.state !== 'chase' || far(p, f.x, f.z) > 60) continue;
      let k = this.cops.get(o);
      if (!k) this.cops.set(o, (k = { o, x: p.x, z: p.z, ux: 0, uz: 0, sp: 0, seen: -9 }));
      const dx = p.x - k.x, dz = p.z - k.z, d = Math.hypot(dx, dz), sp = now - k.seen < 0.5 && span > 0 ? d / span : 0;
      if (sp > 0.5 && sp < 14) {
        const w = k.sp > 0.5 ? 0.5 : 1, ux = k.ux + (dx / d - k.ux) * w, uz = k.uz + (dz / d - k.uz) * w, l = Math.hypot(ux, uz) || 1;
        k.ux = ux / l; k.uz = uz / l; k.sp = sp;
      } else k.sp = 0;
      k.x = p.x; k.z = p.z; k.seen = now;
    }
    for (const [o, k] of this.cops) {
      if (k.seen !== now) { this.cops.delete(o); continue; }
      if (k.sp > 2.5) this.clear(k);
    }
  }

  private clear(k: Cop) {
    const c = this.c, reach = 3 + k.sp * 1.8, y = k.o.position.y;
    for (const a of c.sim.agents) {
      const p = a.position, ox = p.x - k.x, oz = p.z - k.z;
      if (ox > reach || ox < -reach || oz > reach || oz < -reach) continue;
      const ahead = ox * k.ux + oz * k.uz;
      if (ahead < 0.3 || ahead > reach) continue;
      const eta = ahead / k.sp, side = oz * k.ux - ox * k.uz;
      const drift = (a.velocity.z * k.ux - a.velocity.x * k.uz) * Math.min(eta, 1.2), then = side + drift;
      if (Math.abs(then) > LANE && !(side * then < 0)) continue;
      if (a.npc || !calm(a.state) || a.state === 'sit' || a.state === 'cross' || Math.abs(p.y - y) > 2 || (this.tried.get(a) ?? 0) > c.now) continue;
      this.tried.set(a, c.now + 0.6);
      const m = mindOf(a), kind = a.reaction, old = kind ? m.act : null;
      if (m.rider || (kind ? !DROP.has(kind) && !KEEP.has(kind) : !c.free(a))) continue;
      const free = !!old?.loose || c.mobile(a);
      if (!free && !this.under(a)) continue;
      if (old?.go && Math.abs((old.go.z - k.z) * k.ux - (old.go.x - k.x) * k.uz) > LANE) continue;
      if (c.sim.obs.crossesWall(k.x, k.z, p.x, p.z)) continue;
      const first = Math.abs(then) < 0.25 ? (a.id % 2 ? 1 : -1) : Math.sign(then);
      let to: { x: number; z: number } | null = null, s = first;
      for (const q of [first, -first]) {
        const d = CLEAR - side * q;
        if (d > 4.5 || (q !== first && eta < d / 4)) continue;
        if ((to = this.spot(a, k, q, d, !free))) { s = q; break; }
      }
      if (!to) continue;
      const d = far(p, to.x, to.z), speed = Math.min(4.5, Math.max(2.6, d / Math.max(0.4, eta * 0.8)));
      let act: Act | null = old;
      if (act && KEEP.has(act.kind)) act.len = Math.max(act.len, act.t + 2);
      else {
        const pose: Anim = m.temper > 0.7 ? 'angry' : m.courage < 0.5 ? 'calm_down' : 'idle';
        act = c.start(a, 'aside', eta + c.r(1.8, 3), pose, { look: k.o.position });
        if (!act) continue;
        m.cool = Math.max(m.cool, c.now + 8);
        c.flash(act, eta < 0.9 ? 'flinch' : m.social > 0.6 ? 'apologize' : 'startle');
      }
      if (eta < 0.9) {
        const push = Math.min(9, Math.max(0, CLEAR - 0.6 - side * s) * 6);
        act.px = -k.uz * s * push; act.pz = k.ux * s * push;
      }
      c.walk(a, act, to, speed);
      if (a.dist < 14 && c.now > this.sayAt && c.say(a, pronouns(LINES[a.id % LINES.length], this.gender(k.o)), 'annoyed')) this.sayAt = c.now + 10;
    }
  }

  private under(a: Agent) {
    const e = a.edge;
    return !!e && !a.goal && !a.spot && !e.deck && !e.through && !e.clipped && !e.passage && e.kind !== 'steps' && this.c.host.stacked(a.position.x, a.position.z);
  }

  private level(a: Agent, x: number, z: number) {
    const p = a.position, w = this.c.sim.host().world;
    if (far(p, x, z) > 2.4) return false;
    for (const t of [0.5, 1]) if (Math.abs(w.groundY(p.x + (x - p.x) * t, p.z + (z - p.z) * t, LOWEST) - p.y) > 0.5) return false;
    return true;
  }

  private spot(a: Agent, k: Cop, s: number, d: number, short: boolean) {
    const c = this.c, p = a.position, nx = -k.uz * s, nz = k.ux * s, road = !!c.sim.net.roadAt(p.x, p.z, 0.8, false);
    for (const [fwd, less] of [[0, 0], [0.5, 0], [-0.5, 0], [0, 0.8]]) {
      const x = p.x + nx * (d - less) + k.ux * fwd * d, z = p.z + nz * (d - less) + k.uz * fwd * d;
      if ((short && !this.level(a, x, z)) || (road && c.sim.net.roadAt(x, z, 0, false)) || this.crossed(x, z) || !c.spaced(a, x, z, 0.7) || !c.clear(a, x, z, road)) continue;
      return { x, z };
    }
    return null;
  }

  private crossed(x: number, z: number) {
    for (const k of this.cops.values()) {
      if (k.sp < 2.5) continue;
      const ox = x - k.x, oz = z - k.z, ahead = ox * k.ux + oz * k.uz;
      if (ahead > -1 && ahead < 3 + k.sp * 2 && Math.abs(oz * k.ux - ox * k.uz) < 1.5) return true;
    }
    return false;
  }
}

export function makeWayForOfficers(ctx: Ctx, sim: Sim) {
  if (refused('makeWayForOfficers')) return;
  const c = sim.crowd, o = new MakeWay(c, () => ctx.services.police), up = c.update.bind(c);
  o.gender = (k) => { const ch = (k as { ch?: Character }).ch; return readFrom(ctx.services.characters, ch?.appearance, ch) ?? k.gender ?? null; };
  c.update = (dt, vehicles) => {
    up(dt, vehicles);
    if (sim.wanted > 0) o.update(dt);
  };
}
