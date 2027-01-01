


const area = (r) => Math.max(0, r[2] - r[0]) * Math.max(0, r[3] - r[1]);

export function giShown(K, ready) {
  const run = new Int32Array(K);
  let shown = null, ex = 0, ez = 0;
  const whole = (r) => {
    for (let j = r[1]; j < r[3]; j++) for (let i = r[0]; i < r[2]; i++) if (!ready(i, j)) return false;
    return true;
  };
  const holds = (r, i, j) => i >= r[0] && j >= r[1] && i < r[2] && j < r[3];
  const pick = (wi, wj, keep) => {
    let best = [wi, wj, wi, wj], top = -Infinity;
    run.fill(0);
    for (let j = wj; j < wj + K; j++) {
      for (let i = 0; i < K; i++) run[i] = ready(wi + i, j) ? run[i] + 1 : 0;
      for (let i = 0; i < K; i++) for (let k = i, h = run[i]; k < K && (h = Math.min(h, run[k])) > 0; k++) {
        const i0 = wi + i, j0 = j + 1 - h, i1 = wi + k + 1, j1 = j + 1;
        if (keep && (i0 > keep[0] || j0 > keep[1] || i1 < keep[2] || j1 < keep[3])) continue;
        const room = Math.min(ex - i0, i1 - ex, ez - j0, j1 - ez);
        const score = Math.round(room * 1e3) * 1e4 + h * (k - i + 1);
        if (score > top) { top = score; best = [i0, j0, i1, j1]; }
      }
    }
    return best;
  };
  return {
    at(x, z) { ex = x; ez = z; },
    rect(wi, wj) {
      const win = [wi, wj, wi + K, wj + K];
      if (whole(win)) return (shown = win);
      let keep = shown && [Math.max(shown[0], wi), Math.max(shown[1], wj), Math.min(shown[2], wi + K), Math.min(shown[3], wj + K)];
      if (keep && (!area(keep) || !whole(keep))) keep = null;
      const i = Math.min(wi + K - 1, Math.max(wi, Math.floor(ex))), j = Math.min(wj + K - 1, Math.max(wj, Math.floor(ez)));
      const r = pick(wi, wj, keep);
      return (shown = keep && !holds(r, i, j) && ready(i, j) ? pick(wi, wj, null) : r);
    },
  };
}
