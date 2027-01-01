
import type * as THREE from 'three/webgpu';
import type { Bounds } from '../core/data.ts';
import { isHop, isOutdoorScenery } from '../core/indoors-hop.ts';
import type { Perf } from '../core/perf.ts';
import { SettleGauge } from '../core/progress.ts';
import { cut } from './api.ts';
import { isNeeded, tripLimit } from './ldq-trip.ts';

export const CHUNK = 256;
export const chunkKey = (x: number, z: number) => `${Math.floor(x / CHUNK)}_${Math.floor(z / CHUNK)}`;
export function disposeTree(o: THREE.Object3D) {
  o.traverse((c) => {
    const m = c as THREE.Mesh;
    if (m.geometry && !m.geometry.userData.shared) m.geometry.dispose();
    if ((c as THREE.InstancedMesh).isInstancedMesh) (c as THREE.InstancedMesh).dispose();
  });
}

export class Chunks {
  private layers: unknown[] = [];
  budgetMs = 4;
  focus = { x: 0, z: 0 };
  perf: Perf | null = null;
  onLive?: (c: unknown) => void;
  readonly alongside: ((x: number, z: number) => Promise<void>)[] = [];
  opening: { headings: () => number[]; half: number } | null = null;
  onProgress?: (f: number) => Promise<void> | void;
  preamble?: () => number | null;
  private gauge = new SettleGauge();

  constructor(_scene: THREE.Object3D, _world: Bounds) {}

  addLayer(def: { name: string }) { console.warn(`[chunks] layer ${def.name} ignored: this build streams no chunks`); }
  invalidate(_name: string) {}
  get backlog() { return cut.engine?.pending() ?? 0; }
  update(x: number, z: number) { this.focus.x = x; this.focus.z = z; }

  get settleProgress() { return this.gauge.value; }
  get settling() { return this.gauge.active; }
  get settleSize() { return this.gauge.size; }
  async withSettle(beside: () => Promise<void>, settle: () => Promise<void>) {
    const run = this.gauge.open();
    try { await Promise.all([this.gauge.wait(run.work, beside, this.focus.x, this.focus.z, false), settle()]); } finally { run.close(); }
  }

  settle(x = this.focus.x, z = this.focus.z, onProgress = this.onProgress) {
    const run = this.gauge.open(), hop = isHop();
    this.focus.x = x; this.focus.z = z;
    const limit = hop ? null : tripLimit(x, z);
    const waits = this.alongside.flatMap((f, i) => {
      if (hop && isOutdoorScenery(f)) return [];
      const w = this.gauge.wait(run.work, f, x, z);
      return [!limit || isNeeded(this.alongside, i) ? w : limit(w)];
    });
    this.gauge.built();
    let n = 0;
    return Promise.all(onProgress ? waits.map((w) => w.then(() => onProgress(++n / waits.length))) : waits).then(() => {}).finally(run.close);
  }
}
