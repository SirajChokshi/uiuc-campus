import * as THREE from 'three/webgpu';
import type { UVR } from './kit.ts';
import type { Palette, Surface, WallKind } from './plan.ts';

type G = CanvasRenderingContext2D;
type R = () => number;

function canvas(w: number, h = w) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  return [c, c.getContext('2d')!] as const;
}
function tex(c: HTMLCanvasElement, repeat = true, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}
const grey = (v: number, a = 1) => { const k = Math.round(Math.max(0, Math.min(1, v)) * 255); return `rgba(${k},${k},${k},${a})`; };

function noise(g: G, w: number, h: number, r: R, amt: number) {
  const { e, f } = g.getTransform(), im = g.getImageData(e, f, w, h), d = im.data;
  for (let i = 0; i < d.length; i += 4) { const n = (r() - 0.5) * amt * 255; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
  g.putImageData(im, e, f);
}
function blotches(g: G, s: number, r: R, n: number, rad: number, a: number) {
  for (let i = 0; i < n; i++) {
    const x = r() * s, y = r() * s, rr = rad * (0.5 + r()), v = r() < 0.5 ? 0 : 1;
    for (const ox of [-s, 0, s]) for (const oy of [-s, 0, s]) {
      const gr = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, rr);
      gr.addColorStop(0, grey(v, a)); gr.addColorStop(1, grey(v, 0));
      g.fillStyle = gr; g.fillRect(x + ox - rr, y + oy - rr, rr * 2, rr * 2);
    }
  }
}
function grain(g: G, x: number, y: number, w: number, h: number, r: R, n: number, a = 0.08) {
  g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
  for (let i = 0; i < n; i++) {
    const yy = y + r() * h, amp = r() * Math.min(h * 0.06, 3), ph = r() * 6;
    g.strokeStyle = grey(r() < 0.7 ? 0.2 : 1, a * (0.4 + r())); g.lineWidth = 0.6 + r() * 1.6;
    g.beginPath();
    for (let k = 0; k <= 12; k++) g.lineTo(x + (w * k) / 12, yy + Math.sin(ph + k * 0.5) * amp);
    g.stroke();
  }
  g.restore();
}

export interface Surf { map: THREE.Texture; tile: number }

export function surface(kind: Surface | WallKind | 'wood' | 'fabric', r: R, S = 512): Surf {
  const [c, g] = canvas(S);
  g.fillStyle = grey(0.92); g.fillRect(0, 0, S, S);
  let tile = 1;
  switch (kind) {
    case 'plank': {
      tile = 2.4;
      const rows = 16, rh = S / rows;
      for (let j = 0; j < rows; j++) {
        let x = -r() * S * 0.5;
        const start = x;
        while (x < start + S) {
          const len = Math.min(S * (0.3 + r() * 0.35), start + S - x), v = 0.82 + r() * 0.14;
          for (const o of [0, S]) {
            g.fillStyle = grey(v); g.fillRect(x + o, j * rh, len, rh);
            grain(g, x + o, j * rh, len, rh, r, 8, 0.07);
            g.fillStyle = grey(0.4, 0.6); g.fillRect(x + o, j * rh, 1.5, rh);
          }
          x += len;
        }
        g.fillStyle = grey(0.4, 0.55); g.fillRect(0, j * rh, S, 1.5);
      }
      noise(g, S, S, r, 0.04);
      break;
    }
    case 'wood': tile = 1.2; g.fillStyle = grey(0.9); g.fillRect(0, 0, S, S); grain(g, 0, 0, S, S, r, 220, 0.06); blotches(g, S, r, 8, S / 5, 0.03); break;
    case 'carpet': tile = 1; g.fillStyle = grey(0.88); g.fillRect(0, 0, S, S); blotches(g, S, r, 20, S / 6, 0.05); noise(g, S, S, r, 0.22); break;
    case 'fabric':
      tile = 0.5; g.fillStyle = grey(0.92); g.fillRect(0, 0, S, S);
      for (let i = 0; i < S; i += 4) { g.fillStyle = grey(0.6, 0.12); g.fillRect(i, 0, 2, S); g.fillRect(0, i, S, 2); }
      noise(g, S, S, r, 0.08); break;
    case 'tile': case 'vinyl': {
      tile = kind === 'tile' ? 1.2 : 1.22;
      const n = 4, t = S / n;
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        g.fillStyle = grey(kind === 'vinyl' ? ((i + j) % 2 ? 0.86 : 0.95) : 0.9 + r() * 0.08); g.fillRect(i * t, j * t, t, t);
      }
      if (kind === 'vinyl') for (let i = 0; i < 2500; i++) { g.fillStyle = grey(r() < 0.5 ? 0.5 : 1, 0.35); g.fillRect(r() * S, r() * S, 2 + r() * 5, 1.5); }
      blotches(g, S, r, 12, S / 6, 0.05);
      g.fillStyle = grey(0.55, kind === 'tile' ? 0.9 : 0.4);
      for (let i = 0; i < n; i++) { g.fillRect(i * t, 0, 2, S); g.fillRect(0, i * t, S, 2); }
      noise(g, S, S, r, 0.03); break;
    }
    case 'paint': tile = 2; blotches(g, S, r, 24, S / 5, 0.025); noise(g, S, S, r, 0.035); break;
    case 'block': case 'brick': {
      const brick = kind === 'brick';
      tile = brick ? 1.2 : 1.6;
      const rows = brick ? 16 : 8, cols = brick ? 6 : 8, rh = S / rows, cw = S / cols;
      g.fillStyle = grey(brick ? 0.8 : 0.86); g.fillRect(0, 0, S, S);
      for (let j = 0; j < rows; j++) for (let i = -1; i < cols; i++) {
        const x = (i + (brick ? (j % 2) * 0.5 : 0)) * cw;
        g.fillStyle = brick ? `rgb(${150 + r() * 50},${80 + r() * 30},${60 + r() * 20})` : grey(0.93 + r() * 0.03);
        g.fillRect(x + 2, j * rh + 2, cw - 3, rh - 3);
      }
      blotches(g, S, r, 16, S / 6, 0.04); noise(g, S, S, r, brick ? 0.12 : 0.06); break;
    }
  }
  return { map: tex(c), tile };
}

