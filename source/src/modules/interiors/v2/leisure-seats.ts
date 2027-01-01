import type { XZ } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import { CATALOG } from '../catalog.ts';
import { itemRect, type Item } from '../furnish.ts';
import { clamp, inset, rArea, rd, rw } from '../geom.ts';
import type { PRoom } from '../plan.ts';
import { Frame, listed, Room, type Piece } from './leisure-kit.ts';
import type { Floor, Laid } from './pass.ts';

interface Rows { seat: Piece; c: number; from: number; to: number; pitch: number; aisle: number; edge: number;   most: number; centre: boolean; budget: number; wide?: number; fixed?: boolean; paired?: boolean }
interface Seating { seats: Item[]; c: number; centre: boolean }

function rows(R: Room, F: Frame, o: Rows): Seating {
  const gap = o.seat.w < 1 ? 0.08 : 0.02, step = o.seat.w + gap, half = F.W / 2 - o.edge;
  let best: Seating & { score: number } = { seats: [], c: o.c, centre: false, score: -1 };
  const centres = o.fixed ? [o.c] : [...new Set([o.c, F.W / 2, F.W / 2 - 1, F.W / 2 + 1])];
  const nave = o.fixed && o.centre && half * 2 - o.aisle >= step * (o.seat.w < 1 ? 4 : 2);
  for (const c of centres) for (const blocks of nave ? [2, 4] : o.centre ? [2, 4, 1, 3] : [1, 3, 2, 4]) for (const dv of [0, 0.4]) {
    const span = (half * 2 - (blocks - 1) * o.aisle) / blocks, per = Math.min(o.most, Math.floor((span + gap) / step));
    if (per < (o.seat.w < 1 ? 2 : 1)) continue;
    const bw = per * step, cols: number[] = [];
    for (let b = 0; b < blocks; b++) for (let i = 0; i < per; i++) cols.push((b - (blocks - 1) / 2) * (bw + o.aisle) + (i - (per - 1) / 2) * step);
    if (o.wide) {
      const edge = (blocks * bw + (blocks - 1) * o.aisle) / 2 + o.aisle;
      for (let i = 0; i < per && edge + (i + 1) * step < o.wide; i++) for (const s of [-1, 1]) cols.push(s * (edge + (i + 0.5) * step));
    }
    cols.sort((a, b) => Math.abs(a) - Math.abs(b));
    const seats: Item[] = [];
    for (let v = o.from + dv + o.seat.d / 2, n = 0; v + o.seat.d / 2 <= o.to && seats.length < o.budget; v += o.pitch, n++) {
      if (n > 0 && n % 12 === 0) v += 1.2;
      const fits = (k: number) => {
        const it = R.put(F, o.seat, c + k, v, 2), q = itemRect(it);
        if (Math.abs(c + k - F.W / 2) + o.seat.w / 2 > half + 0.05 && !(o.wide && R.holds(inset(q, -o.edge)))) return null;
        return R.free(q) ? it : null;
      };
      for (const k of cols) {
        const it = fits(k);
        if (it && (!o.fixed || (!o.paired && Math.abs(k) + o.seat.w / 2 <= half + 0.05) || fits(-k))) seats.push(it);
      }
    }
    const centre = blocks % 2 === 0, score = seats.length * (centre === o.centre ? 1.15 : 1) - Math.abs(c - o.c) * 0.5 - (blocks > 2 ? 0.3 : 0);
    if (score > best.score) best = { seats, c, centre, score };
  }
  for (const it of best.seats) R.one(it);
  return best;
}

function fullest(R: Room, frames: Frame[], make: (R: Room, F: Frame) => { got: Laid; n: number } | undefined, clear: number): Laid | undefined {
  let best: { got: Laid; n: number } | undefined;
  frames.slice(0, 3).forEach((F, i) => {
    const t = make(i ? new Room(R.f, R.r, clear) : R, F);
    if (t && (!best || t.n > best.n * 1.3)) best = t;
  });
  return best?.got;
}

