
import type { XZ } from '../../../core/data.ts';
import { yawForward, yawFromDir } from '../../../core/geo.ts';
import { makeRng } from '../../../core/load.ts';
import { addOwn } from '../blur/texelfit-signs.ts';
import type { Item, Npc } from '../furnish.ts';
import { partOf } from '../gen/apartments.ts';
import { branded } from '../gen/brands.ts';
import { curated } from '../gen/dining.ts';
import { approach, clearApproaches } from '../gen/ease-clear.ts';
import { zoneOf } from '../gen/spacing.ts';
import { clamp, inPoly, inRect, inset, overlaps, rArea, rd, rw, type Rect } from '../geom.ts';
import type { Stage } from '../looks/stage.ts';
import { clearAt, sideOf, wayIn, type Side } from '../looks/site.ts';
import type { UV } from '../mesher.ts';
import type { PRoom } from '../plan.ts';
import { claimedBy, ownerOf } from './claimed.ts';
import { B, Ground, PI, Q, Stock, covered, dist, foot, group, stands, type Bit, type Group, type Put, type Where } from './fill-floor.ts';
import type { Floor, Laid, Pass } from './pass.ts';
import { KITS, type Kit, type Tool, type Top } from './rule-office-kit.ts';
import { paintLong, paintMain, paintSide } from './rule-office-paint.ts';
import { striking, workOf, type Work } from './rule-office-work.ts';

const TAG = 'ruleoffice:';
const OTHER = /copy|mail room|workroom|work room|print room|storage|closet|vacant|for lease|leasable|unoccupied|unfurnished|empty|sacristy|vestry|control room|recording|broadcast|booth|phone room|interview|interrogat|holding|cell\b|drive.?thr|teller|walk.?up|reception|lobby|waiting|corridor|hallway|vestibule|kitchen|break|lounge|lactation|wellness room|server|equipment|undocumented|unknown use|other .*suites|exhibit|gallery|studio(?! office)|exam|treatment|prayer/;
const SKIP = new Set(['osm:way/138519998', 'osm:way/207257553', 'osm:way/742693636', 'osm:way/556871071', 'osm:way/742693634', 'osm:way/265508785', 'osm:way/265508791']);
const STOCK = /^(desk|computer|office_chair|chair|bookshelf|cabinet|art|plant|whiteboard|printer|mat)$/;
const HUNG = /^(art|whiteboard|chalkboard|board|poster|wall_tv|screen|mirror)$/;
const idOf = (i: Item) => i.model?.split('|')[0] ?? '';

const FLOOR_BUDGET = 400000, ROOM_BUDGET = 70000, MOST = 24;

export type Fault = 'desk' | 'chair' | 'empty' | 'bare' | 'cues';

const gapOf = (a: Rect, b: Rect) => Math.hypot(Math.max(a.x0 - b.x1, b.x0 - a.x1, 0), Math.max(a.z0 - b.z1, b.z0 - a.z1, 0));
const off = (i: { x: number; z: number; yaw: number }, side: number, fwd: number): XZ => { const [fx, fz] = yawForward(i.yaw); return [i.x + fz * side + fx * fwd, i.z - fx * side + fz * fwd]; };
const on = (host: Item, i: Item) => i !== host && i.y > 0.3 && i.y < 1.4 && !i.solid && i.d > 0.12 && inRect(foot(host), i.x, i.z);
const seatless = (d: Item, items: Item[]) => { const q = foot(d); return !items.some((c) => c.seat && c.y < 0.5 && gapOf(q, foot(c)) < 0.6); };
const hung = (i: Item) => HUNG.test(i.kind) || (i.kind === 'custom' && i.y > 0.8 && i.d < 0.15 && i.w > 0.5);

