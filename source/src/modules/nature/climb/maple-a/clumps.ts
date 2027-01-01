
export function clumps(all: Float32Array, out: Float32Array, R: number, hole: number, pad: number, cx: number, cz: number, ex0: number, ez0: number, dx: number, dz: number, lim: number) {
  const size = R * 2, far2 = (R + pad) ** 2, near = pad + 1, ox = cx - ex0, oz = cz - ez0;
  let w = 0;
  for (let i = 0; i < all.length; i += 4) {
    const ax = all[i], az = all[i + 1], r = all[i + 2], k = all[i + 3];
    let x = ax - cx + R, z = az - cz + R;
    x -= Math.floor(x / size) * size; z -= Math.floor(z / size) * size;
    x -= R; z -= R;
    if (x * x + z * z > far2) continue;
    const ex = x + ox, ez = z + oz, d = Math.sqrt(ex * ex + ez * ez);
    if (d > R * (0.55 + 0.6 * k) + pad || d < hole * (1 + 1.2 * r) - pad) continue;
    if (d > near && ex * dx + ez * dz + near < lim * d) continue;
    out[w] = ax; out[w + 1] = az; out[w + 2] = r; out[w + 3] = k; w += 4;
  }
  return w;
}
