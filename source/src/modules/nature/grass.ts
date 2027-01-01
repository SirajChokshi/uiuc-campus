
import * as THREE from 'three/webgpu';
import { hardGrounds, type HardRect } from '../../core/hard-ground.ts';
import { clumps } from './climb/maple-a/clumps.ts';
import { EDGE } from './hard-ground.ts';
import type { Layout } from './layout.ts';
import { makeRoom } from './popin/gaps-grass.ts';
import { Grid, hash2, noise2, rngFrom } from './site.ts';
import { Outdated, madeOf, type Made } from './steady-grass.ts';
import { MatteMaterial, attribute, cameraViewMatrix, cos, env, float, length, mix, mod, normalize, positionGeometry, sin, smoothstep, texture, uniform, uv, varying, vec2, vec3, vec4, type N } from './shading.ts';

const CELL = 8, RES = 16, TEXEL = CELL / RES;
const SLACK = 1;

function field(count: number, size: number, blades: number, spread: number, width: number) {
  const r = rngFrom(count + blades), pos: number[] = [], st: number[] = [], idx: number[] = [];
  for (let i = 0; i < blades; i++) {
    const x = (r() - 0.5) * spread, z = (r() - 0.5) * spread;
    const f = r() * 6.283, w = width * (0.7 + r() * 0.6), h = 0.55 + r() * 0.7, lean = (0.15 + r() * 0.5) * 0.1 * h;
    const sx = Math.cos(f) * w, sz = Math.sin(f) * w, lx = -Math.sin(f) * lean, lz = Math.cos(f) * lean, tone = r();
    const b = pos.length / 3;
    pos.push(x - sx, 0, z - sz, x + sx, 0, z + sz); st.push(0, tone, 0, tone);
    pos.push(x + lx, h, z + lz); st.push(1, tone); idx.push(b, b + 1, b + 2);
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(st, 2));
  g.setIndex(idx);
  const n = Math.ceil(Math.sqrt(count)), all = new Float32Array(n * n * 4);
  for (let i = 0; i < n * n; i++) all.set([(((i % n) + r()) / n) * size, ((Math.floor(i / n) + r()) / n) * size, r(), r()], i * 4);
  const shown = new THREE.InstancedBufferAttribute(all.slice(), 4);
  shown.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('clump', shown);
  g.instanceCount = n * n;
  return { g, all, shown };
}

interface Cell { y: Float32Array; packed: Uint16Array; base: number; lawn: number; made: Made }

export class Grass {
  readonly group = new THREE.Group();
  private cells = new Map<number, Cell>();
  private outdated = new Outdated<Cell>(800);
  private todo: [number, number][] = [];
  private mask = new Uint8Array(RES * RES);
  private layout: Layout;
  private ground: (x: number, z: number) => number;
  private N: number;
  private data: Uint16Array;
  private tex: THREE.DataTexture;
  private origin = uniform(new THREE.Vector2());
  private base = uniform(0);
  private center = uniform(new THREE.Vector2());
  private ci = 1e9; private cj = 1e9;
  private pending = true;
  private span: number;
  private focus = new THREE.Vector3();
  private shift: number;
  count = 0;
  private layers: ((cam: THREE.Vector3, dx: number, dz: number, lim: number) => void)[] = [];
  private lim = 0;
  private cullAt = new THREE.Vector4(1e9, 0, 0, 0);

  private vary?: (c: N, xz: N) => N;

