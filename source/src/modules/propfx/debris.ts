import type { GroundInfo, Rgb } from './api.ts';
import type { Outcome } from './events.ts';
import { clamp, lerp, type Family, type Kind } from './kinds.ts';
import { FINISH, SHAPE, randomTurn, type Piece, type Pieces, type Shape } from './pieces.ts';

export const TAPS = ['can', 'wood', 'glass', 'metal', 'plastic', 'stone'] as const;
export type Tap = (typeof TAPS)[number];
const tap = (t: Tap) => TAPS.indexOf(t);

const list = (...l: Rgb[]) => l;
const PAPER = list([0.6, 0.57, 0.5], [0.46, 0.43, 0.37], [0.62, 0.6, 0.56], [0.5, 0.4, 0.26], [0.55, 0.5, 0.3]);
const CANS = list([0.45, 0.04, 0.03], [0.05, 0.13, 0.4], [0.06, 0.25, 0.1], [0.55, 0.25, 0.03], [0.5, 0.5, 0.52], [0.08, 0.08, 0.09]);
const CUPS = list([0.65, 0.63, 0.58], [0.5, 0.4, 0.28], [0.45, 0.08, 0.05], [0.6, 0.25, 0.05]);
const CARD = list([0.32, 0.2, 0.1], [0.4, 0.27, 0.15], [0.26, 0.17, 0.09]);
const BAGS = list([0.025, 0.025, 0.028], [0.04, 0.045, 0.05], [0.08, 0.1, 0.08], [0.3, 0.29, 0.26]);
const BOTTLES = list([0.1, 0.3, 0.5], [0.1, 0.35, 0.12], [0.5, 0.2, 0.05], [0.6, 0.6, 0.6]);
const WOOD = list([0.24, 0.15, 0.08], [0.3, 0.2, 0.11], [0.2, 0.16, 0.12], [0.33, 0.24, 0.16]);
const GLASS = list([0.2, 0.27, 0.28], [0.26, 0.32, 0.32], [0.16, 0.2, 0.2]);
const FROST = list([0.45, 0.43, 0.38], [0.55, 0.52, 0.45]);
const STONE = list([0.36, 0.35, 0.33], [0.3, 0.29, 0.27], [0.42, 0.4, 0.37]);
const SOIL: Rgb = [0.11, 0.075, 0.05];
const RAGS = list([0.3, 0.05, 0.04], [0.08, 0.12, 0.25], [0.45, 0.42, 0.35], [0.1, 0.2, 0.12]);
const STEEL: Rgb = [0.3, 0.31, 0.32];
const PAINT: Partial<Record<Family, Rgb>> = {
  bin: [0.04, 0.08, 0.05], mailbox: [0.03, 0.08, 0.3], newsbox: [0.4, 0.06, 0.04], hydrant: [0.6, 0.4, 0.04], lamp: [0.03, 0.035, 0.03],
  meter: [0.2, 0.21, 0.22], sign: [0.35, 0.36, 0.37], bench: [0.04, 0.04, 0.04], table: [0.06, 0.06, 0.06], barrier: [0.6, 0.15, 0.03], cone: [0.7, 0.15, 0.02],
  planter: [0.35, 0.14, 0.08], fence: [0.35, 0.36, 0.37],
};

export interface Burst {
  kind: Kind;
  x: number; z: number; floor: number;
  hw: number; hy: number; hd: number;
  yaw: number;
  dx: number; dz: number; speed: number;
  k: number; share: number;
  flank: number;
  side: number;
  outcome: Outcome;
  broke: boolean; severed: boolean; apart: boolean;
  ground: GroundInfo;
  owner: number;
}

export class Debris {
  readonly P: Pieces;
  readonly rnd: () => number;
  readonly density: number;
  readonly spawned: Record<string, number> = {};
  made = 0;
  private b!: Burst;

