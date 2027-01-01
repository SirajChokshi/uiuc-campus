
import type { XZ } from '../../../core/data.ts';
import { inward, itemRect, type Item, type Npc } from '../furnish.ts';
import { clamp, inset, overlaps, rArea, rd, rectOf, rw, type Rect } from '../geom.ts';
import { branded } from '../gen/brands.ts';
import type { Door, PRoom } from '../plan.ts';
import { Fit, deskSet, extent, part, roundSet, sized, tableSet, type Bit, type Dir, type Set as Group } from './academic-fit.ts';
import { arrange, type Role } from './academic-rooms.ts';
import type { Floor, Laid, Pass } from './pass.ts';

type Use = 'office' | 'open' | 'meeting' | 'lounge' | 'lobby' | 'dining' | 'reading' | 'classroom' | 'lab' | 'computers' | 'store';
const THIN: Record<Use, number> = { office: 0.07, open: 0.08, meeting: 0.08, lounge: 0.08, lobby: 0.065, dining: 0.07, reading: 0.08, classroom: 0.08, lab: 0.1, computers: 0.09, store: 0.07 };

const USES: Record<string, Use> = {
  office: 'office', leasing_office: 'office', open_office: 'open', admin_suite: 'open',
  conference_room: 'meeting', meeting: 'meeting', meeting_room: 'meeting', seminar_room: 'meeting', study_room: 'meeting',
  lounge: 'lounge', break_room: 'lounge', lobby: 'lobby', waiting_room: 'lobby', reception: 'lobby',
  dining: 'dining', dining_hall: 'dining', cafeteria: 'dining', dining_room: 'dining',
  reading_room: 'reading', study_lounge: 'reading', library: 'reading',
  classroom: 'classroom', research_lab: 'lab', teaching_lab: 'lab', lab: 'lab', computer_lab: 'computers', storage: 'store',
};
const KIND_USE: Record<string, Use> = { office: 'office', open_office: 'open', meeting: 'meeting', lounge: 'lounge', lobby: 'lobby', dining: 'dining', library: 'reading', classroom: 'classroom', lab: 'lab', computer_lab: 'computers', storage: 'store' };
const APART = /vacant|unassigned|unfinished|for lease|tenant space|commercial space|unknown use|shell|courtyard|outdoor|patio|terrace|deck|drill|burn|dance|yoga|rehears|performance|concert|stage|passage|corridor|vestibule|stair|landing|bike|bicycle|trash|refuse|recycl|parking|loading|receiving|dock|cooler|freezer|cold|self.storage|clean ?room|animal|kennel|vivarium|courtroom|moot|chapel|prayer|meditation|quiet room|lactation|nursing|\bcopy|print(ing)? (room|shop)|server|\bmail|exhibit|gallery|museum|archive/;
const HOSTILE = /burn building|drill tower|fire service institute|\bfsi\b/i;

const TABLE = /^(table|cafe_table|high_table|round_table|conference_table|reading_table)$/;
const LOOSE = /^(table|cafe_table|high_table|round_table|conference_table|reading_table|coffee_table|sofa|armchair|chair|office_chair|stool|rug|lamp|desk|student_desk)$/;
const SEATED = new Set<Use>(['meeting', 'lounge', 'lobby', 'dining', 'reading']);

const stands = (i: Item) => (i.solid || !!i.seat) && i.y < 0.5;
const cover = (r: PRoom, items: Item[]) => items.reduce((s, i) => s + (stands(i) ? i.w * i.d : 0), 0) / r.area;
const gapOf = (a: Rect, b: Rect) => Math.hypot(Math.max(a.x0 - b.x1, b.x0 - a.x1, 0), Math.max(a.z0 - b.z1, b.z0 - a.z1, 0));
const doorsOf = (r: PRoom) => r.doors.filter((d) => d.kind !== 'window');

