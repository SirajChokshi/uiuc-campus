
import { keepLook } from './people-hours9/gender-look.ts';
import type { XZ } from '../../core/data.ts';
import type { SurveyItem } from '../interiors/api.ts';
import type { Part } from './casting.ts';
import { beside, dist, yawTo } from './grid.ts';
import type { Hall, Place, Seat, Station } from './rooms.ts';

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (a: number, m: number) => Math.max(-m, Math.min(m, a));
const thing = (it: SurveyItem) => `${it.kind} ${it.src ?? ''}`.toLowerCase();
const kindOf = (p: Place) => p.use?.as ?? p.info.kind;

export const generated = (hall: Hall) => !!hall.survey.walls;

function local(it: SurveyItem, at: XZ): XZ {
  const c = Math.cos(it.yaw), s = Math.sin(it.yaw), dx = at[0] - it.at[0], dz = at[1] - it.at[1];
  return [-dx * s - dz * c, dx * c - dz * s];
}
function edge(it: SurveyItem, at: XZ): XZ {
  const [f, r] = local(it, at);
  return beside(it.at, it.yaw, clamp(f, it.size[2] / 2), clamp(r, it.size[0] / 2));
}
const gapTo = (it: SurveyItem, at: XZ) => dist(edge(it, at), at);
const seating = (it: SurveyItem) => it.seat || /^(chair|office_chair|stool|armchair|sofa|bench|seat_row|pew|booth|salon_chair)$/.test(it.kind) || (it.kind === 'custom' && /stool|chair/.test(it.src ?? ''));
const solid = (it: SurveyItem) => it.y < 0.5 && it.size[1] > 0.4 && !it.parts && !/^(rug|mat|hoop|cage_tunnel|range_bay|deck_parasol|deck_pergola|bay|stage)$/.test(it.kind);


interface Walls { cells: Map<number, [XZ, XZ][]> }
const CELL = 4, key = (i: number, j: number) => (i + 5000) * 10000 + j + 5000;
const walled = new WeakMap<Hall, Walls>();

function wallsOf(hall: Hall): Walls {
  let w = walled.get(hall);
  if (w) return w;
  walled.set(hall, (w = { cells: new Map() }));
  for (const e of hall.survey.walls?.() ?? []) {
    const [a, b] = e, n = Math.max(1, Math.ceil(dist(a, b) / (CELL / 2)));
    let last = -1;
    for (let k = 0; k <= n; k++) {
      const c = key(Math.floor((a[0] + ((b[0] - a[0]) * k) / n) / CELL), Math.floor((a[1] + ((b[1] - a[1]) * k) / n) / CELL));
      if (c === last) continue;
      last = c;
      const l = w.cells.get(c);
      if (!l) w.cells.set(c, [e]); else if (!l.includes(e)) l.push(e);
    }
  }
  return w;
}

export function reach(hall: Hall, at: XZ, yaw: number, max: number) {
  const { cells } = wallsOf(hall), [fx, fz] = beside([0, 0], yaw, 1);
  let best = max;
  const seen = new Set<number>();
  for (let d = 0; d <= max + CELL / 2; d += CELL / 2) {
    const t = Math.min(d, max);
    if (t > best + CELL / 2) break;
    const i0 = Math.floor((at[0] + fx * t) / CELL), j0 = Math.floor((at[1] + fz * t) / CELL);
    for (let i = i0 - 1; i <= i0 + 1; i++) for (let j = j0 - 1; j <= j0 + 1; j++) {
      const c = key(i, j);
      if (seen.has(c)) continue;
      seen.add(c);
      for (const [a, b] of cells.get(c) ?? []) {
        const ex = b[0] - a[0], ez = b[1] - a[1], den = fx * ez - fz * ex;
        if (Math.abs(den) < 1e-9) continue;
        const qx = a[0] - at[0], qz = a[1] - at[1], s = (qx * ez - qz * ex) / den, u = (qx * fz - qz * fx) / den;
        if (s > 0 && s < best && u >= 0 && u <= 1) best = s;
      }
    }
  }
  return best;
}
const open = (hall: Hall, a: XZ, b: XZ) => { const d = dist(a, b); return d < 0.05 || reach(hall, a, yawTo(a, b), d) >= d; };

