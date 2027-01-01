
import type { XZ } from '../../../core/data.ts';
import { yawForward, yawFromDir } from '../../../core/geo.ts';
import { makeRng } from '../../../core/load.ts';
import type { Item, Npc } from '../furnish.ts';
import { partOf } from '../gen/apartments.ts';
import { branded } from '../gen/brands.ts';
import { curated } from '../gen/dining.ts';
import { approach, clearApproaches } from '../gen/ease-clear.ts';
import { zoneOf } from '../gen/spacing.ts';
import { clamp, inPoly, inRect, inset, overlaps, rArea, rCenter, rd, rw, type Rect } from '../geom.ts';
import { clearAt, sideOf, wayIn, type Side } from '../looks/site.ts';
import type { Choice } from '../match.ts';
import type { Plan, PRoom } from '../plan.ts';
import { claimedBy } from './claimed.ts';
import { B, Ground, PI, Q, Stock, covered, dist, doomed, foot, group, stands, type Bit, type Group, type Put, type Where } from './fill-floor.ts';
import { eraOf } from './kits.ts';
import { hold } from './kits-held.ts';
import type { Floor, Laid } from './pass.ts';
import { behind, beside, clash, roomFor, within } from './props-fit.ts';
import { kindOf, sizeOf, type Face } from './wide-office-paint.ts';
import { tradeOf, type Store, type Trade } from './wide-office-trades.ts';

export const TAG = 'wideoffice:';
const RULED = 'ruleoffice:';

const OTHER = /copy|mail ?room|work ?room|print room|storage|closet|vacant|for lease|for rent|leasable|unoccupied|unfurnished|empty|control room|recording|broadcast|booth|phone room|interview|interrogat|holding|drive.?thr|teller|walk.?up|reception|lobby|waiting|corridor|hallway|vestibule|kitchen|break|lounge|lactation|wellness room|server|equipment|undocumented|unknown|other .*suites|exhibit|gallery|exam|treatment|vault|counsel+ing room|therapy room/;
const SKIP = new Set(['osm:way/138519998', 'osm:way/207257553', 'osm:way/742693636', 'osm:way/556871071', 'osm:way/742693634', 'osm:way/265508785', 'osm:way/265508791']);
const HUNG = /^(art|whiteboard|chalkboard|board|poster|wall_tv|screen|mirror)$/;
const MEET = /^(table|cafe_table|conference_table|coffee_table|sofa|armchair)$/;
const FORMAL = /^(law|wealth|counsel|press|church)$/;
const KEEP = /^(cabinet|bookshelf|shelf|printer|display_case)$/;
const KNOWN = /^(desk|computer|office_chair|chair|bookshelf|cabinet|art|plant|whiteboard|printer|mat|rug|table|cafe_table|conference_table|coffee_table|sofa|armchair|shelf|display_case|lamp|trash)$/;

const idOf = (i: Item) => (i.model ? i.model.split('|')[0].replace(/^furn_/, '') : '');
const dot = (a: XZ, b: XZ) => a[0] * b[0] + a[1] * b[1];
const mine = (i: Item) => i.kind === 'custom' && !!i.src?.startsWith(TAG);
const ruled = (i: Item) => i.kind === 'custom' && !!i.src?.startsWith(RULED);
const hung = (i: Item) => HUNG.test(i.kind) || mine(i) || ruled(i);
const on = (host: Item, i: Item) => {
  if (i === host || i.y < 0.3 || i.solid || hung(i) || i.y > host.h + 0.1) return false;
  const [u, v] = within(host, i.x, i.z);
  return Math.abs(u) < host.w / 2 && Math.abs(v) < host.d / 2;
};
const stored = (i: Item) => KEEP.test(i.kind) || (i.kind === 'custom' && i.solid && i.y < 0.3 && !!i.model);
const desksOf = (items: Item[]) => items.filter((i) => i.kind === 'desk' && stands(i));

