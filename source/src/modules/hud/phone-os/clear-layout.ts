

export interface Rect { left: number; top: number; right: number; bottom: number }
export interface View { width: number; height: number; em: number; pad: number; taken: readonly Rect[] }

export type Form = 'phone' | 'card' | 'mini';
export interface Size { w: number; h: number }
export interface Ask {
  sizes: Partial<Record<Form, Size>>;
  driving: boolean;
  was?: Spot | null;
}
export interface Spot { form: Form; left: number; top: number; scale: number; w: number; h: number; base: number }

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const EM = 15.5;

export function overlap(a: Rect, b: Rect) {
  const w = Math.min(a.right, b.right) - Math.max(a.left, b.left), h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  return w > 0 && h > 0 ? w * h : 0;
}
export const boxOf = (s: Spot): Rect => ({ left: s.left, top: s.top, right: s.left + s.w, bottom: s.top + s.h });
const grow = (r: Rect, g: number): Rect => ({ left: r.left - g, top: r.top - g, right: r.right + g, bottom: r.bottom + g });
export function covered(r: Rect, taken: readonly Rect[], gap = 0) {
  const q = gap ? grow(r, gap) : r;
  let n = 0;
  for (const t of taken) n += overlap(q, t);
  return n;
}
const gapOf = (v: View) => Math.round(clamp(v.em * 0.8, 8, 24));

export function peekScale(v: View, s: Size) {
  const k = clamp((v.em || EM) / EM, 0.62, 2.6);
  return Math.max(0.5, Math.min(k, (v.width * 0.4) / s.w, (v.height * 0.45) / s.h));
}

function spot(form: Form, s: Size, left: number, top: number, scale: number, base: number): Spot {
  return { form, left: Math.round(left), top: Math.round(top), scale, w: s.w * scale, h: s.h * scale, base };
}

function column(v: View, form: Form, s: Size, f: number): Spot[] {
  const base = peekScale(v, s), k = base * f, w = s.w * k, h = s.h * k, gap = gapOf(v);
  const left = v.width - v.pad - w, floor = v.height - v.pad - h;
  const tops = [floor];
  for (const t of v.taken) if (t.right > left - gap && t.left < left + w) tops.push(t.top - gap - h - 1);
  return tops.filter((t) => t >= v.pad && t <= floor).sort((a, b) => b - a).map((t) => spot(form, s, left, t, k, base)).filter((p) => !covered(boxOf(p), v.taken, gap - 2));
}

function elsewhere(v: View, form: Form, s: Size, f: number): Spot[] {
  const base = peekScale(v, s), k = base * f, w = s.w * k, h = s.h * k, gap = gapOf(v);
  const xs = [v.width - v.pad - w, ...v.taken.map((t) => t.left - gap - w - 1)].filter((x) => x >= v.width * 0.4);
  const ys = [v.height - v.pad - h, ...v.taken.flatMap((t) => [t.top - gap - h - 1, t.bottom + gap + 1])].filter((y) => y >= v.pad && y + h <= v.height - v.pad + 1);
  const cost = (x: number, y: number) => (v.width - v.pad - w - x) + Math.min(v.height - v.pad - h - y, (y - v.pad) * 1.5 + 100);
  return xs.flatMap((x) => ys.map((y) => spot(form, s, x, y, k, base))).sort((a, b) => cost(a.left, a.top) - cost(b.left, b.top)).filter((p) => !covered(boxOf(p), v.taken, gap - 2)).slice(0, 1);
}

function fits(v: View, p: Spot | null | undefined, a: Ask): p is Spot {
  const s = p && a.sizes[p.form];
  if (!p || !s || Math.abs(peekScale(v, s) - p.base) > 0.01) return false;
  if (Math.abs(s.w * p.scale - p.w) > 1 || Math.abs(s.h * p.scale - p.h) > 1) return false;
  const b = boxOf(p);
  return b.left >= 0 && b.top >= 0 && b.right <= v.width + 0.5 && b.bottom <= v.height + 0.5 && !covered(b, v.taken, 2);
}

function refit(p: Spot | null | undefined, a: Ask): Spot | null {
  const s = p && a.sizes[p.form];
  if (!p || !s) return null;
  return spot(p.form, s, p.left + p.w - s.w * p.scale, p.top + p.h - s.h * p.scale, p.scale, p.base);
}

function peek(v: View, a: Ask): Spot | null {
  const held = layout.reserve?.(v, a);
  if (held !== undefined) return held;
  const now = refit(a.was, a);
  if (fits(v, now, a)) return now;
  const { phone, card, mini } = a.sizes;
  if (phone && !a.driving && (!a.was || a.was.form === 'phone')) {
    const k = peekScale(v, phone), p = spot('phone', phone, v.width - v.pad - phone.w * k, v.height - phone.h * k, k, k);
    if (!covered(boxOf(p), v.taken, gapOf(v) - 2)) return p;
  }
  if (card) {
    for (const f of [1, 0.88]) { const p = column(v, 'card', card, f)[0]; if (p && p.top + p.h / 2 > v.height * 0.3) return p; }
  }
  if (mini) { const p = column(v, 'mini', mini, 1)[0] ?? column(v, 'mini', mini, 0.85)[0]; if (p) return p; }
  if (card) { const p = column(v, 'card', card, 0.88)[0]; if (p) return p; }
  const s = mini ?? card;
  return s ? elsewhere(v, mini ? 'mini' : 'card', s, 0.9)[0] ?? null : null;
}


function hints(v: View, body: Rect, s: Size & { dx: number; dy: number }): Rect | null {
  const gap = gapOf(v), left = body.left - s.dx - s.w;
  if (left < 4) return null;
  const at = (bottom: number): Rect => ({ left, right: left + s.w, top: bottom - s.h, bottom });
  const home = body.bottom - s.dy;
  const tries = [home, ...v.taken.filter((t) => t.right > left - gap && t.left < left + s.w + gap).map((t) => t.top - gap - 1).filter((b) => b < home).sort((a, b) => b - a)];
  for (const b of tries) { const r = at(b); if (r.top >= Math.max(v.pad, body.top) - 1 && !covered(r, v.taken, 4)) return r; }
  return null;
}

function beside(v: View, body: Rect, r: Rect): { left: number; right: number } | null {
  const gap = gapOf(v) * 1.5;
  let left = v.pad;
  for (const t of v.taken) if (t !== r && t.right < body.left && t.bottom > r.top - 40 && t.top < r.bottom && t.left < v.width * 0.25) left = Math.max(left, t.right + gap);
  const right = body.left - gap;
  return right - left >= Math.max(220, v.em * 16) ? { left, right } : null;
}

export const layout = {
  reserve: undefined as ((v: View, a: Ask) => Spot | null | undefined) | undefined,
  peek, hints, beside,
};
