// gc-wscreen-ao: r-ao's occlusion and contact shadows traced on half of its texels each frame.
// The chain keeps r-ao's four passes. Its near pass runs unchanged on a checkerboard packed into a half-width
// target; the pass after it fills the gaps from neighbours and from reprojected history; r-ao's resolve writes
// r-ao's own factor target. r-ao's passes stay built and run whenever this path sits out, as it does while the
// camera travels further in a frame than a sprint at 30 frames a second.
// ?wscreen=a:0.4,m:0.1 sets single values.
import * as S from './wscreen-wgsl.js';
import { lane } from './wscreen.js';
import { paceKeeper, savingsOn, seedChain } from '../steady-savings-ao.js';

const H = 'rgba16float';
// a, b: weight of this frame's value on traced and filled texels. m: margin around the neighbours' range that
// history is held to. tol: depth tolerance of history. ca: weight of a new contact shadow. gain: on occlusion.
// fast: metres a frame beyond which r-ao's own passes take over.
const TUNE = { a: 0.35, b: 0.2, m: 0.15, tol: 0.04, ca: 0.4, gain: 1, fast: 0.32 };

/** Called from r-ao's setup. `near(hint)` gives r-ao's near shader beside gi. */
export function wscreenAo(ctx, { C, debug, near }) {
  const { G, device, Q, shared, app } = ctx;
  const L = lane(app), part = L?.part('ao');
  if (!part) return null;
  if (debug) return part.fail('r-ao debug view');
  if (C.low) return part.fail('r-ao in its low tier');
  if (!shared.gi) return part.fail('needs gi');
  if (shared.cars) return part.fail('cars plugin loaded');

  const t = { ...TUNE };
  for (const kv of (Q.get('wscreen') ?? '').split(',')) { const [k, v] = kv.split(':'); if (k in TUNE && v && Number.isFinite(+v)) t[k] = +v; }
  const hint = !!(shared.gi.fine || shared.gi.movers);
  const src = near(hint), tr = S.trace(src), ga = S.gather(src);
  if (!tr || !ga) return part.fail("r-ao's shader not recognised");

  const n0 = G.pending.length;
  const P = { trace: G.pass('wscreen-trace', tr, [H]), gather: G.pass('wscreen-gather', ga, [H]) };
  const jobs = G.pending.splice(n0);
  G.pending.push(Promise.all(jobs).then(() => part.ok(), (e) => { part.fail(e); console.warn('gc-wscreen-ao:', part.why); }));

  const U = new Float32Array(28), ub = G.uniform(U.byteLength);
  const last = new Float64Array(16), eye = new Float64Array(3), sun = new Float64Array(3), key = new Float32Array(32);
  let D = null, side = 0, valid = false, count = 0, seen = -9, lastT = 0, pace = 0, fast = false;
  part.apply = () => { if (!part.on()) valid = false; };
  // Frames drawn, frames that kept history, frames handed back for speed.
  const n = L.state.frames = [0, 0, 0];
  const keeper = savingsOn() ? paceKeeper(t.fast) : null;
  if (keeper) L.state.seeded = 0;

  return {
    /** In r-ao's resize, after its own draws. `V` is r-ao's variant beside gi. */
    resize(T, { z, k, prep, buf, V, full }) {
      D = null; valid = false; pace = 0; fast = false; seen = -9;
      if (!part.ready || !V?.resolve) return;
      const hw = k.w, hh = k.h, [g0, g1] = T.gbuf;
      const s = G.tex('wscreen-s', Math.ceil(hw / 2), hh, H);
      const h = [0, 1].map((i) => G.tex('wscreen-h' + i, hw, hh, H, { persist: true }));
      const at = (list) => { const l = list.slice(); l[S.SLOT] = ub; return l; };
      const trace = G.draw(P.trace, s, at([ctx.ubuf, buf, T.depth, z, T.color, g0, null]));
      D = { V, chains: [0, 1].map((i) => [prep, trace, G.draw(P.gather, h[i], at([ctx.ubuf, s, z, h[1 - i], null, null, null])), G.draw(V.resolve, k, [ctx.ubuf, buf, h[i], T.color, g0, g1])]) };
      if (keeper) D.seeds = h.map((x, i) => seedChain(G, V, full, x, D.chains[i][3]));
    },
    /** In r-ao's pre. True when this frame's factor was drawn. */
    run(enc, f, V, u) {
      if (keeper) fast = keeper.step(f, app.roam?.anchored !== false);
      if (!D || V !== D.V || !part.on() || !C.is('high') || !u[0]) { valid = false; return false; }
      const M = ctx.U, AT = ctx.AT, v = AT.view, w = AT.toWorld, e = AT.eye, s = AT.sun;
      const dt = Math.max(0, f.dt || 0), rt = shared.rTemporal;
      const moved = Math.hypot(M[e] - eye[0], M[e + 1] - eye[1], M[e + 2] - eye[2]);
      const turn = M[v + 2] * last[2] + M[v + 6] * last[6] + M[v + 10] * last[10];
      const next = f.n - seen <= 1 && f.n >= seen && !rt?.reset && moved < 2 + 60 * dt && turn > 0.85 && f.t >= lastT - 1e-4 && f.t - lastT < 0.5 + dt;
      seen = f.n; lastT = f.t;
      for (let i = 0; i < 3; i++) eye[i] = M[e + i];
      // Smoothed over most of a second, so that a swing of the camera in a turn does not count.
      if (!keeper) {
        if (next && dt > 0) pace += (moved - pace) * Math.min(1, dt * 1.5);
        fast = pace > t.fast * (fast ? 0.85 : 1);
      }
      if (fast) { n[2]++; valid = false; for (let i = 0; i < 16; i++) last[i] = M[v + i]; return false; }
      let keep = valid && next && M[s] * sun[0] + M[s + 1] * sun[1] + M[s + 2] * sun[2] > 0.995;
      // u[15], the strength of contact shadows, drifts with the sun.
      for (let i = 0; keep && i < 32; i++) if (key[i] !== u[i] && i !== 15) keep = false;
      key.set(u);
      for (let c = 0; c < 16; c += 4) for (let r = 0; r < 4; r++) U[c + r] = last[r] * M[w + c] + last[4 + r] * M[w + c + 1] + last[8 + r] * M[w + c + 2] + last[12 + r] * M[w + c + 3];
      for (let i = 0; i < 16; i++) last[i] = M[v + i];
      for (let i = 0; i < 3; i++) sun[i] = M[s + i];
      valid = true; n[0]++; if (keep) n[1]++;
      count = (count + 1) & 1023;
      U[16] = count & 1; U[17] = keep ? 1 : 0; U[18] = (count * 0.618034) % 1; U[19] = (count * 0.754878) % 1;
      U[20] = t.a; U[21] = t.b; U[22] = t.m; U[23] = t.tol; U[24] = t.ca; U[25] = t.gain;
      device.queue.writeBuffer(ub, 0, U);
      const seed = !keep && D.seeds?.[side], chain = seed || D.chains[side]; side ^= 1;
      if (seed) L.state.seeded++;
      for (let i = 0; i < chain.length; i++) G.run(enc, chain[i]);
      return true;
    },
  };
}
