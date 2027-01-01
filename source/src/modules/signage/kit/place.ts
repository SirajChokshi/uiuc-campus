import { yawFromDir } from '../../../core/geo.ts';
import type { Survey } from '../api.ts';
import { depthOf, KIT_BUDGET, type Fixture, type Fixtures, type Pin, type Spot } from '../fixtures.ts';
import type { Frame, Paint } from '../mesh.ts';
import type { TurnedPane } from './authored.ts';
import type { Frontage } from '../layout.ts';
import { courseFit, laysCourse, SHOWCASE_BUDGET, showcase, spendOf } from './showcase.ts';
import { fitKit, materialWords, PARTS, sliceX, sliceY, slid, type Colors, type Fit, type PartType } from './spec.ts';

export type Spend = { copies: number; tris: number; models: Set<Fixture>; showcase?: Spend };
export const noSpend = (): Spend => ({ copies: 0, tris: 0, models: new Set() });


export interface Placed { fx: Fixture; fit: Fit; u0: number; v0: number; u1: number; v1: number; glass: { u0: number; v0: number; u1: number; v1: number; d: number;   yaw?: number }[] }
export interface Surface { paint: Paint; said?: string; fixed?: boolean;   like?: string[]; transom?: boolean;   bar?: number;   room?: number }

const hex = (p: Paint) => (typeof p.c === 'string' ? p.c : '#555555');

export class KitPlacer {
  colors: Colors = {};
  private course?: number;
  private list: Fixtures; private cost: (f: Fixture, lod: number) => number; private f: Frontage; private lod: number; private frame: Frame; private spots: Spot[]; private spend: Spend;
  constructor(lib: { list: Fixtures; cost: (f: Fixture, lod: number) => number }, f: Frontage, lod: number, frame: Frame, spots: Spot[], spend: Spend) {
    this.list = lib.list; this.cost = lib.cost; this.f = f; this.lod = lod; this.frame = frame; this.spots = spots; this.spend = spend;
  }

  afford(fx: Fixture, fit: Fit) {
    const t = this.cost(fx, this.lod), cap = (showcase(fx.entry) ? SHOWCASE_BUDGET : KIT_BUDGET)[this.lod ? 1 : 0], c = spendOf(this.spend, fx), n = fit.at.length;
    return t > 0 && (fx.oneOff || (c.copies + n <= cap.copies && c.tris + t * n <= cap.tris && (c.models.has(fx) || c.models.size < cap.models)));
  }

  put(type: PartType, u0: number, v0: number, u1: number, v1: number, s?: Surface): Placed | undefined {
    const got = this.list.part(this.f, type, u1 - u0, v1 - v0, { course: this.course, words: s && (s.like ?? materialWords(s.said, s.paint.surf)), fixed: s?.fixed, transom: s?.transom, bar: s?.bar, ok: (fx, fit) => (fx.oneOff || fx.kit!.h <= (s?.room ?? Infinity) + 0.02) && this.afford(fx, fit) });
    if (!got) return;
    if (this.course === undefined && v0 === 0 && laysCourse(type, got.fx.kit!)) this.course = got.fit.sy;
    const colors = s ? { ...this.colors, [PARTS[type].role]: hex(s.paint) } : this.colors;
    return this.emit(got.fx, got.fit, u0, v0, u1, v1, colors);
  }

  whole(pin: Pin | undefined, u: number | undefined, W: number, H: number, door: number): Placed | undefined {
    if (pin) {
      const k = pin.fx.kit!, fit = k.fit && fitKit(k, W, H, true);
      const c = u ?? W / 2, v = pin.lift ?? 0;
      return fit ? this.emit(pin.fx, fit, c - W / 2, v, c + W / 2, v + H) : this.emit(pin.fx, { at: [k.w / 2], sx: 1, sy: 1, err: 0 }, c - k.w / 2, v, c + k.w / 2, v + k.h);
    }
    const got = this.list.part(this.f, 'storefront', W, H, { ok: (fx, fit) => this.afford(fx, fit) && (fx.kit!.doorX === undefined || door < 0 || Math.abs(W / 2 - sliceX(fx.kit, fx.kit!.doorX, fit.sx) - door) <= 0.8) });
    return got && this.emit(got.fx, got.fit, 0, 0, W, H);
  }

  private emit(fx: Fixture, fit: Fit, u0: number, v0: number, u1: number, v1: number, colors = this.colors): Placed {
    if (fx.kit!.type === 'sill') { v1 = v0; v0 -= fx.kit!.h; }
    const k = fx.kit!, F = this.frame;
    if (!fx.oneOff) { const c = spendOf(this.spend, fx); c.copies += fit.at.length; c.tris += this.cost(fx, this.lod) * fit.at.length; c.models.add(fx); }
    const out: Placed = { fx, fit, u0, v0, u1, v1, glass: [] };
    for (const a of fit.at) {
      const u = u0 + a;
      this.spots.push({ fx, x: F.x(u, 0), y: F.oy + v0, z: F.z(u, 0), yaw: yawFromDir(F.nx, F.nz), scale: [fit.sx, fit.sy, 1], tint: colors[PARTS[k.type].role], colors, owner: this.f.index, far: this.lod > 0, ...(fit.slide && { slide: fit.slide }) });
      for (const g of k.glass as TurnedPane[]) {
        const x0 = -sliceX(k, g.center[0] + g.size[0] / 2, fit.sx), x1 = -sliceX(k, g.center[0] - g.size[0] / 2, fit.sx);
        const y0 = heightIn(out, g.center[1] - g.size[1] / 2), y1 = heightIn(out, g.center[1] + g.size[1] / 2);
        if (g.yaw) { const c = u - sliceX(k, g.center[0], fit.sx); out.glass.push({ u0: c - g.size[0] / 2, u1: c + g.size[0] / 2, v0: v0 + y0, v1: v0 + y1, d: -g.center[2], yaw: g.yaw }); continue; }
        out.glass.push({ u0: Math.max(u0, u + x0), u1: Math.min(u1, u + x1), v0: v0 + y0, v1: v0 + y1, d: -g.center[2] });
      }
    }
    return out;
  }
}

export const heightIn = (p: Placed, y: number) => slid(p.fx.kit!, p.fit.sy, sliceY(p.fx.kit, y, p.fit.sy), p.fit.slide);
export const paneAt = (p: Placed, u: number) => p.glass.filter((g) => !g.yaw && g.u0 < u && g.u1 > u).sort((a, b) => (b.u1 - b.u0) * (b.v1 - b.v0) - (a.u1 - a.u0) * (a.v1 - a.v0))[0];
export const faceOf = (p: Placed, dflt?: number) => p.fx.kit!.faceDepth ?? dflt ?? depthOf(p.fx);
export const glassOf = (p: Placed) => (p.glass.length ? Math.max(...p.glass.map((g) => g.d)) : depthOf(p.fx));
