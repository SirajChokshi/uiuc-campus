
import { thisRelease } from '../release.ts';
import { agent, clean, gpuFamily, ident } from './clean.ts';
import { Lap } from './lap.ts';
import { incident, num, Recorder, scripts, type Activity, type Incident, type Slow, type Snapshot, type Source } from './record.ts';
import { deliver, Journal, published, type Live, type Store } from './store.ts';
import { forget, notes } from './watch.ts';

type Any = any;

const BEAT = 5000;
export const LONG = 1000, STALL = 5000;
const SETTLE = 15000;
const SILENT = 20000;
const LOCK = 'commons-campus.blackbox.';

const quiet = <T>(f: () => T, or: T): T => { try { return f(); } catch { return or; } };
const local = (): Store | null => quiet(() => localStorage, null);
let journal: Journal | null = null;
const book = () => (journal ??= new Journal(local()));

export const pending = (): Incident[] => quiet(() => book().pending(), []);
export const markSent = (id: string) => quiet(() => book().markSent(id), undefined);

let box: BlackBox | null = null;
export const blackbox = () => box;

export const wanted = (params: URLSearchParams) => !params.has('capture') && params.get('perf') !== 'manual';

export function startBlackBox(params: URLSearchParams): BlackBox | null {
  if (!wanted(params)) return null;
  return (box ??= quiet(() => new BlackBox(), null));
}

interface Host { ctx: Any; memcap?: Any; pipes?: Any; calls: () => number }

export class BlackBox {
  readonly rec = new Recorder(() => performance.now());
  readonly lap = new Lap();
  readonly ready: Promise<void>;
  private host: Host | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private renderer: Any = null;
  private dog: Worker | null = null;
  private visible = document.visibilityState !== 'hidden';
  private gone = false;
  private liveAt = 0;
  private began = 0;
  private ended = 0;
  private open = false;
  private drawn = 0;
  private counted = 0;
  private sampled = 0;
  private since = 0;
  private extra = false;
  private observing = false;
  private told: unknown = null;
  private soon: ReturnType<typeof setTimeout> | undefined;
  private stalled: Incident | null = null;
  private recent: { f: Slow; from: number; to: number }[] = [];
  private send = published(location);
  private post = window.fetch.bind(window);

  constructor() {
    const e = this.rec.env, nav = navigator as Any;
    e.build = ident(thisRelease()?.id);
    Object.assign(e, agent(navigator.userAgent));
    e.dpr = num(devicePixelRatio, 2) ?? 1;
    e.cores = num(nav.hardwareConcurrency); e.deviceGB = num(nav.deviceMemory, 1);
    this.ready = this.recover().catch(() => {});
    this.listen();
    this.save();
    setInterval(() => this.tick(), 1000);
  }


  private async recover() {
    const mine = this.rec.session, locks = navigator.locks as LockManager | undefined;
    let alive: Set<string> | null = null;
    if (locks) {
      void locks.request(LOCK + mine, () => new Promise(() => {})).catch(() => {});
      alive = await locks.query().then((q) => new Set((q.held ?? []).map((l) => l.name ?? '')), () => null);
    }
    const dead = book().others(mine).filter((l) => (alive ? !alive.has(LOCK + l.snap.session) : Date.now() - l.beat > SILENT));
    if (dead.length) {
      const hung = await Promise.race([notes(), new Promise<[]>((r) => setTimeout(() => r([]), 1500))]);
      for (const l of dead) {
        const n = hung.find((x) => x.session === l.snap.session);
        quiet(() => book().bury(l, n?.ms), null);
        if (n) void forget(n.session);
      }
      for (const n of hung) if (Date.now() - n.at > 7 * 864e5) void forget(n.session);
    }
    void this.deliver();
  }

  private deliver() { return this.send ? deliver(book(), this.post).catch(() => {}) : undefined; }


