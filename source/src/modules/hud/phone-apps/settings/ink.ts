
export type RGBA = [number, number, number, number];
export type Ink = 'light' | 'dark';

const NAMED: Record<string, RGBA> = {
  transparent: [0, 0, 0, 0], white: [255, 255, 255, 1], black: [0, 0, 0, 1], red: [255, 0, 0, 1], green: [0, 128, 0, 1],
  blue: [0, 0, 255, 1], gray: [128, 128, 128, 1], grey: [128, 128, 128, 1], orange: [255, 165, 0, 1], yellow: [255, 255, 0, 1],
  navy: [0, 0, 128, 1], purple: [128, 0, 128, 1], pink: [255, 192, 203, 1], teal: [0, 128, 128, 1], silver: [192, 192, 192, 1],
};

const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const num = (s: string | undefined, full: number, d = 0) => {
  if (s === undefined || s === '') return d;
  if (s === 'none') return 0;
  const v = parseFloat(s);
  return Number.isFinite(v) ? (s.endsWith('%') ? (v / 100) * full : v) : d;
};
const gamma = (v: number) => { v = clamp(v); return 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055); };

function oklab(L: number, a: number, b: number, alpha: number): RGBA {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [gamma(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s), gamma(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s), gamma(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s), alpha];
}

function hsl(h: number, s: number, l: number, alpha: number): RGBA {
  const k = (n: number) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
  const f = (n: number) => 255 * (l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1)));
  return [f(0), f(8), f(4), alpha];
}

