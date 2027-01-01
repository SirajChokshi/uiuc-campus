// Shrubs and hedges cross-fade over time, as trees do.
// Their fade spanned ±8% of the switch distance, 3.5 m at 22 m, which a fast car crosses in 0.13 s. They now take
// gc-wcrown's timed fade and its records. While driving fast the band widens inward so that the fade fits, inside
// the overlap of the levels. On foot the band stays as it was, and fewer shrubs draw both levels at once.
// ?steadytrees=0 leaves shrubs as they were.

import { CU_VIEW } from './render-cull.js';

export const OVERLAP = 0.2, SLACK = 5, HOLD = 0.5, NARROW = 4;

export const steadyTreesOn = (search = globalThis.location?.search ?? '') => new URLSearchParams(search).get('steadytrees') !== '0';

/** Runs [from, to) of shrub and hedge model ids, numbered across layers. */
export function bushModels(layers) {
  const out = [];
  let at = 0;
  for (const L of layers ?? []) {
    if (L.name === 'u-trees') (L.models ?? []).forEach((m, i) => {
      if (!m?.key || m.levels?.length !== 1 || /^(u_|veg_|urn)|crop|grass|reed|fountain/.test(m.key)) return;
      const last = out.at(-1);
      if (last && last[1] === at + i) last[1]++; else out.push([at + i, at + i + 1]);
    });
    at += L.models?.length ?? 0;
  }
  return out;
}

/** How far the band reaches inside and outside switch e. */
export function band(e, base, wide) {
  const h = e > 0 && e < 1e8 ? e * base : 0;
  if (!(h > 0)) return [0, 0];
  const most = Math.max(h, Math.min(Math.max(h, e * OVERLAP), h + SLACK));
  const inside = Math.max(h, Math.min(2 * wide - h, most));
  return [inside, Math.max(h, Math.min(2 * wide - inside, most))];
}

/** Widens at once and narrows after fades under way have ended. */
export function widener(secs) {
  let wide = 0, hold = 0;
  return (speed, dt, reset) => {
    const want = speed * secs * 0.4;
    if (reset || want >= wide) { wide = want; hold = HOLD; }
    else if (hold > 0) hold -= dt;
    else wide = Math.max(want, wide - NARROW * dt);
    return wide;
  };
}

const swap = (s, a, b) => { if (!s.includes(a)) throw new Error(`steady-trees-bush: anchor missing: ${a.slice(0, 60)}`); return s.replace(a, () => b); };
const resub = (s, a, b) => { if (!a.test(s)) throw new Error(`steady-trees-bush: anchor missing: ${a}`); return s.replace(a, b); };

