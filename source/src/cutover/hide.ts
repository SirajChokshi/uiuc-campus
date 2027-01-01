import { Matrix4, Object3D, Vector3 } from 'three/webgpu';
import type { Ctx } from '../core/types.ts';
import { baked, cut, type Any, type Engine } from './api.ts';



export type Hidden = boolean | { keepShadows?: boolean };

export interface HideBox {
  center: [number, number, number];
  half: [number, number, number];
  yaw?: number;
  mode?: 'center' | 'inside';
  keepShadows?: boolean;
}

export type KeyState = 'shown' | 'hidden' | 'moved';

export interface Hiding {
  version: number;
  state(key: string): KeyState;
  gone(key: string): boolean;
  isMoved(key: string): boolean;
  goneKeys(): string[];
  transform(key: string): Float64Array | null;
  onChange(f: (key: string, state: KeyState) => void): () => void;
  inBox(x: number, y: number, z: number): boolean;
  onBox(f: (id: string, on: boolean) => void): () => void;
  has(key: string): boolean;
  keys(prefix?: string): string[];
  movable(key: string): boolean;
  isHidden(key: string): boolean;
  bounds(key: string, x: number, y: number, z: number, yaw: number): number[] | null;
  clear(): void;
  stats: Record<string, number>;
}

export interface HidingEngine extends Engine {
  hide(key: string, hidden?: Hidden): boolean;
  hideBox(id: string, box: HideBox | null): void;
  move(key: string, m: ArrayLike<number> | null): boolean;
  hiding: Hiding | null;
  carry(key: string, at: Stand): Loose | null;
}

export const buildingKey = (id: string) => `b:${id}`;
export const heroKey = (id: string) => `h:${id}`;
export const propKey = (p: { id: string; key?: string }) => `p:${p.key ?? p.id}`;

export const hider = (): HidingEngine | null => ((cut.engine as HidingEngine | null)?.hiding ? (cut.engine as HidingEngine) : null);

export const sideTable = (ctx: Ctx): Promise<Any> => baked(ctx, 'hide/objects.json').then((r) => r.json()).catch(() => null);

export interface Stand { x: number; y: number; z: number; yaw: number; post?: boolean; panel?: boolean }
export interface Hull { x: number; y: number; z: number; w: number; h: number; d: number }
export interface Loose { view?: Object3D; hull?: Hull; restore(): void }

interface Carried { key: string; view: Object3D; back: Matrix4; last: Float64Array; shown: boolean }
const now = new Matrix4(), one = new Vector3(1, 1, 1);

export class Carriers {
  private E: HidingEngine;
  private all = new Set<Carried>();
  constructor(E: HidingEngine) { this.E = E; }

  take(key: string, p: Stand): Loose | null {
    const E = this.E, H = E.hiding;
    if (!H?.has(key)) return null;
    if (!H.movable(key)) { E.hide(key, true); return { restore: () => { E.hide(key, false); } }; }
    const back = new Matrix4().makeRotationY(p.yaw).setPosition(p.x, p.y, p.z).invert();
    const view = new Object3D();
    view.position.set(p.x, p.y, p.z); view.rotation.y = p.yaw;
    const c: Carried = { key, view, back, last: new Float64Array(16).fill(NaN), shown: true };
    this.all.add(c);
    E.move(key, now.identity().elements);
    const b = H.bounds(key, p.x, p.y, p.z, p.yaw);
    let hull: Hull | undefined;
    if (b) {
      const lo = Math.max(0, b[1]), w = b[3] - b[0], trim = p.post && !p.panel && w < 1.2 ? 0.5 : 0.9;
      hull = { x: (b[0] + b[3]) / 2, y: (lo + b[4]) / 2, z: (b[2] + b[5]) / 2, w: w * trim, h: Math.max(0.3, b[4] - lo), d: (b[5] - b[2]) * trim };
    }
    return { view, ...(hull && { hull }), restore: () => { this.all.delete(c); E.move(key, null); if (!c.shown) E.hide(key, false); } };
  }

  sync() {
    for (const c of this.all) {
      const v = c.view;
      if (v.visible !== c.shown) { c.shown = v.visible; this.E.hide(c.key, !c.shown); }
      const m = now.compose(v.position, v.quaternion, one).multiply(c.back).elements;
      let i = 0;
      while (i < 16 && m[i] === c.last[i]) i++;
      if (i === 16) continue;
      c.last.set(m);
      this.E.move(c.key, m);
    }
  }
}

export function joinHiding(ctx: Ctx, E: HidingEngine): { carriers: Carriers; frame(): void } {
  const carriers = new Carriers(E), S = ctx.services as Any;
  let shells = false;

  const joinShells = (B: Any) => {
    const was = B.setHidden, off = new Map<string, Set<string>>();
    B.setHidden = (id: string, on: boolean) => {
      const r = was.call(B, id, on);
      E.hide(buildingKey(id), !!on);
      const hero = S.heroes?.get?.(id)?.id;
      if (hero) {
        let s = off.get(hero); if (!s) off.set(hero, (s = new Set()));
        if (on) s.add(id); else s.delete(id);
        E.hide(heroKey(hero), s.size > 0);
      }
      return r;
    };
  };
  return {
    carriers,
    frame() {
      if (!shells && typeof S.buildings?.setHidden === 'function') { shells = true; try { joinShells(S.buildings); } catch (e) { console.warn('[hide]', e); } }
      carriers.sync();
    },
  };
}
