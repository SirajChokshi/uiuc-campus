import { overWater } from './spray-over.ts';
import { tap } from '../../cutover/envlink-tap.ts';
import type { V3 } from '../../core/physics.ts';
import type { FxKind, FxOpts } from './api.ts';
import { Decals } from './decals.ts';
import { CHIP, HIT, MODE, Pool, Spawn, TILE } from './pool.ts';

export type RGB = readonly [number, number, number];

export const C = {
  dust: [0.42, 0.34, 0.24], grassDust: [0.36, 0.3, 0.21], sand: [0.6, 0.5, 0.34], concrete: [0.5, 0.48, 0.45],
  smoke: [0.13, 0.13, 0.135], soot: [0.035, 0.033, 0.032], tire: [0.5, 0.5, 0.52], steam: [0.85, 0.86, 0.88],
  exhaust: [0.55, 0.56, 0.58], water: [0.7, 0.78, 0.85], snow: [0.9, 0.92, 0.95], spark: [1, 0.45, 0.1], fire: [1, 0.42, 0.1],
} satisfies Record<string, RGB>;

const DEBRIS: RGB[] = [[0.06, 0.06, 0.06], [0.12, 0.12, 0.13], [0.3, 0.3, 0.32], [0.06, 0.06, 0.06]];
const GLASS: RGB = [0.55, 0.65, 0.7];
const CONFETTI: RGB[] = [[1, 0.22, 0.02], [0.03, 0.1, 0.6], [1, 0.22, 0.02], [1, 0.75, 0.05], [0.95, 0.95, 0.95], [0.1, 0.6, 0.2], [0.9, 0.08, 0.3], [0.1, 0.55, 0.9]];
export const GREEN: RGB[] = [[0.09, 0.17, 0.025], [0.12, 0.2, 0.03], [0.2, 0.24, 0.04], [0.3, 0.24, 0.05]];

export const BURST: Record<FxKind, number> = { dust: 12, smoke: 12, sparks: 50, splash: 36, debris: 18, leaves: 18, confetti: 180, steam: 12, fire: 16 };
export const RATE: Record<FxKind, number> = { dust: 12, smoke: 12, sparks: 60, splash: 40, debris: 8, leaves: 3, confetti: 60, steam: 10, fire: 36 };

export interface Emit extends Omit<FxOpts, 'color'> {
  rgb?: RGB;
  alpha?: number;
  stream?: boolean;
  power?: number;
  floor?: number;
  palette?: RGB[];
  linger?: number;
  trail?: V3;
  rooted?: boolean;
  film?: boolean;
  plume?: boolean;
}

export class Effects {
  readonly soft: Pool;
  readonly chips: Pool;
  readonly decals: Decals;
  readonly s = new Spawn();
  readonly rand: () => number;
  readonly density: number;
  readonly boost: number;
  readonly spawned = Object.fromEntries(Object.keys(BURST).map((k) => [k, 0])) as Record<FxKind, number>;
  now = 0;
  dark = 0;
  leafPalette = GREEN;
  floorAt: (x: number, y: number, z: number) => number = (_x, y) => y;
  onFire: (at: V3, power: number) => void = () => {};

  constructor(rand: () => number, density: number) {
    this.rand = rand; this.density = density; this.boost = Math.min(1.6, 1 / Math.sqrt(density));
    this.soft = new Pool(Math.round(5000 * density));
    this.chips = new Pool(Math.round(1600 * density));
    this.decals = new Decals(Math.round(3000 * Math.max(0.5, density)));
  }

  r(a = 0, b = 1) { return a + (b - a) * this.rand(); }
  sym(a = 1) { return (this.rand() * 2 - 1) * a; }
  pick<T>(l: readonly T[]) { return l[(this.rand() * l.length) | 0]; }
  n(x: number) { return Math.floor(x + this.rand()); }
  get load() { const f = this.soft.fill; return f < 0.6 ? 1 : Math.max(0.15, 1 - (f - 0.6) * 2.5); }

