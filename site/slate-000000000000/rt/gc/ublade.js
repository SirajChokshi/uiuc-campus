// gc-ublade: grass blades drawn by gc-wturf carry the motion their own wind weights give them.
//
// wturf writes one motion vector per blade and took it as 0.55 of the tip's sway, which holds only where the foot
// of the blade stands still. Baked lawn blades move whole: foot and tip share one weight. Their vectors came out
// 45% short, so few crossed the speed at which gc-up2 stops treating turf as resting (`turfSway`), and the rest
// read history between texels through a bilinear tap on every frame. Grass at rest went soft.
//
// Here the sway is blended from the weights of all three corners at the point where the blade is lit.
//
//   gc-ublade                    ?off=gc-ublade at load leaves wturf as it was. Toggles live under ?gclive=1.
//   ?up2tune=bladeSway:1         gain on the sway in the vector (0-4); 0 leaves the camera's motion alone.
//                                app.up2.retune({ bladeSway }) changes it live.

const NAME = 'gc-ublade';
/** Word of wturf's work buffer that holds the gain; negative keeps wturf's fixed share. */
export const WORD = 28;
const OLD = 0.55;

/** Share of the tip's sway at `at` of the way from the foot to the tip. `foot` packs the extras of both foot corners. */
export const WGSL = /* wgsl */`
fn ubShare(foot: u32, tip: u32, at: f32) -> f32 {
  let gain = bitcast<f32>(atomicLoad(&wtArg[${WORD}u]));
  if (gain < 0.0) { return ${OLD}; }
  let w = f32(tip & 255u);
  let base = 0.5 * f32((foot & 255u) + ((foot >> 16u) & 255u));
  return mix(base, w, at) / max(w, 1.0) * gain;
}
`;

/** Returns null when off at load. */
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
    /** Before wturf's compute pass. */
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