export class Atlas {
  c: HTMLCanvasElement; g: G; map: THREE.Texture;
  private x = 0; private y = 0; private row = 0;
  private S: number;
  private named = new Map<string, UVR>();
  constructor(S = 2048) { this.S = S; [this.c, this.g] = canvas(S); this.g.fillStyle = '#888'; this.g.fillRect(0, 0, S, S); this.map = tex(this.c, false); }
  add(name: string, w: number, h: number, draw: (g: G, w: number, h: number) => void): UVR {
    const hit = this.named.get(name); if (hit) return hit;
    const pad = 4;
    if (this.x + w + pad > this.S) { this.x = 0; this.y += this.row + pad; this.row = 0; }
    if (this.y + h > this.S) { this.x = 0; this.y = 0; this.row = 0; }
    const { x, y, g, S } = this;
    g.save(); g.translate(x, y); g.beginPath(); g.rect(0, 0, w, h); g.clip(); draw(g, w, h); g.restore();
    this.x += w + pad; this.row = Math.max(this.row, h);
    const r: UVR = [(x + 1) / S, 1 - (y + h - 1) / S, (x + w - 1) / S, 1 - (y + 1) / S];
    this.named.set(name, r);
    this.map.needsUpdate = true;
    return r;
  }
}

export function drawRug(g: G, w: number, h: number, v: number, pal: Palette, r: R) {
  const [a, b, c, d] = pal.rug;
  g.fillStyle = a; g.fillRect(0, 0, w, h);
  if (v === 0 || v === 1) {
    const [m, e] = v ? [c, a] : [a, c];
    g.fillStyle = m; g.fillRect(0, 0, w, h);
    g.strokeStyle = b; g.lineWidth = 10; g.strokeRect(18, 18, w - 36, h - 36);
    g.strokeStyle = e; g.lineWidth = 22; g.strokeRect(40, 40, w - 80, h - 80);
    g.fillStyle = d;
    for (let i = 60; i < w - 50; i += 24) { g.fillRect(i, 36, 8, 8); g.fillRect(i, h - 44, 8, 8); }
    for (let j = 60; j < h - 50; j += 24) { g.fillRect(36, j, 8, 8); g.fillRect(w - 44, j, 8, 8); }
    const dia = (x: number, y: number, s: number, col: string) => { g.fillStyle = col; g.beginPath(); g.moveTo(x, y - s); g.lineTo(x + s, y); g.lineTo(x, y + s); g.lineTo(x - s, y); g.fill(); };
    for (let i = 0; i < 9; i++) for (let j = 0; j < 7; j++) { g.globalAlpha = 0.5; dia(80 + (i * (w - 160)) / 8, 80 + (j * (h - 160)) / 6, 7, (i + j) % 2 ? b : d); g.globalAlpha = 1; }
    dia(w / 2, h / 2, h * 0.28, b); dia(w / 2, h / 2, h * 0.22, e); dia(w / 2, h / 2, h * 0.12, d); dia(w / 2, h / 2, h * 0.06, b);
  } else if (v === 2) {
    for (let i = 0; i < 12; i++) { g.fillStyle = [a, a, b, c, d, a][i % 6]; g.fillRect(0, (i * h) / 12, w, h / 12 + 1); }
  } else {
    g.globalAlpha = 0.45; g.strokeStyle = b; g.lineWidth = 3;
    for (let i = -h; i < w + h; i += 64) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + h, h); g.moveTo(i, h); g.lineTo(i + h, 0); g.stroke(); }
    g.globalAlpha = 1; g.strokeStyle = c; g.lineWidth = 8; g.strokeRect(12, 12, w - 24, h - 24);
  }
  noise(g, w, h, r, 0.12);
}

