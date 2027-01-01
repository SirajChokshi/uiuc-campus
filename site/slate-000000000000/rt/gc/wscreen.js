// gc-wscreen: cheaper screen-space work on foot.
//   gc-wscreen-ao    r-ao traces half of its texels each frame and gathers the rest over frames (wscreen-ao.js)
//   gc-wscreen-sway  wind-moved foliage writes motion vectors only near the eye (wscreen-sway.js)
// gc-wscreen covers both. ?off=gc-wscreen at load leaves the engine untouched. Both parts toggle live.

const lanes = new WeakMap();

/** The lane's shared state for this app, or null when it stays out. */
export function lane(app) {
  if (!app?.switch || !app.embedded) return null;
  if (lanes.has(app)) return lanes.get(app);
  const Q = app.Q ?? new URLSearchParams(), live = Q.has('gclive') && Q.get('gclive') !== '0';
  const state = { on: false, why: '' };
  app.gc = { ...app.gc, wscreen: state };
  const parts = {};
  const sync = () => {
    let any = false, built = false;
    for (const k in parts) { const p = parts[k]; built ||= p.ready; state[k] = p.why || (p.ready ? (sw.on && p.sw.on ? 'on' : 'off') : 'waiting'); any ||= p.on(); p.apply?.(); }
    state.on = any;
    if (!built) state.why = Object.entries(parts).map(([k, p]) => `${k}: ${p.why}`).join('; ') || 'nothing to apply';
    else state.why = sw.on ? '' : 'off';
  };
  const sw = app.switch('gc-wscreen', sync);
  if (!sw.on && !live) { state.why = 'off'; lanes.set(app, null); return null; }
  const L = {
    state, sync, Q,
    /** A part of the lane. Returns null when that part was switched off at load. */
    part(name) {
      const p = parts[name] = { ready: false, why: '', apply: null, sw: app.switch(`gc-wscreen-${name}`, sync), on: () => sw.on && p.sw.on && p.ready };
      p.fail = (why) => { p.ready = false; p.why = String(why?.message ?? why).slice(0, 160); sync(); return null; };
      p.ok = () => { p.ready = true; p.why = ''; sync(); };
      return !p.sw.on && !live ? p.fail('off') : p;
    },
  };
  lanes.set(app, L);
  return L;
}
