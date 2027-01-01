// Temporal anti-aliasing in place of SMAA.
//
// The world is reprojected from depth and camera motion. Where the engine offers motion vectors, people,
// vehicles and wind-moved foliage follow them. Without vectors the player's car moves with f.car, the nearest
// other vehicles with their simulation rows, and other movers (G-buffer families 6, 7 and 80-95) get no history.
//
// Cost switches: c-r-taa-all, -high (three history taps, fewer vehicles), -traffic, -boost, -regions, -spec.
//
// ctx.shared.rTemporal = { frame, jitter, prevViewProj, reset }. `jitter` is how far this frame's image is
// shifted, in pixels, x right and y down. `prevViewProj` is the unjittered matrix of the last resolved frame.
import { resolveWGSL, COPY, specWGSL, BODIES, BODY, HEAD } from './r-taa-wgsl.js';
import { cost } from './r-cost.js';
import { flowWanted, flowResolve } from './wflow2-taa.js';

const PHASES = 8, REACH = 90, LEAN_BODIES = 5;
/** Share of a pixel the jitter spans. Less than the whole keeps fine texture crisper. */
const SPREAD = 0.85;
/** How quickly a sample's weight falls with its distance from the pixel's centre. */
const FOCUS = 10;
const halton = (i, b) => { let f = 1, r = 0; for (; i > 0; i = Math.floor(i / b)) { f /= b; r += f * (i % b); } return r; };
const M = () => new Float64Array(16);

// Column-major 4x4 matrices in double precision.
function mul(a, b, o) {
  for (let c = 0; c < 16; c += 4) {
    const x = b[c], y = b[c + 1], z = b[c + 2], w = b[c + 3];
    for (let r = 0; r < 4; r++) o[c + r] = a[r] * x + a[4 + r] * y + a[8 + r] * z + a[12 + r] * w;
  }
  return o;
}
function unrigid(m, o) {
  for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) o[c * 4 + r] = m[r * 4 + c];
  for (let r = 0; r < 3; r++) o[12 + r] = -(o[r] * m[12] + o[4 + r] * m[13] + o[8 + r] * m[14]);
  o[3] = o[7] = o[11] = 0; o[15] = 1;
  return o;
}
/** Model to world. Forward is -z, turned to (-sin yaw, 0, -cos yaw). */
function yawPose(car, o) {
  const c = Math.cos(car[3]), s = Math.sin(car[3]);
  o.fill(0); o[0] = c; o[2] = -s; o[5] = 1; o[8] = s; o[10] = c; o[12] = car[0]; o[13] = car[1]; o[14] = car[2]; o[15] = 1;
  return o;
}
function rowPose(a, at, o) {
  for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) o[c * 4 + r] = a[at + r * 4 + c];
  o[3] = o[7] = o[11] = 0; o[15] = 1;
  return o;
}
function putRow(U, at, m, r) { U[at] = m[r]; U[at + 1] = m[4 + r]; U[at + 2] = m[8 + r]; U[at + 3] = m[12 + r]; }

/** Whether this host has the motion slot; older ones throw on it. */
async function hasMotion() {
  try { return !!(await import('./engine-gbuf.js')).layout([['motion']]).motion; } catch { return false; }
}

/** Half extents and centre of each vehicle slot of the simulation; zero for people. */
async function vehicleBoxes(app) {
  const file = app.world?.actors;
  if (typeof file !== 'string') return null;
  try {
    const A = await (await app.get(file)).json();
    const box = new Float32Array(A.slots.length * 6);
    A.slots.forEach((s, i) => {
      const m = A.models[s.model];
      if (m?.type !== 'vehicle' || !m.size || !m.c) return;
      box.set([m.size[0] / 2, m.size[1] / 2, m.size[2] / 2, m.c[0], m.c[1], m.c[2]], i * 6);
    });
    return box;
  } catch { return null; }
}

/**
 * Learns which stages follow this plugin's `hdr`, from the tags the host sets before each. The history may be
 * handed on directly only when nothing but a reader follows: r-post or the baseline's post.
 */
