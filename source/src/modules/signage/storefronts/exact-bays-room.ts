
import type { P3 } from '../mesh.ts';
import { font } from '../paint.ts';
import { shade } from '../util.ts';
import type { C2 } from './art.ts';
import { kftSeal, kftWordmark } from './art-kung-fu-tea.ts';
import { kftCloud, kftCup, kftDragon, kftLogo } from './art-kung-fu-tea-window.ts';

const SWATCH = {
  black: '#1f1f22', white: '#f4f1ea', red: '#d81e36', oak: '#d6b98c', oakDark: '#b89a70', grey: '#a39d95', table: '#9c8a78',
  steel: '#9a9da0', light: '#fffbe8', blue: '#8ec6e6', green: '#8fb04a', maroon: '#b3203f', glow: '#ffd9a0', navy: '#2f3e57',
  pink: '#e8457a', mat: '#2c2b2c', dark: '#3a3a3e', dome: '#9c1c28', glass: '#b9c8cc', gold: '#d8a840', brown: '#8a5a3a', bright: '#ee2a35',
  orange: '#e8832a', crimson: '#d8303c',
};
type Swatch = keyof typeof SWATCH;
const SWATCHES = Object.keys(SWATCH) as Swatch[];
const SHADES = [1, 0.86, 0.72];

const PANELS = {
  floor: [0, 0.1, 0.2, 0.3], ceiling: [0.2, 0.1, 0.4, 0.3], brick: [0.4, 0.1, 0.6, 0.3], tile: [0.6, 0.1, 0.8, 0.3], wainscot: [0.8, 0.1, 1, 0.3],
  slats: [0, 0.3, 0.6, 0.42], lettering: [0.6, 0.3, 1, 0.45],
  poke: [0, 0.42, 0.25, 0.56], drinks: [0.25, 0.42, 0.5, 0.56], leaf: [0.5, 0.42, 0.6, 0.56],
  menus: [0.6, 0.45, 0.8, 0.56], menus2: [0.8, 0.45, 1, 0.56],
  tv: [0, 0.56, 0.25, 0.7], dragon: [0.25, 0.56, 0.5, 0.85], curtain: [0.5, 0.56, 0.6, 0.8], mural: [0.6, 0.56, 0.7, 0.75],
  fridge: [0.7, 0.56, 0.8, 0.75], posters: [0.8, 0.56, 1, 0.68],
  quarry: [0, 0.7, 0.25, 0.85], base: [0.8, 0.68, 1, 0.78],
  orange: [0.6, 0.75, 0.7, 0.85], clock: [0.7, 0.75, 0.8, 0.85], notices: [0.8, 0.78, 0.9, 0.9], kiosk: [0.9, 0.78, 1, 0.9],
  chair: [0.5, 0.8, 0.6, 0.9],
  service: [0, 0.85, 0.25, 1], snacks: [0.25, 0.85, 0.5, 0.95],
  exit: [0.25, 0.95, 0.35, 1], order: [0.35, 0.95, 0.42, 1], pickup: [0.42, 0.95, 0.5, 1],
  water: [0.5, 0.9, 0.58, 1], urnGreen: [0.58, 0.9, 0.66, 1], urnRed: [0.66, 0.9, 0.74, 1], urnCrimson: [0.74, 0.9, 0.82, 1],
  napkins: [0.82, 0.9, 0.9, 1], unit: [0.9, 0.9, 1, 1],
} satisfies Record<string, number[]>;
type Panel = keyof typeof PANELS;
const LIT = new Set<Panel>(['poke', 'drinks', 'tv', 'dragon', 'fridge', 'exit', 'kiosk']);
type Rect = [number, number, number, number];

export const rectOf = (k: Swatch, s: number): Rect => {
  const i = SWATCHES.indexOf(k) * 3 + s, n = SWATCHES.length * 3;
  return [(i + 0.3) / n, 0.02, (i + 0.7) / n, 0.07];
};
export const panelOf = (k: Panel): Rect => {
  const [a, b, c, d] = PANELS[k];
  return [a + 0.003, b + 0.003, c - 0.003, d - 0.003];
};

function say(c: C2, t: string, x: number, y: number, w: number, s: number, col: string) {
  c.font = font('cond', s); c.fillStyle = col; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillText(t, x, y, w);
}