export function intoRoom(hall: Hall, p: Place, at: XZ, yaw: number) {
  if (!generated(hall)) return hall.outlook(p, at, yaw);
  const ahead = (a: number) => {
    const far = reach(hall, at, a, 6);
    for (let d = 0.5; d < Math.min(far, 2.5); d += 0.5) {
      const q = beside(at, a, d);
      if (hall.around(q, 0.1).some((it) => solid(it) && it.size[1] > 1.3 && !seating(it) && gapTo(it, q) < 0.05)) return d;
    }
    return far;
  };
  const now = ahead(yaw);
  if (now >= 3) return yaw;
  const c = p.info.box.center, mid = dist(c, at) > 1.5 ? yawTo(at, c) : yaw;
  let best = yaw, top = now;
  for (let i = 1; i <= 12; i++) {
    const a = i === 12 ? mid : yaw + (i / 12) * Math.PI * 2;
    const v = ahead(a) - Math.abs(wrap(a - yaw)) * 0.4 + (i === 12 ? 0.8 : 0);
    if (v > top) { top = v; best = a; }
  }
  return best;
}


const TOPS = /^(table|cafe_table|high_table|round_table|conference_table|reading_table|desk|student_desk|bar_counter|counter|serving_counter|lab_bench|workbench|prep_table|exam_table|kitchen_counter|piano|easel|instructor|reception|cubicle|vanity)$/;
const MADE = /table|desk|bench|counter|optics|console|carrel|workstation|sushi_bar|island/;
const top = (it: SurveyItem) => it.y < 0.4 && !it.seat && (TOPS.test(it.kind) || (it.kind === 'custom' && !it.seats?.length && it.size[1] > 0.6 && it.size[1] < 1.8 && MADE.test(it.src ?? '') && !/coffee|side_table|low|chair|stool|lamp/.test(it.src ?? '')));
const round = (it: SurveyItem) => it.kind === 'round_table' || /round|banquet/.test(it.src ?? '') || (Math.max(it.size[0], it.size[2]) <= 1.3 && !/desk|easel|piano/.test(it.kind));

function toward(it: SurveyItem, at: XZ) {
  const [f, r] = local(it, at), ef = Math.abs(f) - it.size[2] / 2, er = Math.abs(r) - it.size[0] / 2;
  if (round(it) || (ef > 0.15 && er > 0.15) || (ef <= 0 && er <= 0)) return yawTo(at, it.at);
  return ef >= er ? it.yaw + (f > 0 ? Math.PI : 0) : it.yaw + (r > 0 ? Math.PI / 2 : -Math.PI / 2);
}
const faces = (it: SurveyItem, at: XZ, yaw: number) => [0.35, 0.6, 0.85].some((d) => gapTo(it, beside(at, yaw, d)) < 0.12);

const backless = (it: SurveyItem) => it.kind === 'stool' && (it.seats?.length ? it.size[1] - it.seats[0][1] < 0.1 : it.size[1] <= 0.85);

const DESK = /^desk$/;
const AT_TABLES = /^(classroom|lecture|computer_lab|office|open_office|meeting|library|lab|dining|cafe|restaurant|bar|kitchen)$/;

interface About { front: SurveyItem; guest: boolean }
const about = new WeakMap<Seat, About>();
interface Fitted { cramped?: boolean; knees?: number }
const FITTED = /^(table|cafe_table|high_table|round_table|conference_table|reading_table|desk|student_desk|bar_counter|lab_bench|workbench|prep_table|instructor|reception)$/;
const pulled = (s: Seat) => ((s as Seat & Fitted).knees ?? 0) < 0;

