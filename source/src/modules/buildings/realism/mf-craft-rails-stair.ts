import type { Surf } from '../mesh.ts';
import { FINISH, around, flat, piece, rng, type Common, type Draw, type Host, type V } from './mf-craft-rails-core.ts';
import { guardOn, handrailOn, wallOn, type GuardKind } from './mf-craft-rails-guard.ts';

export interface StairOpts extends Common {
    width?: number;
  kind?: 'steel' | 'wood';
    tread?: Surf;
    closed?: boolean;
    sides?: 'both' | 'left' | 'right' | 'none';
  guard?: GuardKind;
    ground?: number;
}

const look = (o: StairOpts) => {
  const wood = o.kind === 'wood';
  return { wood, frame: o.surf ?? (wood ? FINISH.cedar : FINISH.iron), tread: o.tread ?? (wood ? FINISH.cedar : FINISH.concrete), guard: o.guard ?? 'picket', rail: wood ? FINISH.iron : o.surf ?? FINISH.iron };
};

const sidesOf = (o: StairOpts) => { const s = o.sides ?? 'both'; return s === 'both' ? [1, -1] : s === 'left' ? [1] : s === 'right' ? [-1] : []; };

function flightOn(g: Draw, x: number, y: number, z: number, run: number, rise: number, W: number, o: StairOpts, sides: number[], dir = 1) {
  const L = look(o), a = x - W / 2, b = x + W / 2, n = Math.max(2, Math.round(rise / 0.175)), r = rise / n, t = run / n;
  const Z = (d: number) => z + d * dir, Y = (h: number) => y + h;
  const depth = L.wood ? 0.24 : 0.18, th = L.wood ? 0.05 : 0.03;
  g.use(L.frame);
  for (const e of [a - th / 2, b + th / 2]) g.bar([e, Y(r * 0.5 - depth * 0.3), Z(0)], [e, Y(rise - depth * 0.3), Z(run - t * 0.5)], th, depth, g.close, [1, 0, 0]);
  if (g.q > 1) {
    g.use(L.tread).slab([[a, Y(r), Z(0)], [b, Y(r), Z(0)], [b, Y(rise), Z(run - t)], [a, Y(rise), Z(run - t)]], 0.05, [0, 1, 0]);
  } else {
    const R = rng(x * 7 + y * 3 + z);
    for (let i = 1; i <= n; i++) {
      const h = Y(i * r), z0 = Z((i - 1) * t), z1 = Z(i * t), k = 0.94 + R() * 0.1;
      if (i < n) {
        g.use(L.tread, L.wood ? k : 1);
        if (g.close && L.wood) for (const [p, q] of [[0, 0.48], [0.52, 1]]) g.box(a, h - 0.04, Z((i - 1 + p) * t - 0.02), b, h, Z((i - 1 + q) * t));
        else g.box(a, h - 0.045, z0 - 0.02 * dir, b, h, z1);
      }
      if (o.closed) { g.use(L.wood ? L.tread : L.frame, 0.85); g.sheet([[a, h - r, z0], [b, h - r, z0], [b, h, z0], [a, h, z0]], [0, 0, -dir], 0.85); }
    }
  }
  for (const s of sides) {
    const e = x + s * dir * (W / 2 + th / 2);
    guardOn(g, [[e, Y(r), Z(t * 0.5)], [e, Y(rise), Z(run - t * 0.5)]], { kind: L.guard, h: 1.0, surf: L.rail, pitch: 1.4 });
  }
}

function flightSolid(g: Draw, x: number, y: number, z: number, run: number, rise: number, W: number, sides: number[], floor?: number, dir = 1) {
  const a = x - W / 2, b = x + W / 2, z1 = z + run * dir, y1 = y + rise;
  const top: V[] = [[a, y, z], [b, y, z], [b, y1, z1], [a, y1, z1]];
  const lo = (h: number) => floor ?? h - 0.25;
  const bot: V[] = [[a, lo(y), z], [b, lo(y), z], [b, lo(y1), z1], [a, lo(y1), z1]];
  g.face(top, [0, 1, 0]); g.face(bot, [0, -1, 0]);
  g.face([top[0], top[3], bot[3], bot[0]], [-1, 0, 0]); g.face([top[1], top[2], bot[2], bot[1]], [1, 0, 0]);
  g.face([top[0], top[1], bot[1], bot[0]], [0, 0, -dir]); g.face([top[3], top[2], bot[2], bot[3]], [0, 0, dir]);
  for (const s of sides) { const e = x + s * dir * (W / 2); wallOn(g, [[e, y, z], [e, y1, z1]], 1.0); }
}

