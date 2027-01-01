import type { Bounds } from '../../core/data.ts';
import type { Zone } from './areas.ts';
import { buildAlley, drewAlleyFence } from './build-alleys.ts';
import { buildZone } from './build-areas.ts';
import { underCover } from './showcase/cover-under.ts';
import { paintStalls } from './showcase/yard.ts';
import { beaconLenses, buildBarrier, buildItem, buildPed, buildPole, buildSpan, type Lens, type SignQuad } from './build-props.ts';
import { buildJunction, buildLevelCrossing, buildPath, buildRail, buildStreet, type Out } from './build-roads.ts';
import { drawTerraces } from './showcase/terraces.ts';
import { withRamps } from './building-ramps.ts';
import { clearDecks } from './creek/fix-deck.ts';
import { dryDecks } from './creek/fix-deck.ts';
import { refurnish } from './creek/held.ts';
import { deckGone } from './creek/held.ts';
import { sunkIn } from './creek/index.ts';
import { clipFor } from './cuts/clip.ts';
import { skirtCuts } from './terrainfix/cuts/skirt.ts';
import { buildTerrace } from './terraces-build.ts';
import { addCourt } from './terrainfix/ugrad/court.ts';
import { driveSpans, sunkJunction } from './storefronts/fuel-edges.ts';
import { InfraBuilder, planOf } from './infra/build.ts';
import type { InfraData } from './infra/types.ts';
import type { Junction, Street } from './layout.ts';
import { Mesh, type MeshData } from './mesh.ts';
import { resurface } from './showcase/resurface.ts';
import type { Model } from './model.ts';
import { layPads } from './pad-ground.ts';
import { channelCell } from './realism/water-channel-mesh.ts';
import type { Barrier, Item, PedHead, SignalPole } from './props.ts';
import { POLE_WIRES, itemSpec, marksOf, mastSpec, pedSpec } from './realism/civic-models.ts';
import { watersOf } from './realism/water-site.ts';
import { fillSlivers } from './terrainfix/seams/slivers.ts';
import { closeGaps } from './seams-roads-gaps.ts';
import { terraceWall } from './creek/fix-walls.ts';
import { offCover } from './showcase/cover-verge.ts';
import { meadowCell } from './realism/water-edge-meadow.ts';
import { L } from './surfaces.ts';
import { closeSlivers } from './terrainfix/layers/slivers.ts';
import { joinRim } from './terrainfix/seams/rim.ts';
import { TrailsCell, type TrailsData } from './realism/trails-build.ts';
import { KerbMesh } from './realism/curbs-mesh.ts';
import { Presses, pressChunk } from './terrainfix/herofit/press.ts';
import { Skirts } from './terrainfix/herofit/seams-walls.ts';
import type { Terrain } from './terrain.ts';
import { openBeds } from './terrainfix/water/bed.ts';
import { clearFootbridges } from './terrainfix/decks/decks.ts';
import { pieceCuts } from './terrainfix/seams/pieces.ts';
import { CHUNK, cellKey, clamp, lerp, noise, push, smooth } from './util.ts';

interface Bucket { pieces: { st: Street; s0: number; s1: number }[]; js: Junction[]; rx: { st: Street; s: number }[]; zones: Zone[] }

export interface ChunkData { ground: MeshData | null; solid: MeshData | null; water: MeshData | null; signs: SignQuad[]; lenses: Lens[];
  cast?: [number, number];
  infra?: InfraData;
  trails?: TrailsData;
}
const TALL = new Set(['lamp', 'lot_lamp', 'floodlight', 'utility_pole', 'post_lamp', 'flagpole']);
export const TILE = 4, FAR = 3;

function all(M: Model, skip: number[]) { const l: (Item | Barrier | SignalPole | PedHead)[] = [...M.F.items, ...M.F.barriers, ...M.F.poles, ...M.F.peds]; return skip.map((i) => l[i]); }

export class Builder {
  M: Model;
  infra?: InfraBuilder;
  private press?: Presses;
  private skirts?: Skirts;
  buckets = new Map<number, Bucket>();
  private tr: TrailsCell | null = null;
  private runs: number[] = [];
  private mark = 0;
  private run(o: Out, kind: number) { if (o.s.idx.length > this.mark) this.runs.push(kind, this.mark, o.s.idx.length); this.mark = o.s.idx.length; }
  private skip: Set<Item | Barrier | SignalPole | PedHead>;