export function parseColor(input: string): RGBA | null {
  const s = input.trim().toLowerCase();
  if (Object.hasOwn(NAMED, s)) return [...NAMED[s]];
  if (s[0] === '#') {
    let x = s.slice(1);
    if (!/^([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.test(x)) return null;
    if (x.length < 6) x = [...x].map((c) => c + c).join('');
    const n = (i: number) => parseInt(x.slice(i, i + 2), 16);
    return [n(0), n(2), n(4), x.length === 8 ? n(6) / 255 : 1];
  }
  const m = /^([a-z-]+)\((.*)\)$/.exec(s);
  if (!m) return null;
  const p = m[2].split(/[\s,/]+/).filter(Boolean), a = clamp(num(p[3], 1, 1));
  switch (m[1]) {
    case 'rgb': case 'rgba': return [clamp(num(p[0], 255), 0, 255), clamp(num(p[1], 255), 0, 255), clamp(num(p[2], 255), 0, 255), a];
    case 'hsl': case 'hsla': return hsl(((num(p[0], 360) % 360) + 360) % 360, clamp(num(p[1], 1)), clamp(num(p[2], 1)), a);
    case 'oklab': return oklab(num(p[0], 1), num(p[1], 0.4), num(p[2], 0.4), a);
    case 'oklch': { const c = num(p[1], 0.4), h = (num(p[2], 360) * Math.PI) / 180; return oklab(num(p[0], 1), c * Math.cos(h), c * Math.sin(h), a); }
    case 'color': {
      const v = [num(p[1], 1), num(p[2], 1), num(p[3], 1)], al = clamp(num(p[4], 1, 1));
      if (p[0] === 'srgb-linear') return [gamma(v[0]), gamma(v[1]), gamma(v[2]), al];
      if (p[0] === 'srgb' || p[0] === 'display-p3') return [clamp(v[0]) * 255, clamp(v[1]) * 255, clamp(v[2]) * 255, al];
      return null;
    }
    default: return null;
  }
}

export function over(top: RGBA, under: RGBA): RGBA {
  const a = top[3] + under[3] * (1 - top[3]);
  if (a <= 0) return [0, 0, 0, 0];
  const k = under[3] * (1 - top[3]), f = (i: number) => (top[i] * top[3] + under[i] * k) / a;
  return [f(0), f(1), f(2), a];
}

export const luma = (c: RGBA) => (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255;

export function splitTop(s: string, sep = ','): string[] {
  const out: string[] = [];
  let depth = 0, from = 0, quote = '';
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (quote) { if (ch === '\\') i++; else if (ch === quote) quote = ''; continue; }
    if (ch === '"' || ch === "'") quote = ch;
    else if (ch === '(') depth++;
    else if (ch === ')') depth--;
    else if (ch === sep && depth === 0) { const t = s.slice(from, i).trim(); if (t) out.push(t); from = i + 1; }
  }
  const t = s.slice(from).trim();
  if (t) out.push(t);
  return out;
}

interface Stop { c: RGBA; at: number }

function stops(parts: string[], len: number): Stop[] {
  const raw: { c: RGBA; at: number | null }[] = [];
  for (const part of parts) {
    const bits = splitTop(part, ' '), c = parseColor(bits[0] ?? '');
    if (!c) continue;
    const pos = bits.slice(1).map((b) => (b.endsWith('%') ? parseFloat(b) / 100 : b.endsWith('px') ? parseFloat(b) / (len || 1) : b.endsWith('deg') ? parseFloat(b) / 360 : b.endsWith('turn') ? parseFloat(b) : b === '0' ? 0 : null));
    if (!pos.length) raw.push({ c, at: null });
    for (const at of pos) raw.push({ c, at });
  }
  if (!raw.length) return [];
  raw[0].at ??= 0;
  raw[raw.length - 1].at ??= 1;
  for (let i = 1; i < raw.length; i++) {
    if (raw[i].at === null) {
      let j = i; while (raw[j].at === null) j++;
      const a = raw[i - 1].at!, b = Math.max(a, raw[j].at!);
      for (let k = i; k < j; k++) raw[k].at = a + ((b - a) * (k - i + 1)) / (j - i + 1);
    }
    raw[i].at = Math.max(raw[i].at!, raw[i - 1].at!);
  }
  return raw as Stop[];
}

function sample(s: Stop[], t: number): RGBA {
  if (t <= s[0].at) return s[0].c;
  for (let i = 1; i < s.length; i++) {
    if (t > s[i].at) continue;
    const a = s[i - 1], b = s[i], k = b.at > a.at ? (t - a.at) / (b.at - a.at) : 1;
    const alpha = a.c[3] + (b.c[3] - a.c[3]) * k;
    if (alpha <= 0) return [0, 0, 0, 0];
    const f = (j: number) => (a.c[j] * a.c[3] * (1 - k) + b.c[j] * b.c[3] * k) / alpha;
    return [f(0), f(1), f(2), alpha];
  }
  return s[s.length - 1].c;
}

const SIDE: Record<string, number> = { left: 0, top: 0, center: 0.5, right: 1, bottom: 1 };
const place = (b: string | undefined, len: number) => (b === undefined ? 0.5 : b in SIDE ? SIDE[b] : b.endsWith('px') ? parseFloat(b) / (len || 1) : num(b, 1, 0.5));
function centre(spec: string, w: number, h: number): [number, number] {
  const at = /\bat\s+(.*)$/.exec(spec);
  if (!at) return [0.5, 0.5];
  let [x, y] = splitTop(at[1].trim(), ' ');
  if (x === 'top' || x === 'bottom' || y === 'left' || y === 'right') [x, y] = [y, x];
  return [place(x, w), place(y, h)];
}

function angle(spec: string, w: number, h: number) {
  const m = /^(-?[\d.]+)(deg|turn|rad|grad)/.exec(spec);
  if (m) { const v = parseFloat(m[1]); return m[2] === 'deg' ? v : m[2] === 'turn' ? v * 360 : m[2] === 'rad' ? (v * 180) / Math.PI : v * 0.9; }
  if (!spec.startsWith('to ')) return 180;
  const x = spec.includes('right') ? 1 : spec.includes('left') ? -1 : 0, y = spec.includes('bottom') ? 1 : spec.includes('top') ? -1 : 0;
  return (Math.atan2(x * h, -y * w) * 180) / Math.PI;
}

function layerAt(layer: string, u: number, v: number, w: number, h: number): RGBA | null {
  const m = /^(repeating-)?(linear|radial|conic)-gradient\((.*)\)$/s.exec(layer.trim());
  if (!m) return null;
  const parts = splitTop(m[3]);
  const head = parts[0] && !parseColor(splitTop(parts[0], ' ')[0] ?? '') ? parts.shift()! : '';
  let t: number, len = h;
  if (m[2] === 'linear') {
    const r = (angle(head, w, h) * Math.PI) / 180, dx = Math.sin(r), dy = -Math.cos(r);
    len = Math.abs(w * dx) + Math.abs(h * dy) || 1;
    t = 0.5 + ((u - 0.5) * w * dx + (v - 0.5) * h * dy) / len;
  } else if (m[2] === 'radial') {
    const [cx, cy] = centre(head, w, h), size = splitTop(head.split(/\bat\b/)[0].trim(), ' ').filter((b) => /^[\d.]/.test(b));
    const fx = Math.max(cx, 1 - cx) * w, fy = Math.max(cy, 1 - cy) * h;
    const dim = (b: string, full: number) => (b.endsWith('%') ? (parseFloat(b) / 100) * full : parseFloat(b));
    let rx = fx * Math.SQRT2, ry = fy * Math.SQRT2;
    if (size.length >= 2) { rx = dim(size[0], w); ry = dim(size[1], h); }
    else if (size.length === 1) rx = ry = dim(size[0], w);
    else if (head.includes('circle')) rx = ry = Math.hypot(fx, fy);
    len = rx || 1;
    t = Math.hypot(((u - cx) * w) / (rx || 1), ((v - cy) * h) / (ry || 1));
  } else {
    const [cx, cy] = centre(head, w, h), from = /from\s+(-?[\d.]+)deg/.exec(head);
    const deg = (Math.atan2((u - cx) * w, -(v - cy) * h) * 180) / Math.PI - (from ? parseFloat(from[1]) : 0);
    t = (((deg % 360) + 360) % 360) / 360;
  }
  const s = stops(parts, len);
  if (!s.length) return null;
  if (m[1]) { const a = s[0].at, span = s[s.length - 1].at - a; if (span > 0) t = a + ((((t - a) % span) + span) % span); }
  return sample(s, t);
}

export function paintAt(image: string, base: RGBA, u: number, v: number, w = 338, h = 720): { c: RGBA; known: boolean } {
  let c = base, known = true;
  if (!image || image === 'none') return { c, known };
  const layers = splitTop(image);
  for (let i = layers.length - 1; i >= 0; i--) {
    const l = layerAt(layers[i], u, v, w, h);
    if (l) { c = over(l, c); if (l[3] > 0.95) known = true; } else known = false;
  }
  return { c, known };
}

export function inkFor(l: number, given: Ink, wall = false): Ink {
  if (!Number.isFinite(l)) return given;
  if (wall) return given === 'dark' ? (l < 0.35 ? 'light' : 'dark') : l > 0.8 ? 'dark' : 'light';
  if (given === 'dark') return l < 0.45 ? 'light' : 'dark';
  return l > 0.62 ? 'dark' : 'light';
}

export const needsHalo = (l: number, ink: Ink, spread = 0) => spread > 0.35 || (ink === 'light' ? l > 0.5 : l < 0.62);

const SYSTEM: Record<string, string> = {
  blue: '#0a84ff', green: '#30d158', red: '#ff453a', orange: '#ff9f0a', yellow: '#ffd60a', pink: '#ff375f', purple: '#bf5af2',
  indigo: '#7d7aff', teal: '#40c8e0', mint: '#63e6e2', cyan: '#64d2ff', brown: '#c4a57c', gray: '#aeaeb2', ink: '#ffffff',
};

export function onBlack(c: string | undefined, fallback = 'green'): string {
  const k = c || fallback;
  if (Object.hasOwn(SYSTEM, k)) return SYSTEM[k];
  const p = parseColor(k);
  if (!p) return k.startsWith('var(') ? k : SYSTEM[fallback] ?? SYSTEM.green;
  let out: RGBA = [p[0], p[1], p[2], 1];
  for (let i = 0; i < 8 && luma(out) < 0.42; i++) out = over([255, 255, 255, 0.18], out);
  return `rgb(${Math.round(out[0])}, ${Math.round(out[1])}, ${Math.round(out[2])})`;
}
