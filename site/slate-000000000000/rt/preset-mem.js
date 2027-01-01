// Memory savings of the cheaper presets. Shared by the main thread and the loader's worker.
//
// With `halve`, every texture class is stored at half its edge, so the smallest holds 128 texels. The planner
// keeps counting in whole classes: its budget is scaled up fourfold and its demand twofold.

export const HALVED = 'all';
export const edgeOf = (full, half) => (half === HALVED ? full / 2 : half && full > 256 ? full / 2 : full);

/** For render.js. `app.presetLean` is the preset's `lean` entry. */
export const presetHalf = (app) => (app.presetLean?.halve && app.roam ? HALVED : false);

/** Main thread, once the renderer exists. */
export function leanRoam(app) {
  if (!presetHalf(app)) return;
  const R = app.roam, usage = R.pool?.usage;
  R.gain *= 2;
  // The loader weighs what banks hold against the full-size chains it sent.
  if (usage) R.pool.usage = () => usage().map((n) => n * 4);
}

/** Worker, before the governor is made. Adjusts its config B in place. */
export function leanPlan(P, B, texs) {
  // Plain texels take four times the room. What a baker asked to keep plain stays plain.
  if (P.pack) for (const t of texs) t.want ||= 'bc7';
  if (!P.halve) return;
  B.tex *= 4; B.whole *= 4; B.part = false;
  if (B.chunk > 1) B.chunk *= 4;
}

/** Main thread: reports the planner's texture figures in real megabytes again. `texCap` comes from the main thread's own config. */
export function leanStats(app, loader) {
  if (!presetHalf(app) || !loader?.stats) return;
  const stats = loader.stats;
  loader.stats = function () {
    const s = stats.apply(this, arguments), r = s?.roam;
    if (r) for (const k of ['demand', 'tex', 'peakTex']) if (typeof r[k] === 'number') r[k] = Math.round(r[k] * 2.5) / 10;
    return s;
  };
}