export function eligible(f: Floor, r: PRoom, items: Item[]) {
  const s = r.src;
  if (f.use !== 'office' || r.kind !== 'office' || !r.reached || r.area < 6 || r.area > 90 || r.h < 2.3) return false;
  if (SKIP.has(f.b.id) || f.L.provenance?.status === 'verified' || s.verified) return false;
  if (!/^(office|leasing_office)$/.test(String(s.kind).toLowerCase()) || s.furnishingSet || s.home || s.unit || s.space || Array.isArray(s.furniture)) return false;
  if (r.look || r.faces || claimedBy(f.plan, r.i) === 'shops' || Math.min(rw(r.inner), rd(r.inner)) < 1.9) return false;
  if (OTHER.test(`${s.name ?? ''} ${s.use ?? ''}`.toLowerCase())) return false;
  if (branded(r) || zoneOf(r) || partOf(r) || curated(f.plan, r) || f.opts.local?.(r).length) return false;
  if (f.plan.links.some((l) => l.room === r.i)) return false;
  return items.every((i) => !(i as { fix?: unknown }).fix && !i.parts && (KNOWN.test(i.kind) || (i.kind === 'custom' && (!!i.model || ruled(i)))));
}

function userSide(d: Item, items: Item[]) {
  const pc = items.find((i) => i.kind === 'computer' && on(d, i));
  return pc && dot(yawForward(d.yaw), yawForward(pc.yaw)) < 0 ? -1 : 1;
}
function seatsAt(d: Item, items: Item[], s: number) {
  return items.filter((c) => {
    if (!c.seat || c.y > 0.5) return false;
    const [u, v] = within(d, c.x, c.z);
    return Math.abs(u) < d.w / 2 + 0.2 && v * s > 0 && v * s < d.d / 2 + 0.9;
  });
}
const hasScreen = (d: Item, items: Item[]) => d.h > 0.95 || items.some((i) => on(d, i) && (i.kind === 'computer' || /laptop|monitor/.test(idOf(i))));
function ownSeat(d: Item, items: Item[]) {
  const s = userSide(d, items), here = seatsAt(d, items, s);
  if (here.length || items.some((i) => i.kind === 'computer' && on(d, i))) return here[0];
  return seatsAt(d, items, -s)[0];
}
const least = (r: PRoom) => (r.area < 12 ? 0.1 : r.area < 30 ? 0.1 : 0.09);

export type Want = 'desk' | 'seat' | 'screen' | 'storage' | 'sparse' | 'crowded' | 'walls' | 'cues' | 'misfit';

export function wantsOf(f: Floor, r: PRoom, items: Item[], T: Trade = tradeOf(f, r)): Want[] {
  const out: Want[] = [], desks = desksOf(items), share = covered(items) / r.area;
  if (!desks.length) return ['desk'];
  if (desks.some((d) => !ownSeat(d, items))) out.push('seat');
  if (desks.some((d) => !hasScreen(d, items))) out.push('screen');
  if (r.area >= 10 && !items.some(stored)) out.push('storage');
  if (share < least(r)) out.push('sparse');
  if (share > 0.42) out.push('crowded');
  const walls = items.filter(hung);
  if (!walls.length && r.area >= 8) out.push('walls');
  if (T.tells && !walls.some((i) => mine(i) || ruled(i))) out.push('cues');
  if (T.store && items.some((i) => idOf(i) === 'acad_bookshelf_office')) out.push('misfit');
  return out;
}


