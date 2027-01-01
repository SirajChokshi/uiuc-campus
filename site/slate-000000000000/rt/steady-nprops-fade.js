// Softens the distance cutoffs of fine street and bridge detail baked into the ground layer.
//
// The ground baker lays the fine parts of bridges, creek walls and other infrastructure (railing pickets, stone
// facing, lamp arms) over a plainer body and drops each group whole at about 100 m. Fences, railings and court
// furniture of the trails swap to a coarse copy at 55-90 m. Both happened in one frame. Here those edges take the
// engine's own dithered cross-fade, which the loader already leaves room for.
//
// Only clusters of the plain family are taken, whose fading draws the engine builds anyway, so no pipeline is added
// and no material changes. Edges beyond LIMIT, where whole ground chunks hand over, stay as they are.
// ?off=steady-nprops-fade at load leaves the engine untouched; the switch also toggles live.

import { FAMILY } from './format.js';
import { CU_VIEW, MAXV } from './render-cull.js';
import { survey } from './ultra/first2-plan.js';

export const SWITCH = 'steady-nprops-fade';
/** Edges at or beyond this many metres belong to the hand-over between ground chunks. */
export const LIMIT = 250;
const NAMES = /^(infra\.|trails\.solid)/, FIXTURES = /^trails\.solid/;
const famOf = (f) => (typeof f === 'number' ? f & 255 : FAMILY[f ?? 'standard'] ?? 0);

/**
 * Runs [from, to) of material rows, numbered across layers as the loader numbers them. `fixtures` keeps only the
 * fences and court furniture, which the baker also places as instances; its instanced rail ties and stones stay out.
 */
export function spans(layers, fixtures = false) {
  const out = [], names = fixtures ? FIXTURES : NAMES;
  let row = 0;
  for (const L of layers ?? []) {
    const ground = !!L.ground || /(^|-)road$/.test(L.name ?? '');
    for (const m of L.materials ?? []) {
      if (ground && names.test(m?.name ?? '') && famOf(m.family) === FAMILY.standard && !((m.flags ?? 0) & (32 | 64 | 128))) {
        const last = out.at(-1);
        if (last && last[1] === row) last[1]++; else out.push([row, row + 1]);
      }
      row++;
    }
  }
  return out;
}

const STATIC = /uFade = uFadeOf\(d, c\.band\.xy, [^;]*\);/, PLACED = /uFade = uFadeOf\(d, b, [^;]*\);/;
const within = (runs) => runs.map(([a, b]) => `(m >= ${a}u && m < ${b}u)`).join(' || ') || 'false';

/** Adds the fade to culling. The spare limit y of the last culling view turns it on (wtrunk holds w). */
export function cullWGSL(src, runs, fixtures = []) {
  if (!STATIC.test(src) || !src.includes('fn uTiny(')) throw new Error('culling has another shape');
  const lim = `${LIMIT}.0`;
  const head = /* wgsl */`fn snMine(m: u32) -> bool { return ${within(runs)}; }
fn snFixture(m: u32) -> bool { return ${within(fixtures)}; }
fn snFade(d: f32, b: vec2f, info: u32, mat: u32, placed: bool, was: u32) -> u32 {
  if (U.views[${MAXV - 1}].lim.y <= 0.0 || (info & 19u) != 0u || min(select(1e30, b.x, b.x > 0.0), b.y) >= ${lim}) { return was; }
  if (placed) { if (!snFixture(mat)) { return was; } } else if (!snMine(mat)) { return was; }
  let code = uFadeOf(d, vec2f(select(0.0, b.x, b.x < ${lim}), select(1e30, b.y, b.y < ${lim})), true);
  if (code == 0u || code == 255u) { return select(255u, 0u, uHard(d, b)); }
  return code;
}
fn uTiny(`;
  const s = src.replace('fn uTiny(', () => head).replace(STATIC, (a) => `${a}\n  uFade = snFade(d, c.band.xy, c.info, c.mat, false, uFade);`);
  return fixtures.length ? s.replace(PLACED, (a) => `${a}\n    uFade = snFade(d, b, c.info, c.mat, true, uFade);`) : s;
}

/** Whether fading clusters of the plain family have a pipeline that draws them. */
function drawable(app, src) {
  if (!src.includes('f2Tab')) return true;
  const F = app.first2, S = survey(app.layers, F?.survey ? F.survey.get() ?? {} : undefined);
  return S.c.has(FAMILY.standard) || S.f.has(FAMILY.standard);
}

/** Called by the renderer before culling is built. */
export function steadyFade(app, E) {
  if (!app.switch || !app.embedded) return;
  const state = (app.steadyFade = { on: false, why: '' });
  const sw = app.switch(SWITCH, (v) => { state.on = v && !state.why; });
  const stop = (why) => { state.on = false; state.why = why; };
  if (!sw.on) return stop('off');
  if (!E.config.fade || E.config.fadeAll) return stop('no selective fades');
  const runs = spans(app.layers);
  if (!runs.length) return stop('no fine detail');
  const fixtures = spans(app.layers, true);
  let built = false;
  const cull0 = E.cull, knobs0 = E.knobs;
  E.cull = (src) => {
    const out = cull0(src);
    try {
      if (!drawable(app, out)) { stop('no pipeline fades plain surfaces'); return out; }
      const s = cullWGSL(out, runs, fixtures);
      built = true; state.on = sw.on;
      return s;
    } catch (e) { stop(String(e?.message ?? e)); console.warn(`${SWITCH}: ${state.why}`); return out; }
  };
  E.knobs = (cu, at, f, cap) => { knobs0(cu, at, f, cap); cu[at + (MAXV - 1) * CU_VIEW + 1] = built && sw.on && !cap ? 1 : 0; };
}
