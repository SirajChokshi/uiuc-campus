import type { Input } from '../../../core/input.ts';
import { SPRINT } from '../feel/drive.ts';

export class HeldStride {
  private held = false;
  private stick = false;

  begin(held: boolean, input?: Pick<Input, 'usingPad'>) {
    this.held = held;
    this.stick = held && !!input?.usingPad;
  }

  counts(hurry: boolean) {
    if (this.stick) { this.stick = this.held = false; return false; }
    if (!hurry) this.held = false;
    return hurry;
  }

  pace(haste: number, len: number, time: number) {
    if (!this.held || !(len > 0) || !(time > 0)) return haste;
    return Math.min(haste, Math.max(1, (SPRINT * time) / (len * 1.25)));
  }
}