class Shelf {
  f: Floor; S: Stock; seed: number; seen = new Map<string, Item>();
  private memo = new Map<string, Item | null>();
  constructor(f: Floor) { this.f = f; this.S = new Stock(f, [], 260000 * clamp(f.opts.density ?? 1, 0.6, 1)); this.seed = Math.floor(makeRng(31, `wideoffice:${f.b.id}`)() * 1000); }
  get(kind: string, id: string): Item | null {
    const key = `${kind}|${id}`;
    let it = this.memo.get(key);
    if (it !== undefined) return it;
    const m = this.f.exact(`furn_${id}`, kind) as (NonNullable<ReturnType<Floor['exact']>> & Partial<Choice>) | null;
    it = null;
    if (m && !m.def.parts && !m.def.hang && !m.turn && (m.repeat ?? 1) === 1) {
      const [w, h, d] = m.def.size, y = m.def.y ?? 0;
      it = { kind, src: `furn_${id}`, x: 0, z: 0, y, yaw: 0, w, h, d, solid: !m.def.ghost && h > 0.3 && y < 1, tint: 0, room: 0, seat: m.def.seat, model: m.key };
    }
    this.memo.set(key, it);
    return it;
  }
  like(kind: string, fallback: string): Item | null {
    const o = this.seen.get(kind);
    return (o && this.get(kind, idOf(o))) || this.get(kind, fallback);
  }
  learn(items: Item[]) { for (const i of items) if (i.model?.endsWith('|0.00|1') && !this.seen.has(i.kind) && !/conference/.test(i.model)) this.seen.set(i.kind, i); }
  top(id: string) { return this.get('custom', `hd_clutter_${id}`); }
}
const shelves = new WeakMap<Plan, Shelf>();

const STORES: Record<Store, [string, string][]> = {
  steel: [['cabinet', 'acad_storage_cabinet'], ['cabinet', 'acad_filing_cabinet_lateral']],
  shelf: [['shelf', 'util_storage_shelf'], ['cabinet', 'acad_storage_cabinet']],
  tools: [['custom', 'util_tool_cabinet'], ['cabinet', 'acad_storage_cabinet']],
  files: [['cabinet', 'acad_filing_cabinet_lateral']],
};

interface Spot { p: XZ; n: XZ; s: Side; t: number; score: number }


class Office {
  f: Floor; r: PRoom; K: Shelf; T: Trade; items: Item[]; npcs: Npc[];
  entry: XZ; sides: Side[]; turn: number;
  private G?: Ground;
  private eyes: { at: XZ; w: number }[] = [];
  moved = false;

  constructor(f: Floor, r: PRoom, K: Shelf, T: Trade, laid: Laid) {
    this.f = f; this.r = r; this.K = K; this.T = T; this.items = laid.items.slice(); this.npcs = laid.npcs;
    this.entry = wayIn(f.plan, r)?.at ?? r.spot;
    this.sides = r.walls.filter((w) => w.len > 1.1).map((w) => sideOf(r, w));
    this.turn = K.seed + r.i;
  }
  get desk() { return desksOf(this.items)[0]; }
  get share() { return covered(this.items) / this.r.area; }
  get plain() { return !!this.T.kit.plain || !!this.T.store; }
  ground(tight = 0) {
    if (this.G && !tight) return this.G;
    const G = new Ground(this.f, this.r, this.K.S, this.items, this.npcs, tight);
    G.cap = 30000;
    for (const n of this.npcs) if (n.role !== 'sit') G.hold({ x0: n.x - 0.45, x1: n.x + 0.45, z0: n.z - 0.45, z1: n.z + 0.45 });
    for (const d of this.r.doors) if (d.kind !== 'window') G.hold(approach(d, this.r.i, d.gap + 1.3, -0.3, 3));
    for (const d of desksOf(this.items)) {
      const s = userSide(d, this.items), [x, z] = beside(d, 0, s * (d.d / 2 + 0.6));
      G.hold(foot({ x, z, yaw: d.yaw, w: d.w, d: 1.2 }));
    }
    if (!tight) this.G = G;
    return G;
  }
  take(p: Put | null) { if (p) { this.items.push(...p.items); this.moved = true; } return p; }
  g(...bits: (Bit | null | false | undefined)[]) { return group(this.K.S, bits); }
  drop(...gone: Item[]) { this.items = this.items.filter((i) => !gone.includes(i)); this.G = undefined; }
  swap(was: Item, now: Item) { this.items[this.items.indexOf(was)] = now; this.G = undefined; }
  inside(q: Rect, e = 0.1) { const P = this.r.poly; return inPoly(P, q.x0 + e, q.z0 + e) && inPoly(P, q.x1 - e, q.z0 + e) && inPoly(P, q.x0 + e, q.z1 - e) && inPoly(P, q.x1 - e, q.z1 - e); }
  task() { return this.K.like('office_chair', 'hd_var_acad_chair_task_a'); }
  guest() { return this.K.like('chair', 'hd_var_acad_chair_library_a'); }
  screen() { return this.K.like('computer', 'hd_var_acad_monitor_keyboard_a'); }


