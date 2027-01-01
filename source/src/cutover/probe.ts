
import type { Any } from './api.ts';

export interface Piece {
  nc: number; cf: Float32Array; cu: Uint32Array; info: Uint32Array; offC: Uint8Array;
  ni: number; f: Float32Array; u: Uint32Array; offI: Uint8Array;
  keys: Map<string, { c: number[]; i: number[] }>;
}
export interface Cell { i: number; layer: number; cell: Any }
export interface Held {
  cells: Cell[];
  bases: number[][];
  live(i: number): boolean;
  wanted(i: number): boolean;
  readonly eye: ArrayLike<number>;
  readonly lod: number;
  pieces(i: number): Piece[];
  levels(model: number): { near: number; far: number }[];
}
export interface World {
  layers: Any[];
  held: Held;
  services: Any;
  hidden(key: string): boolean;
  views?(): { usable?: boolean; open(): { interior: string; share?: number }[] } | null | undefined;
}

const NONE = 0xffffffff;
const CHUNK = 256;
const NEAR = 60, CLOSE = 20;
const SPILL = 64;
const LEVEL: Record<string, number> = { full: 0, coarse: 0, close: 0, near: 0, mid: 1, far: 2, distant: 3 };
const EXTRA = new Set(['shadow', 'roof', 'detail']);

type Kind = 'ground' | 'buildings' | 'heroes' | 'signs' | '';
function kindOf(L: Any): Kind {
  const n: string = L.name ?? '';
  if (L.ground || /(^|-)(road|ground)(-|$)/.test(n)) return 'ground';
  if (L.bldg || /(^|-)(facade|bldg)(-|$)/.test(n)) return 'buildings';
  if (/(^|-)(hero|heroes)(-|$)/.test(n)) return 'heroes';
  if (/signs/.test(n)) return 'signs';
  return '';
}

const zOf = (c: Any): number => c.cz ?? c.z;
function gap(c: Any, x: number, z: number) {
  const h = (c.size ?? 128) / 2;
  return Math.hypot(Math.max(0, Math.abs(x - c.x) - h), Math.max(0, Math.abs(z - zOf(c)) - h));
}

export function levelOf(c: Any, heroes = false): number {
  if (EXTRA.has(c.tier)) return -1;
  const m = heroes && typeof c.id === 'string' ? /\.(\d+)$/.exec(c.id) : null;
  return m ? +m[1] : LEVEL[c.tier] ?? 0;
}

const WORD = /[A-Za-z0-9_-]/;
export function names(name: unknown, id: string): boolean {
  if (typeof name !== 'string' || !id) return false;
  for (let at = name.indexOf(id); at >= 0; at = name.indexOf(id, at + 1)) {
    const a = name[at - 1], b = name[at + id.length];
    if ((a === undefined || !WORD.test(a)) && (b === undefined || !WORD.test(b))) return true;
  }
  return false;
}

interface Seen { level: number; levels: number[]; hidden: boolean; partial: boolean }
interface Named { models: Set<number>; mats: Set<number>; layers: Set<number>; tex: Map<number, Set<number>> }

export class Scenery {
  private W: World;
  private kinds: Kind[];
  private byKey: Map<string, Cell[]> | null = null;
  private named = new Map<string, Named>();

  constructor(W: World) { this.W = W; this.kinds = W.layers.map(kindOf); }
  private get P() { return this.W.held; }

  private dist(x: number, z: number) { const e = this.P.eye; return Math.hypot(e[0] - x, e[2] - z) * this.P.lod; }
  private inBand(p: Piece, k: number) {
    if ((p.info[k] & 3) === 3) return false;
    const t = k * 16, d = this.dist(p.cf[t + 10], p.cf[t + 11]);
    return d >= p.cf[t + 8] && d < p.cf[t + 9];
  }
  private copyInBand(p: Piece, k: number) {
    const t = k * 16, m = p.u[t + 12];
    if (m === NONE) return false;
    const d = this.dist(p.f[t + 3], p.f[t + 11]);
    return d >= p.f[t + 14] && d < p.f[t + 15] && this.P.levels(m).some((l) => d >= l.near && d < l.far);
  }

