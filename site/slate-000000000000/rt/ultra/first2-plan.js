// Chooses which scenery pipelines to build, trading a little frame time for fewer heavy pipelines.
// Coverage comes from viewpoints all over the scenery (bake/dboot-gen.mjs).
import { specialize } from './ufast-wgsl.js';
import { changedIn } from './ufast-plan.js';
import { FAMILY } from '../format.js';
import { surveyKey, contentKey } from '../first2-key.js';
import { KNOWN } from './first2-known.js';
import { hangqueueOn } from '../hangqueue.js';
import { standIn } from './hangqueue-plan.js';

const ROOTS = ['surface', 'light'];
const famOf = (f) => (typeof f === 'number' ? f & 255 : FAMILY[f ?? 'standard'] ?? 0);
// Frame ms per screen for doubling a group's code. ufast's split took code from ~130k to ~40k and saved 4.4 ms
// over ~0.9 screens, about 2.2; this errs high.
const SHADE = 5;
const PER = 0.06, TOTAL = 0.12; // frame ms one merge, and all merges, may cost
const GROW = 0.25; // most a set covering over 1% of the screen may grow
const LEAST = 0.0005; // share assumed for families the survey never saw
const PEAK = 0.1; // weight of a family's share in its busiest tenth of views, so that places off the average count too

function expect(S, m) {
  const f = famOf(m.family), g = guess(m);
  if (g & 1) S.o.add(f);
  if (g & 2) S.c.add(f);
  if (g & 4) S.b.add(f);
  if ((m.flags ?? 0) & 32) S.f.add(f);
}

/** Passes a material is likely drawn in, judged from its description: 1 opaque, 2 cutout, 4 blended. */
export function guess(m) {
  const f = famOf(m.family), two = (m.flags ?? 0) & 1, clear = (m.color?.[3] ?? 1) < 1;
  if (f === FAMILY.decal || clear) return 4;
  if (two && m.cutoff !== undefined) return f === FAMILY.foliage ? 3 : 2;
  return two ? 3 : 1;
}

/**
 * What the layers draw. `exact` when every layer has a current survey, `measured` when those carry coverage.
 * `wide`: the district survey (bake/dboot-gen.mjs), or {} when there is none. Without it the route-fitted records apply.
 * `split` when the trimmed plan may be used: exact, or stood in for by hangqueue-plan.js.
 */
export function survey(layers, wide) {
  const S = { o: new Set(), c: new Set(), b: new Set(), f: new Set(), cover: [new Float64Array(256), new Float64Array(256)], tris: [new Float64Array(256), new Float64Array(256)], exact: true, measured: true, split: true };
  let stand = null;
  for (const L of layers ?? []) {
    const M = L.materials ?? [];
    if (!M.length) continue;
    const key = wide ? contentKey(L) : surveyKey(L);
    let r = wide ? [L.dboot, ...(wide.layers?.[L.name] ?? [])].find((x) => x?.key === key) : L.first2?.key === key ? L.first2 : KNOWN[key];
    if (!r && wide && hangqueueOn()) {
      stand ??= standIn(wide);
      r = stand.of(L); S.exact = false; S.stood = stand.note;
    }
    if (r) {
      for (const k of 'ocbf') for (const f of r[k]) S[k].add(f);
      if (r.missing) for (const m of M) expect(S, m);
      if (!r.cover) S.measured = false;
      else for (const [f, v] of Object.entries(r.cover)) for (const p of [0, 1]) { S.cover[p][f] += v[p] + PEAK * (v[4 + p] ?? 0); S.tris[p][f] += v[2 + p] ?? 0; }
      continue;
    }
    if (wide) {
      S.split = false;
      // Every declared family is expected somewhere, so that no place needs a pipeline that was not built.
      S.exact = S.measured = false;
      for (const m of M) expect(S, m);
      continue;
    }
    S.exact = S.measured = false;
    const solid = L.boot ? new Set(L.boot.flat()) : null;
    for (const f of L.boot?.[0] ?? []) S.o.add(f);
    for (const f of L.boot?.[1] ?? []) S.c.add(f);
    for (const f of L.bootBlend ?? []) S.b.add(f);
    for (const m of M) {
      const f = famOf(m.family);
      if ((m.flags ?? 0) & 32) S.f.add(f);
      if (!solid) { S.o.add(f); S.c.add(f); S.b.add(f); } else if (!L.bootBlend && (!solid.has(f) || f === 0 || f === 4 || f === 5)) S.b.add(f);
    }
  }
  return S;
}

/** ufast's census reweighted by measured coverage. */
export function weigh(seen, S) {
  if (!S.measured) return seen;
  let tot = 0, cov = 0;
  for (const e of seen.values()) { tot += e.w; cov += S.cover[0][e.fam] + S.cover[1][e.fam]; }
  if (!cov) return seen;
  // Half measured, half ufast's own estimate, which keeps families the sampled views happened to miss in play.
  return new Map([...seen].map(([f, e]) => [f, { ...e, w: 0.5 * e.w + (0.5 * tot * (S.cover[0][f] + S.cover[1][f])) / cov }]));
}

const list = (s) => [...s].sort((a, b) => a - b);

