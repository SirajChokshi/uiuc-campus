
import { archRise, dressOf } from './fvl/true-windows/layout.ts';
import { drawSplit, drawsOwn, hungAs, ownBars, slideAs } from './fvl/true-windows/draw.ts';
import { mullions } from './fvl/depth-geo/mulled.ts';
import type { SignSpot } from '../build.ts';
import { cornerPiers } from '../lead-facades/corner-piers.ts';
import { outside, union } from '../carve.ts';
import { Parts } from '../exterior/flatwin.ts';
import { Twins } from './fvl/depth-geo/strays.ts';
import { closeRuns } from '../fixes/side-gaps.ts';
import { noteDeckPane } from '../landmarks/deck-rooms.ts';
import { BAND_GAP, BAND_MOST } from '../fixes/store-bays.ts';
import { SURF as S, isBrick, isStone, mixc, shade, type Cut, type MeshBuf, type Surf } from '../mesh.ts';
import { inMass, type Detail, type Door, type Mass, type Model, type Run, type Wall } from '../model.ts';
import { crowds } from '../named.ts';
import { asDrawn } from './fvl/depth-geo/homes.ts';
import { fillHome } from './fvl/depth-geo/homes-fill.ts';
import { edgesOf, isConvex, offsetRing, type Edge, type Ring } from '../poly.ts';
import { isGeneric, MODE, ROOM, TRIM, type Style, type Win } from '../style.ts';
import { DECK, deckOf, gapOf, isDeck } from '../fixes/city-decks.ts';
import type { Mason } from './brickwork.ts';
import { archCasts, ownArch, withArch } from '../lead-facades/arch-heads.ts';
import type { Drip, Drips } from './facades-drip.ts';
import { ALL, B, L, PROUD, Pen, R, T, aoLen, inset, type Sec } from './facades-mesh.ts';
import { exactCoats } from '../fixes/fv3-coat-bays.ts';

export const SKIN = 256, PANE = 512, PAINTED = 1024, CAPPED = 2048, LINES = 4096;
export const CAP = 8192, CHANNEL = 16384, MEMBER = 32768;

interface Row { w: Win; skin: number; pane: number; painted: number; lines: number; member: number; depth: number; fine: boolean;   gridded: boolean; casts: number }

const isCont = (w: Win) => (w.mode === MODE.ribbon || w.mode === MODE.curtain) && (w.lift ?? 0) > -1.5;
const allGlass = (w: Win) => w.mode === MODE.curtain && (w.lift ?? 0) > -0.5 && !(w.trimBits & TRIM.spandrel);
const lum = (c: number) => (((c >> 16) & 255) * 0.3 + ((c >> 8) & 255) * 0.59 + (c & 255) * 0.11) / 255;
const hash = (a: number, b: number, c: number) => { const v = Math.sin(a * 12.9898 + b * 78.233 + c * 37.719) * 43758.5453; return v - Math.floor(v); };
const classic = (st: Style) => st.arch === 'georgian' || st.arch === 'classical' || st.arch === 'gothic';
const masonry = (s: number) => isBrick(s) || isStone(s) || s === S.concrete || s === S.block || s === S.block_split || s === S.concrete_board || s === S.concrete_precast || s === S.dressed;
const boarded = (s: number) => s === S.siding || s === S.shingle_wood || s === S.wood || s === S.stucco_timber || s === S.wood_slat;

export function depthOf(w: Win) {
  if (allGlass(w)) return 0;
  if (w.deep) return Math.max(0.1, w.recess);
  if (w.mode === MODE.parking) return Math.min(0.6, w.recess * 1.2);
  if (w.mode === MODE.curtain) return Math.max(0.14, w.recess);
  return Math.min(0.6, Math.max(0.16, w.recess + 0.02));
}

const carvedAfar = (w: Win | undefined) => !!w?.mode && !!w.deep && (w.recess >= 0.4 || !!w.splay);

const channelOf = (w: Win, depth: number) => (w.trimBits & TRIM.spandrel && (w.mode === MODE.punched || w.mode === MODE.curtain) && depth > 0.14 && !w.splay ? Math.min(0.08, depth * 0.35) : 0);

const jambRoom = (side: number, gap: number) => Math.max(gap, Math.min(0.11, side - 0.02 + gap));

function castsOf(w: Win, depth: number) {
  if (w.mode === MODE.parking || w.splay) return 0;
  const kept = w.trimBits & (TRIM.sill | TRIM.lintel | TRIM.surround | TRIM.shutters), run = isCont(w);
  const ch = !run && channelOf(w, depth) ? CHANNEL : 0;
  if (isDeck(w)) return run ? kept & (TRIM.sill | TRIM.lintel) : kept | ch;
  if (run) return kept & (TRIM.sill | TRIM.lintel);
  const cap = (w.mode === MODE.punched || w.mode === MODE.curtain) && !(kept & (TRIM.lintel | TRIM.surround)) && w.floorH - w.sill - w.h > 0.1 && !dressOf(w)?.bare ? CAP : 0;
  return archCasts(w, kept | ch | cap);
}

export const FACADE_ROWS = 8000;
interface Loan { row: Row; ids: number[]; users: number }

export class FacadeRows {
  private wins: Win[] = [];
  private loans = new Map<number, Loan>();
  private idle = new Set<number>();
  private spare: number[] = [];
  private used = 0;
  private add: (w: Win) => number;
  private pool: { size: number; overwrite(id: number, w: Win): unknown } | undefined;
  constructor(add: (w: Win) => number, pool?: { size: number; overwrite(id: number, w: Win): unknown }) {
    const T = (this.twins = new Twins((skin, w) => {
      for (const l of this.loans.values()) if (l.ids[0] === skin) {
        const i = this.spare.pop() ?? 0;
        if (i) this.pool!.overwrite(i, w);
        const got = i || (!this.pool || this.used < this.pool.size ? this.add(w) : 0);
        if (got) { l.ids.push(got); if (!i) this.used++; }
        return got;
      }
      return 0;
    }));
    this.add = (w) => T.note(add(w), w); this.pool = pool && { size: pool.size, overwrite: (i, w) => { T.note(i, w); return pool.overwrite(i, w); } };
  }
  readonly twins: Twins;

  note(id: number, w: Win) { if (id) this.wins[id] = asDrawn(w); return id; }

  peek(id: number): Win | undefined { return this.wins[id]; }

  get(id: number, bare = false): Row | null {
    const key = bare ? -id : id, hit = this.loans.get(key);
    if (hit) return hit.row;
    const w = this.wins[id];
    if (!w) return null;
    while (this.pool && this.pool.size - this.used + this.spare.length < 5 && this.idle.size) {
      const old = this.idle.values().next().value!;
      this.idle.delete(old); this.spare.push(...this.loans.get(old)!.ids); this.loans.delete(old);
    }
    const ids: number[] = [];
    const add = (x: Win) => {
      const i = this.spare.pop() ?? 0;
      if (i) this.pool!.overwrite(i, x);
      const got = i || (!this.pool || this.used < this.pool.size ? this.add(x) : 0);
      if (got) ids.push(got);
      if (got && !i) this.used++;
      return got;
    };
    const row = this.make(id, w, add, bare);
    if (!row) { if (this.pool) this.spare.push(...ids); return null; }
    this.loans.set(key, { row, ids, users: 0 });
    this.idle.add(key);
    return row;
  }
  hold(key: number, n = 1) { const l = this.loans.get(key); if (l) { l.users += n; this.idle.delete(key); } }
  release(key: number) { const l = this.loans.get(key); if (l && --l.users <= 0) this.idle.add(key); }

  private make(id: number, w: Win, add: (w: Win) => number, bare: boolean): Row | null {
    if (allGlass(w)) { const capped = add({ ...w, trimBits: w.trimBits | CAPPED }); return capped ? { w, depth: 0, skin: id, pane: capped, painted: id, lines: capped, member: 0, fine: false, gridded: false, casts: 0 } : null; }
    const depth = depthOf(w), casts = castsOf(w, depth) & ~(bare ? CAP : 0), flare = w.splay ?? 0;
    const pane: Win = { ...w, recess: depth, band: flare, trimBits: PANE | casts };
    const skin = add({ ...w, band: flare, trimBits: (w.trimBits & TRIM.spandrel) | casts | SKIN });
    const clear = add(pane);
    const glazing = w.trimBits & (TRIM.rail | TRIM.transom);
    const painted = add({ ...pane, trimBits: PANE | PAINTED | casts | glazing });
    const member = add({ ...pane, recess: Math.max(0.03, depth - PROUD.frame), trimBits: PANE | MEMBER | casts });
    const fine = !ownBars(w) && w.mode !== MODE.parking && !isCont(w) && w.mode !== MODE.store && (w.cols * w.rows > 4 || (w.cols > 1 && w.w / Math.max(1, w.group) / w.cols < 0.55));
    const lines = fine ? add({ ...pane, frameW: w.cols * w.rows > 6 ? 0.085 : 0.06, trimBits: PANE | PAINTED | LINES | casts }) : clear;
    return withArch(skin && clear && painted && lines && member ? { w, depth, skin, pane: clear, painted, lines, member, fine, gridded: !!w.barred && !isCont(w) && w.mode !== MODE.parking && w.cols * w.rows > 1, casts } : null, { ...w, band: flare, trimBits: (w.trimBits & TRIM.spandrel) | casts | SKIN }, add);
  }
}

interface Ends { e: Edge; bev0: number; bev1: number; n0: Edge; n1: Edge; ao: ((s: number, y: number) => number) | null; cuts: number[]; lid: number }

interface Zone { s0: number; s1: number; y0: number; y1: number }
interface Behind extends Zone { room: number }

interface Job {
  row: Row; w: Win; bay: number; wall: Surf; trim: Surf; frame: Surf; reveal: Surf;
  q: number;
  wood: boolean;
  claimed?: boolean;
}

const panelled = (s: number) => s === S.panel || s === S.panel_composite || s === S.metal || s === S.seam || s === S.metal_corrugated || s === S.panel_ribbed;
const hits = (l: Zone[], s0: number, s1: number, y0: number, y1: number) => l.some((z) => z.s0 < s1 && z.s1 > s0 && z.y0 < y1 && z.y1 > y0);

const muntin = (w: number, h: number) => Math.max(0.03, Math.min(0.05, Math.min(w, h) * 0.14));

