import { makeRng } from '../../../core/load.ts';
import { Art, BOLD, SERIF, dk, lt } from './stock-paint.ts';
import { COLOURWAYS, RETAIL, WEAR_CELL, WEAR_N, WEAR_ROW } from './stock-retail.ts';

const VARSITY = '900 {s}px "Rockwell Extra Bold", Rockwell, Georgia, serif';

function crest(a: Art, k: number, x: number, y: number, s: number, ink: number, cloth: number) {
  const u = s / 60;
  switch (k % 5) {
    case 0:
      a.say('ILLINI', x, y - 8 * u, s, 20 * u, ink, VARSITY);
      a.rect(ink, x - s * 0.4, y + 4 * u, s * 0.8, 2.5 * u);
      a.say('EST. 1867', x, y + 13 * u, s * 0.7, 8 * u, ink);
      break;
    case 1:
      for (const [c, o] of [[cloth === 0xe2601c ? 0xf6f2ea : 0xf07a28, 2.5 * u], [ink, 0]] as [number, number][]) {
        if (o && (c === ink || c === cloth)) continue;
        a.rect(c, x - 8 * u - o, y - 16 * u - o, 16 * u + 2 * o, 36 * u + 2 * o);
        a.rect(c, x - 14 * u - o, y - 18 * u - o, 28 * u + 2 * o, 9 * u + 2 * o);
        a.rect(c, x - 14 * u - o, y + 13 * u - o, 28 * u + 2 * o, 9 * u + 2 * o);
      }
      break;
    case 2:
      a.say('ILLINOIS', x, y - 12 * u, s, 15 * u, ink, VARSITY);
      a.say(['24', '7', '12', '33', '1', '9', '21', '4'][a.i % 8], x, y + 10 * u, s, 30 * u, ink, BOLD);
      break;
    case 3:
      a.ring(ink, x, y + 2 * u, 19 * u, 3 * u);
      a.say('ILLINI', x, y - 3 * u, 30 * u, 11 * u, ink, VARSITY);
      a.say('1867', x, y + 9 * u, 20 * u, 9 * u, ink, SERIF);
      break;
    default:
      a.say('FIGHTING', x, y - 13 * u, s * 0.8, 10 * u, ink);
      a.say('ILLINI', x, y + 1 * u, s, 20 * u, ink, VARSITY);
      a.rect(ink, x - s * 0.42, y + 13 * u, s * 0.84, 3 * u); a.rect(ink, x - s * 0.42, y + 19 * u, s * 0.84, 1.5 * u);
  }
}

function garment(a: Art, i: number) {
  const [c, ink] = COLOURWAYS[i % 8], kind = i < 8 ? (i % 4 === 2 ? 2 : 0) : i % 4 === 3 ? 2 : 1, w = 128, h = 128;
  a.ring(0x9a9a9a, 64, 6, 4, 2, 4, 2.5, 7.5); a.line(0x6a6a6a, 3, 40, 18, 64, 10, 88, 18);
  if (kind === 1) {
    a.dot(dk(c, 0.12), 64, 20, 20, 14);
    a.poly(c, [46, 16, 26, 24, 12, 50, 5, 108, 22, 110, 31, 58, 30, 124, 98, 124, 97, 58, 106, 110, 123, 108, 116, 50, 102, 24, 82, 16, 64, 30]);
  } else a.poly(c, [48, 14, 26, 21, 4, 46, 20, 60, 31, 48, 30, 124, 98, 124, 97, 48, 108, 60, 124, 46, 102, 21, 80, 14, 64, 26]);
  a.g.save(); a.g.globalCompositeOperation = 'source-atop';
  if (kind === 2) { a.line(ink, 5, 8, 42, 24, 56); a.line(ink, 5, 120, 42, 104, 56); a.rect(ink, 30, 60, 4, 64); a.rect(ink, 94, 60, 4, 64); }
  crest(a, kind === 2 ? 2 : [0, 1, 2, 4, 3, 0, 1, 4][i % 8], 64, 60, 52, ink, c);
  if (kind === 1) {
    a.poly(dk(c, 0.1), [46, 88, 82, 88, 92, 112, 36, 112]); a.rect(dk(c, 0.18), 0, 116, w, 10);
    a.line(0xe8e4dc, 2, 59, 28, 58, 36); a.line(0xe8e4dc, 2, 69, 28, 70, 36);
  }
  a.line(kind === 2 ? ink : dk(c, 0.25), 4, 48, 15, 64, 27, 80, 15);
  for (let k = 0; k < 5; k++) a.fade(k * 26, 0, 26, h, true, 'rgba(0,0,0,.1)', 'rgba(255,255,255,.06)', 'rgba(0,0,0,.1)');
  a.fade(0, 80, w, 48, false, 'rgba(0,0,0,0)', 'rgba(0,0,0,.2)');
  a.g.restore();
}

