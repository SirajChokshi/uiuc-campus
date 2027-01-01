import { exitview, type Way } from '../core/exitview.ts';
import { street } from '../core/hillclimb/walkin-street.ts';
import type { Ctx } from '../core/types.ts';
import { cut, type Any, type Lane } from './api.ts';
import { Approach, waysOf } from './exitview.ts';
import { Restorer } from './exitview-street.ts';



const MARGIN = 3;
const DONE = 3;

const A = new Approach(), stats = { near: 0, far: -1, turns: 0, lifted: 0, eased: 0 };
let on = false, forced: boolean | null = null, R: Restorer | null = null;
let of: unknown = null, ways: Way[] = [], tight: number | null = null;

function widen(want: boolean) {
  const M = (globalThis as Any).__inlight?.mask;
  if (!M || typeof M.tight !== 'number') return;
  if (want && tight === null) { tight = M.tight; M.tight = Math.max(M.tight, MARGIN); }
  else if (!want && tight !== null) { M.tight = tight; tight = null; }
}

export const lane: Lane = {
  start(ctx: Ctx) {
    const q = (ctx.config.params.get('exitview') ?? '').split(',');
    if (q.includes('off') || !cut.engine) return;
    on = true;
    if (q.includes('on')) forced = true;
    cut.notes.exitview = stats;
    (globalThis as Any).__exitview = Object.assign(exitview, { stats, hold(v: boolean | null) { forced = v; } });
    if (q.includes('-street')) return;
    const r = (R = new Restorer(ctx.camera, () => ((ctx.services as Any).vehicles?.all ?? []), (whole) => { exitview.whole = whole; exitview.again?.(); }));
    exitview.around = (f) => r.around(f);
  },
  lateUpdate(dt, ctx) {
    if (!on) return;
    const S: Any = ctx.services, I = S.interiors, p = S.player?.position, h = I?.inside ? I.hero : null;
    const key = I?.inside ? h ?? I.floor : null;
    const was = exitview.near;
    if (key !== of) {
      if (of) { A.reset(); R?.drop(); exitview.whole = false; }
      of = key; ways = key ? waysOf(I) : [];
    }
    if (key && p) A.step(dt, p, ways);
    if (forced !== null) exitview.near = forced && !!key;
    const near = exitview.near;
    if (near && !was) stats.turns++;
    stats.near = +near; stats.far = Number.isFinite(exitview.far) ? Math.round(exitview.far * 10) / 10 : -1;
    widen(near);
    if (!R) return;
    if (!h || street.kept) { R.drop(); exitview.whole = false; return; }
    const left = Number.isFinite(exitview.due) ? exitview.due * Math.max(0, 1 - DONE / Math.max(exitview.far, 0.01)) : Infinity;
    R.step(dt, near, exitview.held, left);
    stats.lifted = R.stats.lifted; stats.eased = R.stats.eased;
  },
};