  constructor(P: Pieces, rnd: () => number, density: number) { this.P = P; this.rnd = rnd; this.density = density; }
  r(a: number, b: number) { return a + (b - a) * this.rnd(); }
  sym(a: number) { return (this.rnd() * 2 - 1) * a; }
  pick<T>(l: readonly T[]) { return l[(this.rnd() * l.length) | 0]; }
  n(x: number) { return Math.floor(Math.max(0, x) * this.density * this.b.share * (0.35 + 0.65 * Math.min(1, this.P.room * 4)) + this.rnd()); }

  make(what: string, shape: Shape, finish: number, c: Rgb, x: number, y: number, z: number, sx: number, sy: number, sz: number, life = 9): Piece | null {
    const p = this.P.spawn(shape);
    if (!p) return null;
    this.spawned[what] = (this.spawned[what] ?? 0) + 1; this.made++;
    this.P.place(p, x, Math.max(y, this.b.floor + sy), z, this.b.floor, this.b.x, this.b.z);
    p.finish = finish; p.sx = sx; p.sy = sy; p.sz = sz; p.seed = this.rnd();
    const v = this.r(0.85, 1.12);
    p.r = c[0] * v; p.g = c[1] * v; p.b = c[2] * v;
    p.life = life * this.r(0.8, 1.25); p.owner = this.b.owner;
    randomTurn(p, this.rnd);
    return p;
  }

  fling(p: Piece | null, carry = 1, up = 1, out = 1) {
    if (!p) return;
    const b = this.b, drag = p.stuff.drag, sp = Math.min(b.speed, 22);
    const across = (p.z - b.z) * b.dx - (p.x - b.x) * b.dz;
    const side = Math.abs(across) > 0.25 ? Math.sign(across) : this.rnd() < 0.8 ? b.side : -b.side;
    const lift = (this.r(1.2, 2.8) + b.k * this.r(0, 2.4)) * up;
    const lat = (this.r(0.5, 1.8) + b.k * this.r(0.3, 2.2) + b.flank * 0.5) * out;
    let along: number, aside: number;
    if (drag >= 1) {
      const reach = sp * this.r(0.18, 0.4) * carry + 0.4, wide = lat * 0.7;
      along = Math.min(40, reach * drag); aside = side * wide * drag;
      p.vy = lift * Math.min(2, 0.8 + drag * 0.25);
    } else {
      along = sp * this.r(0.3, 0.55) * carry; aside = side * lat * 1.25 * (1 + drag);
      p.vy = lift;
    }
    const j = 0.5 * (1 + drag);
    p.vx = b.dx * along - b.dz * aside + this.sym(j);
    p.vz = b.dz * along + b.dx * aside + this.sym(j);
    const w = p.sx > 0.4 ? 7 : 16;
    p.wx = this.sym(w); p.wy = this.sym(w); p.wz = this.sym(w);
  }

  private at(u = this.sym(1), h = this.rnd(), w = this.sym(1)): [number, number, number] {
    const b = this.b, c = Math.cos(b.yaw), s = Math.sin(b.yaw), x = u * b.hw, z = w * b.hd;
    return [b.x + x * c + z * s, b.floor + h * b.hy * 2, b.z - x * s + z * c];
  }

  paint(k: Kind) { return k.tint ?? PAINT[k.family] ?? STEEL; }
  wood(k: Kind) { return k.tint ?? this.pick(WOOD); }

  burst(b: Burst) {
    this.b = b;
    const K = b.kind, before = this.made, k = b.k, power = (0.5 + K.amount * 0.9) * (0.15 + k * 1.25);
    const gentle = b.outcome === 'shove' || (b.outcome === 'tip' && k < 0.2);
    const gives = b.broke || b.severed || b.apart;
    this.spill(gives, gentle, power);
    if (K.family === 'bin' && K.spill !== 'litter' && !gentle) this.litter(power * 0.7);
    if (K.papers && K.spill !== 'paper' && (gives || k > 0.4)) this.paper(this.n(2 + 5 * power));
    if (this.glazes(b)) this.shards(this.n((K.family === 'meter' ? 4 : 8) + 12 * k), this.at(0, 0.85), K.family === 'lamp' ? FROST : GLASS, 0.9);
    if (K.fixed && b.outcome !== 'shove' && k > 0.15) {
      const soft = b.ground.kind === 'soft', n = this.n(soft ? 3 + k * 6 : 1 + k * 3);
      for (let i = 0; i < n; i++) {
        const s = soft ? this.r(0.03, 0.07) : this.r(0.015, 0.035);
        const p = this.make('grit', SHAPE.chunk, FINISH.stone, soft ? (i % 3 || !b.ground.bits ? SOIL : b.ground.bits) : this.pick(STONE), b.x + this.sym(0.2), b.floor + 0.08, b.z + this.sym(0.2), s, s * 0.7, s * 0.8, 5);
        this.fling(p, 0.4, 1.2, 0.8);
      }
    }
    return this.made - before;
  }

