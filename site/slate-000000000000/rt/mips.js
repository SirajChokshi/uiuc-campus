// Keeps only the mip levels each scenery texture needs from the route. bake/mips.mjs writes the plan to <data>/mips.json.
// ?mips=0 keeps every texture at full size. ?mipsgain=x scales the demand (above 1 keeps more).
import { classOf } from './format.js';

export const SLOTS = ['color', 'normal', 'orm', 'emissive'];
const lin = (v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };

function fnv(s) { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193); return (h >>> 0).toString(36); }
/** Fingerprints that tie a plan to the route and the layer it was made for. */
export const routeSig = (w) => fnv(JSON.stringify([w.fov, w.path]));
export const layerSig = (L) => fnv(JSON.stringify([L.pack, L.textures, L.materials, L.models, L.cells], (k, v) => (k === 'objects' || k === 'iobjects' ? undefined : v)));

/** The class that holds `texels` across, never above `full`. */
export const pick = (texels, full) => Math.min(full, classOf(texels));

/** Fetches the plan, if there is one. */
export function fetchPlan(base, Q) {
  if (Q.get('mips') === '0') return null;
  return fetch(new URL('mips.json', base)).then((r) => (r.ok ? r.json() : null)).catch(() => null);
}

/** Folds a flat texture into the material's own values. Returns false where that would change the picture. */
export function fold(m, slot, v) {
  const wind = m.family === 'foliage' || m.family === 3 || (m.flags ?? 0) & (64 | 128 | 256);
  if (wind) return false;
  if (slot === 0) { const c = m.color ?? [1, 1, 1, 1]; m.color = [c[0] * lin(v[0]), c[1] * lin(v[1]), c[2] * lin(v[2]), (c[3] ?? 1) * (v[3] / 255)]; }
  else if (slot === 1) { if (Math.abs(v[0] - 127.5) > 1 || Math.abs(v[1] - 127.5) > 1) return false; }
  else if (slot === 2) {
    if (v[0] < 255) return false;
    m.rough = (m.rough ?? 0.8) * (v[1] / 255); m.metal = (m.metal ?? 0) * (v[2] / 255);
  } else { const e = m.emissive ?? [0, 0, 0]; m.emissive = [0, 1, 2].map((i) => e[i] * lin(v[i])); }
  delete m.tex[SLOTS[slot]];
  return true;
}

/**
 * Inside a game the camera swings about freely. Seconds it must stay off the route before textures are raised for
 * that view, and back on the route before detail raised for a view left behind by a settle or the opening glide goes.
 */
const STAY = 2.5, HOME = 1;

const focalOf = (f) => (f.height / 2) * f.proj[5];

/**
 * Applies the plan to app.layers once the shading is known. Each planned texture gets `mips`:
 * { cls, need, where, same }. app.mips carries what the loader needs to promote.
 */
export function applyPlan(app, engine) {
  const P = app.mipsPlan;
  if (!P || app.mips) return;
  app.mipsPlan = null;
  if (P.v !== 1 || P.route !== routeSig(app.world)) { app.mipsStale = true; console.warn('mips: the plan was made for another route; run bake/mips.mjs again'); return; }
  const Q = app.Q, bias = engine ? engine.tune.mipBias : 0;
  const k = (2 ** -bias * (+Q.get('mipsgain') || 1) * (P.gain ?? 1)) / P.focal;
  const scale = k * focalOf(app.frame);
  const st = { k, scale, focal: P.focal, reach: P.reach, turn: P.turn, cut: 0, folded: 0, stale: [] };
  for (const L of app.layers) {
    let p = P.layers[L.name];
    if (!p) continue;
    const sig = layerSig(L);
    if (p.sig !== sig && p.over?.sig === sig) p = p.over; // planned with r-mat's overlays applied
    if (p.sig !== sig) { st.stale.push(L.name); continue; }
    const gone = new Set();
    if (!engine?.config.material) for (const m of L.materials ?? []) {
      if (!m.tex) continue;
      SLOTS.forEach((s, i) => {
        const t = m.tex[s], v = p.flat?.[t];
        if (v && fold(m, i, v)) gone.add(t);
      });
    }
    for (const m of L.materials ?? []) for (const s of SLOTS) gone.delete(m.tex?.[s]);
    st.folded += gone.size;
    if (gone.size) for (const c of L.cells ?? []) if (c.tex) c.tex = c.tex.filter((t) => !gone.has(t));
    (L.textures ?? []).forEach((t, i) => {
      const e = Math.max(t.w ?? 0, t.h ?? 0);
      if (!e) return;
      const full = classOf(e), need = p.need[i] ?? 0, cls = pick(need * scale, full), same = p.same?.[i];
      t.mips = { cls: classOf(need * scale), need, where: p.where?.[i] ?? [], same };
      if (cls < full && !gone.has(i)) st.cut++;
    });
  }
  if (st.stale.length) console.warn(`mips: plan is stale for ${st.stale.join(', ')}; run bake/mips.mjs again`);
  app.mips = st;
}

/** Class the renderer's estimate should count for a texture. */
export const planned = (t, full) => (t.mips && full >= 0 ? Math.min(full, t.mips.cls) : full);