export function settleSeats(hall: Hall, p: Place, seats: Seat[], owners: SurveyItem[]) {
  if (!generated(hall) || !seats.length) return;
  const kind = kindOf(p), stray: Seat[] = [];
  let placed = 0;
  seats.forEach((s, i) => {
    const own = owners[i];
    if (!/^(chair|office_chair|stool)$/.test(own.kind)) return;
    const near = hall.around(s.at, 1.2).filter((it) => it !== own && top(it) && gapTo(it, s.at) < 1.1);
    let front = near.filter((it) => faces(it, s.at, s.yaw)).sort((a, b) => gapTo(a, s.at) - gapTo(b, s.at))[0];
    const closest = near.slice().sort((a, b) => gapTo(a, s.at) - gapTo(b, s.at))[0];
    const fitted = own as SurveyItem & Fitted;
    if (backless(own)) {

      const kept = !!front && (!!fitted.knees || (FITTED.test(front.kind) && Math.abs(wrap(toward(front, s.at) - s.yaw)) < 0.35 && gapTo(front, s.at) < 0.85));
      if (!kept && closest && (!front || gapTo(front, s.at) > gapTo(closest, s.at) + 0.3 || Math.abs(wrap(toward(closest, s.at) - s.yaw)) > 0.5)) {
        const yaw = toward(closest, s.at);
        if (hall.space.sit(own, s.at, yaw)) { s.yaw = yaw; s.cramped = fitted.cramped ? true : undefined; front = closest; }
      } else if (!closest && !s.cramped && reach(hall, s.at, s.yaw, 1.5) < 1.5) s.yaw = intoRoom(hall, p, s.at, s.yaw);
    } else if (!front && closest && !s.cramped && AT_TABLES.test(kind) && gapTo(closest, s.at) < 0.7 && !/tablet/.test(own.src ?? '')) {
      const ahead = beside(s.at, s.yaw, 0.7);
      if (!hall.around(ahead, 0.4).some((it) => it !== own && solid(it) && !seating(it) && gapTo(it, ahead) < 0.3)) stray.push(s);
    }
    if (!front) return;
    placed++;
    about.set(s, { front, guest: DESK.test(front.kind) && local(front, s.at)[0] < 0 && own.kind !== 'office_chair' });
  });
  if (placed >= 3 && placed > stray.length) for (const s of stray) s.cramped = true;
}

function ownDesks(hall: Hall, p: Place, parts: Part[], avoid: XZ[] | undefined) {
  for (const q of parts) {
    const a = q.seat && about.get(q.seat);
    if (!a?.guest) continue;
    const mine = hall.seats(p).filter((s) => { const o = about.get(s); return o?.front === a.front && !o.guest && !s.cramped; });
    if (!mine.length || mine.some((s) => s.taken)) continue;
    const s = mine.sort((x, y) => Number(pulled(x)) - Number(pulled(y))).find((s) => !avoid?.some((o) => dist(o, s.at) < 1.6) && !hall.arrival(s.at, 1.2));
    if (s) sitIn(q, s);
  }
}
function sitIn(q: Part, s: Seat) {
  if (q.seat) q.seat.taken = false;
  if (q.station) q.station.taken = false;
  s.taken = true;
  Object.assign(q, { role: 'seat', at: s.at, yaw: s.yaw, lift: s.lift, anim: 'sit', acts: ['sit'], seat: s, station: undefined, wander: undefined, look: { ...keepLook(q.look), backpack: false } });
}


const UNREAD = /extinguish|recycl|sink|sign|nameboard|plate|hose|hood|ledge|caution|safety|fan|tack|blanket|hayrack|herd|papel|ducks|chiles|peels|salami|banner|hvac|compressor|dust/;
const SPARE = /^(cabinet|board|shelf|crates|rack|fridge|lockers)$/;
const HANDY = /cart|mixer|printers/;
const fallback = new WeakSet<Station>();
const WORKROOM = /^(lab|workshop|studio|clinic|office|open_office)$/;
const VIEWED = /^(art|statue|wall_tv|fireplace|stage|altar|climbing_wall|poster)$/;
const LENGTHWISE = /^(exam_table|weight_bench)$/;

