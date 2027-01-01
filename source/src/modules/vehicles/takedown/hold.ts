import type { Vehicle } from '../api.ts';
import { clamp, live, type Bout, type Part } from './core.ts';
import { Halt, Wheel } from './hold-drive.ts';
import { judge, pedal, watch, type Verdict, type Watch } from './hold-judge.ts';
import { light, Scan } from './hold-scan.ts';

const EVERY = 0.1;

interface Grip {
  scan: Scan; seen: Watch[]; wheel: Wheel; halt: Halt | null;
  now: Verdict | null; last: Verdict | null;
  wait: number;
  on: number; off: number;
  x: number; z: number;
  told: boolean; over: boolean;
  rest: number;
  fight: number; gear: number; rock: number;
  wasPlayer: boolean;
}

const grip = (b: Bout): Grip => (b.mem.grip ??= {
  scan: new Scan(), seen: [], wheel: new Wheel(b.target), halt: null, now: null, last: null, wait: 0, on: 0, off: 0, x: 0, z: 0,
  told: false, over: false, rest: 0, fight: 0, gear: 0, rock: 0, wasPlayer: b.target.driver === 'player',
} satisfies Grip);

export function judgeHold(b: Bout): { kind: 'pin' | 'box'; by: Vehicle } | null {
  const g = grip(b);
  g.scan.look(b);
  return judge(b, g.scan, g.seen, { held: b.holdKind, player: b.target.driver === 'player', rolling: !!g.last?.rolling });
}

export const holdSpan = (b: Bout) => Math.max(0.1, b.opts.holdTime ?? (b.target.driver === 'player' ? 3 : 1.5));

function nearby(b: Bout) {
  const t = b.me;
  for (const a of b.foes) {
    const r = 9 + t.hl + a.hl;
    if (Math.abs(a.x - t.x) < r && Math.abs(a.z - t.z) < r) return true;
  }
  return false;
}

function wallsMatter(b: Bout, g: Grip, player: boolean) {
  const t = b.me;
  for (const a of b.foes) {
    const dx = a.x - t.x, dz = a.z - t.z, reach = t.hl + a.hl;
    if (Math.abs(dx) > reach + 6 || Math.abs(dz) > reach + 6) continue;
    const d = Math.hypot(dx, dz) - reach;
    if (t.speed < 3.5 ? d < 3.5 : !player && d < 4.5 && dx * t.fx + dz * t.fz > 0) return true;
  }
  return false;
}

function escape(b: Bout, g: Grip, player: boolean) {
  const kind = b.holdKind;
  if (!kind) return;
  const by = g.last?.by ?? null, progress = b.hold;
  b.hold = 0; b.holdKind = null; g.told = false; g.last = null; g.now = null; g.on = 0; g.off = 0; g.fight = 0;
  g.rest = b.t + (player ? 2.5 : 0.8);
  if (b.state === 'held') b.state = 'free';
  b.ctx.events.emit('takedown:escaped', { ...b.base(by), kind, progress });
}

function resist(b: Bout, g: Grip, dt: number) {
  const v = b.target, gas = pedal(v) || 0, gear = Math.abs(gas) > 0.4 ? Math.sign(gas) : 0;
  if (gear && gear !== g.gear) { if (g.gear) g.rock = 1; g.gear = gear; }
  g.rock = Math.max(0, g.rock - dt * 0.7);
  const k = (v as Vehicle & { ctl?: { boost?: boolean; steer?: number } }).ctl;
  const boost = !!k?.boost || !!v.handling?.boosting, turn = Math.abs(k?.steer ?? v.steer ?? 0) > 0.3;
  const effort = !gear ? 0 : 0.12 + (turn ? 0.1 : 0) + (boost ? 0.25 : 0) + g.rock * 0.4;
  g.fight = clamp(g.fight + (effort ? effort : -0.4) * dt);
  if (!gear || g.fight < 0.2) return;
  const t = b.me, dx = t.fx * gear, dz = t.fz * gear, push = (3 + 9 * g.fight) * dt;
  for (const n of g.scan.foes) {
    if (n.gap > 0.6 || -(n.nx * dx + n.nz * dz) < -0.2) continue;
    const rb = live(n.v);
    if (!rb) continue;
    const u = rb.linvel();
    if (Math.hypot(u.x, u.z) < 3.5) rb.setLinvel({ x: u.x - n.nx * push, y: u.y, z: u.z - n.nz * push }, true);
  }
}

