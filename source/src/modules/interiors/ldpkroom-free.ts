

type Spent = ArrayBuffer & { transfer?(n: number): ArrayBuffer };

export const freed = { bytes: 0 };

export function spend(a: ArrayBufferView | ArrayBuffer | null | undefined): number {
  if (!a) return 0;
  const b = (ArrayBuffer.isView(a) ? a.buffer : a) as Spent;
  const n = b.byteLength;
  if (!n || n !== a.byteLength || !(b instanceof ArrayBuffer) || typeof b.transfer !== 'function') return 0;
  try { b.transfer(0); } catch { return 0; }
  if (!freed.bytes) {
    const notes = (globalThis as { __cut?: { notes?: Record<string, Record<string, unknown>> } }).__cut?.notes;
    if (notes) (notes.ldpkroom ??= {}).freed = freed;
  }
  freed.bytes += n;
  return n;
}

export function spendLevels(levels: readonly { data: ArrayBufferView }[] | null | undefined): number {
  let n = 0;
  if (levels) for (const l of levels) n += spend(l.data);
  return n;
}

export function spendLater(levels: Promise<readonly { data: ArrayBufferView }[] | null> | null | undefined) {
  levels?.then(spendLevels, () => {});
}
