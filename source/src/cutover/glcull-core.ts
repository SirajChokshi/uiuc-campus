import { Depth } from './glcull-depth.ts';
import { UF, UI, passOf, type Part, type Shape, type Static } from './glcull-prep.ts';
import { CLASSES, GIVE, bandAt, realAt, type ClassCfg, type Cls, type CullCfg } from './glcull-tiers.ts';

const CHUNK = 256;
const SHOWN = 0, SHADE = 1, OFF = 2, MIXED = 3, FAR = 1e8;
type Arr = Float32Array | Int32Array | Uint32Array;
const grow = <T extends Arr>(a: T, n: number): T => {
  if (n <= a.length) return a;
  const b = new (a.constructor as new (n: number) => T)(Math.max(n, a.length * 2)); b.set(a); return b;
};
const spread = (v: number) => { v &= 8191; v = (v | (v << 8)) & 0x00ff00ff; v = (v | (v << 4)) & 0x0f0f0f0f; v = (v | (v << 2)) & 0x33333333; return (v | (v << 1)) & 0x55555555; };
const clsIndex = (c: Cls) => Math.max(0, CLASSES.indexOf(c));

function side(p: Float64Array, x: number, y: number, z: number, a: number, b: number, c: number) {
  let r = 2;
  for (let i = 0; i < 24; i += 4) {
    const nx = p[i], ny = p[i + 1], nz = p[i + 2];
    const d = nx * x + ny * y + nz * z + p[i + 3], e = (nx < 0 ? -nx : nx) * a + (ny < 0 ? -ny : ny) * b + (nz < 0 ? -nz : nz) * c;
    if (d < -e) return 0;
    if (d < e) r = 1;
  }
  return r;
}
function sees(p: Float64Array, x: number, y: number, z: number, a: number, b: number, c: number) {
  for (let i = 0; i < 24; i += 4) {
    const nx = p[i], ny = p[i + 1], nz = p[i + 2];
    if (nx * x + ny * y + nz * z + p[i + 3] < -((nx < 0 ? -nx : nx) * a + (ny < 0 ? -ny : ny) * b + (nz < 0 ? -nz : nz) * c)) return false;
  }
  return true;
}

function widen(p: Float64Array, e: ArrayLike<number>, f: number[], slack: number, turn: number) {
  for (let i = 0; i < 24; i += 4) {
    const along = p[i] * f[0] + p[i + 1] * f[1] + p[i + 2] * f[2], across = Math.sqrt(Math.max(0, 1 - along * along));
    if (across < 0.2) { p[i + 3] += slack; continue; }
    const ang = Math.atan2(along, across) - turn, ka = Math.sin(ang), kc = Math.cos(ang) / across;
    const was = p[i] * e[0] + p[i + 1] * e[1] + p[i + 2] * e[2] + p[i + 3];
    for (let k = 0; k < 3; k++) p[i + k] = (p[i + k] - f[k] * along) * kc + f[k] * ka;
    p[i + 3] = was + slack - (p[i] * e[0] + p[i + 1] * e[1] + p[i + 2] * e[2]);
  }
}

export class Ranges {
  n = 0; first = new Int32Array(256); count = new Int32Array(256); arena = new Int32Array(256);
  piece = 0; last = -1;
  push(f: number, c: number, arena: number, piece: number, tag: number) {
    const n = this.n;
    if (n === this.first.length) { this.first = grow(this.first, n * 2); this.count = grow(this.count, n * 2); this.arena = grow(this.arena, n * 2); }
    this.first[n] = f; this.count[n] = c; this.arena[n] = arena; this.piece = piece; this.last = tag; this.n = n + 1;
  }
}

export interface Batch { level: Level; bucket: number; first: number; count: number; mirrored: boolean; n: number; ids: Uint32Array }

export class Lists {
  ranges: (Ranges | undefined)[] = [];
  batches: Batch[] = [];
  pool: Batch[] = [];
  tris = 0; units = 0; hidden = 0; tested = 0; version = 0; sig = 0;
  reset() {
    for (const r of this.ranges) if (r) { r.n = 0; r.piece = 0; }
    for (const b of this.batches) this.pool.push(b);
    this.batches.length = 0; this.tris = this.units = this.hidden = this.tested = 0;
  }
}

interface Run { level: Level; parts: Part[]; near: number; far: number; bucket: number; pass: number; casts: boolean; first: number; slots: (number | undefined)[] }
interface Slot { run: Run; count: number; flip: number; stamp: number; batch: Batch | null }
interface Model { id: number; levels: Level[]; cls: number; chain: string; r: number; users: Set<Held> }
export interface Level { model: Model; shape: Shape; tris: number; seen: boolean; casts: boolean; runs: Run[]; user: any; dead: boolean; near: number; far: number }

export interface Instances { inst: Float32Array; nInst: number; instModel: Uint32Array; instHidden: Uint8Array }

class Node {
  P: Held; cls: number; near: number; far: number; lo: number; hi: number;
  slo: number; shi: number;
  close = 0; edge = 0;
  lend: Node[] | null = null; x: number; z: number; seen: boolean; tris: number;
  k = 0; open = false; chain: Node[] | null = null; ckey = ''; casts = false; occ = 0; nocc = 0;
  level: Level | null = null; i = 0; r = 0; flip = 0;
  constructor(P: Held, cls: number, near: number, far: number, x: number, z: number, seen: boolean, tris: number) {
    this.P = P; this.cls = cls; this.near = this.lo = this.slo = near; this.far = this.hi = this.shi = far; this.x = x; this.z = z; this.seen = seen; this.tris = tris;
  }
}

