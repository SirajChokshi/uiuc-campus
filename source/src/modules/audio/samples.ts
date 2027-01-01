

type Samples = Float32Array<ArrayBuffer>;

function free(x: Samples) { (x.buffer as ArrayBuffer & { transfer?(n: number): ArrayBuffer }).transfer?.(0); }

export function eachChannel(b: AudioBuffer, count: number, n: number, use: (x: Float32Array) => void) {
  const x: Samples = new Float32Array(n);
  try { for (let c = 0; c < count; c++) { b.copyFromChannel(x, c); use(x); } } finally { free(x); }
}

export function withChannel<T>(b: AudioBuffer, c: number, use: (x: Float32Array) => T): T {
  const x: Samples = new Float32Array(b.length);
  try { b.copyFromChannel(x, c); return use(x); } finally { free(x); }
}

export function withSlice<T>(b: AudioBuffer, c: number, at: number, n: number, use: (x: Float32Array<ArrayBuffer>) => T): T {
  const x: Samples = new Float32Array(n);
  try { b.copyFromChannel(x, c, at); return use(x); } finally { free(x); }
}
