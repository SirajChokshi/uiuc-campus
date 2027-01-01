import type { Pixels } from './pixels.ts';
import { hash2, rngFrom } from './site.ts';

export const CELLS = ['oak', 'maple', 'elm', 'ginkgo', 'locust', 'spruce', 'pine', 'heart', 'shrub', 'bloom', 'blades', 'core', 'bark', 'mulch', 'solid', 'mat'] as const;
export type Cell = (typeof CELLS)[number];
const N = 4;

export const LEAF_GAIN = 1 / 0.42;

export function cellRect(c: Cell, inset = 0.02): [number, number, number, number] {
  const i = CELLS.indexOf(c), x = i % N, y = Math.floor(i / N);
  return [(x + inset) / N, (y + inset) / N, (x + 1 - inset) / N, (y + 1 - inset) / N];
}

type G = CanvasRenderingContext2D;
type R = () => number;

const gray = (l: number, warm = 0) => {
  const v = Math.max(0, Math.min(255, l * 255));
  return `rgb(${(v * (0.97 + warm)) | 0},${v | 0},${(v * (0.9 - warm)) | 0})`;
};

function leafPath(g: G, kind: Cell, L: number) {
  g.beginPath();
  switch (kind) {
    case 'maple': {
      const pts: [number, number][] = [];
      for (let k = 0; k <= 40; k++) {
        const a = -Math.PI * 0.85 + (k / 40) * Math.PI * 1.7;
        const lobe = Math.pow(Math.abs(Math.cos(a * 2.5)), 1.6);
        const r = L * (0.28 + 0.3 * lobe) * (1 - Math.abs(a) * 0.12);
        pts.push([Math.sin(a) * r, -L * 0.45 - Math.cos(a) * r]);
      }
      pts.forEach(([x, y], k) => (k ? g.lineTo(x, y) : g.moveTo(x, y)));
      break;
    }
    case 'oak':
      for (const s of [1, -1]) for (let k = 0; k <= 16; k++) {
        const t = s > 0 ? k / 16 : 1 - k / 16;
        const w = Math.sin(Math.PI * Math.min(1, t * 0.95 + 0.05)) * (0.2 + 0.09 * Math.sin(t * 22)) * L * (0.7 + t * 0.5);
        g.lineTo(s * w, -t * L);
      }
      break;
    case 'ginkgo':
      g.moveTo(0, 0);
      g.lineTo(-L * 0.55, -L * 0.7);
      g.quadraticCurveTo(-L * 0.3, -L * 1.05, -L * 0.04, -L * 0.95);
      g.lineTo(0, -L * 0.72);
      g.lineTo(L * 0.04, -L * 0.95);
      g.quadraticCurveTo(L * 0.3, -L * 1.05, L * 0.55, -L * 0.7);
      break;
    case 'heart':
      g.moveTo(0, -L * 0.1);
      g.bezierCurveTo(L * 0.7, L * 0.15, L * 0.5, -L * 0.7, 0, -L);
      g.bezierCurveTo(-L * 0.5, -L * 0.7, -L * 0.7, L * 0.15, 0, -L * 0.1);
      break;
    default: {
      const w = kind === 'elm' ? 0.26 : 0.24;
      g.moveTo(0, 0);
      g.quadraticCurveTo(L * w * 1.8, -L * 0.4, 0, -L);
      g.quadraticCurveTo(-L * w * 1.8, -L * 0.4, 0, 0);
    }
  }
  g.closePath();
}

function leaf(g: G, kind: Cell, x: number, y: number, a: number, L: number, l: number, r: R) {
  g.save();
  g.translate(x, y);
  g.rotate(a);
  g.scale(0.65 + r() * 0.4, 1);
  leafPath(g, kind, L);
  const warm = (r() - 0.5) * 0.12;
  const grad = g.createLinearGradient(-L * 0.3, 0, L * 0.3, -L);
  grad.addColorStop(0, gray(l * 0.78, warm));
  grad.addColorStop(1, gray(l * 1.1, warm));
  g.fillStyle = grad;
  g.fill();
  g.strokeStyle = `rgba(40,40,30,0.35)`;
  g.lineWidth = 1;
  g.stroke();
  g.beginPath();
  g.moveTo(0, 0); g.lineTo(0, -L * 0.8);
  g.strokeStyle = `rgba(255,255,230,0.22)`;
  g.stroke();
  g.restore();
}

