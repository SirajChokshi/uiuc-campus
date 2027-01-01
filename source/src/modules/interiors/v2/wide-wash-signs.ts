import type { UV } from '../mesher.ts';

type G = CanvasRenderingContext2D;
export interface Sheet { add(key: string, w: number, h: number, draw: (g: G, w: number, h: number) => void): UV }

const css = (c: number) => `#${c.toString(16).padStart(6, '0')}`;
const fill = (g: G, c: number | string, x: number, y: number, w: number, h: number) => { g.fillStyle = typeof c === 'number' ? css(c) : c; g.fillRect(x, y, w, h); };
function say(g: G, s: string, x: number, y: number, size: number, c: number, most: number, weight = 600, align: CanvasTextAlign = 'center') {
  g.fillStyle = css(c); g.textAlign = align; g.textBaseline = 'middle';
  g.font = `${weight} ${size}px Helvetica, Arial, sans-serif`;
  const w = g.measureText(s).width;
  if (w > most) g.font = `${weight} ${Math.floor((size * most) / w)}px Helvetica, Arial, sans-serif`;
  g.fillText(s, x, y);
}
const disc = (g: G, c: number, x: number, y: number, r: number) => { g.fillStyle = css(c); g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); };

function notice(g: G, w: number, h: number, head: number, title: string, lines: string[]) {
  fill(g, 0xf4f2ec, 0, 0, w, h);
  fill(g, head, 0, 0, w, h * 0.24);
  say(g, title, w / 2, h * 0.125, h * 0.12, 0xffffff, w - 20, 700);
  const step = (h * 0.66) / lines.length;
  lines.forEach((l, i) => say(g, l, w / 2, h * 0.29 + step * (i + 0.5), Math.min(step * 0.62, h * 0.1), 0x2c3034, w - 24, 500));
}

function drop(g: G, c: number, x: number, y: number, r: number) {
  g.fillStyle = css(c); g.beginPath();
  g.moveTo(x, y - r * 1.7); g.quadraticCurveTo(x + r * 1.1, y - r * 0.3, x + r, y + r * 0.2);
  g.arc(x, y + r * 0.2, r, 0, Math.PI); g.quadraticCurveTo(x - r * 1.1, y - r * 0.3, x, y - r * 1.7); g.fill();
}

function handwash(g: G, w: number, h: number) {
  fill(g, 0xeef4f6, 0, 0, w, h);
  fill(g, 0x2f6f8f, 0, 0, w, 54);
  say(g, 'WASH YOUR HANDS', w / 2, 28, 22, 0xffffff, w - 16, 700);
  ['Wet', 'Lather', 'Scrub 20 s', 'Rinse', 'Dry'].forEach((s, i) => {
    const y = 80 + i * 34;
    disc(g, 0x2f6f8f, 28, y, 12); say(g, String(i + 1), 28, y + 1, 14, 0xffffff, 20, 700);
    say(g, s, 50, y + 1, 17, 0x2c3a40, w - 100, 600, 'left');
  });
  drop(g, 0x7fb4cc, w - 34, 120, 16); drop(g, 0xa8cfe0, w - 22, 176, 10);
}

function staff(g: G, w: number, h: number) {
  fill(g, 0xf6f4ee, 0, 0, w, h);
  fill(g, 0xa8322a, 0, 0, w, 40);
  say(g, 'NOTICE', w / 2, 21, 24, 0xffffff, w - 16, 700);
  ['Employees must', 'wash hands before', 'returning to work'].forEach((s, i) => say(g, s, w / 2, 64 + i * 28, 21, 0x222222, w - 20, 600));
}

function baby(g: G, w: number, h: number) {
  fill(g, 0x3d6a8a, 0, 0, w, h);
  disc(g, 0xffffff, 62, 62, 16);
  g.fillStyle = '#fff'; g.beginPath(); g.roundRect(84, 52, 80, 26, 12); g.fill();
  fill(g, 0xffffff, 40, 88, 176, 8);
  say(g, 'BABY CHANGING', w / 2, 128, 24, 0xffffff, w - 20, 700);
}

function chart(g: G, w: number, h: number) {
  fill(g, 0xf2f0e8, 0, 0, w, h);
  say(g, 'RESTROOM SERVICE', w / 2, 20, 15, 0x333333, w - 12, 700);
  for (let i = 0; i < 9; i++) fill(g, 0x9aa0a4, 12, 40 + i * 20, w - 24, 1.5);
  for (const x of [12, 60, 110, w - 12]) fill(g, 0x9aa0a4, x, 40, 1.5, 160);
  for (let i = 0; i < 5; i++) { fill(g, 0x2a4a8a, 18, 48 + i * 20, 30, 3); fill(g, 0x2a4a8a, 70, 48 + i * 20, 22 + (i % 3) * 5, 3); }
}

