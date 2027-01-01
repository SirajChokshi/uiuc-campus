
export const SIDES = 12;
const NEAR = 0.05, STEP = (Math.PI * 2) / SIDES;
const UX = Float64Array.from({ length: SIDES }, (_, i) => Math.cos(i * STEP)), UY = Float64Array.from({ length: SIDES }, (_, i) => Math.sin(i * STEP));
const INV = 1 / Math.sin(STEP);

class Reach {
  d = new Float64Array(SIDES);
  clear() { this.d.fill(-Infinity); }
  add(x: number, y: number, r = 0) { for (let i = 0; i < SIDES; i++) { const v = x * UX[i] + y * UY[i] + r; if (v > this.d[i]) this.d[i] = v; } }
  corner(i: number, out: Float64Array, o: number, grow = 0) {
    const j = (i + 1) % SIDES, a = this.d[i] + grow, b = this.d[j] + grow;
    out[o] = (a * UY[j] - b * UY[i]) * INV; out[o + 1] = (b * UX[i] - a * UX[j]) * INV;
  }
}

export class Outline {
  private floor = new Reach(); private view = new Reach();
  private c = new Float64Array(2); private clip = new Float64Array(SIDES * 6); private seen = new Float64Array(SIDES * 2);

  clear() { this.floor.clear(); }
  disc(x: number, z: number, r: number) { this.floor.add(x, z, r); }

  project(M: ArrayLike<number>, y0: number, y1: number, grow: number, out: Float32Array, at: number, stride: number): boolean {
    const C = this.clip, V = this.view, c = this.c;
    for (let i = 0; i < SIDES; i++) {
      this.floor.corner(i, c, 0);
      for (let s = 0; s < 2; s++) {
        const x = c[0], y = s ? y1 : y0, z = c[1], o = (i * 2 + s) * 3;
        C[o] = M[0] * x + M[4] * y + M[8] * z + M[12];
        C[o + 1] = M[1] * x + M[5] * y + M[9] * z + M[13];
        C[o + 2] = M[3] * x + M[7] * y + M[11] * z + M[15];
      }
    }
    V.clear();
    let any = false;
    for (let i = 0; i < SIDES * 2; i++) {
      const o = i * 3;
      if (C[o + 2] >= NEAR) { V.add(C[o] / C[o + 2], C[o + 1] / C[o + 2]); any = true; }
      this.cut(((i + 2) % (SIDES * 2)) * 3, o);
      if (!(i & 1)) this.cut(o, o + 3);
    }
    if (!any) return false;
    const S = this.seen;
    let x0 = Infinity, x1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (let i = 0; i < SIDES; i++) {
      V.corner(i, S, i * 2, grow);
      const x = S[i * 2], y = S[i * 2 + 1], o = (at + i) * stride;
      out[o] = x; out[o + 1] = y;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); v0 = Math.min(v0, y); v1 = Math.max(v1, y);
    }
    return x1 > -1 && x0 < 1 && v1 > -1 && v0 < 1;
  }

  private cut(a: number, b: number) {
    const C = this.clip;
    if ((C[a + 2] >= NEAR) === (C[b + 2] >= NEAR)) return;
    const t = (NEAR - C[a + 2]) / (C[b + 2] - C[a + 2]);
    this.view.add((C[a] + (C[b] - C[a]) * t) / NEAR, (C[a + 1] + (C[b + 1] - C[a + 1]) * t) / NEAR);
  }
}