export class Held {
  id: number; st: Static | null; src: { hidden: Uint8Array; clusters: Float32Array } | null; inst: Instances | null;
  cls: number; base: number; arena: number; user: any;
  nodes: Node[] = []; ng = 0; at = 0;
  state = new Uint8Array(0); gstate = new Uint8Array(0); on = new Uint8Array(0);
  box: Float32Array = new Float32Array(0); band: Float32Array = new Float32Array(0);
  epoch = -1; reach = 0; span = [0, 0, 0, 0];
  lim = new Map<number, { band: Float32Array; epoch: number; reach: number }>();
  models = new Set<Model>();
  opens: ((x: number, z: number) => boolean) | null = null;
  segs: (Seg[] | undefined)[] = []; ver = 0;
  constructor(id: number, st: Static | null, src: Held['src'], inst: Instances | null, cls: number, base: number, arena: number, user: any) {
    this.id = id; this.st = st; this.src = src; this.inst = inst; this.cls = cls; this.base = base; this.arena = arena; this.user = user;
  }
  stale() { this.epoch = -1; this.lim.clear(); this.ver++; }
}

class Seg {
  x = 0; z = 0; slack = -1; epoch = -1; ver = -1;
  n = 0; cap = 0;
  box: Float32Array = new Float32Array(0);
  meta: Int32Array = new Int32Array(0);
  nb = 0; blocks: Float32Array = new Float32Array(0);
  occ: Node[] = [];
  from = 0; fx = 0; fz = 0; wide = 0;
  put(src: Float32Array, t: number, a: number, b: number, c: number, d: number, ex: number, ez: number) {
    const x = src[t], z = src[t + 2];
    if (this.n > this.from && (this.n - this.from >= 64 || Math.abs(x - this.fx) + Math.abs(z - this.fz) > this.wide)) this.block();
    if (this.n === this.from) { this.fx = x; this.fz = z; this.wide = 60 + 0.25 * (Math.abs(x - ex) + Math.abs(z - ez)); }
    if (this.n === this.cap) { this.cap = Math.max(32, this.cap * 2); this.box = grow(this.box, this.cap * 6); this.meta = grow(this.meta, this.cap * 4); }
    const i = this.n++, B = this.box, M = this.meta, o = i * 6, m = i * 4;
    B[o] = x; B[o + 1] = src[t + 1]; B[o + 2] = z; B[o + 3] = src[t + 3]; B[o + 4] = src[t + 4]; B[o + 5] = src[t + 5];
    M[m] = a; M[m + 1] = b; M[m + 2] = c; M[m + 3] = d;
  }
  block() {
    const from = this.from;
    if (this.n === from) return;
    this.from = this.n;
    const b = this.box;
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    for (let t = from * 6, e = this.n * 6; t < e; t += 6) {
      if (b[t] - b[t + 3] < x0) x0 = b[t] - b[t + 3]; if (b[t] + b[t + 3] > x1) x1 = b[t] + b[t + 3];
      if (b[t + 1] - b[t + 4] < y0) y0 = b[t + 1] - b[t + 4]; if (b[t + 1] + b[t + 4] > y1) y1 = b[t + 1] + b[t + 4];
      if (b[t + 2] - b[t + 5] < z0) z0 = b[t + 2] - b[t + 5]; if (b[t + 2] + b[t + 5] > z1) z1 = b[t + 2] + b[t + 5];
    }
    this.blocks = grow(this.blocks, (this.nb + 1) * 8);
    const B = this.blocks, o = this.nb++ * 8;
    B[o] = (x0 + x1) / 2; B[o + 1] = (y0 + y1) / 2; B[o + 2] = (z0 + z1) / 2;
    B[o + 3] = (x1 - x0) / 2 + 0.02; B[o + 4] = (y1 - y0) / 2 + 0.02; B[o + 5] = (z1 - z0) / 2 + 0.02; B[o + 6] = from; B[o + 7] = this.n;
  }
}

class Active {
  casters: boolean; id: number; dropped = 0; arrived = 0; age = 0; x = NaN; z = NaN; v = -1; s = 0; extra = 1; gen = 0; n = 0;
  segs: Seg[] = []; of: Held[] = []; occ: Node[] = [];
  constructor(c: boolean, id: number) { this.casters = c; this.id = id; }
}

export interface CullView {
  kind: 'main' | 'shadow' | 'other';
  planes: ArrayLike<number>;
  eye: ArrayLike<number>;
  viewProj: ArrayLike<number> | null;
  cam: ArrayLike<number>;
  lod: number;
  minK: number; minRadius: number; far: number;
  carve?: Carve | null;
}

export interface Carve {
  near(x: number, z: number, r: number): boolean;
  clears(ax: number, ay: number, az: number, bx: number, by: number, bz: number, cx: number, cy: number, cz: number): boolean;
  cut(P: Held, first: number, count: number): [number, number];
}

export class Sight {
  lists = new Lists();
  act: Active | null = null;
  gen = -1; last = new Float64Array(24).fill(NaN); key = '';
  held = false; valid = false; x = 0; y = 0; z = 0; f = [0, 0, 0]; u = [0, 0, 0]; lens = 0; slack = 0; cos = 1;
  main: boolean; carve: Carve | null = null;
  constructor(main = false) { this.main = main; }
}

export interface CullOptions { occlusion?: boolean; govern?: boolean; bridge?: number; margin?: number;   batch?: number; casting?: boolean }

export class Culler {
  S: CullCfg;
  depth: Depth;
  occlusion: boolean; govern: boolean;
  stretch = 1;
  closeness = 1;
  private closeOn = false;
  selects = 0; relevels = 0;
  owner: (Held | null)[] = [];
  private cfg: ClassCfg[];
  private give = CLASSES.map((c) => GIVE[c]);
  private scale(i: number, extra: number) { return this.cfg[i].lod * extra * (this.stretch === 1 ? 1 : this.stretch ** this.give[i]); }
  private bridge: number; private margin: number;
  private pieces = new Map<number, Held>();
  private models = new Map<number, Model>();
  private chains = new Map<string, Node[]>();
  private dirty = new Set<Node[]>();
  private slots: Slot[] = [];
  private next = 1; private version = 0; private arrived = 0; private batch: number; private casting: boolean; private epoch = 0; private stamp = 0; private calm = 0;
  private free: [number, number][] = [];
  private acts = new Map<string, Active>();
  private pl = new Float64Array(24);
  private later: number[] = [];
  private order: number[] = [];
  private gens = 0; private dropped = 0; private actIds = 0;

