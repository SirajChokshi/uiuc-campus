

import * as THREE from 'three/webgpu';
import { inPolygon } from '../core/geo.ts';
import { latecomers } from '../core/seamless/indoor-view.ts';
import type { Any } from './api.ts';

export const STREET = /^(quest|activities|encounter|fx|propfx|propphys|wildlife|squirrels|skate|garage|veo_pins|shatter|benches|police|smash|loose|carry)([.:_-]|$)/;
export const NEAR = 6;

export const streetOn = (params?: URLSearchParams | null) =>
  (params ?? (typeof location === 'undefined' ? null : new URLSearchParams(location.search)))?.get('steadysguard') !== '0';

const ball = new THREE.Sphere();

export class StreetHold {
  readonly stats = { held: 0, near: 0, inside: 0 };
  private ctx: Any;
  private view: () => Any;
  private mine = new WeakSet<object>();
  private seen = new WeakSet<object>();

  constructor(ctx: Any, view: () => Any) { this.ctx = ctx; this.view = view; }

  join() {
    const was = latecomers.held;
    if (!was || this.mine.has(was) || !this.ctx.services.env?.within) return;
    const mine = (o: Any) => was(o) || (!!latecomers.held && !!this.ctx.services.env?.within && this.holds(o));
    this.mine.add(mine);
    latecomers.held = mine;
  }

  holds(o: Any): boolean {
    const scene = this.ctx.scene;
    let root = o;
    for (; root.parent && root.parent !== scene; root = root.parent) if (this.shared(root)) return false;
    if (root.parent !== scene || !STREET.test(root.name) || this.shared(root)) return false;
    const g = o.geometry;
    if (!g) return false;
    if (o.isInstancedMesh) { if (!o.boundingSphere) o.computeBoundingSphere?.(); }
    if (!g.boundingSphere) g.computeBoundingSphere();
    const b = o.boundingSphere ?? g.boundingSphere;
    if (!b || !Number.isFinite(b.radius)) return false;
    ball.copy(b).applyMatrix4(o.matrixWorld);
    const e = this.ctx.camera.matrixWorld.elements, { x, y, z } = ball.center;
    if (Math.hypot(x - e[12], y - e[13], z - e[14]) - b.radius < NEAR) { this.note(o, 'near'); return false; }
    if (this.within(x, y, z)) { this.note(o, 'inside'); return false; }
    this.note(o, 'held');
    return true;
  }

  private shared(o: Any) { const u = o.userData; return !!u && (u.walkinInside === true || !!u.walkinShared || !!u.walkinLeaf); }

  private within(x: number, y: number, z: number) {
    const h = this.view()?.holds;
    if (h?.(x, y, z)) return true;
    const b = this.ctx.services.interiors?.inside?.building;
    return !!b?.polygon && inPolygon(b.polygon, x, z);
  }

  private note(o: object, k: keyof StreetHold['stats']) { if (this.seen.has(o)) return; this.seen.add(o); this.stats[k]++; }
}
