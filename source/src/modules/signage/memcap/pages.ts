

import * as THREE from 'three/webgpu';
import { memcap, type Budget, type Bytes, type Pool, type Tier } from '../../../core/memcap/index.ts';
import { canvasTex, disposePage } from '../materials.ts';
import type { Atlas, Tile } from '../paint.ts';
import { chained } from './measure.ts';
import type { Tail } from './tail.ts';

export const NEAR = 150;
export const RESTED = 5, AGAIN = 20;
export const HAND = 1, SHORT = 0.6;
const MOST = 4;
const LEAD = 5, FURTHEST = 150;
const ASIDE = 0.35;
const LEAST = 256 << 10;
const SLICE = 2, RUSH = 8;

type Mat = THREE.MeshStandardNodeMaterial;

interface Page {
  mesh: THREE.Mesh; mat: Mat; atlas: Atlas; i: number; w: number; h: number; aniso: number;
  box: Float64Array; cx: number; cz: number; r: number;
    density: number;
    k: number;
    hold: number;
  job?: Generator<HTMLCanvasElement | undefined>;
  bad?: boolean;
}

export interface PageHost {
  camera: THREE.PerspectiveCamera;
  height(): number;
  tail: Tail;
  busy?(): boolean;
  covered?(): boolean;
  lent?(m: THREE.Material): boolean;
}

export function repaint(atlas: Atlas, i: number): Generator<HTMLCanvasElement | undefined> {
  const one = Object.create(atlas) as Atlas;
  one.pages = [atlas.pages[i]];
  one.tiles = atlas.tiles.filter((t) => t.page === i).map((t): Tile => (i ? { ...t, page: 0 } : t));
  return one.render();
}

export function densityOf(g: THREE.BufferGeometry, w: number, h: number): number {
  const P = g.attributes.position?.array as Float32Array | undefined, U = g.attributes.uv?.array as Float32Array | undefined;
  const I = (g.userData.saved ?? g.index?.array) as ArrayLike<number> | undefined;
  if (!P || !U || !I) return 0;
  let least = Infinity;
  for (let i = 0; i + 2 < I.length; i += 3) {
    const a = I[i], b = I[i + 1], c = I[i + 2];
    const ax = P[b * 3] - P[a * 3], ay = P[b * 3 + 1] - P[a * 3 + 1], az = P[b * 3 + 2] - P[a * 3 + 2];
    const bx = P[c * 3] - P[a * 3], by = P[c * 3 + 1] - P[a * 3 + 1], bz = P[c * 3 + 2] - P[a * 3 + 2];
    const au = (U[b * 2] - U[a * 2]) * w, av = (U[b * 2 + 1] - U[a * 2 + 1]) * h, bu = (U[c * 2] - U[a * 2]) * w, bv = (U[c * 2 + 1] - U[a * 2 + 1]) * h;
    const det = Math.abs(au * bv - bu * av);
    if (det < 4) continue;
    const su = Math.hypot(ax * bv - bx * av, ay * bv - by * av, az * bv - bz * av) / det;
    const sv = Math.hypot(bx * au - ax * bu, by * au - ay * bu, bz * au - az * bu) / det;
    const s = Math.max(su, sv);
    if (s > 0 && 1 / s < least) least = 1 / s;
  }
  return Number.isFinite(least) ? least : 0;
}

const gap = (B: Float64Array, x: number, y: number, z: number) => Math.hypot(Math.max(B[0] - x, 0, x - B[3]), Math.max(B[1] - y, 0, y - B[4]), Math.max(B[2] - z, 0, z - B[5]));

export class SignPages {
  readonly stats = { idle: 0, far: 0, back: 0, short: 0, shortFrames: 0, gpu: 0, paintMs: 0, worstMs: 0 };
  private H: PageHost;
  private pages = new Set<Page>();
  private cut = new Set<Page>();
  private clock = 0;
  private eye = new THREE.Vector3();
  private last = new THREE.Vector3(Infinity, 0, 0);
  private vx = 0; private vz = 0; private ax = 0; private az = 0;
  private fx = 0; private fz = -1; private half = 1; private focal = 0; private edge = 1;
  private sum: Bytes = { cpu: 0, gpu: 0 };