  constructor(S: CullCfg, o: CullOptions = {}) {
    this.S = S; this.cfg = CLASSES.map((c) => S[c]); this.depth = new Depth(...S.depth);
    this.occlusion = o.occlusion ?? true; this.govern = o.govern ?? true; this.bridge = o.bridge ?? 900; this.margin = o.margin ?? 1; this.batch = o.batch ?? 0; this.casting = o.casting ?? true; this.closeOn = this.cfg.some((k) => k.close > 0);
  }
  rebase(P: Held, base: number, arena = P.arena) { P.base = base; P.arena = arena; P.ver++; this.version++; }
  invalidate() { this.version++; this.dropped++; }

  private link(key: string, n: Node) {
    let c = this.chains.get(key);
    if (!c) this.chains.set(key, (c = []));
    c.push(n); n.chain = c; n.ckey = key;
    if (c.length > 1 || n.open) this.dirty.add(c);
  }
  private unlink(n: Node) {
    const c = n.chain; if (!c) return;
    const i = c.indexOf(n); if (i >= 0) c.splice(i, 1);
    if (c.length) this.dirty.add(c); else { this.chains.delete(n.ckey); this.dirty.delete(c); }
    n.chain = null;
  }
  private resolve() {
    const sh = this.S.shadow;
    for (const c of this.dirty) {
      const k = this.cfg[c[0].cls], open = c[0].open;
      for (const n of c) if (n.lo !== n.near || n.hi !== n.far || n.slo !== n.near || n.shi !== n.far || n.close) { n.lo = n.slo = n.near; n.hi = n.shi = n.far; n.close = 0; n.lend = null; n.P.stale(); }
      if (c.length < 2 && !open) continue;
      const bands: { near: number; far: number; tris: number }[] = [];
      for (const n of c) {
        let e = bands.find((b) => b.near === n.near && b.far === n.far);
        if (!e) bands.push((e = { near: n.near, far: n.far, tris: 0 }));
        e.tris += n.tris;
      }
      type B = (typeof bands)[0];
      const after = (e: B) => { let f: B | null = null; for (const b of bands) if (b !== e && b.near > 0 && Math.abs(b.near - e.far) < 0.02 && b.far > e.far) { if (f) return null; f = b; } return f; };
      let head: B | null = null, heads = 0;
      for (const b of bands) {
        if (open) { if (b.near > 0 && (!head || b.near < head.near)) { head = b; heads = 1; } }
        else if (b.near === 0 && after(b)) { head = b; heads++; }
      }
      if (heads !== 1 || !head) continue;
      const walk = (skip: number, cap: number, more: number, cast: boolean) => {
        const mark = (b: B, gone: boolean) => {
          for (const n of c) if (n.near === b.near && n.far === b.far) {
            if (cast) { if (gone) n.shi = -1; else n.slo = 0; } else if (gone) n.hi = -1; else n.lo = 0;
            n.P.stale();
          }
        };
        let cur = head!, i = open ? 1 : 0;
        if (open) mark(cur, false);
        let steps = 0;
        for (; i < 5; i++) {
          if (!(i < skip || (cap && cur.tris > cap))) { if (more-- <= 0) break; }
          const nx = after(cur);
          if (!nx || nx.tris >= cur.tris) break;
          mark(cur, true); mark(nx, false); cur = nx; steps++;
        }
        return steps ? cur : null;
      };
      const kept = walk(k.skip, k.cap, 0, false);
      if (kept && !open && k.close > 0 && !c[0].level) {
        for (const n of c) {
          const role = n.near === head.near && n.far === head.far ? 1 : n.near === kept.near && n.far === kept.far ? 2 : 0;
          if (role) { n.close = role; n.edge = head.far; }
        }
        const lend = c.filter((n) => n.close === 2 && n.nocc);
        if (lend.length) c.find((n) => n.close === 1)!.lend = lend;
      }
      walk(k.skip, k.cap, c[0].casts || c.some((n) => n.casts) ? sh.skip : 0, true);
    }
    this.dirty.clear();
  }
  private chain(n: Node) {
    const k = this.cfg[n.cls], thins = k.skip > 0 || k.cap > 0 || (this.casting && this.S.shadow.skip > 0 && n.casts && !n.level);
    if (!n.seen || (!n.open && (!thins || n.near >= 1200))) return;
    this.link(n.level ? `${n.level.model.chain}|${n.x}|${n.z}` : `${n.cls}|${n.x}|${n.z}`, n);
  }

  addModel(id: number, shape: Shape, o: { cls?: Cls; chain?: string; r?: number; user?: any } = {}): Level {
    let M = this.models.get(id);
    if (!M) this.models.set(id, (M = { id, levels: [], cls: clsIndex(o.cls ?? 'prop'), chain: o.chain || `#${id}`, r: o.r ?? 0, users: new Set() }));
    const L: Level = { model: M, shape, tris: 0, seen: false, casts: false, runs: [], user: o.user ?? null, dead: false, near: Infinity, far: 0 };
    for (const p of shape.parts) {
      if (p.pass < 3) { L.tris += p.count / 3; L.seen = true; }
      if (p.casts) L.casts = true;
      if (p.run) L.runs[L.runs.length - 1].parts.push(p);
      else L.runs.push({ level: L, parts: [p], near: p.near, far: p.far, bucket: p.bucket, pass: p.pass, casts: p.casts, first: p.first, slots: [] });
      if (p.near < L.near) L.near = p.near; if (p.far > L.far) L.far = p.far;
    }
    M.levels.push(L);
    for (const P of M.users) this.rebuild(P);
    return L;
  }
  private expect(id: number, o: { cls?: Cls; chain?: string; r?: number } = {}) {
    if (!this.models.has(id)) this.models.set(id, { id, levels: [], cls: clsIndex(o.cls ?? 'prop'), chain: o.chain || `#${id}`, r: o.r ?? 0, users: new Set() });
  }
  dropModel(L: Level) {
    const M = L.model, i = M.levels.indexOf(L);
    if (i >= 0) M.levels.splice(i, 1);
    L.dead = true;
    for (const P of M.users) this.rebuild(P);
    if (!M.levels.length && !M.users.size) this.models.delete(M.id);
    this.version++;
  }

