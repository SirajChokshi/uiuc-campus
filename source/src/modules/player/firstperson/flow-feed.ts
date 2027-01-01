import * as THREE from 'three/webgpu';
import { GROUP } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { CameraBob, EyeView } from './api.ts';

interface Fed { view?: EyeView; bob?: { x: number; y: number }; clearance?: number }
interface Rigged { firstPerson?: { feed?(f: Fed | null): void } | null }

export const REACH = 3;
const SOLID = GROUP.ground | GROUP.static | GROUP.prop | GROUP.vehicle;

export interface Source {
  readonly view: EyeView;
  readonly bob: Readonly<CameraBob>;
  readonly lent: boolean;
}

export class Feed {
  private ctx: Ctx;
  private bob = { x: 0, y: 0 };
  private f: Fed = { view: 'off', bob: this.bob, clearance: REACH };
  private dir = new THREE.Vector3();
  private failed = false;

  constructor(ctx: Ctx) { this.ctx = ctx; }

  send(src: Source) {
    const S = this.ctx.services, rig = (S.characters as Rigged | undefined)?.firstPerson;
    if (!rig?.feed || this.failed) return;
    const f = this.f, view = src.view;
    const crossing = !!(S as { portals?: { active?: boolean } }).portals?.active;
    f.view = crossing || (view === 'off' && src.lent) ? undefined : view;
    this.bob.x = view === 'off' ? 0 : src.bob.x; this.bob.y = view === 'off' ? 0 : src.bob.y;
    f.clearance = view === 'foot' || view === 'seat' ? this.ahead() : undefined;
    try { rig.feed(f); } catch (e) { this.failed = true; console.warn('[player] first-person feed', e); }
  }

  private ahead() {
    const cam = this.ctx.camera, d = cam.getWorldDirection(this.dir);
    const l = Math.hypot(d.x, d.z);
    if (l > 1e-3 && d.y < -0.5) { const k = Math.sqrt(0.75) / l; d.set(d.x * k, -0.5, d.z * k); }
    return this.ctx.physics?.raycast?.(cam.position, d, REACH, SOLID)?.dist ?? REACH;
  }
}