function eligible(f: Floor, r: PRoom, items: Item[]) {
  const s = r.src;
  if (r.kind !== 'office' || !r.reached || r.area < 6 || r.area > 90) return false;
  if (!/^(office|leasing_office)$/.test(String(s.kind).toLowerCase()) || s.furnishingSet || s.home || s.unit || s.space || Array.isArray(s.furniture)) return false;
  if (r.look || r.faces || ownerOf(f.plan, r.i) || claimedBy(f.plan, r.i) === 'shops') return false;
  if (Math.min(rw(r.inner), rd(r.inner)) < 1.9 || r.h < 2.3) return false;
  if (OTHER.test(`${s.name ?? ''} ${s.use ?? ''}`.toLowerCase())) return false;
  if (branded(r) || zoneOf(r) || partOf(r) || curated(f.plan, r) || f.opts.local?.(r).length) return false;
  return !items.some((i) => (i as { fix?: unknown }).fix || i.parts || /^(cubicle|reception|counter)$/.test(i.kind) || (i.kind === 'custom' && (i.solid || !i.model)));
}

export function faultsOf(f: Floor, r: PRoom, items: Item[]): Fault[] {
  if (!eligible(f, r, items)) return [];
  const out: Fault[] = [], desks = items.filter((i) => i.kind === 'desk' && stands(i)), share = covered(items) / r.area;
  const wide = Math.min(rw(r.inner), rd(r.inner)), plainKit = items.every((i) => STOCK.test(i.kind) && !/flat_file|drafting/.test(idOf(i)));
  if (!desks.length) return items.some((i) => /table|sofa|armchair/.test(i.kind)) || wide < 2.4 ? [] : ['desk'];
  if (desks.length > 2) return [];
  if (r.area >= 8 && desks.some((d) => seatless(d, items))) out.push('chair');
  if (r.area >= 26 && share < 0.12 && wide >= 3.4 && rArea(r.inner) > r.area * 0.7 && !items.some((i) => /table|sofa|armchair/.test(i.kind))) out.push('empty');
  if (!items.some(hung) && r.area >= 8) out.push('bare');
  if (!out.length && plainKit && r.area >= 12) {
    const w = workOf(f, r);
    if (striking(w) && (items.some((i) => i.kind === 'whiteboard') || (r.area >= 16 && share < 0.15))) out.push('cues');
  }
  return out;
}


const TOOLS: Record<Exclude<Tool, 'bench'>, [string, string]> = {
  files: ['cabinet', 'acad_filing_cabinet'], steel: ['cabinet', 'acad_storage_cabinet'], shelf: ['shelf', 'util_storage_shelf'],
  flat: ['cabinet', 'util_flat_file'], draft: ['custom', 'util_drafting_table'], cart: ['custom', 'util_book_cart'],
  piano: ['piano', 'acad_piano_upright'], stand: ['custom', 'util_music_stand'], easel: ['easel', 'util_easel'],
  trophy: ['display_case', 'acad_trophy_case'], tools: ['custom', 'util_tool_cabinet'], clinic: ['custom', 'hd_clinic_cart'],
  plinth: ['exam_table', 'com_massage_table'], toys: ['custom', 'util_toy_shelf'], cubbies: ['custom', 'util_cubbies'],
  mixer: ['custom', 'util_mixing_console'], printer: ['printer', 'acad_printer_mfp'], boxes: ['custom', 'hd_clutter_office_boxes'],
  stock: ['custom', 'hd_clutter_shop_stock_boxes'],
};
const TOPS: Record<Top, string> = {
  papers: 'hd_clutter_office_paperwork', binders: 'hd_clutter_office_binders', meeting: 'hd_clutter_office_meeting', laptop: 'hd_clutter_study_laptop',
  textbook: 'hd_clutter_study_textbook', pot: 'hd_clutter_office_plant', phones: 'hd_clutter_dorm_headphones', scope: 'acad_lab_microscope',
  glass: 'acad_lab_glassware', oscillo: 'acad_lab_oscilloscope', produce: 'hd_clutter_shop_produce', pantry: 'hd_clutter_kitchen_pantry',
  games: 'hd_clutter_living_board_games',
};
const TELLING = new Set<Tool>(['draft', 'piano', 'stand', 'easel', 'trophy', 'tools', 'clinic', 'plinth', 'toys', 'mixer', 'bench', 'flat']);

