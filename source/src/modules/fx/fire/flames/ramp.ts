import * as THREE from 'three/webgpu';

export const RAMP = 128;
export const RAMP_MAX = 5;

type Stop = readonly [number, number, number];
const DAY: readonly Stop[] = [[0, 0x8a2000, 0.7], [0.15, 0xc03600, 0.8], [0.35, 0xec5000, 0.95], [0.55, 0xff6600, 1.1], [0.75, 0xff8400, 1.25], [0.88, 0xffa600, 1.4], [1, 0xffc410, 1.6]];
const NIGHT: readonly Stop[] = [[0, 0x9c2a00, 1], [0.15, 0xd84400, 1.3], [0.35, 0xf85c00, 1.7], [0.55, 0xff7400, 2.1], [0.7, 0xff8c08, 2.5], [0.85, 0xffae20, 3], [1, 0xffd060, 3.5]];

const linear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

export function rampAt(t: number, out: number[], night = false) {
  const S = night ? NIGHT : DAY, x = t > 0 ? (t < 1 ? t : 1) : 0;
  let i = 0;
  while (i < S.length - 2 && x > S[i + 1][0]) i++;
  const a = S[i], b = S[i + 1], k = (x - a[0]) / (b[0] - a[0]);
  for (let c = 0; c < 3; c++) {
    const sh = 16 - c * 8, u = linear(((a[1] >> sh) & 255) / 255) * a[2], v = linear(((b[1] >> sh) & 255) / 255) * b[2];
    out[c] = u + (v - u) * k;
  }
  return out;
}

export function rampData() {
  const d = new Uint8Array(RAMP * 8), c = [0, 0, 0];
  for (let r = 0; r < 2; r++) for (let i = 0; i < RAMP; i++) {
    rampAt(i / (RAMP - 1), c, r === 1);
    const o = (r * RAMP + i) * 4;
    for (let k = 0; k < 3; k++) d[o + k] = Math.round(Math.sqrt(c[k] / RAMP_MAX) * 255);
    d[o + 3] = 255;
  }
  return d;
}

export function rampTexture() {
  const t = new THREE.DataTexture(rampData(), RAMP, 2, THREE.RGBAFormat);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.generateMipmaps = false; t.needsUpdate = true;
  return t;
}