function useOf(r: PRoom): Use | undefined {
  const s = r.src, sp = s.space;
  if (!r.reached || s.home || s.unit || s.furnishingSet || Array.isArray(s.furniture) || r.faces || r.look?.set) return;
  const use = KIND_USE[r.kind];
  if (!use || !USES[String(s.kind).toLowerCase()] || branded(r)) return;
  if (sp && (sp.density === 'sparse' || sp.ceilingShape === 'open_air' || sp.features?.some((q) => !/window|column|pilaster|beam|wainscot|brick|glass|trim|light|lamp/.test(String(q.feature))))) return;
  const A = rArea(r.inner);
  if (A < (use === 'lobby' || use === 'store' ? 30 : 12) || A > 600 || Math.min(rw(r.inner), rd(r.inner)) < 2.6) return;
  const [lo, hi] = [Math.min(rw(r.inner), rd(r.inner)), Math.max(rw(r.inner), rd(r.inner))];
  if (use !== 'office' && use !== 'store' && (lo < 3.4 || (hi > lo * 2.6 && lo < 7))) return;
  if (APART.test(`${s.name ?? ''} ${s.use ?? ''}`.toLowerCase())) return;
  return use;
}

function bare(items: Item[]): Item[] {
  const seats = items.filter((i) => i.seat && i.y < 0.5).map(itemRect);
  return items.filter((i) => TABLE.test(i.kind) && stands(i) && !seats.some((q) => gapOf(q, itemRect(i)) < 0.7));
}

function lane(d: Door, r: PRoom, depth: number, half: number): Rect {
  const n = inward(d, r.i), g = d.a === r.i ? 0 : d.gap || 0, at = (s: number, o: number): XZ => [d.at[0] + n[0] * (g + s) - n[1] * o, d.at[1] + n[1] * (g + s) + n[0] * o];
  return rectOf([at(0, -half), at(depth, half), at(0, half), at(depth, -half)]);
}

function cutOff(r: PRoom, items: Item[]): number {
  const b = inset(r.inner, 0.3), c = 0.25, W = Math.max(1, Math.ceil(rw(b) / c)), H = Math.max(1, Math.ceil(rd(b) / c));
  const m = new Uint8Array(W * H);
  for (const i of items) {
    if (!i.solid || i.y > 0.5) continue;
    const q = inset(itemRect(i), -0.25);
    for (let j = Math.max(0, Math.floor((q.z0 - b.z0) / c)); j < Math.min(H, Math.ceil((q.z1 - b.z0) / c)); j++) for (let k = Math.max(0, Math.floor((q.x0 - b.x0) / c)); k < Math.min(W, Math.ceil((q.x1 - b.x0) / c)); k++) m[j * W + k] = 1;
  }
  const todo: number[] = [];
  for (const d of doorsOf(r)) {
    const n = inward(d, r.i), x = clamp(Math.floor((d.at[0] + n[0] * 0.6 - b.x0) / c), 0, W - 1), z = clamp(Math.floor((d.at[1] + n[1] * 0.6 - b.z0) / c), 0, H - 1);
    for (let j = -2; j <= 2; j++) for (let k = -2; k <= 2; k++) { const X = x + k, Z = z + j; if (X >= 0 && Z >= 0 && X < W && Z < H && !m[Z * W + X]) { m[Z * W + X] = 2; todo.push(Z * W + X); } }
  }
  if (!todo.length) return 0;
  for (let h = 0; h < todo.length; h++) {
    const k = todo[h], x = k % W;
    for (const q of [x > 0 ? k - 1 : -1, x < W - 1 ? k + 1 : -1, k - W, k + W]) if (m[q] === 0) { m[q] = 2; todo.push(q); }
  }
  let lost = 0;
  for (const v of m) if (!v) lost++;
  return lost * c * c;
}

function blocked(r: PRoom, items: Item[]): boolean {
  const solid = items.filter((i) => i.solid && i.y < 0.5 && LOOSE.test(i.kind));
  if (!solid.length) return false;
  const doors = doorsOf(r).filter((d) => d.w < 3);
  if (doors.some((d) => { const q = lane(d, r, 1.0, 0.3); return solid.some((i) => overlaps(q, itemRect(i))); })) return true;
  if (rArea(r.inner) > 60) return false;
  for (const d of doors) {
    const n = inward(d, r.i), alongX = Math.abs(n[0]) > 0.9;
    if (!alongX && Math.abs(n[1]) < 0.9) continue;
    const deep = alongX ? rw(r.inner) : rd(r.inner), wide = alongX ? rd(r.inner) : rw(r.inner);
    if (deep < wide * 1.6 || wide > 4.5) continue;
    const q = lane(d, r, deep, 0.4);
    for (const i of solid) {
      const b = itemRect(i), ahead = (i.x - d.at[0]) * n[0] + (i.z - d.at[1]) * n[1];
      if (i.kind === 'desk' && overlaps(q, b) && (alongX ? rd(b) : rw(b)) > wide * 0.38 && deep - ahead > 2.6) return true;
    }
  }
  const lost = cutOff(r, items);
  return lost > 4 && lost > rArea(r.inner) * 0.2;
}

