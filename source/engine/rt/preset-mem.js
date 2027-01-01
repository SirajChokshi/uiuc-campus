


export const HALVED = 'all';
export const edgeOf = (full, half) => (half === HALVED ? full / 2 : half && full > 256 ? full / 2 : full);

export const presetHalf = (app) => (app.presetLean?.halve && app.roam ? HALVED : false);

export function leanRoam(app) {
  if (!presetHalf(app)) return;
  const R = app.roam, usage = R.pool?.usage;
  R.gain *= 2;
  if (usage) R.pool.usage = () => usage().map((n) => n * 4);
}

export function leanPlan(P, B, texs) {
  if (P.pack) for (const t of texs) t.want ||= 'bc7';
  if (!P.halve) return;
  B.tex *= 4; B.whole *= 4; B.part = false;
  if (B.chunk > 1) B.chunk *= 4;
}

export function leanStats(app, loader) {
  if (!presetHalf(app) || !loader?.stats) return;
  const stats = loader.stats;
  loader.stats = function () {
    const s = stats.apply(this, arguments), r = s?.roam;
    if (r) for (const k of ['demand', 'tex', 'peakTex']) if (typeof r[k] === 'number') r[k] = Math.round(r[k] * 2.5) / 10;
    return s;
  };
}
