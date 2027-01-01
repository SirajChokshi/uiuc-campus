

const NEAR = 0.25;

interface Level { w: number; h: number; d: Float32Array }

export class Depth {
  w: number; h: number; levels: Level[] = []; d: Float32Array; top: Level;
  m = new Float64Array(16); clip = new Float64Array(16); scr = new Float64Array(12);
  drawn = 0; eye = [0, 0, 0]; fx = 1; fy = 1; k = 1;
  constructor(w = 192, h = 128) {
    this.w = w; this.h = h;
    for (let a = w, b = h; ; a = (a + 1) >> 1, b = (b + 1) >> 1) {
      this.levels.push({ w: a, h: b, d: new Float32Array(a * b) });
      if (a <= 8 || b <= 8) break;
    }
    this.d = this.levels[0].d;
    this.top = { w: Math.ceil(w / 8), h: Math.ceil(h / 8), d: new Float32Array(Math.ceil(w / 8) * Math.ceil(h / 8)) };
  }

  begin(m: ArrayLike<number>, ex: number, ey: number, ez: number) {
    this.fx = Math.hypot(m[0], m[4], m[8]); this.fy = Math.hypot(m[1], m[5], m[9]);
    this.k = (this.fx * this.w * this.fy * this.h) / 8;
    for (let i = 0; i < 16; i++) this.m[i] = m[i];
    this.d.fill(0); this.drawn = 0;
    this.eye[0] = ex; this.eye[1] = ey; this.eye[2] = ez;
  }