  constructor(host: PageHost) { this.H = host; }

  join(budget: Budget = memcap) {
    return budget.hold({ name: 'signage.pages', tiers: ['idle', 'far'], held: () => this.held(), evict: (t, want, pool) => this.evict(t, want, pool) });
  }

  add(atlas: Atlas, meshes: readonly (THREE.Mesh | undefined)[]): () => void {
    const mine: Page[] = [];
    meshes.forEach((mesh, i) => {
      const size = atlas.pages[i], mat = mesh?.material as Mat | undefined;
      if (!mesh || !size || !mat?.map || size.w * size.h * 4 < LEAST) return;
      const g = mesh.geometry;
      if (!g.boundingBox) g.computeBoundingBox();
      const { min, max } = g.boundingBox!, density = densityOf(g, size.w, size.h);
      if (!(density > 0)) return;
      const p: Page = {
        mesh, mat, atlas, i, w: size.w, h: size.h, aniso: mat.map.anisotropy, density, k: 0, hold: this.clock + RESTED,
        box: Float64Array.of(min.x, min.y, min.z, max.x, max.y, max.z), cx: (min.x + max.x) / 2, cz: (min.z + max.z) / 2, r: Math.hypot(max.x - min.x, max.z - min.z) / 2,
      };
      mine.push(p); this.pages.add(p);
    });
    return () => { for (const p of mine) { this.stop(p); this.pages.delete(p); this.cut.delete(p); } };
  }

  private up(p: Page) { return !p.mat.map!.source.dataReady; }
  private bytes(p: Page, k = p.k) { return chained(p.w >> k, p.h >> k); }

  held(): Bytes {
    const s = this.sum;
    s.cpu = s.gpu = 0;
    for (const p of this.pages) {
      if (this.up(p)) s.gpu += this.bytes(p);
    }
    return s;
  }


  private look(dt: number) {
    const cam = this.H.camera;
    cam.updateMatrixWorld();
    const e = cam.matrixWorld.elements, P = cam.projectionMatrix.elements, eye = this.eye.set(e[12], e[13], e[14]);
    const mx = eye.x - this.last.x, mz = eye.z - this.last.z;
    if (!(Math.hypot(mx, mz) < 60)) { this.vx = this.vz = 0; for (const p of this.pages) p.hold = Math.max(p.hold, this.clock + RESTED); }
    else if (dt > 0) { const k = 1 - Math.exp(-dt * 2); this.vx += (mx / dt - this.vx) * k; this.vz += (mz / dt - this.vz) * k; }
    this.last.copy(eye);
    const sp = Math.hypot(this.vx, this.vz), lead = sp > 2 ? Math.min(FURTHEST, sp * LEAD) / sp : 0;
    this.ax = eye.x + this.vx * lead; this.az = eye.z + this.vz * lead;
    const n = Math.hypot(e[8], e[10]);
    if (n > 0.5) { this.fx = -e[8] / n; this.fz = -e[10] / n; this.half = Math.atan(1 / P[0]); } else this.half = Math.PI;
    this.edge = 1 / Math.sqrt(1 + 1 / (P[0] * P[0]) + 1 / (P[5] * P[5]));
    const f = (this.H.height() / 2) * P[5];
    this.focal = f >= this.focal ? f : this.focal + (f - this.focal) * Math.min(1, dt * 0.02);
  }

  private off(p: Page) {
    const dx = p.cx - this.eye.x, dz = p.cz - this.eye.z, d = Math.hypot(dx, dz);
    if (d <= p.r || this.half >= Math.PI) return -1;
    return Math.acos(Math.max(-1, Math.min(1, (dx * this.fx + dz * this.fz) / d))) - Math.asin(p.r / d) - this.half;
  }
  private away(p: Page) { const e = this.eye; return gap(p.box, e.x, e.y, e.z); }
  private soon(p: Page) { const e = this.eye; return Math.min(gap(p.box, e.x, e.y, e.z), gap(p.box, this.ax, e.y, this.az)); }
  private level(p: Page, d: number) { return d > 0 && this.focal > 0 ? Math.log2((p.density * d * this.edge) / this.focal) : -9; }