  puff(x: number, y: number, z: number, floor: number, c: RGB, a: number) {
    const s = this.s.reset().at(x, y, z);
    const v = this.r(0.92, 1.06);
    s.color(c[0] * v, c[1] * v, c[2] * v, Math.min(1, a * this.boost));
    s.tile = TILE.puff + ((this.rand() * 4) | 0);
    s.rot = this.r(0, 6.28); s.spin = this.sym(0.6);
    s.floor = floor; s.hit = HIT.slide; s.drag = 1.5; s.wind = 0.6; s.fadeIn = 0.12; s.fadeOut = 0.35; s.erode = 0.6; s.swirl = 0.3;
    return s;
  }

  loosen(s: Spawn, share: number) {
    if (this.rand() < share) { s.tile = TILE.wisp + ((this.rand() * 2) | 0); s.a = Math.min(1, s.a * 1.5); s.size0 *= 1.3; s.size1 *= 1.3; }
    this.soft.spawn(s);
  }

  private spread(s: Spawn, t: V3) { const f = this.rand(); s.x -= t.x * f; s.y -= t.y * f; s.z -= t.z * f; }

  glow(x: number, y: number, z: number, c: RGB, size: number, life: number, power: number, tile: number = TILE.glow) {
    tap.to?.flash(x, y, z, c, size, life, power);
    const s = this.s.reset().at(x, y, z).color(c[0], c[1], c[2], 1).size(size, size * 1.3);
    s.tile = tile; s.life = life; s.glow = power; s.fadeIn = 0; s.fadeOut = 0.1; s.rot = this.r(0, 6.28);
    this.soft.spawn(s);
  }

  ring(x: number, y: number, z: number, size: number, life: number, a: number, glow = 0) {
    const s = this.s.reset().at(x, y, z).color(C.water[0], C.water[1], C.water[2], a).size(size * 0.2, size);
    s.tile = TILE.ring; s.mode = MODE.flat; s.glow = glow; s.life = life; s.fadeIn = 0.05; s.fadeOut = 0.2; s.rot = this.r(0, 6.28);
    this.soft.spawn(s);
  }

  chip(x: number, y: number, z: number, floor: number, kind: number, c: RGB, size: number) {
    const s = this.s.reset().at(x, y, z);
    const v = this.r(0.8, 1.15);
    s.color(c[0] * v, c[1] * v, c[2] * v);
    s.tile = kind; s.floor = floor + 0.015; s.rot = this.r(0, 6.28); s.fadeOut = 0.85;
    const flat = kind === CHIP.leaf || kind === CHIP.paper;
    s.size(size, kind === CHIP.chunk ? this.r(0.35, 0.8) : kind === CHIP.shard ? 0.18 : kind === CHIP.panel ? 0.16 : 0.04);
    if (kind === CHIP.shard) s.sheen = 1; else if (kind === CHIP.panel) s.sheen = 0.4;
    s.stretch = kind === CHIP.paper ? 1.6 : this.r(0.8, 1.3);
    if (flat) { s.gravity = 9.8; s.drag = this.r(6, 8.5); s.flutter = this.r(0.5, 1.1); s.wind = 0.8; s.spin = this.r(3, 9) * (this.rand() < 0.5 ? -1 : 1); s.hit = HIT.settle; s.life = 14; s.rest = this.r(2.5, 5); }
    else { s.gravity = 9.8; s.drag = 0.15; s.spin = this.sym(18); s.hit = HIT.bounce; s.bounce = 0.35; s.life = 5; s.rest = this.r(4, 8); }
    return s;
  }