export function specializer(M) {
  const memo = new Map();
  const f = (fams) => {
    const l = list(new Set(fams)), k = l.join(',');
    let g = memo.get(k);
    if (!g) {
      const spec = specialize(M, ROOTS, l, null), c = changedIn(M, spec);
      memo.set(k, (g = { fams: l, spec, sz: new Map([...spec.bodies].map(([n, b]) => [n, b.length])), plainAlpha: !c.alpha, discards: c.discard }));
    }
    return g;
  };
  f.seed = (g) => memo.set(list(g.fams).join(','), { ...g, sz: g.sz ?? new Map([...g.spec.bodies].map(([n, b]) => [n, b.length])) });
  return f;
}
const union = (a, b) => { let u = 0; for (const [k, v] of a.sz) u += Math.max(v, b.sz.get(k) ?? 0); for (const [k, v] of b.sz) if (!a.sz.has(k)) u += v; return u; };

/**
 * Greedily joins sets while the frame time it costs stays small.
 * sets: [{ fams, w, g? }]. ok(joined, a, b) may veto. Returns sets with `g`, their specialization.
 */
function join(sets, spec, budget, ok = () => true) {
  let G = sets.map((s) => { const g = s.g ?? spec(s.fams); return { fams: g.fams, g, parts: [{ w: s.w, size: g.spec.size }], paid: 0 }; });
  const cost = (a, b, u) => {
    let t = 0;
    for (const p of [...a.parts, ...b.parts]) { const x = Math.max(0, u / p.size - 1); if (p.w > 0.01 && x > GROW) return Infinity; t += SHADE * p.w * x; }
    return Math.max(0, t - a.paid - b.paid);
  };
  const no = new Set();
  for (;;) {
    let best = null;
    for (let i = 0; i < G.length; i++) for (let j = i + 1; j < G.length; j++) {
      const key = `${G[i].fams}|${G[j].fams}`;
      if (no.has(key)) continue;
      const c = cost(G[i], G[j], union(G[i].g, G[j].g));
      if (c <= Math.min(PER, budget.left) && (!best || c < best.c)) best = { i, j, c, key };
    }
    if (!best) return G;
    const a = G[best.i], b = G[best.j], g = spec([...a.fams, ...b.fams]), c = cost(a, b, g.spec.size);
    if (c > Math.min(PER, budget.left) || !ok(g, a.g, b.g)) { no.add(best.key); continue; }
    budget.left -= c;
    G = G.filter((_, k) => k !== best.i && k !== best.j);
    G.push({ fams: g.fams, g, parts: [...a.parts, ...b.parts], paid: a.paid + b.paid + c });
  }
}

/**
 * groups: ufast's. Returns { groups, cut, route, cost }.
 * `groups` replaces ufast's list. With `route`, cutouts and cross-fading opaque clusters are drawn by `cut`,
 * a list of { at, g } where `at` indexes `groups` and g holds only the families drawn that way.
 */
export function arrange(M, groups, S, { route, fade, pre }) {
  const spec = specializer(M), budget = { left: TOTAL };
  for (const g of groups) spec.seed(g);
  const share = (fams, p) => Math.max(LEAST, fams.reduce((t, f) => t + S.cover[p][f], 0));
  const viaCut = (f) => S.c.has(f) || (route && fade && S.f.has(f));

  let G = groups;
  if (S.measured) {
    const sets = groups.map((g) => ({ fams: g.fams, w: share(g.fams, 0) + (route ? 0 : share(g.fams, 1)) }));
    const out = join(sets, spec, budget, (g, a, b) => route || !pre || g.plainAlpha || !(a.plainAlpha || b.plainAlpha) || !g.fams.some((f) => S.c.has(f)));
    G = out.map((s) => ({ ...s.g, w: 1 })).sort((a, b) => a.fams[0] - b.fams[0]);
  }
  if (!route) return { groups: G, cut: null, route: false, cost: TOTAL - budget.left };

  const known = new Set(G.flatMap((g) => g.fams));
  const sets = groups.map((g) => g.fams.filter((f) => viaCut(f) && known.has(f))).filter((l) => l.length).map((fams) => ({ fams, w: share(fams, 1) }));
  if (!sets.length) return { groups: G, cut: null, route: false, cost: TOTAL - budget.left };
  // Losing the depth prepass costs the heavier side more than extra code does.
  const keep = (g, a, b) => !pre || g.plainAlpha || sets.every((s) => s.w < 0.01 || !s.fams.some((f) => g.fams.includes(f)) || !spec(s.fams).plainAlpha);
  const C = S.measured ? join(sets, spec, budget, keep) : sets.map((s) => ({ fams: s.fams, g: spec(s.fams) }));
  // Each cutout set takes the slot of the group it overlaps most.
  const taken = new Set(), cut = [];
  for (const s of C.sort((a, b) => a.fams[0] - b.fams[0])) {
    const over = G.map((g, i) => (taken.has(i) ? -1 : g.fams.filter((f) => s.fams.includes(f)).length));
    const at = over.indexOf(Math.max(...over));
    taken.add(at); cut.push({ at, g: s.g });
  }
  return { groups: G, cut: cut.sort((a, b) => a.at - b.at), route: true, cost: TOTAL - budget.left };
}