  newDesk() {
    const c = this.task(), pc = this.screen(), d = this.K.like('desk', 'acad_desk_office');
    if (!c || !d || d.h > 0.95) return false;
    for (const tight of [0, 1, 2]) {
      const G = this.ground(tight);
      G.must = true;
      const p = this.take(G.wall(this.g(B(d), B(c, 0, d.d / 2 + c.d / 2 - 0.05, PI), pc && B(pc, 0, -0.05, 0, { y: 0.745 })), { far: this.entry, front: 0.4, gap: 0.2 }));
      G.must = false;
      if (p) { this.G = undefined; return true; }
    }
    return false;
  }

  chair(d: Item, c: Item | null, s: number, us: number[]) {
    if (!c) return false;
    const others = this.items.filter((i) => i !== d && i.y < 0.5 && i.h > 0.2 && (i.solid || i.seat || i.kind === 'plant'));
    for (const u of us) for (const tuck of [0.06, 0.16]) {
      const [x, z] = beside(d, u, s * (d.d / 2 + c.d / 2 - tuck));
      const it: Item = { ...c, x, z, y: 0, yaw: d.yaw + (s > 0 ? PI : 0), room: this.r.i, solid: false }, q = foot(it);
      if (!this.inside(q, 0.08) || others.some((o) => overlaps(inset(foot(o), 0.04), inset(q, 0.06)))) continue;
      if (!clearApproaches(this.f.plan, [it]).length || this.npcs.some((n) => n.role !== 'sit' && inRect(q, n.x, n.z, 0.05))) continue;
      this.items.push(it); this.G = undefined;
      return true;
    }
    return false;
  }

  fitDesk(d: Item) {
    const pc = this.items.find((i) => i.kind === 'computer' && on(d, i)), s = userSide(d, this.items);
    if (!ownSeat(d, this.items)) for (const k of pc ? [s] : [s, -s]) if (this.chair(d, this.task(), k, [0, 0.25, -0.25]) || this.chair(d, this.guest(), k, [0, 0.25, -0.25])) break;
    const seat = ownSeat(d, this.items);
    if (seat && !hasScreen(d, this.items)) {
      const m = this.screen(), k = within(d, seat.x, seat.z)[1] < 0 ? -1 : 1;
      if (m && d.w > m.w + 0.2 && d.d > m.d) {
        this.drop(...this.items.filter((i) => on(d, i) && i.kind === 'custom'));
        const [x, z] = beside(d, 0, -k * 0.04);
        this.items.push({ ...m, x, z, y: /desk_office/.test(idOf(d)) ? 0.745 : d.h, yaw: d.yaw + (k > 0 ? 0 : PI), room: this.r.i, solid: false });
      }
    }
  }

  visitors(d: Item) {
    const s = userSide(d, this.items);
    if (seatsAt(d, this.items, -s).length || !inPoly(this.r.poly, ...beside(d, 0, -s * (d.d / 2 + 1.5)))) return;
    const c = this.guest();
    const was = this.items.slice();
    if (this.chair(d, c, -s, [0.38]) && this.chair(d, c, -s, [-0.38])) return;
    this.items = was; this.G = undefined;
    this.chair(d, c, -s, [0]);
  }


