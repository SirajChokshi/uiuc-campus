import type { V3 } from '../../../core/physics.ts';
import type { Ctx, GameEvents, Quality } from '../../../core/types.ts';
import type { FxOpts } from '../../fx/api.ts';
import type { Rgb, SpritePort } from '../../propfx/api.ts';
import { FLOORS, type Ground } from '../agility/feel-ground.ts';

const SHARE: Record<Quality, number> = { low: 0.6, medium: 0.8, high: 1, ultra: 1.2 };
const TAU = Math.PI * 2;

const linear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const tints = new Map<string, Rgb>();
function tint(hex: string): Rgb {
  let t = tints.get(hex);
  if (!t) { const n = parseInt(hex.slice(1), 16); tints.set(hex, (t = [linear((n >> 16) / 255), linear(((n >> 8) & 255) / 255), linear((n & 255) / 255)])); }
  return t;
}

export function soaked(ctx: Ctx, p: V3) {
  const env = ctx.services.env;
  return (env?.wetness || 0) > 0.4 && !env?.sheltered?.(p.x, p.y + 0.5, p.z);
}

export class Plume {
  private ctx: Ctx;
  private rng: () => number;
  private port: SpritePort | null | undefined;
  private share: number;
  constructor(ctx: Ctx) { this.ctx = ctx; this.rng = ctx.rng('stir'); this.share = SHARE[ctx.config?.quality] ?? 1; }

  private r(a: number, b: number) { return a + (b - a) * this.rng(); }

  kick(g: Ground, p: V3, k: number, vx: number, vz: number, big: boolean, take: (n: number) => number): boolean {
    if (this.port === undefined) {
      const link: GameEvents['propfx:link'] = {};
      this.ctx.events?.emit('propfx:link', link);
      this.port = link.sprites?.ground ? link.sprites : null;
    }
    const S = this.port, fx = this.ctx.services.fx, f = FLOORS[g];
    if (!S || !fx) return false;
    if (!f.dust && !f.bits) return true;
    const under = S.ground(p.x, p.z, p.y), real = under.kind === 'soft' || under.kind === 'snow';
    if (under.kind === 'turf' || (g !== 'snow' && soaked(this.ctx, p))) return true;
    const sp = Math.hypot(vx, vz), dx = sp > 0.3 ? vx / sp : 0, dz = sp > 0.3 ? vz / sp : 0;
    const carry = Math.min(sp, 10) * 0.35, loose = f.dusty >= 0.8;

    if (f.dust && (big || loose || (g === 'paving' && k > 0.6))) {
      const want = (big ? (loose ? 6 + k * 4 : 4 + k * 3) : loose ? 2 + k * 1.5 : 1.5) * this.share * S.load();
      const n = take(Math.max(1, Math.floor(want + this.rng())));
      const base = real && under.dust >= 0.5 ? under.color : tint(f.dust);
      const alpha = (loose ? 0.3 : g === 'grass' ? 0.14 : 0.2) * (0.7 + k * 0.5) * (big ? 1.15 : 0.85);
      const size = (big ? 0.9 : 0.65) * (0.75 + k * 0.4) * (loose ? 1.15 : 0.9), turn = this.r(0, TAU);
      for (let i = 0; i < n; i++) {
        const a = turn + (i / n) * TAU + this.r(-0.3, 0.3), side = i % 2 ? 1 : -1;
        let ox = Math.cos(a), oz = Math.sin(a);
        if (!big && sp > 0.3) { const w = this.r(0.5, 1); ox = -dz * side * w + dx * this.r(-0.2, 0.6); oz = dx * side * w + dz * this.r(-0.2, 0.6); }
        const out = (big ? 1.6 + k * 2.2 : 0.7 + k * 1.1) * this.r(0.6, 1.2), off = this.r(0.1, big ? 0.45 : 0.25), v = this.r(0.92, 1.06);
        const grow = size * this.r(0.9, 1.5);
        S.spawn({
          kind: 'dust', x: p.x + ox * off, y: p.y + 0.08, z: p.z + oz * off,
          vx: ox * out + dx * carry, vy: this.r(0.05, 0.35) * (0.6 + k), vz: oz * out + dz * carry,
          size: size * this.r(0.3, 0.45), grow, life: (loose ? this.r(0.9, 1.6) : this.r(0.55, 0.95)) * (big ? 1.15 : 1),
          color: [base[0] * v, base[1] * v, base[2] * v], alpha: alpha * this.r(0.75, 1.15), floor: p.y,
          drag: 3, gravity: -0.08, wind: 0.5, erode: 0.75,
        });
      }
      if (n) S.tally('dust', n);
    }

    if (f.bits) {
      if (real && fx.accent) {
        const ways = big ? 2 : 1;
        const got = Math.floor(take(ways * 4) / 4);
        for (let i = 0; i < got; i++) {
          const a = this.r(0, TAU), s = i ? -1 : 1, ax = dx + (big ? -dz * s : 0), az = dz + (big ? dx * s : 0);
          fx.accent('scuff', p, { strength: big ? 0.5 + k * 0.5 : k * 0.6, dir: sp > 0.3 ? { x: ax, y: 0, z: az } : { x: Math.cos(a), y: 0, z: Math.sin(a) } });
        }
      } else {
        const n = take(Math.round((big ? 4 : 1) + k * 2));
        const o: FxOpts & { power: number; floor: number } = { count: n, color: f.bits, scale: 0.4, power: 0.4, floor: p.y, radius: 0.2, dir: { x: dx, y: 0.6, z: dz }, velocity: { x: dx * carry, y: 0, z: dz * carry } };
        if (n) fx.burst('debris', { x: p.x, y: p.y + 0.05, z: p.z }, o);
      }
    }
    return true;
  }
}