  draw(T: Float32Array, from: number, n: number, least = 6) {
    const m = this.m, C = this.clip, S = this.scr, [ex, ey, ez] = this.eye, hw = this.w / 2, hh = this.h / 2;
    for (let i = from * 9, end = (from + n) * 9; i < end; i += 9) {
      const ax = T[i], ay = T[i + 1], az = T[i + 2];
      const ux = T[i + 3] - ax, uy = T[i + 4] - ay, uz = T[i + 5] - az, vx = T[i + 6] - ax, vy = T[i + 7] - ay, vz = T[i + 8] - az;
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const facing = nx * (ex - ax) + ny * (ey - ay) + nz * (ez - az);
      if (facing <= 0) continue;
      const dx = ex - ax, dy = ey - ay, dz = ez - az, d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > 400 && (facing * this.k) / (d2 * Math.sqrt(d2)) < least) continue;
      let behind = 0;
      for (let k = 0; k < 3; k++) {
        const x = T[i + k * 3], y = T[i + k * 3 + 1], z = T[i + k * 3 + 2];
        const w = m[3] * x + m[7] * y + m[11] * z + m[15];
        C[k * 3] = m[0] * x + m[4] * y + m[8] * z + m[12];
        C[k * 3 + 1] = m[1] * x + m[5] * y + m[9] * z + m[13];
        C[k * 3 + 2] = w;
        if (w < NEAR) behind++;
      }
      if (behind === 3) continue;
      if ((C[0] > C[2] && C[3] > C[5] && C[6] > C[8]) || (C[0] < -C[2] && C[3] < -C[5] && C[6] < -C[8]) ||
          (C[1] > C[2] && C[4] > C[5] && C[7] > C[8]) || (C[1] < -C[2] && C[4] < -C[5] && C[7] < -C[8])) continue;
      let cnt = 0;
      for (let k = 0; k < 3; k++) {
        const a = k * 3, b = ((k + 1) % 3) * 3, wa = C[a + 2], wb = C[b + 2];
        if (wa >= NEAR) { const r = 1 / wa; S[cnt] = (C[a] * r + 1) * hw; S[cnt + 1] = (C[a + 1] * r + 1) * hh; S[cnt + 2] = r; cnt += 3; }
        if (behind && (wa >= NEAR) !== (wb >= NEAR)) {
          const t = (NEAR - wa) / (wb - wa), r = 1 / NEAR;
          S[cnt] = ((C[a] + (C[b] - C[a]) * t) * r + 1) * hw; S[cnt + 1] = ((C[a + 1] + (C[b + 1] - C[a + 1]) * t) * r + 1) * hh; S[cnt + 2] = r; cnt += 3;
        }
      }
      this.tri(S[0], S[1], S[2], S[3], S[4], S[5], S[6], S[7], S[8]);
      if (cnt === 12) this.tri(S[0], S[1], S[2], S[6], S[7], S[8], S[9], S[10], S[11]);
      this.drawn++;
    }
  }

  tri(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, x2: number, y2: number, z2: number) {
    let area = (x1 - x0) * (y2 - y0) - (y1 - y0) * (x2 - x0);
    if (area < 0) { let t = x1; x1 = x2; x2 = t; t = y1; y1 = y2; y2 = t; t = z1; z1 = z2; z2 = t; area = -area; }
    if (area < 1e-6) return;
    const W = this.w, H = this.h, D = this.d;
    const ya = Math.max(0, Math.ceil(Math.min(y0, y1, y2) - 0.5)), yb = Math.min(H - 1, Math.floor(Math.max(y0, y1, y2) - 0.5));
    const xa = Math.max(0, Math.ceil(Math.min(x0, x1, x2) - 0.5)), xb = Math.min(W - 1, Math.floor(Math.max(x0, x1, x2) - 0.5));
    if (ya > yb || xa > xb) return;
    const inv = 1 / area;
    const gx = ((z1 - z0) * (y2 - y0) - (z2 - z0) * (y1 - y0)) * inv, gy = ((z2 - z0) * (x1 - x0) - (z1 - z0) * (x2 - x0)) * inv;
    const A0 = y0 - y1, B0 = x1 - x0, C0 = -(A0 * x0 + B0 * y0);
    const A1 = y1 - y2, B1 = x2 - x1, C1 = -(A1 * x1 + B1 * y1);
    const A2 = y2 - y0, B2 = x0 - x2, C2 = -(A2 * x2 + B2 * y2);
    for (let y = ya; y <= yb; y++) {
      const py = y + 0.5;
      let lo = xa, hi = xb, c: number, e: number;
      c = B0 * py + C0;
      if (A0 > 0) { e = Math.ceil(-c / A0 - 0.5); if (e > lo) lo = e; } else if (A0 < 0) { e = Math.floor(-c / A0 - 0.5); if (e < hi) hi = e; } else if (c < 0) continue;
      c = B1 * py + C1;
      if (A1 > 0) { e = Math.ceil(-c / A1 - 0.5); if (e > lo) lo = e; } else if (A1 < 0) { e = Math.floor(-c / A1 - 0.5); if (e < hi) hi = e; } else if (c < 0) continue;
      c = B2 * py + C2;
      if (A2 > 0) { e = Math.ceil(-c / A2 - 0.5); if (e > lo) lo = e; } else if (A2 < 0) { e = Math.floor(-c / A2 - 0.5); if (e < hi) hi = e; } else if (c < 0) continue;
      let z = z0 + gx * (lo + 0.5 - x0) + gy * (py - y0);
      for (let i = y * W + lo, end = y * W + hi; i <= end; i++, z += gx) if (z > D[i]) D[i] = z;
    }
  }

  end() {
    if (!this.drawn) return;
    const T = this.top, D = this.d;
    T.d.fill(0);
    for (let y = 0, i = 0; y < this.h; y++) { const r = (y >> 3) * T.w; for (let x = 0; x < this.w; x++, i++) { const v = D[i], j = r + (x >> 3); if (v > T.d[j]) T.d[j] = v; } }
    const L = this.levels;
    for (let l = 1; l < L.length; l++) {
      const s = L[l - 1], t = L[l], S = s.d, T = t.d;
      for (let y = 0; y < t.h; y++) {
        const r0 = y * 2 * s.w, r1 = Math.min(y * 2 + 1, s.h - 1) * s.w;
        for (let x = 0; x < t.w; x++) {
          const a = x * 2, b = Math.min(a + 1, s.w - 1);
          let v = S[r0 + a], q = S[r0 + b]; if (q < v) v = q;
          q = S[r1 + a]; if (q < v) v = q; q = S[r1 + b]; if (q < v) v = q;
          T[y * t.w + x] = v;
        }
      }
    }
  }

  test(cx: number, cy: number, cz: number, ex: number, ey: number, ez: number, slack = 0) {
    const m = this.m;
    const ow = m[3] * cx + m[7] * cy + m[11] * cz + m[15];
    const aw = m[3] * ex, bw = m[7] * ey, cw = m[11] * ez;
    const wmin = ow - (aw < 0 ? -aw : aw) - (bw < 0 ? -bw : bw) - (cw < 0 ? -cw : cw) - slack;
    if (wmin < NEAR) return 0;
    const ox = m[0] * cx + m[4] * cy + m[8] * cz + m[12], oy = m[1] * cx + m[5] * cy + m[9] * cz + m[13];
    const W = this.w, H = this.h, z = 1 / wmin;
    const mx = Math.floor((ox / ow + 1) * 0.5 * W), my = Math.floor((oy / ow + 1) * 0.5 * H);
    if (mx >= 0 && my >= 0 && mx < W && my < H && this.d[my * W + mx] <= z) return 0;
    const ax = m[0] * ex, ay = m[1] * ex, bx = m[4] * ey, by = m[5] * ey, qx = m[8] * ez, qy = m[9] * ez;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let i = 0; i < 4; i++) {
      const t = i & 1 ? 1 : -1, u = i & 2 ? 1 : -1;
      const dx = ax + t * bx + u * qx, dy = ay + t * by + u * qy, dw = aw + t * bw + u * cw;
      let r = 1 / (ow + dw), x = (ox + dx) * r, y = (oy + dy) * r;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      r = 1 / (ow - dw); x = (ox - dx) * r; y = (oy - dy) * r;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    let px = 1, py = 1;
    if (slack > 0) {
      const k = (2 * slack) / wmin;
      px += k * this.fx * 0.5 * W; py += k * this.fy * 0.5 * H;
    }
    let i0 = Math.floor((x0 + 1) * 0.5 * W - px), i1 = Math.floor((x1 + 1) * 0.5 * W + px);
    let j0 = Math.floor((y0 + 1) * 0.5 * H - py), j1 = Math.floor((y1 + 1) * 0.5 * H + py);
    if (i0 < 0) i0 = 0; if (j0 < 0) j0 = 0; if (i1 >= W) i1 = W - 1; if (j1 >= H) j1 = H - 1;
    if (i0 > i1 || j0 > j1) return 0;
    let l = 0;
    while (l < this.levels.length - 1 && (i1 - i0 > 6 || j1 - j0 > 6)) { i0 >>= 1; i1 >>= 1; j0 >>= 1; j1 >>= 1; l++; }
    const L = this.levels[l], w = L.w, d = L.d;
    for (let j = j0; j <= j1; j++) for (let i = j * w + i0, e = j * w + i1; i <= e; i++) if (d[i] <= z) return 0;
    return 1;
  }
  hidden(cx: number, cy: number, cz: number, ex: number, ey: number, ez: number, slack = 0) { return this.drawn > 0 && this.test(cx, cy, cz, ex, ey, ez, slack) === 1; }

  touches(cx: number, cy: number, cz: number, ex: number, ey: number, ez: number) {
    const m = this.m, R = Math.sqrt(ex * ex + ey * ey + ez * ez);
    const w = m[3] * cx + m[7] * cy + m[11] * cz + m[15];
    if (w - R < NEAR) return true;
    const x = (m[0] * cx + m[4] * cy + m[8] * cz + m[12]) / w, y = (m[1] * cx + m[5] * cy + m[9] * cz + m[13]) / w;
    const k = R / (w - R), rx = k * this.fx * (1 + Math.abs(x)), ry = k * this.fy * (1 + Math.abs(y));
    const L = this.top, z = 1 / (w - R);
    const i0 = Math.max(0, Math.floor((x - rx + 1) * 0.5 * L.w)), i1 = Math.min(L.w - 1, Math.floor((x + rx + 1) * 0.5 * L.w));
    const j0 = Math.max(0, Math.floor((y - ry + 1) * 0.5 * L.h)), j1 = Math.min(L.h - 1, Math.floor((y + ry + 1) * 0.5 * L.h));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (L.d[j * L.w + i] > z) return true;
    return false;
  }
}
