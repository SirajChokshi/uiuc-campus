

type A<T> = T | number;
export interface Ops<T> {
  add(a: A<T>, b: A<T>): T; sub(a: A<T>, b: A<T>): T; mul(a: A<T>, b: A<T>): T; div(a: A<T>, b: A<T>): T;
  min(a: A<T>, b: A<T>): T; max(a: A<T>, b: A<T>): T; abs(a: A<T>): T; floor(a: A<T>): T;
  mix(a: A<T>, b: A<T>, t: A<T>): T; step(e: A<T>, x: A<T>): T; sat(a: A<T>): T;
  v(a: A<T>): T;
}

export const NUM: Ops<number> = {
  add: (a, b) => a + b, sub: (a, b) => a - b, mul: (a, b) => a * b, div: (a, b) => a / b,
  min: Math.min, max: Math.max, abs: Math.abs, floor: Math.floor,
  mix: (a, b, t) => a + (b - a) * t, step: (e, x) => (x < e ? 0 : 1), sat: (a) => (a < 0 ? 0 : a > 1 ? 1 : a),
  v: (a) => a,
};

export interface Shape { side: number; below: number; above: number; deep: number; bays: number; bar: number; rim: number; aspect: number }
export const SHAPES = {
  pane: { side: 0.55, below: 0.42, above: 0.16, deep: 1.9, bays: 1, bar: 0, rim: 0.03, aspect: 0.7 },
  facade: { side: 0.55, below: 0.42, above: 0.16, deep: 1.9, bays: 1, bar: 0, rim: 0.04, aspect: 0.7 },
  curtain: { side: 0.02, below: 0.12, above: 0.1, deep: 1.7, bays: 2, bar: 0.012, rim: 0.012, aspect: 1.1 },
  sheet: { side: 0.01, below: 0.03, above: 0.05, deep: 1.6, bays: 4, bar: 0.006, rim: 0.008, aspect: 1.5 },
} satisfies Record<string, Shape>;
export type ShapeName = keyof typeof SHAPES;

export type RoomRow = [number, number, number, number];

export const EYE = [0.42, 0.22, 1.8];

export interface Seen<T> { day: T; glow: T; matte: T; warm: T }

