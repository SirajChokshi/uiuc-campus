// Block encoders for WebGL2 devices without BC7: BC3 (S3TC) and ETC2 RGBA8. Both take 16 bytes per 4x4 block.

const px = new Uint8Array(64);

function gather(d, e, bx, by) {
  if (e >= 4) {
    for (let y = 0; y < 4; y++) { const o = ((by * 4 + y) * e + bx * 4) * 4; for (let i = 0; i < 16; i++) px[y * 16 + i] = d[o + i]; }
  } else for (let i = 0; i < 16; i++) { const o = (((i >> 2) % e) * e + ((i & 3) % e)) * 4; for (let c = 0; c < 4; c++) px[i * 4 + c] = d[o + c]; }
}

// ---------------------------------------------------------------- BC3

const c565 = (r, g, b) => (((r * 31 + 127) / 255) << 11) | (((g * 63 + 127) / 255) << 5) | ((b * 31 + 127) / 255);
const pal = new Float32Array(12);
const put = (i, c) => { const r = c >> 11, g = (c >> 5) & 63, b = c & 31; pal[i * 3] = (r << 3) | (r >> 2); pal[i * 3 + 1] = (g << 2) | (g >> 4); pal[i * 3 + 2] = (b << 3) | (b >> 2); };

function bc3(out, o) {
  let lo = 255, hi = 0;
  for (let i = 3; i < 64; i += 4) { const a = px[i]; if (a < lo) lo = a; if (a > hi) hi = a; }
  out[o] = hi; out[o + 1] = lo;
  if (hi === lo) out.fill(0, o + 2, o + 8);
  else {
    const k = 7 / (hi - lo);
    for (let h = 0; h < 2; h++) {
      let bits = 0;
      for (let i = 0; i < 8; i++) { const q = Math.round((px[(h * 8 + i) * 4 + 3] - lo) * k); bits |= (q === 7 ? 0 : q === 0 ? 1 : 8 - q) << (i * 3); }
      out[o + 2 + h * 3] = bits; out[o + 3 + h * 3] = bits >> 8; out[o + 4 + h * 3] = bits >> 16;
    }
  }
  let mr = 0, mg = 0, mb = 0;
  for (let i = 0; i < 64; i += 4) { mr += px[i]; mg += px[i + 1]; mb += px[i + 2]; }
  mr /= 16; mg /= 16; mb /= 16;
  let rr = 0, rg = 0, rb = 0, gg = 0, gb = 0, bb = 0;
  for (let i = 0; i < 64; i += 4) { const r = px[i] - mr, g = px[i + 1] - mg, b = px[i + 2] - mb; rr += r * r; rg += r * g; rb += r * b; gg += g * g; gb += g * b; bb += b * b; }
  let ax = rr + 1, ay = gg + 1, az = bb + 1;
  if (rg < 0) ax = -ax;
  if (gb < 0) az = -az;
  for (let n = 0; n < 4; n++) {
    const x = rr * ax + rg * ay + rb * az, y = rg * ax + gg * ay + gb * az, z = rb * ax + gb * ay + bb * az, m = Math.max(Math.abs(x), Math.abs(y), Math.abs(z));
    if (m < 1e-6) break;
    ax = x / m; ay = y / m; az = z / m;
  }
  const l = 1 / (Math.hypot(ax, ay, az) || 1); ax *= l; ay *= l; az *= l;
  let t0 = 1e9, t1 = -1e9;
  for (let i = 0; i < 64; i += 4) { const t = (px[i] - mr) * ax + (px[i + 1] - mg) * ay + (px[i + 2] - mb) * az; if (t < t0) t0 = t; if (t > t1) t1 = t; }
  const inset = (t1 - t0) / 16; t0 += inset; t1 -= inset;
  const cl = (v) => (v < 0 ? 0 : v > 255 ? 255 : v) | 0;
  let c0 = c565(cl(mr + ax * t1), cl(mg + ay * t1), cl(mb + az * t1)), c1 = c565(cl(mr + ax * t0), cl(mg + ay * t0), cl(mb + az * t0));
  if (c0 < c1) { const t = c0; c0 = c1; c1 = t; }
  out[o + 8] = c0; out[o + 9] = c0 >> 8; out[o + 10] = c1; out[o + 11] = c1 >> 8;
  let idx = 0;
  if (c0 !== c1) {
    put(0, c0); put(1, c1);
    const dr = pal[0] - pal[3], dg = pal[1] - pal[4], db = pal[2] - pal[5], k = 3 / (dr * dr + dg * dg + db * db);
    for (let i = 0; i < 16; i++) {
      const q = Math.round(((px[i * 4] - pal[3]) * dr + (px[i * 4 + 1] - pal[4]) * dg + (px[i * 4 + 2] - pal[5]) * db) * k);
      idx |= (q >= 3 ? 0 : q <= 0 ? 1 : q === 2 ? 2 : 3) << (i * 2);
    }
  }
  out[o + 12] = idx; out[o + 13] = idx >>> 8; out[o + 14] = idx >>> 16; out[o + 15] = idx >>> 24;
}