function spray(g: G, S: number, kind: Cell, r: R, o: { size: number; count: number; tufts: number }) {
  g.lineCap = 'round';
  const tufts: [number, number, number][] = [];
  for (let k = 0; k < o.tufts; k++) {
    const a = (k / o.tufts) * 6.283 + r() * 0.5, d = k === 0 ? 0 : S * (0.17 + r() * 0.09);
    tufts.push([S / 2 + Math.cos(a) * d, S * 0.48 + Math.sin(a) * d, S * (0.15 + r() * 0.05)]);
  }
  tufts.sort((p, q) => q[1] - p[1]);
  g.strokeStyle = 'rgb(105,88,74)';
  for (const [x, y] of tufts) {
    g.lineWidth = S * 0.008;
    g.beginPath(); g.moveTo(S / 2, S * 0.95); g.quadraticCurveTo(S / 2 + (x - S / 2) * 0.3, (y + S * 0.95) / 2, x, y); g.stroke();
  }
  const per = Math.floor(o.count / o.tufts);
  for (const [x, y, R0] of tufts) {
    const base = 0.62 + (0.5 - y / S) * 0.25 + (r() - 0.5) * 0.08;
    for (let k = 0; k < per; k++) {
      const a = r() * 6.283, d = Math.sqrt(r()) * R0, L = S * o.size * (0.75 + r() * 0.5);
      const px = x + Math.cos(a) * d, py = y + Math.sin(a) * d;
      const ang = Math.atan2(px - x, -(py - y)) + (r() - 0.5) * 1.8;
      const m = S * 0.04 + L;
      if (px < m || px > S - m || py < m || py > S - m) continue;
      const l = base + (k / per - 0.5) * 0.3 - ((py - y) / R0) * 0.1 + (r() - 0.5) * 0.1;
      leaf(g, kind, px, py, ang, L, l, r);
    }
  }
}

function locust(g: G, S: number, r: R) {
  g.lineCap = 'round';
  const n = 60;
  for (let k = 0; k < n; k++) {
    const a = (r() - 0.5) * 2.8, d = S * (0.12 + r() * 0.36);
    let x = S / 2 + Math.sin(a) * d * 0.8, y = S * 0.88 - Math.cos(a) * d;
    if (k < 20) { g.strokeStyle = 'rgb(105,88,74)'; g.lineWidth = 2; g.beginPath(); g.moveTo(S / 2, S * 0.94); g.lineTo(x, y); g.stroke(); }
    let ang = a * 1.2 + (r() - 0.5) * 0.8;
    const l = 0.52 + 0.3 * (k / n);
    for (let m = 0; m < 10; m++) {
      ang += (r() - 0.5) * 0.12 + (ang > 0 ? 0.04 : -0.04);
      x += Math.sin(ang) * S * 0.026; y -= Math.cos(ang) * S * 0.026;
      if (x < S * 0.09 || x > S * 0.91 || y < S * 0.09 || y > S * 0.91) break;
      for (const s of [-1, 1]) leaf(g, 'elm', x, y, ang + s * 1.1, S * 0.042, l + (r() - 0.5) * 0.1, r);
    }
  }
}

function needles(g: G, S: number, r: R, pine: boolean) {
  g.lineCap = 'round';
  const seg = (x: number, y: number, a: number, len: number, col: string, w: number) => {
    g.strokeStyle = col; g.lineWidth = w;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.sin(a) * len, y - Math.cos(a) * len); g.stroke();
  };
  const shoot = (x: number, y: number, a: number, len: number, l: number) => {
    seg(x, y, a, len, 'rgb(100,82,68)', S * 0.005);
    if (pine) {
      for (let k = 0; k < 90; k++) {
        const t = 0.4 + (k / 90) * 0.6, px = x + Math.sin(a) * len * t, py = y - Math.cos(a) * len * t;
        seg(px, py, a + (r() - 0.5) * 3.4, S * (0.05 + r() * 0.06), gray(l + (t - 0.7) * 0.35 + (r() - 0.5) * 0.2), S * 0.005);
      }
      return;
    }
    const steps = Math.floor(len / (S * 0.009));
    for (let k = 0; k < steps; k++) {
      const t = k / steps, px = x + Math.sin(a) * len * t, py = y - Math.cos(a) * len * t;
      for (const s of [-1, 1]) seg(px, py, a + s * (0.5 + r() * 0.6), S * (0.03 + r() * 0.03) * (1.1 - t * 0.4), gray(l + t * 0.18 + (r() - 0.5) * 0.18), S * 0.007);
    }
  };
  for (let pass = 0; pass < 2; pass++) {
    const l = 0.48 + pass * 0.16;
    seg(S / 2, S * 0.95, 0, S * 0.8, 'rgb(100,82,68)', S * 0.01);
    const n = pine ? 5 : 9;
    for (let k = 0; k < n; k++) {
      const t = 0.08 + (k / n) * 0.8 + pass * 0.03;
      for (const s of [-1, 1]) shoot(S / 2, S * (0.95 - t * 0.8), s * (0.75 + r() * 0.35), S * (0.44 - t * 0.34) * (0.85 + r() * 0.25), l);
    }
    shoot(S / 2, S * 0.4, 0, S * 0.26, l);
  }
}