  private listen() {
    const on = (t: EventTarget, k: string, f: (e: Any) => void) => t.addEventListener(k, (e) => quiet(() => f(e), undefined));
    on(window, 'error', (e: ErrorEvent) => { if (e.message || e.error) this.fail('uncaught', e.error ?? e.message); });
    on(window, 'unhandledrejection', (e: PromiseRejectionEvent) => this.fail('rejection', e.reason));
    on(document, 'visibilitychange', () => {
      this.visible = document.visibilityState !== 'hidden';
      this.ended = 0;
      this.dog?.postMessage({ on: this.visible });
      if (!this.gone) this.save();
    });
    on(window, 'pagehide', () => { this.gone = true; this.dog?.postMessage({ on: false }); book().end(this.rec.session); });
    on(window, 'pageshow', (e: PageTransitionEvent) => { if (e.persisted) { this.gone = false; this.ended = 0; this.dog?.postMessage({ on: this.visible }); this.save(); } });
    for (const k of ['warn', 'error'] as const) {
      const was = console[k];
      console[k] = (...a: unknown[]) => {
        was.apply(console, a);
        quiet(() => {
          const err = a.find((x) => x instanceof Error) as Error | undefined;
          if (!err && k === 'warn') return;
          if (err && err === this.told) return;
          const lead = typeof a[0] === 'string' ? a[0] : '';
          if (err) this.fail('console', err, lead); else if (lead && !/GPU|pipeline/i.test(lead)) this.fail('console', lead);
        }, undefined);
      };
    }
    quiet(() => {
      if (!PerformanceObserver.supportedEntryTypes?.includes('long-animation-frame')) return;
      new PerformanceObserver((l) => quiet(() => { for (const e of l.getEntries()) if (e.duration >= LONG) this.loaf(e); }, undefined)).observe({ type: 'long-animation-frame' });
      this.observing = true;
    }, undefined);
  }

  fail(src: Source, e: unknown, lead = '') {
    if (src === 'game') this.told = e;
    quiet(() => {
      const err = e as Error | null;
      const msg = err && typeof err === 'object' && 'message' in err ? `${err.name ?? 'Error'}: ${err.message}` : String(e);
      if (this.rec.error(src, lead && !msg.startsWith(lead) ? `${lead} ${msg}` : msg, err?.stack)) this.later();
    }, undefined);
  }


  quality(q: string) { this.rec.env.quality = ident(q); }

