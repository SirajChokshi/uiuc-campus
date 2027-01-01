export const G = 9.81;
export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export interface Ball { x: number; y: number; z: number; vx: number; vy: number; vz: number; r: number; bounce: number; roll: number; rest: boolean }
export const ball = (x: number, y: number, z: number, r = 0.12, bounce = 0.72, roll = 0.8): Ball => ({ x, y, z, vx: 0, vy: 0, vz: 0, r, bounce, roll, rest: false });
export type Hit = (what: 'floor' | 'rim' | 'board' | 'post' | 'net', speed: number) => void;

export function lob(b: Ball, x: number, y: number, z: number, T: number) {
  b.vx = (x - b.x) / T;
  b.vz = (z - b.z) / T;
  b.vy = (y - b.y) / T + 0.5 * G * T;
  b.rest = false;
}

function reflect(b: Ball, nx: number, ny: number, nz: number, depth: number, e: number, keep = 0.95) {
  b.x += nx * depth; b.y += ny * depth; b.z += nz * depth;
  const vn = b.vx * nx + b.vy * ny + b.vz * nz;
  if (vn >= 0) return 0;
  const tx = b.vx - vn * nx, ty = b.vy - vn * ny, tz = b.vz - vn * nz, out = -vn * e;
  b.vx = tx * keep + nx * out; b.vy = ty * keep + ny * out; b.vz = tz * keep + nz * out;
  return -vn;
}
function touch(b: Ball, px: number, py: number, pz: number, thick: number, e: number) {
  const dx = b.x - px, dy = b.y - py, dz = b.z - pz, d = Math.hypot(dx, dy, dz), min = b.r + thick;
  return d < min && d > 1e-6 ? reflect(b, dx / d, dy / d, dz / d, min - d, e) : 0;
}

export const HOOPS = { rimY: 3.05, rimR: 0.275, tube: 0.022, boardZ: -0.36, boardW: 0.93, boardLo: 2.87, boardHi: 3.98, racks: 5, perRack: 4, time: 60, pass: 8, bronze: 8, silver: 14, gold: 19 };

export interface Shot extends Ball { live: boolean; made: boolean; touched: boolean; value: number; age: number }

export function stepShot(b: Shot, dt: number, floor: number, hit: Hit) {
  const H = HOOPS, n = Math.max(1, Math.ceil(dt * 360)), h = dt / n;
  b.age += dt;
  for (let i = 0; i < n; i++) {
    const y0 = b.y;
    b.x += b.vx * h; b.y += b.vy * h - 0.5 * G * h * h; b.z += b.vz * h; b.vy -= G * h;
    const rho = Math.hypot(b.x, b.z);
    if (Math.abs(b.y - H.rimY) < 0.5 && rho < 0.7) {
      const k = rho > 1e-5 ? H.rimR / rho : 0, s = touch(b, rho > 1e-5 ? b.x * k : H.rimR, H.rimY, b.z * k, H.tube, 0.5);
      if (s > 0.3) { b.touched = true; hit('rim', s); }
      const sb = touch(b, 0, H.rimY, clamp(b.z, H.boardZ, -H.rimR), 0.03, 0.45);
      if (sb > 0.3) { b.touched = true; hit('rim', sb); }
      if (b.live && !b.made && y0 >= H.rimY - 0.06 && b.y < H.rimY - 0.06 && rho < H.rimR) { b.made = true; b.live = false; hit('net', -b.vy); }
    }
    if (b.made && b.y < H.rimY && b.y > H.rimY - 0.45 && rho < 0.4) {
      const drag = Math.exp(-3.2 * h);
      b.vx = b.vx * Math.exp(-14 * h) - b.x * 30 * h; b.vz = b.vz * Math.exp(-14 * h) - b.z * 30 * h; b.vy *= drag;
    }
    if (Math.abs(b.x) < H.boardW + b.r && b.y > H.boardLo - b.r && b.y < H.boardHi + b.r && Math.abs(b.z - H.boardZ) < 0.4) {
      const s = touch(b, clamp(b.x, -H.boardW, H.boardW), clamp(b.y, H.boardLo, H.boardHi), clamp(b.z, H.boardZ - 0.08, H.boardZ), 0, 0.6);
      if (s > 0.3) { b.touched = true; hit('board', s); }
    }
    ground(b, h, floor, hit);
    if (b.live && (b.y < H.rimY - 0.8 && b.vy < 0)) b.live = false;
  }
}

function ground(b: Ball, h: number, floor: number, hit: Hit) {
  if (b.y - b.r > floor) return;
  b.y = floor + b.r;
  if (b.vy >= 0) return;
  const s = -b.vy;
  b.vy = s > 0.9 ? s * b.bounce : 0;
  if (s > 0.9) { b.vx *= 0.82; b.vz *= 0.82; hit('floor', s); } else { const k = Math.exp(-b.roll * h); b.vx *= k; b.vz *= k; b.rest = Math.hypot(b.vx, b.vz) < 0.05; }
}

