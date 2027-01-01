import { drawSign, SIGN_COLORS, SIGN_NAMES, type Sign } from './nhome/signs.ts';

const FIRST = ['intro', 'delivery', 'street_race', 'bike_race', 'tour', 'collectibles', 'taxi', 'dash', 'photo', 'food', 'coffee', 'bag', 'cross', 'book', 'bolt', 'check'] as const;
export const ICONS = [...FIRST, ...SIGN_NAMES];
export type Icon = (typeof ICONS)[number];
export const ICON_COLORS: Record<string, string> = { ...SIGN_COLORS, food: '#f08a3c', coffee: '#c98a5a', bag: '#5fb3e6', cross: '#ef5b6b', book: '#8f8cf0', bolt: '#4cc98a', check: '#8a94a3' };

type G = CanvasRenderingContext2D;
const line = (g: G, ...p: number[]) => { g.beginPath(); g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.stroke(); };
const ring = (g: G, x: number, y: number, r: number) => { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.stroke(); };
const dot = (g: G, x: number, y: number, r: number) => { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); };
const box = (g: G, x: number, y: number, w: number, h: number, r = 3) => { g.beginPath(); g.roundRect(x, y, w, h, r); g.stroke(); };
const star = (g: G, r0: number, r1: number, n: number) => {
  g.beginPath();
  for (let i = 0; i < n * 2; i++) { const a = (i / (n * 2)) * Math.PI * 2 - Math.PI / 2, r = i % 2 ? r1 : r0; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
  g.closePath(); g.fill();
};

const GLYPHS: Record<(typeof FIRST)[number], (g: G) => void> = {
  intro: (g) => star(g, 26, 11, 5),
  check: (g) => line(g, -18, 2, -6, 14, 18, -12),
  delivery: (g) => { box(g, -16, -8, 32, 28, 4); g.beginPath(); g.arc(0, -8, 9, Math.PI, 0); g.stroke(); line(g, -7, 6, 7, 6); },
  street_race: (g) => { line(g, -16, 24, -16, -22); for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) if ((i + j) % 2 === 0) g.fillRect(-14 + i * 9, -22 + j * 9, 9, 9); },
  bike_race: (g) => { ring(g, -15, 9, 10); ring(g, 15, 9, 10); line(g, -15, 9, -5, -8, 10, -8, 15, 9); line(g, -5, -8, 1, 9, 10, -8); line(g, 10, -8, 8, -16, 14, -16); },
  tour: (g) => { line(g, -22, -8, 0, -22, 22, -8, -22, -8); for (const x of [-13, 0, 13]) line(g, x, -2, x, 13); line(g, -22, 19, 22, 19); },
  collectibles: (g) => { g.fillRect(-15, -22, 30, 9); g.fillRect(-7, -14, 14, 28); g.fillRect(-15, 13, 30, 9); },
  taxi: (g) => { line(g, -16, -3, -11, -17, 11, -17, 16, -3); box(g, -21, -3, 42, 16, 5); g.fillRect(-18, 13, 9, 7); g.fillRect(9, 13, 9, 7); dot(g, -12, 5, 3); dot(g, 12, 5, 3); line(g, -4, 6, 4, 6); },
  dash: (g) => { ring(g, 0, 3, 19); line(g, 0, -8, 0, 3, 9, 8); line(g, -6, -24, 6, -24); },
  photo: (g) => { box(g, -22, -11, 44, 29, 5); ring(g, 0, 3, 8); g.fillRect(-8, -19, 16, 7); },
  food: (g) => { line(g, -10, -20, -10, 20); line(g, -18, -20, -18, -6, -2, -6, -2, -20); g.beginPath(); g.moveTo(10, -22); g.quadraticCurveTo(24, -10, 14, 4); g.lineTo(10, 4); g.fill(); line(g, 12, 0, 12, 20); },
  coffee: (g) => { box(g, -16, -6, 26, 24, 6); g.beginPath(); g.arc(12, 5, 7, -1.5, 1.5); g.stroke(); line(g, -8, -20, -8, -13); line(g, 2, -20, 2, -13); },
  bag: (g) => { line(g, -18, -8, 18, -8, 15, 20, -15, 20, -18, -8); g.beginPath(); g.arc(0, -8, 9, Math.PI, 0); g.stroke(); },
  cross: (g) => { g.fillRect(-7, -20, 14, 40); g.fillRect(-20, -7, 40, 14); },
  book: (g) => { line(g, 0, -12, -20, -17, -20, 14, 0, 19, 20, 14, 20, -17, 0, -12, 0, 19); },
  bolt: (g) => { g.beginPath(); g.moveTo(6, -24); g.lineTo(-15, 4); g.lineTo(-1, 4); g.lineTo(-6, 24); g.lineTo(15, -5); g.lineTo(1, -5); g.closePath(); g.fill(); },
};

export function drawAtlas(colors: Record<string, string>) {
  const c = document.createElement('canvas'), S = 128;
  c.width = c.height = S * 8;
  const g = c.getContext('2d')!;
  ICONS.forEach((name, i) => {
    g.save();
    g.translate((i % 8) * S + S / 2, Math.floor(i / 8) * S + S / 2);
    g.fillStyle = 'rgba(12,16,26,0.92)'; dot(g, 0, 0, 58);
    g.strokeStyle = colors[name] ?? ICON_COLORS[name] ?? '#fff'; g.lineWidth = 8; ring(g, 0, 0, 54);
    g.scale(1.35, 1.35);
    g.fillStyle = g.strokeStyle = '#fff'; g.lineWidth = 4.5; g.lineCap = g.lineJoin = 'round';
    if (Object.hasOwn(GLYPHS, name)) GLYPHS[name as keyof typeof GLYPHS](g); else drawSign(g, name as Sign);
    g.restore();
  });
  return c;
}