function muntins(P: Pen, a: number, W: number, lo: number, H: number, cols: number, rows: number, o: number, ao: number, hung: boolean) {
  const t = muntin(W / cols, H / rows) / 2;
  for (let i = 1; i < cols; i++) { const x = a + (W * i) / cols; P.front(x - t, x + t, lo, lo + H, o, ao); }
  for (let i = 1; i < rows; i++) if (!hung || i * 2 !== rows) { const y = lo + (H * i) / rows; P.front(a, a + W, y - t, y + t, o - 0.002, ao * 0.97); }
}

export function openingsOf(m: Model) {
  let n = 0;
  for (const d of m.detail ?? []) for (const w of d.walls) { const st = w.style; if (st.win.mode) for (const r of w.runs) if (r.hide < m.base + m.height) n += ((r.s1 - r.s0) / Math.max(1, st.bay)) * st.floors * Math.max(1, st.win.group); }
  return n;
}

export class Facade {
  mason?: Mason;
  get twins() { return this.rows.twins; }
  private rows: FacadeRows;
  private held = new Set<number>();
  private model: Model;
  private near: boolean;
  private afar: boolean;
  private signs: SignSpot[];
  private pen = new Pen();
  private st!: Style;
  private mass!: Mass;
  private d!: Detail;
  private ends: Ends | null = null;
  private fitting = false;
  private curved = false;
  private signsHere: Zone[] = [];
  private doorsHere: Zone[] = [];
  private generic: boolean;
  private full: number; private coarse: number;
  private slot = -Infinity; private slots: Run[] = [];
  private wall: Surf = { c: 0, s: 0 };
  private others: { e: Edge; y0: number; y1: number }[] = [];
  private behind: Behind[] = [];
  private behindOn: Edge | null = null;
  private on: Edge | null = null;
  private cut0 = -Infinity; private cut1 = Infinity;
  private drip: Drip | null = null;
  private dripOn: Edge | null = null;
  private bending = false;
  readonly parts: Parts | null;

  constructor(rows: FacadeRows, model: Model, near: boolean, signs: SignSpot[], afar = false) {
    this.afar = afar;
    this.parts = afar ? null : new Parts(model);
    this.rows = rows; this.model = model; this.near = near; this.signs = signs; this.generic = isGeneric(model.b);
    const k = Math.min(1, 300 / Math.max(1, openingsOf(model))), H = Math.max(8, model.height);
    this.full = near ? Math.max(8, H * k + 1) : 0;
    this.coarse = near ? Math.max(24, H * k * 4) : Math.min(16, Math.max(6, H * k));
    if (afar) this.coarse = 0;
  }

  private borrow(id: number, bare = false) {
    const row = this.rows.get(id, bare), key = bare ? -id : id;
    if (row && !this.held.has(key)) { this.held.add(key); this.rows.hold(key, this.afar ? Infinity : 1); }
    return row;
  }
  free() { if (!this.afar) for (const id of this.held) this.rows.release(id); this.held.clear(); }

  get whole() { return !this.afar; }
  get closest() { return this.near && !this.afar; }
  carves(w: Win) { return !this.afar || carvedAfar(w); }

  static afar(rows: FacadeRows, model: Model) {
    const any = model.detail?.some((d) => [...d.ids.keys()].some((s) => carvedAfar(s.win) || carvedAfar(s.ground?.win) || carvedAfar(s.top?.win)));
    return any ? new Facade(rows, model, false, [], true) : null;
  }

  begin(q: Mass, d: Detail) {
    this.mass = q; this.d = d; this.leave(); this.behindOn = null;
    this.others = this.model.masses.flatMap((o, i) => {
      const D = this.model.detail![i];
      if (o === q || D.style.arch === 'canopy' || o.y1 + 2 < q.y0 || o.y0 > q.y1 || o.box.minX > q.box.maxX || o.box.maxX < q.box.minX || o.box.minZ > q.box.maxZ || o.box.maxZ < q.box.minZ) return [];
      const y1 = o.y1 + (D.roof.shape === 'flat' ? D.style.parapet : 0);
      return o.poly.flatMap((r) => edgesOf(r)).map((e) => ({ e, y0: o.y0, y1 }));
    });
  }

  private room(s0: number, s1: number, y0: number, y1: number, depth: number) {
    const e = this.pen.e;
    if (!this.others.length || this.curved) return depth;
    if (this.behindOn !== e) {
      this.behindOn = e; this.behind = [];
      for (const o of this.others) {
        const at = (p: number[]) => [(p[0] - e.a[0]) * e.tx + (p[1] - e.a[1]) * e.tz, -((p[0] - e.a[0]) * e.nx + (p[1] - e.a[1]) * e.nz)];
        let a = at(o.e.a), b = at(o.e.b);
        if (a[0] > b[0]) [a, b] = [b, a];
        const L0 = b[0] - a[0], lo = -0.05, hi = 1.6;
        if (L0 < 0.2 || (a[1] < lo && b[1] < lo) || (a[1] > hi && b[1] > hi)) continue;
        const rise = b[1] - a[1], cut = (v: number, end: number) => (Math.abs(rise) < 1e-6 ? end : Math.min(1, Math.max(0, (v - a[1]) / rise)));
        const t0 = Math.min(cut(lo, 0), cut(hi, 0)), t1 = Math.max(cut(lo, 1), cut(hi, 1));
        this.behind.push({ s0: a[0] + t0 * L0, s1: a[0] + t1 * L0, y0: o.y0, y1: o.y1, room: Math.max(0, Math.min(a[1], b[1])) });
      }
    }
    if (this.parts?.fixed) return this.parts.fixed;
    const want = depth;
    for (const z of this.behind) if (z.s0 < s1 - 0.05 && z.s1 > s0 + 0.05 && z.y0 < y1 - 0.05 && z.y1 > y0 + 0.05) depth = Math.min(depth, z.room - 0.03);
    return depth < 0.1 && this.parts ? this.parts.clear(e, this.mass, s0, s1, y0, y1, want, this.pen.m) : depth;
  }
  private inParts(row: Row, id: number, s0: number, s1: number, y0: number, y1: number) {
    const P = this.pen, depth = this.depth(row);
    return this.parts!.lay(() => ({
      pen: P, row, id, wall: this.wall, depth, channel: channelOf(row.w, row.depth), doors: this.doorsHere, onWall: !!this.on,
      room: (a, b, lo, hi) => this.room(a, b, lo, hi, depth),
      behind: () => { this.room(s0, s1, y0, y1, depth); return this.others.length && !this.curved ? this.behind : null; },
      lay: (a, b, lo, hi, coat) => {
        const wall = this.wall; this.wall = coat;
        try { return isCont(row.w) ? this.strip(row, a, b, lo, hi) : this.cells(row, id, a, b, lo, hi); } finally { this.wall = wall; this.drip = null; }
      },
    }), P, row.w, s0, s1, y0, y1, this.mass);
  }

  enter(w: Wall, doors: Door[]) {
    const e = w.e; this.st = w.style;
    this.slots = this.afar ? this.slots : closeRuns(w);
    this.on = e; this.curved = !!w.arc;
    if (this.afar) return;
    this.doorsHere = doors.filter((o) => o.kind === 'store').map((o) => ({ s0: o.s - o.w / 2 - 0.1, s1: o.s + o.w / 2 + 0.1, y0: o.ground - 1, y1: o.ground + o.rise + o.h + 0.2 }));
    this.signsHere = [];
    const along = (x: number, z: number) => (x - e.a[0]) * e.tx + (z - e.a[1]) * e.tz;
    const keep = (x: number, z: number, hw: number, y0: number, y1: number) => { const s = along(x, z); this.signsHere.push({ s0: s - hw, s1: s + hw, y0, y1 }); };
    for (const g of this.signs) {
      const o = (g.p[0] - e.a[0]) * e.nx + (g.p[2] - e.a[1]) * e.nz;
      if (g.nx * e.nx + g.nz * e.nz > 0.8 && Math.abs(o) < 0.5) keep(g.p[0], g.p[2], Math.max(g.w, 1.75) / 2 + 0.1, g.p[1] - g.h / 2 - 0.1, g.p[1] + g.h / 2 + 0.1);
    }
    for (const c of this.model.cover ?? []) if (crowds([c], e, along(c.center[0], c.center[1]), 0, c.bottom)) keep(c.center[0], c.center[1], c.width / 2 + 0.1, c.bottom - 0.1, c.top + 0.1);
    this.ends = w.arc ? null : this.endsOf(w);
  }
  bend(m: MeshBuf, on: boolean): Drips | null {
    this.dripOn = null; this.bending = on;
    if (on) m.drips?.begin(m.nv); else m.drips?.end(m.nv);
    return on ? m.drips : null;
  }
  private close() { if (this.dripOn) this.pen.m.drips?.end(this.pen.m.nv); this.dripOn = null; }

  private measure(row: Row, bay: number, s0: number, s1: number, f: number, over = 0) {
    const P = this.pen, w = row.w, sill = f + w.sill, run = isCont(w);
    const most = w.mode === MODE.store || (w.slab && run) ? 0 : w.slab ? w.sill - w.slab.t / 2 : Infinity;
    this.drip = { s0, s1, run, lip: sill, over, sill, head: sill + w.h, floor: f, ceil: f + w.floorH, reach: Math.max(0, most) };
    P.m.drips!.add(row.skin, bay, -P.dv, P.du, this.drip, [row.pane, row.painted, row.lines, row.member]);
    const own = ownArch(row); if (own) P.m.drips!.add(own.skin, bay, -P.dv, P.du, this.drip, []);
  }
  private sheds(y: number, over: number) { if (this.drip && y <= this.drip.lip) { this.drip.lip = y; this.drip.over = over; } }
  private crowns(y: number) { if (this.drip && y > this.drip.head) this.drip.head = y; }

  fittings() { this.close(); this.ends = null; this.fitting = true; this.curved = false; }
  leave() { this.close(); this.ends = null; this.on = null; this.fitting = false; this.curved = false; this.doorsHere = []; this.signsHere = []; this.st = this.d.style; }