function dais(R: Room, F: Frame, want: number, least: number, depth: number, h: number, tint: number) {
  for (let w = want; w >= least - 1e-6; w -= Math.max(0.5, want * 0.12)) for (const k of [0, 1, -1, 2, -2, 3, -3, 4, -4]) {
    const c = F.W / 2 + k * 0.8;
    if (c - w / 2 < 0.3 || c + w / 2 > F.W - 0.3) continue;
    const wall = R.wallAt(F, c);
    let v0 = 0.1;
    if (wall && wall.off < 4) {
      const back = wall.v + 0.05;
      if (R.free(inset(F.box(c - w / 2, back, c + w / 2, depth), 0.02))) v0 = back;
    }
    const it = R.put(F, R.own('dais', w, h, depth - v0), c, (v0 + depth) / 2, 0, { tint });
    if (!R.free(inset(itemRect(it), 0.02))) continue;
    R.add(it);
    return { c, w, v0, v1: depth, h, it };
  }
  return null;
}

function beside(R: Room, F: Frame, p: Piece, c: number, e: number, v: number) {
  for (const dv of [0, 0.5, 1.0, -0.4]) for (const de of [0, 0.4, 0.9]) for (const s of [1, -1]) if (R.one(R.put(F, p, c + s * (e + de), v + dv, 0))) return;
}

const upon = (R: Room, F: Frame, p: Piece, u: number, v: number, y: number, f: 0 | 1 | 2 | 3 = 0) => R.add(R.put(F, p, u, v, f, { y, solid: false }));

function backing(R: Room, F: Frame, need: number, cover = false) {
  let best = 0;
  for (const s of R.sides) {
    if (s.n[0] * F.n[0] + s.n[1] * F.n[1] < 0.95) continue;
    const [u, v] = F.of(s.at(s.len / 2));
    if (v > 1 || v < -4 || Math.abs(u - F.W / 2) > F.W / 3) continue;
    for (const [a, b] of R.clear(s, 0, 2.2, 0.25, cover)) best = Math.max(best, Math.min(need, b - a));
  }
  return best / need;
}

const NONCHRISTIAN = /unitarian|universalist|jewish|synagog|chabad|hillel|mosque|islam|muslim|hindu|buddh|zen|baha|sikh|scientis|multi.?faith|interfaith|reflect|meditat|hospital|funeral|mausoleum|foundation|medical|health/;

function hostCross(f: Floor, text: string) {
  const host = `${f.b.name ?? ''} ${f.L.name ?? ''} ${text}`.toLowerCase();
  return !NONCHRISTIAN.test(host) && (f.use === 'worship' || f.L.kind === 'worship' || /church|chapel|convent|catholic|lutheran|methodist|baptist|episcopal/.test(host));
}

export function sanctuary(f: Floor, r: PRoom, chairs: boolean): Laid | undefined {
  const clear = r.area < 60 ? 1.2 : 1.6, R = new Room(f, r, clear);
  return fullest(R, R.ranked((G) => backing(R, G, Math.min(5, G.W * 0.5)) * 5 - (G.D < 5 ? 4 : 0)), (Q, F) => nave(Q, F, chairs), clear);
}

