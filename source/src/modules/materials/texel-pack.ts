

const BITS = 11, LIMIT = 1 << BITS;
const DIRECT = 256, RUNS = 20, SYMBOLS = DIRECT + RUNS;
const ORDER = [1, 0, 2, 3];

function lengths(count: Uint32Array) {
  const len = new Uint8Array(SYMBOLS), w = Int32Array.from(count), ids: number[] = [];
  for (let i = 0; i < SYMBOLS; i++) if (w[i]) ids.push(i);
  if (ids.length === 1) { len[ids[0]] = 1; return len; }
  for (;;) {
    len.fill(0);
    const m = ids.length, leaves = ids.sort((p, q) => w[p] - w[q]), weight = new Float64Array(2 * m), parent = new Int32Array(2 * m);
    for (let i = 0; i < m; i++) weight[i] = w[leaves[i]];
    let li = 0, ni = m, next = m;
    const take = () => (li < m && (ni >= next || weight[li] <= weight[ni]) ? li++ : ni++);
    while (next < 2 * m - 1) { const x = take(), y = take(); weight[next] = weight[x] + weight[y]; parent[x] = parent[y] = next++; }
    const depth = new Uint8Array(2 * m);
    for (let i = next - 2; i >= 0; i--) depth[i] = depth[parent[i]] + 1;
    if (!depth.some((q) => q > BITS)) { for (let i = 0; i < m; i++) len[leaves[i]] = depth[i]; return len; }
    for (const i of ids) w[i] = (w[i] >> 1) | 1;
  }
}

function codes(len: Uint8Array) {
  const out = new Int32Array(SYMBOLS), start = new Int32Array(BITS + 2);
  for (let s = 0; s < SYMBOLS; s++) start[len[s] + 1]++;
  start[1] = 0;
  for (let l = 1; l < BITS; l++) start[l + 1] = (start[l] + start[l + 1]) << 1;
  for (let s = 0; s < SYMBOLS; s++) {
    const l = len[s];
    if (!l) continue;
    let v = start[l]++, r = 0;
    for (let k = 0; k < l; k++, v >>= 1) r = (r << 1) | (v & 1);
    out[s] = (r << 4) | l;
  }
  return out;
}

function plane(d: Uint8Array, c: number, against: number, P: Uint8Array) {
  if (against < 0) for (let i = 0, j = c; i < P.length; i++, j += 4) P[i] = d[j];
  else for (let i = 0, j = c, k = against; i < P.length; i++, j += 4, k += 4) P[i] = d[j] - d[k];
}

function differences(P: Uint8Array, w: number, R: Uint8Array) {
    let prev = 0;
  for (let x = 0; x < w; x++) { const v = ((P[x] - prev) << 24) >> 24; R[x] = ((v << 1) ^ (v >> 7)) & 255; prev = P[x]; }
  for (let y = 1, i = w; y < w; y++) {
    let q = P[i - w], a = P[i];
    let e = ((a - q) << 24) >> 24; R[i++] = ((e << 1) ^ (e >> 7)) & 255;
    for (let x = 1; x < w; x++, i++) {
      const b = P[i - w], v = P[i]; e = ((v - (a + b - q)) << 24) >> 24;
      R[i] = ((e << 1) ^ (e >> 7)) & 255; a = v; q = b;
    }
  }
}

function roughCost(d: Uint8Array, w: number, c: number, against: number) {
  let t = 0;
  const at = (i: number) => (against < 0 ? d[i * 4 + c] : (d[i * 4 + c] - d[i * 4 + against]) & 255);
  for (let y = 1; y < w; y += 5) for (let x = 1, i = y * w + 1; x < w; x++, i++) {
    const e = ((at(i) - (at(i - 1) + at(i - w) - at(i - w - 1))) << 24) >> 24, m = e < 0 ? -e : e;
    t += m < 16 ? m : 16 + (m >> 2);
  }
  return t;
}

