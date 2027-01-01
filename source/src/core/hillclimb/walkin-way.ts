

interface V3 { x: number; y: number; z: number }
interface Walker { feet: V3; vel: V3; grounded: boolean; floor: unknown; landed: number; buried: boolean; gravity?: number | null; carry(p: V3): void }

export interface Way {
  a: V3; m: V3; b: V3;
  half: number;
  out: number; in: number;
  open: boolean;

  nx?: number; nz?: number;
  halfOut?: number; halfIn?: number;
  armed?: boolean;
  mouth?: number; catch?: number;
  held?: boolean;
  side?: number;
  limp?: boolean;
  headroom?: number;
  assist?: boolean;
  span?: boolean;
  passes?: boolean;
  pace?: number;
  straight?: [number, number];
  floor?: { from: number; step: number; y: number[] };
  free?: (x: number, y: number, z: number) => boolean;
}

const ways = new WeakMap<object, Way>();
export const setWay = (world: object, w: Way | null) => {
  const was = ways.get(world);
  if (was && was !== w) was.held = false;
  if (w) ways.set(world, w); else ways.delete(world);
};
export const wayIn = (world: object) => ways.get(world);
export const passes = (world: object) => { const w = ways.get(world); return !!w?.passes && !w.limp && (!!w.held || !!w.armed); };

const at: V3 = { x: 0, y: 0, z: 0 };
const PAST = 0.05;
const SLIDE = 2.5;

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

export function onWay(w: Way, x: number, z: number) {
  const dx = x - w.m.x, dz = z - w.m.z;
  if (w.nx !== undefined && w.nz !== undefined) {
    const ux = w.nx, uz = w.nz, t = dx * ux + dz * uz, e = t >= 0 ? w.a : w.b;
    const len = Math.abs((e.x - w.m.x) * ux + (e.z - w.m.z) * uz) || 1;
    return { t, s: dz * ux - dx * uz, ux, uz, len };
  }
  const ox = w.a.x - w.m.x, oz = w.a.z - w.m.z, ix = w.m.x - w.b.x, iz = w.m.z - w.b.z;
  const lo = Math.hypot(ox, oz) || 1, li = Math.hypot(ix, iz) || 1;
  let nx = (ox / lo + ix / li) / 2, nz = (oz / lo + iz / li) / 2;
  const n = Math.hypot(nx, nz) || 1; nx /= n; nz /= n;
  const outer = dx * nx + dz * nz >= 0;
  const ux = outer ? ox / lo : ix / li, uz = outer ? oz / lo : iz / li;
  return { t: dx * ux + dz * uz, s: dz * ux - dx * uz, ux, uz, len: outer ? lo : li };
}

function share(w: Way, t: number) {
  const e = t >= 0 ? w.a : w.b;
  const len = w.nx !== undefined && w.nz !== undefined ? Math.abs((e.x - w.m.x) * w.nx + (e.z - w.m.z) * w.nz) : Math.hypot(e.x - w.m.x, e.z - w.m.z);
  return Math.min(1, Math.abs(t) / (len || 1));
}

export function middle(w: Way, t: number) {
  if (w.nx === undefined || w.nz === undefined) return 0;
  const e = t >= 0 ? w.a : w.b, off = (e.z - w.m.z) * w.nx - (e.x - w.m.x) * w.nz;
  const run = w.straight ? w.straight[t >= 0 ? 0 : 1] : 0;
  if (run > 0 && off) {
    const len = Math.abs((e.x - w.m.x) * w.nx + (e.z - w.m.z) * w.nz);
    if (len > run + 0.2) return off * clamp((Math.abs(t) - run) / (len - run), 0, 1);
  }
  return off * share(w, t);
}

export function width(w: Way, t: number) {
  const end = t >= 0 ? w.halfOut : w.halfIn, h = Math.max(0, w.half);
  return end === undefined ? h : h + (Math.max(0, end) - h) * share(w, t);
}

export function floorOn(w: Way, t: number) {
  const f = w.floor;
  if (f && f.y.length > 1) {
    const k = clamp((t - f.from) / f.step, 0, f.y.length - 1), i = Math.min(f.y.length - 2, Math.floor(k));
    return f.y[i] + (f.y[i + 1] - f.y[i]) * (k - i);
  }
  const e = t >= 0 ? w.a : w.b;
  return w.m.y + (e.y - w.m.y) * share(w, t);
}