export type Fault = 'bare' | 'sparse' | 'blocked';
export function sparseFault(r: PRoom, items: Item[]): Fault | undefined {
  const use = useOf(r);
  if (!use) return;
  if (items.some((i) => i.kind === 'custom' && i.solid && i.y < 0.5 && i.w * i.d > 1.2)) return;
  if (SEATED.has(use)) {
    const lone = bare(items).length, all = items.filter((i) => TABLE.test(i.kind)).length;
    if (lone >= 2 || (lone === 1 && all === 1 && use !== 'lobby')) return 'bare';
  }
  if (use === 'office' || use === 'open') {
    const desks = items.filter((i) => i.kind === 'desk');
    if (desks.length && !items.some((i) => i.seat)) return 'bare';
    if (!desks.length && !items.some((i) => /cubicle|reception|table/.test(i.kind))) return 'sparse';
  }
  if (cover(r, items) < THIN[use]) return 'sparse';
  if ((use === 'office' || use === 'open' || use === 'meeting' || use === 'lounge') && blocked(r, items)) return 'blocked';
}

const bitOf = (i: Item): Bit => ({ kind: i.kind, src: i.src ?? i.kind, w: i.w, h: i.h, d: i.d, y: 0, solid: i.solid, seat: i.seat, model: i.model, parts: i.parts, top: i.h });

class Kit {
  a: Fit; had: Item[];
  constructor(a: Fit, had: Item[]) { this.a = a; this.had = had; }
  get(kind: string, id?: string, own = true): Bit {
    const mine = own ? this.had.find((i) => i.kind === kind && i.model) : undefined;
    if (mine) return bitOf(mine);
    const m = id ? this.a.f.exact(`furn_${id}`, kind) : null;
    if (!m) return this.a.bit(kind);
    const [w, h, d] = m.def.size, base = this.a.bit(kind);
    return { kind, src: kind, w, h, d, y: m.def.y ?? 0, solid: base.solid, seat: m.def.seat ?? base.seat, model: m.key, parts: m.def.parts, top: h };
  }
  lounge(big: boolean): Group {
    const t = this.get('coffee_table', 'acad_table_coffee'), s = this.get('sofa', 'acad_sofa_lounge'), c = this.get('armchair', 'acad_chair_lounge'), rug = this.get('rug', 'home_rug');
    const back = t.d / 2 + 0.38 + s.d / 2, front = t.d / 2 + 0.38 + c.d / 2, x = c.w / 2 + 0.1;
    const g: Group = [part(t), part(s, 0, -back, 0)];
    if (big) g.push(part(s, 0, back, 2), part(c, Math.max(s.w / 2, t.w / 2 + 0.4 + c.d / 2) + c.d / 2 + 0.1, 0, 3, { opt: true }));
    else g.push(part(c, -x, front, 2), part(c, x, front, 2));
    g.push(part(sized(rug, s.w + 0.7, rug.h, back * 2 + 0.3), 0, 0, 0, { y: 0 }));
    return g;
  }
  pair(): Group {
    const t = this.get('coffee_table', 'acad_table_coffee'), c = this.get('armchair', 'acad_chair_lounge'), o = t.d / 2 + 0.35 + c.d / 2;
    return [part(t), part(c, 0, -o, 0), part(c, 0, o, 2)];
  }
  four(study: boolean): Group {
    const t = this.get('cafe_table', 'com_table_four_top', false), c = this.get('chair', study ? 'acad_chair_library' : 'com_chair_wood_slat');
    return roundSet(t, c, 4).map((q) => ({ ...q, opt: false }));
  }
  two(): Group { return roundSet(this.get('cafe_table', 'com_table_two_top', false), this.get('chair', 'acad_chair_library'), 2).map((q) => ({ ...q, opt: false })); }
  long(study: boolean): Group {
    const t = this.get('table', study ? 'acad_table_group_study' : 'com_table_communal', false), c = this.get('chair', study ? 'acad_chair_library' : 'com_chair_wood_slat');
    return tableSet(t, c, { per: Math.max(2, Math.round(t.w / 0.8)) }).map((q) => ({ ...q, opt: false }));
  }
  desk(): Group { return deskSet(this.get('desk', 'acad_desk_office'), this.get('office_chair', 'acad_chair_task'), this.get('computer')); }
  meeting(n: number): Group {
    const c = this.get('office_chair', 'acad_chair_conference');
    if (n <= 4) return roundSet(this.get('cafe_table', 'com_table_four_top', false), c, 4).map((q) => ({ ...q, opt: false }));
    const t = this.get('conference_table', 'acad_table_conference', false);
    return tableSet(t, c, { per: n >= 8 ? 3 : 2, ends: n >= 8 }).map((q) => ({ ...q, opt: false }));
  }
}