export const METER = { fill: 0.9, sweet: 0.72, zone: 0.075 };

export function gradeShot(held: number, dist: number, ease = 1) {
  const err = (held / METER.fill - METER.sweet), zone = METER.zone * ease * clamp(1.15 - (dist - 4) * 0.05, 0.9, 1.15);
  const label = Math.abs(err) <= zone * 0.55 ? 'Perfect' : Math.abs(err) <= zone ? 'Good' : err < 0 ? 'Too early' : 'Too late';
  return { good: Math.abs(err) <= zone, zone, off: err, label };
}

export function shoot(b: Shot, held: number, jitter: number, ease = 1) {
  const dist = Math.hypot(b.x, b.z) || 1, g = gradeShot(held, dist, ease), ux = -b.x / dist, uz = -b.z / dist;
  const over = Math.max(0, Math.abs(g.off) - g.zone), sign = Math.sign(g.off);
  const along = g.good ? -0.03 + (g.off / g.zone) * 0.05 : -0.03 + sign * (0.15 + over * 2.6);
  const across = g.good ? 0 : jitter * Math.min(0.4, 0.06 + over * 2.5);
  const T = 0.8 + dist * 0.075;
  lob(b, ux * along - uz * across, HOOPS.rimY + 0.04, uz * along + ux * across, T);
  b.live = true;
  return g;
}

export const GOAL = { half: 2.82, bar: 3.05, top: 9.6, thick: 0.1, launch: 0.62, pass: 4, bronze: 4, silver: 7, gold: 10, clock: 15 };
export const KICK_POINTS = [1, 2, 2, 3, 4];
export const kickFill = (i: number) => 1.25 - i * 0.07;
export const kickPower = (held: number, fill: number) => { const t = (held / fill) % 2; return t > 1 ? 2 - t : t; };
export function needSpeed(dist: number, rise = 0) {
  const c = Math.cos(GOAL.launch), drop = dist * Math.tan(GOAL.launch) - (GOAL.bar + 0.25 + rise);
  return drop > 0.5 ? Math.sqrt((0.5 * G * dist * dist) / (c * c * drop)) : 40;
}
export const MAX_KICK = 28, MIN_KICK = 8;
export const KICK_BAND = 0.18;
const GRACE = 0.035;
export const steadyPower = (power: number, need: number) => (power > need - GRACE && power < need + 0.02 ? Math.max(power, need + 0.02) : power > need + KICK_BAND && power < need + KICK_BAND + GRACE ? need + KICK_BAND - 0.005 : power);
export const overkick = (power: number, need: number) => power > need + KICK_BAND ? 0.09 + (power - need - KICK_BAND) * 0.3 : 0;

export class Buffer {
  private left = 0;
  private span: number;
  constructor(span = 0.3) { this.span = span; }
  feed(pressed: boolean, dt: number) { this.left = pressed ? this.span : Math.max(0, this.left - dt); }
  get ready() { return this.left > 0; }
  take() { const r = this.left > 0; this.left = 0; return r; }
  clear() { this.left = 0; }
}
export const kickSpeed = (power: number) => MIN_KICK + (MAX_KICK - MIN_KICK) * power;
export const needPower = (dist: number, rise = 0) => clamp((needSpeed(dist, rise) - MIN_KICK) / (MAX_KICK - MIN_KICK), 0, 1);

export function kick(b: Ball, aim: number, power: number) {
  const a = Math.atan2(-b.x, -b.z) - aim, v = kickSpeed(power), c = Math.cos(GOAL.launch) * v;
  b.vx = Math.sin(a) * c; b.vz = Math.cos(a) * c; b.vy = Math.sin(GOAL.launch) * v; b.rest = false;
}
export function crossing(b: Ball, ax: number) {
  if (b.vz >= -0.1) return null;
  const T = b.z / -b.vz;
  return { T, x: b.x + b.vx * T + 0.5 * ax * T * T, y: b.y + b.vy * T - 0.5 * G * T * T };
}
export type Verdict = 'good' | 'left' | 'right' | 'short';
export const judge = (x: number, y: number): Verdict => (y < GOAL.bar ? 'short' : x < -GOAL.half ? 'left' : x > GOAL.half ? 'right' : 'good');

