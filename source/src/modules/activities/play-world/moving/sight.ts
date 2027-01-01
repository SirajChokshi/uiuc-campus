import type { Building, XZ } from '../../../../core/data.ts';
import type { Ctx } from '../../../../core/types.ts';
import { dist } from '../../graph.ts';
import type { Sites } from '../../sites.ts';
import type { QuestWorld } from '../api.ts';
import { FAR } from '../world.ts';

export { FAR };

const roofs = new WeakMap<Building, number>();
function roofOf(b: Building) {
  let r = roofs.get(b);
  if (r === undefined) {
    let h = b.height ?? 0;
    if (b.kind === 'parking' || b.kind === 'greenhouse' || b.kind === 'stadium') h = 0;
    else if (b.parts?.length) {
      const low = b.parts.filter((q) => (q.minHeight ?? 0) < 1).map((q) => q.height);
      h = low.length && low.length === b.parts.length ? Math.min(h || Infinity, Math.max(Math.min(...low), Math.min(h, 6))) : 0;
    }
    roofs.set(b, (r = h > 2.5 ? (b.baseY ?? 0) + h : -Infinity));
  }
  return r;
}

export function walled(sites: Sites, eye: XZ, p: XZ, eyeY = 0, top = 0) {
  const d = dist(eye, p);
  if (d < 12 || !sites.solidAt) return false;
  const n = Math.ceil(d / 3);
  let run = 0;
  for (let i = 2; i < n - 1; i++) {
    const t = i / n, b = sites.solidAt(eye[0] + (p[0] - eye[0]) * t, eye[1] + (p[1] - eye[1]) * t);
    if (b && roofOf(b) > eyeY + (top - eyeY) * t + 0.5) { if (++run >= 2) return true; }
    else run = 0;
  }
  return false;
}

export function screened(sites: Sites, eye: XZ, p: XZ, r: number, eyeY: number, top: number) {
  const d = dist(eye, p) || 1, ux = (-(p[1] - eye[1]) / d) * (r + 1.5), uz = ((p[0] - eye[0]) / d) * (r + 1.5);
  return walled(sites, eye, p, eyeY, top) && walled(sites, eye, [p[0] + ux, p[1] + uz], eyeY, top) && walled(sites, eye, [p[0] - ux, p[1] - uz], eyeY, top);
}

export function ahead(eye: XZ, yaw: number, p: XZ, r = 2, spread = 1.1) {
  const x = p[0] - eye[0], z = p[1] - eye[1], s = Math.sin(yaw), c = Math.cos(yaw);
  const fwd = -(x * s + z * c), side = Math.abs(x * c - z * s), d = Math.hypot(x, z);
  if (d - r > FAR) return false;
  if (d < r + 6) return true;
  return fwd > -r && side - r * 1.5 < Math.max(fwd, 0) * spread + 1;
}

export class Sight {
  private ctx: Ctx; private w: QuestWorld; private sites: Sites;
  soon?: { at: XZ; yaw: number };
  constructor(ctx: Ctx, w: QuestWorld, sites: Sites) { this.ctx = ctx; this.w = w; this.sites = sites; }

  get eye(): XZ { const c = this.ctx.camera?.position ?? this.ctx.services.player.position; return [c.x, c.z]; }
  private ground(p: XZ) { return this.ctx.geo?.height?.(p[0], p[1]) ?? 0; }

  seen(p: XZ, r = 2, tall = 2) {
    const cam = this.ctx.camera;
    if (cam?.updateMatrixWorld) cam.updateMatrixWorld();
    const y = this.ground(p) + tall;
    if (this.soon && ahead(this.soon.at, this.soon.yaw, p, r) && !screened(this.sites, this.soon.at, p, r, this.ground(this.soon.at) + 3, y)) return true;
    if (!this.w.seen(p, r)) return false;
    return !screened(this.sites, this.eye, p, r, cam?.position.y ?? y, y);
  }

  wings(at: XZ, most = 30): XZ | null {
    const s = this.sites, eye = this.eye, away = Math.atan2(at[1] - eye[1], at[0] - eye[0]);
    for (const r of [8, 12, 17, 23, 30]) {
      if (r > most) break;
      for (const o of [0, 0.6, -0.6, 1.2, -1.2, 1.7, -1.7, 2.2, -2.2]) {
        const q: XZ = [at[0] + Math.cos(away + o) * r, at[1] + Math.sin(away + o) * r];
        const mid: XZ = [(at[0] + q[0]) / 2, (at[1] + q[1]) / 2];
        if (dist(q, eye) < 14 || s.blocked(q, 0.6) || s.onRoadway(q) || s.onRoadway(mid) || !s.clearLine(at, q) || s.fenced(at, q)) continue;
        if (!this.seen(q, 1)) return q;
      }
    }
    return null;
  }
}
