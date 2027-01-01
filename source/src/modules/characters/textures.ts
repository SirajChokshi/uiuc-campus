import * as THREE from 'three/webgpu';
import { makeRng } from '../../core/load.ts';
import type { Body } from './body.ts';
import { packFixed } from '../../core/hillclimb/mem/tmaps.ts';

export const FACE = { w: 0.2, h: 0.26, below: 0.16 };

function canvas(w: number, h: number) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  return [c, c.getContext('2d', { willReadFrequently: true })!] as const;
}
function dataTex(px: Uint8Array, w: number, h: number, repeat = false) {
  const t = new THREE.DataTexture(px, w, h, THREE.RGBAFormat);
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.needsUpdate = true;
  return t;
}
function pack(w: number, h: number, draws: ((g: CanvasRenderingContext2D) => void)[]) {
  const out = new Uint8Array(w * h * 4), [, g] = canvas(w, h);
  draws.forEach((draw, ch) => {
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.filter = 'none'; g.globalCompositeOperation = 'source-over';
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.fillStyle = g.strokeStyle = '#fff';
    draw(g);
    const src = g.getImageData(0, 0, w, h).data;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out[((h - 1 - y) * w + x) * 4 + ch] = src[(y * w + x) * 4];
  });
  return dataTex(out, w, h);
}