export function pointOn(w: Way, t: number, s: number, o: V3 = { x: 0, y: 0, z: 0 }) {
  let ex = w.nx ?? 0, ez = w.nz ?? 0;
  if (w.nx === undefined || w.nz === undefined) {
    const outer = t >= 0, end = outer ? w.a : w.b;
    ex = outer ? end.x - w.m.x : w.m.x - end.x; ez = outer ? end.z - w.m.z : w.m.z - end.z;
    const len = Math.hypot(ex, ez) || 1; ex /= len; ez /= len;
  }
  o.x = w.m.x + ex * t - ez * s; o.z = w.m.z + ez * t + ex * s; o.y = floorOn(w, t);
  return o;
}

export function walkWay(world: object, b: Walker, dt: number): boolean {
  const w = ways.get(world);
  if (!w) return false;
  if (w.armed === undefined) return w.open && walkPlain(w, b, dt);
  if (!w.open) return false;
  const f = b.feet, v = b.vel;
  const q = onWay(w, f.x, f.z), ground = floorOn(w, q.t);
  const strict = w.armed !== undefined;
  if (Math.abs(f.y - w.m.y) > 1.5 && Math.abs(f.y - w.a.y) > 1 && Math.abs(f.y - w.b.y) > 1 && !(w.held && Math.abs(f.y - ground) < 1.5)) { w.held = false; return false; }
  let vt = v.x * q.ux + v.z * q.uz, vs = v.z * q.ux - v.x * q.uz;
  const off = q.s - middle(w, q.t), edge = width(w, q.t);

  if (strict && w.held && (q.t > w.out + (w.mouth ?? 0) + 0.5 || q.t < -w.in - (w.mouth ?? 0) - 0.5 || Math.abs(off) > edge + 3.5)) w.held = false;
  if (!strict || !w.held) {
    if (!strict) {
      if (q.t > w.out || q.t < -w.in || Math.abs(q.s) > w.half + 0.25) return false;
    } else {
      if (!w.armed || w.limp) return false;
      const mouth = w.mouth ?? 0, side = q.t >= 0 ? 1 : -1, end = side > 0 ? w.out : w.in, d = Math.abs(q.t);
      const m = middle(w, side * end), straight = w.span && side > 0 ? Math.abs(q.s - clamp(q.s, Math.min(0, m), Math.max(0, m))) : Math.abs(q.s - m);
      if (d > end + mouth || Math.min(Math.abs(off), straight) > edge + (w.catch ?? 0.25)) return false;
      if (-vt * side < 0.2) return false;
      if (f.y < ground - 0.8) return false;
      w.held = true;
    }
  }

  const speed = Math.hypot(vt, vs);
  if (strict && w.limp) {
    const side = w.side ?? (q.t >= 0 ? 1 : -1);
    vt = side * SLIDE; vs = 0;
  } else if (strict && w.assist && speed > 0.3) {
    const k = Math.abs(vt) / speed;
    if (k > 0.35 && Math.abs(off) >= edge - 0.02 && vs * off > 0) { vt = Math.sign(vt) * Math.max(Math.abs(vt), speed * 0.85); vs = 0; }
  }
  if (strict && w.pace && Math.abs(vt) > w.pace) vt = Math.sign(vt) * w.pace;
  let t = q.t + vt * dt;
  let s = q.s + vs * dt;
  const c0 = middle(w, q.t), c1 = middle(w, t);
  s += c1 - c0;
  const lim = width(w, t);
  let rel = s - c1;
  if (strict && w.free && !w.limp && Math.abs(rel) > lim && Math.abs(vs) > Math.abs(vt) && (w.side === undefined || Math.sign(t) === w.side)) {
    const p = pointOn(w, t, s, at);
    if (w.free(p.x, p.y, p.z)) { w.held = false; return false; }
  }
  if (Math.abs(rel) > lim) {
    const was = Math.abs(off), pull = strict ? Math.max(1.5, Math.abs(vt) * Math.max(0.9, (was - lim) / Math.max(0.3, Math.abs(q.t)))) : 1.5;
    rel = Math.sign(rel) * Math.max(lim, Math.min(Math.abs(rel), Math.max(was, lim)) - pull * dt);
  } else if (strict && w.assist && Math.abs(vt) > 0.5 && Math.abs(t) < Math.abs(q.t)) {
    rel -= Math.sign(rel) * Math.min(Math.abs(rel), 0.25 * Math.abs(vt) * dt);
  }
  s = c1 + rel;
  if (!strict) t = clamp(t, -w.in - PAST, w.out + PAST);
  pointOn(w, t, s, at);
  if (strict && (t > w.out + PAST - 1e-6 || t < -w.in - PAST + 1e-6) && Math.abs(t) > Math.abs(q.t)) w.held = false;

  const base = at.y;
  if (strict && w.headroom !== undefined && !b.grounded && !w.limp && (v.y > 0 || f.y > ground + 0.05)) {
    const g = b.gravity ?? 20, y0 = v.y;
    v.y = Math.max(v.y - g * dt, -45);
    let y = f.y + (y0 + v.y) * 0.5 * dt;
    if (y > base + w.headroom) { y = Math.max(base + w.headroom, Math.min(f.y, base + w.headroom + 0.6)); if (v.y > 0) v.y = 0; }
    if (y > base) {
      at.y = y;
      b.carry(at);
      return true;
    }
    const hit = Math.max(-v.y, 0.01);
    b.carry(at);
    b.grounded = true; v.y = 0; b.floor = null; b.landed = hit;
    return true;
  }
  if (strict) {
    const dy = base - f.y, most = Math.max(0.04, (1.2 + Math.abs(vt)) * dt);
    if (Math.abs(dy) > most && Math.abs(dy) < 1.2) at.y = f.y + Math.sign(dy) * most;
  }
  b.carry(at);
  b.grounded = true; v.y = 0; b.floor = null;
  return true;
}

