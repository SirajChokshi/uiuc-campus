// A stand-in survey for layers whose record is stale or missing, so that first2 keeps its split plan.
// A layer borrows its own earlier record, from the survey at hand or from hangqueue-prior.js. Families that
// record doesn't know are judged by what they did elsewhere and by what their materials declare. Whatever is
// missed here is caught when geometry arrives (first2-scene.js).
import { FAMILY } from '../format.js';
import { forcedSurvey } from '../hangqueue.js';
import { PRIOR } from './hangqueue-prior.js';

const famOf = (f) => (typeof f === 'number' ? f & 255 : FAMILY[f ?? 'standard'] ?? 0);
const PASS = [['o', 1], ['c', 2], ['b', 4]];
const FADE = 32;
const UNKNOWN = 0.003; // share of the screen assumed for a family nothing is known about
const sorted = (s) => [...s].sort((a, b) => a - b);
const valid = (r) => !!r && PASS.every(([k]) => Array.isArray(r[k]));
const maskOf = (r, f) => PASS.reduce((m, [k, b]) => (r[k].includes(f) ? m | b : m), 0);
const famsOf = (r) => new Set([...r.o, ...r.c, ...r.b]);
// Earlier records keep [opaque, cutout, tris, tris, peak, peak]; remembered ones only the four shares.
const shares = (v, short) => (short ? v : [v[0] ?? 0, v[1] ?? 0, v[4] ?? 0, v[5] ?? 0]);

// Some bakers keep other numbers in `cutoff`; an alpha threshold lies within 0..1.
const cuts = (m) => m.cutoff > 0 && m.cutoff <= 1;

/** Passes a material's description points to: 1 opaque, 2 cutout, 4 blended. */
export function likely(m) {
  const f = famOf(m.family), two = (m.flags ?? 0) & 1;
  if (f === FAMILY.decal || (m.color?.[3] ?? 1) < 1) return 4;
  if (cuts(m)) return f === FAMILY.foliage ? 3 : 2;
  return two ? 3 : 1;
}

/** Passes a material declares outright. */
function declared(m) {
  const f = famOf(m.family);
  if (f === FAMILY.decal || (m.color?.[3] ?? 1) < 1) return 4;
  return cuts(m) && (m.tex?.color ?? -1) >= 0 ? 2 : 0;
}

/** The record sharing the most families with `have`; of equals the earlier one. */
function nearest(list, have) {
  let best = null, top = -1;
  for (const x of list) {
    const had = famsOf(x.r);
    let both = 0; for (const f of had) if (have.has(f)) both++;
    const score = both / (had.size + have.size - both || 1);
    if (both && score > top) { best = x; top = score; }
  }
  return best;
}

/** What each family did across `list`: Map family -> { mask, cover }. */
function everywhere(list) {
  const out = new Map();
  for (const { r, short } of list) {
    for (const f of famsOf(r)) {
      const e = out.get(f) ?? out.set(f, { mask: 0, cover: [0, 0, 0, 0] }).get(f);
      e.mask |= maskOf(r, f);
      const v = r.cover?.[f];
      if (v) shares(v, short).forEach((x, i) => { e.cover[i] = Math.max(e.cover[i], x); });
    }
  }
  return out;
}

/**
 * Returns a function (layer) -> record in the form bake/dboot-gen.mjs writes, and `note` counting where the
 * records came from.
 */
export function standIn(wide) {
  const blind = forcedSurvey() === 'blind';
  const held = (l) => (Array.isArray(l) ? l : []).filter(valid).map((r) => ({ r, short: false }));
  const kept = (l) => (blind ? [] : (l ?? []).map((r) => ({ r, short: true })));
  const all = everywhere([...Object.values(wide?.layers ?? {}).flatMap(held), ...Object.values(PRIOR).flatMap(kept)]);
  const note = { borrowed: 0, guessed: 0 };

  const of = (L) => {
    const by = new Map();
    for (const m of L.materials ?? []) {
      if (!m) continue;
      const f = famOf(m.family), e = by.get(f) ?? by.set(f, { like: 0, sure: 0, fade: false }).get(f);
      e.like |= likely(m); e.sure |= declared(m);
      if ((m.flags ?? 0) & FADE) e.fade = true;
    }
    const have = new Set(by.keys());
    const was = nearest(kept(PRIOR[L.name]), have);
    const old = nearest([...held([L.dboot]), ...held(wide?.layers?.[L.name])], have) ?? was;
    note[old ? 'borrowed' : 'guessed']++;
    const out = { o: [], c: [], b: [], f: [], cover: {} };
    for (const f of sorted(have)) {
      const e = by.get(f), seen = all.get(f);
      let mask = old ? maskOf(old.r, f) : 0, v = null;
      if (mask) {
        mask |= e.sure;
        if (old.r.cover?.[f]) v = shares(old.r.cover[f], old.short);
      } else if (old && was?.r.idle?.includes(f)) continue;
      else if (seen) {
        // Stock families turn up in every pass somewhere; there the materials decide.
        mask = f < 16 ? e.like : seen.mask | e.sure;
        v = seen.cover;
      } else {
        mask = e.like;
        v = [mask & 1 ? UNKNOWN : 0, mask & 2 ? UNKNOWN / 4 : 0, 0, 0];
      }
      for (const [k, b] of PASS) if (mask & b) out[k].push(f);
      if (mask & 1 && (e.fade || old?.r.f?.includes(f))) out.f.push(f);
      if (v) out.cover[f] = [v[0], v[1], 0, 0, v[2], v[3]];
    }
    return out;
  };
  return { of, note };
}

