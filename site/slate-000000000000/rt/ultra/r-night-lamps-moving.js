// Moving lamps for r-night-lamps, from rEnv.lights or the game link (ctx.app.envlink.lamps).
// Strengths and placements follow what src/cutover/envlink-lamps.ts sends. ?rndrive=1 feeds test lights of that kind,
// ?rndrive=20 about twenty of them.
import { smooth } from './r-night-lamps-format.js';

/** Lights shaded at once, including those fading out. */
export const MOVING = 40;
/** Cells along each side of the grid that bins moving lights, and metres per cell. */
export const BINS = 16, BIN = 16;
/** Rows of `out`: bounds, grid origin, lights, then one bit mask per cell. */
export const MASKS = 8 + MOVING * 16;
/** How much farther off a light of each kind counts when choosing which to draw. */
const RANK = { head: 1, emergency: 0.7, search: 0.5, fire: 0.8, flash: 0.8, torch: 1, other: 1.3, lamp: 1.6, tail: 2.5 };
const KINDS = ['other', 'head', 'emergency', 'tail', 'search', 'torch', 'flash', 'fire', 'lamp'];
const FULL = 360 / 10 ** 1.1; // a car's spot 10 m out, as render/headlamps.ts takes it
const FADE = 0.4; // seconds to come in or go out
// Per kind: gain, nearest distance used for falloff, reach in metres from the eye, whether it switches at once,
// and caps on irradiance at a third of its range and on range.
const TUNE = {
  other: [1, 1.5, 120, false, 1.5, 30], head: [1, 1, 120, false], tail: [1, 1, 60, false], emergency: [1, 3, 120, true, 0.8, 12],
  search: [1.5, 2, 1e4, false, 6, 200], torch: [1, 0.8, 120, false, 3, 40], flash: [1, 1.5, 1e4, true, 3, 20], fire: [1.5, 1.5, 1e4, false, 1.5, 18],
  lamp: [1, 1, 60, false, 2.5, 40],
};
/** Other cars' beams stand in for the shorter pools the game paints (vehicles/beams.ts). These beams are far
 * wider, so they grow from nothing at the darkness at which traffic switches its lamps on (vehicles/fleet.ts)
 * and reach full strength later in dusk. */
const OTHERS = { gain: 1.0, reach: 36, from: 0.35, to: 0.8 };
/** Share of other cars' beam strength at darkness `night`. */
const duskShare = (night) => Math.min(1, Math.max(0, (night - OTHERS.from) / (OTHERS.to - OTHERS.from)));
/** Strongly coloured washes stay dim, short and less saturated. */
const WASH = { most: 0.8, range: 12, grey: 0.3 };
/** Tail and brake light on the road: peak irradiance, half depth and half width in metres. */
const TAIL = { dim: 0.15, most: 0.35, deep: 0.7, wide: 1.0 };

