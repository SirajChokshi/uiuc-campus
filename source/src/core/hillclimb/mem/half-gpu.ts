
import { FAITHFUL, fidelity, type Encoded, type Pace, type Shape, type Use } from '../../slim/compress-gpu.ts';
import type { Budget } from '../../slim/kernel-pace.ts';
import { GRID, HALF_WGSL, UNJUDGED } from './half-wgsl.ts';


type Any = any;

export type Half = 'bc1' | 'bc4';

export const MOST = 1 << 15;
const JOBS = 512, STRIDE = 256, SLOTS = 1536, PARTS = GRID * GRID, SLOT = PARTS * 16;
const UNIFORM = 0x40, STORAGE = 0x80, COPY_SRC = 4, COPY_DST = 8, MAP_READ = 1;
const WEIGHT = 0.5;
const TRIAL = 1024, SLACK = 1.5;
export const MARGIN = 40;

const side = (n: number, l: number) => Math.max(1, n >> l);
const cells = (n: number, l: number) => Math.ceil(side(n, l) / 4);
const wait = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms));

export const formatOf = (kind: Half, srgb: boolean) => (kind === 'bc4' ? 'bc4-r-unorm' : srgb ? 'bc1-rgba-unorm-srgb' : 'bc1-rgba-unorm');

export function soloTable() {
  const out = new Uint32Array(512);
  for (const [base, bits] of [[0, 5], [256, 6]]) {
    const top = (1 << bits) - 1, wide = (c: number) => (c << (8 - bits)) | (c >> (2 * bits - 8));
    for (let v = 0; v < 256; v++) {
      const near = Math.round((v * top) / 255);
      for (const dir of [1, -1]) {
        let best = Infinity, pick = 0;
        for (let a = Math.max(0, near - 3); a <= Math.min(top, near + 3); a++) for (let k = 0; k <= 6; k++) {
          const b = a - dir * k;
          if (b < 0 || b > top) break;
          const e = Math.abs((2 * wide(a) + wide(b)) / 3 - v) + k * 0.05;
          if (e < best) { best = e; pick = a | (b << 8); }
        }
        out[base + v] |= dir > 0 ? pick : pick << 16;
      }
    }
  }
  return out;
}

interface Cut { layer: number; level: number; row: number; rows: number; across: number; pitch: number; stride: number }
interface Job {
  s: Shape; use: Use; pace: Pace | null; texture: Any; flags: number; slot: number;
  group(level: number): Any;
  todo: Cut[]; next: number; left: number;
  done(r: Outcome | null): void; fail(err: unknown): void;
}
type Part = Cut & { at: number; job: Job };
interface Outcome { texture: Any; db: number; part: number; clear: boolean }

export function cuts(s: Shape, most = MOST / 8): Cut[] {
  const out: Cut[] = [];
  for (let layer = 0; layer < s.layers; layer++) for (let level = 0; level < s.levels; level++) {
    const across = cells(s.width, level), down = cells(s.height, level), pitch = Math.ceil(across / 32) * 32, step = Math.max(1, Math.floor(most / pitch));
    for (let row = 0; row < down; row += step) out.push({ layer, level, row, rows: Math.min(step, down - row), across, pitch, stride: 1 });
  }
  return out;
}

export function trials(s: Shape): Cut[] {
  const w = cells(s.width, 0), h = cells(s.height, 0);
  const stride = Math.max(2, Math.round(Math.sqrt((w * h) / TRIAL)));
  return Array.from({ length: s.layers }, (_, layer) => ({ layer, level: 0, row: 0, rows: Math.ceil(h / stride), across: Math.ceil(w / stride), pitch: 0, stride }));
}

const within = (i: number, n: number) => Math.ceil(((i + 1) * n) / GRID) - Math.ceil((i * n) / GRID);

export class HalfEncoder {
  private device: Any; private pipe: Any; private layouts: Any[]; private budget: Budget;
  private jobs: Any; private scratch: Any; private errs: Any; private back: Any; private solo: Any; private jobGroup: Any;
  private words = new Uint32Array((JOBS * STRIDE) / 4);
  private queue: Job[] = [];
  private used = new Uint8Array(SLOTS);
  private busy = false;

  private constructor(device: Any, pipe: Any, layouts: Any[], budget: Budget) {
    this.device = device; this.pipe = pipe; this.layouts = layouts; this.budget = budget;
    this.jobs = device.createBuffer({ size: JOBS * STRIDE, usage: UNIFORM | COPY_DST });
    this.scratch = device.createBuffer({ size: MOST * 8, usage: STORAGE | COPY_SRC });
    this.errs = device.createBuffer({ size: SLOTS * SLOT, usage: STORAGE | COPY_SRC | COPY_DST });
    this.back = device.createBuffer({ size: SLOTS * SLOT, usage: MAP_READ | COPY_DST });
    const table = soloTable();
    this.solo = device.createBuffer({ size: table.byteLength, usage: STORAGE | COPY_DST });
    device.queue.writeBuffer(this.solo, 0, table);
    this.jobGroup = device.createBindGroup({ layout: layouts[1], entries: [{ binding: 0, resource: { buffer: this.jobs, size: 48 } }] });
  }

