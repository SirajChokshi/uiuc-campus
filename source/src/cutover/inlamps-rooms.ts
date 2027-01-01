import { inPolygon } from '../core/geo.ts';
import type { Ctx } from '../core/types.ts';
import type { Any } from './api.ts';



interface At { x: number; y: number; z: number }

const SLACK = 0.5;

export class RoomLamps {
  private ctx: Ctx;
  private env: Any;
  private seen = new WeakMap<At, { of: unknown; inside: boolean }>();
  private of: unknown = null;
  private y0 = 0;
  private y1 = 0;
  private key: object = {};
  private test: ((l: At) => boolean) | null = null;

  constructor(ctx: Ctx, env: Any) { this.ctx = ctx; this.env = env; }

  look() {
    const env = this.env, room = env.host?.room, I: Any = this.ctx.services.interiors;
    this.test = null;
    if (!room || typeof room.contains !== 'function') return;
    const state = I?.inside ?? null, floor = state ? I.floor : null;
    if (env.open || floor?.group?.userData?.open === true) return;
    const occupied = !!env.indoors || !!state;
    const ahead = !occupied && !!env.within && !!room.on?.value;
    if (!occupied && !ahead) return;
    const polys = room.on?.value ? room.polys : null, shell = state?.building?.polygon;
    const lo = floor ? floor.floorY - SLACK : Infinity, hi = floor ? floor.floorY + floor.height + SLACK : -Infinity;
    if (polys?.length) {
      const y0 = Math.min(lo, room.span.value.x), y1 = Math.max(hi, room.span.value.y);
      this.use(polys, y0, y1);
      this.test = (l) => room.contains(l.x, l.y, l.z, y0, y1);
    } else if (shell?.[0]?.length > 2 && floor) {
      this.use(shell, lo, hi);
      this.test = (l) => l.y >= lo && l.y <= hi && inPolygon(shell, l.x, l.z);
    }
  }

  private use(of: unknown, y0: number, y1: number) {
    if (of === this.of && y0 === this.y0 && y1 === this.y1) return;
    this.of = of; this.y0 = y0; this.y1 = y1; this.key = {};
  }

  has(l: At): boolean {
    if (!this.test) return false;
    let s = this.seen.get(l);
    if (!s || s.of !== this.key) this.seen.set(l, (s = { of: this.key, inside: this.test(l) }));
    return s.inside;
  }
}