export function paintRoom(c: C2, W: number, H: number) {
  c.fillStyle = SWATCH.white; c.fillRect(0, 0, W, H);
  SWATCHES.forEach((k, i) => SHADES.forEach((s, j) => {
    const n = SWATCHES.length * 3;
    c.fillStyle = shade(SWATCH[k], s - 1); c.fillRect(((i * 3 + j) / n) * W, 0, W / n + 1, H * 0.09);
  }));
  const on = (k: Panel, fn: (w: number, h: number) => void) => {
    const [a, b, d, e] = PANELS[k], w = (d - a) * W, h = (e - b) * H;
    c.save(); c.translate(a * W, b * H); c.beginPath(); c.rect(0, 0, w, h); c.clip(); fn(w, h); c.restore();
  };
  const fill = (col: string, x: number, y: number, w: number, h: number) => { c.fillStyle = col; c.fillRect(x, y, w, h); };
  const disc = (col: string, x: number, y: number, r: number, k = 1) => { c.beginPath(); c.ellipse(x, y, r, r * k, 0, 0, Math.PI * 2); c.fillStyle = col; c.fill(); };
  const brick = (w: number, h: number, n: number) => {
    fill('#e8e2d8', 0, 0, w, h);
    for (let j = 0; j < 24; j++) {
      fill('#d8d0c4', 0, (j * h) / 24, w, 1);
      for (let i = 0; i < n; i++) fill('#d8d0c4', ((i + (j % 2) * 0.5) * w) / n, (j * h) / 24, 1, h / 24);
    }
  };
  const tile = (w: number, h: number, n: number, m: number) => {
    fill('#f3f1ec', 0, 0, w, h);
    for (let j = 0; j < m; j++) {
      fill('#dcd9d2', 0, (j * h) / m, w, 1);
      for (let i = 0; i < n; i++) fill('#dcd9d2', ((i + (j % 2) * 0.5) * w) / n, (j * h) / m, 1, h / m);
    }
  };
  const slats = (w: number, h: number, n: number) => {
    fill(SWATCH.oak, 0, 0, w, h);
    for (let i = 0; i < n; i++) fill(SWATCH.oakDark, (i * w) / n, 0, 1, h);
  };
  on('floor', (w, h) => {
    fill('#8f8982', 0, 0, w, h);
    for (let i = 0; i < 16; i++) for (let j = 0; j < 4; j++) fill(shade('#8f8982', (((i * 7 + j * 3) % 5) - 2) * 0.05), (i * w) / 16, ((j + (i % 2) * 0.4) * h) / 3.5 - h * 0.1, w / 16 - 1, h / 3.5 - 1);
  });
  on('ceiling', (w, h) => {
    fill('#26262a', 0, 0, w, h);
    for (let i = 0; i < 8; i++) { fill('#3a3a40', (i * w) / 8, 0, 1.5, h); fill('#3a3a40', 0, (i * h) / 8, w, 1.5); }
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) disc(SWATCH.light, w * (0.2 + i * 0.3), h * (0.2 + j * 0.3), w * 0.025);
  });
  on('brick', (w, h) => brick(w, h, 12));
  on('tile', (w, h) => tile(w, h, 30, 12));
  on('wainscot', (w, h) => { slats(w, h, 60); fill(SWATCH.black, 0, h * 0.9, w, h * 0.1); });
  on('slats', (w, h) => {
    slats(w, h, 140);
    kftWordmark(c, w * 0.226, h * 0.25, w * 0.426);
    fill(SWATCH.black, 0, h * 0.9, w, h * 0.1);
  });
  on('lettering', (w, h) => {
    fill(SWATCH.white, 0, 0, w, h);
    say(c, "AMERICA'S", w / 2, h * 0.26, w * 0.95, h * 0.48, '#e02a30'); say(c, 'BUBBLE TEA', w / 2, h * 0.74, w * 0.98, h * 0.48, '#e02a30');
  });
  on('leaf', (w, h) => {
    fill(SWATCH.white, 0, 0, w, h);
    c.lineCap = 'round';
    for (const [x, y, r, col] of [[0.35, 0.25, -0.6, '#8cc04a'], [0.65, 0.45, 0.5, '#6aa83a'], [0.35, 0.65, -0.5, '#a8d04a'], [0.6, 0.8, 0.4, '#8cc04a']] as const) {
      c.save(); c.translate(w * x, h * y); c.rotate(r);
      disc('#3a5a2a', 0, 0, w * 0.3, 0.6); disc(col, 0, 0, w * 0.27, 0.55);
      c.restore();
    }
    for (let i = 0; i < 8; i++) disc('#f0c8a0', w * (0.3 + (i % 4) * 0.12), h * (0.45 + (i >> 2) * 0.08), w * 0.06);
    c.beginPath(); c.moveTo(w * 0.2, h * 0.95); c.quadraticCurveTo(w * 0.6, h * 0.5, w * 0.5, h * 0.05); c.strokeStyle = '#3a5a2a'; c.lineWidth = w * 0.04; c.stroke();
  });
  on('poke', (w, h) => {
    fill('#ffffff', 0, 0, w, h);
    say(c, 'POKE BOWL MENU', w * 0.42, h * 0.12, w * 0.7, h * 0.15, '#2f2a35');
    fill(SWATCH.pink, w * 0.82, h * 0.03, w * 0.15, h * 0.2);
    for (const [x, y, col] of [[0.13, 0.4, '#f07a4a'], [0.13, 0.78, '#c8323c'], [0.45, 0.4, '#f0a030']] as const) {
      disc('#d4d2d6', w * x, h * y, h * 0.15); disc(col, w * x, h * y, h * 0.12); disc('#8cc04a', w * x + h * 0.05, h * y, h * 0.06);
    }
    for (let i = 0; i < 8; i++) fill('#a9a7ad', w * 0.25, h * (0.3 + i * 0.08), w * 0.12, h * 0.03);
    for (let i = 0; i < 3; i++) kftCup(c, w * (0.62 + i * 0.13), h * 0.9, h * 0.5, ['#c9a27a', '#6b4a3c', '#d99a45'][i]);
  });
  on('drinks', (w, h) => {
    fill('#ffffff', 0, 0, w, h);
    fill(SWATCH.red, 0, 0, w, h * 0.12); fill('#2f2a35', 0, h * 0.12, w, h * 0.15);
    ['1', '2', '3'].forEach((t, i) => {
      const x = w * (0.03 + i * 0.33);
      disc(SWATCH.red, x + w * 0.04, h * 0.2, h * 0.06); say(c, t, x + w * 0.04, h * 0.2, w * 0.05, h * 0.1, '#ffffff');
      fill('#a9a7ad', x + w * 0.09, h * 0.18, w * 0.15, h * 0.04);
      fill(SWATCH.pink, x, h * 0.33, w * 0.2, h * 0.04);
      for (let k = 0; k < 7; k++) fill('#a9a7ad', x, h * (0.43 + k * 0.07), w * 0.15, h * 0.03);
      kftCup(c, x + w * 0.23, h * 0.9, h * 0.4, ['#c9a27a', '#f0b03a', '#d99a45'][i]);
    });
  });
  const menu = (w: number, h: number, cols: string[]) => {
    fill(SWATCH.black, 0, 0, w, h);
    cols.forEach((col, i) => {
      const x = (i % 2) * w * 0.5, y = Math.floor(i / 2) * h * 0.5;
      fill(col, x + 1, y + h * 0.15, w * 0.5 - 2, h * 0.35 - 1);
      for (let k = 0; k < 4; k++) disc(['#e8a040', '#c84a5a', '#8a5a40', '#e8d0a0'][k], x + w * (0.08 + k * 0.11), y + h * 0.08, h * 0.045);
      fill('#c89a60', x + w * 0.04, y + h * 0.2, w * 0.08, h * 0.25);
      for (let k = 0; k < 5; k++) fill(col === '#2f3e57' ? '#a9b4c4' : '#8a857c', x + w * 0.16, y + h * (0.2 + k * 0.05), w * 0.28, h * 0.02);
    });
  };
  on('menus', (w, h) => menu(w, h, ['#2f3e57', '#e9e4d8', '#e9e4d8', '#e8d0d0']));
  on('menus2', (w, h) => menu(w, h, ['#d8e4c8', '#f0e4c0', '#d8e0e8', '#e8d0d8']));
  on('tv', (w, h) => {
    fill('#1f8fe5', 0, 0, w, h);
    fill('#ffd21f', w * 0.62, h * 0.1, w * 0.32, h * 0.15); fill('#e8323c', w * 0.62, h * 0.3, w * 0.28, h * 0.15);
    kftCup(c, w * 0.15, h * 0.9, h * 0.7, '#f0b03a'); kftCup(c, w * 0.32, h * 0.92, h * 0.6, '#e8a040'); kftCup(c, w * 0.48, h * 0.9, h * 0.7, '#e8404a');
    for (let i = 0; i < 4; i++) disc(['#8cd63c', '#e8509a', '#ffd21f', '#f08a30'][i], w * (0.65 + i * 0.09), h * 0.75, h * 0.08);
  });
  on('dragon', (w, h) => {
    brick(w, h, 6);
    kftDragon(c, w * 0.05, h * 0.02, w * 0.85, '#f4f4f0');
    kftLogo(c, w * 0.3, h * 0.82, w * 0.2);
  });
  on('curtain', (w, h) => {
    fill(SWATCH.navy, 0, 0, w, h);
    for (let i = 0; i < 8; i += 2) fill('#27354b', (i * w) / 8, 0, w / 8, h);
    say(c, 'KUNG', w * 0.4, h * 0.35, w * 0.7, w * 0.3, SWATCH.red); say(c, 'FU', w * 0.3, h * 0.44, w * 0.4, w * 0.3, SWATCH.red);
    say(c, 'TEA', w * 0.4, h * 0.53, w * 0.6, w * 0.3, '#ffffff');
    kftSeal(c, w * 0.75, h * 0.6, w * 0.35);
  });
  on('mural', (w, h) => {
    tile(w, h, 8, 6);
    for (const [x, y] of [[0.3, 0.2], [0.6, 0.45], [0.35, 0.7], [0.65, 0.88]]) {
      disc(SWATCH.red, w * x, h * y, w * 0.3, 0.6); disc(SWATCH.red, w * (x + 0.15), h * (y - 0.06), w * 0.2, 0.6);
      disc(SWATCH.white, w * x, h * y, w * 0.12, 0.6);
      for (let i = 0; i < 6; i++) disc(SWATCH.black, w * (x - 0.2 + i * 0.08), h * (y + 0.08), w * 0.02);
    }
  });
  on('orange', (w, h) => { tile(w, h, 6, 3); kftCloud(c, w * 0.45, h * 0.5, w * 0.5, SWATCH.orange, '#f3f1ec'); });
  on('fridge', (w, h) => {
    fill(SWATCH.black, 0, 0, w, h); fill('#9fb4c0', w * 0.12, h * 0.08, w * 0.76, h * 0.8);
    for (let j = 0; j < 3; j++) for (let i = 0; i < 4; i++) fill(['#d8d0c0', '#e8b030', '#8a5a4a', '#f0f0e8'][(i + j) % 4], w * (0.17 + i * 0.17), h * (0.14 + j * 0.25), w * 0.11, h * 0.16);
  });
  on('posters', (w, h) => {
    brick(w, h, 5);
    fill('#e8dc9a', w * 0.05, h * 0.05, w * 0.4, h * 0.9); fill('#e6dcc0', w * 0.55, h * 0.05, w * 0.4, h * 0.9);
    fill(SWATCH.red, w * 0.55, h * 0.05, w * 0.4, h * 0.1);
    for (let i = 0; i < 3; i++) kftCup(c, w * (0.14 + i * 0.11), h * 0.8, h * 0.5, ['#8cc04a', '#e8457a', '#f0b03a'][i], false);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) disc(['#d8453a', '#c9a45a', '#8aa84a'][(i + j) % 3], w * (0.63 + i * 0.12), h * (0.3 + j * 0.2), w * 0.04);
  });
  on('quarry', (w, h) => {
    fill('#8a4a3a', 0, 0, w, h);
    for (let i = 0; i < 10; i++) fill('#6e3a2e', (i * w) / 10, 0, 1.5, h);
    for (let j = 0; j < 6; j++) fill('#6e3a2e', 0, (j * h) / 6, w, 1.5);
  });
  on('base', (w, h) => slats(w, h, 30));
  on('clock', (w, h) => {
    fill(SWATCH.white, 0, 0, w, h); disc(SWATCH.black, w / 2, h / 2, h * 0.45); disc('#f4f2ee', w / 2, h / 2, h * 0.38);
    fill(SWATCH.black, w / 2 - 1, h * 0.25, 2, h * 0.27); fill(SWATCH.black, w / 2, h / 2 - 1, h * 0.2, 2);
  });
  on('notices', (w, h) => {
    tile(w, h, 6, 4);
    for (let i = 0; i < 3; i++) { fill(SWATCH.white, w * 0.45, h * (0.05 + i * 0.32), w * 0.45, h * 0.27); fill('#3a3a3e', w * 0.5, h * (0.1 + i * 0.32), w * 0.3, h * 0.04); }
    for (let i = 0; i < 6; i++) disc('#3a8ad8', w * (0.15 + (i % 2) * 0.12), h * (0.1 + i * 0.15), w * 0.08);
  });
  on('kiosk', (w, h) => {
    fill(SWATCH.black, 0, 0, w, h); fill('#f4f4ec', w * 0.1, h * 0.08, w * 0.8, h * 0.84);
    say(c, 'ORDER', w / 2, h * 0.22, w * 0.7, h * 0.15, SWATCH.black);
    for (let i = 0; i < 3; i++) kftCup(c, w * (0.25 + i * 0.25), h * 0.75, h * 0.35, ['#e8404a', '#f0b03a', '#8cc04a'][i], false);
  });
  on('chair', (w, h) => {
    fill(SWATCH.black, 0, 0, w, h);
    fill('#55555a', w * 0.15, h * 0.15, w * 0.7, h * 0.75);
    c.strokeStyle = SWATCH.black; c.lineWidth = w * 0.12; c.beginPath(); c.moveTo(w * 0.15, h * 0.15); c.lineTo(w * 0.85, h * 0.9); c.moveTo(w * 0.85, h * 0.15); c.lineTo(w * 0.15, h * 0.9); c.stroke();
  });
  on('service', (w, h) => {
    fill('#e8e6e0', 0, 0, w, h);
    for (let i = 1; i < 8; i++) fill('#d0cdc6', (i * w) / 8, 0, 1.5, h);
    for (let i = 0; i < 5; i++) for (let j = 0; j < 2; j++) disc('#ffffff', w * (0.1 + i * 0.2), h * (0.35 + j * 0.3), h * 0.09);
  });
  on('snacks', (w, h) => {
    fill(SWATCH.white, 0, 0, w, h);
    for (let i = 0; i < 8; i++) for (let j = 0; j < 2; j++) {
      const x = w * (i / 8), y = h * (j * 0.5 + (j ? 0 : (i % 3) * 0.08));
      fill(['#e8452a', '#8cc04a', '#e8a030', '#d8303c'][(i + j) % 4], x + 1, y, w / 8 - 2, h * 0.5);
      disc('#f4e8a0', x + w / 16, y + h * 0.22, w * 0.03);
    }
  });
  on('exit', (w, h) => { fill('#f2ece6', 0, 0, w, h); say(c, 'EXIT', w / 2, h / 2, w * 0.8, h * 0.85, '#e8202a'); });
  on('order', (w, h) => { fill('#f8f6f0', 0, 0, w, h); say(c, 'ORDER', w / 2, h * 0.3, w * 0.85, h * 0.4, SWATCH.black); say(c, 'HERE', w / 2, h * 0.7, w * 0.8, h * 0.4, SWATCH.black); });
  on('pickup', (w, h) => { fill(SWATCH.red, 0, 0, w, h); say(c, 'PICK UP', w / 2, h * 0.3, w * 0.85, h * 0.4, '#ffffff'); say(c, 'HERE', w / 2, h * 0.7, w * 0.8, h * 0.4, '#ffffff'); });
  const urn = (k: Panel, col: string, text: string[]) => on(k, (w, h) => {
    fill(col, 0, 0, w, h);
    text.forEach((t, i) => say(c, t, w / 2, h * (0.3 + i * 0.2), w * 0.8, h * 0.18, '#ffffff'));
  });
  urn('water', SWATCH.blue, ['WATER']);
  urn('urnGreen', SWATCH.green, ['TEA']);
  urn('urnRed', SWATCH.crimson, ['KUNG', 'TEA']);
  urn('urnCrimson', SWATCH.maroon, ['KUNG', 'TEA']);
  on('napkins', (w, h) => { fill(SWATCH.black, 0, 0, w, h); say(c, 'NAPKINS', w / 2, h * 0.6, w * 0.8, h * 0.2, '#ffffff'); });
  on('unit', (w, h) => {
    fill('#3a3434', 0, 0, w, h);
    for (let j = 0; j < 4; j++) fill('#8f9aa0', w * 0.1, h * (0.06 + j * 0.23), w * 0.8, h * 0.18);
  });
}

