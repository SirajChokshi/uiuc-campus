import * as THREE from 'three/webgpu';
import { beforeSave, capture, hand, prepare, restore, seed, take, type Carried } from './hillclimb/gpuloss/glrecover-carry.ts';
import { DRAW_PATIENCE, forgive, guardTick, markReload, spendReload, Streak, takeReload, TICK_PATIENCE } from './frame-recovery.ts';
import { back, BLOCK, capped, dueAt, FELL as KEY, fallOf, fell, endFall, mayReturn, OURS, outwait, refusal, type Fell, type Refusal } from './hillclimb/gpuloss/glrecover-fallback.ts';
import { showArriving, showLeaving, showStopped, showUnavailable, showWaiting, type Trouble } from './hillclimb/gpuloss/glrecover-notice.ts';
import { adapterBack, judge, markRetry, mayRecover, outOfMemory, session, software, spend, takeRetry, usable, type Adapter, type Store } from './hillclimb/gpuloss/glrecover-policy.ts';
import type { GameState } from './state.ts';
import { keepPeaceful } from './peaceful.ts';
import type { Ctx, Quality } from './types.ts';
import { host } from '../cutover/port-host.ts';

const MAX_PIPELINE_ERRORS = 6, MAX_DEVICE_ERRORS = 30;
const EARLY_FRAMES = 600;
const LOOK = 5000, LOOK_BACK = 30_000;

interface Backend { isWebGPUBackend?: boolean; isWebGLBackend?: boolean; device?: { lost: Promise<{ reason: string; message: string }>; adapterInfo?: Adapter['info'] } }
type Tick = (dt: number, again?: boolean) => void;
interface RendererInternals { _getFallback: ((e: unknown) => unknown) | null; onError: (i: { type: string; message: string }) => void }
type Page = { game?: { ready?: boolean } & object };

const hasWebGPU = () => typeof navigator !== 'undefined' && 'gpu' in navigator && !!(navigator as { gpu?: unknown }).gpu;

export function wantsWebGPU(params: URLSearchParams) {
  if (params.has('webgl') || !hasWebGPU()) return false;
  if (params.has('webgpu')) return true;
  try { return !sessionStorage.getItem(KEY); } catch { return true; }
}

const askAdapter = (): Promise<Adapter | null> => {
  const gpu = (navigator as unknown as { gpu?: { requestAdapter(o: object): Promise<Adapter | null> } }).gpu;
  return gpu ? gpu.requestAdapter({ powerPreference: 'high-performance', featureLevel: 'compatibility' }) : Promise.resolve(null);
};
async function adapterNow(soft: boolean) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      Promise.resolve().then(askAdapter).then((a) => usable(a, soft), () => false),
      new Promise<boolean>((no) => { timer = setTimeout(() => no(false), LOOK); }),
    ]);
  } finally { clearTimeout(timer); }
}

function noWebGL(): Refusal | null {
  try {
    const c = document.createElement('canvas');
    let said = '';
    c.addEventListener('webglcontextcreationerror', (e) => { said = (e as WebGLContextEvent).statusMessage ?? ''; });
    const gl = c.getContext('webgl2');
    if (!gl) return refusal(said);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return null;
  } catch { return 'none'; }
}

export class GpuGuard {
  private renderer: THREE.WebGPURenderer | null = null;
  private pipelineErrors = 0;
  private deviceErrors = 0;
  private frames = 0;
  private params: URLSearchParams;
  private graceful: boolean;
  private store: Store | null = null;
  private carried: Carried | null = null;
  recovered: string | undefined;
  private starved = false;
  private liveAt: number | null = null;
  private ctx: Ctx | null = null;
  private jumped: boolean;
  private soft = false;
  private arrival: Promise<void> | null = null;
  private noGraphics = false;
  private fall: Fell | null = null;
  private refused: Refusal = 'none';
  private waited = false;
  private draws: Streak | null = null;
  leaving = false;
  reason = '';
  beforeReload: (url: URL) => void = () => {};
  told?: { gpuError(type: string, message: string): void; gpuLost(reason: string, message: string): void; fail?(src: 'game', e: unknown, lead?: string): void } | null;

