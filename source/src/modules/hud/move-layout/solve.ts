

export interface Box { l: number; t: number; r: number; b: number }
export interface Spot {
  x: number; y: number; hide?: boolean;
  k?: number; ax?: number; ay?: number;
}
export interface Rule {
  rank: number;
  fixed?: boolean;
  drop?: boolean;
  reach?: number;
  axis?: 'y' | 'x';
  shrink?: [number, number];
}
export interface Item extends Rule {
  box: Box;
  group: unknown;
  was?: Spot | null;
}

const SLIGHT = 4;
const TOLERATE = 0.06;
const BADLY = 0.3;
export const REACH = 0.22;
export const INTRUDE = 0.35;
const SMALLER = [0.85, 0.72];

const area = (a: Box) => Math.max(0, a.r - a.l) * Math.max(0, a.b - a.t);
export const cover = (a: Box, b: Box) => Math.max(0, Math.min(a.r, b.r) - Math.max(a.l, b.l)) * Math.max(0, Math.min(a.b, b.b) - Math.max(a.t, b.t));
export const hits = (a: Box, b: Box, m = 0) => Math.min(a.r, b.r) - Math.max(a.l, b.l) > SLIGHT - m && Math.min(a.b, b.b) - Math.max(a.t, b.t) > SLIGHT - m;
export const share = (a: Box, b: Box) => (hits(a, b) ? cover(a, b) / Math.max(1, Math.min(area(a), area(b))) : 0);

export const middle = (width: number, height: number): Box => ({ l: width * 0.3, r: width * 0.7, t: height * 0.35, b: height * 0.75 });

export function unplaced(b: Box, s: Spot): Box {
  const ox = s.ax ?? 0, oy = s.ay ?? 0, k = s.k ?? 1;
  return { l: ox + (b.l - s.x - ox) / k, r: ox + (b.r - s.x - ox) / k, t: oy + (b.t - s.y - oy) / k, b: oy + (b.b - s.y - oy) / k };
}

export function placed(a: Box, s: Spot | null | undefined): Box {
  if (!s) return a;
  if (s.k === undefined || s.k === 1) return { l: a.l + s.x, t: a.t + s.y, r: a.r + s.x, b: a.b + s.y };
  const ox = s.ax ?? 0, oy = s.ay ?? 0, k = s.k;
  return { l: ox + (a.l - ox) * k + s.x, r: ox + (a.r - ox) * k + s.x, t: oy + (a.t - oy) * k + s.y, b: oy + (a.b - oy) * k + s.y };
}

export const intrusion = (from: Box, to: Box, width: number, height: number) => {
  const v = middle(width, height);
  return Math.max(0, cover(to, v) - cover(from, v)) / Math.max(1, area(to));
};

interface Taken { box: Box; group: unknown; moved: boolean }

export function solve(items: readonly Item[], width: number, height: number, gap: number, edge: number): (Spot | null)[] {
  const order = items.map((_, i) => i).sort((i, j) => (+!!items[j].fixed - +!!items[i].fixed) || items[j].rank - items[i].rank || i - j);
  const taken: Taken[] = [], out: (Spot | null)[] = items.map(() => null);
  const home = (it: Item) => { taken.push({ box: it.box, group: it.group, moved: false }); };
  for (const i of order) {
    const it = items[i], a = it.box;
    if (it.fixed) { home(it); continue; }
    const foes = taken.filter((o) => o.moved || o.group !== it.group).map((o) => o.box);
    let worst = 0;
    for (const o of foes) worst = Math.max(worst, share(a, o));
    const was = it.was ?? null;
    if (worst <= (was ? 0 : TOLERATE)) { home(it); continue; }
    const kin = items.filter((q) => q !== it && q.group === it.group && !hits(a, q.box)).map((q) => q.box);
    const all = [...foes, ...kin];
    const clear = (b: Box, m = 0) => { for (const o of all) if (hits(b, o, m)) return false; return true; };
    const reach = Math.min(REACH, it.reach ?? REACH) * height;
    const inside = (b: Box) => b.l >= Math.max(0, Math.min(edge, a.l)) - 0.5 && b.t >= Math.max(0, Math.min(edge, a.t)) - 0.5 && b.r <= Math.min(width, Math.max(width - edge, a.r)) + 0.5 && b.b <= Math.min(height, Math.max(height - edge, a.b)) + 0.5;
    const centred = Math.abs((a.l + a.r) / 2 - width / 2) < width * 0.1;
    const fits = (s: Spot, m: number) => {
      if (Math.hypot(s.x, s.y) > reach) return false;
      const b = placed(a, s);
      return inside(b) && intrusion(a, b, width, height) <= INTRUDE && clear(b, m);
    };
    const settle = (s: Spot) => { out[i] = s; taken.push({ box: placed(a, s), group: it.group, moved: true }); };
    if (was && !was.hide && fits(was, 0)) { settle(was); continue; }
    if (was?.hide && it.drop && worst > BADLY * 0.6) { out[i] = was; continue; }

    const small = (k: number): Spot => ({ x: 0, y: 0, k, ax: Math.round(a.l + (a.r - a.l) * it.shrink![0]), ay: Math.round(a.t + (a.b - a.t) * it.shrink![1]) });
    const search = (k: number): Spot | null => {
      const base: Spot = k < 1 ? small(k) : { x: 0, y: 0 };
      if (k < 1 && fits(base, 0)) return base;
      const c = placed(a, base);
      let best: Spot | null = null, low = Infinity;
      const tryAt = (x: number, y: number) => {
        const cost = Math.abs(y) + Math.abs(x) * (centred ? 3 : 1.5);
        if (cost >= low) return;
        const s = { ...base, x, y };
        if (fits(s, gap * 0.5)) { best = s; low = cost; }
      };
      for (const o of all) {
        if (it.axis !== 'x') { tryAt(0, Math.ceil(o.b + gap - c.t)); tryAt(0, Math.floor(o.t - gap - c.b)); }
        if (it.axis !== 'y') { tryAt(Math.ceil(o.r + gap - c.l), 0); tryAt(Math.floor(o.l - gap - c.r), 0); }
      }
      return best;
    };
    let s = search(1);
    if (!s && it.shrink) for (const k of SMALLER) if ((s = search(k))) break;
    if (s) { settle(s); continue; }
    if (it.drop && worst > BADLY) { out[i] = { x: 0, y: 0, hide: true }; continue; }
    let pick: Spot | null = null, least = worst * 0.5;
    const consider = (q: Spot) => {
      if (Math.hypot(q.x, q.y) > reach) return;
      const b = placed(a, q);
      if (!inside(b) || intrusion(a, b, width, height) > INTRUDE || kin.some((o) => hits(b, o))) return;
      let v = 0;
      for (const o of foes) v = Math.max(v, share(b, o));
      if (v < least) { least = v; pick = q; }
    };
    if (worst > TOLERATE * 2) {
      if (was && !was.hide) consider(was);
      if (!pick) {
        if (it.shrink) consider(small(SMALLER[1]));
        if (it.axis !== 'x') for (const o of foes) { consider({ x: 0, y: Math.ceil(o.b + gap - a.t) }); consider({ x: 0, y: Math.floor(o.t - gap - a.b) }); }
      }
    }
    if (pick) settle(pick); else home(it);
  }
  return out;
}

