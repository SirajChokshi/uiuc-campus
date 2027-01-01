import { untilSpent } from '../spent.ts';
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { TslNode as N, WeatherField, WeatherKind, WeatherProfile, Weathering, Tiling, TilingWant } from '../../materials/api.ts';
import { SURF, isBrick, type MeshBuf } from '../mesh.ts';
import { flagWord } from './fvl/bold-light/flag-word.ts';
import { limitHost } from './fvl/bold-light/reach-light.ts';
import type { Model } from '../model.ts';
import { MODE, TRIM } from '../style.ts';
import { coatTimber } from './fvl/site-finish/paint.ts';
import type { Texels } from '../texels.ts';
import type { Masks, Rows, Shelf } from './pack.ts';
import { CODE, Drips, TENTH } from './facades-drip.ts';
import { facadeLikes } from './surfaces.ts';
import { calmFinish } from './fvl/save-tex/finish-shade.ts';
import { Fit, FLAG, FULL, STRIDE, UNIT } from './weathering-fit.ts';
import { grow, type Clipped } from '../../../core/insets.ts';
import { CHARACTER, hasScanWear, scanLook, scanWear, type ScanWear } from './mf-wear-scan.ts';

const T: N = TSL;
const { If, float, int, vec2, vec4, mix, max, min, step, smoothstep, saturate, fract } = T;

let W: Weathering | undefined;
let table: Rows | undefined;
let scan: ScanWear | undefined;
let groundY: (x: number, z: number) => number = () => 0;
const fits = new WeakMap<MeshBuf, Fit>();
const RANGE = 32767 / UNIT;

type Want = [TilingWant | 'none', WeatherKind, number?];
const S = SURF;
const LOOK: Record<number, Want> = {
  [S.plain]: ['none', 'painted', 0.8], [S.brick]: ['bond', 'brick'], [S.brick2]: ['bond', 'brick'], [S.brick3]: ['bond', 'brick'],
  [S.stone]: ['bond', 'stone'], [S.sandstone]: ['bond', 'stone'], [S.terracotta]: ['grid', 'stone', 0.6], [S.dressed]: ['auto', 'stone'],
  [S.concrete]: ['auto', 'concrete'], [S.block]: ['bond', 'concrete'], [S.stucco]: ['auto', 'stucco'], [S.siding]: ['planks', 'painted'],
  [S.panel]: ['grid', 'metal', 0.8], [S.slate]: ['planks', 'roof'], [S.shingle]: ['planks', 'roof'], [S.membrane]: ['grid', 'membrane'],
  [S.seam]: ['none', 'metal'], [S.wood]: ['none', 'wood'], [S.tile]: ['planks', 'roof'], [S.gravel]: ['free', 'membrane'], [S.louver]: ['none', 'metal', 0.6],
  [S.metal]: ['none', 'metal'], [S.copper]: ['none', 'roof', 0.6], [S.foliage]: ['free', 'turf'],
  [S.brick_orange]: ['bond', 'brick'], [S.brick_deep_red]: ['bond', 'brick'], [S.brick_charcoal]: ['bond', 'brick'], [S.brick_painted]: ['bond', 'painted', 1.2],
  [S.brick_diaper]: ['none', 'brick', 0.8], [S.stone_rough]: ['none', 'stone'], [S.stone_granite]: ['bond', 'stone', 0.6], [S.block_split]: ['bond', 'concrete'],
  [S.concrete_board]: ['none', 'concrete'], [S.concrete_precast]: ['grid', 'concrete'], [S.stucco_timber]: ['none', 'stucco', 0.7], [S.shingle_wood]: ['planks', 'wood'],
  [S.panel_composite]: ['grid', 'metal', 0.7], [S.metal_corrugated]: ['none', 'metal'], [S.panel_ribbed]: ['none', 'metal', 0.8], [S.wood_slat]: ['none', 'wood'],
};

