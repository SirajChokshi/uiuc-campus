
import type * as THREE from 'three/webgpu';
import type { Building, Polygon } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import { headroom } from '../../render/headroom.ts';
import type { Lit } from '../../render/interior.ts';
import type { FloorInfo, InteriorFloor } from '../api.ts';

type U<T> = { value: T };
interface Volume {
  on: U<number>; everywhere: U<number>; origin: U<THREE.Vector2>; invSize: U<THREE.Vector2>; span: U<THREE.Vector2>;
  polys: unknown[]; tex: THREE.Texture; canvas?: HTMLCanvasElement;
  set(polys: Polygon[] | null, y0?: number, y1?: number, rooms?: Lit[]): void;
  clear(): void;
}
export interface Shape { polys: Polygon[]; y0: number; y1: number; rooms: Lit[] }

export function shapeOf(b: Building, all: readonly InteriorFloor[], live: FloorInfo): Shape {
  const floors = all.filter((f) => f.level === live.level);
  const polys = [b.polygon, ...floors.flatMap((f) => [...(f.outline ? [f.outline] : []), ...(f.rooms ?? []).map((r) => r?.polygon)])].filter((q) => q?.[0]?.length > 2);
  const base = Number.isFinite(b.baseY) ? b.baseY : 0;
  const lo = Math.min(0, ...floors.map((f) => f.y)), hi = Math.max(b.height, ...floors.map((f) => f.y + f.height), live.floorY - base + live.height, headroom(live) - base);
  const rooms: Lit[] = (live.rooms ?? []).filter((r) => r.room?.polygon?.[0]?.length > 2).map((r) => ({ polygon: r.room.polygon, area: r.area, windows: r.windows ?? [] }));
  return { polys, y0: base + lo - 1, y1: base + hi + 0.5, rooms };
}

export function sameShape(s: Shape, polys: Polygon[] | null, y0 = 0, y1 = 0, rooms: Lit[] = []) {
  if (!polys || y0 !== s.y0 || y1 !== s.y1 || polys.length !== s.polys.length || rooms.length !== s.rooms.length) return false;
  for (let i = 0; i < polys.length; i++) if (polys[i] !== s.polys[i]) return false;
  for (let i = 0; i < rooms.length; i++) {
    const a = rooms[i], b = s.rooms[i];
    if (a.polygon !== b.polygon || a.area !== b.area || (a.windows !== b.windows && (a.windows.length || b.windows.length))) return false;
  }
  return true;
}

const moved = new WeakSet<Volume>();
function unhurried(V: Volume) {
  const old = V.canvas;
  if (moved.has(V) || !old || V.tex.image !== old || typeof document === 'undefined') return;
  moved.add(V);
  const c = document.createElement('canvas');
  c.width = old.width; c.height = old.height;
  if (!c.getContext('2d', { willReadFrequently: true })) return;
  V.canvas = c; V.tex.image = c;
}

export class Painted {
  private undo: (() => void) | null = null;
  private ctx: Ctx;
  readonly stats = { reused: 0, missed: 0 };
  constructor(ctx: Ctx) { this.ctx = ctx; }

  paint(s: Shape): boolean {
    const env = this.ctx.services.env as unknown as { room?: Volume; inside?: boolean } | undefined, V = env?.room, r = this.ctx.renderer;
    if (!V || !r || typeof V.set !== 'function' || !V.tex?.isTexture || !V.on || !V.everywhere || !V.origin || !V.invSize || !V.span || !Array.isArray(V.polys)) return false;
    if (env!.inside || V.on.value || Object.hasOwn(V, 'set')) return false;
    const o = V.origin.value.clone(), k = V.invSize.value.clone(), y = V.span.value.clone(), all = V.everywhere.value;
    try {
      unhurried(V);
      V.set(s.polys, s.y0, s.y1, s.rooms);
      r.initTexture(V.tex);
    } catch (e) { console.warn('[inwalk] could not paint the indoor light ahead', e); V.clear(); return false; }
    const polys = V.polys, O = V.origin.value.clone(), K = V.invSize.value.clone(), Y = V.span.value.clone();
    V.clear(); V.origin.value.copy(o); V.invSize.value.copy(k); V.span.value.copy(y); V.everywhere.value = all;
    const set = V.set, stats = this.stats, self = this;
    const mine = (V.set = function (p, y0, y1, rooms) {
      if (self.undo && sameShape(s, p, y0, y1, rooms)) {
        stats.reused++;
        V.on.value = 1; V.everywhere.value = 0; V.polys = polys;
        V.origin.value.copy(O); V.invSize.value.copy(K); V.span.value.copy(Y);
        return;
      }
      if (p) { stats.missed++; self.drop(); }
      set.call(V, p, y0, y1, rooms);
    });
    this.undo = () => { if (V.set === mine) delete (V as Partial<Volume>).set; };
    return true;
  }
  get held() { return !!this.undo; }
  drop() { this.undo?.(); this.undo = null; }
}

interface Field { follow(x: number, z: number, sun: number[] | null, now: boolean, hurry?: boolean): void }

export function fieldLater(ctx: Ctx) {
  const F = (ctx.services.env as unknown as { host?: { shared?: { giMaps?: { field?: Field } } } } | undefined)?.host?.shared?.giMaps?.field;
  if (!F || typeof F.follow !== 'function' || Object.hasOwn(F, 'follow')) return;
  const follow = F.follow;
  F.follow = (x, z, sun, _now, hurry) => { delete (F as Partial<Field>).follow; follow.call(F, x, z, sun, false, hurry); };
}
