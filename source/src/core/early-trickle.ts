
import type * as THREE from 'three/webgpu';
import type { Preparation, Preparer, Request } from './prepare-ahead.ts';

export interface Pace { rest: number; least: number; most: number }
export const STEADY: Pace = { rest: 3, least: 20, most: 300 };

const SLUGGISH = 1.6, SLOW = 40, CALM = 500;
const HEALTHY = 2000;
const STARVE = 4000;

export class Calm {
  private last = -1; private usual = 0; private until = 0; private since = -1;
  frame(now: number) {
    const gap = this.last < 0 ? 0 : now - this.last;
    this.last = now;
    if (gap <= 0) return;
    if (!this.usual) { this.usual = Math.min(gap, 100); this.until = now; return; }
    if (gap > SLOW && gap > this.usual * SLUGGISH) { this.until = now + CALM; this.usual += (Math.min(gap, 250) - this.usual) * 0.01; }
    else this.usual += (gap - this.usual) * 0.05;
  }
  healthy(now: number) { return this.last >= 0 && now - this.until >= HEALTHY; }
  allows(now: number) {
    if (now >= this.until) { this.since = -1; return true; }
    if (this.since < 0) this.since = now;
    if (now - this.since < STARVE) return false;
    this.since = now;
    return true;
  }
}

export function meshesOf(root: THREE.Object3D) {
  const out: THREE.Mesh[] = [], seen = new Set<string>();
  root.updateWorldMatrix(true, true);
  root.traverseVisible((o) => {
    const m = o as THREE.InstancedMesh;
    if (!m.isMesh || !m.geometry) return;
    const A = m.geometry.attributes;
    const k = [[m.material].flat().map((x) => x.uuid).join(), Object.keys(A).sort().map((n) => `${n}${A[n].itemSize}${A[n].array.constructor.name}${+A[n].normalized}${(A[n] as THREE.InterleavedBufferAttribute).data?.stride ?? ''}`).join(),
      +m.castShadow, +m.receiveShadow, m.isInstancedMesh ? m.instanceMatrix.count : 0, +(m.matrixWorld.determinant() < 0), m.layers.mask].join('|');
    if (!seen.has(k)) { seen.add(k); out.push(m); }
  });
  return out;
}

export class Trickle {
  readonly job: Preparation;
  private calm = new Calm();
  private running = false; private next = 0; private spent = 0; private most: number;

  constructor(ahead: Pick<Preparer, 'prepare'>, q: Request, most = 2) {
    this.most = most;
    this.job = ahead.prepare({ seconds: 600, ...q, background: true });
    this.job.paused = true;
  }

  get over() { return this.job.over; }
  stop() { this.job.stop(); }

  update(now: number, hold = false, pace: Pace = STEADY) {
    const job = this.job;
    this.calm.frame(now);
    if (job.over) return;
    if (this.running) {
      if (!job.paused) { if (hold) { job.paused = true; this.running = false; } return; }
      const cpu = job.stats.ms - this.spent;
      this.spent = job.stats.ms; this.running = false;
      this.next = now + Math.min(pace.most, Math.max(pace.least, cpu * pace.rest));
    }
    if (hold || now < this.next) return;
    if (job.inFlight >= (this.calm.healthy(now) ? this.most : 1) || !this.calm.allows(now)) return;
    job.paused = false; this.running = true;
  }
}