function nave(R: Room, F: Frame, chairs: boolean) {
  const { f, r } = R, small = r.area < 60;
  const cross = hostCross(f, R.text);
  const modern = chairs && R.asks(/drum_kit|display_screen|projection_screen|speaker/);
  const depth = clamp(F.D * 0.18, 2.2, 4.0), altar = R.get('altar', 'altar', 'furn_com_altar'), lectern = R.get('lectern', 'lectern', 'furn_acad_lectern');
  const wantAltar = !chairs || R.has.has('altar') || (!R.asks(/lectern|drum/) && cross);
  const D = small ? null : dais(R, F, clamp(F.W * 0.55, 4, 11), 3.4, depth, 0.3, modern ? 2 : 1) ?? (depth > 2.4 ? dais(R, F, 4, 3.4, 2.4, 0.3, modern ? 2 : 1) : null);
  let c = D?.c ?? F.W / 2, front = D?.v1 ?? 0;
  const flowers = R.own('flowers', 0.5, 1.3, 0.5);
  if (D) {
    const mid = D.v0 + (D.v1 - D.v0) * 0.45, lip = D.v1 - 0.9;
    const snug = wantAltar && D.w < altar.w + 2, side = Math.min(D.w / 2 - 0.5, wantAltar ? altar.w / 2 + 0.9 : 0);
    if (wantAltar) upon(R, F, altar, c, Math.max(D.v0 + altar.d / 2 + 0.3, snug ? D.v0 + altar.d / 2 + 0.3 : mid), D.h);
    if (snug) beside(R, F, lectern, c, D.w / 2 + 0.5, D.v1 - 0.6);
    else upon(R, F, lectern, c + (wantAltar ? side : 0), lip, D.h);
    if (R.has.has('drum_kit') && D.w > 5) upon(R, F, R.own('drums', 1.8, 1.2, 1.4), c + D.w * 0.28, mid, D.h);
    else if (wantAltar && !snug) upon(R, F, flowers, c - side, mid, D.h);
    else if (!wantAltar && !modern) upon(R, F, flowers, c + D.w * 0.3, mid, D.h);
    if (R.asks(/stage_platform|chair/) && D.w > 7 && D.v1 - D.v0 > 3) {
      const ch = R.get('chair', 'chair', 'furn_hd_venues_banquet_chair');
      for (const s of [-1, 1]) for (let i = 0; i < 2; i++) upon(R, F, ch, c + s * (D.w / 2 - 0.6 - i * 0.7), D.v0 + 0.7, D.h);
    }
  } else {
    const p = wantAltar ? altar : lectern;
    let got: Item | null = null;
    for (const k of [0, 0.5, -0.5, 1, -1, 1.5, -1.5]) for (const v of [0.9, 1.3, 1.8]) if (!got) got = R.one(R.put(F, p, F.W / 2 + k, v, 0));
    got ??= R.against(p, F.at(F.W / 2, 0), { front: 0.6 });
    if (!got) return undefined;
    const [u, v] = F.of([got.x, got.z]);
    c = u; front = v + p.d / 2;
    if (wantAltar && (!small || R.has.has('lectern'))) beside(R, F, lectern, c, altar.w / 2 + 0.5, v + 0.2);
  }
  const top = Math.min(r.h - 0.25, 6.5);
  let focus: Item | null = null;
  if (!modern) for (const w of [4.2, 3.4, 2.6, 1.8]) if (!focus && w < F.W * 0.7) {
    const wall = R.wallAt(F, c);
    if (wall && wall.off < 4.5) focus = R.hang(wall.s, R.own('reredos', w, top, 0.2, true), wall.t, 0, { tint: cross ? 0 : 1 }, true);
  }
  if (!focus && cross) {
    const h = clamp(r.h - 2.2, 0.8, 2.2), p = R.own('cross', h * 0.6, h, 0.08, true), y = Math.min(r.h - h - 0.2, 1.9);
    focus = R.mount(F, p, c, y);
    const near = R.sides.filter((s) => s.n[0] * F.n[0] + s.n[1] * F.n[1] > 0.7 && F.of(s.at(s.len / 2))[1] < 1.5).sort((a, b) => Math.abs(F.of(a.at(a.len / 2))[0] - c) - Math.abs(F.of(b.at(b.len / 2))[0] - c));
    for (const s of near) if (!focus) focus = R.hang(s, p, s.len / 2, y);
    if (!focus && r.h > 3.6) { const w = R.wallAt(F, c), k = Math.min(h, r.h - 2.9); if (w && k > 0.6) focus = R.hang(w.s, p, w.t, 2.75, { w: k * 0.6, h: k }); }
  }
  if (R.asks(/screen/) || modern) {
    const sc = R.get('screen', 'projection_screen', 'furn_acad_projection_screen'), k = Math.min(1, (r.h - 1.5) / sc.h, (F.W * 0.28) / sc.w);
    const o = { w: sc.w * k, h: sc.h * k }, y = Math.min(1.5, r.h - o.h - 0.2), off = modern && !focus ? 0 : (D?.w ?? 4) / 2 + o.w / 2;
    if (off) for (const s of [-1, 1]) R.mount(F, sc, c + s * off, y, o); else R.mount(F, sc, c + 0.8, y, o);
  }
  if (R.has.has('baptismal_font')) { const p = R.own('font', 0.7, 1, 0.7); if (![-1, 1].some((s) => R.one(R.put(F, p, c + s * ((D?.w ?? 3) / 2 + 0.8), front + 0.2, 0), 0.2))) R.against(p, F.at(c, 0), { front: 0.5 }); }
  if (!small && (!R.has.size || R.asks(/piano|organ/) || !chairs)) {
    const grand = R.has.has('grand_piano'), p = grand ? R.get('piano', 'grand_piano', 'furn_acad_grand_piano') : R.get('piano', 'piano', 'furn_acad_piano_upright');
    const e = (D?.w ?? 2.5) / 2 + (grand ? p.d : p.w) / 2 + 0.5;
    const got = [1, -1].some((s) => R.one(R.put(F, p, c + s * e, Math.max(p.d / 2 + 0.3, front - 0.6), grand ? (s > 0 ? 3 : 1) : 0), 0.2));
    if (!got) R.against(R.get('piano', 'piano', 'furn_acad_piano_upright'), F.at(c, 0));
  }
  R.walks(small ? 0.9 : 1.1, D ? [itemRect(D.it)] : []);
  let seat = chairs ? R.get('chair', 'chair', 'furn_hd_venues_banquet_chair') : R.get('pew', 'pew', 'furn_com_pew');
  const tight = r.area < 160, from = front + clamp(F.D * 0.1, small ? 0.8 : 1.2, 2.4), to = F.D - (small ? 0.8 : tight ? 1.1 : 1.5), aisle = tight ? 1.2 : 1.4, edge = small ? 0.4 : tight ? 0.9 : 1.1;
  if (!chairs && F.W - edge * 2 < seat.w * 2 + aisle && F.W - edge * 2 >= 4.4 + aisle) seat = { ...seat, w: Math.floor(((F.W - edge * 2 - aisle) / 2 - 0.05) * 10) / 10 };
  else if (!chairs && F.W - edge * 2 < seat.w) seat = { ...seat, w: Math.max(1.8, F.W - edge * 2 - 0.1) };
  const wide = rArea(r.inner) < r.area * 0.9 ? Math.max(rw(r.box), rd(r.box)) / 2 : 0;
  const { seats, c: mid, centre } = rows(R, F, { seat, c, from, to, pitch: chairs ? 1.0 : 1.15, aisle, edge, most: chairs ? 8 : 3, centre: true, budget: chairs ? (small ? 8 : R.low ? 70 : 160) : R.low ? 24 : 48, wide, fixed: true });
  if (seats.length < (chairs ? 4 : 1)) return undefined;
  if (centre && !modern && seats.length > 2) {
    const end = Math.max(...seats.map((s) => F.of([s.x, s.z])[1])) + 0.5;
    R.add(R.put(F, R.own('runner', aisle - 0.3, 0.01, end - front, true), mid, (front + end) / 2, 0));
  }
  if (!modern && !small && r.h > 3 && cross) {
    const h = clamp(r.h - 1.6, 1.6, 3.4), win = R.own('lancet', h * 0.36, h, 0.1, true);
    const flanks = R.sides.filter((s) => Math.abs(s.n[0] * F.n[0] + s.n[1] * F.n[1]) < 0.1);
    R.spread(() => win, 4, 10, () => 1.0, flanks);
  }
  if (!small) R.stand(F.at(c - Math.min(2.2, (D?.w ?? 3) / 2), front + 0.7), F.dir(0), 'staff');
  if (chairs && seats.length > 12) for (let i = 0; i < 2; i++) R.sit(seats[Math.floor(R.R() * seats.length)]);
  return { got: R.done(), n: seats.length * (D ? 1.1 : 1) * (focus || !cross ? 1.6 : 1) };
}