/** `budget` lights are drawn at once; `full` draws every light offered and visits all of them everywhere. */
export function moving(app, E, Q, budget = 8, full = false) {
  const out = new Float32Array(MASKS + BINS * BINS), most = full ? Math.min(budget, 32) : 32;
  const cap = full ? MOVING : Math.min(budget + 4, 16);
  const feed = Q.get('rndrive') && Q.get('rndrive') !== '0' ? testFeed(+Q.get('rndrive') > 8) : null;
  const order = [];
  const link = () => E.link ?? app.envlink ?? null;
  const viaEnv = () => !!E.lights?.kinds && Array.isArray(E.lights.kinds);
  if (E.lights) E.lights.wanted = true;
  const held = [], byId = new Map(), byRank = (a, b) => a.rank - b.rank;
  const drop = () => { held.length = 0; byId.clear(); first = true; };
  let n = 0, frame = 0, first = true;

  const source = () => {
    if (feed) return 'feed';
    if (viaEnv() && (E.lights.count > 0 || !link()?.lamps?.count)) return 'env';
    if (link()?.lamps) return 'link';
    return E.lights?.data ? 'env' : null;
  };

  const take = (kind, id, x, y, z, range, r, g, b, decay, dx, dy, dz, cone, inner, own) => {
    if (!(range > 0) || !(r + g + b > 0) || !Number.isFinite(x + y + z)) return;
    if (app.rNight?.taken?.has(kind)) return; // drawn by the game (src/cutover/r-mapcar-lamps.ts)
    let h = null, best = 16;
    if (id !== null) h = byId.get(id) ?? null;
    else for (const q of held) {
      if (q.seen === frame || q.kind !== kind) continue;
      // Without ids, the nearest light of the same kind is the same one.
      const d = (q.x - x) ** 2 + (q.y - y) ** 2 + (q.z - z) ** 2 + (q.own === own ? 0 : 8);
      if (d < best) { best = d; h = q; }
    }
    if (!h) {
      held.push((h = { kind, id, fade: first || TUNE[kind][3] ? 1 : 0, pick: false, idle: 0, rank: 0, x, y, z, range, r, g, b, decay, dx, dy, dz, cone, inner, own, seen: frame, fx: undefined, fz: 0 }));
      if (id !== null) byId.set(id, h);
    }
    h.kind = kind; h.x = x; h.y = y; h.z = z; h.range = range; h.r = r; h.g = g; h.b = b; h.decay = decay > 0 ? decay : 2;
    h.dx = dx; h.dy = dy; h.dz = dz; h.cone = cone; h.inner = inner; h.own = own; h.seen = frame;
  };
  const list = (L, count) => {
    for (let i = 0; i < Math.min(count, most); i++) {
      const l = L[i];
      if (!l?.pos || !l.color) continue;
      const d = l.dir ?? [0, -1, 0], cone = l.cone ?? -1;
      take(TUNE[l.kind] ? l.kind : 'other', l.id ?? null, l.pos[0], l.pos[1], l.pos[2], l.range, l.color[0], l.color[1], l.color[2], l.decay ?? 2,
        d[0], d[1], d[2], cone, cone + (1 - cone) * Math.max(l.soft ?? 0, 0.001), !!l.own);
    }
  };
  const records = () => {
    const { data: D, count, stride = 16, kinds, ids } = E.lights;
    for (let i = 0; i < Math.min(count, most); i++) {
      const o = i * stride, I = D[o + 7];
      const known = (kinds ?? KINDS)[D[o + 12]] ?? 'other';
      const cone = D[o + 11] > 0 && D[o + 11] < 1 ? D[o + 11] : -1;
      take(TUNE[known] ? known : 'other', ids?.[i] ?? null, D[o], D[o + 1], D[o + 2], D[o + 3], D[o + 4] * I, D[o + 5] * I, D[o + 6] * I,
        kinds ? D[o + 14] : known === 'head' ? 1.1 : 2, D[o + 8], D[o + 9], D[o + 10], cone, Math.max(D[o + 13], cone + 0.001), kinds ? D[o + 15] > 0.5 : false);
    }
  };

  /** Heading of the car a tail lamp sits on, from its headlamp. */
  const heading = (h) => {
    let best = null, bd = 144;
    for (const q of held) {
      if (q.kind !== 'head' || q.own !== h.own) continue;
      const dx = q.x - h.x, dz = q.z - h.z, d2 = dx * dx + dz * dz, l = Math.hypot(q.dx, q.dz) || 1;
      if (d2 < 1 || d2 > bd || Math.abs(q.y - h.y) > 3) continue;
      const along = (dx * q.dx + dz * q.dz) / l, side = Math.abs(dx * q.dz - dz * q.dx) / l;
      if (along > 0 && side < 1.2) { best = q; bd = d2; }
    }
    if (best) { const l = Math.hypot(best.dx, best.dz); h.fx = best.dx / l; h.fz = best.dz / l; }
    return h.fx !== undefined;
  };

  const put = (h, f) => {
    const [gain, near, reach, , most = 1, far = 30] = TUNE[h.kind], e = f.eye;
    const away = Math.hypot(h.x - e[0], h.z - e[2]);
    let k = gain * smooth(0, 1, h.fade) * (h.own ? 1 : 1 - smooth(reach * 0.75, reach, away));
    let { x, y, z, range, r, g, b } = h, mode = 0, extra = 0, decay = h.decay;
    const l = Math.hypot(h.dx, h.dy, h.dz) || 1, top = Math.max(r, g, b);
    let dx = h.dx / l, dy = h.dy / l, dz = h.dz / l;
    if (h.kind === 'head') {
      const flat = Math.hypot(dx, dz);
      if (flat < 0.1) return;
      // The link reports the spot 1 m over the lamps, aimed 13 m ahead. Mount the beam as render/headlamps.ts does.
      const mount = Math.min(3, Math.max(1.7, (-dy / flat) * 13));
      y += 1.7 - mount;
      const run = Math.hypot(13, 1.7);
      dx = (dx / flat) * (13 / run); dz = (dz / flat) * (13 / run); dy = -1.7 / run;
      k *= Math.min(1.2, top / 10 ** h.decay / FULL) / top;
      if (h.own) { range = 75; mode = 1; } else { k *= OTHERS.gain * duskShare(E.night ?? 1); range = OTHERS.reach; mode = 2; }
    } else if (h.kind === 'tail') {
      // A small dim patch on the road right behind the bumper, whatever strength arrives.
      const sent = top / 2 ** (decay - 2);
      k *= (TAIL.dim + (TAIL.most - TAIL.dim) * smooth(4, 10, sent)) * Math.min(1, sent / 4) / top;
      mode = 3; range = 2.5; extra = TAIL.deep;
      if (heading(h)) { dx = -h.fx; dz = -h.fz; x += dx * 0.2; z += dz * 0.2; } else { dx = 1; dz = 0; extra = TAIL.wide * 0.8; }
      dy = 0;
    } else {
      // Judge every light by what it gives at a third of its range, then hold it within bounds.
      const sat = 1 - Math.min(r, g, b) / top;
      const vivid = h.kind === 'search' || h.kind === 'torch' ? 0 : h.kind === 'lamp' ? smooth(0.85, 0.97, sat) : smooth(0.6, 0.9, sat);
      const calm = h.kind === 'emergency' ? 1 : vivid;
      const grey = WASH.grey * calm, mid = (r + g + b) / 3;
      r += (mid - r) * grey; g += (mid - g) * grey; b += (mid - b) * grey;
      const was = Math.max(1, range / 3), sent = (top * gain) / was ** decay;
      const cap = most + (Math.min(most, WASH.most) - most) * calm, lim = far + (Math.min(far, WASH.range) - far) * calm;
      range = Math.min(range, lim); decay = 2;
      const at = Math.max(1, range / 3), peak = Math.max(r, g, b);
      k *= (Math.min(sent, cap) * at * at) / peak / gain;
      extra = h.kind === 'lamp' ? (at * at) / 3 : 0;
      if (calm > 0.5 && !extra) mode = 4;
    }
    // A beam's `k` undoes `top`, so judge it by the strength it gives.
    if ((mode === 2 ? k * top : k) <= 0.001 || n >= cap) return;
    const o = 8 + n * 16;
    out[o] = x; out[o + 1] = y; out[o + 2] = z; out[o + 3] = range;
    out[o + 4] = r * k; out[o + 5] = g * k; out[o + 6] = b * k; out[o + 7] = decay;
    out[o + 8] = dx; out[o + 9] = dy; out[o + 10] = dz; out[o + 11] = h.cone;
    out[o + 12] = mode; out[o + 13] = h.inner; out[o + 14] = mode === 3 ? TAIL.wide : near; out[o + 15] = extra;
    let x0 = x - range, x1 = x + range, z0 = z - range, z1 = z + range;
    const beam = mode === 1 || mode === 2;
    if (beam) { const cx = x + dx * range * 0.5, cz = z + dz * range * 0.5, m = range * 0.62; x0 = cx - m; x1 = cx + m; z0 = cz - m; z1 = cz + m; }
    if (!full) {
      const i0 = Math.max(0, Math.floor((x0 - out[4]) / BIN)), i1 = Math.min(BINS - 1, Math.floor((x1 - out[4]) / BIN));
      const j0 = Math.max(0, Math.floor((z0 - out[5]) / BIN)), j1 = Math.min(BINS - 1, Math.floor((z1 - out[5]) / BIN));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const cx = out[4] + (i + 0.5) * BIN - x, cz = out[5] + (j + 0.5) * BIN - z;
        // Nothing behind a beam is lit.
        if (beam && cx * dx + cz * dz < -12) continue;
        if (!beam && Math.hypot(Math.max(Math.abs(cx) - BIN / 2, 0), Math.max(Math.abs(cz) - BIN / 2, 0)) > range) continue;
        out[MASKS + j * BINS + i] += 1 << n;
      }
    }
    if (!n) { out[0] = x0; out[1] = z0; out[2] = x1; out[3] = z1; }
    else { out[0] = Math.min(out[0], x0); out[1] = Math.min(out[1], z0); out[2] = Math.max(out[2], x1); out[3] = Math.max(out[3], z1); }
    n++;
  };

  /** Picks the few lights that matter most. Those already shown are favoured, so the choice holds steady. */
  const choose = (f, dt) => {
    const e = f.eye, v = f.view, l = Math.hypot(v[2], v[10]) || 1, fx = -v[2] / l, fz = -v[10] / l;
    order.length = 0;
    for (const h of held) {
      h.idle = h.seen === frame ? 0 : h.idle + dt;
      // A beacon keeps its place between strobes.
      if (h.seen !== frame && !(h.kind === 'emergency' && h.pick && h.idle < 1)) { h.pick = false; continue; }
      let dx = h.x - e[0], dz = h.z - e[2];
      // What counts for a beam is the road it lights.
      if (h.kind === 'head') { const m = Math.hypot(h.dx, h.dz) || 1; dx += (h.dx / m) * 8; dz += (h.dz / m) * 8; }
      else if (h.kind === 'search') { dx += h.dx * (h.range - 12); dz += h.dz * (h.range - 12); }
      const d = Math.hypot(dx, dz), ahead = dx * fx + dz * fz;
      let r = d * RANK[h.kind] + (ahead < -10 ? 30 : 0);
      if (h.pick) r = r * 0.75 - 3;
      if (h.own && h.kind === 'head') r = -1e9;
      h.rank = r;
      order.push(h);
    }
    order.sort(byRank);
    for (let i = 0; i < order.length; i++) order[i].pick = i < budget;
  };

  // Tells the game that kinds listed in `rNight.taken` are left to it.
  if (app.rNight && !feed) app.rNight.takes = true;
  let release = null;
  return {
    out, link,
    /** Whether anything shines or is fading. */
    any: () => !!feed || held.length > 0 || (E.lights?.count ?? 0) > 0 || (link()?.lamps?.count ?? 0) > 0,
    /** Hides the beams the game paints, now that this pass draws them. */
    claim() {
      if (feed || release) return;
      if (E.owns) { E.owns.beams = true; release = () => { E.owns.beams = false; }; }
      else if (typeof link()?.claim === 'function') release = link().claim('vehicles.beams') ?? (() => {});
    },
    clear: drop,
    fill(f, snap) {
      frame++; n = 0;
      if (snap) drop();
      const s = source();
      if (s === 'feed') { const L = feed(f, E.night ?? 1); list(L, L.length); }
      else if (s === 'link') { const L = link().lamps; list(L.list, Math.min(L.count, L.list?.length ?? 0)); }
      else if (s === 'env') records();
      const dt = Math.max(0, f.dt || 0), step = dt / FADE;
      if (full) {
        first = false;
        let w = 0;
        for (const h of held) {
          const on = h.seen === frame;
          h.fade = TUNE[h.kind][3] ? (on ? 1 : 0) : on ? Math.min(1, h.fade + step) : Math.max(0, h.fade - step);
          if (on || h.fade > 0) held[w++] = h; else if (h.id !== null) byId.delete(h.id);
        }
        held.length = w;
        for (const h of held) if (h.seen === frame) put(h, f);
        for (const h of held) if (h.seen !== frame) put(h, f);
        return n;
      }
      choose(f, dt);
      out[4] = (Math.floor(f.eye[0] / BIN) - BINS / 2) * BIN; out[5] = (Math.floor(f.eye[2] / BIN) - BINS / 2) * BIN;
      out.fill(0, MASKS);
      let w = 0;
      for (const h of held) {
        const on = h.pick && (h.seen === frame || h.kind === 'emergency');
        if (first || (h.kind === 'flash' && on)) h.fade = on ? 1 : 0;
        else h.fade = on ? Math.min(1, h.fade + step) : Math.max(0, h.fade - step);
        if (h.seen === frame || h.fade > 0 || (h.kind === 'emergency' && h.idle < 1)) held[w++] = h; else if (h.id !== null) byId.delete(h.id);
      }
      held.length = w; first = false;
      for (const h of held) if (h.pick && h.seen === frame) put(h, f);
      for (const h of held) if (!h.pick && h.fade > 0 && h.kind !== 'emergency' && h.kind !== 'flash') put(h, f);
      return n;
    },
  };
}

