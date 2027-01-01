import type { Atlas } from '../atlas.ts';
import type { UV } from '../mesher.ts';

type G = CanvasRenderingContext2D;
export type Sheet = Pick<Atlas, 'add'>;

const css = (h: number) => `#${(h & 0xffffff).toString(16).padStart(6, '0')}`;
function dice(seed: number) {
  let s = (seed * 2654435761) >>> 0 || 7;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}
const rect = (g: G, c: string | number, x: number, y: number, w: number, h: number) => { g.fillStyle = typeof c === 'number' ? css(c) : c; g.fillRect(x, y, w, h); };
const line = (g: G, c: string | number, t: number, ...p: number[]) => {
  g.strokeStyle = typeof c === 'number' ? css(c) : c; g.lineWidth = t; g.lineCap = 'round'; g.lineJoin = 'round';
  g.beginPath(); g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.stroke();
};
const ring = (g: G, c: string | number, x: number, y: number, r: number, t = 0) => {
  g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2);
  const k = typeof c === 'number' ? css(c) : c;
  if (t) { g.strokeStyle = k; g.lineWidth = t; g.stroke(); } else { g.fillStyle = k; g.fill(); }
};
const poly = (g: G, c: string | number, ...p: number[]) => {
  g.fillStyle = typeof c === 'number' ? css(c) : c; g.beginPath(); g.moveTo(p[0], p[1]);
  for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.closePath(); g.fill();
};
function say(g: G, text: string, x: number, y: number, most: number, size: number, c: number, font = 'Helvetica, Arial, sans-serif', weight = 700) {
  g.font = `${weight} ${size}px ${font}`;
  const fit = Math.min(size, (size * most) / Math.max(1, g.measureText(text).width));
  g.font = `${weight} ${fit.toFixed(1)}px ${font}`; g.fillStyle = css(c); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, x, y);
}
function speckle(g: G, R: () => number, w: number, h: number, n: number, a = 0.08) {
  for (let i = 0; i < n; i++) rect(g, R() < 0.5 ? `rgba(0,0,0,${a})` : `rgba(255,255,255,${a})`, R() * w, R() * h, 2 + R() * 3, 2 + R() * 3);
}