  constructor(params: URLSearchParams) {
    this.params = params;
    this.jumped = params.has('at');
    this.graceful = mayRecover(params);
    if (!this.graceful) return;
    this.store = session();
    const retry = takeRetry(this.store);
    if (retry) { this.recovered = retry.reason; this.soft = retry.soft; this.arrival = this.arrive(retry.reason); }
    else if (hasWebGPU() && (this.fall = fallOf(params, this.store))) {
      this.soft = this.fall.soft;
      if (mayReturn(this.fall, Date.now())) this.arrival = this.comeBack(this.fall);
    }
    this.carried = take(this.store);
    if (this.carried) { this.jumped = this.carried.jumped; prepare(this.carried, params); }
    const again = takeReload(this.store);
    if (again?.ask) {
      const asked = new Promise<void>((go) => showUnavailable(() => { forgive(this.store); go(); }, again.graphics ? 'graphics' : 'game'));
      this.arrival = Promise.all([asked, this.arrival]).then(() => {});
      return;
    }
    if (this.carried || this.recovered) showArriving();
  }

  get watching() { return !!(this.renderer?.backend as Backend | undefined)?.isWebGPUBackend; }

  ready() { return this.arrival ?? Promise.resolve(); }

  quality(q: Quality): Quality {
    if (!this.fall) return q;
    back.held = true;
    return capped(q);
  }

  get fallen() { return !!this.fall; }

  private remember(why: string) { return fell(this.store, why, Date.now(), this.soft); }

  private forget(f: Fell, url: URL) {
    endFall(this.store, f);
    url.searchParams.delete('webgl');
  }

  private async comeBack(f: Fell) {
    if (!(await adapterNow(f.soft))) return;
    console.info(`[gpu] back on WebGPU after: ${f.why}`);
    const url = new URL(location.href);
    this.forget(f, url);
    this.params.delete('webgl');
    this.fall = null;
    try { history.replaceState(history.state, '', url.href); } catch {   }
  }

  private lookBack(f: Fell) {
    back.reload = () => {
      if (this.leaving) return;
      const reason = `back on WebGPU after: ${f.why}`;
      this.leave(reason);
      showLeaving();
      const url = this.next();
      this.forget(f, url);
      try { history.replaceState(history.state, '', url.href); } catch {   }
      location.reload();
    };
    const look = async () => {
      if (this.leaving) return;
      if (Date.now() >= dueAt(f) && !document.hidden && await adapterNow(f.soft)) { back.ready = true; return; }
      setTimeout(look, LOOK_BACK);
    };
    setTimeout(look, Math.min(Math.max(dueAt(f) - Date.now(), 0), 2 ** 31 - 1));
  }

  private async outwait(): Promise<Refusal | null> {
    const first = noWebGL();
    if (first !== 'blocked' || this.waited) return first;
    this.waited = true;
    console.info('[gpu] waiting for the browser to allow graphics again');
    const done = showWaiting(Date.now() + BLOCK);
    try { return await outwait(first, async () => ((await adapterNow(this.soft)) ? null : noWebGL()), BLOCK, LOOK); } finally { done(); }
  }

  explain() {
    if (!this.noGraphics || !this.graceful) return;
    let fell = !!this.recovered || !!this.carried;
    try { fell ||= !!sessionStorage.getItem(KEY); } catch {   }
    const was = this.fall ?? fallOf(this.params, this.store);
    if (!fell && !was) return;
    const trouble: Trouble = this.refused === 'off' ? 'off' : 'graphics';
    showUnavailable(() => {
      const url = new URL(location.href);
      if (was) this.forget(was, url);
      else if (url.searchParams.get('webgl') === OURS) url.searchParams.delete('webgl');
      if (this.carried && hand(this.store, { ...this.carried, at: Date.now() })) url.searchParams.delete('at');
      try { history.replaceState(history.state, '', url.href); } catch {   }
      location.reload();
    }, trouble);
  }

  seed(state: GameState) { if (this.carried) seed(this.carried, state); }

  async attach(ctx: Ctx) {
    if (!this.graceful) return;
    this.ctx = ctx;
    if (this.carried) try { await restore(this.carried, ctx); } catch (e) { console.warn('[resume]', e); }
  }

  private carry(url: URL, saved: boolean) {
    if (!this.graceful) return;
    const c = this.ctx ? capture(this.ctx, saved && !this.params.has('fresh'), this.jumped) : this.carried && { ...this.carried, at: Date.now() };
    if (c && hand(this.store, c)) url.searchParams.delete('at');
  }