class Shelf {
  f: Floor; S: Stock; seed: number;
  private memo = new Map<string, Item | null>();
  constructor(f: Floor, items: Item[], budget: number) { this.f = f; this.S = new Stock(f, items, budget); this.seed = Math.floor(makeRng(23, `ruleoffice:${f.b.id}`)() * 1000); }
  get(kind: string, name: string): Item | null {
    const id = `furn_${name}`, key = `${kind}|${id}`;
    let it = this.memo.get(key);
    if (it !== undefined) return it;
    const m = this.f.exact(id, kind);
    it = null;
    if (m && !m.def.parts && !m.def.hang) {
      const [w, h, d] = m.def.size, y = m.def.y ?? 0;
      it = { kind, src: id, x: 0, z: 0, y, yaw: 0, w, h, d, solid: !m.def.ghost && h > 0.3 && y < 1, tint: 0, room: 0, seat: m.def.seat, model: m.key };
    }
    this.memo.set(key, it);
    return it;
  }
  like(i: Item | undefined, kind: string, fallback: string): Item | null {
    const id = i && idOf(i);
    const same = id && id.startsWith('furn_') ? this.get(kind, id.slice(5)) : null;
    return same ?? this.get(kind, fallback);
  }
  top(t: Top) { return this.get('custom', TOPS[t]); }
}


class Mend {
  f: Floor; r: PRoom; K: Shelf; kit: Kit; work: Work; items: Item[]; npcs: Npc[];
  added: Item[] = []; gone = new Set<Item>(); G: Ground; entry: XZ; sides: Side[];
  constructor(f: Floor, r: PRoom, K: Shelf, work: Work, items: Item[], npcs: Npc[]) {
    this.f = f; this.r = r; this.K = K; this.work = work; this.kit = KITS[work]; this.items = items; this.npcs = npcs;
    this.entry = wayIn(f.plan, r)?.at ?? r.spot;
    this.sides = r.walls.filter((w) => w.len > 1.2).map((w) => sideOf(r, w));
    this.G = this.ground(0);
    this.eye = this.outlook();
  }
  eye: XZ;
  outlook(): XZ {
    const d = this.desk;
    if (!d) return this.entry;
    const pc = this.all.find((i) => i.kind === 'computer' && on(d, i));
    const [fx, fz] = yawForward(d.yaw), [px, pz] = yawForward(pc?.yaw ?? d.yaw), s = fx * px + fz * pz < 0 ? -1 : 1;
    const reach = (k: number) => { let t = 0; while (t < 6 && inPoly(this.r.poly, ...off(d, 0, k * (t + 0.25)))) t += 0.25; return t; };
    const back = reach(-s), k = back >= 2.2 ? -s : s;
    return off(d, 0, k * Math.max(1, (k === -s ? back : reach(s)) - 0.8));
  }
  seen(p: XZ, n: XZ) { const L = dist(p, this.eye) || 1; return ((this.eye[0] - p[0]) * n[0] + (this.eye[1] - p[1]) * n[1]) / L; }
  get all() { return [...this.items, ...this.added]; }
  get desk() { return this.all.find((i) => i.kind === 'desk'); }
  ground(tight: number) {
    const G = new Ground(this.f, this.r, this.K.S, this.all, this.npcs, tight);
    G.cap = ROOM_BUDGET;
    for (const n of this.npcs) if (n.role !== 'sit') G.hold({ x0: n.x - 0.45, x1: n.x + 0.45, z0: n.z - 0.45, z1: n.z + 0.45 });
    for (const d of this.r.doors) if (d.kind !== 'window') G.hold(approach(d, this.r.i, d.gap + 1.3, -0.3, 3));
    return G;
  }
  take(p: Put | null) { if (p) this.added.push(...p.items); return p; }
  g(...bits: (Bit | null | false | undefined)[]) { return group(this.K.S, bits); }
  task() { return this.K.like(this.items.find((i) => i.kind === 'office_chair'), 'office_chair', 'hd_var_acad_chair_task_a'); }
  guest() {
    const mine = this.items.find((i) => i.kind === 'chair');
    return this.K.like(mine, 'chair', this.kit.plain ? 'hd_var_acad_chair_student_a' : 'hd_var_acad_chair_library_a');
  }
  inside(q: Rect, e = 0.08) { const P = this.r.poly; return inPoly(P, q.x0 + e, q.z0 + e) && inPoly(P, q.x1 - e, q.z0 + e) && inPoly(P, q.x0 + e, q.z1 - e) && inPoly(P, q.x1 - e, q.z1 - e); }

