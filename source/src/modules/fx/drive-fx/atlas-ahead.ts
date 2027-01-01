
import * as THREE from 'three/webgpu';
import { awakeTimeout } from '../../../core/awake.ts';
import { spare } from '../../../core/hillclimb/mem/spare.ts';
import { ATLAS_GRID, makeAtlas } from '../atlas.ts';

const PATIENCE = 3000;

const openWorker = () => (typeof Worker === 'undefined' ? null : new Worker(new URL('./atlas-worker.ts', import.meta.url), { type: 'module' }));

export class AtlasAhead {
  readonly texture: THREE.DataTexture;
  private cell: number;
  private worker: Worker | null = null;
  private filled: (() => void) | null = null;
  private kept = false;

  constructor(cell: number, open: () => Worker | null = openWorker) {
    this.cell = cell;
    const size = cell * ATLAS_GRID;
    try { this.worker = open(); } catch { this.worker = null; }
    const w = this.worker;
    this.texture = new THREE.DataTexture(w ? new Uint8Array(size * size * 4) : makeAtlas(cell).data, size, size, THREE.RGBAFormat);
    if (!w) return;
    w.onmessage = (e: MessageEvent<{ data?: unknown }>) => {
      const d = e.data?.data;
      if (d instanceof Uint8Array && d.length === size * size * 4) this.fill(d); else this.ensure();
    };
    w.onerror = (e) => { e.preventDefault(); this.ensure(); };
    w.onmessageerror = () => this.ensure();
    try { w.postMessage(cell); } catch { this.ensure(); }
  }

  get pending() { return this.worker !== null; }

  release() { this.kept = true; if (!this.worker) spare(this.texture); }

  settled(patience = PATIENCE): Promise<void> | undefined {
    if (!this.worker) return;
    return new Promise((done) => {
      const stop = awakeTimeout(() => this.ensure(), patience);
      this.filled = () => { stop(); done(); };
    });
  }

  ensure() { if (this.worker) this.fill(makeAtlas(this.cell).data); }

  private fill(data: Uint8Array) {
    if (!this.worker) return;
    this.worker.terminate(); this.worker = null;
    (this.texture.image.data as Uint8Array).set(data);
    this.texture.needsUpdate = true;
    if (this.kept) spare(this.texture);
    this.filled?.(); this.filled = null;
  }
}