  private next(): URL {
    const url = new URL(location.href);
    let saved = true;
    if (this.ctx) try { beforeSave(this.ctx); } catch {   }
    try { this.beforeReload(url); } catch { saved = false;   }
    try { this.carry(url, saved); } catch {   }
    return new URL(keepPeaceful(url.href));
  }

  private leave(reason: string) {
    this.leaving = true; this.reason = reason;
    this.renderer?.setAnimationLoop(null);
    (window as unknown as Page).game = { ready: false, reloading: true, fellBack: reason, errors: [] } as Page['game'];
  }

  fallback(reason: string, force = false) {
    if (this.leaving) return true;
    if (!force && !this.watching) return false;
    this.told?.gpuLost('fallback', reason);
    this.leaving = true; this.reason = reason;
    this.giveUp(reason);
    return true;
  }

  private giveUp(reason: string, why = '') {
    console.warn(`[gpu] falling back to WebGL2: ${reason}`);
    if (why) console.info(`[gpu] not retrying WebGPU: ${why}`);
    if (this.graceful) this.remember(reason);
    else try { sessionStorage.setItem(KEY, reason.slice(0, 200)); } catch {   }
    const url = this.next();
    url.searchParams.delete('webgpu');
    url.searchParams.set('webgl', this.graceful ? OURS : '');
    this.leave(reason);
    location.replace(keepPeaceful(url.href));
  }

  private lost(message: string, why = 'unknown') {
    if (!this.leaving) this.told?.gpuLost(why, message);
    const reason = `device lost: ${message}`;
    if (!this.graceful || this.leaving) { this.fallback(reason); return; }
    const now = Date.now();
    const v = judge({ message, starved: this.starved, live: this.liveAt === null ? null : performance.now() - this.liveAt, now }, this.store);
    if (!v.retry) { this.leaving = true; this.giveUp(reason, v.why); return; }
    if (!spend(this.store, v.history, v.once) || !markRetry(this.store, { reason: reason.slice(0, 200), soft: this.soft })) { this.leaving = true; this.giveUp(reason, 'no storage to count retries'); return; }
    console.warn(`[gpu] recovering on WebGPU: ${reason}`);
    this.reload(reason, true);
  }

  private reload(reason: string, veil: boolean) {
    this.leave(reason);
    if (veil) showLeaving();
    const url = this.next();
    try { history.replaceState(history.state, '', url.href); } catch {   }
    location.reload();
  }

  private recover(why: 'context-lost' | 'draw-failed' | 'update-failed', reason: string, e: unknown) {
    if (this.leaving) return;
    const graphics = why !== 'update-failed', ask = !spendReload(this.store, Date.now());
    this.told?.fail?.('game', e, ask ? 'gave up:' : 'reloading:');
    this.told?.gpuLost(why, reason);
    console.warn(`[gpu] ${ask ? 'giving up' : 'reloading'}: ${reason}`);
    if (markReload(this.store, { reason, ask, graphics })) { this.reload(reason, !ask); return; }
    this.leave(reason);
    const url = this.next();
    showStopped(() => location.replace(keepPeaceful(url.href)), graphics ? 'graphics' : 'game');
  }

  guard(tick: Tick, report: (name: string, e: unknown) => void): Tick {
    if (!this.graceful) return tick;
    this.draws = new Streak(DRAW_PATIENCE, (e) => report('draw', e));
    const ctx = this.ctx;
    if (ctx?.interactions) ctx.interactions.failed = (e) => report('prompt', e);
    if (this.fall && !this.watching) this.lookBack(this.fall);
    return guardTick(tick, new Streak(TICK_PATIENCE, (e) => report('frame', e)), (e) => this.recover('update-failed', `update failed: ${e}`, e), () => ctx?.input?.endFrame());
  }

  private async arrive(reason: string) {
    if (hasWebGPU() && await adapterBack(askAdapter, this.soft)) return;
    if (hasWebGPU() && !this.waited && (await this.outwait()) === null && this.waited && await adapterBack(askAdapter, this.soft)) return;
    console.warn(`[gpu] falling back to WebGL2: ${reason}`);
    console.info('[gpu] not retrying WebGPU: no adapter came back');
    this.fall = this.remember(reason);
    this.params.set('webgl', OURS);
  }

