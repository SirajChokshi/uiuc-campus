import * as THREE from 'three/webgpu';

function perlin(rng: () => number, period: number) {
  const gx = new Float32Array(period * period), gy = new Float32Array(period * period);
  for (let i = 0; i < gx.length; i++) { const a = rng() * Math.PI * 2; gx[i] = Math.cos(a); gy[i] = Math.sin(a); }
  const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
  return (u: number, v: number) => {
    const x = u * period, y = v * period, i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j;
    const i0 = i % period, i1 = (i + 1) % period, j0 = (j % period) * period, j1 = ((j + 1) % period) * period;
    const a = gx[j0 + i0] * fx + gy[j0 + i0] * fy, b = gx[j0 + i1] * (fx - 1) + gy[j0 + i1] * fy;
    const c = gx[j1 + i0] * fx + gy[j1 + i0] * (fy - 1), d = gx[j1 + i1] * (fx - 1) + gy[j1 + i1] * (fy - 1);
    const sx = fade(fx), sy = fade(fy), top = a + (b - a) * sx;
    return (top + (c + (d - c) * sx - top) * sy) * 1.5;
  };
}

function worley(rng: () => number, period: number) {
  const pts = Float32Array.from({ length: period * period * 2 }, rng);
  return (u: number, v: number) => {
    const x = u * period, y = v * period, i = Math.floor(x), j = Math.floor(y);
    let best = 9;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
      const k = ((((j + b + period) % period) * period) + ((i + a + period) % period)) * 2;
      const dx = i + a + pts[k] - x, dy = j + b + pts[k + 1] - y;
      best = Math.min(best, dx * dx + dy * dy);
    }
    return 1 - Math.min(1, Math.sqrt(best));
  };
}

function fbm(make: (p: number) => (u: number, v: number) => number, period: number, octaves: number, gain = 0.5) {
  const o = Array.from({ length: octaves }, (_, i) => make(period << i));
  return (u: number, v: number) => { let s = 0, a = 1; for (const f of o) { s += f(u, v) * a; a *= gain; } return s; };
}

function equalise(ch: Float32Array, amount: number) {
  const sorted = ch.slice().sort(), n = ch.length, lo = sorted[Math.floor(n * 0.005)], hi = sorted[Math.floor(n * 0.995)];
  const lut = new Float32Array(257);
  for (let i = 0, k = 0; i <= 256; i++) {
    const x = lo + ((hi - lo) * i) / 256;
    while (k < n - 1 && sorted[k] < x) k++;
    lut[i] = (i / 256) * (1 - amount) + (k / n) * amount;
  }
  for (let i = 0; i < n; i++) { const x = Math.min(0.99999, Math.max(0, (ch[i] - lo) / (hi - lo))) * 256, j = x | 0; ch[i] = lut[j] + (lut[j + 1] - lut[j]) * (x - j); }
}

