import type { Vehicle } from '../api.ts';
import type { Flank } from './api.ts';
import { cost } from './damage.ts';
import { bodyOf, clamp, gapBetween, live, relative, type Body, type Bout, type Contact, type Part } from './core.ts';
import { drive, rig, steerOf, wrap, yawOf } from './pit-body.ts';
import { pitOpen, pitQuality, purchase, setupOf, type Setup } from './pit-detect.ts';
import { cushion, drop, giveBack, take } from './pit-handoff.ts';
import { planSlide, planSpin, Spin } from './pit-spin.ts';

export { pitQuality };

interface Watch {
  steered: number; held: number;
  lined: number; seen: number; side: number;
  line: number; pace: number;
  bumped: number; began: number;
}

interface Mem {
  watch: Map<Vehicle, Watch>;
  spin: Spin | null;
  rest: number;
  guard: number; stuck: number;
  ready: { by: Vehicle; flank: Flank } | null;
  ended: boolean;
}

const S = {} as Setup;
const mem = (b: Bout): Mem => (b.mem.pit ??= { watch: new Map(), spin: null, rest: 0, guard: 0, stuck: 0, ready: null, ended: false });
const easeOf = (b: Bout) => b.opts.pitEase ?? 1;
const hunted = (b: Bout) => b.target.driver === 'player';
export const warning = (ease: number) => clamp(1.5 - 0.7 * ease, 0.7, 1.4);

function watchOf(m: Mem, v: Vehicle) {
  let w = m.watch.get(v);
  if (!w) m.watch.set(v, (w = { steered: -9, held: 0, lined: 0, seen: -9, side: 0, line: 0, pace: 0, bumped: -9, began: -9 }));
  return w;
}

const close = (a: Body, t: Body) => Math.abs(a.x - t.x) < 16 && Math.abs(a.z - t.z) < 16 && Math.abs(a.v.position.y - t.v.position.y) < 2.5;

function observe(b: Bout, m: Mem, a: Body, dt: number) {
  const w = watchOf(m, a.v), s = setupOf(b.me, a, S), steer = steerOf(a.v);
  if (steer !== null && steer * s.side > 0.15) {
    if (b.t - w.steered > 0.3 || (b.t - w.began > 1.1 && w.held < 0.2)) w.began = pitOpen(b.me, a, easeOf(b), s, false) || (s.over < 2 && pitOpen(b.me, a, easeOf(b), { ...s, gain: 0 }, false)) ? b.t : -9;
    w.steered = b.t; w.held += dt;
    if (a.v.driver === 'player' && b.t - w.began < 1.1 && b.t - w.bumped > 1.6 && s.gain > 1.5 && s.over > 0.8 && s.inward > 0.8 && s.lane > -0.2) {
      const rb = live(a.v), cut = Math.min(s.gain - 1.5, 7 * dt);
      if (rb) { drive(a.v, rb, a.vx - b.me.fx * cut, a.vz - b.me.fz * cut); bodyOf(a.v, a); }
    }
  }
  else if (steer !== null && steer * s.side < -0.15) { w.held = 0; w.steered = -9; }
  else w.held = Math.max(0, w.held - dt);
  if (!hunted(b)) return;
  const open = b.t >= m.rest && pitOpen(b.me, a, easeOf(b), s, w.lined > 0);
  if (w.lined > 0) {
    const cut = wrap(yawOf(b.me.fx, b.me.fz) - w.line) * w.side, k = rig(b.target).ctl;
    const braking = b.me.speed < w.pace - 4 && (k ? k.throttle < -0.3 || k.handbrake : true);
    if (cut > 0.18 || cut < -0.35 || braking || s.side !== w.side) { w.lined = 0; m.rest = b.t + 2.5; return; }
    w.line += wrap(yawOf(b.me.fx, b.me.fz) - w.line) * Math.min(1, dt * 0.8);
  }
  if (open) {
    if (w.lined === 0) { w.side = s.side; w.line = yawOf(b.me.fx, b.me.fz); w.pace = b.me.speed; b.ctx.events.emit('takedown:pitwarn', { ...b.base(a.v), flank: s.flank, seconds: warning(easeOf(b)) }); }
    w.lined += dt; w.seen = b.t;
  } else if (w.lined > 0 && b.t - w.seen > 0.6) w.lined = 0;
}

