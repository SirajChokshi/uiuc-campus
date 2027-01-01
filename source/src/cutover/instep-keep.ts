import * as THREE from 'three/webgpu';
import { memcap } from '../core/memcap/index.ts';
import type { Ctx } from '../core/types.ts';
import { QUALITY } from '../modules/render/quality.ts';
import type { Any } from './api.ts';
import { LEAST, fitsRest, restParts } from './instep-rest.ts';
import { Targets, type Keeper } from './instep-targets.ts';


const PER_PIXEL: Record<string, number> = { ultra: 86, high: 80, medium: 60, low: 40 };

const fixed = (t: Any) => (t.depth ?? 1) > 1 || (t.width === t.height && t.depthTexture && !t.textures.length);
const storeBytes = (w: number, h: number) => Math.ceil(w / 8) * Math.ceil(h / 8) * 256;

export function keepTargets(ctx: Ctx, env: Any, clear: () => boolean = () => false): Targets {
  const r: Any = ctx.renderer, v = new THREE.Vector2(), q = ctx.config.quality, preset = QUALITY[q] ?? QUALITY.high;
  let rig: Any = null, parts: ReturnType<typeof restParts> | null = null;
  let perPixel = 0, still = 0, drawn = false, cache: { at: number; m: ReturnType<Keeper['measure']> } | null = null;

  const size = () => { r.getDrawingBufferSize(v); return { width: v.x, height: v.y }; };
  const guess = (w: number, h: number) => (PER_PIXEL[q] ?? 80) * w * h + (preset.cascades.length && r.shadowMap?.enabled ? preset.shadowSize ** 2 * 4 * (preset.cascades.length + (q === 'ultra' ? 1 : 0)) : 0);
  const store = (): Any => rig?.rig.post.graph.S?.store;

  const drop = () => { if (rig) { rig.rest.release(); rig.rig.post.graph.S.release(); } cache = null; };

  const adopt = () => {
    if (rig || !fitsRest(env.indoor?.rest)) return rig;
    rig = env.indoor; parts = restParts(rig.rest);
    const sleep = rig.sleep.bind(rig), draw = rig.draw.bind(rig);
    rig.sleep = () => {
      note();
      cache = null;
      if (!T.keep()) { sleep(); return; }
      if (env.within === false && drawn && rig.ahead) rig.ahead.over = true;
    };
    rig.draw = () => { if (!drawn) { drawn = true; cache = null; } return draw(); };
    return rig;
  };

  const held = () => {
    let n = (store()?.room ?? 0) * 4;
    for (const t of parts!.own) { const b = parts!.bytes(t); if (b >= LEAST) n += b; }
    return n;
  };
  const note = () => {
    if (!parts || !drawn || parts.gone().length) return;
    let n = 0, f = 0;
    for (const t of parts.own) { const b = parts.bytes(t); if (b >= LEAST) { if (fixed(t)) f += b; else n += b; } }
    const { width, height } = size();
    if (n > 0) { perPixel = (n + (store() ? storeBytes(width, height) : 0)) / (width * height); still = f; }
  };

  const measure = () => {
    const now = performance.now();
    if (cache && now - cache.at < 250) return cache.m;
    const { width, height } = size(), px = width * height;
    let m: ReturnType<Keeper['measure']>;
    if (!adopt()) m = { bytes: Math.round(guess(width, height)), held: 0, measured: false };
    else {
      if (env.within) note();
      const h = held(), bytes = perPixel ? perPixel * px + still : guess(width, height);
      m = { bytes: Math.round(Math.max(bytes, h)), held: h, measured: perPixel > 0 };
    }
    cache = { at: now, m };
    return m;
  };

  const K: Keeper = {
    built: () => !!adopt(),
    build: () => { if (typeof env.ahead?.ready === 'function') env.ahead.ready(); env.furnish?.(); adopt(); },
    drawing: () => !!env.within,
    may: (led) => {
      if (r._precompilationState || r._currentRenderContext) return false;
      const a = env.ahead;
      if (!rig?.ahead || rig.ahead.over) return true;
      return !led && !(a && a.stage >= 1 && a.stage <= 3);
    },
    size, measure,
    lost: () => !!parts && parts.gone().length > 0,
    raise(most) {
      cache = null;
      if (!parts!.wake(most, clear())) return false;
      const pass = rig.rig.post.graph.pass, t = pass.renderTarget, { width, height } = size();
      pass._setupRenderTarget(r);
      const k = pass.getResolutionScale?.() ?? 1, w = Math.floor(width * k), h = Math.floor(height * k);
      if (t.width !== w || t.height !== h) {
        parts!.size(t, w, h);
        r._textures.get(t).depthInitialized = true;
      }
      return true;
    },
    drop,
    tight: () => memcap.active && memcap.tight('gpu'),
  };
  const T = new Targets(K);
  return T;
}
