import { makeRng } from '../../../core/load.ts';
import type { Atlas } from '../atlas.ts';
import type { UV } from '../mesher.ts';
import type { Brand, Mark } from './brands.ts';

type G = CanvasRenderingContext2D;
type Canvas = Pick<Atlas, 'add'>;
export const css = (h: number) => `#${(h & 0xffffff).toString(16).padStart(6, '0')}`;
export const luma = (c: number) => (((c >> 16) & 255) * 0.3 + ((c >> 8) & 255) * 0.59 + (c & 255) * 0.11) / 255;
export const inkOn = (ground: number, want: number) => (Math.abs(luma(ground) - luma(want)) > 0.28 ? want : luma(ground) > 0.55 ? 0x24242a : 0xfaf6ee);

export function emblem(g: G, m: Mark, ink: string, ground: string) {
  g.fillStyle = g.strokeStyle = ink; g.lineCap = 'round'; g.lineJoin = 'round'; g.lineWidth = 0.18;
  const P = () => g.beginPath();
  const disc = (x: number, y: number, r: number, c = ink, ry = r) => { g.fillStyle = c; P(); g.ellipse(x, y, r, ry, 0, 0, 7); g.fill(); g.fillStyle = ink; };
  const poly = (pts: number[], c = ink) => { g.fillStyle = c; P(); for (let i = 0; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]); g.closePath(); g.fill(); g.fillStyle = ink; };
  const line = (...pts: number[]) => { P(); for (let i = 0; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]); g.stroke(); };
  const ring = (x: number, y: number, r: number, a0 = 0, a1 = 7) => { P(); g.arc(x, y, r, a0, a1); g.stroke(); };
  const star = (n: number, r0: number, r1: number, rot = -Math.PI / 2) => poly(Array.from({ length: n * 2 }, (_, i) => { const a = rot + (i * Math.PI) / n, r = i % 2 ? r1 : r0; return [Math.cos(a) * r, Math.sin(a) * r]; }).flat());
  const ngon = (n: number, r: number, c = ink, x = 0, y = 0) => poly(Array.from({ length: n }, (_, i) => { const a = ((i + 0.5) / n) * Math.PI * 2; return [x + Math.cos(a) * r, y + Math.sin(a) * r]; }).flat(), c);
  const rect = (x: number, y: number, w: number, h: number, c = ink) => { g.fillStyle = c; g.fillRect(x, y, w, h); g.fillStyle = ink; };
  switch (m) {
    case 'rings': disc(0, 0, 0.9); disc(0, 0, 0.6, ground); disc(0, 0, 0.3); break;
    case 'chili': P(); g.moveTo(0.55, -0.5); g.quadraticCurveTo(0.6, 0.8, -0.85, 0.6); g.quadraticCurveTo(0, 0.3, 0.1, -0.55); g.fill(); g.lineWidth = 0.14; line(0.32, -0.55, 0.3, -0.9); break;
    case 'pepper': disc(-0.1, 0.15, 0.55, ink, 0.7); line(0, -0.5, 0.35, -0.85); break;
    case 'star': star(5, 0.95, 0.42); break;
    case 'crown': poly([-0.8, 0.5, -0.9, -0.5, -0.4, 0, 0, -0.7, 0.4, 0, 0.9, -0.5, 0.8, 0.5]); rect(-0.8, 0.62, 1.6, 0.18); break;
    case 'bell': P(); g.moveTo(-0.75, 0.5); g.quadraticCurveTo(-0.5, 0.2, -0.5, -0.2); g.arc(0, -0.2, 0.5, Math.PI, 0); g.quadraticCurveTo(0.5, 0.2, 0.75, 0.5); g.fill(); disc(0, 0.7, 0.18); disc(0, -0.78, 0.12); break;
    case 'arrow': poly([-0.8, -0.25, 0.1, -0.25, 0.1, -0.7, 0.9, 0, 0.1, 0.7, 0.1, 0.25, -0.8, 0.25]); break;
    case 'leaf': P(); g.moveTo(-0.7, 0.7); g.quadraticCurveTo(-0.8, -0.8, 0.8, -0.8); g.quadraticCurveTo(0.8, 0.8, -0.7, 0.7); g.fill(); g.strokeStyle = ground; g.lineWidth = 0.09; line(-0.6, 0.6, 0.5, -0.5); break;
    case 'cup': poly([-0.5, -0.4, 0.5, -0.4, 0.35, 0.9, -0.35, 0.9]); rect(-0.6, -0.65, 1.2, 0.2); rect(-0.47, 0.05, 0.94, 0.1, ground); rect(-0.42, 0.35, 0.84, 0.1, ground); break;
    case 'bean': g.rotate(0.6); disc(0, 0, 0.58, ink, 0.9); g.strokeStyle = ground; g.lineWidth = 0.12; P(); g.moveTo(0, -0.85); g.bezierCurveTo(0.4, -0.3, -0.4, 0.3, 0, 0.85); g.stroke(); break;
    case 'donut': disc(0, 0, 0.9); disc(0, 0, 0.3, ground); g.strokeStyle = ground; g.lineWidth = 0.08; for (let i = 0; i < 8; i++) { const a = i * 0.8; line(Math.cos(a) * 0.55, Math.sin(a) * 0.55, Math.cos(a + 0.25) * 0.68, Math.sin(a + 0.25) * 0.68); } break;
    case 'pizza': poly([0, 0.9, -0.8, -0.6, 0, -0.85, 0.8, -0.6]); disc(-0.25, -0.35, 0.14, ground); disc(0.25, -0.3, 0.14, ground); disc(0, 0.2, 0.13, ground); break;
    case 'burger': P(); g.ellipse(0, -0.15, 0.85, 0.6, 0, Math.PI, 0); g.fill(); rect(-0.85, 0.02, 1.7, 0.25); rect(-0.8, 0.42, 1.6, 0.25); break;
    case 'drop': P(); g.moveTo(0, -0.95); g.quadraticCurveTo(0.7, -0.1, 0.62, 0.35); g.arc(0, 0.3, 0.62, 0.1, Math.PI - 0.1); g.quadraticCurveTo(-0.7, -0.1, 0, -0.95); g.fill(); break;
    case 'octagon': ngon(8, 0.95); rect(-0.35, -0.35, 0.7, 0.7, ground); break;
    case 'check': g.lineWidth = 0.32; line(-0.75, 0.05, -0.2, 0.65, 0.8, -0.7); break;
    case 'cross': rect(-0.3, -0.85, 0.6, 1.7); rect(-0.85, -0.3, 1.7, 0.6); break;
    case 'plus': ring(0, 0, 0.8); line(-0.42, 0, 0.42, 0); line(0, -0.42, 0, 0.42); break;
    case 'heart': P(); g.moveTo(0, 0.85); g.bezierCurveTo(-1.4, -0.1, -0.6, -1.2, 0, -0.4); g.bezierCurveTo(0.6, -1.2, 1.4, -0.1, 0, 0.85); g.fill(); break;
    case 'sun': star(12, 0.95, 0.55); disc(0, 0, 0.4, ground); break;
    case 'wave': for (const y of [-0.45, 0, 0.45]) { P(); g.moveTo(-0.85, y); g.bezierCurveTo(-0.4, y - 0.45, -0.2, y + 0.45, 0, y); g.bezierCurveTo(0.2, y - 0.45, 0.4, y - 0.4, 0.85, y); g.stroke(); } break;
    case 'shield': P(); g.moveTo(-0.75, -0.85); g.lineTo(0.75, -0.85); g.quadraticCurveTo(0.8, 0.5, 0, 0.95); g.quadraticCurveTo(-0.8, 0.5, -0.75, -0.85); g.fill(); poly([-0.45, -0.3, 0, 0, 0.45, -0.3, 0.45, 0, 0, 0.3, -0.45, 0], ground); break;
    case 'clover': disc(0, -0.4, 0.4); disc(-0.42, 0.2, 0.4); disc(0.42, 0.2, 0.4); line(0, 0, 0.1, 0.95); break;
    case 'bird': disc(-0.05, 0.15, 0.65, ink, 0.5); disc(0.4, -0.4, 0.32); poly([0.65, -0.5, 0.98, -0.35, 0.65, -0.25]); disc(0.48, -0.45, 0.07, ground); poly([-0.5, -0.1, -0.95, -0.6, -0.7, 0.3]); disc(0.3, -0.75, 0.14); disc(0.5, -0.75, 0.12); break;
    case 'flame': P(); g.moveTo(0, 0.95); g.bezierCurveTo(-1, 0.9, -0.8, -0.1, -0.35, -0.5); g.lineTo(-0.25, -0.15); g.quadraticCurveTo(-0.2, -0.7, 0.15, -1); g.bezierCurveTo(0.5, -0.4, 1.2, 0.8, 0, 0.95); g.fill(); disc(0, 0.45, 0.25, ground, 0.32); break;
    case 'paw': disc(0, 0.35, 0.5, ink, 0.42); for (const [x, y] of [[-0.65, -0.15], [-0.25, -0.55], [0.25, -0.55], [0.65, -0.15]]) disc(x, y, 0.2, ink, 0.24); break;
    case 'egg': disc(0, 0.05, 0.68, ink, 0.9); g.strokeStyle = ground; g.lineWidth = 0.12; line(-0.7, 0, -0.35, -0.25, 0, 0.1, 0.35, -0.25, 0.7, 0); break;
    case 'spoon': disc(0, -0.4, 0.4, ink, 0.55); rect(-0.1, 0, 0.2, 0.98); break;
    case 'cone': poly([-0.5, 0, 0.5, 0, 0, 1]); disc(0, -0.35, 0.55); disc(0.05, -0.88, 0.14); break;
    case 'bowl': P(); g.arc(0, 0.1, 0.85, 0, Math.PI); g.fill(); g.lineWidth = 0.1; line(0.1, -0.05, 0.7, -0.9); line(0.3, -0.05, 0.95, -0.75); ring(-0.4, -0.4, 0.18, 1.5, 4.7); ring(-0.05, -0.45, 0.18, 1.5, 4.7); break;
    case 'brush': g.lineWidth = 0.24; ring(0, 0, 0.72, 0.3, 5.9); g.lineWidth = 0.16; line(-0.3, -0.2, 0.35, -0.28); line(0, -0.45, -0.05, 0.45); break;
    case 'block': rect(-0.5, -0.9, 1, 0.4); rect(-0.22, -0.6, 0.44, 1.2); rect(-0.5, 0.5, 1, 0.4); break;
    case 'tiles': g.rotate(Math.PI / 4); rect(-0.65, -0.65, 1.3, 0.6); rect(-0.65, 0.05, 1.3, 0.6); disc(0, -0.35, 0.13, ground); disc(-0.32, 0.35, 0.12, ground); disc(0.32, 0.35, 0.12, ground); break;
    case 'cookie': disc(0, 0, 0.9); for (const [x, y] of [[-0.4, -0.3], [0.3, -0.45], [0.05, 0.05], [-0.35, 0.4], [0.45, 0.25]]) disc(x, y, 0.13, ground); break;
    case 'hat': disc(0, 0.4, 0.98, ink, 0.25); poly([-0.5, 0.35, -0.4, -0.6, 0, -0.4, 0.4, -0.6, 0.5, 0.35]); break;
    case 'gem': poly([-0.9, -0.25, -0.5, -0.7, 0.5, -0.7, 0.9, -0.25, 0, 0.9]); rect(-0.9, -0.32, 1.8, 0.1, ground); break;
    case 'orb': disc(0, 0, 0.9); g.strokeStyle = ground; g.lineWidth = 0.1; for (const y of [-0.45, -0.1, 0.25]) { P(); g.ellipse(0, y, 0.85 - Math.abs(y) * 0.4, 0.12, 0, 0, Math.PI); g.stroke(); } break;
    case 'bolt': poly([0.25, -1, -0.6, 0.15, -0.05, 0.15, -0.25, 1, 0.6, -0.2, 0.05, -0.2]); break;
    case 'house': poly([0, -0.9, 0.95, 0, 0.65, 0, 0.65, 0.85, -0.65, 0.85, -0.65, 0, -0.95, 0]); rect(-0.2, 0.3, 0.4, 0.56, ground); break;
    case 'fish': disc(-0.15, 0, 0.65, ink, 0.45); poly([0.35, 0, 0.95, -0.5, 0.95, 0.5]); disc(-0.45, -0.1, 0.1, ground); break;
    case 'antler': disc(0, 0.3, 0.3, ink, 0.5); g.lineWidth = 0.13; for (const s of [-1, 1]) { line(s * 0.15, 0, s * 0.6, -0.4, s * 0.75, -0.95); line(s * 0.45, -0.27, s * 0.35, -0.8); } break;
    case 'bread': g.rotate(-0.3); disc(0, 0, 0.95, ink, 0.5); g.strokeStyle = ground; g.lineWidth = 0.1; for (const x of [-0.4, 0, 0.4]) line(x, -0.25, x + 0.15, 0.2); break;
    default: { const never: never = m; return never; }
  }
}