function folded(a: Art, i: number) {
  const [c, ink] = COLOURWAYS[i];
  a.fill(c);
  a.ring(dk(c, 0.25), 64, 4, 22, 6, 16, 0, 3.15);
  crest(a, [0, 1, 4, 3, 2, 1, 0, 4][i], 64, 66, 84, ink, c);
  a.grain(160, 0.05);
  a.finish(0.6);
}

const TOYS = [0xf4a8c0, 0xa8d4f0, 0xf8dc88, 0xb8e0b0, 0xd0b8f0, 0xf4f0e8, 0xc89870, 0xf8b890];
function plush(a: Art, i: number) {
  for (let k = 0; k < 2; k++) {
    const c = TOYS[(i * 2 + k * 5) % 8], x = 33 + k * 62, e = (i + k * 2) % 4;
    if (e === 0) for (const s of [-1, 1]) a.dot(c, x + s * 12, 34, 8, 24, s * 0.2);
    else if (e === 1) for (const s of [-1, 1]) a.dot(c, x + s * 19, 48, 10);
    else if (e === 2) for (const s of [-1, 1]) a.poly(c, [x + s * 24, 62, x + s * 22, 36, x + s * 6, 50]);
    else for (const s of [-1, 1]) a.dot(dk(c, 0.2), x + s * 25, 70, 8, 16, -s * 0.3);
    a.ball(c, x, 102, 24, 24); a.ball(lt(c, 0.1), x, 70, 27, 24);
    a.dot(lt(c, 0.5), x, 106, 13, 13);
    for (const s of [-1, 1]) { a.dot(0x2a2024, x + s * 10, 70, 3.5, 4.5); a.dot('rgba(240,110,130,.5)', x + s * 17, 79, 5, 3); }
    a.dot(0x5a3a3a, x, 77, 3, 2);
    if ((i + k) % 2) a.round([0xd84a5a, 0x3a6ab0][k], x - 16, 90, 32, 7, 3);
  }
}
function figure(a: Art, i: number) {
  const c = [0xd83a4a, 0x2a6ad0, 0x6a3aa8, 0x1e9a8a][i];
  a.fade(-6, -6, 140, 140, false, c, dk(c, 0.5));
  a.say(['HERO', 'MECHA', 'STAR', 'NINJA'][i], 64, 14, 110, 16, 0xffffff, BOLD);
  a.round(lt(c, 0.75), 16, 26, 96, 92, 8);
  const hair = [0xf0c030, 0x2a2a3a, 0xf080b0, 0x40a0e0][i];
  a.dot(hair, 64, 62, 30, 28); a.round(c, 48, 82, 32, 34, 8); a.dot(0xf8dcc4, 64, 66, 22, 20);
  a.poly(hair, [40, 64, 44, 42, 64, 36, 84, 42, 88, 64, 74, 52, 64, 60, 54, 52]);
  for (const s of [-1, 1]) { a.dot(0x202028, 64 + s * 9, 69, 3.5, 5); a.dot(0xffffff, 65 + s * 9, 67, 1.2); }
  a.poly('rgba(255,255,255,.25)', [20, 30, 50, 30, 20, 80]);
  a.finish();
}

export function paintWear(g: CanvasRenderingContext2D) {
  for (let i = 0; i < WEAR_N; i++) {
    const x = (i % WEAR_ROW) * WEAR_CELL + 4, y = RETAIL.wearY + Math.floor(i / WEAR_ROW) * WEAR_CELL + 4, s = (WEAR_CELL - 8) / 128;
    g.save(); g.beginPath(); g.rect(x - 3, y - 3, WEAR_CELL - 2, WEAR_CELL - 2); g.clip(); g.translate(x, y); g.scale(s, s);
    const a = new Art(g, 128, 128, i, makeRng(i + 3, 'wear'));
    if (i < 16) garment(a, i); else if (i < 24) folded(a, i - 16); else if (i < 28) plush(a, i - 24); else figure(a, i - 28);
    g.restore();
  }
}
