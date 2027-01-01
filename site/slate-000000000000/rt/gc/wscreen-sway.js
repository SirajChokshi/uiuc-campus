// gc-wscreen-sway: while the camera moves, wind-moved foliage works out its motion vector only where the sway
// shows. Beyond that reach the resolve follows foliage through the camera's motion, as it does still scenery.
// The reach follows the frame time and the size of a pixel, so that what is left out stays a fraction of a pixel.
// With the camera at rest, where the resolve keeps a long history, every vector is kept. The motion target and
// the vectors of cars and people are untouched.
// ?wsway=<pixels> sets the sway left out; ?wsway=all leaves out every sway vector, also at rest.
import { lane } from './wscreen.js';

const BLADE = 'if (uE.mv.y > 0.5 && (s.extra & 255u) != 0u) {';
const GATE = 'if (uE.mv.y > 0.5 && any(mv.pos != p)) {';
/** Metres a second that the fastest few percent of swaying vertices move. */
const SPEED = 0.09;
const PIXELS = 0.25;
/** Pixels of a 1500-pixel-high frame that the view must move at 20 m before sway vectors are limited. */
const MOVING = 1.5;

/** Called once the motion slot has hooked the scenery and before gc-core, ufast and gc-lean wrap shader creation,
 * so that the edit lands beneath them. `eng` is the engine's uniform block. */
export function wscreenSway(app, M, eng, E) {
  const L = lane(app), part = L?.part('sway');
  if (!part) return;
  const d = app.device, asked = L.Q.get('wsway'), px = asked === 'all' ? Infinity : +asked > 0 ? +asked : PIXELS;
  const mk = d.createShaderModule;
  d.createShaderModule = function (desc) {
    const c = desc?.code;
    if (typeof c === 'string' && c.includes(GATE) && c.includes('var<uniform> F: Frame')) {
      // uE.mv.w: squared reach, 0 for none.
      return mk.call(this, { ...desc, code: c.replaceAll(GATE, 'let wsR = p - F.eye.xyz; if (uE.mv.y > 0.5 && (uE.mv.w <= 0.0 || dot(wsR, wsR) < uE.mv.w) && any(mv.pos != p)) {') });
    }
    if (typeof c === 'string' && c.includes(BLADE)) return mk.call(this, { ...desc, code: c.replace(BLADE, 'let wsR = s.pos - shU.eye.xyz; if (uE.mv.y > 0.5 && (uE.mv.w <= 0.0 || dot(wsR, wsR) < uE.mv.w) && (s.extra & 255u) != 0u) {') });
    return mk.call(this, desc);
  };
  const e0 = M.engine, w = new Float32Array(1);
  let t0 = 0, held = 0, dt = 1 / 60;
  /** Pixels that points 20 m ahead and to either side moved since the last frame. */
  const travel = (f) => {
    const V = f.view, A = M.U, k = f.height * 0.5;
    let most = 0;
    for (let i = -1; i <= 1; i++) {
      const x = i * 10, z = -20;
      // View to world: transpose of the rotation.
      const X = V[0] * (x - V[12]) + V[1] * -V[13] + V[2] * (z - V[14]), Y = V[4] * (x - V[12]) + V[5] * -V[13] + V[6] * (z - V[14]), Z = V[8] * (x - V[12]) + V[9] * -V[13] + V[10] * (z - V[14]);
      const cw = A[3] * X + A[7] * Y + A[11] * Z + A[15], pw = A[19] * X + A[23] * Y + A[27] * Z + A[31];
      if (cw <= 0 || pw <= 0) return Infinity;
      const dx = (A[0] * X + A[4] * Y + A[8] * Z + A[12]) / cw - (A[16] * X + A[20] * Y + A[24] * Z + A[28]) / pw;
      const dy = (A[1] * X + A[5] * Y + A[9] * Z + A[13]) / cw - (A[17] * X + A[21] * Y + A[25] * Z + A[29]) / pw;
      most = Math.max(most, Math.hypot(dx * f.width * 0.5, dy * k));
    }
    return most;
  };
  M.engine = (cut) => {
    e0(cut);
    const f = app.frame, t = E.tune.time ?? f.t;
    if (t > t0) dt = Math.min(0.1, Math.max(1 / 240, t - t0));
    t0 = t;
    // Distance at which SPEED * dt spans `px` pixels.
    const reach = Math.max(4, (SPEED * dt * f.proj[5] * f.height * 0.5) / px);
    // Held for a few frames, so that an uneven pace does not switch back and forth.
    held = !cut && travel(f) > MOVING * f.height / 1500 ? 8 : Math.max(0, held - 1);
    w[0] = !part.on() ? 0 : px === Infinity ? 1e-6 : held ? reach * reach : 0;
    const il = E.ileaf?.sway; if (il > 0 && part.on()) w[0] = w[0] > 0 ? Math.min(w[0], il * il) : il * il;
    app.device.queue.writeBuffer(eng, 48 + 140, w);
    L.state.reach = Math.round(reach);
  };
  part.ok();
}
