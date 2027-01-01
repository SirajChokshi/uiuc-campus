// Frees the bytes of a texture command once the renderer has copied them, instead of leaving them to the collector.
// The planner transfers each of them on its own, and the WebGPU renderer keeps none past the upload.

export const freedTex = { bytes: 0, n: 0 };

function free(b) {
  if (!(b instanceof ArrayBuffer) || !b.byteLength || typeof b.transfer !== 'function') return;
  const n = b.byteLength;
  try { b.transfer(0); } catch { return; }
  freedTex.bytes += n; freedTex.n++;
}

/** Wraps `apply` of the loader. `apply` must upload a texture before it returns. */
export function freeUploaded(apply) {
  return (c) => {
    const r = apply(c);
    if (c.op === 'tex') { free(c.buf); if (c.spare) free(c.spare.buf); }
    return r;
  };
}