function followers(app, shade, me) {
  const F = { direct: false, arm() {} };
  const d = Object.getOwnPropertyDescriptor(app, 'tag');
  if (!shade?.end || !d || !('value' in d) || !d.configurable) return F;
  let tag = app.tag, inside = false, armed = false, seen = 0, clean = true, epoch = 0;
  Object.defineProperty(app, 'tag', {
    configurable: true, enumerable: d.enumerable,
    get: () => tag,
    set(v) {
      tag = v;
      if (!armed || v === me) return;
      seen++;
      if (v !== 'u-r-post' && v !== 'post') clean = false;
    },
  });
  const end = shade.end;
  shade.end = function (enc, f, target) {
    inside = true;
    const at = epoch;
    try { return end.call(this, enc, f, target); } finally {
      if (armed && at === epoch) F.direct = clean && seen === 1;
      inside = armed = false;
    }
  };
  const forget = () => { F.direct = false; epoch++; };
  for (const k of app.switches?.() ?? []) if (k.startsWith('u-') && k !== me) app.switch(k, forget);
  F.arm = () => { if (inside) { armed = true; seen = 0; clean = true; } };
  return F;
}

export default async (ctx) => {
  const { device, G, app } = ctx;
  const shared = ctx.shared.rTemporal = { frame: 0, jitter: [0, 0], prevViewProj: new Float32Array(16), reset: true };
  if (app.frame?.viewProj) shared.prevViewProj.set(app.frame.viewProj);

  const table = new Float32Array(PHASES * 2);
  for (let i = 0; i < PHASES; i++) { table[i * 2] = (halton(i + 1, 2) - 0.5) * SPREAD; table[i * 2 + 1] = (halton(i + 1, 3) - 0.5) * SPREAD; }
  // Mean weight 1 over the cycle, so the length of the history stays as set.
  const trust = new Float32Array(PHASES);
  let total = 0;
  for (let i = 0; i < PHASES; i++) total += (trust[i] = 2 ** (-FOCUS * (table[i * 2] ** 2 + table[i * 2 + 1] ** 2)));
  for (let i = 0; i < PHASES; i++) trust[i] *= PHASES / total;

  const C = cost(ctx, ['traffic', 'boost', 'regions', 'spec']);
  const vectors = await hasMotion();
  const flow = flowWanted(app, ctx.Q) ? (s) => flowResolve(s, ctx.up2) : (s) => s;
  const pipes = (mv) => [false, true].map((lean) => G.pass(`rtaa-${lean ? 'lean' : 'resolve'}${mv ? '-mv' : ''}`, flow(resolveWGSL(ctx.GBUF_WGSL, lean, mv)), ['rgba16float']));
  const plain = pipes(false), moved = vectors ? pipes(true) : null;
  const copy = G.pass('rtaa-copy', COPY, ['rgba16float']);
  const near = device.createSampler({});
  const boxes = await vehicleBoxes(app);
  await G.ready();

  const U = new Float32Array((HEAD + BODIES * BODY) * 4), ubuf = G.uniform(U.byteLength);
  const keepP = new Float32Array(16), keepVP = new Float32Array(16), keepI = new Float32Array(16), lastVP = new Float32Array(16);
  const V = M(), toW = M(), lastV = M(), lastP = M(), prevVP = M(), car = M(), lastCar = M(), now = M(), was = M(), a = M(), b = M(), c = M();
  const lastEye = new Float64Array(3);
  let w = 1, h = 1, D = null, L = null, DL = null, DM = null, gsw = null, B = null, hist = null, after = null, expo = null, side = 0, valid = false, jittered = false, lastT = 0, resets = 0, nb = 0, most = BODIES, track = true, on = true, tier = true;

  app.switch?.('u-' + ctx.name, () => { valid = false; });
  const follow = () => {
    const was = on, tracked = track;
    on = C.is('all'); tier = C.is('high'); track = C.is('traffic');
    most = tier ? BODIES : LEAN_BODIES; U[28] = C.is('boost') ? 1 : 0; U[30] = C.is('regions') ? 1 : 0;
    if (on !== was) { valid = false; if (!on) { shared.reset = false; shared.jitter[0] = shared.jitter[1] = 0; } }
    if (track && !tracked) stale = true;
  };
  let stale = false;
  follow(); C.watch(follow);

  const restore = (f) => {
    if (!jittered) return;
    jittered = false;
    f.proj.set(keepP); f.viewProj.set(keepVP); f.invViewProj.set(keepI);
  };

  /** Adds a body that moved from pose `from` to pose `to`. */
  function body(to, from, ex, ey, ez, cx, cy, cz) {
    const o = (HEAD + nb++ * BODY) * 4;
    // View space now -> box space.
    mul(unrigid(to, a), toW, b);
    b[12] -= cx; b[13] -= cy; b[14] -= cz;
    putRow(U, o, b, 0); putRow(U, o + 4, b, 1); putRow(U, o + 8, b, 2);
    U[o + 12] = ex; U[o + 13] = ey; U[o + 14] = ez; U[o + 15] = ex * ex + ey * ey + ez * ez;
    for (let r = 0; r < 3; r++) U[o + 16 + r] = -(b[r * 4] * b[12] + b[r * 4 + 1] * b[13] + b[r * 4 + 2] * b[14]);
    mul(a, toW, b); mul(from, b, c); mul(prevVP, c, b);
    putRow(U, o + 20, b, 0); putRow(U, o + 24, b, 1); putRow(U, o + 28, b, 3);
  }

  // Nearby vehicles.
  let src = null, srcAt = -1, F = null, I = null, past = null, pastI = null, rows = 0;
  // Box around the player's car, with room for mirrors and body roll.
  const own = new Float64Array([1.3, 1.25, 2.9, 0.85]);
  const pick = new Int32Array(BODIES), rank = new Float64Array(BODIES);
  function rowsOf() {
    const sim = app.sim;
    if (!boxes || !sim?.out || !sim.count) return 0;
    const at = sim.outOffset ?? 0;
    if (sim.out !== src || at !== srcAt || sim.count > rows) {
      src = sim.out; srcAt = at;
      const n = Math.min(sim.count, Math.floor((src.byteLength - at) / 64));
      F = new Float32Array(src, at, n * 16); I = new Uint32Array(src, at, n * 16);
      if (n > rows) { past = new Float32Array(n * 16); pastI = new Uint32Array(past.buffer); rows = n; }
      const s = I[12] * 6;
      if (s < boxes.length && boxes[s] > 0) { own[0] = boxes[s] + 0.3; own[1] = boxes[s + 1] + 0.45; own[2] = boxes[s + 2] + 0.4; own[3] = boxes[s + 4]; }
    }
    return Math.min(sim.count, F.length >> 4);
  }
  /** The player's car from f.car, with the pitch and roll its drawn body has when row 0 agrees. */
  function ownPose(f, n) {
    yawPose(f.car, car);
    if (n > 0 && Math.abs(F[3] - f.car[0]) < 0.05 && Math.abs(F[11] - f.car[2]) < 0.05 && Math.abs(F[7] - f.car[1]) < 0.05) rowPose(F, 0, car);
  }
  function traffic(f, n, reset) {
    if (!n) return;
    const room = most - nb, slots = boxes.length / 6;
    let k = 0;
    if (!reset) for (let i = 1; i < n; i++) {
      const o = i * 16, s = I[o + 12];
      if (s >= slots || boxes[s * 6] === 0 || (F[o] === 0 && F[o + 2] === 0)) continue;
      const dx = F[o + 3] - f.eye[0], dy = F[o + 7] - f.eye[1], dz = F[o + 11] - f.eye[2];
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > REACH * REACH) continue;
      const ahead = -(V[2] * dx + V[6] * dy + V[10] * dz), across = Math.abs(V[0] * dx + V[4] * dy + V[8] * dz), r = boxes[s * 6 + 2] + 1;
      if (ahead < -r || across - r > ahead / f.proj[0] + r) continue;
      const mx = F[o + 3] - past[o + 3], mz = F[o + 11] - past[o + 11];
      if (pastI[o + 12] !== s || (past[o] === 0 && past[o + 2] === 0) || mx * mx + mz * mz > 16) continue;
      // Larger on screen first.
      const q = d2 / (r * r);
      if (k === room && q >= rank[k - 1]) continue;
      let j = k < room ? k++ : k - 1;
      for (; j > 0 && rank[j - 1] > q; j--) { rank[j] = rank[j - 1]; pick[j] = pick[j - 1]; }
      rank[j] = q; pick[j] = i;
    }
    for (let j = 0; j < k; j++) {
      const o = pick[j] * 16, s = I[o + 12] * 6;
      body(rowPose(F, o, now), rowPose(past, o, was), boxes[s] + 0.15, boxes[s + 1] + 0.2, boxes[s + 2] + 0.2, boxes[s + 3], boxes[s + 4], boxes[s + 5]);
    }
    for (let i = 0; i < n * 16; i += 16) {
      const s = I[i + 12];
      if (s < slots && boxes[s * 6] !== 0) { for (let e = 0; e < 13; e++) pastI[i + e] = I[i + e]; }
      else pastI[i + 12] = 0xffffffff;
    }
  }

  return C.wrap({
    gbuffer: vectors ? ['normal', 'motion'] : 'lite',
    chain: true,
    drop: ['smaa'],
    wgsl: specWGSL(C.on('spec')),
    hooks: { surface: 'return rtaaSpec(s);' },

    resize(W, H, T) {
      w = W; h = H; valid = false; side = 0;
      expo ??= ctx.exposure ?? device.createBuffer({ size: 16, usage: 0x80 });
      after ??= followers(app, ctx.shade, 'u-' + ctx.name);
      hist = [G.tex('rtaa0', w, h, 'rgba16float'), G.tex('rtaa1', w, h, 'rgba16float')];
      const draw = ([full, lean], ...more) => [full, lean].map((P, k) => [0, 1].map((i) => G.draw(P, hist[i], [ubuf, expo, T.out, hist[1 - i], T.depth, T.gbuf[0], G.lin, k ? null : near, ...more])));
      DL = draw(plain); DM = moved && T.motion ? draw(moved, T.motion) : null;
      gsw = DM ? app.switch?.('g-motion') ?? null : null;
      // The input is free once resolved, so it takes the copy for stages that may draw into their input.
      B = [0, 1].map((i) => G.draw(copy, T.out, [hist[i]]));
      U[20] = w; U[21] = h; U[22] = 1 / w; U[23] = 1 / h;
    },

    begin(enc, f) {
      restore(f);
      if (!on) return;
      const e = f.eye, P = f.proj, dt = Math.max(0, f.dt || 0);
      for (let i = 0; i < 16; i++) V[i] = f.view[i];
      const moved = Math.hypot(e[0] - lastEye[0], e[1] - lastEye[1], e[2] - lastEye[2]);
      const turn = V[2] * lastV[2] + V[6] * lastV[6] + V[10] * lastV[10];
      const gap = f.t - lastT;
      const cut = !!app.roam?.cut; if (cut) app.roam.cut = false;
      const reset = cut || !valid || moved > 2 + 60 * dt || turn < 0.85 || gap < -1e-4 || gap > 0.5 + dt || Math.abs(P[5] - lastP[5]) > 0.2 * P[5];
      const mv = !!DM && (!gsw || gsw.on);
      const set = mv ? DM : DL; D = set[0]; L = set[1];
      const n = mv ? 0 : rowsOf();
      if (f.car && !mv) ownPose(f, n);
      if (reset) { lastV.set(V); lastP.set(P); lastCar.set(car); lastVP.set(f.viewProj); resets++; }
      shared.prevViewProj.set(lastVP);

      unrigid(V, toW);
      mul(lastP, lastV, prevVP);
      U.set(mul(prevVP, toW, a), 0);
      U[16] = P[0]; U[17] = P[5]; U[18] = P[10]; U[19] = P[14];

      nb = 0;
      if (mv) stale = true;
      else {
        if (f.car) body(car, lastCar, own[0], own[1], own[2], 0, own[3], 0);
        if (track) { traffic(f, n, reset || stale); stale = false; }
      }

      const k = (shared.frame % PHASES) * 2, jx = table[k], jy = table[k + 1];
      U[24] = jx; U[25] = jy; U[29] = trust[k >> 1]; U[26] = reset ? 1 : 0; U[27] = nb;
      device.queue.writeBuffer(ubuf, 0, U, 0, (HEAD + nb * BODY) * 4);
      shared.jitter[0] = jx; shared.jitter[1] = jy; shared.reset = reset; shared.frame++;

      lastV.set(V); lastP.set(P); lastCar.set(car); lastVP.set(f.viewProj);
      lastEye[0] = e[0]; lastEye[1] = e[1]; lastEye[2] = e[2]; lastT = f.t;
      keepP.set(P); keepVP.set(f.viewProj); keepI.set(f.invViewProj);

      // In clip space x += sx * w and y += sy * w.
      const sx = (2 * jx) / w, sy = (-2 * jy) / h, VP = f.viewProj, IV = f.invViewProj;
      P[8] -= sx; P[9] -= sy;
      for (let i = 0; i < 16; i += 4) { VP[i] += sx * VP[i + 3]; VP[i + 1] += sy * VP[i + 3]; }
      for (let i = 0; i < 4; i++) IV[12 + i] -= sx * IV[i] + sy * IV[4 + i];
      jittered = true;
    },

    hdr(enc, f) {
      if (!jittered) return undefined;
      restore(f);
      const i = side;
      G.run(enc, tier ? D[i] : L[i]);
      side ^= 1; valid = true;
      after.arm();
      if (after.direct) return hist[i].view;
      G.run(enc, B[i]);
      return undefined;
    },

    stats: () => ({ frames: shared.frame, resets, bodies: nb, direct: after?.direct ?? false, vectors: !!DM && D === DM[0] }),
  });
}
