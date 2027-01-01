export type Rng = () => number;

export function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

export function mulberry(seed: number): Rng {
  let h = seed | 0;
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const pick = <T>(r: Rng, a: readonly T[]): T => a[Math.min(a.length - 1, Math.floor(r() * a.length))];
export const range = (r: Rng, a: number, b: number) => a + (b - a) * r();
export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

const NAMED: Record<string, string> = {
  white: '#f4f2ec', black: '#16171a', red: '#c8202a', blue: '#1f4fa0', green: '#1f7a45', yellow: '#f2c21b', orange: '#e8701a',
  purple: '#6a2c91', pink: '#e46a9a', brown: '#6b4429', gray: '#808285', grey: '#808285', navy: '#14284b', gold: '#c9a24a',
  silver: '#b8bcc0', teal: '#13807c', maroon: '#6e1a24', cream: '#efe4c8', beige: '#d8c8a8', tan: '#b89870', burgundy: '#6d1a2c',
  'dark green': '#17452c', 'dark blue': '#14284b', 'light blue': '#7fb6e0', cyan: '#19b5d8', magenta: '#d6249f', bronze: '#8c6a3c',
};

export function parseColor(c: unknown): string | undefined {
  if (typeof c === 'number' && Number.isFinite(c)) return `#${(c & 0xffffff).toString(16).padStart(6, '0')}`;
  if (typeof c !== 'string') return undefined;
  const s = c.trim().toLowerCase();
  if (NAMED[s]) return NAMED[s];
  let m = /^#?([0-9a-f]{6})([0-9a-f]{2})?$/.exec(s) ?? /^0x([0-9a-f]{6})$/.exec(s);
  if (m && (s[0] === '#' || s.startsWith('0x') || /\d/.test(s))) return `#${m[1]}`;
  m = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(s);
  if (m) return `#${m[1]}${m[1]}${m[2]}${m[2]}${m[3]}${m[3]}`;
  m = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/.exec(s);
  if (m) return toHex([+m[1], +m[2], +m[3]]);
  return undefined;
}

export type RGB = [number, number, number];
export const rgb = (hex: string): RGB => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
export const toHex = (c: RGB) => `#${c.map((v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('')}`;
export const mixHex = (a: string, b: string, t: number) => {
  const A = rgb(a), B = rgb(b);
  return toHex([lerp(A[0], B[0], t), lerp(A[1], B[1], t), lerp(A[2], B[2], t)]);
};
export const shade = (a: string, t: number) => (t < 0 ? mixHex(a, '#000000', -t) : mixHex(a, '#ffffff', t));
export function luma(hex: string) {
  const [r, g, b] = rgb(hex).map((v) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrast(a: string, b: string) {
  const A = luma(a), B = luma(b);
  return (Math.max(A, B) + 0.05) / (Math.min(A, B) + 0.05);
}
export const readableOn = (bg: string) => (luma(bg) > 0.32 ? '#1a1b1e' : '#f7f4ec');
export function rgba(hex: string, a: number) { const [r, g, b] = rgb(hex); return `rgba(${r},${g},${b},${a})`; }
export function linear(hex: string): RGB {
  return rgb(hex).map((v) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }) as RGB;
}

export function lazy<T extends object, K extends keyof T>(o: T, key: K, make: () => T[K]) {
  const set = (value: T[K]) => { Object.defineProperty(o, key, { value, writable: true, enumerable: true, configurable: true }); return value; };
  Object.defineProperty(o, key, { enumerable: true, configurable: true, get: () => { set(undefined as T[K]); return set(make()); }, set });
}

export function settled<T extends object, K extends keyof T>(o: T, key: K, make: () => T[K]) {
  let depth = 0;
  const set = (value: T[K]) => { Object.defineProperty(o, key, { value, writable: true, enumerable: true, configurable: true }); return value; };
  Object.defineProperty(o, key, { enumerable: true, configurable: true, set, get: () => {
    if (depth > 1) return undefined;
    depth++;
    try { return set(make()); } finally { depth--; }
  } });
}
