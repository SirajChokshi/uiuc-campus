import type { XZ } from '../../../core/data.ts';
import { CATALOG } from '../catalog.ts';
import type { Item } from '../furnish.ts';
import { clamp, inPoly, rd, rw, type Rect } from '../geom.ts';
import type { Wall } from '../plan.ts';
import type { Floor } from './pass.ts';
import { SIZE, type Bay, type Beam, type Fitting, type Runner } from './tpl-shared-fittings.ts';
import { dist, into, type Piece, type Run, type Space, type Spot } from './tpl-shared-space.ts';
import { CUES, HALLS, LETTERED, MORE_ART, type Cue, type Kit, type Style, type Theme } from './tpl-shared-styles.ts';

export class Models {
  private f: Floor;
  private memo = new Map<string, Piece | null>();
  constructor(f: Floor) { this.f = f; }
  get(id: string, kind: string): Piece | null {
    const key = `${id}|${kind}`;
    let p = this.memo.get(key);
    if (p !== undefined) return p;
    const m = this.f.exact(`furn_${id}`, kind) ?? (/^hd_var_/.test(id) ? this.f.exact(`furn_${id.slice(7, -2)}`, kind) : null);
    p = null;
    if (m && !m.def.parts) {
      const base = CATALOG[kind], [w, h, d] = m.def.size;
      p = { kind: base ? kind : 'custom', src: `furn_${id}`, def: { ...m.def, seat: base?.seat, ghost: base ? base.ghost : h < 0.6, y: base?.y, hang: false }, model: m.key, w, h, d };
    }
    this.memo.set(key, p);
    return p;
  }
}

export interface Host {   house: boolean;   school: boolean; sport: boolean;   entry: boolean;   mailroom: boolean; church: boolean }

export const seatsIn = (i: Item) => (!i.seat ? 0 : i.kind === 'sofa' || i.kind === 'bench' ? Math.max(1, Math.round(i.w / 0.72)) : 1);

const sized = (p: Piece, k: number, deep = false): Piece => ({ ...p, w: p.w * k, h: deep ? p.h : p.h * k, d: deep ? p.d * k : p.d });
const long = (p: Piece, w: number): Piece => ({ ...p, w });

interface Axis { s: Spot; W: number; D: number }

export class Room {
  readonly S: Space;
  private M: Models;
  private K: Kit;
  private style: Style;
  private R: () => number;
  private low: boolean;
  private asked: Set<string>;
  private raw: string;
  private text: string;
  private arts: number;
  private tries = 70;
  head?: Wall;
  readonly runners: Runner[] = [];
  readonly bays: Bay[] = [];
  readonly beams: Beam[] = [];
  readonly mats: Runner[] = [];
  private H: Host;
  private sparse: boolean;
  private layout: string;
  private theme?: Theme;
  private cue?: Cue;
  private used = 0;

  constructor(S: Space, M: Models, K: Kit, style: Style, R: () => number, low: boolean, H: Host, theme?: Theme) {
    this.theme = theme; this.cue = theme && CUES[theme];
    this.S = S; this.M = M; this.K = K; this.style = style; this.R = R; this.low = low; this.H = H;
    const src = S.r.src, sp = src.space && !src.space.derived ? src.space : undefined;
    this.asked = new Set((Array.isArray(src.furnishings) ? src.furnishings : []).map((q) => String(q?.item ?? '').toLowerCase()));
    for (const q of sp?.furniture ?? []) this.asked.add(/foosball|carrel|booth_bench/.exec(q.asset ?? '')?.[0] ?? q.kind);
    for (const q of sp?.features ?? []) this.asked.add(q.feature === 'screens' ? 'wall_tv' : q.feature === 'bar' ? 'bar_counter' : q.feature === 'counter' ? 'coffee_bar' : q.feature);
    this.sparse = sp?.density === 'sparse';
    this.layout = sp?.layout ?? '';
    this.raw = String(src.kind ?? '').toLowerCase();
    this.text = `${src.name ?? ''} ${src.use ?? ''} ${sp?.name ?? ''}`.toLowerCase();
    this.arts = Math.floor(R() * K.art.length);
  }
  private get old() { return this.style === 'classic' || this.style === 'greek'; }
  private m(id: string, kind: string) { return this.M.get(id, kind); }
  private wants(re: RegExp) { for (const a of this.asked) if (re.test(a)) return true; return false; }
  private art(k = 1) { const p = this.m(`hd_art_${this.K.art[this.arts++ % this.K.art.length]}`, 'art'); return p && k !== 1 ? sized(p, k) : p; }
  private seat(id: string) { return this.m(id, /conference|task/.test(id) ? 'office_chair' : 'chair') ?? this.m('acad_chair_library', 'chair'); }
  private top(what: string, on: Item, side = 0, out = 0) { if (!this.low) this.S.top(this.m(what.startsWith('home_') ? what : `hd_clutter_${what}`, 'custom'), on, side, out); }

  private prop(list: string[]) { return list[(this.used++ + this.S.r.i) % list.length]; }
  private cues(a: XZ, b: XZ) {
    if (this.cue) this.cue.pieces.forEach(([id, kind], i) => {
      const p = this.m(id, kind), to = i ? b : a;
      if (!p || (/trophy/.test(id) && this.S.added.some((q) => q.kind === 'display_case'))) return;
      if (kind === 'board' || /dartboard/.test(id)) { this.hang(kind === 'board' ? sized(p, 0.8) : p, to, kind === 'board' ? 1.15 : 1.5); return; }
      const got = this.one(p, to);
      if (got && /tv_stand/.test(id)) this.top('office_plant', got.g[0], 0.3);
    });
    if (this.theme === 'sport') for (const [i, to] of [b, a].entries()) {
      this.fit('jersey', to, { v: i + this.S.r.i, gap: 0.25 });
      this.fit('pennant', to, { y: 1.6 + i * 0.1, gap: 0.2 });
    }
    if (this.style === 'faith' && this.H.church) this.fit('cross', a, { y: Math.min(1.5, this.S.r.h - 1.1) });
  }


  private axes(b: Rect = this.S.r.inner): Axis[] {
    const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, w = rw(b), d = rd(b), S = this.S;
    return [
      { s: S.frame([cx, b.z0], [0, 1]), W: w, D: d }, { s: S.frame([cx, b.z1], [0, -1]), W: w, D: d },
      { s: S.frame([b.x0, cz], [1, 0]), W: d, D: w }, { s: S.frame([b.x1, cz], [-1, 0]), W: d, D: w },
    ];
  }
  private behind(a: Axis): Spot | null {
    let best: Spot | null = null, bd = 1.2;
    for (const run of this.S.runs) {
      if (run.n[0] * a.s.n[0] + run.n[1] * a.s.n[1] < 0.95) continue;
      const dx = a.s.at[0] - run.at[0], dz = a.s.at[1] - run.at[1], off = Math.abs(dx * run.n[0] + dz * run.n[1]), t = dx * run.dir[0] + dz * run.dir[1];
      const miss = off + Math.max(0, run.t0 - t, t - run.t1);
      if (miss < bd) { bd = miss; best = this.S.spot(run, clamp(t, run.t0, run.t1)); }
    }
    return best;
  }
  private clearWall(a: Axis, w: number) { const s = this.behind(a); return !!s && this.S.holds(s, w) && !this.S.glazed(s, w); }

  private put(items: (Item | null)[], pad = 0.1): Item[] | null {
    if (!items.length || items.some((i) => !i)) return null;
    const g = items as Item[], body = g.filter((i) => i.h > 0.15);
    if (this.tries <= 0 || !body.every((i) => this.S.fits(i, pad))) return null;
    this.tries--;
    return this.S.put(g, pad) ? g : null;
  }
  private at(p: Piece | null, s: Spot, u: number, v: number, turn = 0) { return p ? this.S.make(p, s, u, v, turn) : null; }