  constructor(layout: Layout, ground: (x: number, z: number) => number, radius: number, density: number, color: THREE.Color, vary?: (c: N, xz: N) => N) {
    this.vary = vary;
    this.layout = layout; this.ground = ground;
    this.shift = radius * 0.25;
    this.span = Math.ceil((radius * 2) / CELL) + 1;
    this.N = this.span * RES;
    const half = Math.floor(this.span / 2);
    for (let j = 0; j < this.span; j++) for (let i = 0; i < this.span; i++) this.todo.push([i, j]);
    this.todo.sort((p, q) => Math.hypot(p[0] - half, p[1] - half) - Math.hypot(q[0] - half, q[1] - half));
    this.data = new Uint16Array(this.N * this.N * 4);
    this.tex = new THREE.DataTexture(this.data, this.N, this.N, THREE.RGBAFormat, THREE.HalfFloatType);
    this.tex.magFilter = this.tex.minFilter = THREE.LinearFilter;
    this.tex.needsUpdate = true;
    const inner = Math.min(10, radius * 0.5);
    this.layer(inner, 0, density, 24, 0.0075, color);
    this.layer(radius, inner * 0.5, density * 0.1, 16, 0.012, color);
  }

  private layer(R: number, hole: number, density: number, blades: number, width: number, color: THREE.Color) {
    const size = R * 2, count = Math.round((size * size * density) / blades), spread = (size / Math.sqrt(count)) * 1.3;
    const { g, all, shown } = field(count, size, blades, spread, width);
    const m = new MatteMaterial({ roughness: 1, metalness: 0, side: THREE.DoubleSide });
    const P = attribute('clump', 'vec4'), t = uv().x;
    const eye = this.center;
    const at = mod(P.xy.sub(eye).add(R), size).sub(R).add(eye);
    const c = cos(P.z.mul(6.283)), s = sin(P.z.mul(6.283)), p = positionGeometry;
    const off = vec2(p.x.mul(c).add(p.z.mul(s)), p.z.mul(c).sub(p.x.mul(s)));
    const xz = at.add(off);
    const world = this.N * TEXEL;
    const tex: N = texture(this.tex, xz.sub(this.origin).div(world), 0);
    const d = length(at.sub(eye));
    const out = float(R * 0.4).add(P.w.mul(R * 0.6)), de = length(at.sub(env.eye.xz));
    let fade: N = smoothstep(out, out.add(R * 0.15), de).oneMinus().mul(smoothstep(R * 0.85, R, d).oneMinus());
    if (hole) { const from = float(hole).add(P.z.mul(hole * 1.2)); fade = fade.mul(smoothstep(from, from.add(1), de)); }
    const cover = smoothstep(0.03, 0.06, tex.y).mul(tex.y);
    const h = cover.mul(fade).mul(env.snow.mul(0.7).oneMinus());
    const wave = sin(env.time.mul(2.0).add(xz.x.mul(0.45)).add(xz.y.mul(0.31))).mul(0.5).add(0.7).add(sin(env.time.mul(5.3).add(P.z.mul(40)).add(uv().y.mul(6))).mul(0.12));
    const bend = env.wind.mul(wave.mul(t).mul(t).mul(h).mul(0.5));
    const live = smoothstep(0.004, 0.01, h);
    m.positionNode = vec3(at.x.add(off.x.mul(live)).add(bend.x), tex.x.add(this.base).add(p.y.mul(h)).sub(0.015), at.y.add(off.y.mul(live)).add(bend.y));
    const dry = tex.w, base = vec3(color.r, color.g, color.b);
    const col = varying((this.vary ? this.vary(base, at) : base.mul(vec3(dry.mul(0.35).add(0.85), 1, float(1.1).sub(dry.mul(0.4))))).mul(tex.z).mul(mix(float(0.88), float(1.12), t)).mul(uv().y.mul(0.16).add(0.92)));
    m.colorNode = vec4(mix(col.mul(mix(float(1), float(0.75), env.wet)), vec3(0.8, 0.83, 0.88), env.snow.mul(0.8)), 1);
    m.normalNode = normalize(cameraViewMatrix.mul(vec4(0, 1, 0, 0)).xyz);
    const mesh = new THREE.Mesh(g, m);
    mesh.name = 'nature:grass';
    mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false;
    this.group.add(mesh);
    this.layers.push((cam, dx, dz, lim) => {
      const w = clumps(all, shown.array as Float32Array, R, hole, spread + 1 + SLACK, this.focus.x, this.focus.z, cam.x, cam.z, dx, dz, lim);
      g.instanceCount = w / 4;
      mesh.visible = w > 0;
      shown.clearUpdateRanges(); shown.addUpdateRange(0, Math.max(4, w)); shown.needsUpdate = true;
    });
  }