  private alloc(n: number) {
    for (let i = 0; i < this.free.length; i++) if (this.free[i][1] >= n) { const r = this.free[i], at = r[0]; r[0] += n; r[1] -= n; if (!r[1]) this.free.splice(i, 1); return at; }
    const at = this.owner.length; this.owner.length = at + n; return at;
  }

  addPiece(st: Static | null, src: Held['src'], inst: Instances | null, o: { cls?: Cls; base?: number; arena?: number; user?: any; opens?: (x: number, z: number) => boolean } = {}): Held {
    const P = new Held(this.next++, st, src, inst && inst.nInst ? inst : null, clsIndex(o.cls ?? 'prop'), o.base ?? 0, o.arena ?? 0, o.user ?? null);
    P.opens = o.opens ?? null;
    this.pieces.set(P.id, P);
    if (st) {
      P.ng = st.groups.length; P.state = new Uint8Array(st.n); P.gstate = new Uint8Array(P.ng); P.on = new Uint8Array(P.ng);
    }
    if (P.inst) { P.at = this.alloc(P.inst.nInst); this.owner.fill(P, P.at, P.at + P.inst.nInst); }
    this.rebuild(P);
    if (st && src) for (let c = 0; c < src.hidden.length; c++) if (src.hidden[c]) { this.hideClusters(P, 0, src.hidden.length); break; }
    return P;
  }
  dropPiece(P: Held) {
    if (!this.pieces.delete(P.id)) return;
    this.dropped++;
    for (const n of P.nodes) this.unlink(n);
    for (const M of P.models) { M.users.delete(P); if (!M.levels.length && !M.users.size) this.models.delete(M.id); }
    if (P.inst) { this.owner.fill(null, P.at, P.at + P.inst.nInst); this.free.push([P.at, P.inst.nInst]); }
    this.version++;
  }