  async create(canvas: HTMLCanvasElement, antialias: boolean) {
    const hang = new Promise<never>(() => {});
    await this.ready();
    if (this.fall && !this.waited && (await this.outwait()) === null && this.waited) await this.comeBack(this.fall);
    const webgpu = wantsWebGPU(this.params);
    const device = webgpu ? await host.device?.() : null;
    const r = new THREE.WebGPURenderer({ canvas, antialias, forceWebGL: !webgpu, powerPreference: 'high-performance', ...(device && { device }) } as THREE.WebGPURendererParameters);
    this.renderer = r;
    const inner = r as unknown as RendererInternals;
    if (webgpu && inner._getFallback) {
      const inPlace = inner._getFallback;
      inner._getFallback = (e) => {
        if (!/Unable to create WebGPU adapter/.test(String(e))) { this.fallback(`init failed: ${e}`, true); throw e; }
        if (this.recovered) {
          console.warn('[gpu] falling back to WebGL2: no adapter after a device loss');
          this.fall = this.remember('no adapter after a device loss');
        }
        return inPlace(e);
      };
    }
    let timer = 0;
    try {
      await (webgpu ? Promise.race([r.init(), new Promise((_, no) => { timer = window.setTimeout(() => no(new Error('init timed out')), 20000); })]) : r.init());
    } catch (e) {
      if (webgpu && this.fallback(`init failed: ${e}`, true)) return hang;
      this.noGraphics = true;
      if (this.graceful) this.refused = noWebGL() ?? 'none';
      throw e;
    } finally { clearTimeout(timer); }
    if (this.watching) this.watch(r, inner);
    else if (this.graceful && (r.backend as Backend).isWebGLBackend) {
      const lost = r.onDeviceLost.bind(r);
      r.onDeviceLost = (info) => {
        lost(info);
        const e = new Error(`context lost: ${info.message}`);
        this.recover('context-lost', e.message, e);
      };
    }
    return r;
  }

  private watch(r: THREE.WebGPURenderer, inner: RendererInternals) {
    const lost = r.onDeviceLost.bind(r), err = inner.onError.bind(r);
    this.soft = software({ info: (r.backend as Backend).device?.adapterInfo });
    r.onDeviceLost = (info) => { lost(info); this.lost(info.message, (info as { reason?: string }).reason ?? undefined); };
    inner.onError = (info) => {
      this.told?.gpuError(info.type, info.message);
      if (++this.deviceErrors <= 5) err(info);
      if (/OutOfMemory/.test(info.type) || outOfMemory(info.message)) this.starved = true;
      if (this.frames < EARLY_FRAMES && (this.deviceErrors >= MAX_DEVICE_ERRORS || /OutOfMemory/.test(info.type))) this.fallback(`${info.type}: ${info.message}`);
    };
    THREE.setConsoleFunction((type, message, ...rest) => {
      if (type === 'error' && /pipeline creation failed/i.test(message)) {
        this.told?.gpuError('pipeline', message);
        if (++this.pipelineErrors <= MAX_PIPELINE_ERRORS) console.error(message, ...rest);
        if (this.frames < EARLY_FRAMES && this.pipelineErrors >= MAX_PIPELINE_ERRORS) this.fallback(message);
        return;
      }
      const first = rest[0] as { isStackTrace?: boolean; getError(m: string): Error } | undefined;
      if (type !== 'log' && first?.isStackTrace) console[type](first.getError(message)); else console[type](message, ...rest);
    });
    addEventListener('unhandledrejection', (e) => { if (gpuError(e.reason) && this.frames < EARLY_FRAMES) this.fallback(String(e.reason)); });
  }

  draw(f: () => void) {
    if (this.leaving) return;
    this.frames++;
    if (this.liveAt === null && this.ctx && (window as unknown as Page).game?.ready) this.liveAt = performance.now();
    try { f(); } catch (e) {
      if (this.fallback(`render failed: ${e}`)) return;
      if (!this.draws) throw e;
      if (this.draws.failed(e, performance.now())) this.recover('draw-failed', `render failed: ${e}`, e);
      return;
    }
    if (this.draws?.failing) this.draws.ok();
  }
}

export const gpuError = (e: unknown) => /GPU|pipeline creation|OperationError/.test(`${(e as Error)?.name} ${(e as Error)?.message ?? e}`);