function walkPlain(w: Way, b: Walker, dt: number): boolean {
  const f = b.feet;
  if (Math.abs(f.y - w.m.y) > 1.5 && Math.abs(f.y - w.a.y) > 1 && Math.abs(f.y - w.b.y) > 1) return false;
  const q = onWay(w, f.x, f.z);
  if (q.t > w.out || q.t < -w.in || Math.abs(q.s) > w.half + 0.25) return false;
  let t = q.t + (b.vel.x * q.ux + b.vel.z * q.uz) * dt;
  let s = q.s + (b.vel.z * q.ux - b.vel.x * q.uz) * dt;
  const edge = Math.max(0, w.half);
  if (Math.abs(s) > edge) s = Math.sign(s) * Math.max(edge, Math.min(Math.abs(s), Math.abs(q.s)) - 1.5 * dt);
  const outer = t >= 0, end = outer ? w.a : w.b;
  let ex = outer ? end.x - w.m.x : w.m.x - end.x, ez = outer ? end.z - w.m.z : w.m.z - end.z;
  const len = Math.hypot(ex, ez) || 1; ex /= len; ez /= len;
  t = Math.max(-w.in - 0.05, Math.min(w.out + 0.05, t));
  const k = Math.min(1, Math.abs(t) / len);
  at.x = w.m.x + ex * t - ez * s; at.z = w.m.z + ez * t + ex * s;
  at.y = w.m.y + (end.y - w.m.y) * k;
  b.carry(at);
  b.grounded = true; b.vel.y = 0; b.floor = null;
  return true;
}

type Steer = (dt: number) => void;
const steers = new WeakMap<object, Steer>();
export const setSteer = (ctx: object, f: (dt: number) => void) => void steers.set(ctx, f);
export const steerWay = (ctx: object, dt: number) => steers.get(ctx)?.(dt);

export function addSteer(ctx: object, f: Steer): () => void {
  const was = steers.get(ctx);
  let on = true;
  const mine: Steer = (dt) => { if (on) f(dt); was?.(dt); };
  steers.set(ctx, mine);
  return () => {
    on = false;
    if (steers.get(ctx) !== mine) return;
    if (was) steers.set(ctx, was); else steers.delete(ctx);
  };
}