  instead(was: Item, m: Item | null) {
    if (!m || behind(this.r, was) > 0.35 || this.items.some((o) => on(was, o))) return false;
    const [x, z] = beside(was, 0, (m.d - was.d) / 2), now: Item = { ...m, x, z, yaw: was.yaw, room: this.r.i };
    if (now.w > was.w + 0.4 || !roomFor({ r: this.r, items: this.items, npcs: this.npcs, keep: this.f.keep }, was, now)) return false;
    if (!clearApproaches(this.f.plan, [now]).length) return false;
    if (this.items.some((o) => o !== was && hung(o) && o.y < now.h && clash({ ...now, w: now.w + 0.1, d: now.d + 0.4 }, o, 0))) return false;
    if (now.h > 1.2 && this.r.windows.some((o) => { const [u, v] = within(now, o.at[0], o.at[1]); return Math.abs(v + now.d / 2) < 0.7 && Math.abs(u) < (now.w + o.w) / 2; })) return false;
    this.swap(was, now); this.moved = true;
    return true;
  }

  refit() {
    if (!this.T.store) return;
    const list = STORES[this.T.store];
    this.items.filter((i) => idOf(i) === 'acad_bookshelf_office').forEach((b, n) => {
      for (let k = 0; k < list.length; k++) { const [kind, id] = list[(n + k) % list.length]; if (this.instead(b, this.K.get(kind, id))) break; }
    });
  }

  backed(p: Put) {
    const i = p.items[0], [fx, fz] = p.f, c = Math.abs(fx * Math.cos(i.yaw) - fz * Math.sin(i.yaw)), [w, d] = c > 0.7 ? [i.d, i.w] : [i.w, i.d];
    return [-0.4, 0.4].every((u) => {
      const x = i.x - fx * (d / 2) + fz * u * w, z = i.z - fz * (d / 2) - fx * u * w;
      return this.r.walls.some((q) => { const t = (x - q.a[0]) * q.dx + (z - q.a[1]) * q.dz, o = Math.abs((x - q.a[0]) * -q.dz + (z - q.a[1]) * q.dx); return t > -0.05 && t < q.len + 0.05 && o < 0.35; });
    });
  }
  lean(g: Group, w: Where): Put | null {
    const G = this.ground(), n = G.added.length, p = G.wall(g, w);
    if (!p || this.backed(p)) return this.take(p);
    G.added.length = n; G.puts.pop(); this.G = undefined;
    return null;
  }

  storage(w: Where) {
    const files = this.K.get('cabinet', 'acad_filing_cabinet'), lat = this.K.get('cabinet', 'acad_filing_cabinet_lateral');
    const shelf = this.plain ? this.K.get('cabinet', 'acad_storage_cabinet') : this.K.get('bookshelf', 'acad_bookshelf_office');
    const sets = [shelf && this.g(B(shelf)), lat && this.g(B(lat)), files && this.g(B(files, -files.w / 2 - 0.01), B(files, files.w / 2 + 0.01)), files && this.g(B(files))];
    if (this.items.some((i) => i.kind === 'bookshelf')) sets.unshift(sets.splice(1, 1)[0]);
    for (const s of sets) if (s && this.lean(s, w)) return true;
    return false;
  }

  tool(w: Where) {
    const t = this.T.tool;
    if (!t || this.items.some((i) => idOf(i) === t[1])) return false;
    const m = this.K.get(t[0], t[1]);
    return !!m && !!this.lean(this.g(B(m, 0, 0, m.d > m.w * 1.5 ? Q : 0)), w);
  }

