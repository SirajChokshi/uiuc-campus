import type { Ctx } from '../core/types.ts';
import { weight } from '../modules/render/features/daybounce/balance.ts';
import { hallView } from '../modules/render/features/windowview/authored.ts';
import { byDusk } from '../modules/render/features/windowview/sky.ts';
import type { Any } from './api.ts';
import type { Seen } from './inlook-side.ts';



const surveyOf = (ctx: Ctx, st: Seen): Any | null => {
  const A = st.real ? (ctx.services as Any).interiors?.authoredSurvey : st.survey;
  return !A || (st.real && !A.inside) ? null : A;
};

export function unmetered(ctx: Ctx, st: Seen): boolean {
  const A = surveyOf(ctx, st);
  return !!A && !hallView(A, (ctx.assets.get(A.id)?.extra as Any)?.interior, st.level);
}

export function metered(ctx: Ctx, st: Seen): boolean {
  const A = surveyOf(ctx, st);
  if (!A) return false;
  const extra = (ctx.assets.get(A.id)?.extra as Any)?.interior;
  if (!hallView(A, extra, st.level)) return false;
  let own = 0, all = 0;
  ctx.scene.children.find((o) => o.name === `authored:${A.id}`)?.traverse((o: Any) => {
    const m = o.material;
    if (!o.isMesh || !m || Array.isArray(m) || !m.visible || !m.colorWrite || m.transparent) return;
    all++;
    if (m.userData.ownLight === true || m.lightMap) own++;
  });
  return all === 0 || own * 2 >= all;
}

export function fair(env: Any): number {
  const s = env?.host?.state, p = s?.weather, y = env?.sunDirection?.y;
  return p && Number.isFinite(y) ? weight(y, p.sun ?? 0, s.deck ?? 0, p.fog ?? 0) : 0;
}

export class Metering {
  now = false;
  open = false;
  private ctx: Ctx;
  private of: Seen | null = null;
  private key = '';

  constructor(ctx: Ctx) { this.ctx = ctx; }

  follow(st: Seen | null) {
    if (st === this.of) return this.now;
    this.of = st;
    if (!st) { this.key = ''; this.open = false; return (this.now = false); }
    const key = `${st.building.id}|${st.level}`;
    if (key === this.key && !st.real) return this.now;
    this.key = key;
    try { this.now = metered(this.ctx, st); this.open = !this.now && unmetered(this.ctx, st); } catch { this.now = this.open = false; }
    return this.now;
  }
}

const QUIET = 2;

export class HomeMetering {
  now = 0;
  private env: Any;
  private quiet = 0;

  constructor(env: Any) {
    this.env = env;
    const show = env?.showWindowView;
    if (typeof show !== 'function') return;
    env.showWindowView = (view: Any, strength = 1) => {
      const k = show.call(env, view, strength), y = env.sunDirection?.y;
      const want = view ? Math.min(1, Math.max(0, strength)) * (Number.isFinite(y) ? byDusk(y) : 1) : k;
      this.now = want > 0 ? Math.min(1, want) : 0; this.quiet = 0;
      return k;
    };
  }

  follow(other: boolean, dt = 0) {
    if ((this.quiet += dt) > QUIET) this.now = 0;
    const E = this.env;
    return other || E?.within === false || (E?.inside && !E.shell) ? 0 : this.now;
  }
}
