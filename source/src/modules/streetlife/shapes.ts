export interface Shape { pos: Float32Array; nor: Float32Array; col: Float32Array; idx: Uint32Array;   pad?: Float32Array }

export function blobShape(w: number, d: number, off: number, strength: number, y = 0.03): Shape {
  const x = (w / 2 + 0.35) * 1.15, z = (d / 2 + 0.35) * 1.15, c = [[-1, 1], [1, 1], [1, -1], [-1, -1]];
  return {
    pos: Float32Array.from(c.flatMap(([a, b]) => [a * x, y, b * z - off])), nor: Float32Array.from(c.flatMap(() => [0, 1, 0])),
    col: Float32Array.from(c.flatMap(([a, b]) => [a, b, strength, 0])), idx: Uint32Array.from([0, 1, 2, 0, 2, 3]),
  };
}

export function slabShape(w: number, d: number, tops: readonly number[], load: readonly number[] = [0, 0, 0.4, 0.5]): Shape {
  const P: number[] = [], N: number[] = [], C: number[] = [], I: number[] = [], A: number[] = [];
  const hw = w / 2, hd = d / 2, e = 0.025, S = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  const ring = (inset: number, drop: number) => S.map(([u, v], i) => [u * (hw - inset), tops[i] - drop, v * (hd - inset)]);
  const quad = (q: number[][]) => {
    const [a, b, c] = q, u = [0, 1, 2].map((k) => b[k] - a[k]), v = [0, 1, 2].map((k) => c[k] - a[k]);
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n) || 1, o = P.length / 3;
    for (const [x, y, z] of q) { P.push(x, y, z); N.push(n[0] / l, n[1] / l, n[2] / l); C.push(0.27, 0.26, 0.24, 0.92); A.push(x, z, hw, hd, ...load); }
    I.push(o, o + 1, o + 2, o, o + 2, o + 3);
  };
  const t = ring(e, 0), m = ring(0, e), b = ring(0, 0.45);
  quad([t[3], t[2], t[1], t[0]]);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    quad([m[j], m[i], t[i], t[j]]);
    quad([b[j], b[i], m[i], m[j]]);
  }
  return { pos: Float32Array.from(P), nor: Float32Array.from(N), col: Float32Array.from(C), idx: Uint32Array.from(I), pad: Float32Array.from(A) };
}