// ---------------------------------------------------------------- ETC2

const MOD = [2, 8, 5, 17, 9, 29, 13, 42, 18, 60, 24, 80, 33, 106, 47, 183];
const EAC = [-3, -6, -9, -15, 2, 5, 8, 14];
const mean = new Float32Array(6);
const q5 = (v) => Math.round((v * 31) / 255), x5 = (v) => (v << 3) | (v >> 2);

function eac(out, o) {
  let lo = 255, hi = 0;
  for (let i = 3; i < 64; i += 4) { const a = px[i]; if (a < lo) lo = a; if (a > hi) hi = a; }
  const mul = Math.max(1, Math.min(15, Math.ceil((hi - lo) / 29)));
  const base = Math.max(0, Math.min(255, Math.round((lo + hi) / 2)));
  out[o] = base; out[o + 1] = mul << 4;
  let acc = 0, n = 0, w = o + 2;
  for (let p = 0; p < 16; p++) {
    const a = px[((p & 3) * 4 + (p >> 2)) * 4 + 3];
    let best = 0, err = 1e9;
    for (let k = 0; k < 8; k++) { const e = Math.abs(base + EAC[k] * mul - a); if (e < err) { err = e; best = k; } }
    acc = (acc << 3) | best; n += 3;
    if (n >= 8) { n -= 8; out[w++] = acc >> n; acc &= (1 << n) - 1; }
  }
}

function halves(flip) {
  mean.fill(0);
  for (let i = 0; i < 16; i++) { const s = (flip ? i >> 3 : (i >> 1) & 1) * 3; mean[s] += px[i * 4]; mean[s + 1] += px[i * 4 + 1]; mean[s + 2] += px[i * 4 + 2]; }
  for (let i = 0; i < 6; i++) mean[i] /= 8;
}

function etc(out, o) {
  halves(0); const d0 = Math.abs(mean[0] - mean[3]) + Math.abs(mean[1] - mean[4]) + Math.abs(mean[2] - mean[5]);
  halves(1); const d1 = Math.abs(mean[0] - mean[3]) + Math.abs(mean[1] - mean[4]) + Math.abs(mean[2] - mean[5]);
  const flip = d1 > d0 ? 1 : 0;
  if (!flip) halves(0);
  const B = [0, 0, 0, 0, 0, 0];
  let diff = true;
  for (let c = 0; c < 3; c++) { const d = q5(mean[c + 3]) - q5(mean[c]); if (d < -4 || d > 3) diff = false; }
  for (let c = 0; c < 3; c++) {
    if (diff) { const a = q5(mean[c]), b = q5(mean[c + 3]); out[o + c] = (a << 3) | ((b - a) & 7); B[c] = x5(a); B[c + 3] = x5(b); }
    else { const a = Math.round(mean[c] / 17), b = Math.round(mean[c + 3] / 17); out[o + c] = (a << 4) | b; B[c] = a * 17; B[c + 3] = b * 17; }
  }
  let msb = 0, lsb = 0; const tab = [0, 0];
  for (let s = 0; s < 2; s++) {
    const r = B[s * 3], g = B[s * 3 + 1], b = B[s * 3 + 2];
    let spread = 0;
    for (let i = 0; i < 16; i++) if ((flip ? i >> 3 : (i >> 1) & 1) === s) spread += Math.abs((px[i * 4] - r + px[i * 4 + 1] - g + px[i * 4 + 2] - b) / 3);
    spread /= 8;
    let t = 0;
    while (t < 7 && (MOD[t * 2] + MOD[t * 2 + 1]) / 2 < spread) t++;
    tab[s] = t;
    const sm = MOD[t * 2], lg = MOD[t * 2 + 1], mid = (sm + lg) / 2;
    for (let i = 0; i < 16; i++) {
      if ((flip ? i >> 3 : (i >> 1) & 1) !== s) continue;
      const d = (px[i * 4] - r + px[i * 4 + 1] - g + px[i * 4 + 2] - b) / 3, p = (i & 3) * 4 + (i >> 2);
      if (d < 0) msb |= 1 << p;
      if (Math.abs(d) > mid) lsb |= 1 << p;
    }
  }
  out[o + 3] = (tab[0] << 5) | (tab[1] << 2) | (diff ? 2 : 0) | flip;
  out[o + 4] = msb >> 8; out[o + 5] = msb; out[o + 6] = lsb >> 8; out[o + 7] = lsb;
}

/** Encodes a square RGBA8 level of edge `e` into `out`. */
export function encodeBlocks(codec, d, e, out) {
  const n = Math.max(1, e >> 2);
  let o = 0;
  for (let by = 0; by < n; by++) for (let bx = 0; bx < n; bx++, o += 16) {
    gather(d, e, bx, by);
    if (codec === 'bc3') bc3(out, o); else { eac(out, o); etc(out, o + 8); }
  }
  return out;
}
