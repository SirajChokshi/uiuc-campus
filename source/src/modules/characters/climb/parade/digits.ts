import * as THREE from 'three/webgpu';

export const SCORES = 11;
const COLS = 4, CW = 128, CH = 108, AW = 512, AH = 384;
const INK = [0x13, 0x29, 0x4b];

type Stroke = number[];
const arc = (cx: number, cy: number, rx: number, ry: number, a0: number, a1: number): Stroke => {
  const n = Math.ceil(Math.abs(a1 - a0) / 15), out: Stroke = [];
  for (let i = 0; i <= n; i++) { const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180; out.push(cx + rx * Math.cos(a), cy + ry * Math.sin(a)); }
  return out;
};
const flip = (s: Stroke[]) => s.map((p) => p.map((v) => 1 - v));
const SIX = [arc(0.5, 0.3, 0.42, 0.3, 0, 360), [0.08, 0.3, ...arc(0.62, 0.52, 0.54, 0.48, 180, 70)]];
const GLYPHS: Stroke[][] = [
  [arc(0.5, 0.5, 0.44, 0.5, 0, 360)],
  [[0.18, 0.78, 0.56, 1, 0.56, 0], [0.2, 0, 0.9, 0]],
  [[...arc(0.5, 0.72, 0.42, 0.28, 165, -35), 0.08, 0, 0.94, 0]],
  [[...arc(0.48, 0.76, 0.4, 0.24, 155, -90), 0.38, 0.52], arc(0.48, 0.26, 0.44, 0.26, 90, -155)],
  [[0.72, 0, 0.72, 1, 0.0, 0.28, 1.0, 0.28]],
  [[0.86, 1, 0.2, 1, 0.14, 0.56, ...arc(0.5, 0.32, 0.44, 0.32, 135, -150)]],
  SIX,
  [[0.06, 1, 0.94, 1, 0.36, 0]],
  [arc(0.5, 0.77, 0.36, 0.23, 0, 360), arc(0.5, 0.27, 0.44, 0.27, 0, 360)],
  flip(SIX),
];

function layout(n: number) {
  const text = String(n), H = 76, pen = 10, W = text.length > 1 ? 38 : 52, gap = 24;
  const total = text.length * W + (text.length - 1) * gap, x0 = (CW - total) / 2, y0 = (CH - H) / 2;
  const out: Stroke[] = [];
  [...text].forEach((d, i) => {
    const left = x0 + i * (W + gap) + (text.length > 1 && i === 0 ? 6 : 0);
    for (const s of GLYPHS[+d]) out.push(s.map((v, j) => (j % 2 ? y0 + (1 - v) * H : left + v * W)));
  });
  return { out, pen };
}

export function scoreAtlas() {
  const data = new Uint8Array(AW * AH * 4);
  for (let i = 0; i < AW * AH; i++) data.set(INK, i * 4);
  for (let n = 0; n < SCORES; n++) {
    const { out, pen } = layout(n), ox = (n % COLS) * CW, oy = Math.floor(n / COLS) * CH;
    const dist = new Float32Array(CW * CH).fill(1e9);
    for (const s of out) for (let j = 0; j + 3 < s.length; j += 2) {
      const ax = s[j], ay = s[j + 1], dx = s[j + 2] - ax, dy = s[j + 3] - ay, l2 = dx * dx + dy * dy || 1, r = pen + 1.5;
      const xa = Math.max(0, Math.floor(Math.min(ax, ax + dx) - r)), xb = Math.min(CW - 1, Math.ceil(Math.max(ax, ax + dx) + r));
      const ya = Math.max(0, Math.floor(Math.min(ay, ay + dy) - r)), yb = Math.min(CH - 1, Math.ceil(Math.max(ay, ay + dy) + r));
      for (let y = ya; y <= yb; y++) for (let x = xa; x <= xb; x++) {
        const px = x + 0.5 - ax, py = y + 0.5 - ay, t = Math.min(1, Math.max(0, (px * dx + py * dy) / l2));
        const ex = px - dx * t, ey = py - dy * t, d = Math.sqrt(ex * ex + ey * ey), k = y * CW + x;
        if (d < dist[k]) dist[k] = d;
      }
    }
    for (let y = 0; y < CH; y++) for (let x = 0; x < CW; x++) data[((oy + y) * AW + ox + x) * 4 + 3] = Math.round(255 * Math.min(1, Math.max(0, pen + 0.5 - dist[y * CW + x])));
  }
  const t = new THREE.DataTexture(data, AW, AH);
  t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}

export function scoreQuad(n: number, size: readonly [number, number], at: THREE.Vector3, face: THREE.Vector3, up: THREE.Vector3) {
  const g = new THREE.PlaneGeometry(size[0], size[1]), uv = g.attributes.uv;
  const c = n % COLS, r = Math.floor(n / COLS);
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (c + uv.getX(i)) / COLS, ((r + 1 - uv.getY(i)) * CH) / AH);
  const z = face.clone().normalize(), x = new THREE.Vector3().crossVectors(up, z).normalize(), y = new THREE.Vector3().crossVectors(z, x);
  return g.applyMatrix4(new THREE.Matrix4().makeBasis(x, y, z).setPosition(at.clone().addScaledVector(z, 0.002)));
}
