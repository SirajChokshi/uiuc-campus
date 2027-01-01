import type { FxService } from '../fx/api.ts';
import type { GroundInfo, Rgb, Sprite, SpriteKind, SpritePort } from './api.ts';

export const WATER: Rgb = [0.72, 0.78, 0.84], MIST: Rgb = [0.7, 0.74, 0.78], HAZE: Rgb = [0.46, 0.44, 0.41];
const SPARK: Rgb = [1, 0.5, 0.16], ARC: Rgb = [0.6, 0.75, 1], EMBER: Rgb = [1, 0.62, 0.3];

const SOFT: Record<string, number> = { grass: 0.5, dirt: 1, ground: 1, earth: 1, soil: 1, mud: 1, gravel: 0.8, unpaved: 0.8, sand: 0.9, mulch: 0.4, woodchips: 0.4, bark: 0.4 };
export function plainGround(key = ''): GroundInfo {
  if (key === 'water') return { kind: 'water', dust: 0, color: WATER };
  if (key === 'grass') return { kind: 'soft', dust: 0.5, color: [0.36, 0.3, 0.21], bits: [0.1, 0.16, 0.04] };
  if (Object.hasOwn(SOFT, key)) return { kind: 'soft', dust: SOFT[key], color: [0.42, 0.34, 0.24], bits: [0.13, 0.09, 0.06] };
  return { kind: 'hard', dust: 0, color: HAZE };
}

export class Air {
  port: SpritePort | null = null;
  fx: FxService | undefined;
  readonly r: () => number;
  readonly density: number;
  wet = 0;
  private s: Sprite = { kind: 'dust', x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, size: 1, grow: 1, life: 1, color: HAZE, alpha: 1, floor: 0 };

  constructor(r: () => number, density: number) { this.r = r; this.density = density; }
  between(a: number, b: number) { return a + (b - a) * this.r(); }
  sym(a = 1) { return (this.r() * 2 - 1) * a; }
  n(x: number) { return Math.floor(Math.max(0, x) * this.density * (this.port?.load() ?? 1) + this.r()); }

  put(kind: SpriteKind, x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, grow: number, life: number, color: Rgb, alpha: number, floor: number) {
    const s = this.s;
    s.kind = kind; s.x = x; s.y = y; s.z = z; s.vx = vx; s.vy = vy; s.vz = vz; s.size = size; s.grow = grow; s.life = life; s.color = color; s.alpha = alpha; s.floor = floor;
    s.gravity = s.drag = s.wind = s.stretch = s.glow = s.delay = s.erode = undefined;
    return s;
  }
  go() { this.port?.spawn(this.s); }

  stir(g: GroundInfo, x: number, floor: number, z: number, vx: number, vz: number, k: number, wide: number, grit = 0, haze: Rgb = HAZE) {
    if (k <= 0.02) return;
    if (!this.port) {
      const kind = g.kind === 'water' || this.wet > 0.4 ? 'splash' : 'dust';
      this.fx?.burst(kind, { x, y: floor, z }, { count: Math.max(1, Math.round(3 + k * 6)), scale: 0.4 + k * 0.4, velocity: { x: vx * 0.4, y: 0, z: vz * 0.4 }, radius: wide });
      return;
    }
    if (g.kind === 'water') { this.splash(x, floor, z, 0.6 + k); return; }
    if (this.wet > 0.4 && g.kind !== 'snow') {
      const n = this.n(6 + k * 22);
      for (let i = 0; i < n; i++) { this.put('drop', x + this.sym(wide), floor + 0.05, z + this.sym(wide), vx * 0.4 + this.sym(2), this.between(1.2, 3), vz * 0.4 + this.sym(2), this.between(0.02, 0.035), 0.02, 0.8, WATER, 0.5, floor).stretch = 0.015; this.go(); }
      this.port.tally('splash', n);
      return;
    }
    const loose = g.dust > 0, amount = loose ? 0.5 + g.dust * 0.5 : 0.35 + grit * 0.5;
    const n = Math.max(1, this.n((3 + k * 9) * (0.6 + amount * 0.6))), size = 0.45 + k * 0.6, alpha = (loose ? 0.2 + g.dust * 0.16 : 0.1 + grit * 0.16) * (0.7 + k * 0.5);
    for (let i = 0; i < n; i++) {
      const a = this.r() * 6.283, out = this.between(0.8, 2.2) * (0.5 + k), f = this.between(0.2, 0.6);
      this.put('dust', x + this.sym(wide), floor + 0.15, z + this.sym(wide), Math.cos(a) * out + vx * f, this.between(0.3, 1.1) * (0.6 + k), Math.sin(a) * out + vz * f,
        0.5 * size * this.between(0.8, 1.2), 1.9 * size * this.between(0.8, 1.25), this.between(1, 2.2), loose ? g.color : haze, alpha, floor);
      this.go();
    }
    this.port.tally('dust', n);
  }