function mark(g: G, m: Mark, x: number, y: number, r: number, ink: number, ground: number) {
  g.save(); g.translate(x, y); g.scale(r, r); emblem(g, m, css(ink), css(ground)); g.restore();
}
const fill = (g: G, c: number | string, x: number, y: number, w: number, h: number) => { g.fillStyle = typeof c === 'number' ? css(c) : c; g.fillRect(x, y, w, h); };
const dot = (g: G, c: number | string, x: number, y: number, r: number, ry = r) => { g.fillStyle = typeof c === 'number' ? css(c) : c; g.beginPath(); g.ellipse(x, y, r, ry, 0, 0, 7); g.fill(); };
function say(g: G, s: string, x: number, y: number, w: number, size: number, c: number, font = '900 {s}px Impact, "Arial Black", Arial, sans-serif') {
  g.font = font.replace('{s}', '50');
  const k = Math.min(size, (w / Math.max(1, g.measureText(s).width)) * 50);
  g.font = font.replace('{s}', String(Math.floor(k)));
  g.fillStyle = css(c); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s, x, y);
}

const FOOD: Record<string, [number, number, number]> = {
  bowl: [0xe8d8a0, 0x4a8a2a, 0x8a4a2a], noodle: [0xf0d070, 0xc8402a, 0x5a9a3a], sub: [0xd8a050, 0x5aa040, 0xc8402a], burger: [0xd89040, 0x6a3a20, 0xf0c020], chicken: [0xc8782a, 0xe8a840, 0xc8302a],
  donut: [0xf08ab0, 0x6a3a20, 0xfff0f0], egg: [0xfafafa, 0xf8b010, 0xc84a2a], cone: [0xf8a0c0, 0xd8a050, 0xffffff], pizza: [0xf0c040, 0xc03020, 0xc88840], cookie: [0xc88a48, 0x5a3020, 0xf0d8c0],
  cup: [0xf4f0e8, 0x7a4a2a, 0xc8a080], boba: [0xd8b090, 0x2a1a14, 0xf0a0c0],
};
function dish(g: G, kind: string, x: number, y: number, r: number, n = 0) {
  const [a, b, c] = FOOD[kind] ?? FOOD.bowl;
  if (kind === 'cup' || kind === 'boba') {
    g.fillStyle = css(kind === 'cup' ? (n % 2 ? a : c) : n === 1 ? c : n === 2 ? 0xa8d080 : a); g.beginPath(); g.moveTo(x - r * 0.55, y - r * 0.6); g.lineTo(x + r * 0.55, y - r * 0.6); g.lineTo(x + r * 0.4, y + r); g.lineTo(x - r * 0.4, y + r); g.fill();
    fill(g, kind === 'cup' ? b : 0xffffff, x - r * 0.5, y - r * 0.05, r, kind === 'cup' ? r * 0.4 : 2); fill(g, 0xffffff, x - r * 0.62, y - r * 0.75, r * 1.24, r * 0.18);
    if (kind === 'boba') { fill(g, 0xe84a5a, x, y - r * 1.2, r * 0.14, r * 0.6); for (let i = 0; i < 5; i++) dot(g, b, x + (i - 2) * r * 0.15, y + r * (0.8 - (i % 2) * 0.2), r * 0.09); }
  } else if (kind === 'bowl' || kind === 'noodle') {
    dot(g, 0xffffff, x, y, r); dot(g, kind === 'noodle' ? 0xd8782a : a, x, y, r * 0.82);
    if (kind === 'noodle') { g.strokeStyle = css(a); g.lineWidth = r * 0.1; for (let i = 0; i < 5; i++) { g.beginPath(); g.arc(x, y, r * (0.2 + i * 0.12), i, i + 4); g.stroke(); } dot(g, c, x + r * 0.3, y - r * 0.2, r * 0.2); }
    else for (let i = 0; i < 6; i++) dot(g, [b, c, 0xe8c030, 0xc83a2a][(i + n) % 4], x + Math.cos(i * 1.05) * r * 0.45, y + Math.sin(i * 1.05) * r * 0.45, r * 0.24);
  } else if (kind === 'burger') {
    g.fillStyle = css(a); g.beginPath(); g.ellipse(x, y, r, r * 0.75, 0, Math.PI, 0); g.fill();
    fill(g, 0x5aa040, x - r, y, r * 2, r * 0.14); fill(g, b, x - r * 0.95, y + r * 0.14, r * 1.9, r * 0.25); fill(g, c, x - r * 0.8, y + r * 0.14, r * 1.6, r * 0.08); fill(g, a, x - r * 0.9, y + r * 0.42, r * 1.8, r * 0.28);
  } else if (kind === 'sub') {
    dot(g, a, x, y - r * 0.15, r * 1.15, r * 0.32); fill(g, b, x - r * 1.05, y, r * 2.1, r * 0.16); fill(g, c, x - r, y + r * 0.14, r * 2, r * 0.14); dot(g, a, x, y + r * 0.4, r * 1.1, r * 0.2);
  } else if (kind === 'cone') {
    g.fillStyle = css(b); g.beginPath(); g.moveTo(x - r * 0.5, y); g.lineTo(x + r * 0.5, y); g.lineTo(x, y + r * 1.1); g.fill(); dot(g, [a, 0xa8e0c0, 0xfff0d0][n % 3], x, y - r * 0.3, r * 0.58);
  } else if (kind === 'chicken') {
    for (let i = -1; i <= 1; i++) { dot(g, a, x + i * r * 0.5, y + (i % 2) * r * 0.15, r * 0.3, r * 0.7); dot(g, b, x + i * r * 0.5 - r * 0.08, y - r * 0.1, r * 0.1, r * 0.4); }
  } else if (kind === 'donut') { dot(g, 0xc88a48, x, y, r); dot(g, [a, b, c][n % 3], x, y, r * 0.85); dot(g, 0xa8703a, x, y, r * 0.3); }
  else if (kind === 'pizza') { dot(g, c, x, y, r); dot(g, a, x, y, r * 0.85); for (let i = 0; i < 7; i++) dot(g, b, x + Math.cos(i) * r * 0.5, y + Math.sin(i) * r * 0.5, r * 0.15); }
  else { dot(g, a, x, y, r, r * 0.9); for (let i = 0; i < (kind === 'egg' ? 1 : 5); i++) dot(g, b, x + (kind === 'egg' ? 0 : Math.cos(i * 1.3) * r * 0.45), y + (kind === 'egg' ? 0 : Math.sin(i * 1.3) * r * 0.45), r * (kind === 'egg' ? 0.42 : 0.13)); }
}

