import type { Building } from '../core/data.ts';
import { boundsOf } from '../core/geo.ts';
import { PROPS, heldIn, roomsIn } from '../core/intrusion.ts';
import type { Ctx } from '../core/types.ts';
import { vacancyOf, type Free } from '../core/vacancy.ts';
import type { Any } from './api.ts';
import { hider, propKey } from './hide.ts';
import type { Seen } from './inlook-side.ts';



const AGAIN = 1.5;
const AROUND = 20;
const WIDEST = 8;
const STAYS = new Set(['manhole', 'utility_pole']);

export function leaves(v: Free, x: number, y: number, z: number, w: number, h: number, d: number, yaw = 0) {
  if (Math.max(w, h, d) > WIDEST) return false;
  return !!heldIn(v)?.holds(x, y, z, Math.max(1, h)) || !!roomsIn(v)?.intrudes(PROPS, x, y, z, w, Math.max(0.5, h), d, yaw);
}

export class Clearing {
  readonly stats = { hidden: 0 };
  private ctx: Ctx;
  private mine = new Set<string>();
  private asked = new Set<string>();
  private of: Seen | null = null;
  private free: Free | null = null;
  private wait = 0;
  private stale = false;

  constructor(ctx: Ctx) {
    this.ctx = ctx;
    const G = (ctx.services as Any).signage, was = G?.setHidden;
    if (typeof was === 'function') G.setHidden = (id: string, on: boolean) => {
      if (on) this.asked.add(id); else this.asked.delete(id);
      this.stale = true;
      return was.call(G, id, on);
    };
  }

  tick(dt: number, st: Seen | null) {
    if (!st && !this.of && !this.mine.size) { this.stale = false; return; }
    const free = !st ? null : st.real ? vacancyOf(this.ctx).now : this.of?.building.id === st.building.id ? this.free : null;
    this.wait -= dt;
    if (st === this.of && free === this.free && !this.stale && (this.wait > 0 || !st)) return;
    this.of = st; this.free = free; this.stale = false; this.wait = AGAIN;
    const E = hider();
    if (!E?.hiding) return;
    const want = st ? this.find(st.building, st.ids, free) : new Set<string>();
    for (const k of this.mine) if (!want.has(k)) { E.hide(k, false); this.mine.delete(k); }
    for (const k of want) {
      if (this.mine.has(k) || !E.hiding.has(k) || E.hiding.gone(k)) continue;
      E.hide(k, true); this.mine.add(k);
    }
    this.stats.hidden = this.mine.size;
  }

  private find(b: Building, gone: Set<string>, free: Free | null) {
    const S: Any = this.ctx.services, H = hider()!.hiding!, out = new Set<string>();
    const ids = new Set<string>([...gone, ...this.asked]);
    const B = boundsOf(b.polygon[0]), cx = (B.minX + B.maxX) / 2, cz = (B.minZ + B.maxZ) / 2;
    const r = Math.min(250, Math.hypot(B.maxX - B.minX, B.maxZ - B.minZ) / 2 + AROUND);
    const G = S.signage;
    if ([...ids].some((id) => G?.forBuilding?.(id)?.length)) {
      for (const o of (G.loose?.(cx, cz, r) ?? []) as Any[]) if (o.key && ids.has(G.get(o.id)?.buildingId)) out.add(o.key);
    }
    if (!free) return out;
    const q = free.box, x = (q[0] + q[3]) / 2, z = (q[2] + q[5]) / 2, reach = Math.min(250, Math.hypot(q[3] - q[0], q[5] - q[2]) / 2 + 4);
    const near = (px: number, pz: number) => px > q[0] - 4 && px < q[3] + 4 && pz > q[2] - 4 && pz < q[5] + 4;
    for (const o of (S.streetlife?.loose?.(x, z, reach) ?? []) as Any[]) if (o.key && near(o.x, o.z) && leaves(free, o.x, o.y, o.z, o.w, o.h, o.d, o.yaw)) out.add(o.key);
    for (const o of (G?.loose?.(x, z, reach) ?? []) as Any[]) if (o.key && near(o.x, o.z) && leaves(free, o.x, o.y, o.z, o.half[0] * 2, o.half[1] * 2, o.half[2] * 2, o.yaw)) out.add(o.key);
    for (const p of (S.world?.breakables?.near?.(x, z, reach) ?? []) as Any[]) {
      if (!near(p.x, p.z) || STAYS.has(p.kind) || p.down || p.span) continue;
      const k = propKey(p);
      if (!H.has(k)) continue;
      const e = H.bounds(k, p.x, p.y, p.z, p.yaw ?? 0);
      if (e && leaves(free, p.x, p.y, p.z, e[3] - e[0], e[4], e[5] - e[2], p.yaw ?? 0)) out.add(k);
    }
    return out;
  }
}
