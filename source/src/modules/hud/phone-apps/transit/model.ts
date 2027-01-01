import type { TransitRoute, TransitStop, XZ } from '../../../../core/data.ts';
import type { Bus, StopInfo } from '../../../transit/api.ts';
import { hoursOf } from '../../../transit/schedule.ts';
import type { Spot } from '../../places.ts';
import { clamp, dist, headsign, isXZ, nearbyStops, stopBase, stopGroup, terminus, type Line } from '../../util.ts';

export interface Network { lines: Line[]; allLines: Line[]; served: Map<string, Line[]>; stops: Map<string, Spot>; liveTransit: boolean }

export interface Arrival { short: string; color: string; fg?: string; headsign: string; when: string; line?: Line }
export interface Board { title: string; list: Arrival[] }


type RGB = [number, number, number];
const FALLBACK: RGB = [10, 110, 220];

export function rgb(c: string | undefined): RGB | null {
  let h = String(c ?? '').trim().replace(/^#/, '');
  if (/^[0-9a-f]{3}$/i.test(h)) h = [...h].map((x) => x + x).join('');
  if (!/^[0-9a-f]{6}$/i.test(h)) return null;
  const n = parseInt(h, 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
}
const hex = (c: RGB) => `#${c.map((v) => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0')).join('')}`;
const mix = (a: RGB, b: RGB, k: number): RGB => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const WHITE: RGB = [255, 255, 255], BLACK: RGB = [0, 0, 0];

export function luminance([r, g, b]: RGB) {
  const f = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
export const contrast = (a: RGB, b: RGB) => { const x = luminance(a), y = luminance(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

function apart(c: RGB, ground: RGB, to: RGB, want: number): RGB {
  for (let k = 0; k <= 1; k += 0.05) { const m = mix(c, to, k); if (contrast(m, ground) >= want) return m; }
  return to;
}

export interface Paint {
  bg: string; fg: string;
  onLight: string; onDark: string;
  deep: string;
}

const paints = new Map<string, Paint>();
export function paint(color: string | undefined, text?: string): Paint {
  const key = `${color}|${text}`;
  let p = paints.get(key);
  if (p) return p;
  const c = rgb(color) ?? FALLBACK, given = rgb(text);
  const best = contrast(c, WHITE) >= 3.6 ? WHITE : BLACK;
  const fg = given && contrast(c, given) >= 4.5 ? given : best;
  const dark = luminance(fg) > 0.5;
  p = {
    bg: hex(c), fg: hex(fg),
    onLight: hex(apart(c, WHITE, BLACK, Math.max(...c) - Math.min(...c) > 120 ? 1.9 : 3.6)),
    onDark: hex(apart(c, [28, 28, 30], WHITE, 3.4)),
    deep: hex(dark ? mix(c, BLACK, 0.28) : mix(c, BLACK, 0.1)),
  };
  paints.set(key, p);
  return p;
}


const COMPASS: Record<string, string> = { north: 'Northbound', south: 'Southbound', east: 'Eastbound', west: 'Westbound' };

export function splitHead(s: string | undefined): { dest: string; dir: string } {
  const t = String(s ?? '').trim(), m = t.match(/^(\S+)\s+to\s+(.+)$/i);
  const dest = terminus(t);
  if (!dest) return { dest: headsign(t), dir: '' };
  return { dest: tidy(dest), dir: m ? COMPASS[m[1].toLowerCase()] ?? '' : '' };
}
export const toward = (dest: string) => (/\bloop\b|^to /i.test(dest) ? dest : `To ${dest}`);
const tidy = (s: string) => s.replace(/\s+-\s+/g, ' – ').replace(/^IT\b/, 'Illinois Terminal');

export function corner(name: string) {
  const b = stopBase(name);
  return b === name ? '' : name.slice(b.length).trim().replace(/^\(|\)$/g, '');
}

export function bound(yaw: number) {
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
  return Math.abs(fx) > Math.abs(fz) ? (fx > 0 ? 'Eastbound' : 'Westbound') : fz > 0 ? 'Southbound' : 'Northbound';
}

export const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

export const walkMinutes = (m: number) => Math.max(1, Math.round((m * 1.2) / 80));

export interface Count { big: string; unit: string; pre: string; soon: boolean; scheduled: boolean }

export function count(when: string): Count {
  const t = String(when ?? '').trim(), c: Count = { big: t, unit: '', pre: '', soon: false, scheduled: false };
  if (!t || t === '—') return { ...c, big: '–' };
  if (/^now$/i.test(t)) return { ...c, big: 'Now', soon: true };
  const m = t.match(/^(every\s+)?([\d.]+)\s*(s|min|h)$/i);
  if (!m) return c;
  const unit = m[3].toLowerCase() === 's' ? 'sec' : m[3].toLowerCase() === 'h' ? 'hr' : 'min';
  return { big: m[2], unit, pre: m[1] ? 'every' : '', soon: !m[1] && (unit === 'sec' || (unit === 'min' && Number(m[2]) <= 1)), scheduled: !!m[1] };
}

export const isLive = (b: Board) => b.title !== 'Scheduled routes';

export function tidyBoard(b: Board): Board {
  if (isLive(b)) return b;
  const seen = new Set<string>();
  return { title: b.title, list: b.list.filter((a) => { const k = `${a.short}|${a.headsign}`; return !seen.has(k) && !!seen.add(k); }) };
}

export const boardKey = (b: Board, max = 14) => `${b.title}:${b.list.slice(0, max).map(rowKey).join(',')}`;
export const rowKey = (a: Arrival) => `${a.short}|${a.headsign}`;


export interface StopGroup {
  key: string;
  name: string;
  ids: string[];
  spot: Spot;
  corners: Spot[];
  d: number;
  lines: Line[];
}

const placed = (net: Network): TransitStop[] => [...net.stops.values()].filter((s) => s.stop).map((s) => ({ ...s.stop!, at: s.at }));

function group(net: Network, corners: Spot[], lines: Line[], me: XZ): StopGroup {
  const s = corners[0], name = stopBase(s.name), ids = corners.map((c) => c.stop!.id);
  return { key: [...ids].sort()[0], name, ids, spot: { ...s, name }, corners, d: dist(s.at, me), lines };
}

export function nearby(net: Network, me: XZ, n = 6): StopGroup[] {
  return nearbyStops(placed(net), net.served, me, n).map((g) => group(net, g.stops.map((s) => net.stops.get(s.id)!), g.lines, me));
}

export function groupOf(net: Network, id: string, me: XZ): StopGroup | null {
  const s = net.stops.get(id);
  if (!s?.stop) return null;
  const k = stopGroup(s.name), live = net.served.has(id);
  const corners = [...net.stops.values()].filter((o) => o.stop && (o === s || (stopGroup(o.name) === k && dist(o.at, s.at) < 250 && (!live || net.served.has(o.stop.id)))))
    .sort((a, b) => dist(a.at, me) - dist(b.at, me));
  const lines = [...new Set(corners.flatMap((c) => net.served.get(c.stop!.id) ?? []))].sort((a, b) => a.shortName.localeCompare(b.shortName, 'en', { numeric: true }));
  return group(net, corners, lines, me);
}

export function unique(lines: readonly Line[]) {
  const seen = new Set<string>();
  return lines.filter((l) => !seen.has(l.shortName) && !!seen.add(l.shortName));
}

export function stopFacts(g: StopGroup, info: Map<string, StopInfo>) {
  const codes = [...new Set(g.corners.map((c) => c.stop?.code).filter(Boolean))];
  const shelter = g.corners.some((c) => info.get(c.stop!.id)?.shelter ?? c.stop!.shelter);
  const one = g.corners.length === 1 ? info.get(g.ids[0]) : undefined;
  return [codes.length === 1 ? `Stop ${codes[0]}` : '', one && Number.isFinite(one.yaw) ? bound(one.yaw) : '', shelter ? 'Shelter' : ''].filter(Boolean) as string[];
}


type Pattern = Line['patterns'][number];
export interface Direction { key: string; dest: string; dir: string; pattern: Pattern; headsign: string }

const isLoop = (p: Pattern) => p.points.length > 2 && dist(p.points[0], p.points[p.points.length - 1]) < 60;

export function directions(l: Line, net: Pick<Network, 'stops'>): Direction[] {
  const by = new Map<string, Direction>();
  for (const p of l.patterns) {
    const { dest, dir } = splitHead(p.headsign);
    const last = net.stops.get(p.stops?.[p.stops.length - 1])?.name;
    const name = dest || (last ? stopBase(last) : l.name), key = `${dir}|${name}`;
    const had = by.get(key);
    if (!had || (p.stops?.length ?? 0) > (had.pattern.stops?.length ?? 0)) by.set(key, { key, dest: name, dir, pattern: p, headsign: p.headsign });
  }
  return [...by.values()];
}

export function endpoints(l: Line) {
  const best = new Map<string, { dest: string; n: number }>();
  for (const p of l.patterns) {
    const h = splitHead(p.headsign), dest = h.dest.split(' – ')[0], n = p.stops?.length ?? 0, k = h.dir || dest;
    if (dest && n > (best.get(k)?.n ?? -1)) best.set(k, { dest, n });
  }
  const heads = [...new Set([...best.values()].map((b) => b.dest))];
  return heads.length ? toward(heads.slice(0, 2).join(' · ')) : '';
}

export const often = (f: string) => f.replace(/^every\s+/i, '');

export class Glance {
  private at = -Infinity;
  private from: XZ | null = null;
  private lines: Line[] | null = null;
  private group: StopGroup | null = null;
  private got: { group: StopGroup | null; next?: Arrival; live: boolean } = { group: null, live: false };
  private board: (ids: string[]) => Board;
  constructor(board: (ids: string[]) => Board) { this.board = board; }

  read(net: Network, me: XZ, now: number) {
    const moved = !this.from || dist(this.from, me) > 30 || this.lines !== net.lines;
    if (!moved && now - this.at < 2 && now >= this.at) return this.got;
    if (moved) { this.group = nearby(net, me, 1)[0] ?? null; this.from = me; this.lines = net.lines; }
    this.at = now;
    const b = this.group ? board(this.board, this.group.ids) : { title: '', list: [] };
    this.got = { group: this.group, next: b.list[0], live: isLive(b) };
    return this.got;
  }
}
function board(f: (ids: string[]) => Board, ids: string[]): Board { try { return tidyBoard(f(ids)); } catch { return { title: '', list: [] }; } }

export const stopCount = (l: Line, net: Pick<Network, 'stops'>) => new Set([...l.stops].map((id) => stopGroup(net.stops.get(id)?.name ?? id))).size;

export function nearestOn(l: Line, net: Pick<Network, 'stops'>, me: XZ): { spot: Spot; d: number } | null {
  let best: Spot | undefined, bd = Infinity;
  for (const id of l.stops) { const s = net.stops.get(id); if (s && dist(s.at, me) < bd) { bd = dist(s.at, me); best = s; } }
  return best ? { spot: best, d: bd } : null;
}

export function pickDirection(dirs: Direction[], net: Pick<Network, 'stops'>, me: XZ, ids: readonly string[] = [], head = ''): number {
  if (head) { const i = dirs.findIndex((d) => headsign(d.headsign) === head || splitHead(d.headsign).dest === splitHead(head).dest); if (i >= 0) return i; }
  let best = 0, low = Infinity;
  dirs.forEach((d, i) => {
    const st = d.pattern.stops ?? [];
    st.forEach((id, k) => {
      if (k === st.length - 1 && !isLoop(d.pattern)) return;
      const s = net.stops.get(id);
      if (!s) return;
      const v = (ids.length && !ids.includes(id) ? 1e6 : 0) + dist(s.at, me) - st.length * 0.01;
      if (v < low) { low = v; best = i; }
    });
  });
  return best;
}

export interface Call { id: string; name: string; at: XZ; spot: Spot; change: Line[] }

export function calls(p: Pattern, l: Line, net: Network): Call[] {
  const out: Call[] = [];
  for (const id of p.stops ?? []) {
    const s = net.stops.get(id);
    if (!s) continue;
    const name = stopBase(s.name);
    if (out[out.length - 1]?.name === name) continue;
    out.push({ id, name, at: s.at, spot: s, change: unique((net.served.get(id) ?? []).filter((o) => o.shortName !== l.shortName)) });
  }
  return out;
}

export const lineOf = (net: Network, r: TransitRoute | undefined) => (r ? net.lines.find((l) => l.routeIds.has(r.id)) ?? net.allLines.find((l) => l.routeIds.has(r.id)) : undefined);

export function stopToward<T extends { at: XZ }>(ahead: readonly T[], from: XZ, goal: XZ | null | undefined): T | null {
  if (!isXZ(goal)) return null;
  let best: T | null = null, d = Math.min(600, dist(from, goal) - 150);
  for (const s of ahead) { const e = dist(s.at, goal); if (e < d - (best ? 40 : 0)) { d = e; best = s; } }
  return best;
}

export function onward(a: Arrival, ids: readonly string[], net: Pick<Network, 'stops'>): { pattern: Pattern; ahead: Spot[] } | null {
  if (!a.line) return null;
  for (const p of a.line.patterns) {
    if (headsign(p.headsign) !== a.headsign) continue;
    const st = p.stops ?? [], i = st.findIndex((id) => ids.includes(id));
    if (i < 0) continue;
    const rest = isLoop(p) ? [...st.slice(i + 1), ...st.slice(0, i)] : st.slice(i + 1);
    if (!rest.length) continue;
    return { pattern: p, ahead: rest.map((id) => net.stops.get(id)).filter((s): s is Spot => !!s) };
  }
  return null;
}

export function resumes(net: Pick<Network, 'allLines'>, hour: number): number | null {
  let best = Infinity;
  for (const l of net.allLines) for (const p of l.patterns) {
    const h = hoursOf(p.id);
    if (!h) continue;
    const wait = (((h[0] - hour) % 24) + 24) % 24;
    if (wait > 0 && wait < best) best = wait;
  }
  return best < Infinity ? (hour + best) % 24 : null;
}


export interface Ride {
  bus: Bus;
  dest: string;
  dir: string;
  label: string;
  target: TransitStop | null;
  requested: boolean;
  standing: boolean;
  ahead: TransitStop[];
  left: number;
  then: string;
}

export function rideOf(bus: Bus, requested?: TransitStop | null): Ride {
  const { dest, dir } = splitHead(bus.headsign);
  const at = bus.atStop ?? null, next = bus.nextStop ?? null;
  const ahead = [...(bus.upcoming ?? (next && !at ? [next] : []))];
  const k = requested ? ahead.findIndex((s) => s.id === requested.id) : -1;
  const base = { bus, dest: dest || bus.route.name, dir, ahead };
  if (requested && k >= 0) {
    return { ...base, label: 'Getting off at', target: requested, requested: true, standing: !!at, left: k + 1,
      then: k > 0 ? `${plural(k + 1, 'stop')} · next ${stopBase(ahead[0].name)}` : 'Your stop is next' };
  }
  if (at) return { ...base, label: 'Now at', target: at, requested: false, standing: true, left: 0, then: ahead[0] ? `Next ${stopBase(ahead[0].name)}` : 'End of the line' };
  const t = ahead[0] ?? next;
  return { ...base, label: 'Next stop', target: t, requested: false, standing: false, left: t ? 1 : 0,
    then: ahead[1] ? `Then ${stopBase(ahead[1].name)}` : t && bus.upcoming ? 'Last stop on this line' : '' };
}

export const rideKey = (r: Ride | null) => (r ? [r.bus.route.id, r.dest, r.label, r.target?.id, r.standing, r.ahead.length, r.ahead[0]?.id].join('|') : '');

export function rideLength(from: XZ, ahead: readonly { at: XZ }[], i: number) {
  let m = 0, p = from;
  for (let k = 0; k <= i && k < ahead.length; k++) { m += dist(p, ahead[k].at); p = ahead[k].at; }
  return m;
}

export class Leg {
  private key = '';
  private most = 0;
  progress(key: string, left: number) {
    if (key !== this.key) { this.key = key; this.most = 0; }
    this.most = Math.max(this.most, left, 1);
    return clamp(1 - left / this.most, 0, 1);
  }
}

export const busAt = (b: Bus): XZ | null => { const p = b.vehicle?.position; return p && Number.isFinite(p.x) && Number.isFinite(p.z) ? [p.x, p.z] : null; };


export interface View { cx: number; cz: number; k: number }

export function fit(pts: readonly XZ[], w: number, h: number, o: { pad?: number; top?: number; bottom?: number; min?: number; max?: number } = {}): View {
  const pad = o.pad ?? 28, top = o.top ?? pad, bottom = o.bottom ?? pad;
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const p of pts) { if (!isXZ(p)) continue; x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); }
  if (x0 > x1) return { cx: 0, cz: 0, k: 1 };
  const iw = Math.max(20, w - pad * 2), ih = Math.max(20, h - top - bottom), min = o.min ?? 200;
  const k = Math.min(iw / Math.max(min, x1 - x0), ih / Math.max(min * (ih / iw), z1 - z0), o.max ?? 2);
  return { cx: (x0 + x1) / 2, cz: (z0 + z1) / 2 - (top - bottom) / 2 / k, k };
}

export function within(v: View, w: number, h: number, b: { minX: number; minZ: number; maxX: number; maxZ: number } | undefined, fill = false): View {
  if (!b) return v;
  const k = fill ? Math.max(v.k, w / (b.maxX - b.minX), h / (b.maxZ - b.minZ)) : v.k;
  const one = (c: number, half: number, lo: number, hi: number) => (hi - lo <= half * 2 ? (lo + hi) / 2 : clamp(c, lo + half, hi - half));
  return { cx: one(v.cx, w / 2 / k, b.minX, b.maxX), cz: one(v.cz, h / 2 / k, b.minZ, b.maxZ), k };
}

export function thin<T>(pts: readonly T[], xy: (p: T) => [number, number], gap: number): T[] {
  if (pts.length < 3) return [...pts];
  const end = xy(pts[pts.length - 1]), out = [pts[0]];
  let last = xy(pts[0]);
  for (let i = 1; i < pts.length - 1; i++) {
    const q = xy(pts[i]);
    if (Math.hypot(q[0] - last[0], q[1] - last[1]) >= gap && Math.hypot(q[0] - end[0], q[1] - end[1]) >= gap) { out.push(pts[i]); last = q; }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

export function rideEta(bus: Bus, board: readonly { route: TransitRoute; headsign: string; eta: number }[], metres: number): number | null {
  const a = board.find((q) => q?.route?.id === bus.route.id && q.headsign === bus.headsign);
  if (!a || !Number.isFinite(a.eta)) return null;
  return a.eta <= metres / 2.5 + 90 && a.eta >= metres / 20 - 10 ? a.eta : null;
}

export function between(pts: readonly XZ[], from: XZ, to: XZ): readonly XZ[] {
  const near = (p: XZ, start = 0) => { let k = start, d = Infinity; for (let i = start; i < pts.length; i++) { const e = dist(pts[i], p); if (e < d) { d = e; k = i; } } return k; };
  if (pts.length < 2) return pts;
  const a = near(from), b = near(to, a);
  return b > a ? [from, ...pts.slice(a + 1, b + 1)] : pts;
}
