
import type * as THREE from 'three/webgpu';
import type { Ctx, Quality } from '../../../core/types.ts';

export interface Footprint { bytes: number; cpu: number; gpu: number; peak: number }
export type Urgency = 'spare' | 'idle' | 'ahead' | 'near' | 'now';
type Size = Footprint | number;
export interface Budget {
  admit(bytes: Size, urgency?: Urgency): boolean;
  hold(key: string, bytes: Size, evict: (() => boolean | void) | null, urgency?: Urgency): void;
  drop(key: string): void;
  tight(): boolean;
}

const MB = 1048576;
const CAP: Record<Quality, number> = { low: 80, medium: 160, high: 320, ultra: 512 };
const SHARE: Record<Urgency, number> = { spare: 0.5, idle: 0.8, ahead: 1, near: 1, now: Infinity };
const FINE: Record<Quality, number> = { low: 0, medium: 16, high: 32, ultra: 48 };
const size = (s: Size) => (typeof s === 'number' ? s : s.bytes);

export const capOf = (q: Quality) => (CAP[q] ?? CAP.medium) * MB;

export class OwnBudget implements Budget {
  private cap: number;
  private held = new Map<string, { bytes: number; u: Urgency }>();
  constructor(q: Quality) { this.cap = capOf(q); }
  private used() { let n = 0; for (const h of this.held.values()) if (h.u !== 'now') n += h.bytes; return n; }
  admit(bytes: Size, u: Urgency = 'ahead') { return u === 'now' || (u === 'near' && !this.used()) || this.used() + size(bytes) <= this.cap * SHARE[u]; }
  hold(key: string, bytes: Size, _evict: (() => boolean | void) | null, u?: Urgency) { this.held.set(key, { bytes: size(bytes), u: u ?? this.held.get(key)?.u ?? 'idle' }); }
  drop(key: string) { this.held.delete(key); }
  tight() { return this.used() > this.cap * 0.9; }
}

const budgets = new WeakMap<object, Budget>();
export function useBudget(ctx: object, b: Budget) { budgets.set(ctx, b); }
export function budgetOf(ctx: Pick<Ctx, 'config'>): Budget {
  let b = budgets.get(ctx);
  if (!b) budgets.set(ctx, (b = new OwnBudget(ctx.config.quality)));
  return b;
}

export const footprint = (cpu: number, gpu: number, peak = 1): Footprint => ({ bytes: cpu + gpu, cpu, gpu, peak: (cpu + gpu) * peak });
export const guess = (area: number, q: Quality) => footprint(4 * MB, Math.min(capOf(q) * 0.25, (20 + area * 0.05) * MB), 1.3);
export const mayFill = (b: Budget, q: Quality, held: number) => !b.tight() && held < capOf(q) * 0.3 && b.admit(8 * MB, 'spare');
export const fineAllowance = (b: Budget, q: Quality) => { const mb = FINE[q] ?? 0; return mb && !b.tight() && b.admit(mb * MB, 'near') ? mb : 0; };

export function geometryOf(root: THREE.Object3D) {
  let n = 0;
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || (m as THREE.InstancedMesh).isInstancedMesh) return;
    for (const a of Object.values(m.geometry.attributes)) n += (a as THREE.BufferAttribute).array?.byteLength ?? 0;
    n += m.geometry.index?.array?.byteLength ?? 0;
  });
  return n;
}