const PAINT: Record<string, (g: G, R: () => number, v: number) => void> = {
  tools(g, R, v) {
    rect(g, [0xa88c68, 0x8a8478, 0x9a7a58][v % 3], -4, -4, 248, 168);
    for (let x = 6; x < 240; x += 10) for (let y = 6; y < 160; y += 10) rect(g, 'rgba(50,35,20,.45)', x, y, 2.5, 2.5);
    for (let i = 0; i < 7; i++) { const x = 14 + i * 11, l = 34 + i * 5; line(g, 0x5a5e64, 5, x, 16, x, 16 + l); line(g, 0xc8ccd0, 3, x, 16, x, 16 + l); ring(g, 0xc8ccd0, x, 16, 4.5, 2.5); }
    for (let i = 0; i < 2; i++) { const x = 108 + i * 30; line(g, i ? 0x8a3a2a : 0xb08048, 6, x, 22, x, 78); rect(g, 0x3a3e44, x - 13, 14, 26, 10); }
    for (let i = 0; i < 5; i++) { const x = 172 + i * 13; line(g, 0xc0c4c8, 2.5, x, 40, x, 70 + (i % 2) * 8); line(g, [0xb83a2a, 0xd8a820, 0x2f5d9a][(i + v) % 3], 7, x, 16, x, 40); }
    for (let i = 0; i < 3; i++) { const x = 22 + i * 26, c = [0xa83a2a, 0x2f5d9a, 0x3a3a3a][i]; line(g, c, 5, x - 7, 146, x, 118, x + 7, 146); poly(g, 0xb8bcc0, x - 5, 120, x, 98, x + 5, 120); }
    poly(g, 0xc4c8cc, 108, 104, 190, 112, 190, 124, 108, 136); rect(g, 0x8a5a30, 96, 102, 16, 36);
    ring(g, v % 2 ? 0xc86a20 : 0x2a2a2a, 214, 122, 16, 6); ring(g, v % 2 ? 0xc86a20 : 0x2a2a2a, 214, 122, 10, 4);
    speckle(g, R, 240, 160, 60, 0.05);
  },
  fine(g, R, v) {
    rect(g, [0x3e4a44, 0x4a3a34, 0x3a4250][v % 3], -4, -4, 248, 168);
    speckle(g, R, 240, 160, 200, 0.06);
    for (let i = 0; i < 6; i++) { const x = 16 + i * 17, c = [0xa83a30, 0x3a6a8a, 0xc89a40][(i + v) % 3]; line(g, c, 4, x - 5, 70, x, 44, x + 5, 70); poly(g, 0xd0d4d8, x - 4, 46, x, 16, x + 4, 46); }
    for (let i = 0; i < 7; i++) { const x = 124 + i * 10; line(g, 0xc8ccd0, 2.5, x, 16, x, 48); line(g, 0xa86a3a, 6, x, 50, x, 70); }
    for (let i = 0; i < 2; i++) { const x = 204 + i * 22; line(g, 0xa87a48, 5, x, 24, x, 72); rect(g, i ? 0xd8c8a8 : 0xb8bcc0, x - 9, 16, 18, 10); }
    for (let i = 0; i < 5; i++) { const x = 26 + i * 46, c = [0xd8b050, 0xd8dce4, 0xc87848, 0xd8b050, 0xd8dce4][(i + v) % 5]; ring(g, c, x, 118, 17, 3); ring(g, c, x, 118, 12, 2.5); ring(g, c, x, 118, 7.5, 2); }
  },
  sketch(g, R, v) {
    rect(g, 0xefe6d4, -4, -4, 248, 168);
    const gem = [0x2a6a8a, 0x9a2a3a, 0x2a7a5a][v % 3];
    ring(g, 0x6a5a48, 62, 96, 34, 3); ring(g, 0xb89040, 62, 96, 29, 4);
    poly(g, gem, 44, 56, 52, 42, 72, 42, 80, 56, 62, 72); line(g, 0x3a3028, 1.5, 44, 56, 80, 56);
    g.strokeStyle = '#b89040'; g.lineWidth = 3; g.beginPath(); g.arc(168, 30, 52, 0.15, Math.PI - 0.15); g.stroke();
    for (let i = 1; i < 10; i++) { const a = (i / 10) * Math.PI; ring(g, i % 2 ? gem : 0xc8a050, 168 + Math.cos(a) * 52, 30 + Math.sin(a) * 52, 5); }
    poly(g, gem, 168, 84, 180, 104, 168, 128, 156, 104);
    for (let i = 0; i < 3; i++) rect(g, 'rgba(80,70,60,.5)', 20, 140 + i * 6, 60 + R() * 30, 2);
  },
  blueprint(g, R, v) {
    const bg = v % 2 ? 0xe8e6de : 0x2c4c7a, ink = v % 2 ? 'rgba(40,60,90,.85)' : 'rgba(230,240,255,.85)';
    rect(g, bg, -4, -4, 248, 168);
    for (let x = 0; x < 240; x += 20) rect(g, v % 2 ? 'rgba(60,90,140,.12)' : 'rgba(255,255,255,.1)', x, 0, 1, 160);
    for (let y = 0; y < 160; y += 20) rect(g, v % 2 ? 'rgba(60,90,140,.12)' : 'rgba(255,255,255,.1)', 0, y, 240, 1);
    g.strokeStyle = ink; g.lineWidth = 2; g.strokeRect(8, 8, 224, 144); g.strokeRect(150, 124, 82, 28);
    g.strokeRect(24, 30, 100, 60); g.strokeRect(40, 44, 40, 30); ring(g, ink, 102, 60, 12, 2);
    ring(g, ink, 180, 62, 34, 2); ring(g, ink, 180, 62, 16, 2);
    for (let i = 0; i < 6; i++) ring(g, ink, 180 + Math.cos(i * 1.047) * 25, 62 + Math.sin(i * 1.047) * 25, 3.5, 1.5);
    line(g, ink, 1, 24, 104, 124, 104); line(g, ink, 1, 24, 98, 24, 110); line(g, ink, 1, 124, 98, 124, 110);
    for (let i = 0; i < 4; i++) rect(g, ink, 24, 120 + i * 7, 50 + R() * 60, 2);
  },
  photo(g, R, v) {
    rect(g, 0xf0eee8, -4, -4, 248, 168);
    const sky = g.createLinearGradient(0, 10, 0, 150); sky.addColorStop(0, '#c8c8c8'); sky.addColorStop(1, '#5a5a5a');
    g.fillStyle = sky; g.fillRect(10, 10, 220, 140);
    if (v % 3 === 0) { poly(g, 0x6a6a6a, 10, 100, 70, 50, 120, 90, 170, 40, 230, 95, 230, 150, 10, 150); poly(g, 0x2a2a2a, 10, 125, 90, 100, 160, 120, 230, 105, 230, 150, 10, 150); }
    else if (v % 3 === 1) { for (let x = 10; x < 230; x += 28) { const h = 40 + R() * 80; rect(g, R() < 0.5 ? 0x2e2e2e : 0x4a4a4a, x, 150 - h, Math.min(24, 230 - x), h); for (let y = 156 - h; y < 140; y += 12) rect(g, 0xb0b0b0, x + 5, y, 5, 6); } }
    else { rect(g, 0x4a4a4a, 10, 96, 220, 54); ring(g, 0xe0e0e0, 150, 70, 16); for (let i = 0; i < 7; i++) rect(g, 'rgba(220,220,220,.5)', 150 - 30 + i * 3 + R() * 6, 102 + i * 7, 60 - i * 6, 2); poly(g, 0x1e1e1e, 10, 60, 60, 96, 90, 150, 10, 150); }
    speckle(g, R, 240, 160, 80, 0.05);
  },
  safety(g, _R, v) {
    rect(g, 0xf2f0ea, -4, -4, 248, 168);
    rect(g, [0xc8a020, 0x2a5a9a, 0x2e7a4a][v % 3], 0, 0, 240, 44);
    say(g, ['CAUTION', 'NOTICE', 'SAFETY FIRST'][v % 3], 120, 23, 220, 30, v % 3 ? 0xffffff : 0x1a1a1a);
    ring(g, 0x2a5a9a, 52, 102, 36); rect(g, 0xffffff, 28, 94, 20, 14); rect(g, 0xffffff, 56, 94, 20, 14); rect(g, 0xffffff, 46, 98, 12, 4);
    say(g, 'EYE', 164, 78, 120, 24, 0x1a1a1a); say(g, 'PROTECTION', 164, 104, 130, 22, 0x1a1a1a); say(g, 'REQUIRED', 164, 130, 120, 22, 0x1a1a1a);
  },
  orders(g, R) {
    rect(g, 0xa8845a, -4, -4, 248, 168); speckle(g, R, 240, 160, 300, 0.12);
    for (let i = 0; i < 5; i++) for (let j = 0; j < 2; j++) {
      if (R() < 0.15) continue;
      const x = 10 + i * 46 + R() * 6, y = 10 + j * 74 + R() * 8;
      rect(g, [0xf4f2ea, 0xf0e6a0, 0xe8c8c8, 0xc8dce8][Math.floor(R() * 4)], x, y, 36, 58);
      for (let k = 0; k < 6; k++) rect(g, 'rgba(40,40,40,.5)', x + 5, y + 12 + k * 7, 14 + R() * 12, 2);
      ring(g, 0xb82a2a, x + 18, y + 5, 3);
    }
  },
  botany(g, R, v) {
    rect(g, 0xeee6d0, -4, -4, 248, 168);
    say(g, ['FIELD CROPS', 'SOIL & SEED', 'PLANT GROWTH'][v % 3], 120, 16, 200, 16, 0x3a4a2a, 'Georgia, serif');
    for (let i = 0; i < 4; i++) {
      const x = 36 + i * 56, top = 90 - i * 14;
      rect(g, 0x7a5a3a, x - 24, 118, 48, 30);
      line(g, 0x3e6a2e, 3, x, 118, x, top);
      for (let y = 110; y > top; y -= 14) for (const s of [-1, 1]) poly(g, 0x5a8a3a, x, y, x + s * 16, y - 10, x + s * 8, y + 2);
      if (i > 1) ring(g, v % 2 ? 0xc8a030 : 0xb84a3a, x, top, 7);
      for (let k = -1; k <= 1; k++) line(g, 0xd8c8a0, 1.5, x, 118, x + k * 10, 128 + i * 4 + R() * 4);
    }
  },
  glaze(g, R) {
    rect(g, 0x6a5440, -4, -4, 248, 168);
    const C = [0x3a5a7a, 0xb8683e, 0xe8e4dc, 0x5a7a6a, 0x3a3a3e, 0xc8a040, 0x2a7a7a, 0x7a3a2a];
    for (let i = 0; i < 8; i++) for (let j = 0; j < 4; j++) { rect(g, 0xc8b8a0, 8 + i * 29, 8 + j * 38, 22, 30); rect(g, C[Math.floor(R() * 8)], 8 + i * 29, 8 + j * 38, 22, 20 + R() * 6); }
  },
  mat(g) {
    rect(g, 0x3a6a54, -4, -4, 248, 168);
    for (let x = 10; x < 240; x += 15) rect(g, 'rgba(230,240,220,.35)', x, 8, 1, 144);
    for (let y = 8; y < 155; y += 15) rect(g, 'rgba(230,240,220,.35)', 10, y, 220, 1);
    line(g, 'rgba(230,240,220,.35)', 1.5, 10, 143, 145, 8);
  },
  burlap(g, R, v) {
    rect(g, [0xa88a5e, 0xb49a70, 0x9a7c54][v % 3], -4, -4, 248, 168); speckle(g, R, 240, 160, 700, 0.12);
    const ink = [0x7a2a20, 0x2a4a3a, 0x2a3a5a][v % 3];
    rect(g, ink, 0, 30, 240, 8); rect(g, ink, 0, 122, 240, 8);
    say(g, ['SEED', 'GRAIN', 'FEED'][v % 3], 120, 80, 200, 48, ink, 'Georgia, serif');
  },
  beans(g, R, v) {
    rect(g, 0xa88858, -4, -4, 248, 168); speckle(g, R, 240, 160, 700, 0.12);
    const ink = [0x3a2a1a, 0x6a2a1a, 0x24402a][v % 3];
    say(g, 'CAFÉ', 120, 52, 200, 44, ink, 'Georgia, serif'); say(g, ['COLOMBIA', 'ETHIOPIA', 'GUATEMALA'][v % 3], 120, 100, 210, 28, ink); say(g, '60 KG', 120, 132, 200, 20, ink);
  },
  soil(g, R, v) {
    const [a, b, c] = [[0x3e2c20, 0x5a4030, 0x2a1e16], [0xc8a050, 0xe0c070, 0x9a7430], [0x4a2c1a, 0x6a4028, 0x2a180e], [0x8a8478, 0xa8a294, 0x6a645a]][v % 4];
    rect(g, a, -4, -4, 248, 168);
    for (let i = 0; i < 900; i++) ring(g, R() < 0.5 ? b : c, R() * 240, R() * 160, 1 + R() * (v % 4 === 3 ? 6 : 3));
  },
  panel(g, _R, v) {
    rect(g, 0x3a3e44, -4, -4, 248, 168);
    for (let i = 0; i < 3; i++) { const x = 46 + i * 74; ring(g, 0xb8bcc0, x, 52, 28); ring(g, 0xf0eee6, x, 52, 23); const a = 2 + ((i + v) % 4) * 1.1; line(g, 0xb82a2a, 3, x, 52, x + Math.cos(a) * 19, 52 + Math.sin(a) * 19); }
    for (let i = 0; i < 5; i++) { ring(g, [0x3aa050, 0xc83a2a, 0xe0b020, 0x3aa050, 0x2a6ac0][(i + v) % 5], 36 + i * 42, 118, 10); rect(g, 0xc8c8c0, 24 + i * 42, 136, 24, 6); }
  },
  signage(g, _R, v) {
    const [bg, fg, t, s] = ([[0x8a2a24, 0xf4e6c8, 'BAKERY', 'FRESH DAILY'], [0x1e4a6a, 0xffffff, 'OPEN', 'COME ON IN'], [0x2e5a3a, 0xf0d890, 'MARKET', 'EST. 1984'], [0xe0a820, 0x1e1e1e, 'GARAGE', 'AUTO SERVICE']] as const)[v % 4];
    rect(g, bg, -4, -4, 248, 168); g.strokeStyle = css(fg); g.lineWidth = 5; g.strokeRect(10, 10, 220, 140);
    say(g, t, 120, 68, 200, 54, fg, 'Georgia, serif'); say(g, s, 120, 118, 190, 20, fg);
  },
  score(g, R) {
    rect(g, 0xf0e8d4, -4, -4, 248, 168);
    for (let s = 0; s < 4; s++) { const y = 22 + s * 34; for (let k = 0; k < 5; k++) rect(g, 0x5a5048, 14, y + k * 5, 212, 1); for (let x = 26; x < 220; x += 16) { const n = y + Math.floor(R() * 8) * 2.5; ring(g, 0x2a2420, x, n, 3.2); rect(g, 0x2a2420, x + 2, n - 14, 1.5, 14); } }
  },
};

