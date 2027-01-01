
type Spent = ArrayBuffer & { transfer?(n: number): ArrayBuffer };

export function drop(a: ArrayBufferView | ArrayBufferLike | null | undefined) {
  const b = (ArrayBuffer.isView(a) ? a.buffer : a) as Spent | undefined;
  if (b && b.byteLength && typeof b.transfer === 'function') try { b.transfer(0); } catch {   }
}

export const KEPT = 4 << 20;

export class Copies<T extends ArrayBufferView> {
  private all = new Map<number, T>();
  private bytes = 0;
  get(n: number) {
    const v = this.all.get(n);
    if (v) { this.all.delete(n); this.all.set(n, v); }
    return v;
  }
  set(n: number, v: T) {
    this.all.set(n, v); this.bytes += v.byteLength;
    for (const [k, o] of this.all) {
      if (this.bytes <= KEPT || this.all.size <= 4) break;
      this.all.delete(k); this.bytes -= o.byteLength; drop(o);
    }
    return v;
  }
}

export function spendJob(job: { series: { a: ArrayBufferView }[]; index: ArrayBufferView[]; maps?: { px: ArrayBufferView }[] }, kept: readonly ArrayBufferLike[]) {
  const out = new Set<ArrayBufferLike>(kept), seen = new Set<ArrayBufferLike>();
  const one = (a: ArrayBufferView) => { const b = a.buffer; if (!out.has(b) && !seen.has(b)) { seen.add(b); drop(b); } };
  for (const s of job.series) one(s.a);
  for (const i of job.index) one(i);
  for (const m of job.maps ?? []) one(m.px);
}