export function clashes(list: readonly { box: Box; group: unknown }[], least = TOLERATE): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) if (list[i].group !== list[j].group && share(list[i].box, list[j].box) > least) out.push([i, j]);
  return out;
}

export const DODGE = 0.15;

export function dodge(a: Box, taken: readonly Box[], width: number, height: number, gap: number, was?: Spot | null): Spot | null {
  const clear = (x: number, y: number) => { const b = placed(a, { x, y }); return b.l >= 0 && b.r <= width && b.t >= 0 && b.b <= height && !taken.some((o) => hits(b, o)); };
  if (!taken.some((o) => share(a, o) > (was ? 0 : 0.1))) return null;
  if (was && clear(was.x, was.y)) return was;
  const cx = (a.l + a.r) / 2, cy = (a.t + a.b) / 2, step = Math.max(6, gap), most = DODGE * height;
  const side = Math.abs(cx - width / 2) / width > Math.abs(cy - height / 2) / height;
  const up = cy > height / 2 ? -1 : 1, inward = cx > width / 2 ? -1 : 1;
  const along: [number, number][] = side ? [[0, -1], [0, 1]] : [[inward, 0], [-inward, 0]];
  const into: [number, number][] = side ? [[inward, 0]] : [[0, up]];
  for (const ways of [along, into]) for (let d = step; d <= most; d += step) for (const [x, y] of ways) if (clear(x * d, y * d)) return { x: x * d, y: y * d };
  return null;
}

export function between(t: number, b: number, w: number, mid: number, beside: readonly Box[], gap: number, least: number, widen = false): { x: number; w: number } | null {
  let l = -Infinity, r = Infinity;
  for (const o of beside) {
    if (Math.min(b, o.b) - Math.max(t, o.t) <= SLIGHT) continue;
    if ((o.l + o.r) / 2 < mid) l = Math.max(l, o.r + gap); else r = Math.min(r, o.l - gap);
  }
  const even = 2 * Math.min(mid - l, r - mid);
  if (even >= w) return widen ? { x: 0, w: Math.floor(w) } : null;
  if (even >= least) return { x: 0, w: Math.floor(even) };
  if (r - l < least) return null;
  const half = least / 2, c = Math.min(r - half, Math.max(l + half, mid));
  return { x: Math.round(c - mid), w: Math.floor(least) };
}

export interface Slot { h: number; give: 'drop' | 'shrink' | 'fold' | 'keep' }
export function pack(slots: readonly Slot[], room: number, space: number): number[] {
  const k = slots.map(() => 1);
  const tall = () => { let t = 0, n = 0; slots.forEach((s, i) => { if (k[i]) { t += s.h * k[i]; n++; } }); return t + Math.max(0, n - 1) * space; };
  if (tall() <= room) return k;
  slots.forEach((s, i) => { if (s.give === 'drop' && tall() > room) k[i] = 0; });
  for (const give of ['shrink', 'fold'] as const) {
    const over = tall() - room;
    if (over <= 0) return k;
    const soft = slots.reduce((t, s, i) => t + (s.give === give && k[i] ? s.h : 0), 0);
    if (soft > 0) { const f = Math.max(0.7, Math.floor((1 - over / soft) * 20) / 20); slots.forEach((s, i) => { if (s.give === give) k[i] = f; }); }
  }
  slots.forEach((s, i) => { if (s.give === 'shrink' && tall() > room + SLIGHT) k[i] = 0; });
  return k;
}
