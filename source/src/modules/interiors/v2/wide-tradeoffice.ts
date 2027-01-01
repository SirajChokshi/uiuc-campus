
import type { XZ } from '../../../core/data.ts';
import { yawForward, yawFromDir } from '../../../core/geo.ts';
import { makeRng } from '../../../core/load.ts';
import type { Item, Npc } from '../furnish.ts';
import { partOf } from '../gen/apartments.ts';
import { branded } from '../gen/brands.ts';
import { curated } from '../gen/dining.ts';
import { approach, clearApproaches } from '../gen/ease-clear.ts';
import { zoneOf } from '../gen/spacing.ts';
import { leavesOf } from '../gen/wayfinding.ts';
import { inPoly, inRect, inset, overlaps, rArea, rd, rectOf, rw, type Rect } from '../geom.ts';
import { clearAt, sideOf, wayIn, type Side } from '../looks/site.ts';
import type { PRoom } from '../plan.ts';
import { claimedBy } from './claimed.ts';
import { B, Ground, PI, Q, Stock, dist, doomed, foot, group, stands, type Group, type Put, type Where } from './fill-floor.ts';
import { hold } from './kits-held.ts';
import type { Floor, Laid, Pass } from './pass.ts';
import { behind, beside, clash, gapTo, within } from './props-fit.ts';
import { kept } from './stock-fill.ts';
import type { Lane } from './wide.ts';
import { MODELS, TAG, drawPieces, fitting, kitOf, longPiece, mainPiece, reach, wallPiece } from './wide-tradeoffice-draw.ts';
import { OUTFITS, whoIn, type Outfit, type Trade, type Who } from './wide-tradeoffice-kit.ts';

const OTHER = /copy room|mail room|print room|storage|closet|vacant|for lease|leasable|unoccupied|unfurnished|empty|sacristy|vestry|control room|recording|broadcast|booth|phone room|interrogat|holding|\bcell\b|drive.?thr|teller|walk.?up|lobby|waiting|corridor|hallway|vestibule|break room|lactation|server room|equipment|undocumented|unknown use|exhibit|gallery|exam room|treatment|prayer/;
const HUNG = /^(art|whiteboard|chalkboard|board|poster|wall_tv|screen|mirror)$/;
const PLAIN = new Set<Trade>(['home']);
const NAMED = new Set<Trade>(['sacristy', 'control']);
const LEAD = new Set<Trade>(['church', 'sacristy', 'bikes', 'herd', 'electric', 'wash', 'control']);
const SHARED = 100;
const MANY = /^(rack|goods|archive|pigeon|lockers|medcab|hymnal|brochurerack|towels|donations|pantry|reels|lumber)/;
const MOST = 32, LIGHTEST = 90;

const idOf = (i: Item) => i.model?.split('|')[0] ?? '';
const ruled = (i: Item) => i.kind === 'custom' && !!i.src?.startsWith('ruleoffice:');
const ours = (i: Item) => i.kind === 'custom' && !i.model && !!i.src?.startsWith(TAG);
const hung = (i: Item) => HUNG.test(i.kind) || (i.kind === 'custom' && i.y > 0.8 && i.d < 0.15 && i.w > 0.4);
const cue = (i: Item) => ours(i) || (!!i.src?.startsWith('furn_') && Object.values(MODELS).some(([, m]) => i.src === `furn_${m}`));
const on = (host: Item, i: Item) => i !== host && i.y > 0.3 && i.y < host.h + 0.2 && !i.solid && !hung(i) && inRect(foot(host), i.x, i.z);
const gapOf = (a: Rect, b: Rect) => Math.hypot(Math.max(a.x0 - b.x1, b.x0 - a.x1, 0), Math.max(a.z0 - b.z1, b.z0 - a.z1, 0));
const seatless = (d: Item, items: Item[]) => { const q = foot(d); return !items.some((c) => c.seat && c.y < 0.5 && gapOf(q, foot(c)) < 0.6); };
const share = (items: Item[], r: PRoom) => items.reduce((s, i) => s + (stands(i) && i.kind !== 'plant' ? i.w * i.d : 0), 0) / r.area;
const desksOf = (items: Item[]) => items.filter((i) => i.kind === 'desk' && stands(i));
const counters = (items: Item[]) => items.some((i) => i.kind === 'reception' && stands(i));