  private lawn = (x: number, z: number) => { const q = this.M.zones.at(x, z); return q && (q.a.kind === 'grass' || q.a.kind === 'park') && q.s.layer === L.grass ? q.s.tint : undefined; };

  constructor(M: Model, skip: number[] = [], off: number[] = []) {
    const plan = planOf(M);
    layPads(M);
    this.M = M; this.skip = new Set([...all(M, skip), ...(plan?.took.hidden ?? [])]);
    M.F.disable(off);
    refurnish(M);
    if (plan) this.infra = new InfraBuilder(plan);
    if (M.input.press?.length) this.press = new Presses(M.input.press);
    if (M.input.skirts?.length) this.skirts = new Skirts(M.input.skirts, CHUNK);
    for (const st of M.L.streets) {
      const e = st.e;
      if (e.hidden) continue;
      const spans: [number, number][] = e.cls === 'drive' ? driveSpans(st) : st.vis ?? [];
      for (const [a, b] of spans) {
        if (b - a < 0.2) continue;
        const n = Math.ceil((b - a) / 64), cuts = pieceCuts(e.line, a, b, n);
        for (let i = 0; i < n; i++) {
          const s0 = cuts[i], s1 = cuts[i + 1], [x, z] = e.line.at((s0 + s1) / 2);
          this.bucket(this.clampKey(x, z)).pieces.push({ st, s0, s1 });
        }
      }
    }
    for (const j of M.L.junctions) if (!sunkJunction(j)) this.bucket(this.clampKey(j.n.x, j.n.z)).js.push(j);
    for (const c of M.L.railX) this.bucket(this.clampKey(c.x, c.z)).rx.push(c);
    for (const z of M.zones.list) {
      const [i0, j0] = this.ij(z.b.minX, z.b.minZ), [i1, j1] = this.ij(z.b.maxX, z.b.maxZ);
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) this.bucket(cellKey(i, j)).zones.push(z);
    }
    for (const map of [M.F.byChunk, M.F.barByChunk, M.F.poleByChunk, M.F.pedByChunk, M.F.spans] as Map<number, unknown[]>[]) {
      for (const [k, list] of [...map]) {
        const i = Math.floor(k / 16384) - 8192, j = (k % 16384) - 8192, k2 = this.clampKey(i * CHUNK + 1, j * CHUNK + 1);
        if (k2 !== k) { map.delete(k); for (const it of list) push(map, k2, it); }
      }
    }
  }
  private ij(x: number, z: number) {
    const b = this.M.input.bounds;
    return [clamp(Math.floor(x / CHUNK), Math.floor(b.minX / CHUNK), Math.floor((b.maxX - 1) / CHUNK)), clamp(Math.floor(z / CHUNK), Math.floor(b.minZ / CHUNK), Math.floor((b.maxZ - 1) / CHUNK))];
  }
  private clampKey(x: number, z: number) { const [i, j] = this.ij(x, z); return cellKey(i, j); }
  private bucket(k: number) { let b = this.buckets.get(k); if (!b) this.buckets.set(k, (b = { pieces: [], js: [], rx: [], zones: [] })); return b; }

  *build(i: number, j: number, lod: number): Generator<void, ChunkData> {
    const d = yield* this.plain(i, j, lod);
    if (this.press) pressChunk(d, this.press, i * CHUNK, j * CHUNK, CHUNK, lod, (x, z) => this.M.t.at(x, z));
    if (this.skirts && d.ground && lod < 2) this.skirts.draw(d.ground, i * CHUNK, j * CHUNK);
    return d;
  }

  private *plain(i: number, j: number, lod: number): Generator<void, ChunkData> {
    const t = this.M.t, far = lod === FAR;
    const o: Out = { g: new Mesh(t), s: new Mesh(t), lod: far ? 2 : lod, decals: this.M.input.decals, worn: this.M.input.worn, inlaid: this.M.input.inlaid, lawn: this.lawn }, water = new Mesh(t);
    o.g.snug = o.worn && lod === 0 ? 0.001 : 0;
    const signs: SignQuad[] = [], lenses: Lens[] = [];
    this.tr = null;
    if (lod === 0 && this.M.kerbs) o.kerbs = { m: new KerbMesh(o.g), plan: this.M.kerbs };
    if (!far) {
      this.runs = [];
      o.cast = (kind) => this.run(o, kind);
      this.tr = TrailsCell.open(this.M, i, j, lod);
      o.took = this.infra?.plan.took;
      yield* this.cell(i, j, o, water, signs, lenses);
      const infra = this.infra && (yield* this.infra.build(cellKey(i, j), o));
      if (infra) this.run(o, 1);
      const trails = this.tr ? yield* this.tr.finish(i, j, this.skip) : undefined;
      const sunk = sunkIn(this.M);
      if (sunk && trails) for (const k of ['ground', 'marks'] as const) trails[k] = sunk.field.trim(trails[k], i * CHUNK, j * CHUNK, CHUNK);
      const solid = o.s.data();
      let cast: [number, number] | undefined;
      if (solid) {
        const idx = new Uint32Array(solid.idx.length), end = [0, 0];
        let at = 0;
        for (const r of [0, 1, 2]) { for (let k = 0; k < this.runs.length; k += 3) if (this.runs[k] === r) { idx.set(solid.idx.subarray(this.runs[k + 1], this.runs[k + 2]), at); at += this.runs[k + 2] - this.runs[k + 1]; } end[r] = at; }
        solid.idx = idx; cast = [end[0], end[1]];
      }
      const clip = this.M.cuts && clipFor(this.M.cuts, i * CHUNK, j * CHUNK, CHUNK, (x, z) => t.at(x, z));
      if (clip) {
        const s = addCourt(this.M.cuts, t, i, j, lod, clip(solid, cast));
        if (trails) for (const k of ['ground', 'marks', 'solid', 'wire'] as const) trails[k] = clip(trails[k]);
        const ramps = this.M.input.ramps, g = skirtCuts(clip(o.g.data()), this.M.cuts!, t, i * CHUNK, j * CHUNK, CHUNK);
        return { ground: ramps?.length ? withRamps(g, ramps, this.M.cuts!, t, lod, (x, z) => this.clampKey(x, z) === cellKey(i, j)) : g, solid: s, water: clip(water.data()), signs, lenses, cast: s ? cast : undefined, infra, trails };
      }
      return { ground: o.g.data(), solid, water: water.data(), signs, lenses, cast, infra, trails };
    }
    o.g.flatOnly = true; o.g.sink = 0.15;
    const [i0, j0] = this.ij(-1e9, -1e9), [i1, j1] = this.ij(1e9, 1e9), gc: number[] = [], wc: number[] = [];
    for (let b = 0; b < TILE; b++) for (let a = 0; a < TILE; a++) {
      const ci = i * TILE + a, cj = j * TILE + b;
      if (ci < i0 || ci > i1 || cj < j0 || cj > j1) continue;
      yield* this.cell(ci, cj, o, water, signs, lenses);
      while (gc.length < o.g.n) gc.push(a + b * TILE);
      while (wc.length < water.n) wc.push(a + b * TILE);
    }
    const S = TILE * CHUNK, ramps = this.M.input.ramps;
    const shut = ramps?.length && this.M.cuts ? new Set(this.M.cuts.list.filter((c) => ramps.some((r) => r.id === c.id)).flatMap((c) => c.cells)) : undefined;
    const clip = this.M.cuts && clipFor(this.M.cuts, i * S, j * S, S, (x, z) => t.at(x, z), shut);
    let g = o.g.data(), w = water.data();
    if (clip) {
      const cut = (d: MeshData | null, c: number[]) => { if (d) d.cell = new Uint8Array(c); return clip(d); };
      g = cut(g, gc); w = cut(w, wc);
    }
    if (!clip) { if (g) g.cell = new Uint8Array(gc); if (w) w.cell = new Uint8Array(wc); }
    const local = (d: MeshData | null) => {
      if (!d) return;
      for (let k = 0; k < d.pos.length; k += 3) { d.pos[k] -= i * TILE * CHUNK; d.pos[k + 2] -= j * TILE * CHUNK; }
    };
    local(g); local(w);
    return { ground: g, solid: null, water: w, signs, lenses };
  }

  private *cell(i: number, j: number, o: Out, water: Mesh, signs: SignQuad[], lenses: Lens[]): Generator<void, void> {
    const M = this.M, t = M.t, key = cellKey(i, j), lod = o.lod;
    this.mark = o.s.idx.length;
    const b: Bounds = { minX: i * CHUNK, minZ: j * CHUNK, maxX: (i + 1) * CHUNK, maxZ: (j + 1) * CHUNK };
    terrain(o.g, t, b, lod);
    yield;
    const sunk = lod < 2 && sunkIn(M);
    if (sunk && !this.buckets.get(key)) sunk.field.carve(o.g, b);
    const bk = this.buckets.get(key);
    if (bk) {
      const W = M.input.bounds, ext = { ...b };
      if (i === Math.floor(W.minX / CHUNK)) ext.minX = -1e6; if (i === Math.floor((W.maxX - 1) / CHUNK)) ext.maxX = 1e6;
      if (j === Math.floor(W.minZ / CHUNK)) ext.minZ = -1e6; if (j === Math.floor((W.maxZ - 1) / CHUNK)) ext.maxZ = 1e6;
      for (const z of bk.zones) { if (!this.tr?.zone(z)) { underCover(buildZone, o, water, M, z, ext); closeSlivers(o, M, z, ext); } yield; }
      openBeds(M, o.g, water, ext, lod, grassTone);
      clearDecks(M, o, water, b);
      dryDecks(M, o, water, b);
      if (sunk) { sunk.field.carve(o.g, b); yield; }
      let n = 0;
      for (const { st, s0, s1 } of bk.pieces) {
        const from = o.g.idx.length;
        if (st.prof && deckGone(st)) continue;
        if (st.e.cls === 'drive') { buildStreet(o, M.L, st, s0, s1); if (lod === 0 && M.alleys?.streets.has(st)) buildAlley(o, M, st, s0, s1); }
        else if (st.e.cls === 'rail') { this.run(o, 0); buildRail(o, M.L, st, s0, s1); this.run(o, st.prof ? 0 : 2); }
        else if (!this.tr?.path(st, s0, s1)) {
          if (M.terraces.on(st)) { buildTerrace(o, M.terraces, st, s0, s1, (a, c) => { offCover(buildPath, o, M.L, st, a, c); fillSlivers(o, M, st, a, c); }); if (++n % 8 === 0) yield; continue; }
          offCover(buildPath, o, M.L, st, s0, s1);
        }
        fillSlivers(o, M, st, s0, s1);
        closeGaps(o, M, st, s0, s1);
        if (sunk && !st.prof && st.e.cls === 'walk') sunk.field.cutPaths(o.g, b, from);
        if (++n % 8 === 0) yield;
      }
      for (const jn of bk.js) buildJunction(o, M.L, jn);
      if (lod === 0) for (const c of bk.rx) if (!o.took?.crossing.has(c.st)) buildLevelCrossing(o, M.L, c.st, c.s);
      resurface(o, M, b);
      yield;
    }
    meadowCell(o.g, M, i, j, lod);
    if (lod < 2) {
      clearFootbridges(M, o, water, b);
      if (M.input.yard?.length) paintStalls(o, M, M.input.yard, b);
      const F = M.F;
      let n = 0;
      this.run(o, 0);
      const civic = M.input.civic;
      for (const it of F.byChunk.get(key) ?? []) {
        if (it.off || this.skip.has(it)) continue;
        const spec = civic ? itemSpec(it) : undefined;
        if (spec) { marksOf(spec, it, signs, lenses, lod > 0); continue; }
        buildItem(o.s, signs, it, lod);
        if (it.beacon && lod === 0) beaconLenses(it, lenses);
        this.run(o, TALL.has(it.kind) ? 0 : 1);
        if (++n % 40 === 0) yield;
      }
      for (const w of F.spans.get(key) ?? []) if (!w.a.off && !w.b.off && !o.took?.span.has(w)) buildSpan(o.s, w, lod, (p) => (this.skip.has(p) ? this.M.input.wires : civic ? POLE_WIRES : undefined));
      this.run(o, 2);
      for (const p of F.poleByChunk.get(key) ?? []) if (!this.skip.has(p)) { if (civic) marksOf(mastSpec(p), p, signs, lenses, lod > 0); else buildPole(o.s, signs, lenses, p, lod); }
      this.run(o, 0);
      if (lod === 0) {
        for (const p of F.pedByChunk.get(key) ?? []) if (civic) { if (!this.skip.has(p)) marksOf(pedSpec(p, false), p, signs, lenses); } else if (!(p.more?.model && this.skip.has(p))) buildPed(o.s, lenses, p, this.skip.has(p));
        for (const br of F.barByChunk.get(key) ?? []) if (!br.off && !this.skip.has(br) && !watersOf(M).terrace(br) && !terraceWall(M, br) && !drewAlleyFence(o.s, M, br) && !this.tr?.barrier(br)) buildBarrier(o.s, t, br);
      }
    }
    channelCell(M, water, i, j, lod);
    if (M.input.terraces?.length) drawTerraces(o, M, (x, z) => this.clampKey(x, z) === key);
    this.run(o, 1);
  }
}

