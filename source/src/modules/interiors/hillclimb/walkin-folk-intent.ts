

interface V3 { x: number; y: number; z: number }
interface Way { at: V3; nx: number; nz: number; width?: number; out?: V3 }

const DWELL = 0.4;

export class Intent {
  private x = NaN; private z = NaN;
  vx = 0; vz = 0; speed = 0; still = 0;

  track(p: V3, dt: number, wish?: { x: number; z: number; speed: number }) {
    if (dt <= 0) return;
    const dx = p.x - this.x, dz = p.z - this.z;
    this.x = p.x; this.z = p.z;
    if (wish) {
      const on = wish.speed > 0.3;
      this.vx = on ? wish.x * wish.speed : 0; this.vz = on ? wish.z * wish.speed : 0;
    } else if (!(Math.hypot(dx, dz) < 15)) { this.vx = this.vz = this.speed = this.still = 0; return; }
    else {
      const k = Math.min(1, dt * 8);
      this.vx += (dx / dt - this.vx) * k; this.vz += (dz / dt - this.vz) * k;
    }
    this.speed = Math.hypot(this.vx, this.vz);
    this.still = this.speed < 0.8 ? this.still + dt : 0;
  }

  means(p: V3, d: Way, reach: number, look = 1) {
    const o = d.out ?? d.at, dx = o.x - p.x, dz = o.z - p.z;
    const front = -((d.at.x - p.x) * d.nx + (d.at.z - p.z) * d.nz), r = Math.hypot(d.at.x - p.x, d.at.z - p.z);
    const mouth = Math.max(0, (o.x - d.at.x) * d.nx + (o.z - d.at.z) * d.nz), half = (d.width ?? 1.2) / 2;
    if (r > reach || front < -1 || Math.abs(p.y - d.at.y) > 3) return false;
    const side = (p.z - o.z) * d.nx - (p.x - o.x) * d.nz, before = Math.max(0, front - mouth);
    if (this.speed < 0.8) return (before < 0.5 && Math.abs(side) < half) || (r < 5 && this.still >= DWELL && look > 0.7);
    const ux = this.vx / this.speed, uz = this.vz / this.speed, into = -(ux * d.nx + uz * d.nz), across = uz * d.nx - ux * d.nz;
    if (into < 0.45) return false;
    const run = before / into, hit = Math.abs(side + across * run);
    return hit < half + 0.8 + Math.min(2.5, run * 0.2) || (Math.hypot(dx, dz) < 1.2);
  }
}