/** Watches the camera on the main thread and tells the loader when it sees more than the plan covers. */
export function watcher(app, send) {
  const M = app.mips;
  // With several texture banks a material is tied to its bank, so a live texture cannot move to another class.
  if (!M || app.renderer.texMulti) return null;
  const pts = [];
  for (const r of app.world.path) {
    const [x, y, z, w] = r.slice(4, 8), q = [r[1], r[2], r[3], -2 * (x * z + y * w), -2 * (y * z - x * w), -(1 - 2 * (x * x + y * y))], o = pts[pts.length - 1];
    if (o && Math.hypot(q[0] - o[0], q[1] - o[1], q[2] - o[2]) < M.reach / 4 && q[3] * o[3] + q[4] * o[4] + q[5] * o[5] > 0.999) continue;
    pts.push(q);
  }
  let top = M.scale, last = null;
  // Inside a game the lens narrows for a moment, as behind the title screen. Only a larger frame raises detail for
  // good there; what a narrower lens asks for goes back at the next settle.
  const lens = app.embedded ? app.frame.proj[5] : 0;
  let lent = false, owed = false, since = -1, was = false;
  // Game time, or wall time while the game stands paused behind a menu.
  let now = 0, game = -1, wall = 0;
  const clock = (f) => {
    const t = f.t ?? 0, w = performance.now() / 1000;
    if (game >= 0) now += t > game ? t - game : Math.min(1, Math.max(0, w - wall));
    game = t; wall = w;
    return now;
  };
  /** Whether the camera has kept to this side of the route's edge for `secs`. */
  const stayed = (f, away, secs) => {
    const t = clock(f);
    if (since < 0 || away !== was) { since = t; was = away; }
    return t - since >= secs;
  };
  const onRoute = (f) => {
    const [x, y, z] = f.eye, v = f.view;
    for (const p of pts) {
      const dx = p[0] - x, dy = p[1] - y, dz = p[2] - z;
      if (dx * dx + dy * dy + dz * dz < M.reach * M.reach && -(p[3] * v[2] + p[4] * v[6] + p[5] * v[10]) > M.turn) return true;
    }
    return false;
  };
  /** What to send for frame f, or null. `settle`: the caller waits for the result, so extras may go again. */
  const next = (f, settle) => {
    const focal = focalOf(f), scale = M.k * focal, [x, y, z] = f.eye, v = f.view;
    // A fixed camera that zooms in is treated like one off the route, so the extra goes away with it.
    let away = !onRoute(f) || (!!app.shot && scale > top * 1.1);
    let back = false;
    if (lens) {
      // A glide or the swing of getting into a car is over before textures raised for it arrive.
      if (app.passing) { if (!settle) return null; away = false; }
      else if (away && !settle && !stayed(f, true, STAY)) return null;
      // A game settles before it moves its camera, so that settle may still judge the view being left.
      if (away && settle) owed = true;
      if (!away && !settle) back = stayed(f, false, HOME) && owed;
      if (!away && settle) owed = false;
    }
    if (!away && lens) {
      const wide = M.k * Math.min(focal, (f.height / 2) * lens), kept = wide > top * 1.1 ? wide : top;
      const more = scale > kept * 1.1 && scale > (lent || 0) * 1.1;
      const reset = !!settle || back;
      if (back && !(last || lent)) owed = false;
      if (!more && !((last || lent) && reset)) return null;
      const want = scale > kept * 1.1 ? scale : kept;
      return { op: 'mips', scale: want, kept, at: null, reset };
    }
    if (!away) {
      // Small rises, as from dynamic resolution, are left alone.
      const more = scale > top * 1.1;
      if (!more && !(last && settle)) return null;
      return { op: 'mips', scale: more ? scale : top, at: null, reset: !!settle };
    }
    if (last && !settle && Math.hypot(x - last[0], y - last[1], z - last[2]) < 4 && -(last[3] * v[2] + last[4] * v[6] + last[5] * v[10]) > 0.95 && scale < last[6] * 1.1) return null;
    if (last && settle && Math.hypot(x - last[0], y - last[1], z - last[2]) < 0.01 && -(last[3] * v[2] + last[4] * v[6] + last[5] * v[10]) > 0.9999 && Math.abs(scale - last[6]) < 1e-6) return null;
    const tx = 1 / f.proj[0], ty = 1 / f.proj[5];
    return { op: 'mips', scale: top, zoom: scale, at: [x, y, z], dir: [-v[2], -v[6], -v[10]], cone: Math.atan(Math.hypot(tx, ty)), focal: scale * M.focal, reset: !!settle };
  };
  let seen = '';

  return {
    changed(f) {
      const k = `${f.eye[0]},${f.eye[1]},${f.eye[2]},${f.view[2]},${f.view[10]},${focalOf(f)}${lens ? Math.floor(clock(f) * 2) : ''}`;
      if (k === seen) return false;
      if (next(f, false)) return true;
      seen = k; return false;
    },
    look(f, settle) {
      const m = next(f, settle);
      if (!m) return;
      if (m.reset && !m.at) owed = false;
      top = m.kept ?? m.scale;
      if (m.kept !== undefined) lent = m.scale > m.kept ? m.scale : 0;
      last = m.at ? [...m.at, ...m.dir, m.zoom] : m.reset ? null : last;
      send(m);
    },
    /** The camera has come to rest after passing through. */
    passed() { owed = true; since = -1; seen = ''; },
  };
}