export function weatherBuildings(w: Weathering | undefined, t: Texels, ground: (x: number, z: number) => number, like: Map<number, number>) {
  W = w && w.level > 0 ? w : undefined;
  table = undefined;
  scan = W && hasScanWear(W) ? scanWear(W) : undefined;
  groundY = ground;
  if (!W) return;
  const t0 = performance.now();
  const count = t.table.length / 4, data = new Float32Array(count * 20), size = t.N * t.N * 4;
  const found = new Map<string, Tiling | undefined>(), occlusion = new Map<number, number>();
  const names = new Map<number, string>(Object.entries(SURF).map(([k, v]) => [v, k]));
  const report: Record<string, string> = {}, varied = facadeLikes();
  for (let s = 0; s < count; s++) {
    const v = varied.get(s), name = v?.info.id ?? names.get(s), own = v?.like ?? (name ? s : like.get(s) ?? (isBrick(s) ? S.brick : S.plain));
    const [usual, kind, k = 1] = LOOK[own] ?? ['none', 'none'];
    const how = !v ? usual : v.info.structure === 'fixed' ? 'none' : v.info.structure === 'courses' && usual === 'grid' ? 'bond' : usual;
    const slice = t.table[s * 4 + 2], key = `${slice}:${how}`;
    const alb = t.alb.subarray(slice * size, (slice + 1) * size), det = t.det.subarray(slice * size, (slice + 1) * size);
    let tile: Tiling | undefined;
    if (name && how !== 'none') {
      if (W.level > 1) { if (!found.has(key)) found.set(key, W.findTiling(alb, det, null, t.N, how)); tile = found.get(key); report[name] = tile?.kind ?? 'kept'; }
      if (!occlusion.has(slice) && (how === 'bond' || how === 'auto' || how === 'free') && kind !== 'turf') even(alb, t.N, W.flattenTile(alb, t.N));
    }
    if (!occlusion.has(slice)) { let sum = 0; for (let i = 3; i < size; i += 28) sum += alb[i]; occlusion.set(slice, sum / Math.ceil(size / 28) / 255); }
    const r = W.response(kind).map((v) => v * k), pk = W.packTiling(tile);
    [r.slice(0, 4), r.slice(4), [occlusion.get(slice)!, ...scanLook(kind)], pk.slice(0, 4), pk.slice(4, 8)].forEach((v, i) => data.set(v, (count * i + s) * 4));
  }
  table = { data, count, rows: 5 };
  performance.measure('buildings:weathering', { start: t0, detail: report });
}

export function wearMasks(): Masks | undefined {
  const w = W;
  return w && { n: w.texture.image.width, layers: w.texture.image.depth, data: w.texture.image.data as Uint8Array, host: (at) => { W = w.withMasks(at); if (scan) scan = scanWear(W, at); } };
}

function even(alb: Uint8Array, n: number, gain: Float32Array) {
  const g = Math.sqrt(gain.length), k = n / g;
  for (let y = 0; y < n; y++) {
    const fy = (y + 0.5) / k - 0.5 + g, y0 = Math.floor(fy), ty = fy - y0, a = (y0 % g) * g, b = ((y0 + 1) % g) * g;
    for (let x = 0; x < n; x++) {
      const fx = (x + 0.5) / k - 0.5 + g, x0 = Math.floor(fx), tx = fx - x0, c = x0 % g, d = (x0 + 1) % g;
      const v = Math.sqrt((gain[a + c] * (1 - tx) + gain[a + d] * tx) * (1 - ty) + (gain[b + c] * (1 - tx) + gain[b + d] * tx) * ty), i = (y * n + x) * 4;
      alb[i] = Math.min(255, alb[i] * v); alb[i + 1] = Math.min(255, alb[i + 1] * v); alb[i + 2] = Math.min(255, alb[i + 2] * v);
    }
  }
}

export function trackDrips(buf: MeshBuf) { if (W) buf.drips ??= new Drips(); return buf; }