export type RoomFace = (a: P3, b: P3, c: P3, d: P3, uv: [number, number][]) => void;

export const URBANA = {
  high: 2.95, north: 0.1, south: 6.85, east: 10.85, step: 10.65, front: 0.15, brickTo: 5.4, wainscot: 1.1,
  eye: [-4.78, 1.42, -0.87] as P3,
  doorEye: [4.8, 1.42],
  counter: { x: 5.4, z: 3.35, length: 4.3, depth: 0.7, height: 1.05, low: 0.92, order: [1.2, 2.43], guard: [0.05, 0.5], kiosk: 0.85, fridge: [2.49, 2.92], straws: [3, 3.6], cups: [3.6, 4.2], bin: [3.47, 0.25], mat: [1.05, 2.6, 0.65] },
  backBar: 0.7, urns: [1.5, 1.83, 3.33, 4.15], screens: [[0.87, 1.27], [2.14, 1.27]], cooler: [2.2, 3], piers: [0.02, 1.03, 0.15], towels: [4.93, 5.3],
  orderSign: [0.4, 2.6], pickupSign: [4.05, 0.6],
  beam: { x0: 5.6, x1: 10.65, width: 0.3, low: 2.67 },
  curtain: [0.85, 1.85], column: { x: 5.9, z: 6.75, width: 0.95, depth: 0.2 },
  posters: [0.7, 1.35, 1.15, 0.65], dragon: [2.65, 1.05, 1.35, 1.55], tv: [4.1, 2.04, 1.28, 0.72],
  exit: [0.9, 2.55, 0.4, 0.25], notices: [1.93, 1.38, 0.55, 0.73], mural: [3.36, 1.1, 0.65, 1.05], orange: [3.36, 2.3, 0.5, 0.5], clock: [3.4, 2.03, 0.28, 0.28], napkins: [3.82, 1.41, 0.4, 0.52],
  blackRect: [3.82, 2.5, 0.78, 0.45],
  columnMenus: [6.3, 1, 0.8, 0.95], shelf: [5.4, 1.2, 1.15, 0.85], lettering: [4, 1.62, 1.45, 0.65], leaf: [2.4, 1.5, 0.6, 0.9], muralSouth: [10.5, 1.1, 0.7, 1.05],
  pendants: [1.2, 2, 2.8, 3.65, 4.45], pendantX: 0.5, pendantY: 1.95,
  tracks: [[0.6, 0.5, 5.4], [5.7, 3.8, 10.4], [1.5, 6.35, 5.4]], vent: [3.55, 2.77],
  cabinet: [0.45, 4.45, 0.9, 0.5, 1.1], table: [3.2, 0.6, 0.55],
  rows: [[1.6, 1.6], [1.8, 3.5]], rowStep: 0.65, rowChair: 0.52, doorMat: [0.2, 5.15, 1.2, 6.4],
};