function bloom(g: G, S: number, r: R) {
  for (let k = 0; k < 34; k++) {
    const a = r() * 6.28, d = Math.sqrt(r()) * S * 0.38, x = S / 2 + Math.cos(a) * d, y = S / 2 + Math.sin(a) * d, R0 = S * (0.04 + r() * 0.03);
    const l = 0.65 + 0.35 * (k / 34);
    for (let p = 0; p < 6; p++) {
      g.save(); g.translate(x, y); g.rotate(p * 1.047 + k);
      g.fillStyle = gray(l * (0.85 + (p % 2) * 0.15));
      g.beginPath(); g.ellipse(0, -R0 * 0.55, R0 * 0.32, R0 * 0.5, 0, 0, 6.3); g.fill();
      g.restore();
    }
    g.fillStyle = 'rgb(150,110,40)';
    g.beginPath(); g.arc(x, y, R0 * 0.25, 0, 6.3); g.fill();
  }
}

function blades(g: G, S: number, r: R, n: number, arch: number) {
  for (let k = 0; k < n; k++) {
    const x = S / 2 + (r() - 0.5) * S * 0.5, h = S * (0.45 + r() * 0.47), lean = ((x - S / 2) / S) * arch * S * 2 + (r() - 0.5) * S * 0.3;
    const tx = Math.max(S * 0.05, Math.min(S * 0.95, x + lean)), ty = S * 0.97 - h, w = S * (0.012 + r() * 0.012);
    const l = 0.55 + 0.35 * (k / n);
    const grad = g.createLinearGradient(0, S, 0, ty);
    grad.addColorStop(0, gray(l * 0.55)); grad.addColorStop(1, gray(l * 1.1, 0.05));
    g.fillStyle = grad;
    g.beginPath(); g.moveTo(x - w, S * 0.97);
    g.quadraticCurveTo(x - w * 0.5 + lean * 0.2, S * 0.97 - h * 0.6, tx, ty);
    g.quadraticCurveTo(x + w * 0.5 + lean * 0.2, S * 0.97 - h * 0.6, x + w, S * 0.97);
    g.fill();
  }
}

function core(g: G, S: number, r: R) {
  g.fillStyle = gray(0.42);
  g.beginPath();
  for (let k = 0; k < 48; k++) {
    const a = (k / 48) * 6.283, d = S * (0.3 + r() * 0.06);
    g.lineTo(S / 2 + Math.cos(a) * d, S / 2 + Math.sin(a) * d);
  }
  g.fill();
  for (let k = 0; k < 900; k++) {
    const a = r() * 6.28, d = Math.sqrt(r()) * S * 0.36;
    leaf(g, 'elm', S / 2 + Math.cos(a) * d, S / 2 + Math.sin(a) * d, r() * 6.28, S * 0.065, 0.45 + 0.4 * (k / 900), r);
  }
}