function means(b: Bout, w: Watch, a: Body, s: Setup) {
  const steer = steerOf(a.v);
  if (a.v.driver === 'player') {
    if (steer === null) return true;
    if (steer * s.side < -0.15) return false;
    const push = s.inward - s.drift;
    if (b.t - w.bumped < 1.6) return w.held > 0.2 && s.over > 0.6 && push > 0.5;
    if (b.t - w.steered < 0.5 && (w.held >= 0.12 ? push > 0.2 || s.lane < 0.15 : w.held > 0 && push > 1.2)) return true;
    return s.angle > 0.1 && s.angle < 0.6 && push > 1.2 && s.gain > -1 && s.lane > -0.3 && (rig(a.v).ctl?.throttle ?? 0) >= 0;
  }
  if (steer !== null && steer * s.side > 0.15) return true;
  return s.inward > 0.5 || s.angle > 0.06;
}

function price(b: Bout, q: number, grip: number) {
  const base = cost('pit', 6), tough = Math.max(0.1, b.opts.toughness ?? 1);
  if (hunted(b)) return base * 0.5 * clamp(easeOf(b), 0.3, 1);
  let n = base * (0.7 + 0.5 * q) * clamp(grip, 0.5, 1.1);
  if (b.opts.wreckEnds !== false && q >= 0.65 && grip >= 0.6 && b.integrity <= 0.55 && b.integrity - n / tough < 0.15) n = Math.max(n, b.integrity * tough + 0.01);
  return n;
}

function begin(b: Bout, m: Mem, a: Body, c: Contact, q: number, s: Setup) {
  const t = { ...b.me }, by = { ...a }, ease = easeOf(b), grip = purchase(t, by), mine = hunted(b);
  const n = price(b, q, grip), final = !mine && b.opts.wreckEnds !== false && n / Math.max(0.1, b.opts.toughness ?? 1) >= b.integrity - 1e-6;
  const hit: Contact = { ...c, kind: 'pit', flank: s.flank, speed: Math.max(c.speed, 6), at: { x: s.x, y: b.target.position.y + 0.6, z: s.z } };
  const flank = s.flank, plan = mine ? planSlide(t, s.side, q, grip, ease) : planSpin(t, s.side, q, grip, ease, final);
  take(b);
  b.state = 'spinning'; b.left = plan.span + 1.5; b.pitReady = m.ready = null;
  if (live(b.target) && b.ctx.physics?.beforeStep) start(b, m, new Spin(b.ctx, t, by, plan));
  else { b.left = plan.span; m.rest = b.t + plan.span + (mine ? 6 : 1.5); }
  if (mine) { m.guard = b.t + 6; m.stuck = 0; for (const w of m.watch.values()) w.lined = 0; }
  b.ctx.events.emit('takedown:pit', { ...b.base(c.by), flank, quality: q, speed: t.speed });
  if (m.ended) return;
  b.strike(hit, n);
}

function start(b: Bout, m: Mem, spin: Spin) {
  const P = b.ctx.physics;
  m.spin = spin;
  const before = (dt: number) => {
    if (m.ended && (spin.v.driver !== 'ai' || spin.v.kinematic)) spin.done = true;
    spin.step(dt);
    if (spin.done) stop();
  };
  const after = () => spin.sense();
  const stop = () => { P.beforeStep.delete(before); P.afterStep.delete(after); };
  P.beforeStep.add(before); P.afterStep.add(after);
}

function attempt(b: Bout, c: Contact, dt: number) {
  const m = mem(b);
  if (m.spin && !m.spin.done) return c.by === m.spin.by;
  if (b.state === 'spinning' || b.state === 'down' || b.t < m.rest) return false;
  const a = b.foes.find((f) => f.v === c.by);
  if (!a) return false;
  const w = watchOf(m, a.v);
  const s = setupOf(b.me, a, S), q = pitQuality(b.me, a, easeOf(b), s, b.t - w.began < 1.1 ? 1.1 : 0);
  if (!q) return false;
  if (hunted(b) && w.lined < warning(easeOf(b))) return false;
  if (!means(b, w, a, s)) return false;
  const g = gapBetween(a, b.me), closing = Math.max(0, (a.vx - b.me.vx) * g.nx + (a.vz - b.me.vz) * g.nz);
  const reach = (a.v.driver === 'player' ? 0.2 : 0.6) + Math.min(0.5, closing * (dt + 0.03));
  if (g.gap > reach) return false;
  begin(b, m, a, c, q, s);
  return true;
}

