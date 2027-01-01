import { makeRng } from '../../../core/load.ts';
import { paintMain } from './rule-office-paint.ts';
import { paintNotes } from './swap-paint.ts';
import type { Second, Trade } from './wide-office-trades.ts';

type G = CanvasRenderingContext2D;
export type Face = 'main' | 'notes' | 'second' | 'third';

const SANS = 'Helvetica, Arial, sans-serif', SERIF = 'Georgia, "Times New Roman", serif';

export const thirdOf = (T: Trade): Second => (T.second === 'calendar' ? 'cork' : T.second === 'diplomas' ? 'cork' : 'calendar');

export function kindOf(T: Trade, face: Face): 'board' | 'chart' | Second {
  if (face === 'notes') return 'board';
  if (face === 'main') return T.kit.face === 'board' ? 'board' : T.kit.face === 'pin' ? 'cork' : 'chart';
  return face === 'second' ? T.second : thirdOf(T);
}

export function sizeOf(T: Trade, face: Face): [number, number] {
  const k = kindOf(T, face);
  if (k === 'board') return [600, 300];
  if (k === 'diplomas') return [600, 240];
  if (k === 'safety') return [300, 400];
  return [480, 320];
}

function pen(g: G) {
  g.lineCap = 'round'; g.lineJoin = 'round'; g.textBaseline = 'alphabetic';
  return {
    fill(c: string, x: number, y: number, w: number, h: number) { g.fillStyle = c; g.fillRect(x, y, w, h); },
    say(t: string, x: number, y: number, size: number, c: string, max: number, font = SANS, weight = 'bold', align: CanvasTextAlign = 'center') {
      g.font = `${weight} ${size}px ${font}`;
      const w = g.measureText(t).width;
      if (w > max) g.font = `${weight} ${Math.floor((size * max) / w)}px ${font}`;
      g.fillStyle = c; g.textAlign = align; g.fillText(t, x, y);
    },
    line(c: string, lw: number, ...p: number[]) { g.strokeStyle = c; g.lineWidth = lw; g.beginPath(); g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.stroke(); },
    box(c: string, lw: number, x: number, y: number, w: number, h: number) { g.strokeStyle = c; g.lineWidth = lw; g.strokeRect(x, y, w, h); },
    dot(c: string, x: number, y: number, r: number) { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); },
    poly(c: string, ...p: number[]) { g.fillStyle = c; g.beginPath(); g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.closePath(); g.fill(); },
  };
}
type Pen = ReturnType<typeof pen>;

function diploma(P: Pen, x: number, title: string, tone: string, R: () => number) {
  P.fill('#2e3440', x, 0, 300, 240);
  P.fill('#f7f2e4', x + 26, 24, 248, 192);
  P.box('#b09050', 3, x + 36, 34, 228, 172); P.box('#b09050', 1, x + 42, 40, 216, 160);
  P.say(title, x + 150, 84, 26, tone, 196, SERIF, 'italic bold');
  P.fill('#6a6458', x + 95, 104, 110, 5);
  for (let i = 0; i < 2; i++) P.fill('#b4ac9c', x + 75 + i * 12, 124 + i * 13, 150 - i * 24, 3);
  P.dot('#c09a40', x + 220, 176, 15); P.dot('#d8b860', x + 220, 176, 9);
  const p: number[] = [];
  for (let i = 0; i <= 16; i++) p.push(x + 66 + i * 5, 178 + (R() - 0.5) * 10);
  P.line('#2a3050', 2, ...p);
}

function cork(g: G, P: Pen, T: Trade, words: string[], R: () => number) {
  const w = 480, h = 320, tone = T.kit.tone;
  P.fill('#a8825a', -4, -4, w + 8, h + 8);
  g.globalAlpha = 0.2;
  for (let i = 0; i < 700; i++) P.fill(i % 2 ? '#5a3a20' : '#e0c090', R() * w, R() * h, 3, 2);
  g.globalAlpha = 1;
  P.fill('rgba(0,0,0,0.22)', 34, 18, w - 60, 58); P.fill('#f5f1e6', 30, 14, w - 60, 58);
  P.say(words[0], w / 2, 55, 36, tone, w - 90);
  const paper = ['#f6f3ea', '#f3e7b0', '#d6e6dc', '#e6dcea'];
  words.slice(1, 4).forEach((t, i) => {
    const px = 22 + i * 150, py = 92 + (i % 2) * 14, pw = 136, ph = 150;
    g.save(); g.translate(px + pw / 2, py + ph / 2); g.rotate((R() - 0.5) * 0.06); g.translate(-pw / 2, -ph / 2);
    P.fill('rgba(0,0,0,0.22)', 4, 5, pw, ph); P.fill(paper[(i + Math.floor(R() * 2)) % 4], 0, 0, pw, ph);
    P.fill(tone, 0, 0, pw, 14);
    const parts = t.length > 11 && t.includes(' ') ? [t.slice(0, t.lastIndexOf(' ')), t.slice(t.lastIndexOf(' ') + 1)] : [t];
    parts.forEach((s, j) => P.say(s, pw / 2, 46 + j * 26, 23, '#2a2a2a', pw - 14));
    for (let j = 0; j < 4; j++) P.fill('#a8a498', 16, 92 + j * 12, pw - 32 - R() * 40, 4);
    P.dot('#b03028', pw / 2, 8, 6);
    g.restore();
  });
  ['#f2dc7a', '#f0b8c0', '#b8dcc0', '#f2dc7a'].forEach((c, i) => {
    const x = 40 + i * 108 + R() * 20, y = 268;
    P.fill(c, x, y, 54, 40); P.line('#666', 2, x + 8, y + 14, x + 44, y + 14); P.line('#666', 2, x + 8, y + 26, x + 34, y + 26);
  });
}

