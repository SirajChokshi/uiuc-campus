
import { fidelity, plan, type Encoded, type Pace, type Shape, type Use } from './compress-gpu.ts';
import { Budget } from './kernel-pace.ts';
import { KERNEL_WGSL, UNJUDGED } from './kernel-wgsl.ts';


type Any = any;

export const MOST = 1 << 17;
const PIECE = 4096, JOBS = 512, STRIDE = 256, STAMP = 16;
const UNIFORM = 0x40, STORAGE = 0x80, COPY_SRC = 4, COPY_DST = 8, MAP_READ = 1, QUERY_RESOLVE = 0x200;
const BLOCK_USAGE = 1 | 2 | 4;

const side = (n: number, l: number) => Math.max(1, n >> l);
const cells = (n: number, l: number) => Math.ceil(side(n, l) / 4);
const wait = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms));

type Cut = ReturnType<typeof plan> extends Generator<(infer T)[]> ? T : never;

interface Job {
  s: Shape; use: Use; pace: Pace | null; texture: Any;
  group(level: number): Any;
  slot: number;
  todo: Cut[]; next: number;
  left: number;
  done(r: Encoded | null): void; fail(err: unknown): void;
}
type Part = Cut & { job: Job };

export class KernelEncoder {
  readonly budget = new Budget(performance.now(), MOST);
  private device: Any; private pipe: Any; private layouts: Any[];
  private jobs: Any; private scratch: Any; private errs: Any; private back: Any; private jobGroup: Any;
  private timer: { set: Any; out: Any } | null = null;
  private words = new Uint32Array((JOBS * STRIDE) / 4);
  private queue: Job[] = [];
  private used: [number, number][] = [];
  private busy = false;

  private constructor(device: Any, pipe: Any, layouts: Any[]) {
    this.device = device; this.pipe = pipe; this.layouts = layouts;
    this.jobs = device.createBuffer({ size: JOBS * STRIDE, usage: UNIFORM | COPY_DST });
    this.scratch = device.createBuffer({ size: MOST * 16, usage: STORAGE | COPY_SRC });
    this.errs = device.createBuffer({ size: (UNJUDGED + 1) * 16, usage: STORAGE | COPY_SRC | COPY_DST });
    this.back = device.createBuffer({ size: STAMP + (UNJUDGED + 1) * 16, usage: MAP_READ | COPY_DST });
    this.jobGroup = device.createBindGroup({ layout: layouts[1], entries: [{ binding: 0, resource: { buffer: this.jobs, size: 48 } }] });
    if (device.features?.has?.('timestamp-query')) this.timer = { set: device.createQuerySet({ type: 'timestamp', count: 2 }), out: device.createBuffer({ size: STAMP, usage: QUERY_RESOLVE | COPY_SRC }) };
  }

  static async open(device: Any): Promise<KernelEncoder> {
    const COMPUTE = 4;
    const layouts = [
      device.createBindGroupLayout({ entries: [
        { binding: 0, visibility: COMPUTE, texture: { sampleType: 'float', viewDimension: '2d-array' } },
        { binding: 1, visibility: COMPUTE, buffer: { type: 'storage' } },
        { binding: 2, visibility: COMPUTE, buffer: { type: 'storage' } },
      ] }),
      device.createBindGroupLayout({ entries: [{ binding: 0, visibility: COMPUTE, buffer: { type: 'uniform', hasDynamicOffset: true } }] }),
    ];
    const module = device.createShaderModule({ label: 'slim.compress', code: KERNEL_WGSL });
    const pipe = await device.createComputePipelineAsync({ label: 'slim.compress', layout: device.createPipelineLayout({ bindGroupLayouts: layouts }), compute: { module, entryPoint: 'main' } });
    return new KernelEncoder(device, pipe, layouts);
  }

  private take(n: number) {
    let at = 0, i = 0;
    for (; i < this.used.length && this.used[i][0] - at < n; i++) at = this.used[i][1];
    if (at + n > UNJUDGED) return -1;
    this.used.splice(i, 0, [at, at + n]);
    return at;
  }
  private give(j: Job) { this.used = this.used.filter(([a]) => a !== j.slot); }

  encode(src: Any, s: Shape, use: Use, pace?: Pace, label = ''): Promise<Encoded | null> {
    const slot = this.take(s.layers);
    if (slot < 0) return Promise.resolve(null);
    const dev = this.device;
    return new Promise((done, fail) => {
      let texture: Any;
      const make = () => { texture = dev.createTexture({ label, size: [s.width, s.height, s.layers], mipLevelCount: s.levels, format: s.srgb ? 'bc7-rgba-unorm-srgb' : 'bc7-rgba-unorm', usage: BLOCK_USAGE }); };
      if (pace) pace.guard(make); else make();
      const todo = [...plan(s, () => PIECE, 1)].flat();
      let left = 0;
      for (const p of todo) left += p.across * p.rows;
      const groups: Any[] = [];
      const group = (l: number) => (groups[l] ??= dev.createBindGroup({ layout: this.layouts[0], entries: [
        { binding: 0, resource: src.createView({ dimension: '2d-array', baseMipLevel: l, mipLevelCount: 1 }) },
        { binding: 1, resource: { buffer: this.scratch } },
        { binding: 2, resource: { buffer: this.errs } },
      ] }));
      this.queue.push({ s, use, pace: pace ?? null, texture, group, slot, todo, next: 0, left, done, fail });
      this.pump();
    });
  }

