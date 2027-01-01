import type { XZ } from '../../../../core/data.ts';
import type { Anim, Appearance, CharactersService } from '../../../characters/api.ts';
import { regular } from '../../missions/regulars.ts';
import type { Actor } from '../../../pedestrians/api.ts';
import { dist } from '../../graph.ts';
import type { Plan, Step } from '../../plan.ts';
import type { Director } from '../../session.ts';
import { AHEAD, castFor, castNow, sendOff, xz, yawTo, type Cast } from './cast.ts';
import { castLook } from '../persona.ts';
import type { Stamped } from '../../persona.ts';

type Make = (d: Director, p: XZ, yaw: number, look: Appearance, anim: Anim, unseen: boolean) => Actor | null;

export const rivalLook = (dash: boolean, C?: CharactersService): Stamped => castLook(regular(C, { seed: dash ? 7311 : 9077, outfit: 'athlete', backpack: dash, shirt: '#d8264f' }), { role: 'rival' }, C);

export function rivalPost(d: Director, from: XZ, to: XZ): XZ | null {
  const s = d.sites;
  let way = null;
  try { way = s.graph('walk').route(from, to); } catch { way = null; }
  if (dist(from, to) < 60) return null;
  for (const k of [7, 10, 5, 13]) {
    const l = dist(from, to) || 1, q: XZ = way && way.length > 20 ? way.sample(k).at : [from[0] + ((to[0] - from[0]) / l) * k, from[1] + ((to[1] - from[1]) / l) * k];
    for (const o of [1.6, -1.6, 0]) {
      const y = yawTo(q, to), p: XZ = [q[0] + Math.cos(y) * o, q[1] - Math.sin(y) * o];
      if (dist(p, from) > 3 && !s.blocked(p, 0.8) && !s.onRoadway(p) && !s.fenced(from, p)) return p;
    }
  }
  return null;
}

const waiting = new WeakMap<Cast, { i: number; a: Actor }>();

export class Rivals {
  private cast?: Cast;
  private posts: { i: number; from: XZ; to: XZ }[] = [];
  private clock = 0;
  private d?: Director;
  private make?: Make;

  begin(d: Director, plan: Plan, stunts: Map<Step, string>, make: Make) {
    this.end();
    this.d = d; this.make = make; this.clock = 0;
    this.cast = castFor(d.ctx, d.sites, plan);
    if (!this.cast) return;
    waiting.delete(this.cast);
    for (const [s, k] of stunts) {
      const i = plan.steps.indexOf(s);
      if (k === 'race' && i > 0) this.posts.push({ i, from: plan.steps[i - 1].at, to: s.at });
    }
  }
  end() { this.cast = undefined; this.posts = []; }

  tick(dt: number, i: number, t: number) {
    const cast = this.cast, d = this.d;
    if (!cast || !d || (this.clock -= dt) > 0) return;
    this.clock = 0.5;
    const w = waiting.get(cast);
    if (w && (i > w.i || (i === w.i && t > 5))) { waiting.delete(cast); sendOff(w.a, { wait: 0.5 }); }
    if (w || !this.posts.length || d.indoors()) return;
    const q = this.posts.find((o) => o.i > i && dist(d.here(), o.from) < AHEAD);
    if (!q) return;
    this.posts.splice(this.posts.indexOf(q), 1);
    const at = rivalPost(d, q.from, q.to);
    if (!at) return;
    const yaw = yawTo(at, q.from), anim: Anim = d.ctx.services.characters?.clipInfo?.('hands_on_hips') ? 'hands_on_hips' : 'idle';
    const look = rivalLook(false, d.ctx.services.characters);
    const a = cast.get(`rival${q.i}`, { at, yaw, anim, look, bye: { wait: 1, run: true }, make: (unseen) => this.make!(d, at, yaw, look, anim, unseen) });
    if (a) waiting.set(cast, { i: q.i, a });
  }
}

export function waitingRival(d: Director): Actor | null {
  const cast = castNow(d.ctx), w = cast && waiting.get(cast);
  if (!cast || !w) return null;
  waiting.delete(cast);
  if (w.a.state === 'removed' || !cast.has(`rival${w.i}`)) return null;
  if (dist(xz(w.a), d.here()) > 40) { sendOff(w.a, { wait: 0.5 }); return null; }
  w.a.stop();
  return w.a;
}

export function enlist(d: Director, id: string, at: XZ, yaw: number, anim: Anim, make: () => Actor | null, run = false): Actor | null {
  const cast = castNow(d.ctx);
  return cast ? cast.get(id, { at, yaw, anim, bye: { wait: 1, run }, make, reach: run ? 15 : undefined }) : make();
}

export const partWith = (a: Actor, wait: number, run = false, to?: XZ) => sendOff(a, { wait: run && wait < 1 ? 0.2 : Math.max(0.5, wait), run, ...(to ? { to } : {}) });
