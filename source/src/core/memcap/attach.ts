import type { Ctx } from '../types.ts';
import { countCpu, shaderBytes, type CpuCount } from './cpu.ts';
import { CpuEstimate, type Model } from './estimate.ts';
import { countThree, countWebGPU, type GpuCount } from './gpu.ts';
import { LIMITS, MiB, memcap, webglLimits, type Budget, type Bytes, type Gauge, type Limits, type Pool } from './index.ts';
import { LIVE } from './policy.ts';
import { SessionLog, scaled } from './session.ts';

type Any = any;
type Preset = keyof typeof LIMITS;

export function limitsFor(quality: keyof typeof LIMITS, asked: string | null, webgl = false): Limits {
  const base = webgl ? webglLimits(quality) : LIMITS[quality], [c, g] = (asked ?? '').split(',').map(Number);
  if (!(c > 0) && !(g > 0)) return base;
  const cpu = c > 0 ? { soft: c * 0.8 * MiB, hard: c * MiB } : base.cpu, gpu = g > 0 ? { soft: g * 0.85 * MiB, hard: g * MiB } : base.gpu;
  return { cpu, gpu, total: Math.min(base.total, (cpu.hard + gpu.hard) * 0.9) };
}

export const MODELS: Record<Preset, Model> = {
  low: { base: 600 * MiB, gain: 1.5 },
  medium: { base: 700 * MiB, gain: 1.5 },
  high: { base: 850 * MiB, gain: 1.5 },
  ultra: { base: 1000 * MiB, gain: 1.5 },
};
export function underCap(l: Limits, cap: number): Limits {
  const most = cap * 0.75;
  if (!(cap > 0) || l.cpu.hard <= most) return l;
  return { ...l, cpu: { soft: l.cpu.soft * (most / l.cpu.hard), hard: most } };
}

let early: { gpu: GpuCount | null; cpu: CpuCount | null } | null = null;

export function watchMemory() {
  if (early) return;
  const safe = <T>(f: () => T | null) => { try { return f(); } catch { return null; } };
  early = { gpu: safe(() => countWebGPU()), cpu: safe(() => countCpu()) };
}

const mb = (n: number) => Math.round(n / MiB);

export interface PageGauge extends Gauge {
  est: CpuEstimate;
  update(dt: number): void;
  ready(): void;
}

export function pageGauge(gpu: GpuCount, cpu: CpuCount | null, model: Model, heap: () => number, cap?: number, shaders: () => number = () => 0): PageGauge {
  const est = new CpuEstimate(model, cap), out: Bytes = { cpu: 0, gpu: 0 };
  const parts = { tracked: 0, bitmaps: 0, canvases: 0, shaders: 0 };
  let since = 0, taken = 0, booting = true, boot = 0;
  est.filter.learn = false; est.ramp = 0.3;
  const fill = () => {
    if (!cpu) return;
    parts.tracked = cpu.arrays.live; parts.bitmaps = cpu.bitmaps.live; parts.canvases = cpu.canvases.live;
  };
  const update = (dt: number) => {
    if (booting) { boot += dt; est.ramp = Math.min(1, 0.3 + boot / 60); }
    cpu?.sweep(150);
    parts.shaders = shaders();
    fill();
    since += dt;
    let collected = est.update(heap(), parts, dt);
    if (!cpu) return;

    const got = cpu.arrays.collected + cpu.canvases.collected - taken, burst = got > Math.max(32 * MiB, cpu.arrays.bytes * 0.1);
    collected = est.trusted ? (collected && est.filter.fell > est.filter.raw * 0.12) || burst || since > 120 : burst || since > 45;
    if (collected) {
      cpu.settle(!booting); since = 0; taken = cpu.arrays.collected + cpu.canvases.collected;
      fill(); est.update(est.filter.raw, parts, 0);
    }
  };
  return {
    est, update,
    ready() { booting = false; est.ramp = 1; est.filter.learn = true; },
    read() {
      fill();
      out.cpu = est.heap + parts.bitmaps + parts.canvases + parts.shaders;
      out.gpu = gpu.bytes();
      return out;
    },
    credit(pool: Pool, n: number) { if (pool !== 'cpu') return false; est.credit(n); return true; },
    combine(pool: Pool, m: number, ledger: number) { return pool === 'cpu' && ledger > 0 && !est.trusted ? Math.max(m, ledger + model.base * 0.5 * est.ramp) : Math.max(m, ledger); },
    detail: () => ({
      gpu: gpu.kind, texMB: mb(gpu.textures), bufMB: mb(gpu.buffers), droppedMB: mb(gpu.dropped),
      reading: est.trust.state, rawMB: mb(est.filter.raw), heapMB: mb(est.heap), modelMB: mb(est.modelled), collections: est.filter.collections, allowMB: mb(est.filter.allow), owedMB: mb(est.filter.owed),
      arraysMB: mb(parts.tracked), arraysAllMB: mb(cpu?.arrays.bytes ?? 0), arrays: cpu?.arrays.count ?? 0, bitmapsMB: mb(parts.bitmaps), canvasesMB: mb(parts.canvases), canvasesAllMB: mb(cpu?.canvases.bytes ?? 0), shadersMB: mb(parts.shaders), cut: cpu?.cut ?? 0,
    }),
  };
}

