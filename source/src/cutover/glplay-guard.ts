import { awakeTimeout } from '../core/awake.ts';
import { outOfMemory } from '../core/hillclimb/gpuloss/glrecover-policy.ts';
import type { Ctx, GameModule } from '../core/types.ts';
import { cut, type Any } from './api.ts';
import { link } from './glplay-link.ts';
import { deferScenery } from './glplay-prompt.ts';
import { ENGINE_PATIENCE, NET_RETRY, Streak, judgeStart, networkFault, text } from './glplay-policy.ts';

export const notes: Record<string, Any> = { backend: '', guarded: false, faults: 0, why: '' };

export const never = <T>() => new Promise<T>(() => {});

declare const __CUT_DEV__: boolean | undefined;

export async function installed(ctx: Ctx, file = 'rt/embed.js') {
  const dev = typeof __CUT_DEV__ !== 'undefined' && !!__CUT_DEV__ && !(globalThis as Any).__dual && !document.querySelector('meta[name="gc-ship"]');
  for (const f of dev ? [file, 'data/world.json'] : [file]) try {
    const r = await fetch(new URL(ctx.asset(`slate/${f}`), location.href).href, { method: 'HEAD' });
    if (r.status === 404 || r.status === 410 || (r.ok && /text\/html/.test(r.headers.get('content-type') ?? ''))) return false;
  } catch { return true; }
  return true;
}

export const fault = (ctx: Ctx, what: string) => (ctx.config.params.get('glfault') ?? '').split(',').includes(what);

function within<T>(p: Promise<T>, ms: number): Promise<T> {
  let stop = () => {};
  return Promise.race([p, new Promise<never>((_, no) => { stop = awakeTimeout(() => no(new Error(`engine start timed out after ${ms / 1000} s`)), ms); })]).finally(() => stop());
}

const unwatched = (ctx: Ctx, E: Any) => !!E.app?.stub && !['on', '1'].includes(ctx.config.params.get('glplay') ?? '');
const reasonFor = (e: unknown, why: string) => (outOfMemory(text(e)) ? 'out of memory' : why);

export function guardCutover(ctx: Ctx, modules: GameModule[]) {
  const m = modules.find((x) => x.name === 'cutover'), L = link.now, gpu = !!(ctx.renderer as Any).backend?.isWebGPUBackend;
  cut.notes.glplay = notes;
  notes.backend = gpu ? 'webgpu' : 'webgl2';
  notes.guarded = !!L?.on;
  if (!m) return;
  ctx.events.on('game:ready', deferScenery);
  if (L?.on && m.lateUpdate) { const late = m.lateUpdate.bind(m); m.lateUpdate = (dt, c) => { L.live(); late(dt, c); }; }
  const init = m.init.bind(m), start = m.start?.bind(m);
  if (!gpu) {
    if (!L?.on || ctx.config.params.get('gl') === '0') return;
    m.init = async (c, w) => {
      await init(c, w);
      if (cut.engine || L.leaving) return;
      const why = [...((cut.notes.errors ?? []) as string[])].reverse().find((e) => e.startsWith('engine: '))?.slice(8);
      if (!why || !(await installed(c, 'rt/load.js'))) return;
      notes.why = why;
      const reason = `WebGL2 scenery failed to start: ${why}`;
      L.unstarted(`WebGL2 scenery failed to start: ${why}`, networkFault(why));
      return never<void>();
    };
    return;
  }
  m.init = async (c, w) => {
    const opened = Promise.resolve(init(c, w)).then(() => {
      if (fault(c, 'boot')) { (cut.notes.errors ??= []).push('engine: test fault'); cut.engine = null; }
    });
    if (!L?.on) return opened;
    let why = '';
    try { await within(opened, ENGINE_PATIENCE); } catch (e) { why = text(e); }
    if (L.leaving) return never<void>();
    if (cut.engine && !why) { try { L.store?.removeItem(NET_RETRY); } catch {   } watch(c, cut.engine); return; }
    const lost = (c.renderer as Any).backend.device?.lost;
    if (lost && await Promise.race([lost.then(() => true), new Promise((ok) => setTimeout(() => ok(false), 250))])) {
      await new Promise((ok) => setTimeout(ok, 0));
      if (L.leaving) return never<void>();
    }
    const errors: string[] = cut.notes.errors ?? [];
    why ||= [...errors].reverse().find((e) => e.startsWith('engine: '))?.slice(8) ?? errors[errors.length - 1] ?? 'unknown';
    const v = judgeStart(why, await installed(c), L.store);
    notes.why = v.why;
    if (v.act === 'stay') return;
    if (v.act === 'retry') { console.warn(`[gpu] retrying WebGPU: engine failed to start: ${why}`); L.again(`engine failed to start: ${why}`); }
    else L.giveUp(`engine failed to start: ${why}`, v.why);
    return never<void>();
  };
  if (start) m.start = async (c) => {
    const E: Any = cut.engine;
    const run = async () => { if (E && fault(c, 'compose')) throw new Error('test fault'); await start(c); };
    if (!L?.on || !E || unwatched(c, E)) return run();
    try { await run(); } catch (e) {
      console.error('[engine]', e);
      L.giveUp(`engine compositing failed: ${text(e)}`, reasonFor(e, 'compositing failed'));
      return never<void>();
    }
  };
}

function watch(ctx: Ctx, E: Any) {
  const L = link.now!, app = E.app, R = app?.renderer;
  if (unwatched(ctx, E) || typeof R?.frame !== 'function') return;
  const streak = new Streak(), forced = fault(ctx, 'draw');
  let failed: unknown = null;
  const frame = R.frame, draw = E.draw;
  R.frame = function (...a: Any[]) {
    try { if (forced && (globalThis as Any).game?.ready) throw new Error('test fault'); return frame.apply(this, a); } catch (e) { failed = e ?? 'failed'; throw e; }
  };
  if (typeof E.hook === 'function') {
    const hook = E.hook;
    E.hook = (stage: string, fn: (h: Any) => void) => hook.call(E, stage, (h: Any) => { try { fn(h); } catch (e) { failed = e ?? 'failed'; throw e; } });
  }
  E.draw = (t: Any) => {
    failed = null;
    draw.call(E, t);
    const over = streak.note(failed !== null);
    notes.faults = streak.total;
    if (failed !== null && (over || outOfMemory(text(failed)))) L.giveUp(`engine render failed: ${text(failed)}`, reasonFor(failed, 'engine kept failing'));
  };
}