export type ArtKind = 'badge' | 'wide' | 'round' | 'menu' | 'tv' | 'tv2' | 'stock' | 'neon' | 'food' | 'frames' | 'sign' | 'postcard';

export function badgeColours(b: Brand): [number, number] {
  return b.badge ?? [b.c[0], Math.abs(luma(b.c[0]) - luma(b.c[1])) > 0.12 ? b.c[1] : inkOn(b.c[0], b.c[1])];
}

export function art(atlas: Canvas, b: Brand, kind: ArtKind, o: { text?: string; ground?: number; ink?: number; scale?: number } = {}): UV {
  const [bg0, fg0] = badgeColours(b), bg = o.ground ?? bg0, fg = o.ink ?? (o.ground !== undefined ? inkOn(o.ground, bg0) : fg0);
  const size: Record<ArtKind, [number, number]> = { badge: [160, 160], round: [160, 160], wide: [420, 140], menu: [420, 140], tv: [160, 90], tv2: [160, 90], stock: [384, 192], neon: [360, 120], food: [320, 200], frames: [360, 200], sign: [256, 72], postcard: [480, 200] };
  const k = o.scale ?? 1, [W, H] = size[kind];
  const key = kind === 'tv' || kind === 'tv2' ? `B|${kind}` : `B|${b.id}|${kind}|${o.text ?? ''}|${bg}|${fg}`;
  const phrase = o.text ?? b.say ?? '';
  const diet = b.menu?.[1] ?? 'bowl';
  return atlas.add(key, Math.round(W * k), Math.round(H * k), (g, w0, h0) => {
    g.scale(w0 / W, h0 / H);
    const w = W, h = H, R = makeRng(11, key);
    fill(g, bg, -6, -6, w + 12, h + 12);
    switch (kind) {
      case 'badge': mark(g, b.m, w / 2, h / 2, w * 0.38, fg, bg); break;
      case 'round': dot(g, fg, w / 2, h / 2, w * 0.49); dot(g, bg, w / 2, h / 2, w * 0.43); mark(g, b.m, w / 2, h / 2, w * 0.29, fg, bg); break;
      case 'wide': {
        const ws = phrase.split(' ');
        let rows = [phrase];
        if (phrase.length > 13 && ws.length > 1) { let i = 1; while (i < ws.length - 1 && ws.slice(0, i).join(' ').length < phrase.length / 2 - 2) i++; rows = [ws.slice(0, i).join(' '), ws.slice(i).join(' ')]; }
        mark(g, b.m, 62, h / 2, 44, fg, bg);
        rows.forEach((r, i) => say(g, r, 265, rows.length === 1 ? h / 2 + 3 : 46 + i * 52, 290, rows.length === 1 ? 80 : 54, fg));
        break;
      }
      case 'neon': {
        g.shadowColor = css(fg); g.shadowBlur = 14;
        g.strokeStyle = css(fg); g.lineWidth = 5; g.beginPath(); g.roundRect(10, 10, w - 20, h - 20, 26); g.stroke();
        for (let i = 0; i < 2; i++) say(g, phrase, w / 2, h / 2 + 3, w - 60, 62, i ? 0xfff4f0 : fg, 'italic 800 {s}px Georgia, serif');
        g.shadowBlur = 0;
        break;
      }
      case 'postcard': {
        say(g, 'Greetings from', w / 2, 38, 300, 40, 0xf6eeda, 'italic 700 {s}px Georgia, serif');
        const cols = [0xe8604a, 0xf2c84a, 0x5ab8a0, 0x6aa8e0, 0xf09a40, 0xe8e0c8];
        [...phrase].forEach((ch, i) => { const x = ((i + 0.5) / phrase.length) * w; say(g, ch, x + 6, 132, w / phrase.length, 130, 0x140e0e); say(g, ch, x, 126, w / phrase.length, 130, cols[i % 6]); });
        break;
      }
      case 'sign': say(g, phrase, w / 2, h / 2 + 2, w - 24, 42, fg, '700 {s}px Helvetica, Arial, sans-serif'); break;
      case 'menu': {
        const n = 3, cw = w / n;
        for (let i = 0; i < n; i++) {
          const c0 = i === 1 ? bg0 : bg, t = inkOn(c0, fg0);
          fill(g, c0, i * cw, -6, cw, h + 12); fill(g, t, i * cw + 12, 12, cw * 0.55, 9);
          dish(g, diet, i * cw + (i % 2 ? 100 : 42), 76, 28, i);
          for (let j = 0; j < 6; j++) fill(g, t, i * cw + (i % 2 ? 12 : 80), 46 + j * 13, 26 + R() * 22, 4);
          fill(g, 0x111111, (i + 1) * cw - 2, 0, 4, h);
        }
        break;
      }
      case 'tv': case 'tv2': {
        fill(g, kind === 'tv' ? 0x2f7a38 : 0xc89050, 0, 0, w, h); fill(g, 0x30344a, 0, 0, w, 16);
        for (let i = 0; i < 9; i++) fill(g, 'rgba(255,255,255,.7)', 8 + i * (kind === 'tv' ? 18 : 150), 16, 2, h);
        if (kind === 'tv2') { g.strokeStyle = '#fff'; g.lineWidth = 3; g.beginPath(); g.arc(80, 54, 16, 0, 7); g.stroke(); }
        for (let i = 0; i < 12; i++) dot(g, i % 2 ? 0xf07020 : 0x18306a, 20 + R() * 120, 24 + R() * 50, 4);
        fill(g, 0x13294b, 30, h - 12, 100, 9); fill(g, 0xe84a27, 30, h - 12, 30, 9);
        break;
      }
      case 'food': {
        for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) { const x = (i * w) / 3, y = (j * h) / 2; fill(g, [0xf4ead8, 0x3a2c26, 0xe8c890][(i + j) % 3], x + 4, y + 4, w / 3 - 8, h / 2 - 8); dish(g, diet, x + w / 6, y + h / 4, 30, i + j); }
        break;
      }
      case 'frames': {
        const cols = [b.c[0], b.c[1], 0x8a7a64, 0x5a6a78, 0xc8b898, 0x3a4048, 0xa86a48];
        for (let y = 4; y < h - 30;) {
          const rh = Math.min(h - y - 4, 44 + R() * 30);
          for (let x = 4 + R() * 8; x < w - 30;) {
            const fw = Math.min(w - x - 4, 36 + R() * 44), fh = rh - 6 - R() * 10, top = y + (rh - fh) / 2, mat = R() < 0.5 ? 0xece6d8 : [0x2a201a, 0x8a6a3a, 0x1a1a1a][Math.floor(R() * 3)];
            fill(g, 0x1e1814, x, top, fw, fh); fill(g, mat, x + 2, top + 2, fw - 4, fh - 4);
            const c = cols[Math.floor(R() * cols.length)], ix = x + 6, iy = top + 6, iw = fw - 12, ih = fh - 12;
            fill(g, c, ix, iy, iw, ih);
            const kind = R();
            if (kind < 0.35) { fill(g, 'rgba(20,30,20,.4)', ix, iy + ih * 0.6, iw, ih * 0.4); dot(g, 0xe8d8b0, ix + iw * 0.7, iy + ih * 0.3, ih * 0.12); }
            else if (kind < 0.7) for (let i = 0; i < 3; i++) { const px = ix + iw * (0.22 + i * 0.28); dot(g, 0xc8a080, px, iy + ih * 0.42, iw * 0.08); fill(g, i % 2 ? 0x262a34 : 0xd8d0c0, px - iw * 0.12, iy + ih * 0.58, iw * 0.24, ih * 0.42); }
            else { fill(g, inkOn(c, 0x2a2a2a), ix + 4, iy + 5, iw - 8, ih * 0.18); for (let i = 0; i < 3; i++) fill(g, 'rgba(0,0,0,.35)', ix + 5, iy + ih * (0.45 + i * 0.15), iw - 10 - i * 4, 2); }
            x += fw + 5 + R() * 5;
          }
          y += rh;
        }
        break;
      }
      case 'stock': {
        const cols = b.stock ?? [0xd83a2a, 0xf2b81c, 0x2a6ac0, 0x3a9a4a, 0xee7a20, 0xf0e8d8];
        fill(g, bg, -6, -6, w + 12, h + 12);
        const rows = 4, rh = h / rows;
        for (let j = 0; j < rows; j++) {
          fill(g, 'rgba(0,0,0,.28)', 0, j * rh, w, rh);
          for (let x = 0; x < w;) {
            const c = cols[Math.floor(R() * cols.length)], pw = 10 + R() * 14, ph = rh * (0.5 + R() * 0.35), n = 2 + Math.floor(R() * 4);
            for (let i = 0; i < n && x < w; i++, x += pw) { const y = (j + 1) * rh - 5 - ph; fill(g, c, x + 1, y, pw - 2, ph); fill(g, 'rgba(255,255,255,.6)', x + 3, y + ph * 0.3, pw - 6, ph * 0.22); fill(g, 'rgba(0,0,0,.2)', x + pw - 4, y, 3, ph); }
          }
          fill(g, bg, 0, (j + 1) * rh - 5, w, 5);
          for (let x = 6; x < w; x += 40) fill(g, fg, x, (j + 1) * rh - 4, 10, 3);
        }
        break;
      }
      default: { const never: never = kind; return never; }
    }
  });
}