export function faceTexture(b: Body) {
  const m = b.meta, S = 512, ex = Math.abs(m.eyes[0]), ey = m.eyes[1], y0 = ey - FACE.below;
  const X = (x: number) => ((x + FACE.w / 2) / FACE.w) * S, Y = (y: number) => (1 - (y - y0) / FACE.h) * S, L = (d: number) => (d / FACE.w) * S;
  const r = makeRng(3, 'face');
  const spot = (g: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, a: number) => {
    g.save(); g.translate(X(x), Y(y)); g.scale(1, (ry / rx) * (FACE.w / FACE.h));
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, L(rx)); gr.addColorStop(0, `rgba(255,255,255,${a})`); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(-L(rx), -L(rx), L(rx) * 2, L(rx) * 2); g.restore();
  };
  const [mw, m0, m1] = m.mouth, mc = (m0 + m1) / 2;
  return pack(S, S, [
    (g) => {
      for (const s of [-1, 1]) {
        const pt = (t: number) => [s * (ex - 0.019 + t * 0.046), ey + 0.0165 + 0.005 * Math.sin(Math.PI * Math.min(t * 0.85 + 0.05, 1)) - 0.003 * t * t];
        const th = (t: number) => 0.0042 * (1 - 0.7 * t) + 0.0006;
        g.filter = 'blur(2px)'; g.globalAlpha = 0.75; g.beginPath();
        for (let i = 0; i <= 20; i++) { const [x, y] = pt(i / 20); g.lineTo(X(x), Y(y + th(i / 20))); }
        for (let i = 20; i >= 0; i--) { const [x, y] = pt(i / 20); g.lineTo(X(x), Y(y - th(i / 20))); }
        g.fill(); g.filter = 'none'; g.lineWidth = 1.6;
        for (let i = 0; i < 260; i++) {
          const t = r(), [x, y] = pt(t), o = (r() - 0.5) * 2.2 * th(t);
          g.globalAlpha = 0.5 + r() * 0.5; g.beginPath(); g.moveTo(X(x), Y(y + o - 0.001)); g.lineTo(X(x + s * (0.002 + 0.004 * t)), Y(y + o + 0.003 * (1 - t))); g.stroke();
        }
      }
    },
    (g) => {
      const t = b.lods[0];
      g.filter = 'blur(3px)';
      for (let i = 0; i < t.length; i += 3) {
        const v = (b.mask[t[i] * 4 + 2] + b.mask[t[i + 1] * 4 + 2] + b.mask[t[i + 2] * 4 + 2]) / 765;
        if (v < 0.15) continue;
        g.globalAlpha = Math.min(1, v * 1.3); g.beginPath();
        for (let k = 0; k < 3; k++) g.lineTo(X(b.pos[t[i + k] * 3]), Y(b.pos[t[i + k] * 3 + 1]));
        g.fill();
      }
    },
    (g) => {
      for (const s of [-1, 1]) { spot(g, s * 0.045, ey - 0.035, 0.03, 0.022, 0.8); spot(g, s * ex, ey + 0.008, 0.022, 0.012, 0.4); }
      spot(g, 0, m.chin[1] + 0.01, 0.025, 0.015, 0.4);
      spot(g, 0, m.nose[1], 0.016, 0.016, 0.6);
    },
    (g) => {
      g.lineCap = 'round';
      for (const s of [-1, 1]) {
        const cx = s * ex;
        g.filter = 'blur(1.5px)'; g.lineWidth = L(0.0022); g.beginPath();
        g.moveTo(X(cx - s * 0.014), Y(ey - 0.001)); g.quadraticCurveTo(X(cx), Y(ey + 0.0105), X(cx + s * 0.0155), Y(ey + 0.0005)); g.stroke();
        g.filter = 'blur(4px)'; g.globalAlpha = 0.22; g.lineWidth = L(0.004); g.beginPath();
        g.moveTo(X(cx - s * 0.013), Y(ey + 0.004)); g.quadraticCurveTo(X(cx), Y(ey + 0.016), X(cx + s * 0.016), Y(ey + 0.004)); g.stroke();
        g.globalAlpha = 1; g.filter = 'none';
        spot(g, cx, ey - 0.012, 0.016, 0.006, 0.16);
        g.filter = 'blur(2px)'; g.globalAlpha = 0.3; g.lineWidth = L(0.0018); g.beginPath();
        g.moveTo(X(cx - s * 0.012), Y(ey + 0.006)); g.quadraticCurveTo(X(cx), Y(ey + 0.0145), X(cx + s * 0.016), Y(ey + 0.005)); g.stroke();
        g.globalAlpha = 0.25; g.beginPath(); g.moveTo(X(cx - s * 0.01), Y(ey - 0.005)); g.quadraticCurveTo(X(cx), Y(ey - 0.009), X(cx + s * 0.015), Y(ey - 0.001)); g.stroke();
        g.globalAlpha = 1; g.filter = 'none';
        spot(g, cx - s * 0.014, ey + 0.004, 0.009, 0.01, 0.3);
        spot(g, cx + s * 0.019, ey + 0.004, 0.01, 0.014, 0.18);
        spot(g, s * 0.008, m.nose[1] - 0.011, 0.006, 0.0035, 0.7);
        spot(g, s * 0.019, m.nose[1] - 0.006, 0.006, 0.009, 0.25);
        spot(g, s * mw * 1.25, mc + 0.001, 0.004, 0.004, 0.45);
        g.filter = 'blur(7px)'; g.globalAlpha = 0.14; g.lineWidth = L(0.004); g.beginPath();
        g.moveTo(X(s * 0.021), Y(m.nose[1] - 0.004)); g.quadraticCurveTo(X(s * 0.03), Y(mc + 0.015), X(s * 0.033), Y(mc - 0.008)); g.stroke();
        g.globalAlpha = 1; g.filter = 'none';
      }
      spot(g, 0, m0 - 0.006, 0.018, 0.007, 0.32);
      spot(g, 0, m.nose[1] - 0.017, 0.014, 0.006, 0.2);
      g.filter = 'blur(1.5px)'; g.globalAlpha = 0.7; g.lineWidth = L(0.0016); g.beginPath();
      g.moveTo(X(-mw * 1.2), Y(mc + 0.0005)); g.quadraticCurveTo(X(0), Y(mc - 0.001), X(mw * 1.2), Y(mc + 0.0005)); g.stroke();
    },
  ]);
}