  seat(d: Item): boolean {
    const pc = this.items.find((i) => i.kind === 'computer' && on(d, i));
    const [fx, fz] = yawForward(d.yaw), [px, pz] = yawForward(pc?.yaw ?? d.yaw), first = fx * px + fz * pz < 0 ? -1 : 1;
    const others = this.all.filter((i) => i !== d && i.y < 0.5 && i.h > 0.2 && (i.solid || i.seat || i.kind === 'plant'));
    const chairs = [this.task(), this.guest()].filter((c): c is Item => !!c);
    for (const s of pc ? [first] : [first, -first]) for (const c of chairs) for (const tuck of [0.08, 0.18]) for (const u of [0, 0.25, -0.25]) {
      const [x, z] = off(d, u, s * (d.d / 2 + c.d / 2 - tuck));
      const it: Item = { ...c, x, z, y: 0, yaw: d.yaw + (s > 0 ? PI : 0), room: this.r.i, solid: false };
      const q = foot(it);
      if (!this.inside(q, 0.1)) continue;
      if (others.some((o) => overlaps(inset(foot(o), 0.04), inset(q, 0.08)))) continue;
      if (!clearApproaches(this.f.plan, [it]).length) continue;
      if (this.npcs.some((n) => n.role !== 'sit' && inRect(q, n.x, n.z, 0.1))) continue;
      this.added.push(it);
      if (!pc && d.h < 0.95) {
        const m = this.K.get('computer', 'acad_monitor_keyboard');
        if (m && d.w > m.w + 0.2 && d.d > m.d) this.added.push({ ...m, x: d.x, z: d.z, y: d.h, yaw: d.yaw + (s > 0 ? 0 : PI), room: this.r.i, solid: false });
      }
      return true;
    }
    return false;
  }

  newDesk(): boolean {
    const c = this.task(), pc = this.K.get('computer', 'acad_monitor_keyboard');
    if (!c) return false;
    for (const tight of [0, 1, 2]) {
      const G = this.ground(tight);
      for (const name of ['acad_desk_office', 'home_desk']) {
        const d = this.K.get('desk', name);
        if (!d) continue;
        const g = this.g(B(d), B(c, 0, d.d / 2 + c.d / 2 - 0.05, PI), pc && B(pc, 0, -0.05, 0, { y: d.h }));
        if (this.take(G.wall(g, { far: this.entry, front: 0.4, gap: 0.2 }))) return true;
      }
    }
    return false;
  }

