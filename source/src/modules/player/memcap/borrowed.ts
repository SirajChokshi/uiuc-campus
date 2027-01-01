
import { coding, isCoded } from '../../../core/slim/geometry.ts';

type Arr = ArrayLike<number>;
interface Holder { array: Arr }
export interface Surveyed { pos: Arr; idx: Arr | null; loan?: Loan }

const NONE: Arr = new Float32Array(0);

export class Loan {
  private pos: Holder; private idx: Holder | null;
  private constructor(pos: Holder, idx: Holder | null) { this.pos = pos; this.idx = idx; }

  static lend(s: Surveyed, pos: Holder, idx: Holder | null) {
    if (!isCoded(pos) && !coding()) return;
    const i = idx && s.idx ? idx : null;
    s.loan = new Loan(pos, i);
    s.pos = NONE; if (i) s.idx = NONE;
  }
  take(s: Surveyed) { s.pos = this.pos.array; if (this.idx) s.idx = this.idx.array; }
  back(s: Surveyed) { s.pos = NONE; if (this.idx) s.idx = NONE; }
}
