import type { XZ } from '../../../../../core/data.ts';
import { dist, type Path } from '../../../graph.ts';
import { local } from '../../../packs/jobs/roads.ts';
import { clamp } from '../../../packs/jobs/rules.ts';
import type { Figure } from '../../../packs/jobs/shift.ts';
import { kit } from '../../../plan.ts';
import type { PilotHint } from '../../job.ts';
import { GOLD, MARSHAL, RIVALS, type Drive, type Host, type Spot } from '../api.ts';
import { fanIdle, fanJoy, fanLook, FANS, type Crowd } from '../crowds.ts';
import { debug } from '../debug.ts';
import { kerbSpots, onRoute } from '../route.ts';
import { jostle } from '../temper.ts';
import { closing, finaleScore, legacy, titleFor, type Legacy, type Variant } from './legacy.ts';
import { memory } from './offers.ts';
import { castLook } from '../../persona.ts';

export const CAP = 32;
export const LEAST = 20;

export class Finale {
  h: Host; spot: Spot; v: Variant; title: string; L: Legacy;
  fans: { f: Figure; c: Crowd; n: number; until: number }[] = [];
    out = -1;
  private played = 0; private words: [string, string, string] = ['', '', '']; private burstAt = 0; private t = 0;

  constructor(h: Host, spot: Spot, v: Variant) {
    this.h = h; this.spot = spot; this.v = v;
    this.title = titleFor(v, spot.place.kind);
    this.L = legacy(v, h.tags, h.history);
  }
  get where() { return this.spot.place.name; }
  get over() { return this.out >= 0; }

  line(path: Path, from: number, to: number, avoid: XZ[] = [], marks?: number[], share = 1) {
    const h = this.h, S = h.sh.s.sites, total = (h.sh.low ? 14 : 26) * share;
    const groups = marks?.length ?? Math.max(2, Math.round((to - from) / 32)), each = Math.ceil(total / groups);
    const fits = FANS.filter((f) => f.at.includes(this.spot.place.kind));
    const pool = [...fits, ...FANS.filter((f) => !fits.includes(f)).sort(() => h.rng() - 0.5)];
    const heckle = h.tags.has('pranks-landed') ? 4 : h.tags.has('pranks-foiled') ? 2 : 0;
    let k = 0;
    for (let i = 0; i < groups; i++) {
      const q = onRoute(path, marks ? marks[i] : from + ((to - from) * (i + 0.5)) / groups);
      const c: Crowd = { ...q, spots: [], fans: pool[i % Math.min(pool.length, 5)], place: this.spot.place, hype: 1 };
      kerbSpots(S, path, q.s, each + (avoid.length ? 8 : 2)).filter((p) => !h.seen(p) && avoid.every((a) => dist(a, p) > 5)).slice(0, each).forEach((p, n) => {
        const boo = k < heckle && n === 1;
        if (boo) k++;
        const look = boo ? castLook(kit.student(h.rng, { outfit: 'casual', shirt: RIVALS.shirt, backpack: false }), { role: 'prankster' }) : fanLook(c, n, h.rng);
        const f = h.person(p, kit.yawTo(p, q.at), look, 'idle', { role: 'extra', judge: (o) => { if (o.byPlayer) jostle(h, o, 0.03); return true; } });
        if (!f) return;
        f.play(boo ? 'hands_on_hips' : fanIdle(c, n), 'wave');
        f.watch(h.sh.ride);
        this.fans.push({ f, c, n, until: 0 });
      });
      const sgn = i % 2 ? 1 : -1, p = local(q.at, q.yaw, 11, sgn * (q.width / 2 + 2));
      if (!h.seen(p) && !S.blocked(p, 0.6) && !S.onRoadway(p) && avoid.every((a) => dist(a, p) > 4)) h.prop('balloons', p, sgn).scale.setScalar(1.5);
    }
  }