  regrow(spots: readonly { x: number; z: number }[]) {
    for (const { x, z } of spots) for (let i = Math.floor((x - 8) / CELL); i <= Math.floor((x + 8) / CELL); i++) for (let j = Math.floor((z - 8) / CELL); j <= Math.floor((z + 8) / CELL); j++)
      if (this.cells.delete(Grid.key(i, j)) && i >= this.ci && j >= this.cj && i < this.ci + this.span && j < this.cj + this.span) { this.cell(i, j); this.pending = true; }
  }

  private cell(i: number, j: number): Cell {
    const k = Grid.key(i, j);
    const had = this.cells.get(k);
    if (had) return had;
    const out = new Float32Array(RES * RES * 4);
    const x0 = i * CELL, z0 = j * CELL;
    this.layout.site.grassMask(x0, z0, RES, TEXEL, this.mask);
    hardGrounds.mask(x0, z0, RES, TEXEL, this.mask, TEXEL * EDGE);
    const G = 4, hs: number[] = [];
    for (let v = 0; v <= G; v++) for (let u = 0; u <= G; u++) hs.push(this.ground(x0 + (u * CELL) / G, z0 + (v * CELL) / G));
    const any = this.mask.some((v) => v);
    const trees = any ? this.layout.near(x0 + 4, z0 + 4, 16) : [];
    const beds = any ? this.beds(x0, z0) : [];
    for (let v = 0; v < RES; v++) for (let u = 0; u < RES; u++) {
      const o = v * RES + u, code = this.mask[o], fx = (u + 0.5) * TEXEL, fz = (v + 0.5) * TEXEL, x = x0 + fx, z = z0 + fz;
      const gu = (fx / CELL) * G, gv = (fz / CELL) * G, a0 = Math.floor(gu), b0 = Math.floor(gv), a = gu - a0, b = gv - b0, q = b0 * (G + 1) + a0;
      out[o * 4] = (hs[q] * (1 - a) + hs[q + 1] * a) * (1 - b) + (hs[q + G + 1] * (1 - a) + hs[q + G + 2] * a) * b;
      out[o * 4 + 2] = 1; out[o * 4 + 3] = 0.4;
      if (!code) continue;
      let shade = 1, grow = 1;
      for (const t of trees) {
        const d = Math.hypot(t.x - x, t.z - z);
        if (d < t.trunk + 0.3) grow = 0;
        else if (d < t.radius) { shade = Math.min(shade, 0.75 + 0.25 * (d / t.radius)); grow = Math.min(grow, 0.6 + 0.4 * (d / t.radius)); }
      }
      for (const bd of beds) {
        const dx = x - bd.x, dz = z - bd.z, c = Math.cos(bd.yaw), s = Math.sin(bd.yaw);
        if (Math.abs(dx * c - dz * s) < bd.sx / 2 && Math.abs(dx * s + dz * c) < bd.sz / 2) grow = 0;
      }
      const patch = noise2(x / 5, z / 5, 3);
      out[o * 4 + 1] = grow * (code === 4 ? 0.07 : code === 3 ? 0.2 : 0.1) * (0.75 + patch * 0.5) * (0.9 + hash2(i * RES + u, j * RES + v, 8) * 0.2);
      out[o * 4 + 2] = shade * (0.9 + patch * 0.2);
      out[o * 4 + 3] = noise2(x / 19, z / 19, 4);
    }
    const H = THREE.DataUtils.toHalfFloat, y = new Float32Array(RES * RES), packed = new Uint16Array(RES * RES * 4);
    let lawn = 0;
    for (let o = 0; o < RES * RES; o++) {
      y[o] = out[o * 4];
      for (let n = 1; n < 4; n++) packed[o * 4 + n] = H(out[o * 4 + n]);
      if (out[o * 4 + 1] > 0) lawn++;
    }
    const c = { y, packed, base: NaN, lawn, made: any ? madeOf(trees.length, beds) : null };
    makeRoom(this.cells, this.ci, this.cj, this.span);
    this.cells.set(k, c);
    return c;
  }