export function pitMeet(b: Bout, a: Body, dt: number): 'took' | 'soon' | null {
  const m = mem(b);
  if (m.spin && !m.spin.done) return a.v === m.spin.by ? 'took' : null;
  if (!close(a, b.me)) return null;
  observe(b, m, a, dt);
  const t = b.me, g = gapBetween(a, t);
  if (g.gap < 1.2) {
    const r = relative(t, a);
    const c: Contact = { by: a.v, kind: 'pit', speed: Math.max(0, (a.vx - t.vx) * g.nx + (a.vz - t.vz) * g.nz), along: r.along, across: r.across, flank: r.across < 0 ? 'left' : 'right', at: { x: t.x, y: t.v.position.y, z: t.z }, nx: g.nx, nz: g.nz };
    if (attempt(b, c, dt)) return 'took';
    const w = watchOf(m, a.v), s = setupOf(t, a, S);
    if (a.v.driver === 'player' && !hunted(b)) {
      if (g.gap < 0.5 && s.over < 0.3 && s.lane < -0.2 && s.gain > 2 && s.inward < s.gain * 0.4) w.bumped = b.t;
      else if (g.gap < 0.4 && b.t - w.bumped < 1.6 && w.held < 0.2) w.bumped = Math.max(w.bumped, b.t - 0.8);
      else if (b.t >= m.rest && b.state !== 'spinning' && g.gap > 0.2 && c.speed < 10 && means(b, w, a, s) && pitQuality(t, a, easeOf(b), s, b.t - w.began < 1.1 ? 1.1 : 0)) return 'soon';
    }
  }
  cushion(b, a, dt);
  return null;
}

export const pit: Part = {
  begin(b) { mem(b); },
  contact(b, c) { return attempt(b, c, 1 / 30); },
  finish(b) {
    const m = mem(b);
    m.spin?.disable();
    if (b.mem.pitLent) { drop(b); b.target.control(0, 0, 1); b.target.indicator = 'hazard'; }
    m.ready = null;
  },
  end(b) {
    const m = mem(b);
    m.ended = true;
    if (m.spin && !(b.state === 'down' && !m.spin.mine)) m.spin.done = true;
    if (b.mem.pitLent && b.seized) { b.seized = false; giveBack(b); }
  },
  tick(b, dt) {
    const m = mem(b), v = b.target, spin = m.spin;
    if (spin) {
      if (!spin.done && b.seized) {
        if (v.kinematic) { if (b.mem.pitLent) v.setKinematic(false); else spin.done = true; }
        v.control(0, 0, 0);
      }
      if (spin.done) {
        m.spin = null;
        m.rest = b.t + (spin.mine ? 6 : 1.5);
        if (b.state === 'spinning') b.left = 1e-4;
        else if (b.state === 'down') { if (b.seized) v.control(0, 0, 1); }
        else if (b.seized) b.resume();
      } else if (b.state === 'spinning') b.left = Math.max(b.left, 0.5);
    } else if (b.state === 'spinning' && b.seized) v.control(0, 0, 0.6);
    if (m.guard > b.t && hunted(b) && !m.spin && b.state !== 'down') {
      m.stuck = b.me.speed < 3 && b.ctx.services.vehicles.status?.(v)?.flipped ? m.stuck + dt : 0;
      if (m.stuck > 1) { v.recover?.(); m.guard = 0; }
    }

    let next: Mem['ready'] = null;
    if (b.state !== 'down' && b.state !== 'spinning' && b.t >= m.rest) {
      for (const a of b.foes) {
        if (!close(a, b.me)) continue;
        const held = m.ready?.by === a.v;
        if (hunted(b)) {
          const w = m.watch.get(a.v);
          if (w && w.lined > 0) { next = held ? m.ready : { by: a.v, flank: w.side < 0 ? 'left' : 'right' }; break; }
          continue;
        }
        const s = setupOf(b.me, a, S);
        if (pitOpen(b.me, a, easeOf(b), s, held)) { next = held && m.ready!.flank === s.flank ? m.ready : { by: a.v, flank: s.flank }; break; }
      }
    }
    b.pitReady = m.ready = next;
  },
};
