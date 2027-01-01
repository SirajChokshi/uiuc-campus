export const QUIET = 0.35;
const TIMES = 1.6, MORE = 3;

interface Crasher { lastCrash: number }

export class Harder {
  private car: Crasher | null = null;
  private at = -Infinity;
  private worst = 0;

  outweighs(car: Crasher, now: number, dv: number, vx: number, vz: number, px: number, pz: number) {
    if (car !== this.car || car.lastCrash !== this.at || now - this.at >= QUIET) return false;
    const l = Math.hypot(px, pz);
    if (!(l > 0)) return false;
    const jolt = Math.min(dv, -(vx * px + vz * pz) / l);
    return jolt >= this.worst * TIMES && jolt - this.worst >= MORE;
  }

  note(car: Crasher, now: number, dv: number) {
    const same = car === this.car && car.lastCrash === this.at && now - this.at < QUIET;
    this.worst = same ? Math.max(this.worst, dv) : dv;
    this.car = car; this.at = now;
  }
}
