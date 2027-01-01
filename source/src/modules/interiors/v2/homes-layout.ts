import type { Polygon, XZ } from '../../../core/data.ts';
import type { InteriorFloor, InteriorOpening, InteriorRoom } from '../api.ts';
import { STUDIO } from '../gen/apartments-program.ts';
import { clamp, edgeDist, inPoly, polyArea, rArea, rd, rectOf, rw, type Frame2 } from '../geom.ts';
import { KINDS, type Kind } from '../kinds.ts';
import { footprintOf } from '../layout.ts';
import { frameFor } from '../plan.ts';
import { body, halve, join, narrow, shared, square } from './homes-shape.ts';
import type { Site } from './pass.ts';

const WORDS = ['studio', 'one-bedroom', 'two-bedroom', 'three-bedroom', 'four-bedroom', 'five-bedroom'];
export const bedsFor = (a: number) => (a < 50 ? 0 : a < 62 ? 1 : a < 92 ? 2 : a < 110 ? 3 : a < 170 ? 4 : 5);

const plain = (r: InteriorRoom) => !r.space && !r.tenant && !r.home && !Array.isArray(r.furniture);

export function arrange(s: Site) {
  if (!s.generated) return;
  const sleeping = { n: s.L.floors.reduce((n, f) => n + f.rooms.filter((r) => r.kind === 'bedroom').length, 0) };
  for (const f of s.L.floors) {
    if (f.rooms.some((r) => r.space)) continue;
    const F = frameFor(f, footprintOf(s.b));
    if (f.rooms.some((r) => r.unit?.endsWith(':house'))) house(f, F, s.L.floors.length === 1, sleeping);
    else if (s.use === 'apartments' || f.rooms.some((r) => r.unit)) flats(f, F, s.use === 'apartments');
  }
}

function flats(f: InteriorFloor, F: Frame2, housing: boolean) {
  const units = new Map<string, InteriorRoom[]>();
  for (const r of f.rooms) {
    const loose = housing && !r.unit && (r.kind === 'living' || r.kind === 'apartment');
    const key = r.unit ?? (loose ? `own:${r.id}` : '');
    if (key) (units.get(key) ?? units.set(key, []).get(key)!).push(r);
  }
  const swap = new Map<InteriorRoom, InteriorRoom | null>(), made: Polygon[] = [];
  for (const list of units.values()) {
    if (!list.every(plain)) continue;
    const whole = join(list.map((r) => F.polyToLocal(r.polygon)));
    if (!whole || !square(whole) || whole[0].length > 40) continue;
    const a = polyArea(whole);
    if (a < STUDIO + 4 || a > 320 || narrow(whole) < 3.2) continue;
    const lead = list.find((r) => /^Apt /.test(r.name ?? '')) ?? list[0], beds = bedsFor(a);
    const room: InteriorRoom = { id: lead.id, kind: 'apartment_unit', polygon: F.polyToWorld(whole), name: /^Apt /.test(lead.name ?? '') ? lead.name : 'Apartment', use: WORDS[beds] };
    for (const r of list) swap.set(r, r === lead ? room : null);
    made.push(whole);
  }
  if (!made.length) return;
  f.rooms = f.rooms.flatMap((r) => (swap.has(r) ? (swap.get(r) ? [swap.get(r)!] : []) : [r]));
  f.openings = f.openings.filter((o) => {
    if (o.kind === 'exit' || o.kind === 'window') return true;
    const [x, z] = F.toLocal(...o.at);
    return !made.some((p) => inPoly(p, x, z) && edgeDist(p, x, z) > 0.1);
  });
}

const MOST: Partial<Record<string, number>> = { bedroom: 28, bathroom: 13, kitchen: 32, living: 46, dining_room: 34 };
const social = (k: string) => k === 'living' || k === 'dining_room' || k === 'kitchen';

interface Cell { r: InteriorRoom; p: Polygon }
interface Gap { o: InteriorOpening; at: XZ }

const MOST_BEDS = 6;