export function stair(host: Host, foot: V, head: V, o: StairOpts = {}) {
  const run = flat(foot, head), rise = head[1] - foot[1], W = o.width ?? 1.1, sides = sidesOf(o);
  if (run < 0.3 || rise < 0.2) return false;
  const fx = head[0] - foot[0], fz = head[2] - foot[2], floor = o.ground === undefined ? undefined : o.ground - foot[1];
  return piece(host, around([foot, head], W / 2, 1), { over: true, ...o }, (g) => g.at(foot, fx, fz, () => {
    flightOn(g, 0, 0, 0, run, rise, W, o, sides);
    if (floor !== undefined && rise - floor > 1.2 && g.q < 3) { g.use(look(o).frame); for (const s of [-1, 1]) g.bar([s * W / 2, floor, run - 0.1], [s * W / 2, rise - 0.1, run - 0.1], 0.08); }
  }), (g) => g.at(foot, fx, fz, () => flightSolid(g, 0, 0, 0, run, rise, W, sides, floor)));
}

export function switchback(host: Host, foot: V, dir: [number, number], top: number, o: StairOpts & { turn?: 'left' | 'right'; run?: number; landing?: number } = {}) {
  const rise = top - foot[1], W = o.width ?? 1.1, half = rise / 2, run = o.run ?? Math.max(2, Math.round(half / 0.175)) * 0.27, D = o.landing ?? W;
  if (rise < 1) return false;
  const sg = o.turn === 'right' ? -1 : 1, off = sg * (W + 0.12), floor = (o.ground ?? foot[1]) - foot[1];
  const x0 = Math.min(0, off) - W / 2, x1 = Math.max(0, off) + W / 2, outer = sg > 0 ? x1 : x0, inner = sg > 0 ? x0 : x1;
  const edge: V[] = [[inner, half, run], [inner, half, run + D], [outer, half, run + D], [outer, half, run]];
  const reach = run + D, l = Math.hypot(dir[0], dir[1]) || 1, end: V = [foot[0] + (dir[0] / l) * reach, top, foot[2] + (dir[1] / l) * reach];
  return piece(host, around([foot, end], W * 1.6, 1), { over: true, ...o }, (g) => g.at(foot, dir[0], dir[1], () => {
    const L = look(o);
    flightOn(g, 0, 0, 0, run, half, W, o, [1, -1]);
    flightOn(g, off, half, run, run, half, W, o, [1, -1], -1);
    g.use(L.tread).box(x0, half - 0.06, run, x1, half, run + D);
    g.use(L.frame).box(x0 - 0.03, half - 0.2, run, x1 + 0.03, half - 0.06, run + D + 0.03, 2);
    if (g.q < 3) for (const x of [x0, x1]) for (const z of [run + 0.05, run + D - 0.05]) g.bar([x, floor, z], [x, half - 0.2, z], 0.09);
    guardOn(g, edge, { kind: L.guard, h: 1.0, surf: L.rail });
    if (g.close) handrailOn(g, [[-sg * (W / 2 - 0.06), 0.17, 0.15], [-sg * (W / 2 - 0.06), half, run - 0.15]], { wall: sg * 0.07, surf: L.rail, ext: 0.15 });
  }), (g) => g.at(foot, dir[0], dir[1], () => {
    flightSolid(g, 0, 0, 0, run, half, W, [1, -1], floor);
    flightSolid(g, off, half, run, run, half, W, [1, -1], floor, -1);
    g.box(x0, floor, run, x1, half, run + D);
    wallOn(g, edge, 1.0);
  }));
}
