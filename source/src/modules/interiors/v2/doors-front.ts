import type { Entrance } from '../../../core/data.ts';
import { familyOf } from '../arch.ts';
import { needsWayfinding } from '../gen/wayfinding.ts';
import type { Kind, Use } from '../kinds.ts';
import { shade, type Mat, type Mesher } from '../mesher.ts';
import { isBackstage, type Cut, type Door, type Plan, type PRoom } from '../plan.ts';
import { isDwelling } from '../trim-rules.ts';
import type { Floor } from './pass.ts';

export type FrontKind = NonNullable<Entrance['door']>;
export interface Front { kind: FrontKind; col: number; frame: number; painted: boolean; home: boolean; pair: boolean }

const SMALL = 600;
const HOMES = /^(house|residential|home|greek_house)$/;
const LIVING = new Set<Kind>(['living', 'bedroom', 'apartment', 'dining_room', 'hall']);
const WORKS = /warehouse|industrial|utility|workshop|auto_shop|garage|parking/;
const SHED = /barn|shed/;
const KINDS = new Set<string>(['glass', 'glazed_wood', 'wood', 'metal', 'overhead']);
const WOODS = [0x7a5234, 0x8a6444, 0x64432c];
const PAINTS = [0x3f5a4c, 0x7c3a32, 0x3d5270, 0xe4dfd4];
const GLASS: Front = { kind: 'glass', col: 0x6a6c70, frame: 0x3a3c40, painted: false, home: false, pair: false };
const hex = (s?: string) => (typeof s === 'string' && /^#?[0-9a-f]{6}$/i.test(s) ? parseInt(s.replace('#', ''), 16) : undefined);
const isPaint = (c: number) => { const r = c >> 16, g = (c >> 8) & 255, b = c & 255; return r - b < 24 || g > r || r - g > 60; };
const fronts = new WeakMap<Plan, Map<Door, Front>>();

interface Place { host: string; use: Use; old: boolean; home: boolean; walkup: boolean; small: boolean; seed: number }

export function frontFor(at: Place, r: PRoom, e: Entrance | undefined, main: boolean): Front | undefined {
  const house = HOMES.test(at.host), shop = e?.kind === 'storefront' || (!!r.src.tenant && !house);
  const lived = at.use === 'apartments' || at.use === 'house' || at.use === 'dorm';
  const home = !shop && (at.home || !!r.src.unit || (lived && (LIVING.has(r.kind) || (isDwelling(r, at.host) && r.kind !== 'kitchen'))));
  if (!home && !at.small) return undefined;
  const tag = (e?.kind ?? '').toLowerCase(), works = WORKS.test(at.host) || at.use === 'industrial' || at.use === 'parking';
  const back = /service|emergency|^exit|freight|staff|utility|maintenance/.test(tag);
  const said: FrontKind | undefined = e?.door && KINDS.has(e.door) ? e.door : undefined;
  let kind = said;
  if (!kind) {
    if (/garage|loading|vehicle|dock/.test(tag) || r.kind === 'garage') kind = 'overhead';
    else if (shop) kind = 'glass';
    else if (home) kind = at.seed % 2 ? 'glazed_wood' : 'wood';
    else if (at.walkup && !back) kind = 'glazed_wood';
    else if (SHED.test(at.host) || (at.use === 'worship' && !back)) kind = 'wood';
    else if (works || back || (isBackstage(r.kind) && r.kind !== 'kitchen')) kind = 'metal';
    else if (at.old && main && at.use !== 'commercial') kind = 'glazed_wood';
    else kind = 'glass';
  }
  if (home && (kind === 'glass' || kind === 'metal')) kind = 'glazed_wood';
  if (home && kind === 'overhead' && r.kind !== 'garage' && r.kind !== 'workshop' && r.kind !== 'storage') kind = 'wood';
  const own = kind === said ? hex(e?.doorColor) : undefined, wood = WOODS[at.seed % 3];
  const pair = !home || (e?.width ?? 0) >= 1.6;
  switch (kind) {
    case 'glass': return GLASS;
    case 'metal': return { kind, col: own ?? 0x6f757a, frame: 0x55595d, painted: true, home, pair };
    case 'overhead': return { kind, col: own ?? (home || SHED.test(at.host) ? 0xd8d4ca : 0x9a9d9e), frame: 0x6a6c70, painted: true, home, pair };
    case 'wood': case 'glazed_wood': {
      const col = own ?? (home && !at.old && at.seed % 3 === 0 ? PAINTS[(at.seed >> 2) % 4] : wood);
      const painted = own !== undefined ? isPaint(own) : col !== wood;
      const frame = r.look?.classic && r.look.frame !== undefined ? r.look.frame : home && !at.old ? 0xece8e0 : painted ? 0xd8d2c6 : shade(col, 0.85);
      return { kind, col, frame, painted, home, pair };
    }
    default: { const never: never = kind; return never; }
  }
}

export function fitFronts(f: Pick<Floor, 'plan' | 'L' | 'b' | 'use'>) {
  const p = f.plan, host = p.host;
  if (!p.doors.some((d) => d.kind === 'exit') || needsWayfinding(p, f.L)) return;
  const area = p.rooms.reduce((s, r) => s + r.area, 0);
  const at: Place = {
    host, use: f.use, old: (p.family ?? familyOf(f.b)) === 'historic',
    home: HOMES.test(host) || (f.use === 'house' && /^(apartments?|)$/.test(host)),
    walkup: f.use === 'apartments' && /^apartments?$/.test(host) && f.L.floors.length <= 3,
    small: area < SMALL || SHED.test(host),
    seed: [...(f.b.id ?? '')].reduce((s, c) => (s * 31 + c.charCodeAt(0)) % 9973, 7),
  };
  const map = new Map<Door, Front>(), lead = p.exits.find((e) => e.out.main) ?? p.exits[0];
  for (const d of p.doors) {
    if (d.kind !== 'exit') continue;
    const bound = p.exits.filter((q) => q.door === d), e = bound.find((q) => q.out.main) ?? bound.find((q) => q.out.door) ?? bound[0], r = p.rooms[d.a];
    const got = frontFor(at, r, e?.out, e === lead);
    if (!got) continue;
    map.set(d, r.src.space && !r.src.space.derived && !got.home && !e?.out.door ? GLASS : got);
  }
  if (map.size) fronts.set(p, map);
}

export const frontOf = (p: Plan, d: Door | undefined) => (d ? fronts.get(p)?.get(d) : undefined);

export const unsigned = (p: Plan, d: Door | undefined) => !!frontOf(p, d);

export function drawFront(M: Mesher, p: Plan, d: Door | undefined, c: Cut, zc: number, sg: number): boolean {
  const F = frontOf(p, d);
  if (!F || F.kind === 'glass') return false;
  const x0 = c.t0 + 0.06, W = c.t1 - c.t0 - 0.12, H = c.y1 - 0.06, T = 0.05, z = zc + sg * 0.06, face = z + (sg * T) / 2;
  const box = (m: Mat, col: number, x: number, y: number, w: number, h: number, t = T) => M.box(m, col, x0 + x, y, z, w, h, t, 'b');
  const patch = (m: Mat, col: number, x: number, y: number, w: number, h: number, lift = 0.004) => M.quad(m, col, [x0 + x - (sg * w) / 2, y, face + sg * lift], [sg * w, 0, 0], [0, h, 0]);
  const knob = (x: number, y: number, col: number, w = 0.05, h = 0.05) => M.box('metal', col, x0 + x, y, face + sg * 0.03, w, h, 0.06);
  const glazed = (m: Mat, col: number, cx: number, w: number, side: number, y0: number, y1: number, h: number, base = 0) => {
    const pw = w - 2 * side;
    box(m, col, cx, base, w, y0 - base); box(m, col, cx, y1, w, base + h - y1);
    for (const k of [-1, 1]) box(m, col, cx + (k * (w - side)) / 2, y0, side, y1 - y0);
    M.quad('glass', 0xffffff, [x0 + cx - (sg * pw) / 2, y0, z], [sg * pw, 0, 0], [0, y1 - y0, 0]);
  };

  if (F.kind === 'overhead') {
    box('paint', F.col, W / 2, 0, W, H);
    const n = Math.max(4, Math.round(H / 0.5)), cols = Math.max(2, Math.round(W / 0.7)), cw = W / cols, rh = H / n;
    for (let i = 1; i < n; i++) patch('paint', shade(F.col, 0.7), W / 2, i * rh, W, 0.025);
    for (let i = 0; i < n; i++) for (let j = 0; j < cols; j++) patch('paint', shade(F.col, 0.9), (j + 0.5) * cw, i * rh + 0.1, cw - 0.16, rh - 0.18);
    for (const x of [0.03, W - 0.03]) M.box('metal', 0x77797c, x0 + x, 0, face + sg * 0.02, 0.05, H, 0.04, 'b');
    knob(W / 2, 0.4, 0x55585c, 0.2, 0.04);
    return true;
  }
  const top = H > 2.25 ? 2.1 : H;
  if (F.kind === 'metal') {
    const n = W > 1.55 ? 2 : 1, lw = W / n;
    if (top < H) box('paint', F.frame, W / 2, top, W, H - top, 0.08);
    for (let i = 0; i < n; i++) {
      const cx = (i + 0.5) * lw;
      box('paint', F.col, cx, 0, lw - 0.01, top);
      M.box('metal', 0xb0b0b0, x0 + cx, 1, face + sg * 0.04, lw - 0.2, 0.05, 0.05);
      patch('metal', 0x9a9ea2, cx, 0.03, lw - 0.08, 0.25);
    }
    return true;
  }

  const m: Mat = F.painted ? 'paint' : 'wood', brass = F.home ? 0xb89a5a : 0x8a8070;
  const trim: Mat = F.frame === 0xece8e0 || F.painted ? 'paint' : 'wood';
  const n = W > 1.4 && (F.pair || W > 2.0) ? (W > 2.7 ? 3 : 2) : 1;
  const want = n * (n > 1 ? 0.92 : 0.98), span = W - want > 0.3 ? want : W, lw = span / n, left = (W - span) / 2;
  const panel = (mat: Mat, col: number, cx: number, y: number, w: number, h: number) => { patch(mat, shade(col, 0.82), cx, y, w, h); patch(mat, col, cx, y + 0.035, w - 0.07, h - 0.07, 0.008); };
  if (top < H) {
    glazed(trim, F.frame, W / 2, W, 0.05, top + 0.06, H - 0.03, H - top, top);
    const k = Math.max(2, Math.round(W / 0.5));
    for (let i = 1; i < k; i++) box(trim, F.frame, (i * W) / k, top + 0.06, 0.03, H - top - 0.09, 0.03);
  }
  if (left > 0) for (const cx of [left / 2, W - left / 2]) {
    const side = Math.min(0.06, left / 5);
    glazed(trim, F.frame, cx, left, side, 0.75, top - 0.1, top);
    box(trim, F.frame, cx, 1.4, left - 2 * side, 0.03, 0.03);
    if (left > 0.3) panel(trim, F.frame, cx, 0.18, left - 0.14, 0.45);
  }
  for (let i = 0; i < n; i++) {
    const cx = left + (i + 0.5) * lw, pw = Math.min(lw - 0.28, 0.8), w = lw - (n > 1 ? 0.012 : 0);
    if (F.kind === 'glazed_wood') {
      const y0 = 1.2, y1 = top - 0.16, side = (w - pw) / 2;
      glazed(m, F.col, cx, w, side, y0, y1, top);
      box(m, F.col, cx, (y0 + y1) / 2, pw, 0.035, 0.03);
      box(m, F.col, cx, y0, 0.035, y1 - y0, 0.03);
      panel(m, F.col, cx, 0.2, pw, 0.75);
    } else {
      box(m, F.col, cx, 0, w, top);
      for (const k of [-1, 1]) {
        panel(m, F.col, cx + k * (pw / 4 + 0.02), 0.2, pw / 2 - 0.04, 0.72);
        panel(m, F.col, cx + k * (pw / 4 + 0.02), 1.14, pw / 2 - 0.04, top - 1.32);
      }
    }
    const hx = n > 1 && i === n - 1 ? cx - lw / 2 + 0.08 : cx + lw / 2 - 0.08;
    knob(hx, 0.98, brass);
    if (F.home && n === 1) knob(hx, 1.1, brass, 0.035, 0.035);
  }
  return true;
}
