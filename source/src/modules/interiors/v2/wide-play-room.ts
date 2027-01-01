import type { XZ } from '../../../core/data.ts';
import type { Item } from '../furnish.ts';
import type { PRoom } from '../plan.ts';
import type { Floor } from './pass.ts';
import { foot, Room, type Made, type Piece } from './tpl-f-kit.ts';
import type { Fill, Shape } from './tpl-f-shapes.ts';
import { PROPS, propSrc, type Prop } from './wide-play-props.ts';

const memo = new WeakMap<Floor, Map<string, Made | null>>();

export const nameOf = (i: Item) => `${i.kind} ${i.src ?? ''} ${i.model ?? ''} ${(i as { fix?: string }).fix ?? ''}`;
export const count = (l: Item[], re: RegExp) => { let n = 0; for (const i of l) if (re.test(nameOf(i))) n++; return n; };
export const seatsIn = (l: Item[]) => l.reduce((n, i) => n + (i.kind === 'pew' || i.kind === 'seat_row' ? Math.round(i.w / 0.58) : i.seat || i.src === propSrc('stool') ? 1 : 0), 0);
export const standing = (l: Item[]) => l.filter((i) => i.y < 0.3 && i.h > 0.3);
export const coverOf = (l: Item[], area: number) => standing(l).reduce((s, i) => s + i.w * i.d, 0) / Math.max(1, area);
export const wordsOf = (f: Floor, r: PRoom) => {
  const t = r.src.tenant ? f.tenant(r.src.tenant) : undefined;
  return `${r.src.name ?? ''} ${r.src.use ?? ''} ${t ? `${t.name} ${t.subcategory ?? ''}` : r.src.tenant ?? ''}`.toLowerCase();
};
export const recorded = (r: PRoom, re: RegExp) => Array.isArray(r.src.furnishings) && r.src.furnishings.some((q) => re.test(q?.item ?? ''));

const LIGHTER: Partial<Record<Piece, [string, string, number?]>> = {
  couch: ['sc_dorm_lounge_sofa', 'sofa'], sofa: ['sc_dorm_lounge_sofa', 'sofa'], lounge: ['sc_dorm_lounge_armchair', 'armchair'],
  cabinet: ['acad_storage_cabinet', 'cabinet'],
};

export class Space extends Room {
  kept: Item[] = [];
  inset = 0;

  override get(k: Piece, s = 1): Made | null {
    if (k === 'stool') return this.prop('stool');
    if (k === 'serverRack') return this.prop('rack');
    if (k === 'bigTable') return super.get('longTable', s);
    const l = LIGHTER[k];
    return (l && s === 1 && this.model(...l)) || super.get(k, s);
  }

  override shape(s: Shape, fill: Fill = {}, size?: [number, number, number]): Made {
    return (s === 'cabinet' && this.get('cabinet')) || super.shape(s, fill, size);
  }

  override put(it: Made | Piece | null, p: XZ, n: XZ, o: { gap?: number; edge?: number } = {}) {
    if (this.inset && it && typeof it !== 'string' && it.src === 'tpl-f:easel' && !this.inside(foot({ x: p[0], z: p[1], w: it.w, d: it.d, yaw: 0 }), this.inset)) return null;
    return super.put(it, p, n, o);
  }

  override anywhere(it: Piece | Made | null, n: XZ = this.n, gap = 1, edge = 1) {
    if (it && typeof it !== 'string' && it.src === 'tpl-f:easel' && this.r.area > 50) {
      if (this.items.filter((i) => i.src === 'tpl-f:easel').length >= Math.max(4, this.r.area / 14)) return null;
      return super.anywhere(it, n, Math.max(gap, 0.9), Math.max(edge, 1.6));
    }
    return super.anywhere(it, n, gap, edge);
  }

  model(id: string, kind = 'custom', top?: number): Made | null {
    let m = memo.get(this.f);
    if (!m) memo.set(this.f, (m = new Map()));
    const key = `${id}|${kind}`;
    let it = m.get(key);
    if (it === undefined) {
      const c = this.f.exact(`furn_${id}`, kind);
      it = null;
      if (c) {
        const [w, h, d] = c.def.size, y = c.def.y ?? 0;
        it = { kind, src: id, x: 0, z: 0, y, yaw: 0, w, h, d, solid: !c.def.ghost && h > 0.3 && y < 1, tint: 0, room: 0, seat: c.def.seat, model: c.key, top: top ?? h };
      }
      m.set(key, it);
    }
    return it;
  }

  prop(p: Prop, size?: [number, number, number]): Made {
    const [w0, h0, d0, solid] = PROPS[p], [w, h, d] = size ?? [w0, h0, d0];
    return { kind: 'custom', src: propSrc(p), x: 0, z: 0, y: 0, yaw: 0, w, h, d, solid: !!solid, tint: (this.seed % 97) + this.items.length, room: 0, top: h };
  }

  adopt(items: Item[]) {
    this.kept = items;
    for (const i of items) {
      if (i.h < 0.05) continue;
      const q = foot(i);
      if (i.y < 0.3) { this.take(q, i.y + i.h); continue; }
      if (i.y > 2.8 || i.d > 0.4) continue;
      for (const s of this.sides) {
        const t = this.along(s, [i.x, i.z]), p = s.at(t);
        if (t > 0 && t < s.len && Math.hypot(p[0] - i.x, p[1] - i.z) < 0.5) { this.mark(s, t, i.w / 2, i.y, i.y + i.h); break; }
      }
    }
  }

  onto(host: Made | null, m: Made, a = 0, b = 0, turn = 0) {
    if (!host) return null;
    const fx = -Math.sin(host.yaw), fz = -Math.cos(host.yaw);
    const out: Item = { ...m, x: host.x + fx * b + fz * a, z: host.z + fz * b - fx * a, y: host.y + (host.top ?? host.h), yaw: host.yaw + turn, solid: false, room: this.r.i };
    delete (out as Made).top;
    this.items.push(out);
    return out;
  }

  facing(m: Made | Piece | null, u: number, v: number, tu: number, tv: number, reach = 1, gap = 0.1) {
    const l = Math.hypot(tu - u, tv - v) || 1;
    return this.near(m, u, v, (tu - u) / l, (tv - v) / l, reach, gap);
  }

  uv(i: Item): XZ { return this.UV([i.x, i.z]); }
  all() { return this.kept.length ? [...this.kept, ...this.items] : this.items; }
}