  private hang(p: Piece | null, near: XZ, y?: number, gap = 0.3): Spot | null {
    if (!p || p.h > this.S.r.h - 0.7) return null;
    const list = this.S.spots(p.w, 0.6).map((s) => ({ s, d: dist(s.at, near) })).sort((a, b) => a.d - b.d);
    const yy = clamp(y ?? 1.55 - p.h / 2, 0.3, this.S.r.h - p.h - 0.2);
    for (const { s } of list.slice(0, 60)) if (this.S.hang(p, s, gap, yy)) return s;
    return null;
  }
  private wall(w: number, d: number, near: XZ, make: (s: Spot) => (Item | null)[], o: { solid?: boolean; pass?: number; pad?: number; within?: number } = {}): { s: Spot; g: Item[] } | null {
    const list = this.S.spots(w, 0.5).filter((s) => (!o.solid || !this.S.glazed(s, w)) && dist(s.at, near) < (o.within ?? 1e9)).map((s) => ({ s, d: dist(s.at, near) })).sort((a, b) => a.d - b.d);
    for (const { s } of list.slice(0, 80)) {
      if (this.S.depth(s, d + (o.pass ?? 1.2) + 0.3) < d + (o.pass ?? 1.2)) continue;
      const g = this.put(make(s), o.pad ?? 0.15);
      if (g) return { s, g };
    }
    return null;
  }
  private one(p: Piece | null, near: XZ, o: { solid?: boolean; pass?: number; pad?: number; n?: number; within?: number } = {}) {
    if (!p || p.h > this.S.r.h - 0.1) return null;
    const n = o.n ?? 1, w = p.w * n + (n - 1) * 0.02;
    return this.wall(w, p.d, near, (s) => Array.from({ length: n }, (_, i) => this.S.back(p, s, -w / 2 + p.w / 2 + i * (p.w + 0.02))), { solid: p.h > 1.2, ...o });
  }
  private over(s: Spot, h: number, k = 1) {
    if (this.style === 'greek' && this.S.fitted.some((q) => q.what === 'crest') && this.S.fit('composite', s, { y: clamp(h + 0.25, 1.2, this.S.r.h - 1.3), w: 1.3, h: 0.91 })) return;
    const p = this.art(k); if (p) this.S.hang(p, s, 0.1, clamp(Math.max(1.25, h + 0.25), 0, this.S.r.h - p.h - 0.2)); }

  private pictures(n: number, k = 1) {
    const runs = this.S.runs.slice().sort((a, b) => b.t1 - b.t0 - (a.t1 - a.t0));
    const hung = this.S.added.filter((i) => i.y > 0.8 && i.d < 0.25);
    let got = 0;
    for (const run of runs) {
      const len = run.t1 - run.t0;
      if (got >= n || len < 1.6) continue;
      const c = Math.max(1, Math.round(len / 4));
      for (let i = 0; i < c && got < n; i++) {
        const t = run.t0 + ((i + 0.5) / c) * len, p = this.art(k);
        if (!p) return;
        for (const o of [0, 0.8, -0.8]) {
          const s = this.S.spot(run, t + o);
          if (hung.some((q) => Math.hypot(q.x - s.at[0], q.z - s.at[1]) < 2.2 + q.w / 2)) continue;
          if (this.S.hang(p, s, 0.4, clamp(1.6 - p.h / 2, 1.15, this.S.r.h - p.h - 0.2))) { got++; hung.push(this.S.added[this.S.added.length - 1]); break; }
        }
      }
    }
  }
  private fit(what: Fitting, near: XZ, o: { y?: number; w?: number; h?: number; gap?: number; v?: number } = {}, within = 1e9): Spot | null {
    const w = o.w ?? SIZE[what][0];
    const list = this.S.spots(w, 0.5).map((s) => ({ s, d: dist(s.at, near) })).filter((q) => q.d < within).sort((a, b) => a.d - b.d);
    for (const { s } of list.slice(0, 50)) if (this.S.fit(what, s, { gap: 0.35, ...o })) return s;
    return null;
  }
  private corners(n: number) {
    const p = this.m('home_plant', 'plant'), b = this.S.r.inner;
    if (!p) return;
    const pts: XZ[] = [[b.x0 + 0.45, b.z0 + 0.45], [b.x1 - 0.45, b.z1 - 0.45], [b.x1 - 0.45, b.z0 + 0.45], [b.x0 + 0.45, b.z1 - 0.45]];
    for (const q of pts) if (n > 0 && this.put([this.S.make(p, this.S.frame(q, [0, 1]), 0, 0)], 0.1)) n--;
  }


  private board(t: Piece, c: Piece) {
    const pitch = Math.max(0.72, c.w + 0.12), n = Math.max(1, Math.floor((t.w + 0.05) / pitch)), far = t.d / 2 + c.d / 2 - 0.1;
    const xs = Array.from({ length: n }, (_, i) => (i - (n - 1) / 2) * pitch);
    return { make: (s: Spot, u = 0, v = 0) => [this.at(t, s, u, v), ...xs.flatMap((x) => [this.at(c, s, u + x, v - far), this.at(c, s, u + x, v + far, 2)])] };
  }
  private round(t: Piece, c: Piece, four = true) {
    const far = t.d / 2 + c.d / 2 - 0.08, side = t.w / 2 + c.d / 2 - 0.08;
    return {
      L: 2 * side + c.d, B: four ? 2 * far + c.d : t.d,
      make: (s: Spot, u = 0, v = 0) => [this.at(t, s, u, v), this.at(c, s, u - side, v, 1), this.at(c, s, u + side, v, 3), ...(four ? [this.at(c, s, u, v - far), this.at(c, s, u, v + far, 2)] : [])],
    };
  }
  private rug(k = 1.2) { const p = this.m(this.K.rug, 'rug'); return p ? sized(p, k, true) : null; }

  private circle(kind: 'face' | 'twin' | 'side' | 'nook') {
    const sofa = this.m(this.K.sofa, 'sofa'), c = this.m(this.K.chair, 'armchair'), t = this.m(this.K.low, 'coffee_table');
    if (!sofa || !c || !t) return null;
    const far = t.d / 2 + 0.4, off = c.w / 2 + 0.1, rug = this.rug(1.25);
    const core = (s: Spot, u: number, v: number) => [this.at(t, s, u, v), ...(rug ? [this.at(rug, s, u, v)] : [])];
    const a = far + sofa.d / 2, b = far + c.d / 2, e = Math.max(t.w / 2 + 0.4, sofa.w / 2 - 0.15) + c.d / 2;
    switch (kind) {
      case 'face': return { L: Math.max(sofa.w, 2 * c.w + 0.2), back: far + sofa.d, front: far + c.d, make: (s: Spot, u = 0, v = 0) => [...core(s, u, v), this.at(sofa, s, u, v - a), this.at(c, s, u - off, v + b, 2), this.at(c, s, u + off, v + b, 2)] };
      case 'twin': return { L: sofa.w, back: far + sofa.d, front: far + sofa.d, make: (s: Spot, u = 0, v = 0) => [...core(s, u, v), this.at(sofa, s, u, v - a), this.at(sofa, s, u, v + a, 2)] };
      case 'side': return { L: 2 * (e + c.d / 2), back: far + sofa.d, front: Math.max(t.d / 2, c.w / 2 + 0.15), make: (s: Spot, u = 0, v = 0) => [...core(s, u, v), this.at(sofa, s, u, v - a), this.at(c, s, u - e, v + 0.15, 1), this.at(c, s, u + e, v + 0.15, 3)] };
      case 'nook': return { L: 2 * c.w + 0.2, back: far + c.d, front: far + c.d, make: (s: Spot, u = 0, v = 0) => [...core(s, u, v), ...[-off, off].flatMap((x) => [this.at(c, s, u + x, v - b), this.at(c, s, u + x, v + b, 2)])] };
      default: { const never: never = kind; return never; }
    }
  }
  private pair(near: XZ) {
    const c = this.m(this.K.chair, 'armchair'), t = this.m('home_end_table_glass', 'coffee_table');
    if (!c || !t) return false;
    const off = (c.w + t.w) / 2 + 0.1;
    const got = this.wall(2 * c.w + t.w + 0.2, c.d, near, (s) => [this.S.back(t, s), this.S.back(c, s, -off), this.S.back(c, s, off)]);
    if (!got) return false;
    this.top('home_table_lamp', got.g[0]);
    this.over(got.s, c.h + 0.1);
    return true;
  }
  private settee(near: XZ, table: boolean) {
    const sofa = this.m(this.K.sofa, 'sofa'), t = this.m(this.K.low, 'coffee_table'), rug = this.rug(1);
    if (!sofa || !t) return false;
    const mid = 0.08 + sofa.d + 0.38 + t.d / 2;
    const got = table ? this.wall(sofa.w, mid + t.d / 2, near, (s) => [this.S.back(sofa, s, 0, 0.08), this.at(t, s, 0, mid), ...(rug ? [this.at(rug, s, 0, mid - 0.3)] : [])], { pass: 0.9 })
      : this.wall(sofa.w, sofa.d, near, (s) => [this.S.back(sofa, s, 0, 0.08)], { pass: 1.0 });
    if (!got) return false;
    if (table) this.top('living_coffee_table', got.g[1]);
    this.over(got.s, sofa.h);
    return true;
  }
  private near(p: XZ, n: XZ, make: (s: Spot) => (Item | null)[], reach = 2.5, pad = 0.9) {
    const pts: [number, number, number][] = [];
    for (let x = -reach; x <= reach; x += 0.5) for (let z = -reach; z <= reach; z += 0.5) pts.push([p[0] + x, p[1] + z, Math.hypot(x, z)]);
    pts.sort((a, b) => a[2] - b[2]);
    for (const [x, z] of pts) {
      if (this.tries <= 0) break;
      const g = this.put(make(this.S.frame([x, z], n)), pad);
      if (g) return g;
    }
    return null;
  }