function house(f: InteriorFloor, F: Frame2, only: boolean, sleeping: { n: number }) {
  const cells: Cell[] = f.rooms.map((r) => ({ r, p: F.polyToLocal(r.polygon) }));
  const ground = f.level === 0, unit = f.rooms.find((r) => r.unit)!.unit;
  const doors: Gap[] = f.openings.filter((o) => o.kind !== 'window').map((o) => ({ o, at: F.toLocal(...o.at) }));
  const count = (k: string) => cells.filter((c) => c.r.kind === k).length;
  let n = 0;
  const make = (kind: Kind, p: Polygon, name = KINDS[kind].label): Cell => {
    const c = { r: { id: `${f.level}_h${n++}`, kind, name, unit, polygon: F.polyToWorld(p) }, p };
    cells.push(c);
    return c;
  };
  const on = (p: Polygon) => doors.filter((d) => edgeDist(p, ...d.at) < (d.o.kind === 'exit' ? 0.6 : 0.1));
  const joined = (a: Polygon, b: Polygon) => on(a).some((d) => d.o.kind !== 'exit' && edgeDist(b, ...d.at) < 0.1);
  const touch = (a: Polygon, b: Polygon) => shared(a, b)?.len ?? 0;
  const link = (a: Cell, b: Cell, open = false) => {
    if (joined(a.p, b.p)) return;
    const w = shared(a.p, b.p);
    if (!w || w.len < 1.5) return;
    const width = open ? clamp(w.len - 1.6, 1.4, 2.6) : 1.3, t = open ? 0.5 : Math.min(0.5, 1.1 / w.len);
    const at: XZ = [w.a[0] + (w.b[0] - w.a[0]) * t, w.a[1] + (w.b[1] - w.a[1]) * t];
    const o: InteriorOpening = { at: F.toWorld(...at), yaw: 0, width, kind: open ? 'open' : 'door' };
    doors.push({ o, at }); f.openings.push(o);
  };
  const lacking = (from: string): [Kind, string] => {
    if (!count('bathroom') && (!ground || only || from !== 'living' || count('kitchen'))) return ['bathroom', 'Bathroom'];
    if (ground && !count('kitchen')) return ['kitchen', 'Kitchen'];
    if (ground && !count('dining_room') && from !== 'bedroom') return ['dining_room', 'Dining Room'];
    if (ground && !only && count('living') < 2 && from === 'living') return ['living', 'Den'];
    return ['bedroom', 'Bedroom'];
  };
  for (const c of cells) if (ground && c.r.kind === 'living' && c.r.name === 'Dining Room') c.r.kind = 'dining_room';

  for (const c of cells) if (c.r.kind === 'stairs' && !on(c.p).length) {
    const by = cells.filter((q) => q !== c && touch(c.p, q.p) >= 1.5)
      .sort((x, y) => +(y.r.kind === 'hall') - +(x.r.kind === 'hall') || touch(c.p, y.p) - touch(c.p, x.p))[0];
    if (by) link(by, c);
  }
  const halls = cells.filter((q) => q.r.kind === 'hall');
  const hallBy = (p: Polygon) => halls.find((q) => touch(p, q.p) >= 1.5);

  for (let i = 0; i < cells.length && n < 16; i++) {
    const c = cells[i], kind = c.r.kind, most = MOST[kind], a = polyArea(c.p);
    if (!most || a <= most || !plain(c.r)) continue;
    let [next, name] = lacking(kind);
    const mine = on(c.p), bath = kind === 'bathroom';
    const through = bath && mine.length > 1;
    let best = cut(c.p, a, kind, next, mine, through, (p) => !!hallBy(p));
    if (!best && next === 'bathroom') { [next, name] = ground && !count('kitchen') ? ['kitchen', 'Kitchen'] : ['bedroom', 'Bedroom']; best = cut(c.p, a, kind, next, mine, through, (p) => !!hallBy(p)); }
    if (!best || (next === 'bedroom' && sleeping.n >= MOST_BEDS && !bath)) continue;
    if (next === 'bedroom') sleeping.n++;
    if (kind === 'living' && on(best.give).some((d) => d.o.kind === 'exit')) best = { ...best, keep: best.give, give: best.keep };
    c.p = best.keep; c.r.polygon = F.polyToWorld(c.p);
    const add = make(next, best.give, name);
    const hall = hallBy(add.p);
    if (social(kind) && social(next)) link(c, add, true);
    else if (hall) link(hall, add);
    else link(c, add);
    if (!on(c.p).some((d) => d.o.kind !== 'exit')) { const h = hallBy(c.p); link(h ?? add, c); }
    if (polyArea(c.p) > most) i--;
  }
  f.rooms = cells.map((c) => c.r);
  let bed = 0;
  const beds = count('bedroom');
  for (const c of cells) if (c.r.kind === 'bedroom') c.r.name = beds > 1 ? `Bedroom ${++bed}` : 'Bedroom';
}