function spread(a: Fit, g: Group, most: number, gap = 1.1, edge = 0.6) {
  const n0 = a.items.length;
  const go = (f: Dir, e: number, sp: number) => () => { a.grid(e, e, a.W - e, a.D - e, sp, sp, () => g, { f, most, gap: sp * 0.8 }); };
  a.best([go(0, edge, gap), go(1, edge, gap), go(0, 0.3, gap * 0.8), go(1, 0.3, gap * 0.8)], () => a.items.length - n0);
  return a.items.length - n0;
}
const centre = (a: Fit, g: Group, gap = 0.8) => a.near(g, a.W / 2, a.D / 2, [0, 1], gap, Math.max(a.W, a.D) / 2, 0.3);

function walks(a: Fit, r: PRoom, depth: number) { for (const d of doorsOf(r)) a.keep.push(lane(d, r, depth, 0.5)); }

function lay(a: Fit, k: Kit, use: Use) {
  const A = a.area;
  switch (use) {
    case 'office': case 'open': {
      const d = k.desk(), e = extent(d);
      if (use === 'office' && A < 40) {
        const deep = a.D >= a.W;
        let got = null;
        for (const s of (A < 16 ? [1, 3, 0, 2] : [0, 1, 3, 2]) as Dir[]) {
          for (const fr of [0.5, 0.3, 0.7, 0.15, 0.85]) {
            const t = clamp(a.len(s) * fr, rw(e) / 2 + 0.1, a.len(s) - rw(e) / 2 - 0.1);
            if ((got = a.onWall(d, s, t, 0.05, 0.3))) break;
          }
          if (got) break;
        }
        if (!got) a.near(d, a.W / 2, a.D * 0.3, deep ? [1, 3, 0] : [0, 1, 3], 0.1);
        if (A > 18) {
          const c = k.get('armchair', 'acad_chair_lounge'), t = k.get('coffee_table', 'acad_table_coffee'), x = c.w / 2 + 0.45;
          const row: Group = [part(c, -x, 0), part(c, x, 0), part(sized(t, 0.6, t.h, Math.min(t.d, 0.6)), 0, -c.d / 2 + 0.3)];
          if (!(Math.min(a.W, a.D) > 4.5 && a.near(k.pair(), a.W / 2, a.D * 0.6, [0, 1], 0.9, 2.5))) for (const s of [1, 3, 2, 0] as Dir[]) if ([0.55, 0.4, 0.7].some((fr) => a.onWall(row, s, a.len(s) * fr, 0.05, 0.4))) break;
        }
      } else {
        const most = clamp(Math.round(A / 11), 2, 24);
        const pod: Group = [...deskSet(k.get('desk', 'acad_desk_office'), k.get('office_chair', 'acad_chair_task'), k.get('computer'), 0, d[0].b.d / 2, 0), ...deskSet(k.get('desk', 'acad_desk_office'), k.get('office_chair', 'acad_chair_task'), k.get('computer'), 0, -d[0].b.d / 2, 2)];
        if (!spread(a, pod, Math.ceil(most / 2), 1.3)) spread(a, d, most, 1.0) || centre(a, d, 0.4);
      }
      if (!a.count('cabinet')) a.wall(k.get('cabinet'), [1, 3, 0, 2], 0.8);
      if (!a.count('bookshelf') && A > 14) a.wall(k.get('bookshelf', 'acad_bookshelf_office'), [3, 1, 0], 0.3);
      return;
    }
    case 'meeting': {
      const n = clamp(Math.round(A / 4), 4, 40);
      if (A > 70) { if (spread(a, k.meeting(8), Math.ceil(n / 8), 1.4, 0.8)) return; }
      if ((n >= 8 && centre(a, k.meeting(8))) || (n >= 6 && centre(a, k.meeting(6))) || centre(a, k.meeting(4), 0.5) || centre(a, k.two(), 0.2)) {
        if (!a.count('whiteboard', 'wall_tv', 'screen')) a.hang(a.board('whiteboard', 2.4), [0, 1, 3]);
      }
      return;
    }
    case 'lounge': case 'lobby': {
      const most = clamp(Math.round(A / (use === 'lobby' ? 40 : 26)), 1, 8);
      if (most >= 2) {
        const L = k.lounge(A > 90), T = k.four(true), L2 = k.lounge(false);
        const n0 = a.items.length, mix = (i: number, j: number) => (use === 'lounge' && (i + j) % 2 ? T : L);
        const go = (f: Dir, g: (i: number, j: number) => Group, sp: number) => () => { a.grid(0.5, 0.5, a.W - 0.5, a.D - 0.5, sp, sp, g, { f, most, gap: 0.9 }); };
        a.best([go(0, mix, 1.2), go(1, mix, 1.2), go(0, () => L2, 1.0), go(1, () => L2, 1.0)], () => a.items.length - n0);
        if (a.items.length > n0) {
          if (use === 'lounge' && !a.count('cafe_table')) a.near(T, a.W * 0.75, a.D * 0.7, [0], 1.0, 4);
          return;
        }
      }
      if (!centre(a, k.lounge(false), 0.6) && !centre(a, k.pair(), 0.5)) {
        const s = k.get('sofa', 'acad_sofa_lounge'), t = k.get('coffee_table', 'acad_table_coffee');
        a.wall([part(s), part(t, 0, s.d / 2 + 0.38 + t.d / 2)], [0, 1, 3, 2], 0.5, { gap: 0.3, under: true }) ?? a.wall(s, [0, 1, 3, 2], 0.5, { under: true });
      }
      return;
    }
    case 'dining': {
      const most = clamp(Math.round(A / 9), 1, 30);
      if (!spread(a, k.four(false), most, 1.1) && !centre(a, k.four(false), 0.5)) centre(a, k.two(), 0.2);
      return;
    }
    case 'reading': {
      const most = clamp(Math.round(A / 16), 1, 14);
      if (!a.count('bookshelf')) for (const s of [1, 3, 0] as Dir[]) a.run(k.get('bookshelf', 'acad_bookshelf_office'), s, 4);
      if (!spread(a, k.long(true), most, 1.2) && !centre(a, k.four(true), 0.5)) centre(a, k.two(), 0.2);
      return;
    }
    case 'store': {
      const s = k.get('shelf', 'util_storage_shelf'), c = k.get('crates');
      const run: Group = [part(s, 0, s.d / 2 + 0.01), part(s, 0, -s.d / 2 - 0.01, 2)];
      for (const w of [0, 1, 3] as Dir[]) a.run(s, w, 6, { gap: 0.1 });
      if (A > 40 && !spread(a, run, clamp(Math.round(A / 14), 1, 20), 1.5, 1.8)) spread(a, [part(c)], 6, 1.5, 1.5);
      return;
    }
    case 'classroom': case 'lab': case 'computers': {
      const role: Role = use;
      arrange(a, role);
      return;
    }
    default: { const never: never = use; void never; }
  }
}