/** Settings ride in the spare limits y and z of the fifth culling view. */
export function cullWGSL(src, runs) {
  const mine = runs.map(([a, b]) => `(m >= ${a}u && m < ${b}u)`).join(' || ') || 'false';
  // steady-trees-fade.js may already have widened the band of trees.
  const shared = src.includes('fn stBand(');
  let s = swap(src, 'fn wcNear(d: f32, e: f32) -> bool {', /* wgsl */`var<private> sbOn: bool;
fn sbBush(m: u32) -> bool { return U.views[4].lim.z > 0.0 && knob().z > 0.0 && (${mine}); }
fn sbBand(e: f32) -> vec2f {
  let h = uHalf(e);
  if (h <= 0.0) { return vec2f(0.0); }
  let w = 2.0 * U.views[4].lim.y;
  let most = max(h, min(max(h, e * ${OVERLAP.toFixed(2)}), h + ${SLACK.toFixed(1)}));
  let inside = max(h, min(w - h, most));
  return vec2f(inside, max(h, min(w - inside, most)));
}
fn sbIn(d: f32, b: vec2f) -> bool { return d >= b.x - sbBand(b.x).x && d < b.y + sbBand(b.y).y; }
fn wcNear(d: f32, e: f32) -> bool {
  if (sbOn) { let b = sbBand(e); return b.x > 0.0 && d - e > -b.x && d - e < b.y; }`);
  if (shared) {
    s = swap(s, 'let stB = stBand(e); let h = (stB.x + stB.y) * 0.5;', 'let stB = select(stBand(e), sbBand(e), sbOn); let h = (stB.x + stB.y) * 0.5;');
    s = swap(s, 'let span = clamp(2.0 * U.views[3].lim.z / h, 1.0, 2.0);', 'let span = clamp(2.0 * select(U.views[3].lim.z, U.views[4].lim.y, sbOn) / h, 1.0, 2.0);');
  } else {
    s = swap(s, '  let h = uHalf(e);\n  let u = (d - e) / h;', '  let sbB = select(vec2f(uHalf(e)), sbBand(e), sbOn); let h = (sbB.x + sbB.y) * 0.5;\n  let u = select((d - e) / h, (d - e + sbB.x) / h - 1.0, sbOn);');
    s = swap(s, `  var p: f32; var goal: bool;
  if (!held) {
    goal = u >= 0.0; p = select(0.0, 1.0, goal);
  } else {
    p = f32(st & 0x7fffu) / 32767.0; goal = (st & 0x8000u) != 0u;
    // Speed away from the trunk, in half bands a second.
    let away = -dot(normalize(root - U.eye.xz + vec2f(1e-4, 0.0)), U.views[2].lim.zw) * knob().x * wcLod() / h;
    let lead = clamp(away * U.views[3].lim.y * 0.5, -0.9, 0.9);
    // An early switch is undone only by moving back, or once the eye is well past the switch.
    if (!goal) { goal = u > 0.25 || (away > 0.1 && u > -max(lead, 0.0)); }
    else { goal = !(u < -0.25 || (away < -0.1 && u < -min(lead, 0.0))); }
    let step = U.views[1].lim.w;
    p = select(max(p - step, 0.0), min(p + step, 1.0), goal);
  }
  p = clamp(p, saturate(u), saturate(u + 1.0));`, `  var p: f32; var goal: bool;
  let secs = U.views[3].lim.y;
  // Speed away from the trunk, in half bands a second.
  let away = -dot(normalize(root - U.eye.xz + vec2f(1e-4, 0.0)), U.views[2].lim.zw) * knob().x * wcLod() / h;
  let span = select(1.0, clamp(2.0 * U.views[4].lim.y / h, 1.0, 2.0), sbOn);
  let most = select(0.9, 1.0, span > 1.0);
  let lead = clamp(away * secs * 0.5, -most, most);
  let moved = abs(away) * U.views[1].lim.w * secs;
  let enters = !held && span > 1.0 && 1.0 - abs(u) <= moved * 1.5 && away * u < 0.0;
  if (!held && !enters) {
    goal = select(u >= 0.0, d >= e, sbOn); p = select(0.0, 1.0, goal);
  } else {
    if (held) { p = f32(st & 0x7fffu) / 32767.0; goal = (st & 0x8000u) != 0u; }
    else { goal = d >= e; p = select(0.0, 1.0, goal); }
    // An early switch is undone only by moving back, or once the eye is well past the switch.
    if (!goal) { goal = u > 0.25 || (away > 0.1 && u > -max(lead, 0.0)); }
    else { goal = !(u < -0.25 || (away < -0.1 && u < -min(lead, 0.0))); }
    var step = U.views[1].lim.w;
    if (span > 1.0 && (away > 0.0) == goal) {
      let left = select(p, 1.0 - p, goal);
      step = max(step, left * moved / max(1.0 - select(-u, u, goal) + moved, 1e-3));
    }
    p = select(max(p - step, 0.0), min(p + step, 1.0), goal);
  }
  p = clamp(p, saturate((u - 1.0 + span) / span), saturate((u + 1.0) / span));`);
  }
  s = swap(s, '  let x = xf(i);\n', '  let x = xf(i);\n  sbOn = sbBush(m.x);\n');
  s = resub(s, /if \((!stT && )?!uIn\(d, band\)\) \{ return; \}/, (_, t = '') => `if (${t}!uIn(d, band) && !(sbOn && sbIn(d, band))) { return; }`);
  s = resub(s, /if \(!uIn\(d, hb\)( && !\(stT && stIn\(d, hb\)\))?\) \{ return; \}/, (_, t = '') => `if (!uIn(d, hb)${t} && !(sbOn && sbIn(d, hb))) { return; }`);
  s = resub(s, /if \(!uIn\(d, lb\)( && !\(stT && stIn\(d, lb\)\))?\) \{ continue; \}/, (_, t = '') => `if (!uIn(d, lb)${t} && !(sbOn && sbIn(d, lb))) { continue; }`);
  return swap(s, 'wcT = (cl[wcF].info & 16u) != 0u && wcTree(wcF);', 'wcT = (cl[wcF].info & 16u) != 0u && (sbOn || wcTree(wcF));');
}

/** Called by the renderer after gc-wcrown, before culling is built. */
export function steadyTreesBush(app, E) {
  if (!E.wcrown || !steadyTreesOn()) return;
  const runs = bushModels(app.layers);
  if (!runs.length) return;
  const state = (app.steadyTreesBush = { on: false, why: '', wide: 0 });
  let built = false, frame = -1, follow = null;
  const cull0 = E.cull, knobs0 = E.knobs;
  E.cull = (src) => {
    const out = cull0(src);
    if (!out.includes('fn wcPhase(')) { state.why = 'no timed fade'; return out; }
    try {
      const r = cullWGSL(out, runs);
      built = state.on = true;
      return r;
    } catch (e) { state.why = String(e?.message ?? e); console.warn(state.why); return out; }
  };
  E.knobs = (cu, i, f, cap) => {
    knobs0(cu, i, f, cap);
    const o = i + 4 * CU_VIEW;
    if (!built || cap || (cu[i + CU_VIEW + 1] & 1) === 0) { cu[o + 1] = 0; cu[o + 2] = 0; return; }
    const now = cu[i + CU_VIEW + 2] & 0xffff, reset = frame < 0 || ((now - frame) & 0xffff) !== 1;
    frame = now;
    follow ??= widener(cu[i + 3 * CU_VIEW + 1]);
    const speed = Math.hypot(cu[i + 2 * CU_VIEW + 2], cu[i + 2 * CU_VIEW + 3]) * cu[i];
    cu[o + 1] = state.wide = follow(speed, Math.min(Math.max(f.dt || 0, 0), 0.1), reset);
    cu[o + 2] = 1;
  };
}