export type Art = 'tools' | 'fine' | 'sketch' | 'blueprint' | 'photo' | 'safety' | 'orders' | 'botany' | 'glaze' | 'mat' | 'burlap' | 'beans' | 'soil' | 'panel' | 'signage' | 'score';

export function art(sheet: Sheet, what: Art, v = 0, scale = 1): UV {
  const k = Math.abs(v) % 4, s = Math.max(0.5, scale);
  return sheet.add(`rw|${what}|${k}|${s}`, Math.round(240 * s), Math.round(160 * s), (g, W, H) => { g.scale(W / 240, H / 160); PAINT[what](g, dice(k * 31 + what.length), k); });
}

export function signArt(sheet: Sheet, text: string, bg: number, fg: number, scale = 1): UV {
  const s = Math.max(0.5, scale);
  return sheet.add(`rw|sign|${text}|${bg}|${fg}|${s}`, Math.round(400 * s), Math.round(80 * s), (g, W, H) => {
    g.scale(W / 400, H / 80);
    rect(g, bg, -4, -4, 408, 88); speckle(g, dice(text.length), 400, 80, 160, 0.06);
    g.strokeStyle = css(fg); g.lineWidth = 2.5; g.strokeRect(7, 7, 386, 66);
    say(g, text, 200, 42, 360, 40, fg, 'Georgia, serif');
  });
}