export function drawArt(g: G, w: number, h: number, v: number, pal: Palette, r: R) {
  const cols = [...pal.rug, pal.fabric, pal.fabric2, pal.bedding];
  const pick = () => cols[Math.floor(r() * cols.length)];
  switch (v % 6) {
    case 0: {
      const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#3d5a80'); gr.addColorStop(0.55, '#f2b880'); gr.addColorStop(0.56, '#c8963e'); gr.addColorStop(1, '#7a5a2a');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
      g.fillStyle = '#fff1c9'; g.beginPath(); g.arc(w * 0.65, h * 0.45, h * 0.1, 0, 7); g.fill();
      g.fillStyle = '#3b3a2a'; g.fillRect(w * 0.2, h * 0.42, w * 0.05, h * 0.14); g.beginPath(); g.arc(w * 0.225, h * 0.42, w * 0.025, Math.PI, 0); g.fill();
      for (let i = 0; i < 14; i++) { g.strokeStyle = 'rgba(80,50,20,.35)'; g.beginPath(); g.moveTo(w / 2, h * 0.56); g.lineTo((i / 13) * w * 2 - w / 2, h); g.stroke(); }
      break;
    }
    case 1: case 3: {
      g.fillStyle = '#ece4d4'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 7; i++) {
        g.fillStyle = pick(); g.globalAlpha = 0.85; g.beginPath();
        if (i % 2) g.arc(r() * w, r() * h, (0.1 + r() * 0.25) * h, 0, r() < 0.5 ? Math.PI : 7); else g.rect(r() * w * 0.8, r() * h * 0.7, w * (0.1 + r() * 0.3), h * (0.1 + r() * 0.4));
        g.fill();
      }
      g.globalAlpha = 1; g.strokeStyle = '#222'; g.lineWidth = 3; g.beginPath(); g.moveTo(w * 0.1, h * 0.7); g.bezierCurveTo(w * 0.4, 0, w * 0.6, h, w * 0.9, h * 0.3); g.stroke();
      break;
    }
    case 2: {
      g.fillStyle = '#1d2433'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 9; i++) { g.strokeStyle = `hsl(${180 + i * 18},70%,60%)`; g.lineWidth = 6; g.beginPath(); for (let x = 0; x <= w; x += 8) g.lineTo(x, h * (0.2 + i * 0.07) + Math.sin(x / 30 + i) * 18); g.stroke(); }
      break;
    }
    case 4: {
      g.fillStyle = '#13294b'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#e84a27'; g.font = `bold ${h * 0.6}px Georgia`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('I', w / 2, h * 0.45);
      g.fillStyle = '#fff'; g.font = `bold ${h * 0.1}px sans-serif`; g.fillText('ILLINOIS', w / 2, h * 0.88);
      break;
    }
    default: {
      g.fillStyle = '#f0e6d2'; g.fillRect(0, 0, w, h);
      ['#e76f51', '#f4a261', '#e9c46a', '#2a9d8f', '#264653'].forEach((c, i) => { g.fillStyle = c; g.beginPath(); g.arc(w / 2, h * 0.8, w * (0.45 - i * 0.08), Math.PI, 0); g.fill(); });
      g.fillStyle = '#264653'; g.font = `bold ${w * 0.11}px sans-serif`; g.textAlign = 'center'; g.fillText('CHAMPAIGN', w / 2, h * 0.2);
    }
  }
}

