import type { Atlas } from '../atlas.ts';
import type { UV } from '../mesher.ts';

type G = CanvasRenderingContext2D;
export type Sheet = Pick<Atlas, 'add'>;

const css = (h: number) => `#${(h & 0xffffff).toString(16).padStart(6, '0')}`;
function dice(seed: number) {
  let s = Math.imul(seed + 3, 2654435761) >>> 0 || 7;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}
const rect = (g: G, c: string, x: number, y: number, w: number, h: number) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
function say(g: G, text: string, x: number, y: number, most: number, size: number, c: string, font = 'Helvetica, Arial, sans-serif', weight = 700) {
  g.font = `${weight} ${size}px ${font}`;
  const fit = Math.min(size, (size * most) / Math.max(1, g.measureText(text).width));
  g.font = `${weight} ${fit.toFixed(1)}px ${font}`; g.fillStyle = c; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, x, y);
}
function grain(g: G, R: () => number, w: number, h: number, n: number, a = 0.08) {
  for (let i = 0; i < n; i++) rect(g, R() < 0.5 ? `rgba(40,25,10,${a})` : `rgba(255,245,225,${a})`, R() * w, R() * h, 2 + R() * 10, 1 + R() * 2);
}
function edge(g: G, w: number, h: number, a = 0.25) {
  const v = g.createLinearGradient(0, 0, 0, h);
  v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(0.7, 'rgba(0,0,0,0)'); v.addColorStop(1, `rgba(0,0,0,${a})`);
  g.fillStyle = v; g.fillRect(0, 0, w, h);
  g.strokeStyle = `rgba(30,20,10,${a})`; g.lineWidth = 3; g.strokeRect(1, 1, w - 2, h - 2);
}

const KRAFT = ['#b48e62', '#a8845a', '#bc986c', '#ae8a60'];
const WORDS = ['Books', 'Kitchen', 'Winter', '', 'Holiday', 'Misc.', '', 'Camping'];

