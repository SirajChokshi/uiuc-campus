import * as THREE from 'three/webgpu';
import { channelCovers, isChannelVertex } from './water-channel-mesh.ts';
import type { XZ } from '../../../core/data.ts';
import { nearPoints, nearRing } from '../../../core/hillclimb/load/ldmods-near.ts';
import { resend } from '../../../core/hillclimb/mem/spare.ts';
import { spareWater } from '../hillclimb/mem-spare.ts';
import type { Ctx, Quality } from '../../../core/types.ts';
import { nightView } from './water-bodya-night.ts';
import { Arena } from '../arena.ts';
import type { MeshData } from '../mesh.ts';
import type { Model } from '../model.ts';
import { bbox, cellKey, clamp, Grid, inPoly, smooth } from '../util.ts';
import { layTerraces } from '../creek/fix-walls.ts';
import { bankTile, STRIDE, type BankTile } from './water-bank.ts';
import { detailReach } from './water-edge-beds.ts';
import { markSpecies } from './water-edge-plants.ts';
import { DEPTH_MAX, fieldTile } from './water-field.ts';
import { leapSurface } from './water-leap.ts';
import { bankMaterial, blockShape, Copies, makeEye, packBank, plantBatch, stoneMaterial, stoneShape } from './water-look.ts';
import { KINDS, TILE_M, watersOf, type Waters } from './water-site.ts';
import { JETS, makeUniforms, waterMaterial, type WaterU } from './water-surface.ts';
import { WaterSkins } from './water-tex.ts';

const RANGE: Record<Quality, { skin: number; bank: number; near: number; density: number }> = {
  low: { skin: 128, bank: 90, near: 0, density: 0 },
  medium: { skin: 512, bank: 170, near: 50, density: 0.6 },
  high: { skin: 1024, bank: 230, near: 75, density: 1 },
  ultra: { skin: 1024, bank: 300, near: 100, density: 1.3 },
};

const SLICE = 3;

type Entry = { tile: BankTile | null; drop: () => void };

export class WaterView {
  readonly surface: THREE.Material;
  readonly far: THREE.Material;
  private ctx: Ctx; private W: Waters; private U!: WaterU; private R: (typeof RANGE)[Quality];
  private fields = new Map<number, Uint8Array | null>();
  private banks = new Map<number, Entry>();
  private arena!: Arena;
  private i0 = NaN; private j0 = NaN;
  private job: Generator<void, void> | null = null;
  private skins!: WaterSkins;
  private eye: ReturnType<typeof makeEye>;
  private stones: Copies[] = []; private plants: Copies[] = []; private blocks: Copies[] = [];
  private walls: number[] = [];
  private last = new THREE.Vector3(1e9, 0, 0); private fwd = new THREE.Vector3(); private look = new THREE.Vector3();
  private dirty = true; private aimed = false;
  private focus: XZ = [0, 0];
  private keep: Grid<[number, number, number]> | null = null;
  private bare = new Grid<XZ[][]>(16);
  private cam = new THREE.Matrix4(); private frustum = new THREE.Frustum();
  private wakeAt = { x: 0, z: 0, t: 0 }; private wakeN = 0;
  private clock = 0;
  private jets: XZ[];

