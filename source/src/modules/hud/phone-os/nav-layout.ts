
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ramp = (v: number, a: number, b: number) => clamp((v - a) / Math.max(1, b - a));

export interface Collapse { large: number; scale: number; small: number; lift: number; bar: number; done: boolean }

export function collapse(y: number, h: number): Collapse {
  const H = Math.max(24, h);
  const small = ramp(y, H * 0.6, H * 1.05);
  return {
    large: 1 - ramp(y, H * 0.1, H * 0.7),
    scale: 1 - 0.08 * ramp(y, 0, H),
    small, lift: (1 - small) * 8,
    bar: ramp(y, H * 0.3, H * 1.0),
    done: y > H * 0.8,
  };
}

export function settleAt(y: number, h: number, max: number): number | null {
  const end = Math.ceil(h * 1.15);
  if (y <= 0.5 || y >= end) return null;
  return y > end / 2 && max >= end ? end : 0;
}

export function backLabel(prev: string, room: number, width: (s: string) => number): string {
  const p = prev.trim();
  if (p && width(p) <= room) return p;
  return width('Back') <= room ? 'Back' : '';
}

export function backRoom(bar: number, title: number, acts: number, chrome = 30, back = 40): number {
  const side = (bar - title) / 2 - chrome;
  const least = (bar - Math.min(title, 150)) / 2 - chrome;
  return side >= back ? side : Math.min(back, least, bar - acts - Math.min(title, 150) - chrome);
}


export interface Detents { stops: number[]; start: number }

export function detents(fit: number, room: number, top = 58, full = false): Detents {
  const large = Math.max(160, room - top), medium = Math.round(room * 0.52);
  if (full) return { stops: [medium, large], start: 1 };
  const want = Math.max(120, Math.ceil(fit));
  if (want <= medium + 90) return { stops: [Math.min(want, large)], start: 0 };
  return { stops: [medium, Math.min(want, large)], start: 1 };
}

export function landOn(stops: readonly number[], h: number, v: number): number {
  const aim = h + clamp(v, -3000, 3000) * 0.18;
  const low = stops[0];
  if (aim < low * 0.62 || (v < -900 && h < low)) return -1;
  let best = 0;
  stops.forEach((s, i) => { if (Math.abs(s - aim) < Math.abs(stops[best] - aim)) best = i; });
  return best;
}

export function stretch(stops: readonly number[], h: number): number {
  const hi = stops[stops.length - 1];
  return h <= hi ? Math.max(0, h) : hi + 40 * (1 - 1 / ((h - hi) / 120 + 1));
}


export const toastTime = (text: string) => clamp(1.6 + text.length * 0.045, 2, 4.5);
export const badgeText = (n: unknown) => { const v = Math.floor(Number(n) || 0); return v <= 0 ? '' : v > 99 ? '99+' : String(v); };
export const wrapIndex = (i: number, d: number, n: number) => (n <= 0 ? -1 : (((i < 0 ? 0 : i + d) % n) + n) % n);