  whole(b: Burst) {
    this.b = b;
    const before = this.made, K = b.kind, m = K.material, long = Math.max(b.hw, b.hy, b.hd), n = Math.round(clamp(4 + long * 6, 5, 10));
    const c = m === 'wood' ? this.wood(K) : this.paint(K);
    for (let i = 0; i < n; i++) {
      const [x, y, z] = this.at(this.sym(0.8), (i + 0.5) / n, this.sym(0.8)), s = clamp(long * this.r(0.45, 0.8), 0.12, 0.7);
      const p = m === 'wood' ? this.make('planks', SHAPE.plank, FINISH.wood, c, x, y, z, s, 0.022, clamp(s * 0.22, 0.05, 0.12), 14)
        : m === 'stone' ? this.make('chips', SHAPE.shell, FINISH.stone, c, x, y, z, s * 0.6, 0.05, s * 0.45, 12)
        : m === 'cardboard' ? this.make('cardboard', SHAPE.board, FINISH.matte, K.tint ?? CARD[0], x, y, z, s, 0.01, s * 0.7, 10)
        : m === 'glass' ? this.make('glass', SHAPE.shard, FINISH.glass, this.pick(GLASS), x, y, z, s * 0.3, 0.008, s * 0.2, 8)
        : this.make(m === 'metal' ? 'metal' : 'plastic', SHAPE.shell, m === 'metal' ? FINISH.metal : FINISH.plastic, c, x, y, z, s, 0.05, s * 0.6, 12);
      if (!p) break;
      if (i < 3) p.tap = tap(m === 'wood' ? 'wood' : m === 'stone' ? 'stone' : m === 'glass' ? 'glass' : m === 'metal' ? 'metal' : 'plastic');
      this.fling(p, 0.9, 0.8, 1.1);
    }
    return this.made - before;
  }

  glazes(b: Burst) {
    const K = b.kind;
    if (!K.glass || K.spill === 'shards' || b.outcome === 'shove' || b.k < 0.3) return false;
    return K.family === 'lamp' ? b.hy < 0.9 : gives(b);
  }
  private spill(gives: boolean, gentle: boolean, power: number) {
    const b = this.b, K = b.kind, k = b.k;
    switch (K.spill) {
      case 'litter': if (b.outcome !== 'shove' || k > 0.3) this.litter(gentle ? 0.3 : power); break;
      case 'paper': if ((gives && !gentle) || k > 0.5) this.paper(Math.max(1, this.n(2 + 7 * power))); break;
      case 'cardboard': if (!gentle) this.carton(this.n(2 + 5 * power)); break;
      case 'splinters': case 'planks': {
          const torn = b.broke || b.apart || b.outcome === 'snap';
          if (torn || (gives && k > 0.3) || k > 0.6) {
            this.splinters(this.n((3 + 11 * power) * (torn ? 1 : 0.45)), K);
            if (K.spill === 'planks' && (torn || (K.fixed && k > 0.5))) {
              const n = Math.min(7, Math.round((1 + 5 * power) * (torn ? 1 : 0.5) * b.share * Math.max(0.6, this.density)));
              this.planks(Math.max(b.share > 0.5 && torn ? 1 : 0, n));
            }
          } else if (!gentle) this.splinters(this.n(2 * power), K);
          break;
      }
      case 'plastic':
        if (b.broke || b.apart || b.outcome === 'snap') this.shells(this.n(3 + 6 * power), K); else if (k > 0.6 && K.fixed) this.shells(this.n(1.5), K);
        break;
      case 'metal': if (gives && k > 0.2) this.metal(power, K); break;
      case 'shards': if (k > 0.15) this.shards(this.n(14 + 30 * power), this.at(0, 0.7), GLASS, 1); break;
      case 'chips': if (!gentle) this.chunks('chips', this.n(3 + 10 * power), K.tint ? [K.tint] : STONE, 0.05, tap('stone')); break;
      case 'soil':
        this.chunks('soil', this.n((gentle ? 3 : 6) + 12 * power), [SOIL], 0.05, -1);
        if (!gentle) for (let i = this.n(1 + 3 * power); i > 0; i--) { const [x, y, z] = this.at(this.sym(0.7), 1); this.fling(this.make('leaves', SHAPE.twig, FINISH.matte, [0.16, 0.1, 0.05], x, y, z, 0.16, 0.04, 0.1)); }
        if (gives && K.material === 'stone') this.chunks('chips', this.n(8), [this.paint(K)], 0.08, tap('stone'));
        else if (gives) this.shells(this.n(5), K);
        break;
      case 'cloth': if (!gentle) this.rags(this.n(1 + 3 * power), K); break;
      case 'leaves': for (let i = this.n(2 + 5 * power); i > 0; i--) { const [x, y, z] = this.at(); this.fling(this.make('leaves', SHAPE.twig, FINISH.matte, [0.16, 0.1, 0.05], x, y, z, 0.2, 0.05, 0.12)); } break;
      case 'none': break;
      default: { const never: never = K.spill; void never; }
    }
  }