export function packTexels(d: Uint8Array): Uint8Array | null {
  const N = d.length >> 2, w = Math.round(Math.sqrt(N));
  if (w * w * 4 !== d.length || w < 64) return null;
  const P = new Uint8Array(N), R = new Uint8Array(N), sym = new Uint16Array(N), buf = new Uint8Array(N * 7 + 4096);
  const count = new Uint32Array(SYMBOLS);
  let o = 0;
  for (const c of ORDER) {
    const against = (c === 0 || c === 2) && roughCost(d, w, c, 1) < roughCost(d, w, c, -1) * 0.95 ? 1 : -1, flag = against < 0 ? 0 : 2;
    plane(d, c, against, P);
    let flat = true;
    for (let i = 1; i < N && flat; i++) flat = P[i] === P[0];
    if (flat) { buf[o++] = flag; buf[o++] = P[0]; continue; }
    differences(P, w, R);
    count.fill(0);
    let n = 0;
    for (let i = 0; i < N; i++) {
      const r = R[i];
      if (r || R[i + 1] || i + 1 >= N) { sym[n++] = r; count[r]++; continue; }
      let j = i + 2;
      while (j < N && !R[j]) j++;
      let run = j - i;
      i = j - 1;
      for (let k = 0; run; k++, run >>= 1) if (run & 1) { const s = k ? DIRECT + k : 0; sym[n++] = s; count[s]++; }
    }
    const len = lengths(count), C = codes(len);
    buf[o++] = 1 | flag; buf.set(len, o); o += SYMBOLS;
    const head = o; o += 4;
    const begin = o;
    let acc = 0, held = 0;
    for (let i = 0; i < n; i++) {
      const e = C[sym[i]];
      acc |= (e >> 4) << held; held += e & 15;
      while (held >= 8) { buf[o++] = acc; acc >>>= 8; held -= 8; }
    }
    if (held) buf[o++] = acc;
    const size = o - begin;
    buf[head] = size; buf[head + 1] = size >> 8; buf[head + 2] = size >> 16; buf[head + 3] = size >>> 24;
    if (o > d.length * 0.8) return null;
  }
  return buf.slice(0, o);
}

export interface UnpackJob { packed: Uint8Array; size: number }

export function unpackTexels(z: Uint8Array, size: number): Uint8Array {
  const N = size >> 2, w = Math.round(Math.sqrt(N)), d = new Uint8Array(size);
  const work = new ArrayBuffer(4 * LIMIT + 4 * N + z.length + 8), T = new Int32Array(work, 0, LIMIT), S = new Uint8Array(work, 4 * LIMIT + 4 * N);
  const planes = [0, 1, 2, 3].map((c) => new Uint8Array(work, 4 * LIMIT + c * N, N)), against: number[] = [];
  S.set(z);
  let at = 0;
  for (const c of ORDER) {
    const mode = z[at++];
    against[c] = mode & 2;
    const O = planes[c];
    if (!(mode & 1)) { O.fill(z[at++]); continue; }
    const C = codes(z.subarray(at, at + SYMBOLS));
    at += SYMBOLS;
    for (let s = 0; s < SYMBOLS; s++) {
      const e = C[s];
      if (!e) continue;
      const l = e & 15, v = ((s >= DIRECT ? (1 << (s - DIRECT)) + 1024 : s & 1 ? ~(s >> 1) : s >> 1) << 4) | l;
      for (let j = e >> 4; j < LIMIT; j += 1 << l) T[j] = v;
    }
    let p = at + 4, acc = 0, held = 0;
    at = p + (z[at] | (z[at + 1] << 8) | (z[at + 2] << 16));
    for (let i = 0; i < N;) {
      acc |= (S[p] | (S[p + 1] << 8) | (S[p + 2] << 16)) << held;
      const k = (31 - held) >> 3;
      p += k; held += k << 3;
      const e = T[acc & (LIMIT - 1)], l = e & 15, v = e >> 4;
      acc >>>= l; held -= l;
      if (v > 255) i += v - 1024; else O[i++] = v;
    }
    let a = 0;
    for (let x = 0; x < w; x++) O[x] = a = (a + O[x]) & 255;
    for (let y = 1, i = w; y < w; y++) {
      let q = O[i - w];
      O[i] = a = (q + O[i]) & 255; i++;
      for (const end = i + w - 1; i < end; i++) { const b = O[i - w]; O[i] = a = (a + b - q + O[i]) & 255; q = b; }
    }
  }
  const [R, G, B, A] = planes, mr = against[0] ? 255 : 0, mb = against[2] ? 255 : 0, out = new Uint32Array(d.buffer);
  if (LITTLE) for (let i = 0; i < N; i++) { const g = G[i]; out[i] = ((R[i] + (g & mr)) & 255) | (g << 8) | (((B[i] + (g & mb)) & 255) << 16) | (A[i] << 24); }
  else for (let i = 0, j = 0; i < N; i++, j += 4) { d[j] = R[i] + (G[i] & mr); d[j + 1] = G[i]; d[j + 2] = B[i] + (G[i] & mb); d[j + 3] = A[i]; }
  return d;
}
const LITTLE = new Uint8Array(Uint32Array.of(1).buffer)[0] === 1;
