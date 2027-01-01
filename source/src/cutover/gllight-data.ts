

type Any = any;
type RGB = [number, number, number];

export const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
export const smooth = (a: number, b: number, x: number) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const rgb = (v: Any): RGB | null => (Array.isArray(v) && v.length >= 3 ? [Math.max(0, num(v[0], 0)), Math.max(0, num(v[1], 0)), Math.max(0, num(v[2], 0))] : null);
const top = (c: ArrayLike<number> | null | undefined) => (c ? Math.max(c[0], c[1], c[2]) : 0);
const lum = (c: ArrayLike<number>) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const lin = (v: number) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
export const hash = (i: number) => { let h = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

export const inflate = (b: ArrayBuffer | Uint8Array): Promise<ArrayBuffer> =>
  new Response(new Blob([b as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer();

export type Get = (path: string) => Promise<Response | null>;

const FAMILY: Record<string, number> = { standard: 0, facade: 1, ground: 2, foliage: 3, glass: 4, decal: 5 };
export const familyOf = (m: Any): number => (typeof m?.family === 'number' ? m.family & 255 : FAMILY[m?.family ?? 'standard'] ?? 0);
const slot = (m: Any, k: string): number => { const t = m.tex?.[k]; return typeof t === 'number' && t >= 0 ? t : -1; };
export const packed = (m: Any) => { const f = familyOf(m); return ((f >= 112 && f <= 127) || (f >= 168 && f <= 173)) && !!((m.param ?? 0) & 1); };


export interface BakedLamp { x: number; y: number; z: number; r: number; g: number; b: number; intensity: number; range: number; power: number; share: number; height: number; kind: string; owner: string }

export function lampPower(i: number, range: number) {
  const ref = Math.max(1, range / 3);
  return (i < 0 ? 1.1 : i <= 0 ? 0 : 0.32 * Math.log2(1 + i * 2.5)) * ref * ref;
}

export function decodeLamps(buf: ArrayBuffer, tx: number, tz: number, kinds: string[]): BakedLamp[] {
  const d = new DataView(buf), n = d.getUint32(0, true), nt = d.getUint32(4, true), r0 = 16 + nt * 16, t0 = r0 + n * 12;
  const { keys = [] } = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, t0, d.getUint32(8, true))) || '{}');
  const types = Array.from({ length: nt }, (_, k) => {
    const o = 16 + k * 16, intensity = d.getFloat32(o + 4, true), range = d.getFloat32(o + 8, true);
    return { r: lin(d.getUint8(o)), g: lin(d.getUint8(o + 1)), b: lin(d.getUint8(o + 2)), kind: kinds[d.getUint8(o + 3)] ?? 'other', intensity, range, power: lampPower(intensity, range) };
  });
  const out: BakedLamp[] = [];
  for (let k = 0; k < n; k++) {
    const o = r0 + k * 12, t = types[d.getUint16(o + 6, true)], id = d.getUint16(o + 8, true);
    if (!t || !(t.power > 0) || !(t.range > 0)) continue;
    out.push({ ...t, x: tx + d.getUint16(o, true) / 100, z: tz + d.getUint16(o + 2, true) / 100, y: d.getInt16(o + 4, true) / 100,
      share: d.getUint8(o + 10) / 255, height: d.getUint8(o + 11) / 4, owner: id ? keys[id - 1] ?? '' : '' });
  }
  return out;
}

export class LampTiles {
  readonly size: number;
  readonly x0: number;
  readonly z0: number;
  private M: Any;
  private files = new Map<string, Uint8Array>();
  constructor(M: Any) {
    if (M?.version !== 1 || !M.tiles?.at) throw new Error(`unsupported lamp layout ${M?.version}`);
    this.M = M; this.size = M.tiles.n * (M.cell ?? 1); this.x0 = M.x0; this.z0 = M.z0;
  }
  static async open(get: Get): Promise<LampTiles | null> {
    const r = await get('night/lamps.json');
    if (!r) return null;
    const T = new LampTiles(await r.json());
    const names = new Set<string>(Object.values<Any>(T.M.tiles.at).map((a) => a[2] ?? T.M.tiles.file ?? 'lamps.bin'));
    await Promise.all([...names].map(async (f) => { const b = await get(`night/${f}`); if (b) T.files.set(f, new Uint8Array(await b.arrayBuffer())); }));
    return T;
  }
  near(x: number, z: number, r: number): string[] {
    const s = this.size, out: string[] = [];
    for (let i = Math.floor((x - r - this.x0) / s); i <= Math.floor((x + r - this.x0) / s); i++)
      for (let j = Math.floor((z - r - this.z0) / s); j <= Math.floor((z + r - this.z0) / s); j++) if (this.M.tiles.at[`${i}_${j}`]) out.push(`${i}_${j}`);
    return out;
  }
  gap(key: string, x: number, z: number) {
    const [i, j] = key.split('_').map(Number), s = this.size, cx = this.x0 + (i + 0.5) * s, cz = this.z0 + (j + 0.5) * s;
    return Math.hypot(Math.max(0, Math.abs(x - cx) - s / 2), Math.max(0, Math.abs(z - cz) - s / 2));
  }
  async tile(key: string): Promise<BakedLamp[]> {
    const [off, len, f] = this.M.tiles.at[key], [i, j] = key.split('_').map(Number), b = this.files.get(f ?? this.M.tiles.file ?? 'lamps.bin');
    return b ? decodeLamps(await inflate(b.subarray(off, off + len)), this.x0 + i * this.size, this.z0 + j * this.size, this.M.kinds ?? []) : [];
  }
}


const CURVES = [
  [0.45, 0.35, 0.3, 0.3, 0.3, 0.35, 0.5, 0.8, 1.2, 1.4, 1.4, 1.4, 1.4, 1.4, 1.4, 1.4, 1.3, 1.2, 1.1, 1, 0.95, 0.85, 0.7, 0.55],
  [0.7, 0.5, 0.35, 0.28, 0.25, 0.3, 0.45, 0.7, 0.7, 0.6, 0.5, 0.5, 0.5, 0.5, 0.5, 0.55, 0.7, 0.85, 0.95, 1, 1.05, 1.05, 1, 0.85],
  [0.6, 0.45, 0.35, 0.3, 0.3, 0.3, 0.45, 0.7, 0.9, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0.95, 0.85, 0.75],
  [0.75, 0.7, 0.65, 0.65, 0.65, 0.7, 0.8, 0.9, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0.95, 0.9, 0.8],
];
const wrap = (h: number) => ((h % 24) + 24) % 24;
export function occupancyAt(hour: number, out: number[] = [0, 0, 0, 0]) {
  const h = wrap(hour), i = Math.floor(h), t = h - i;
  for (let k = 0; k < 4; k++) out[k] = CURVES[k][i] + (CURVES[k][(i + 1) % 24] - CURVES[k][i]) * t;
  return out;
}
export function landmarkAt(hour: number) {
  const h = wrap(hour);
  if (h >= 12 || h < 0.5) return 1;
  if (h < 2.5) return 1 - ((h - 0.5) / 2) * 0.55;
  return h < 8 ? 0.45 : h < 9 ? 0.45 + (h - 8) * 0.55 : 1;
}
const HOURS = [[7, 21.5], [11, 24], [16, 26], [10, 21], [10, 20], [10, 20], [8.5, 19], [7.5, 23.5], [0, 40], [0, 40]];

type Spans = [number, number][] | null;
export function spans(list: Any): Spans {
  if (!Array.isArray(list)) return null;
  const all: [number, number][] = [];
  for (const s of list) {
    const a = num(s?.[0], NaN), b = num(s?.[1], NaN);
    if (!(b > a)) continue;
    if (b - a >= 24) return null;
    const k = -24 * Math.floor(a / 24);
    for (const d of [-24, 0, 24]) all.push([a + k + d, b + k + d]);
  }
  all.sort((p, q) => p[0] - q[0]);
  const out: [number, number][] = [];
  for (const s of all) { const l = out[out.length - 1]; if (l && s[0] <= l[1]) l[1] = Math.max(l[1], s[1]); else out.push([s[0], s[1]]); }
  return out.some(([a, b]) => b - a >= 24) ? null : out;
}
export function openAt(S: Spans, hour: number, w = 0.05) {
  if (!S) return 1;
  const h = wrap(hour);
  let v = 0;
  for (const [a, b] of S) { const e = Math.min(w, (b - a) / 2); v = Math.max(v, smooth(-e, e, Math.min(h - a, b - h))); }
  return v;
}
const CURVE: Record<string, [number, number] | null> = { facade: [0.15, 0.6], hero: [0.15, 0.8], shop: [0.05, 0.6], dress: [0.15, 0.75], linear: null, always: [0.15, 0.8], shell: [0.2, 0.75], model: [0.1, 0.6] };
export const ramp = (when: string, night: number) => { const c = CURVE[when]; return c ? smooth(c[0], c[1], night) : night; };


export const KIND = { none: 0, glow: 1, wall: 2, room: 3, shop: 4, deck: 5 } as const;
export const SRC = { none: 0, albedo: 1, texel: 2, mask: 3, shell: 4, carried: 5 } as const;
export const BIT = { back: 8, cover: 16, flicker: 32, flats: 64 } as const;
export const WIDE = 4, PER_ROW = 256;
export const LOOK = { room: 0.3, upper: 0.36, shop: 0.45, closed: 0.2, model: 1, top: 3 };

interface Glow { at: number; c: RGB; when: string; day: number; hours: number; blend: boolean }
interface Room { at: number; c: RGB; shop: boolean; th: number; fixed: number; hours: number; wake: number }

export interface NightInput {
  layers: Any[];
  files: (Any | null)[];
  styles: Float32Array | null;
  facade: Float32Array | null;
  shops: { table: Float32Array; base: number; rooms: number } | null;
}

export async function readNight(layers: Any[], get: Get): Promise<NightInput> {
  const json = async (p: string) => { try { const r = await get(p); return r ? await r.json() : null; } catch { return null; } };
  const floats = async (p: string, zipped = false) => {
    try {
      const r = await get(p);
      if (!r) return null;
      let b = await r.arrayBuffer();
      if (zipped) b = await inflate(b).catch(() => b);
      return new Float32Array(b, 0, b.byteLength >> 2);
    } catch { return null; }
  };
  const has = (L: Any, ...f: number[]) => (L.materials ?? []).some((m: Any) => f.includes(familyOf(m)));
  const styled = layers.find((L) => L.bldg?.styles);
  const likely = (L: Any) => L.night !== false && (L.night || /furn|facade|bldg|shop|sign|hero|landmark/i.test(L.name ?? ''));
  const [files, styles, facade, shops] = await Promise.all([
    Promise.all(layers.map((L) => (likely(L) ? json(`${L.name}/${typeof L.night === 'string' ? L.night : 'night.json'}`) : null))),
    styled ? floats(`${styled.name}/${styled.bldg.styles}`) : null,
    layers.some((L) => has(L, 33)) ? floats('ultra/facade/table.bin', true) : null,
    layers.some((L) => has(L, 97, 98)) ? Promise.all([json('ultra/shops/views.json'), floats('ultra/shops/table.bin')]).then(([v, table]) => (v && table ? { table, base: v.base ?? 96, rooms: v.rooms ?? (v.end - v.base) / 8 } : null)) : null,
  ]);
  return { layers, files, styles, facade, shops };
}

export const WET = { none: 0, paving: 1, soft: 2, any: 3 } as const;
const HOW = { fixed: 0, painted: 1, pane: 2, room: 3, styled: 4 } as const;

export function classOf(m: Any): [number, number, number] {
  const f = familyOf(m), p = (m.param ?? 0) >>> 0;
  if (f >= 16 && f <= 19) return [WET.paving, 0, 0];
  if (f === 2) { const k = p & 255; return [k === 1 || k === 5 || p & 65536 ? WET.soft : k === 7 ? WET.none : k ? WET.paving : WET.any, 0, 0]; }
  if (f === 3) return [WET.soft, 1, 0];
  if (f === 33 || f === 34 || f === 97 || f === 98) return [WET.none, 0, 1];
  if (f === 4) return [WET.none, 0, (m.color?.[3] ?? 1) >= 0.99 && (m.metal ?? 0) > 0.5 ? 1 : 0];
  if (f === 99 || f === 100 || f === 120 || f === 121 || f === 5) return [WET.none, 0, 0];
  if (f === 101 || /roof|shingle/i.test(m.name ?? '')) return [WET.soft, 0, 0];
  return [WET.any, 0, 0];
}

export class NightTable {
  readonly data: Float32Array;
  readonly rows: number;
  readonly count: number;
  readonly index: number;
  private byMat: Int32Array[] = [];
  private how: Uint8Array[] = [];
  private glows: Glow[] = [];
  private rooms: Room[] = [];
  private hours: Spans[] = [null];
  private open = new Float32Array(0);
  readonly masks: [number, number, number][] = [];
  private names: string[] = [];
  private fallback = new Map<number, number>();
  private base: number[] = [];
  private styleAt = 0; private nStyle = 0;
  private facadeAt = 0; private nFacade = 0;
  private roomAt = 0; private nRoom = 0;
  private plainAt = 0;
  private nMat = 0;
  readonly stats = { glows: 0, masks: 0, styles: 0, panes: 0, rooms: 0, files: 0 };

  constructor(I: NightInput) {
    const recs: number[][] = [], seen = new Map<string, number>();
    const guessed = new Map<number, number>();
    const guessHours = (k: number) => {
      const H = HOURS[k];
      if (!H || H[0] <= 0) return 0;
      if (!guessed.has(k)) guessed.set(k, this.hours.push(spans([H])) - 1);
      return guessed.get(k)!;
    };
    const roomRows: Any[] = [];
    let total = 0;
    for (const L of I.layers) total += L.materials?.length ?? 0;
    this.index = Math.ceil((total + 1024) / WIDE); this.nMat = this.index * WIDE;
    const known = total;
    for (let i = 0; i < this.index; i++) recs.push([]);
    total = 0;

    I.layers.forEach((L, li) => {
      const M: Any[] = L.materials ?? [], F = I.files[li], list = F?.materials ?? null;
      const by = new Int32Array(M.length), how = new Uint8Array(M.length);
      this.byMat.push(by); this.how.push(how); this.base.push(total); this.names.push(L.name);
      if (F) this.stats.files++;
      const map = new Map<number, number>();
      const H = (i: Any) => {
        if (!Number.isInteger(i) || i < 0 || !Array.isArray(F?.hours?.[i])) return 0;
        if (!map.has(i)) map.set(i, this.hours.push(spans(F.hours[i])) - 1);
        return map.get(i)!;
      };
      const furn = /furn|road|prop|detail/i.test(L.name ?? '');
      const derive = !list && /shop|sign|hero|landmark/i.test(L.name ?? '');
      for (let i = 0; i < M.length; i++) {
        const m = M[i], f = familyOf(m);
        if (!m) continue;
        if (f === 1) { if (m.param) how[i] = HOW.painted; continue; }
        if (f === 33) { how[i] = HOW.pane; continue; }
        if (f === 97 || f === 98) { how[i] = HOW.room; continue; }
        if (f === 4) { if ((m.color?.[3] ?? 1) >= 0.99 && (m.metal ?? 0) > 0.9 && slot(m, 'color') < 0) how[i] = HOW.styled; continue; }
        if ((f >= 16 && f <= 19) || f === 99 || f === 2 || f === 3) continue;
        const g = this.glow(L, m, f, list?.[i], furn, derive);
        if (!g) continue;
        const hours = H(g.hours);
        if (g.mask >= 0) { this.masks.push([li, i, g.mask]); this.stats.masks++; }
        const put = (c: RGB, src: number) => {
          const key = JSON.stringify([c, g.when, g.day, hours, g.blend, src, g.bits, g.knee, g.back]);
          let at = seen.get(key);
          if (at === undefined) {
            at = recs.push([0, 0, 0, g.knee, ...(g.back ?? [0, 0, 0, 1]), KIND.glow, src | g.bits, 0, 0, 0, 0, 0, 0]);
            seen.set(key, at);
            this.glows.push({ at, c, when: g.when, day: g.day, hours, blend: g.blend });
          }
          return at;
        };
        by[i] = put(g.c, g.src);
        if (g.mask >= 0) this.fallback.set(total + i, g.src === SRC.shell ? 0 : f === 118 ? put(g.c, SRC.texel) : put(g.c.map((v) => Math.min(v * 0.25, 2)) as RGB, SRC.texel));
      }
      total += M.length;
      if (F && Array.isArray(F.rooms)) {
        const names: string[] = F.roomFields ?? ['threshold', 'glow', 'hours', 'r', 'g', 'b'];
        const col = (k: string) => names.indexOf(k), off = Math.max(0, Math.floor(num(F.roomBase, 0)));
        const cT = col('threshold'), cG = col('glow'), cH = col('hours'), cR = col('r'), cGr = col('g'), cB = col('b'), cF = col('fixed'), cS = col('scaled');
        F.rooms.forEach((row: Any, j: number) => {
          if (!Array.isArray(row)) return;
          const v = (c: number, d: number) => (c >= 0 ? num(row[c], d) : d);
          const th = v(cT, -1), gl = v(cG, -1), h = H(v(cH, -1)), tint = cR >= 0 ? rgb([row[cR], row[cGr], row[cB]]) : null;
          if (th < 0 && !(gl > 0) && !h && !(tint && top(tint) > 0)) return;
          roomRows[off + j] = { th, gl, h, tint: tint && top(tint) > 0 ? tint : null, fixed: v(cF, 0), scaled: v(cS, -1) };
        });
      }
    });

    const wall = (bay: number, floorH: number, w: number, h: number, sill: number, mode: number, seed: number, lit: number, room: number, lift: number, group: number, fw: number) => {
      const cx = Math.max(bay, 0.3), cy = Math.max(floorH, 0.5), shape = Math.min(7, Math.max(0, Math.round(mode) - 1)), k = Math.min(3, Math.max(0, Math.round(room)));
      const cont = (shape === 3 || shape === 4) && lift > -1.5;
      const rw = cx * Math.max(1, Math.floor((cont ? [6, 4.5, 8, 8][k] : 3.4) / cx + 0.5));
      const deck = shape === 6 || fw < -0.5;
      const fill = fw < -0.5 ? Math.max(1, (Math.round(-fw) % 64) % 8) : 1;
      const hw = cont ? rw / 2 : Math.min(Math.max(w, 0.2), cx) / 2, hh = Math.min(Math.max(h, 0.2), cy) / 2;
      return [rw, cy, hw, hh, cont ? rw / 2 : cx / 2, sill + hh, seed % 997, lit, deck ? KIND.deck : KIND.wall, deck ? fill : k, (cont ? 1 : 0) | (lift > 0.01 ? 2 : 0) | (shape === 4 ? 4 : 0), sill + h / 2 - floorH / 2, cx, Math.max(1, group), 0, 0];
    };
    this.plainAt = recs.push(wall(3.2, 3.6, 1.6, 1.8, 0.9, 1, 17, 0.4, 0, 0, 1, 0));
    const S = I.styles;
    if (S) {
      this.styleAt = recs.length + 1; this.nStyle = S.length >> 5;
      for (let o = 0; o + 32 <= S.length; o += 32) recs.push(wall(S[o + 31] > 0.05 ? S[o + 31] : 3.2, S[o], S[o + 1], S[o + 2], S[o + 3], S[o + 4], S[o + 16], S[o + 17], S[o + 18], S[o + 27], S[o + 23], S[o + 15]));
    }
    const G = I.facade;
    if (G) {
      this.facadeAt = recs.length + 1; this.nFacade = G.length >> 5;
      for (let o = 0; o + 32 <= G.length; o += 32) recs.push(wall(G[o], G[o + 1], G[o + 2], G[o + 3], G[o + 4], G[o + 16], G[o + 18], Math.round(G[o + 24]) & 4 ? 0 : G[o + 25], G[o + 19], G[o + 26], G[o + 15], 0));
    }

    const nRoom = I.shops ? I.shops.rooms : roomRows.length;
    this.roomAt = recs.length + 1; this.nRoom = nRoom;
    for (let j = 0; j < nRoom; j++) {
      const T = I.shops?.table, o = ((I.shops?.base ?? 0) + j * 8) * 4, R = roomRows[j];
      const seed = T ? T[o + 4] : 1 + hash(j) * 996, kind = T ? Math.min(9, Math.max(0, T[o + 3] | 0)) : 3;
      const x0 = T ? T[o + 12] : 0, y0 = T ? T[o + 13] : 0.5, x1 = T ? T[o + 14] : 4, y1 = T ? T[o + 15] : 3;
      const hw = Math.max((x1 - x0) / 2, 0.1), hh = Math.max((y1 - y0) / 2, 0.1);
      const hero = R ? R.th >= 0 : T ? y0 >= 1.6 || hh < 0.6 || kind >= 8 : false;
      const a = hash(j * 3 + 1), b = hash(j * 3 + 2);
      let c: RGB, th = 0, fixed = 0, hours = R?.h ?? 0, wake = a;
      if (hero) {
        let gl = R?.gl ?? -1;
        fixed = R?.fixed ?? 0;
        if (R?.scaled >= 0) gl = R.scaled; else if (fixed > 0 && gl > 0.19 && Math.abs(gl - 0.19) > 0.002) gl *= 0.2;
        const k = gl < 0 ? 1 : Math.min(gl / 0.19, 3);
        th = R && R.th >= 0 ? R.th : seed / (997 * 0.3);
        const v = (wake = (th * 27.5 + 0.37) % 1), t = clamp01(v * 1.3);
        c = v > 0.9 ? [1, 0.93, 0.84] : [1, 0.52 + 0.18 * t, 0.22 + 0.2 * t];
        const own = R?.tint && Math.abs(R.tint[0] - 1) + Math.abs(R.tint[1] - 0.72) + Math.abs(R.tint[2] - 0.42) >= 0.02 ? R.tint : null;
        if (own) { const s = lum(c) / Math.max(lum(own), 0.1); c = [own[0] * s, own[1] * s, own[2] * s]; }
        const p = k * (fixed ? 1 : 0.7 + 0.55 * b) * LOOK.upper;
        c = [c[0] * p, c[1] * p, c[2] * p];
      } else {
        const k = R?.gl >= 0 ? Math.min(Math.sqrt(R.gl / 0.65), 1.6) : 1, t = 0.5 + 0.3 * b;
        if (!R) hours = guessHours(kind);
        c = [1, 0.85 - 0.19 * t, 0.7 - 0.32 * t];
        if (R?.tint) { const l = Math.max(lum(R.tint), 0.1); c = c.map((v, i) => v * (0.5 + (0.5 * Math.min(R.tint[i] / l, 2)))) as RGB; }
        const p = k * (0.75 + 0.25 * b) * LOOK.shop;
        c = [c[0] * p, c[1] * p, c[2] * p];
      }
      const bay = T && T[o + 30] > 0.5 ? T[o + 30] : Math.max(hw * 2 / Math.max(1, Math.round(hw * 2 / 3.5)), 1);
      const at = recs.push([0, 0, 0, seed, (x0 + x1) / 2, (y0 + y1) / 2, hw, hh, hero ? KIND.room : KIND.shop, bay, 0, 0, 0, 0, 0, 0]);
      if (top(c) > 0 && (th < 1.02 || fixed >= 2)) this.rooms.push({ at, c, shop: !hero, th, fixed, hours, wake });
    }

    this.count = recs.length + 1;
    this.rows = Math.max(1, Math.ceil(this.count / PER_ROW));
    this.data = new Float32Array(this.rows * PER_ROW * WIDE * 4);
    recs.forEach((r, i) => this.data.set(r, (i + 1) * 16));
    for (let i = known; i < this.nMat; i++) this.data[16 + i * 4 + 2] = WET.any;
    I.layers.forEach((L, li) => (L.materials ?? []).forEach((m: Any, i: number) => {
      if (!m) return;
      const o = 16 + (this.base[li] + i) * 4, how = this.how[li][i], [wet, leaf, glass] = classOf(m), p = (m.param ?? 0) >>> 0;
      this.data[o] = how ? this.first(how) : this.byMat[li][i];
      this.data[o + 1] = how;
      this.data[o + 2] = wet | (leaf << 2) | (glass << 3);
      if (how === HOW.painted) this.data[o + 3] = p & 0xffff;
    }));
    this.open = new Float32Array(this.hours.length).fill(1);
    Object.assign(this.stats, { glows: this.glows.length, styles: this.nStyle, panes: this.nFacade, rooms: this.rooms.length });
  }

  private glow(L: Any, m: Any, f: number, e: Any, furn: boolean, derive: boolean) {
    const c = packed(m) ? slot(m, 'emissive') : slot(m, 'color'), t = slot(m, 'emissive'), carried = packed(m) ? 0 : top(m.emissive);
    const name: string = m.name ?? '';
    const out = (col: RGB, src: number, when: string, o: Partial<{ day: number; hours: number; blend: boolean; bits: number; knee: number; back: number[] | null; mask: number }> = {}) =>
      ({ c: col, src, when, day: 0, hours: -1, blend: false, bits: 0, knee: 0, back: null as number[] | null, mask: -1, ...o });
    if (e && typeof e === 'object') {
      const em = rgb(e.emissive), g = Array.isArray(e.gain) ? num(e.gain[0], 0) : num(e.gain, 0);
      let when: string = e.when in CURVE ? e.when : furn ? 'linear' : 'hero';
      const want = Number.isInteger(e.tex) && e.tex >= 0 && e.tex < (L.textures?.length ?? 0) ? e.tex : -1;
      if (want >= 0 && (/farshell/.test(name) || /farshells\//.test(L.textures[want]?.src ?? ''))) when = 'shell';
      const back = Array.isArray(e.back) && e.back.length >= 3 ? [...rgb(e.back)!, num(e.back[3], 1)] : null;
      let bits = num(e.flicker, 0) > 0.5 || e.flicker === true ? BIT.flicker : 0;
      if (when === 'shell') return want >= 0 && em && t < 0 ? out(em, SRC.shell, when, { mask: want }) : null;
      if (em && top(em) > 0) {
        let col = em, src: number = want < 0 ? SRC.none : want === c ? SRC.texel : SRC.mask, knee = furn ? 0 : LOOK.top;
        if (src === SRC.mask && (packed(m) || t >= 0 || carried > 0)) {
          src = c >= 0 ? SRC.texel : SRC.none;
          if (f !== 118) col = col.map((v) => Math.min(v * 0.25, 2)) as RGB;
        }
        const near = rgb(e.near);
        if (near) col = near;
        if (want < 0 && c >= 0 && !furn) {
          const p = top(col);
          if (f === 100) { src = SRC.albedo; col = col.map((v) => (v / p) * Math.min(p, 1)) as RGB; if (/flat|upper|_up_|apart|office|resid/i.test(name)) bits |= BIT.flats; }
          else if (p > 0.5 && slot(m, 'normal') >= 0) return null;
        }
        if (f === 100) { knee = 1.2 * LOOK.model; bits |= BIT.cover; }
        return out(col, src, when, { day: num(e.day, 0), hours: e.hours, bits, knee, mask: src === SRC.mask ? want : -1 });
      }
      if (g === 0 && Array.isArray(e.gain) && num(e.gain[1], 0) > 0) return out([0, 0, 0], SRC.none, when);
      if (g > 0) {
        const day = Array.isArray(e.gain) ? num(e.gain[1], 0) / g : num(e.day, 0);
        const blend = !!back || !!(bits & BIT.flicker) || /(^|\/)sign$/.test(name), deck = !furn && /(^|\/)deck/.test(name);
        const masked = back && back[3] <= 1.001 && c >= 0;
        if (masked) bits |= BIT.back;
        if (deck) bits |= BIT.cover;
        return out(deck ? [g, g * 0.93, g * 0.82] : [g, g, g], masked ? SRC.texel : SRC.albedo, when, { day, hours: e.hours, blend, bits, knee: deck ? 1 : furn ? 0 : LOOK.top, back: masked ? back : null });
      }
      return null;
    }
    if (f === 100) {
      const gain = ((m.param ?? 0) & 255) / 64, warm = (((m.param ?? 0) >>> 8) & 255) / 255, k = gain * 0.64 * LOOK.model;
      if (carried > 0 && gain > 0.2 && gain < 0.45) return out([LOOK.model, LOOK.model, LOOK.model], SRC.carried, 'model', { knee: 1.2, bits: BIT.cover });
      return out([k, (0.9 - 0.16 * warm) * k, (0.8 - 0.3 * warm) * k], SRC.albedo, 'model', { knee: 1.2, bits: BIT.cover });
    }
    if (derive && f === 0 && carried > 0.02 && !((m.flags ?? 0) & 4) && (m.color?.[3] ?? 1) >= 0.99) {
      const k = Math.min(2.5, Math.max(0.25, 0.9 / carried)) * (t === c ? 1 : 1.2);
      return out([k, k, k], SRC.carried, 'hero');
    }
    return null;
  }

  fit(mats: { id: number; layer: string; local: number; src: Any }[], has: (m: Any) => boolean) {
    const of = new Map(this.names.map((n, i) => [n, i])), D = this.data;
    const old = D.slice(16, 16 + this.nMat * 4);
    for (const m of mats) {
      const o = 16 + m.id * 4, li = of.get(m.layer);
      if (m.id >= this.nMat) break;
      if (li === undefined || m.local >= this.how[li].length) { const [wet, leaf, glass] = classOf(m.src); D.set([0, 0, wet | (leaf << 2) | (glass << 3), 0], o); continue; }
      const k = this.base[li] + m.local;
      D.set(old.subarray(k * 4, k * 4 + 4), o);
      const alt = this.fallback.get(k);
      if (alt !== undefined && !has(m)) D[o] = alt;
    }
  }

  get ranges() { return { materials: this.nMat, plain: this.plainAt, styles: [this.styleAt, this.nStyle], panes: [this.facadeAt, this.nFacade], rooms: [this.roomAt, this.nRoom] }; }
  private first(how: number) { return how === HOW.pane ? this.facadeAt : how === HOW.room ? this.roomAt : this.styleAt; }

  entry(layer: number, mat: number, extra: number): number {
    switch (this.how[layer]?.[mat]) {
      case undefined: return 0;
      case HOW.fixed: return this.byMat[layer][mat] ?? 0;
      case HOW.pane: return extra < this.nFacade ? this.facadeAt + extra : this.plainAt;
      case HOW.room: return extra < this.nRoom ? this.roomAt + extra : this.plainAt;
      default: return extra > 0 && extra <= this.nStyle ? this.styleAt + extra - 1 : this.plainAt;
    }
  }

  drive(hour: number, night: number) {
    const D = this.data, fade = smooth(0, 0.08, night), left = landmarkAt(hour);
    for (let i = 1; i < this.hours.length; i++) this.open[i] = openAt(this.hours[i], hour);
    for (const g of this.glows) {
      const n = ramp(g.when, night), level = g.hours ? 0.4 + 0.6 * this.open[g.hours] : 1, d = Math.min(g.day, 1);
      const k = g.when === 'shell' || g.when === 'model' ? n : g.blend ? (d + (1 - d) * n) * level : d + (1 - d) * n * level;
      const o = g.at * 16;
      for (let i = 0; i < 3; i++) D[o + i] = g.c[i] * k * fade;
    }
    for (const r of this.rooms) {
      let k: number;
      if (r.shop) k = (LOOK.closed + (1 - LOOK.closed) * this.open[r.hours]) * smooth(0.05 + r.wake * 0.15, 0.45 + r.wake * 0.15, night);
      else {
        const wake = r.fixed >= 2 ? smooth(0, 0.3, night) : r.fixed ? smooth(0.15, 0.8, night) : smooth(r.wake * 0.45 + 0.2, r.wake * 0.45 + 0.32, night);
        const on = r.th <= 0 || r.fixed >= 2 ? 1 : smooth(r.th - 0.015, r.th + 0.015, (r.fixed ? 1 : left) * 1.03 - 0.015);
        k = on * wake * (0.2 + 0.8 * this.open[r.hours]);
      }
      const o = r.at * 16;
      for (let i = 0; i < 3; i++) D[o + i] = r.c[i] * k;
    }
  }
}