export function overflow(was: Laid): Laid | undefined {
  const items = was.items.filter((i) => !['altar', 'piano', 'lectern'].includes(i.kind));
  return items.length < was.items.length && items.some((i) => i.kind === 'pew') ? { items, npcs: was.npcs } : undefined;
}

export function cinema(f: Floor, r: PRoom): Laid | undefined {
  const R = new Room(f, r, 1.4);
  const frames = R.ranked((G) => backing(R, G, Math.min(8, G.W * 0.7), true) * 8 + (G.D < 6.5 ? -6 : 0) + (G.W < 5.5 ? -4 : 0) + (r.area > 200 && G.D < G.W ? -10 : 0));
  return fullest(R, frames.slice(0, r.area > 200 ? 2 : 3), screenRoom, 1.4);
}

function screenRoom(R: Room, F: Frame) {
  const { r } = R, big = r.area > 200;
  const h = Math.min(r.h - 0.1, 7);
  let screen: Item | null = null;
  for (const k of [0.85, 0.75, 0.65, 0.55, 0.45]) if (!screen) {
    const w = Math.min(F.W * k, big ? 16 : h * 2.4);
    if (w < 2.6) break;
    screen = R.mount(F, R.own('cinema', w, h, 0.3, true), F.W / 2, 0, { tint: Math.floor(R.R() * 3) }, true);
  }
  if (!screen) return undefined;
  const [c, v0] = F.of([screen.x, screen.z]);
  const sp = R.extra('furn_util_speaker', 'speaker');
  if (sp && sp.h < r.h - 0.2) for (const s of [-1, 1]) R.one(R.put(F, sp, c + s * (screen.w / 2 + 0.5), Math.max(0, v0) + 0.5, 0));
  R.walks(1.2);
  const soft = R.has.has('lounge_chair') && !R.has.has('theater_seat');
  const seat = soft ? R.get('armchair', 'lounge_chair') : R.get('seat_row', 'theater_seat', 'furn_com_theater_seats');
  const from = Math.max(0, v0) + clamp(screen.w * 0.5, 2.0, 5.5), edge = big ? 1.4 : 1.0;
  const { seats } = rows(R, F, { seat, c, from, to: F.D - (big ? 2 : 1.0), pitch: soft ? seat.d + 0.6 : 1.2, aisle: 1.2, edge, most: soft ? 5 : 3, centre: big, budget: R.low ? 24 : 44 });
  if (seats.length < 2) return undefined;
  const flanks = R.sides.filter((s) => Math.abs(s.n[0] * F.n[0] + s.n[1] * F.n[1]) < 0.1);
  if (big) for (const s of flanks) for (const [a, b] of R.clear(s, 0, 2.2, 0.5, true)) if (b - a > 1.5) R.add(R.make(R.own('drape', b - a, h - 0.3, 0.2, true), s.at((a + b) / 2, 0.2), s.n, { y: 0 }));
  for (const s of R.sides) if (!(big && flanks.includes(s))) for (const q of s.w.cuts) if (q.kind === 'window') {
    const at = s.at((q.t0 + q.t1) / 2, 0.15), y0 = Math.max(0, q.y0 - 0.5);
    if (Math.hypot(at[0] - screen.x, at[1] - screen.z) < screen.w / 2) continue;
    R.add(R.make(R.own('drape', q.t1 - q.t0 + 0.5, Math.min(r.h - 0.1, q.y1 + 0.3) - y0, 0.2, true), at, s.n, { y: y0 }));
  }
  const lamp = R.own('sconce', 0.2, 0.4, 0.2, true), post = R.own('poster', 0.7, 1.0, 0.05, true);
  if (big) { for (const s of flanks) for (let t = 2; t < s.len - 1; t += 4.5) if (R.clear(s, 0, 2.2, 0.8, true).some(([a, b]) => t > a && t < b)) R.add(R.make(lamp, s.at(t, 0.36), s.n, { y: 1.9 })); }
  else R.spread((i) => (i % 2 ? lamp : post), 2.6, 16, (p) => (p === lamp ? Math.min(1.8, r.h - 0.6) : 1.1), flanks);
  return { got: R.done(), n: seats.length };
}

