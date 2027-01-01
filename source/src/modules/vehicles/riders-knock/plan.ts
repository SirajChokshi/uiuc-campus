import { wrapAngle, yawForward, yawFromDir } from '../../../core/geo.ts';
import type { TumbleWay } from '../../characters/api.ts';
import type { MeleeMove } from '../../player/melee/api.ts';
import { clamp, smooth } from '../twowheel/model.ts';

export interface Knock {
  x: number; z: number;
  bx: number; bz: number;
  yaw: number;
  vx: number; vz: number;
  dx: number; dz: number;
  move: MeleeMove;
  heavy: boolean;
  zone: 'head' | 'body';
  standing: boolean;
  lean: number;
  odd: number;
}

export interface Room {
  free(x: number, z: number, dx: number, dz: number, far: number): number;
  footing(x: number, z: number): boolean;
  avoid: readonly { x: number; z: number; r: number }[];
}

export interface KnockPlan {
  way: TumbleWay;
  hard: boolean;
  yaw: number;
  dx: number; dz: number;
  travel: number;
  land: number; slide: number;
  keep: number;
  hop: number;
  hold: number;
  lie: number; rise: number;
  frameSide: number;
  frameDx: number; frameDz: number;
  frameTravel: number;
  frameSlide: number;
  frameSpin: number;
  frameWait: number; frameTip: number;
}

export const STILL = 1.2;
const BODY_REACH = 0.85, FRAME_REACH = 1.15;

interface Blow { push: number; hop: number; twist: number }
function blowOf(move: MeleeMove): Blow {
  switch (move) {
    case 'jab': return { push: 0.85, hop: 0.02, twist: 0 };
    case 'cross': return { push: 1, hop: 0.05, twist: 0.05 };
    case 'hook': return { push: 1.05, hop: 0.06, twist: 0.25 };
    case 'body': return { push: 0.9, hop: 0, twist: 0.05 };
    case 'uppercut': return { push: 0.95, hop: 0.22, twist: 0.05 };
    case 'overhand': return { push: 1.05, hop: 0.03, twist: 0.12 };
    case 'haymaker': return { push: 1.2, hop: 0.12, twist: 0.3 };
    default: { const never: never = move; void never; return { push: 1, hop: 0.05, twist: 0 }; }
  }
}

export function facing(way: TumbleWay, dx: number, dz: number) {
  const yaw = yawFromDir(dx, dz);
  switch (way) {
    case 'forward': return yaw;
    case 'back': return wrapAngle(yaw + Math.PI);
    case 'left': return wrapAngle(yaw - Math.PI / 2);
    case 'right': return wrapAngle(yaw + Math.PI / 2);
    default: { const never: never = way; void never; return yaw; }
  }
}

export function wayOf(yaw: number, dx: number, dz: number): TumbleWay {
  const rel = wrapAngle(yawFromDir(dx, dz) - yaw), a = Math.abs(rel);
  if (a < Math.PI / 4) return 'forward';
  if (a > Math.PI * 0.75) return 'back';
  return rel > 0 ? 'left' : 'right';
}

export function carried(t: number, span: number, keep = 0.5) {
  const u = clamp(t / span, 0, 1);
  return keep * (1 - (1 - u) ** 2) + (1 - keep) * smooth(0, 1, u);
}

function gap(px: number, pz: number, ax: number, az: number, bx: number, bz: number) {
  const ex = bx - ax, ez = bz - az, l = ex * ex + ez * ez;
  const u = l > 1e-6 ? clamp(((px - ax) * ex + (pz - az) * ez) / l, 0, 1) : 0;
  return Math.hypot(px - ax - ex * u, pz - az - ez * u);
}

function crowding(room: Room, ax: number, az: number, bx: number, bz: number) {
  let sum = 0;
  for (const p of room.avoid) {
    const start = Math.hypot(p.x - ax, p.z - az), d = gap(p.x, p.z, ax, az, bx, bz);
    const end = Math.hypot(p.x - bx, p.z - bz);
    if (d < p.r && d < start - 0.02) sum += 4 + 6 * (p.r - d);
    if (end < p.r) sum += 2 + 5 * (p.r - end);
  }
  return sum;
}

