import type { XZ } from '../../../../../core/data.ts';
import type { Lay } from './facts.ts';

export interface Field {
  ha: number; hb: number;
  fits(a: number, b: number, r: number): boolean;
}
export interface Ask {
  n: number;
  lay?: Lay;
  each?: number;
  step: number; gap: number; r: number;
  at?: XZ;
  near?: number;
  many?: boolean;
  spread?: boolean;
  rand: () => number;
}

interface Run { b: number; a0: number; a1: number; depth: number }

function runs(F: Field, r: number, step: number, da: number): Run[] {
  const db = Math.max(0.5, Math.min(1, F.hb / 12)), nb = Math.max(1, Math.floor((2 * F.hb) / db)), na = Math.max(1, Math.floor((2 * F.ha) / da));
  const A = (i: number) => -F.ha + ((i + 0.5) * 2 * F.ha) / na, B = (j: number) => -F.hb + ((j + 0.5) * 2 * F.hb) / nb;
  const ok = new Uint8Array(na * nb);
  for (let j = 0; j < nb; j++) for (let i = 0; i < na; i++) ok[j * na + i] = F.fits(A(i), B(j), r) ? 1 : 0;
  const depth = new Float32Array(na * nb);
  for (let i = 0; i < na; i++) for (let j = 0; j < nb;) {
    if (!ok[j * na + i]) { j++; continue; }
    let k = j;
    while (k < nb && ok[k * na + i]) k++;
    for (let t = j; t < k; t++) depth[t * na + i] = (Math.min(t - j, k - 1 - t) + 0.5) * ((2 * F.hb) / nb);
    j = k;
  }
  const out: Run[] = [], w = (2 * F.ha) / na;
  for (let j = 0; j < nb; j++) for (let i = 0; i < na;) {
    if (!ok[j * na + i]) { i++; continue; }
    let k = i, sum = 0;
    while (k < na && ok[j * na + k]) { sum += depth[j * na + k]; k++; }
    if ((k - i) * w >= Math.min(step, 1.5)) out.push({ b: B(j), a0: A(i), a1: A(k - 1), depth: sum / (k - i) });
    i = k;
  }
  return out;
}

function rows(F: Field, q: Ask): XZ[] {
  const { n, r, step, gap } = q, pair = q.lay === 'double' && n > 1, each = q.lay === 'gapped' ? Math.max(2, q.each ?? 4) : 0;
  const lanes = pair ? 2 : 1, off = pair ? gap / 2 : 0;
  const G: Field = pair ? { ...F, fits: (a, b, k) => F.fits(a, b - off, k) && F.fits(a, b + off, k) } : F;
  const all = runs(G, r, step, Math.max(0.5, Math.min(step / 2, 1)));
  const cols = Math.ceil(n / lanes);
  const span = (c: number) => (c - 1) * step + (each ? Math.floor((c - 1) / each) * step * 1.5 : 0);
  const room = (u: Run) => { const L = u.a1 - u.a0; return Math.floor(L / (each ? step * (1 + 1.5 / each) : step)) + 1; };
  const score = (u: Run) => {
    let s = Math.min(u.a1 - u.a0, span(cols) + step) + Math.min(u.depth, 8) * 1.5;
    if (q.near !== undefined) s -= Math.abs(u.b - q.near) * 4;
    if (q.at) s -= Math.abs(u.b - q.at[1]) * 3 + Math.max(0, u.a0 - q.at[0], q.at[0] - u.a1) * 2;
    return s;
  };
  all.sort((p, o) => score(o) - score(p));
  const fill = (most: number, apart: number, out: XZ[] = [], used: Run[] = []) => {
    for (const u of all) {
      if (out.length >= n) break;
      if (used.some((v) => Math.abs(v.b - u.b) < apart && v.a0 < u.a1 + 1 && u.a0 < v.a1 + 1)) continue;
      const c = Math.min(room(u), most, Math.ceil((n - out.length) / lanes));
      if (c < 1 || (most < cols && c < Math.min(4, most, Math.ceil((n - out.length) / lanes)))) continue;
      used.push(u);
      const L = u.a1 - u.a0, need = Math.min(L, span(c));
      const k = q.spread && c > 1 ? Math.min(3, Math.max(1, (L * 0.8) / (need || 1))) : 1, len = Math.min(L, need * k);
      const mid = Math.max(u.a0 + len / 2, Math.min(u.a1 - len / 2, q.at ? q.at[0] : (u.a0 + u.a1) / 2));
      for (let i = 0; i < c; i++) {
        const t = mid - len / 2 + (need ? (span(i + 1) / span(c)) * len : 0);
        for (let l = 0; l < lanes && out.length < n; l++) out.push([t, u.b + (pair ? (l ? off : -off) : 0)]);
      }
    }
    return out;
  };
  const apart = gap * lanes + 1.2;
  if (q.many && cols > 8) {
    const most = Math.ceil(cols / Math.min(4, Math.max(2, Math.ceil(cols / 10)))), used: Run[] = [];
    const out = fill(most, apart + 5, [], used);
    fill(most, apart, out, used);
    if (out.length >= n) return out;
  }
  return fill(cols, apart);
}