function cut(p: Polygon, a: number, kind: string, next: Kind, mine: Gap[], through: boolean, byHall: (q: Polygon) => boolean) {
  const b = body(p), all = rectOf(p[0]), most = MOST[kind]!, bath = kind === 'bathroom';
  const want = next === 'bathroom' ? 7.5 : bath ? a - 7.5 : next === 'kitchen' ? 20 : next === 'bedroom' && kind !== 'bedroom' ? Math.min(17, a * 0.45) : a / Math.ceil(a / (most * 0.9));
  const least = next === 'bathroom' ? 2.1 : 2.9, stay = bath ? 2.1 : 2.9;
  let best: { keep: Polygon; give: Polygon; sc: number } | null = null;
  for (const alongX of [true, false]) {
    const k = alongX ? 0 : 1, len = alongX ? rw(b) : rd(b), across = alongX ? rd(b) : rw(b), lo = alongX ? b.x0 : b.z0;
    const d0 = clamp((want / a) * len, least, Math.max(least, len - stay));
    const tries: [number, number, number][] = [];
    for (const end of [0, 1]) for (const nudge of [0, 0.5, -0.5, 1, -1, 1.8]) tries.push([end ? lo + len - d0 - nudge : lo + d0 + nudge, end, Math.abs(nudge)]);
    if (rArea(all) > a * 1.05) for (const v of new Set(p[0].map((q) => q[k]))) if (v > (alongX ? all.x0 : all.z0) + 1.5 && v < (alongX ? all.x1 : all.z1) - 1.5) tries.push([v, 0, 0.5], [v, 1, 0.5]);
    for (const [v, end, off] of tries) {
      if (mine.some((m) => Math.abs(m.at[k] - v) < Math.max(m.o.width ?? 1.3, 1.3) / 2 + 0.3)) continue;
      const two = halve(p, alongX, v);
      if (!two) continue;
      const give = two[end], keep = two[1 - end], ga = polyArea(give), ka = a - ga;
      if (ga < (next === 'bathroom' ? 5 : 12) || ka < (bath ? 5 : 12)) continue;
      if ((next === 'bathroom' && ga > 11) || (bath && ka > Math.max(most + 2, a * 0.6))) continue;
      const gb = body(give), kb = body(keep), gs = Math.min(rw(gb), rd(gb)), ks = Math.min(rw(kb), rd(kb));
      if (gs < least - 0.2 || ks < stay - 0.2 || touchless(give, keep)) continue;
      const lost = mine.filter((m) => edgeDist(give, ...m.at) < (m.o.kind === 'exit' ? 0.6 : 0.1));
      if (lost.some((m) => m.o.kind === 'exit') && (!social(next) || kind !== 'living' || Math.abs(ga - ka) > a * 0.3)) continue;
      if (next === 'bathroom' && lost.length > 1) continue;
      if (through && mine.length - lost.length > 1) continue;
      const ratio = Math.max(rw(gb) / rd(gb), rd(gb) / rw(gb)), fill = (rArea(gb) + rArea(kb)) / a;
      const sc = -off * 0.6 - Math.abs(ga - want) / Math.max(want, 10) * 5 - ratio * 1.5 + fill * 4 - (through ? 0 : lost.length * (kind === 'bedroom' ? 2 : 0.5)) + (byHall(give) && next !== 'bathroom' ? 2 : 0) - (mine.length > lost.length || through ? 0 : 1);
      if (!best || sc > best.sc) best = { keep, give, sc };
    }
  }
  return best;
}
const touchless = (a: Polygon, b: Polygon) => (shared(a, b)?.len ?? 0) < 1.5;