  emit(kind: FxKind, at: V3, o: Emit = {}) {
    const k = Math.min(Math.max(o.scale ?? 1, 0.05), 20);
    const count = Math.min(Math.round(o.count ?? Math.max(1, this.n(BURST[kind] * this.density))), 400);
    if (!(count > 0) || !Number.isFinite(at.x + at.y + at.z)) return;
    this.spawned[kind] += count;
    let dx = o.dir?.x ?? 0, dy = o.dir?.y ?? 1, dz = o.dir?.z ?? 0;
    const dl = Math.hypot(dx, dy, dz) || 1;
    dx /= dl; dy /= dl; dz /= dl;
    const ivx = o.velocity?.x ?? 0, ivy = o.velocity?.y ?? 0, ivz = o.velocity?.z ?? 0;
    const floor = o.floor ?? this.floorAt(at.x, at.y, at.z);
    const alpha = o.alpha ?? 1, stream = !!o.stream, soft = this.soft, chips = this.chips;
    const rad = o.radius;
    const jit = (d: number) => this.sym((rad ?? d) * (rad === undefined ? k : 1));

    switch (kind) {
      case 'dust': {
        const c = o.rgb ?? C.dust;
        for (let i = 0; i < count; i++) {
          const s = this.puff(at.x + jit(0.3), Math.max(at.y, floor) + 0.15 * k, at.z + jit(0.3), floor + 0.25 * k, c, 0.45 * alpha);
          const sp = (stream ? 1.4 : 2.4) * k * this.r(0.5, 1.2), a = this.r(0, 6.28), out = o.dir ? 0.5 : 1;
          s.vel(Math.cos(a) * sp * out + (o.dir ? dx * sp : 0) + ivx, (o.dir ? dy * sp : 0.4 * k) + this.r(0, 0.5) + ivy, Math.sin(a) * sp * out + (o.dir ? dz * sp : 0) + ivz);
          s.size((stream ? 1 : 0.7) * k * this.r(0.8, 1.2), 2.8 * k * this.r(0.8, 1.3));
          s.life = this.r(1.6, 3); s.drag = 2; s.gravity = -0.35; s.wind = 0.7;
          this.loosen(s, 0.45);
        }
        break;
      }
      case 'smoke': {
        const c = o.rgb ?? C.smoke;
        for (let i = 0; i < count; i++) {
          const s = this.puff(at.x + jit(0.25), at.y + jit(0.1), at.z + jit(0.25), floor + 0.3 * k, c, 0.6 * alpha);
          const sp = (stream ? 2 : 2.6) * this.r(0.7, 1.3) * Math.sqrt(k), spread = stream ? 0.3 : 1.5;
          s.vel(dx * sp + this.sym(spread) + ivx, dy * sp + this.sym(spread * 0.5) + ivy, dz * sp + this.sym(spread) + ivz);
          s.size(0.7 * k * this.r(0.8, 1.2), 3.4 * k * this.r(0.8, 1.25));
          s.life = this.r(2.6, 4.2) * Math.min(1.6, Math.sqrt(k)) * (o.linger ?? 1); s.drag = 1; s.gravity = -1.8; s.wind = 0.8; s.flutter = 0.2; s.swirl = 0.5; s.spin *= 0.7;
          if (o.trail) this.spread(s, o.trail);
          s.to(1.3, 1.3, 1.3);
          this.loosen(s, 0.25);
        }
        break;
      }
      case 'steam': {
        const c = o.rgb ?? C.steam;
        for (let i = 0; i < count; i++) {
          const s = this.puff(at.x + jit(0.2), at.y, at.z + jit(0.2), floor + 0.05, c, 0.36 * alpha);
          const sp = (stream ? 1.8 : 3) * this.r(0.7, 1.3) * Math.sqrt(k), spread = stream ? 0.25 : 0.8;
          s.vel(dx * sp + this.sym(spread) + ivx, dy * sp + ivy, dz * sp + this.sym(spread) + ivz);
          s.size(0.5 * k, 2.8 * k * this.r(0.8, 1.3));
          s.life = this.r(2.2, 3.6) * Math.min(2, Math.sqrt(k)); s.drag = 1; s.gravity = -1.6; s.wind = 0.9; s.flutter = 0.3; s.fadeIn = 0.08; s.fadeOut = 0.2; s.erode = 0.9;
          s.life *= o.linger ?? 1;
          if (o.trail) this.spread(s, o.trail);
          if (o.plume) s.rest = -1;
          this.loosen(s, 0.45);
        }
        break;
      }
      case 'sparks': {
        const c = o.rgb ?? C.spark;
        for (let i = 0; i < count; i++) {
          const s = this.s.reset().at(at.x, at.y, at.z), spread = o.dir ? 0.6 : 1;
          if (o.rgb) {
            const sp = this.r(2.5, 10) * Math.sqrt(k) * (o.power ?? 1);
            s.color(1, 0.4, 0.2).vel((dx + this.sym(spread)) * sp + ivx, (dy + this.sym(spread)) * sp + ivy, (dz + this.sym(spread)) * sp + ivz);
            s.size(0.06 * k, 0.03 * k); s.stretch = 0.045; s.life = this.r(0.35, 1.2); s.drag = 0.8; s.glow = 5;
          } else {
            const heavy = this.rand() < 0.25, sp = (heavy ? this.r(5, 8) : this.r(3, 7.5)) * Math.sqrt(k) * (o.power ?? 1);
            s.color(1, this.r(0.42, 0.56), this.r(0.12, 0.2)).to(1, 0.5, 0.35);
            s.vel((dx + this.sym(spread)) * sp + ivx, (dy + this.sym(spread)) * sp + ivy, (dz + this.sym(spread)) * sp + ivz);
            const w = (heavy ? 0.042 : this.r(0.034, 0.04)) * (1 + this.dark * 0.15) * Math.min(k, 1.2);
            s.size(w, w * 0.6); s.stretch = 0.022; s.life = heavy ? this.r(0.6, 0.95) : this.r(0.25, 0.6); s.delay = stream ? 0 : this.r(0, 0.1);
            s.drag = 1.1; s.glow = 4.5 + this.dark * 5;
          }
          s.mode = MODE.streak; s.tile = TILE.streak; s.gravity = 9.8; s.fadeIn = 0; s.fadeOut = 0.5;
          s.floor = floor + 0.02; s.hit = HIT.bounce; s.bounce = 0.4;
          soft.spawn(s);
        }
        if (!stream) this.glow(at.x, at.y, at.z, c, o.rgb ? 1.1 * k : 0.6 * k, 0.1, o.rgb ? 3 : 1.5);
        break;
      }
      case 'splash': {
        const c = o.rgb ?? C.water;
        const base = Math.abs(at.y - floor) < 0.5 ? floor : at.y;
        for (let i = 0; i < count; i++) {
          const s = this.s.reset().at(at.x + jit(0.15), base + 0.05, at.z + jit(0.15)).color(c[0], c[1], c[2], 0.7 * alpha);
          const a = this.r(0, 6.28), out = this.r(0.4, 2.2) * k, up = this.r(2, 4.8) * Math.sqrt(k) * (o.film ? 0.6 : 1);
          if (o.dir) s.vel(dx * up + this.sym(out) + ivx, dy * up + this.r(0, 1) + ivy, dz * up + this.sym(out) + ivz);
          else s.vel(Math.cos(a) * out + ivx, up + ivy, Math.sin(a) * out + ivz);
          s.mode = MODE.streak; s.tile = TILE.drop; s.size(this.r(0.04, 0.07) * Math.sqrt(k) * (o.film ? 0.5 : 1)); s.stretch = o.film ? 0.02 : 0.04;
          s.life = 1.5; s.gravity = 9.8; s.drag = 0.3; s.sheen = 1; s.floor = floor; s.hit = HIT.die; s.fadeIn = 0; s.fadeOut = 0.7;
          soft.spawn(s);
        }
        if (!o.film && (!stream || this.rand() < 0.3)) {
          const s = this.s.reset().at(at.x, base, at.z).color(c[0], c[1], c[2], 0.6 * alpha).size(0.6 * k, 1.4 * k);
          s.mode = MODE.upright; s.tile = TILE.crown; s.stretch = 0.8; s.life = 0.45; s.fadeIn = 0.1; s.fadeOut = 0.4; s.erode = 0.6;
          soft.spawn(s);
          if (!overWater.takes?.(at.x, base, at.z)) this.ring(at.x, base + 0.03, at.z, 1.6 * k, 0.9, 0.5 * alpha);
        }
        for (let i = o.film ? 0 : this.n(count / 8); i > 0; i--) {
          const s = this.puff(at.x + jit(0.2), base + 0.2 * k, at.z + jit(0.2), floor + 0.1, c, 0.16 * alpha); s.tile = TILE.wisp;
          s.vel((o.dir ? dx * 1.5 : this.sym(0.8)) + ivx, 1 + ivy, (o.dir ? dz * 1.5 : this.sym(0.8)) + ivz);
          s.size(0.4 * k, 1.3 * k); s.life = this.r(0.5, 0.9); s.gravity = 1.5; s.drag = 2.5;
          soft.spawn(s);
        }
        break;
      }
      case 'debris': {
        for (let i = 0; i < count; i++) {
          const glass = !o.rgb && this.rand() < (o.palette ? 0.15 : 0.35);
          const c = o.rgb ?? (glass ? GLASS : o.palette && this.rand() < 0.5 ? this.pick(o.palette) : this.pick(DEBRIS));
          const form = glass ? CHIP.shard : o.palette ? CHIP.panel : CHIP.chunk;
          const s = this.chip(at.x + jit(0.2), at.y, at.z + jit(0.2), floor, form, c, (glass ? this.r(0.02, 0.04) : (o.palette ? this.r(0.025, 0.055) : this.r(0.035, 0.1))) * k);
          const sp = this.r(2, 6.5) * Math.sqrt(k) * (o.power ?? 1);
          s.vel((dx * 0.8 + this.sym(0.8)) * sp + ivx, Math.abs(dy * 0.6 + this.r(0.2, 0.9)) * sp + ivy, (dz * 0.8 + this.sym(0.8)) * sp + ivz);
          chips.spawn(s);
        }
        break;
      }
      case 'leaves': {
        const pal = o.palette ?? this.leafPalette;
        for (let i = 0; i < count; i++) {
          const s = this.chip(at.x + jit(0.8), at.y + (rad === undefined ? jit(0.4) : this.sym(rad * 0.4)), at.z + jit(0.8), floor, CHIP.leaf, o.rgb ?? this.pick(pal), this.r(0.06, 0.1) * k);
          const sp = stream ? 0.3 : 9;
          s.vel(dx * sp * 0.5 + this.sym(sp) + ivx, dy * sp * 0.5 + this.sym(sp * 0.5) + ivy, dz * sp * 0.5 + this.sym(sp) + ivz);
          if (stream) s.rest = this.r(4, 8);
          chips.spawn(s);
        }
        break;
      }
      case 'confetti': {
        const pal = o.palette ?? CONFETTI;
        for (let i = 0; i < count; i++) {
          const s = this.chip(at.x + jit(0.15), at.y, at.z + jit(0.15), floor, CHIP.paper, o.rgb ?? this.pick(pal), this.r(0.035, 0.055) * k);
          const sp = (stream ? 12 : 30) * this.r(0.4, 1.15) * Math.sqrt(k), spread = o.dir ? 0.4 : 0.65;
          s.drag = this.r(5.5, 7.5); s.flutter = this.r(0.4, 0.9); s.wind = 0.5; s.life = 8;
          s.vel((dx + this.sym(spread)) * sp + ivx, (dy + this.sym(spread * 0.5)) * sp + ivy, (dz + this.sym(spread)) * sp + ivz);
          chips.spawn(s);
        }
        if (!stream && count >= 20) {
          for (let i = 0; i < 3; i++) {
            const s = this.puff(at.x, at.y, at.z, floor, C.steam, 0.22);
            s.vel(dx * 3 + this.sym(1) + ivx, dy * 3 + ivy, dz * 3 + this.sym(1) + ivz).size(0.3 * k, 1.2 * k); s.life = 0.8; s.drag = 3;
            soft.spawn(s);
          }
        }
        break;
      }
      case 'fire': {
        const c = o.rgb ?? C.fire;
        this.onFire(at, stream ? k : k * 2);
        for (let i = 0; i < count; i++) {
          const ox = jit(0.3), oz = jit(0.3);
          const s = this.s.reset().at(at.x + ox, at.y + (stream ? 0.1 : 0.3) * k, at.z + oz).color(c[0], c[1], c[2], 0.8 * alpha).to(0.9, 0.4, 0.25);
          const sp = (stream ? (o.rooted ? 0.7 : 1.3) : 4) * this.r(0.6, 1.4) * Math.sqrt(k), spread = stream ? 0.2 : 2.4;
          s.vel(dx * sp + this.sym(spread) - (stream ? ox : 0) + ivx, dy * sp + this.sym(spread * 0.4) + ivy, dz * sp + this.sym(spread) - (stream ? oz : 0) + ivz);
          s.tile = TILE.flame + ((this.rand() * 2) | 0); s.rot = this.sym(stream ? 0.25 : 3); s.spin = this.sym(stream ? 0.6 : 2);
          if (stream) { s.mode = MODE.upright; s.stretch = o.rooted ? 1.7 : 1.6; s.size(0.8 * k * this.r(0.7, 1.3) * Math.sqrt(this.boost), (o.rooted ? 0.5 : 0.4) * k); s.y -= (o.rooted ? 0.2 : 0.15) * k; }
          else { s.size(0.7 * k, 2.2 * k * this.r(0.7, 1.3)); s.delay = this.r(0, 0.15); }
          s.life = stream ? this.r(0.4, 0.8) : this.r(0.5, 1); s.glow = 2.6; s.drag = stream ? 1.2 : 3.5; s.gravity = o.rooted ? -1.6 : -3; s.wind = 0.35;
          s.fadeIn = o.rooted ? 0.1 : 0.2; s.fadeOut = 0.4; s.erode = o.rooted ? 0.6 : 0.7; s.flutter = 0.25;
          soft.spawn(s);
          if (this.rand() < 0.25) {
            const e = this.s.reset().at(at.x + jit(0.3), at.y + 0.3 * k, at.z + jit(0.3)).color(1, 0.45, 0.1).size(0.04 * k, 0.02);
            e.tile = TILE.glow; e.vel(this.sym(1) + ivx, this.r(1.5, 3.5), this.sym(1) + ivz); e.life = this.r(0.8, 1.8);
            e.glow = 6; e.flutter = 0.8; e.wind = 0.8; e.drag = 0.8; e.gravity = -1.5; e.fadeOut = 0.5;
            soft.spawn(e);
          }
        }
        if (!stream) {
          this.glow(at.x, at.y + 0.3, at.z, c, 3 * k, 0.35, 2.5);
          this.emit('smoke', { x: at.x, y: at.y + 0.8 * k, z: at.z }, { count: Math.ceil(count / 2), scale: k * 1.1, rgb: [0.06, 0.055, 0.05], floor, velocity: o.velocity });
        } else if (this.rand() < count * 0.15) {
          const s = this.s.reset().at(at.x, at.y + 0.4 * k, at.z).color(c[0], c[1] * 0.8, c[2], 0.25).size(2.6 * k);
          s.tile = TILE.glow; s.glow = 1.5; s.life = 0.5; s.fadeIn = 0.4; s.fadeOut = 0.4; s.vel(ivx, ivy, ivz);
          soft.spawn(s);
        }
        break;
      }
      default: {
        const never: never = kind;
        void never;
      }
    }
  }

