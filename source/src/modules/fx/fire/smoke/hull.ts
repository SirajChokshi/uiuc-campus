import { PATCHES, partOf, staysLow, type Bodies } from '../flames/body.ts';
import type { LiveFire, LivePatch } from '../layer.ts';

const finite = (v: number | undefined, d: number) => (v !== undefined && Number.isFinite(v) ? v : d);
const fin = (p: LivePatch) => finite((p.spec as { above?: number }).above, 0);

export class Hull {
  x = 0; z = 0; rx = 1; rz = 0; bx = 0; bz = 1;
  u0 = 0; u1 = 0; v0 = 0; v1 = 0;
  a0 = 0; a1 = 0; b0 = 0; b1 = 0;
  roof = -1e5;
  foot = -1e5;
  on = false;
  private low = 0;
  private named = false;

  measure(f: LiveFire, B: Bodies, heavy: boolean) {
    const P = f.patches;
    this.on = false;
    if (!P.length) return;
    const p0 = P[0], turn = p0.spec.yaw ?? 0, c = Math.cos(turn), m = Math.sin(turn), l = Math.hypot(1, p0.spec.slope ?? 0);
    const rx = p0.rx * c + p0.bx * l * m, rz = p0.rz * c + p0.bz * l * m, k = Math.hypot(rx, rz);
    if (k > 0.2) { this.rx = rx / k; this.rz = rz / k; } else { this.rx = 1; this.rz = 0; }
    this.bx = -this.rz; this.bz = this.rx;
    this.x = p0.x; this.z = p0.z;
    this.u0 = this.v0 = this.a0 = this.b0 = 1e5; this.u1 = this.v1 = this.a1 = this.b1 = -1e5;
    this.roof = -1e5; this.named = false;
    this.low = finite(f.floor, p0.y - 1);
    for (let i = 0; i < P.length; i++) {
      const p = P[i], part = partOf(p), u = this.across(p.x, p.z), v = this.along(p.x, p.z);
      const len = p.shape === 'opening' ? 0 : p.length;
      const eu = 0.5 * (Math.abs(p.rx * this.rx + p.rz * this.rz) * p.width + Math.abs(p.bx * this.rx + p.bz * this.rz) * len);
      const ev = 0.5 * (Math.abs(p.rx * this.bx + p.rz * this.bz) * p.width + Math.abs(p.bx * this.bx + p.bz * this.bz) * len);
      if (part !== 'pool') {
        this.u0 = Math.min(this.u0, u - eu); this.u1 = Math.max(this.u1, u + eu);
        this.v0 = Math.min(this.v0, v - ev); this.v1 = Math.max(this.v1, v + ev);
        const above = fin(p);
        if (heavy && above > 0) {
          this.roof = Math.max(this.roof, p.y + above);
          this.named = true;
        } else if (!staysLow(p)) this.roof = Math.max(this.roof, p.y + (p.shape === 'opening' ? p.length * 0.5 + (heavy ? 0.5 : 0.1) : 0));
      }
      if (p.caught < 0.3 || p.heat < 0.01 || (heavy && staysLow(p))) continue;
      const g = 0.5 + 0.5 * p.caught;
      this.a0 = Math.min(this.a0, u - eu * g); this.a1 = Math.max(this.a1, u + eu * g);
      this.b0 = Math.min(this.b0, v - ev * g); this.b1 = Math.max(this.b1, v + ev * g);
    }
    const tall = finite((f.spec.owner as { size?: { y?: number } } | undefined)?.size?.y, 0);
    if (heavy && tall > 0 && !this.named) this.roof = Math.max(this.roof, this.low + Math.min(4, tall));
    let sum = 0, foot = 0;
    for (let t = 0; t < B.count; t++) {
      const w = B.heat[t] * B.heat[t];
      if (w < 1e-3) continue;
      const u = this.across(B.x[t], B.z[t]), v = this.along(B.x[t], B.z[t]), e = B.wide[t] * 0.4;
      this.a0 = Math.min(this.a0, u - e); this.a1 = Math.max(this.a1, u + e);
      this.b0 = Math.min(this.b0, v - e); this.b1 = Math.max(this.b1, v + e);
      foot += w * (B.y[t] + B.h[t] * (heavy ? 0.2 : 0.5)); sum += w;
    }
    if (sum <= 0 || this.u0 > this.u1) return;
    this.foot = heavy ? Math.max(this.roof + 0.1, foot / sum) : foot / sum;
    this.on = true;
  }

  over(f: LiveFire, B: Bodies, i: number) {
    const p = f.patches[i];
    if (p.shape === 'opening' && i < PATCHES && B.edge[i] > -1e4) return B.edge[i];
    return p.shape === 'area' ? p.y : this.roof;
  }

  across(x: number, z: number) { return (x - this.x) * this.rx + (z - this.z) * this.rz; }
  along(x: number, z: number) { return (x - this.x) * this.bx + (z - this.z) * this.bz; }

  near(x: number, z: number, margin: number) {
    if (!this.on) return false;
    const u = this.across(x, z), v = this.along(x, z);
    return u > this.u0 - margin && u < this.u1 + margin && v > this.v0 - margin && v < this.v1 + margin;
  }

  hold(x: number, z: number, inset: number, out: { x: number; z: number }) {
    const mu = (this.a0 + this.a1) * 0.5, mv = (this.b0 + this.b1) * 0.5;
    const hu = Math.max(0, (this.a1 - this.a0) * 0.5 - inset), hv = Math.max(0, (this.b1 - this.b0) * 0.5 - inset);
    const u = Math.min(mu + hu, Math.max(mu - hu, this.across(x, z))), v = Math.min(mv + hv, Math.max(mv - hv, this.along(x, z)));
    out.x = this.x + this.rx * u + this.bx * v; out.z = this.z + this.rz * u + this.bz * v;
    return out;
  }

  get breadth() { return Math.sqrt(Math.max(0, (this.a1 - this.a0) * (this.b1 - this.b0))); }
}
