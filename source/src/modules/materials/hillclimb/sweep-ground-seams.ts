
export function seamRows(A: Uint8Array, Nm: Uint8Array, n: number, g: number, run: number): Float32Array {
  const S = n / run, G = new Int32Array(n * S), T = new Int32Array(n * S), raw = new Float32Array(n), mask = n - 1;
  for (let y = 0; y < n; y++) {
    let p = y * n * 4 + 1, o = y * S;
    for (let s = 0; s < S; s++, o++) {
      let v = 0, t = 0;
      for (const end = p + run * 4; p < end; p += 4) { v += A[p]; const d = Nm[p] - 128; t += d < 0 ? -d : d; }
      G[o] = v; T[o] = t;
    }
  }
  const U = new Int32Array(S), D = new Int32Array(S);
  for (let j = 1; j <= g; j++) for (let s = 0; s < S; s++) { U[s] += G[j * S + s]; D[s] += G[((n - j) & mask) * S + s]; }
  for (let y = 0; y < n; y++) {
    let v = 0;
    const o = y * S;
    for (let s = 0; s < S; s++) {
      const up = U[s], dn = D[s], line = G[o + s] * g, lo = (up < dn ? up : dn) - line;
      v += (up > dn ? up - dn : dn - up) + (lo > 0 ? lo : 0) + T[o + s] * g;
    }
    raw[y] = v;
    const a = ((y + g + 1) & mask) * S, b = ((y + 1) & mask) * S, c = ((y - g) & mask) * S;
    for (let s = 0; s < S; s++) { U[s] += G[a + s] - G[b + s]; D[s] += G[o + s] - G[c + s]; }
  }
  return raw;
}

const peak = (v: number, a: number, c: number) => v - Math.min(Math.max(v, Math.min(a, c)), Math.max(a, c));

export function lineMeans(A: Uint8Array, Nm: Uint8Array, O: Uint8Array, n: number, alongY: boolean): Float32Array {
  const mask = n - 1, on = Math.sqrt(O.length / 4), r = n / on, gap = Math.max(2, n >> 7);
  const sum = new Float64Array(n), out = new Float32Array(n), col = new Int32Array(n);
  for (let x = 0; x < n; x++) col[x] = ((x / r) | 0) * 4;
  if (alongY) {
    for (let y = 0; y < n; y++) {
      const row = y * n * 4, ra = ((y - gap) & mask) * n * 4, rc = ((y + gap) & mask) * n * 4, oy = ((y / r) | 0) * on * 4;
      let t2 = 0;
      for (let x = 0; x < n; x += 2) {
        const k = x * 4, p = row + k, pa = ra + k, pc = rc + k, o = oy + col[x];
        const v = A[p] + A[p + 1] * 2 + A[p + 2], a = A[pa] + A[pa + 1] * 2 + A[pa + 2], c = A[pc] + A[pc + 1] * 2 + A[pc + 2];
        const d = peak(v, a, c), t = Nm[p + 1] - 128;
        t2 += 2 * (d - (255 - O[o])) - O[o + 2] - 4 * Math.abs(t);
      }
      sum[y] = t2 / 2;
    }
  } else {
    const L = new Int32Array(n), S = new Int32Array(n);
    for (let y = 0; y < n; y += 2) {
      const row = y * n * 4, oy = ((y / r) | 0) * on * 4;
      for (let x = 0, p = row; x < n; x++, p += 4) L[x] = A[p] + A[p + 1] * 2 + A[p + 2];
      for (let x = 0; x < n; x++) {
        const v = L[x], a = L[(x - gap) & mask], c = L[(x + gap) & mask], o = oy + col[x];
        const d = peak(v, a, c), t = Nm[row + x * 4] - 128;
        S[x] += 2 * (d - (255 - O[o])) - O[o + 2] - 4 * Math.abs(t);
      }
    }
    for (let x = 0; x < n; x++) sum[x] = S[x] / 2;
  }
  for (let i = 0; i < n; i++) out[i] = sum[i] / (n / 2);
  return out;
}

const LIN = Float64Array.from({ length: 256 }, (_, i) => (i / 255) ** 2.2);

export function cellSums(A: Uint8Array, n: number, cols: number, colOf: (x: number) => number, rowOf: (y: number) => number, C: Float64Array, cnt: Float64Array) {
  const at = new Int32Array(n);
  for (let x = 0; x < n; x += 2) at[x] = colOf(x);
  for (let y = 0; y < n; y += 2) {
    const r = rowOf(y) * cols;
    for (let x = 0, p = y * n * 4; x < n; x += 2, p += 8) {
      const i = r + at[x], c = i * 3;
      C[c] += LIN[A[p]]; C[c + 1] += LIN[A[p + 1]]; C[c + 2] += LIN[A[p + 2]];
      cnt[i]++;
    }
  }
}
