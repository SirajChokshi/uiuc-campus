import type { XZ } from '../../../core/data.ts';
import type { MapPin, MapSpec } from './api.ts';

export interface View { cx: number; cz: number; k: number; ox: number; oy: number }

export interface Pin extends MapPin {
  shape?: 'balloon' | 'round' | 'dot';
  ref?: unknown;
}
export interface Spec extends MapSpec {
  pins?: readonly Pin[];
  places?: 'all' | 'few' | 'none';
  lines?: readonly { path: readonly XZ[]; color: string }[];
  ends?: readonly [XZ, XZ];
  direct?: boolean;
  hide?: ReadonlySet<string>;
  clear?: readonly (readonly [number, number, number, number])[];
}

export function fitView(o: MapSpec, path: readonly XZ[], me: XZ, w: number, h: number): View {
  const p = o.padding ?? {}, l = p.left ?? 0, t = p.top ?? 0, iw = Math.max(40, w - l - (p.right ?? 0)), ih = Math.max(40, h - t - (p.bottom ?? 0));
  const ox = l + iw / 2, oy = t + ih / 2;
  const c = o.center ?? (o.follow ? me : undefined);
  let cx = c?.[0] ?? me[0], cz = c?.[1] ?? me[1], k = Math.min(iw, ih) / (o.span ?? 500);
  if (!c || !o.span) {
    const xs: number[] = [], zs: number[] = [];
    const add = (q: XZ, r = 0) => { xs.push(q[0] - r, q[0] + r); zs.push(q[1] - r, q[1] + r); };
    for (const q of o.pins ?? []) add(q.at);
    for (const q of path) add(q);
    for (const z of o.zones ?? []) add(z.at, z.radius);
    if (o.me ?? true) add(me);
    if (xs.length) {
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      for (const x of xs) { if (x < x0) x0 = x; if (x > x1) x1 = x; }
      for (const z of zs) { if (z < z0) z0 = z; if (z > z1) z1 = z; }
      if (!c) { cx = (x0 + x1) / 2; cz = (z0 + z1) / 2; }
      const sx = c ? 2 * Math.max(cx - x0, x1 - cx) : x1 - x0, sz = c ? 2 * Math.max(cz - z0, z1 - cz) : z1 - z0;
      if (!o.span) k = Math.max(0.02, Math.min(Math.max(20, iw - 70) / Math.max(120, sx), Math.max(20, ih - 60) / Math.max(120, sz), 1.6));
    }
  }
  return { cx, cz, k, ox, oy };
}

export function frameView(o: Spec, path: readonly XZ[], me: XZ, w: number, h: number): View {
  const v = fitView(o, path, me, w, h), pins = o.pins ?? [];
  if (o.center || o.follow || !pins.length) return v;
  const top = (o.padding?.top ?? 0) + 4, bottom = h - (o.padding?.bottom ?? 0) - 14;
  const up: [number, number][] = [];
  for (const p of pins) if (p?.at && p.heading === undefined && shapeOf(p, pins.length, h) === 'balloon') up.push([p.at[1], (p.size ?? (h < 160 ? 10 : 13)) * 2.55 + 3]);
  if (!up.length) return v;
  const need = (k: number) => { let n = -Infinity; for (const [z, t] of up) n = Math.max(n, top + t - (z - v.cz) * k); return n; };
  if (need(v.k) <= v.oy) return v;
  let low = -Infinity;
  const see = (q: XZ) => { if (q && q[1] > low) low = q[1]; };
  for (const p of pins) see(p?.at);
  for (const q of path) see(q);
  if (o.me ?? true) see(me);
  let k = v.k;
  const fits = (k: number) => need(k) + (low - v.cz) * k <= bottom;
  if (!o.span && !fits(k)) {
    let a = k * 0.4, b = k;
    for (let i = 0; i < 12; i++) { const m = (a + b) / 2; if (fits(m)) a = m; else b = m; }
    k = a;
  }
  return { ...v, k, oy: Math.max(v.oy, Math.min(need(k), bottom - (low - v.cz) * k)) };
}

