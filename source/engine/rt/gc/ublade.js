






const NAME = 'gc-ublade';
export const WORD = 28;
const OLD = 0.55;

export const WGSL =  `
fn ubShare(foot: u32, tip: u32, at: f32) -> f32 {
  let gain = bitcast<f32>(atomicLoad(&wtArg[${WORD}u]));
  if (gain < 0.0) { return ${OLD}; }
  let w = f32(tip & 255u);
  let base = 0.5 * f32((foot & 255u) + ((foot >> 16u) & 255u));
  return mix(base, w, at) / max(w, 1.0) * gain;
}
`;

export function ublade(app, live) {
  const Q = app.Q ?? new URLSearchParams(), info = { on: false, why: '' };
  (app.gc ??= {}).ublade = info;
  const sw = app.switch(NAME, (v) => { info.on = v; info.why = v ? '' : 'switched off'; });
  if (!sw.on && !live) { info.why = 'off'; return null; }
  info.on = sw.on; info.why = sw.on ? '' : 'switched off';

  const tune = { bladeSway: 1 };
  const take = (k, v) => { if (k in tune && v !== '' && v != null && Number.isFinite(+v)) tune[k] = Math.min(4, Math.max(0, +v)); };
  for (const kv of (Q.get('up2tune') ?? '').split(',')) { const [k, v] = kv.split(':'); take(k, v); }

  const word = new Float32Array(1);
  let sent = NaN, into = null, hooked = null;
  return {
    sync(buf) {
      const U = app.up2;
      if (U?.retune && hooked !== U) {
        hooked = U;
        const r0 = U.retune;
        U.retune = (o = {}) => { for (const k in o) take(k, o[k]); return { ...r0(o), ...tune }; };
      }
      const g = sw.on ? tune.bladeSway : -1;
      if (g === sent && into === buf) return;
      sent = g; into = buf; word[0] = g;
      app.device.queue.writeBuffer(buf, WORD * 4, word);
    },
  };
}