export function seeRoom<T>(o: Ops<T>, s: Record<keyof Shape, A<T>>, x: T, y: T, sx: T, sy: T, aa: A<T>, row: [A<T>, A<T>, A<T>, A<T>]): Seen<T> {
  const { add, sub, mul, div, min, max, abs, floor, mix, step, sat, v } = o;
  const [level, drop, rnd, lobby] = row;
  const fract = (a: A<T>) => sub(a, floor(a));
  const over = (e: A<T>, a: A<T>, w: A<T>) => sat(add(div(sub(a, e), w), 0.5));
  const band = (lo: A<T>, hi: A<T>, a: A<T>, w: A<T>) => mul(over(lo, a, w), sub(1, over(hi, a, w)));
  const r2 = v(fract(mul(rnd, 7.31))), r3 = v(fract(mul(rnd, 13.7)));

  const W = v(add(mul(s.side, 2), 1)), H = v(add(add(s.below, s.above), 1)), D = v(mul(s.deep, add(0.8, mul(r2, 0.4))));
  const ox = v(add(x, s.side)), oy = v(add(y, s.below));
  const reach = (p: T, d: T, size: T) => div(mix(p, sub(size, p), step(0, d)), max(abs(d), 1e-4));
  const tx = v(reach(ox, sx, W)), ty = v(reach(oy, sy, H));
  const t = v(min(min(tx, ty), D));
  const u = v(div(add(ox, mul(sx, t)), W)), h = v(div(add(oy, mul(sy, t)), H)), w = v(div(t, D));
  const soft = v(add(mul(aa, 1.5), 0.004));

  const flat = v(mul(step(ty, tx), step(ty, D))), up = v(mul(flat, step(0, sy))), down = v(sub(flat, up));
  const back = v(step(D, min(tx, ty))), wall = v(sub(1, flat));

  const cols = v(max(floor(add(mul(s.bays, 0.5), 1)), 1));
  const fu = v(abs(sub(fract(mul(u, cols)), 0.5))), fw = v(abs(sub(fract(mul(w, 2.5)), 0.5)));
  const lamp = v(mul(up, mul(sub(1, over(0.2, fu, soft)), sub(1, over(0.17, fw, soft)))));
  const halo = v(mul(up, sat(sub(1, mul(add(fu, fw), 1.6)))));

  const bu = v(mix(u, sub(1, u), step(0.5, r3)));
  const door = v(mul(back, mul(band(0.12, 0.34, bu, soft), sub(1, over(0.72, h, soft)))));
  const board = v(mul(back, mul(band(0.48, 0.86, bu, soft), band(0.4, 0.7, h, soft))));
  const shelf = v(mul(board, mul(step(0.5, r2), band(0.0, 0.3, fract(mul(h, 14)), 0.15))));
  const edge = v(mix(mix(min(w, sub(1, w)), min(u, sub(1, u)), back), min(min(u, sub(1, u)), min(w, sub(1, w))), flat));
  const corner = v(add(0.72, mul(sat(mul(min(edge, mix(min(h, sub(1, h)), 1, flat)), 9)), 0.28)));
  const skirt = v(mul(wall, sub(1, over(0.05, h, soft))));

  let tone = v(mix(mix(0.72, 1.0, back), mix(0.4, 1.1, up), flat));
  tone = v(mul(mul(tone, corner), sub(1, add(mul(door, 0.45), mul(skirt, 0.4)))));
  tone = v(mix(tone, mix(1.25, 0.55, shelf), mul(board, 0.8)));

  let day = v(add(mul(mul(tone, tone), sub(1.9, mul(w, 1.1))), mul(lamp, 0.8)));
  const fall = v(mix(add(0.35, mul(h, 0.9)), mix(0.85, 1.0, up), flat));
  let glow = v(add(add(mul(mul(tone, fall), sub(1.1, mul(w, 0.3))), mul(halo, 0.35)), mul(lamp, 3.5)));

  const tf = v(mul(D, add(0.35, mul(r3, 0.25))));
  const pu = v(div(add(ox, mul(sx, tf)), W)), ph = v(div(add(oy, mul(sy, tf)), H));
  const seg = v(mul(pu, add(cols, 2))), k = floor(seg);
  const tall = v(add(0.2, mul(fract(add(mul(k, 0.618), mul(rnd, 3.1))), 0.2)));
  const thing = v(mul(mul(step(tf, t), sub(1, over(tall, ph, soft))), mul(band(0.08, 0.92, fract(seg), 0.04), sub(1, mul(lobby, 0.6)))));
  const top = v(over(sub(tall, 0.03), ph, soft));
  day = v(mix(day, add(0.4, mul(top, 0.4)), thing));
  glow = v(mix(glow, add(0.22, mul(top, 0.5)), thing));

  const bx = v(mul(x, s.bays)), bay = floor(bx), fx = v(sub(bx, bay));
  const hang = v(mul(drop, add(0.55, mul(fract(add(mul(bay, 0.618), r2)), 0.9))));
  const blind = v(mul(step(0.01, drop), over(sub(1, hang), y, aa)));
  const slats = v(sat(sub(1, mul(aa, 40))));
  const slat = v(sub(1, mul(mul(slats, step(0.4, rnd)), mul(band(0.55, 0.9, fract(mul(y, 18)), 0.12), 0.3))));
  const hem = v(sub(1, mul(sub(1, over(add(sub(1, hang), 0.025), y, aa)), 0.35)));
  day = v(mix(day, mul(mul(slat, hem), 2.2), blind));
  glow = v(mix(glow, mul(mul(slat, hem), add(0.45, mul(y, 0.4))), blind));

  const ex = v(mul(min(x, sub(1, x)), s.aspect)), ey = min(y, sub(1, y));
  const rim = v(sub(1, over(s.rim, min(ex, ey), aa)));
  const inner = v(mul(min(fx, sub(1, fx)), div(s.aspect, s.bays)));
  const bars = v(mul(step(0.001, s.bar), sub(1, over(s.bar, inner, aa))));
  const frame = v(max(rim, bars));
  const reveal = v(add(0.7, mul(sat(mul(sub(1, y), 8)), 0.3)));
  day = mix(mul(day, reveal), 0.9, frame);
  glow = mul(mix(glow, 0.04, frame), level);
  return { day, glow, matte: max(mul(mul(blind, mul(slat, hem)), 0.5), frame), warm: mul(r3, sub(1, frame)) };
}