  private cellsOf(key: string): Cell[] {
    if (!this.byKey) {
      this.byKey = new Map();
      for (const c of this.P.cells) {
        const kind = this.kinds[c.layer];
        if ((kind !== 'buildings' && kind !== 'heroes') || levelOf(c.cell) < 0) continue;
        for (const k of new Set<string>([...(c.cell.objects ?? []), ...(c.cell.iobjects ?? [])].map((r: Any) => r[0]))) {
          const l = this.byKey.get(k);
          if (l) l.push(c); else this.byKey.set(k, [c]);
        }
      }
    }
    return this.byKey.get(key) ?? [];
  }
  knows(key: string) { return this.cellsOf(key).length > 0; }

  seen(key: string): Seen {
    const cells = this.cellsOf(key), P = this.P;
    const lv = (c: Cell) => levelOf(c.cell, this.kinds[c.layer] === 'heroes');
    const levels = [...new Set(cells.map(lv))].sort((a, b) => a - b);
    const count = new Map<number, number>();
    let off = 0;
    for (const c of cells) {
      if (!P.live(c.i)) continue;
      let n = 0;
      for (const p of P.pieces(c.i)) {
        const e = p.keys.get(key);
        if (!e) continue;
        for (let r = 0; r < e.c.length; r += 2) for (let k = e.c[r]; k < e.c[r] + e.c[r + 1]; k++) if (this.inBand(p, k)) { if (p.offC[k]) off++; else n++; }
        for (let r = 0; r < e.i.length; r += 2) for (let k = e.i[r]; k < e.i[r] + e.i[r + 1]; k++) if (this.copyInBand(p, k)) { if (p.offI[k]) off++; else n++; }
      }
      if (n) count.set(lv(c), (count.get(lv(c)) ?? 0) + n);
    }
    let level = -1;
    for (const l of levels) if ((count.get(l) ?? 0) > (count.get(level) ?? 0)) level = l;
    const partial = level >= 0 && cells.some((c) => lv(c) === level && !P.live(c.i) && P.wanted(c.i));
    return { level, levels, hidden: this.W.hidden(key) || (level < 0 && off > 0), partial };
  }

  hero(id: string, most = 0, least = 0): string {
    const H = this.W.services.heroes, h = H?.list?.find((q: Any) => q.id === id) ?? H?.get?.(id);
    const key = `h:${h?.id ?? id}`;
    if (!this.knows(key)) return h ? 'landmark not baked' : 'no such landmark';
    if (h?.hidden) return 'landmark hidden';
    const { level: k, levels: L, hidden, partial } = this.seen(key);
    if (hidden) return 'landmark hidden';
    if (k < 0) return 'landmark not shown';
    if (k > Math.min(Math.max(most, L[0]), L[L.length - 1])) return `landmark at level ${k}`;
    if (k < least) return `landmark at level ${k}, nearer than the changed levels`;
    return partial ? 'landmark partly loaded' : '';
  }

  bld(id: string, x: number, z: number): string {
    const V = this.W.services, h = V.heroes?.get?.(id);
    if (h?.id && !h.hidden && this.knows(`h:${h.id}`) && !this.W.hidden(`h:${h.id}`)) return this.hero(h.id, 1);
    let key = `b:${id}`;
    if (!this.knows(key)) {
      const M = V.landmarks, l = M?.list?.find((q: Any) => q.buildingId === id || M.buildings?.(q.key)?.includes?.(id));
      key = l ? [`h:${l.key}`, ...[l.buildingId, ...(M.buildings?.(l.key) ?? [])].filter(Boolean).map((b) => `b:${b}`)].find((k) => this.knows(k)) ?? '' : '';
      if (!key) return this.area(x, z, 'buildings');
    }
    const s = this.seen(key), what = this.kinds[this.cellsOf(key)[0].layer] === 'heroes' ? 'landmark' : 'buildings';
    if (s.hidden) return `${what === 'landmark' ? 'landmark' : 'building'} hidden`;
    if (s.level !== s.levels[0]) return `${what} at level ${s.level}`;
    return s.partial ? `${what} partly loaded` : '';
  }