function step(b: Bout, g: Grip, dt: number) {
  const v = b.target, player = v.driver === 'player', W = g.wheel;
  if (g.wasPlayer && !player) { escape(b, g, true); g.now = null; return; }
  if (player) g.wasPlayer = true;
  if (b.state === 'spinning') {
    W.keep(b);
    escape(b, g, player);
    g.now = null; g.on = 0;
    return;
  }
  if (!g.now && !b.holdKind && !W.mine) {
    if (v.speed > g.wheel.top) W.top = v.speed;
    if (!nearby(b)) { g.on = 0; g.wait = 0; return; }
  }
  if (b.me.speed > 18 && !b.holdKind && !W.mine) { g.now = null; g.on = 0; return; }

  if ((g.wait -= dt) <= 0) {
    g.wait = EVERY;
    g.scan.look(b, !!b.holdKind || W.mine || wallsMatter(b, g, player));
    g.now = b.t < g.rest && !b.holdKind ? null : judge(b, g.scan, g.seen, { held: b.holdKind, player, rolling: !!g.last?.rolling });
  }
  const h = g.now;
  if (h) { g.on += dt; g.off = 0; } else { g.off += dt; if (g.off > 0.15) g.on = 0; }

  if (!b.holdKind) {
    if (h && g.on >= (player ? 0.3 : h.rolling ? 0.35 : 0.2)) {
      b.holdKind = h.kind; b.hold = player ? 0 : clamp((g.on * h.rate) / holdSpan(b), 0, 0.5); g.told = false; g.last = h; g.x = b.me.x; g.z = b.me.z; g.fight = 0; g.gear = 0; g.rock = 0;
      b.state = 'held'; b.left = 0;
      b.ctx.events.emit('takedown:holding', { ...b.base(h.by), kind: h.kind, progress: 0 });
      if (g.over || b.state !== 'held') return;
      W.from = h.by;
      if (!player && W.take(b)) W.calm();
    } else if (W.keep(b)) {
      if (!W.bolting && !W.bolt(b, g.scan)) W.give(b);
      else if (W.flee(b, g.scan, dt)) W.give(b);
      return;
    } else return;
  }

  const span = holdSpan(b);
  if (player) {
    resist(b, g, dt);
    if (g.fight >= 1) { escape(b, g, true); g.rest = b.t + 3; return; }
  }
  if (h) {
    g.last = h;
    if (b.state !== 'held') { b.state = 'held'; b.left = 0; }
    if (h.rolling) { g.x = b.me.x; g.z = b.me.z; }
    if (b.hold < 0.3) b.holdKind = h.kind;
    let rate = h.rate;
    if (player) rate *= 1 - 0.5 * g.fight;
    const cap = player && h.rolling ? Math.max(b.hold, 0.6) : 1;
    b.hold = Math.min(cap, b.hold + (dt * rate) / span);
    if (b.hold >= 1 && !g.told) {
      g.told = true;
      const kind = b.holdKind!;
      b.ctx.events.emit(kind === 'pin' ? 'takedown:pinned' : 'takedown:boxed', b.base(h.by));
      if (g.over) return;
      if (b.opts.holdEnds !== false) { b.finish(kind, h.by); return; }
    }
  } else if (g.off > (player ? 0.15 : 0.4)) {
    const gone = Math.hypot(b.me.x - g.x, b.me.z - g.z);
    const clear = g.off > 1.2 || gone > (player ? 3 : 4) || (b.me.speed > (g.last?.rolling ? 20 : 7) && g.off > 0.5);
    b.hold = clamp(b.hold - dt / (player ? 1.2 : 2));
    if (clear || b.hold <= 0) {
      escape(b, g, player);
      if (g.over) return;
      if (W.keep(b) && !W.bolt(b, g.scan)) W.give(b);
      return;
    }
  }
  if (W.keep(b)) {
    if (!h && g.off > 0.2 && (W.bolting || g.scan.most(1) > 3.5 || g.scan.most(-1) > 3.5)) {
      if (!W.bolting) W.bolt(b, g.scan);
      if (W.flee(b, g.scan, dt)) { escape(b, g, false); if (!g.over) W.give(b); }
    } else {
      if (W.bolting && h && g.on > 0.3) W.calm();
      if (W.bolting) { if (W.flee(b, g.scan, dt)) { escape(b, g, false); if (!g.over) W.give(b); } }
      else W.struggle(b, g.scan, dt, !!g.last?.rolling);
    }
  }
}

export const hold: Part = {
  begin(b) { grip(b); },
  contact(b, c) {
    if (c.speed > 1.5) watch(grip(b).seen, c.by).struck = b.t;
    return false;
  },
  tick(b, dt) {
    const g = grip(b);
    if (b.state === 'down') { g.halt?.step(b, dt); return; }
    if (light(b.target)) return;
    step(b, g, dt);
  },
  finish(b) {
    const g = grip(b);
    g.wheel.mine = false;
    if (b.target.driver !== 'player') (g.halt = new Halt()).step(b, 0);
  },
  end(b) {
    const g = grip(b);
    g.over = true;
    if (g.wheel.mine && b.state !== 'down' && b.ctx.services.vehicles.all.includes(b.target)) g.wheel.give(b);
  },
};
