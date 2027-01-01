

type Movable = ArrayBuffer & { transfer?(n: number): ArrayBuffer };

export function free(x: ArrayBufferView | ArrayBuffer | null | undefined) {
  if (!x) return;
  const b = (ArrayBuffer.isView(x) ? x.buffer : x) as Movable;
  if (!(b instanceof ArrayBuffer) || !b.byteLength || !b.transfer) return;
  try { b.transfer(0); } catch {   }
}