  table() {
    const c = this.guest(), d = this.desk;
    if (!c || !d || this.items.some((i) => MEET.test(i.kind))) return false;
    const k = c.d / 2 - 0.04, top = this.K.top(this.turn % 2 ? 'office_meeting' : 'office_paperwork');
    const rug = this.carpet();
    const at: XZ = [d.x, d.z];
    const score = (p: XZ) => Math.abs(dist(p, at) - 3.2) + Math.max(0, 2.6 - dist(p, this.entry)) * 2;
    const sets: Group[] = [];
    const long = this.r.area >= 36 ? this.K.get('table', 'hd_var_acad_table_group_study_b') : null;
    if (long) { const x = long.w / 4, z = long.d / 2 + k; sets.push(this.g(B(long), B(c, -x, z, PI), B(c, x, z, PI), B(c, -x, -z), B(c, x, -z), rug && B(rug), top && B(top, -x, 0.1, 0.2, { y: long.h }))); }
    const t = this.K.get('table', 'home_dining_table');
    if (!t) return false;
    const x = t.w / 2 + k, z = t.d / 2 + k, lay = top && B(top, 0, 0, 0.3, { y: t.h });
    sets.push(this.g(B(t), B(c, x, 0, -Q), B(c, -x, 0, Q), B(c, 0, z, PI), lay));
    for (const [gap, wall] of [[0.8, 0.6], [0.55, 0.4]]) for (const s of sets) if (this.take(this.ground().floor(s, { gap, wall, score }))) return true;
    return !!this.lean(this.g(B(t, 0, 0.05), B(c, x, 0.1, -Q), B(c, -x, 0.1, Q), top && B(top, 0, 0.05, 0.2, { y: t.h })), { gap: 0.5, front: 0.6, score });
  }

  carpet() { return !this.plain && (FORMAL.test(this.T.id) || eraOf(this.f) === 'classic') ? this.K.get('rug', 'hd_var_home_rug_b') : null; }

  rug(d: Item) {
    if (this.items.some((i) => i.kind === 'rug' || i.kind === 'mat')) return;
    const s = userSide(d, this.items);
    if (!seatsAt(d, this.items, -s).length) return;
    const m = this.carpet();
    if (!m) return;
    const [x, z] = beside(d, 0, -s * (m.d / 2 - 0.1)), it: Item = { ...m, x, z, y: 0, yaw: d.yaw, room: this.r.i, solid: false }, q = foot(it);
    if (!this.inside(q, -0.15) || this.items.some((o) => o !== d && o.solid && o.y < 0.3 && overlaps(inset(q, 0.15), foot(o)))) return;
    if (this.r.doors.some((o) => o.kind !== 'window' && overlaps(q, approach(o, this.r.i, o.gap + 0.8)))) return;
    this.items.push(it);
  }


  look() {
    const d = this.desk, door = wayIn(this.f.plan, this.r), c = rCenter(this.r.inner);
    this.eyes = [];
    if (door) { const n: XZ = door.a === this.r.i ? door.n : [-door.n[0], -door.n[1]]; this.eyes.push({ at: [door.at[0] + n[0] * 0.8, door.at[1] + n[1] * 0.8], w: 1 }); }
    if (d) {
      const s = userSide(d, this.items);
      const reach = (k: number) => { let t = 0; while (t < 7 && inPoly(this.r.poly, ...beside(d, 0, k * (t + 0.25)))) t += 0.25; return t; };
      const a = reach(s), b = reach(-s), k = b >= 2.2 || b > a ? -s : s;
      this.eyes.push({ at: beside(d, 0, k * Math.max(0.8, (k === s ? a : b) - 0.7)), w: 1.2 });
    }
    const q = inset(this.r.inner, 0.6);
    if (rw(q) > 0 && rd(q) > 0) for (const p of [[q.x0, q.z0], [q.x1, q.z0], [q.x0, q.z1], [q.x1, q.z1]] as XZ[]) this.eyes.push({ at: p, w: 0.35 });
    if (!this.eyes.length) this.eyes.push({ at: c, w: 1 });
  }
  seen(p: XZ, n: XZ) {
    let sum = 0, all = 0;
    for (const e of this.eyes) {
      const L = dist(p, e.at) || 1, face = ((e.at[0] - p[0]) * n[0] + (e.at[1] - p[1]) * n[1]) / L;
      sum += e.w * Math.max(0, face) * clamp((L - 0.8) / 1.8, 0, 1); all += e.w;
    }
    return sum / all;
  }

