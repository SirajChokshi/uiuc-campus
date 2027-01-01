import type * as THREE from 'three/webgpu';
import type { Ctx } from '../core/types.ts';
import { meterPlace } from '../modules/render/features/grade/authored.ts';
import { placeOf } from '../modules/render/features/herolight/place.ts';
import type { Any } from './api.ts';
import { along, type Opening } from './door-geom.ts';
import { rootsOf } from './doorview-hold.ts';
import { Crossing, shownAt, weightAt } from './doorview-tone.ts';


export interface Exposure {
  nominal: number; want: number; weight: number;
  outdoor: boolean;
}

export class Exposer {
  private ctx: Ctx;
  private env: Any;
  private cross = new Crossing();
  private view: WeakRef<object> | null = null;
  private last = 0;
  private tex: THREE.Texture | null = null;
  private of: Any = null;
  private place: { of: WeakRef<object> | null; scale: number | null } = { of: null, scale: null };
  readonly now: Exposure = { nominal: 0, want: 0, weight: 0, outdoor: true };

  constructor(ctx: Ctx) { this.ctx = ctx; this.env = ctx.services.env; }

  texel(): THREE.Texture | null {
    const X = this.env.host?.shared?.exposure;
    if (X !== this.of) {
      this.of = X; this.tex = null;
      X?.ev?.traverse?.((n: Any) => { if (n.isPassTextureNode && n.value) this.tex = n.value; });
    }
    return this.tex;
  }

  private scaleOf(v: Any, d: Opening): number | null {
    const s = v.spec, I: Any = this.ctx.services.interiors, held = this.env.host?.shared?.herolight?.place?.();
    if (held) return held.scale;
    const o = s.occupy && s.occupy !== true ? s.occupy : null, given = o?.heroGrade ?? o?.grade;
    if (given) return placeOf(given).scale;
    if (I?.inside && I.heroGrade) return placeOf(I.heroGrade).scale;
    if (this.place.of?.deref() === v) return this.place.scale;
    let g: Any = null;
    const all = I?.heroes;
    if (typeof all?.values === 'function') for (const root of rootsOf(s.interior)) {
      for (const h of all.values()) {
        if (h.got?.group !== root) continue;
        const x = d.x - d.nx, z = d.z - d.nz, y = d.y - d.hh;
        const l = h.spec.levels.find((q: Any) => Math.abs(q.y - y) < 1.5) ?? h.spec.levels[0];
        const r = l.rooms.find((q: Any) => x >= q.box.x0 && x <= q.box.x1 && z >= q.box.z0 && z <= q.box.z1) ?? l.rooms[0] ?? null;
        const was = h.here;
        try { h.here = was ?? { l, r }; g = h.grade; } catch { g = null; } finally { h.here = was; }
        break;
      }
      if (g) break;
    }
    this.place = { of: new WeakRef(v), scale: g ? placeOf(g).scale : null };
    return this.place.scale;
  }

  frame(v: Any, d: Opening): Exposure | null {
    const env = this.env, h = env.host, X = h?.shared?.exposure;
    if (typeof X?.nominal !== 'function') return null;
    const inside = !!(this.ctx.services as Any).interiors?.inside, t = this.ctx.time, N = this.now;
    if (this.view?.deref() !== v) { if (!this.view || t - this.last > 1) this.cross.jump(inside); this.view = new WeakRef(v); this.last = t; }
    this.cross.step(inside, t - this.last); this.last = t;
    const k = this.cross.k, st = h.state, scale = this.scaleOf(v, d);
    N.nominal = Math.log2(X.nominal()); N.outdoor = !st?.indoors; N.weight = 0; N.want = N.nominal;
    if (scale !== null) {
      const p = this.ctx.services.player?.position, depth = p ? along(d, p.x, p.z) + Math.max(0, d.deep ?? 0) : 3;
      N.want = meterPlace({ scale, bias: 0, adapt: null, sky: 0, daylight: 1 }).base + shownAt(env.sunDirection?.y ?? 0.5, st?.deck ?? 0, depth, k);
      N.weight = weightAt(k);
    }
    return N;
  }
}

export function fillTone(T: Float32Array, e: Exposure, scale: number) {
  T.set([e.nominal, e.want, e.weight, scale, 0, e.outdoor ? 1 : 0, 0, 0]);
}