function blocked(hall: Hall, it: SurveyItem, at: XZ, look: XZ) {
  const end = edge(it, at), d = dist(at, end), yaw = yawTo(at, d > 0.05 ? end : look);
  const near = hall.around(beside(at, yaw, d / 2), d / 2 + 0.3).filter((o) => o !== it && solid(o) && gapTo(it, o.at) > 0.02 && (it.y > 0.5 || gapTo(o, it.at) > 0.02));
  if (!near.length) return false;
  for (let t = 0.15; t < d - 0.05; t += 0.15) {
    const q = beside(at, yaw, t);
    if (near.some((o) => gapTo(o, q) < 0.05)) return true;
  }
  return false;
}

const crowds = (hall: Hall, at: XZ, r = 0.35) => hall.around(at, r + 0.5).some((o) => o.y < 0.5 && seating(o) && gapTo(o, at) < r);

export function sound(hall: Hall, it: SurveyItem, st: Station, gap: number) {
  if (!generated(hall)) return true;
  if (crowds(hall, st.at)) return false;
  if (VIEWED.test(st.kind)) return true;
  return gapTo(it, st.at) <= gap + 0.45 && !blocked(hall, it, st.at, st.look) && open(hall, st.at, edge(it, st.at));
}

export function standing(hall: Hall, p: Place, list: SurveyItem[], face: (it: SurveyItem) => [number, boolean?], sort: (it: SurveyItem) => string, fits: (st: Station) => boolean): Station[] {
  const kind = kindOf(p), works = WORKROOM.test(kind), good: Station[] = [], spare: Station[] = [];
  const every = Math.max(1, Math.ceil(list.length / 50));
  const apart = (st: Station) => good.every((o) => dist(o.at, st.at) > 1.2) && spare.every((o) => dist(o.at, st.at) > 1.2);
  for (let n = 0; n < list.length; n += every) {
    const it = list[n], what = sort(it), [gap, both] = face(it), name = thing(it);
    if ((what === 'board' || what === 'machine') && UNREAD.test(name)) continue;
    if (what === 'cabinet' && /tanbooth/.test(name)) continue;
    if (what === 'board' && (it.size[0] < 0.6 || it.size[1] < 0.45)) continue;
    if (what === 'table' && hall.around(it.at, Math.max(it.size[0], it.size[2]) / 2 + 0.8).some((o) => o !== it && seating(o) && gapTo(it, o.at) < 0.9)) continue;
    const turned = LENGTHWISE.test(what) && it.size[2] > it.size[0] * 1.4;
    const body: SurveyItem = turned ? { ...it, yaw: it.yaw + Math.PI / 2, size: [it.size[2], it.size[1], it.size[0]] } : it;
    const w = body.size[0], slots = w > 2.4 ? [-0.28, 0.28] : [0], into = works && SPARE.test(what) && !HANDY.test(name) ? spare : good;
    const find = (side: number, s: number) => {
      for (const o of w > 1.4 ? [0, 0.15, -0.15, 0.3, -0.3] : [0]) {
        const along = s + o;
        if (Math.abs(along) * w > Math.max(0, w / 2 - 0.3)) continue;
        const st = hall.before(body, gap, side, along);
        if (!st) continue;
        const [f, r] = local(body, st.at);
        if (f * side <= body.size[2] / 2 || Math.abs(r - along * w) > 0.35) continue;
        st.kind = what;
        if (sound(hall, it, st, gap) && fits(st) && apart(st)) return st;
      }
      return null;
    };
    for (const side of both || turned ? [1, -1] : [1]) for (const s of slots) { const st = find(side, s); if (st) into.push(st); }
    if (turned && !good.some((o) => gapTo(it, o.look) < 0.01)) for (const side of [1, -1]) {
      const st = hall.before(it, gap, side, 0);
      if (st && sound(hall, it, st, gap) && fits(st) && apart(st)) { into.push(st); break; }
    }
  }
  const fill = good.length ? [] : spare.slice(0, 2);
  for (const s of fill) fallback.add(s);
  return good.length ? good : fill;
}