  private lowly(on: Item) {
    const st = this.style, list = this.theme === 'tavern' || this.theme === 'food' ? this.cue!.props : this.theme === 'sport' ? ['dorm_snacks', 'living_board_games', 'living_coffee_table', 'dorm_pizza'] : st === 'dorm' || st === 'greek' ? ['dorm_snacks', 'living_board_games', 'dorm_headphones', 'living_coffee_table', 'dorm_pizza', 'cafe_takeaway'] : ['living_coffee_table', 'cafe_latte', 'study_book_stack', 'office_plant'];
    const messy = st === 'dorm' || st === 'greek' || this.theme === 'sport';
    if (messy && on.w > 1) { this.top(this.prop(list), on, -0.25, 0.03); this.top(this.prop(list), on, 0.27, -0.04); }
    else this.top(this.prop(list), on, (this.R() - 0.5) * 0.2);
  }
  private left(list: string[], most: number) {
    if (this.low) return;
    let n = 0;
    for (const i of this.S.added.slice()) {
      if (n >= most) break;
      if (!i.seat || this.R() > (most > 2 ? 0.8 : 0.5)) continue;
      const what = list[n % list.length], p = this.m(what === 'home_backpack' ? what : `hd_clutter_${what}`, 'custom');
      if (!p) return;
      const it = this.S.make(p, this.S.frameOf(i), (i.w + p.w) / 2 + 0.08, 0.05, 0, 0);
      it.solid = false;
      if (this.S.fits(it, 0.02)) { this.S.drop(it); n++; }
    }
  }
  private seated() { let n = 0; for (const i of this.S.added) n += seatsIn(i); return n; }
  private ell() {
    const sofa = this.m(this.K.sofa, 'sofa'), c = this.m(this.K.chair, 'armchair'), t = this.m(this.K.low, 'coffee_table');
    if (!sofa || !c || !t) return null;
    const a = t.d / 2 + 0.38 + sofa.d / 2, e = sofa.w / 2 - 0.1 + c.d / 2, rug = this.rug(1.1);
    return { make: (s: Spot) => [this.at(t, s, 0, 0), ...(rug ? [this.at(rug, s, 0, -0.2)] : []), this.at(sofa, s, 0, -a), this.at(c, s, e, 0.1, 3)] };
  }
  private spread(step: number): XZ[] {
    const b = this.S.r.box, pts: XZ[] = [], k = Math.max(step, Math.sqrt((rw(b) * rd(b)) / 900));
    for (let x = b.x0 + 1; x < b.x1 - 0.8; x += k) for (let z = b.z0 + 1; z < b.z1 - 0.8; z += k) if (this.S.inside([x, z])) pts.push([x, z]);
    return pts;
  }