  land(b: Burst, head: [number, number, number], first: boolean, glazed: boolean) {
    this.b = b;
    const before = this.made, K = b.kind;
    if (glazed) this.shards(this.n(K.family === 'lamp' ? 18 + 22 * b.k : 5 + 8 * b.k), head, K.family === 'lamp' ? FROST : GLASS, 0.9);
    if (first && (K.spill === 'litter' || K.family === 'bin')) this.litter(0.05 + b.k * 0.3, head);
    if (first && K.family === 'lamp') for (let i = 0; i < 2; i++) this.fling(this.make('metal', SHAPE.shell, FINISH.metal, this.paint(K), head[0], b.floor + 0.2, head[2], 0.1, 0.03, 0.08), 0.3, 0.8);
    if (first && K.material === 'stone') this.chunks('chips', this.n(3 + b.k * 5), STONE, 0.04, tap('stone'), head);
    return this.made - before;
  }

  shed(b: Burst, at: { x: number; y: number; z: number }, v: { x: number; y: number; z: number }) {
    this.b = b;
    const from = this.P.count, before = this.made;
    this.litter(-0.2, [at.x, at.y + 0.2, at.z]);
    for (let i = from; i < this.P.count; i++) { const p = this.P.all[i], f = this.r(0.5, 0.9); p.delay = 0; p.vx = v.x * f + p.vx * 0.4; p.vy = v.y * 0.5 + p.vy * 0.6; p.vz = v.z * f + p.vz * 0.4; }
    return this.made - before;
  }

