
const dec = (v) => v / 127.5 - 1;
const enc = (v) => Math.max(0, Math.min(255, Math.round(127.5 + v * 127.5)));

export function packGrain(a, b, roughWeight) {
  const n = a.length / 4;
  let tt = 0, tr = 0, tc = 0, rr = 0, cc = 0, rc = 0;
  for (let i = 0; i < n; i += 2) {
    const t = dec(a[i * 4 + 2]), r = dec(b[i * 4]), c = dec(b[i * 4 + 1]);
    tt += t * t; tr += t * r; tc += t * c; rr += r * r; cc += c * c; rc += r * c;
  }
  tt = Math.max(tt, 1e-6);
  const kr = tr / tt, kc = tc / tt;
  const R = Math.max(rr - kr * tr, 1e-6), C = Math.max(cc - kc * tc, 1e-6), X = rc - kr * tc;
  const wr = roughWeight, wc = 1 - roughWeight, sr = Math.sqrt(R), sc = Math.sqrt(C);
  const A = wr * wr, B = wc * wc, M = (wr * wc * X) / (sr * sc);
  const ang = 0.5 * Math.atan2(2 * M, A - B), ux = Math.cos(ang), uy = Math.sin(ang);
  const gr = (ux * wr) / sr, gc = (uy * wc) / sc;
  const S = gr * gr * R + gc * gc * C + 2 * gr * gc * X;
  const lr = (gr * R + gc * X) / S, lc = (gc * C + gr * X) / S;
  const back = (tot, k, t, l) => Math.min(1.6, Math.sqrt(Math.sqrt(tot / Math.max(k * t + l * l * S, tot * 0.05))));
  const br = back(rr, kr, tr, lr), bc = back(cc, kc, tc, lc);
  const scale = 0.33 / Math.sqrt(S / (n / 2));
  const d = new Uint8Array(n * 4);
  for (let i = 0; i < n * 4; i += 4) {
    const t = dec(a[i + 2]);
    d[i] = a[i]; d[i + 1] = a[i + 1]; d[i + 2] = a[i + 2];
    d[i + 3] = enc((gr * (dec(b[i]) - kr * t) + gc * (dec(b[i + 1]) - kc * t)) * scale);
  }
  return { d, fit: [kr * br, (lr * br) / scale, kc * bc, (lc * bc) / scale] };
}

function tap(d, N, u, v, c) {
  const x = u * N - 0.5, y = v * N - 0.5, x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
  const at = (i, j) => d[((((j % N) + N) % N) * N + (((i % N) + N) % N)) * 4 + c];
  return (at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx) * (1 - fy) + (at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx) * fy;
}

export const WEATHER_TILE = [10, 12];

export function packWeather(field, streak, N) {
  const d = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = (y * N + x) * 4;
    d[i] = field[i]; d[i + 1] = field[i + 2]; d[i + 3] = field[i + 1];
    d[i + 2] = tap(streak, N, ((x + 0.5) / N) * 2, (y + 0.5) / N, 0);
  }
  return d;
}

const lin = (c) => c * (c * (c * 0.305306011 + 0.682171111) + 0.012522878);
export function meanOf(d) {
  const m = [0, 0, 0], L = Float32Array.from({ length: 256 }, (_, i) => lin(i / 255));
  let k = 0;
  for (let i = 0; i < d.length; i += 28) { m[0] += L[d[i]]; m[1] += L[d[i + 1]]; m[2] += L[d[i + 2]]; k++; }
  return m.map((v) => v / k);
}
