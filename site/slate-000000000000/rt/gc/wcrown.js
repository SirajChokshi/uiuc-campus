// gc-wcrown: less tree geometry drawn for the same picture.
//   gc-wcrown-geo    tree clusters regrouped so that each holds neighbouring leaves (wcrown-geo.js); set at load
//   gc-wcrown-fade   levels cross-fade over a fixed time instead of a fixed span of distance (wcrown-cull.js)
//   gc-wcrown-order  cutout depth bins cover the distances foliage is drawn at (wcrown-cull.js)
// ?off=gc-wcrown at load leaves the engine untouched. ?gclive=1 toggles fade and order live; regrouped clusters
// draw the same triangles and stay.
// ?wcrown=fast brings tree level switches 20% nearer; ?wcrownlod=K sets that scale. ?wcrownfade=S sets the fade time.
import { kinds } from './wcrown-geo.js';
import { cullWGSL, knobs, STATE_WORDS, FADE, ORDER } from './wcrown-cull.js';

const FAST = 1.25, SECS = 0.4;

/** Called by the renderer before it sizes its counters or builds culling. */
export function wcrown(app, E) {
  const Q = app.Q ?? new URLSearchParams();
  if (!app.switch || !app.embedded || E.wcrown) return;
  const live = Q.has('gclive') && Q.get('gclive') !== '0';
  const state = { on: false, why: '' };
  (app.gc ??= {}).wcrown = state;
  let sync = () => {};
  const sw = app.switch('gc-wcrown', () => sync());
  const no = (why) => { state.why = why; };
  if (!sw.on && !live) return no('off');
  const cfg = E.config;
  if (cfg.views) return no('extra views');
  const table = (app.layers ?? []).map((L) => kinds(L.materials ?? []));
  if (!table.some(Boolean)) return no('no tree crowns in the layers');

  const part = Object.fromEntries(['geo', 'fade', 'order'].map((k) => [k, app.switch(`gc-wcrown-${k}`)]));
  const is = (k) => sw.on && part[k].on, built = (k) => live || part[k].on;
  const notes = (state.notes = {}), info = (state.info = { geo: false, fade: false, order: false });
  const note = (k, e) => { if (!notes[k]) { notes[k] = String(e?.message ?? e).slice(0, 200); console.warn(`gc-wcrown ${k}: ${notes[k]}`); } };
  const num = (k, d, lo, hi) => Math.min(hi, Math.max(lo, +(Q.get(k) ?? d) || d));
  const lod = num('wcrownlod', Q.get('wcrown') === 'fast' ? FAST : 1, 1, 3), secs = num('wcrownfade', SECS, 0.1, 2);
  if (lod !== 1) info.lod = lod;

  if (part.geo.on) {
    // [first model, end, kinds] per layer, models numbered as the loader numbers them.
    let at0 = 0; app.wcrownGeo = [];
    (app.layers ?? []).forEach((L, i) => { const n = L.models?.length ?? 0; if (table[i]) app.wcrownGeo.push([at0, at0 + n, table[i]]); at0 += n; });
    info.geo = true;
  }
  const fade = built('fade') && !!cfg.fade, order = built('order');

  const cull0 = E.cull, knobs0 = E.knobs;
  // Fade records follow ufast's draw arguments in the counter buffer, past what culling clears.
  let at = -1;
  E.wcrown = true;
  if (fade && E.fast?.words) {
    const words0 = E.fast.words;
    E.fast.words = (size, n) => { const w = words0(size, n); at = size + w; return w + STATE_WORDS; };
  } else if (fade) note('fade', 'needs ufast');

  if (fade || order || lod !== 1) {
    E.cull = (src) => {
      const out = cull0(src);
      try {
        const r = cullWGSL(out, { at, order, lod: lod !== 1 });
        info.fade = at >= 0; info.order = order;
        return r;
      } catch (e) { note('cull', e); return out; }
    };
  }
  sync = () => {
    const any = info.geo || info.fade || info.order || (lod !== 1 && !notes.cull);
    state.on = sw.on && any;
    state.why = any ? '' : Object.values(notes)[0] ?? 'nothing to apply';
  };

  let frame = 0, lx = NaN, lz = NaN, vx = 0, vz = 0, told = false;
  E.knobs = (cu, i, f, cap) => {
    knobs0(cu, i, f, cap);
    if (!told) { told = true; sync(); }
    if (cap) { knobs(cu, i, 0, 0, 0, 1, 0, 0, secs); return; }
    const dt = Math.min(Math.max(f.dt || 0, 0), 0.1), x = f.eye[0], z = f.eye[2];
    if (!(Math.hypot(x - lx, z - lz) < 2 + 80 * dt)) { vx = vz = 0; frame += 2; lx = x; lz = z; }
    else if (dt > 0) { const a = 1 - Math.exp(-dt / 0.15); vx += ((x - lx) / dt - vx) * a; vz += ((z - lz) / dt - vz) * a; lx = x; lz = z; }
    frame = (frame + 1) & 0xffff;
    const flags = (is('fade') ? FADE : 0) | (is('order') ? ORDER : 0);
    knobs(cu, i, flags, 65536 + frame, dt / secs, sw.on ? lod : 1, vx, vz, secs);
  };
}
