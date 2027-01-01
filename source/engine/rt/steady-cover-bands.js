
export const OFF = -1;
export const OPEN = 1e30;
const EPS = 0.5;

export function coverBands(levels, lo = 0, hi = 0) {
  if (levels.length === 1) { const l = levels[0]; return [l.ready ? [Math.min(l.near, lo), Math.max(l.far, hi)] : null]; }
  const out = levels.map(() => null);
  const real = [];
  let stands = false;
  for (let i = 0; i < levels.length; i++) {
    const l = levels[i];
    if (!l.ready) continue;
    if (l.stand) stands = true; else real.push(i);
  }
  const wide = [];
  if (levels.length > 1) for (let k = real.length - 1; k >= 0; k--) {
    const l = levels[real[k]];
    for (let j = 0; j < levels.length; j++) {
      const o = levels[j];
      if (!o.stand && o !== l && o.near >= l.near - EPS && o.far <= l.far + EPS && (o.near > l.near + EPS || o.far < l.far - EPS)) { wide.push(real.splice(k, 1)[0]); break; }
    }
  }
  if (wide.length && !real.length) real.push(...wide.splice(0));
  for (const i of wide) out[i] = [levels[i].near, levels[i].far];
  real.sort((a, b) => levels[a].near - levels[b].near || levels[a].far - levels[b].far || a - b);
  if (stands) {
    const taken = real.map((i) => [levels[i].near, levels[i].far]);
    const order = [];
    for (let i = 0; i < levels.length; i++) if (levels[i].ready && levels[i].stand) order.push(i);
    order.sort((a, b) => levels[a].near - levels[b].near || levels[a].far - levels[b].far);
    const done = [];
    for (const i of order) {
      const s = levels[i], twin = done.find((t) => t.near === s.near && t.far === s.far);
      if (twin) { out[i] = twin.cut && twin.cut.slice(); continue; }
      let a = s.near, b = s.far;
      for (const [x, y] of [...taken, ...done.filter((t) => t.cut).map((t) => t.cut)].sort((p, q) => p[0] - q[0])) {
        if (y <= a + EPS) continue;
        if (x >= b - EPS) break;
        if (x > a + EPS) { b = x; break; }
        a = Math.max(a, y);
      }
      const cut = b - a > EPS ? [a, b] : null;
      done.push({ near: s.near, far: s.far, cut });
      out[i] = cut && cut.slice();
    }
    if (!real.length) {
      const l = order.filter((i) => out[i]);
      if (!l.length) return out;
      return close(l, out, lo, hi);
    }
    for (const i of real) out[i] = [levels[i].near, levels[i].far];
    const all = [...real, ...order.filter((i) => out[i])].sort((a, b) => out[a][0] - out[b][0] || out[a][1] - out[b][1]);
    return close(all, out, lo, hi);
  }
  if (!real.length) return out;
  for (const i of real) out[i] = [levels[i].near, levels[i].far];
  return close(real, out, lo, hi);
}

function close(order, out, lo, hi) {
  let end = lo, last = -1, i = 0;
  while (i < order.length) {
    const a = out[order[i]][0], b = out[order[i]][1];
    let j = i + 1;
    while (j < order.length && Math.abs(out[order[j]][0] - a) < 0.01 && Math.abs(out[order[j]][1] - b) < 0.01) j++;
    const to = a > end ? end : a;
    for (let k = i; k < j; k++) out[order[k]][0] = to;
    if (b > end || last < 0) { end = Math.max(end, b); last = i; }
    i = j;
  }
  if (last >= 0 && hi > end) {
    const a = out[order[last]][0], b = out[order[last]][1];
    for (let k = last; k < order.length; k++) {
      const o = out[order[k]];
      if (Math.abs(o[0] - a) < 0.01 && Math.abs(o[1] - b) < 0.01) o[1] = hi;
    }
  }
  return out;
}

export function within(near, far, lo, hi, slack = 0) {
  const a = lo > 0 ? Math.max(near, lo + slack) : near, b = hi < 1e8 ? Math.min(far, hi - slack) : far;
  return b > a ? [a, b] : [OFF, OFF];
}