  area(x: number, z: number, layer = 'world'): string {
    const kind: Kind = layer === 'buildings' ? 'buildings' : layer === 'signage' ? 'signs' : 'ground';
    const at = this.kinds.indexOf(kind);
    if (at < 0) return kind === 'ground' ? 'no chunk layers' : this.area(x, z, 'world');
    const P = this.P, mine = P.cells.filter((c) => this.kinds[c.layer] === kind && levelOf(c.cell) >= 0 && (c.cell.clusters !== 0 || kind === 'signs'));
    const cx = (Math.floor(x / CHUNK) + 0.5) * CHUNK, cz = (Math.floor(z / CHUNK) + 0.5) * CHUNK;
    let cells: Cell[];
    if (kind === 'ground') cells = mine.filter((c) => gap(c.cell, x, z) === 0);
    else {
      cells = mine.filter((c) => { const h = (c.cell.size ?? 128) / 2 + CHUNK / 2; return Math.abs(c.cell.x - cx) < h && Math.abs(zOf(c.cell) - cz) < h; });
      if (!cells.length) return this.area(x, z, 'world');
    }
    if (!cells.length) return `${layer} at level -1`;
    const best = Math.min(...cells.map((c) => levelOf(c.cell)));
    const fine = cells.filter((c) => levelOf(c.cell) === best);
    const due = kind === 'ground' ? fine : fine.filter((c) => P.wanted(c.i));
    const missing = due.some((c) => !P.live(c.i));

    const tally = (list: Cell[]) => {
      let on = 0, off = 0, near = Infinity, nearOn = 0, nearOff = 0;
      for (const c of list) {
        if (!P.live(c.i)) continue;
        for (const p of P.pieces(c.i)) {
          for (let k = 0; k < p.nc; k++) {
            if ((p.info[k] & 3) === 3) continue;
            const t = k * 16, px = p.cf[t], pz = p.cf[t + 2], vis = this.inBand(p, k), hid = !!p.offC[k];
            if (kind === 'ground') {
              if (Math.abs(p.cf[t + 10] - cx) < 1 && Math.abs(p.cf[t + 11] - cz) < 1) { if (vis) { if (hid) off++; else on++; } near = -1; continue; }
              const d = Math.hypot(px - x, pz - z);
              if (d < near) { near = d; nearOn = vis && !hid ? 1 : 0; nearOff = vis && hid ? 1 : 0; }
            } else if (vis && Math.abs(px - cx) <= CHUNK / 2 && Math.abs(pz - cz) <= CHUNK / 2) { if (hid) off++; else on++; }
          }
          if (kind !== 'ground') for (let k = 0; k < p.ni; k++) {
            const t = k * 16;
            if (Math.abs(p.f[t + 3] - cx) <= CHUNK / 2 && Math.abs(p.f[t + 11] - cz) <= CHUNK / 2 && this.copyInBand(p, k)) { if (p.offI[k]) off++; else on++; }
          }
        }
      }
      return near >= 0 && kind === 'ground' ? { on: nearOn, off: nearOff } : { on, off };
    };

    const got = tally(fine);
    if (!missing && got.on) return '';
    if (!missing && got.off) return `${layer} chunk hidden`;
    const coarser = [...new Set(cells.map((c) => levelOf(c.cell)))].filter((l) => l > best).sort((a, b) => a - b);
    for (const l of coarser) if (tally(cells.filter((c) => levelOf(c.cell) === l)).on) return `${layer} at level ${l}`;
    if (kind !== 'ground' && !missing && due.length) return this.area(x, z, 'world');
    return `${layer} at level -1`;
  }

