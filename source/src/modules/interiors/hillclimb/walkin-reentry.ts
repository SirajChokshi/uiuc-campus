
import type { XZ } from '../../../core/data.ts';
import { coarsen, fineHeld } from '../ewperf/inslice-fine.ts';
import type { Library } from '../library.ts';

const LOOK = 1;

type Use = Library['use'];
interface Floor { stow?(x: number, z: number): string[] }

export class Kept {
  private lib: object;
  private use: Use;
  private look = LOOK;
  private on = false;
  private over = false;

  constructor(lib: object, use: Use) { this.lib = lib; this.use = use; }

  keep(floor: Floor | null, at: XZ) {
    this.on = true; this.over = false; this.look = LOOK;
    const keys = floor?.stow?.(at[0], at[1]);
    return keys ? this.use(keys) : Promise.resolve();
  }

  judge(fits: boolean) { this.over = this.on && !fits; }

  tend(dt: number, charge: () => void, busy: boolean): 'keep' | 'drop' {
    if (!this.on) return 'keep';
    if (this.over) return busy ? 'keep' : 'drop';
    if ((this.look -= dt) > 0) return 'keep';
    this.look = LOOK;
    const lib = this.lib as Library;
    if (Array.isArray(lib['fine']) && fineHeld(lib) > 0) coarsen(lib);
    charge();
    return 'keep';
  }

  end() { this.on = this.over = false; }
}
