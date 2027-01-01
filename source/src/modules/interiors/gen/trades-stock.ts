import { CATALOG, itemKind, knownKind, type ItemDef } from '../catalog.ts';
import type { FurnishOpts, Item } from '../furnish.ts';
import type { PRoom } from '../plan.ts';

export interface Piece { kind: string; src: string; def: ItemDef; w: number; h: number; d: number; model?: string }

function piece(kind: string, src: string, m: ReturnType<NonNullable<FurnishOpts['modelOf']>>): Piece {
  const def = m ? m.def : CATALOG[kind], [w, h, d] = def.size;
  return { kind, src, def, w, h, d, model: m?.key };
}

export class Palette {
  o: FurnishOpts; r: PRoom; via: Map<string, string>;
  constructor(o: FurnishOpts, r: PRoom, via: Map<string, string>) { this.o = o; this.r = r; this.via = via; }

  exact(kind: string, id: string, src = kind): Piece | null {
    const m = this.o.exact?.(id, kind) ?? this.o.modelOf?.(kind, id, this.r, 0);
    return m && m.key.split('|')[0] === id ? piece(kind, src, m) : null;
  }
  named(src: string, kind: string): Piece | null {
    if (!this.o.knows?.(src, this.r)) return null;
    const m = this.o.modelOf?.(kind, src, this.r, 0);
    return m ? piece(kind, src, m) : null;
  }
  get(k: string): Piece {
    const kind = knownKind(k) ?? itemKind(k) ?? 'crates', src = this.via.get(k) ?? k;
    return piece(kind, src, this.o.modelOf?.(kind, src, this.r, 0));
  }
  item(p: Piece): Item {
    const ceil = this.r.h, h = Math.min(p.h, ceil - 0.02), y = p.def.hang ? ceil - h : Math.min(p.def.y ?? 0, Math.max(0, ceil - h - 0.05));
    return { kind: p.kind, src: p.src, x: 0, z: 0, y, yaw: 0, w: p.w, h, d: p.d, solid: !p.def.ghost && h > 0.3 && y < 1 && !p.def.hang, tint: 0, room: this.r.i, seat: p.def.seat, model: p.model, parts: p.def.parts };
  }
}