function eligible(f: Floor, r: PRoom, items: Item[]) {
  const s = r.src;
  if (r.kind !== 'office' || r.area < 6 || r.area > 260 || kept(f) || f.L.provenance?.status === 'verified') return false;
  if (s.furnishingSet || s.home || s.unit || s.space || Array.isArray(s.furniture) || r.look || r.faces) return false;
  const by = claimedBy(f.plan, r.i);
  if (by && by !== 'civic') return false;
  if (Math.min(rw(r.inner), rd(r.inner)) < 1.9 || r.h < 2.3) return false;
  if (branded(r) || zoneOf(r) || partOf(r) || curated(f.plan, r) || f.opts.local?.(r).length) return false;
  return !items.some((i) => (i as { fix?: unknown }).fix || i.parts || i.kind === 'cubicle' || (i.kind === 'custom' && !i.model && !ruled(i)));
}

interface Shared { S: Stock; memo: Map<string, Item | null>; n: number; light: number; seed: number }
const floors = new WeakMap<object, Shared>();
function sharedOf(f: Floor): Shared {
  let s = floors.get(f.plan);
  if (!s) floors.set(f.plan, (s = { S: new Stock(f, [], 1e9), memo: new Map(), n: 0, light: 0, seed: Math.floor(makeRng(31, `tradeoffice:${f.b.id}`)() * 997) }));
  return s;
}

class Room {
  f: Floor; r: PRoom; who: Who; O: Outfit; items: Item[]; npcs: Npc[]; K: Shared; v: number;
  entry: XZ; sides: Side[]; leaves: Rect[]; G?: Ground;
  cues: Item[] = [];
  used = new Set<string>();
  light = false;
  private near?: { o: Item; top: number; rad: number }[];
  constructor(f: Floor, r: PRoom, who: Who, laid: Laid) {
    this.f = f; this.r = r; this.who = who; this.O = OUTFITS[who.trade]; this.items = laid.items.slice(); this.npcs = laid.npcs; this.K = sharedOf(f);
    this.v = (this.K.seed + r.i * 5) % 12;
    this.entry = wayIn(f.plan, r)?.at ?? r.spot;
    this.sides = r.walls.filter((w) => w.len > 1.0).map((w) => sideOf(r, w));
    this.leaves = r.doors.filter((d) => d.kind !== 'window').flatMap((d) => leavesOf(f.plan, d).map((l) => inset(rectOf([l.a, l.b]), -0.25)));
    this.cues = this.items.filter(cue);
  }
  model(kind: string, name: string): Item | null {
    const id = name.startsWith('furn_') ? name : `furn_${name}`, key = `${kind}|${id}`;
    let it = this.K.memo.get(key);
    if (it !== undefined) return it;
    const m = this.f.exact(id, kind);
    it = null;
    if (m && !m.def.parts && !m.def.hang) {
      const [w, h, d] = m.def.size, y = m.def.y ?? 0;
      it = { kind, src: id, x: 0, z: 0, y, yaw: 0, w, h, d, solid: !m.def.ghost && h > 0.3 && y < 1, tint: 0, room: 0, seat: m.def.seat, model: m.key };
    }
    this.K.memo.set(key, it);
    return it;
  }
  piece(name: string, width?: number): Item | null {
    if (name.startsWith('m:')) { const [k, id] = MODELS[name.slice(2)]; return this.items.some((i) => idOf(i) === `furn_${id}`) ? null : this.model(k, id); }
    return fitting(name, this.who.trade, this.who.line, this.v, width);
  }
  add(it: Item, mark = true) {
    const one = { ...it, room: this.r.i };
    if (one.model) hold(this.f.plan, this.r.i, one.model);
    this.items.push(one); this.near = undefined;
    if (mark) this.cues.push(one);
    return one;
  }
  drop(gone: Item[]) { this.items = this.items.filter((i) => !gone.includes(i)); this.G = undefined; this.near = undefined; }
  inside(it: { x: number; z: number; yaw: number; w: number; d: number }, e = 0.04) {
    return [-1, 1].every((a) => [-1, 1].every((b) => inPoly(this.r.poly, ...beside(it, a * (it.w / 2 - e), b * (it.d / 2 - e)))));
  }
  ground() {
    if (this.G) return this.G;
    const G = (this.G = new Ground(this.f, this.r, this.K.S, this.items, this.npcs, this.r.area < 16 ? 1 : 0));
    this.K.n++;
    for (const n of this.npcs) if (n.role !== 'sit') G.hold({ x0: n.x - 0.45, x1: n.x + 0.45, z0: n.z - 0.45, z1: n.z + 0.45 });
    for (const d of this.r.doors) if (d.kind !== 'window') G.hold(approach(d, this.r.i, d.gap + 1.2, -0.2, 3));
    for (const q of this.leaves) G.hold(q);
    return G;
  }
  take(p: Put | null, mark = true) { if (p) for (const [k, i] of p.items.entries()) this.add(i, mark && k === 0); return p; }
  apart(p: XZ) { return this.cues.reduce((s, c) => s + Math.max(0, 3 - Math.hypot(c.x - p[0], c.z - p[1])), 0); }

