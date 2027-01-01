import '../../audio/api.ts';
import '../../fx/api.ts';
import type { GameEvents } from '../../../core/types.ts';
import type { DamageOpts, Vehicle } from '../api.ts';
import { bodyOf, clamp, gapBetween, relative, type Body, type Bout, type Part } from './core.ts';
import { markOf, paceOf, paneNear, shield, shown, stageOf, wear, heldAt, type Mark, type Pane } from './damage-body.ts';
import { bumpShare, cost, crashCost, fair, fairly, heft, MOST, WORTH, type Fair } from './damage-cost.ts';
import { forgetWear, keepWear } from './damage-wear.ts';
import { blameShare, weighed } from './hard-play-tdfleet/mismatch.ts';

export { cost, shown };

const BLAME = 4;
const ECHO = 1.2;
const RECALL = 0.3;

interface Seen { t: number; speed: number; nx: number; nz: number; hit: number; crash: number }
interface Wear {
  start: number; player: boolean; stage: number; look: number;
  mark: Mark | null; broken: Set<Pane>;
  seen: Map<Vehicle, Seen>; foes: Map<Vehicle, DamageOpts>;
  by: Vehicle | null; struck: number; blame: number;
  crashAt: number; crashPaid: number; owed: { force: number; car: boolean; mark: Mark }[];
  bumps: number; bumpAt: number; heavyAt: number;
  fair: Fair; charging: boolean; settled: boolean; sure: boolean;
  off: (() => void)[];
}

const mem = (b: Bout): Wear => b.mem.damage;
const shows = (b: Bout) => b.opts.showDamage !== false;

function seenOf(w: Wear, v: Vehicle) {
  let s = w.seen.get(v);
  if (!s) w.seen.set(v, (s = { t: -9, speed: 0, nx: 0, nz: 0, hit: -9, crash: 0 }));
  return s;
}

const lengthwise = (t: Body, nx: number, nz: number) => Math.abs(nx * t.fx + nz * t.fz);

function meets(a: Body, t: Body) {
  const rx = a.vx - t.vx, rz = a.vz - t.vz, o = { ...a, hw: a.hw + 0.3, hl: a.hl + 0.3 };
  for (let i = 0; i <= 4; i++) {
    const k = i * 0.06;
    o.x = a.x + rx * k; o.z = a.z + rz * k;
    if (gapBetween(o, t).gap < 0.1) return true;
  }
  return false;
}

function goal(b: Bout, w: Wear) {
  const h = shown(w.start, b.integrity, w.player);
  return w.player ? Math.max(h, heldAt(b.ctx.services.vehicles, b.target, w.start)) : h;
}

function guardTarget(b: Bout, w: Wear) {
  const S = b.ctx.services.vehicles, v = b.target;
  if (!shows(b)) return;
  const h = goal(b, w), low = shown(w.start, 0, w.player);
  shield(S, v, w, { scale: w.player ? 0.5 : 0.3, floor: Math.round(Math.max(low, h - 6)) });
}

function show(b: Bout, w: Wear, m: Mark | null) {
  if (!shows(b) || b.integrity >= 1) return;
  const v = b.target, h = goal(b, w);
  if (v.health <= 0) return;
  if (!w.player) keepWear(v, h);
  if (v.health > h || (m && v.health < 99)) wear(b.ctx, v, h, m, stageOf(b.integrity));
}

function shatter(b: Bout, w: Wear) {
  const v = b.target;
  if (!shows(b) || !v.shatterGlass) return;
  const first = w.mark ? paneNear(w.mark) : 'rear';
  const order: Pane[] = [first, 'rear', 'left', 'right', 'front'];
  for (const p of order) {
    if (w.broken.has(p) || (w.player && p === 'front')) continue;
    const shape = v.glassPane?.(p), pos = v.position, fx = -Math.sin(v.yaw), fz = -Math.cos(v.yaw);
    let x = pos.x, y = pos.y + v.size.y * 0.8, z = pos.z, dx = 0, dz = 0;
    if (shape) {
      let lx = 0, ly = 0, lz = 0;
      for (const c of shape.corners) { lx += c[0] / 4; ly += c[1] / 4; lz += c[2] / 4; }
      x += -fz * lx - fx * lz; y = pos.y + ly; z += fx * lx - fz * lz;
      dx = -fz * shape.normal[0] - fx * shape.normal[2]; dz = fx * shape.normal[0] - fz * shape.normal[2];
    }
    if (!v.shatterGlass(p, { x, y, z, speed: b.me.speed, dir: { x: dx, y: 0.3, z: dz } })) continue;
    w.broken.add(p);
    if (b.opts.feedback !== false) {
      const S = b.ctx.services, at = { x, y, z };
      S.fx?.burst('debris', at, { count: 10, scale: 0.5, color: '#bfe4f2', dir: { x: dx, y: 0.5, z: dz }, velocity: { x: b.me.vx * 0.7, y: 1, z: b.me.vz * 0.7 } });
      S.audio?.play('glass_break', { at, volume: 0.7 });
    }
    return;
  }
}

