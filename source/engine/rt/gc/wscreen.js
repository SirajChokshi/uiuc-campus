


const lanes = new WeakMap();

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