export function mural(atlas: Canvas, b: Brand, ground: number, scale = 1): UV {
  const W = 480, H = 280;
  return atlas.add(`B|${b.id}|mural`, Math.round(W * scale), Math.round(H * scale), (g, w0, h0) => {
    g.scale(w0 / W, h0 / H);
    const R = makeRng(5, b.id), cols = [b.c[0], b.c[1], 0xf2b830, 0x3a9ac8, 0x6aa848, 0xe8603a];
    fill(g, ground, -8, -8, W + 16, H + 16);
    if (b.m === 'flame' || b.m === 'bolt' || b.m === 'bell') {
      for (let i = 0; i < 26; i++) { fill(g, cols[i % 6], R() * W - 20, R() * H - 20, 20 + R() * 90, 10 + R() * 50); }
      dot(g, 0xf07a20, W * 0.68, H * 0.5, 105); g.strokeStyle = '#1a1a1a'; g.lineWidth = 8; g.beginPath(); g.arc(W * 0.68, H * 0.5, 105, 0, 7); g.moveTo(W * 0.68 - 105, H / 2); g.lineTo(W * 0.68 + 105, H / 2); g.moveTo(W * 0.68, H / 2 - 105); g.lineTo(W * 0.68, H / 2 + 105); g.stroke();
      dot(g, 0x1a1a1a, W * 0.25, H * 0.5, 92); mark(g, b.m, W * 0.25, H * 0.5, 68, b.c[1] === 0xffffff ? b.c[0] : b.c[1], 0x1a1a1a);
    } else if (b.id === 'panda-express') {
      fill(g, 0x7a1a24, -8, -8, W + 16, H + 16);
      g.lineCap = 'round';
      for (const [lw, c] of [[54, 0xe8a830], [30, 0xd83a2a], [10, 0xffe090]] as const) { g.strokeStyle = css(c); g.lineWidth = lw; g.beginPath(); for (let x = 20; x <= W - 40; x += 10) g.lineTo(x, H / 2 + Math.sin(x / 55) * 70); g.stroke(); }
      dot(g, 0xe8a830, W - 60, H / 2 + 40, 44); dot(g, 0x1a1a1a, W - 50, H / 2 + 30, 8);
    } else {
      dot(g, 0xf4a030, W * 0.7, H * 0.42, 70);
      for (let k = 0; k < 3; k++) { g.fillStyle = css([0x8ab060, 0x5a9048, 0x3a6a48][k]); g.beginPath(); g.moveTo(-8, H + 8); for (let x = -8; x <= W + 20; x += 20) g.lineTo(x, H * (0.55 + k * 0.14) + Math.sin(x / 70 + k * 2) * 18); g.lineTo(W + 20, H + 8); g.fill(); }
      for (let i = 0; i < 7; i++) { const x = 30 + i * 68 + R() * 20, y = H * 0.62 + R() * 50; fill(g, 0x2e5a2a, x - 2, y, 5, H); for (let p = 0; p < 10; p++) dot(g, 0xf6c020, x + Math.cos(p * 0.63) * 18, y + Math.sin(p * 0.63) * 18, 10); dot(g, 0x6a3a1a, x, y, 13); }
      mark(g, b.m, W * 0.22, H * 0.27, 50, inkOn(ground, b.c[0]), ground);
    }
  });
}