  graphics(renderer: Any, canvas: HTMLCanvasElement) {
    quiet(() => {
      this.renderer = renderer; this.canvas = canvas;
      const e = this.rec.env, be = renderer.backend;
      e.backend = be?.isWebGPUBackend ? 'webgpu' : 'webgl2';
      const info = be?.device?.adapterInfo;
      if (info) { e.gpuVendor = ident(info.vendor); e.gpuArch = ident(info.architecture); }
      else if (be?.isWebGPUBackend) {
        void (navigator as Any).gpu?.requestAdapter({ powerPreference: 'high-performance' }).then((a: Any) => { e.gpuVendor = ident(a?.info?.vendor); e.gpuArch = ident(a?.info?.architecture); }).catch(() => {});
      } else if (be?.gl) {
        const x = be.gl.getExtension('WEBGL_debug_renderer_info');
        const f = gpuFamily(String(be.gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : be.gl.RENDERER) ?? ''));
        e.gpuVendor = f.vendor; e.gpuArch = f.arch;
      }
    }, undefined);
  }

  gpuError(type: string, message: string) {
    quiet(() => { this.rec.gpu.errors++; if (this.rec.gpu.errors <= 200) this.fail('gpu', `${type}: ${message}`); }, undefined);
  }

  gpuLost(reason: string, message: string) {
    quiet(() => {
      if (this.rec.gpu.lost) return;
      this.rec.gpu.lost = { t: this.rec.now(), reason: ident(reason), msg: clean(message) };
      this.sample();
      book().add(incident(this.rec.snapshot(), 'gpu-lost', Date.now(), null));
      this.save();
    }, undefined);
  }

  attach(host: Host) {
    quiet(() => {
      this.host = host;
      const c = host.ctx, S = c.services;
      const on = (k: string, f: (p: Any) => [unknown?, unknown?] | null | void) => c.events.on(k, (p: Any) => quiet(() => {
        const r = f(p ?? {});
        if (r === null) return;
        this.rec.event(k, r?.[0], r?.[1]);
        this.later();
      }, undefined));
      const kind = (v: Any) => ident(v?.kind, 30) || 'vehicle';
      const near = (p: Any, r = 60) => { const q = S.player?.position; return !!q && Math.hypot(p.x - q.x, p.z - q.z) < r; };
      const mine = (v: Any) => !!v && (v === S.player?.vehicle || v.driver === 'player');
      on('vehicle:crash', (p) => (mine(p.vehicle) || mine(p.other) ? [`${kind(p.vehicle)}>${p.other ? kind(p.other) : 'world'}`, p.force] : near(p, 40) ? [`near ${kind(p.vehicle)}`, p.force] : null));
      on('vehicle:enter', (p) => [kind(p.vehicle)]);
      on('vehicle:exit', (p) => [kind(p.vehicle)]);
      on('vehicle:bailout', (p) => [kind(p.vehicle), p.speed]);
      on('vehicle:wrecked', (p) => (mine(p.vehicle) || near(p.vehicle?.position ?? {}) ? [kind(p.vehicle)] : null));
      on('vehicle:fall', (p) => (mine(p.vehicle) ? [kind(p.vehicle), p.force] : null));
      on('vehicle:land', (p) => (mine(p.vehicle) && p.airTime > 0.5 ? [kind(p.vehicle), p.force] : null));
      on('player:wipeout', (p) => (p.phase === 'start' || p.phase === 'end' ? [`${p.cause} ${p.phase}`, p.speed] : null));
      on('player:knocked', (p) => (p.kind === 'knockdown' ? [p.source ?? p.kind, p.strength] : null));
      on('player:damaged', (p) => (p.amount >= 10 ? [p.source, p.amount] : null));
      on('player:died', () => []);
      on('player:respawn', () => []);
      on('player:teleport', () => []);
      on('player:mode', (p) => [p.mode]);
      on('ped:hit', (p) => (p.byPlayer ? [p.cause, p.speed] : null));
      on('skate:bail', (p) => [p.reason]);
      on('police:level', (p) => ['', p.level]);
      on('police:busted', (p) => [p.staged]);
      on('police:escaped', (p) => ['', p.level]);
      on('activity:start', (p) => [p.activity?.id]);
      on('activity:end', (p) => [`${p.activity?.id ?? ''} ${p.cause ?? (p.success ? 'won' : 'lost')}`.trim()]);
      on('interior:enter', () => []);
      on('interior:exit', () => []);
      on('transit:board', () => []);
    }, undefined);
  }

  live() {
    quiet(() => {
      this.liveAt = performance.now();
      try {
        this.dog = new Worker(new URL('./watchdog-worker.ts', import.meta.url), { type: 'module', name: 'blackbox' });
        this.dog.onerror = (e) => { e.preventDefault?.(); this.dog?.terminate(); this.dog = null; };
        this.dog.postMessage({ session: this.rec.session, on: this.visible });
      } catch { this.dog = null; }
      this.sample();
      this.save();
    }, undefined);
  }


  begin(t: number) {
    if (this.open) this.finish(t, false);
    else if (this.ended && t - this.ended > LONG && this.visible) {
      if (!this.observing) this.slow(t - this.ended, true, 'outside frame', 0, this.ended, t, false);
    }
    this.open = true; this.began = t;
    this.lap.start();
  }

  end() { this.drawn++; this.finish(performance.now(), true); }

  private finish(t: number, drawn: boolean) {
    this.open = false; this.ended = t;
    const ms = t - this.began;
    if (ms > LONG) this.slow(ms, drawn, this.lap.name, this.lap.ms, this.began, t);
  }

  private slow(ms: number, drawn: boolean, module: string, moduleMs: number, from: number, to: number, busy = true) {
    quiet(() => {
      const f = this.rec.frame(ms, drawn, module, moduleMs);
      this.recent.push({ f, from, to });
      if (this.recent.length > 4) this.recent.shift();
      if (busy && ms >= STALL && this.visible && from - this.liveAt > SETTLE && !this.stalled) {
        this.sample();
        const i = (this.stalled = incident(this.rec.snapshot(), 'stall', Date.now(), ms));
        book().add(i);
        setTimeout(() => quiet(() => { const g = i.frames.at(-1); if (g) { g.scripts = f.scripts; book().update(i); } void this.deliver(); }, undefined), 2000);
      }
      this.later();
    }, undefined);
  }

  private loaf(e: Any) {
    if (!this.liveAt || e.startTime < this.liveAt) return;
    const from = e.startTime, to = from + e.duration;
    const hit = this.recent.find((r) => Math.min(r.to, to) - Math.max(r.from, from) > Math.min(r.to - r.from, e.duration) / 2);
    if (hit) { hit.f.scripts = scripts(e.scripts); return; }
    const list = scripts(e.scripts), busy = (e.scripts ?? []).reduce((n: number, x: Any) => n + x.duration, 0) >= e.duration / 2 || e.blockingDuration >= STALL / 2;
    this.slow(e.duration, true, 'outside frame', 0, from, to, busy);
    const f = this.recent.at(-1)?.f;
    if (f) f.scripts = list;
  }


  private tick() {
    quiet(() => {
      if (!this.visible || this.gone) return;
      this.dog?.postMessage({});
      if (performance.now() - this.sampled >= BEAT - 100) { this.sampled = performance.now(); this.sample(); this.save(); }
    }, undefined);
  }

  private later() {
    if (this.soon !== undefined || this.gone) return;
    this.soon = setTimeout(() => { this.soon = undefined; if (!this.gone) quiet(() => { this.sample(true); this.save(); }, undefined); }, 1000);
  }

  private save() {
    const l: Live = { beat: Date.now(), visible: this.visible, snap: this.rec.snapshot() };
    book().beat(l);
  }

  private sample(extra = false) {
    quiet(() => {
      const now = performance.now(), r = this.rec, m = r.mem;
      const pm = (performance as Any).memory;
      if (pm) { m.heapMB = num(pm.usedJSHeapSize / 1048576); m.heapLimitMB = num(pm.jsHeapSizeLimit / 1048576); m.heapPeakMB = Math.max(m.heapPeakMB ?? 0, m.heapMB ?? 0); }
      if (this.canvas) r.env.canvas = [num(this.canvas.width) ?? 0, num(this.canvas.height) ?? 0];
      r.env.dpr = num(devicePixelRatio, 2) ?? 1;
      const info = this.renderer?.info?.memory;
      if (info) { m.textures = num(info.textures); m.geometries = num(info.geometries); }
      const h = this.host;
      if (h) {
        const g = quiet(() => h.memcap?.stats(), null);
        if (g) { m.gpuMB = num(g.usedMB?.gpu); m.gpuPeakMB = num(g.peakMB?.gpu); }
        m.pipelines = num(h.pipes?.stats?.compiled ?? info?.programs);
        m.calls = num(h.calls());
        const a = quiet(() => h.ctx.services.audio?.health?.(), null);
        if (a) r.audio = { state: ident(a.state), voices: num(a.voices), errors: num(a.errors) };
      }
      const prev = r.activity.last;
      let fps = prev?.fps ?? null;
      if (!extra) {
        if (this.liveAt && this.since && now > this.since) fps = num(((this.drawn - this.counted) * 1000) / (now - this.since));
        this.counted = this.drawn; this.since = now;
      }
      const a = this.activity(fps);
      if (extra && prev && this.extra) Object.assign(prev, a); else { r.activity.push(a); this.extra = extra; }
    }, undefined);
  }

  private activity(fps: number | null): Activity {
    const c = this.host?.ctx, S = c?.services ?? {}, p = S.player, v = p?.vehicle, pos = p?.position, vel = p?.velocity;
    const phase = !this.liveAt ? 'boot' : document.querySelector('.gc-start') ? 'title' : c?.state?.paused ? 'paused' : 'play';
    const x = num(pos?.x), z = num(pos?.z);
    return {
      t: this.rec.now(), phase, mode: ident(p?.mode), vehicle: ident(v?.kind),
      pos: x === null || z === null ? null : [Math.round(x / 10) * 10, Math.round(z / 10) * 10],
      speed: num(v && Number.isFinite(v.speed) ? Math.abs(v.speed) : vel ? Math.hypot(vel.x, vel.z) : 0) ?? 0,
      health: num(c?.state?.health), wanted: num(S.police?.level) ?? 0, mission: ident(S.activities?.active?.id),
      hour: num(S.env?.time, 1), weather: ident(S.env?.weather), indoors: !!(S.interiors?.inside || S.env?.indoors), fps,
    };
  }


  pending() { return pending(); }
  markSent(id: string) { markSent(id); }

  incidents(): Incident[] { return quiet(() => book().list().reverse(), []); }
  current(): Snapshot { this.sample(true); return this.rec.snapshot(); }
}
