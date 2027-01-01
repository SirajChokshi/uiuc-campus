import type * as THREE from 'three/webgpu';
import type { AssetEntry } from '../../core/assets.ts';
import type { Polygon } from '../../core/data.ts';
import { inPolygon } from '../../core/geo.ts';
import type { Ctx } from '../../core/types.ts';
import type { WindowView } from '../render/api.ts';
import type { EstateSpec, Storey } from './estate.ts';
import { toWorld2 } from './fit.ts';
import { obj } from './meta.ts';

const CLEAR = 0.04;
const VEIL = 3.5;
const sheen = new WeakMap<THREE.Material, number>();
export const sheenOf = (m: THREE.Material) => sheen.get(m) ?? 1;

export function viewScale(extra: unknown) {
  const v = obj(obj(extra).bakedLight).windowView;
  return typeof v === 'number' && Number.isFinite(v) ? Math.min(2, Math.max(0, v)) : 1;
}

export function viewOf(es: Pick<EstateSpec, 'origin' | 'yaw' | 'floors' | 'rooms' | 'stairs'>, i: number): WindowView {
  const F = { x: es.origin[0], z: es.origin[2], yaw: es.yaw, w: 0, d: 0 };
  const world = (p: Polygon): Polygon => p.map((r) => r.map(([x, z]) => toWorld2(F, x, z)));
  const span = (f: Storey) => ({
    rooms: [
      ...es.rooms.filter((r) => r.level === f.level).map((r) => world(r.poly)),
      ...es.stairs.filter((s) => s.from === f.level || s.to === f.level).map(({ rect: [a, b, c, d] }) => world([[[a, b], [c, b], [c, d], [a, d]]])),
    ],
    bottom: es.origin[1] + f.y, top: es.origin[1] + f.y + f.h,
  });
  return { ...span(es.floors[i]), near: [es.floors[i - 1], es.floors[i + 1]].filter((f) => f).map(span).filter((s) => s.rooms.length) };
}

const outer = (es: EstateSpec, f: Storey, [x, , z]: number[]) =>
  [[1, 1], [1, -1], [-1, 1], [-1, -1]].some(([a, b]) => !es.rooms.some((r) => r.level === f.level && inPolygon(r.poly, x + a, z + b)));

export class HomeView {
  private scale: number;
  private ctx: Ctx; private es: EstateSpec;
  private views = new Map<Storey, WindowView>();
  private glass = new Map<THREE.Material, number>();
  private clear = 0;
  private held = false;

  constructor(ctx: Ctx, e: AssetEntry, es: EstateSpec) { this.ctx = ctx; this.es = es; this.scale = viewScale(e.extra); }

  pane(m: THREE.Material, o: { indoor: boolean; shell: boolean; hinge?: number[] }) {
    if (this.glass.has(m)) return;
    const f = o.hinge && [...this.es.floors].reverse().find((q) => o.hinge![1] > q.y - 0.15);
    if (!o.indoor || o.shell || (f && outer(this.es, f, o.hinge!))) this.glass.set(m, m.opacity);
  }

  ahead(s: Storey) {
    const env = this.ctx.services.env as (typeof this.ctx.services.env & { host?: { shared?: { windowView?: { ahead?(v: WindowView): boolean } } } }) | undefined;
    if (!env?.showWindowView || this.scale <= 0) return false;
    let v = this.views.get(s);
    if (!v) this.views.set(s, (v = viewOf(this.es, this.es.floors.indexOf(s))));
    return !!env.host?.shared?.windowView?.ahead?.(v);
  }

  update(s: Storey | null) {
    const env = this.ctx.services.env;
    if (!env?.showWindowView || this.scale <= 0) return;
    let v: WindowView | null = null;
    if (s) { v = this.views.get(s) ?? viewOf(this.es, this.es.floors.indexOf(s)); this.views.set(s, v); }
    else if (!this.held) return;
    this.held = !!s;
    const k = env.showWindowView(v, this.scale);
    this.held ||= k > 0;
    this.uncover(k);
  }

  private uncover(k: number) {
    if (k === this.clear) return;
    this.clear = k;
    for (const [m, a] of this.glass) { m.opacity = a + (Math.min(a, CLEAR) - a) * k; sheen.set(m, 2 ** (-VEIL * k)); }
  }

  dispose() { if (this.held) this.ctx.services.env?.showWindowView?.(null); this.held = false; this.uncover(0); this.glass.clear(); }
}