// ---------------------------------------------------------------- keeping shaders of usual size

/** Most specialized code one cutout or blended pipeline should hold. The usual plans stay near 100k and 122k. */
export const CUT_MOST = 125000, BLEND_MOST = 130000;
const MOST_PARTS = 4;

const union = (a, b) => { let u = 0; for (const [k, v] of a.sz) u += Math.max(v, b.sz.get(k) ?? 0); for (const [k, v] of b.sz) if (!a.sz.has(k)) u += v; return u; };
const sized = (spec, fams) => { const g = spec(fams); g.sz ??= new Map([...g.spec.bodies].map(([n, b]) => [n, b.length])); return g; };

/** The set among `sets` (specializations) that takes `f` with the least growth within `most`, or -1. */
export function cheapest(sets, f, spec, most) {
  const one = sized(spec, [f]);
  let at = -1, low = Infinity;
  sets.forEach((g, i) => {
    if (g.fams.includes(f)) { at = i; low = -1; return; }
    sized(spec, g.fams);
    const u = union(g, one);
    if (u <= most && u - g.spec.size < low) { low = u - g.spec.size; at = i; }
  });
  return at;
}

/** Shares `fams` out over at most `n` sets of about `most` code each. Returns specializations. */
export function share(fams, spec, most, n = MOST_PARTS) {
  const l = sorted(new Set(fams));
  if (!l.length) return [];
  const whole = sized(spec, l);
  if (whole.spec.size <= most || l.length === 1 || n < 2) return [whole];
  const sets = [];
  for (const f of [...l].sort((a, b) => spec([b]).spec.size - spec([a]).spec.size || a - b)) {
    let at = cheapest(sets, f, spec, most);
    if (at < 0 && sets.length >= n) at = cheapest(sets, f, spec, Infinity);
    if (at < 0) sets.push(sized(spec, [f])); else sets[at] = sized(spec, [...sets[at].fams, f]);
  }
  return sets.sort((a, b) => a.fams[0] - b.fams[0]);
}

/**
 * Fits first2's cutout sets `cut` ([{ at, g }]) to the size limit and decides where families outside them go.
 * Returns { cut, spare, table }: `spare` are sets built only once geometry needs them, `table` maps family to slot.
 */
export function placeCuts(cut, groups, spec, slots) {
  const free = new Set(Array.from({ length: slots }, (_, i) => i));
  for (const c of cut) free.delete(c.at);
  const groupAt = new Map(); groups.forEach((g, i) => g.fams.forEach((f) => groupAt.set(f, i)));
  const slotFor = (fams) => {
    const at = fams.map((f) => groupAt.get(f)).find((i) => free.has(i)) ?? [...free][0];
    free.delete(at); return at;
  };
  const out = [];
  for (const c of cut) {
    const parts = share(c.g.fams, spec, CUT_MOST, 1 + free.size);
    if (parts.length === 1) { out.push(c); continue; }
    parts.forEach((g, i) => out.push({ at: i ? slotFor(g.fams) : c.at, g }));
  }
  const table = new Int8Array(256).fill(out[0].at);
  for (const c of out) for (const f of c.g.fams) table[f] = c.at;
  const inside = new Set(out.flatMap((c) => c.g.fams));
  // The rest of a group goes together: to a set already holding some of that group, else to the set it grows
  // least, else to a set of its own.
  const room = out.map((c) => ({ at: c.at, g: sized(spec, c.g.fams) })), spare = [];
  for (const G of groups) {
    const rest = G.fams.filter((f) => !inside.has(f));
    if (!rest.length) continue;
    const R = rest.length === G.fams.length ? sized(spec, rest) : sized(spec, rest);
    let best = null, low = Infinity;
    for (const r of room) {
      const u = union(r.g, R), own = r.g.fams.some((f) => G.fams.includes(f));
      const cost = own ? -1 : u - r.g.spec.size;
      if (u <= CUT_MOST && cost < low) { low = cost; best = r; }
    }
    if (!best && free.size) {
      best = { at: slotFor(rest), g: R };
      spare.push(best); room.push(best);
    } else if (!best) best = room.reduce((a, b) => (union(a.g, R) <= union(b.g, R) ? a : b));
    for (const f of rest) table[f] = best.at;
  }
  return { cut: out.sort((a, b) => a.at - b.at), spare, table };
}
