import { lum, TABLE, type RGB, type SlateLayer, type SlateMaterial, type SlateTexture, type Tables } from './glshade-families.ts';

export const REC = 6;

export const WIN = { shape: 7, cont: 8, coat: 16, rail: 32, transom: 64, noOuter: 128, home: 256, shop: 512, calm: 1024 };
export const NO_GROUND = -1e4;

export interface Range { at: number; n: number }
export interface SideTables { data: Float32Array; count: number; ranges: Record<number, Range>; mat: Tables }

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const fin = (v: number, d = 0) => (Number.isFinite(v) ? v : d);
const pack = (r: number, g: number, b: number) => { const q = (v: number) => Math.round(Math.sqrt(clamp(fin(v), 0, 1)) * 255); return q(r) + q(g) * 256 + q(b) * 65536; };

export function glassF0(c: RGB, coat: boolean, area = 2): RGB {
  const l = Math.max(lum(c), 0.004), hue = c.map((v) => clamp(v / l, 0.5, 1.8));
  const coated = coat || (area > 3 && (l > 0.13 || (c[2] > c[0] * 3.5 && l > 0.08)));
  if (!coated) return [0.125, 0.132, 0.134].map((v, i) => v * (1 + (hue[i] - 1) * 0.15)) as RGB;
  const k = clamp(0.12 + l * 0.5, 0.14, 0.24), blue = clamp((c[2] / Math.max(c[0], 0.004) - 1.3) * 1.5, 0, 1), B = [0.11, 0.155, 0.24];
  return hue.map((h, i) => h * k + (B[i] - h * k) * blue) as RGB;
}

interface Win {
  cell: [number, number]; size: [number, number]; mid: [number, number]; grp?: number; sill?: number;
  frame?: RGB; fw?: number; f0: RGB; flags: number; seed: number; ground?: number; across?: number; tall?: number;
  grid?: [number, number]; lamp?: number; trim?: RGB; accent?: RGB;
}
function put(o: Float32Array, i: number, w: Win) {
  const fr = (w.frame ?? [0.05, 0.05, 0.05]).map((v) => clamp(fin(v), 0, 0.7)), g = w.grid ?? [1, 1], t = w.trim ?? [0.6, 0.55, 0.45], a = w.accent ?? [0.1, 0.03, 0.03];
  o.set([w.cell[0], w.cell[1], w.size[0], w.size[1], w.mid[0], w.mid[1], w.grp ?? 1, w.sill ?? 0.9, fr[0], fr[1], fr[2], w.fw ?? 0,
    w.f0[0], w.f0[1], w.f0[2], w.flags, fin(w.seed) % 1000, Number.isFinite(w.ground) ? w.ground! : NO_GROUND, fin(w.across ?? 0), fin(w.tall ?? 0),
    Math.round(clamp(fin(g[0], 1), 1, 12)) + 16 * Math.round(clamp(fin(g[1], 1), 1, 12)), clamp(fin(w.lamp ?? 0.3), 0, 1), pack(t[0], t[1], t[2]), pack(a[0], a[1], a[2])], i * REC * 4);
}
const c3 = (t: Float32Array, i: number): RGB => [fin(t[i]), fin(t[i + 1]), fin(t[i + 2])];
const useOf = (room: number) => (room > 0.5 && room < 1.5 ? WIN.home : room > 1.5 && room < 2.5 ? WIN.shop : 0);
const barFlags = (bits: number) => (bits & 128 ? WIN.rail : 0) | (bits & 64 ? WIN.transom : 0) | (bits & 4096 ? WIN.noOuter : 0);

function style(o: Float32Array, i: number, t: Float32Array, s: number) {
  const fh = t[s], w = t[s + 1], h = t[s + 2], sill = t[s + 3], bay = t[s + 31], mode = Math.round(t[s + 4]), bits = Math.max(0, t[s + 11]) | 0;
  const kind = clamp(mode - 1, 0, 7), cont = (kind === 3 || kind === 4) && t[s + 27] > -1.5, coat = kind === 4;
  const ok = bay > 0.05 && fh > 0.5 && w > 0.1 && h > 0.1, fw = t[s + 15];
  const bars = !(bits & 2048) && (!(bits & 512) || (bits & 1024) !== 0);
  put(o, i, {
    cell: ok ? [bay, fh] : [3.2, 3.6], size: ok ? [w, h] : [3.2, 3.6], mid: ok ? [bay / 2, sill + h / 2] : [1.6, 1.8],
    grp: clamp(Math.round(t[s + 23]), 1, 8), sill: clamp(sill, 0.1, 1.2), frame: c3(t, s + 12),
    fw: (fw > 0 ? clamp(fw, 0.02, 0.2) : 0.05) * (bits & 2048 ? 0 : bars && ok ? 1 : -1),
    f0: glassF0(c3(t, s + 20), coat, w * h), flags: kind | (cont ? WIN.cont : 0) | (coat ? WIN.coat : 0) | barFlags(bits) | useOf(t[s + 18]),
    seed: t[s + 16], grid: [t[s + 6], t[s + 7]], lamp: t[s + 17], trim: c3(t, s + 8), accent: bits & 16 && !(bits & 32) ? c3(t, s + 24) : c3(t, s + 28),
  });
}