  private endsOf(w: Wall): Ends {
    const q = this.mass, d = this.d, e = w.e, ws = d.walls.filter((o) => o.ring === w.ring), n = ws.length;
    const prev = ws[(w.i + n - 1) % n], next = ws[(w.i + 1) % n], st = d.style;
    const flatRoof = d.roof.shape === 'flat', top = q.y1 + (flatRoof ? st.parapet : 0);
    const facing = (a: Edge, b: Edge) => a.nx * b.nx + a.nz * b.nz;
    const gabled = (x: Edge) => !flatRoof && d.roof.walls.some((g) => facing(g.e, x) > 0.95 && Math.abs((g.e.a[0] - x.a[0]) * x.nx + (g.e.a[1] - x.a[1]) * x.nz) < 0.5);
    const clear = (a: Wall, s: number) => !a.arc && a.e.len > 1 && !allGlass(a.style.win)
      && !a.taken.some(([p, r]) => p < s + 0.3 && r > s - 0.3) && !a.fit?.cuts.some((k) => k.s0 < s + 0.3 && k.s1 > s - 0.3) && !a.fit?.portals.some((k) => k.s0 < s + 0.3 && k.s1 > s - 0.3);
    const alone = (at: number[]) => !this.model.masses.some((o) => o !== q && o.y1 > q.y0 + 0.2 && o.y0 < Math.min(top, q.y1 - 0.1) && [[0.15, 0], [-0.15, 0], [0, 0.15], [0, -0.15]].some(([x, z]) => inMass(o, at[0] + x, at[1] + z)));
    const bevel = (a: Wall, b: Wall) => {
      if (!this.near || !isConvex(a.e, b.e) || facing(a.e, b.e) > 0.7 || !clear(a, a.e.len) || !clear(b, 0)) return 0;
      const ra = a.runs[a.runs.length - 1], rb = b.runs[0];
      if (!ra || !rb || ra.hide > -Infinity || rb.hide > -Infinity || ra.s1 < a.e.len - 0.01 || rb.s0 > 0.01 || ra.clear < 0.3 || rb.clear < 0.3 || !alone(b.e.a)) return 0;
      return masonry(a.style.wall.s) && masonry(b.style.wall.s) ? 0.08 : 0.045;
    };
    const inner = (a: Wall, b: Wall, r: { hide: number } | undefined) => r?.hide === -Infinity && !isConvex(a.e, b.e) && facing(a.e, b.e) < 0.7;
    const c0 = inner(prev, w, w.runs[0]), c1 = inner(w, next, w.runs[w.runs.length - 1]);
    const meets = w.runs.filter((r) => r.hide > q.y0 + 1);
    const over = flatRoof && !d.roof.eaves.length ? 0 : gabled(e) ? 0 : st.overhang > 0.2 ? st.overhang : 0;
    const crown = st.cornice > 0.1 && w.style.cornice > 0 ? st.cornice : 0, hang = crown || over;
    const lid = crown ? (flatRoof ? top - 0.25 : q.y1 - 0.05) - crown * 1.5 : q.y1;
    const reach = Math.min(1.6, 0.4 + hang * 2), deep = Math.min(0.42, 0.15 + hang * 0.5), SPAN = 2;
    const fade = (x: number) => (x >= SPAN ? 1 : 0.6 + 0.4 * (Math.max(0, x) / SPAN));
    const ao = c0 || c1 || meets.length || hang ? (s: number, y: number) => {
      let k = (c0 ? fade(s) : 1) * (c1 ? fade(e.len - s) : 1);
      for (const r of meets) k *= fade(Math.hypot(Math.max(0, r.s0 - s, s - r.s1), Math.max(0, y - r.hide)));
      if (hang) k *= 1 - deep * Math.max(0, 1 - Math.max(0, lid - y) / reach);
      return k;
    } : null;
    return { e, bev0: bevel(prev, w), bev1: bevel(w, next), n0: prev.e, n1: next.e, ao, cuts: [...(c0 ? [SPAN] : []), ...(c1 ? [e.len - SPAN] : []), ...meets.flatMap((r) => [r.s0 - SPAN, r.s1 + SPAN])], lid: hang ? lid - reach : NaN };
  }