  panel(face: Face, w: number): Item {
    const [pw, ph] = sizeOf(this.T, face), k = kindOf(this.T, face), h = ((k === 'diplomas' ? 0.9 : 1) * w * ph) / pw;
    return { kind: 'custom', src: `${TAG}${face}`, x: 0, z: 0, y: clamp(1.68 - h / 2, 1.22, Math.max(1.15, this.r.h - h - 0.2)), yaw: 0, w, h, d: 0.04, solid: false, tint: 0, room: this.r.i };
  }

  spots(it: Item, soft: (o: Item) => boolean, avoid: Item[], edge = 0.25): Spot[] {
    const r = this.r, half = it.w / 2, out: Spot[] = [], d = this.desk;
    if (it.y + it.h > r.h - 0.15) return out;
    const block = this.items.filter((o) => !soft(o) && !o.seat && o.kind !== 'rug' && o.kind !== 'mat' && (hung(o) || o.y < 0.3 || o.y > 1.5) && o.y + o.h > it.y - 0.05 && o.y < it.y + it.h + 0.05);
    for (const s of this.sides) {
      const yaw = yawFromDir(s.n[0], s.n[1]);
      const same = avoid.filter((o) => dot(yawForward(o.yaw), s.n) > 0.7 && Math.abs(within(o, ...s.at(0))[1]) < 0.5);
      for (let t = half + edge; t <= s.len - half - edge; t += 0.15) {
        if (!clearAt(s.w, t, half + 0.15)) continue;
        const leaf = edge < 0.2 ? 0.4 : 0.7;
        if (s.w.cuts.some((c) => c.kind !== 'window' && c.t0 < t + half + leaf && c.t1 > t - half - leaf)) continue;
        const p = s.at(t, it.d / 2 + 0.012);
        if (!inPoly(r.poly, p[0] + s.n[0] * 0.3, p[1] + s.n[1] * 0.3) || !inPoly(r.poly, p[0] + s.n[0] * 1.4, p[1] + s.n[1] * 1.4)) continue;
        if (avoid.some((o) => dist(p, [o.x, o.z]) < (o.w + it.w) / 2 + (same.includes(o) ? 2.2 : 0.8))) continue;
        const q = { x: p[0] + s.n[0] * 0.25, z: p[1] + s.n[1] * 0.25, yaw, w: it.w + 0.2, d: 0.6 };
        if (block.some((o) => clash(q, o, 0))) continue;
        let score = this.seen(p, s.n) * 4 - Math.abs(t - s.len / 2) * 0.08;
        if (d) {
          const [u, v] = within(d, p[0], p[1]), along = Math.abs(dot(yawForward(d.yaw), s.n));
          score -= Math.max(0, dist(p, [d.x, d.z]) - 2) * 0.25;
          if (along > 0.9 && Math.abs(v) < 2.6) score += 0.6 - Math.min(Math.abs(u), 1.5) * 0.4;
        }
        out.push({ p, n: s.n, s, t, score });
      }
    }
    return out.sort((a, b) => b.score - a.score);
  }

  hang(face: Face, sizes: number[], avoid: Item[], give: boolean): Item | null {
    const soft = (o: Item) => give && o.kind === 'art';
    let best: { it: Item; sp: Spot; score: number } | undefined;
    sizes.forEach((w, i) => {
      if (best && i > 1) return;
      const it = this.panel(face, w), sp = this.spots(it, soft, avoid, i === sizes.length - 1 ? 0.15 : 0.25)[0];
      if (sp && (!best || sp.score - i * 0.35 > best.score)) best = { it, sp, score: sp.score - i * 0.35 };
    });
    if (!best) return null;
    const { it, sp } = best, one: Item = { ...it, x: sp.p[0], z: sp.p[1], yaw: yawFromDir(sp.n[0], sp.n[1]) };
    const q = { ...one, w: one.w + 0.5, d: 0.6 };
    const gone = this.items.filter((o) => soft(o) && clash(q, o, 0));
    this.drop(...gone);
    this.items.push(one);
    this.lost.push(...gone);
    return one;
  }
  lost: Item[] = [];