  private rebuild(P: Held) {
    for (const n of P.nodes) this.unlink(n);
    P.nodes = [];
    if (P.segs.length) { P.segs = []; this.dropped++; }
    const st = P.st;
    if (st) {
      st.groups.forEach((g, i) => { const n = new Node(P, P.cls, g.near, g.far, g.x, g.z, g.seen, g.tris); n.k = i; n.occ = g.occ; n.nocc = g.nocc; n.open = g.seen && !!P.opens?.(g.x, g.z); P.nodes.push(n); });
      for (let u = 0; u < st.n; u++) if (st.ui[u * UI + 3] && passOf(st.ui[u * UI + 2]) !== 2) P.nodes[st.ui[u * UI + 4]].casts = true;
    }
    const I = P.inst;
    if (I) {
      const f = I.inst, n = I.nInst, code = new Int32Array(n), idx = Array.from({ length: n }, (_, i) => i);
      for (let i = 0; i < n; i++) code[i] = spread(((f[i * 16 + 3] + 16384) / 4) | 0) | (spread(((f[i * 16 + 11] + 16384) / 4) | 0) << 1);
      idx.sort((a, b) => code[a] - code[b]);
      for (const i of idx) {
        const id = I.instModel[i];
        let M = this.models.get(id);
        if (!M) { this.expect(id); M = this.models.get(id)!; }
        if (!P.models.has(M)) { P.models.add(M); M.users.add(P); }
        for (const L of M.levels) {
          const near = Math.max(L.near, f[i * 16 + 14]), far = Math.min(L.far, f[i * 16 + 15]);
          if (far <= near) continue;
          const N = new Node(P, M.cls, near, far, 0, 0, L.seen, L.tris);
          N.level = L; N.i = i; N.k = P.nodes.length; N.casts = L.casts;
          P.nodes.push(N);
        }
      }
    }
    const B = (P.box = new Float32Array(P.nodes.length * 6));
    P.band = new Float32Array(P.nodes.length * 4);
    if (st) {
      const acc = new Float64Array(P.ng * 6);
      for (let g = 0; g < P.ng; g++) acc.set([Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity], g * 6);
      for (let u = 0; u < st.n; u++) {
        const t = u * UF, g = st.ui[u * UI + 4] * 6;
        for (let a = 0; a < 3; a++) { acc[g + a] = Math.min(acc[g + a], st.uf[t + a] - st.uf[t + 3 + a]); acc[g + 3 + a] = Math.max(acc[g + 3 + a], st.uf[t + a] + st.uf[t + 3 + a]); }
      }
      for (let g = 0; g < P.ng * 6; g += 6) for (let a = 0; a < 3; a++) { B[g + a] = (acc[g + a] + acc[g + 3 + a]) / 2; B[g + 3 + a] = (acc[g + 3 + a] - acc[g + a]) / 2; }
    }
    for (const n of P.nodes) { if (n.level) this.place(n); this.chain(n); }
    this.span(P);
    this.arrived++;
  }
  private place(n: Node) {
    const P = n.P, L = n.level!, t = n.i * 16, f = P.inst!.inst, { c, e } = L.shape, b = P.box, o = n.k * 6;
    for (let r = 0; r < 3; r++) {
      const q = t + r * 4;
      b[o + r] = f[q] * c[0] + f[q + 1] * c[1] + f[q + 2] * c[2] + f[q + 3];
      b[o + 3 + r] = Math.abs(f[q]) * e[0] + Math.abs(f[q + 1]) * e[1] + Math.abs(f[q + 2]) * e[2];
    }
    n.x = f[t + 3]; n.z = f[t + 11];
    const s = Math.max(Math.hypot(f[t], f[t + 4], f[t + 8]), Math.hypot(f[t + 1], f[t + 5], f[t + 9]), Math.hypot(f[t + 2], f[t + 6], f[t + 10]));
    n.r = (L.model.r || Math.hypot(e[0], e[1], e[2])) * s;
    const det = f[t] * (f[t + 5] * f[t + 10] - f[t + 6] * f[t + 9]) - f[t + 1] * (f[t + 4] * f[t + 10] - f[t + 6] * f[t + 8]) + f[t + 2] * (f[t + 4] * f[t + 9] - f[t + 5] * f[t + 8]);
    n.flip = det < 0 ? 1 : 0;
  }
  private span(P: Held) {
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const n of P.nodes) { if (n.x < x0) x0 = n.x; if (n.x > x1) x1 = n.x; if (n.z < z0) z0 = n.z; if (n.z > z1) z1 = n.z; }
    P.span = [x0, z0, x1, z1]; P.stale();
  }

  hideClusters(P: Held, from: number, n: number) {
    const st = P.st; if (!st || !P.src) return;
    const H = P.src.hidden;
    let last = -1;
    for (let c = from; c < from + n; c++) {
      const u = st.unit[c];
      if (u < 0 || u === last) continue;
      last = u;
      let s = H[st.members[st.start[u]]];
      for (let j = st.start[u] + 1; j < st.start[u + 1]; j++) if (H[st.members[j]] !== s) { s = MIXED; break; }
      P.state[u] = s;
    }
    P.gstate.fill(0);
    for (let u = 0; u < st.n; u++) if (P.state[u]) P.gstate[st.ui[u * UI + 4]] = 1;
    P.ver++; this.version++;
  }
  moveInstances(P: Held, from: number, n: number) {
    let moved = false;
    for (let k = P.ng; k < P.nodes.length; k++) {
      const N = P.nodes[k];
      if (N.i < from || N.i >= from + n) continue;
      const x = N.x, z = N.z; this.place(N);
      if (x !== N.x || z !== N.z) moved = true;
    }
    if (moved) this.span(P);
    P.ver++; this.version++;
  }

  private slotOf(R: Run, k: number, flip: number) {
    const i = k * 2 + flip;
    let s = R.slots[i];
    if (s === undefined) {
      let count = 0; for (let j = 0; j <= k; j++) count += R.parts[j].count;
      s = R.slots[i] = this.slots.length;
      this.slots.push({ run: R, count, flip, stamp: -1, batch: null });
    }
    return s;
  }
  private bands(P: Held, out: Float32Array, extra: number, cast = false) {
    let reach = 0;
    for (let i = 0; i < P.nodes.length; i++) {
      const n = P.nodes[i], k = this.cfg[n.cls], s = this.scale(n.cls, extra), o = i * 4;
      let a = 0, b = -1;
      const lo = cast ? n.slo : n.lo, hi = cast ? n.shi : n.hi;
      let e = 0;
      if (n.close && !cast && this.closeness > 0) e = realAt(n.edge, s, k.ease) * this.closeness;
      if (hi >= 0 || (n.close === 1 && e > 0)) {
        if (n.close === 1 && e > 0) b = e;
        else { a = n.close === 2 && e > 0 ? e : realAt(lo, s, k.ease); b = hi >= FAR ? 1e9 : realAt(hi, s, k.ease); }
        if (k.far && k.far < b) b = k.far;
        if (n.level && k.px) { const d = (n.r * 1800) / (k.px * this.stretch); if (d < b) b = d; }
        if (b <= a) b = -1; else if (b > reach) reach = b;
      }
      out[o] = n.x; out[o + 1] = n.z; out[o + 2] = a; out[o + 3] = b;
    }
    return reach;
  }

  private choose(P: Held, G: Seg, band: Float32Array, ex: number, ez: number, extra: number, casters: boolean, part: number) {
    G.x = ex; G.z = ez; G.epoch = this.epoch; G.ver = P.ver; G.n = 0; G.nb = 0; G.from = 0; G.occ.length = 0;
    const occReach = this.S.reach, first = part === 0, N = Math.min(P.nodes.length, P.ng + (part + 1) * CHUNK);
    let slack = 1e9, any = false;
    for (let i = 0; first && i < P.ng; i++) {
      const o = i * 4, b = band[o + 3];
      P.on[i] = 0;
      if (b < 0) continue;
      const n = P.nodes[i];
      if (casters ? !n.casts : !n.seen) continue;
      const dx = band[o] - ex, dz = band[o + 1] - ez, d = Math.sqrt(dx * dx + dz * dz), a = band[o + 2];
      if (d >= b) { if (d - b < slack) slack = d - b; continue; }
      if (d < a) { if (a - d < slack) slack = a - d; continue; }
      if (b - d < slack) slack = b - d;
      if (a > 0 && d - a < slack) slack = d - a;
      P.on[i] = 1; any = true;
      if (!casters && (n.nocc || n.lend) && !P.gstate[i]) {
        const B = P.box, t = i * 6, ax = Math.max(0, Math.abs(B[t] - ex) - B[t + 3]), az = Math.max(0, Math.abs(B[t + 2] - ez) - B[t + 5]);
        const g = Math.sqrt(ax * ax + az * az);
        if (g < occReach) {
          if (n.nocc) G.occ.push(n);
          if (n.lend) for (const l of n.lend) if (!l.P.gstate[l.k]) G.occ.push(l);
        }
        if (Math.abs(g - occReach) + 10 < slack) slack = Math.abs(g - occReach) + 10;
      }
    }
    if (any) {
      const st = P.st!, { uf, ui } = st;
      for (let u = 0, j = 0; u < st.n; u++) {
        const w = u * UI;
        if (!P.on[ui[w + 4]]) continue;
        const s = P.state[u], bk = ui[w + 2], pass = bk & 7;
        if (s === OFF || (casters ? !ui[w + 3] || pass === 2 : s === SHADE || pass > 2)) continue;
        const t = u * UF;
        if (s !== MIXED) { G.put(uf, t, P.base + ui[w], ui[w + 1], bk, j++, ex, ez); continue; }
        const H = P.src!.hidden, K = P.src!.clusters;
        let f = P.base + ui[w];
        for (let m = st.start[u]; m < st.start[u + 1]; m++) {
          const c = st.members[m], cnt = K[c * 12 + 5];
          if (casters ? H[c] !== OFF : H[c] === SHOWN) G.put(uf, t, f, cnt, bk, j++, ex, ez);
          f += cnt;
        }
      }
      G.block();
    }
    const hid = P.inst?.instHidden;
    for (let i = P.ng + part * CHUNK; i < N; i++) {
      const o = i * 4, b = band[o + 3];
      if (b < 0) continue;
      const dx = band[o] - ex, dz = band[o + 1] - ez, d = Math.sqrt(dx * dx + dz * dz), a = band[o + 2];
      if (d >= b) { if (d - b < slack) slack = d - b; continue; }
      if (d < a) { if (a - d < slack) slack = a - d; continue; }
      if (b - d < slack) slack = b - d;
      if (a > 0 && d - a < slack) slack = d - a;
      const n = P.nodes[i];
      if (casters ? !n.casts : !n.seen) continue;
      const st = hid![n.i], runs = n.level!.runs;
      if (st === OFF || (st === SHADE && !casters)) continue;
      let e = -1, sc = 1, ease = 0;
      if (runs.length > 1 || runs[0].parts.length > 1) {
        sc = this.scale(n.cls, extra); ease = this.cfg[n.cls].ease; e = bandAt(d, sc, ease);
      }
      for (let r = 0; r < runs.length; r++) {
        const R = runs[r];
        if (casters ? !R.casts : R.pass >= 3) continue;
        let k = 0;
        if (e >= 0) {
          if (R.near > n.near) {
            const g = Math.abs(d - realAt(R.near, sc, ease)); if (g < slack) slack = g;
            if (e < R.near) continue;
          }
          if (R.far < n.far) {
            const g = Math.abs(d - realAt(R.far, sc, ease)); if (g < slack) slack = g;
            if (e >= R.far) continue;
          }
          if (R.parts.length > 1) {
            while (k + 1 < R.parts.length && e < R.parts[k + 1].far) k++;
            if (k > 0) slack = Math.min(slack, Math.abs(realAt(R.parts[k].far, sc, ease) - d));
            if (k + 1 < R.parts.length) slack = Math.min(slack, Math.abs(d - realAt(R.parts[k + 1].far, sc, ease)));
          }
        }
        G.put(P.box, i * 6, Math.ceil(n.r * 100), this.slotOf(R, k, n.flip), -1, P.at + n.i, ex, ez);
      }
    }
    G.block();
    G.slack = slack;
  }

  private activate(A: Active, ex: number, ez: number, extra: number) {
    if (this.dirty.size) this.resolve();
    A.arrived = this.arrived; A.age = 0;
    A.x = ex; A.z = ez; A.v = this.version; A.s = this.stretch; A.extra = extra;
    this.relevels++;
    let changed = false, count = 0, n = 0;
    for (const P of this.pieces.values()) {
      const N = P.nodes.length;
      if (!N) continue;
      let parts = P.segs[A.id];
      if (!parts) { parts = P.segs[A.id] = []; for (let k = Math.max(1, Math.ceil((N - P.ng) / CHUNK)); k > 0; k--) parts.push(new Seg()); }
      let band: Float32Array | null = null, gap = 0, reach = 0;
      for (let k = 0; k < parts.length; k++) {
        const G = parts[k], dx = G.x - ex, dz = G.z - ez;
        if (G.epoch !== this.epoch || G.ver !== P.ver || dx * dx + dz * dz >= G.slack * G.slack) {
          if (!band) {
            if (extra === 1 && !A.casters) {
              band = P.band;
              if (P.epoch !== this.epoch) { P.reach = this.bands(P, band, 1); P.epoch = this.epoch; }
              reach = P.reach;
            } else {
              const lk = A.casters ? -extra : extra;
              let e = P.lim.get(lk);
              if (!e) { if (P.lim.size > 4) P.lim.clear(); P.lim.set(lk, (e = { band: new Float32Array(N * 4), epoch: -1, reach: 0 })); }
              if (e.epoch !== this.epoch) { e.reach = this.bands(P, e.band, extra, A.casters); e.epoch = this.epoch; }
              band = e.band; reach = e.reach;
            }
            const sp = P.span;
            gap = Math.hypot(Math.max(0, sp[0] - ex, ex - sp[2]), Math.max(0, sp[1] - ez, ez - sp[3]));
          }
          const had = G.n;
          if (gap >= reach) { G.x = ex; G.z = ez; G.epoch = this.epoch; G.ver = P.ver; G.n = 0; G.nb = 0; G.occ.length = 0; G.slack = reach > 0 ? gap - reach : 1e9; }
          else this.choose(P, G, band, ex, ez, extra, A.casters, k);
          if (had || G.n) changed = true;
        }
        if (G.n) { A.segs[count] = G; A.of[count++] = P; n += G.n; }
      }
    }
    if (count !== A.segs.length) { A.segs.length = A.of.length = count; changed = true; }
    if (A.dropped !== this.dropped) { A.dropped = this.dropped; changed = true; }
    A.n = n;
    if (changed || !A.gen) {
      A.gen = ++this.gens;
      A.occ.length = 0;
      if (!A.casters) for (const G of A.segs) for (const o of G.occ) A.occ.push(o);
    }
  }

   
  private culledRun(M: Int32Array, i: number, tag: number, gap: number) {
    let sum = 0, want = M[i * 4 + 3] - 1;
    for (let j = i - 1; want > tag && j >= 0; j--, want--) { if (M[j * 4 + 3] !== want) return false; sum += M[j * 4 + 1]; }
    return sum === gap;
  }

  private gather(V: Lists, A: Active, v: CullView, D: Depth | null, slack: number, turn: number, fwd: number[]) {
    const pl = this.pl;
    for (let i = 0; i < 24; i++) pl[i] = v.planes[i];
    if (A.casters) { for (let i = 3; i < 24; i += 4) pl[i] += slack; }
    else if (slack > 0 || turn > 0) widen(pl, v.cam, fwd, slack, turn);
    const ex = v.eye[0], ey = v.eye[1], ez = v.eye[2], minR = v.minRadius, maxD = v.far > 0 ? v.far : Infinity, minK = v.minK;
    const limit = minR > 0 || maxD < Infinity || minK > 0, carve = A.casters ? null : v.carve ?? null;
    V.reset(); const later = this.later; later.length = 0;
    const stamp = ++this.stamp, slots = this.slots;
    let sig = (A.gen * 2654435761) | 0, tris = 0, tested = 0, hidden = 0, units = 0;
    if (D) {
      D.begin(v.viewProj!, v.cam[0], v.cam[1], v.cam[2]);
      for (let i = 0; i < A.occ.length; i++) {
        const n = A.occ[i], b = n.P.box, t = n.k * 6;
        if (!sees(pl, b[t], b[t + 1], b[t + 2], b[t + 3], b[t + 4], b[t + 5])) continue;
        const T = n.P.st!.occ;
        if (carve && carve.near(b[t], b[t + 2], Math.hypot(b[t + 3], b[t + 5]))) {
          for (let i = n.occ * 9, e = i + n.nocc * 9; i < e; i += 9) {
            if (carve.clears(T[i], T[i + 1], T[i + 2], T[i + 3], T[i + 4], T[i + 5], T[i + 6], T[i + 7], T[i + 8])) continue;
            let hit = false;
            for (let k = i; k < i + 9 && !hit; k += 3) hit = carve.clears(T[k], T[k + 1], T[k + 2], T[k], T[k + 1], T[k + 2], T[k], T[k + 1], T[k + 2]);
            if (!hit) D.draw(T, i / 9, 1);
          }
        } else D.draw(T, n.occ, n.nocc);
      }
      D.end();
      if (!D.drawn) D = null;
    }
    for (let g = 0; g < A.segs.length; g++) {
      const G = A.segs[g], P = A.of[g], B = G.box, M = G.meta, K = G.blocks;
      for (let q = 0; q < G.nb * 8; q += 8) {
        const where = side(pl, K[q], K[q + 1], K[q + 2], K[q + 3], K[q + 4], K[q + 5]);
        if (!where) continue;
        if (maxD < Infinity) {
          const dx = Math.max(0, Math.abs(K[q] - ex) - K[q + 3]), dz = Math.max(0, Math.abs(K[q + 2] - ez) - K[q + 5]);
          if (dx * dx + dz * dz > maxD * maxD) continue;
        }
        const a = K[q + 6], z = K[q + 7];
        let E = D;
        if (E && z - a > 3) {
          if (!E.touches(K[q], K[q + 1], K[q + 2], K[q + 3], K[q + 4], K[q + 5])) E = null;
          else if (E.test(K[q], K[q + 1], K[q + 2], K[q + 3], K[q + 4], K[q + 5], slack)) { hidden += z - a; continue; }
        }
        for (let i = a; i < z; i++) {
          const t = i * 6, m = i * 4, x = B[t], y = B[t + 1], w = B[t + 2], hx = B[t + 3], hy = B[t + 4], hz = B[t + 5], bk = M[m + 2];
          if (where === 1 && !sees(pl, x, y, w, hx, hy, hz)) continue;
          if (limit) {
            const r = bk < 0 ? M[m] * 0.01 : Math.sqrt(hx * hx + hy * hy + hz * hz);
            if (r < minR) continue;
            const dx = x - ex, dy = y - ey, dz = w - ez, d = Math.sqrt(dx * dx + dy * dy + dz * dz);
            if (d - r > maxD || (bk < 0 && r < d * minK)) continue;
          }
          if (carve && bk < 0 && carve.near(x, w, 0) && carve.clears(x, y, w, x, y + 1, w, x + 1, y, w)) continue;
          tested++;
          if (E && E.test(x, y, w, hx, hy, hz, slack)) { hidden++; continue; }
          sig = (Math.imul(sig, 16777619) ^ (i + g * 7919)) | 0;
          units++;
          if (bk < 0) {
            const s = slots[M[m + 1]];
            let b = s.batch!;
            if (s.stamp !== stamp) {
              s.stamp = stamp;
              const R = s.run;
              b = s.batch = V.pool.pop() ?? { ids: new Uint32Array(16), level: R.level, bucket: 0, first: 0, count: 0, mirrored: false, n: 0 };
              b.level = R.level; b.bucket = R.bucket; b.first = R.first; b.count = s.count; b.mirrored = s.flip === 1; b.n = 0;
              V.batches.push(b);
            }
            if (b.n === b.ids.length) b.ids = grow(b.ids, b.n * 2);
            b.ids[b.n++] = M[m + 3];
            tris += s.count;
            continue;
          }
          if (carve && carve.near(x, w, Math.hypot(hx, hz))) {
            const [f, c] = carve.cut(P, M[m], M[m + 1]);
            if (c) { (V.ranges[bk] ??= new Ranges()).push(f, c, P.arena, 0, -1); tris += c; }
            continue;
          }
          if ((bk & 7) === 2) {
            const dx = x - ex, dy = y - ey, dz = w - ez;
            later.push(dx * dx + dy * dy + dz * dz, g * 1048576 + i); continue;
          }
          const L = (V.ranges[bk] ??= new Ranges()), f = M[m], c = M[m + 1], j = L.n - 1, tag = M[m + 3];
          if (j >= 0 && L.piece === P.id) {
            const gap = f - (L.first[j] + L.count[j]);
            if (gap === 0 || (gap > 0 && gap <= this.bridge && this.culledRun(M, i, L.last, gap))) { L.count[j] += gap + c; L.last = tag; tris += gap + c; continue; }
          }
          L.push(f, c, P.arena, P.id, tag);
          tris += c;
        }
      }
    }
    if (later.length) {
      const order = this.order; order.length = 0;
      for (let i = 0; i < later.length; i += 2) order.push(i);
      order.sort((p, r) => later[r] - later[p]);
      for (const o of order) {
        const g = Math.floor(later[o + 1] / 1048576), m = (later[o + 1] - g * 1048576) * 4, M = A.segs[g].meta;
        (V.ranges[M[m + 2]] ??= new Ranges()).push(M[m], M[m + 1], A.of[g].arena, 0, -1); tris += M[m + 1];
      }
    }
    V.tris = tris / 3; V.tested = tested; V.hidden = hidden; V.units = units;
    if (sig !== V.sig || !V.version) V.version++;
    V.sig = sig;
  }

  private setStretch(v: number) { if (v !== this.stretch) { this.stretch = v; this.epoch++; } }
  private setClose(v: number) {
    if (v === this.closeness) return;
    this.closeness = v; this.version++;
    for (const P of this.pieces.values()) for (let i = 0; i < P.ng; i++) if (P.nodes[i].close) { P.stale(); break; }
  }
  private steer(tris: number) {
    const S = this.S, r = tris / S.budget;
    if (this.closeOn && r > 1 && this.closeness > 0) { this.setClose(this.closeness > 0.3 ? this.closeness * 0.6 : 0); this.calm = -40; return true; }
    if (this.closeOn && this.closeness < 1 && this.stretch === 1) {
      if (r < 0.8) { if (++this.calm > 20) { this.setClose(this.closeness ? Math.min(1, this.closeness / 0.6) : 0.36); this.calm = 0; } }
      else if (this.calm > 0) this.calm = 0;
      return false;
    }
    if (r > 1 && this.stretch < S.stretch) { this.setStretch(Math.min(S.stretch, this.stretch * (1.05 + Math.min(0.3, (r - 1) * 0.5)))); this.calm = 0; return true; }
    if (r < 0.8 && this.stretch > 1) { if (++this.calm > 20) { this.setStretch(Math.max(1, this.stretch / 1.05)); this.calm = 12; } }
    else if (r >= 0.8) this.calm = 0;
    return false;
  }
  private due(A: Active, x: number, z: number, extra: number, step: number) {
    return A.v !== this.version || A.s !== this.stretch || A.extra !== extra || !((A.x - x) ** 2 + (A.z - z) ** 2 < step * step);
  }

  select(s: Sight, v: CullView): boolean {
    const x = v.eye[0], z = v.eye[2], casters = v.kind === 'shadow', extra = v.lod;
    const ak = `${casters ? 'c' : 'v'}${extra}`;
    let A = this.acts.get(ak);
    if (!A) {
      if (this.acts.size > 6) { this.acts.clear(); this.actIds = 0; for (const P of this.pieces.values()) P.segs = []; }
      this.acts.set(ak, (A = new Active(casters, this.actIds++)));
    }
    let fresh = false;
    const late = A.arrived !== this.arrived && (this.batch <= 0 || !s.held || ++A.age > this.batch);
    if (late || this.due(A, x, z, extra, casters ? Math.max(this.S.step, 4) : this.S.step)) {
      fresh = !((A.x - x) ** 2 + (A.z - z) ** 2 < 2500);
      if (fresh && s.main) { this.setStretch(1); this.setClose(1); }
      this.activate(A, x, z, extra);
    }
    const key = `${v.minK}|${v.minRadius}|${v.far}|${this.occlusion}`;
    const before = s.lists.version;
    const carve = v.carve ?? null, same = s.act === A && s.gen === A.gen && s.key === key && s.carve === carve;
    if (s.carve !== carve) { s.carve = carve; s.lists.version++; }
    if (same) {
      let eq = true;
      for (let i = 0; i < 24; i++) if (s.last[i] !== v.planes[i]) { eq = false; break; }
      if (eq) return false;
    }
    const m = v.viewProj, cx = v.cam[0], cy = v.cam[1], cz = v.cam[2];
    let slack = 0, turn = 0;
    if (casters && this.margin > 0) {
      let inside = same && s.held;
      for (let i = 0; inside && i < 24; i += 4) {
        const dot = s.last[i] * v.planes[i] + s.last[i + 1] * v.planes[i + 1] + s.last[i + 2] * v.planes[i + 2];
        const was = s.last[i] * x + s.last[i + 1] * v.eye[1] + s.last[i + 2] * z + s.last[i + 3], now = v.planes[i] * x + v.planes[i + 1] * v.eye[1] + v.planes[i + 2] * z + v.planes[i + 3];
        inside = dot > 0.99995 && now - was < s.slack * 0.5;
      }
      if (inside) return false;
      s.held = true; s.slack = slack = 4;
    }
    if (m && s.main) {
      const fl = Math.hypot(m[3], m[7], m[11]) || 1, ul = Math.hypot(m[1], m[5], m[9]) || 1, lens = Math.hypot(m[0], m[4], m[8]) + ul;
      const fx = m[3] / fl, fy = m[7] / fl, fz = m[11] / fl, ux = m[1] / ul, uy = m[5] / ul, uz = m[9] / ul;
      const moved = Math.hypot(cx - s.x, cy - s.y, cz - s.z), cos = Math.min(fx * s.f[0] + fy * s.f[1] + fz * s.f[2], ux * s.u[0] + uy * s.u[1] + uz * s.u[2]);
      if (same && s.held && moved <= s.slack && cos >= s.cos && Math.abs(lens - s.lens) < 1e-3) return false;
      const going = this.margin > 0 && s.valid && !fresh && moved < 20 && (moved > 1e-4 || cos < 0.999999);
      if (going) { slack = this.margin; turn = this.margin * 0.03; }
      s.valid = true; s.held = going; s.x = cx; s.y = cy; s.z = cz; s.f = [fx, fy, fz]; s.u = [ux, uy, uz]; s.lens = lens; s.slack = slack; s.cos = Math.cos(turn * 0.9);
    }
    for (let i = 0; i < 24; i++) s.last[i] = v.planes[i];
    this.selects++;
    const D = this.occlusion && m && !casters ? this.depth : null;
    this.gather(s.lists, A, v, D, slack, turn, s.f);
    if (s.main && this.govern && this.S.budget) {
      for (let i = fresh ? 6 : 1; i > 0 && this.steer(s.lists.tris); i--) {
        this.activate(A, x, z, extra);
        this.gather(s.lists, A, v, D, slack, turn, s.f);
      }
    }
    s.act = A; s.gen = A.gen; s.key = key;
    return s.lists.version !== before;
  }

}