  constructor(ctx: Ctx, M: Model, old: { water: THREE.Material; farWater: THREE.Material }, drawn: number[] = []) {
    this.ctx = ctx;
    const q = RANGE[ctx.config.quality] ? ctx.config.quality : 'high', R = (this.R = RANGE[q]);
    this.W = watersOf(M);
    this.surface = old.water; this.far = old.farWater;
    this.eye = makeEye(R.near || 1);
    this.jets = this.W.bodies.flatMap((b) => b.jets);
    if (!this.W.any) return;
    const U = (this.U = makeUniforms(q));
    spareWater(ctx.renderer, U);
    const skins = (this.skins = new WaterSkins(ctx.services.materials, ctx.assets, R.skin, q === 'low' ? 1 : q === 'medium' ? 4 : 8));
    this.surface = leapSurface(ctx, U, skins);
    this.far = waterMaterial(U, skins, true);
    (this.far as THREE.MeshStandardNodeMaterial).vertexNode = (old.farWater as THREE.MeshStandardNodeMaterial).vertexNode;
    this.arena = new Arena('world.bank', bankMaterial(U, skins, q !== 'low'));
    ctx.scene.add(this.arena.mesh);

    U.season.value = 0;
    U.ice.value = 0;
    const shade = ctx.renderer.shadowMap.enabled && q !== 'medium';
    const add = (c: Copies) => { ctx.scene.add(c.mesh); return c; };
    const blockMat = (e: typeof this.eye | null) => stoneMaterial(U, skins, e, true);
    const terraced = this.W.bodies.some((b) => b.terraces);
    const modelled = new Set(terraced ? drawn : []);
    if (terraced) layTerraces(this.W, modelled, this.walls);
    if (R.near) {
      const sm = stoneMaterial(U, skins, this.eye, false);
      for (let v = 0; v < 3; v++) this.stones.push(add(new Copies('world.shore.stone', stoneShape(v, q === 'medium' ? 2 : 3), sm, shade)));
      this.stones.push(add(new Copies('world.shore.stone', stoneShape(1, 1), sm, false)));
      for (const fine of [true, false]) {
        const b = plantBatch(U, this.eye, fine);
        this.plants.push(add(new Copies('world.shore.plant', b.shape, b.material, fine && shade)));
      }
      this.blocks.push(add(new Copies('world.shore.block', blockShape(true), blockMat(null), shade)), add(new Copies('world.shore.block', blockShape(false), blockMat(null), true)));
    } else if (this.walls.length) this.blocks.push(add(new Copies('world.shore.block', blockShape(false), blockMat(null), false)));

    skins.around = (x, z, r) => nearPoints(this.walls, STRIDE, x, z, r) || this.W.near(x, z, r).some((b) => nearRing(b.z.poly[0], x, z, r));
    ctx.chunks.alongside.push(async (x, z) => {
      this.plan(x, z);
      while (this.job) if (this.job.next().done) this.job = null;
      this.fill(true);
      await this.skins.ready;
    });
  }

  tag<D extends MeshData | null>(d: D, ox = 0, oz = 0): D {
    if (!d || !this.U) return d;
    const { pos, uv, col, idx } = d, W = this.W;
    for (let t = 0; t < idx.length; t += 3) {
      if (W.channels && isChannelVertex(col, idx[t])) continue;
      const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3, x = (pos[a] + pos[b] + pos[c]) / 3 + ox, z = (pos[a + 2] + pos[b + 2] + pos[c + 2]) / 3 + oz;
      const body = W.at(x, z) ?? W.near(x, z, 2).find((o) => !o.channel);
      if (!body) continue;
      const k = KINDS.indexOf(body.kind), sp = body.speed, hard = body.edge === 'natural' || body.edge === 'mown' ? 0 : 255;
      for (let e = 0; e < 3; e++) {
        const v = idx[t + e];
        col[v * 4] = k; col[v * 4 + 1] = (body.depth / DEPTH_MAX) * 255 * 0.8; col[v * 4 + 2] = hard; col[v * 4 + 3] = 255;
        uv[v * 2] = (body.flow?.[0] ?? 0) * sp; uv[v * 2 + 1] = (body.flow?.[1] ?? 0) * sp;
      }
    }
    return d;
  }

  mount(mesh: THREE.Mesh) {
    if (this.U?.D.ssr) mesh.renderOrder = 2e6;
    this.W.channels?.dropBlocks(this.walls, STRIDE);
  }

  private plan(x: number, z: number) {
    const span = this.U.D.span, i0 = Math.round(x / TILE_M) - span / 2, j0 = Math.round(z / TILE_M) - span / 2;
    this.focus = [x, z];
    if (Number.isFinite(this.i0) && Math.abs(i0 - this.i0) < 2 && Math.abs(j0 - this.j0) < 2) return;
    this.i0 = i0; this.j0 = j0;
    const reach = Math.max(this.R.bank, (span * TILE_M) / 2);
    const walls = this.walls.length ? Math.hypot(this.walls[0] - x, this.walls[2] - z) - 400 : Infinity;
    if (walls < 250 || this.W.near(x, z, reach).length) void this.skins.want();
    else if (walls > 400 && !this.W.near(x, z, reach + 150).length) this.skins.drop();
    this.job = this.refill(i0, j0);
  }

  private *refill(i0: number, j0: number): Generator<void, void> {
    const U = this.U, { tile: n, span } = U.D, N = U.fn, out = new Uint8Array(N * N * 4);
    for (let k = 0; k < out.length; k += 4) out[k + 2] = out[k + 3] = 128;
    let any = false;
    for (let j = 0; j < span; j++) for (let i = 0; i < span; i++) {
      const key = cellKey(i0 + i, j0 + j);
      let f = this.fields.get(key);
      if (f === undefined) { this.fields.set(key, (f = fieldTile(this.W, i0 + i, j0 + j, n))); if (f) yield; }
      if (!f) continue;
      any = true;
      for (let r = 0; r < n; r++) out.set(f.subarray(r * n * 4, (r + 1) * n * 4), ((j * n + r) * N + i * n) * 4);
    }
    if (this.fields.size > 600) for (const k of [...this.fields.keys()].slice(0, 200)) this.fields.delete(k);
    if (!any) { U.win.value.w = 0; return; }
    const side = span * TILE_M;
    const around = U.D.march ? yield* this.surround(i0 * TILE_M, j0 * TILE_M, side) : null;
    resend(U.fieldTex, U.field, out);
    if (around) { U.around.set(around); U.aroundTex.needsUpdate = true; }
    U.win.value.set(i0 * TILE_M, j0 * TILE_M, 1 / side, 1);
  }