export function playhouse(f: Floor, r: PRoom): Laid | undefined {
  const R = new Room(f, r, 1.3);
  return fullest(R, R.ranked((G) => backing(R, G, G.W * 0.7) * 5), house, 1.3);
}

function house(R: Room, F: Frame) {
  const { r } = R, sp = r.src.space, dark = (r.look?.drape ?? 0xffffff) < 0x404040;
  const depth = clamp(F.D * 0.3, 2.2, 4.5), D = dais(R, F, Math.min(F.W - 1.2, 10), 3, depth, 0.35, 2);
  if (!D) return undefined;
  R.add(R.put(F, R.own('drapes', D.w, Math.min(r.h - D.h - 0.1, 4.5), 0.5, true), D.c, D.v0 + 0.25, 0, { y: D.h, tint: dark ? 1 : 0 }));
  const ch = R.get('chair', 'chair', 'furn_com_chair_wood_slat');
  if (D.w >= 5 && D.v1 - D.v0 >= 2.8) {
    const t = R.get('cafe_table', 'cafe_table', 'furn_com_table_four_top'), v = (D.v0 + D.v1) / 2 + 0.1;
    upon(R, F, t, D.c, v, D.h); upon(R, F, ch, D.c - 0.8, v, D.h, 1); upon(R, F, ch, D.c + 0.8, v, D.h, 3);
    upon(R, F, R.get('armchair', 'lounge_chair'), D.c - D.w * 0.3, D.v0 + 1.2, D.h);
    upon(R, F, R.get('lamp'), D.c + D.w * 0.32, D.v0 + 1.0, D.h);
  } else {
    const mic = R.extra('furn_util_microphone', 'microphone');
    if (mic) upon(R, F, mic, D.c + 0.6, D.v1 - 1.0, D.h);
    upon(R, F, ch, D.c - 1.0, D.v0 + 1.2, D.h, 1);
  }
  if (r.h > 3.6) R.add(R.put(F, R.own('rig', D.w, 0.4, 0.3, true), D.c, D.v1 + 1.2, 2, { y: r.h - 0.9 }));
  const pa = R.extra('furn_util_speaker', 'speaker');
  if (pa && sp?.furniture?.some((q) => q.asset === 'furn_util_speaker')) for (const s of [-1, 1]) R.one(R.put(F, pa, D.c + s * (D.w / 2 + 0.5), D.v1 - 0.5, 0));
  R.walks(1.1, [itemRect(D.it)]);
  const seat = R.get('seat_row', 'theater_seat', sp?.furniture?.find((q) => q.kind === 'seat_row')?.asset ?? 'furn_com_theater_seats');
  const { seats } = rows(R, F, { seat, c: F.W / 2, from: D.v1 + 1.4, to: F.D - 1.0, pitch: 1.1, aisle: 1.2, edge: 1.0, most: 3, centre: false, budget: sp?.seats ? Math.ceil(sp.seats / 4) : 30 });
  return seats.length >= 2 ? { got: R.done(), n: seats.length } : undefined;
}

