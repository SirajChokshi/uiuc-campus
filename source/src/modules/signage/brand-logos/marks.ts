import { contrast } from '../util.ts';
import { disc, ringed, tile, type Mark, type Pen } from './kit.ts';

const W = '#ffffff', K = '#111111';
const near = (a: string, b: string) => contrast(a, b) < 1.5;
const around = (n: number, fn: (i: number, a: number) => void, start = 0) => { for (let i = 0; i < n; i++) fn(i, start + (i * Math.PI * 2) / n); };
const polar = (r: number, a: number): [number, number] => [50 + Math.cos(a) * r, 50 + Math.sin(a) * r];
const badge = (p: Pen, col: string, inner = W): [string, string] => {
  if (p.mono) { p.dot(p.fg, 50, 50, 47); return [p.fg, p.bg]; }
  p.dot(near(col, p.bg) ? inner : col, 50, 50, 48); p.dot(col, 50, 50, 44);
  return [col, inner];
};
const both = (p: Pen, fn: () => void) => { fn(); const c = p.c; c.save(); c.translate(100, 0); c.scale(-1, 1); fn(); c.restore(); };

const CIRCLE = 'M2 50a48 48 0 1 0 96 0a48 48 0 1 0-96 0z';
const HEART = 'M50 90C36 78 6 56 6 33C6 18 17 9 29 9C39 9 46 15 50 23C54 15 61 9 71 9C83 9 94 18 94 33C94 56 64 78 50 90Z';
const LEAF = 'M14 86C8 40 40 12 90 10C92 58 62 92 14 86Z';
const FLAME = 'M50 4C58 26 82 38 82 64A32 32 0 0 1 18 64C18 50 26 42 32 34C33 42 36 47 41 49C40 32 46 20 50 4Z';
const WING = 'M58 22C74 16 88 16 99 18C96 28 90 32 80 33C86 34 90 35 93 37C89 45 82 47 74 47C78 49 81 50 83 52C78 59 70 60 58 58Z';