export function drawLabel(g: G, w: number, h: number, text: string, bg: string, fg: string, font = 'bold') {
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
  let s = h * 0.6; g.font = `${font} ${s}px sans-serif`;
  const m = g.measureText(text).width; if (m > w * 0.9) { s *= (w * 0.9) / m; g.font = `${font} ${s}px sans-serif`; }
  g.fillText(text, w / 2, h / 2);
}

export function drawMap(g: G, w: number, h: number, pins: { x: number; z: number; color: string; here: boolean }[]) {
  g.fillStyle = '#e9e2cf'; g.fillRect(0, 0, w, h);
  g.strokeStyle = '#c9bfa6'; g.lineWidth = 3;
  for (let i = 20; i < w; i += 38) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, h); g.stroke(); }
  for (let i = 14; i < h; i += 34) { g.beginPath(); g.moveTo(0, i); g.lineTo(w, i); g.stroke(); }
  g.fillStyle = '#a9c48f'; g.fillRect(w * 0.55, h * 0.3, w * 0.18, h * 0.35);
  const xs = pins.map((p) => p.x), zs = pins.map((p) => p.z);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs), s = Math.max(x1 - x0, z1 - z0, 1);
  for (const p of pins) {
    const x = w / 2 + ((p.x - (x0 + x1) / 2) / s) * w * 0.7, y = h / 2 + ((p.z - (z0 + z1) / 2) / s) * h * 0.7;
    g.fillStyle = p.color; g.strokeStyle = p.here ? '#000' : '#fff'; g.lineWidth = 4;
    g.beginPath(); g.arc(x, y, 13, 0, 7); g.fill(); g.stroke();
  }
}

export function drawCork(g: G, w: number, h: number, r: R) {
  g.fillStyle = '#b98b5a'; g.fillRect(0, 0, w, h); noise(g, w, h, r, 0.2);
  const cs = ['#fff', '#ffe680', '#ffb3c7', '#a8e0ff', '#c8f0a0'];
  for (let i = 0; i < 12; i++) {
    g.save(); g.translate(30 + r() * (w - 60), 30 + r() * (h - 60)); g.rotate((r() - 0.5) * 0.4);
    g.fillStyle = cs[i % 5]; g.fillRect(-24, -28, 48, 56);
    g.fillStyle = i % 3 ? 'rgba(0,0,0,.3)' : `hsl(${r() * 360},40%,50%)`;
    if (i % 3) for (let k = 0; k < 5; k++) g.fillRect(-18, -18 + k * 9, 30, 3); else g.fillRect(-20, -24, 40, 38);
    g.fillStyle = '#c22'; g.beginPath(); g.arc(0, -24, 4, 0, 7); g.fill(); g.restore();
  }
}

export function drawScreen(g: G, w: number, h: number, r: R) {
  g.fillStyle = '#1b2230'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#2b3548'; g.fillRect(0, 0, w * 0.22, h); g.fillRect(0, 0, w, 14);
  const cs = ['#7ec8e3', '#f2a65a', '#a5d6a7', '#ce93d8', '#ddd'];
  for (let i = 0; i < 14; i++) { g.fillStyle = cs[Math.floor(r() * 5)]; g.fillRect(w * 0.26 + r() * 20, 24 + i * 9, 20 + r() * w * 0.5, 4); }
}

export function drawClock(g: G, w: number, h: number) {
  g.fillStyle = '#f6f3ea'; g.fillRect(0, 0, w, h);
  g.translate(w / 2, h / 2); g.fillStyle = '#222';
  for (let i = 0; i < 12; i++) { g.rotate(Math.PI / 6); g.fillRect(-2, -h * 0.45, 4, 12); }
  g.lineWidth = 6; g.strokeStyle = '#222'; g.beginPath(); g.moveTo(0, 0); g.lineTo(w * 0.2, -h * 0.1); g.moveTo(0, 0); g.lineTo(-w * 0.1, -h * 0.33); g.stroke();
}

