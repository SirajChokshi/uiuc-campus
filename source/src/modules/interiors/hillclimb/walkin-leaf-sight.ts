import type * as THREE from 'three/webgpu';
import type { Found } from './walkin-leaf-find.ts';

interface Patch { t: Float32Array; box: Float64Array }
interface View { shell: { patches: Patch[] }; x: number }
interface Host { root?: THREE.Object3D | null; view?: View | null }

export const hostOf = (renderer: unknown): Host | undefined => (renderer as { drawingPipeline?: { occlusion?: { enclosed?: Host } } } | undefined)?.drawingPipeline?.occlusion?.enclosed;

export class Sight {
  private F: Found; private root: THREE.Object3D; private host: Host | undefined;
  private view: View | null = null;
  private was: [Patch, Float32Array][] = [];
  constructor(F: Found, root: THREE.Object3D, host: Host | undefined) { this.F = F; this.root = root; this.host = host; }

  open() {
    const h = this.host, v = h && h.root === this.root ? h.view ?? null : null;
    if (v === this.view) return;
    this.shut();
    if (!v?.shell?.patches) return;
    this.view = v;
    const F = this.F, f = F.f, c = (F.s0 + F.s1) / 2, r = (F.s1 - F.s0) / 2 + 0.5;
    const cx = f.x + f.nx * F.a - f.nz * c, cz = f.z + f.nz * F.a + f.nx * c;
    const L = [0, 0, 0, 0, 0, 0, 0, 0, 0];
    for (const p of v.shell.patches) {
      const b = p.box;
      if (b[3] < cx - r || b[0] > cx + r || b[5] < cz - r || b[2] > cz + r || b[4] < f.y + 0.3 || b[1] > f.y + F.y1) continue;
      const t = p.t, keep: number[] = [];
      for (let i = 0; i + 8 < t.length; i += 9) {
        for (let k = 0; k < 9; k += 3) {
          const dx = t[i + k] - f.x, dz = t[i + k + 2] - f.z;
          L[k] = dz * f.nx - dx * f.nz; L[k + 1] = t[i + k + 1] - f.y; L[k + 2] = dx * f.nx + dz * f.nz - F.a;
        }
        const near = Math.max(Math.abs(L[2]), Math.abs(L[5]), Math.abs(L[8])) < F.half + 0.35;
        const across = Math.max(L[0], L[3], L[6]) > F.s0 + 0.05 && Math.min(L[0], L[3], L[6]) < F.s1 - 0.05 && Math.max(L[1], L[4], L[7]) > F.y0 + 0.1 && Math.min(L[1], L[4], L[7]) < F.y1 - 0.05;
        if (!(near && across)) keep.push(i);
      }
      if (keep.length * 9 === t.length) continue;
      const out = new Float32Array(keep.length * 9);
      keep.forEach((i, k) => out.set(t.subarray(i, i + 9), k * 9));
      this.was.push([p, t]); p.t = out;
    }
    if (this.was.length) v.x = NaN;
  }

  shut() {
    for (const [p, t] of this.was) p.t = t;
    if (this.view && this.was.length) this.view.x = NaN;
    this.was = []; this.view = null;
  }
}
