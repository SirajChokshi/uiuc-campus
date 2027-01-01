import { portalsFor } from '../core/portals.ts';
import type { Any } from './api.ts';




export const GAP = 400, LONGEST = 15000;

export class Bridge {
  readonly stats = { bridged: 0, yielded: 0 };
  private E: Any;
  private I: Any;
  private draw: (t: Any) => void;
  private now: () => number;
  private last: number;
  private since = -1;
  private stale = false;
  private mine = false;
  private off = false;
  moving: () => boolean = () => true;
  private desc: Any = null;
  private own: Any;

  static of(E: Any, I: Any, now = () => performance.now()) {
    return E?.app?.hooks && typeof E.draw === 'function' && typeof I?.target === 'function' && I.stats ? new Bridge(E, I, now) : null;
  }

  private constructor(E: Any, I: Any, now: () => number) {
    this.E = E; this.I = I; this.now = now; this.last = now();
    const app = E.app, draw = (this.draw = E.draw.bind(E));
    this.own = {
      instep: true,
      begin: (h: Any) => {
        if (!h.depth) return;
        if (this.desc?.depthStencilAttachment.view !== h.depth) this.desc = { label: 'inbind.awake', colorAttachments: [], depthStencilAttachment: { view: h.depth, depthLoadOp: 'clear', depthClearValue: 0, depthStoreOp: 'store' } };
        h.enc.beginRenderPass(this.desc).end();
      },
      covered: () => true,
      late: () => {},
    };
    E.draw = (t: Any) => {
      if (this.stale && !app.solo?.instep) { this.stale = false; if (app.roam) app.roam.cut = true; }
      if (this.since >= 0 && app.solo?.instep && app.solo !== this.own && this.moving()) { this.off = true; this.stats.yielded = 1; }
      this.last = this.now();
      return draw(t);
    };
  }

  cover(on: boolean) { this.since = on ? this.now() : -1; }

  tick() {
    if (this.since < 0 || this.off || this.mine) return;
    const t = this.now(), app = this.E.app;
    if (t - this.since > LONGEST || t - this.last < GAP || app.solo) return;
    this.last = t; this.mine = true;
    try {
      this.I.mask?.use?.(null, this.I.ctx?.camera);
      app.solo = this.own;
      this.draw(this.I.target());
      this.stats.bridged++;
      this.stale = true;
    } catch (e) {
      this.off = true;
      console.warn('[inbind] could not keep the street awake', e);
    } finally { app.solo = null; this.mine = false; this.I.mask?.sent?.(); }
  }
}

const keepers: Record<string, Any> = (() => { try { return import.meta.glob(['./instep-awake.ts', './instep-lane.ts'], { eager: true }); } catch { return {}; } })();

function tried(K: Any, crossing: boolean) {
  let t = 0, n = 0;
  const E = { app: { hooks: {}, renderer: {}, roam: {}, solo: null }, draw() { n++; } };
  const I: Any = { stats: { sealed: 0 }, target: () => ({}), frame: (_: number, post: () => void) => { I.stats.sealed++; post(); } };
  if (!K.Awake.of(E, I, () => crossing, () => t)) return -1;
  for (let i = 0; i < 4; i++) { t += K.EVERY * 2; I.frame(0, () => {}); }
  return n;
}

export const rests = (q: URLSearchParams, K: Any = keepers['./instep-awake.ts'], lane: Any = keepers['./instep-lane.ts']?.lane) => {
  const off = (q.get('instep') ?? '').split(',');
  if (off.includes('off') || off.includes('-awake') || !K) return false;
  try {
    const A = K.Awake;
    if (Object.keys(K).sort().join() !== 'Awake,EVERY' || K.EVERY !== 1000 || A.of.length !== 2 || Object.getOwnPropertyNames(A.prototype).sort().join() !== 'constructor,wake') return false;
    if (!/__inlight\s*,\s*\(\)\s*=>\s*!![\w$]+\.crossing\s*\)/.test(String(lane?.start))) return false;
    return tried(K, false) > 0 && tried(K, true) === 0;
  } catch { return false; }
};

export function bridge(ctx: Any, parts: () => [Any, Any], stats: Record<string, number>) {
  let B: Bridge | null = null, stage: Any = null;
  const X = () => ctx.services.portals;
  ctx.events.on('portal:start', () => {
    if (!B && (B = Bridge.of(...parts()))) { const door = portalsFor(ctx).state; B.moving = () => !!door.crossing; }
    B?.cover(true);
  });
  ctx.events.on('portal:end', () => B?.cover(false));
  return () => {
    if (!B) return;
    const S = X()?.stage;
    if (S && S !== stage && typeof S.draw === 'function') {
      stage = S;
      const draw = S.draw;
      S.draw = function () {
        if (X()?.trip && X().trip.phase !== 'grab') { B!.tick(); stats.bridged = B!.stats.bridged; if (B!.stats.yielded) stats.yielded = 1; }
        return draw.apply(this, arguments);
      };
    }
  };
}
