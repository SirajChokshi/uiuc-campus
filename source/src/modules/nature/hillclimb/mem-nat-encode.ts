import { MeshoptEncoder } from 'meshoptimizer/encoder';
import { AFFINE, BARE, GUESSED, HEAD, LAG, PARA, PIECE, PREV, RATIO, RAW, SAME, SCALE, SHIFT, TABLE, TOP, WHOLE, decodeFloats, decoderReady, guess, keyed, keyedGuess, leans, ord, orderOf, runEnd, type Mesh, type Plan } from './mem-nat-codec.ts';

export const coderReady: Promise<boolean> = MeshoptEncoder.supported ? Promise.all([MeshoptEncoder.ready.then(() => true, () => false), decoderReady()]).then(([a, b]) => a && b) : Promise.resolve(false);

const RUN = 32;
const GAIN = 0.9;

const plan = (mode: number, ref = 0, lag = 0, a = 0, b = 0): Plan => ({ mode, ref, lag, a, b });

function misses(M: Mesh, c: number, p: Plan, keys: Float32Array | null, out: Int32Array, from = 0, to = M.n) {
  const { I, S, n } = M;
  let s = 0;
  if (p.mode === PREV) { for (let i = from; i < to; i++) out[i - from] = ord(I[i * S + c]); return; }
  if (!keys) { for (let i = from; i < to; i++) out[i - from] = s = (s + ord(I[i * S + c]) - ord(guess(M, p, c, i))) | 0; return; }
  for (let i = 0, r = 0; i < to; r++) {
    const end = runEnd(I, n, i);
    for (i = Math.max(i, from); i < end && i < to; i++) out[i - from] = s = (s + ord(I[i * S + c]) - ord(keyedGuess(M, p, c, i, keys[r]))) | 0;
    i = end;
  }
}

function keysOf({ F, I, S, n, B }: Mesh, c: number, mode: number, ref: number) {
  const out: number[] = [];
  for (let i = 0; i < n;) {
    const j = runEnd(I, n, i);
    let s = 0, t = 0;
    if (j - i <= RUN) for (let k = i; k < j; k++) {
      if (mode === SHIFT) { s += B![k * 3 + c] - F[k * S + c]; t++; } else { s += F[k * S + c]; t += F[k * S + ref]; }
    }
    const key = Math.fround(t ? s / t : 0);
    out.push(j - i > RUN || !Number.isFinite(key) ? NaN : key);
    i = j;
  }
  return Float32Array.from(out);
}

function fit({ F, S, n, B }: Mesh, c: number): Plan | null {
  const step = Math.max(1, Math.floor(n / 3000));
  let k = 0, sx = 0, sy = 0, sxx = 0, sxy = 0;
  for (let i = 0; i < n; i += step) { const x = B![i * 3 + c], y = F[i * S + c]; k++; sx += x; sy += y; sxx += x * x; sxy += x * y; }
  const d = k * sxx - sx * sx;
  if (!(Math.abs(d) > 1e-9)) return null;
  const a = (k * sxy - sx * sy) / d, b = (sy - a * sx) / k;
  return Number.isFinite(a) && Number.isFinite(b) ? plan(AFFINE, 0, 0, a, b) : null;
}

function pack(src: Int32Array, count: number, S = 1): Int32Array {
  const parts: Uint8Array[] = [];
  let words = 0;
  for (let i = 0; i < count; i += PIECE) {
    const k = Math.min(PIECE, count - i), p = MeshoptEncoder.encodeVertexBufferLevel(new Uint8Array(src.buffer, src.byteOffset + i * S * 4, k * S * 4), k, S * 4, 2, 1);
    parts.push(p); words += 1 + ((p.length + 3) >> 2);
  }
  const out = new Int32Array(words);
  let at = 0;
  for (const p of parts) { out[at] = p.length; new Uint8Array(out.buffer, at * 4 + 4, p.length).set(p); at += 1 + ((p.length + 3) >> 2); }
  return out;
}

function join(form: number, n: number, S: number, parts: Int32Array[]) {
  const out = new Int32Array(parts.reduce((s, p) => s + p.length, TOP));
  out[0] = form; out[1] = n; out[2] = S;
  let at = TOP;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return new Uint8Array(out.buffer);
}

const finite = (F: Float32Array) => { for (let i = 0; i < F.length; i++) if (!Number.isFinite(F[i])) return false; return true; };