export function stepKick(b: Ball, dt: number, ax: number, floor: (x: number, z: number) => number, live: boolean, hit: Hit): Verdict | null {
  const n = Math.max(1, Math.ceil(dt * 240)), h = dt / n;
  let v: Verdict | null = null;
  for (let i = 0; i < n; i++) {
    const x0 = b.x, y0 = b.y, z0 = b.z, g = floor(b.x, b.z);
    if (b.y - b.r > g + 0.05) { b.x += 0.5 * ax * h * h; b.vx += ax * h; }
    b.x += b.vx * h; b.y += b.vy * h - 0.5 * G * h * h; b.z += b.vz * h; b.vy -= G * h;
    if (Math.abs(b.z) < 1) {
      let s = touch(b, clamp(b.x, -GOAL.half, GOAL.half), GOAL.bar, 0, GOAL.thick, 0.45);
      for (const sx of [-1, 1]) s = Math.max(s, touch(b, sx * GOAL.half, clamp(b.y, GOAL.bar, GOAL.top), 0, GOAL.thick, 0.45));
      if (s > 0.3) hit('post', s);
    }
    if (live && !v && z0 > 0 && b.z <= 0) { const t = z0 / (z0 - b.z); v = judge(x0 + (b.x - x0) * t, y0 + (b.y - y0) * t); }
    ground(b, h, floor(b.x, b.z), hit);
    if (live && !v && z0 > 0 && b.y - b.r <= floor(b.x, b.z) + 0.001) v = 'short';
  }
  return v;
}

export const DISC = { throws: 10, pass: 6, bronze: 6, silver: 11, gold: 15, reach: 1.5, leap: 2.3, ceiling: 2.15, sky: 3.3 };
export interface Flight { ax: number; az: number; bx: number; bz: number; T: number; lift: number; bend: number; end: number; high: boolean }
export const discRun = (i: number) => 7 + i * 1.3;
export const discTime = (run: number, i: number) => Math.max(2.1, 1.0 - i * 0.04 + run / (4.4 + i * 0.3));
export const isHigh = (i: number) => i % 3 === 2;

export function glide(f: Flight, t: number) {
  const u = t / f.T, dx = f.bx - f.ax, dz = f.bz - f.az, l = Math.hypot(dx, dz) || 1, px = -dz / l, pz = dx / l;
  if (u <= 1) {
    const w = u * (1.25 - 0.25 * u), bow = Math.sin(Math.PI * w) * f.bend;
    const y = 1.1 + (f.end - 1.1) * w + Math.sin(Math.PI * w) * f.lift;
    return { x: f.ax + dx * w + px * bow, y, z: f.az + dz * w + pz * bow, bank: -f.bend * 0.06 * Math.cos(Math.PI * w) };
  }
  const s = t - f.T, sp = (0.75 * l) / f.T * 0.6, go = sp * (1 - Math.exp(-s * 1.5)) / 1.5;
  return { x: f.bx + (dx / l) * go, y: Math.max(0.04, f.end - s * s * 3.2 - s * 0.6), z: f.bz + (dz / l) * go, bank: f.bend * 0.04 };
}
export function canCatch(gap: number, height: number, airborne: boolean) {
  return airborne ? gap < DISC.leap && height < DISC.sky : gap < DISC.reach && height < DISC.ceiling;
}
export const catchPoints = (airborne: boolean, streak: number) => 1 + (airborne ? 1 : 0) + (streak > 0 && streak % 3 === 0 ? 1 : 0);

 
export const VOLLEY = { win: 5, pass: 5, bronze: 5, silver: 7, gold: 8, netTop: 2.4, netLow: 1.4, reach: 1.9, dig: 2.7, speed: 5.2, dash: 6.8, contact: 1.7, g: 8, early: 0.45, late: 0.18, sharp: 0.12 };
export const volleyScore = (mine: number, theirs: number) => (mine >= VOLLEY.win ? mine + (VOLLEY.win - 1 - theirs) : Math.min(mine, VOLLEY.pass - 1));

export interface Arc { ax: number; ay: number; az: number; bx: number; by: number; bz: number; T: number; g: number }
export const netClear = (f: Arc) => (f.az * f.bz >= 0 ? Infinity : along(f, f.T * (f.az / (f.az - f.bz))).y);
export function arc(a: readonly number[], b: readonly number[], T: number, clear = 0.45): Arc {
  const f: Arc = { ax: a[0], ay: a[1], az: a[2], bx: b[0], by: b[1], bz: b[2], T, g: VOLLEY.g };
  const u = f.az / (f.az - f.bz), y = netClear(f);
  if (y < VOLLEY.netTop + clear) f.g += (2 * (VOLLEY.netTop + clear - y)) / Math.max(0.02, T * T * u * (1 - u));
  return f;
}
export function along(f: Arc, t: number, out = { x: 0, y: 0, z: 0 }) {
  const u = t / f.T;
  out.x = f.ax + (f.bx - f.ax) * u; out.z = f.az + (f.bz - f.az) * u;
  out.y = f.ay + (f.by - f.ay) * u + 0.5 * f.g * t * (f.T - t);
  return out;
}
export function timeTo(f: Arc, y: number) {
  const vy = (f.by - f.ay) / f.T + 0.5 * f.g * f.T;
  return (vy + Math.sqrt(Math.max(0, vy * vy + 2 * f.g * (f.ay - y)))) / f.g;
}