const PANES = [0, 0, 1, 2, 3];

function advance(b: Bout, w: Wear) {
  const s = stageOf(b.integrity);
  if (s <= w.stage) return;
  w.stage = s;
  const due = w.player ? Math.min(1, PANES[s] - 1) : PANES[s];
  if (w.broken.size < due) shatter(b, w);
}

function onCrash(b: Bout, w: Wear, e: GameEvents['vehicle:crash']) {
  const v = b.target;
  if (e.vehicle !== v && e.other !== v) return;
  const o = e.vehicle === v ? e.other : e.vehicle;
  if (o && w.foes.has(o)) {
    const s = seenOf(w, o);
    if (b.t - s.hit > 1) s.crash = Math.max(s.crash, e.force);
    return;
  }
  if (b.t - w.struck > BLAME && b.state !== 'spinning') return;
  const t = bodyOf(v), r = relative(t, e);
  w.owed.push({ force: e.force, car: !!o, mark: markOf(r.along, r.across, Math.abs(r.along) >= Math.abs(r.across) ? 1 : 0) });
}

function onRepair(b: Bout, w: Wear, health: number) {
  forgetWear(b.target);
  w.broken.clear();
  if (w.player && b.state !== 'down') {
    b.integrity = 1; w.start = health; w.stage = 0; w.fair = fair(); b.pace = 1;
  }
  guardTarget(b, w);
}

function watchFoes(b: Bout, w: Wear) {
  const S = b.ctx.services.vehicles;
  for (const f of b.foes) {
    const v = f.v;
    let r = w.foes.get(v);
    if (!r) w.foes.set(v, (r = { scale: 0.3, floor: Math.round(Math.min(v.health, 60)) }));
    shield(S, v, w, b.ctx.services.takedown?.of(v) ? null : r);
  }
  if (w.foes.size > b.foes.length) for (const v of w.foes.keys()) if (!b.foes.some((f) => f.v === v)) { shield(S, v, w, null); w.foes.delete(v); w.seen.delete(v); }
}

function watch(b: Bout, w: Wear) {
  const t = b.me;
  for (const a of b.foes) {
    if (Math.abs(a.x - t.x) > 16 || Math.abs(a.z - t.z) > 16) continue;
    const s = seenOf(w, a.v), g = gapBetween(a, t), closing = (a.vx - t.vx) * g.nx + (a.vz - t.vz) * g.nz;
    if (s.crash > 0) {
      const force = s.crash; s.crash = 0; w.sure = true;
      if (b.t - s.hit > 1.5 && s.t > s.hit && b.t - s.t < 0.5 && s.speed > 3) {
        const r = relative(t, a), len = lengthwise(t, s.nx, s.nz), same = t.fx * a.fx + t.fz * a.fz;
        damage.contact!(b, {
          by: a.v, kind: len > 0.7 ? (r.along < 0 || same > 0 ? 'rear' : 'headon') : Math.abs(same) < 0.6 ? 'tbone' : 'side', speed: Math.min(s.speed, force * 2.5),
          along: r.along, across: r.across, flank: r.across < 0 ? 'left' : 'right', at: { x: (a.x + t.x) / 2, y: t.v.position.y + 0.6, z: (a.z + t.z) / 2 }, nx: s.nx, nz: s.nz,
        });
        if (b.state === 'down') { w.sure = false; return; }
      }
      w.sure = false;
    }
    if (g.gap > 1 + Math.max(0, closing) * 0.2) continue;
    if (closing >= s.speed || b.t - s.t > RECALL) { s.t = b.t; s.speed = closing; s.nx = g.nx; s.nz = g.nz; }
  }
}

function settle(b: Bout, w: Wear) {
  if (!w.owed.length) return;
  const owed = w.owed; w.owed = [];
  for (const o of owed) {
    let d = crashCost(o.force, o.car) * w.blame;
    if (d <= 0) continue;
    if (b.t - w.crashAt < ECHO) { const more = Math.max(0, d - w.crashPaid); w.crashPaid = Math.max(w.crashPaid, d); d = more; }
    else { w.crashAt = b.t; w.crashPaid = d; }
    if (d <= 0) continue;
    w.mark = o.mark; w.charging = true;
    b.hurt(d, w.by);
    w.charging = false;
  }
}