export const DECALS = ['ILLINI', 'I', 'ILLINOIS', 'POLICE', 'STAFF', 'num', 'num2', 'CAMPUS'];
export function decalTexture() {
  const T = 256, [c, g] = canvas(T * 4, T * 2);
  g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = g.strokeStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  const font = (px: number) => `900 ${px}px "Arial Black", "DejaVu Sans", Impact, sans-serif`;
  const arch = (txt: string, cx: number, cy: number, px: number, spread: number, curve: number) => {
    g.font = font(px);
    [...txt].forEach((ch, i) => {
      const t = txt.length > 1 ? i / (txt.length - 1) - 0.5 : 0;
      g.save(); g.translate(cx + t * spread, cy + curve * t * t * 4); g.rotate(t * curve * 0.02); g.scale(0.8, 1.15); g.fillText(ch, 0, 0); g.restore();
    });
  };
  const at = (i: number) => [(i % 4) * T + T / 2, Math.floor(i / 4) * T + T / 2];
  let [x, y] = at(0); arch('ILLINI', x, y - 30, 58, 180, 10);
  [x, y] = at(1);
  y -= 20; g.fillRect(x - 40, y - 70, 80, 32); g.fillRect(x - 20, y - 50, 40, 100); g.fillRect(x - 40, y + 38, 80, 32);
  [x, y] = at(2); arch('ILLINOIS', x, y - 30, 40, 196, 8);
  g.font = font(26); g.fillText('1867', x, y + 30);
  [x, y] = at(3); g.font = font(54); g.save(); g.translate(x, y - 20); g.scale(0.85, 1.2); g.fillText('POLICE', 0, 0); g.restore();
  [x, y] = at(4); g.font = font(60); g.save(); g.translate(x, y - 20); g.scale(0.85, 1.2); g.fillText('STAFF', 0, 0); g.restore();
  for (const [i, n] of [[5, '23'], [6, '8']] as const) { [x, y] = at(i); arch('ILLINI', x, y - 85, 34, 130, 8); g.font = font(130); g.fillText(n, x, y + 20); }
  [x, y] = at(7); arch('FIGHTING', x, y - 60, 30, 170, 10); arch('ILLINI', x, y - 5, 60, 190, 0);
  const t = new THREE.CanvasTexture(c); t.anisotropy = 4;
  return packFixed(t, 1);
}

export function detailTexture() {
  const S = 256, px = new Uint8Array(S * S * 4), r = makeRng(5, 'detail');
  const lattice = (n: number, m = n) => { const l = Float32Array.from({ length: n * m }, r); return (x: number, y: number) => {
    const fx = (x / S) * n, fy = (y / S) * m, i = Math.floor(fx), j = Math.floor(fy); let u = fx - i, v = fy - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
    const g = (a: number, b: number) => l[(((b % m) + m) % m) * n + (((a % n) + n) % n)];
    return (g(i, j) * (1 - u) + g(i + 1, j) * u) * (1 - v) + (g(i, j + 1) * (1 - u) + g(i + 1, j + 1) * u) * v;
  }; };
  const a = lattice(8), b = lattice(16), c = lattice(32), d = lattice(128), e = lattice(96, 6), f = lattice(48, 4), w = lattice(4, 12), w2 = lattice(8, 24);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const o = (y * S + x) * 4, warp = (a(x, y) - 0.5) * 40;
    const fold = 0.5 + 0.5 * Math.sin((w(x + warp, y + warp) * 0.8 + w2(x, y + warp) * 0.2) * Math.PI * 2.5) * (0.35 + 0.65 * a((x + 128) % S, y));
    px[o] = 255 * (a(x, y) * 0.5 + b(x, y) * 0.3 + c(x, y) * 0.2);
    px[o + 1] = 255 * (d(x, y) * 0.6 + r() * 0.4);
    px[o + 2] = 255 * (e(x, y) * 0.6 + f(x, y) * 0.4);
    px[o + 3] = 255 * fold;
  }
  return dataTex(px, S, S, true);
}