export function makeNoise(rng: () => number, size = 256) {
  const P = (p: number) => perlin(rng, p), W = (p: number) => worley(rng, p);
  const warpX = fbm(P, 4, 2), warpY = fbm(P, 4, 2);
  const base = fbm(P, 4, 5, 0.5), cells = fbm(W, 5, 4, 0.5);
  const fine = fbm(P, 8, 4, 0.55), fineCells = fbm(W, 8, 3, 0.55);
  const broad = fbm(P, 3, 3);
  const wisp = fbm(P, 6, 4, 0.55);
  const ch = [0, 1, 2, 3].map(() => new Float32Array(size * size));
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size, i = y * size + x;
    const wu = (u + 1 + warpX(u, v) * 0.025) % 1, wv = (v + 1 + warpY(u, v) * 0.025) % 1;
    ch[0][i] = base(wu, wv) * 1.1 + cells(wu, wv) * 0.8;
    ch[1][i] = fine(u, v) * 0.5 + fineCells(u, v);
    ch[2][i] = broad(u, v);
    ch[3][i] = -Math.abs(wisp(wu, wv)) + base(wv, wu) * 0.5;
  }
  equalise(ch[0], 0.8); equalise(ch[1], 0.6); equalise(ch[2], 0.7); equalise(ch[3], 0.5);
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) for (let c = 0; c < 4; c++) data[i * 4 + c] = Math.round(ch[c][i] * 255);
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function perlin3(rng: () => number, period: number) {
  const n = period ** 3, g = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const z = rng() * 2 - 1, a = rng() * Math.PI * 2, r = Math.sqrt(1 - z * z);
    g[i * 3] = r * Math.cos(a); g[i * 3 + 1] = r * Math.sin(a); g[i * 3 + 2] = z;
  }
  const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
  const at = (i: number, j: number, k: number, x: number, y: number, z: number) => { const o = ((k * period + j) * period + i) * 3; return g[o] * x + g[o + 1] * y + g[o + 2] * z; };
  return (u: number, v: number, w: number) => {
    const x = u * period, y = v * period, z = w * period, i = Math.floor(x), j = Math.floor(y), k = Math.floor(z);
    const fx = x - i, fy = y - j, fz = z - k, i1 = (i + 1) % period, j1 = (j + 1) % period, k1 = (k + 1) % period;
    const sx = fade(fx), sy = fade(fy), sz = fade(fz);
    const plane = (kk: number, dz: number) => {
      const a = at(i, j, kk, fx, fy, dz), b = at(i1, j, kk, fx - 1, fy, dz), c = at(i, j1, kk, fx, fy - 1, dz), d = at(i1, j1, kk, fx - 1, fy - 1, dz);
      const t = a + (b - a) * sx; return t + (c + (d - c) * sx - t) * sy;
    };
    const p = plane(k, fz); return (p + (plane(k1, fz - 1) - p) * sz) * 1.8;
  };
}

function worley3(rng: () => number, period: number) {
  const pts = Float32Array.from({ length: period ** 3 * 3 }, rng);
  return (u: number, v: number, w: number) => {
    const x = u * period, y = v * period, z = w * period, i = Math.floor(x), j = Math.floor(y), k = Math.floor(z);
    let best = 9;
    for (let c = -1; c <= 1; c++) {
      const kk = ((k + c + period) % period) * period;
      for (let b = -1; b <= 1; b++) {
        const jj = (kk + ((j + b + period) % period)) * period;
        for (let a = -1; a <= 1; a++) {
          const o = (jj + ((i + a + period) % period)) * 3;
          const dx = i + a + pts[o] - x, dy = j + b + pts[o + 1] - y, dz = k + c + pts[o + 2] - z, d = dx * dx + dy * dy + dz * dz;
          if (d < best) best = d;
        }
      }
    }
    return 1 - Math.min(1, Math.sqrt(best));
  };
}

function spread(ch: Float32Array, amount: number) {
  const n = ch.length, B = 1024, hist = new Uint32Array(B), stride = Math.max(1, (n / 65536) | 0);
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < n; i += stride) { const v = ch[i]; if (v < lo) lo = v; if (v > hi) hi = v; }
  const k = (B - 0.01) / Math.max(hi - lo, 1e-9);
  let total = 0;
  for (let i = 0; i < n; i += stride) { hist[((ch[i] - lo) * k) | 0]++; total++; }
  const q = new Float32Array(B + 1);
  for (let i = 0; i < B; i++) q[i + 1] = q[i] + hist[i] / total;
  let a = 0, b = B;
  while (a < B && q[a] < 0.003) a++;
  while (b > a + 1 && q[b] > 0.997) b--;
  for (let i = 0; i <= B; i++) q[i] = Math.min(1, q[i]) * amount + Math.min(1, Math.max(0, (i - a) / (b - a))) * (1 - amount);
  for (let i = 0; i < n; i++) {
    let x = (ch[i] - lo) * k;
    x = x < 0 ? 0 : x > B - 0.001 ? B - 0.001 : x;
    const j = x | 0; ch[i] = q[j] + (q[j + 1] - q[j]) * (x - j);
  }
}