function vendor(g: G, w: number, h: number) {
  fill(g, 0x2e4e6e, 0, 0, w, h);
  say(g, 'LAUNDRY SUPPLIES', w / 2, 20, 17, 0xffffff, w - 12, 700);
  const cols = [0xe07a28, 0x3a8ac8, 0xe8e4d8, 0x6aa860, 0x8a6ab0, 0xd8b040];
  for (let i = 0; i < 6; i++) {
    const x = 14 + (i % 3) * 60, y = 42 + Math.floor(i / 3) * 78;
    fill(g, 0x1c2c3c, x, y, 52, 68); fill(g, cols[i], x + 8, y + 8, 36, 52); fill(g, 'rgba(255,255,255,.7)', x + 13, y + 24, 26, 12);
  }
}

function board(g: G, w: number, h: number, title: string, papers: [string, number][]) {
  fill(g, 0xb08a5c, 0, 0, w, h);
  for (let i = 0; i < 160; i++) fill(g, i % 2 ? 'rgba(90,60,30,.25)' : 'rgba(230,200,160,.25)', (i * 97) % w, (i * 61) % h, 3, 2);
  fill(g, 0x34506a, 16, 12, w - 32, 34);
  say(g, title, w / 2, 30, 20, 0xffffff, w - 48, 700);
  papers.forEach(([s, c], i) => {
    const x = 18 + i * 98, y = 62 + (i % 2) * 14;
    fill(g, c, x, y, 86, 112);
    say(g, s, x + 43, y + 20, 14, 0x2a2a2a, 78, 700);
    for (let k = 0; k < 6; k++) fill(g, 'rgba(40,40,40,.45)', x + 10, y + 40 + k * 10, 66 - ((k * 13 + i * 7) % 24), 3);
    disc(g, 0xc03028, x + 43, y + 6, 4);
  });
}

function banner(g: G, w: number, h: number, bg: number, fg: number, s: string) {
  fill(g, bg, 0, 0, w, h);
  fill(g, fg, 0, 10, w, 8); fill(g, fg, 0, h - 18, w, 8);
  say(g, s, w / 2, h / 2 + 2, h * 0.5, fg, w - 60, 800);
}

const SIGNS = {
  handwash: [192, 256, handwash],
  staff: [240, 150, staff],
  baby: [256, 160, baby],
  chart: [160, 216, chart],
  vendor: [200, 204, vendor],
  laundry: [240, 300, (g, w, h) => notice(g, w, h, 0x2f5f8a, 'LAUNDRY ROOM', ['Remove clothes promptly', 'Clean the lint screen', 'after every load', 'Report broken machines', 'to the front desk'])],
  coin: [240, 300, (g, w, h) => notice(g, w, h, 0x2f5f8a, 'PRICES', ['Wash  $2.00', 'Large load  $3.50', 'Dry  $1.50 / 40 min', 'Last wash 9:30 PM', 'Open daily 7 AM - 11 PM'])],
  works: [240, 300, (g, w, h) => notice(g, w, h, 0x5a5e62, 'LINEN CARE', ['Sort whites and colors', 'Towels: hot wash', 'Sheets: warm wash', 'Clean lint traps daily'])],
  press: [240, 300, (g, w, h) => notice(g, w, h, 0x6a4a7a, 'PRESSING ROOM', ['Unplug irons after use', 'Let irons cool', 'before putting away', 'Take hangers with you'])],
  laundryBoard: [320, 210, (g, w, h) => board(g, w, h, 'LAUNDRY NOTICES', [['Lost sock?', 0xf4f0e4], ['Machine care', 0xd8e8f0], ['Free hangers', 0xf4e4a8]])],
  locker: [240, 300, (g, w, h) => notice(g, w, h, 0x34506a, 'LOCKER ROOM', ['Lockers are for', 'day use only', 'Bring your own lock', 'Items left overnight', 'are removed'])],
  staffLocker: [320, 210, (g, w, h) => board(g, w, h, 'STAFF NOTICES', [['Shift rota', 0xf4f0e4], ['Safety first', 0xf4e4a8], ['Training', 0xd8e8f0]])],
  crew: [320, 210, (g, w, h) => board(g, w, h, 'DUTY ROSTER', [['A shift', 0xf4f0e4], ['B shift', 0xe8dcd0], ['Briefing', 0xd8e0ec]])],
  team: [512, 128, (g, w, h) => banner(g, w, h, 0x1f3358, 0xe87a30, 'ONE TEAM')],
} satisfies Record<string, [number, number, (g: G, w: number, h: number) => void]>;
export type Sign = keyof typeof SIGNS;
export const signAspect = (s: Sign) => SIGNS[s][0] / SIGNS[s][1];
export const signFace = (sheet: Sheet, s: Sign): UV => { const [w, h, draw] = SIGNS[s] as [number, number, (g: G, w: number, h: number) => void]; return sheet.add(`wash|${s}`, w, h, draw); };