export function* fitSteps(m: Model, buf: MeshBuf, v0: number, i0: number, lod: number): Generator<void> { const f = fitFor(buf); if (f) yield* f.steps(m, buf, v0, i0, lod === 0); }
export function* fitFacade(m: Model, buf: MeshBuf): Generator<void> { const f = fitFor(buf); if (f) yield* f.steps(m, buf, 0, 0, true); }
export const fitter = () => (W ? new Fit(groundY, !!scan) : undefined);
function fitFor(buf: MeshBuf) {
  if (!W) return undefined;
  let f = fits.get(buf);
  if (!f) { fits.set(buf, (f = new Fit(groundY, !!scan))); untilSpent(buf, () => { fits.delete(buf); }); }
  return f;
}

const EVEN = Int16Array.from({ length: STRIDE }, (_, i) => (i < 6 ? 100 * UNIT : i === 6 ? 0 : 0.5 * FULL));
export function attachWear(g: THREE.BufferGeometry, buf?: MeshBuf, cut?: Clipped, ready?: Int16Array) {
  if (!W) return;
  const n = g.attributes.position.count, f = buf && fits.get(buf);
  let d = ready ?? f?.take(cut ? cut.base : n);
  if (d && cut && !ready) {
    const was = d;
    d = grow(was, STRIDE, cut, 1 << 6);
    for (let i = 0; i * 5 < cut.adds.length; i++) { const a = cut.adds[i * 5] * STRIDE; if (was[a + 6] & FLAG.drip) d[(cut.base + i) * STRIDE + 5] = was[a + 5]; }
  }
  if (!d) { d = new Int16Array(n * STRIDE); const all = new BigUint64Array(d.buffer), one = new BigUint64Array(EVEN.slice().buffer); for (let i = 0; i < n; i++) { all[i * 2] = one[0]; all[i * 2 + 1] = one[1]; } }
  const ib = new THREE.InterleavedBuffer(d, STRIDE);
  g.setAttribute('aWear', new THREE.InterleavedBufferAttribute(ib, 4, 0, true));
  g.setAttribute('aWear2', new THREE.InterleavedBufferAttribute(ib, 4, 4, true));
}

export const fitOf = (buf: MeshBuf) => (W ? fits.get(buf) : undefined);

export function weatherVaryings(shelf: Shelf) {
  const v = plainVaryings(shelf);
  return v && { ...v, flags: limitHost(T.varying(flagWord(v.a1.z)).setInterpolation('flat')) };
}
function plainVaryings(shelf: Shelf) {
  if (!W || !table) return undefined;
  const a0 = T.attribute('aWear', 'vec4'), a1 = T.attribute('aWear2', 'vec4');
  return { w: W, scan, tab: shelf.add(table), a0, a1, flags: T.varying(a1.z.mul(32767)).setInterpolation('flat') };
}
type Varyings = NonNullable<ReturnType<typeof weatherVaryings>>;

interface Vars { col: N; rough: N; metal: N }
export interface WindowCell { mode: N; bits: N; open: N; continuous: N; lift: N; bay: N; id: N; q: N; floorH: N; sill: N; height: N; half: N; band: N; seed: N;   modelled: N;}

const FAR = 100;