export function shadowTex() {
  const [c, g] = canvas(64);
  const im = g.createImageData(64, 64);
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
    const dx = Math.max(0, Math.abs(x - 31.5) - 16) / 16, dy = Math.max(0, Math.abs(y - 31.5) - 16) / 16;
    const a = Math.max(0, 1 - Math.hypot(dx, dy));
    im.data[(y * 64 + x) * 4 + 3] = a * a * 255;
  }
  g.putImageData(im, 0, 0);
  return tex(c, false, false);
}

export function viewTex(r: R, night: boolean) {
  const [c, g] = canvas(1024, 512), w = 1024, h = 512;
  const gr = g.createLinearGradient(0, 0, 0, h);
  if (night) { gr.addColorStop(0, '#070b1c'); gr.addColorStop(0.7, '#1c2744'); gr.addColorStop(1, '#3a3340'); }
  else { gr.addColorStop(0, '#6a9bd0'); gr.addColorStop(0.65, '#c4d8e8'); gr.addColorStop(1, '#dfe4e4'); }
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  g.filter = 'blur(6px)';
  for (let i = 0; i < 14; i++) { const x = r() * w, y = 60 + r() * 150, rx = 60 + r() * 90; g.fillStyle = night ? 'rgba(120,130,160,.08)' : 'rgba(255,255,255,.45)'; g.beginPath(); g.ellipse(x, y, rx, 16, 0, 0, 7); g.fill(); }
  for (let layer = 0; layer < 2; layer++) {
    g.filter = layer ? 'blur(1.2px)' : 'blur(2.5px)';
    for (let x = -20; x < w;) {
      const bw = 80 + r() * 140, bh = (layer ? 80 : 130) + r() * (layer ? 100 : 120), y = h - bh - 50, tone = Math.floor(r() * 4);
      g.fillStyle = night ? (layer ? '#13161f' : '#1b2132') : layer ? ['#8f6252', '#b3a58f', '#8d9297', '#a07a63'][tone] : '#aab6c1';
      g.fillRect(x, y, bw, bh + 50);
      g.fillStyle = night ? '#0d0f15' : layer ? 'rgba(60,50,45,.35)' : 'rgba(120,130,140,.3)'; g.fillRect(x - 2, y - 5, bw + 4, 6);
      for (let i = 10; i < bw - 16; i += 22) for (let j = 12; j < bh - 10; j += 28) {
        const lit = r(), cool = r();
        if (night && lit < 0.6) continue;
        g.fillStyle = night ? (cool < 0.8 ? 'rgba(240,190,120,.85)' : 'rgba(150,190,240,.7)') : layer ? 'rgba(55,68,82,.6)' : 'rgba(120,135,150,.4)';
        g.fillRect(x + i, y + j, 12, 16);
      }
      x += bw + (layer ? 20 + r() * 80 : 0);
    }
  }
  g.filter = 'blur(2px)';
  for (let t = 0; t < 16; t++) {
    const cx = r() * w, cy = h - 60 - r() * 70, s = 30 + r() * 30;
    g.fillStyle = night ? '#0c0e10' : '#5a4a3c'; g.fillRect(cx - 3, cy, 6, 140);
    for (let i = 0; i < 14; i++) {
      const a = r() * 6.28, d = r() * s, rr = 10 + r() * 16, oy = Math.sin(a) * d * 0.7;
      g.fillStyle = night ? '#0b100f' : `hsl(${85 + r() * 25},${22 + r() * 12}%,${30 - (oy / s) * 8}%)`;
      g.beginPath(); g.arc(cx + Math.cos(a) * d, cy + oy, rr, 0, 7); g.fill();
    }
  }
  g.filter = 'none';
  const t = tex(c); t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

export function sunTex() {
  const [c, g] = canvas(128);
  g.filter = 'blur(5px)'; g.fillStyle = '#fff';
  for (const x of [14, 68]) for (const y of [14, 68]) g.fillRect(x, y, 46, 46);
  return tex(c, false);
}
