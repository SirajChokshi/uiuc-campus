import { ordersOf } from '../entry-after/orders.ts';
import { strikeOf } from '../entry-attack/blows.ts';
import { flying } from '../entry-recoil/shown.ts';
import type { Foe } from '../melee/foe.ts';
import { clamp, wrap, yawOf } from '../melee/rules.ts';
import { GRIP, bear, catcher, enlist, follows, formFor, letGo, holdFor, holdOf, leadFor, mixAt, openingFor, pickHold, release, starsFor, tally, type Act, type Drill, type Hold, type Tally } from '../entry-struggle/control.ts';
import { OPEN, safe, survey, type Space } from '../entry-struggle/space.ts';
import { AGAIN, LET_GO, MOST, Wrestle, isReversal, reversal, reverses, seize, wrestleOf } from '../entry-struggle/wrestle.ts';
import type { MakePart } from './api.ts';

interface Officer { f: Foe; d: Drill; act: Act | null; body: object | null; held: number; counter: boolean; after: Hold | null; stars: number;   carry: number; space: Space;   gave: number; yield: number; spun: { t: number; way: number } | null;   missed: boolean }

const NEAR = 1.0;
const CLINCH = 0.64, APART = 1.05;

export const copMoves: MakePart = (field) => {
  const cops = new Map<Foe, Officer>();
  const aim = { x: 0, y: 0, z: 0 };
  let shared: Tally | null = null;
  let grip: { w: Wrestle; o: Officer; a: Act; hide?: () => void } | null = null, gripAt = -99, taught = 0;
  let mine: object | null = null, turning: { o: Officer; t: number; impact: number } | null = null;
  const now = () => field.ctx.time ?? 0;
  const drop = () => {
    if (!grip) return;
    grip.w.finish('lost'); grip.hide?.(); grip = null;
    if (wrestleOf(field.melee)) seize(field.melee, null);
  };
  const forget = () => { if (mine) letGo(mine); mine = null; };
  const keeps = (o: Officer) => {
    if (grip || o.after || o.d.then) return false;
    if (o.d.keeps !== undefined) return o.d.keeps;
    return !o.d.only && now() >= gripAt && !ordersOf(o.f.body)?.won;
  };
  const toward = (f: Foe): [number, number] => {
    const p = f.position, me = field.player.position, d = Math.hypot(me.x - p.x, me.z - p.z) || 1;
    return [(me.x - p.x) / d, (me.z - p.z) / d];
  };
  const room = (f: Foe, dx: number, dz: number, far: number) => safe(field.ground, f.position, dx, dz, far);
  const give = (f: Foe, dx: number, dz: number, far: number) => safe(field.ground, field.player.position, dx, dz, clear(f, dx, dz, far), 0.35);
  const acting = (f: Foe) => f.state === 'windup' || f.state === 'strike' || f.state === 'recover';
  const stars = (f: Foe) => starsFor(ordersOf(f.body)?.level || field.ctx.services.police?.level, f.tier);
  const clear = (f: Foe, dx: number, dz: number, far: number) => {
    const me = field.player.position;
    for (const o of cops.values()) {
      if (o.f === f || !o.f.up) continue;
      const x = o.f.position.x - me.x, z = o.f.position.z - me.z, along = x * dx + z * dz;
      if (along > 0 && Math.abs(x * dz - z * dx) < 0.7) far = Math.min(far, Math.max(0.2, along - 0.9));
    }
    return far;
  };

  const show = (o: Officer) => {
    const f = o.f, body = f.doll.pose;
    if (o.body && o.body !== body) release(o.body);
    o.body = body;
    if (o.act && (!acting(f) || f.move !== o.act.hold)) o.act = null;
    if (!body) return;
    const b = bear(body), a = (b.act = o.act);
    b.t = f.t; b.open = f.exposed > 0; b.seed = Math.abs(f.body.id | 0) * 1.618 + 0.37;
    b.spun = o.spun ?? undefined;
    if (!a) return;
    a.gap = f.dist / (f.size || 1);
    const holds = a.hold.control === 'grab';
    if (a.went && !(holds && a.went === 'hit')) return;
    f.arena.point(holds ? 'body' : a.hold.zone, aim);
    const p = f.position, S = f.size || 1, c = Math.cos(f.body.yaw), s = Math.sin(f.body.yaw), dx = (aim.x - p.x) / S, dz = (aim.z - p.z) / S;
    a.x = dx * c - dz * s; a.y = (aim.y - p.y) / S; a.z = dx * s + dz * c;
  };

  const coil = (o: Officer, a: Act, dt: number) => {
    const f = o.f, left = f.incoming;
    if (left <= a.whip) return;
    const [dx, dz] = toward(f), d = f.dist, space = f.spacing(f.move);
    const want = clamp(o.held, space, space + Math.min(a.hold.tight ? 0.2 : 1, (left - 0.05) * 4.5));
    const gap = d - space, pull = gap > 0.02 ? Math.min(7, gap / Math.max(left - dt, 0.05)) : 0;
    const back = pull + clamp((want - d) * 8, -3, 1.5);
    f.walk(-dx * back, -dz * back, dt);
  };

  const close = (f: Foe, a: Act, dt: number) => {
    const left = f.incoming, d = f.dist;
    if (left > a.whip + 0.1 || d <= CLINCH) return;
    const [dx, dz] = toward(f), v = Math.min(2.5, (Math.min(d, f.spacing(f.move)) - CLINCH) / Math.max(left - dt, 0.05));
    f.walk(dx * v, dz * v, dt);
  };

  const follow = (o: Officer, a: Act, dt: number) => {
    const f = o.f, [dx, dz] = toward(f), d = f.dist, since = f.t - a.lead;
    if (a.hold.control === 'grab') {
      const w = a.wrestle;
      if (w?.end === 'broke') return;
      if (since < (w ? w.at : GRIP)) {
        const v = clamp((d - CLINCH) * 10, -1.5, 2.5);
        if (v > 0 || o.yield > 0.05) f.walk(dx * v, dz * v, dt);
        const turn = wrap(yawOf(dx, dz) - f.body.yaw);
        f.body.yaw = wrap(f.body.yaw + clamp(turn, -6 * dt, 6 * dt));
      } else if (d < 0.95 && o.yield > 0.05) {
        const v = Math.min(1.4, (0.95 - d) * 8);
        f.walk(-dx * v, -dz * v, dt); o.yield -= v * dt;
      }
    } else if (a.hold.control === 'takedown') {
      let v = clamp((d - APART) * 8, -2, 2.5);
      if (v > 0) { v = Math.min(v, o.carry / dt); o.carry -= v * dt; }
      else if (o.yield > 0.05) o.yield += v * dt; else v = 0;
      if (v) f.walk(dx * v, dz * v, dt);
    }
  };

  const gather = (o: Officer, a: Act, dt: number) => {
    const f = o.f, [dx, dz] = toward(f), d = f.dist, since = f.t - a.lead;
    if (o.carry > 0 && since < 0.3 && !a.caught) {
      const yaw = f.body.yaw, fx = -Math.sin(yaw), fz = -Math.cos(yaw), step = Math.min(o.carry, 1.6 * (1 - since / 0.3) * dt);
      const p = f.position, me = field.player.position;
      if (Math.hypot(me.x - p.x - fx * step, me.z - p.z - fz * step) > NEAR) { f.walk(fx * step, fz * step, dt); o.carry -= step; } else o.carry = 0;
    } else if (d < 0.75 && d > 0.05) {
      const v = Math.min(1.5, (0.75 - d) * 8);
      if (o.yield > 0.05) { f.walk(-dx * v, -dz * v, dt); o.yield -= v * dt; }
    } else if (d > 1.6 && since > 0.3 && !a.caught) {
      const v = Math.min(1.4, (d - 1.5) * 3);
      f.walk(dx * v, dz * v, dt);
    }
    if (a.turned && a.caught && f.t < a.caught[1] && d > 0.7) {
      const v = Math.min(3, (d - 0.7) / Math.max(0.05, a.caught[1] - f.t));
      f.walk(dx * v, dz * v, dt);
    }
    if (since > 0.12 || a.caught) {
      const turn = wrap(yawOf(dx, dz) - f.body.yaw), most = (a.caught ? 14 : 5) * dt;
      f.body.yaw = wrap(f.body.yaw + clamp(turn, -most, most));
    }
  };

  const struggle = (dt: number) => {
    if (!grip) return;
    const { w, o, a } = grip, f = o.f;
    if (o.act !== a || !acting(f) || field.melee.action !== 'hurt') { drop(); return; }
    if (w.on) {
      if (f.freeze <= 0) { w.t += dt; w.since += dt; }
      if (w.t >= MOST) w.finish('thrown');
      for (const q of cops.values()) if (q !== o) q.f.wait = Math.max(q.f.wait, 0.6);
    }
    if (w.on) return;
    grip.hide?.(); grip.hide = undefined;
    a.over = w.at + LET_GO; f.len = a.lead + a.over;
    const [dx, dz] = toward(f);
    if (w.end === 'broke') {
      const far = room(f, -dx, -dz, 0.7);
      if (far > 0.05) f.drive(-dx, -dz, far, 0.35);
      field.ctx.input?.rumble?.(0.5, 100);
    }
    grip = null;
  };

  const showMine = (dt: number) => {
    const P = field.pose, w = wrestleOf(field.melee);
    if (w && !w.on && (field.melee.action !== 'hurt' || (w.t += dt) > w.at + LET_GO + 0.2)) seize(field.melee, null);
    if (turning && ((turning.t += dt) > turning.impact + 0.4 || field.melee.action !== 'attack')) turning = null;
    const live = wrestleOf(field.melee) ?? null;
    if (!P || field.player.firstPerson || (!live && !turning)) { forget(); return; }
    if (mine !== P) { forget(); mine = P; }
    const c = catcher(P), f = turning?.o.f ?? holder;
    c.wrestle = live; c.turn = turning;
    if (!f) return;
    if (f.doll.pose) f.doll.pose.point('body', aim); else { aim.x = f.position.x; aim.y = f.position.y + 1.15; aim.z = f.position.z; }
    const p = field.player.position, yaw = field.player.yaw, S = P.scale || 1, cs = Math.cos(yaw), sn = Math.sin(yaw), dx = (aim.x - p.x) / S, dz = (aim.z - p.z) / S;
    c.x = dx * cs - dz * sn; c.y = (aim.y - p.y) / S; c.z = dx * sn + dz * cs;
  };
  let holder: Foe | null = null;

  return {
    joined(f) {
      if (!f.body.officer || f.timid) return;
      f.taunt = false;
      shared ??= tally(f.rng);
      const o: Officer = { f, d: enlist(f, shared), act: null, body: null, held: 0, counter: false, after: null, stars: 1, carry: 0, space: OPEN, gave: 0, yield: 0, spun: null, missed: false };
      cops.set(f, o); show(o);
    },
    ended(f) {
      const o = cops.get(f);
      if (!o) return;
      if (o.body) release(o.body);
      if (grip?.o === o) drop();
      if (turning?.o === o) turning = null;
      cops.delete(f);
      if (!cops.size) { shared = null; gripAt = -99; holder = null; seize(field.melee, null); forget(); }
    },
    tick(dt) {
      for (const o of cops.values()) {
        const f = o.f, a = o.act;
        if (a && f.freeze <= 0 && dt > 0 && acting(f)) {
          if (f.state === 'windup') { if (a.hold.control === 'takedown') coil(o, a, dt); else if (a.hold.control === 'grab') close(f, a, dt); }
          else if (a.went === 'hit') follow(o, a, dt);
          else if (a.went && a.went !== 'soaked') gather(o, a, dt);
        }
        if (o.spun && ((o.spun.t += dt) > 0.7 || f.state !== 'stagger')) o.spun = null;
        if (o.missed && f.exposed <= 0 && !f.arena.owed) o.missed = false;
        show(o);
      }
      struggle(dt);
      showMine(dt);
    },
    blow(f, m, counter) {
      const o = f && cops.get(f);
      if (!o?.missed || !(counter || f!.exposed > 0) || !reverses(m)) return m;
      o.missed = false;
      return reversal(m);
    },
    struck(f, m, r) {
      const o = cops.get(f);
      if (!o || !isReversal(m) || r.outcome !== 'stagger') return;
      o.spun = { t: 0, way: 1 };
      f.len = Math.max(f.len, 0.7);
    },
    choose(f, m, counter, second) {
      const o = cops.get(f);
      if (!o) return m;
      o.stars = stars(f); o.counter = counter;
      o.after = second ? o.act?.hold ?? null : null;
      if (second && o.d.then) { o.d.only = o.d.then; o.d.then = undefined; }
      const c = pickHold(o.d, { stars: o.stars, counter, second, dist: f.dist, raised: f.sight.raised, breaks: strikeOf(m)?.kind === 'breaker', space: (o.space = survey(field.ground, f.position, field.player.position)) }, f.rng);
      return holdFor(c, o.space);
    },
    lead(f, m, lead) {
      const o = cops.get(f), h = holdOf(m);
      if (!o || !h) return lead;
      const s = leadFor(h, lead, f.tier, { minded: !!f.mind, stars: o.stars, counter: o.counter, after: o.after });
      o.act = { hold: h, lead: s, whip: h.impact - h.windup, went: null, over: h.settle, x: 0, y: 1.3, z: -0.8, form: formFor(o.d, h.control, f.rng) };
      o.carry = 0; o.gave = 0; o.missed = false; o.spun = null;
      const [dx, dz] = toward(f);
      o.held = f.dist + (h.tight ? 0 : Math.min(0.3, o.space.back));
      show(o);
      return s;
    },
    sees(f, c) {
      const o = cops.get(f), a = o?.act;
      if (a?.went && a.went !== 'hit' && !a.caught) a.caught = [f.t, f.t + c.impact];
      if (o && isReversal(c.m)) {
        turning = { o, t: 0, impact: c.impact };
        if (a?.caught) a.turned = true;
      }
    },
    threw(f, m, went, again) {
      const o = cops.get(f), h = holdOf(m);
      if (!o || !h) return again;
      const a = o.act;
      const usual = f.mind ? Math.max(0.9, f.mind.profile.opening * 1.1) : 1.3;
      f.exposed = openingFor(h, went, usual);
      const failed = f.exposed > 0, over = failed ? h.over : h.settle;
      f.len = f.t + over;
      if (a) { a.went = went; a.over = over; }
      o.missed = h.control === 'grab' && (went === 'evaded' || went === 'blocked');
      const w = wrestleOf(field.melee);
      if (a && went === 'hit' && h.control === 'grab' && w?.on && !grip) {
        a.wrestle = w; a.over = MOST + LET_GO; f.len = f.t + a.over;
        grip = { w, o, a }; holder = f; gripAt = now() + AGAIN;
        const X = field.ctx.interactions;
        if (X && !field.ctx.ui?.append && taught++ < 4) grip.hide = X.add({ label: 'Break free', at: null, action: 'jump', priority: 1, enabled: () => w.on, run: () => {} });
      }
      if (a && (went === 'evaded' || went === 'miss')) { const shown = flying.theirs; if (shown?.about && shown.take === h.take) shown.about.went = undefined; }
      const [dx, dz] = toward(f);
      o.yield = failed || (went === 'hit' && h.control !== 'shove') ? room(f, -dx, -dz, 0.5) : 0;
      if (h.control === 'takedown') {
        if (went === 'evaded' || went === 'miss') o.carry = h.tight ? 0 : room(f, dx, dz, 0.3);
        else if (went === 'hit') o.carry = room(f, dx, dz, o.gave * 0.5);
      }
      if (a?.wrestle) return false;
      if (o.d.then) return !o.after;
      if (o.d.only || o.after || !follows(h.control) || !f.fights) return false;
      if (went === 'hit' ? f.sight.stamina < 5 : went !== 'soaked') return false;
      const odds = f.mind ? mixAt(o.stars).string : f.tier.follow;
      return again || f.rng() < odds * (went === 'soaked' ? 1.5 : 1) * (cops.size > 1 ? 0.6 : 1);
    },
    harm(f, m, damage) {
      const h = holdOf(m);
      return h ? (damage / m.damage) * h.hurt * (cops.get(f)?.after ? 0.75 : 1) : damage;
    },
    reel(f, m, r) {
      const h = holdOf(m);
      if (!h) return r;
      const [dx, dz] = toward(f);
      const len = Math.max(h.reel, r.len > 0.75 ? r.len : 0);
      const o = cops.get(f);
      if (h.control !== 'grab') {
        const push = give(f, dx, dz, h.far);
        if (o) o.gave = push;
        return { len, dx, dz, push: field.inside && !h.tight ? clear(f, dx, dz, h.far) : push };
      }
      if (o && r.len <= 0.75 && keeps(o)) {
        seize(field.melee, new Wrestle(o.stars));
        return { len: MOST + 0.6, dx: -dx, dz: -dz, push: give(f, -dx, -dz, clamp(f.dist - 0.6, 0, 0.2)) };
      }
      const inward = clamp(f.dist - 0.6, 0, 0.4) * 2.5;
      if (!h.tight) {
        for (const s of [1, -1]) {
          const x = -dx * inward + dz * s, z = -dz * inward - dx * s, n = Math.hypot(x, z) || 1;
          if (give(f, x / n, z / n, h.far) >= h.far - 0.01) return { len, dx: x / n, dz: z / n, push: h.far };
        }
      }
      return { len, dx: -dx, dz: -dz, push: give(f, -dx, -dz, clamp(f.dist - 0.55, 0, 0.3)) };
    },
  };
};