function glass(o: Float32Array, i: number, t: Float32Array, s: number, calm: boolean) {
  const cx = Math.max(fin(t[s]), 0.3), cy = Math.max(fin(t[s + 1]), 0.3), w = Math.max(fin(t[s + 2]), 0.1), h = Math.max(fin(t[s + 3]), 0.1);
  const sill = fin(t[s + 4]), mode = Math.round(t[s + 16]), bits = t[s + 17] | 0, fl = t[s + 24] | 0, kind = clamp(mode - 1, 0, 7);
  const seed = fin(t[s + 18]) + fin(t[s + 27]) * 2.26, use = useOf(t[s + 19]);
  const common = { seed, ground: t[s + 20], across: t[s + 21], tall: t[s + 22], lamp: t[s + 25] };
  if (calm) { put(o, i, { ...common, cell: [cx, cy], size: [w, h], mid: [cx / 2, sill + h / 2], sill: clamp(sill, 0.05, 1), f0: [0.11, 0.11, 0.11], flags: use | WIN.calm }); return; }
  const coat = mode === 5;
  if (fl & 4) {
    put(o, i, { ...common, cell: [1.5, 1.75], size: [1.5, 1.75], mid: [0.75, 0.875], sill: 0.6, frame: c3(t, s + 8), fw: 0.05, f0: glassF0(c3(t, s + 12), coat, 5), flags: 4 | WIN.cont | (coat ? WIN.coat : 0) | use });
    return;
  }
  const cont = (mode === 4 || mode === 5) && t[s + 26] > -1.5, bars = !(bits & 2048) && !(fl & 2) && (!(bits & 512) || (bits & 1024) !== 0);
  put(o, i, {
    ...common, cell: [cx, cy], size: [w, h], mid: [cx / 2, sill + h / 2], grp: cont ? 1 : clamp(Math.round(t[s + 15]), 1, 8),
    sill: fl & 1 && sill < 0.05 ? 0.8 : clamp(sill, 0.1, 1.1), frame: c3(t, s + 8), fw: bars ? clamp(t[s + 11], 0.02, 0.2) : 0,
    f0: glassF0(c3(t, s + 12), coat, w * h), grid: [t[s + 6], t[s + 7]],
    flags: kind | (cont ? WIN.cont : 0) | (coat ? WIN.coat : 0) | barFlags(bits) | use,
  });
}

function room(o: Float32Array, i: number, t: Float32Array, s: number) {
  const kind = t[s + 3], x0 = t[s + 12], y0 = t[s + 13], w = Math.max(fin(t[s + 14] - x0), 0.2), h = Math.max(fin(t[s + 15] - y0), 0.2);
  const wall = c3(t, s + 16), lampC = c3(t, s + 20), has = lum(wall) > 0.01;
  const tint = (has ? wall.map((v, c) => v * (lampC[c] || 1)) : [0.45, 0.42, 0.38]) as RGB;
  put(o, i, {
    cell: [0, 0], size: [w, h], mid: [fin(x0) + w / 2, fin(y0) + h / 2], sill: clamp(fin(y0), 0, 1.2), frame: [0.04, 0.04, 0.04], fw: 0.04,
    f0: [1, 1, 1], flags: (kind === 8 ? WIN.home : kind === 6 || kind === 9 ? 0 : WIN.shop),
    seed: t[s + 4], ground: t[s + 11], across: t[s + 19], tall: t[s + 23], lamp: t[s + 5], trim: tint, accent: c3(t, s + 8),
  });
}

export interface Raw {
  styles?: Float32Array | null; glass?: Float32Array | null; front?: Float32Array | null;
  rooms?: { table: Float32Array; base: number; count: number } | null;
  plan?: { rows: Float32Array; at: number; count: number } | null;
  mat?: Tables;
}

