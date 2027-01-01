import type { Tag } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { BuildingShell, ShellWindows } from '../../buildings/api.ts';

interface Door { x: number; z: number; half: number }
interface Face { ax: number; ay: number; az: number; ux: number; uy: number; uz: number; vx: number; vy: number; vz: number; nx: number; nz: number; u: number; v: number; du1: number; dv1: number; du2: number; dv2: number; bay: number; win: ShellWindows | null | undefined }

const KEPT = 4;

export class Openings {
  private ctx: Ctx;
  private key = '';
  private shell: BuildingShell | undefined;
  private top = 0;
  private doors: Door[] = [];
  private faces: Face[] = [];

  constructor(ctx: Ctx) { this.ctx = ctx; }

  at(tag: Tag, x: number, y: number, z: number, nx: number, nz: number) {
    if (!tag.id || (tag.kind !== 'building' && tag.kind !== 'home')) return false;
    const key = tag.kind + tag.id;
    if (key !== this.key || y > this.top - 1 || (this.shell && !this.shell.shown())) this.read(tag, key, y);
    for (const d of this.doors) {
      const dx = x - d.x, dz = z - d.z;
      if (Math.abs(dx * nz - dz * nx) < d.half && Math.abs(dx * nx + dz * nz) < 1.5) return true;
    }
    return this.glazed(x, y, z, nx, nz);
  }

  private read(tag: Tag, key: string, y: number) {
    const S = this.ctx.services, id = tag.id!;
    this.key = key; this.top = y + KEPT; this.doors = []; this.faces = [];
    const b = this.ctx.geo.buildings?.get(id);
    if (b) for (const e of S.buildings?.entrances(b) ?? b.entrances ?? []) {
      const sill = S.buildings?.doorSill?.(id, e), at = sill?.at ?? e.at;
      this.doors.push({ x: at[0], z: at[1], half: (sill?.width ?? e.width ?? 1.2) / 2 + 0.15 });
    }
    this.shell = S.heroes?.get?.(id) ? undefined : S.buildings?.shell?.(id);
    if (this.shell) this.gather(this.shell);
  }

  private gather(sh: BuildingShell) {
    const f = sh.vertices, n = sh.stride, idx = sh.index;
    for (let k = sh.start; k < sh.end; k += 3) {
      const A = idx[k] * n, B = idx[k + 1] * n, C = idx[k + 2] * n;
      if (Math.min(f[A + 1], f[B + 1], f[C + 1]) > this.top || Math.abs(f[A + 4]) > 0.3) continue;
      this.faces.push({
        ax: f[A], ay: f[A + 1], az: f[A + 2], ux: f[B] - f[A], uy: f[B + 1] - f[A + 1], uz: f[B + 2] - f[A + 2], vx: f[C] - f[A], vy: f[C + 1] - f[A + 1], vz: f[C + 2] - f[A + 2],
        nx: f[A + 3], nz: f[A + 5], u: f[A + 6], v: f[A + 7], du1: f[B + 6] - f[A + 6], dv1: f[B + 7] - f[A + 7], du2: f[C + 6] - f[A + 6], dv2: f[C + 7] - f[A + 7],
        bay: f[A + 8], win: sh.windows(idx[k]),
      });
    }
  }

  private glazed(x: number, y: number, z: number, nx: number, nz: number) {
    let best = -0.6, hit: Face | null = null, p = 0, q = 0;
    for (const F of this.faces) {
      if (F.nx * nx + F.nz * nz < 0.7) continue;
      const dx = x - F.ax, dy = y - F.ay, dz = z - F.az;
      const s1 = F.ux * nz - F.uz * nx, s2 = F.vx * nz - F.vz * nx, s = dx * nz - dz * nx, det = s1 * F.vy - s2 * F.uy;
      if (Math.abs(det) < 1e-6) continue;
      const a = (s * F.vy - s2 * dy) / det, b = (s1 * dy - s * F.uy) / det;
      if (a < -1e-4 || b < -1e-4 || a + b > 1.0001) continue;
      const out = (a * F.ux + b * F.vx - dx) * nx + (a * F.uz + b * F.vz - dz) * nz;
      if (out > best && out < 0.5) { best = out; hit = F; p = a; q = b; }
    }
    const w = hit?.win;
    if (!hit || w === undefined) return false;
    if (w === null || w.glazed) return true;
    if (hit.bay <= 0.3) return false;
    const u = hit.u + p * hit.du1 + q * hit.du2, v = hit.v + p * hit.dv1 + q * hit.dv2;
    const up = v - Math.floor(v / w.floorH) * w.floorH, side = Math.abs(u - (Math.floor(u / hit.bay) + 0.5) * hit.bay);
    return up > w.sill && up < w.sill + w.height && (w.continuous || side < w.width / 2);
  }
}