export const damage: Part = {
  begin(b) {
    const v = b.target, ev = b.ctx.events;
    const w: Wear = (b.mem.damage = {
      start: v.health, player: v.driver === 'player', stage: 0, look: 0, mark: null, broken: new Set<Pane>(),
      seen: new Map(), foes: new Map(), by: null, struck: -9, blame: 0, crashAt: -9, crashPaid: 0, owed: [], bumps: 0, bumpAt: -9, heavyAt: -9,
      fair: fair(), charging: false, settled: false, sure: false, off: [],
    });
    if (typeof ev.on === 'function') {
      w.off.push(ev.on('vehicle:crash', (e) => onCrash(b, w, e)));
      w.off.push(ev.on('vehicle:repaired', (e) => { if (e.vehicle === v) onRepair(b, w, e.health); }));
    }
    guardTarget(b, w);
  },

  contact(b, given) {
    let c = given;
    const w = mem(b), s = seenOf(w, c.by), t = b.me;
    if (b.t - s.hit < 1) return false;
    let speed = c.speed;
    if (b.t - s.t <= RECALL && s.t > s.hit && s.speed > speed + 4) { speed = s.speed; c = { ...c, speed, nx: s.nx, nz: s.nz }; }
    if (speed < WORTH[c.kind].from) return false;
    const a = b.foes.find((f) => f.v === c.by), len = lengthwise(t, c.nx, c.nz);
    if (a && !w.sure && c === given && !meets(a, t)) return false;
    const mine = a ? Math.max(0, a.vx * c.nx + a.vz * c.nz) : 1, theirs = Math.max(0, -(t.vx * c.nx + t.vz * c.nz));
    const place = { along: c.along, across: c.across, lengthwise: len, brought: mine + theirs > 0 ? mine / (mine + theirs) : 1, pace: Math.max(t.speed, a?.speed ?? speed, speed) };
    let d = weighed(Math.min(MOST, cost(c.kind, speed, place) * heft(c.by.kind, b.target.kind)), c.by, b.target);
    if (c.kind === 'rear' || bumpShare(c.kind, place) > 0.5) {
      w.bumps = b.t - w.bumpAt < 5 ? w.bumps + 1 : 0; w.bumpAt = b.t;
      d *= Math.max(0.7, 1 - 0.1 * w.bumps);
    } else {
      if (b.t - w.heavyAt < 2) d *= 0.6;
      else w.heavyAt = b.t;
    }
    if (b.state === 'spinning') d *= 0.4;
    else if (b.state === 'held') d *= 0.5;
    else if (b.state === 'shaken' && b.t - w.struck < 0.6) d *= 0.6;
    if (b.state === 'free') { b.state = 'shaken'; b.left = 0.6; }
    if (w.player) {
      const k = Math.max(0.1, b.opts.toughness ?? 1);
      d = fairly(w.fair, d / k, b.integrity, b.t) * k;
      w.settled = true;
    }
    s.hit = b.t; s.crash = 0; s.speed = 0;
    b.strike(c, d);
    w.settled = false;
    return true;
  },

  hurt(b, amount, c) {
    const w = mem(b);
    if (b.target.driver === 'player') w.player = true;
    if (!w.player && (c || w.charging) && amount >= 0.06 && b.integrity < 0.08) b.integrity = 0;
    if (w.player && !w.settled && (c || w.charging)) {
      const d = fairly(w.fair, amount, b.integrity + amount, b.t);
      b.integrity = clamp(b.integrity + amount - d);
    }
    if (c) {
      const s = seenOf(w, c.by);
      s.hit = b.t; s.crash = 0; s.speed = 0;
      w.blame = Math.max(b.t - w.struck < BLAME ? w.blame : 0, c.kind === 'pit' ? 1 : clamp(amount * Math.max(0.1, b.opts.toughness ?? 1) / 0.08, 0.3, 1) * blameShare(c.by, b.target));
      w.by = c.by; w.struck = b.t;
      w.mark = markOf(c.along, c.across, c.kind === 'pit' ? 0 : lengthwise(b.me, c.nx, c.nz));
    } else if (!w.charging) w.mark = null;
    show(b, w, w.mark);
    guardTarget(b, w);
    advance(b, w);
  },

  tick(b, dt) {
    const w = mem(b), v = b.target;
    if (v.driver === 'player' && !w.player) { w.player = true; forgetWear(v); guardTarget(b, w); }
    if (b.state !== 'down') {
      if (!w.player && (w.look -= dt) <= 0) {
        w.look = 0.5;
        if (shows(b) && b.opts.wreckEnds !== false && b.ctx.services.vehicles.status?.(v).drivable === false) { b.integrity = 0; b.finish('wreck', w.by); return; }
      }
      watchFoes(b, w);
      if (b.state === 'spinning') w.struck = b.t;
      watch(b, w);
      if (b.handle.down) return;
      settle(b, w);
      const want = paceOf(b.integrity, w.player);
      b.pace += clamp(want - b.pace, -0.25 * dt, 0.25 * dt);
    }
    show(b, w, null);
  },

  finish(b, cause) {
    const w = mem(b);
    if (cause === 'wreck' && !w.player && w.broken.size < 2) shatter(b, w);
    for (const v of w.foes.keys()) shield(b.ctx.services.vehicles, v, w, null);
    w.foes.clear();
  },

  end(b) {
    const w = mem(b), S = b.ctx.services.vehicles;
    for (const off of w.off) off?.();
    w.off = [];
    for (const v of w.foes.keys()) shield(S, v, w, null);
    w.foes.clear(); w.seen.clear();
    shield(S, b.target, w, null);
    forgetWear(b.target);
    b.pace = 1;
  },
};