function rehouse(a: Fit, npcs: Npc[]) {
  const seats = a.items.filter((i) => i.seat && i.kind !== 'seat_row');
  const floor = a.items.filter(stands).map((i) => inset(itemRect(i), -0.3));
  const clear = (x: number, z: number) => !floor.some((q) => x > q.x0 && x < q.x1 && z > q.z0 && z < q.z1);
  for (const p of npcs) {
    if (p.role === 'sit' && seats.length) {
      seats.sort((m, n) => Math.hypot(m.x - p.x, m.z - p.z) - Math.hypot(n.x - p.x, n.z - p.z));
      const s = seats.shift()!;
      a.npcs.push({ ...p, x: s.x, z: s.z, yaw: s.yaw });
      continue;
    }
    const q: Npc = { ...p, role: p.role === 'sit' ? 'guest' : p.role };
    if (!clear(p.x, p.z)) {
      search: for (let d = 0.4; d < 6; d += 0.4) for (let i = 0; i < 12; i++) {
        const x = p.x + Math.cos(i / 1.91) * d, z = p.z + Math.sin(i / 1.91) * d, b = inset(a.box, 0.4);
        if (x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1 && clear(x, z)) { q.x = x; q.z = z; break search; }
      }
    }
    a.npcs.push(q);
  }
}

