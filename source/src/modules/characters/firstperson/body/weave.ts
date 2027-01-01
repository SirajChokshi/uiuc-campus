import * as THREE from 'three/webgpu';

const S = 128, U = S / 256;
function rng(seed: number) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
function noise(n: number, r: () => number, m = n) {
  const l = Float32Array.from({ length: n * m }, r);
  return (x: number, y: number) => {
    const fx = (x / S) * n, fy = (y / S) * m, i = Math.floor(fx), j = Math.floor(fy);
    let u = fx - i, v = fy - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
    const g = (a: number, b: number) => l[(((b % m) + m) % m) * n + (((a % n) + n) % n)];
    return (g(i, j) * (1 - u) + g(i + 1, j) * u) * (1 - v) + (g(i, j + 1) * (1 - u) + g(i + 1, j + 1) * u) * v;
  };
}
const q8 = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));
const wrap = (i: number) => (i + S) % S;

function pack(h: Float32Array, gain: number, out: Uint8Array, o: number, extra: (x: number, y: number) => number) {
  const H = (x: number, y: number) => h[wrap(y) * S + wrap(x)];
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const k = o + (y * S + x) * 4;
    out[k] = q8(0.5 - (H(x + 1, y) - H(x - 1, y)) * gain); out[k + 1] = q8(0.5 - (H(x, y + 1) - H(x, y - 1)) * gain);
    out[k + 2] = q8(h[y * S + x]); out[k + 3] = q8(extra(x, y));
  }
}
function texture(d: Uint8Array, layers: number) {
  const t = new THREE.DataArrayTexture(d, S, S, layers);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

export const LAYER = [0, 1, 2, 3, 4, 4, 5];
export const SKIN_LAYER = 6, WRINKLE_LAYER = 7;
export const TILE = [0.018, 0.026, 0.07, 0.06, 0.02, 0.0125, 0.017];
export const WEAVE_BYTES = (S * S * 4 * 8 * 4) / 3;

let made: THREE.DataArrayTexture | null = null;
export function weave() {
  if (made) return made;
  const L = 8, out = new Uint8Array(S * S * 4 * L), h = new Float32Array(S * S), r = rng(7);
  const slow = noise(4, r), mid = noise(16, r), fine = noise(32, r), fuzz = noise(64, r), slub = noise(32, r, 4);
  const fr = (x: number) => x - Math.floor(x), arc = (x: number) => Math.sin(Math.PI * fr(x));
  const cells = (n: number) => {
    const p = Float32Array.from({ length: n * n * 2 }, () => 0.15 + r() * 0.7);
    return (x: number, y: number) => {
      const fx = (x / S) * n, fy = (y / S) * n, i = Math.floor(fx), j = Math.floor(fy);
      let a = 9, b = 9;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const k = ((((j + dj) % n) + n) % n) * n + ((((i + di) % n) + n) % n);
        const d = Math.hypot(i + di + p[k * 2] - fx, j + dj + p[k * 2 + 1] - fy);
        if (d < a) { b = a; a = d; } else if (d < b) b = d;
      }
      return [a, b];
    };
  };
  const knit = (c: number, w: number) => (x: number, y: number) => { const X = (x / S) * c + (mid(x, y) - 0.5) * 0.3, Y = (y / S) * w, u = Math.abs(fr(X) - 0.5) * 2; return arc(Y + u * 0.9) * (0.5 + 0.5 * arc(u)); };
  const k1 = knit(12, 14), k2 = knit(10, 12), peb = cells(12), pore = cells(16);
  const fns: [(x: number, y: number) => number, number][] = [
    [(x, y) => k1(x, y) * 0.6 + fuzz(x, y) * 0.4, 1.2],
    [(x, y) => arc(((x + y) / S) * 12) * 0.7 + slub(x, y) * 0.2 + fuzz(x, y) * 0.1, 1.3],
    [(x, y) => k2(x, y) * 0.85 + fuzz(x, y) * 0.15, 2.2],
    [(x, y) => { const [a, b] = peb(x + (mid(x, y) - 0.5) * 12 * U, y); return Math.min(1, (b - a) * 3) * 0.8 + fine(x, y) * 0.2; }, 1.2],
    [(x, y) => 0.3 + fine(x, y) * 0.3 + (arc((x / S) * 24) * arc((y / S) * 24)) * 0.3, 0.8],
    [(x, y) => { const X = (x / S) * 16, Y = (y / S) * 16; return ((Math.floor(X) + Math.floor(Y)) & 1 ? arc(X) * (0.6 + 0.4 * arc(Y)) : arc(Y) * (0.6 + 0.4 * arc(X))) * 0.8 + slub(x, y) * 0.2; }, 1],
    [(x, y) => { const [a] = pore(x + (mid(x, y) - 0.5) * 10 * U, y + (mid(y, x) - 0.5) * 10 * U); return 0.6 - Math.exp(-((a / 0.2) ** 2)) * 0.35 + (fuzz(x, y) - 0.5) * 0.15; }, 1.4],
  ];
  fns.forEach(([f, g], l) => {
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) h[y * S + x] = f(x, y);
    pack(h, g * 0.6, out, l * S * S * 4, (x, y) => slow(wrap(x + l * 41), wrap(y + l * 67)) * 0.65 + mid(y, x) * 0.35);
  });
  h.fill(0.5);
  for (let i = 0; i < 26; i++) {
    const cx = r() * S, cy = r() * S, ang = (r() - 0.5) * 0.9, len = (30 + r() * 60) * U, w = (3 + r() * 5) * U, amp = 0.12 + r() * 0.2, bow = (r() - 0.5) * 16 * U;
    const ca = Math.cos(ang), sa = Math.sin(ang), R = Math.ceil(len + 20 * U);
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      const u = (dx * ca + dy * sa) / len;
      if (u <= -1 || u >= 1) continue;
      const v = (-dx * sa + dy * ca - bow * u * u) / w;
      if (v < -4 || v > 4) continue;
      const taper = (1 - u * u) ** 2;
      h[(((Math.floor(cy) + dy) % S + S) % S) * S + (((Math.floor(cx) + dx) % S + S) % S)] += amp * taper * (Math.exp(-((v - 0.6) ** 2) / 1.5) - 0.8 * Math.exp(-((v + 0.8) ** 2)));
    }
  }
  for (let i = 0; i < h.length; i++) h[i] = Math.max(0, Math.min(1, h[i]));
  pack(h, 3.5, out, 7 * S * S * 4, (x, y) => slow(x, y));
  return (made = texture(out, L));
}