  cloud(x: number, y: number, z: number, floor: number, vx: number, vz: number, k: number, color: Rgb, wide = 0.4) {
    if (!this.port) return;
    const n = this.n(2 + k * 5);
    for (let i = 0; i < n; i++) {
      const s = this.put('dust', x + this.sym(wide), y + this.sym(0.3), z + this.sym(wide), vx * 0.5 + this.sym(1.6), this.between(-0.2, 1.4), vz * 0.5 + this.sym(1.6), 0.3, this.between(0.9, 1.5) * (0.6 + k * 0.6), this.between(0.6, 1.3), color, 0.14 + k * 0.1, floor);
      s.gravity = 0.4; this.go();
    }
    this.port.tally('dust', n);
  }

  splash(x: number, floor: number, z: number, k: number) {
    if (!this.port) { this.fx?.burst('splash', { x, y: floor, z }, { scale: k }); return; }
    const n = this.n(18 + k * 20);
    for (let i = 0; i < n; i++) {
      const a = this.r() * 6.283, o = this.between(0.5, 2.4) * k;
      this.put('drop', x, floor + 0.05, z, Math.cos(a) * o, this.between(2, 4.5) * Math.sqrt(k), Math.sin(a) * o, this.between(0.04, 0.07), 0.04, 1.5, WATER, 0.65, floor); this.go();
    }
    this.put('crown', x, floor, z, 0, 0, 0, 0.6 * k, 1.4 * k, 0.45, WATER, 0.55, floor); this.go();
    this.put('ripple', x, floor + 0.03, z, 0, 0, 0, 0.3 * k, 1.8 * k, 0.9, WATER, 0.45, floor); this.go();
    this.port.tally('splash', n);
  }

  sparks(x: number, y: number, z: number, floor: number, dx: number, dy: number, dz: number, vx: number, vz: number, count: number, power = 1) {
    const n = this.n(count);
    if (!this.port) { if (n > 0) this.fx?.burst('sparks', { x, y, z }, { count: n, dir: { x: dx, y: dy, z: dz }, velocity: { x: vx, y: 0, z: vz } }); return; }
    for (let i = 0; i < n; i++) {
      const sp = this.between(2.5, 7) * power, w = this.between(0.04, 0.055);
      const s = this.put('spark', x, y, z, (dx + this.sym(0.7)) * sp + vx, (dy + this.sym(0.6)) * sp, (dz + this.sym(0.7)) * sp + vz, w, w * 0.6, this.between(0.25, 0.8), SPARK, 1, floor);
      s.delay = this.between(0, 0.12); s.stretch = 0.04; this.go();
    }
    if (n > 0) this.port.tally('sparks', n);
  }

  arc(x: number, y: number, z: number, floor: number, k: number) {
    if (!this.port) { this.sparks(x, y, z, floor, 0, 1, 0, 0, 0, 10 * k); return; }
    this.put('flash', x, y, z, 0, 0, 0, 0.5 * (0.5 + k), 0.8 * (0.5 + k), 0.09, ARC, 1, floor); this.go();
    const n = this.n(8 + k * 16);
    for (let i = 0; i < n; i++) {
      const sp = this.between(2, 6), w = this.between(0.03, 0.045);
      this.put('spark', x, y, z, this.sym(1) * sp, this.between(0.2, 1.3) * sp, this.sym(1) * sp, w, w * 0.6, this.between(0.5, 1.3), EMBER, 1, floor); this.go();
    }
    this.port.tally('sparks', n);
  }
}
