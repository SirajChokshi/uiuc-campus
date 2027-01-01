

export const freedTex = { bytes: 0, n: 0 };

function free(b) {
  if (!(b instanceof ArrayBuffer) || !b.byteLength || typeof b.transfer !== 'function') return;
  const n = b.byteLength;
  try { b.transfer(0); } catch { return; }
  freedTex.bytes += n; freedTex.n++;
}

export function freeUploaded(apply) {
  return (c) => {
    const r = apply(c);
    if (c.op === 'tex') { free(c.buf); if (c.spare) free(c.spare.buf); }
    return r;
  };
}