export function weatheringSkin(v: Varyings, s: Vars & { P: N; N: N; layer: N; uv: N; dx: N; dy: N;
    fixed?: N;
  albedo(uv: N): N; detail(uv: N): N }) {
  const { w, scan, tab, a0, a1 } = v, Ng = s.N;
  const flags = int(v.flags.add(0.5)).toVar();
  const on = (b: number): N => float(T.select(flags.bitAnd(int(b)).notEqual(int(0)), 1, 0));
  const up = a0.x.mul(RANGE).toVar(), down = a0.y.mul(RANGE).toVar(), L = a0.z.mul(RANGE).toVar(), R = a0.w.mul(RANGE).toVar();
  const B = a1.x.mul(RANGE).toVar(), Tp = a1.y.mul(RANGE).toVar(), packed = a1.w.mul(32767).add(0.5).toVar(), who = scan ? T.floor(packed.div(CHARACTER)).toVar() : float(0);
  const age = saturate(scan ? packed.sub(who.mul(CHARACTER)).sub(0.5).div(FULL) : a1.w.mul(32767 / FULL)).toVar();

  const h = T.length(Ng.xz);
  const tan = T.vec3(T.select(h.greaterThan(0.05), T.vec3(Ng.z, 0, Ng.x.negate()).div(max(h, 0.05)), T.vec3(1, 0, 0))).toVar();
  const p = vec2(T.dot(s.P, tan), T.dot(s.P, T.cross(Ng, tan))).toVar();
  const sf = scan?.field(p, s.dx, s.dy, who);
  const f: WeatherField = sf ?? w.field(p, s.dx, s.dy);
  const row = (i: number): N => tab.read(s.layer, i).toVar();

  let tx: N, td: N, at: N = s.uv, blend: N;
  if (w.level > 1) {
    const t = row(3);
    if (s.fixed) If(s.fixed, () => { t.x.assign(0); });
    const sc = w.scatter(f, s.uv), uv = w.rearrangePacked(s.uv, t, row(4));
    const free = t.x.greaterThan(0.5).and(t.x.lessThan(1.5));
    If(free, () => { uv.assign(sc.a); });
    at = vec2(T.select(free.and(sc.w.greaterThan(0.5)), sc.b, uv)).toVar();
    blend = float(T.select(free, min(sc.w, sc.w.oneMinus()).mul(2), 0)).toVar();
    tx = s.albedo(uv).toVar(); td = s.detail(uv).toVar();
    If(free.and(sc.w.greaterThan(0.001)), () => { tx.assign(mix(tx, s.albedo(sc.b), sc.w)); td.assign(mix(td, s.detail(sc.b), sc.w)); });
  } else { tx = s.albedo(s.uv).toVar(); td = s.detail(s.uv).toVar(); }

  const A0 = row(0), B0 = row(1), rest0 = row(2);
  calmFinish(tx, A0, B0);
  const cavity = saturate(rest0.x.sub(tx.a).mul(6)).toVar(), mottle = tx.g.mul(tx.g).mul(2.5);
  const skin = on(FLAG.skin).toVar(), trim = on(FLAG.trim).toVar();
  const edge = min(min(mix(float(FAR), L, on(FLAG.outL)), mix(float(FAR), R, on(FLAG.outR))), min(mix(float(FAR), Tp, on(FLAG.top)), mix(float(FAR), B, trim))).toVar();
  coatTimber({ layer: s.layer, p, px: f.px, broad: f.pick, size: vec2(L.add(R), B.add(Tp)), trim, edge, tx, td, a: A0, b: B0, rest: rest0, cavity });
  const run = float(0).toVar(), cover = float(1).toVar(), reveal = on(FLAG.reveal).toVar();
  const prof: WeatherProfile = { a: A0, b: vec4(B0.x, B0.y, B0.z.mul(skin), B0.w) };
  const shed = mix(float(0.5), on(FLAG.shade).oneMinus().mul(mix(float(1), float(0.6), on(FLAG.ledge))), skin), lip = mix(float(FAR), down, max(skin, trim));

  const windows = (c: WindowCell) => {
    const is = (m: number): N => c.mode.equal(int(m));
    const has = (b: number): N => c.bits.bitAnd(int(b)).notEqual(int(0));
    cover.assign(c.open.oneMinus());
    const real = c.modelled, drips = on(FLAG.drip).greaterThan(0.5);
    If(drips.or(real.not()), () => {
      const tenths = T.floor(Tp.add(1).div(CODE)).toVar();
      const lipY = c.sill.sub(T.select(has(TRIM.sill), 0.13, 0)).toVar();
      const x = c.q.x.sub(c.bay.mul(0.5)).toVar();
      const above = float(T.select(drips, T.floor(c.q.y.add(B).sub(c.sill).div(c.floorH).add(0.5)), step(lipY, c.q.y))).toVar();
      const below = float(T.select(drips, B, lipY.add(above.mul(c.floorH)).sub(c.q.y))).toVar();
      const gap = max(c.floorH.sub(c.height).sub(0.2), 0.2).toVar();
      const room = below.add(B).sub(0.05);
      const reach = float(T.select(drips, tenths.mul(TENTH), min(min(gap, float(2.8)), max(room, 0.15)))).toVar();
      const id = vec2(c.id.x, c.id.y.add(above)).toVar();
      const r1 = fract(T.sin(T.dot(id, vec2(12.9898, 78.233)).add(c.seed.mul(0.731))).mul(4375.85)).toVar();
      const r2 = fract(r1.mul(17.31).add(0.37)).toVar();
      const over = T.select(drips, Tp.sub(tenths.mul(CODE)).add(0.04), T.select(has(TRIM.sill), float(0.1), float(0.03)));
      const half = max(c.half.add(over), 0.1).toVar();
      const there = T.select(drips, float(1), mix(float(1), step(below, Tp), above));
      const kindOk = float(T.select(is(MODE.store).or(c.lift.greaterThan(0.01)).or(c.height.greaterThan(c.floorH.sub(0.1))).or(is(MODE.curtain).and(c.lift.greaterThan(-0.5))), 0, 1));
      const head = c.sill.add(c.height).add(0.05), heads = T.select(drips, float(1), mix(float(1), smoothstep(head, head.add(0.3), c.q.y), above));
      const strength = mix(0.5, 1.3, fract(r2.mul(7.7))).mul(T.select(is(MODE.round), 0.5, 1));
      const under = { x, below, half, continuous: c.continuous, reach, random: r1, random2: r2 };
      run.assign((scan && sf ? scan.sill(sf, under) : w.sillRunoff(f, under)).mul(there).mul(kindOk).mul(heads).mul(strength));
      const off = c.floorH.sub(c.q.y);
      If(c.band.greaterThan(0.01), () => { run.assign(max(run, (scan && sf ? scan.drip(sf, off, min(gap, 1.4), 0.4) : w.drip(f, off, min(gap, 1.4), 0.4)).mul(step(off.add(0.05), Tp)).mul(0.8))); });
    });
  };

  const apply = () => {
    const before = T.vec3(s.col).toVar(), r0 = float(s.rough).toVar(), m0 = float(s.metal).toVar();
    If(prof.a.x.greaterThan(0.001).and(cover.greaterThan(0.001)), () => {
      const corner = min(mix(float(FAR), L, on(FLAG.inL)), mix(float(FAR), R, on(FLAG.inR)));
      const common = { color: before, rough: r0, metal: m0, kind: prof, age, cavity, edge, mottle };
      If(Ng.y.greaterThan(0.9), () => {
        const o = w.ground(f, common);
        s.col.assign(o.color); s.rough.assign(o.rough); s.metal.assign(o.metal);
      }).Else(() => {
        const o = scan && sf ? scan.facade(sf, { color: before, rough: r0, metal: m0, a: A0, b: B0, look: rest0.yzw, age, cavity, mottle, up, down: lip, shed, runoff: run, corner, edge, reveal, trim, shade: max(saturate(Ng.z.negate().mul(0.8).add(0.25)), reveal.mul(0.6)) }) : w.facade(f, {
          ...common, up, down: lip, shed, runoff: run, shelter: max(smoothstep(1.8, 0, corner), reveal.mul(0.2)),
          shade: max(saturate(Ng.z.negate().mul(0.8).add(0.25)), reveal.mul(0.6)),
        });
        s.col.assign(o.color); s.rough.assign(o.rough); s.metal.assign(o.metal);
      });
      s.col.assign(mix(before, s.col, cover)); s.rough.assign(mix(r0, s.rough, cover)); s.metal.assign(mix(m0, s.metal, cover));
    });
  };
  return { tx, td, at, blend, windows, apply };
}

export const wearTable = () => table;