export function aimFrom(st: Station, at: XZ) {
  if (dist(at, st.at) < 0.1 || dist(at, st.look) < 0.5) return st.yaw;
  const a = yawTo(at, st.look);
  return Math.abs(wrap(a - st.yaw)) < 0.8 ? a : st.yaw;
}


export function serves(hall: Hall, c: SurveyItem, at: XZ, yaw: number) {
  if (!generated(hall)) return true;
  if (!open(hall, at, c.at)) return false;
  const d = gapTo(c, at);
  return d > 1.5 || reach(hall, at, yaw, 6) > d + Math.min(c.size[0], c.size[2]) + 0.6;
}


interface Listener { at: XZ; yaw?: number }
const middle = (l: Listener[]): XZ => [l.reduce((n, s) => n + s.at[0], 0) / l.length, l.reduce((n, s) => n + s.at[1], 0) / l.length];
const sample = <T>(l: T[], n = 24) => (l.length <= n ? l : Array.from({ length: n }, (_, i) => l[Math.floor((i * l.length) / n)]));

function aim(at: XZ, crowd: Listener[]) {
  let x = 0, z = 0;
  for (const s of crowd) { const d = dist(at, s.at) || 1; x += (s.at[0] - at[0]) / d; z += (s.at[1] - at[1]) / d; }
  const c = middle(crowd), first = Math.hypot(x, z) > crowd.length * 0.2 ? Math.atan2(-x, -z) : yawTo(at, c);
  let best = first, top = -1;
  for (const a of [first, yawTo(at, c), ...crowd.map((s) => yawTo(at, s.at))]) {
    let v = 0;
    for (const s of crowd) v += Math.max(0, Math.cos(yawTo(at, s.at) - a));
    if (v > top + 1e-6) { top = v; best = a; }
  }
  return best;
}

function holds(at: XZ, yaw: number, crowd: Listener[], rows: boolean) {
  let v = 0;
  for (const s of crowd) {
    const sees = Math.cos(yawTo(at, s.at) - yaw) > 0.45 ? 1 : 0;
    const seen = !rows || s.yaw === undefined || Math.cos(yawTo(s.at, at) - s.yaw) > 0.3 ? 1 : 0;
    v += sees * 0.6 + seen * 0.4;
  }
  return crowd.length ? v / crowd.length : 1;
}

const FRONT = /^(lectern|instructor|whiteboard|chalkboard|screen)$/;