  open(how: string) {
    const h = this.h;
    memory.finale = this.v;
    this.L = legacy(this.v, h.tags, h.history);
    h.sh.panel.callout(this.title, GOLD, this.L.notes[0] ? `${this.where} · ${this.L.notes[0]}` : this.where);
    h.sh.sound('bowl_brass', 0.7); h.sh.sound('cheer', 0.8);
    h.sh.say(MARSHAL, how);
    for (const [who, text] of this.L.lines.slice(0, 2)) h.sh.also(who, text);
    if (this.L.saved) for (const f of h.floats) h.cheer(f);
  }

  roar(p: XZ, r = 30) {
    for (const x of this.fans) {
      if (dist(x.f.p, p) > r || this.h.lost(x.f)) continue;
      x.f.play(fanJoy(x.c, x.n), 'cheer'); x.until = this.t + 3.5;
    }
  }
  confetti(p: XZ, big = 1, color?: string) {
    this.h.sh.burst('confetti', this.h.sh.s.ground(p, 2.5), { count: Math.round(110 * big), scale: 1.3 + 0.6 * big, ...(color ? { color } : {}) });
  }
  spray(big = 1) {
    const v = this.h.sh.ride, vel = { x: -Math.sin(v.yaw) * v.speed, y: 0, z: -Math.cos(v.yaw) * v.speed };
    for (const s of [-1, 1]) this.h.sh.burst('confetti', this.h.sh.s.ground(local(this.h.here, v.yaw, 3, s), v.size.y + 0.4), { count: Math.round(70 * big), scale: 1.6, velocity: vel, dir: { x: Math.cos(v.yaw) * s * 0.8, y: 1, z: -Math.sin(v.yaw) * s * 0.8 } });
  }

  wrap(played: number, title: string, good: string, poor: string) {
    if (this.over) return;
    this.out = 0; this.played = clamp(played); this.words = [title, good, poor];
    this.h.hold(null); this.h.pace(1);
    for (const f of this.h.floats) this.h.cheer(f);
    if (this.played >= 0.4) { this.h.sh.panel.callout('Take a bow!', GOLD, this.where); this.h.sh.sound('applause', 1); }
    this.roar(this.h.here, 400);
  }

  tick(dt: number) {
    this.t += dt;
    const h = this.h;
    if (!this.over) {
      for (const x of this.fans) if (x.until && this.t > x.until) { x.until = 0; if (!h.lost(x.f)) x.f.play(fanIdle(x.c, x.n), 'wave'); }
      return false;
    }
    this.out += dt;
    if (this.played >= 0.4 && (this.burstAt -= dt) <= 0) {
      this.burstAt = 0.7;
      const near = this.fans.filter((x) => dist(x.f.p, h.here) < 60);
      const x = near[Math.floor(h.rng() * near.length)];
      this.confetti(x ? x.f.p : h.lead.at, 0.8);
      if (x && !h.lost(x.f)) x.f.play(fanJoy(x.c, x.n), 'cheer');
    }
    if (this.out > 2.5 && (h.age >= LEAST || this.out > 4)) {
      const score = finaleScore(this.played, this.L);
      for (const x of this.fans) if (!h.lost(x.f)) x.f.play(score >= 0.5 ? fanJoy(x.c, x.n) : 'idle', 'cheer');
      h.done({ score, title: score >= 0.85 ? this.words[0] : score >= 0.5 ? 'Parade complete!' : 'Well, we finished', say: closing(score, this.L, this.words[1], this.words[2]) });
    }
    return true;
  }
}

export function follow(h: Host, path: Path, s: number, to: number, o: Drive, aim?: (u: number, at: XZ) => XZ): PilotHint {
  const goal = path.sample(to).at, hint = h.drive(goal, o);
  if (path.project(h.here, Math.max(0, s - 10), s + 10).d > 12 || to < s - 4) return hint;
  if (o.stop !== false && dist(h.here, goal) < 8) return hint;
  const pts: XZ[] = [];
  for (let u = s + 7; u < Math.min(to, s + 70); u += 5) { const at = path.sample(u).at; pts.push(aim ? aim(u, at) : at); }
  if (to - s <= 70) pts.push(goal);
  return { ...hint, path: pts.length ? pts : [goal] };
}

export const sloppy = () => debug.careless;