  chair() {
    const c = this.items.find((i) => i.kind === 'office_chair' && i.model);
    return (c && this.model('office_chair', idOf(c))) || this.model('office_chair', 'hd_var_acad_chair_task_a');
  }
  newDesk() {
    const c = this.chair(), pc = this.model('computer', 'hd_var_acad_monitor_keyboard_a'), d = this.model('desk', 'acad_desk_office');
    if (!c || !d) return false;
    const g = group(this.K.S, [B(d), B(c, 0, d.d / 2 + c.d / 2 - 0.05, PI), pc && B(pc, 0, -0.05, 0, { y: d.h })]);
    return !!this.take(this.ground().wall(g, { far: this.entry, front: 0.4, gap: 0.2 }), false);
  }
  seat(d: Item) {
    const c = this.chair(), pc = this.items.find((i) => i.kind === 'computer' && on(d, i));
    if (!c) return false;
    const first = pc && Math.cos(pc.yaw - d.yaw) < 0 ? -1 : 1;
    for (const s of pc ? [first] : [first, -first]) for (const u of [0, 0.25, -0.25]) {
      const [x, z] = beside(d, u, s * (d.d / 2 + c.d / 2 - 0.12)), it: Item = { ...c, x, z, y: 0, yaw: d.yaw + (s > 0 ? PI : 0), room: this.r.i, solid: false };
      if (!this.inside(it, 0.1) || this.items.some((o) => o !== d && o.y < 0.5 && o.h > 0.2 && clash(o, it, 0.08)) || !clearApproaches(this.f.plan, [it]).length) continue;
      this.add(it, false); this.G = undefined;
      return true;
    }
    return false;
  }

   
  wallOf(i: Item): { s: Side; t: number } | undefined {
    const [fx, fz] = yawForward(i.yaw), [x, z] = beside(i, 0, -i.d / 2);
    for (const s of this.sides) {
      if (s.n[0] * fx + s.n[1] * fz < 0.95) continue;
      const w = s.w, t = (x - w.a[0]) * w.dx + (z - w.a[1]) * w.dz, o = (x - w.a[0]) * s.n[0] + (z - w.a[1]) * s.n[1] - s.off;
      if (t > 0 && t < w.len && Math.abs(o) < 0.35) return { s, t };
    }
  }
  fits(now: Item, old: Item[], at: { s: Side; t: number }) {
    const top = reach(now), was = Math.max(...old.map((o) => o.h));
    if (top > this.r.h - 0.1 || !this.inside(now, 0.08)) return false;
    const [u] = within(now, ...at.s.at(at.t)), t = at.t + u * (Math.cos(now.yaw) * at.s.w.dx - Math.sin(now.yaw) * at.s.w.dz);
    if (!clearAt(at.s.w, t, now.w / 2, 0, top > 1.25 ? 2.2 : Math.min(top, 0.6))) return false;
    const q = foot(now), grew = old.length === 1 && (now.w > old[0].w + 0.08 || now.d > old[0].d + 0.12);
    if (grew && (this.leaves.some((l) => overlaps(l, q)) || !clearApproaches(this.f.plan, [{ ...now, room: this.r.i }]).length)) return false;
    if (grew && this.r.doors.some((d) => d.kind !== 'window' && gapTo(now, ...d.at) < d.w / 2 + 0.8 && gapTo(now, ...d.at) < gapTo(old[0], ...d.at) - 0.05)) return false;
    if (this.npcs.some((n) => gapTo(now, n.x, n.z) < 0.3 && old.every((o) => gapTo(o, n.x, n.z) > gapTo(now, n.x, n.z)))) return false;
    return !this.items.some((o) => {
      if (old.includes(o) || o.kind === 'rug' || o.kind === 'mat') return false;
      if (hung(o)) return o.y < top + 0.05 && clash({ ...now, w: now.w + 0.1, d: now.d + 0.5 }, o, 0) && (top > was || grew);
      return o.y < 0.6 && o.h > 0.15 && clash(now, o, 0.03) && !old.some((p) => clash(p, o, 0.1));
    });
  }
  replace(names: string[], onlyShelves = false) {
    const generic = this.items.filter((i) => stands(i) && (/acad_bookshelf_office|acad_filing_cabinet_lateral|acad_storage_cabinet|util_storage_shelf/.test(idOf(i)) || (this.who.trade === 'parking' && /util_tool_cabinet/.test(idOf(i)))) && behind(this.r, i) < 0.4);
    const shelves = generic.filter((i) => i.kind === 'bookshelf'), cabs = generic.filter((i) => i.kind !== 'bookshelf');
    const order = this.O.books ? [...shelves.slice(1), ...(cabs.length > 1 || !shelves.length ? cabs.slice(0, 1) : [])] : onlyShelves ? shelves : [...shelves, ...cabs];
    for (const old of order) {
      const at = this.wallOf(old);
      if (!at) continue;
      const twin = generic.find((o) => o !== old && o.kind === old.kind && Math.cos(o.yaw - old.yaw) > 0.99 && Math.abs(within(old, o.x, o.z)[1]) < 0.1 && Math.abs(Math.abs(within(old, o.x, o.z)[0]) - old.w) < 0.15);
      for (const set of twin && !this.O.books ? [[old, twin], [old]] : [[old]]) for (const name of names) {
        if (this.used.has(name)) continue;
        const width = set.reduce((s, o) => s + o.w, 0), p = this.piece(name, width);
        if (!p || p.w > width + 0.35 || (set.length > 1 && p.w < width * 0.75)) continue;
        const side = set.length > 1 ? within(old, set[1].x, set[1].z)[0] / 2 : 0, [x, z] = beside(old, side, (p.d - old.d) / 2);
        const now: Item = { ...p, x, z, y: 0, yaw: old.yaw };
        if (!this.fits(now, set, at)) continue;
        this.drop([...set, ...this.items.filter((o) => set.some((s) => on(s, o)))]);
        this.add(now); this.used.add(name);
        return true;
      }
    }
    return false;
  }
  lean(g: Group, w: Where) {
    const G = this.ground(), n = G.added.length, p = G.wall(g, w);
    if (!p) return null;
    const i = p.items[0], at = this.wallOf(i), top = reach(i);
    const bad = !at || !clearAt(at.s.w, at.t, i.w / 2 - 0.1, 0, top > 1.25 ? 2.2 : 0.5) || this.items.some((o) => hung(o) && o.y < top + 0.05 && clash({ ...i, w: i.w + 0.1, d: i.d + 0.5 }, o, 0));
    if (!bad) return this.take(p);
    G.added.length = n; G.puts.pop(); this.G = undefined;
    return null;
  }
  stand(names: string[]) {
    if (this.light) return false;
    const score = (p: XZ) => this.apart(p) * 0.6;
    for (const name of names) {
      if (this.used.has(name)) continue;
      for (const width of [undefined, 0.5]) {
        const p = this.piece(name, width);
        if (!p || reach(p) > this.r.h - 0.1) continue;
        if (this.lean(group(this.K.S, [B(p)]), { gap: 0.25, front: 0.7, score })) { this.used.add(name); return true; }
        if (p.model) break;
      }
    }
    return false;
  }
  more(names: string[], most: number) {
    const score = (p: XZ) => this.cues.reduce((s, c) => s + Math.max(0, 6 - Math.hypot(c.x - p[0], c.z - p[1])), 0);
    const again = names.filter((n) => MANY.test(n));
    if (again.length < 2) again.push('archive');
    for (let k = 0; k < most && share(this.items, this.r) < 0.3; k++) {
      const p = fitting(again[k % again.length], this.who.trade, this.who.line, (this.v + k + 1) % 12);
      if (p && reach(p) < this.r.h - 0.1) this.lean(group(this.K.S, [B(p)]), { gap: 0.3, front: 0.8, score });
    }
  }
  meeting() {
    const d = desksOf(this.items)[0], warm = !!this.O.books || !!this.O.rug;
    if (this.who.trade === 'control' || this.items.some((i) => /table/.test(i.kind))) return;
    const t = warm ? this.model('cafe_table', 'home_dining_table_round') : this.model('table', 'hd_var_acad_table_group_study_b'), c = this.model('chair', warm ? 'home_dining_chair' : 'hd_var_acad_chair_student_a');
    if (!t || !c) return;
    const k = t.w / 2 + c.d / 2 - 0.06, kz = t.d / 2 + c.d / 2 - 0.06, papers = this.model('custom', 'hd_clutter_office_meeting');
    const seats = warm ? [B(c, k, 0, -Q), B(c, -k, 0, Q), B(c, 0, k, PI), B(c, 0, -k, 0)] : [-0.45, 0.45].flatMap((x) => [B(c, x, kz, PI), B(c, x, -kz, 0)]);
    const g = group(this.K.S, [B(t), ...seats, papers && B(papers, 0, 0, 0, { y: t.h })]);
    const from: XZ = d ? [d.x, d.z] : this.entry;
    this.take(this.ground().floor(g, { gap: 0.8, wall: 0.7, score: (p) => Math.abs(dist(p, from) - 3.5) + Math.max(0, 3 - dist(p, this.entry)) * 2 }), false);
  }
  fill() {
    const r = this.r, d = desksOf(this.items)[0];
    if (!d || r.area < 26 || share(this.items, r) > 0.16 || Math.min(rw(r.inner), rd(r.inner)) < 3.6 || rArea(r.inner) < r.area * 0.7) return;
    if (this.items.some((i) => /table/.test(i.kind))) return;
    const score = (p: XZ) => Math.abs(dist(p, [d.x, d.z]) - 3.2) + Math.max(0, 2.6 - dist(p, this.entry)) * 2;
    const bare = r.area >= 30 && share(this.items, r) < 0.08, name = this.O.open ?? (bare || r.area > SHARED ? this.O.spare : undefined);
    const p = name && this.piece(name);
    if (name && p) {
      if (!this.lean(group(this.K.S, [B(p)]), { gap: 0.4, front: 0.9, score }) && bare) {
        const q = this.piece(name, 0.5);
        if (q) this.lean(group(this.K.S, [B(q)]), { gap: 0.25, front: 0.8, score });
      }
    }
  }
  rug() {
    if (!this.O.rug || this.r.area < 12 || this.items.some((i) => i.kind === 'rug')) return;
    const rug = this.model('rug', this.K.seed % 2 ? 'home_rug' : 'hd_var_home_rug_a');
    if (!rug) return;
    const host = this.items.find((i) => /table/.test(i.kind) && stands(i)) ?? desksOf(this.items)[0];
    if (!host) return;
    const table = host.kind !== 'desk', solid = this.items.filter((i) => i !== host && i.solid && !i.seat && i.y < 0.3);
    for (const k of table ? [0] : [1.3, -1.3, 1.6, -1.6, 0.9, -0.9]) {
      const [x, z] = beside(host, 0, k), it = { ...rug, x, z, y: 0, yaw: host.yaw, solid: false };
      if (!this.inside({ ...it, w: it.w + 0.5, d: it.d + 0.5 }) || solid.some((o) => clash(o, it, 0.15))) continue;
      if (this.r.doors.some((d) => d.kind !== 'window' && gapTo(it, ...d.at) < 0.8) || this.f.plan.links.some((l) => gapTo(it, ...l.at) < 1.5)) continue;
      this.add(it, false);
      return;
    }
  }
  top() {
    const t = this.O.top && this.model('custom', `hd_clutter_${this.O.top}`);
    if (!t || this.items.some((i) => i.model === t.model)) return;
    for (const host of this.items) {
      if (!/lateral|flat_file|home_dining_table/.test(idOf(host)) || host.w < t.w + 0.1 || host.d < t.d) continue;
      if (this.items.some((o) => on(host, o) || (hung(o) && o.y < host.h + t.h + 0.05 && clash({ ...host, d: host.d + 0.5 }, o, 0)))) continue;
      this.add({ ...t, x: host.x, z: host.z, y: host.h, yaw: host.yaw, solid: false }, false);
      return;
    }
  }

   
  crowded(it: Item, pad: number, skip?: Item) {
    const [x, z] = beside(it, 0, 0.3), q = { x, z, yaw: it.yaw, w: it.w + pad, d: 0.7 };
    this.near ??= this.items.filter((o) => !o.seat && o.kind !== 'rug').map((o) => ({ o, top: o.y + reach(o), rad: Math.hypot(o.w, o.d) / 2 }));
    const rad = Math.hypot(q.w, q.d) / 2;
    return this.near.some(({ o, top, rad: r2 }) => o !== skip && top > it.y - 0.06 && o.y < it.y + it.h + 0.05 && Math.abs(o.x - x) < rad + r2 && Math.abs(o.z - z) < rad + r2 && clash(q, o, 0)
      && !(skip && !hung(o) && o.y + o.h < it.y + it.h * 0.4 && clash({ ...skip, d: 1.2 }, o, 0)));
  }
  hang(it: Item, snug = false): Item | null {
    if (it.y + it.h > this.r.h - 0.1) return null;
    const half = it.w / 2, edge = snug ? 0.15 : 0.3, leaf = snug ? 0.3 : 0.5;
    let best: { it: Item; cost: number } | undefined;
    for (const s of this.sides) {
      const yaw = yawFromDir(s.n[0], s.n[1]);
      for (let t = half + edge; t <= s.len - half - edge; t += this.r.area > SHARED ? 0.5 : this.light ? 0.4 : 0.2) {
        if (!clearAt(s.w, t, half + edge - 0.05) || s.w.cuts.some((c) => c.kind !== 'window' && c.t0 < t + half + leaf && c.t1 > t - half - leaf)) continue;
        const p = s.at(t, it.d / 2 + 0.012);
        const facing = ((this.entry[0] - p[0]) * s.n[0] + (this.entry[1] - p[1]) * s.n[1]) / (dist(p, this.entry) || 1);
        const cost = (this.r.area > SHARED ? this.cues.reduce((s, c) => s + Math.max(0, 7 - Math.hypot(c.x - p[0], c.z - p[1])), 0) : this.apart(p) * 1.5) - facing + Math.max(0, 2 - dist(p, this.entry)) + Math.abs(t - s.len / 2) * 0.15;
        if (best && cost >= best.cost) continue;
        if (!inPoly(this.r.poly, p[0] + s.n[0] * 0.3, p[1] + s.n[1] * 0.3) || !inPoly(this.r.poly, p[0] + s.n[0] * 1.5, p[1] + s.n[1] * 1.5)) continue;
        if (this.f.plan.links.some((l) => dist(l.at, p) < 2.2)) continue;
        const now = { ...it, x: p[0], z: p[1], yaw, room: this.r.i, solid: false };
        if (this.leaves.some((l) => overlaps(l, foot(now))) || this.crowded(now, snug ? 0.1 : 0.4)) continue;
        best = { it: now, cost };
      }
    }
    return best ? this.add(best.it) : null;
  }
  swapArt(old: Item, it: Item): Item | null {
    const at = this.wallOf(old);
    if (!at) return null;
    const y = Math.max(1.05, Math.min(this.r.h - 0.15 - it.h, old.y + old.h / 2 - it.h / 2));
    if (!clearAt(at.s.w, at.t, it.w / 2 + 0.1)) return null;
    const [x, z] = at.s.at(at.t, it.d / 2 + 0.012), now = { ...it, x, z, y, yaw: old.yaw };
    if (this.items.some((o) => stands(o) && o.h > y - 0.06 && clash({ ...old, d: 1.2 }, o, 0)) && y + it.h + 0.15 < this.r.h - 0.15) now.y = Math.max(y, Math.min(y + 0.15, old.y + old.h - it.h + 0.1));
    if (this.crowded(now, 0.1, old)) return null;
    this.drop([old]);
    return this.add(now);
  }
  walls() {
    const { trade, work } = this.who, A = this.r.area, K = kitOf(trade, work);
    const old = this.items.find((i) => ruled(i) && /main/.test(i.src!));
    this.drop(this.items.filter(ruled));
    let main: Item | undefined;
    if (old) {
      const under = old.src!.includes('over-') ? this.items.find((o) => HUNG.test(o.kind) && Math.hypot(o.x - old.x, o.z - old.z) < 0.15) : undefined;
      const base = under ?? old;
      if (under) this.drop([under]);
      const w = Math.min(1.5, Math.max(1.05, base.w)), p = base.w / base.h > 2 && K.face === 'board' ? longPiece(trade, work, base) : mainPiece(trade, work, w);
      const [x, z] = beside(base, 0, (p.d - base.d) / 2);
      main = this.add({ ...p, x, z, yaw: base.yaw, y: p.src!.includes('|long|') ? p.y : Math.max(1.05, base.y + base.h / 2 - p.h / 2) });
    }
    const art = () => this.items.filter((o) => o.kind === 'art' && /^furn_hd_/.test(idOf(o)));
    if (!main) {
      const wb = this.items.find((o) => o.kind === 'whiteboard' && /acad_whiteboard/.test(idOf(o)));
      if (wb) {
        const p = K.face === 'board' ? longPiece(trade, work, wb) : mainPiece(trade, work, 1.7), [x, z] = beside(wb, 0, (p.d - wb.d) / 2);
        this.drop([wb]);
        main = this.add({ ...p, x, z, yaw: wb.yaw });
      }
      const w = A >= 24 ? 1.4 : 1.2;
      for (const o of art()) if (!main) main = this.swapArt(o, mainPiece(trade, work, Math.min(w, Math.max(1.05, o.w)))) ?? undefined;
      main ??= this.hang(mainPiece(trade, work, w)) ?? this.hang(mainPiece(trade, work, 1.05), true) ?? this.hang(mainPiece(trade, work, 0.9), true) ?? undefined;
    }
    const want = A < 12 ? 1 : A < 28 ? 2 : A > SHARED ? 6 : 3, list = this.O.walls.slice();
    if (list.length > 2 && this.v % 2 && !LEAD.has(trade)) [list[0], list[1]] = [list[1], list[0]];
    let n = 0;
    for (const name of list) {
      if (n >= want) break;
      const it = wallPiece(name, trade, A >= 36 ? 1.1 : 1, this.v);
      let got: Item | null = null;
      for (const o of art()) if ((got = this.swapArt(o, it))) break;
      got ??= this.hang(it) ?? this.hang(wallPiece(name, trade, 0.8, this.v), true);
      if (got) n++;
    }
    if (A > SHARED) {
      if (this.hang(mainPiece(trade, work, 1.5))) n++;
      for (const name of [...list, 'c:calendar']) if (n < want && /^(c:|r:|s:|keys|brochures|diplomas)/.test(name) && this.hang(wallPiece(name, trade, 1.15, this.v + 1))) n++;
    }
  }
}