function lead(hall: Hall, p: Place, q: Part, parts: Part[], avoid: XZ[] | undefined) {
  const W = hall.W, seats = hall.seats(p).filter((s) => !s.cramped), sat = parts.filter((o) => o.seat);
  const up = parts.filter((o) => o !== q && !o.seat && o.role !== 'desk' && o.role !== 'teach');
  const coach = p.use?.host === 'coach';
  const crowd: Listener[] = sample(coach || !sat.length ? (up.length ? up.map((o) => ({ at: o.at })) : sample(seats)) : sat);
  if (!crowd.length) { if (!q.fixed) q.yaw = intoRoom(hall, p, q.at, q.yaw); return; }
  let sx = 0, sz = 0;
  for (const s of seats) { sx += Math.cos(s.yaw); sz += Math.sin(s.yaw); }
  const rows = !coach && sat.length > 0 && seats.length >= 3 && Math.hypot(sx, sz) / seats.length > 0.7, flow = Math.atan2(sz, sx);
  const all = sample(seats.length ? seats : crowd), c = middle(coach || !sat.length ? crowd : all);
  const near = (at: XZ) => { let d = 9; for (const s of coach ? up : seats) if (Math.abs(s.at[0] - at[0]) < d) d = Math.min(d, dist(s.at, at)); return d; };
  const sees = (at: XZ) => open(hall, at, middle(crowd)) || crowd.filter((s) => open(hall, at, s.at)).length > crowd.length / 2;
  const judge = (at: XZ) => { const yaw = aim(at, crowd); return { yaw, v: holds(at, yaw, crowd, rows) }; };
  const now = judge(q.at);
  if (q.fixed || coach) { q.yaw = now.yaw; return; }
  const fine = (at: XZ, v: number) => v >= 0.8 && near(at) >= 0.75 && !hall.inDoorway(at, p, -0.8) && sees(at);
  if (fine(q.at, now.v)) { q.yaw = now.yaw; return; }

  const front = p.items.find((it) => /^(lectern|instructor)$/.test(it.kind)) ?? p.items.find((it) => FRONT.test(it.kind));
  const tries: XZ[] = [q.at];
  if (front) for (const f of [0.9, 1.4, 2]) for (const r of [0, -1, 1, -2, 2, -3, 3]) tries.push(beside(front.at, front.yaw, f, r));
  if (rows) {
    let fore = -Infinity;
    const [fx, fz] = beside([0, 0], flow, 1);
    for (const s of seats) fore = Math.max(fore, (s.at[0] - c[0]) * fx + (s.at[1] - c[1]) * fz);
    for (const f of [1.3, 1.8, 2.5]) for (const r of [0, -0.8, 0.8, -1.6, 1.6, -2.5, 2.5]) tries.push(beside(c, flow, fore + f, r));
  }
  for (const d of [1.5, 2, 2.6, 3.5]) for (let i = 0; i < 12; i++) tries.push(beside(c, (i / 12) * Math.PI * 2, d));
  const was = near(q.at), sighted = sees(q.at);
  const score = (at: XZ, v: number) => {
    const n = near(at);
    return v * 6 + Math.min(n, 1.3) * 1.5 - Math.max(0, n - Math.max(1.8, was)) * 1.5 - (hall.inDoorway(at, p, -0.8) ? 1.5 : 0) - (sees(at) ? 0 : 4) - dist(at, q.at) * 0.2;
  };
  let best = { at: q.at, yaw: now.yaw }, top = score(q.at, now.v);
  for (const t of tries.slice(1)) {
    const k = W.near(t, 0.5, (n) => W.g.room[n] === p.i && !W.taken(n));
    if (k < 0) continue;
    const at = W.at(k);
    if (!hall.space.stand(at, 0.25) || hall.arrival(at, 1.8) || avoid?.some((o) => dist(o, at) < 1.6) || up.some((o) => dist(o.at, at) < 1.2)) continue;
    if (sighted && (dist(at, q.at) > 4 || near(at) > Math.max(2.5, was + 0.5))) continue;
    const j = judge(at), v = score(at, j.v);
    if (v > top + 0.3) { top = v; best = { at, yaw: j.yaw }; }
  }
  q.at = best.at; q.yaw = best.yaw;
}

export function faceAll(hall: Hall, p: Place, parts: Part[], avoid?: XZ[]): Part[] {
  if (!generated(hall) || !parts.length) return parts;
  ownDesks(hall, p, parts, avoid);
  for (const q of parts) {
    if (q.station && fallback.has(q.station) && !p.use?.crew && !p.use?.back) {
      let s: Seat | undefined, d = 12;
      for (const o of hall.seats(p)) if (!o.taken && !o.cramped && about.has(o) && !about.get(o)!.guest) { const e = dist(o.at, q.at) + (pulled(o) ? 3 : 0); if (e < d && !avoid?.some((a) => dist(a, o.at) < 1.6) && !hall.arrival(o.at, 1.2)) { s = o; d = e; } }
      if (s) { sitIn(q, s); continue; }
    }
    if (q.role === 'teach') lead(hall, p, q, parts, avoid);
    else if ((q.role === 'idle' || q.role === 'roam') && !q.station && !q.wander && p.use?.floor) {
      const host = parts.find((o) => o.role === 'teach');
      if (!(host && q.acts.includes('dance'))) q.yaw = intoRoom(hall, p, q.at, q.yaw);
    }
  }
  return parts;
}