const isAltar = (i: Item) => i.kind === 'altar' && !/font/.test(i.src ?? '');
const quarter = (i: Item) => ((Math.round(i.yaw / (Math.PI / 2)) % 4) + 4) % 4;

export function chancel(f: Floor, r: PRoom, was: Laid): Laid | undefined {
  const pews = was.items.filter((i) => i.kind === 'pew');
  if (pews.length < 6) return undefined;
  const altar = was.items.find(isAltar), pulpits = was.items.filter((i) => i.kind === 'lectern');
  const listedAltar = r.src.space?.furniture?.some((q) => q.kind === 'altar') || listed(r).has('altar');
  if (!altar && !listedAltar) return undefined;
  const count = [0, 0, 0, 0];
  for (const p of pews) count[quarter(p)]++;
  const main = count.indexOf(Math.max(...count)), body = pews.filter((p) => quarter(p) === main);
  const [fx, fz] = yawForward((main * Math.PI) / 2), n: XZ = [-Math.round(fx), -Math.round(fz)];
  const G = new Frame(r.inner, n), at = body.map((p) => G.of([p.x, p.z]));
  const us = at.map((p) => p[0]), mid = (Math.min(...us) + Math.max(...us)) / 2, front = Math.min(...at.map((p) => p[1]));
  const ahead = (i: Item, off: number) => { const [u, v] = G.of([i.x, i.z]); return v < front - 0.4 && Math.abs(u - mid) < off && quarter(i) === (main + 2) % 4; };
  if (altar && ahead(altar, 1.5) && pulpits.every((p) => ahead(p, 4.5))) {
    if (body.length === pews.length) return undefined;
    const av = G.of([altar.x, altar.z])[1];
    return { items: was.items.filter((i) => i.kind !== 'pew' || quarter(i) === main || G.of([i.x, i.z])[1] < av - 1.5), npcs: was.npcs };
  }

  const R = new Room(f, r, 1.5);
  const A = altar ? pieceOf(altar) : R.get('altar', 'altar', 'furn_com_altar'), P = pulpits[0] ? pieceOf(pulpits[0]) : R.get('lectern', 'lectern', 'furn_acad_lectern');
  const moved = (i: Item) => i.kind === 'pew' || i.kind === 'lectern' || isAltar(i) || i.kind === 'piano' || (i.kind === 'art' && !i.model);
  const kept = was.items.filter((i) => !moved(i)), pianos = was.items.filter((i) => i.kind === 'piano');
  const long = G.D >= G.W * 0.9;
  const frames = [G, new Frame(r.inner, [-n[0], -n[1]]), ...(long ? [] : [new Frame(r.inner, [n[1], n[0]]), new Frame(r.inner, [-n[1], -n[0]])])];
  let best: { R: Room; score: number } | undefined;
  frames.forEach((F, fi) => {
    for (const k of [0, 1, -1, 2, -2]) {
      const c = F.W / 2 + k, Q = new Room(f, r, 1.5);
      for (const i of kept) Q.add(i);
      const depth = clamp(F.D * 0.16, 3.2, 4.6), w = Math.min(F.W - 2, A.w + 4.4);
      if (c - A.w / 2 < 0.5 || c + A.w / 2 > F.W - 0.5) continue;
      const platform = Q.put(F, Q.own('dais', w, 0.3, depth - 0.4), c, (depth - 0.4) / 2 + 0.1, 0, { tint: 1 });
      const raised = Q.free(itemRect(platform));
      const av = raised ? depth * 0.5 : Math.max(A.d / 2 + 0.9, depth * 0.5), pv = av + 0.6, side = A.w / 2 + 1.0;
      const alt = Q.put(F, A, c, av, 0, raised ? { y: 0.3, solid: false } : {});
      if (raised) Q.add(platform, alt);
      else if (!Q.one(alt, 0.2)) continue;
      const spots = [-1, 1].map((s) => Q.put(F, P, c + s * side, pv, 0, raised ? { y: 0.3, solid: false } : {}));
      const placed = spots.slice(0, Math.max(1, pulpits.length)).filter((it) => (raised ? Q.add(it) : Q.one(it, 0.2)));
      if (!placed.length && !raised) { if (!Q.one(spots[1], 0.2)) continue; }
      Q.walks(1.1, raised ? [itemRect(platform)] : []);
      let seat = pieceOf(body[0]);
      const room = (Math.min(c, F.W - c) - 0.9) - 0.75 - 0.05;
      if (room < seat.w && room >= 2.2) seat = { ...seat, w: Math.floor(room * 10) / 10 };
      const { seats, centre } = rows(Q, F, { seat, c, from: pv + 1.8, to: F.D - 1.4, pitch: 1.15, aisle: 1.5, edge: 0.9, most: 3, centre: true, budget: Math.max(pews.length, 12), fixed: true, paired: true });
      if (seats.length < Math.min(pews.length * 0.5, 24)) continue;
      const door = r.doors.some((d) => { const [u, v] = F.of(d.at); return v < av && Math.abs(u - c) < A.w / 2 + d.w / 2 + 0.5; });
      const score = (Math.min(seats.length, pews.length) / pews.length) * 10 + (raised ? 2 : 0) + (centre ? 4 : 0) - (door ? 3 : 0) - Math.abs(k) * 1.5 - (fi ? 1.5 : 0) - (fi > 1 ? 3 : 0);
      if (!best || score > best.score) {
        for (const p of pianos) {
          const pc = pieceOf(p), e = Math.max(w / 2, side) + pc.w / 2 + 0.6;
          if (![1, -1].some((s) => Q.one(Q.put(F, pc, c + s * e, Math.max(pc.d / 2 + 0.4, av), 0), 0.2))) Q.against(pc, F.at(c, 0));
        }
        if (centre) { const end = Math.max(...seats.map((s) => F.of([s.x, s.z])[1])) + 0.5, v0 = raised ? depth - 0.3 : pv + 0.5; Q.add(Q.put(F, Q.own('runner', 1.2, 0.01, end - v0, true), c, (v0 + end) / 2, 0)); }
        if (hostCross(f, R.text) && r.h > 6) { const h = clamp(r.h * 0.25, 1.6, 3), w0 = Q.wallAt(F, c); if (w0) Q.hang(w0.s, Q.own('cross', h * 0.6, h, 0.12, true), w0.t, Math.min(r.h - h - 1, door ? 3.6 : 2.8), { tint: 1 }, true); }
        best = { R: Q, score };
      }
      break;
    }
  });
  return best ? { items: best.R.items, npcs: was.npcs.filter((q) => q.role !== 'sit') } : undefined;
}
const pieceOf = (i: Item): Piece => ({ kind: i.kind, src: i.src ?? i.kind, def: CATALOG[i.kind] ?? { size: [i.w, i.h, i.d] }, model: i.model, w: i.w, h: i.h, d: i.d });