  private *surround(x0: number, z0: number, side: number): Generator<void, Uint16Array> {
    const n = this.U.sn, px = side / n, t = this.W.M.t, base = new Float32Array(n * n), top = new Float32Array(n * n), leaf = new Float32Array(n * n), cover = new Float32Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) base[j * n + i] = top[j * n + i] = t.at(x0 + (i + 0.5) * px, z0 + (j + 0.5) * px);
    const cx = x0 + side / 2, cz = z0 + side / 2, half = side / 2, ctx = this.ctx;
    for (const b of ctx.geo.buildingsNear(cx, cz, half * 1.42)) {
      const r = b.polygon?.[0];
      if (!r || !b.height) continue;
      const y = (Number.isFinite(b.baseY) ? b.baseY : t.at(r[0][0], r[0][1])) + b.height;
      let lo = Infinity, hi = -Infinity;
      for (const p of r) { lo = Math.min(lo, p[1]); hi = Math.max(hi, p[1]); }
      for (let j = Math.max(0, Math.floor((lo - z0) / px)); j <= Math.min(n - 1, Math.floor((hi - z0) / px)); j++) {
        const z = z0 + (j + 0.5) * px, xs: number[] = [];
        for (let k = 0, m = r.length - 1; k < r.length; m = k++) if (r[k][1] > z !== r[m][1] > z) xs.push(((r[m][0] - r[k][0]) * (z - r[k][1])) / (r[m][1] - r[k][1]) + r[k][0]);
        xs.sort((p, q) => p - q);
        for (let k = 0; k + 1 < xs.length; k += 2) for (let i = Math.max(0, Math.round((xs[k] - x0) / px)); i < Math.min(n, Math.round((xs[k + 1] - x0) / px)); i++) if (y > top[j * n + i]) { top[j * n + i] = y; base[j * n + i] -= 1; }
      }
    }
    yield;
    const trees = ctx.services.nature?.treesNear(cx, cz, half * 1.42) ?? [];
    for (const tr of trees) {
      const r = Math.max(1.5, tr.radius), R = r + 4, fi = (tr.x - x0) / px - 0.5, fj = (tr.z - z0) / px - 0.5, s = R / px;
      for (let j = Math.max(0, Math.floor(fj - s)); j <= Math.min(n - 1, Math.ceil(fj + s)); j++) for (let i = Math.max(0, Math.floor(fi - s)); i <= Math.min(n - 1, Math.ceil(fi + s)); i++) {
        const d = Math.hypot(i - fi, j - fj) * px, k = j * n + i, e = (d / r) ** 2;
        cover[k] = Math.max(cover[k], 1 - smooth(r * 0.6, R, d));
        if (e < 1) { const y = tr.y + tr.height * (1 - 0.4 * e); if (y > top[k]) { top[k] = y; leaf[k] = 1; base[k] = tr.y + (tr.evergreen ? 0.5 : tr.height * (0.3 + 0.2 * e)); } }
      }
    }
    if (this.W.channels) channelCovers(this.W, x0, z0, side, n, { top, base, leaf, cover });
    const out = new Uint16Array(n * n * 4), h = THREE.DataUtils.toHalfFloat;
    for (let k = 0; k < n * n; k++) { out[k * 4] = h(top[k]); out[k * 4 + 1] = h(leaf[k]); out[k * 4 + 2] = h(base[k]); out[k * 4 + 3] = h(cover[k]); }
    return out;
  }

  private blocked = (x: number, z: number, r: number) => {
    if (!this.keep) {
      const keep = (this.keep = new Grid<[number, number, number]>(16));
      for (const it of this.W.M.F.items) if (!it.off) keep.add([it.x, it.z, 0.8], it.x - 3, it.z - 3, it.x + 3, it.z + 3);
      for (const b of this.ctx.geo.buildings.values()) for (const e of b.entrances ?? []) if (e.at) keep.add([e.at[0], e.at[1], 2.5], e.at[0] - 5, e.at[1] - 5, e.at[0] + 5, e.at[1] + 5);
      for (const w of this.W.M.F.barriers) if (!w.off) for (let i = 1; i < w.pts.length; i++) {
        const [ax, az] = w.pts[i - 1], [bx, bz] = w.pts[i];
        if (!this.W.near(ax, az, 20).length) continue;
        const L = Math.hypot(bx - ax, bz - az);
        for (let s = 0; s <= L; s += 0.7) { const px = ax + ((bx - ax) * s) / (L || 1), pz = az + ((bz - az) * s) / (L || 1); keep.add([px, pz, 0.5], px - 2, pz - 2, px + 2, pz + 2); }
      }
      for (const q of this.ctx.services.world?.patches ?? []) if (q.clear && q.id.startsWith('infra:')) this.bare.addB(q.polygon as XZ[][], bbox(q.polygon[0]));
    }
    for (const q of this.bare.at(x, z)) if (inPoly(q, x, z)) return true;
    for (const [a, b, c] of this.keep.at(x, z)) if (Math.hypot(a - x, b - z) < c + r) return true;
    return false;
  };

  private fill(all: boolean) {
    const [x, z] = this.focus, R = this.R.bank, T = TILE_M, t0 = performance.now(), want: [number, number, number][] = [];
    const dist = (i: number, j: number) => Math.hypot(Math.max(i * T - x, 0, x - (i + 1) * T), Math.max(j * T - z, 0, z - (j + 1) * T));
    for (const [k, e] of this.banks) { const i = Math.floor(k / 16384) - 8192, j = (k % 16384) - 8192; if (dist(i, j) > R + 40) { e.drop(); this.banks.delete(k); this.dirty = true; } }
    if (!this.W.near(x, z, R).length) return;
    for (let i = Math.floor((x - R) / T); i <= Math.floor((x + R) / T); i++) for (let j = Math.floor((z - R) / T); j <= Math.floor((z + R) / T); j++) {
      const d = dist(i, j);
      if (d < R && !this.banks.has(cellKey(i, j))) want.push([d, i, j]);
    }
    want.sort((a, b) => a[0] - b[0]);
    for (const [, i, j] of want) {
      const tile = bankTile(this.W, i, j, this.R.density, this.blocked), g = tile && packBank(tile.mesh);
      this.banks.set(cellKey(i, j), { tile: g ? tile : null, drop: g ? this.arena.add(g) : () => {} });
      if (!g) continue;
      this.dirty = true;
      if (!all && performance.now() - t0 > SLICE) break;
    }
  }

  update(dt: number) {
    if (!this.U) return;
    const f = this.ctx.chunks.focus;
    this.plan(f.x, f.z);
    const t0 = performance.now();
    while (this.job && performance.now() - t0 < SLICE) if (this.job.next().done) this.job = null;
    if (!this.job) this.fill(false);
    const U = this.U, p = this.ctx.services.player?.position;
    if (!U.D.wake) return;
    this.clock += dt;
    let live = 0;
    for (const w of U.wake) { w.z += dt; if (w.z < 4) live++; else w.w = 0; }
    if (p && this.clock - this.wakeAt.t > 0.45 && Math.hypot(p.x - this.wakeAt.x, p.z - this.wakeAt.z) > 0.5) {
      const b = this.W.wet(p.x, p.z) && this.W.at(p.x, p.z);
      if (b && Math.abs(p.y - this.W.surface(b, p.x, p.z)) < 0.6) { U.wake[this.wakeN++ % U.wake.length].set(p.x, p.z, 0, 1); live++; }
      this.wakeAt = { x: p.x, z: p.z, t: this.clock };
    }
    U.jets.value.y = live;
  }

  view(cam: THREE.PerspectiveCamera, t: number) {
    const U = this.U;
    if (!U) return;
    const ctx = this.ctx, env = ctx.services.env, E = env?.uniforms, gap = t - U.time.value, dt = clamp(gap, 0, 0.1);
    U.time.value = t;
    const wx = env?.wind?.x ?? 1.8, wz = env?.wind?.z ?? -1.8, ws = Math.hypot(wx, wz) || 1;
    const wind = clamp(0.35 + ws / 5, 0.4, 1.8);
    const dr = U.drift.value as THREE.Vector4;
    if (!this.aimed || gap < 0 || gap > 5) {
      this.aimed = true; U.heading.value.set(wx / ws, wz / ws, 0, 0); U.wind.value = wind;
      const k = t * (0.6 + wind * 0.6);
      dr.set((wx / ws) * t * 0.25, (wz / ws) * t * 0.25, k * 0.5, k * 0.12);
    } else U.wind.value += (wind - U.wind.value) * Math.min(1, dt * 0.5);
    const k = gap > 5 ? 0 : dt * (0.6 + U.wind.value * 0.6);
    dr.x += (wx / ws) * dt * 0.25; dr.y += (wz / ws) * dt * 0.25; dr.z += k * 0.5; dr.w += k * 0.12;
    if (E) {
      U.rain.value = E.rain.value; U.wet.value = E.wetness.value; U.snow.value = E.snow.value;
      (U.sun.value as THREE.Vector3).copy(E.sunDirection.value); (U.light.value as THREE.Vector3).copy(E.lightColor.value); (U.ambient.value as THREE.Vector3).copy(E.ambientColor.value);
      U.skyGain.value = clamp(1 / Math.max(ctx.scene.environmentIntensity || 1, 0.1), 0.5, 2);
    }
    cam.updateMatrixWorld();
    nightView(ctx, this.W, U, cam, t);
    const e = cam.projectionMatrix.elements;
    U.proj.value.set(e[0], e[5], 0, 0);
    this.eye.at.value.copy(cam.position);
    this.cam.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.cam, cam.coordinateSystem, cam.reversedDepth);
    this.arena.update(this.frustum, this.cam, cam.position);

    const { x, z } = cam.position;
    if (U.D.march) {
      let n = 0;
      for (const j of this.jets) if (n < JETS && Math.abs(j[0] - x) < 150 && Math.abs(j[1] - z) < 150) U.jetList[n++].set(j[0], j[1], 1.7, 1);
      U.jets.value.x = n;
      for (; n < JETS; n++) U.jetList[n].w = 0;
    }
    cam.getWorldDirection(this.fwd);
    if (this.dirty || this.last.distanceToSquared(cam.position) > 9 || this.look.dot(this.fwd) < 0.97) this.place(cam);
  }

  private place(cam: THREE.PerspectiveCamera) {
    const { x, z } = cam.position, f = this.fwd, fl = Math.hypot(f.x, f.z), near = this.R.near;
    this.dirty = false; this.last.copy(cam.position); this.look.copy(f);
    const seen = (dx: number, dz: number, d: number, keep: number) => d < keep || fl < 0.5 || (dx * f.x + dz * f.z) / (d * fl) > 0.45;
    const all = [...this.stones, ...this.plants, ...this.blocks];
    for (const c of all) c.count = 0;
    const mid = near * 0.33, block = (a: number[], o: number, R: number) => {
      const dx = a[o] - x, dz = a[o + 2] - z, d = Math.hypot(dx, dz);
      if (d > R || !seen(dx, dz, d, 30)) return;
      this.blocks[d < 35 ? 0 : this.blocks.length - 1].push(a[o], a[o + 1], a[o + 2], a[o + 3], a[o + 4], a[o + 5], a[o + 6], a[o + 7], a[o + 8]);
    };
    const w = this.walls;
    if (w.length && Math.hypot(w[0] - x, w[2] - z) < 700) for (let o = 0; o < w.length; o += STRIDE) block(w, o, 400);
    if (near) for (const [k, { tile }] of this.banks) {
      if (!tile) continue;
      const ci = (Math.floor(k / 16384) - 8192 + 0.5) * TILE_M, cj = ((k % 16384) - 8192 + 0.5) * TILE_M;
      if (Math.hypot(ci - x, cj - z) > near + 26) continue;
      const S = tile.stones, P = tile.plants;
      for (let o = 0; o < S.length; o += STRIDE) {
        const dx = S[o] - x, dz = S[o + 2] - z, d = Math.hypot(dx, dz), s = S[o + 4];
        if (d > near || !seen(dx, dz, d, 8)) continue;
        this.stones[d < mid * (0.5 + s * 2) && s > 0.15 ? S[o + 6] % 3 : 3].push(S[o], S[o + 1], S[o + 2], S[o + 3], s, s * S[o + 5], s, S[o + 7], S[o + 8]);
      }
      for (let o = 0; o < P.length; o += STRIDE) {
        const dx = P[o] - x, dz = P[o + 2] - z, d = Math.hypot(dx, dz), s = P[o + 4], kind = P[o + 6];
        if (d > near || !seen(dx, dz, d, 8)) continue;
        const c = this.plants[d < mid * detailReach(kind) ? 0 : 1];
        c.push(P[o], P[o + 1], P[o + 2], P[o + 3], s, s, s, P[o + 7], P[o + 8]);
        markSpecies(c, kind);
      }
      for (let o = 0; o < tile.blocks.length; o += STRIDE) block(tile.blocks, o, near);
    }
    for (const c of all) c.commit();
  }
}