function gradientGrid(out: Float32Array, S: number, D: number, px: number, py: number, amp: number, rng: () => number) {
  const pz = D > 1 ? px : 1, g = new Float32Array(px * py * pz * 3);
  for (let i = 0; i < g.length; i += 3) {
    const z = D > 1 ? rng() * 2 - 1 : 0, a = rng() * 6.2831853, r = Math.sqrt(1 - z * z) * amp * (D > 1 ? 1.8 : 1.5);
    g[i] = r * Math.cos(a); g[i + 1] = r * Math.sin(a); g[i + 2] = z * amp * 1.8;
  }
  const axis = (N: number, p: number, wrap: number) => {
    const c0 = new Int32Array(N), c1 = new Int32Array(N), f = new Float32Array(N), s = new Float32Array(N);
    for (let i = 0; i < N; i++) { const x = ((i + 0.5) / N) * p, c = Math.floor(x), t = x - c; c0[i] = (c % wrap) * 3; c1[i] = ((c + 1) % wrap) * 3; f[i] = t; s[i] = t * t * t * (t * (t * 6 - 15) + 10); }
    return { c0, c1, f, s };
  };
  const X = axis(S, px, px), Y = axis(S, py, py), Z = axis(D, D > 1 ? px : 0, pz);
  const { c0, c1, f, s } = X;
  let i = 0;
  for (let z = 0; z < D; z++) {
    const z0 = Z.c0[z] * px * py, z1 = Z.c1[z] * px * py, fz = Z.f[z], fz1 = fz - 1, sz = Z.s[z];
    for (let y = 0; y < S; y++) {
      const a0 = z0 + Y.c0[y] * px, b0 = z0 + Y.c1[y] * px, a1 = z1 + Y.c0[y] * px, b1 = z1 + Y.c1[y] * px;
      const fy = Y.f[y], fy1 = fy - 1, sy = Y.s[y];
      for (let x = 0; x < S; x++, i++) {
        const fx = f[x], fx1 = fx - 1, sx = s[x], x0 = c0[x], x1 = c1[x];
        let o = a0 + x0; const p0 = g[o] * fx + g[o + 1] * fy + g[o + 2] * fz;
        o = a0 + x1; const q0 = p0 + (g[o] * fx1 + g[o + 1] * fy + g[o + 2] * fz - p0) * sx;
        o = b0 + x0; const p1 = g[o] * fx + g[o + 1] * fy1 + g[o + 2] * fz;
        o = b0 + x1; const lo = q0 + (p1 + (g[o] * fx1 + g[o + 1] * fy1 + g[o + 2] * fz - p1) * sx - q0) * sy;
        if (D === 1) { out[i] += lo; continue; }
        o = a1 + x0; const p2 = g[o] * fx + g[o + 1] * fy + g[o + 2] * fz1;
        o = a1 + x1; const q2 = p2 + (g[o] * fx1 + g[o + 1] * fy + g[o + 2] * fz1 - p2) * sx;
        o = b1 + x0; const p3 = g[o] * fx + g[o + 1] * fy1 + g[o + 2] * fz1;
        o = b1 + x1; const hi = q2 + (p3 + (g[o] * fx1 + g[o + 1] * fy1 + g[o + 2] * fz1 - p3) * sx - q2) * sy;
        out[i] += lo + (hi - lo) * sz;
      }
    }
  }
}

function lumpGrid(S: number, cells: number, rng: () => number) {
  const low = -1, out = new Float32Array(S * S).fill(low), k = S / cells, ik2 = 1 / (k * k), m = S - 1;
  for (let cy = 0; cy < cells; cy++) for (let cx = 0; cx < cells; cx++) {
    const px = (cx + rng()) * k - 0.5, py = (cy + rng()) * k - 0.5, t = rng(), r = 0.6 + 0.55 * t * t;
    const e = r * r - low, R = Math.sqrt(e) * k;
    for (let y = Math.ceil(py - R); y <= py + R; y++) {
      const ey = e - (y - py) ** 2 * ik2; if (ey <= 0) continue;
      const w = Math.sqrt(ey) * k, row = (y & m) * S;
      for (let x = Math.ceil(px - w); x <= px + w; x++) {
        const v = low + ey - (x - px) * (x - px) * ik2, o = row + (x & m);
        if (v > out[o]) out[o] = v;
      }
    }
  }
  for (let i = 0; i < out.length; i++) { const v = out[i] + 0.5; out[i] = v > 0 ? Math.sqrt(v) : v * 0.6; }
  return out;
}