  private pump() {
    if (this.busy) return;
    this.busy = true;
    this.run().catch((err) => { for (const j of this.queue.splice(0)) { this.give(j); j.texture.destroy(); j.fail(err); } })
      .finally(() => { this.busy = false; if (this.queue.length) this.pump(); });
  }

  private hurried() { return this.queue.some((j) => !j.pace || j.pace.most || j.pace.hurried?.()); }

  private async run() {
    await Promise.resolve();
    while (this.queue.length) {
      if (!this.hurried()) {
        const d = this.budget.delay(performance.now(), this.queue.reduce((n, j) => n + j.left, 0));
        if (d > 0) { await wait(d); continue; }
      }
      for (const j of [...this.queue]) if (j.pace && !j.pace.most && !(await j.pace.pause(0))) { this.drop(j); j.texture.destroy(); j.done(null); }
      if (!this.queue.length) continue;
      const own = this.queue[0].pace?.most;
      if (!own) { await this.step(this.hurried() ? MOST : this.budget.allow(performance.now())); continue; }
      const j = this.queue[0], blocks = await this.step(Math.min(MOST, own.call(j.pace)));
      if (this.queue.includes(j) && !(await j.pace!.pause(blocks))) { this.drop(j); j.texture.destroy(); j.done(null); }
    }
  }

  private async step(room: number) {
    const dev = this.device, q = dev.queue, W = this.words, parts: Part[] = [], fresh: Job[] = [], ended: Job[] = [];
    let at = 0, blocks = 0;
    for (const j of this.queue) {
      const { s, use } = j, flags = (s.srgb ? 1 : 0) | (use.covered ? 4 : 0);
      while (j.next < j.todo.length && parts.length < JOBS) {
        const p = { ...j.todo[j.next], at, job: j };
        if (at && at + p.rows * p.pitch > room) break;
        while (j.next + 1 < j.todo.length) {
          const n = j.todo[j.next + 1];
          if (n.layer !== p.layer || n.level !== p.level || at + (p.rows + n.rows) * p.pitch > room) break;
          p.rows += n.rows; j.next++;
        }
        j.next++; at += p.rows * p.pitch; j.left -= p.rows * p.across;
        if (!p.layer && !p.level && !p.row) fresh.push(j);
        W.set([side(s.width, p.level), side(s.height, p.level), p.across, p.rows, p.row, p.pitch, p.at, p.level ? UNJUDGED : j.slot + p.layer, flags | (p.layer >= use.apart ? 2 : 0), p.layer], (parts.length * STRIDE) / 4);
        parts.push(p);
        blocks += p.across * p.rows;
      }
      if (j.next < j.todo.length) break;
      ended.push(j);
    }
    this.budget.spend(blocks);
    const T = this.queue[0].pace?.timed?.() === false ? null : this.timer;
    let size = STAMP;
    const where = ended.map((j) => { const o = size; size += j.s.layers * 16; return o; });
    const submit = () => {
      q.writeBuffer(this.jobs, 0, W, 0, (parts.length * STRIDE) / 4);
      const enc = dev.createCommandEncoder({ label: 'slim.compress' });
      for (const j of fresh) enc.clearBuffer(this.errs, j.slot * 16, j.s.layers * 16);
      const pass = enc.beginComputePass(T ? { label: 'slim.compress', timestampWrites: { querySet: T.set, beginningOfPassWriteIndex: 0, endOfPassWriteIndex: 1 } } : { label: 'slim.compress' });
      pass.setPipeline(this.pipe);
      parts.forEach((p, i) => {
        pass.setBindGroup(0, p.job.group(p.level));
        pass.setBindGroup(1, this.jobGroup, [i * STRIDE]);
        pass.dispatchWorkgroups(Math.ceil(p.across / 8), Math.ceil(p.rows / 8));
      });
      pass.end();
      for (const p of parts) enc.copyBufferToTexture({ buffer: this.scratch, offset: p.at * 16, bytesPerRow: p.pitch * 16, rowsPerImage: p.rows },
        { texture: p.job.texture, mipLevel: p.level, origin: [0, p.row * 4, p.layer] }, [p.across * 4, p.rows * 4, 1]);
      if (T) { enc.resolveQuerySet(T.set, 0, 2, T.out, 0); enc.copyBufferToBuffer(T.out, 0, this.back, 0, STAMP); }
      ended.forEach((j, i) => enc.copyBufferToBuffer(this.errs, j.slot * 16, this.back, where[i], j.s.layers * 16));
      q.submit([enc.finish()]);
    };
    const lead = parts[0].job.pace;
    if (lead) lead.guard(submit); else submit();

    if (T || ended.length) {
      await this.back.mapAsync(MAP_READ, 0, size);
      const got = this.back.getMappedRange(0, size).slice(0);
      this.back.unmap();
      if (T) { const t = new BigUint64Array(got, 0, 2); this.budget.measured(blocks, Number(t[1] - t[0]) / 1e6); }
      ended.forEach((j, i) => {
        const e = Float64Array.from(new Uint32Array(got, where[i], j.s.layers * 4), (v) => v * 16);
        const texels = cells(j.s.width, 0) * cells(j.s.height, 0) * 16;
        let db = 99;
        const each: number[] = [];
        for (let l = 0; l < j.s.layers; l++) db = Math.min(db, (each[l] = fidelity(e.subarray(l * 4, l * 4 + 4), texels, j.use.mask)));
        this.drop(j);
        j.done({ texture: j.texture, db, each });
      });
    } else if (!this.hurried()) await q.onSubmittedWorkDone();
    return blocks;
  }

  private drop(j: Job) { this.give(j); this.queue.splice(this.queue.indexOf(j), 1); }
}