function guessed(M: Mesh, limit: number) {
  const { I, S, n, B } = M, sum = new Int32Array(n), order = orderOf(S), parts: Int32Array[] = [];
  const len = n > 4096 ? 512 : n, probes = n > 4096 ? [0.05, 0.3, 0.55, 0.8].map((f) => Math.floor((n - len) * f)) : [0];
  let runs = 0;
  if (S === 4) for (let i = 0; i < n; i = runEnd(I, n, i)) runs++;
  const runny = runs > 0 && runs * 2.5 < n;
  let total = TOP, leaning = false;
  for (let q = 0; q < S; q++) {
    const c = order[q], plans = [plan(PREV)];
    for (const l of [2, 3, 4, 6]) plans.push(plan(LAG, 0, l));
    for (const l of [3, 4]) plans.push(plan(PARA, 0, l));
    for (let r = 0; r < q; r++) {
      plans.push(plan(SAME, order[r]));
      if (S !== 4 || r > 0) plans.push(plan(SCALE, order[r]));
      if (runny && r === 1) plans.push(plan(RATIO, order[r]));
    }
    if (B && c < 3) {
      const p = fit(M, c);
      if (p) plans.push(p);
      if (runny) plans.push(plan(SHIFT));
    }
    let best = plans[0], low = Infinity, keys: Float32Array | null = null;
    for (const p of plans) {
      const k = keyed(p.mode) ? keysOf(M, c, p.mode, p.ref) : null;
      let cost = k ? (k.length * 0.7 * len * probes.length) / n : 0;
      for (const at of probes) { misses(M, c, p, k, sum, at, at + len); cost += pack(sum, len).length; if (cost >= low) break; }
      if (cost < low) { low = cost; best = p; keys = k; }
    }
    misses(M, c, best, keys, sum);
    let body = pack(sum, n), extra: Int32Array = new Int32Array(0), count = 0;
    if (keys) {
      const K = new Int32Array(keys.buffer);
      extra = pack(K.map(ord), K.length); count = K.length;
    }
    if (body.length > n / 8) {
      const seen = new Map<number, number>(), most = Math.min(4096, n >> 3);
      let ok = true;
      for (let i = 0; i < n; i++) {
        const v = I[i * S + c];
        let k = seen.get(v);
        if (k === undefined) { if (seen.size >= most) { ok = false; break; } seen.set(v, (k = seen.size)); }
        sum[i] = k;
      }
      if (ok) {
        const t = pack(sum, n);
        if (t.length + seen.size < body.length + extra.length) { body = t; extra = Int32Array.from(seen.keys()); count = seen.size; best = plan(TABLE); }
      }
    }
    if (body.length + extra.length >= n) {
      body = new Int32Array(n); extra = new Int32Array(0); count = 0; best = plan(RAW);
      for (let i = 0; i < n; i++) body[i] = I[i * S + c];
    }
    const part = new Int32Array(HEAD + extra.length + body.length);
    part.set([best.mode | (best.ref << 8) | (best.lag << 16), part.length, count, extra.length]);
    new Float64Array(part.buffer, 16, 2).set([best.a, best.b]);
    part.set(extra, HEAD); part.set(body, HEAD + extra.length);
    leaning ||= leans(best.mode);
    parts.push(part); total += part.length;
    if (total * 4 > limit) return null;
  }
  return { bytes: join(GUESSED, n, S, parts), leans: leaning };
}

function same(a: Float32Array, b: Float32Array) {
  const x = new Int32Array(a.buffer, a.byteOffset, a.length), y = new Int32Array(b.buffer, b.byteOffset, b.length);
  if (x.length !== y.length) return false;
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false;
  return true;
}

export interface Coded { bytes: Uint8Array<ArrayBuffer>; leans: boolean }

export function encodeFloats(F: Float32Array, S: number, B: Float32Array | null, { worth = 0.85, must = false, guessing = true } = {}): Coded | null {
  const n = F.length / S, I = new Int32Array(F.buffer, F.byteOffset, F.length);
  if (!n || S > 4 || !Number.isInteger(n)) return null;
  const whole = join(WHOLE, n, S, [pack(I, n, S)]);
  let out: Coded = { bytes: whole, leans: false };
  if (guessing && finite(F)) {
    const base = B && B.length === n * 3 && finite(B) ? B : null;
    const g = guessed({ F, I, S, n, B: base }, Math.min(whole.byteLength * GAIN, F.byteLength * worth));
    if (g && same(F, decodeFloats(g.bytes, base))) out = g;
  }
  if (out.bytes.byteLength <= F.byteLength * worth) return out;
  return must ? { bytes: join(BARE, n, S, [I]), leans: false } : null;
}

export interface Job { pos: Float32Array; rest: { F: Float32Array; S: number }[] }
export interface Done { pos: Coded | null; rest: (Coded | null)[] }

export function encodeMesh({ pos, rest }: Job): Done {
  const coded = rest.map(({ F, S }) => encodeFloats(F, S, pos));
  return { pos: encodeFloats(pos, 3, null, { must: coded.some((c) => c?.leans), guessing: false }), rest: coded };
}
