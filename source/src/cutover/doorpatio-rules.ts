
import { EVERYTHING, PROPS, Rooms, type Cell } from '../core/intrusion.ts';
import { Free, intrudes, type FreeVolume } from '../core/vacancy.ts';

export const Kind = { Stay: 0, Prop: 1, Fixed: 2, Clutter: 3, Tree: 4, Plant: 5, Ivy: 6, Lawn: 7 } as const;
export type Kind = (typeof Kind)[keyof typeof Kind];
export const Cut = { None: 0, Ground: 1, Fence: 2, Thing: 3, Growth: 4 } as const;
export type Cut = (typeof Cut)[keyof typeof Cut];

export interface Thing { x: number; y: number; z: number; cx: number; cz: number; foot: number; w: number; h: number; d: number; yaw: number; model: number; key: string }

const WIDEST = 8, EDGE = 0.3, WALL = 0.1;
const STAYS = /manhole|utility_pole|power_pole|signal|grate|drain/;
const FIXED = /^prop_(local|site|wquad|quad|ctown|art|gis|mural|wall|sign_wall)/;
const CLUTTER = /^prop_sl_/;

export type Role = 'ground' | 'shell' | 'front' | 'furn' | 'trees' | 'detail' | 'other';

export function roleOf(L: { name?: string; ground?: unknown; bldg?: unknown; trees?: unknown; plants?: unknown; detail?: unknown }): Role {
  const n = L.name ?? '';
  if (L.ground || /road|ground/.test(n)) return 'ground';
  if (L.bldg || /facade|bldg|hero|dayfront/.test(n)) return 'shell';
  if (/sign/.test(n)) return 'front';
  if (L.trees || L.plants || /tree|plant|flora/.test(n)) return 'trees';
  if (L.detail || /detail/.test(n)) return 'detail';
  if (/furn|prop/.test(n)) return 'furn';
  return 'other';
}

export function kindOf(role: Role, name = '', r = 1): Kind {
  switch (role) {
    case 'trees': return /ivy/.test(name) ? Kind.Ivy : /^u_|tree/.test(name) || (r > 4 && !/bed|drift|hedge/.test(name)) ? Kind.Tree : Kind.Plant;
    case 'detail': return /lawn|tuft|crack|weed|clover|dandelion|plantain|grass|leaf|moss|litter/.test(name) ? Kind.Lawn : Kind.Clutter;
    case 'furn': return STAYS.test(name) ? Kind.Stay : CLUTTER.test(name) ? Kind.Clutter : FIXED.test(name) ? Kind.Fixed : Kind.Prop;
    case 'front': return Kind.Clutter;
    default: return Kind.Stay;
  }
}

export function cutOf(role: Role, material = '', keyed = false): Cut {
  if (keyed) return Cut.None;
  switch (role) {
    case 'ground': return /^(trails\.solid|trails\.wire|wire|mesh|solid\.(metal|wood))/.test(material) ? Cut.Fence : Cut.Ground;
    case 'furn': case 'front': return Cut.Thing;
    case 'trees': return Cut.Growth;
    default: return Cut.None;
  }
}

const RING = Array.from({ length: 12 }, (_, i) => [Math.cos((i * Math.PI) / 6), Math.sin((i * Math.PI) / 6)]);

export class Clear {
  readonly held: Free | null;
  readonly rooms: Rooms | null;
  readonly all: Free | null;

  constructor(cells: readonly Cell[], held: readonly FreeVolume[]) {
    this.held = held.length ? new Free([...held]) : null;
    this.rooms = cells.some((c) => c.keeps !== EVERYTHING) ? new Rooms(cells, this.held) : null;
    this.all = this.rooms ?? this.held;
  }

  takes(kind: Kind, t: Thing, dug?: (x: number, y: number, z: number) => boolean): boolean {
    const H = this.held, R = this.rooms, V = this.all;
    switch (kind) {
      case Kind.Stay: return false;
      case Kind.Lawn: return !!dug?.(t.x, t.y, t.z) || (!!V && V.holds(t.x, t.y, t.z, 0.5));
      case Kind.Tree: return !!H?.holds(t.x, t.y, t.z, t.foot + t.h - t.y);
      case Kind.Plant: case Kind.Ivy: return this.plant(kind, t);
      case Kind.Clutter: {
        const y = t.foot;
        return !!H?.holds(t.cx, y, t.cz, Math.max(0.5, t.h)) || !!R?.intrudes(PROPS, t.cx, y, t.cz, t.w, Math.max(0.5, t.h), t.d, t.yaw);
      }
      case Kind.Prop: {
        if (!V) return false;
        const most = Math.max(t.w, t.h, t.d);
        return most <= WIDEST && V.holds(t.x, Math.max(t.y, t.foot), t.z, Math.max(1, most));
      }
      case Kind.Fixed: {
        const most = Math.max(t.w, t.h, t.d), y = Math.max(t.y, t.foot), up = Math.max(1, t.h);
        const e = H?.at(t.x, y, t.z, up, EDGE);
        if (e?.open && t.h <= Math.max(WIDEST, e.box[4] - e.box[1]) && Math.max(t.w, t.d) <= Math.max(WIDEST, Math.hypot(e.box[3] - e.box[0], e.box[5] - e.box[2]) + 1)) return true;
        return !!R && most <= 4 && Math.min(t.w, t.d) >= 0.5 && R.deep(t.x, y, t.z, up, 0.75);
      }
      default: { const never: never = kind; return never; }
    }
  }

  private plant(kind: Kind, t: Thing) {
    const { cx: x, cz: z, w, d, yaw } = t, y = Math.max(t.y, t.foot), tall = Math.max(0.3, t.h), R = this.rooms;
    if (this.held && intrudes(this.held, x, y, z, w, tall, d, yaw)) return true;
    if (!R || !R.near(x, y, z, tall, Math.max(w, d))) return false;
    const hit = (px: number, pz: number) => !!R.room(px, y, pz, tall, EVERYTHING);
    if (hit(x, z)) return true;
    const c = Math.cos(yaw), s = Math.sin(yaw), at = (u: number, v: number) => hit(x + u * c + v * s, z - u * s + v * c);
    if (kind === Kind.Ivy) {
      const half = w * 0.62, n = Math.ceil(half / 0.4);
      for (let i = -n; i <= n; i++) for (const v of [-0.25, 0, 0.3]) if (at((half * i) / n, v)) return true;
      return false;
    }
    const hw = Math.max(0, w / 2 - WALL), hd = Math.max(0, d / 2 - WALL);
    if (Math.abs(w - d) < 0.1) return RING.some(([u, v]) => hit(x + u * hw, z + v * hw));
    const n = Math.min(6, Math.ceil(hw / 0.5)), m = Math.min(12, Math.ceil(hd / 0.5));
    for (let i = -n; i <= n; i++) for (let j = -m; j <= m; j++) if ((i || j) && at(n ? (hw * i) / n : 0, m ? (hd * j) / m : 0)) return true;
    return false;
  }
}