export interface MemcapHost {
  covered?: () => boolean;
  stepped?: boolean;
}

export interface Attached extends Budget {
  frame(dt?: number): void;
}

export function advance(wall: number, stepped = 0) {
  return Math.max(Math.min(Math.max(wall, 0), 5), stepped > 0 ? Math.min(stepped, 0.25) : 0);
}

const store = () => { try { return sessionStorage; } catch { return null; } };

export function attachMemcap(ctx: { renderer: Ctx['renderer']; config: Pick<Ctx['config'], 'quality' | 'params'> }, host?: MemcapHost): Attached {
  const r = ctx.renderer as Any, be = r?.backend, q = ctx.config.quality as Preset, asked = ctx.config.params.get('memcap');
  watchMemory();
  const webgpu = !!be?.isWebGPUBackend, info = r?.info?.memory;
  const gpu = (webgpu && early!.gpu) || countThree(r?.info);
  const perf = performance as Any;
  const limit = perf.memory?.jsHeapSizeLimit, cap = limit > 0 ? limit * 2 : undefined;
  const gauge = pageGauge(gpu, early!.cpu, MODELS[q] ?? MODELS.high, () => perf.memory?.usedJSHeapSize ?? 0, cap, webgpu ? () => shaderBytes(info?.programsSize) : undefined);

  const forced = !!asked;
  const log = new SessionLog(forced || host?.stepped ? null : store(), q, !!(globalThis.document as Any)?.wasDiscarded);
  const detail = gauge.detail!;
  gauge.detail = () => ({ ...detail(), scale: log.scale, last: log.last });
  const limits = scaled(limitsFor(q, asked, !!be?.gl), log.scale);
  memcap.attach(gauge, forced || !cap ? limits : underCap(limits, cap), LIVE);

  const b = memcap as Attached;
  const ready = b.ready.bind(b);
  b.ready = () => { gauge.ready(); gauge.update(0); ready(); };
  let last = performance.now(), owed = 0.5, beat = 0, warned = false;
  const step = (dt: number) => {
    if (b.phase !== 'boot') b.phase = host?.covered?.() ? 'cover' : 'play';
    try {
      owed += dt;
      if (owed >= 0.5) { gauge.update(Math.min(owed, 10)); owed = 0; }
      b.tick(dt);
      if ((beat -= dt) <= 0) { beat = 1; log.beat(b); }
    } catch (e) { if (!warned) { warned = true; console.warn('[memcap]', e); } }
  };
  b.frame = (dt = 0) => {
    const t = performance.now(), wall = (t - last) / 1000;
    last = t;
    step(advance(wall, dt));
  };
  if (!host) { b.ready(); return b; }
  b.phase = 'boot';
  setInterval(() => { const t = performance.now(); if (t - last > 400) { const wall = (t - last) / 1000; last = t; step(advance(wall)); } }, 500);
  addEventListener('pagehide', () => log.leave(b));
  addEventListener('pageshow', (e) => { if ((e as PageTransitionEvent).persisted) log.leave(b, false); });
  document.addEventListener('visibilitychange', () => log.leave(b, document.visibilityState === 'hidden'));
  be?.device?.addEventListener?.('uncapturederror', (e: Any) => {
    const O = (globalThis as Any).GPUOutOfMemoryError;
    if (O && e.error instanceof O) log.fail(b);
  });
  return b;
}
