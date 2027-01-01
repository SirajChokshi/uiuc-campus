import * as THREE from 'three/webgpu';
import { makeRng } from '../../core/load.ts';
import { drawLong } from './fix/doorsigns-fit.ts';
import type { UV } from './mesher.ts';
import { SignFit } from './blur/texelfit-signs.ts';

type G = CanvasRenderingContext2D;
const widths = new Map<string, number>();
const css = (h: number) => `#${h.toString(16).padStart(6, '0')}`;

export class Atlas {
  canvas = document.createElement('canvas');
  tex: THREE.CanvasTexture;
  private fitted: SignFit;

  constructor(size = 2048, sliced = false) {
    this.canvas.width = this.canvas.height = size;
    const g = (sliced ? this.canvas.getContext('2d', { willReadFrequently: true }) : this.canvas.getContext('2d'))!;
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 4;
    this.fitted = new SignFit(this.canvas, g, this.tex, size);
  }

  dispose() { this.fitted.dispose(); this.tex.dispose(); this.canvas.width = this.canvas.height = 1; }

  add(key: string, w: number, h: number, draw: (g: G, w: number, h: number) => void): UV { return this.fitted.add(key, w, h, draw); }

  label(text: string, bg: number, fg: number, aspect = 4, sub?: string): UV {
    const h = aspect > 3 ? 64 : 80, w = Math.min(900, Math.round(h * aspect));
    return this.add(`L|${text}|${sub}|${bg}|${fg}|${w}`, w, h, (g) => {
      g.fillStyle = css(bg); g.fillRect(-2, -2, w + 4, h + 4);
      g.fillStyle = css(fg); g.textAlign = 'center'; g.textBaseline = 'middle';
      const fit = (s: string, size: number, y: number, weight = 600) => {
        const key = `${weight}|${s}`;
        let em = widths.get(key);
        if (em === undefined) { g.font = `${weight} 100px Helvetica, Arial, sans-serif`; widths.set(key, (em = g.measureText(s).width / 100)); }
        g.font = `${weight} ${Math.floor(Math.min(size, (w - 14) / (em || 1)))}px Helvetica, Arial, sans-serif`;
        g.fillText(s, w / 2, y);
      };
      if (drawLong(g, w, h, text, sub, (s, weight) => { const key = `${weight}|${s}`; let em = widths.get(key); if (em === undefined) { g.font = `${weight} 100px Helvetica, Arial, sans-serif`; widths.set(key, (em = g.measureText(s).width / 100)); } return em; })) return;
      if (sub) { fit(text, h * 0.42, h * 0.36, 700); fit(sub, h * 0.24, h * 0.76, 500); } else fit(text, h * 0.56, h * 0.53);
    });
  }

  decal = (name: string): UV => {
    const wide: Record<string, number> = { whiteboard: 2.6, chalk: 2.8, menu: 3, slide: 1.5, screen0: 1.7, screen1: 1.7, tv: 1.7, board: 1.5, vending: 0.65 };
    const art = name.startsWith('art');
    const h = name === 'clock' ? 64 : name === 'banner' ? 192 : 112, w = Math.round(h * (wide[name] ?? (art ? 1.3 : name.startsWith('photo') || name === 'banner' ? 0.6 : name.startsWith('poster') ? 0.72 : 1)));
    return this.add(`D|${name}`, w, h, (g) => draw(g, name, w, h));
  };
}

