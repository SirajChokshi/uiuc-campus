import type { Atlas } from '../atlas.ts';
import type { UV } from '../mesher.ts';
import { goodsSheet, type Sheet as Goods } from './swap-goods-art.ts';

export type Sheet = Pick<Atlas, 'add'>;
type G = CanvasRenderingContext2D;
const css = (h: number) => `#${(h & 0xffffff).toString(16).padStart(6, '0')}`;
const dice = (s: number) => () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
const rect = (g: G, c: number | string, x: number, y: number, w: number, h: number) => { g.fillStyle = typeof c === 'number' ? css(c) : c; g.fillRect(x, y, w, h); };
const disc = (g: G, c: number | string, x: number, y: number, r: number) => { g.fillStyle = typeof c === 'number' ? css(c) : c; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
const line = (g: G, c: number | string, w: number, ...p: number[]) => { g.strokeStyle = typeof c === 'number' ? css(c) : c; g.lineWidth = w; g.beginPath(); g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.stroke(); };
function say(g: G, t: string, x: number, y: number, max: number, size: number, c: number) {
  g.font = `700 ${size}px Helvetica, Arial, sans-serif`;
  const w = g.measureText(t).width;
  if (w > max) g.font = `700 ${Math.floor((size * max) / w)}px Helvetica, Arial, sans-serif`;
  g.fillStyle = css(c); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, x, y);
}
const grain = (g: G, R: () => number, w: number, h: number, n = 120) => { for (let i = 0; i < n; i++) rect(g, R() < 0.5 ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.06)', R() * w, R() * h, 2 + R() * 6, 1 + R() * 2); };
const lines = (g: G, R: () => number, x: number, y: number, w: number, n: number, gap = 7) => { for (let i = 0; i < n; i++) rect(g, '#6a6e74', x, y + i * gap, w * (0.5 + R() * 0.5), 2.5); };

type Paint = [number, number, (g: G, R: () => number, v: number) => void];
const PAINT = {
  binders: [256, 128, (g, R, v) => {
    rect(g, 0x2a2a2c, -4, -4, 264, 136);
    const C = [[0x2c4a78, 0x2c4a78, 0x8a2e2a, 0x2e5a44], [0xd8d6cc, 0x2a2c30, 0xd8d6cc, 0x3a5a8a], [0x7a2e2a, 0x7a2e2a, 0x2e4a6a, 0x4a4e54], [0x3e6a5a, 0xc8a040, 0x3a4a6a, 0xd8d6cc]][v % 4];
    for (let i = 0; i < 11; i++) {
      const x = 2 + i * 23, top = 6 + Math.floor(R() * 14), c = C[Math.floor(R() * 4)];
      rect(g, c, x, top, 21, 128 - top); rect(g, 'rgba(0,0,0,0.25)', x + 17, top, 4, 128 - top);
      rect(g, 0xf0eee6, x + 4, top + 12, 13, 50); rect(g, '#555', x + 6, top + 18, 9, 3); rect(g, '#888', x + 6, top + 25, 7, 2);
      disc(g, 0x1a1a1a, x + 10, 104, 4);
    }
  }],
  bins: [192, 128, (g, R, v) => {
    rect(g, 0x26282c, -4, -4, 200, 136);
    const c = [0x2e5a9a, 0xa83a2e, 0xc8a02a, 0x3e6a4a][v % 4];
    for (let i = 0; i < 5; i++) for (let j = 0; j < 3; j++) {
      const x = i * 38 + 2, y = j * 42 + 3;
      rect(g, c, x, y, 35, 38); rect(g, 'rgba(0,0,0,0.55)', x + 3, y + 2, 29, 12);
      for (let k = 0; k < 5; k++) disc(g, R() < 0.7 ? '#b8bcc0' : '#c8a050', x + 7 + R() * 21, y + 9 + R() * 4, 2.5);
      rect(g, 'rgba(255,255,255,0.2)', x, y + 14, 35, 3); rect(g, 0xeeeae0, x + 8, y + 22, 19, 9);
    }
  }],
  deposit: [192, 256, (g, R) => {
    rect(g, 0x4a4c4e, -4, -4, 200, 264);
    let y = 2, n = 100 + Math.floor(R() * 300);
    for (const h of [20, 20, 20, 20, 20, 30, 30, 30, 44]) {
      const cols = h > 40 ? 3 : 6, w = 188 / cols;
      for (let i = 0; i < cols; i++) {
        const x = 2 + i * w;
        rect(g, R() < 0.5 ? 0xa8aaac : 0x9ea0a2, x + 1, y + 1, w - 2, h - 2); rect(g, 'rgba(255,255,255,0.35)', x + 1, y + 1, w - 2, 2);
        say(g, String(n++), x + w / 2, y + 7, w - 6, 8, 0x2a2a2a);
        disc(g, 0xb89a50, x + w / 2 - 5, y + h - 7, 3); disc(g, 0xb89a50, x + w / 2 + 5, y + h - 7, 3);
      }
      y += h + 2;
    }
  }],
  switchgear: [128, 256, (g, R, v) => {
    rect(g, 0x8e9498, -4, -4, 136, 264); grain(g, R, 128, 256);
    rect(g, 0x5a5e62, 0, 0, 128, 3); rect(g, 0x5a5e62, 0, 0, 3, 256);
    const rows = v % 2 ? 4 : 3, h = 240 / rows;
    for (let j = 0; j < rows; j++) {
      const y = 8 + j * h;
      g.strokeStyle = '#4a4e52'; g.lineWidth = 2; g.strokeRect(8, y, 112, h - 6);
      rect(g, 0x1e2024, 18, y + 10, 40, 18); rect(g, 0x6ac890, 22, y + 15, 22, 6);
      disc(g, 0xd83a2a, 76, y + 18, 5); disc(g, 0x3aa85a, 92, y + 18, 5);
      rect(g, 0x2a2c30, 84, y + 30, 14, Math.min(24, h - 42)); rect(g, 0xc8ccd0, 88, y + 32, 6, 10);
      rect(g, 0xf0eee6, 18, y + 34, 40, 10);
      for (let k = 0; k < 3; k++) rect(g, 0x4a4e52, 20, y + h - 22 + k * 4, 50, 2);
    }
  }],
  patch: [128, 384, (g, R, v) => {
    rect(g, 0x141518, -4, -4, 136, 392);
    const C = ['#3a7ad0', '#e0c040', '#d8d8d8', '#4aa860', '#d86a2a'];
    for (let y = 10, i = 0; y < 360; i++) {
      const k = Math.floor(R() * 4);
      if (k < 2) {
        rect(g, 0x34383e, 10, y, 108, 16);
        for (let p = 0; p < 12; p++) rect(g, p % 5 === 0 ? '#e8e8e0' : '#0a0a0a', 14 + p * 8.5, y + 5, 6, 6);
        const c = C[(i + v) % 5];
        for (let p = 0; p < 10; p++) if (R() < 0.8) { const x = 17 + p * 10; line(g, c, 2.5, x, y + 8, x + (x < 64 ? -4 : 4), y + 22, x < 64 ? 8 : 120, y + 26); }
        y += 30;
      } else if (k === 2) {
        rect(g, 0x5a6068, 10, y, 108, 30); for (let p = 0; p < 6; p++) { rect(g, 0x2a2c30, 16 + p * 14, y + 6, 11, 18); disc(g, '#60e080', 21 + p * 14, y + 10, 1.8); }
        y += 34;
      } else y += 18;
    }
    rect(g, 0x3a3e44, 0, 0, 8, 384); rect(g, 0x3a3e44, 120, 0, 8, 384);
    rect(g, C[v % 5], 2, 20, 5, 300); rect(g, C[(v + 1) % 5], 121, 30, 5, 280);
  }],
  notices: [240, 160, (g, R, v) => {
    rect(g, 0xa8825a, -4, -4, 248, 168); grain(g, R, 240, 160, 500);
    const C = [0xf2f0e8, 0xf0e6a0, 0xc8dcec, 0xf0c8c0, 0xf2f0e8, 0xd0e8c8];
    for (let i = 0; i < 5; i++) for (let j = 0; j < 2; j++) {
      if (R() < 0.12) continue;
      const w = 34 + R() * 10, h = 48 + R() * 16, x = 8 + i * 46 + R() * 4, y = 8 + j * 74 + R() * 6;
      g.save(); g.translate(x + w / 2, y + h / 2); g.rotate((R() - 0.5) * 0.12);
      rect(g, 'rgba(0,0,0,0.25)', -w / 2 + 2, -h / 2 + 2, w, h); rect(g, C[Math.floor(R() * C.length)], -w / 2, -h / 2, w, h);
      rect(g, [0x2c4a78, 0xa83a2e, 0x2e5a44][(i + v) % 3], -w / 2 + 4, -h / 2 + 8, w - 8, 6); lines(g, R, -w / 2 + 5, -h / 2 + 20, w - 10, 5, 6);
      disc(g, 0xc82a2a, 0, -h / 2 + 4, 2.5); g.restore();
    }
  }],
  caution: [128, 160, (g, R, v) => {
    rect(g, 0xf4f2ea, -4, -4, 136, 168);
    const [head, bg, fg] = ([['DANGER', 0xb82a22, 0xffffff], ['CAUTION', 0xe8b820, 0x1a1a1a], ['NOTICE', 0x2a5a9a, 0xffffff], ['WARNING', 0xe07a1a, 0x1a1a1a]] as const)[v % 4];
    rect(g, bg, 6, 6, 116, 36); say(g, head, 64, 25, 104, 22, fg);
    say(g, ['HIGH VOLTAGE', 'KEEP CLEAR', 'AUTHORIZED', 'HARD HAT'][v % 4], 64, 66, 108, 18, 0x1a1a1a);
    say(g, ['KEEP OUT', 'DO NOT BLOCK', 'STAFF ONLY', 'AREA'][v % 4], 64, 92, 108, 18, 0x1a1a1a);
    lines(g, R, 20, 116, 88, 4, 8);
  }],
  dial: [64, 64, (g, R) => {
    rect(g, 0x2a2c30, -4, -4, 72, 72); disc(g, 0xf0eee6, 32, 32, 28);
    for (let i = 0; i < 9; i++) { const a = 2.4 + i * 0.58; line(g, '#222', 2, 32 + Math.cos(a) * 20, 32 + Math.sin(a) * 20, 32 + Math.cos(a) * 26, 32 + Math.sin(a) * 26); }
    const a = 3 + R() * 3.5; line(g, '#c02020', 3, 32, 32, 32 + Math.cos(a) * 22, 32 + Math.sin(a) * 22); disc(g, '#222', 32, 32, 4);
  }],
  louvre: [128, 128, (g) => { rect(g, 0x8a9096, -4, -4, 136, 136); for (let y = 8; y < 120; y += 10) { rect(g, 0x2e3236, 8, y, 112, 6); rect(g, 'rgba(255,255,255,0.3)', 8, y + 6, 112, 1.5); } }],
  stripes: [128, 32, (g) => { rect(g, 0xd8a820, -4, -4, 136, 40); for (let x = -32; x < 160; x += 32) line(g, '#1e1e1e', 11, x, 36, x + 36, -4); }],
  flammable: [192, 64, (g) => { rect(g, 0xe0b020, -4, -4, 200, 72); rect(g, 0xb82a22, 4, 4, 184, 36); say(g, 'FLAMMABLE', 96, 23, 170, 26, 0xffffff); say(g, 'KEEP FIRE AWAY', 96, 52, 170, 15, 0xb82a22); }],
  log: [96, 128, (g, R) => { rect(g, 0x8a6440, -4, -4, 104, 136); rect(g, 0xf2f0e8, 8, 14, 80, 106); rect(g, 0xa8acb0, 30, 6, 36, 14); rect(g, 0x2c4a78, 14, 26, 50, 6); for (let i = 0; i < 10; i++) { rect(g, '#9aa0a8', 14, 40 + i * 8, 68, 1.5); rect(g, '#3a4a7a', 16, 35 + i * 8, 20 + R() * 40, 3); } }],
  rollup: [128, 192, (g, R, v) => {
    const c = [0xc8642a, 0x3a5a8a, 0x8a8e92, 0x4a6a54][v % 4];
    rect(g, c, -4, -4, 136, 200);
    for (let y = 0; y < 192; y += 12) { rect(g, 'rgba(0,0,0,0.28)', 0, y, 128, 3); rect(g, 'rgba(255,255,255,0.18)', 0, y + 4, 128, 2); }
    grain(g, R, 128, 192); rect(g, 0x2a2a2a, 0, 184, 128, 8); rect(g, 0xc8ccd0, 100, 110, 14, 8); disc(g, 0xb89a50, 107, 124, 5);
  }],
} satisfies Record<string, Paint>;
export type Face = keyof typeof PAINT;

export function face(sheet: Sheet, what: Face, v = 0, scale = 1): UV {
  const [w, h, draw] = PAINT[what] as Paint, k = Math.abs(v) % 4, s = Math.max(0.5, scale);
  return sheet.add(`ws|${what}|${k}|${s}`, Math.round(w * s), Math.round(h * s), (g, W, H) => { g.scale(W / w, H / h); draw(g, dice(k * 97 + what.length * 13), k); });
}

export function plate(sheet: Sheet, text: string, bg: number, fg: number, scale = 1): UV {
  const s = Math.max(0.5, scale);
  return sheet.add(`ws|sign|${text}|${bg}|${fg}|${s}`, Math.round(400 * s), Math.round(80 * s), (g, W, H) => {
    g.scale(W / 400, H / 80);
    rect(g, bg, -4, -4, 408, 88); grain(g, dice(text.length), 400, 80, 100);
    g.strokeStyle = css(fg); g.globalAlpha = 0.6; g.lineWidth = 2; g.strokeRect(6, 6, 388, 68); g.globalAlpha = 1;
    say(g, text, 200, 42, 360, 42, fg);
  });
}

const wrapped = new WeakMap<Sheet, Goods>();
export function cartons(sheet: Sheet, scale = 1): Goods {
  let got = wrapped.get(sheet);
  if (got) return got;
  let scratch: G | null | undefined;
  got = goodsSheet({
    add(key, w, h, draw) {
      const uv = sheet.add(key, w, h, draw);
      if (scratch === undefined) scratch = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
      if (scratch) { scratch.save(); draw(scratch, w, h); scratch.restore(); }
      return uv;
    },
  }, scale);
  wrapped.set(sheet, got);
  return got;
}
