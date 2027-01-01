

export const stepsOf = (nx: number, nz: number) => [1, -1, nx * nz, -nx * nz, nx, -nx];

export function inside(q: number, f: number, nx: number, ny: number, nz: number) {
  const x = q % nx, z = ((q / nx) | 0) % nz, y = (q / (nx * nz)) | 0;
  switch (f) {
    case 0: return x < nx - 1;
    case 1: return x > 0;
    case 2: return y < ny - 1;
    case 3: return y > 0;
    case 4: return z < nz - 1;
    default: return z > 0;
  }
}

export function* carry(src: Float32Array, list: Int32Array, links: Uint8Array, nx: number, nz: number, keep: number, passes = 3) {
  const S = src.slice(), st = stepsOf(nx, nz), N = list.length;
  for (let p = 0; p < passes * 2; p++) {
    const back = p & 1;
    for (let i = 0; i < N; i++) {
      const q = list[back ? N - 1 - i : i], m = links[q];
      let v = S[q];
      for (let f = 0; f < 6; f++) if (m & (1 << f)) { const w = S[q + st[f]] * keep; if (w > v) v = w; }
      S[q] = v;
      if ((i & 4095) === 4095) yield;
    }
  }
  return S;
}

export function soften(S: Float32Array, list: Int32Array, links: Uint8Array, nx: number, nz: number) {
  const out = S.slice(), st = stepsOf(nx, nz);
  for (const q of list) {
    let v = S[q] * 2, w = 2;
    for (let f = 0; f < 6; f++) if (links[q] & (1 << f)) { v += S[q + st[f]]; w++; }
    out[q] = v / w;
  }
  return out;
}

export function facing(S: Float32Array, list: Int32Array, links: Uint8Array, nx: number, nz: number, slope: number) {
  const out = new Float32Array(S.length * 6), st = stepsOf(nx, nz);
  for (const q of list) {
    const v = S[q];
    if (v < 1e-4) continue;
    for (let a = 0; a < 6; a += 2) {
      const hi = links[q] & (1 << a) ? S[q + st[a]] : -1, lo = links[q] & (2 << a) ? S[q + st[a + 1]] : -1;
      const d = hi >= 0 && lo >= 0 ? (hi - lo) / 2 : hi >= 0 ? hi - v : lo >= 0 ? v - lo : 0;
      const k = Math.max(-1, Math.min(1, d / (v * slope)));
      out[q * 6 + a] = k; out[q * 6 + a + 1] = -k;
    }
  }
  return out;
}

export function* contrast(S: Float32Array, list: Int32Array, links: Uint8Array, nx: number, nz: number, covered: (q: number) => boolean, passes: number, gain: number) {
  const st = stepsOf(nx, nz), mine = list.filter(covered);
  let A = new Float32Array(S.length), B = new Float32Array(S.length);
  const inn = new Uint8Array(S.length);
  for (const q of mine) { A[q] = Math.log(S[q] + 0.03); inn[q] = 1; }
  for (let p = 0; p < passes; p++) {
    for (const q of mine) {
      let v = A[q], w = 1;
      for (let f = 0; f < 6; f++) if (links[q] & (1 << f) && inn[q + st[f]]) { v += A[q + st[f]]; w++; }
      B[q] = v / w;
    }
    [A, B] = [B, A];
    yield;
  }
  const out = new Float32Array(S.length);
  for (const q of mine) out[q] = Math.tanh((Math.log(S[q] + 0.03) - A[q]) * gain);
  return out;
}