export const MARKS = {
  starbucks: (p) => {
    const [g, w] = badge(p, '#00704a');
    p.fill(w, 'M34 30L36 14L43 21L50 9L57 21L64 14L66 30Z');
    p.fill(w, 'M39 34H61C61 50 56 58 50 58C44 58 39 50 39 34Z');
    p.dot(g, 45, 41, 2); p.dot(g, 55, 41, 2);
    p.clip(near(g, p.bg) || p.mono ? 'M6 50a44 44 0 1 0 88 0a44 44 0 1 0-88 0z' : CIRCLE, () => both(p, () => {
      p.stroke(w, 5, 'M33 26C27 44 36 56 31 74C29 82 30 90 32 96');
      p.stroke(w, 5, 'M23 26C15 44 26 58 20 76C18 84 19 90 20 94');
      p.stroke(w, 5, 'M12 36C8 50 14 62 11 78');
      p.stroke(w, 5, 'M42 60C40 70 46 78 44 98');
    }));
  },
  sevenbrew: (p) => { p.dot(p.mono ? p.fg : W, 50, 50, 47); if (!p.mono) p.ring(K, 50, 50, 44, 6); p.text(p.mono ? p.bg : K, 'B', 60, 54, 40, 50, 'black'); p.text(p.mono ? p.bg : '#e91d2d', '7', 40, 48, 38, 56, 'black'); },
  windmill: (p) => {
    p.fill(p.fg, 'M43 44H57L66 96H34Z');
    around(4, (_, a) => p.turn(a, () => p.rect(p.fg, 46, -2, 8, 42), 50, 42), Math.PI / 4);
    p.dot(p.bg, 50, 42, 4);
  },
  antlers: (p) => both(p, () => { p.stroke(p.fg, 7, 'M46 84C30 70 22 50 26 18'); p.stroke(p.fg, 6, 'M28 60L10 50M25 44L10 30M26 32L36 16M36 72L34 50'); }),
  kungfu: (p) => {
    p.rect(p.fg, 4, 4, 92, 92, 16); p.rect(p.bg, 10, 10, 80, 80, 11);
    p.text(p.fg, '功夫', 50, 34, 62, 28); p.text(p.fg, '茶', 50, 67, 30, 28);
  },
  cotti: (p) => { p.ring(p.fg, 50, 50, 38, 13, 0.1, 5.3); p.ring(p.fg, 50, 50, 15, 11); p.stroke(p.fg, 11, 'M65 36V54C66 66 80 66 86 58'); },
  goat: (p) => {
    p.ring(p.fg, 50, 50, 44, 5);
    p.fill(p.fg, 'M30 50C34 36 50 32 62 38L76 60C76 66 70 68 66 66L58 62L60 78L52 72L48 62L44 80H28C28 68 28 60 30 50Z');
    p.stroke(p.fg, 6, 'M44 38C30 20 14 36 24 46C30 52 36 44 30 40'); p.dot(p.bg, 56, 48, 3);
  },
  sun: (p) => { const c = p.ink('#ffcc00'); p.dot(c, 50, 50, 22); around(10, (_, a) => { const [x, y] = polar(31, a), [u, v] = polar(44, a); p.stroke(c, 6, `M${x} ${y}L${u} ${v}`); }); },
  latea: (p) => { const g = p.ink('#91d443'); p.ring(g, 50, 50, 42, 5, 0, 4.9); p.fill(g, 'M22 66C24 34 50 18 84 20C82 52 58 70 22 66Z'); p.text(g === p.fg ? p.bg : W, '茶', 54, 44, 26, 26); },
  crown: (p) => { p.fill(p.fg, 'M18 84L10 40L34 56L50 28L66 56L90 40L82 84Z'); for (const [x, y] of [[10, 30], [50, 17], [90, 30]]) p.dot(p.fg, x, y, 6); },
  palm: (p) => {
    const c = p.ink('#f7941d'), f = p.fg;
    p.fill(c, 'M43 34H57L55 94H45Z');
    both(p, () => { p.fill(f, 'M50 36C40 18 20 16 4 30C22 28 36 32 50 42Z'); p.fill(f, 'M50 38C34 34 18 44 12 62C24 50 36 46 50 44Z'); p.fill(f, 'M50 34C46 18 38 10 28 6C36 16 40 26 44 36Z'); });
  },
  cookiemoon: (p) => {
    const c = p.ink('#d9a35a'), d = p.mono ? p.bg : '#5a3420', s = 'M58 6A45 45 0 1 0 92 68C62 72 42 56 42 36C42 24 48 13 58 6Z';
    p.fill(c, s);
    for (const [x, y] of [[26, 34], [22, 58], [38, 78], [60, 82], [40, 62]]) p.dot(d, x, y, 4.5);
    if (!p.mono) p.dot(W, 72, 36, 4);
  },
  br: (p) => {
    const b = p.ink('#2f62c4', p.fg, 2), inner = '#e2457f', draw = (c: string) => { p.text(c, 'B', 27, 50, 46, 66, 'fat'); p.text(c, 'R', 74, 50, 46, 66, 'fat'); };
    draw(b);
    if (!p.mono) p.clip('M27 0H50V100H27Z M50 0H61V100H50Z', () => draw(inner));
  },
  einstein: (p) => { const g = p.mono ? p.fg : '#f1b511', k = p.mono ? p.bg : '#3a2a20'; p.dot(g, 50, 50, 48); p.dot(k, 50, 50, 32); p.ring(g, 38, 48, 7, 6); p.ring(g, 62, 48, 7, 6); },
  pretzel: (p) => p.stroke(p.fg, 10, 'M24 84C40 60 58 44 70 28C82 12 96 30 88 48C80 70 64 80 50 80C36 80 20 70 12 48C4 30 18 12 30 28C42 44 60 60 76 84'),
  arches: (p) => {
    const c = p.ink('#ffc72c');
    p.fill(c, 'M8 92C10 40 18 8 30 8C40 8 47 30 50 56C53 30 60 8 70 8C82 8 90 40 92 92H80C79 52 75 22 70 22C64 22 58 52 56 92H44C42 52 36 22 30 22C25 22 21 52 20 92Z');
  },
  buns: (p) => {
    const o = p.ink('#ff8732'), r = p.ink('#d62300');
    p.fill(o, 'M10 40C12 4 88 4 90 40C90 43 88 44 85 44H15C12 44 10 43 10 40Z');
    p.fill(o, 'M10 68H90C90 82 82 88 70 88H30C18 88 10 82 10 68Z');
    for (const x of [12, 32, 52, 72]) p.rect(r, x, 49, 16, 14, 5);
  },
  tacobell: (p) => {
    const c = p.ink('#702082');
    p.turn(0.32, () => {
      p.fill(c, 'M14 72C26 62 24 50 26 38C29 20 38 12 50 12C62 12 71 20 74 38C76 50 74 62 86 72C70 66 56 70 46 62C36 72 26 76 14 72Z');
      p.dot(c, 50, 82, 9);
    });
  },
  hat: (p) => {
    const c = p.ink('#d71921');
    p.stroke(c, 8, 'M24 58C24 30 30 12 40 12C45 12 46 24 50 24C54 24 55 12 60 12C70 12 76 30 76 58');
    p.stroke(c, 8, 'M24 62H6M76 62H94');
    p.stroke(c, 8, 'M12 72C4 84 30 90 50 90C70 90 96 84 88 72');
  },
  winged: (p) => { both(p, () => p.fill(p.fg, WING)); p.dot(p.fg, 50, 46, 24); p.dot(p.bg, 50, 46, 19); p.text(p.fg, 'S', 50, 46, 20, 22, 'cond'); },
  daves: (p) => {
    if (!p.mono) p.dot(W, 50, 50, 45);
    p.ring(p.mono ? p.fg : '#8a8a8a', 50, 50, 45, 5);
    const y = p.mono ? p.fg : '#f2c200', r = p.mono ? p.bg : '#d81f26';
    p.fill(p.mono ? p.fg : r, 'M40 30C38 12 50 10 51 22C56 10 66 16 60 30Z');
    p.oval(y, 50, 56, 20, 30);
    p.dot(p.mono ? p.bg : K, 43, 46, 3.5); p.dot(p.mono ? p.bg : K, 57, 46, 3.5); p.oval(r, 50, 64, 9, 11);
  },
  atom: (p) => {
    const c = p.ink('#044f7c');
    if (!p.mono) { p.dot('#ef5021', 44, 14, 8); p.dot('#ef5021', 55, 13, 8); p.fill('#f4b534', 'M84 42L99 50L84 58Z'); }
    for (const a of [0.5, -0.5]) { p.c.strokeStyle = c; p.c.lineWidth = 5; p.c.beginPath(); p.c.ellipse(50, 54, 42, 18, a, 0, Math.PI * 2); p.c.stroke(); }
    p.text(c, 'A', 50, 52, 50, 56, 'black');
  },
  wings: (p) => { const c = p.ink('#c0c0c0'); both(p, () => p.fill(c, WING)); p.dot(c, 50, 42, 17); p.dot(p.bg, 50, 42, 9); },
  panda: (p) => {
    const [g, w] = badge(p, '#c8102e'), k = p.mono ? g : K;
    p.dot(k, 30, 32, 11); p.dot(k, 70, 32, 11);
    p.oval(w, 50, 52, 28, 25);
    p.oval(k, 38, 50, 6.5, 9, 0.4); p.oval(k, 62, 50, 6.5, 9, -0.4);
    p.oval(k, 50, 62, 5, 3.5);
  },
  jj: (p) => p.text(p.ink('#d2232a', p.fg, 1.3), 'JJ', 50, 50, 84, 90, 'fat'),
  stove: (p) => {
    const c = p.fg;
    p.rect(c, 45, 4, 10, 20); p.rect(c, 26, 22, 48, 9, 3);
    p.fill(c, 'M32 33H68C82 48 82 64 70 78H30C18 64 18 48 32 33Z');
    p.rect(c, 24, 80, 52, 8, 2); p.fill(c, 'M30 88L24 98H36L40 88Z M70 88L76 98H64L60 88Z');
    for (const x of [40, 48, 56]) p.rect(p.bg, x, 48, 4, 18, 2);
  },
  flame: (p) => { p.fill(p.ink('#ffc20e'), FLAME); p.c.save(); p.c.translate(28, 50); p.c.scale(0.44, 0.44); p.fill(p.bg, FLAME); p.c.restore(); },
  chipotle: (p) => {
    const [, w] = badge(p, '#a81612');
    if (!p.mono) { p.dot('#451400', 50, 50, 33); p.ring(w, 50, 50, 38.5, 2.5); }
    p.fill(w, 'M56 32C70 34 72 48 64 62C58 72 48 76 40 70C34 64 44 60 46 52C46 42 46 32 56 32Z');
    p.stroke(w, 4, 'M56 32C56 26 60 24 65 25');
  },
  noodle: (p) => { p.stroke(p.fg, 22, 'M20 78C20 22 80 22 80 78', 'butt'); p.stroke(p.bg, 12, 'M20 72C20 22 80 22 80 72', 'butt'); },
  domino: (p) => p.turn(-Math.PI / 4, () => {
    const r = p.mono ? p.fg : '#e31837', b = p.mono ? p.fg : '#006491', w = p.mono ? p.bg : W;
    if (!p.mono && (near(b, p.bg) || near(r, p.bg))) p.rect(W, 5.5, 25.5, 89, 49, 9);
    p.rect(b, 8, 28, 40, 44, 6); p.rect(r, 52, 28, 40, 44, 6);
    p.dot(w, 20, 40, 7); p.dot(w, 36, 60, 7); p.dot(w, 72, 50, 7);
  }),
  maize: (p) => p.turn(0.25, () => {
    const g = p.ink('#dbaf42'), l = p.ink('#5f8f2c');
    p.fill(g, 'M50 4C64 10 68 40 64 74H36C32 40 36 10 50 4Z');
    for (let y = 20; y < 70; y += 11) p.stroke(p.bg, 2.5, `M38 ${y}H62`);
    p.stroke(p.bg, 2.5, 'M50 12V72');
    p.fill(l, 'M50 96C30 92 20 70 22 50C34 62 46 72 50 96Z M50 96C70 92 80 70 78 50C66 62 54 72 50 96Z');
  }),
  sgd: (p) => {
    const w = p.mono ? p.fg : W;
    if (!p.mono) p.rect('#231f20', 4, 8, 92, 84, 12);
    p.c.strokeStyle = p.mono ? p.fg : '#db3a32'; p.c.lineWidth = 7; p.c.beginPath(); p.c.roundRect(13, 17, 74, 66, 6); p.c.stroke();
    p.text(w, 'SGD', 50, 43, 58, 28, 'bebas'); p.text(w, 'DUBU', 50, 68, 44, 11);
  },
  tenseconds: (p) => { p.ring(p.ink('#d6092a'), 50, 50, 43, 7, -1.2, 4.6); p.text(p.fg, '十秒到', 50, 50, 66, 40); },
  sarku: (p) => {
    const c = p.fg;
    p.rect(c, 14, 14, 72, 72, 16); p.rect(p.bg, 22, 22, 56, 56, 10); p.rect(c, 46, 18, 8, 64); p.rect(c, 18, 46, 64, 8);
    p.stroke(p.bg, 13, 'M4 84L92 10M12 94L96 22'); p.stroke(c, 6, 'M4 84L92 10M12 94L96 22');
  },
  forage: (p) => {
    around(12, (_, a) => p.dot(p.fg, ...polar(40, a), 8)); p.dot(p.fg, 50, 50, 42); p.dot(p.bg, 50, 50, 36);
    p.stroke(p.fg, 6, 'M32 32L68 68M68 32L32 68');
  },
  tomato: (p) => {
    p.ring(p.ink('#3c9a4a'), 50, 50, 44, 5); p.oval(p.mono ? p.fg : '#cc2f2a', 50, 55, 31, 28);
    p.fill(p.mono ? p.bg : '#3c9a4a', 'M50 22L56 30L70 28L58 36L50 34L42 36L30 28L44 30Z');
  },
  papadel: (p) => {
    const y = p.mono ? p.bg : '#f2cf1d', k = p.mono ? p.fg : K;
    p.rect(k, 6, 10, 84, 84); p.dot(y, 48, 52, 32);
    p.fill(k, 'M48 52L60 6L96 6V42Z'); p.fill(y, 'M62 38L72 8C82 12 88 18 92 28Z');
    p.stroke(k, 3, 'M16 52H80M48 20V84M25 29L71 75M25 75L48 52');
  },
  slice: (p) => { p.stroke(p.fg, 7, 'M12 20Q50 4 88 20L50 92Z'); p.stroke(p.fg, 6, 'M18 32Q50 20 82 32'); p.dot(p.fg, 44, 46, 6); p.dot(p.fg, 52, 64, 5); },

  bullseye: (p) => {
    if (p.mono) { p.ring(p.fg, 50, 50, 39, 15); p.dot(p.fg, 50, 50, 16); return; }
    p.dot(W, 50, 50, 47); p.ring('#cc0000', 50, 50, 39, 15.5); p.dot('#cc0000', 50, 50, 15.5);
  },

  heart: (p) => p.fill(p.ink('#cc0000'), HEART),
  circlek: (p) => { const [, w] = badge(p, '#da291c'); p.text(w, 'K', 50, 50, 46, 50, 'black'); },
  marathon: (p) => { p.stroke(p.ink('#14479e'), 7, 'M50 5L90 27V73L50 95L10 73V27Z', 'butt'); p.text(p.ink('#ee193a'), 'M', 50, 50, 44, 38, 'black'); },
  att: (p) => {
    const c = p.ink('#009fdb');
    p.clip(CIRCLE, () => { for (const [y, w] of [[12, 7], [27, 9], [43, 10], [59, 10], [75, 9], [90, 7]]) p.stroke(c, w, `M0 ${y}Q50 ${y + 12} 100 ${y}`, 'butt'); });
  },
  tmobile: (p) => { const c = p.ink('#e20074'); p.fill(c, 'M20 14H80V36H72C70 26 66 24 57 24V78L64 82V88H36V82L43 78V24C34 24 30 26 28 36H20Z'); p.rect(c, 6, 44, 14, 14); p.rect(c, 80, 44, 14, 14); },
  ball: (p) => { const c = p.ink('#f47920'); p.dot(c, 50, 50, 44); p.stroke(p.bg, 5, 'M6 50H94M50 6V94M20 18C40 36 40 64 20 82M80 18C60 36 60 64 80 82'); },
  habitat: (p) => {
    p.stroke(p.ink('#57a84a'), 9, 'M8 42L50 9L92 42M14 38V92M86 38V92'); const b = p.ink('#2560b2');
    for (const x of [32, 50, 68]) { p.dot(b, x, 54, 6.5); p.rect(b, x - 5, 64, 10, 30, 4); p.stroke(b, 4, `M${x - 9} 60L${x} 72L${x + 9} 60`); }
  },
  lovers: (p) => {
    const a = p.ink('#e12b40'), w = a === '#e12b40' ? W : p.bg; p.rect(a, 4, 4, 92, 92);
    p.dot(w, 40, 26, 9); p.dot(w, 62, 32, 8); p.stroke(w, 8, 'M26 84C20 60 34 42 50 46C66 50 62 70 48 68C40 66 42 58 48 58'); p.stroke(w, 8, 'M76 84C82 64 72 50 60 50');
  },
  usps: (p) => {
    const b = p.mono ? p.fg : '#333366', w = p.mono ? p.bg : W;
    p.fill(b, 'M18 14H98L82 86H2Z');
    p.fill(w, 'M22 24H66C78 24 84 30 86 40L72 41C66 43 62 48 56 56C50 64 40 72 24 76L38 58L16 66L32 46Z');
    p.dot(b, 66, 33, 3);
  },
  amtrak: (p) => { p.fill(p.fg, 'M96 52C70 40 40 26 6 16L10 40C40 40 70 46 96 54Z'); p.fill(p.fg, 'M96 56C70 52 40 50 12 50L16 66C44 62 70 60 96 58Z'); p.fill(p.fg, 'M96 60C70 66 44 72 20 78L26 90C50 80 72 70 96 62Z'); },
  gracie: (p) => { const [, w] = badge(p, '#c8102e'); p.stroke(w, 8, 'M50 22L76 68H24Z'); p.stroke(w, 6, 'M66 56H44'); },
  speed: (p) => {
    const c = p.mono ? p.fg : '#f47920';
    for (let i = 0; i < 4; i++) { const y = 16 + i * 18, x = 24 - i * 6; p.fill(c, `M${x} ${y}H98L94 ${y + 13}H${x - 4}Z`); }
  },
  jiffy: ringed('J', '#9e1b32', 'italic'),
  aplus: (p) => p.text(p.ink('#ee3b34'), 'A+', 50, 50, 92, 70, 'marker'),
  runner: (p) => { const c = p.fg; p.dot(c, 64, 16, 10); p.stroke(c, 9, 'M58 32L44 58L24 86M44 58L62 70L60 92'); p.stroke(c, 8, 'M54 40L74 46L86 36M54 40L34 38L24 50'); },
  splat: (p) => {
    const c = p.ink('#f26f21');
    p.dot(c, 48, 52, 28);
    for (const [x, y, r] of [[26, 34, 11], [66, 28, 12], [74, 58, 11], [58, 78, 10], [30, 72, 12], [18, 52, 9], [46, 24, 9], [84, 14, 6], [90, 40, 4], [12, 18, 5], [82, 86, 5]]) p.dot(c, x, y, r);
  },

  chase: (p) => { const c = p.ink('#005eb8'); around(4, (_, a) => p.turn(a, () => p.fill(c, 'M33 5H68L95 32H33Z'))); },
  pnc: (p) => {
    const o = p.mono ? p.fg : '#f58025', w = p.mono ? p.bg : W;
    p.dot(o, 50, 50, 47); p.fill(w, 'M36 24L78 50L36 76Z'); p.fill(o, 'M44 39L62 50L44 61Z');
  },
  busey: ringed('B', '#003863', 'serif'),
  firstmid: (p) => {
    const b = p.ink('#1e51a3', p.fg, 2), g = p.mono ? p.fg : '#b6873c';
    [[12, 60], [39, 46], [66, 32]].forEach(([x, y]) => { p.rect(b, x, y, 22, 92 - y); p.rect(g, x - 2, y - 12, 26, 8); });
    p.rect(g, 60, 8, 34, 8);
  },
  shield: (p) => {
    const s = 'M12 10H88V50C88 72 70 86 50 95C30 86 12 72 12 50Z', g = p.ink('#c9a227');
    if (!p.mono) p.fill(K, s);
    p.stroke(g, 6, s); p.text(p.ink('#ffc72c'), 'F', 50, 48, 40, 44, 'vintage');
  },
  statefarm: (p) => { const c = p.ink('#e1261c'); p.oval(c, 50, 30, 22, 15); p.oval(c, 25, 64, 22, 15); p.oval(c, 75, 64, 22, 15); },
  hands: (p) => {
    const c = p.fg;
    p.ring(c, 50, 50, 43, 7);
    both(p, () => { p.stroke(c, 7, 'M46 82C30 78 22 64 24 44L28 34'); p.stroke(c, 6, 'M45 66C38 62 36 54 38 46'); p.stroke(c, 5, 'M30 40L32 28'); });
  },
  freeway: (p) => { const [, w] = badge(p, '#78be21'); p.stroke(p.mono ? w : '#0047bb', 14, 'M30 78C32 54 44 36 72 26'); p.stroke(w, 5, 'M54 78C56 62 62 52 74 46'); },
  capital: (p) => { const c = p.fg; p.rect(c, 8, 16, 84, 10, 2); p.ring(c, 26, 42, 11, 7); p.ring(c, 74, 42, 11, 7); p.rect(c, 37, 30, 26, 8); for (const x of [36, 47.5, 59]) p.rect(c, x, 44, 5.5, 46); },
  carle: (p) => { for (const [x, y] of [[44, 14], [24, 27], [34, 40], [8, 53], [28, 66], [46, 79]]) p.rect(p.fg, x, y, 98 - x, 7, 3); },
  christie: (p) => { p.stroke(p.fg, 6, 'M22 22H78V78H22Z'); const a = p.ink('#0198cf'); for (const [x, y] of [[50, 22], [50, 78], [22, 50], [78, 50]]) p.rect(a, x - 11, y - 11, 22, 22); },
  osf: (p) => { const c = p.fg; p.stroke(c, 6, 'M14 8H86V48C86 70 70 84 50 94C30 84 14 70 14 48Z'); p.stroke(c, 7, 'M50 18V44M38 28H62M32 70L68 48M32 48L68 70'); },
  impactlife: (p) => {
    const c = p.ink('#e2231a');
    p.stroke(c, 7, 'M50 6C62 28 82 46 82 64A32 32 0 0 1 18 64C18 46 38 28 50 6Z');
    p.c.save(); p.c.translate(30, 48); p.c.scale(0.4, 0.4); p.fill(c, HEART); p.c.restore();
  },

  hyattplace: (p) => ['#f5c518', W, '#f08a24', '#7f8fd0', '#b5a46a', '#a6d23c', '#1aa3a8', W, '#3f9e45'].forEach((c, i) => p.dot(p.mono ? (c === W ? p.bg : p.fg) : c === W ? '#e4e4e4' : c, 20 + (i % 3) * 30, 20 + Math.floor(i / 3) * 30, 15)),
  bloom: (p) => { const a = p.ink('#bf2c37'), w = a === '#bf2c37' ? W : p.bg; p.rect(a, 5, 5, 90, 90); around(4, (_, t) => p.turn(t + 0.785, () => p.fill(w, 'M50 46C38 36 40 22 50 14C60 22 62 36 50 46Z'))); },
  holidayinn: (p) => {
    const c = p.ink('#216245', p.fg, 2);
    p.fill(c, 'M20 18C26 10 34 10 40 8V36L60 50V18C66 10 74 10 80 8V92H60V68L40 54V92H20Z');
  },
  skyline: (p) => { const c = p.fg; p.rect(c, 10, 48, 18, 44); p.rect(c, 32, 26, 16, 66); p.fill(c, 'M52 92V18L62 6L70 18V92Z'); p.rect(c, 74, 40, 16, 52); },
  roland: tile('R', '#283442', 'serif'),

  abbott: (p) => { const c = p.ink('#009cde'); p.stroke(c, 11, 'M24 60H62V40H38M24 80H80V20H30C22 20 18 24 18 32V40'); },
  adm: (p) => { p.stroke(p.ink('#5cb531'), 9, 'M20 80C16 42 40 18 82 18C84 58 60 82 20 80ZM12 90L60 42'); },
  agco: (p) => { const c = p.ink('#c8102e'); p.fill(c, 'M50 8L98 88H2Z'); p.stroke(p.bg, 5, 'M20 88L64 50M40 88L70 62M60 88L78 74', 'butt'); },
  ameren: (p) => around(9, (i, a) => p.turn(a, () => p.fill(i === 1 && !p.mono ? '#e2231a' : p.ink('#63a70a'), 'M50 44C44 30 46 16 56 4C62 18 60 32 50 44Z'))),
  bayer: (p) => {
    const r = p.mono ? p.fg : p.ink('#10384f');
    p.ring(p.mono ? p.fg : '#89d329', 50, 50, 43, 8, Math.PI * 0.75, Math.PI * 1.75);
    p.ring(p.mono ? p.fg : '#00bcff', 50, 50, 43, 8, -Math.PI * 0.25, Math.PI * 0.75);
    [['B', 50, 22], ['A', 50, 36], ['Y', 50, 50], ['E', 50, 64], ['R', 50, 78], ['B', 22, 50], ['A', 36, 50], ['E', 64, 50], ['R', 78, 50]].forEach(([s, x, y]) => p.text(r, s as string, x as number, y as number, 10, 11));
  },
  cloud: (p) => { p.fill(p.mono ? p.fg : '#f38020', 'M16 74C2 74 2 54 16 52C18 30 48 22 60 42C64 40 68 40 70 42L72 74Z'); p.fill(p.mono ? p.fg : '#faae40', 'M70 74L74 50C88 44 100 58 96 74Z'); },
  jci: (p) => ['#00447c', '#0077c8', '#00a3e0', '#3cb48a', '#72bf44'].forEach((c, i) => { const x = 18 + i * 16, k = (i - 2) * 7; p.stroke(p.mono ? p.fg : c, 8, `M${50 + (i - 2) * 8} 10Q${x + k} 50 ${50 + (i - 2) * 8} 90`); }),
  nvidia: (p) => {
    const g = p.mono ? p.fg : '#76b900';
    p.rect(g, 40, 18, 56, 64); p.stroke(g, 6, 'M40 34C26 36 14 42 6 50C14 60 26 66 40 68M40 42C32 44 26 46 22 50C26 55 32 58 40 60');
    p.stroke(p.mono ? p.bg : W, 5, 'M40 34C56 34 70 40 80 50C70 62 56 68 40 68M40 60C48 60 56 56 60 50C56 45 48 42 42 42', 'butt');
  },
  rivian: (p) => { p.stroke(p.fg, 7, 'M50 6L90 50L50 94L10 50Z'); p.stroke(p.fg, 6, 'M26 32L74 68M74 32L26 68'); },
  synchrony: (p) => { const c = p.mono ? p.fg : (contrast('#fbc600', p.bg) < 1.3 ? p.fg : '#fbc600'); [[12, 56], [39, 36], [66, 16]].forEach(([x, y]) => p.fill(c, `M${x} ${y}L${x + 22} ${y - 10}V${y + 30}L${x} ${y + 40}Z`)); },
  blocki: (p) => { const s = 'M28 8H72V26H62V74H72V92H28V74H38V26H28Z'; p.stroke(p.mono ? p.fg : (near('#13294b', p.bg) ? W : '#13294b'), 10, s); p.fill(p.mono ? p.bg : '#ff5f05', s); },
  crest: (p) => {
    const s = 'M12 8H88V50C88 72 70 86 50 96C30 86 12 72 12 50Z';
    p.fill(p.mono ? p.fg : '#ffd204', s);
    if (!p.mono) { p.clip(s, () => p.stroke('#00703c', 46, 'M0 100L100 0', 'butt')); p.stroke(K, 5, s); }
    p.text(p.mono ? p.bg : W, 'CA', 50, 46, 56, 36, 'serif');
  },
  seal: (p) => { p.rect(p.mono ? p.fg : '#cd0021', 8, 8, 84, 84, 20); p.text(p.mono ? p.bg : W, '충만', 50, 50, 64, 40); },
  cb: (p) => { p.stroke(p.fg, 7, 'M10 10H90V90H10Z'); p.text(p.fg, 'CB', 50, 52, 60, 40); },
  cutters: (p) => { p.c.strokeStyle = p.fg; p.c.lineWidth = 6; p.c.beginPath(); p.c.roundRect(8, 8, 84, 84, 22); p.c.stroke(); p.ring(p.fg, 52, 50, 24, 7, 0.7, 5.6); },
  fatf: (p) => { const [, w] = badge(p, '#1a346b', p.mono ? W : '#ffffff'); p.ring(w, 50, 50, 38, 4); p.text(p.mono ? w : '#f07a4a', 'F', 50, 50, 40, 42, 'fat'); },
  chevrons: (p) => { p.stroke(p.mono ? p.fg : '#86c400', 17, 'M12 40L50 84L88 40'); p.stroke(p.ink('#105670'), 17, 'M12 16L50 60L88 16'); },
  sprout: (p) => { const g = p.mono ? p.fg : '#6faa45'; p.fill(g, 'M50 70C20 72 8 50 10 26C36 24 52 42 50 70Z'); p.fill(g, 'M50 70C50 36 66 14 94 12C94 46 78 68 50 70Z'); p.stroke(g, 8, 'M50 66V92'); },
  goldcrown: (p) => p.fill(p.ink('#d4a62a', p.fg, 1.4), 'M14 78L6 28L30 50L50 18L70 50L94 28L86 78ZM14 84H86V94H14Z'),
  pp: (p) => { p.stroke(p.fg, 9, 'M22 90V28C22 18 28 12 40 12H60C74 12 82 20 82 34C82 50 74 58 60 58H48', 'butt'); p.stroke(p.fg, 8, 'M40 90V30H58C64 30 66 32 66 36C66 40 64 42 58 42H48', 'butt'); },
  signarama: (p) => { p.stroke(p.ink('#929496'), 6, 'M8 30C14 56 28 74 44 90'); p.fill(p.ink('#af1e2d'), 'M14 14C40 22 68 22 94 12C90 44 76 72 56 90C36 72 22 46 14 14Z'); p.text(p.mono || p.ink('#af1e2d') === p.fg ? p.bg : W, 'S', 56, 46, 34, 38, 'italic'); },
  tl: (p) => { p.fill(p.fg, 'M8 12H72V28H48V72H32V28H8Z'); p.fill(p.ink(K), 'M56 38H72V74H94V90H56Z'); },
  rb: (p) => { p.rect(p.ink('#e1643a'), 14, 4, 72, 92); p.text(p.mono || p.ink('#e1643a') === p.fg ? p.bg : W, 'RB', 50, 50, 56, 50, 'cond'); },
} satisfies Record<string, Mark>;

export type MarkKey = keyof typeof MARKS;