type V = [number, number, number, number, number];

function clip(poly: V[], side: (v: V) => number): V[] {
  const out: V[] = [];
  poly.forEach((a, i) => {
    const b = poly[(i + 1) % poly.length], p = side(a), q = side(b);
    if (p >= 0) out.push(a);
    if ((p > 0 && q < 0) || (p < 0 && q > 0)) out.push(a.map((v, k) => v + ((b[k] - v) * p) / (p - q)) as V);
  });
  return out;
}

export function squeezeOf(top: number, front: number, back: number, [ex, ey, ez]: P3 = URBANA.eye) {
  const E = -ex, far = E / (E + URBANA.east);
  return (x: number, y: number, z: number): P3 => {
    const k = E / (E + x);
    return [ez + (z - ez) * k, ey + ((y * top) / URBANA.high - ey) * k, front - ((front - back) * (1 - k)) / (1 - far)];
  };
}

export function urbanaRoom(put: RoomFace, lit: RoomFace, u0: number, u1: number, top: number, front: number, back: number, near: boolean, eye: P3 = URBANA.eye) {
  const [ex, ey, ez] = eye, E = -ex, squeeze = squeezeOf(top, front, back, eye), map = ([x, y, z]: V) => squeeze(x, y, z);
  const sides = [
    (v: V) => (ez - u0) * (v[0] - ex) + (v[2] - ez) * E,
    (v: V) => (u1 - ez) * (v[0] - ex) - (v[2] - ez) * E,
    (v: V) => ey * (v[0] - ex) + ((v[1] * top) / URBANA.high - ey) * E,
    (v: V) => (top - ey) * (v[0] - ex) - ((v[1] * top) / URBANA.high - ey) * E,
  ];
  let to = put;
  const area = (a: P3, b: P3, c: P3) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const piece = (r: Rect, q: V[]) => {
    let poly = q;
    for (const side of sides) {
      poly = clip(poly, side);
      if (poly.length < 3) return;
    }
    const pts = poly.map(map), uvs = poly.map((v): [number, number] => [r[0] + (r[2] - r[0]) * v[3], r[1] + (r[3] - r[1]) * v[4]]);
    for (let i = 1; i < pts.length - 1; i += 2) {
      const k = [0, i, i + 1, Math.min(i + 2, pts.length - 1)];
      if (area(pts[k[0]], pts[k[1]], pts[k[2]]) < 1e-7) {
        if (area(pts[k[0]], pts[k[2]], pts[k[3]]) < 1e-7) continue;
        k.splice(0, 4, k[2], k[3], k[0], k[0]);
      }
      to(pts[k[0]], pts[k[1]], pts[k[2]], pts[k[3]], k.map((j) => uvs[j]));
    }
  };
  const mix = (a: P3, b: P3, t: number, u: number, v: number): V => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, u, v];
  const face = (r: Rect, a: P3, b: P3, c: P3, d: P3, textured = false) => {
    const step = near ? 0.7 : 1.4, n = textured ? Math.max(1, Math.ceil(Math.abs(b[0] - a[0]) / step)) : 1, m = textured ? Math.max(1, Math.ceil(Math.abs(d[0] - a[0]) / step)) : 1;
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
      const at = (s: number, t: number) => {
        const p = mix(a, b, s, 0, 0), q = mix(d, c, s, 0, 0);
        return mix([p[0], p[1], p[2]], [q[0], q[1], q[2]], t, s, 1 - t);
      };
      piece(r, [at(i / n, j / m), at((i + 1) / n, j / m), at((i + 1) / n, (j + 1) / m), at(i / n, (j + 1) / m)]);
    }
  };
  const sw = (k: Swatch, s = 0) => rectOf(k, s);
  const glow = (fn: () => void) => { to = lit; fn(); to = put; };
  const lit1 = (k: Panel, fn: (r: Rect) => void) => (LIT.has(k) ? glow(() => fn(panelOf(k))) : fn(panelOf(k)));
  const west = (r: Rect, x: number, z0: number, z1: number, y0: number, y1: number) => face(r, [x, y0, z0], [x, y0, z1], [x, y1, z1], [x, y1, z0]);
  const south = (r: Rect, z: number, x0: number, x1: number, y0: number, y1: number, t = false) => face(r, [x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], t);
  const north = (r: Rect, z: number, x0: number, x1: number, y0: number, y1: number, t = false) => face(r, [x1, y0, z], [x0, y0, z], [x0, y1, z], [x1, y1, z], t);
  const up = (r: Rect, y: number, x0: number, x1: number, z0: number, z1: number, t = false) => face(r, [x0, y, z0], [x0, y, z1], [x1, y, z1], [x1, y, z0], t);
  const down = (r: Rect, y: number, x0: number, x1: number, z0: number, z1: number, t = false) => face(r, [x1, y, z0], [x1, y, z1], [x0, y, z1], [x0, y, z0], t);
  const box = (k: Swatch, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, f?: Panel, side: 'w' | 's' | 'n' = 'w', t?: Swatch) => {
    const on = (s: 'w' | 's' | 'n', plain: Rect, fn: (r: Rect, t: boolean) => void) => (f && s === side ? lit1(f, (r) => fn(r, true)) : fn(plain, false));
    on('w', sw(k), (r) => west(r, x0, z0, z1, y0, y1));
    if (ez > z1) on('s', sw(k, 1), (r, q) => south(r, z1, x0, x1, y0, y1, q));
    if (ez < z0) on('n', sw(k, 1), (r, q) => north(r, z0, x0, x1, y0, y1, q));
    if (ey > y1) up(sw(t ?? k, t ? 0 : 1), y1, x0, x1, z0, z1);
    if (ey < y0) down(sw(k, 2), y0, x0, x1, z0, z1);
  };
  const northArt = (k: Panel, [x, y, w, h]: number[], z = URBANA.north + 0.05) => lit1(k, (r) => south(r, z, x, x + w, y, y + h, true));
  const eastArt = (k: Panel, [z, y, w, h]: number[], x: number) => lit1(k, (r) => west(r, x, z, z + w, y, y + h));
  const southArt = (k: Panel, [x, y, w, h]: number[], z = URBANA.south - 0.05) => lit1(k, (r) => north(r, z, x - w, x, y, y + h, true));
  const U = URBANA, C = U.counter, H = U.high, N = U.north, S = U.south, B = U.beam, K = U.column;

  up(panelOf('floor'), 0, 0, C.x, N, C.z, true);
  up(panelOf('floor'), 0, 0, U.step, C.z, S, true);
  up(panelOf('quarry'), 0, C.x, U.east, N, C.z, true);
  up(sw('mat'), 0.03, U.doorMat[0], U.doorMat[2], U.doorMat[1], U.doorMat[3]);
  up(sw('mat'), 0.03, C.x + C.mat[0], C.x + C.mat[1], C.z, C.z + C.mat[2]);
  down(panelOf('ceiling'), H, 0, B.x0, N, C.z, true);
  down(panelOf('ceiling'), H, 0, U.step, C.z, S, true);
  down(panelOf('service'), H, B.x0, U.east, N, C.z, true);
  down(sw('grey'), H - 0.03, U.vent[0] - 0.3, U.vent[0] + 0.3, U.vent[1] - 0.3, U.vent[1] + 0.3);
  south(panelOf('brick'), N, 0, U.brickTo, 0, H, true);
  south(panelOf('tile'), N, U.brickTo, U.east, 0, H, true);
  west(panelOf('tile'), U.east, N, C.z, 0, H);
  south(panelOf('tile'), C.z, U.step, U.east, 0, H);
  west(panelOf('tile'), U.step, C.z, S, 0, H);
  west(panelOf('wainscot'), U.step - 0.04, C.z, S, 0, U.wainscot);
  north(sw('white'), S, 0, U.step, 0, H);
  for (let x = 0; x < U.step; x += 2.5) north(panelOf('wainscot'), S - 0.04, x, Math.min(x + 2.5, U.step), 0, U.wainscot, true);

  box('bright', B.x0, B.low, C.z - B.width, B.x1, H, C.z);
  box('bright', B.x0, B.low, N, B.x0 + B.width, H, C.z - B.width);
  for (const [x0, z, x1] of U.tracks) {
    box('black', x0, H - 0.12, z - 0.03, x1, H - 0.08, z + 0.03);
    if (near) for (let x = x0 + 0.3; x < x1; x += 0.7) box('black', x, H - 0.22, z - 0.04, x + 0.08, H - 0.12, z + 0.04);
  }

  northArt('posters', U.posters);
  northArt('dragon', U.dragon);
  northArt('tv', U.tv, N + 0.08);

  west(sw('black'), U.east - 0.04, U.curtain[0] - 0.05, U.curtain[1] + 0.05, 0, 2.2);
  west(panelOf('curtain'), U.east - 0.08, U.curtain[0], U.curtain[1], 0.15, 2.12);
  eastArt('exit', U.exit, U.east - 0.06);
  eastArt('notices', U.notices, U.east - 0.06);
  eastArt('mural', U.mural, U.step - 0.06);
  eastArt('orange', U.orange, U.step - 0.06);
  eastArt('clock', U.clock, U.step - 0.1);
  eastArt('napkins', U.napkins, U.step - 0.1);
  west(sw('black'), U.step - 0.08, U.blackRect[0], U.blackRect[0] + U.blackRect[2], U.blackRect[1], H);

  const k0 = K.x - K.width / 2, k1 = K.x + K.width / 2, kz = K.z - K.depth / 2;
  box('bright', k0, 0.5, kz, k1, H, S);
  box('oak', k0 - 0.03, 0, kz - 0.03, k1 + 0.03, 0.5, S, 'base', 'n');
  const [mx, my, mw, mh] = U.columnMenus;
  southArt('menus', [mx, my + mh / 2 + 0.01, mw, mh / 2 - 0.01], kz - 0.04);
  southArt('menus2', [mx, my, mw, mh / 2 - 0.01], kz - 0.04);
  const [sx, sy, swd, sh] = U.shelf;
  for (const x of [sx - swd, sx - swd / 2, sx - 0.03]) box('black', x, sy, S - 0.25, x + 0.03, sy + sh, S - 0.04);
  for (let i = 0; i < 3; i++) box('black', sx - swd, sy + i * 0.4, S - 0.25, sx, sy + i * 0.4 + 0.03, S - 0.04);
  for (let i = 0; i < 4; i++) box(i % 2 ? 'glass' : 'gold', sx - swd + 0.1 + i * 0.27, sy + 0.03, S - 0.2, sx - swd + 0.25 + i * 0.27, sy + 0.3, S - 0.08);
  for (let i = 0; i < 3; i++) box(i % 2 ? 'white' : 'brown', sx - swd + 0.15 + i * 0.35, sy + 0.43, S - 0.2, sx - swd + 0.35 + i * 0.35, sy + 0.6, S - 0.08);
  north(panelOf('snacks'), S - 0.2, sx - swd, sx, sy + sh, sy + sh + 0.3, true);
  southArt('lettering', U.lettering);
  southArt('leaf', U.leaf);
  southArt('mural', U.muralSouth);

  const X = (u: number) => C.x + u, cz0 = C.z - C.depth, cz1 = C.z;
  const run = (a: number, b: number, h: number) => {
    box('oak', X(a), 0.08, cz0, X(b), h, cz1, 'base', 'w', 'white');
    if (ez < cz0) north(panelOf('base'), cz0 - 0.02, X(a), X(b), 0.08, h, true);
  };
  run(0, C.order[0], C.height); run(C.order[0], C.order[1], C.low); run(C.order[1], C.length, C.height);
  south(panelOf('slats'), cz1 + 0.04, X(0), X(C.length), 0, C.low, true);
  box('oak', C.x, 0, N, C.x + 0.4, 0.9, cz0, 'base', 'w', 'white');
  box('glass', X(C.guard[0]), C.height, cz1 - 0.1, X(C.guard[1]), C.height + 0.35, cz1 - 0.07);
  const kx = X(C.kiosk), kz0 = cz1 - 0.25;
  box('black', kx - 0.05, C.height, kz0 - 0.05, kx + 0.05, C.height + 0.15, kz0 + 0.05);
  box('black', kx - 0.18, C.height + 0.12, kz0 - 0.04, kx + 0.18, C.height + 0.6, kz0 + 0.04, 'kiosk', 's');
  box('gold', X(1.3), C.low, cz1 - 0.25, X(1.5), C.low + 0.22, cz1 - 0.08);
  box('white', X(1.55), C.low, cz1 - 0.15, X(1.75), C.low + 0.2, cz1 - 0.1);
  box('dark', X(1.8), C.low, cz0 + 0.1, X(2.1), C.low + 0.25, cz0 + 0.3);
  box('black', X(2.15), C.low, cz1 - 0.3, X(2.4), C.low + 0.6, cz1 - 0.1);
  box('black', X(C.fridge[0]), C.height, cz0 + 0.1, X(C.fridge[1]), C.height + 0.75, cz1 - 0.1, 'fridge', 's');
  for (let i = 0; i < 4; i++) box('steel', X(C.straws[0] + i * 0.15), C.height, cz1 - 0.3, X(C.straws[0] + 0.1 + i * 0.15), C.height + 0.18, cz1 - 0.15);
  box('brown', X(C.cups[0]), C.height, cz1 - 0.35, X(C.cups[0] + 0.3), C.height + 0.12, cz1 - 0.15);
  box('white', X(C.cups[1] - 0.2), C.height, cz1 - 0.3, X(C.cups[1] - 0.05), C.height + 0.25, cz1 - 0.15);
  box('black', X(C.bin[0]) - 0.18, 0, cz1 + C.bin[1] - 0.18, X(C.bin[0]) + 0.18, 0.85, cz1 + C.bin[1] + 0.18);

  for (const p of U.piers.slice(0, 2)) box('white', X(p), 0, N, X(p) + U.piers[2], H, N + 0.15, 'tile', 's');
  box('black', X(U.piers[0] + 0.5), 1, N + 0.02, X(U.piers[0] + 0.54), H, N + 0.06);
  box('dark', X(1.05), 0, N, X(C.length), 0.95, N + U.backBar, undefined, 'w', 'steel');
  box('dark', X(U.cooler[0]), 0.95, N + 0.05, X(U.cooler[1]), 1.6, N + 0.5, 'unit', 's');
  (['water', 'urnGreen', 'urnRed', 'urnCrimson'] as const).forEach((k, i) => {
    const x = X(U.urns[i]), tall = i > 1, w = tall ? 0.2 : 0.14, col: Swatch = (['blue', 'green', 'crimson', 'maroon'] as const)[i];
    box(col, x - w, tall ? 1.15 : 1.05, N + 0.3, x + w, tall ? 1.8 : 1.6, N + 0.6, k, 's', 'black');
    box('black', x - 0.05, 0.95, N + 0.4, x + 0.05, tall ? 1.15 : 1.05, N + 0.5);
  });
  U.screens.forEach(([x, w], i) => box('black', X(x), 2.1, N + 0.1, X(x + w) - 0.02, 2.8, N + 0.2, i ? 'drinks' : 'poke', 's'));
  box('black', X(U.towels[0]), 1.55, N, X(U.towels[1]), 1.95, N + 0.2);
  for (const [[x, z], k] of [[U.orderSign, 'order'], [U.pickupSign, 'pickup']] as const) {
    box('white', X(x) - 0.15, 2.25, cz1 - z - 0.03, X(x) + 0.15, 2.55, cz1 - z + 0.03, k, 's');
    west(panelOf(k), X(x) - 0.19, cz1 - z - 0.15, cz1 - z + 0.15, 2.25, 2.55);
  }

  const chair = (x: number, z: number, s: number, end = false) => {
    box('grey', x - 0.2, 0.42, z - 0.2, x + 0.2, 0.48, z + 0.2);
    if (end) {
      box('black', x + 0.17, 0.48, z - 0.2, x + 0.23, 1.05, z + 0.2);
      lit1('chair', (r) => west(r, x + 0.16, z - 0.2, z + 0.2, 0.48, 1.05));
    } else box('black', x - 0.2, 0.48, z + s * 0.2 - 0.03, x + 0.2, 1.05, z + s * 0.2 + 0.03, 'chair', ez < z ? 'n' : 's');
    if (near) box('black', x - 0.18, 0, z - 0.18, x - 0.14, 0.42, z + 0.18);
  };
  const cup = (x: number, z: number) => {
    box('white', x - 0.05, 0.76, z - 0.05, x + 0.05, 0.92, z + 0.05);
    box('brown', x - 0.06, 0.8, z - 0.06, x + 0.06, 0.86, z + 0.06);
    box('black', x - 0.06, 0.92, z - 0.06, x + 0.06, 0.95, z + 0.06);
  };
  const table = (x0: number, z0: number, x1: number, z1: number) => {
    box('table', x0, 0.7, z0, x1, 0.76, z1);
    box('black', (x0 + x1) / 2 - 0.05, 0, (z0 + z1) / 2 - 0.05, (x0 + x1) / 2 + 0.05, 0.7, (z0 + z1) / 2 + 0.05);
  };
  for (const [x0, z] of U.rows) {
    for (let i = 0; i < 4; i++) {
      const x = x0 + i * U.rowStep;
      table(x - 0.32, z - 0.32, x + 0.32, z + 0.32);
      chair(x, z - U.rowChair, -1); chair(x, z + U.rowChair, 1);
      if (near) cup(x, z + (i % 2 ? 0.15 : -0.15));
    }
    chair(x0 + 3 * U.rowStep + U.rowChair, z, 1, true);
  }
  table(U.table[0] - U.table[1] / 2, S - U.table[2] - 0.05, U.table[0] + U.table[1] / 2, S - 0.05);
  const [ax, az, aw, ad, ah] = U.cabinet;
  box('black', ax - ad / 2, 0, az - aw / 2, ax + ad / 2, ah, az + aw / 2, undefined, 'w', 'dark');

  for (const z of U.pendants) {
    const x = U.pendantX, y = U.pendantY, n = near ? 6 : 4;
    glow(() => {
      for (let j = 0; j < n; j++) {
        const a = (j / n) * Math.PI, b = ((j + 1) / n) * Math.PI;
        const p = (t: number, q: number, v: number): P3 => [x - Math.sin(t) * q, v, z + Math.cos(t) * q];
        face(sw('dome', j % 2), p(b, 0.18, y), p(a, 0.18, y), p(a, 0.1, y + 0.17), p(b, 0.1, y + 0.17));
        face(sw('dome', j % 2), p(b, 0.1, y + 0.17), p(a, 0.1, y + 0.17), p(a, 0.02, y + 0.21), p(b, 0.02, y + 0.21));
      }
      west(sw('glow'), x - 0.15, z - 0.12, z + 0.12, y - 0.03, y + 0.01);
    });
    west(sw('black'), x, z - 0.01, z + 0.01, y + 0.2, H);
  }
}

export function urbanaViews(put: RoomFace, lit: RoomFace, u0: number, u1: number, door: [number, number], top: number, front: number, back: number, near: boolean) {
  if (door[0] > u0 + 0.01) urbanaRoom(put, lit, u0, door[0], top, front, back, near);
  urbanaRoom(put, lit, door[0], door[1], top, front, back, near, doorEye(door));
  if (u1 > door[1] + 0.01) urbanaRoom(put, lit, door[1], u1, top, front, back, near);
}

export const doorEye = ([a, c]: [number, number]): P3 => [-URBANA.doorEye[0], URBANA.doorEye[1], (a + c) / 2];