  table(): Put | null {
    const c = this.guest(), d = this.desk;
    if (!c || !d) return null;
    const big = this.r.area >= 38, plain = !!this.kit.plain, k = c.d / 2 - 0.04;
    const tops = this.kit.tops.filter((t) => !/scope|glass|oscillo|produce|pantry/.test(t)).map((t) => this.K.top(t)).filter((t): t is Item => !!t);
    const rug = plain ? null : this.K.get('rug', this.K.seed % 2 ? 'home_rug' : 'hd_var_home_rug_a');
    const sets: Group[] = [];
    const long = this.K.get('table', plain ? 'util_folding_table' : this.K.seed % 2 ? 'hd_var_acad_table_group_study_a' : 'acad_table_group_study');
    if (big && long) {
      const x = long.w / 4, z = long.d / 2 + k;
      sets.push(this.g(B(long), B(c, -x, z, PI), B(c, x, z, PI), B(c, -x, -z), B(c, x, -z), rug && B(rug),
        tops[0] && B(tops[0], -x, 0.15, 0.2, { y: long.h }), tops[1] && B(tops[1], x, -0.12, PI - 0.3, { y: long.h })));
    }
    const round = this.K.get(plain ? 'table' : 'cafe_table', plain ? 'home_dining_table' : 'home_dining_table_round');
    if (round) {
      const z = round.d / 2 + k, x = round.w / 2 + k, top = tops[0] && tops[0].w < round.w * 0.7 ? tops[0] : this.K.top('meeting');
      const lay = top && B(top, 0, 0, 0.3, { y: round.h });
      if (!plain) sets.push(this.g(B(round), B(c, 0, z, PI), B(c, 0, -z), B(c, x, 0, -Q), B(c, -x, 0, Q), rug && B(rug), lay));
      sets.push(this.g(B(round), B(c, 0, z, PI), B(c, 0, -z), !plain && B(c, x, 0, -Q), lay));
      sets.push(this.g(B(round), B(c, x, 0, -Q), B(c, -x, 0, Q), lay));
    }
    const at: XZ = [d.x, d.z];
    const score = (p: XZ) => Math.abs(dist(p, at) - 3) + Math.max(0, 2.8 - dist(p, this.entry)) * 2 + Math.max(0, 2.4 - dist(p, this.eye));
    for (const [gap, wall] of [[0.9, 0.7], [0.6, 0.45]]) for (const s of sets) { const p = this.take(this.G.floor(s, { gap, wall, score })); if (p) return p; }
    const t = this.K.get('table', 'home_dining_table');
    if (!t || this.kit.tools.includes('bench')) return null;
    const x = t.w / 2 + k, top = tops[0] ?? this.K.top('meeting');
    return this.lean(this.g(B(t, 0, 0.05), B(c, x, 0.1, -Q), B(c, -x, 0.1, Q), top && B(top, 0, 0.05, 0.2, { y: t.h })), { gap: 0.6, front: 0.6, score });
  }

  backed(p: Put) {
    const i = p.items[0], [fx, fz] = p.f, c = Math.abs(fx * Math.cos(i.yaw) + fz * -Math.sin(i.yaw)), [w, d] = c > 0.7 ? [i.d, i.w] : [i.w, i.d];
    return [-0.4, 0.4].every((u) => {
      const x = i.x - fx * (d / 2) + fz * u * w, z = i.z - fz * (d / 2) - fx * u * w;
      return this.r.walls.some((q) => { const t = (x - q.a[0]) * q.dx + (z - q.a[1]) * q.dz, o = Math.abs((x - q.a[0]) * -q.dz + (z - q.a[1]) * q.dx); return t > -0.05 && t < q.len + 0.05 && o < 0.35; });
    });
  }
  lean(g: Group, w: Where): Put | null {
    const n = this.G.added.length, p = this.G.wall(g, w);
    if (!p || this.backed(p)) return this.take(p);
    this.G.added.length = n;
    this.G.puts.pop();
    return null;
  }

  tool(t: Tool, w: Where): Put | null {
    if (t === 'bench') {
      const b = this.K.get('table', 'home_dining_table');
      if (!b) return null;
      const [a, c] = this.kit.tops.map((q) => this.K.top(q));
      return this.lean(this.g(B(b), a && B(a, -0.28, 0, 0, { y: b.h }), c && B(c, 0.28, 0.02, 0.15, { y: b.h })), w);
    }
    const [kind, name] = TOOLS[t];
    if (this.all.some((i) => idOf(i) === `furn_${name}`)) return null;
    const m = this.K.get(kind, name);
    if (!m) return null;
    let g: Group;
    if (t === 'files') g = this.g(B(m, -m.w / 2 - 0.01), B(m, m.w / 2 + 0.01));
    else if (t === 'plinth') g = this.g(B(m, 0, 0, Q));
    else if (t === 'draft' || t === 'mixer') { const c = this.guest(); g = this.g(B(m), c && B(c, 0, m.d / 2 + c.d / 2 - 0.02, PI)); }
    else g = this.g(B(m));
    return this.lean(g, w);
  }