type Paint = [number, number, number, (g: G, R: () => number, k: number, w: number, h: number) => void];
const PAINT = {
  box: [128, 96, 8, (g, R, k, w, h) => {
    rect(g, KRAFT[k % 4], -2, -2, w + 4, h + 4); grain(g, R, w, h, 160, 0.1);
    for (let x = 0; x < w; x += 4) rect(g, 'rgba(80,50,20,.04)', x, 0, 2, h);
    rect(g, 'rgba(215,190,145,.5)', w / 2 - 8, 0, 16, 16 + R() * 12);
    if (WORDS[k]) {
      g.save(); g.translate(w * (0.4 + R() * 0.2), h * 0.55); g.rotate((R() - 0.5) * 0.14);
      say(g, WORDS[k], 0, 0, 62, 15, 'rgba(40,32,28,.8)', '"Comic Sans MS", "Segoe Print", cursive', 600);
      g.restore();
    }
    if (k % 3 === 0) { rect(g, '#e4ded0', 12, h - 28, 30, 16); rect(g, '#7a746a', 16, h - 23, 20, 2); rect(g, '#7a746a', 16, h - 18, 13, 2); }
    if (k % 3 === 1 || !WORDS[k]) for (const x of [w - 28, w - 17]) { rect(g, 'rgba(60,40,25,.7)', x, h - 28, 3, 14); rect(g, 'rgba(60,40,25,.7)', x - 3, h - 28, 9, 3); }
    if (k === 3) { rect(g, 'rgba(140,70,55,.6)', 40, 44, 48, 12); say(g, 'FRAGILE', 64, 51, 42, 8, '#e0d0b8'); }
    if (k === 6) { g.strokeStyle = 'rgba(60,40,25,.55)'; g.lineWidth = 2; g.strokeRect(14, 30, 50, 40); for (let i = 0; i < 4; i++) rect(g, 'rgba(60,40,25,.5)', 20, 38 + i * 8, 30, 2); }
    edge(g, w, h, 0.3);
  }],
  side: [96, 96, 4, (g, R, k, w, h) => {
    rect(g, KRAFT[k], -2, -2, w + 4, h + 4); grain(g, R, w, h, 120, 0.1);
    rect(g, '#4a3826', w / 2 - 12, 22, 24, 7); edge(g, w, h, 0.3);
  }],
  lid: [96, 96, 4, (g, R, k, w, h) => {
    rect(g, KRAFT[k], -2, -2, w + 4, h + 4); grain(g, R, w, h, 50);
    rect(g, 'rgba(60,40,20,.5)', 0, h / 2 - 1, w, 2); rect(g, 'rgba(225,200,150,.6)', 0, h / 2 - 8, w, 16); edge(g, w, h, 0.15);
  }],
  tote: [128, 80, 3, (g, _R, k, w, h) => {
    rect(g, '#e4e4e4', -2, -2, w + 4, h + 4);
    for (let x = 12; x < w - 8; x += 26) { rect(g, 'rgba(0,0,0,.13)', x, 8, 5, h - 14); rect(g, 'rgba(255,255,255,.35)', x + 5, 8, 3, h - 14); }
    rect(g, 'rgba(0,0,0,.3)', w / 2 - 16, 8, 32, 6);
    if (k === 1) { rect(g, '#ffffff', w / 2 - 18, 32, 36, 16); rect(g, '#666', w / 2 - 12, 37, 22, 2); rect(g, '#666', w / 2 - 12, 42, 15, 2); }
    edge(g, w, h, 0.3);
  }],
  notice: [240, 160, 2, (g, R, k, w, h) => {
    rect(g, '#a88258', -2, -2, w + 4, h + 4); grain(g, R, w, h, 400, 0.18);
    const heads = k ? ['WORK ORDERS', 'SUPPLIES', 'SCHEDULE'] : ['STORAGE RULES', 'MOVE-OUT', 'LOST & FOUND'];
    const cols = ['#f2eee4', '#f0dc90', '#cfe0ec', '#f0c8b8', '#f2eee4'];
    for (let i = 0; i < 5; i++) {
      const big = i < 3, x = big ? 12 + i * 76 : 40 + (i - 3) * 100, y = big ? 12 + R() * 8 : 108, pw = big ? 64 : 60, ph = big ? 84 : 40;
      rect(g, 'rgba(0,0,0,.2)', x + 2, y + 2, pw, ph); rect(g, cols[(i + k) % 5], x, y, pw, ph);
      if (big) { rect(g, ['#2c4460', '#8a3a2a', '#3e6a4a'][i], x, y, pw, 16); say(g, heads[i], x + pw / 2, y + 9, pw - 6, 9, '#fff'); }
      for (let l = y + (big ? 24 : 10); l < y + ph - 6; l += 8) rect(g, '#6a6a6a', x + 7, l, (pw - 14) * (0.5 + R() * 0.5), 2.5);
      rect(g, '#c03028', x + pw / 2 - 2, y + 2, 4, 4);
    }
  }],
} satisfies Record<string, Paint>;
export type Art = keyof typeof PAINT;

export function art(sheet: Sheet, what: Art, v = 0, scale = 1): UV {
  const [w, h, n, paint] = PAINT[what] as Paint, k = Math.abs(v) % n, s = Math.max(0.5, scale);
  return sheet.add(`hs|${what}|${k}|${s}`, Math.round(w * s), Math.round(h * s), (g, W, H) => { g.scale(W / w, H / h); paint(g, dice(k * 31 + what.length), k, w, h); });
}

export function plate(sheet: Sheet, text: string, bg: number, fg: number, aspect = 4, scale = 1): UV {
  const s = Math.max(0.5, scale), h = aspect > 3 ? 72 : 48, w = Math.round(h * aspect);
  return sheet.add(`hs|plate|${text}|${bg}|${fg}|${w}|${s}`, Math.round(w * s), Math.round(h * s), (g, W, H) => {
    g.scale(W / w, H / h);
    rect(g, css(bg), -2, -2, w + 4, h + 4);
    g.strokeStyle = css(fg); g.globalAlpha = 0.6; g.lineWidth = 2; g.strokeRect(5, 5, w - 10, h - 10); g.globalAlpha = 1;
    say(g, text, w / 2, h / 2 + 2, w - 24, h * 0.55, css(fg));
  });
}