  hit(at: V3, dir: V3, power: number) {
    const k = 0.6 + power * 0.6;
    this.glow(at.x, at.y, at.z, [1, 0.9, 0.7], 0.75 * k, 0.14, 2.2, TILE.flash);
    const n = Math.max(4, this.n(7 * this.density));
    this.spawned.dust += n;
    for (let i = 0; i < n; i++) {
      const s = this.puff(at.x, at.y, at.z, -1e4, [0.85, 0.83, 0.8], 0.55);
      s.hit = HIT.none;
      s.vel(dir.x * 1.5 + this.sym(2.4) * k, this.sym(2.2) * k, dir.z * 1.5 + this.sym(2.4) * k).size(0.15 * k, 0.5 * k);
      s.life = this.r(0.3, 0.5); s.drag = 6; s.fadeIn = 0.05; s.wind = 0;
      this.soft.spawn(s);
    }
    for (let i = 0; i < 6; i++) {
      const s = this.s.reset().at(at.x, at.y, at.z).color(1, 0.95, 0.85, 0.9).size(0.03, 0.01);
      s.vel(dir.x * 2 + this.sym(6), this.sym(6), dir.z * 2 + this.sym(6));
      s.mode = MODE.streak; s.tile = TILE.streak; s.stretch = 0.04; s.life = 0.16; s.drag = 5; s.glow = 2; s.fadeIn = 0;
      this.soft.spawn(s);
    }
  }
}
