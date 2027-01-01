import { reuse } from './ingc.ts';

export interface ShellArrays { t: Float32Array<ArrayBuffer>; q: Float32Array<ArrayBuffer>; two: Uint8Array<ArrayBuffer> }

const MOST_TRIS = 32768, MOST_SETS = 1, MOST_FLOATS = 3 * 32768;

export const leftAloneShells = new WeakSet<object>();
export function leaveAlone<T extends object>(shell: T): T { leftAloneShells.add(shell); return shell; }

const arrays = (n: number): ShellArrays => ({ t: new Float32Array(9 * n), q: new Float32Array(n), two: new Uint8Array(n) });

class Shells {
  readonly groups = new Map<number, number>();
  private free: ShellArrays[] = [];
  private sorted = new Float32Array(0);
  private id = new Int32Array(0);
  private counts = new Int32Array(0);
  private ats = new Int32Array(0);
  private floats: Float32Array<ArrayBuffer> | null = null;

  take(n: number): ShellArrays {
    const s = this.free.pop();
    if (!s) return arrays(n);
    reuse.reused++;
    return s;
  }
  give(s: ShellArrays) {
    if (s.q.length > MOST_TRIS) return;
    if (this.free.length < MOST_SETS) this.free.push(s);
    else if (this.free[0].q.length < s.q.length) this.free[0] = s;
  }
  copy(q: Float32Array, n: number): Float32Array {
    const s = n <= MOST_TRIS ? (this.sorted.length >= n ? this.sorted : (this.sorted = new Float32Array(Math.min(MOST_TRIS, 2 * n)))) : new Float32Array(n);
    for (let i = 0; i < n; i++) s[i] = q[i];
    return s.subarray(0, n);
  }
  sort(q: Float32Array, n: number): Float32Array { return this.copy(q, n).sort(); }
  ids(n: number) { return this.id.length >= n ? this.id : n > MOST_TRIS ? new Int32Array(n) : (this.id = new Int32Array(Math.min(MOST_TRIS, 2 * n))); }
  count(n: number) { return this.counts.length >= n ? this.counts : n > MOST_TRIS ? new Int32Array(n) : (this.counts = new Int32Array(Math.min(MOST_TRIS, 2 * n))); }
  at(n: number) { return this.ats.length >= n ? this.ats : n > MOST_TRIS ? new Int32Array(n) : (this.ats = new Int32Array(Math.min(MOST_TRIS, 2 * n))); }
  takeFloats(n: number): Float32Array<ArrayBuffer> {
    const f = this.floats;
    if (!f || f.length < n) return new Float32Array(n);
    this.floats = null;
    return f;
  }
  giveFloats(f: Float32Array<ArrayBuffer>) {
    if (f.length <= MOST_FLOATS && (!this.floats || this.floats.length < f.length)) this.floats = f;
  }
  get bytes() {
    let b = this.sorted.byteLength + this.id.byteLength + this.counts.byteLength + this.ats.byteLength + (this.floats?.byteLength ?? 0);
    for (const s of this.free) b += s.t.byteLength + s.q.byteLength + s.two.byteLength;
    return b;
  }
}

export const shells = new Shells();