export function buildTables(R: Raw): SideTables {
  const n = (t?: Float32Array | null) => (t ? t.length >> 5 : 0);
  const sizes: [number, number][] = [[TABLE.style, n(R.styles)], [TABLE.glass, n(R.glass)], [TABLE.front, n(R.front)], [TABLE.room, R.rooms?.count ?? 0], [TABLE.street, R.plan?.count ?? 0]];
  const ranges: Record<number, Range> = { [TABLE.none]: { at: 0, n: 0 } };
  let count = 1;
  for (const [k, c] of sizes) { ranges[k] = { at: count, n: c }; count += c; }
  const o = new Float32Array(count * REC * 4);
  put(o, 0, { cell: [3.2, 3.6], size: [3.2, 3.6], mid: [1.6, 1.8], f0: [0.13, 0.135, 0.14], flags: 0, seed: 17, grid: [2, 2], lamp: 0.4 });
  for (let i = 0; i < ranges[TABLE.style].n; i++) style(o, ranges[TABLE.style].at + i, R.styles!, i * 32);
  for (let i = 0; i < ranges[TABLE.glass].n; i++) glass(o, ranges[TABLE.glass].at + i, R.glass!, i * 32, false);
  for (let i = 0; i < ranges[TABLE.front].n; i++) glass(o, ranges[TABLE.front].at + i, R.front!, i * 32, true);
  for (let i = 0; i < ranges[TABLE.room].n; i++) room(o, ranges[TABLE.room].at + i, R.rooms!.table, R.rooms!.base * 4 + i * 32);
  for (let i = 0; i < ranges[TABLE.street].n; i++) {
    const t = R.plan!.rows, s = (R.plan!.at + i * 3) * 4, lanes = fin(t[s + 2]);
    o.set([fin(t[s]), Math.max(fin(t[s + 1]), 1), lanes, Math.max(fin(t[s + 7]), 0), fin(t[s + 4], 5), fin(t[s + 5]), fin(t[s + 6], 0.5), fin(t[s + 10]) % 100,
      clamp(fin(t[s + 8]), -1e5, 1e5), clamp(fin(t[s + 9]), -1e5, 1e5), fin(t[s + 11]), 1], (ranges[TABLE.street].at + i) * REC * 4);
  }
  return { data: o, count, ranges, mat: R.mat ?? {} };
}

export type Get = (path: string) => Promise<ArrayBuffer>;
const inflate = (b: ArrayBuffer) => new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer();
const quiet = async <T>(f: () => Promise<T>): Promise<T | null> => { try { return await f(); } catch { return null; } };

export async function loadTables(get: Get, layers: SlateLayer[], needs: Set<number | 'wall' | 'hero'>): Promise<SideTables> {
  const f32 = async (p: string, z = false) => { const b = await get(p); return new Float32Array(z ? await inflate(b) : b); };
  const json = async (p: string) => JSON.parse(new TextDecoder().decode(await get(p)));
  const when = <T>(k: number | 'wall' | 'hero', f: () => Promise<T>) => (needs.has(k) ? quiet(f) : Promise.resolve(null));
  const S = layers.find((l) => l.bldg?.styles && (l.bldg.styleRow ?? 32) === 32);
  const [styles, gl, front, rooms, plan, wall, hero] = await Promise.all([
    S ? when(TABLE.style, () => f32(`${S.name}/${S.bldg!.styles}`)) : null,
    when(TABLE.glass, () => f32('ultra/facade/table.bin', true)),
    when(TABLE.front, () => f32('ultra/r-dayfront/glass.bin')),
    when(TABLE.room, async () => {
      const [V, table] = await Promise.all([json('ultra/shops/views.json'), f32('ultra/shops/table.bin')]);
      const base = V.base ?? 0;
      return { table, base, count: Math.max(0, Math.min(V.rooms ?? Infinity, Math.floor((table.length - base * 4) / 32))) };
    }),
    when(TABLE.street, async () => {
      const [P, rows] = await Promise.all([json('ultra/road/plan.json'), f32('ultra/road/plan.bin', true)]);
      const at = P.streetAt ?? 0, end = Math.min(P.gridAt ?? P.stampAt ?? rows.length / 4, rows.length / 4);
      return { rows, at, count: Math.max(0, Math.floor((end - at) / 3)) };
    }),
    when('wall', async () => {
      const [J, b] = await Promise.all([json('ultra/r-mat/wall/wall.json'), get('ultra/r-mat/wall/table.bin').then(inflate)]);
      const row = J.row ?? 16, len = Math.min(b.byteLength >> 2, (J.surfaces ?? 64) * row);
      return { f: new Float32Array(b, 0, len), u: new Uint32Array(b, 0, len), row };
    }),
    when('hero', () => f32('ultra/r-mat/hero/table.bin')),
  ]);
  return buildTables({ styles, glass: gl, front, rooms, plan, mat: { wall, hero } });
}

interface Overlay { layers?: Record<string, { count?: number; texCount?: number; textures?: Record<string, SlateTexture>; materials?: Record<string, SlateMaterial> }> }
export function overlay(layers: SlateLayer[], O: Overlay, dir: string) {
  for (const [name, o] of Object.entries(O.layers ?? {})) {
    const L = layers.find((l) => l.name === name);
    if (!L || (o.count != null && o.count !== L.materials.length) || (o.texCount != null && o.texCount !== L.textures.length)) continue;
    for (const [k, t] of Object.entries(o.textures ?? {})) L.textures[+k] = { ...t, src: t.src && dir + t.src };
    for (const [k, m] of Object.entries(o.materials ?? {})) L.materials[+k] = { ...L.materials[+k], ...m };
  }
}