  panel(what: 'main' | 'side', w: number): Item {
    const h = (w * 2) / 3;
    return { kind: 'custom', src: `${TAG}${what}:${this.work}`, x: 0, z: 0, y: Math.max(1.15, 1.62 - h / 2), yaw: 0, w, h, d: 0.04, solid: false, tint: 0, room: this.r.i };
  }

  hang(it: Item, near?: XZ, snug = false): Item | null {
    const r = this.r, half = it.w / 2, all = this.all, edge = snug ? 0.15 : 0.3, leaf = snug ? 0.3 : 0.6;
    if (it.y + it.h > r.h - 0.2) return null;
    let best: { p: XZ; n: XZ; cost: number } | undefined;
    for (const s of this.sides) {
      const yaw = yawFromDir(s.n[0], s.n[1]);
      for (let t = half + edge; t <= s.len - half - edge; t += 0.15) {
        if (!clearAt(s.w, t, half + edge - 0.05)) continue;
        if (s.w.cuts.some((c) => c.kind !== 'window' && c.t0 < t + half + leaf && c.t1 > t - half - leaf)) continue;
        const p = s.at(t, it.d / 2 + 0.012);
        if (!inPoly(r.poly, p[0] + s.n[0] * 0.3, p[1] + s.n[1] * 0.3) || !inPoly(r.poly, p[0] + s.n[0] * 1.5, p[1] + s.n[1] * 1.5)) continue;
        if (this.f.plan.links.some((l) => dist(l.at, p) < 2.2)) continue;
        const q = foot({ x: p[0] + s.n[0] * 0.3, z: p[1] + s.n[1] * 0.3, yaw, w: it.w + (snug ? 0.1 : 0.5), d: 0.7 });
        if (all.some((o) => !o.seat && o.y + o.h > it.y - 0.08 && o.y < it.y + it.h + 0.05 && o.kind !== 'rug' && overlaps(q, foot(o)))) continue;
        const cost = -this.seen(p, s.n) * 3 + Math.max(0, 2.2 - dist(p, this.eye)) + Math.abs(t - s.len / 2) * 0.2 + (near ? dist(p, near) * 0.7 : 0);
        if (!best || cost < best.cost) best = { p, n: s.n, cost };
      }
    }
    if (!best) return null;
    const one: Item = { ...it, x: best.p[0], z: best.p[1], yaw: yawFromDir(best.n[0], best.n[1]), room: r.i, solid: false };
    this.added.push(one);
    return one;
  }

  clear(o: Item) {
    const q = foot({ x: o.x, z: o.z, yaw: o.yaw, w: Math.max(o.w, o.h * 1.5) + 0.3, d: 0.8 });
    return !this.all.some((i) => i !== o && !i.seat && i.y + i.h > o.y + 0.05 && i.y < o.y + o.h && overlaps(q, foot(i)));
  }

  cover(o: Item): Item {
    const it: Item = { kind: 'custom', src: `${TAG}over-main:${this.work}`, x: o.x, z: o.z, y: o.y, yaw: o.yaw, w: o.w, h: o.h, d: o.d, solid: false, tint: 0, room: this.r.i };
    this.added.push(it);
    return it;
  }

  walls(faults: Fault[]) {
    const d = this.desk, near: XZ | undefined = d && [d.x, d.z], A = this.r.area;
    const board = this.items.find((i) => i.kind === 'whiteboard' && /acad_whiteboard/.test(idOf(i)));
    const view = (o: Item) => this.seen([o.x, o.z], yawForward(o.yaw));
    const left = this.items.filter((i) => i.kind === 'art' && /^furn_hd_/.test(idOf(i)) && this.clear(i)).sort((p, q) => view(q) - view(p));
    let main: Item | null = null;
    if (board && this.kit.face === 'board') main = this.cover(board);
    else if (board) {
      this.gone.add(board);
      this.items = this.items.filter((i) => i !== board);
      const p = this.panel('main', 1.8), [x, z] = off(board, 0, (p.d - board.d) / 2);
      this.added.push((main = { ...p, x, z, yaw: board.yaw }));
    }
    for (const w of A >= 24 ? [1.5, 1.25] : [1.25, 1.05]) main ??= this.hang(this.panel('main', w), near);
    if (main && !board && left.length && view(left[0]) > view(main) + 0.35) { this.added.pop(); main = null; }
    if (!main && left.length) main = this.cover(left[0]);
    main ??= this.hang(this.panel('main', 1.0), near, true) ?? this.hang({ ...this.panel('main', 0.9), y: 1.45 }, near, true);
    if (!main) return false;
    if (faults.length === 1 && faults[0] === 'chair') return true;
    const others = this.items.some((i) => i.kind === 'art' && Math.hypot(i.x - main!.x, i.z - main!.z) > 0.1);
    if (A >= 14 && !others) this.hang(this.panel('side', 0.8));
    return true;
  }