const TURNS = [0, 0.25, -0.25, 0.5, -0.5, 0.8, -0.8, 1.15, -1.15, 1.5, -1.5, 2, -2, 2.5, -2.5, Math.PI];

export function planKnock(k: Knock, room: Room): KnockPlan {
  const [fx, fz] = yawForward(k.yaw), rx = -fz, rz = fx;
  const speed = Math.hypot(k.vx, k.vz), still = speed < STILL, blow = blowOf(k.move);
  const mx = still ? fx : k.vx / speed, mz = still ? fz : k.vz / speed;
  const across = k.dx * rx + k.dz * rz, along = k.dx * fx + k.dz * fz;
  const side = Math.abs(across) > 0.05 ? Math.sign(across) : k.lean || k.odd;
  const push = blow.push * (k.heavy ? 1.25 : 1) * (k.zone === 'head' ? 1.05 : 1);
  const hard = speed > 5.2 || (k.heavy && speed > 3.8);

  let ix: number, iz: number, travel: number;
  if (still) {
    const fore = k.standing ? along : along * 0.35;
    const lat = k.standing ? (Math.abs(along) > 0.75 ? side * Math.max(0.45, Math.abs(across)) : side * Math.max(0.8, Math.abs(across))) : side;
    const l = Math.hypot(fore, lat);
    ix = (rx * lat + fx * fore) / l; iz = (rz * lat + fz * fore) / l;
    travel = (k.standing ? 0.85 : 1.25) * push + speed * 0.25;
  } else {
    const lat = side * Math.max(0.35, Math.abs(across)) * 1.1 * push;
    const carry = Math.max(0.4, speed * 0.62 + along * 0.5 * push);
    const l = Math.hypot(carry, lat);
    ix = (mx * carry + rx * lat) / l; iz = (mz * carry + rz * lat) / l;
    travel = clamp(l, 1, 5.5);
  }

  let best = { x: ix, z: iz, t: 0.4, cost: Infinity };
  for (const a of TURNS) {
    const c = Math.cos(a), s = Math.sin(a), x = ix * c - iz * s, z = iz * c + ix * s;
    const free = room.free(k.x, k.z, x, z, travel + BODY_REACH);
    let t = Math.min(travel, Math.max(0, free - BODY_REACH));
    while (t > 0.2 && !room.footing(k.x + x * (t + 0.5), k.z + z * (t + 0.5))) t -= 0.25;
    t = Math.max(0, t);
    let cost = Math.abs(a) * 1.6 + (travel - t) * 1.5;
    if (free < BODY_REACH) cost += 8 + 8 * (BODY_REACH - free);
    if (t < 0.45) cost += 1.5;
    const off = Math.abs((k.x + x * t - k.bx) * rx + (k.z + z * t - k.bz) * rz);
    if (off < 0.35) cost += (0.35 - off) * 2;
    cost += crowding(room, k.x, k.z, k.x + x * (t + 0.6), k.z + z * (t + 0.6));
    if (cost < best.cost) best = { x, z, t, cost };
  }

  const riderSide = Math.sign((k.x + best.x * best.t - k.bx) * rx + (k.z + best.z * best.t - k.bz) * rz) || side;
  const riderAlong = (k.x + best.x * best.t - k.bx) * fx + (k.z + best.z * best.t - k.bz) * fz;

  let frame = { side: riderSide, x: fx, z: fz, t: 0, cost: Infinity };
  const run = still ? (k.standing ? 0.5 : 0.15) + speed * 0.4 : clamp(speed * 0.85 + 0.3, 1.2, 7);
  for (const fs of [riderSide, -riderSide]) for (const dir of [1, -1]) {
    if (!still && dir < 0) continue;
    const tries = still ? [run, run + 0.3, run + 0.5, 0] : [run, run * 0.75, run * 0.5, run * 0.3, run * 1.2];
    const lat = still ? 0 : -riderSide * 0.08;
    let x = mx * dir + rx * lat, z = mz * dir + rz * lat;
    const l = Math.hypot(x, z); x /= l; z /= l;
    const free = room.free(k.bx, k.bz, x, z, tries.reduce((m, q) => Math.max(m, q), 0) + 0.9);
    for (const want of tries) {
      const t = Math.min(want, Math.max(0, free - 0.9));
      const ex = k.bx + x * t, ez = k.bz + z * t, ox = rx * fs, oz = rz * fs;
      let cost = (fs === riderSide ? 0 : 1.2) + Math.abs(want - run) * 0.6 + (want - t) * 1.2 + (dir < 0 ? 0.5 : 0);
      for (const e of [-0.6, 0, 0.6]) {
        const open = room.free(ex + fx * e, ez + fz * e, ox, oz, FRAME_REACH);
        if (open < FRAME_REACH) cost += 3 + 5 * (FRAME_REACH - open);
        if (!room.footing(ex + fx * e + ox * 0.8, ez + fz * e + oz * 0.8)) cost += 3;
      }
      cost += crowding(room, ex, ez, ex + ox, ez + oz) + crowding(room, k.bx, k.bz, ex, ez);
      const cx = ex + ox * 0.55, cz = ez + oz * 0.55;
      const hx = k.x + best.x * best.t, hz = k.z + best.z * best.t;
      const near = Math.min(gap(hx, hz, cx - fx * 0.7, cz - fz * 0.7, cx + fx * 0.7, cz + fz * 0.7),
        gap(hx + best.x * 0.6, hz + best.z * 0.6, cx - fx * 0.7, cz - fz * 0.7, cx + fx * 0.7, cz + fz * 0.7));
      if (near < 0.85) cost += (0.85 - near) * 1.8;
      if (cost < frame.cost) frame = { side: fs, x, z, t, cost };
    }
  }

  if (still && frame.side === riderSide && (!k.standing || Math.abs(best.x * rx + best.z * rz) > 0.7)) {
    const hx = k.x + best.x * best.t, hz = k.z + best.z * best.t;
    const off = ((hx - k.bx) * rx + (hz - k.bz) * rz) * riderSide;
    const near = Math.abs(riderAlong - (frame.x * fx + frame.z * fz) * frame.t);
    if (off < 1.35 && near < 1.2) {
      const more = 1.35 - off, nx = hx + rx * riderSide * more - k.x, nz = hz + rz * riderSide * more - k.z, l = Math.hypot(nx, nz);
      const x = nx / l, z = nz / l;
      if (room.free(k.x, k.z, x, z, l + BODY_REACH) >= l + BODY_REACH - 0.01 && room.footing(k.x + x * (l + 0.5), k.z + z * (l + 0.5))
        && crowding(room, k.x, k.z, k.x + x * (l + 0.6), k.z + z * (l + 0.6)) <= crowding(room, k.x, k.z, hx + best.x * 0.6, hz + best.z * 0.6)) {
        best = { x, z, t: l, cost: best.cost };
      }
    }
  }

  const way: TumbleWay = still && !k.standing ? (riderSide > 0 ? 'right' : 'left') : wayOf(k.yaw, best.x, best.z);
  const land = hard ? 0.5 : still ? 0.5 : 0.45;
  const slide = hard ? clamp(0.9 + best.t * 0.1, 1, 1.4) : clamp(0.55 + best.t * 0.1, 0.6, 0.95);
  const keep = still ? 0.2 : clamp(((speed + 0.5) * slide) / (2 * Math.max(0.5, best.t)), 0.2, 1);
  const turn = wrapAngle(facing(way, best.x, best.z) - k.yaw) + blow.twist * riderSide * -0.6;
  return {
    way, hard, yaw: wrapAngle(k.yaw + clamp(turn, -1.1, 1.1)),
    dx: best.x, dz: best.z, travel: best.t, land, slide, keep,
    hop: blow.hop + (k.heavy ? 0.05 : 0) + (k.standing ? 0 : 0.06),
    hold: k.standing ? 0.08 : still ? 0.1 : 0.06,
    lie: (k.heavy ? 0.7 : 0.45) + (hard ? 0.3 : 0), rise: k.heavy ? 1.15 : 1,
    frameSide: frame.side, frameDx: frame.x, frameDz: frame.z, frameTravel: frame.t,
    frameSlide: still ? 0.55 : clamp((2 * frame.t) / speed, 0.6, 1.8),
    frameSpin: still ? -frame.side * 0.08 : -frame.side * clamp(0.15 + speed * 0.07, 0.2, 0.7),
    frameWait: k.standing ? 0.12 : 0.02,
    frameTip: k.standing ? 0.42 : still ? 0.48 : 0.4,
  };
}