  lounge(): boolean {
    const S = this.S, r = S.r, st = this.style, greek = st === 'greek', sp = r.src.space && !r.src.space.derived ? r.src.space : undefined;
    const home = this.old || st === 'faith' || /living|parlo|great room/.test(this.text);
    const games = /game|billiard|rec(reation)? room|\brec\b/.test(this.text) || this.wants(/pool_table|billiard|ping_pong|foosball|arcade/);
    const study = /study/.test(this.raw + this.text) || this.layout === 'rows' || this.wants(/carrel|computer/);
    const cosy = this.theme === 'shop' || this.theme === 'food' || this.theme === 'tavern' || this.theme === 'music';
    const work = !cosy && !sp?.furniture?.some((q) => q.kind === 'sofa') && !home && (st === 'office' || st === 'care' || st === 'lab' || st === 'works' || /break|staff|employee/.test(this.text));
    const listed = sp?.furniture ?? [], tables = this.layout === 'rows' || (!listed.some((q) => /sofa|armchair/.test(q.kind)) && listed.some((q) => /^(table|cafe_table|desk)$/.test(q.kind)));
    S.guard(r.area > 60 && !greek ? 1.2 : 1.0);
    const door = r.doors[0]?.at;
    const axes = this.axes().map((a) => ({ a, c: (this.clearWall(a, 2.4) ? 4 : 0) + (a.W >= a.D ? 1 : 0) + (door ? dist(door, a.s.at) * 0.3 : 0) })).sort((p, q) => q.c - p.c).map((q) => q.a);
    const hearth = this.wants(/fireplace/) || (!this.cue && (this.old || st === 'hotel') && r.area > 30);
    const focus = tables ? null : hearth ? this.m('home_fireplace', 'fireplace') : (!work && !cosy && !(study && !games)) || this.wants(/tv|screen|display/) ? this.m('home_tv_on_stand', 'tv') : null;
    const sofa = this.m(this.K.sofa, 'sofa'), c = this.m(this.K.chair, 'armchair'), t = this.m(this.K.low, 'coffee_table');
    if (!sofa || !c || !t) return false;
    const asked = sp?.seats ?? (typeof r.src.capacity === 'number' ? r.src.capacity : 0);
    const want = Math.round(clamp(asked >= 4 ? clamp(asked, r.area / (this.sparse ? 9 : 6), r.area / 3.2) : r.area / (this.sparse ? 7 : 4.6), 2, Math.min(r.area / 3.2, this.low ? 24 : r.area > 250 ? 70 : 48)));

    let n = 0, main: Axis = axes[0];
    if (focus) search: for (const a of axes) {
      for (const u of [0, -a.W / 4, a.W / 4, -a.W / 8, a.W / 8]) {
        if (u && a.W < 6) break;
        const s = this.behind({ ...a, s: S.frame(S.pt(a.s, u, 0), a.s.n) });
        if (!s || !S.holds(s, focus.w + 0.2) || S.glazed(s, focus.w + 0.2) || dist(s.at, S.pt(a.s, u, 0)) > 0.6) continue;
        const v = focus.d + 1.2 + t.d / 2, far = v + t.d / 2 + 0.4 + sofa.d / 2, e = Math.max(t.w / 2 + 0.45, sofa.w / 2 - 0.1) + c.d / 2, rug = this.rug(1.3);
        const f = this.at(focus, s, 0, focus.d / 2 + 0.06), core = [f, this.at(t, s, 0, v), this.at(sofa, s, 0, far, 2), ...(rug ? [this.at(rug, s, 0, v)] : [])];
        const wing = sofa.w / 2 + 0.05 + sofa.d / 2, wv = far - sofa.d / 2 - sofa.w / 2 - 0.05;
        const got = ((greek || this.theme === 'sport') && r.area > 45 && wv - sofa.w / 2 > focus.d ? this.put([...core, this.at(sofa, s, -wing, wv, 1), this.at(sofa, s, wing, wv, 3)], 0.1) ?? this.put([...core, this.at(sofa, s, wing, wv, 3), this.at(c, s, -e, v + 0.1, 1)], 0.1) ?? this.put([...core, this.at(sofa, s, -wing, wv, 1), this.at(c, s, e, v + 0.1, 3)], 0.1) : null)
          ?? this.put([...core, this.at(c, s, -e, v + 0.1, 1), this.at(c, s, e, v + 0.1, 3)], 0.1) ?? this.put([...core, this.at(c, s, e, v + 0.1, 3)], 0.1) ?? this.put([...core, this.at(c, s, -e, v + 0.1, 1)], 0.1) ?? this.put(core, 0.1);
        if (got) {
          this.lowly(got[1]);
          this.head = s.run.wall;
          if (greek) S.fit('crest', s, { y: Math.min(Math.max(1.4, focus.h + 0.2), r.h - 1.1), w: r.h < 2.9 ? 0.7 : 0.8, h: r.h < 2.9 ? 0.83 : 0.95 });
          else if (hearth) this.over(s, focus.h);
          const lamp = this.m('home_floor_lamp', 'lamp');
          this.put([this.at(lamp, s, sofa.w / 2 + 0.35, far)], 0.02);
          main = a; n++; break search;
        }
      }
    }
    const ctr = S.pt(main.s, 0, main.D / 2), back = S.pt(main.s, 0, main.D), left = S.pt(main.s, -main.W / 2, main.D * 0.6), right = S.pt(main.s, main.W / 2, main.D * 0.6);

    this.tries = 40;
    const early = r.area > 60;
    if (early) this.cues(back, left);
    if (hearth && focus && !n) { const got = this.one(focus, main.s.at, { solid: true, pass: 1.4 }); if (got) { this.head = got.s.run.wall; if (greek) S.fit('crest', got.s, { y: 1.45 }); else this.over(got.s, focus.h); } }
    if (this.wants(/piano/) || (home && !greek && !this.cue && r.area > 45 && r.i % 2 === 0) || (greek && r.area > 70 && r.i % 3 === 0)) this.one(this.m('acad_piano_upright', 'piano'), back, { solid: true });
    if (this.wants(/trophy/) && this.theme !== 'sport') this.one(this.m('acad_trophy_case', 'display_case'), left);
    const game = (p: Piece | null, pad: number) => !!p && !!(this.near(S.pt(main.s, 0, main.D * 0.7), main.s.n, (s) => [this.at(p, s, 0, 0)], 3.5, pad) ?? this.near(S.pt(main.s, 0, main.D * 0.7), main.s.dir, (s) => [this.at(p, s, 0, 0)], 3, pad));
    const kind = r.kind === 'lounge' ? 'pool_table' : 'custom', pong = r.kind === 'lounge' ? 'ping_pong' : 'custom';
    let played = false;
    if (this.wants(/pool_table|billiard/) || (!sp && st === 'flats' && r.area > 110) || (games && !study && !this.wants(/ping_pong|foosball|arcade/) && r.area > 80)) played = game(this.m('com_pool_table', kind), 1.0);
    if (this.wants(/ping_pong/) || (games && !study && !played && !this.wants(/foosball/) && r.area > 70)) played = game(this.m('util_ping_pong_table', pong), 0.9) || played;
    if (this.wants(/foosball/) || (games && !played)) game(this.m('com_foosball', 'custom'), 0.6);
    if (this.wants(/arcade/) && r.kind === 'lounge') this.one(this.m('com_arcade_cabinet', 'arcade'), right, { n: 2 });
    if (this.wants(/kitchen|fridge|refrigerator/)) this.one(this.m('util_kitchenette', 'kitchen_counter'), back);
    else if (work || this.wants(/coffee_bar|coffee_station|coffee_machine|beverage|bar_counter|espresso/)) this.one(this.m('com_coffee_bar', 'custom'), back, { solid: true });
    if (this.wants(/carrel/)) {
      const p = this.m('acad_study_carrel', 'desk'), ch = this.seat(this.K.stool);
      if (p && ch) for (let i = 0; i < 3; i++) if (!this.wall(p.w * 2, p.d + 0.5, i % 2 ? left : right, (s) => [-0.5, 0.5].flatMap((k) => [S.back(p, s, k * p.w), this.at(ch, s, k * p.w, p.d + 0.3, 2)]))) break;
    }

    if (!n && !tables) {
      if (r.area < 45) S.guard(0.9);
      const shown = this.theme === 'sport' ? this.one(this.m('acad_trophy_case', 'display_case'), main.s.at)?.s : undefined;
      const face: XZ = shown ? [-shown.n[0], -shown.n[1]] : main.s.n;
      for (const k of ['face', 'side', 'nook'] as const) {
        const g = this.circle(k)!;
        this.tries = 25;
        const got = this.near(ctr, face, (s) => g.make(s), 2.5, 0.1);
        if (got) { this.lowly(got[0]); n++; break; }
      }
    }

    const chair = this.seat(this.K.stool), rnd = this.m(this.K.round, 'cafe_table'), tab = this.m(this.K.table, 'table') ?? this.m('acad_table_group_study', 'table');
    const narrow = Math.min(rw(r.inner), rd(r.inner)) < 3.4;
    if (narrow && !n) { S.relax(); this.tries = 30; if (this.settee(main.s.at, false)) n++; if (r.area > 18 && this.settee(back, false)) n++; }
    if (chair && rnd && tab && r.area > 22) {
      const four = rnd.w < 0.8 ? (this.m(home || st === 'flats' || st === 'hotel' ? 'home_dining_table_round' : 'com_table_four_top', 'cafe_table') ?? rnd) : rnd;
      const hi = this.wants(/high_t|high_top/) || this.theme === 'tavern' ? this.m(this.theme === 'tavern' ? 'hd_var_com_table_high_a' : 'com_table_high', 'high_table') : null, perch = hi && this.m(this.theme === 'tavern' ? 'hd_var_com_stool_bar_a' : 'com_stool_bar', 'stool');
      const group = (what: string) => {
        switch (what) {
          case 'table': return this.board(tab, chair);
          case 'round': return this.round(four, chair);
          case 'two': return this.round(rnd, chair, false);
          case 'high': return hi && perch ? this.round(hi, perch) : this.round(four, chair);
          case 'ell': return this.ell()!;
          default: return this.circle(what as 'twin' | 'nook' | 'face' | 'side')!;
        }
      };
      const order = tables ? ['table', 'round', 'table'] : this.theme === 'tavern' ? ['high', 'face', 'round'] : this.theme === 'food' ? ['round', 'face', 'table'] : study ? (games ? ['table', 'twin', 'round', 'table'] : ['table', 'nook', 'table', 'round'])
        : greek ? ['twin', 'face', 'side', 'twin'] : this.theme === 'sport' ? ['twin', 'side', 'round', 'face'] : home ? ['twin', 'face', 'round', 'nook'] : work ? ['table', 'nook', 'round', 'twin'] : games ? ['round', 'twin', 'table', 'face'] : st === 'dorm' ? ['twin', 'side', 'round', 'face'] : ['twin', 'table', 'face', 'round'];
      if (hi && this.theme !== 'tavern') order.splice(1, 0, 'high');
      const lay = (what: string, got: Item[]) => {
        n++;
        const on = got[0];
        if (what === 'table') {
          const props = this.cue?.props ?? (study || st === 'campus' || st === 'lab' ? (this.wants(/computer/) ? ['study_laptop', 'dorm_headphones', 'study_laptop'] : ['study_laptop', 'study_textbook', 'study_book_stack', 'dorm_headphones', 'cafe_latte'])
            : games || st === 'dorm' || st === 'flats' ? ['living_board_games', 'dorm_snacks', 'study_laptop', 'dorm_pizza'] : ['cafe_latte', 'office_meeting', 'cafe_takeaway', 'study_book_stack']);
          this.top(this.prop(props), on, -on.w / 4, 0.1); this.top(this.prop(props), on, on.w / 4, -0.12);
        } else if (what === 'round' || what === 'two') this.top(this.prop(this.cue?.props ?? (games ? ['living_board_games', 'dorm_snacks', 'cafe_latte'] : study ? ['study_textbook', 'study_laptop', 'cafe_latte'] : ['cafe_latte', 'cafe_takeaway', 'study_book_stack'])), on);
        else if (what === 'high') { if (this.cue) this.top(this.prop(this.cue.props), on); }
        else this.lowly(on);
      };
      const most = this.low ? 5 : r.area > 250 ? 16 : 10;
      const cell = r.area > 250 ? 6 : 5, cols = Math.max(1, Math.round(main.W / cell)), rows = Math.max(1, Math.round(main.D / cell));
      const cells: XZ[] = [];
      for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) cells.push(S.pt(main.s, ((i + 0.5) / cols - 0.5) * main.W, ((j + 0.5) / rows) * main.D));
      if (cells.length < 2) cells.push(S.pt(main.s, -main.W / 4, main.D / 2), S.pt(main.s, main.W / 4, main.D / 2), S.pt(main.s, 0, main.D * 0.75));
      let k = 0;
      this.tries = 120;
      if (r.area > 36 || tables) for (const p of cells) {
        if (n >= most || this.seated() >= want) break;
        for (let q = 0; q < 3; q++) {
          const what = order[(k + q) % order.length], g = group(what);
          const got = this.near(p, main.s.n, (s) => g.make(s), 1.5, 0.8) ?? (tables || greek ? this.near(p, main.s.dir, (s) => g.make(s), 1.5, 0.7) : null);
          if (!got) continue;
          lay(what, got); k += q + 1; break;
        }
      }
      const pts = this.spread(0.8), soft = greek || home;
      const rest = tables ? ['round', 'two'] : this.theme === 'tavern' ? ['high', 'round', 'two'] : soft ? ['twin', 'ell', 'nook', 'round'] : study ? ['table', 'round', 'two'] : ['ell', 'round', 'two'];
      this.tries = 80;
      let dining = 0;
      for (const what of rest) {
        const g = group(what), cafe = what === 'round' || what === 'two';
        if (cafe && this.theme === 'sport' && !tables && !study) continue;
        for (const p of pts) {
          if (n >= most + 2 || this.seated() >= want || this.tries <= 0) break;
          if (cafe && !tables && !study && dining >= (soft ? 1 : r.area > 70 ? 3 : 1)) break;
          const pad = greek ? 0.6 : 0.75, got = this.put(g.make(S.frame(p, main.s.n)), pad) ?? (what === 'two' || what === 'ell' || what === 'twin' ? this.put(g.make(S.frame(p, main.s.dir)), pad) : null);
          if (!got) continue;
          if (cafe) dining++;
          lay(what, got);
        }
      }
    }
    this.tries = 50;
    if (!n && (this.settee(main.s.at, true) || this.pair(main.s.at) || this.settee(ctr, false))) n++;
    if (!n) {
      S.relax();
      if (!this.settee(ctr, false) && !this.one(c, ctr, { pass: 0.8 })) return false;
      this.one(c, back, { pass: 0.8 });
    }