  dress() {
    const d = this.desk;
    if (!d || d.h > 0.95) return;
    const tops = this.all.filter((i) => on(d, i));
    if (/acad_desk_office/.test(idOf(d)) && tops.length) {
      const cab = this.items.find((i) => i.kind === 'cabinet' && /lateral/.test(idOf(i)) && !this.all.some((o) => on(i, o) || (o !== i && o.y >= i.h - 0.1 && o.y < i.h + 0.2 && inRect(foot(i), o.x, o.z))));
      const t = this.K.top(this.kit.plain ? 'binders' : 'pot');
      if (cab && t && !this.all.some((o) => hung(o) && o.y < cab.h + 0.4 && overlaps(inset(foot(cab), -0.2), foot(o)))) this.added.push({ ...t, x: cab.x, z: cab.z, y: cab.h, yaw: cab.yaw, room: this.r.i, solid: false });
      return;
    }
    const t = this.K.top('binders');
    if (!t) return;
    for (const s of [1, -1]) {
      const [x, z] = off(d, s * (d.w / 2 - t.w / 2 - 0.06), -0.05), it: Item = { ...t, x, z, y: d.h, yaw: d.yaw, room: this.r.i, solid: false };
      if (!tops.some((o) => overlaps(inset(foot(o), -0.03), foot(it)))) { this.added.push(it); return; }
    }
  }
}

function mend(f: Floor, r: PRoom, K: Shelf, items: Item[], npcs: Npc[], faults: Fault[], gone: Set<Item>): Item[] {
  const M = new Mend(f, r, K, workOf(f, r), items, npcs), has = (q: Fault) => faults.includes(q);
  if (has('desk') && !M.newDesk()) return [];
  if (has('chair')) {
    let n = 0;
    for (const d of items) if (d.kind === 'desk' && stands(d) && seatless(d, items) && M.seat(d)) n++;
    if (!n && faults.length === 1) return [];
  }
  const d = M.desk;
  if (!d) return [];
  const by: XZ = [d.x, d.z];
  if (M.added.length) M.G = M.ground(0);
  if (has('desk')) M.eye = M.outlook();
  if (has('empty') || (has('desk') && r.area >= 26)) {
    M.table();
    let n = 0;
    for (const t of M.kit.tools) if (n < (r.area >= 36 ? 2 : 1) && M.tool(t, { near: by, gap: 0.4, front: 0.7 })) n++;
    if (!n && !M.added.some((i) => i.solid)) M.tool('files', { near: by, gap: 0.3 });
    if (!M.added.some((i) => i.solid) && faults.length === 1) return [];
  } else if (has('cues')) {
    const t = M.kit.tools.find((q) => TELLING.has(q));
    if (t && r.area >= 18) M.tool(t, { near: by, gap: 0.3, front: 0.6 });
  }
  if (!M.walls(faults) && (has('cues') || (has('bare') && faults.length === 1))) return [];
  M.dress();
  for (const i of M.gone) gone.add(i);
  return M.added;
}