  static async open(device: Any, budget: Budget): Promise<HalfEncoder> {
    const COMPUTE = 4;
    const layouts = [
      device.createBindGroupLayout({ entries: [
        { binding: 0, visibility: COMPUTE, texture: { sampleType: 'float', viewDimension: '2d-array' } },
        { binding: 1, visibility: COMPUTE, buffer: { type: 'storage' } },
        { binding: 2, visibility: COMPUTE, buffer: { type: 'storage' } },
        { binding: 3, visibility: COMPUTE, buffer: { type: 'read-only-storage' } },
      ] }),
      device.createBindGroupLayout({ entries: [{ binding: 0, visibility: COMPUTE, buffer: { type: 'uniform', hasDynamicOffset: true } }] }),
    ];
    const module = device.createShaderModule({ label: 'slim.half', code: HALF_WGSL });
    const pipe = await device.createComputePipelineAsync({ label: 'slim.half', layout: device.createPipelineLayout({ bindGroupLayouts: layouts }), compute: { module, entryPoint: 'main' } });
    return new HalfEncoder(device, pipe, layouts, budget);
  }

  async encode(kind: Half, src: Any, s: Shape, use: Use, pace?: Pace, label = ''): Promise<Encoded | false | null> {
    const slot = this.take(s.layers);
    if (slot < 0) return false;
    try { return await this.attempt(slot, kind, src, s, use, pace, label); } finally { this.used.fill(0, slot, slot + s.layers); }
  }

  private async attempt(slot: number, kind: Half, src: Any, s: Shape, use: Use, pace: Pace | undefined, label: string): Promise<Encoded | false | null> {
    const flags = (s.srgb ? 1 : 0) | (kind === 'bc4' ? 2 : 0) | (use.mask & 8 ? 4 : 0);
    const tried = await this.run(slot, src, s, use, flags, trials(s), pace, null);
    if (!tried) return null;
    if (tried.clear || tried.db < MARGIN - SLACK) return false;
    const got = await this.run(slot, src, s, use, flags, cuts(s), pace, () => this.device.createTexture({ label, size: [s.width, s.height, s.layers], mipLevelCount: s.levels, format: formatOf(kind, s.srgb), usage: 7 }));
    if (!got) return null;
    if (got.clear || got.db < MARGIN || got.part < FAITHFUL) { got.texture.destroy(); return false; }
    return { texture: got.texture, db: got.db };
  }

  private take(n: number) {
    let free = 0;
    for (let i = 0; i < SLOTS; i++) {
      free = this.used[i] ? 0 : free + 1;
      if (free === n) { this.used.fill(1, i + 1 - n, i + 1); return i + 1 - n; }
    }
    return -1;
  }

  private run(slot: number, src: Any, s: Shape, use: Use, flags: number, todo: Cut[], pace: Pace | undefined, make: (() => Any) | null) {
    const dev = this.device;
    let texture: Any = null;
    if (make) { const f = () => { texture = make(); }; if (pace) pace.guard(f); else f(); }
    const groups: Any[] = [];
    const group = (l: number) => (groups[l] ??= dev.createBindGroup({ layout: this.layouts[0], entries: [
      { binding: 0, resource: src.createView({ dimension: '2d-array', baseMipLevel: l, mipLevelCount: 1 }) },
      { binding: 1, resource: { buffer: this.scratch } },
      { binding: 2, resource: { buffer: this.errs } },
      { binding: 3, resource: { buffer: this.solo } },
    ] }));
    return new Promise<Outcome | null>((done, fail) => {
      this.queue.push({ s, use, pace: pace ?? null, texture, flags, slot, group, todo, next: 0, left: todo.reduce((n, c) => n + c.across * c.rows, 0), done, fail });
      this.pump();
    });
  }

  private pump() {
    if (this.busy) return;
    this.busy = true;
    this.loop().catch((err) => { for (const j of this.queue.splice(0)) { j.texture?.destroy(); j.fail(err); } })
      .finally(() => { this.busy = false; if (this.queue.length) this.pump(); });
  }

  private hurried() { return this.queue.some((j) => !j.pace || j.pace.hurried?.()); }