function upGrid(a: Float32Array, S: number, D = 1) {
  const m = S - 1, N = S * 2;
  const X = new Float32Array(a.length * 2);
  for (let row = 0, o = 0; row < a.length; row += S) for (let x = 0; x < S; x++) {
    const v = a[row + x] * 0.75;
    X[o++] = v + a[row + ((x - 1) & m)] * 0.25; X[o++] = v + a[row + ((x + 1) & m)] * 0.25;
  }
  const blend = (out: Float32Array, o: number, src: Float32Array, i0: number, i1: number, len: number) => {
    for (let i = 0; i < len; i++) out[o + i] = src[i0 + i] * 0.75 + src[i1 + i] * 0.25;
  };
  const Y = new Float32Array(X.length * 2);
  for (let z = 0, o = 0; z < D; z++) {
    const b = z * S * N;
    for (let y = 0; y < S; y++, o += 2 * N) {
      blend(Y, o, X, b + y * N, b + ((y - 1) & m) * N, N);
      blend(Y, o + N, X, b + y * N, b + ((y + 1) & m) * N, N);
    }
  }
  if (D === 1) return Y;
  const Z = new Float32Array(Y.length * 2), P = N * N;
  for (let z = 0; z < D; z++) { blend(Z, 2 * z * P, Y, z * P, ((z - 1) & m) * P, P); blend(Z, (2 * z + 1) * P, Y, z * P, ((z + 1) & m) * P, P); }
  return Z;
}

function cells3(S: number, cells: number, rng: () => number) {
  const out = new Float32Array(S ** 3).fill(1e9), k = S / cells, m = S - 1, R = 1.1 * k, R2 = R * R;
  for (let cz = 0; cz < cells; cz++) for (let cy = 0; cy < cells; cy++) for (let cx = 0; cx < cells; cx++) {
    const px = (cx + 0.1 + 0.8 * rng()) * k, py = (cy + 0.1 + 0.8 * rng()) * k, pz = (cz + 0.1 + 0.8 * rng()) * k;
    for (let z = Math.ceil(pz - R); z <= pz + R; z++) {
      const dz = (z - pz) ** 2, rz = R2 - dz; if (rz <= 0) continue;
      const zo = (z & m) * S, wy = Math.sqrt(rz);
      for (let y = Math.ceil(py - wy); y <= py + wy; y++) {
        const dy = dz + (y - py) ** 2, ry = R2 - dy; if (ry <= 0) continue;
        const row = (zo + (y & m)) * S, wx = Math.sqrt(ry), x1 = Math.floor(px + wx);
        for (let x = Math.ceil(px - wx); x <= x1; x++) {
          const v = dy + (x - px) * (x - px), o = row + (x & m);
          if (v < out[o]) out[o] = v;
        }
      }
    }
  }
  for (let i = 0; i < out.length; i++) out[i] = Math.sqrt(Math.min(out[i], R2)) / k;
  return out;
}

function billows(rng: () => number, S: number) {
  const C = S >> 1, Q = S >> 2, n = S ** 3;
  const l0 = upGrid(cells3(Q, 4, rng), Q, Q), l1 = cells3(C, 8, rng);
  const pc = new Float32Array(Q ** 3); gradientGrid(pc, Q, Q, 3, 3, 1, rng);
  const pcc = upGrid(pc, Q, Q); gradientGrid(pcc, C, C, 8, 8, 0.45, rng);
  for (let i = 0; i < l0.length; i++) {
    const a = 0.75 - l0[i] + pcc[i] * 0.45, b = (0.8 - l1[i]) * 0.5;
    l0[i] = Math.max(a + b * 0.45, b + a * 0.6 - 0.02);
  }
  const r = upGrid(l0, C, C);
  const f1 = cells3(C, 7, rng), f2 = cells3(C, 12, rng);
  for (let i = 0; i < f1.length; i++) f1[i] = 0.8 - f1[i] + (0.8 - f2[i]) * 0.55;
  spread(f1, 0.6);
  const data = new Uint8Array(n * 2), m = C - 1, sh = Math.log2(C);
  const fine = new Uint8Array(f1.length);
  for (let j = 0; j < f1.length; j++) fine[j] = f1[j] * 255 + 0.5;
  let i = 0;
  for (let z = 0; z < S; z++) for (let y = 0; y < S; y++) {
    const row = (((z & m) << sh) | (y & m)) << sh, row2 = (((y + 11) & m) << sh | (z & m)) << sh;
    for (let x = 0; x < S; x++, i++) { r[i] += (f1[row + (x & m)] - 0.5) * 0.13; data[i * 2 + 1] = fine[row2 + (x & m)]; }
  }
  spread(r, 0.6);
  for (i = 0; i < n; i++) data[i * 2] = r[i] * 255 + 0.5;
  return data;
}