function draw(g: G, name: string, w: number, h: number) {
  const R = makeRng(1, name), fill = (c: string, x = -2, y = -2, a = w + 4, b = h + 4) => { g.fillStyle = c; g.fillRect(x, y, a, b); };
  const hue = (s = 60, l = 50) => `hsl(${Math.floor(R() * 360)},${s}%,${l}%)`;
  const text = (s: string, x: number, y: number, size: number, c: string, font = 'sans-serif') => { g.fillStyle = c; g.font = `${size}px ${font}`; g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.fillText(s, x, y); };
  const lines = (c: string, x: number, y: number, n: number, lw: number) => { for (let i = 0; i < n; i++) fill(c, x, y + i * 9, lw * (0.5 + R() * 0.5), 3); };
  const n = Number(name.slice(-1)) || 0;
  if (name.startsWith('art')) {
    const grad = g.createLinearGradient(0, 0, 0, h); grad.addColorStop(0, ['#e8b070', '#a8c4dc', '#2a3050', '#d8d0c0', '#c8d8c0', '#e8d8c8'][n]); grad.addColorStop(1, ['#b05a40', '#e8e0c8', '#8a5a70', '#a89880', '#e8d8a0', '#c8b8a0'][n]);
    g.fillStyle = grad; g.fillRect(-2, -2, w + 4, h + 4);
    if (n < 3 || n === 4) {
      g.fillStyle = n === 2 ? '#f0e0b0' : '#fff4d8'; g.beginPath(); g.arc(w * (0.3 + R() * 0.4), h * 0.35, 11, 0, 7); g.fill();
      for (let k = 0; k < 3; k++) { g.fillStyle = `hsl(${[20, 100, 230, 0, 90][n]},30%,${38 - k * 10}%)`; g.beginPath(); g.moveTo(-2, h + 2); for (let x = -2; x <= w + 20; x += 18) g.lineTo(x, h * (0.55 + k * 0.13) + Math.sin(x * 0.05 + k * 2 + n) * 8); g.lineTo(w + 2, h + 2); g.fill(); }
    } else for (let k = 0; k < 9; k++) { g.globalAlpha = 0.75; g.fillStyle = ['#b5442e', '#2c4a7a', '#d9a23a', '#2a2a2a', '#5a8a7a'][k % 5]; if (k % 3) g.fillRect(R() * w * 0.8, R() * h * 0.7, 15 + R() * 50, 10 + R() * 40); else { g.beginPath(); g.arc(R() * w, R() * h, 8 + R() * 20, 0, 7); g.fill(); } }
    g.globalAlpha = 1;
    return;
  }
  if (name.startsWith('poster')) {
    fill(['#13294b', '#e84a27', '#202024', '#e8c860'][n]); fill('rgba(255,255,255,.15)', 0, h * 0.55, w, h);
    g.fillStyle = ['#e84a27', '#13294b', '#e0d0a0', '#a03020'][n]; g.beginPath(); g.arc(w / 2, h * 0.42, 22, 0, 7); g.fill();
    g.font = 'bold 15px sans-serif'; g.textAlign = 'center'; g.fillStyle = n === 3 ? '#222' : '#fff'; g.fillText(['ILLINI', 'GAME DAY', 'LIVE MUSIC', 'CAMPUS'][n], w / 2, h * 0.82);
    g.font = '9px sans-serif'; g.fillText(['I-L-L', 'SATURDAY', 'FRIDAY 9PM', 'QUAD DAYS'][n], w / 2, h * 0.94);
    return;
  }
  if (name.startsWith('photo')) {
    const grey = (v: number) => `rgb(${v},${Math.round(v * 0.97)},${Math.round(v * 0.92)})`;
    const b0 = [120, 70, 150, 100, 60, 130][n], skin = [150, 135, 110, 160, 150, 125][n], x = w / 2 + [-3, 4, -2, 3, 0, -4][n], y = h * 0.4, hair = [45, 35, 150, 90, 40, 120][n];
    const glow = (a: number, b: number, c0: number, c1: number, rx: number, ry: number) => {
      const q = g.createRadialGradient(a - rx * 0.4, b - ry * 0.3, 1, a, b, Math.max(rx, ry) * 1.1); q.addColorStop(0, grey(c0)); q.addColorStop(1, grey(c1));
      g.fillStyle = q; g.beginPath(); g.ellipse(a, b, rx, ry, 0, 0, 7); g.fill();
    };
    const bg = g.createRadialGradient(w * 0.35, h * 0.3, 4, w / 2, h / 2, h * 0.75);
    bg.addColorStop(0, grey(b0)); bg.addColorStop(1, grey(b0 * 0.45)); g.fillStyle = bg; g.fillRect(-2, -2, w + 4, h + 4);
    g.filter = 'blur(1.2px)';
    if (n % 3 === 1) glow(x, y + 8, hair + 30, hair - 15, 17, 25);
    const suit = [50, 85, 55, 40, 95, 60][n];
    glow(x, h + 8, suit + 35, suit - 20, 40, 40);
    glow(x, y + 20, skin - 50, skin - 80, 6, 12);
    if (n % 3 !== 1) { g.fillStyle = grey(200); g.beginPath(); g.moveTo(x - 8, y + 30); g.lineTo(x + 8, y + 30); g.lineTo(x + 1, h); g.fill(); fill(grey(75), x - 1.5, y + 34, 4, 40); }
    glow(x, y + 1, skin + 35, skin - 75, 12.5, 16.5);
    g.save(); g.beginPath(); g.rect(0, 0, w, y - (n === 5 ? 12 : 7)); g.clip(); glow(x - 1, y - 2, hair + 40, hair - 15, 14, 18); g.restore();
    g.filter = 'blur(1.6px)';
    g.fillStyle = 'rgba(30,25,20,.45)'; g.fillRect(x - 8, y - 2, 5, 2.5); g.fillRect(x + 3, y - 2, 5, 2.5); g.fillRect(x - 4, y + 10, 8, 2); g.fillRect(x + 1, y + 1, 2.5, 7);
    g.filter = 'none';
    return;
  }
  switch (name) {
    case 'banner':
      fill('#13294b'); fill('#e84a27', 0, h * 0.08, w, 8); fill('#e84a27', 0, h * 0.88, w, 8);
      g.fillStyle = '#fff'; g.fillRect(w / 2 - 26, h * 0.24 - 5, 52, 26); g.fillRect(w / 2 - 13, h * 0.24, 26, 80); g.fillRect(w / 2 - 26, h * 0.24 + 59, 52, 26);
      g.fillStyle = '#e84a27'; g.fillRect(w / 2 - 21, h * 0.24, 42, 16); g.fillRect(w / 2 - 8, h * 0.24, 16, 80); g.fillRect(w / 2 - 21, h * 0.24 + 64, 42, 16);
      g.fillStyle = '#fff'; g.font = 'bold 22px sans-serif'; g.textAlign = 'center'; g.fillText('ILLINI', w / 2, h * 0.82);
      break;
    case 'whiteboard': case 'chalk': {
      const ch = name === 'chalk'; fill(ch ? '#2c3a32' : '#f2f3f0');
      const c = ch ? '#d8dcd4' : '#28408a';
      [['∫ f(x) dx', 20, 30], ['Exam 2 — Friday', 140, 30], ['x² + 3x = 10', 140, 62], ['PV = nRT', 150, 94]].forEach(([s, x, y], i) => text(s as string, x as number, y as number, 16, !ch && i === 1 ? '#a02a2a' : c, 'cursive'));
      g.strokeStyle = ch ? c : '#b03030'; g.lineWidth = 2; g.beginPath(); g.moveTo(20, 100); g.lineTo(20, 55); g.moveTo(20, 100); g.lineTo(110, 100); g.moveTo(22, 96); g.quadraticCurveTo(80, 95, 100, 60); g.stroke();
      break;
    }
    case 'slide': fill('#eef2f8'); fill('#13294b', 0, 0, w, 24); text('Lecture 14', 10, 17, 14, '#fff'); lines('#50607a', 14, 38, 7, 70); for (let i = 0; i < 4; i++) fill('#e84a27', 100 + i * 14, 90 - i * 12, 10, 10 + i * 12); break;
    case 'screen0': fill('#dfe6ee'); fill('#3a4a60', 0, 0, w, 12); fill('#b8c4d4', 0, 12, 36, h); lines('#70809a', 46, 24, 8, 120); break;
    case 'screen1': fill('#1c2030'); for (let i = 0; i < 10; i++) fill(['#e07a50', '#70b0e0', '#90c070'][i % 3], 10 + (i % 3) * 12, 10 + i * 10, 40 + R() * 90, 4); break;
    case 'tv': fill('#3a7a40'); fill('#2a2a40', 0, 0, w, 28); for (let i = 0; i < 8; i++) fill('#d8e8d8', 10 + i * 24, 30, 2, h); fill('#13294b', 0, h - 18, 90, 14); text('ILL 21  17', 6, h - 7, 11, '#fff'); break;
    case 'board': fill('#b08a60'); for (let i = 0; i < 11; i++) { const x = R() * (w - 30), y = R() * (h - 36); fill(i % 2 ? '#f4f2ea' : hue(70, 80), x, y, 26, 32); lines('#888', x + 4, y + 6, 3, 18); } break;
    case 'menu': fill('#1c1a18'); for (let c = 0; c < 3; c++) { text(['SPECIALS', 'MAINS', 'DRINKS'][c], 12 + c * 110, 20, 13, '#e8b860'); for (let i = 0; i < 7; i++) { fill('#d8d0c0', 12 + c * 110, 32 + i * 11, 40 + R() * 25, 3); fill('#d8d0c0', 90 + c * 110, 32 + i * 11, 12, 3); } } break;
    case 'clock': fill('#f4f4f0'); for (let i = 0; i < 12; i++) fill('#222', w / 2 + Math.cos(i / 1.91) * 26 - 2, h / 2 + Math.sin(i / 1.91) * 26 - 2, 4, 4); fill('#222', w / 2 - 2, h / 2 - 20, 4, 22); fill('#222', w / 2, h / 2 - 2, 15, 4); break;
    case 'vending': fill('#d0d8e0'); for (let j = 0; j < 5; j++) for (let i = 0; i < 5; i++) fill(hue(70, 50), 4 + i * 14, 6 + j * 21, 10, 15); break;
    default: fill('#888');
  }
}