/** Lights as the game link reports them: a few cars and a police car's strobe, or a street full of traffic. */
function testFeed(crowd) {
  let home = null, t = 0;
  const L = (id, kind, pos, color, k, range, more) => ({ id, kind, pos, color: color.map((c) => c * k), range, decay: 2, cone: -1, ...more });
  return (f, night) => {
    const e = f.eye, v = f.view;
    if (!home || Math.hypot(e[0] - home.x, e[2] - home.z) > 60) {
      const l = Math.hypot(v[2], v[10]) || 1;
      home = { x: e[0], z: e[2], y: f.car && Math.abs(f.car[1] - e[1]) < 6 && (f.car[0] || f.car[2]) ? f.car[1] : e[1] - 2, fx: -v[2] / l, fz: -v[10] / l };
    }
    t += f.dt || 0;
    const { x, y, z, fx, fz } = home, at = (a, s, h) => [x + fx * a - fz * s, y + h, z + fz * a + fx * s];
    const run = 14 + ((t * 3) % 24), ph = (t * 1.6) % 1, out = [];
    if (crowd) {
      const car = (id, a, s, way, own, brake) => {
        out.push(L(id, 'head', at(a, s, 1.7), [1, 0.88, 0.72], 360 * night, 110, { dir: [fx * way * 13, -1.7, fz * way * 13], decay: 1.1, cone: 0.825, soft: 0.9, own }));
        out.push(L(id + 1, 'tail', at(a - way * 3.8, s, 0.9), [1, 0.04, 0.03], (brake ? 10 : 4) * night, brake ? 8 : 5, { own }));
      };
      if (night > 0.2) {
        car(4, 11, 1.5, 1, true, true);
        for (let i = 0; i < 9; i++) { const way = i % 2 ? -1 : 1; car(8 + i * 4, 16 + i * 8 + ((t * 2 * way + 80) % 8), way * 2, way, false, i % 3 === 0); }
      }
      out.push(L(6, 'emergency', at(30, -4, 2), [1, 0.08, 0.06], 60, 16));
      return out;
    }
    const head = (id, a, s, way, own) => L(id, 'head', at(a, s, 1.7), [1, 0.88, 0.72], 360 * night, 110, { dir: [fx * way * 13, -1.7, fz * way * 13], decay: 1.1, cone: 0.825, soft: 0.9, own });
    if (night > 0.2) out.push(head(1, 10, 1.5, 1, true), head(2, 50 - run, -2.5, -1, false), head(3, run, 4.5, 1, false),
      L(4, 'tail', at(run - 3.8, 4.5, 0.9), [1, 0.04, 0.03], 10 * night, 8), L(6, 'tail', at(6.2, 1.5, 0.9), [1, 0.04, 0.03], 10 * night, 8, { own: true }));
    if ((ph * 8) % 1 < 0.65) { const left = ph < 0.5; out.push(L(5, 'emergency', at(26, left ? -5.4 : -4.6, 2), left ? [1, 0.08, 0.06] : [0.1, 0.3, 1], 60 * (0.25 + 0.75 * night), 16)); }
    return out;
  };
}