function tap(a: Float32Array, S: number, x: number, y: number) {
  x += S * 64 - 0.5; y += S * 64 - 0.5;
  const i = x | 0, j = y | 0, fx = x - i, fy = y - j, m = S - 1, i0 = i & m, i1 = (i + 1) & m, j0 = (j & m) * S, j1 = ((j + 1) & m) * S;
  const t = a[j0 + i0] + (a[j0 + i1] - a[j0 + i0]) * fx;
  return t + (a[j1 + i0] + (a[j1 + i1] - a[j1 + i0]) * fx - t) * fy;
}
const fbmGrid = (S: number, px: number, py: number, oct: number, rng: () => number, gain = 0.5) => {
  const a = new Float32Array(S * S);
  for (let o = 0, w = 1; o < oct; o++, w *= gain, px *= 2, py *= 2) gradientGrid(a, S, 1, px, py, w, rng);
  return a;
};
function gridTexture(ch: Float32Array[], S: number) {
  const data = new Uint8Array(S * S * 4);
  for (let c = 0; c < 4; c++) { const v = ch[c]; for (let i = 0; i < S * S; i++) data[i * 4 + c] = v[i] * 255 + 0.5; }
  const tex = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

function discGrid(S: number, side: number, rMin: number, rMax: number, reach: number, bias: (x: number, y: number) => number, rng: () => number) {
  const out = new Float32Array(S * S).fill(-reach), m = S - 1;
  const k = S / side;
  for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) {
    const px = (i + rng()) * k, py = (j + rng()) * k, t = rng(), r = (rMin + (rMax - rMin) * t * t) * bias(px / S, py / S), R = r + reach;
    for (let y = Math.ceil(py - R); y <= py + R; y++) {
      const dy = y - py, w = Math.sqrt(Math.max(0, R * R - dy * dy)), row = (y & m) * S;
      for (let x = Math.ceil(px - w); x <= px + w; x++) {
        const dx = x - px, v = r - Math.sqrt(dx * dx + dy * dy), o = row + (x & m);
        if (v > out[o]) out[o] = v;
      }
    }
  }
  return out;
}

export function makeCloudMap(rng: () => number) {
  const C = 256;
  const groups = fbmGrid(128, 3, 3, 3, rng); spread(groups, 0.7);
  const grow = fbmGrid(128, 5, 4, 3, rng); spread(grow, 0.7);
  const wx = fbmGrid(128, 6, 6, 3, rng), wy = fbmGrid(128, 6, 6, 3, rng);
  const rough = fbmGrid(C, 14, 14, 4, rng, 0.55);
  const at = (a: Float32Array, x: number, y: number) => tap(a, 128, x * 128, y * 128);
  const bias = (x: number, y: number) => 0.6 + 0.7 * at(groups, x, y);
  const big = discGrid(C, 8, 8, 20, 24, bias, rng);
  const small = discGrid(C, 15, 4, 9, 16, bias, rng);
  const lay = new Float32Array(C * C);
  for (let y = 0, i = 0; y < C; y++) for (let x = 0; x < C; x++, i++) {
    const sx = x + at(wx, x / C, y / C) * 7, sy = y + at(wy, x / C, y / C) * 7;
    const a = tap(big, C, sx, sy), b = tap(small, C, sx, sy) - 3.5;
    const mx = Math.max(a, b);
    lay[i] = mx + Math.log(1 + Math.exp(-Math.abs(a - b) * 0.4)) * 2.5 + rough[i] * 2.5 + (at(groups, x / C, y / C) - 0.5) * 4;
  }
  spread(lay, 0.8);
  const lumps = lumpGrid(C, 12, rng), pebbles = lumpGrid(C, 28, rng);
  const bands = fbmGrid(C, 4, 7, 5, rng, 0.55);
  const deck = new Float32Array(C * C);
  for (let y = 0, i = 0; y < C; y++) for (let x = 0; x < C; x++, i++) {
    const sx = x + at(wx, y / C, x / C) * 12, sy = y + at(wy, y / C, x / C) * 12;
    deck[i] = bands[i] * 0.9 + tap(lumps, C, sx, sy * 2) * 0.75 + tap(pebbles, C, sx, sy) * 0.35;
  }
  spread(deck, 0.7);
  const up = (a: Float32Array, s = C) => { for (; s < 512; s *= 2) a = upGrid(a, s); return a; };
  const gaps = fbmGrid(C, 30, 30, 2, rng); spread(gaps, 0.8);
  const shade = Float32Array.from(lay, (v, i) => v * 0.45 + gaps[i] * 0.55 + at(groups, (i % C) / C, ((i / C) | 0) / C) * 0.25);
  spread(shade, 1);
  return gridTexture([up(lay), up(grow, 128), up(shade), up(deck)], 512);
}