  private beds(x0: number, z0: number) { return [...this.layout.plantsNear(x0 + 4, z0 + 4, 8).filter((p) => p.kind === 'bed'), ...(this.layout.paved?.(x0 + 4, z0 + 4, 6) ?? [])]; }

  invalidate(changed?: readonly (readonly [number, number])[]) {
    this.pending = true;
    if (!changed) { this.outdated.retire(this.cells); return; }
    for (const [i, j] of changed) if (this.cells.delete(Grid.key(i, j)) && i >= this.ci && j >= this.cj && i < this.ci + this.span && j < this.cj + this.span) this.cell(i, j);
  }
  forget(b: HardRect) {
    for (let i = Math.floor((b.minX - TEXEL) / CELL); i <= Math.floor((b.maxX + TEXEL) / CELL); i++)
      for (let j = Math.floor((b.minZ - TEXEL) / CELL); j <= Math.floor((b.maxZ + TEXEL) / CELL); j++) if (this.cells.delete(Grid.key(i, j))) this.pending = true;
  }

  update(cam: THREE.Vector3, dir: THREE.Vector3, budget: number, halfFov = 0.8) {
    const l = Math.hypot(dir.x, dir.z) || 1, k = this.shift * (1 - Math.abs(dir.y));
    const eye = this.focus.set(cam.x + (dir.x / l) * k, cam.y, cam.z + (dir.z / l) * k);
    this.center.value.set(eye.x, eye.z);
    const dx = dir.x / l, dz = dir.z / l, lim = Math.abs(dir.y) > 0.6 ? -2 : Math.cos(Math.min(Math.PI, halfFov + 0.35)), k4 = this.cullAt;
    if (Math.hypot(cam.x - k4.x, cam.z - k4.y) > 0.4 + SLACK || dx * k4.z + dz * k4.w < 0.99 || lim !== this.lim) {
      k4.set(cam.x, cam.z, dx, dz); this.lim = lim;
      for (const cull of this.layers) cull(cam, dx, dz, lim);
    }
    const half = Math.floor(this.span / 2), ci = Math.floor(eye.x / CELL) - half, cj = Math.floor(eye.z / CELL) - half;
    if (ci === this.ci && cj === this.cj && !this.pending) return;
    this.ci = ci; this.cj = cj; this.pending = false;
    const base = Math.round(this.ground(eye.x, eye.z));
    this.origin.value.set(ci * CELL, cj * CELL);
    this.base.value = base;
    const H = THREE.DataUtils.toHalfFloat, W = RES * 4;
    this.count = 0;
    for (const [i, j] of this.todo) {
      const I = ci + i, J = cj + j;
      const { c, due } = this.outdated.pick(this.cells, Grid.key(I, J), () => madeOf(this.layout.near(I * CELL + 4, J * CELL + 4, 16).length, this.beds(I * CELL, J * CELL)), () => budget-- > 0, () => this.cell(I, J));
      if (due) this.pending = true;
      if (c) {
        if (c.base !== base) { c.base = base; for (let o = 0; o < RES * RES; o++) c.packed[o * 4] = H(c.y[o] - base); }
        this.count += c.lawn;
      }
      for (let v = 0; v < RES; v++) {
        const o = ((j * RES + v) * this.N + i * RES) * 4;
        if (c) for (let u = 0; u < W; u++) this.data[o + u] = c.packed[v * W + u];
        else for (let u = 1; u < W; u += 4) this.data[o + u] = 0;
      }
    }
    this.tex.needsUpdate = true;
  }
}
