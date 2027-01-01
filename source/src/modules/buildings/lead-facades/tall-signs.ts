

export const STACK = -1, UP = -2;
export interface TallCell { text: string; rows: number; px: number }

type G = CanvasRenderingContext2D;
type Font = (px: number) => string;

const WIDEST = 1.4;
const GAIN = 1.3;
const REF = 100, STEP = 0.98, SPACE = 0.45;

function wrap(words: string[], n: number) {
  const total = words.join(' ').length, out: string[] = [];
  let i = 0, used = 0;
  for (let k = 1; k <= n; k++) {
    let line = words[i++];
    while (i < words.length - (n - k)) {
      const end = used + line.length, next = end + 1 + words[i].length, goal = (total * k) / n;
      if (Math.abs(next - goal) >= Math.abs(end - goal)) break;
      line += ' ' + words[i++];
    }
    used += line.length + 1;
    out.push(line);
  }
  return out;
}

const steps = (text: string) => [...text].reduce((a, c) => a + (c === ' ' ? SPACE : STEP), 0);

export function tallCells(ruler: () => G, raw: string, aspect: number, serif: boolean, script: boolean, font: Font, line: number): TallCell[] | undefined {
  const text = (serif ? raw.toUpperCase() : raw).trim().replace(/\s+/g, ' ');
  if (!(aspect > 0 && aspect < WIDEST) || text.length < 2) return undefined;
  const g = ruler();
  g.font = font(REF);
  const wide = (t: string) => Math.max(0.1, g.measureText(t).width / REF);
  const H = 1 / aspect, words = text.split(' ');

  let usual = Math.min((44 / line) * H, 0.92 / wide(text));
  if (words.length > 1 && (44 / line) * H * wide(text) > 0.92) {
    let k = 1;
    for (let i = 2; i < words.length; i++) if (Math.abs(words.slice(0, i).join(' ').length - text.length / 2) < Math.abs(words.slice(0, k).join(' ').length - text.length / 2)) k = i;
    usual = Math.min((26 / line) * H, 0.92 / Math.max(wide(words.slice(0, k).join(' ')), wide(words.slice(k).join(' '))));
  }

  let lines: string[] = [], size = 0;
  for (let n = 2; n <= (text.length > 48 ? 0 : Math.min(4, words.length)); n++) {
    const l = wrap(words, n), s = Math.min((0.8 * H) / n, 0.88 / Math.max(...l.map(wide)));
    if (s > size * 1.08) { lines = l; size = s; }
  }
  const caps = text.toUpperCase(), letters = [...caps].filter((c) => c !== ' ');
  const stack = !script && letters.length <= 10 && (text === caps || letters.length <= 6) && /^[\p{Lu}\p{N}& ]+$/u.test(caps) ? Math.min((0.94 * H) / steps(caps), 0.78 / Math.max(...letters.map(wide))) : 0;
  const up = Math.min(0.72, (0.92 * H) / wide(text));

  if (size >= usual * GAIN && size * 1.5 >= stack && size * 2 >= up) {
    const n = lines.length, px = Math.max(8, Math.floor((size / (H / n)) * line));
    return lines.map((t) => ({ text: t, rows: n, px }));
  }
  if (stack >= usual * GAIN && stack * 1.5 >= up) return [{ text: caps, rows: 1, px: STACK }];
  if (aspect < 0.75 && up >= usual * GAIN * 1.5) return [{ text, rows: 1, px: UP }];
  return undefined;
}

 
export function drawTall(g: G, cw: number, ch: number, text: string, how: number, aspect: number, font: Font) {
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const H = ch / aspect;
  g.translate(cw / 2, ch / 2); g.scale(cw / H, 1);
  g.font = font(REF);
  if (how === UP) {
    const px = Math.min(0.72 * ch, (0.92 * H * REF) / Math.max(1, g.measureText(text).width));
    g.font = font(px); g.fillText(text, 0, px * 0.05);
    return;
  }
  g.rotate(Math.PI / 2);
  const all = [...text], widest = Math.max(1, ...all.map((c) => g.measureText(c).width)) / REF, n = steps(text);
  const px = Math.min((0.94 * H) / n, (0.78 * ch) / widest);
  g.font = font(px);
  const k = Math.min(1.3, (0.94 * H) / (n * px)) * px;
  let y = (-n * k) / 2;
  for (const c of all) {
    if (c === ' ') { y += SPACE * k; continue; }
    g.fillText(c, 0, y + (STEP * k) / 2 + px * 0.05);
    y += STEP * k;
  }
}

export const turned = (u0: number, v0: number, u1: number, v1: number) => [[-1, -1, u0, v1], [1, -1, u0, v0], [1, 1, u1, v0], [-1, 1, u1, v1]];