export const sameView = (a: View, b: View) => a.cx === b.cx && a.cz === b.cz && a.k === b.k && a.ox === b.ox && a.oy === b.oy;

export const shiftPx = (a: View, b: View) => Math.hypot((a.cx - b.cx) * Math.min(a.k, b.k) - (a.ox - b.ox), (a.cz - b.cz) * Math.min(a.k, b.k) - (a.oy - b.oy));

export function glideTime(a: View, b: View) {
  const d = shiftPx(a, b), z = Math.abs(Math.log2(b.k / a.k));
  if (d < 0.5 && z < 0.004) return 0;
  return Math.min(750, 320 + d * 0.35 + z * 120);
}

export const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
export const settle = (t: number) => 1 - (1 - t) ** 3;

export function between(a: View, b: View, t: number, reach = 600): View {
  if (t >= 1) return { ...b };
  if (t <= 0) return { ...a };
  const far = shiftPx(a, b) / reach;
  const dip = far > 1.5 ? Math.min(2.5, Math.log2(far)) * Math.sin(Math.PI * t) : 0;
  const k = Math.exp(Math.log(a.k) + (Math.log(b.k) - Math.log(a.k)) * t);
  const ratio = a.k / b.k;
  const u = Math.abs(ratio - 1) < 1e-3 ? t : (1 / k - 1 / a.k) / (1 / b.k - 1 / a.k);
  const m = far > 1.5 ? t : u;
  return { cx: a.cx + (b.cx - a.cx) * m, cz: a.cz + (b.cz - a.cz) * m, k: k / 2 ** dip, ox: a.ox + (b.ox - a.ox) * t, oy: a.oy + (b.oy - a.oy) * t };
}

const glyphKey = (g: MapPin['glyph']) => (!g ? '' : typeof g === 'string' ? g : `${g.fill ? 'f' : 's'}${g.path}`);
const pt = (p: readonly number[] | undefined) => (p ? `${Math.round(p[0] * 10)},${Math.round(p[1] * 10)}` : '');
function lineKey(l: readonly XZ[] | undefined) {
  if (!l?.length) return '';
  let s = 0;
  for (let i = 0; i < l.length; i++) s = (s * 31 + Math.round(l[i][0] * 10) * 7 + Math.round(l[i][1] * 10)) % 1e9;
  return `${l.length}:${s}`;
}

export function contentKey(o: Spec, path: readonly XZ[]) {
  let s = `${o.color ?? ''}|${o.me ?? true}|${o.places ?? ''}|${o.direct ? 1 : 0}|${lineKey(path)}|${o.ends ? pt(o.ends[0]) + pt(o.ends[1]) : ''}`;
  for (const p of o.pins ?? []) if (p) s += `;${pt(p.at)},${p.color ?? ''},${glyphKey(p.glyph)},${p.label ?? ''},${p.heading === undefined ? '' : Math.round(p.heading * 100)},${p.size ?? ''},${p.shape ?? ''}`;
  for (const z of o.zones ?? []) if (z) s += `/z${pt(z.at)},${z.radius},${z.color ?? ''},${z.label ?? ''}`;
  for (const l of o.lines ?? []) s += `/l${l.color}${lineKey(l.path)}`;
  const q = o.padding;
  if (q) s += `/p${q.top ?? 0},${q.right ?? 0},${q.bottom ?? 0},${q.left ?? 0}`;
  if (o.clear) s += `/c${o.clear.map((b) => b.map(Math.round).join()).join(';')}`;
  if (o.hide) s += `/h${[...o.hide].join()}`;
  return s;
}

export function shapeOf(p: Pin, count: number, h: number): 'balloon' | 'round' | 'dot' {
  if (p.shape) return p.shape;
  if (p.size !== undefined) return p.size < 5 && !p.glyph ? 'dot' : 'round';
  return count <= 2 && h >= 100 ? 'balloon' : 'round';
}