export function makeCirrusMap(rng: () => number) {
  const S = 512, C = 256;
  const flow = fbmGrid(128, 2, 2, 2, rng), drag = fbmGrid(128, 3, 3, 2, rng), curl = fbmGrid(C, 8, 8, 3, rng);
  const strand = fbmGrid(S, 12, 80, 3, rng, 0.65), streak = fbmGrid(C, 5, 18, 4, rng, 0.6), puff = fbmGrid(C, 12, 12, 3, rng, 0.6);
  const patch = fbmGrid(128, 3, 4, 4, rng, 0.5), swell = fbmGrid(128, 4, 5, 3, rng);
  spread(patch, 0.6); spread(swell, 0.5);
  const r = new Float32Array(S * S), g = new Float32Array(C * C), bx = new Float32Array(C * C), by = new Float32Array(C * C);
  for (let y = 0, i = 0; y < C; y++) for (let x = 0; x < C; x++, i++) {
    bx[i] = tap(drag, 128, x / 2, y / 2) * 10 + curl[i] * 1.5;
    by[i] = tap(flow, 128, x / 2, y / 2) * 20 + curl[i] * 1.5;
    g[i] = tap(streak, C, x + bx[i], y + by[i]) + puff[i] * 0.35;
  }
  spread(g, 0.5);
  const ux = upGrid(bx, C), uy = upGrid(by, C);
  for (let y = 0, i = 0; y < S; y++) for (let x = 0; x < S; x++, i++) r[i] = tap(strand, S, x + ux[i] * 2, y + uy[i] * 2);
  spread(r, 0.4);
  const up = (a: Float32Array) => upGrid(upGrid(a, 128), C);
  return gridTexture([r, upGrid(g, C), up(patch), up(swell)], S);
}

export function makeCloudNoise(rng: () => number, size = 56, crisp = false) {
  if (crisp) return volume(billows(rng, size), size);
  const P = [perlin3(rng, 4), perlin3(rng, 8)], W = [worley3(rng, 4), worley3(rng, 8), worley3(rng, 14)];
  const n = size ** 3, r = new Float32Array(n), g = new Float32Array(n);
  for (let z = 0, i = 0; z < size; z++) for (let y = 0; y < size; y++) for (let x = 0; x < size; x++, i++) {
    const u = x / size, v = y / size, w = z / size;
    const p = (P[0](u, v, w) * 0.7 + P[1](u, v, w) * 0.35) * 0.5 + 0.5;
    const c0 = W[0](u, v, w), c1 = W[1](u, v, w), c2 = W[2](u, v, w);
    const cells = c0 * 0.6 + c1 * 0.28 + c2 * 0.12;
    r[i] = cells + (1 - cells) * p * 0.6 + p * 0.4;
    g[i] = c1 * 0.55 + c2 * 0.45;
  }
  equalise(r, 0.7); equalise(g, 0.6);
  const data = new Uint8Array(n * 2);
  for (let i = 0; i < n; i++) { data[i * 2] = Math.round(r[i] * 255); data[i * 2 + 1] = Math.round(g[i] * 255); }
  return volume(data, size);
}

function volume(data: Uint8Array, size: number) {
  const tex = new THREE.Data3DTexture(data, size, size, size);
  tex.format = THREE.RGFormat;
  tex.wrapS = tex.wrapT = tex.wrapR = THREE.RepeatWrapping;
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.unpackAlignment = 1;
  tex.needsUpdate = true;
  return tex;
}