  quad(m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, u0: number, v0: number) {
    if (!this.d) return false;
    if (this.afar && (!m.style || !this.on || this.fitting || !carvedAfar(this.rows.peek(m.style)))) return false;
    const ends = this.ends?.e === e ? this.ends : null, row = m.style ? this.borrow(m.style) : null;
    if (!row && (m.style || !ends)) return false;
    const col = m.col, surf = m.surf, id = m.style, bay = m.bay, P = this.pen.on(m, e);
    P.du = u0 - s0; P.dv = v0 - y0; P.macro = ends?.ao ?? null;
    if (row && m.drips && !this.bending && (this.dripOn !== e || m.drips.clashes(row.skin, bay, -P.dv, P.du))) { m.drips.begin(m.nv); this.dripOn = e; }
    this.wall = { c: col, s: surf };
    if (row && ends) for (const r of this.slots) if (r.s0 <= s0 + 0.01 && r.s1 >= s1 - 0.01) this.slot = r.screen!.top;
    try {
      if (row && this.parts) { const laid = this.inParts(row, id, s0, s1, y0, y1); if (laid || this.parts.cuts) return laid; }
      if (row) return isCont(row.w) ? this.strip(row, s0, s1, y0, y1) : this.cells(row, id, s0, s1, y0, y1);
      const b0 = s0 < 1e-3 ? ends!.bev0 : 0, b1 = s1 > e.len - 1e-3 ? ends!.bev1 : 0;
      if (!b0 && !b1 && !ends!.ao) return false;
      const xs = [s0 + b0, ...ends!.cuts.filter((x) => x > s0 + 0.1 && x < s1 - 0.1).sort((a, b) => a - b), s1 - b1];
      const lid = ends!.lid, ys = lid > y0 + 0.1 && lid < y1 - 0.1 ? [y0, lid, y1] : [y0, y1];
      P.grid = true;
      for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < ys.length - 1; j++) P.front(xs[i], xs[i + 1], ys[j], ys[j + 1]);
      P.grid = false;
      if (b0) this.corner(ends!.n0, b0, y0, y1, -1);
      if (b1) this.corner(ends!.n1, b1, y0, y1, 1);
      return true;
    } finally { this.drip = null; this.slot = -Infinity; m.col = col; m.surf = surf; m.style = id; m.bay = bay; P.member = 0; P.macro = null; P.reach = Infinity; P.grid = false; }
  }

  coated(m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, u0: number, v0: number) {
    if (this.afar && (!this.on || this.fitting || !carvedAfar(this.rows.peek(m.style)))) return false;
    const cuts = m.cuts!, hit = cuts.list.filter((k) => k.s0 < s1 - 1e-4 && k.s1 > s0 + 1e-4 && k.y0 < y1 - 1e-4 && k.y1 > y0 + 1e-4);
    if (this.parts && this.d && this.parts.wants(this.rows.peek(m.style), m.bay, hit, s0, s1, y0, y1, u0 - s0, v0 - y0)) return this.parts.under(hit, () => this.quad(m, e, s0, s1, y0, y1, u0, v0));
    const row = hit.length && hit.every((k) => k.coat && !k.blank) ? this.borrow(m.style) : null;
    if (!row) return false;
    const bay = m.bay, fh = row.w.floorH, cont = isCont(row.w);
    const I = cont ? [0, 1] : this.span(s0, s1, bay, u0 - s0), J = this.span(y0, y1, fh, v0 - y0);
    if (!I || !J) return false;
    const col = m.col, surf = m.surf, laid = m.ni;
    const coatAt = (s: number, y: number) => { let k: Cut | undefined; for (const c of hit) if (c.s0 <= s && c.s1 >= s && c.y0 <= y && c.y1 >= y) k = c; return k?.coat; };
    const x = (i: number) => (cont ? (i ? s1 : s0) : s0 + (i - I[0]) * bay);
    m.cuts = null;
    for (let j = 0; j < J[1] - J[0]; j++) {
      const y = y0 + j * fh, mid = y + row.w.sill + row.w.h / 2;
      for (let i = I[0]; i < I[1];) {
        const k = coatAt((x(i) + x(i + 1)) / 2, mid);
        let n = i + 1;
        while (n < I[1] && coatAt((x(n) + x(n + 1)) / 2, mid) === k) n++;
        m.col = k?.c ?? col; m.surf = k?.s ?? surf;
        m.wall(e, x(i), x(n), y, y + fh, u0 + x(i) - s0, v0 + y - y0);
        i = n;
      }
    }
    m.col = col; m.surf = surf; m.cuts = cuts;
    exactCoats(m, e, hit, s0, x(I[1]), y0, y0 + (J[1] - J[0]) * fh, laid, row);
    return true;
  }

  seat(w: Win) { return this.afar && !carvedAfar(w) ? 0 : -Math.max(0, depthOf(w) - 0.05); }

  private corner(other: Edge, b: number, y0: number, y1: number, side: number) {
    const P = this.pen, e = P.e, s = side < 0 ? b : e.len - b, c = side < 0 ? e.a : e.b;
    const mx = c[0] + (other.tx - e.tx) * b * side * 0.5 - e.a[0], mz = c[1] + (other.tz - e.tz) * b * side * 0.5 - e.a[1];
    const ms = mx * e.tx + mz * e.tz, mo = mx * e.nx + mz * e.nz;
    const x = other.nx * e.tx + other.nz * e.tz, z = 1 + other.nx * e.nx + other.nz * e.nz, l = Math.hypot(x, z);

    const hx = (x / l) * 0.7, hz = (z / l) * 0.7 + 0.3, hl = Math.hypot(hx, hz);
    const E = (y: number) => P.v(s, y, 0, hx / hl, 0, hz / hl, 1, s + P.du, y + P.dv), M = (y: number) => P.v(ms, y, mo, hx / hl, 0, hz / hl, 1, ms + P.du, y + P.dv);
    if (side > 0) P.m.q(E(y0), M(y0), M(y1), E(y1)); else P.m.q(M(y0), E(y0), E(y1), M(y1));
    if (side > 0 && y1 >= this.mass.y1 - 0.01) {
      const i = P.v(s, y1, 0, 0, -1, 0, 0.8), j = P.v(e.len, y1, 0, 0, -1, 0, 0.8), k = P.v(e.len + other.tx * e.tx * b + other.tz * e.tz * b, y1, (other.tx * e.nx + other.tz * e.nz) * b, 0, -1, 0, 0.8);
      P.m.tri(i, k, j);
    }
  }

  private skin(id: number, bay: number) { const m = this.pen.m; m.col = this.wall.c; m.surf = this.wall.s; m.style = id; m.bay = bay; this.pen.grid = true; return this.pen; }

  private job(row: Row, bay: number, y: number): Job {
    const w = row.w, st = this.st, wall = this.wall, high = y - this.model.base, ts = st.trim.s;
    const small = st.arch === 'house' || st.arch === 'shed', modern = w.mode === MODE.curtain || w.mode === MODE.ribbon || w.mode === MODE.store;
    const trim: Surf = { c: w.trim, s: ts === S.plain || (small && ts !== S.dressed) ? S.plain : panelled(ts) || (modern && panelled(wall.s)) ? S.metal : S.dressed };
    if (small && trim.s === S.dressed && boarded(wall.s)) trim.s = S.plain;
    const wood = !(w.mode === MODE.curtain || w.mode === MODE.ribbon) && (classic(st) || small || st.arch === 'storefront' || (w.trimBits & TRIM.rail) !== 0);
    const frame: Surf = { c: w.frame, s: wood || lum(w.frame) > 0.62 ? S.plain : S.metal };
    const reveal: Surf = boarded(wall.s) ? { c: w.trimBits & TRIM.surround ? w.trim : w.frame, s: S.plain } : w.trimBits & TRIM.surround ? { c: mixc(wall.c, w.trim, 0.8), s: trim.s } : { c: wall.c, s: wall.s === S.stucco_timber ? S.stucco : wall.s };
    let q = high < this.full ? 2 : high < this.coarse ? 1 : 0;
    if (this.curved || y + w.sill + w.h <= this.slot) q = Math.min(q, 1);
    if (w.splay) reveal.s = wall.s, reveal.c = wall.c;
    return { row, w, bay, wall, trim, frame, reveal, q, wood };
  }

  private span(a: number, b: number, pitch: number, off: number): [number, number] | null {
    const i = Math.round((a + off) / pitch), j = Math.round((b + off) / pitch);
    return j > i && Math.abs(i * pitch - off - a) < 0.01 && Math.abs(j * pitch - off - b) < 0.01 ? [i, j] : null;
  }

  private depth(row: Row) { return this.curved ? Math.min(0.3, row.depth) : this.fitting && this.pen.e.len > 3 ? Math.min(row.w.deep ? 0.45 : 0.25, row.depth) : this.on && !this.fitting ? row.depth : Math.min(0.15, row.depth); }

  private cells(row: Row, id: number, s0: number, s1: number, y0: number, y1: number) {
    const P = this.pen, w = row.w, bay = P.m.bay, n = Math.max(1, w.group), gap = gapOf(w);
    if (allGlass(w) || bay < w.w + 0.08 || w.w / n - 2 * gap < 0.3 || w.h < 0.3 || w.sill < 0.04 || w.floorH - w.sill - w.h < 0.04) return false;
    const I = this.span(s0, s1, bay, P.du), J = this.span(y0, y1, w.floorH, P.dv);
    if (!I || !J) return false;
    const depth = this.depth(row), hw = w.w / 2, ends = this.ends, offer = !!this.mason && !w.splay && !channelOf(w, row.depth);
    const e0 = ends && s0 < 1e-3 ? ends.bev0 : 0, e1 = ends && s1 > P.e.len - 1e-3 ? ends.bev1 : 0;
    if ((e0 || e1) && (bay - w.w) / 2 - (w.splay ?? 0) > Math.max(e0, e1) + 0.02) {
      if (e0) this.corner(ends!.n0, e0, y0, y1, -1);
      if (e1) this.corner(ends!.n1, e1, y0, y1, 1);
      this.cut0 = e0 || -Infinity; this.cut1 = e1 ? s1 - e1 : Infinity;
    }
    for (let j = J[0]; j < J[1]; j++) {
      const f = j * w.floorH - P.dv, lo = f + w.sill, hi = lo + w.h, job = this.job(row, bay, f);
      let given: Job | undefined;
      for (let i = I[0]; i < I[1]; i++) {
        const c = i * bay - P.du, mid = c + bay / 2;
        const deep = this.parts && this.others.length ? this.parts.cell(P, w, mid, lo, hi, !!this.on, () => this.room(mid - hw, mid + hw, lo, hi, depth)) : this.room(mid - hw, mid + hw, lo, hi, depth);
        if (this.fitting) this.mason?.pierced(P.e, mid, (lo + hi) / 2);
        if (deep < 0.1 || hits(this.doorsHere, mid - hw, mid + hw, lo, hi)) { this.skin(id, bay); this.face(c, c + bay, f, f + w.floorH); continue; }
        if (hits(this.signsHere, mid - hw - 0.2, mid + hw + 0.2, lo - 0.15, hi + 0.35)) P.reach = 0.04;
        const one = offer && P.reach === Infinity && !this.parts?.fitted && this.mason!.claim(P.e, mid, (lo + hi) / 2, deep, this.signs) ? (given ??= { ...job, claimed: true, row: (row.casts & CAP && this.borrow(id, true)) || row }) : job;
        if (P.m.drips) this.measure(one.row, bay, c, c + bay, f, -gap);
        if (one.claimed) this.crowns(hi + Math.min(0.22, w.floorH - w.sill - w.h - 0.05));
        this.cell(one, c, f, hash(i, j, w.seed), deep, j === J[0], j === J[1] - 1);
        P.reach = Infinity;
      }
    }
    this.cut0 = -Infinity; this.cut1 = Infinity;
    return true;
  }

  private face(a: number, b: number, y0: number, y1: number) { this.pen.front(Math.max(a, this.cut0), Math.min(b, this.cut1), y0, y1); }

  private cell(job: Job, c: number, f: number, h: number, depth: number, first: boolean, last: boolean) {
    const own = job.claimed ? undefined : ownArch(job.row);
    if (own) job = this.job(own, job.bay, f);
    const P = this.pen, { w, row, bay, q } = job, n = Math.max(1, w.group), gap = gapOf(w), gw = w.w / n;
    const g0 = c + (bay - w.w) / 2, g1 = g0 + w.w, lo = f + w.sill, hi = lo + w.h, top = f + w.floorH;
    const shaped = w.mode === MODE.arched || w.mode === MODE.pointed || w.mode === MODE.round;
    const side = (bay - w.w) / 2, below = w.sill, above = w.floorH - w.sill - w.h;
    if (w.splay) return this.splayed(job, c, f, h, depth);
    const ch = Math.min(channelOf(w, row.depth), depth * 0.5);
    const bev = q === 2 && !ch && !shaped && !job.claimed && !this.parts?.fitted && !(w.trimBits & TRIM.surround) ? Math.min(masonry(job.wall.s) ? 0.025 : 0.01, side * 0.4, below * 0.4, above * 0.4) : 0;
    this.skin(row.skin, bay);
    const wide = ch && w.trimBits & TRIM.surround ? jambRoom(side, gap) - gap : 0, p0 = g0 - wide, p1 = g1 + wide;
    if (ch) {
      this.face(c, p0, f, top); this.face(p1, c + bay, f, top);
      P.front(p0, p1, f, lo, -ch, first ? 0.8 : 0.92, 0.92); P.front(p0, p1, hi, top, -ch, 0.92, last ? 0.75 : 0.92);
      const sides = L | R | (first ? B : 0) | (last ? T : 0);
      P.paint(job.reveal).ring(p0, p1, f, top, 0, 0, -ch, true, 0.9, 0.7, sides, 0.7);
    } else { this.face(c, c + bay, f, lo - bev); this.face(c, c + bay, hi + bev, top); }
    let x = ch ? p0 : c;
    for (let k = 0; k < n; k++) {
      const a = g0 + k * gw + gap, b = a + gw - 2 * gap;
      this.skin(row.skin, bay).front(Math.max(x, this.cut0), a - bev, lo - bev, hi + bev, -ch, ch ? 0.85 : 1);
      x = b + bev;
      if (shaped) this.arched(job, a, b, lo, hi, depth, n > 1 ? Math.min(gap, 0.1) : side, above);
      else if (w.mulled) { const from = P.m.nv; this.opening(job, a, b, lo, hi, depth, bev, h, ch); mullions(P, job, from, a, b, lo, hi, depth, ch); }
      else if (this.parts?.fitted) { const o = this.parts.fit(a); this.opening(job, o?.s0 ?? a, o?.s1 ?? b, o?.y0 ?? lo, o?.y1 ?? hi, depth, bev, (h + k * 0.37) % 1, ch); }
      else this.opening(job, a, b, lo, hi, depth, bev, (h + k * 0.37) % 1, ch);
    }
    this.skin(row.skin, bay).front(x, Math.min(ch ? p1 : c + bay, this.cut1), lo - bev, hi + bev, -ch, ch ? 0.85 : 1);
    if (!ch) this.dressing(job, g0, g1, lo, hi, side, below, above, depth);
    else this.inChannel(job, g0, g1, lo, hi, below, above, depth, ch);
  }

  private splayed(job: Job, c: number, f: number, h: number, depth: number) {
    const P = this.pen, { w, row, bay } = job, n = Math.max(1, w.group), gap = gapOf(w), gw = w.w / n;
    const g0 = c + (bay - w.w) / 2, lo = f + w.sill, hi = lo + w.h, top = f + w.floorH;
    const sp = Math.min(w.splay!, (bay - w.w) / 2 - 0.02), sx = n > 1 ? Math.min(sp, gap) : sp;
    this.sheds(lo - sp, sx - gap); this.crowns(hi + sp);
    this.skin(row.skin, bay);
    this.face(c, c + bay, f, lo - sp); this.face(c, c + bay, hi + sp, top);
    let x = c;
    for (let k = 0; k < n; k++) {
      const a = g0 + k * gw + gap, b = a + gw - 2 * gap;
      this.skin(row.skin, bay); this.face(x, a - sx, lo - sp, hi + sp);
      x = b + sx;
      const deepK = Math.max(0.5, 0.85 - depth * 0.4);
      P.paint(job.reveal).ring(a - sx, b + sx, lo - sp, hi + sp, 0, sx, -depth, true, 1, deepK, L | R | B, 1, sp, sp);
      P.ring(a - sx, b + sx, lo - sp, hi + sp, 0, sx, -depth, true, 0.55, deepK * 0.5, T, 1, sp, sp);
      this.opening(job, a, b, lo, hi, depth, 0, (h + k * 0.37) % 1, 0);
      if (w.trimBits & TRIM.sill) {
        const y = lo - sp, t = Math.min(0.14, y - f);
        this.sheds(y - t, sx - gap);
        P.paint(job.wall).run(a - sx, b + sx, [[0, y - t], [0.1, y - t], [0.1, y - t + 0.09], [0, y]], true);
      }
    }
    this.skin(row.skin, bay); this.face(x, c + bay, lo - sp, hi + sp);
  }

  private hollow(from: number, a: number, b: number, hi: number, casts: number) {
    const m = this.pen.m;
    if (!m.drips || !m.drips.hollows || this.bending || this.curved) return;
    const lip = casts & TRIM.lintel ? PROUD.lintel : casts & TRIM.surround ? PROUD.casing : casts & CAP ? PROUD.cap : 0;
    m.drips.hollows.add(from, m.nv, this.pen.e, a, b, hi, lip);
  }

  private opening(job: Job, a: number, b: number, lo: number, hi: number, depth: number, bev: number, h: number, ch: number) {
    if (job.w.sashes && fillHome(this.pen, job, a, b, lo, hi, depth, bev, h, ch, (...o) => this.opening(...o))) return;
    const P = this.pen, { w, row, q } = job, g = -depth, park = w.mode === MODE.parking || isDeck(w);
    const shut = Math.max(0.55, 0.8 - depth * 0.5), full = q === 2;
    if (bev) this.skin(row.skin, job.bay).ring(a - bev, b + bev, lo - bev, hi + bev, 0, bev, -bev, true, 1, 0.95);
    const from = P.m.nv;
    if (!w.splay) P.paint(job.reveal).ring(a, b, lo, hi, ch ? -ch : -bev, 0, g, true, 0.85, shut, ALL, 0.7);
    this.hollow(from, a, b, hi, row.casts);
    const gridded = full && row.gridded;
    this.skin(gridded || (q && drawsOwn(w)) ? row.pane : q ? row.lines : row.painted, job.bay).front(a, b, lo, hi, g, 0.9, 0.7);
    if (park && this.closest && this.on && !this.fitting && !this.curved) noteDeckPane(this, P.m, P.e, w, a, b, lo, hi, depth);
    if (park) {
      if (isDeck(w)) { if (q && deckOf(w) === DECK.open && w.frameW % 64 > -1.5 && hi - lo > 1.2) P.paint(0x55585b, S.metal).front(a, b, lo + 0.32, lo + 0.38, -0.08); return; }
      if (full) { P.paint(0x6a6c6e, S.metal); for (const t of [0.3, 0.6]) P.front(a, b, lo + t, lo + t + 0.02, -0.1); }
      return;
    }
    if (!q) return;
    const W = b - a, H = hi - lo, fw = Math.min(w.frameW, W * 0.12, H * 0.12), ao = 1 - (1 - shut) * 0.4;
    const o = g + Math.min(PROUD.frame, Math.max(0.045, (depth - ch) * 0.5));
    P.paint(job.frame);
    if (full) { P.member = row.member; P.memberBay = job.bay; }
    if (w.verified && drawSplit(P, w, full, a, b, lo, hi, fw, o, g, ao)) { P.member = 0; return; }
    const cols = row.fine ? 1 : Math.max(1, Math.round(w.cols)), rows = row.fine ? 1 : Math.max(1, Math.round(w.rows));
    const transom = (w.trimBits & TRIM.transom) !== 0, home = w.room === ROOM.home;
    const hung = hungAs(w, (w.trimBits & TRIM.rail) !== 0 || (!transom && w.mode === MODE.punched && w.rows % 2 === 0 && W < 1.7 && H > W * 1.1 && (job.wood || (home && w.cols <= 2))));
    const slide = slideAs(w, !hung && !gridded && !transom && !row.fine && w.mode === MODE.punched && rows === 1 && cols === 2 && W > H * 0.9 && W < 3 && home);
    const outer = hung || slide ? fw * 0.7 : fw * 1.1, foot = w.mode === MODE.store ? outer * 1.4 : outer;
    P.frame(a, b, lo, hi, outer, o, g, ao, ALL, foot, full);
    if (full && job.wood && depth - ch > 0.18 && masonry(job.wall.s)) P.ring(a, b, lo, hi, o + 0.025, outer * 0.5, o, true, ao, ao, L | R | T);
    const x0 = a + outer, x1 = b - outer, y0 = lo + foot, y1 = hi - outer, mid = (x0 + x1) / 2, bar = Math.min(0.07, Math.max(0.05, fw * 0.95));
    if (gridded && (row.fine || hung)) muntins(P, a, W, lo, H, Math.round(w.cols), Math.round(w.rows), g + (o - g) * 0.25, ao, hung);
    if (hung) {
      const yr = (lo + hi) / 2, sw = fw * 0.8, up = o - 0.015, dn = g + (o - g) * 0.4;
      P.frame(x0, x1, yr - sw / 2, y1, sw, up, dn, ao, ALL, sw, full);
      P.quad([x0, yr - sw / 2, up, x1, yr - sw / 2, up, x1, yr - sw / 2, dn, x0, yr - sw / 2, dn], 0, -1, 0, ao * 0.5);
      P.front(x0, x0 + sw, y0, yr - sw / 2, dn, ao * 0.95, ao * 0.85); P.front(x1 - sw, x1, y0, yr - sw / 2, dn, ao * 0.95, ao * 0.85);
      P.front(x0 + sw, x1 - sw, y0, y0 + sw * 1.3, dn, ao);
      if (full) P.ring(x0 + sw, x1 - sw, y0 + sw * 1.3, yr - sw / 2, dn, 0, g, true, ao * 0.8, ao * 0.6, L | R | B);
      P.member = 0;
      if (full && job.wood && W > 0.7) P.paint(0x6b5a3c, S.metal).block(mid - 0.03, mid + 0.03, yr + sw / 2, yr + sw / 2 + 0.015, up - 0.02, up, 0, 0.9, L | R | T);
      return;
    }
    if (slide) {
      const sw = fw * 0.8, dn = g + (o - g) * 0.4;
      P.frame(mid - sw / 2, x1, y0, y1, sw, o - 0.012, dn, ao, ALL, sw, full);
      P.quad([mid - sw / 2, y0, o - 0.012, mid - sw / 2, y1, o - 0.012, mid - sw / 2, y1, dn, mid - sw / 2, y0, dn], -1, 0, 0, ao * 0.6);
      P.frame(x0, mid + sw / 2, y0, y1, sw, dn, g, ao * 0.93, ALL, sw, full);
      P.member = 0;
      return;
    }
    const ty = transom ? hi - Math.min(H * 0.25, 0.6) : Infinity, zo = o - 0.01;
    for (let i = 1; i < cols; i++) P.post(a + (W * i) / cols, bar, y0, y1, zo, g, ao, !full);
    for (let i = 1; i < rows; i++) P.rail(lo + (H * i) / rows, bar, x0, x1, zo - 0.005, g, ao, !full);
    if (transom) P.rail(ty, Math.max(0.06, fw * 1.2), x0, x1, zo - 0.008, g, ao, !full);
    if (full && !row.fine && !job.wood && rows === 1 && w.mode === MODE.punched && cols > 1 && W / cols > 0.55 && h < 0.75) {
      const k = Math.floor(h * 97) % cols, p = k ? a + (W * k) / cols + bar / 2 : x0, r = k < cols - 1 ? a + (W * (k + 1)) / cols - bar / 2 : x1, t = Math.min(y1, ty - 0.04);
      if (t - y0 > 0.6 && t - y0 < 2.6) P.frame(p, r, y0, t, 0.035, g + 0.022, g, ao * 0.92);
    }
    P.member = 0;
  }

  private arched(job: Job, a: number, b: number, lo: number, hi: number, depth: number, side: number, above: number) {
    const P = this.pen, { w, row, q } = job, H = hi - lo, hw = (b - a) / 2, cx = a + hw, cy = (lo + hi) / 2, g = -depth;
    const seg = Math.min(q === 2 ? 28 : 16, Math.max(q === 2 ? 14 : 10, Math.round(hw * (q === 2 ? 6 : 3)) * 2)), shut = Math.max(0.55, 0.8 - depth * 0.5), sur = !job.claimed && (w.trimBits & TRIM.surround) !== 0;
    if (sur) this.mason?.strays?.cased(P.m, P.e, row.skin, job.bay, lo, Math.min(0.2, Math.max(0.08, side), Math.max(0.06, above - 0.02)));
    let out: Sec[];
    let headAt: (x: number) => number;
    const head: Sec[] = [];
    if (w.mode === MODE.round) {
      const N = 16;
      out = Array.from({ length: N }, (_, i): Sec => { const t = ((i + 0.5) / N) * Math.PI * 2; return [cx + Math.cos(t) * hw, cy + Math.sin(t) * (H / 2)]; });
      const box = out.map(([x, y]): Sec => { const dx = (x - cx) / hw, dy = (y - cy) / (H / 2), k = 1 / Math.max(Math.abs(dx), Math.abs(dy)); return [cx + dx * k * hw, cy + (dy * k * H) / 2]; });
      for (let i = 0; i < 4; i++) { const k = i * (N / 4) + N / 8; box[k - 1] = box[k] = [i === 0 || i === 3 ? b : a, i < 2 ? hi : lo]; }
      this.skin(row.skin, job.bay);
      for (let i = 0; i < N; i++) {
        const j = (i + 1) % N, V = (p: Sec) => P.v(p[0], p[1], 0, 0, 0, 1), i0 = V(box[i]);
        if (box[i] === box[j]) P.m.tri(i0, V(out[j]), V(out[i]));
        else P.m.q(i0, V(box[j]), V(out[j]), V(out[i]));
      }
      headAt = (x) => cy + (H / 2) * Math.sqrt(Math.max(0, 1 - ((x - cx) / hw) ** 2));
    } else {
      let spring: number;
      if (w.mode === MODE.arched) {
        const rise = archRise(w, hw), Rr = (hw * hw + rise * rise) / (2 * rise), A = Math.asin(Math.min(1, hw / Rr));
        spring = hi - rise;
        for (let i = 0; i <= seg; i++) { const t = A - (2 * A * i) / seg; head.push([cx + Math.sin(t) * Rr, hi - Rr + Math.cos(t) * Rr]); }
        headAt = (x) => hi - Rr + Math.sqrt(Math.max(0, Rr * Rr - (x - cx) ** 2));
      } else {
        const Rr = hw * 1.7, A = Math.acos((Rr - hw) / Rr), half = seg / 2;
        spring = Math.max(hi - hw * 1.55, cy);
        const k = (hi - spring) / (Math.sin(A) * Rr);
        for (let i = 0; i <= seg; i++) { const t = (A * (i <= half ? i : seg - i)) / half, x = Math.cos(t) * Rr - (Rr - hw); head.push([i <= half ? cx + x : cx - x, spring + Math.sin(t) * Rr * k]); }
        headAt = (x) => spring + Math.sqrt(Math.max(0, Rr * Rr - (Math.abs(x - cx) + Rr - hw) ** 2)) * k;
      }
      head[0] = [b, spring]; head[seg] = [a, spring];
      head[seg / 2] = [cx, hi];
      this.skin(row.skin, job.bay);
      const fan = (from: number, to: number, c: Sec) => { const i0 = P.v(c[0], c[1], 0, 0, 0, 1); for (let i = from; i <= to; i++) P.v(head[i][0], head[i][1], 0, 0, 0, 1); for (let i = 1; i <= to - from; i++) P.m.tri(i0, i0 + i + 1, i0 + i); };
      fan(0, seg / 2, [b, hi]); fan(seg / 2, seg, [a, hi]);
      out = [[a, lo], [b, lo], ...head];
    }
    P.paint(job.reveal).loop(out, 0, out, g, true, 0.85, shut);
    const gridded = q === 2 && row.gridded;
    this.skin(gridded ? row.pane : q ? row.lines : row.painted, job.bay).poly(out, g, 0.8);
    if (q && !isDeck(w)) {
      const W = b - a, fw = Math.min(w.frameW * 1.1, hw * 0.25), o = g + 0.06, ao = 0.85, inner = inset(out, fw);
      P.paint(job.frame).loop(out, o, inner, o, true, ao, ao);
      if (q === 2) P.loop(inner, o, inner, g, true, ao * 0.8, ao * 0.55);
      const divided = !row.fine || gridded, cols = divided ? Math.round(w.cols) : 1, rows = divided ? Math.round(w.rows) : 1, bar = gridded ? muntin(W / cols, H / rows) : Math.max(0.05, fw * 0.9);
      const half = (y: number) => { let x = 0; for (let i = 24; i > 0; i--) if (headAt(cx + (hw * i) / 24) > y) { x = (hw * i) / 24; break; } return x; };
      if (w.mode === MODE.round) {
        const t = bar / 2, ry = (H / 2) * 0.97;
        for (let i = 1; i < cols; i++) { const x = a + (W * i) / cols, y = ry * Math.sqrt(Math.max(0, 1 - ((x - cx) / hw) ** 2)); P.front(x - t, x + t, cy - y, cy + y, g + 0.03, ao); }
        for (let i = 1; i < rows; i++) { const y = lo + (H * i) / rows, x = hw * 0.97 * Math.sqrt(Math.max(0, 1 - ((y - cy) / (H / 2)) ** 2)); P.front(cx - x, cx + x, y - t, y + t, g + 0.028, ao); }
      } else {
        for (let i = 1; i < cols; i++) { const x = a + (W * i) / cols; P.post(x, bar, lo + fw, headAt(x) - fw * 0.5, g + 0.035, g, ao, true); }
        for (let i = 1; i < rows; i++) { const y = lo + (H * i) / rows, x = half(y + 0.05) - fw * 0.5; if (x > 0.05) P.rail(y, bar, cx - x, cx + x, g + 0.03, g, ao, true); }
        if (w.trimBits & TRIM.transom) { const y = hi - Math.min(H * 0.25, 0.6), x = half(y + 0.05); P.rail(y, 0.06, cx - x, cx + x, g + 0.04, g, ao, true); }
      }
    }
    if (sur) {
      const wd = w.mode === MODE.round ? Math.min(0.2, hw * 0.25) : Math.min(0.2, Math.max(0.08, side), Math.max(0.06, above - 0.02)), d = PROUD.casing;
      const closed = w.mode === MODE.round || !(w.trimBits & TRIM.sill);
      const path = closed ? out : [out[1], ...head, out[0]], far = inset(path, -wd, closed), lip = q === 2 ? inset(path, -wd + 0.012, closed) : far;
      if (closed) this.sheds(lo - wd, wd - (w.group > 1 ? 0.12 : 0));
      this.crowns(hi + wd);
      P.paint(job.trim);
      P.loop(path, d, lip, d, false, 1, 1, closed, false);
      P.loop(path, d, path, 0, true, 0.9, 0.8, closed);
      P.loop(far, q === 2 ? d - 0.012 : d, far, 0, false, 0.95, 0.72, closed);
      if (q === 2) P.loop(lip, d, far, d - 0.012, false, 1, 1, closed);
      if (!closed) for (const i of [0, path.length - 1]) P.quad([path[i][0], lo, 0, far[i][0], lo, 0, far[i][0], lo, d, path[i][0], lo, d], 0, -1, 0, 0.7);
    }
  }

  private dressing(job: Job, g0: number, g1: number, lo: number, hi: number, side: number, below: number, above: number, depth: number) {
    const P = this.pen, { w, q, trim } = job, bits = job.claimed && w.trimBits & TRIM.surround && w.mode !== MODE.round ? w.trimBits | TRIM.sill : w.trimBits, g = -depth + 0.04, st = this.st;
    const wood = trim.s === S.plain || trim.s === S.metal, square = w.mode === MODE.punched || w.mode === MODE.store || w.mode === MODE.curtain;
    const cheap = q < 2, n = Math.max(1, w.group), gw = w.w / n, gp = n > 1 ? 0.12 : 0;
    const light = (k: number) => [g0 + k * gw + gp, g0 + (k + 1) * gw - gp];
    P.paint(w.dressed && isBrick(job.wall.s) && dressOf(w)?.head.includes('r') ? job.wall : trim);
    if (bits & TRIM.sill) {
      const t = Math.min(PROUD.sillH, below - 0.01), over = Math.min(0.09, side), d = PROUD.sill, a = g0 - over, b = g1 + over;
      if (t > 0.02) {
        this.sheds(lo - t, over);
        if (cheap) P.block(a, b, lo - t, lo + 0.01, 0, d, 0);
        else {
          P.run(a, b, [[0, lo - t], [d - 0.012, lo - t], [d, lo - t + 0.012], [d, lo - 0.015], [d - 0.016, lo], [0, lo + 0.015]]);
          for (let k = 0; k < n; k++) { const [x0, x1] = light(k), from = P.m.nv; P.quad([x0, lo + 0.015, 0, x1, lo + 0.015, 0, x1, lo + 0.04, g, x0, lo + 0.04, g], 0, 1, 0, 1, 0.6); this.hollow(from, x0, x1, hi, job.row.casts); }
        }
      }
    } else if (q === 2 && w.mode === MODE.punched && below > 0.12 && !(bits & TRIM.surround) && (this.generic || !job.wood)) {
      const brick = isBrick(job.wall.s);
      P.paint(brick ? { c: shade(job.wall.c, 0.94), s: job.wall.s } : job.frame);
      for (let k = 0; k < n; k++) {
        const [x0, x1] = light(k), t = brick ? 0.09 : 0.03;
        this.sheds(lo - t, -gp);
        P.run(x0, x1, [[0, lo - t], [0.035, lo - t], [0.035, lo - 0.012], [g, lo + 0.025]], true);
      }
      P.paint(trim);
    }
    if (!job.claimed && job.row.casts & CAP) this.caps(job, hi, 0, light);
    P.paint(trim);
    const lh = Math.min(PROUD.lintelH, above - 0.04);
    if (!job.claimed && bits & TRIM.lintel && lh > 0.05) {
      this.crowns(hi + lh);
      const over = Math.min(0.12, side), a = g0 - over, b = g1 + over, d = PROUD.lintel;
      if (q === 2 && lh > 0.16 && trim.s === S.dressed && st.arch === 'classical') {
        const e = Math.min(0.02, side - over);
        P.block(a, b, hi, hi + lh - 0.06, 0, d - 0.015, 0.008, 1, L | R | B);
        P.run(a - e, b + e, [[0, hi + lh - 0.06], [d, hi + lh - 0.05], [d + 0.02, hi + lh - 0.02], [d + 0.02, hi + lh], [0, hi + lh + 0.015]]);
      } else if (q === 2) {
        P.run(a, b, [[0, hi], [d - 0.008, hi], [d, hi + 0.008], [d, hi + lh - 0.02], [d - 0.01, hi + lh - 0.005], [0, hi + lh + 0.012]]);
      } else P.block(a, b, hi, hi + lh, 0, d, 0);
    }
    if (!job.claimed && bits & TRIM.surround && square) this.casing(job, g0, g1, lo, hi, side, below, above, 0);
    if (!job.claimed && bits & TRIM.keystone && q) for (let k = 0; k < n; k++) this.keystone(g0 + (k + 0.5) * gw, hi, Math.min(0.27, above - 0.04), bits & TRIM.surround ? PROUD.casing + 0.04 : bits & TRIM.lintel ? PROUD.lintel + 0.03 : 0.05);
    if (bits & TRIM.shutters) this.shutters(job, g0, g1, lo, hi, side);
    if (w.mode === MODE.store) {
      const acc = w.accent, sf = classic(st) || st.arch === 'storefront' ? S.plain : S.metal;
      P.paint(acc, sf);
      if (below > 0.2) P.block(g0, g1, lo - 0.06, lo, 0, 0.05, cheap ? 0 : 0.01);
      const y1 = hi + Math.min(above - 0.15, BAND_GAP + BAND_MOST);
      if (y1 - hi > 0.35) { P.paint(shade(acc, 0.8), sf); P.block(g0 - 0.03, g1 + 0.03, y1, y1 + 0.06, 0, 0.05, cheap ? 0 : 0.01); P.block(g0, g1, hi, hi + 0.1, 0, 0.03, 0, 1, B); }
    }
    if (w.band > 0.06) { const y = lo - below; P.paint(trim).block(Math.max(g0 - side, this.cut0), Math.min(g1 + side, this.cut1), y, y + Math.min(w.band, below), 0, 0.02, 0, 1, q && this.near ? B | T : 0); }
  }

  private keystone(x: number, hi: number, t: number, d: number, o = 0) {
    if (t < 0.08) return;
    const P = this.pen, y0 = hi - 0.04, y1 = hi + t, b = 0.07, u = 0.07 + (y1 - y0) * 0.18;
    const F: Sec[] = [[x - b, y0], [x + b, y0], [x + u, y1], [x - u, y1]], I = inset(F, 0.012);
    P.poly(I, o + d); P.loop(I, o + d, F, o + d - 0.012, false, 1, 1, true, false); P.loop(F, o + d - 0.012, F, o, false, 0.95, 0.75, true, false);
  }

  private casing(job: Job, g0: number, g1: number, lo: number, hi: number, side: number, below: number, above: number, o: number) {
    const P = this.pen, { w, q } = job, n = Math.max(1, w.group), gw = w.w / n, gp = n > 1 ? 0.12 : 0, bits = w.trimBits;
    const slim = job.trim.s === S.plain || job.trim.s === S.metal, top = Math.min(0.11, above - 0.01), d = o + PROUD.casing, bv = q < 2 ? 0 : 0.01;
    const sw = o ? jambRoom(side, gp) : Math.min(0.11, side), mid = o ? 0.11 : sw;
    for (let k = 0; k < n; k++) {
      const x0 = g0 + k * gw + gp, x1 = x0 + gw - 2 * gp, l = k ? mid : sw, r = k < n - 1 ? mid : sw;
      P.block(x0 - l, x0, lo, hi, o, d, o && !k ? 0 : bv, 1, o && !k ? R : L | R);
      P.block(x1, x1 + r, lo, hi, o, d, o && k === n - 1 ? 0 : bv, 1, o && k === n - 1 ? L : L | R);
    }
    const a = g0 + gp - sw, b = g1 - gp + sw, foot = lo - Math.min(o ? 0.1 : 0.08, below - 0.01), ends = o ? B | T : ALL;
    P.block(a, b, hi, hi + top, o, d, o ? 0 : bv, 1, bits & TRIM.lintel ? ends & ~T : ends);
    this.crowns(hi + top);
    if (slim && q === 2 && !o && !(bits & TRIM.lintel) && above > top + 0.05) { const e = Math.min(side, sw + 0.015) - gp; P.run(g0 - e, g1 + e, [[0, hi + top], [d + 0.02, hi + top + 0.012], [d + 0.02, hi + top + 0.03], [0, hi + top + 0.045]]); }
    if (!(bits & TRIM.sill)) { P.block(a, b, foot, lo, o, d, o ? 0 : bv, 1, ends); this.sheds(foot, sw - gp); }
  }

  private caps(job: Job, hi: number, o: number, light: (k: number) => number[]) {
    const P = this.pen, n = Math.max(1, job.w.group), d = o + PROUD.cap, t = PROUD.capH, s = job.wall.s;
    this.crowns(hi + t);
    P.paint(job.wood ? job.trim : !this.generic && isBrick(s) && !o ? { c: shade(job.wall.c, 0.92), s } : job.frame);
    for (let k = 0; k < n; k++) {
      const [x0, x1] = light(k), a = x0 - PROUD.capOver, b = x1 + PROUD.capOver;
      if (job.q === 2) P.run(a, b, [[o, hi], [d, hi], [d, hi + t * 0.6], [o, hi + t]]);
      else P.block(a, b, hi, hi + t, o, d, 0, 1, B | T);
    }
  }

  private shutters(job: Job, g0: number, g1: number, lo: number, hi: number, side: number) {
    const P = this.pen, sw = Math.min((g1 - g0) * 0.45, 0.5, side - 0.15), d = PROUD.shutter;
    if (sw < 0.03) return;
    for (const a of [g0 - 0.11 - sw, g1 + 0.11]) {
      const b = a + sw;
      P.paint(job.w.shutter);
      if (job.q < 2 || sw < 0.2) { P.block(a, b, lo, hi, 0, d, 0); continue; }
      const st = 0.055, mid = (lo + hi) / 2;
      P.block(a, a + st, lo, hi, 0, d, 0); P.block(b - st, b, lo, hi, 0, d, 0);
      for (const [y0, y1] of [[lo, lo + 0.08], [mid - 0.04, mid + 0.04], [hi - 0.08, hi]]) P.block(a + st, b - st, y0, y1, 0, d, 0, 1, B | T);
      for (const [y0, y1] of [[lo + 0.08, mid - 0.04], [mid + 0.04, hi - 0.08]]) {
        const k = Math.max(2, Math.round((y1 - y0) / 0.065)), dy = (y1 - y0) / k;
        for (let i = 0; i < k; i++) {
          const y = y0 + i * dy, x0 = a + st, x1 = b - st;
          P.quad([x0, y, d - 0.006, x1, y, d - 0.006, x1, y + dy * 1.1, 0.015, x0, y + dy * 1.1, 0.015], 0, 0.5, 1, 1, 0.45);
          P.quad([x1, y, d - 0.006, x0, y, d - 0.006, x0, y + dy * 0.1, 0.015, x1, y + dy * 0.1, 0.015], 0, -1, 0, 0.6);
        }
      }
    }
  }

  private inChannel(job: Job, g0: number, g1: number, lo: number, hi: number, below: number, above: number, depth: number, ch: number) {
    const P = this.pen, w = job.w, bits = w.trimBits, o = -ch, lh = Math.min(PROUD.lintelH, above - 0.04), t = Math.min(PROUD.sillH, below - 0.01);
    const n = Math.max(1, w.group), gw = w.w / n, inset = n > 1 ? 0.12 : PROUD.capOver;
    if (job.row.casts & CAP) this.caps(job, hi, o, (k) => [g0 + k * gw + inset, g0 + (k + 1) * gw - inset]);
    P.paint(job.trim);
    const side = (job.bay - w.w) / 2, cased = (bits & TRIM.surround) !== 0, gp = n > 1 ? 0.12 : 0, wide = cased ? jambRoom(side, gp) - gp : 0, c0 = g0 - wide, c1 = g1 + wide;
    if (cased) this.casing(job, g0, g1, lo, hi, side, below, above, o);
    if (bits & TRIM.sill && t > 0.02) this.sheds(lo - t, wide);
    if (bits & TRIM.lintel && lh > 0.05) this.crowns(hi + lh);
    if (bits & TRIM.sill && t > 0.02) P.run(c0, c1, [[o, lo - t], [o + PROUD.sill, lo - t], [o + PROUD.sill, lo - 0.01], [cased ? o : -depth + 0.05, lo + 0.03]], cased);
    if (bits & TRIM.lintel && lh > 0.05) P.block(c0, c1, hi, hi + lh, o, o + PROUD.lintel, 0, 0.95, B | T);
    if (bits & TRIM.keystone && n <= 1) this.keystone((g0 + g1) / 2, hi, Math.min(0.32, above - 0.04), 0.08, o);
    if (bits & TRIM.shutters) this.shutters(job, g0, g1, lo, hi, side);
  }

  private strip(row: Row, s0: number, s1: number, y0: number, y1: number): boolean {
    const P = this.pen, w = row.w, bay = P.m.bay, J = this.span(y0, y1, w.floorH, P.dv), glassWall = allGlass(w);
    const capped = glassWall && this.job(row, bay, y0).q > 0 && this.st.arch !== 'greenhouse';
    const g = glassWall ? 0 : -this.room(s0, s1, y0, y1, this.depth(row));
    if (!J || (glassWall ? !capped : g > -0.1 || w.sill < 0.04 || w.floorH - w.sill - w.h < 0.04)) return false;
    const fw = w.frameW, cols = Math.max(1, Math.round(w.cols)), rows = Math.max(1, Math.round(w.rows)), pitch = bay / cols;
    const posts: number[] = [];
    for (let i = Math.floor((s0 + P.du) / pitch) + 1; ; i++) { const x = i * pitch - P.du; if (x > s1 - 0.1) break; if (x > s0 + 0.1) posts.push(x); }
    const bars = (lo: number, x0: number, x1: number, o: number, z: number, ao: number, cheap: boolean, wd: number) => {
      for (const x of posts) P.post(x, wd, lo, lo + w.h, o, z, ao, cheap);
      for (let i = 1; i < rows; i++) P.rail(lo + (w.h * i) / rows, wd * 0.9, x0, x1, o * 0.8 + z * 0.2, z, ao, cheap);
    };
    if (capped) {
      this.skin(row.pane, bay).front(s0, s1, y0, y1);
      const job = this.job(row, bay, y0), cheap = job.q < 2, wd = Math.max(0.055, fw * 1.4), out = 0.06;
      P.paint(job.frame);
      for (const x of [s0 + wd / 2, ...posts, s1 - wd / 2]) for (const [p, t] of this.clearOf(x, y0, y1, true)) P.post(x, wd, p, t, out, 0, 1, cheap);
      for (let j = J[0]; j < J[1]; j++) {
        const lo = j * w.floorH - P.dv + w.sill;
        for (let i = 0; i <= rows; i++) { const y = lo + (w.h * i) / rows; for (const [p, t] of this.clearOf(y, s0, s1, false)) P.rail(y, wd, p, t, out * 0.7, 0, 1, cheap); }
      }
      return true;
    }
    if (!this.curved) [s0, s1] = cornerPiers(this.skin(row.skin, bay), this.mass, this.d, this.on, s0, s1, y0, y1, -g, posts, (x) => (this.carves(x) ? depthOf(x) : 0));
    for (let j = J[0]; j < J[1]; j++) {
      const f = j * w.floorH - P.dv, lo = f + w.sill, hi = lo + w.h, job = this.job(row, bay, f), ao = 0.86;
      this.skin(row.skin, bay).front(s0, s1, f, lo);
      P.front(s0, s1, hi, f + w.floorH);
      const from = P.m.nv;
      P.paint(job.reveal).ring(s0, s1, lo, hi, 0, 0, g, true, 0.85, 0.62, ALL, 0.7);
      this.hollow(from, s0, s1, hi, row.casts);
      this.skin(job.q ? row.pane : row.painted, bay).front(s0, s1, lo, hi, g, 0.8, 0.6);
      if (job.q) {
        const cheap = job.q < 2, o = g + 0.07;
        P.paint(job.frame); P.member = cheap ? 0 : row.member; P.memberBay = bay;
        P.frame(s0, s1, lo, hi, fw, o, g, ao, ALL, fw, !cheap);
        bars(lo, s0 + fw, s1 - fw, o - 0.01, g, ao, cheap, Math.max(0.055, fw));
        if (w.trimBits & TRIM.transom) P.rail(hi - Math.min(w.h * 0.25, 0.6), Math.max(0.06, fw * 1.2), s0 + fw, s1 - fw, o - 0.02, g, ao, cheap);
        P.member = 0;
      }
      P.paint(job.trim);
      if (hits(this.signsHere, s0, s1, lo - 0.15, hi + 0.3)) P.reach = 0.04;
      const t = Math.min(PROUD.sillH, w.sill - 0.01), lh = Math.min(PROUD.lintelH, w.floorH - w.sill - w.h - 0.04);
      if (P.m.drips) { this.measure(row, bay, s0, s1, f); if (w.trimBits & TRIM.sill) this.sheds(lo - t, 0); if (w.trimBits & TRIM.lintel && lh > 0.05) this.crowns(hi + lh); }
      if (w.trimBits & TRIM.sill) P.run(s0, s1, [[0, lo - t], [PROUD.sill, lo - t], [PROUD.sill, lo - 0.01], [g + 0.05, lo + 0.025]]);
      if (w.trimBits & TRIM.lintel && lh > 0.05) P.block(s0, s1, hi, hi + lh, 0, PROUD.lintel, 0);
      if (w.band > 0.06) P.block(s0, s1, f, f + Math.min(w.band, w.sill), 0, 0.02, 0, 1, this.near ? B | T : 0);
      P.reach = Infinity;
    }
    return true;
  }

  private clearOf(at: number, a: number, b: number, up: boolean): [number, number][] {
    if (!this.signsHere.length) return [[a, b]];
    const over = this.signsHere.filter((z) => (up ? at > z.s0 && at < z.s1 : at > z.y0 && at < z.y1)).map((z): [number, number] => (up ? [z.y0, z.y1] : [z.s0, z.s1]));
    return over.length ? outside(a, b, union(over)) : [[a, b]];
  }

  relief(m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, d: number) {
    if (!this.near || m.style || d < 0.03 || Math.min(s1 - s0, y1 - y0) < 0.1) return false;
    const bev = Math.min(0.02, d * 0.25, Math.min(s1 - s0, y1 - y0) * 0.12);
    this.pen.on(m, e).block(s0, s1, y0, y1, 0, d, bev);
    return true;
  }
  ebox(m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, open: number) {
    if (!this.near || m.style || !(s1 - s0 > 0.12 && y1 - y0 > 0.08 && o1 - o0 > 0.08) || e.nx * e.tz - e.nz * e.tx > 0) return false;
    const P = this.pen.on(m, e), bev = Math.min(0.02, Math.min(s1 - s0, y1 - y0, o1 - o0) * 0.12), free = o0 > 0.02;
    P.block(s0, s1, y0, y1, o0, o1, bev, 1, L | R | (open & 1 ? 0 : B) | (open & 2 ? 0 : T), free ? 0.9 : 0.72);
    if (free) P.quad([s0, y0, o0, s1, y0, o0, s1, y1, o0, s0, y1, o0], 0, 0, -1, 0.8);
    return true;
  }

  mould(m: MeshBuf, r: Ring, sec: number[][], skip: (i: number) => boolean, gaps?: (i: number) => [number, number][] | undefined) {
    const rings = sec.map(([o]) => (o ? offsetRing(r, o) : r)), n = r.length, K = sec.length - 1;
    const dir = sec.slice(0, K).map(([o, y], k) => { const a = sec[k + 1][1] - y, b = o - sec[k + 1][0], l = Math.hypot(a, b) || 1; return [a / l, b / l]; });
    const soft = (k: number, j: number) => { const p = dir[k], q = dir[j]; if (!q || !sec[Math.max(k, j)][3]) return p; const x = p[0] + q[0], y = p[1] + q[1], l = Math.hypot(x, y) || 1; return [x / l, y / l]; };
    let along = 0;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, dx = r[j][0] - r[i][0], dz = r[j][1] - r[i][1], len = Math.hypot(dx, dz) || 1e-9, tx = dx / len, tz = dz / len, base = along;
      along += len;
      if (skip(i)) continue;
      const spans: [number, number][] = [];
      let t = 0;
      for (const [a, b] of [...(gaps?.(i) ?? [])].sort((p, q) => p[0] - q[0])) { if (a > t + 1e-4) spans.push([t, a]); t = Math.max(t, b); }
      if (t < 1 - 1e-4) spans.push([t, 1]);
      for (const [a, b] of spans) {
        let run = 0;
        const X = (k: number, u: number) => rings[k][i][0] + (rings[k][j][0] - rings[k][i][0]) * u, Z = (k: number, u: number) => rings[k][i][1] + (rings[k][j][1] - rings[k][i][1]) * u;
        for (let k = 0; k < K; k++) {
          const l = Math.hypot(sec[k + 1][0] - sec[k][0], sec[k + 1][1] - sec[k][1]);
          if (l < 1e-5) continue;
          const V = (kk: number, u: number, [o, y]: number[], v: number) => { const s = aoLen((sec[kk][2] ?? 1) * (dir[k][1] < -0.5 ? 0.85 : 1)); return m.v(X(kk, u), sec[kk][1], Z(kk, u), -tz * o * s, y * s, tx * o * s, base + u * len, v); };
          const p = soft(k, k - 1), q = soft(k, k + 1), v = sec[0][1] + run;
          m.q(V(k, a, p, v), V(k, b, p, v), V(k + 1, b, q, v + l), V(k + 1, a, q, v + l));
          run += l;
        }

        const end = (u: number, s: number) => {
          const i0 = m.nv, v = (x: number, z: number, o: number, y: number) => m.v(x, y, z, tx * s * 0.9, 0, tz * s * 0.9, o, y);
          const c = v((X(0, u) + X(K, u)) / 2, (Z(0, u) + Z(K, u)) / 2, Math.max(0, Math.min(sec[0][0], sec[K][0])), (sec[0][1] + sec[K][1]) / 2);
          sec.forEach(([o, y], k) => v(X(k, u), Z(k, u), o, y));
          for (let k = 0; k < K; k++) if (s < 0) m.tri(c, i0 + 1 + k, i0 + 2 + k); else m.tri(c, i0 + 2 + k, i0 + 1 + k);
        };
        if (a > 0 || skip((i + n - 1) % n)) end(a, -1);
        if (b < 1 || skip(j)) end(b, 1);
      }
    }
  }

  sweep(m: MeshBuf, r: Ring, prof: Sec[], skip?: (i: number) => boolean, gaps?: (i: number) => [number, number][] | undefined) {
    const sec: number[][] = [];
    prof.forEach(([o, y], i) => {
      const p = prof[i - 1], q = prof[i + 1], ao = o <= 0.001 ? 0.65 : 1;
      if (p && q && this.near) {
        const a = [p[0] - o, p[1] - y], b = [q[0] - o, q[1] - y], la = Math.hypot(a[0], a[1]), lb = Math.hypot(b[0], b[1]);
        if (a[1] * b[0] - a[0] * b[1] > 0.5 * la * lb && Math.min(la, lb) > 0.03) { const k = Math.min(0.012, la / 3, lb / 3); sec.push([o + (a[0] / la) * k, y + (a[1] / la) * k, ao], [o + (b[0] / lb) * k, y + (b[1] / lb) * k, ao]); return; }
      }
      sec.push([o, y, ao]);
    });
    this.mould(m, r, sec, skip ?? (() => false), gaps);
  }

  cornice(m: MeshBuf, r: Ring, ri: number, k: number, y: number, skip: (i: number) => boolean, gaps: (i: number) => [number, number][], h = k * 1.5) {
    const bricks = isBrick(m.surf);
    const st = this.d.style, b = y - h, at = (o: number, t: number, ao = 1, sm = 0) => [o * k, b + t * h, ao, sm];
    const cap = [[0, y + 0.05, 0.95]];
    let sec: number[][], orn: '' | 'dentil' | 'modillion' = '';
    const v = this.model.seed % 3;
    if (k < 0.25) sec = [at(0, 0, 0.6), at(0.3, 0, 0.75), at(0.3, 0.3, 0.9), at(0.7, 0.45, 0.8), at(1, 0.5, 0.85), at(1, 1), ...cap];
    else if (st.arch === 'gothic' || bricks) {
      sec = [at(0, 0, 0.6), at(0.18, 0.08, 0.8), at(0.18, 0.3), at(0.4, 0.38, 0.75), at(0.4, 0.55), at(0.65, 0.63, 0.75), at(0.65, 0.78), at(0.95, 0.84, 0.8), [k, b + h * 0.86, 1], at(1, 1), ...cap];
    } else {
      sec = [at(0, 0, 0.6), at(0.1, 0.02, 0.8), at(0.13, 0.05, 1, 1), at(0.1, 0.08), at(0.08, 0.09, 0.85), at(0.08, 0.42, 0.7),
        at(0.12, 0.43, 0.65), at(0.2, 0.47, 0.7, 1), at(0.25, 0.53, 0.75, 1), at(0.27, 0.58, 0.7), at(0.3, 0.6, 0.6),
        at(0.78, 0.62, 0.75), at(0.81, 0.62, 0.8), at(0.84, 0.64), at(0.84, 0.8), at(0.87, 0.81, 0.9),
        at(0.89, 0.86, 0.95, 1), at(0.94, 0.9, 1, 1), at(0.98, 0.94, 1, 1), at(1, 0.97), at(1, 1), ...cap];
      if (!st.feat.has('brackets') && this.near) orn = classic(st) ? (st.arch === 'classical' || v === 0 ? 'modillion' : 'dentil') : st.arch === 'storefront' && this.model.seed % 4 < 2 ? 'dentil' : '';
    }
    if (!this.near && sec.length > 12) sec = [sec[0], sec[2], sec[5], sec[9], sec[12], sec[14], sec[18], sec[sec.length - 2], sec[sec.length - 1]].map(([o, yy, ao]) => [o, yy, ao]);
    this.mould(m, r, sec, skip, gaps);
    if (!orn) return;
    const P = this.pen, ws = this.d.walls.filter((w) => w.ring === ri), mod = orn === 'modillion', step = mod ? 0.6 : 0.26, hw = mod ? 0.08 : 0.065;
    ws.forEach((w, i) => {
      const e = w.e, len = e.len;
      if (skip(i) || len < 1.5 || w.arc) return;
      const open = gaps(i) ?? [], count = Math.floor((len - 0.5) / step), s0 = (len - (count - 1) * step) / 2;
      P.on(m, e);
      for (let c = 0; c < count; c++) {
        const s = s0 + c * step;
        if (open.some(([p, q]) => s > p * len - 0.1 && s < q * len + 0.1)) continue;
        if (mod) P.run(s - hw, s + hw, [[0.08 * k, b + 0.36 * h], [0.22 * k, b + 0.38 * h], [0.4 * k, b + 0.5 * h], [0.72 * k, b + 0.53 * h], [0.74 * k, b + 0.62 * h], [0.08 * k, b + 0.62 * h]], true, 0.8);
        else P.block(s - hw, s + hw, b + 0.42 * h, b + 0.61 * h, 0.08 * k, 0.4 * k, 0, 0.82, L | R | B, 0.7);
      }
    });
  }
}