  private async loop() {
    await Promise.resolve();
    while (this.queue.length) {
      if (!this.hurried()) {
        const d = this.budget.delay(performance.now(), this.queue.reduce((n, j) => n + j.left, 0) * WEIGHT);
        if (d > 0) { await wait(d); continue; }
      }
      for (const j of [...this.queue]) if (j.pace && !(await j.pace.pause(0))) { this.drop(j); j.texture?.destroy(); j.done(null); }
      if (this.queue.length) await this.step(this.hurried() ? MOST : Math.min(MOST, this.budget.allow(performance.now()) / WEIGHT));
    }
  }

  private async step(room: number) {
    const dev = this.device, q = dev.queue, W = this.words, parts: Part[] = [], fresh: Job[] = [], ended: Job[] = [];
    let at = 0, blocks = 0;
    for (const j of this.queue) {
      const { s } = j;
      if (!j.next) fresh.push(j);
      while (j.next < j.todo.length && parts.length < JOBS) {
        const c = j.todo[j.next], p: Part = { ...c, at, job: j };
        if (blocks && blocks + p.rows * p.across > room) break;
        if (at + p.rows * p.pitch > MOST) break;
        while (j.next + 1 < j.todo.length) {
          const n = j.todo[j.next + 1];
          if (n.layer !== p.layer || n.level !== p.level || blocks + (p.rows + n.rows) * p.across > room || at + (p.rows + n.rows) * p.pitch > MOST) break;
          p.rows += n.rows; j.next++;
        }
        j.next++; at += p.rows * p.pitch;
        const n = p.across * p.rows; blocks += n; j.left -= n;
        const slot = p.level && !(j.flags & 4) ? UNJUDGED : j.slot + p.layer;
        W.set([side(s.width, p.level), side(s.height, p.level), p.across, p.rows, p.row, p.pitch, p.at, slot, j.flags | (p.level ? 8 : 0), p.layer, p.stride], (parts.length * STRIDE) / 4);
        parts.push(p);
      }
      if (j.next < j.todo.length) break;
      ended.push(j);
    }
    this.budget.spend(blocks * WEIGHT);
    const size = ended.reduce((n, j) => Math.max(n, (j.slot + j.s.layers) * SLOT), 0);
    const submit = () => {
      q.writeBuffer(this.jobs, 0, W, 0, (parts.length * STRIDE) / 4);
      const enc = dev.createCommandEncoder({ label: 'slim.half' });
      for (const j of fresh) if (j.next) enc.clearBuffer(this.errs, j.slot * SLOT, j.s.layers * SLOT);
      const pass = enc.beginComputePass({ label: 'slim.half' });
      pass.setPipeline(this.pipe);
      parts.forEach((p, i) => {
        pass.setBindGroup(0, p.job.group(p.level));
        pass.setBindGroup(1, this.jobGroup, [i * STRIDE]);
        pass.dispatchWorkgroups(Math.ceil(p.across / 8), Math.ceil(p.rows / 8));
      });
      pass.end();
      for (const p of parts) if (p.job.texture) enc.copyBufferToTexture({ buffer: this.scratch, offset: p.at * 8, bytesPerRow: p.pitch * 8, rowsPerImage: p.rows },
        { texture: p.job.texture, mipLevel: p.level, origin: [0, p.row * 4, p.layer] }, [p.across * 4, p.rows * 4, 1]);
      if (ended.length) enc.copyBufferToBuffer(this.errs, 0, this.back, 0, size);
      q.submit([enc.finish()]);
    };
    const lead = parts[0].job.pace;
    if (lead) lead.guard(submit); else submit();
    if (!ended.length) { if (!this.hurried()) await q.onSubmittedWorkDone(); return; }
    await this.back.mapAsync(MAP_READ, 0, size);
    const got = new Uint32Array(this.back.getMappedRange(0, size).slice(0));
    this.back.unmap();
    for (const j of ended) {
      const c = j.todo[0], trial = c.stride > 1, w = cells(j.s.width, 0), h = cells(j.s.height, 0);
      let db = 99, part = 99, clear = false;
      for (let l = 0; l < j.s.layers; l++) {
        const all = [0, 0, 0, 0];
        for (let i = 0; i < (trial ? 1 : PARTS); i++) {
          const o = ((j.slot + l) * PARTS + i) * 4, e = [got[o] * 16, got[o + 1] * 16, got[o + 2] * 16, 0];
          if (got[o + 3]) clear = true;
          for (let k = 0; k < 3; k++) all[k] += e[k];
          if (!trial) part = Math.min(part, fidelity(e, 16 * within(i % GRID, w) * within(Math.floor(i / GRID), h), j.use.mask & 7));
        }
        db = Math.min(db, fidelity(all, 16 * (trial ? c.across * c.rows : w * h), j.use.mask & 7));
      }
      this.drop(j);
      j.done({ texture: j.texture, db, part, clear });
    }
  }

  private drop(j: Job) { this.queue.splice(this.queue.indexOf(j), 1); }
}
