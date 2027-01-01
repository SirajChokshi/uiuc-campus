

type M = number[];
export type Op = { kind: 'color'; m: M } | { kind: 'blur'; px: number } | { kind: 'opacity'; a: number };

const ID: M = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
const mix = (m: M, t: number): M => m.map((v, i) => ID[i] + (v - ID[i]) * t);
const m3 = (a: number[]): M => [a[0], a[1], a[2], 0, a[3], a[4], a[5], 0, a[6], a[7], a[8], 0];
const each = (k: number, o: number): M => [k, 0, 0, o, 0, k, 0, o, 0, 0, k, o];

function saturate(s: number): M {
  return m3([
    0.213 + 0.787 * s, 0.715 - 0.715 * s, 0.072 - 0.072 * s,
    0.213 - 0.213 * s, 0.715 + 0.285 * s, 0.072 - 0.072 * s,
    0.213 - 0.213 * s, 0.715 - 0.715 * s, 0.072 + 0.928 * s,
  ]);
}
function hue(rad: number): M {
  const c = Math.cos(rad), s = Math.sin(rad);
  return m3([
    0.213 + c * 0.787 - s * 0.213, 0.715 - c * 0.715 - s * 0.715, 0.072 - c * 0.072 + s * 0.928,
    0.213 - c * 0.213 + s * 0.143, 0.715 + c * 0.285 + s * 0.140, 0.072 - c * 0.072 - s * 0.283,
    0.213 - c * 0.213 - s * 0.787, 0.715 - c * 0.715 + s * 0.715, 0.072 + c * 0.928 + s * 0.072,
  ]);
}
const GRAY = m3([0.2126, 0.7152, 0.0722, 0.2126, 0.7152, 0.0722, 0.2126, 0.7152, 0.0722]);
const SEPIA = m3([0.393, 0.769, 0.189, 0.349, 0.686, 0.168, 0.272, 0.534, 0.131]);

function amount(v: string, d: number) {
  if (!v) return d;
  const n = parseFloat(v);
  if (!Number.isFinite(n) || n < 0) return NaN;
  return v.endsWith('%') ? n / 100 : n;
}
function angle(v: string) {
  if (!v) return 0;
  const n = parseFloat(v);
  if (!Number.isFinite(n)) return NaN;
  if (v.endsWith('grad')) return (n * Math.PI) / 200;
  if (v.endsWith('rad')) return n;
  if (v.endsWith('turn')) return n * 2 * Math.PI;
  return (n * Math.PI) / 180;
}
function length(v: string) {
  if (!v) return 0;
  const n = parseFloat(v);
  if (!Number.isFinite(n) || n < 0) return NaN;
  return /r?em$/.test(v) ? n * 16 : n;
}

export function parseFilter(css: string | undefined): Op[] {
  const ops: Op[] = [];
  if (!css || css.trim() === 'none') return ops;
  for (const [, name, raw] of css.toLowerCase().matchAll(/([a-z-]+)\(([^()]*)\)/g)) {
    const v = raw.trim(), one = Math.min(1, amount(v, 1)), k = amount(v, 1);
    let m: M | null = null;
    switch (name) {
      case 'brightness': m = each(k, 0); break;
      case 'contrast': m = each(k, 0.5 - 0.5 * k); break;
      case 'saturate': m = saturate(k); break;
      case 'grayscale': m = mix(GRAY, one); break;
      case 'sepia': m = mix(SEPIA, one); break;
      case 'invert': m = each(1 - 2 * one, one); break;
      case 'hue-rotate': m = hue(angle(v)); break;
      case 'blur': { const px = length(v); if (px > 0) ops.push({ kind: 'blur', px }); break; }
      case 'opacity': if (one < 1) ops.push({ kind: 'opacity', a: one }); break;
    }
    if (m && m.every(Number.isFinite) && m.some((x, i) => Math.abs(x - ID[i]) > 1e-6)) ops.push({ kind: 'color', m });
  }
  return ops;
}

export const blurOf = (ops: readonly Op[]) => ops.reduce((s, o) => s + (o.kind === 'blur' ? o.px : 0), 0);

function color(px: Uint8ClampedArray, ms: M[]) {
  const n = ms.length, f = new Float32Array(n * 12);
  ms.forEach((m, i) => f.set(m.map((v, j) => (j % 4 === 3 ? v * 255 : v)), i * 12));
  for (let i = 0; i < px.length; i += 4) {
    let r = px[i], g = px[i + 1], b = px[i + 2];
    for (let o = 0; o < f.length; o += 12) {
      const R = f[o] * r + f[o + 1] * g + f[o + 2] * b + f[o + 3];
      const G = f[o + 4] * r + f[o + 5] * g + f[o + 6] * b + f[o + 7];
      const B = f[o + 8] * r + f[o + 9] * g + f[o + 10] * b + f[o + 11];
      r = R < 0 ? 0 : R > 255 ? 255 : R; g = G < 0 ? 0 : G > 255 ? 255 : G; b = B < 0 ? 0 : B > 255 ? 255 : B;
    }
    px[i] = r; px[i + 1] = g; px[i + 2] = b;
  }
}

function box(src: Uint8ClampedArray, dst: Uint8ClampedArray, len: number, lines: number, step: number, stride: number, r: number) {
  const k = 1 / (2 * r + 1), last = len - 1;
  for (let l = 0; l < lines; l++) {
    const base = l * stride;
    for (let c = 0; c < 3; c++) {
      const at = base + c;
      let sum = src[at] * (r + 1);
      for (let i = 1; i <= r; i++) sum += src[at + (i < last ? i : last) * step];
      for (let i = 0; i < len; i++) {
        dst[at + i * step] = sum * k;
        const add = i + r + 1, sub = i - r;
        sum += src[at + (add < last ? add : last) * step] - src[at + (sub > 0 ? sub : 0) * step];
      }
    }
  }
}

function blur(px: Uint8ClampedArray, w: number, h: number, sigma: number) {
  if (sigma < 0.3) return;
  const r = Math.max(1, Math.round((Math.sqrt(4 * sigma * sigma + 1) - 1) / 2));
  const tmp = new Uint8ClampedArray(px);
  for (let i = 0; i < 3; i++) {
    box(px, tmp, w, h, 4, w * 4, r);
    box(tmp, px, h, w, w * 4, 4, r);
  }
}

export function applyFilter(px: Uint8ClampedArray, w: number, h: number, ops: readonly Op[], scale = 1) {
  let run: M[] = [];
  const flush = () => { if (run.length) color(px, run); run = []; };
  for (const o of ops) {
    switch (o.kind) {
      case 'color': run.push(o.m); break;
      case 'opacity': run.push(each(o.a, 0)); break;
      case 'blur': flush(); blur(px, w, h, Math.min(o.px * scale, 64)); break;
      default: { const never: never = o; void never; }
    }
  }
  flush();
}