  private find(id: string): Named {
    let N = this.named.get(id);
    if (N) return N;
    const M: Named = (N = { models: new Set(), mats: new Set(), layers: new Set(), tex: new Map() });
    this.W.layers.forEach((L, li) => {
      if (this.kinds[li] === 'buildings') return;
      const [mb, ob] = this.P.bases[li];
      let any = false;
      (L.models ?? []).forEach((m: Any, i: number) => { if (names(m?.name, id)) { M.models.add(ob + i); any = true; } });
      const tex = new Set<number>();
      (L.textures ?? []).forEach((t: Any, i: number) => {
        if (t && (names(typeof t.name === 'string' ? t.name.split(/[ #@]/)[0] : '', id) || names(Array.isArray(t.lib) ? t.lib[0] : t.lib, id))) tex.add(i);
      });
      const own: number[] = [], lent: number[] = [];
      (L.materials ?? []).forEach((m: Any, i: number) => {
        if (names(m?.name, id)) own.push(mb + i);
        else if (tex.size && m?.tex && Object.values(m.tex).some((t) => tex.has(t as number))) lent.push(mb + i);
      });
      for (const m of own.length ? own : lent) { M.mats.add(m); any = true; }
      if (tex.size) { M.tex.set(li, tex); any = true; }
      if (any) M.layers.add(li);
    });
    if (this.named.size > 64) this.named.clear();
    this.named.set(id, N);
    return N;
  }

  drawn(id: string, x: number, z: number, r = NEAR): boolean | null {
    const N = this.find(id);
    if (!N.layers.size) return null;
    const P = this.P;
    for (const c of P.cells) {
      if (!N.layers.has(c.layer) || !P.live(c.i) || gap(c.cell, x, z) > r + SPILL) continue;
      for (const p of P.pieces(c.i)) {
        if (N.models.size) for (let k = 0; k < p.ni; k++) {
          const t = k * 16;
          if (N.models.has(p.u[t + 12]) && !p.offI[k] && Math.hypot(p.f[t + 3] - x, p.f[t + 11] - z) < r && this.copyInBand(p, k)) return true;
        }
        if (N.mats.size) for (let k = 0; k < p.nc; k++) {
          const t = k * 16;
          if (p.offC[k] || !N.mats.has(p.cu[t + 7])) continue;
          if (Math.hypot(p.cf[t] - x, p.cf[t + 2] - z) - Math.min(p.cf[t + 3], 20) < r && this.inBand(p, k)) return true;
        }
      }
    }
    return this.listed(N, x, z);
  }

  private listed(N: Named, x: number, z: number) {
    const P = this.P;
    let found = false;
    for (const c of P.cells) {
      const tex = N.tex.get(c.layer);
      if (!tex || gap(c.cell, x, z) > CLOSE || !c.cell.tex?.some((t: number) => tex.has(t))) continue;
      if (!P.live(c.i)) { if (P.wanted(c.i)) return false; continue; }
      if (!found) for (const p of P.pieces(c.i)) for (let k = 0; k < p.nc && !found; k++) {
        const t = k * 16;
        found = !p.offC[k] && Math.hypot(p.cf[t] - x, p.cf[t + 2] - z) < CLOSE && this.inBand(p, k);
      }
    }
    return found;
  }

  front(id: string, x: number, z: number): string {
    const d = this.drawn(id, x, z);
    return d ? '' : d === null ? 'shopfront not baked' : 'shopfront not drawn';
  }

  asset(id: string, x: number, z: number, layer?: string, strict = false): string {
    if (this.knows(`h:${id}`)) return this.hero(id, 9);
    const d = this.drawn(id, x, z);
    if (d) return '';
    if (strict || (d === false && this.find(id).models.size)) return 'asset not resident';
    return this.area(x, z, layer);
  }

  peek(id: string): string {
    const V = this.W.views?.(), K = this.W.services.interiors?.peek;
    if (!V) return 'no window views on this engine';
    if (V.usable === false) return 'no window views';
    if (V.open().some((v) => (!id || v.interior === id) && (v.share ?? 1) > 0)) return '';
    const qs: Any[] = (K?.sites ?? []).filter((q: Any) => !id || q.s?.interior === id);
    if (!qs.length) return K?.sites ? 'window view not installed' : 'window view not open';
    const q = qs.reduce((a, b) => (b.d < a.d ? b : a));
    return `window view ${q.failed ? 'failed' : q.shell ? 'not open' : q.job ? 'loading' : 'idle'} at ${Math.round(q.d)} m`;
  }
}

export const KINDS = ['hero', 'bld', 'area', 'front', 'asset', 'peek'];

export function answer(S: Scenery, kind: string, a: Any[], strict = false): string {
  switch (kind) {
    case 'hero': return S.hero(a[0], a[1] ?? 0, a[2] ?? 0);
    case 'bld': return S.bld(a[0], a[1], a[2]);
    case 'area': return S.area(a[0], a[1], a[2] ?? 'world');
    case 'front': return S.front(a[0], a[1], a[2]);
    case 'asset': return S.asset(a[0], a[1], a[2], a[3] ?? undefined, strict);
    case 'peek': return S.peek(a[0] ?? '');
    default: return `unknown check ${kind}`;
  }
}