  offer(tier: Tier, pool: Pool): { p: Page; k: number; n: number; d: number }[] {
    const out: { p: Page; k: number; n: number; d: number }[] = [];
    if (tier === 'spare' || pool !== 'gpu' || this.H.busy?.() || this.H.covered?.()) return out;
    for (const p of this.pages) {
      if (p.k || p.bad || this.clock < p.hold || !p.mesh.parent?.parent) continue;
      if (!this.up(p)) continue;
      const d = this.soon(p);
      if (d < NEAR) continue;
      if ((this.off(p) > ASIDE) !== (tier === 'idle')) continue;
      const k = Math.min(MOST, Math.floor(this.level(p, d) - HAND), Math.floor(Math.log2(Math.min(p.w, p.h))) - 2);
      if (k < 1 || this.H.lent?.(p.mat)) continue;
      out.push({ p, k, d, n: this.bytes(p, 0) - this.bytes(p, k) });
    }
    return out.sort((a, b) => b.d - a.d);
  }

  evict(tier: Tier, want: number, pool: Pool): number {
    let got = 0;
    if (tier === 'spare') return got;
    for (const { p, k, n } of this.offer(tier, pool)) {
      if (got >= want) break;
      const old = p.mat.map!, next = this.H.tail.cut(old, k);
      if (!next) continue;
      p.mat.map = next; p.k = k;
      disposePage(old);
      this.cut.add(p);
      got += n; this.stats[tier]++; this.stats.gpu += n;
    }
    return got;
  }


  private stop(p: Page) { if (p.job) { for (const cv of p.job) if (cv) cv.width = cv.height = 0; p.job = undefined; } }

  private restore(p: Page, cv: HTMLCanvasElement) {
    const t = canvasTex(cv, true), was = p.mat.map!;
    t.anisotropy = p.aniso;
    p.mat.map = t; p.k = 0; p.job = undefined; p.hold = this.clock + AGAIN;
    disposePage(was);
    this.cut.delete(p); this.stats.back++;
  }

  private wants(p: Page, d: number) { return d < NEAR * 0.6 || this.level(p, d) < p.k + SHORT; }

  update(dt: number) {
    this.clock += dt;
    if (!this.pages.size) return;
    this.look(dt);
    if (!this.cut.size) return;
    let pick: Page | undefined, best = Infinity, rush = false;
    for (const p of this.cut) {
      const d = this.soon(p);
      if (!this.wants(p, d)) { if (p.job && this.level(p, d) > p.k + HAND) this.stop(p); continue; }
      const slack = this.level(p, this.away(p)) - p.k, short = slack < 0 && this.off(p) < 0.1;
      if (short) { rush = true; if (!p.job) this.stats.short++; }
      const rank = slack - (p.job ? 1 : 0) - (short ? 10 : 0);
      if (rank < best) { best = rank; pick = p; }
    }
    if (!pick) return;
    if (rush) this.stats.shortFrames++;
    const t0 = performance.now(), slice = this.H.covered?.() ? 40 : rush ? RUSH : SLICE;
    try {
      const job = (pick.job ??= repaint(pick.atlas, pick.i));
      do {
        const s = job.next();
        if (s.value) { this.restore(pick, s.value); break; }
        if (s.done) throw new Error('no page');
      } while (performance.now() - t0 < slice);
    } catch (err) { console.warn('signage: page not painted again', err); pick.job = undefined; pick.bad = true; this.cut.delete(pick); }
    const ms = performance.now() - t0;
    this.stats.paintMs += ms; if (ms > this.stats.worstMs) this.stats.worstMs = ms;
  }
}
