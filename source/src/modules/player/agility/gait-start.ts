import type { PaceReading } from '../../characters/climb/motion/drive.ts';
import { RUN_FROM } from '../feel/drive.ts';

export const SETTLED = 0.25;

export class PushThrough implements PaceReading {
  on = false;
  private walked = 0;
  private fresh = false;
  private was = 0;

  reset() { this.walked = this.was = 0; this.fresh = false; }

  read(sp: number, want: number, dt: number) {
    const was = this.was;
    this.was = Math.max(want, 0);
    if (want <= 0) { this.reset(); return false; }
    if (was === 0) this.fresh = sp < 0.5;
    if (want < RUN_FROM) { this.walked += dt; return false; }
    const through = this.on && this.fresh && was > 0 && was < RUN_FROM && this.walked < SETTLED;
    this.walked = 0; this.fresh = false;
    return through;
  }
}