export function drain<T>(g: Generator<void, T>): T { for (;;) { const r = g.next(); if (r.done) return r.value; } }

export function grassTone(x: number, z: number) { return 0.88 + 0.18 * noise(x / 90, z / 90, 3) + 0.08 * noise(x / 23, z / 23, 4); }

function terrain(g: Mesh, t: Terrain, b: Bounds, lod: number) {
  const x0 = Math.max(b.minX, t.x0), x1 = Math.min(b.maxX, t.x1), z0 = Math.max(b.minZ, t.z0), z1 = Math.min(b.maxZ, t.z1);
  if (x1 <= x0 || z1 <= z0) return;
  const target = t.flat ? [32, 64, 128][lod] : [t.cell, 16, 32][lod];
  const stride = Math.max(1, Math.round(target / t.cell)), st = t.cell * stride;
  const axis = (a: number, c: number, o: number) => { const r = [a]; for (let v = o + (Math.floor((a - o) / st + 1e-6) + 1) * st; v < c - 0.01; v += st) r.push(v); r.push(c); return r; };
  const xs = axis(x0, x1, t.x0), zs = axis(z0, z1, t.z0), i0 = g.n, W = xs.length;
  for (const z of zs) for (const x of xs) { g.use(L.grass, 0xffffff, grassTone(x, z), 0); g.gv(x, t.at(x, z) - g.sink, z); }
  for (let r = 0; r < zs.length - 1; r++) for (let c = 0; c < W - 1; c++) {
    const a = i0 + r * W + c;
    g.idx.push(a, a + W, a + 1, a + 1, a + W, a + W + 1);
  }
  if (t.flat) return;
  const drop = lod === 0 ? 0.5 : lod === 1 ? 2 : 4;
  g.use(L.grass, 0xffffff, 0.9, 0);
  const skirt = (pts: number[][], nx: number, nz: number) => { for (let k = 0; k < pts.length - 1; k++) { const [ax, az] = pts[k], [bx, bz] = pts[k + 1], ay = t.at(ax, az), by = t.at(bx, bz); g.faceTo([ax, ay - drop, az], [bx, by - drop, bz], [bx, by, bz], [ax, ay, az], nx, 0, nz); } };
  skirt(xs.map((x) => [x, z0]), 0, -1); skirt(xs.map((x) => [x, z1]), 0, 1); skirt(zs.map((z) => [x0, z]), -1, 0); skirt(zs.map((z) => [x1, z]), 1, 0);
}