export type Touch = 'perfect' | 'good' | 'save';
export type Play = 'drive' | 'tip';
export function gradeTouch(early: number, gap: number, ease = 1): Touch {
  if (gap > VOLLEY.reach) return 'save';
  if (Math.abs(early) <= VOLLEY.sharp * ease) return 'perfect';
  return early > VOLLEY.early * 0.72 * ease ? 'save' : 'good';
}

export function rivalForm(rally: number, lead: number) {
  const press = clamp(0.45 + lead * 0.2, 0, 1), tire = Math.min(rally, 10);
  return { speed: 3.7 + press * 1.4 - tire * 0.27, react: 0.25 - press * 0.1 + tire * 0.02, reach: 1.3, spread: 2.6 + press * 1.6 + tire * 0.15 };
}
export const rivalPace = (rally: number, run: number, lead: number) => Math.max(1.25, 1.8 - Math.min(rally, 8) * 0.055 - clamp(lead, -2, 2) * 0.06, 0.5 + Math.max(0, run - 1) / (VOLLEY.speed * 0.8));
export const smashPace = (run: number, lead: number) => Math.max(0.95, 1.12 - clamp(lead, -2, 2) * 0.05, 0.3 + Math.max(0, run - 1.5) / VOLLEY.speed);
export const playerPace = (q: Touch, k: Play) => ({ perfect: 1.0, good: 1.25, save: 1.75 })[q] + (k === 'tip' ? 0.12 : 0);

export function aimReturn(hw: number, hl: number, rx: number, rz: number, lean: number, q: Touch, k: Play, jitter: number): [number, number] {
  const mx = hw - 0.75, near = -1.9, deep = Math.min(near - 1.5, -hl + 0.75);
  let z = k === 'tip' ? near - 0.2 - Math.abs(jitter) * 0.5 : deep + 0.2 + Math.abs(jitter) * 0.5;
  const open = rx > 0.4 ? -1 : rx < -0.4 ? 1 : jitter < 0 ? -1 : 1;
  const wide = q === 'perfect' ? 0.85 : 0.45;
  let x = Math.abs(lean) > 0.4 ? clamp(lean * 1.3, -1, 1) * mx * wide : open * mx * wide;
  if (q === 'save') { x += (rx - x) * 0.7; z += (rz - z) * 0.65; }
  return [clamp(x, -mx, mx), clamp(z, deep, near)];
}
export function formOn(hw: number, hl: number, rally: number, lead: number) {
  const f = rivalForm(rally, lead), k = (hw * 0.5 + (hl - 2.2)) / 6;
  f.speed *= k; f.reach *= k;
  return f;
}
export function rivalGets(q: Touch, strain: number, rally: number, roll: number) {
  if (rally < 2) return true;
  const worn = Math.max(0, rally - 7) * 0.12;
  const odds = q === 'save' ? 0.99 - worn * 0.6 : clamp(0.5 + (1 - strain) * 1.5 - (q === 'perfect' ? 0.15 : 0) - worn, 0.15, 0.97);
  return roll < odds;
}
export const stretch = (gap: number, T: number, form: { speed: number; react: number; reach: number }) => Math.max(0, gap - form.reach) / Math.max(0.1, (T - form.react) * form.speed);

export type Ladder = { bronze: number; silver: number; gold: number };
export function medal(score: number, l: Ladder) {
  return score >= l.gold ? { name: 'Gold', rank: 3 } : score >= l.silver ? { name: 'Silver', rank: 2 } : score >= l.bronze ? { name: 'Bronze', rank: 1 } : { name: '', rank: 0 };
}
export function nextGoal(score: number, l: Ladder, best: number) {
  if (score < l.bronze) return `${l.bronze} to pass`;
  if (score < l.silver) return `${l.silver} for silver`;
  if (score < l.gold) return `${l.gold} for gold`;
  return best > score ? `Beat ${best}` : 'Gold!';
}

 
export const homeTime = (d: number) => (d <= 1 ? 0.3 : clamp(0.3 + d * 0.14, 0.45, 1.2));
export function homeShare(u: number) { const t = clamp(u, 0, 1); return 1 - t * t * (3 - 2 * t); }
export function homePace(u: number) { const t = clamp(u, 0, 1); return 6 * t * (1 - t); }

export function fence(x: number, v: number, lo: number, hi: number, accel: number) {
  if (!v) return 0;
  const room = Math.max(0, v > 0 ? hi - x : x - lo), top = Math.min(Math.sqrt(accel * 1.6 * room), room * 12);
  return clamp(v, -top, top);
}