  private litter(power: number, from?: [number, number, number]) {
    const b = this.b, n = Math.max(b.share > 0.4 ? 2 : 0, this.n(5 + 11 * power)), mouth = from ?? this.at(0, 0.9);
    let cans = 0;
    for (let i = 0; i < n; i++) {
      const lead = from ? 0 : 0.35, x = mouth[0] + b.dx * lead - b.dz * b.side * 0.2 + this.sym(0.2), y = mouth[1] + this.sym(0.15), z = mouth[2] + b.dz * lead + b.dx * b.side * 0.2 + this.sym(0.2), u = this.rnd();
      let p: Piece | null;
      if (i === 0 && power > 0.5 && b.kind.mass >= 8) p = this.make('litter', SHAPE.bag, FINISH.plastic, this.pick(BAGS), x, y, z, 0.24, 0.18, 0.21);
      else if (u < 0.2) { const s = this.r(0.04, 0.07); p = this.make('litter', SHAPE.wad, FINISH.paper, this.pick(PAPER), x, y, z, s, s * 0.9, s); }
      else if (u < 0.42) { const s = this.r(0.08, 0.14); p = this.make('litter', SHAPE.sheet, this.rnd() < 0.5 ? FINISH.printed : FINISH.paper, this.pick(PAPER), x, y, z, s, s * 0.3, s * 0.72); }
      else if (u < 0.6) { p = this.make('litter', SHAPE.can, FINISH.can, this.pick(CANS), x, y, z, 0.075, 0.042, 0.042); if (p && cans++ < 3) p.tap = tap('can'); }
      else if (u < 0.74) p = this.make('litter', SHAPE.cup, FINISH.can, this.pick(CUPS), x, y, z, 0.08, 0.055, 0.055);
      else if (u < 0.86) p = this.make('litter', SHAPE.bottle, FINISH.bottle, this.pick(BOTTLES), x, y, z, 0.125, 0.042, 0.042);
      else if (u < 0.96 || b.kind.mass < 8) p = this.make('litter', SHAPE.carton, FINISH.matte, this.pick(i % 4 ? CARD : CUPS), x, y, z, this.r(0.08, 0.13), this.r(0.025, 0.05), this.r(0.07, 0.1));
      else p = this.make('litter', SHAPE.bag, FINISH.plastic, this.pick(BAGS), x, y, z, 0.22, 0.16, 0.2);
      if (!p) break;
      p.delay = i < 3 ? 0 : this.r(0, 0.12);
      this.fling(p, from ? 1 : this.r(1, 1.8), 1, 1.2);
    }
  }
  private paper(n: number) {
    for (let i = 0; i < n; i++) {
      const [x, y, z] = this.at(this.sym(0.8), this.r(0.5, 0.95)), s = this.r(0.1, 0.16);
      this.fling(this.make('paper', SHAPE.sheet, FINISH.printed, this.pick(PAPER), x, y, z, s, 0.02, s * 0.7), 0.8, 1.2);
    }
  }
  private carton(n: number) {
    for (let i = 0; i < n; i++) {
      const [x, y, z] = this.at(), s = this.r(0.08, 0.2);
      this.fling(this.make('cardboard', SHAPE.sheet, FINISH.matte, this.b.kind.tint ?? this.pick(CARD), x, y, z, s, 0.012, s * 0.7));
    }
  }
  private rags(n: number, K: Kind) {
    for (let i = 0; i < n; i++) { const [x, y, z] = this.at(this.sym(0.8), this.r(0.5, 1)); this.fling(this.make('cloth', SHAPE.rag, FINISH.matte, K.tint ?? this.pick(RAGS), x, y, z, 0.25, 0.04, 0.2), 0.8, 0.8); }
  }
  private splinters(n: number, K: Kind) {
    for (let i = 0; i < n; i++) {
      const b = this.b, [x, y, z] = this.at(this.sym(0.8), this.r(0.1, 0.6) * Math.min(1, 0.8 / Math.max(0.5, b.hy))), s = this.r(0.07, 0.2);
      this.fling(this.make('splinters', SHAPE.splinter, FINISH.wood, this.wood(K), x, y, z, s, s * 0.13, s * 0.2, 8), 1, 1.25, 1.2);
    }
  }
  private planks(n: number) {
    const b = this.b, c = this.wood(b.kind), long = clamp(Math.max(b.hw, b.hy) * 0.6, 0.25, 0.6);
    for (let i = 0; i < n; i++) {
      const [x, y, z] = this.at(this.sym(0.8), this.r(0.25, 0.85)), s = long * this.r(0.6, 1.1);
      const p = this.make('planks', SHAPE.plank, FINISH.wood, c, x, y, z, s, 0.018, this.r(0.05, 0.075), 14);
      if (!p) return;
      if (i < 3) p.tap = tap('wood');
      this.fling(p, 0.95, 1);
    }
  }
  private shells(n: number, K: Kind) {
    for (let i = 0; i < n; i++) {
      const [x, y, z] = this.at(this.sym(0.9), this.r(0.2, 0.9)), s = this.r(0.05, 0.16);
      const p = this.make('plastic', SHAPE.shell, FINISH.plastic, this.paint(K), x, y, z, s, 0.025, s * 0.7, 9);
      if (p && i < 2) p.tap = tap('plastic');
      this.fling(p);
    }
  }
  private metal(power: number, K: Kind) {
    const b = this.b, foot = K.fixed ? 0.12 : 0.5;
    for (let i = this.n(2 + 4 * power); i > 0; i--) {
      const [x, y, z] = this.at(this.sym(0.6), this.r(foot * 0.5, foot + 0.2));
      this.fling(this.make('metal', SHAPE.bolt, FINISH.metal, STEEL, x, y, z, 0.03, 0.016, 0.016, 6), 0.7, 1.2);
    }
    if (K.voice === 'iron') { if (b.severed) this.chunks('metal', Math.round(2 * power * b.share), [this.paint(K)], 0.05, tap('metal')); return; }
    const strips = b.outcome === 'snap' || b.apart || b.broke ? Math.round((1 + 2 * power) * b.share) : 0;
    for (let i = 0; i < strips; i++) {
      const [x, y, z] = this.at(this.sym(0.7), this.r(0.3, 0.8)), s = this.r(0.08, 0.22);
      const flat = K.family === 'sign' || K.voice === 'can' || K.family === 'board';
      const p = this.make('metal', flat ? SHAPE.shell : SHAPE.strip, FINISH.metal, this.paint(K), x, y, z, s, flat ? 0.03 : 0.035, flat ? s * 0.7 : 0.025, 10);
      if (p && i === 0) p.tap = tap('metal');
      this.fling(p);
    }
  }
  private shards(n: number, [x, y, z]: [number, number, number], cols: readonly Rgb[], reach: number) {
    for (let i = 0; i < n; i++) {
      const big = this.rnd() < 0.15, s = big ? this.r(0.045, 0.07) : this.r(0.02, 0.042);
      const p = this.make('glass', SHAPE.shard, FINISH.glass, this.pick(cols), x + this.sym(0.2), Math.min(y, this.b.floor + 2.2) + this.sym(0.2), z + this.sym(0.2), s, 0.006, s * this.r(0.5, 0.9), 8);
      if (!p) return;
      this.fling(p, 0.5 * reach, 0.8, 0.6);
      p.vx += this.sym(3) * reach; p.vz += this.sym(3) * reach;
    }
  }
  private chunks(what: string, n: number, cols: readonly Rgb[], size: number, t: number, from?: [number, number, number]) {
    for (let i = 0; i < n; i++) {
      const [x, y, z] = from ?? this.at(), s = size * this.r(0.5, 1.5);
      const p = this.make(what, SHAPE.chunk, FINISH.stone, this.pick(cols), x, y, z, s, s * 0.7, s * 0.85, 7);
      if (p && i < 2) p.tap = t;
      this.fling(p, 0.8, 1);
    }
  }

  stub(b: Burst, K: Kind, radius: number, life: number) {
    this.b = b;
    const len = lerp(0.07, 0.11, this.rnd()) + radius * 0.4, wood = K.material === 'wood';
    const p = wood ? this.make('stub', SHAPE.splinter, FINISH.wood, this.wood(K), b.x, b.floor, b.z, len, radius * 1.1, radius * 1.1)
      : this.make('stub', SHAPE.tube, FINISH.metal, this.paint(K), b.x, b.floor, b.z, len, radius, radius);
    if (!p) return;
    turnUp(p, Math.atan2(b.dz, b.dx));
    p.y = b.floor + len * 0.55; p.life = life; p.vx = p.vy = p.vz = 0;
    this.P.fix(p);
  }

  use(b: Burst) { this.b = b; }
}

const gives = (b: Burst) => b.broke || b.severed || b.apart || b.k > 0.55;

export function turnUp(p: Piece, a: number) {
  const y = (Math.PI - a) / 2, s = Math.sin(y) * Math.SQRT1_2, c = Math.cos(y) * Math.SQRT1_2;
  p.qx = s; p.qy = s; p.qz = c; p.qw = c;
}