export function horizon(t: Terrain, reach = 7000): MeshData {
  const g = new Mesh(t);
  let avg = 0, n = 0;
  for (let c = 0; c < t.cols; c++) { avg += t.v(c, 0) + t.v(c, t.rows - 1); n += 2; }
  avg /= n;
  const per: [number, number, number, number][] = [];
  const corners: [number, number, number, number][] = [[t.x0, t.z0, -1, -1], [t.x1, t.z0, 1, -1], [t.x1, t.z1, 1, 1], [t.x0, t.z1, -1, 1]];
  corners.forEach((c, i) => {
    const d = corners[(i + 1) % 4], nx = c[2] === d[2] ? c[2] : 0, nz = c[3] === d[3] ? c[3] : 0;
    per.push([c[0], c[1], c[2], c[3]]);
    const k = Math.max(2, Math.ceil(Math.hypot(d[0] - c[0], d[1] - c[1]) / 64));
    for (let q = 1; q < k; q++) per.push([lerp(c[0], d[0], q / k), lerp(c[1], d[1], q / k), nx, nz]);
  });
  const rings = [0, 40, 120, 300, 700, 1500, 3000, reach];
  const P = per.length;
  for (const r of rings) for (const [x, z, nx, nz] of per) {
    const px = x + nx * r, pz = z + nz * r, y = lerp(t.at(x, z), avg, smooth(0, 600, r)) + (noise(px / 900, pz / 900, 9) - 0.5) * 6 * smooth(300, 2000, r);
    g.use(L.grass, 0xffffff, grassTone(px, pz), 0);
    g.v(px, y - (r ? 0.05 : 0), pz, 0, 1, 0, smooth(0, 300, r), 0);
  }
  for (let r = 0; r < rings.length - 1; r++) for (let i = 0; i < P; i++) {
    const a = r * P + i, b = r * P + ((i + 1) % P);
    g.up(a, b, b + P); g.up(a, b + P, a + P);
  }
  return joinRim(t, g.data()!, P);
}