function mend(f: Floor, r: PRoom, items: Item[], npcs: Npc[], fault: Fault): Laid | undefined {
  const use = useOf(r)!, a = new Fit(f, r);
  a.budget = 500;
  const whole = use === 'classroom' || use === 'lab' || use === 'computers';
  const small = rArea(r.inner) < 30 && (use === 'office' || use === 'meeting');
  const gone = new Set(items.filter((i) => (whole ? i.kind !== 'mat' : LOOSE.test(i.kind) || ((fault === 'blocked' || small) && /^(cabinet|bookshelf|printer|plant)$/.test(i.kind)))));
  const hosts = [...gone].filter(stands).map(itemRect);
  for (const i of items) if (i.y > 0.3 && i.y < 1.4 && !i.solid && i.d > 0.12 && hosts.some((q) => i.x > q.x0 && i.x < q.x1 && i.z > q.z0 && i.z < q.z1)) gone.add(i);
  a.adopt(items.filter((i) => !gone.has(i)));
  if (small && fault !== 'blocked') a.keep = a.keep.map((q) => inset(q, 0.2));
  if (!whole) walks(a, r, fault === 'blocked' ? 2.4 : small ? 1.2 : 1.6);
  const k = new Kit(a, items);
  lay(a, k, use);
  if (!whole && rArea(r.inner) < r.area * 0.8) {
    const home = a.box;
    for (const q of a.annexes(12)) { a.within(q); centre(a, use === 'office' || use === 'open' ? k.desk() : use === 'store' ? [part(k.get('crates'))] : use === 'lounge' || use === 'lobby' ? k.pair() : k.four(use !== 'dining'), 0.6); }
    a.box = home; a.face(a.doorRot());
  }
  if (!whole && use !== 'store') {
    if (!a.count('plant')) a.wall(k.get('plant'), [0, 1, 3], 0.05, { under: true });
    if (!a.count('art', 'board', 'whiteboard')) a.hang(a.bit('art'), [1, 3, 0]);
  }
  const now = cover(r, a.items), was = cover(r, items);
  if (fault === 'sparse' && now < Math.max(was * 1.4, THIN[use] * 0.8)) return;
  if (fault === 'bare' && (a.seats < Math.max(use === 'office' ? 1 : 2, items.filter((i) => i.seat).length) || bare(a.items).length)) return;
  if (fault === 'blocked' && (blocked(r, a.items) || now < was * 0.5 || ((use === 'office' || use === 'open') && !a.count('desk')))) return;
  if (fault !== 'blocked' && blocked(r, a.items) && !whole && use !== 'store' && use !== 'lobby') return;
  rehouse(a, npcs);
  return a.laid();
}

function furnish(f: Floor, laid: Laid): Laid | void {
  if (f.L.provenance?.status === 'verified' || HOSTILE.test(`${f.L.name ?? ''} ${f.b.name ?? ''}`)) return;
  const by = new Map<number, Laid>();
  for (const r of f.plan.rooms) if (useOf(r)) by.set(r.i, { items: [], npcs: [] });
  if (!by.size) return;
  for (const i of laid.items) by.get(i.room)?.items.push(i);
  for (const n of laid.npcs) by.get(n.room)?.npcs.push(n);
  const done = new Map<number, Laid>();
  for (const [i, l] of by) {
    const r = f.plan.rooms[i], fault = sparseFault(r, l.items);
    const got = fault && mend(f, r, l.items, l.npcs, fault);
    if (got) done.set(i, got);
  }
  if (!done.size) return;
  const all = [...done.values()];
  return { items: [...laid.items.filter((i) => !done.has(i.room)), ...all.flatMap((l) => l.items)], npcs: [...laid.npcs.filter((n) => !done.has(n.room)), ...all.flatMap((l) => l.npcs)] };
}
export const pass: Pass = { everywhere: true, furnish };