function calendar(P: Pen, T: Trade, title: string, R: () => number) {
  const w = 480, h = 320;
  P.fill('#f4f4f0', -4, -4, w + 8, h + 8); P.fill(T.kit.tone, -4, -4, w + 8, 56);
  P.say(title, 22, 38, 32, '#ffffff', w - 44, SANS, 'bold', 'left');
  const cw = (w - 24) / 7, ch = 46;
  ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'].forEach((d, i) => P.say(d, 12 + cw * (i + 0.5), 74, 15, '#444', cw - 6));
  for (let j = 0; j < 5; j++) for (let i = 0; i < 7; i++) {
    const x = 12 + i * cw, y = 82 + j * ch;
    P.box('#a0a4a4', 1.5, x, y, cw, ch);
    P.say(String(((i + j * 7) % 31) + 1), x + 5, y + 15, 12, '#666', 30, SANS, '', 'left');
    if (i > 0 && i < 6 && R() < 0.45) {
      const c = ['#b03a30', '#2a4a8a', '#2a7a4a'][Math.floor(R() * 3)];
      P.line(c, 4, x + 10, y + 26, x + cw - 12 - R() * 14, y + 26);
      if (R() < 0.5) P.line(c, 3, x + 10, y + 36, x + cw - 22, y + 36);
    }
  }
}

function safety(P: Pen, words: string[]) {
  const w = 300, h = 400;
  P.fill('#f6f4ee', -4, -4, w + 8, h + 8); P.fill('#1f6a3a', -4, -4, w + 8, 84);
  P.say(words[0].toUpperCase(), w / 2, 54, 36, '#ffffff', w - 30);
  P.poly('#222', 150, 104, 236, 252, 64, 252); P.poly('#f0c020', 150, 124, 220, 243, 80, 243);
  P.fill('#222', 143, 160, 14, 48); P.dot('#222', 150, 224, 8);
  words.slice(1).forEach((t, i) => P.say(t, w / 2, 304 + i * 44, 28, '#222', w - 30));
}

function keys(P: Pen, T: Trade, title: string, R: () => number) {
  const w = 480, h = 320;
  P.fill('#c8ccd0', -4, -4, w + 8, h + 8); P.fill(T.kit.tone, -4, -4, w + 8, 60);
  P.say(title, w / 2, 42, 34, '#ffffff', w - 40);
  for (let j = 0; j < 3; j++) for (let i = 0; i < 8; i++) {
    const x = 44 + i * 56, y = 84 + j * 78;
    P.dot('#555', x, y, 5);
    if (R() < 0.2) continue;
    P.line('#777', 2, x, y, x, y + 14);
    P.fill(['#f4f0e0', '#f0d060', '#e08060', '#80b0d8'][Math.floor(R() * 4)], x - 14, y + 14, 28, 36);
    P.fill('#555', x - 8, y + 26, 16, 3); P.fill('#555', x - 8, y + 34, 12, 3);
  }
}

function lesser(g: G, P: Pen, T: Trade, k: Second, R: () => number) {
  const own = k === T.second;
  switch (k) {
    case 'diplomas': diploma(P, 0, T.say[0], T.kit.tone, R); diploma(P, 300, T.say[1] ?? 'Certificate', T.kit.tone, R); return;
    case 'cork': cork(g, P, T, own ? T.say : [T.notes.side, ...T.notes.more], R); return;
    case 'calendar': calendar(P, T, own ? T.say[0] : 'Monthly Planner', R); return;
    case 'safety': safety(P, T.say); return;
    case 'keys': keys(P, T, T.say[0], R); return;
    default: { const never: never = k; return never; }
  }
}

export function paintFace(g: G, T: Trade, face: Face) {
  const key = `${T.id}:${face}`, P = pen(g), R = makeRng(11, key);
  if (face === 'notes' || (face === 'main' && T.kit.face === 'board')) {
    const N = face === 'main' || T.kit.face !== 'board' ? T.notes : { head: T.notes.side, lines: T.notes.more, sketch: 'week' as const, side: 'To do', more: ['Return calls', 'Order supplies', 'Next week'] };
    g.scale(1.25, 1.25);
    paintNotes(g, 480, 240, N, false, key);
    return;
  }
  if (face === 'main') { paintMain(g, T.kit, key); return; }
  lesser(g, P, T, face === 'second' ? T.second : thirdOf(T), R);
}
