import type { Channel, Slot } from './format.ts';

interface Garment { slot: Slot; name: string; tags: readonly string[]; palette?: readonly string[] }

const said = (p: Garment) => `${p.name.toLowerCase()} ${p.tags.join(' ')}`;
const isShorts = (p: Garment) => p.slot === 'bottom' && /shorts|jorts|bermuda/.test(said(p));
const isWarm = (p: Garment) => (p.slot === 'top' || p.slot === 'outer')
  && /sweater|jumper|pullover|cardigan|knit|turtleneck|rollneck|fleece|jacket|coat|parka|puffer|blazer|anorak|bomber/.test(said(p));
const isDressy = (p: Garment) => p.slot === 'shoes' && /oxford|brogue|derby|dress|heel|pump|boot|chelsea/.test(said(p));
const isKnit = (p: Garment) => p.slot === 'top' && /sweater|jumper|pullover|sweatshirt|turtleneck/.test(said(p));
const isCardigan = (p: Garment) => p.slot === 'outer' && /cardigan/.test(said(p));
const odd = (a: Garment, b: Garment) => (isShorts(a) && (isWarm(b) || isDressy(b))) || (isKnit(a) && isCardigan(b));
const isDenim = (p: Garment) => /jean|denim|jorts/.test(said(p));

export const mismatch = (a: Garment, b: Garment) => odd(a, b) || odd(b, a);

export const sportswear = (p: Garment) => p.slot === 'top' && (/sport|jersey|tank|running|athletic|gym/.test(p.name.toLowerCase()) || (p.tags.length === 1 && p.tags[0] === 'sport'));
export const plainTee = (p: Garment) => p.slot === 'top' && /(^|_)(tee|t_?shirt|tank)(_|$)/.test(p.name.toLowerCase()) && !/stripe|print|graphic/.test(p.name.toLowerCase());

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const rgbOf = (c: string) => { const n = parseInt(c.slice(1), 16); return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; };
const hex = (rgb: number[]) => `#${rgb.map((v) => Math.round(clamp(v, 0, 1) * 255).toString(16).padStart(2, '0')).join('')}`;
const luma = ([r, g, b]: number[]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

export function read(c: string) {
  const rgb = rgbOf(c), [r, g, b] = rgb, hi = Math.max(r, g, b), lo = Math.min(r, g, b), d = hi - lo;
  const h = !d ? 0 : hi === r ? ((g - b) / d + 6) % 6 : hi === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: h * 60, c: d, l: luma(rgb) };
}
function make(h: number, c: number, l: number) {
  const k = (n: number) => (n + h / 30) % 12, pure = [0, 8, 4].map((n) => 0.5 - 0.5 * clamp(Math.min(k(n) - 3, 9 - k(n)), -1, 1));
  const mid = luma(pure);
  let rgb = pure.map((v) => l + (v - mid) * c);
  const over = Math.max(...rgb) - 1, under = -Math.min(...rgb);
  if (over > 0 || under > 0) {
    const f = Math.min(over > 0 ? (1 - l) / (Math.max(...rgb) - l) : 1, under > 0 ? l / (l - Math.min(...rgb)) : 1);
    rgb = rgb.map((v) => l + (v - l) * f);
  }
  return hex(rgb);
}
const ease = (v: number, knee: number, most: number) => (v <= knee ? v : knee + (most - knee) * (1 - Math.exp(-(v - knee) / (most - knee))));

export function garmentColour(c: string, p: Garment | undefined, ch: Channel): string {
  const t = read(c);
  let { h, c: k, l } = t;
  if (p && isDenim(p)) {
    l = clamp(ease(l, 0.22, 0.36), 0.14, 0.36);
    if (k < 0.06) k = Math.min(k, 0.03);
    else { h = clamp(h, 212, 222); k = clamp(k, 0.08, 0.15); }
  } else if (ch === 'bottom') {
    l = clamp(ease(l, 0.5, 0.62), 0.13, 0.62);
    k = ease(k, 0.16, 0.26);
  } else if (ch === 'outer' || p?.slot === 'acc') {
    l = clamp(ease(l, 0.6, 0.75), 0.13, 0.75);
    k = ease(k, 0.25, 0.42);
  } else if (p?.palette?.length && /print|graphic|stripe/.test(p.name.toLowerCase())) {
    const ls = p.palette.map((x) => read(x).l);
    l = clamp(l, Math.min(...ls) - 0.05, Math.max(...ls) + 0.03);
    k = ease(k, 0.15, 0.3);
  } else {
    l = clamp(l, 0.13, 0.9);
    k = ease(k, 0.45, 0.72);
  }
  return h === t.h && k === t.c && l === t.l ? c : make(h, k, l);
}

export function schoolColour(c: string) {
  const { h, c: k, l } = read(c);
  return (h >= 8 && h <= 32 && k > 0.5 && l > 0.3 && l < 0.65) || (h >= 205 && h <= 230 && k > 0.15 && l < 0.35);
}
export const schoolWear = (p: Garment) => p.slot === 'top' && p.tags.includes('illini');

type HairKind = 'black' | 'dark' | 'brown' | 'light' | 'blond' | 'red' | 'grey';
function hairKind(c: string): HairKind {
  const { h, c: k, l } = read(c), [r, g, b] = rgbOf(c);
  if (k < 0.08 && l > 0.28) return 'grey';
  if (k > 0.2 && (h < 20 || h > 340) && r - g > 0.2 && g - b < r - g) return 'red';
  return l < 0.12 ? 'black' : l < 0.18 ? 'dark' : l < 0.27 ? 'brown' : l < 0.38 ? 'light' : 'blond';
}
const HAIR: Record<Exclude<HairKind, 'grey'>, [number, number]> = {
  black: [0.16, 0.7], dark: [0.3, 0.25], brown: [0.3, 0.05], light: [0.14, 0.005], blond: [0.08, 0], red: [0.02, 0],
};
export const isGrey = (c: string) => hairKind(c) === 'grey';

export function hairWeights(list: readonly string[], depth: number) {
  const kinds = list.map(hairKind), n = new Map<HairKind, number>();
  for (const k of kinds) n.set(k, (n.get(k) ?? 0) + 1);
  return kinds.map((k) => {
    if (k === 'grey') return 0;
    const [a, b] = HAIR[k], w = a * (1 - depth) ** 2 + b * depth + (k === 'brown' ? 0.1 * depth * (1 - depth) * 4 : 0);
    return w / n.get(k)!;
  });
}

export function hairColour(c: string, u = 0.5): string {
  const t = read(c), kind = hairKind(c);
  if (kind === 'grey') return make(32, 0.05, clamp(0.34 + (t.l - 0.3) * 0.25 + (u - 0.5) * 0.12, 0.34, 0.5));
  if (kind === 'red') return make(clamp(t.h > 180 ? 0 : t.h, 14, 22), Math.min(t.c, 0.2), Math.min(t.l, 0.26));
  if (kind === 'blond') return make(clamp(t.h, 28, 40), Math.min(t.c, 0.24), ease(t.l, 0.42, 0.55));
  return c;
}