  widths(face: Face): number[] {
    const k = kindOf(this.T, face), big = this.r.area >= 24;
    if (k === 'board') return big ? [1.8, 1.5, 1.2] : [1.5, 1.25, 1.05];
    if (k === 'diplomas') return [1.2, 1.0];
    if (k === 'safety') return [0.65, 0.55];
    if (this.r.area < 14) return [1.1, 0.95, 0.8];
    return face === 'main' ? (big ? [1.45, 1.25, 1.05] : [1.3, 1.1, 0.95]) : [1.15, 1.0, 0.85];
  }

  walls() {
    const T = this.T, A = this.r.area;
    this.look();
    const old = this.items.filter(ruled);

    const boards = this.items.filter((o) => o.kind === 'whiteboard');
    const had = this.items;
    this.drop(...old, ...boards);
    const board = kindOf(T, 'main') === 'board';
    const placed: Item[] = [];
    const main = this.hang('main', this.widths('main'), placed, true);
    if (!main) { this.items = had; this.lost = []; this.G = undefined; return; }
    placed.push(main);
    const next: Face = boards.length && !board ? 'notes' : 'second';
    if (A >= 9) { const s = this.hang(next, this.widths(next), placed, this.plain || next === 'notes'); if (s) placed.push(s); }
    const art = this.lost.find((o) => o.kind === 'art');
    if (art && !this.plain && !this.items.some((o) => o.kind === 'art')) {
      const sp = this.spots(art, () => false, placed)[0];
      if (sp) { const a: Item = { ...art, x: sp.s.at(sp.t, art.d / 2 + 0.01)[0], z: sp.s.at(sp.t, art.d / 2 + 0.01)[1], yaw: yawFromDir(sp.n[0], sp.n[1]) }; this.items.push(a); placed.push(a); }
    }
    if (A >= 30) {
      const last: Face = next === 'notes' ? 'second' : board || /law|counsel|church/.test(T.id) ? 'third' : 'notes';
      this.hang(last, this.widths(last), placed, false);
    }
  }
}

export function mendOffice(f: Floor, r: PRoom, laid: Laid): Laid | undefined {
  if (!eligible(f, r, laid.items)) return undefined;
  let K = shelves.get(f.plan);
  if (!K) shelves.set(f.plan, (K = new Shelf(f)));
  K.learn(laid.items);
  const T = tradeOf(f, r), O = new Office(f, r, K, T, laid);
  if (!O.desk && !O.newDesk()) return undefined;
  const desks = desksOf(O.items);
  for (const d of desks) O.fitDesk(d);
  O.refit();
  const d = O.desk, by: XZ = [d.x, d.z], A = r.area;
  if (desks.length === 1 && A >= 14 && !O.plain) O.visitors(d);
  if (!O.items.some(stored) && A >= 8) O.storage({ near: by, gap: 0.2, front: 0.6 });
  const open = rArea(r.inner) > A * 0.6;
  if (A >= 28 && desks.length <= 2 && O.share < 0.13 && open) O.table();
  if (A >= 16 && O.share < 0.17) O.tool({ near: by, gap: 0.25, front: 0.6 });
  for (let n = 0; n < 3 && O.share < least(r) + 0.01; n++) if (!O.storage({ gap: 0.3, front: 0.6, far: n ? by : undefined, near: n ? undefined : by })) break;
  if (desks.length === 1 && A >= 14) O.rug(d);
  O.walls();
  if (wantsOf(f, r, O.items, T).length) return undefined;
  if (O.moved && doomed(f, r, O.items) && !doomed(f, r, laid.items)) return undefined;
  for (const i of O.items) if (i.model && i.src?.startsWith('furn_') && !laid.items.includes(i)) hold(f.plan, r.i, i.model);
  trades(f.plan).set(r.i, T);
  return { items: O.items, npcs: laid.npcs };
}

const known = new WeakMap<Plan, Map<number, Trade>>();
export function trades(plan: Plan) { let m = known.get(plan); if (!m) known.set(plan, (m = new Map())); return m; }
