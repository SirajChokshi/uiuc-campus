// gc-ileaf: lighter foliage in the street seen from inside a building.
//   gc-ileaf-lod    trees change to coarser levels nearer the eye (ileaf-cull.js); opt-in, as it shows
//   gc-ileaf-grass  grass blades reach less far
//   gc-ileaf-sway   wind motion vectors only for the nearest foliage, through gc-wscreen's reach
// Acts only on frames inlight draws for an interior. Crossing a door eases the scales in and out, so that
// gc-wcrown's timed cross-fades carry each tree over. Easing follows frame.t. Toggling a switch applies at once.
// ?off=gc-ileaf at load leaves the engine untouched. ?ileaf=strong goes further; ?ileaflod=K (such as 1.5) and
// ?ileafgrass=K set the scales.

import { cullWGSL, knobs } from './ileaf-cull.js';

const SETS = { '': { lod: 1, grass: 2, sway: 12 }, strong: { lod: 2, grass: 8, sway: 0.01 } };
/** Change of log scale a second: a tree then spends about as long in its fade band as gc-wcrown's fade lasts. */
const RATE = 0.4;

/** Whether this engine frame is inlight's own indoor frame, and no doorway view. */
export function indoors(app) {
  const s = app.solo;
  return !!s && s === globalThis.__inlight?.mine && !globalThis.__door?.view;
}

/** Called by the renderer after gc-wcrown, before culling is built. */
export function ileaf(app, E) {
  const Q = app.Q ?? new URLSearchParams();
  if (!app.switch || !app.embedded || E.ileaf) return;
  const live = Q.has('gclive') && Q.get('gclive') !== '0';
  const state = { on: false, why: '' };
  (app.gc ??= {}).ileaf = state;
  let snap = true;
  const sw = app.switch('gc-ileaf', (v) => { snap = true; state.on = v && !state.why; });
  if (!sw.on && !live) { state.why = 'off'; return; }
  if (E.config.views || !E.config.moves) { state.why = E.config.views ? 'extra views' : 'no foliage'; return; }

  const part = Object.fromEntries(['lod', 'grass', 'sway'].map((k) => [k, app.switch(`gc-ileaf-${k}`, () => { snap = true; })]));
  const is = (k) => sw.on && part[k].on;
  const S = { ...(SETS[Q.get('ileaf') ?? ''] ?? SETS['']) };
  for (const k of ['lod', 'grass', 'sway']) if (+Q.get('ileaf' + k) > 0) S[k] = +Q.get('ileaf' + k);
  const notes = (state.notes = {}), info = (state.info = { lod: S.lod, grass: S.grass, sway: false, now: 0 });

  let built = false;
  const cull0 = E.cull, knobs0 = E.knobs;
  E.cull = (src) => {
    const out = cull0(src);
    try { const r = cullWGSL(out); built = true; return r; } catch (e) { notes.cull = String(e?.message ?? e).slice(0, 200); console.warn(`gc-ileaf: ${notes.cull}`); return out; }
  };

  // Eased position between outdoors (0) and indoors (1).
  let mix = 0, lx = NaN, lz = NaN, lt = NaN;
  const span = Math.max(Math.log(Math.max(S.lod, 1.5)), 0.2) / RATE;
  E.ileaf = { sway: 0 };

  // Wind motion: gc-wscreen narrows its reach to E.ileaf.sway metres when that is set.
  if (E.motion?.engine && app.gc?.wscreen?.sway === 'on') {
    const M = E.motion, e0 = M.engine;
    M.engine = (cut) => { E.ileaf.sway = is('sway') && indoors(app) ? S.sway : 0; e0(cut); };
    info.sway = true;
  } else notes.sway = 'needs gc-wscreen-sway';

  let told = false;
  E.knobs = (cu, i, f, cap) => {
    knobs0(cu, i, f, cap);
    if (!told) { told = true; if (!built && !info.sway) { state.on = false; state.why = notes.cull ?? 'nothing to apply'; } }
    if (cap) { knobs(cu, i, 1, 1); return; }
    // Timed by the clock: inreuse draws the engine only every few frames indoors.
    const t = f.t, gap = t - lt, x = f.eye[0], z = f.eye[2];
    const dt = gap > 0 ? Math.min(gap, 0.25) : 0;
    const goal = indoors(app) ? 1 : 0;
    // A jump of the eye, as when entering through a menu, or a long pause hides the change.
    if (snap || !(gap >= 0 && gap < 1) || !(Math.hypot(x - lx, z - lz) < 2 + 80 * gap)) mix = goal;
    else mix = goal > mix ? Math.min(goal, mix + dt / span) : Math.max(goal, mix - dt / span);
    snap = false; lx = x; lz = z; lt = t;
    info.now = +mix.toFixed(2);
    knobs(cu, i, is('lod') ? S.lod ** mix : 1, is('grass') ? S.grass ** mix : 1);
  };
  state.on = sw.on;
}