function tnoise(x: number, y: number, px: number, py: number, seed: number) {
  const i = Math.floor(x), j = Math.floor(y);
  let u = x - i, v = y - j;
  u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
  const h = (a: number, b: number) => hash2(((a % px) + px) % px, ((b % py) + py) % py, seed);
  const a = h(i, j), b = h(i + 1, j), c = h(i, j + 1), d = h(i + 1, j + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function bark(g: G, S: number) {
  const img = g.createImageData(S, S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S, v = y / S;
    const warp = tnoise(u * 8, v * 3, 8, 3, 1) * 1.2;
    const n1 = tnoise(u * 22 + warp, v * 4, 22, 4, 2), n2 = tnoise(u * 44 + warp, v * 10, 44, 10, 3), n3 = tnoise(u * 128, v * 48, 128, 48, 4);
    const ridge = Math.min(1, Math.abs(n1 - 0.5) * 4) * 0.65 + Math.min(1, Math.abs(n2 - 0.5) * 4) * 0.35;
    const l = 0.36 + 0.36 * ridge + (n3 - 0.5) * 0.14;
    const k = (y * S + x) * 4, c = Math.max(0, Math.min(255, l * 255));
    img.data[k] = c; img.data[k + 1] = c * 0.97; img.data[k + 2] = c * 0.94; img.data[k + 3] = 255;
  }
  g.putImageData(img, 0, 0);
}

function mulch(g: G, S: number, r: R) {
  g.fillStyle = 'rgb(58,46,38)';
  g.fillRect(0, 0, S, S);
  for (let k = 0; k < 2600; k++) {
    const l = 0.6 + r() * 0.8;
    g.fillStyle = `rgb(${(86 * l) | 0},${(68 * l) | 0},${(54 * l) | 0})`;
    g.save(); g.translate(r() * S, r() * S); g.rotate(r() * 6.28);
    g.fillRect(-S * 0.02, -S * 0.006, S * (0.02 + r() * 0.03), S * 0.012);
    g.restore();
  }
}

export function drawAtlas(S = 512): Pixels {
  const W = S * N, data = new Uint8Array(W * W * 4), g = canvas(S);
  CELLS.forEach((c, i) => {
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, S, S);
    const r = rngFrom(100 + i);
    switch (c) {
      case 'oak': spray(g, S, c, r, { size: 0.07, count: 620, tufts: 7 }); break;
      case 'maple': spray(g, S, c, r, { size: 0.072, count: 600, tufts: 7 }); break;
      case 'elm': spray(g, S, c, r, { size: 0.065, count: 760, tufts: 7 }); break;
      case 'ginkgo': spray(g, S, c, r, { size: 0.065, count: 480, tufts: 8 }); break;
      case 'heart': spray(g, S, c, r, { size: 0.09, count: 380, tufts: 7 }); break;
      case 'shrub': spray(g, S, 'elm', r, { size: 0.065, count: 800, tufts: 9 }); break;
      case 'locust': locust(g, S, r); break;
      case 'spruce': needles(g, S, r, false); break;
      case 'pine': needles(g, S, r, true); break;
      case 'bloom': bloom(g, S, r); break;
      case 'blades': blades(g, S, r, 46, 1.1); break;
      case 'mat':
        g.fillStyle = gray(0.4); g.fillRect(0, 0, S, S);
        for (let k = 0; k < 1800; k++) leaf(g, 'elm', r() * S, r() * S, r() * 6.28, S * 0.06, 0.45 + 0.4 * (k / 1800), r);
        break;
      case 'core': core(g, S, r); break;
      case 'bark': bark(g, S); break;
      case 'mulch': mulch(g, S, r); break;
      case 'solid': g.fillStyle = '#fff'; g.fillRect(0, 0, S, S); break;
      default: { const never: never = c; void never; }
    }
    const px = g.getImageData(0, 0, S, S).data;
    const ox = (i % N) * S, oy = Math.floor(i / N) * S;
    for (let y = 0; y < S; y++) data.set(px.subarray(y * S * 4, (y + 1) * S * 4), ((oy + y) * W + ox) * 4);
  });
  return { w: W, h: W, data };
}

function canvas(S: number): G {
  let cv: HTMLCanvasElement | OffscreenCanvas;
  if (typeof document === 'undefined') cv = new OffscreenCanvas(S, S);
  else { cv = document.createElement('canvas'); cv.width = cv.height = S; }
  return cv.getContext('2d', { willReadFrequently: true }) as G;
}

export function drawMulch(S = 512): Pixels {
  const g = canvas(S);
  mulch(g, S, rngFrom(100 + CELLS.indexOf('mulch')));
  return { w: S, h: S, data: new Uint8Array(g.getImageData(0, 0, S, S).data.buffer) };
}