export function sensible(r: PRoom, items: Item[]) {
  const desks = desksOf(items), s = share(items, r), big = r.area > SHARED;
  if (big ? desks.length < 3 : !desks.length && !counters(items)) return false;
  return !desks.some((d) => seatless(d, items)) && items.filter(cue).length >= (big ? 5 : 2) && s <= 0.5 && (r.area < 30 || s >= 0.08);
}

function mend(f: Floor, r: PRoom, laid: Laid): Laid | undefined {
  if (!eligible(f, r, laid.items)) return;
  const K = sharedOf(f), big = r.area > SHARED;
  const light = K.n >= MOST;
  if (light ? big || K.light >= LIGHTEST : big && desksOf(laid.items).length < 3) return;
  const other = OTHER.exec(`${r.src.name ?? ''} ${r.src.use ?? ''}`.toLowerCase())?.[0];
  if (other && !/^(sacristy|vestry|control room)$/.test(other)) return;
  const who = whoIn(f, r);
  if (PLAIN.has(who.trade) || (other && !NAMED.has(who.trade))) return;
  const R = new Room(f, r, who, laid);
  R.light = light;
  if (!desksOf(R.items).length && !counters(R.items) && (light || R.items.some((i) => /table|reception/.test(i.kind)) || !R.newDesk())) return;
  for (const d of desksOf(R.items)) if (seatless(d, R.items)) R.seat(d);
  const names = R.O.floor, A = r.area;
  let n = R.replace(names) ? 1 : 0;
  if (!n && A >= 9 && share(R.items, r) < 0.3 && R.stand(names)) n++;
  if (n && A >= 22 && share(R.items, r) < 0.25) R.replace(names) || R.stand(names);
  else if (n && !R.O.books && A >= 12) R.replace(names, true);
  if (!light) R.fill();
  if (big) { R.replace(names); R.more(names, A > 180 ? 4 : 3); }
  else if (!light && A >= 30 && share(R.items, r) < 0.08) {
    R.meeting();
    if (share(R.items, r) < 0.08) R.stand(names) || R.stand(['archive']);
  }
  R.walls();
  R.top();
  R.rug();
  if (!sensible(r, R.items)) return;
  const before = new Set(laid.items);
  if (R.items.some((i) => i.solid && !before.has(i)) && doomed(f, r, R.items) && !doomed(f, r, laid.items)) return;
  if (light) K.light++;
  else K.n += big ? 6 : 1;
  return { items: R.items, npcs: laid.npcs };
}

const after: Pick<Pass, 'everywhere' | 'draw'> = { everywhere: true, draw: (f, st) => drawPieces(st, f.plan.items) };
export const lane: Lane = { mend, after };