function seeds(F: Field, q: Ask, count: number, r: number, inset: number): XZ[] {
  const cand: XZ[] = [], s = Math.max(0.75, Math.sqrt((4 * F.ha * F.hb) / 500));
  for (let a = -F.ha + s / 2; a < F.ha; a += s) for (let b = -F.hb + s / 2; b < F.hb; b += s) if (F.fits(a, b, r) && (!inset || F.fits(a, b, r + inset))) cand.push([a, b]);
  if (inset && cand.length < count * 3) return seeds(F, q, count, r, inset > 1 ? inset / 2 : 0);
  const out: XZ[] = [];
  if (q.at && F.fits(q.at[0], q.at[1], r)) out.push(q.at);
  if (!cand.length) return out;
  const nearest = (g: XZ) => cand.reduce((best, c) => (Math.hypot(c[0] - g[0], c[1] - g[1]) < Math.hypot(best[0] - g[0], best[1] - g[1]) ? c : best));
  const dist = cand.map(() => Infinity);
  const take = (p: XZ) => cand.forEach((c, i) => { dist[i] = Math.min(dist[i], Math.hypot(c[0] - p[0], c[1] - p[1])); });
  if (out.length) take(out[0]);
  else {
    const p = nearest(q.at ?? (count === 1 ? [0, q.near ?? 0] : cand[Math.floor(q.rand() * cand.length)]));
    out.push(p); take(p);
  }
  const fair = Math.sqrt((cand.length * s * s) / count) * 0.9;
  while (out.length < count) {
    let bi = -1, bs = 0;
    for (let i = 0; i < cand.length; i++) {
      if (dist[i] < r * 2) continue;
      const v = Math.min(dist[i], fair) + dist[i] * 0.05 + q.rand() * fair * 0.3 - (q.near !== undefined ? Math.abs(cand[i][1] - q.near) * 0.5 : 0) + 100;
      if (v > bs) { bs = v; bi = i; }
    }
    if (bi < 0) break;
    out.push(cand[bi]); take(cand[bi]);
  }
  return out;
}

function clusters(F: Field, q: Ask): XZ[] {
  const each = Math.max(2, q.each ?? (q.n <= 8 ? q.n : 4)), groups = Math.ceil(q.n / each);
  const wide = Math.ceil(each / 2), deep = each > 2 ? 2 : 1;
  const out: XZ[] = [];
  const clear = (a: number, b: number) => out.every((p) => Math.abs(p[0] - a) >= q.step - 0.01 || Math.abs(p[1] - b) >= q.gap - 0.01);
  const fill = (c: XZ, k: number) => {
    const cells: XZ[] = [];
    for (let i = -wide - 2; i <= wide + 2; i++) for (let j = -3; j <= 3; j++) cells.push([i, j]);
    const cost = ([i, j]: XZ) => Math.abs(i + 0.5 - (wide % 2) * 0.5) / wide + Math.abs(j + (deep - 1) / 2) * 0.9;
    cells.sort((p, o) => cost(p) - cost(o));
    for (const [i, j] of cells) {
      if (k <= 0) break;
      const a = c[0] + (i + (wide % 2 ? 0 : 0.5)) * q.step, b = c[1] + (j + (deep - 1) / 2) * q.gap;
      if (F.fits(a, b, q.r) && clear(a, b)) { out.push([a, b]); k--; }
    }
  };
  const list = seeds(F, q, groups, q.r, q.near === undefined ? 2.5 : 0);
  list.forEach((c, i) => fill(c, Math.min(q.n - out.length, Math.ceil((q.n - out.length) / (list.length - i)))));
  return out;
}

function scatter(F: Field, q: Ask): XZ[] {
  const out: XZ[] = [], apart = Math.max(q.step, q.gap);
  const clear = (a: number, b: number, k: number) => out.every((p) => Math.hypot(p[0] - a, p[1] - b) >= k);
  if (q.at) out.push(q.at);
  const reach = q.at ? Math.max(6, Math.sqrt(q.n) * apart * 1.2) : 0;
  for (let t = 0; out.length < q.n && t < q.n * 40 + 40; t++) {
    const late = t > q.n * 20;
    const a = q.at && !late ? q.at[0] + (q.rand() * 2 - 1) * reach : (q.rand() * 2 - 1) * F.ha * 0.85;
    const b = q.at && !late ? q.at[1] + (q.rand() * 2 - 1) * reach : (q.rand() * 2 - 1) * F.hb * 0.8;
    if (F.fits(a, b, q.r) && clear(a, b, apart * (late ? 1 : 1.4))) out.push([a, b]);
  }
  return out;
}

export function layout(F: Field, q: Ask): XZ[] {
  if (q.n <= 0) return [];
  if (q.n === 1 && q.at) return [q.at];
  let out: XZ[];
  if (q.lay === 'cluster') out = clusters(F, q);
  else if (q.lay) {
    out = rows(F, q);
    if (out.length < q.n && q.lay === 'double') { const one = rows(F, { ...q, lay: 'row' }); if (one.length > out.length) out = one; }
  } else return scatter(F, q);
  if (out.length >= q.n) return out;
  const rest: Field = { ...F, fits: (a, b, r) => F.fits(a, b, r) && out.every((p) => Math.hypot(p[0] - a, p[1] - b) >= Math.max(q.step, q.gap)) };
  return [...out, ...scatter(rest, { ...q, n: q.n - out.length, at: undefined })];
}