    if (!early) this.cues(back, left);
    if ((this.wants(/vending/) || (st === 'dorm' && !sp && !home && !study)) && !this.old && r.area > 40) this.one(this.m('com_vending_machine', 'vending'), back);
    if ((!work && this.theme !== 'tavern' && this.theme !== 'food' && this.theme !== 'sport') || this.wants(/book/)) {
      const shelf = this.m(this.K.shelf, 'bookshelf'), many = this.wants(/bookcases/);
      this.one(shelf, right, { n: many ? 3 : r.area > 35 ? 2 : 1 }) ?? this.one(shelf, right);
      if (many) this.one(shelf, left, { n: 2 });
    }
    if ((this.wants(/whiteboard/) || (this.theme === 'sport' && r.area > 35)) && !this.H.house) { const wb = this.m('acad_whiteboard', 'whiteboard'); if (wb) this.hang({ ...long(wb, 2.2), h: 1.0 }, left, 1.0); }
    if (this.wants(/^(bulletin_)?board$|corkboard/) || (st === 'dorm' && r.area > 30)) { const b = this.m('acad_bulletin_board', 'board'); if (b) this.hang(sized(b, 0.8), left, 1.15); }
    if (this.wants(/dartboard/)) this.hang(this.m('com_dartboard', 'custom'), right, 1.5);
    if (this.wants(/wall_tv|wall_display/) && (!focus || hearth)) this.hang(this.m(this.K.screen, 'wall_tv'), back, 1.2);
    if (this.seated() < want) this.pair(left);
    for (const [i, p] of [back, right, left, main.s.at].entries()) {
      if (this.seated() >= want * 0.85) break;
      if (tables) break;
      if (!this.settee(p, r.area > 40 && i < 2) && !this.settee(p, false)) break;
    }
    if (!tables && S.covered() < r.area * 0.08 && r.area < 60) { S.relax(); this.tries = 20; if (!this.settee(left, false)) for (const p of [left, right, back]) if (S.covered() < r.area * 0.08) this.one(c, p, { pass: 0.9 }); }
    if (st === 'dorm' || greek || this.theme === 'sport') this.left(['home_backpack', 'dorm_shoes', 'shop_bags', 'home_backpack'], clamp(Math.round(r.area / 18), 2, 5));
    else if (study || st === 'campus') this.left(['home_backpack', 'dorm_shoes'], r.area > 50 ? 2 : 1);
    this.corners(r.area > 40 ? 2 : 1);
    if (greek) {
      if (!S.fitted.some((q) => q.what === 'crest')) this.fit('crest', main.s.at);
      const y = 1.22, many = clamp(Math.round(r.area / 18), 1, 5) - S.fitted.filter((q) => q.what === 'composite').length;
      for (let i = 0; i < many; i++) {
        const p = [left, right, back, main.s.at, S.pt(main.s, -main.W / 2, main.D * 0.2)][i];
        this.fit('composite', p, { y, v: i }) ?? this.fit('composite', p, { y, w: 1.1, h: 0.77, v: i });
      }
      if (r.area > 40) this.fit('banner', back, { y: 1.2, h: Math.min(1.3, r.h - 1.5) });
      this.pictures(1);
    } else this.pictures(clamp(Math.round(r.area / 16), 1, 8), r.area > 60 ? 1.2 : 1);
    return true;
  }


  private apart(id: string, at: XZ) {
    let d = Infinity;
    for (const i of this.S.added) if (i.src === `furn_${id}`) d = Math.min(d, dist([i.x, i.z], at));
    return d;
  }
  private fresh(at: XZ, k = 1, not?: string): Piece | null {
    const own = this.K.art.map((_, i) => this.K.art[(this.arts + i) % this.K.art.length]), all = [...new Set([...own, ...MORE_ART[this.style]])];
    let best: string | null = null, far = 0;
    for (const id of all) {
      const key = `hd_art_${id}`;
      if (key === not || !this.m(key, 'art')) continue;
      const d = this.apart(key, at);
      if (d === Infinity) { best = key; break; }
      if (d > far && !not && !LETTERED.test(id)) { far = d; best = key; }
    }
    this.arts++;
    const p = best ? this.m(best, 'art') : null;
    return p && k !== 1 ? sized(p, k) : p;
  }
  private once(id: string, kind: string) { return this.apart(id, [0, 0]) === Infinity ? this.m(id, kind) : null; }

  private dress(what: string, s: Spot, len: number): boolean {
    const S = this.S, r = S.r, art = () => this.fresh(s.at), other = (p: Piece) => this.fresh(s.at, 1, p.src?.slice(5));
    const board = (id: string) => (this.apart(id, s.at) > 14 ? this.m(id, 'board') : null);
    const yOf = (h: number) => Math.max(1.14, Math.min(1.65 - h / 2, Math.min(2.25, r.h - 0.15) - h));
    const hang = (p: Piece | null, at = s) => !!p && p.w <= len + 1e-6 && S.hang(p, at, 0.1, yOf(p.h));
    const fitted = (p: Piece | null, most = 1.05) => (p ? sized(p, Math.min(1, most / p.h, Math.max(0.7, len / p.w))) : null);
    const duo = (a: Piece | null, b: Piece | null) => {
      if (!a || !b) return false;
      const off = (Math.max(a.w, b.w) + 0.15) / 2;
      if (off * 2 + a.w > len) return hang(a);
      if (!hang(a, S.spot(s.run, s.t - off))) return false;
      hang(b, S.spot(s.run, s.t + off));
      return true;
    };
    switch (what) {
      case 'notices': { const p = board('acad_bulletin_board'); if (p && len >= 1.3) return hang(fitted(p, 1.0)); return hang(board('home_dorm_board')); }
      case 'flyer': { const p = this.once('home_poster_a', 'art') ?? this.once('home_poster_b', 'art'); return !!p && hang(sized(p, Math.min(0.85, len / p.w))); }
      case 'cork': return hang(board('home_dorm_board'));
      case 'exhibit': return hang(fitted(this.once('acad_exhibit_panel', 'board'), 1.0));
      case 'portrait': return hang(this.once('home_portrait', 'art'));
      case 'posters': case 'pair': {
        if (what === 'posters' && this.style === 'dorm') return duo(fitted(this.once('home_poster_a', 'art'), 0.8), fitted(this.once('home_poster_b', 'art'), 0.8));
        const a = art(), b = a && other(a); return b ? duo(fitted(a, 0.7), fitted(b, 0.7)) : hang(fitted(a)); }
      case 'mirror': return hang(fitted(this.m('home_wall_mirror', 'custom'), 0.95));
      case 'plaque': return !!S.fit('plaque', s, { y: 1.45 });
      case 'tag': if (!S.fit('tag', S.spot(s.run, s.t - 0.2), { gap: 0.05 })) return false; S.fit('tag', S.spot(s.run, s.t + 0.2), { gap: 0.05 }); return true;
      case 'composite': { const k = Math.min(1, (len - 0.15) / 1.4); return k >= 0.65 && !!S.fit('composite', s, { w: 1.4 * k, h: 0.98 * k, y: yOf(0.98 * k) + 0.04, gap: 0.1 }); }
      case 'small': { const p = art(); return !!p && hang(sized(p, Math.min(0.75, len / p.w))); }
      default: return hang(fitted(art()));
    }
  }

  private lay(carpet: boolean, beams: boolean) {
    const S = this.S, r = S.r, done: Runner[] = [];
    const walls = r.walls.filter((w) => w.len >= 1.5 && (Math.abs(w.dx) < 0.02 || Math.abs(w.dz) < 0.02)).sort((a, b) => b.len - a.len);
    const tried: XZ[] = [];
    const exits = S.plan.exits.filter((e) => e.door.a === r.i).map((e) => e.door.at), links = S.plan.links.filter((l) => l.room === r.i).map((l) => l.spot);
    for (const w of walls) {
      if (done.length >= 8) break;
      const sg = w.left === r.i ? 1 : -1, n: XZ = [-w.dz * sg, w.dx * sg];
      const at = (t: number, o: number): XZ => [w.a[0] + w.dx * t + n[0] * o, w.a[1] + w.dz * t + n[1] * o];
      const probe = S.frame(at(w.len / 2, 0), n), wid = S.depth(probe, 4);
      if (wid < 1.3 || wid > 3.6) continue;
      const c = wid / 2, half = clamp(wid * (this.style === 'flats' ? 0.2 : 0.28), 0.36, 0.65), mid = at(w.len / 2, c);
      if (tried.some((q) => dist(q, mid) < 1) || done.some((q) => mid[0] > q.x0 - 1 && mid[0] < q.x1 + 1 && mid[1] > q.z0 - 1 && mid[1] < q.z1 + 1)) continue;
      tried.push(mid);
      const runs = (t: number) => S.inside(at(t, 0.3)) && S.inside(at(t, wid - 0.3)) && !S.inside(at(t, wid + 0.7)) && !S.inside(at(t, -0.5));
      let from = w.len / 2, to = w.len / 2;
      while (from > -60 && runs(from - 0.5)) from -= 0.5;
      while (to < 80 && runs(to + 0.5)) to += 0.5;
      const ok = (t: number) => {
        const p = at(t, c);
        if (!S.inside(at(t, wid - 0.3)) || S.inside(at(t, wid + 0.7)) || !S.inside(at(t, 0.3))) return false;
        if (exits.some((e) => dist(e, p) < 2.6) || links.some((e) => dist(e, p) < 1.5)) return false;
        return !done.some((q) => p[0] > q.x0 - 1 && p[0] < q.x1 + 1 && p[1] > q.z0 - 1 && p[1] < q.z1 + 1);
      };
      let t0 = 0;
      let on = false;
      for (let t = from + 0.5; t <= to; t += 0.5) {
        const good = t <= to - 0.5 && ok(t);
        if (good && !on) { t0 = t; on = true; }
        if (!good && on) {
          const len = t - 0.5 - t0;
          if (len >= 3) {
            if (beams && len >= 10) {
              const k = Math.round(len / 8);
              for (let i = 1; i < k; i++) {
                const p = at(t0 + (i * len) / k, c);
                if (r.doors.every((d) => Math.abs((d.at[0] - p[0]) * w.dx + (d.at[1] - p[1]) * w.dz) > d.w / 2 + 0.4 || dist(d.at, p) > wid)) this.beams.push({ at: p, n: [w.dx, w.dz], w: wid + 0.3 });
              }
            }
            const k = Math.ceil(len / 24), each = (len - (k - 1) * 1.2) / k;
            for (let i = 0; i < k; i++) {
              const a = at(t0 + i * (each + 1.2), c - half), b = at(t0 + i * (each + 1.2) + each, c + half);
              const q = { x0: Math.min(a[0], b[0]), z0: Math.min(a[1], b[1]), x1: Math.max(a[0], b[0]), z1: Math.max(a[1], b[1]) };
              if ([[q.x0, q.z0], [q.x1, q.z0], [q.x0, q.z1], [q.x1, q.z1]].every(([x, z]) => inPoly(r.poly, x, z))) done.push(q);
            }
          }
          on = false;
        }
      }
    }
    if (carpet) this.runners.push(...done);
  }

  private paint(spans: [Run, number, number][], skip: Set<Item>) {
    const S = this.S, r = S.r, kept = r.src.space && !r.src.space.derived;
    if (kept) return;
    const all = spans.filter(([, u, v]) => v - u >= 1.1).map(([run, u, v]) => ({ s: S.spot(run, (u + v) / 2), len: v - u }));
    const ends = all.filter((q) => q.len < 3.6 && S.depth(q.s, 9) >= 8);
    for (const q of ends.slice(0, 4)) this.bays.push({ at: q.s.at, n: q.s.n, w: q.len + 0.3 });
    for (const q of all) {
      if (this.bays.length >= 14) break;
      if (q.len < 1.5 || this.bays.some((b) => dist(b.at, q.s.at) < 9)) continue;
      const pic = S.added.find((i) => i.kind === 'art' && !skip.has(i) && dist([i.x, i.z], q.s.at) < q.len / 2);
      if (!pic) continue;
      const w = Math.min(q.len, 2.4), off = clamp((pic.x - q.s.at[0]) * q.s.dir[0] + (pic.z - q.s.at[1]) * q.s.dir[1], (w - q.len) / 2, (q.len - w) / 2);
      this.bays.push({ at: S.pt(q.s, off, 0), n: q.s.n, w });
    }
  }

  private doormats() {
    const S = this.S, r = S.r;
    for (const d of r.doors) {
      if (this.mats.length >= 16) break;
      const o = S.plan.rooms[d.a === r.i ? d.b : d.a], n = into(d, r.i);
      if (!o || d.gap || d.kind !== 'door' || d.w > 1.4 || !/apartment|living|bedroom|reserved/.test(o.kind) || (Math.abs(n[0]) > 0.02 && Math.abs(n[1]) > 0.02) || this.R() < 0.4) continue;
      const s = S.frame(d.at, n);
      if (S.depth(s, 3) < 1.6) continue;
      const a = S.pt(s, -0.4, 0.14), b = S.pt(s, 0.4, 0.6);
      this.mats.push({ x0: Math.min(a[0], b[0]), z0: Math.min(a[1], b[1]), x1: Math.max(a[0], b[0]), z1: Math.max(a[1], b[1]) });
    }
  }

  corridor(): boolean {
    const S = this.S, r = S.r, st = this.style, H = HALLS[st], entry = r.kind !== 'corridor';
    S.plates();
    const civic = !!H.civic && !this.H.house, homely = this.H.house;
    const spans: [Run, number, number][] = [];
    for (const [run, u, v] of S.unplated(0.4)) {
      let t = u;
      for (const [a, b] of run.glass.slice().sort((p, q) => p[0] - q[0])) { if (b <= t || a >= v) continue; if (a - t >= 0.4) spans.push([run, t, a]); t = Math.max(t, b); }
      if (v - t >= 0.4) spans.push([run, t, v]);
    }
    const length = Math.max(4, r.walls.reduce((a, w) => a + w.len, 0) / 2);
    const gap = this.sparse ? 5 : st === 'works' ? 4.5 : entry ? 3.2 : st === 'flats' && length > 50 ? 4.2 : 3.5, most = this.low ? 30 : 80;
    const list: { run: Run; t: number; len: number; at: XZ }[] = [], nooks: typeof list = [];
    for (const [run, u, v] of spans) {
      const k = Math.max(1, Math.round((v - u) / gap)), len = (v - u) / k;
      for (let i = 0; i < k; i++) { const t = u + (i + 0.5) * len; (len < 0.75 ? nooks : list).push({ run, t, len, at: S.spot(run, t).at }); }
    }
    const spots = (w: number, to?: XZ) => {
      const out: Spot[] = [];
      for (const [run, u, v] of spans) {
        if (v - u < w) continue;
        const k = Math.min(12, Math.floor((v - u - w) / 1.0)), mid = (u + v) / 2;
        out.push(S.spot(run, mid));
        for (let i = 0; i <= k && k > 0; i++) out.push(S.spot(run, u + w / 2 + ((v - u - w) * i) / k));
      }
      return to ? out.map((s) => ({ s, d: dist(s.at, to) })).sort((a, b) => a.d - b.d).map((q) => q.s) : out;
    };
    const stood: XZ[] = [];
    const stand = (p: Piece | null, to: XZ | undefined, apart = 3, pass = 1.5, within = 1e9): Spot | null => {
      if (!p || p.h > r.h - 0.1) return null;
      for (const s of spots(p.w, to).slice(0, 60)) {
        if (to && dist(s.at, to) > within) break;
        if (stood.some((q) => dist(q, s.at) < apart) || S.across(s, p.w, p.d + pass + 0.4) < p.d + pass + 0.06) continue;
        if (this.put([S.back(p, s)], 0.2)) { stood.push(s.at); return s; }
      }
      return null;
    };
    const mount = (p: Piece | null, to: XZ | undefined, y: number, apart: XZ[] = [], far = 0, pass = 0): Spot | null => {
      if (!p) return null;
      for (const s of spots(p.w, to).slice(0, 80)) {
        if (apart.some((q) => dist(q, s.at) < far) || (pass && S.depth(s, 3) < p.d + pass)) continue;
        if (S.hang(p, s, 0.2, y)) return s;
      }
      return null;
    };
    this.tries = this.low ? 20 : 50;
    const way = r.doors.find((d) => d.kind === 'exit')?.at ?? r.doors[0]?.at ?? r.spot;
    const cores = S.behind(/stairs|elevator/), wets = S.behind(/restroom|bathroom/);
    const along = (i: number, n: number) => list[Math.floor(((i + 0.5) / n) * list.length)]?.at ?? r.spot;

    if (this.wants(/locker/) || (this.H.school && !entry)) {
      const p = this.m('acad_lockers', 'lockers');
      let n = 0;
      if (p) for (const [run, u, v] of spans.slice().sort((a, b) => b[2] - b[1] - (a[2] - a[1]))) {
        const k = Math.min(3, Math.floor((v - u) / p.w));
        for (let i = 0; i < k && n < (this.low ? 4 : 12); i++) {
          const s = S.spot(run, (u + v) / 2 + (i - (k - 1) / 2) * p.w);
          if (S.across(s, p.w, 2.6) >= p.d + 1.6 && this.put([S.back(p, s)], -0.01)) { n++; stood.push(s.at); }
        }
      }
    }
    if (this.wants(/mailbox/) || (st === 'flats' && this.H.entry && !this.H.mailroom && r.doors.some((d) => d.kind === 'exit') && !S.plan.rooms.some((q) => q.i < r.i && q.kind === 'corridor' && q.doors.some((d) => d.kind === 'exit')))) {
      const p = this.m('util_mailboxes', 'mailboxes');
      if (p) mount(entry ? { ...p, w: 1.3, h: 1.0 } : p, way, 0.6, [], 0, 1.3) ?? mount({ ...p, w: 1.0, h: 0.9 }, way, 0.7, [], 0, 1.2);
    }
    if (this.wants(/atm/)) stand(this.m('com_atm', 'atm'), way, 0, 1.4);
    if (this.wants(/display_case|trophy|vitrine/) || (!entry && civic && (st === 'campus' || this.H.sport) && length > 25 && !this.sparse)) {
      const p = this.m('acad_trophy_case', 'display_case');
      stand(p, entry ? along(0, 1) : along(1, 3), 4, entry ? 1.4 : 1.6);
      if (this.wants(/display_cases/)) stand(p, along(2, 3), 8, 1.6);
    }
    if ((civic && !entry && r.area > 30) || this.wants(/fountain/)) {
      const p = this.m('acad_water_fountain', 'fountain'), got: XZ[] = [], n = clamp(Math.round(length / 45), 1, 3);
      for (let i = 0; i < n; i++) { const s = mount(p, wets[i % Math.max(1, wets.length)] ?? along(i, n), 0.5, got, 25, 1.3); if (s) got.push(s.at); }
    }
    if (!homely && !entry && r.area > 15) {
      const p = this.m('acad_fire_extinguisher_cabinet', 'custom'), got: XZ[] = [], n = clamp(Math.round(length / (st === 'flats' || st === 'hotel' ? 35 : 24)), 1, 5);
      for (let i = 0; i < n; i++) { const s = mount(p, i === 0 && cores[0] ? cores[0] : along(i, n), 0.75, got, 14); if (s) got.push(s.at); }
      if (civic && length > 25) { const to = along(0, 3); const s = spots(0.5, to).slice(0, 20).find((q) => S.fit('aed', q)); if (s) got.push(s.at); }
    }
    const lit: XZ[] = [];
    const sconce = (s: Spot) => { if (!H.sconces || r.look?.sconce || lit.length >= 24 || lit.some((q) => dist(q, s.at) < 2.2)) return false; if (!S.fit('sconce', s, { gap: 0.05 })) return false; lit.push(s.at); return true; };
    if (H.consoles && (entry || r.area > 20)) {
      const n = entry ? 1 : clamp(Math.round(length / 20), 1, 4), got: XZ[] = [];
      const wide = Math.min(rw(r.inner), rd(r.inner)) >= 2.2;
      const p = this.m((st === 'flats' || st === 'hotel') && wide ? 'home_tv_stand' : 'home_dorm_shelf', 'cabinet');
      const pair = !!p && p.w < 1, w = p ? p.w * (pair ? 2 : 1) : 0;
      if (p) for (const q of list.filter((e) => e.len >= w + 0.1).sort((a, b) => b.len - a.len)) {
        if (got.length >= n) break;
        const s = S.spot(q.run, q.t);
        if (got.some((e) => dist(e, s.at) < 10) || stood.some((e) => dist(e, s.at) < 3) || S.across(s, w, 2.6) < p.d + (p.d < 0.35 ? 1.4 : 1.56)) continue;
        const g = this.put(pair ? [S.back(p, s, -p.w / 2), S.back(p, s, p.w / 2)] : [S.back(p, s)], 0.2);
        if (!g) continue;
        got.push(s.at); stood.push(s.at);
        if (p.h < 1) { this.top('home_table_lamp', g[0], pair ? 0 : -0.4); this.top('office_plant', g[g.length - 1], pair ? 0 : 0.3); }
        if (!(st === 'greek' && entry && S.fit('crest', s, { y: Math.max(1.4, p.h + 0.55), w: 0.6, h: 0.71 }))) {
          const art = (this.wants(/portrait/) ? this.once('home_portrait', 'art') : null) ?? this.fresh(s.at, 0.9);
          if (art) S.hang(art, s, 0.1, Math.max(1.2, p.h + 0.55));
        }
        if (H.sconces && !r.look?.sconce && q.len > w + 1) for (const k of [-1, 1]) if (S.fit('sconce', S.spot(q.run, q.t + k * (w / 2 + 0.3)), { gap: 0.05 })) lit.push(s.at);
      }
    }
    if (H.bench && (entry ? r.area > 12 : r.area > 30 || this.wants(/bench/)) && !(H.consoles && !entry && st !== 'flats' && !this.wants(/bench/) && length < 30)) {
      const full = this.m(H.bench, 'bench'), n = entry ? 1 : clamp(Math.round(length / 22), 1, 5);
      if (full) for (let i = 0; i < n; i++) {
        const to = along(i, n);
        const s = stand(full, to, entry ? 2 : 9) ?? stand(long(full, 1.2), to, entry ? 2 : 9);
        if (!s) break;
        if (!this.dress(this.wants(/portrait/) ? 'portrait' : st === 'greek' ? 'composite' : 'art', s, 1.2)) this.dress('art', s, 1.2);
      }
    }
    if (!homely && !entry && r.area > 30 && st !== 'hotel' && st !== 'flats') {
      const big = civic || st === 'office' ? this.m('acad_recycling_station', 'custom') : null, bin = this.m('acad_trash_bin', 'trash');
      const n = clamp(Math.round(length / 35), 1, 3);
      for (let i = 0; i < n; i++) { const to = cores[i] ?? along(i, n); if (!stand(big, to, 4, 1.5, 20)) stand(bin, to, 3, 1.3, 20); }
    }
    if (this.wants(/coat_rack/)) stand(this.m('util_coat_rack', 'custom'), way, 1, 1.3);
    if (this.wants(/floor_lamp/)) stand(this.m('home_floor_lamp', 'lamp'), along(0, 1), 0.5, 1.3);
    if (this.wants(/vending/) && !this.old) stand(this.m('com_vending_machine', 'vending'), along(0, 1), 3, 1.6);
    if ((H.consoles || st === 'office' || st === 'care' || entry) && r.area > (entry ? 10 : 25)) {
      const p = this.m('home_plant', 'plant');
      let n = 0;
      for (const run of S.runs) {
        if (!p || n >= (entry ? 1 : 2)) break;
        if (!entry && run.t1 - run.t0 > 3.2) continue;
        const s = S.spot(run, run.t0 + 0.4);
        if (run.t1 - run.t0 > 0.8 && S.depth(s, 8) > (entry ? 2.4 : 6) && !S.near(s.at, 2) && this.put([S.back(p, s, 0, 0.1)], 0.15)) n++;
      }
    }
    if (civic && !entry && length > 15) mount(this.m('acad_wall_clock', 'clock'), along(0, 2), Math.min(2.0, r.h - 0.5));
    if (st === 'greek' && entry && !S.fitted.some((q) => q.what === 'crest')) this.fit('crest', along(0, 1), { y: 1.35, w: 0.7, h: 0.83, gap: 0.1 });
    if (st === 'faith' && this.H.church && (entry || length > 12)) this.fit('cross', along(0, 2), { y: 1.35, gap: 0.15 });
    if (entry && (st === 'faith' || civic)) { const b = this.m('acad_bulletin_board', 'board'); if (b) mount(sized(b, 0.75), along(1, 2), 1.15); }

    const heater = !entry && !this.low && (st === 'campus' || st === 'dorm' || this.old) ? this.m('home_dorm_heater', 'custom') : null;
    if (heater) {
      let n = 0;
      for (const run of S.runs) for (const [a, b] of run.glass) {
        if (n >= 6 || b - a < 1.3) continue;
        const s = S.spot(run, (a + b) / 2);
        if (S.sill(s) < 0.8) continue;
        if (S.depth(s, 2.5) >= 1.9 && !S.near(s.at, 4)) { const it = S.back(long(heater, Math.min(1.6, b - a - 0.4)), s); it.solid = false; if (S.fits(it, 0.1)) { S.drop(it); n++; } }
      }
    }

    const hung: { at: XZ; n: XZ }[] = S.added.filter((i) => i.y > 0.4 && i.h > 0.3).map((i) => ({ at: [i.x, i.z] as XZ, n: S.frameOf(i).n }));
    const crowded = (s: Spot, k: number) => hung.some((h) => { const d = dist(h.at, s.at); return d < (h.n[0] * s.n[0] + h.n[1] * s.n[1] > 0.7 ? gap * k : gap * k * 0.55); });
    let i = Math.floor(this.R() * 7), count = 0;
    const every = Math.max(1, list.length / most);
    for (let j = 0; j < list.length && count < most; j += every) {
      const { run, t, len } = list[Math.floor(j)], s = S.spot(run, t);
      if (crowded(s, 0.8) || S.near(s.at, 1.0)) continue;
      if (len < 2.1 && i % 3 === 0 && sconce(s)) { hung.push({ at: s.at, n: s.n }); i++; count++; continue; }
      const what = this.K.along[i % this.K.along.length], from = S.added.length;
      if (this.dress(what, s, len) || (what !== 'art' && this.dress('art', s, len)) || (this.old || st === 'faith' ? this.dress('portrait', s, len) : st !== 'flats' && st !== 'hotel' && st !== 'office' && this.dress('cork', s, len)) || this.dress('small', s, len)) {
        hung.push({ at: s.at, n: s.n }); i++; count++;
        if (H.sconces) {
          const reach = Math.max(...S.added.slice(from).map((e) => dist([e.x, e.z], s.at) + e.w / 2)) + 1.05, k = count % 2 ? 1 : -1;
          if (!sconce(S.spot(run, t + k * reach))) sconce(S.spot(run, t - k * reach));
        }
      }
    }
    const over = new Set<Item>();
    if (!this.sparse && !entry && (st === 'dorm' || st === 'campus' || st === 'lab')) for (const q of list) {
      if (count >= most) break;
      if (!S.near(q.at, 1.0)) continue;
      const [u, v] = S.unsigned(q.run, q.t - q.len / 2, q.t + q.len / 2), len = v - u, s = S.spot(q.run, (u + v) / 2);
      if (len < 0.6 || S.near(s.at, 1.0, 1.05) || crowded(s, 0.8)) continue;
      const from = S.added.length;
      if (this.dress('notices', s, len) || this.dress('art', s, len) || this.dress('small', s, len)) { hung.push({ at: s.at, n: s.n }); count++; for (const e of S.added.slice(from)) over.add(e); }
    }
    let small = 0;
    for (const q of nooks) {
      if (small >= (this.low ? 8 : 45) || this.sparse) break;
      const s = S.spot(q.run, q.t);
      if (crowded(s, st === 'dorm' ? 0.7 : 0.9)) continue;
      const what: Fitting | null = H.sconces ? 'sconce' : st === 'dorm' ? (small % 3 === 2 && q.len >= 0.55 ? null : 'tag') : st === 'care' ? 'sanitizer' : this.old || st === 'faith' ? 'plaque' : null;
      const ok = what === 'sconce' ? sconce(s) : what ? S.fit(what, s, { gap: 0.05, ...(what === 'plaque' ? { w: 0.36, h: 0.26 } : {}) }) : q.len >= 0.55 && (st === 'dorm' ? this.dress('flyer', s, q.len) || !!S.fit('tag', s, { gap: 0.05 }) : this.dress('small', s, q.len));
      if (ok) { hung.push({ at: s.at, n: s.n }); small++; }
    }
    if (!homely && !entry && !this.low && !this.old && st !== 'hotel' && st !== 'flats') {
      let v = 0;
      for (let j = 1; j < list.length && v < 8; j += 4) {
        const q = list[j];
        if (r.h >= 2.7 && S.fit('vent', S.spot(q.run, q.t), { y: Math.min(r.h - 0.45, 2.6) })) v++;
      }
      const q = list[Math.floor(list.length / 3)];
      if (q && civic) S.fit(st === 'care' ? 'sanitizer' : 'alarm', S.spot(q.run, q.t + q.len / 2 - 0.1));
    }
    if ((H.runners || H.bays) && !this.low) this.lay(!!H.runners, !!H.bays && !entry);
    if (H.bays && !entry && length > 12) this.paint(spans, over);
    if (st === 'flats' && !entry && !this.low) this.doormats();
    return true;
  }
}