function furnish(f: Floor, laid: Laid): Laid | void {
  if (SKIP.has(f.b.id) || f.L.provenance?.status === 'verified') return;
  const rooms = f.plan.rooms.filter((r) => r.kind === 'office' && r.reached);
  if (!rooms.length) return;
  const by = new Map<number, Item[]>(rooms.map((r) => [r.i, []]));
  for (const i of laid.items) by.get(i.room)?.push(i);
  const jobs = rooms.map((r) => ({ r, items: by.get(r.i)!, faults: faultsOf(f, r, by.get(r.i)!) })).filter((j) => j.faults.length);
  if (!jobs.length) return;
  const rank = (j: (typeof jobs)[number]) => (j.faults[0] === 'cues' ? 0 : 1000) + j.r.area;
  jobs.sort((a, b) => rank(b) - rank(a) || a.r.i - b.r.i);
  const K = new Shelf(f, laid.items, FLOOR_BUDGET * clamp(f.opts.density ?? 1, 0.6, 1)), added: Item[] = [], gone = new Set<Item>();
  for (const j of jobs.slice(0, MOST)) {
    if (K.S.left <= 0) break;
    added.push(...mend(f, j.r, K, j.items, laid.npcs.filter((n) => n.room === j.r.i), j.faults, gone));
  }
  if (added.length) return { items: [...(gone.size ? laid.items.filter((i) => !gone.has(i)) : laid.items), ...added], npcs: laid.npcs };
}


function draw(f: Floor, st: Stage) {
  const mine = f.plan.items.filter((i) => i.kind === 'custom' && i.src?.startsWith(TAG));
  if (!mine.length) return;
  const { M, atlas } = st, k = st.low ? 0.5 : 1, made = new Map<string, UV | null>();
  let spent = 0;
  const slot = (what: string, work: Work) => {
    const key = `${what}:${work}`;
    let uv = made.get(key);
    if (uv !== undefined) return uv;
    const [w, h] = what === 'main' ? [480, 320] : what === 'long' ? [720, 250] : [360, 240], s = (what === 'side' ? 0.6 : 1) * k, W = Math.round(w * s), H = Math.round(h * s);
    uv = null;
    if (spent + W * H < 900000 * k * k) {
      uv = addOwn(atlas, `ruleoffice|${key}`, W, H, (g) => { g.scale(W / w, H / h); (what === 'main' ? paintMain : what === 'long' ? paintLong : paintSide)(g, KITS[work], key); });
      if (uv) spent += W * H;
    }
    made.set(key, uv);
    return uv;
  };
  for (const it of mine) {
    const [tag, work] = it.src!.slice(TAG.length).split(':') as [string, Work], kit = KITS[work];
    if (!kit) continue;
    const over = tag.startsWith('over-'), what = over ? tag.slice(5) : tag;
    const under = over ? f.plan.items.find((o) => o !== it && o.room === it.room && HUNG.test(o.kind) && Math.hypot(o.x - it.x, o.z - it.z) < 0.15) : undefined;
    const long = !!under && under.w / under.h > 2;
    const uv = slot(long ? 'long' : what, work);
    if (!uv) continue;
    let { w, h, y, d } = it, x = it.x, z = it.z;
    if (under) {
      const mid = under.y + under.h / 2, [fx, fz] = yawForward(under.yaw);
      w = Math.max(under.w, (under.h * 3) / 2) + 0.04; h = (w * 2) / 3;
      if (long) { w = under.w + 0.04; h = under.h + 0.04; }
      const back = under.d / 2;
      d = under.d + 0.03; y = mid - h / 2;
      x = under.x + fx * (d / 2 - back); z = under.z + fz * (d / 2 - back);
    }
    const board = what === 'main' && kit.face === 'board', rim = board ? 0.025 : 0.04;
    M.place(x, y, z, it.yaw);
    M.box(board ? 'metal' : 'wood', board ? 0xa8acb0 : kit.plain ? 0x2e2e30 : 0x4a3424, 0, -rim, 0, w + rim * 2, h + rim * 2, d);
    M.quad('sign', 0xffffff, [w / 2, 0, -d / 2 - 0.004], [-w, 0, 0], [0, h, 0], uv);
    if (board) M.box('metal', 0xa8acb0, 0, -rim, -d / 2 - 0.03, w * 0.8, 0.02, 0.06);
  }
  M.place();
}

export const pass: Pass = { everywhere: true, furnish, draw };
