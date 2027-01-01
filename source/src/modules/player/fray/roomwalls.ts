import type { V3 } from '../../../core/physics.ts';
import type { CameraAccent } from '../api.ts';
import type { BrawlClip } from '../../characters/api.ts';
import { still } from '../brawl/impact.ts';
import { shown } from '../brawl/moves.ts';
import { heldOf, peek, release, type Bump, type Pen } from '../entry-recoil/cramped.ts';
import { around, clear, inTheWay, obstacle, SPOKES, type Obstacle } from '../entry-recoil/indoors.ts';
import type { Riser } from '../entry-lend/rise.ts';
import { pushIn } from '../entry-recoil/shown.ts';
import type { Foe } from '../melee/foe.ts';
import { clamp, type Move } from '../melee/rules.ts';
import type { MakePart } from './api.ts';

const BODY = 0.32;
const AGAIN = 5;
const REACH = 1.6;

interface Met { o: Obstacle; at: number; kind: 'slam' | 'stumble'; dx: number; dz: number; far: number }
interface State { met?: Met; bump?: Bump; next: number; open: number; until: number; earned: boolean; force: number; who?: object; pen?: Pen;   rising?: number; bumped?: boolean; heard?: boolean; stop?: Met }

export const roomWalls: MakePart = (field) => {
  const { ctx } = field, states = new Map<Foe, State>();
  let now = 0, pinned: Bump | undefined, mine: object | null = null, look = 0, hemTo = 0, pinAgain = 0, side = 1;
  const state = (f: Foe) => { let s = states.get(f); if (!s) states.set(f, (s = { next: 0, open: 0, until: 0, earned: false, force: 0 })); return s; };
  const sound = (n: string, volume: number, pitch: number, at: V3) => ctx.services.audio?.play(n, { volume, pitch, at: { x: at.x, y: at.y + 1, z: at.z } });
  const kick = (a: CameraAccent) => { if (!still()) field.player.cameraAccent?.(a); };
  const puff = (kind: 'break' | 'scuff', at: V3, up: number, dx: number, dz: number, strength: number) => ctx.events.emit('melee:puff', { kind, x: at.x, y: at.y + up, z: at.z, dirX: dx, dirY: 0, dirZ: dz, strength });
  const boxers = new WeakSet<object>();
  let thrown: { f: Foe; until: number } | null = null;
  const able = (f: Foe) => !f.timid && !f.body.officer && !boxers.has(f.body);
  const hold = (f: Foe, s: State) => {
    const p = f.doll.pose;
    if (s.who && s.who !== p) release(s.who);
    s.who = p ?? undefined;
    return p ? heldOf(p) : null;
  };
  const drop = (s: State) => { if (s.who) release(s.who); s.who = undefined; s.bump = s.met = s.pen = undefined; s.open = 0; };
  const forget = () => { if (mine) release(mine); mine = null; pinned = undefined; hemTo = 0; };

  function contact(f: Foe, B: Bump) {
    const p = f.position;
    if (B.kind === 'slam') {
      f.freeze = Math.max(f.freeze, 0.07);
      sound('body_fall', 0.9, 1.15, p); sound('impact_soft', 1, 0.7, p);
      puff('break', { x: p.x + B.dx * 0.2, y: p.y, z: p.z + B.dz * 0.2 }, Math.min(1.25, B.top), -B.dx, -B.dz, 0.8);
      kick({ push: 0.1, up: -0.03, seconds: 0.25 });
      ctx.input.rumble?.(0.6, 120);
    } else {
      sound('impact_soft', 0.8, 0.8, p); sound('body_rustle', 1, 0.9, p);
      puff('scuff', p, 0, B.dx, B.dz, 0.8);
      kick({ up: -0.02, seconds: 0.2 });
      ctx.input.rumble?.(0.35, 90);
    }
  }

  function pen(f: Foe, x: number, z: number): Pen | undefined {
    const free = around(field.ground, { x, y: f.position.y, z }, REACH), planes: Pen['planes'] = [];
    for (let i = 0; i < SPOKES; i++) {
      if (free[i] >= REACH - 0.01) continue;
      const t = (i / SPOKES) * Math.PI * 2;
      const l = free[(i + SPOKES - 1) % SPOKES], r = free[(i + 1) % SPOKES], wide = l < REACH - 0.01 && r < REACH - 0.01;
      planes.push({ nx: Math.cos(t), nz: Math.sin(t), d: free[i], half: wide ? undefined : Math.max(0.2, free[i] * 0.3) });
    }
    return planes.length ? { x, z, planes } : undefined;
  }

  return {
    profile(w, p) { if (w.opts.boxer) boxers.add(w.body); return p; },

    joined(f) { if ((f.body as Riser).riseTo) state(f).rising = now + 0.7; },

    hit(f, m, o, next) {
      if (!field.inside || !able(f)) return next(m, o);
      const s = state(f);
      s.met = undefined; s.earned = o.counter || f.exposed > 0; s.force = m.force;
      s.heard = true;
      if (s.open > 0 && now < s.until && !o.paid) {
        f.exposed = Math.max(f.exposed, 0.2);
        const r = next(m, o);
        s.open = m.heavy ? 0 : s.open - 1;
        if (s.open <= 0) { f.exposed = 0; s.until = 0; }
        return r;
      }
      return next(m, o);
    },

    push(f, p) {
      if (!field.inside || boxers.has(f.body) || (!p.fall && !able(f))) return p;
      const s = state(f), at = f.position;
      if (p.fall) {
        s.bump = undefined; s.open = 0;
        const into = inTheWay(f, field.foes, p.dx, p.dz, p.far, true);
        if (into) thrown = { f, until: now + 1.1 };
        const low = Math.min(clear(field.ground, at, p.dx, p.dz, p.far + 0.5, 0.3), clear(field.ground, at, p.dx, p.dz, p.far + 0.5, 0.65));
        const far = low < p.far + 0.49 ? Math.min(p.far, Math.max(0, low - 0.5)) : p.far;
        const go = now < (s.rising ?? 0) ? 0 : far;
        s.pen = pen(f, at.x + p.dx * go, at.z + p.dz * go);
        const h = hold(f, s);
        if (h) { h.bump = undefined; h.pen = s.pen; }
        return { ...p, far };
      }
      const h = hold(f, s);
      if (h) h.pen = undefined;
      const T = thrown;
      s.bumped = !s.heard && !!T && T.f !== f && now < T.until && Math.hypot(T.f.position.x - at.x, T.f.position.z - at.z) < 1.4;
      if (s.bumped) { thrown = null; s.earned = true; s.force = 1; }
      const into = s.bumped ? null : inTheWay(f, field.foes, p.dx, p.dz, p.far, false);
      if (into) { thrown = { f, until: now + 1.1 }; return p; }
      if (now < s.next || f.passive || now < (s.rising ?? 0)) return p;
      const reach = Math.min(0.6, Math.max(p.far, 0.4) + 0.2);
      const o = obstacle(field.ground, at, p.dx, p.dz, BODY + reach, ctx);
      if (!o || (o.kind !== 'furniture' && o.nx * p.dx + o.nz * p.dz < 0.6)) return p;
      if (o.kind === 'furniture') { o.nx = p.dx; o.nz = p.dz; }
      if (s.force < 0.4 && o.gap > BODY + 0.3) return p;
      const kind = o.kind === 'furniture' ? 'stumble' : 'slam';
      const far = clamp(o.gap - BODY, 0, reach);
      s.met = { o, at: clamp(far / 4, 0.04, 0.18), kind, dx: p.dx, dz: p.dz, far };
      return { dx: p.dx, dz: p.dz, far, fall: false };
    },

    struck(f, m: Move, r) {
      const s = states.get(f), met = s?.met;
      if (s) s.heard = false;
      if (!s || !met) return;
      s.met = undefined;
      if (!field.inside || r.outcome !== 'stagger' || f.state !== 'stagger') return;
      const { o, kind, at } = met, slam = kind === 'slam';
      const [x, z] = pushIn(f.body.yaw, o.nx, o.nz);
      const clip: BrawlClip = Math.abs(x) > Math.abs(z) ? (x < 0 ? 'stagger_left' : 'stagger_right') : z < 0 ? 'stagger_forward' : slam && o.kind === 'counter' ? 'hit_body' : 'stagger';
      const len = slam ? 0.95 : 0.85;
      f.len = len + at;
      s.stop = s.bumped ? met : undefined;
      f.doll.play(shown({ clip, seconds: len + at + 0.1, impact: clamp(at + 0.04, 0.08, 0.2) }, m, false, { push: [x, z] }));
      side = -side;
      s.bump = { kind, dx: o.nx, dz: o.nz, top: o.top, t: 0, at, len, yaw: f.body.yaw, side, fade: 1 };
      s.next = now + AGAIN;
      if (!s.earned) { f.exposed = Math.max(f.exposed, len + at + 0.3); s.open = 2; s.until = now + len + at + 0.5; }
      const h = hold(f, s);
      if (h) h.bump = s.bump;
    },

    reel(f, m, r) {
      if (!field.inside || boxers.has(f.body)) return r;
      const me = field.player.position, o = obstacle(field.ground, me, r.dx, r.dz, BODY + r.push + 0.2, ctx);
      if (!o || o.nx * r.dx + o.nz * r.dz < 0.5) return r;
      const far = clamp(o.gap - BODY, 0, r.push), fresh = now >= pinAgain;
      const more = fresh ? (m.heavy ? 0.15 : 0.12) : 0;
      if (fresh) pinAgain = now + 2.5;
      side = -side;
      pinned = { kind: o.kind === 'furniture' ? 'stumble' : 'pinned', dx: o.nx, dz: o.nz, top: o.top, t: -0.06, at: clamp(far / 3, 0.03, 0.15), len: r.len + more + 0.2, yaw: field.player.yaw, side, fade: 1 };
      if (field.pose) { mine = field.pose; heldOf(mine).bump = pinned; }
      if (o.kind !== 'furniture') {
        sound('impact_soft', 1, 0.65, me); sound('touchdown_soft', 0.9, 0.75, me);
        puff('scuff', me, 0, -o.nx, -o.nz, 0.7);
        kick({ push: 0.14, fov: -2.5, nod: -0.02, seconds: 0.3 });
        ctx.input.rumble?.(0.7, 140);
      } else { sound('body_rustle', 1, 0.9, me); kick({ side: 0.05 * side, seconds: 0.3 }); }
      return { ...r, len: r.len + more, push: far };
    },

    tick(dt) {
      now += dt;
      if (!field.inside) {
        if (states.size) { for (const s of states.values()) drop(s); states.clear(); }
        forget();
        return;
      }
      for (const [f, s] of states) {
        if (f.closed) { drop(s); states.delete(f); continue; }
        if (s.open > 0 && now >= s.until) s.open = 0;
        if (s.pen) {
          if (f.up) s.pen = undefined;
          else if (f.doll.pose && f.doll.pose !== s.who) hold(f, s)!.pen = s.pen;
        }
        const h = s.who && peek(s.who);
        if (h?.pen && f.up) h.pen = undefined;
        if (s.stop) { if (f.state === 'stagger') f.drive(s.stop.dx, s.stop.dz, s.stop.far, Math.max(0.1, s.stop.at * 1.5)); s.stop = undefined; }
        const B = s.bump;
        if (!B) continue;
        B.yaw = f.body.yaw;
        if (f.freeze <= 0) {
          const was = B.t; B.t += dt;
          if (was <= B.at && B.t > B.at) contact(f, B);
        }
        if (B.t > 0.1 && (f.state !== 'stagger' || f.t + 0.1 < B.t)) B.fade -= dt * 6;
        if (B.t > B.at + B.len || B.fade <= 0) { s.bump = undefined; if (h) h.bump = undefined; }
      }
      const pose = field.pose;
      if (!pose) return;
      if (mine && mine !== pose) forget();
      mine = pose;
      const h = heldOf(pose), yaw = field.player.yaw;
      if (pinned) {
        pinned.t += dt; pinned.yaw = yaw;
        if (pinned.t > pinned.at + pinned.len) { pinned = undefined; h.bump = undefined; }
      }
      const hem = (h.hem ??= { k: 0, dx: 0, dz: 1, yaw });
      hem.yaw = yaw;
      if ((look -= dt) <= 0) {
        look = 0.2; hemTo = 0;
        const f = field.focus, me = field.player.position;
        if (f && field.guarding && !boxers.has(f.body) && f.dist < 2.6 && f.dist > 0.1) {
          const dx = (me.x - f.position.x) / f.dist, dz = (me.z - f.position.z) / f.dist;
          const gap = clear(field.ground, me, dx, dz, 1.1, 1.0);
          if (gap < 1.09) { hemTo = 1 - clamp((gap - 0.4) / 0.7, 0, 1); hem.dx = dx; hem.dz = dz; }
        }
      }
      hem.k += (hemTo - hem.k) * (1 - Math.exp(-6 * dt));
    },

    ended(f) {
      const s = states.get(f);
      if (s) { s.open = 0; s.met = undefined; }
      if (field.foes.every((o) => o === f || o.ended)) forget();
    },
  };
};
