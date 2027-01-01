// Falling rain, after the game's src/modules/render/features/rainfall.
// Near streaks, cards of distant streaks, gusts and soft slanted curtains in storms, lean with the eye's speed,
// no rain under cover, and light caught from lamps and headlights when some are supplied.
// ?rwetfall=<k> scales the number of drops, ?rwetfallgain=<k> their brightness.
import { IDLE, clamp01, cover, lum, mix, smooth } from './r-wet-core.js';
import { overPass, quads, resource, rng, usedEntries, view } from './r-wet-fall-gpu.js';
import { CURTAINS, Curtains, FALL, Motion, WRAP, carry, darkness, gust, reach, squall } from './r-wet-fall-model.js';
import { HEAD, LAMPS, fallWGSL } from './r-wet-fall-wgsl.js';

/** Quads at full rain on the high tier. */
const DROPS = 6500, CLUSTERS = 900, PER_LAMP = 110;
const CUR = (4 + HEAD) * 4, LAMP = CUR + CURTAINS * 8, SIZE = LAMP + LAMPS * 12;

/** Tileable noise: r billows, g fine grain, b broad variation. */
function noise(device) {
  const N = 128, r = rng(7), data = new Uint8Array(N * N * 4);
  const layer = (period, oct) => {
    const out = new Float32Array(N * N);
    for (let o = 0, amp = 1, P = period; o < oct; o++, amp *= 0.55, P *= 2) {
      const g = Float32Array.from({ length: P * P }, r);
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const u = (x / N) * P, v = (y / N) * P, i = u | 0, j = v | 0, a = u - i, b = v - j;
        const sa = a * a * (3 - 2 * a), sb = b * b * (3 - 2 * b), i1 = (i + 1) % P, j0 = j * P, j1 = ((j + 1) % P) * P;
        out[y * N + x] += amp * mix(mix(g[j0 + i], g[j0 + i1], sa), mix(g[j1 + i], g[j1 + i1], sa), sb);
      }
    }
    let lo = 1e9, hi = -1e9;
    for (const v of out) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    return out.map((v) => clamp01(((v - lo) / (hi - lo) - 0.5) * 1.5 + 0.5));
  };
  [layer(4, 4), layer(8, 3), layer(3, 3)].forEach((ch, k) => { for (let i = 0; i < N * N; i++) data[i * 4 + k] = ch[i] * 255; });
  const t = device.createTexture({ label: 'r-wet-fall.noise', size: [N, N], format: 'rgba8unorm', usage: 6 });
  device.queue.writeTexture({ texture: t }, data, { bytesPerRow: N * 4 }, [N, N]);
  return t.createView();
}

export async function makeFall(ctx, W, C) {
  const { device } = ctx, Q = ctx.Q ?? new URLSearchParams(), shared = ctx.shared ?? {};
  const knob = (k) => (Q.has(k) && Number.isFinite(+Q.get(k)) ? Math.max(0, +Q.get(k)) : 1);
  const amount = Math.min(3, knob('rwetfall')), gain = knob('rwetfallgain');
  const on = (p) => { try { return C ? C.is(p) : true; } catch { return true; } };

  const shelter = W.cover, cv = cover(W, 1, 0);
  // Shelter is read per drop in the vertex stage, where implicit derivatives do not exist.
  const code = fallWGSL(cv.wgsl.replace(/\btextureSample\s*\(((?:[^()]|\([^()]*\))*)\)/g, 'textureSampleLevel($1, 0.0)'));
  const L0 = device.createBindGroupLayout({ label: 'r-wet-fall', entries: [
    { binding: 0, visibility: 3, buffer: {} },
    { binding: 1, visibility: 3, texture: { sampleType: 'depth' } },
    { binding: 2, visibility: 2, texture: {} },
    { binding: 3, visibility: 2, sampler: {} },
  ] });
  const kinds = [['rwfRainVs', 'rwfRainFs'], ['rwfVeilVs', 'rwfVeilFs']];
  const U = new Float32Array(SIZE), ubuf = device.createBuffer({ label: 'r-wet-fall', size: U.byteLength, usage: 0x48 });
  const tex = noise(device), rep = device.createSampler({ magFilter: 'linear', minFilter: 'linear', addressModeU: 'repeat', addressModeV: 'repeat' });

  // Each kind keeps its own automatic layout for the shelter map, so only what it reads is bound.
  const pipes = await Promise.all(kinds.map(async ([vs, fs]) => {
    const pipe = await quads(device, `r-wet-fall.${vs}`, code, vs, fs, shelter ? 'auto' : device.createPipelineLayout({ bindGroupLayouts: [L0] }));
    const layout = shelter ? pipe.getBindGroupLayout(0) : L0;
    const mine = shelter ? usedEntries(code, 0, 0, [ubuf, true, tex, rep], [vs, fs]).map((e) => e.binding) : [0, 1, 2, 3];
    const theirs = shelter ? usedEntries(code, 1, 0, cv.resources, [vs, fs]) : [];
    return { pipe, layout, mine, theirs, g0: null, g1: theirs.length ? device.createBindGroup({ layout: pipe.getBindGroupLayout(1), entries: theirs }) : null };
  }));
  const [rainP, veilP] = pipes;

  const pass = overPass(), motion = new Motion(), curtains = new Curtains(rng(3));
  const both = { count: 0, stride: 16, data: new Float32Array(96 * 16) };
  const drift = [0, 0, 0], pick = new Int32Array(LAMPS), rank = new Float32Array(LAMPS);
  if (typeof shelter?.ground === 'function') curtains.height = (x, z) => shelter.ground(x, z);
  if (typeof shelter?.blocked === 'function') curtains.blocked = (x, z) => shelter.blocked(x, z);
  let h = 1, depth = null, t = 0, band = 0, live = false, nC = 0, nD = 0, nL = 0, veils = false, was = [0, 0], frames = 0, high = true;

  function bind(T) {
    depth = view(T.depth);
    const res = [resource(ubuf), depth, tex, rep];
    for (const p of pipes) p.g0 = device.createBindGroup({ layout: p.layout, entries: p.mine.map((binding) => ({ binding, resource: res[binding] })) });
  }
  const put = (i, a, b, c, d) => { const o = 16 + i * 4; U[o] = a; U[o + 1] = b; U[o + 2] = c; U[o + 3] = d; };

  /** Copies the game's moving lamps into the layout of rEnv.lights, ahead of any others. */
  function linked(S) {
    const M = W.link?.lamps, D = both.data;
    if (!M?.list || !M.count) return S === shared.rEnv?.lights && M?.list ? null : S;
    let n = 0;
    for (let i = 0; i < M.count && n < 32; i++) {
      const l = M.list[i];
      if (!l?.pos || !l.color || l.kind === 'tail' || l.kind === 'flash') continue;
      const o = n++ * 16, beam = !!l.dir && l.cone > 0, range = l.range > 1.5 ? l.range : 22;
      // Irradiance at a working distance, turned back into the intensity the levelling below expects.
      const irr = 1 / (beam ? 10 : Math.max(1, range / 3)) ** (l.decay ?? 2);
      D[o] = l.pos[0]; D[o + 1] = l.pos[1]; D[o + 2] = l.pos[2]; D[o + 3] = range;
      D[o + 4] = l.color[0]; D[o + 5] = l.color[1]; D[o + 6] = l.color[2]; D[o + 7] = irr * (beam ? 2 : 5);
      for (let c = 0; c < 3; c++) D[o + 8 + c] = beam ? l.dir[c] : 0;
      D[o + 11] = beam ? Math.max(l.cone, 0.9) : 0; D[o + 12] = beam ? 1 : 0;
    }
    // rEnv.lights carries the same moving lamps.
    if (S?.data && S.count && S !== shared.rEnv?.lights) {
      const st = S.stride ?? 16;
      for (let i = 0; i < S.count && n < 96; i++, n++) for (let c = 0; c < 13; c++) D[n * 16 + c] = S.data[i * st + c];
    }
    both.count = n;
    return both;
  }

  /** The nearest lamps and headlights in view, in the layout of rEnv.lights. */
  function gather(f, fx, fz) {
    const S = linked(W.lights ?? (shared.rNight?.lights?.data ? shared.rNight.lights : shared.rEnv?.lights)), D = S?.data;
    if (!D || !S.count) return 0;
    const st = S.stride ?? 16, most = high ? LAMPS : 4, e = f.eye;
    let n = 0;
    for (let i = 0; i < S.count; i++) {
      const o = i * st, dx = D[o] - e[0], dz = D[o + 2] - e[2], d = Math.hypot(dx, dz);
      if (d > 50 || dx * fx + dz * fz < -12 || !(D[o + 7] > 0)) continue;
      const k = D[o + 12] === 1 ? d - 20 : d;
      if (n === most && k >= rank[n - 1]) continue;
      let j = n < most ? n++ : n - 1;
      for (; j > 0 && rank[j - 1] > k; j--) { rank[j] = rank[j - 1]; pick[j] = pick[j - 1]; }
      rank[j] = k; pick[j] = i;
    }
    for (let i = 0; i < n; i++) {
      const o = pick[i] * st, q = LAMP + i * 12, range = D[o + 3] > 1.5 ? D[o + 3] : 22, spot = D[o + 12] === 1;
      const peak = Math.max(D[o + 4], D[o + 5], D[o + 6], 1e-6), I = peak * D[o + 7];
      // Levelled by the curve of the game's lampPower, so that no single lamp blinds.
      const g = (spot ? 1.5 : 6) * Math.min(1.2, Math.sqrt(0.32 * Math.log2(1 + I * 2.5))) * smooth(50, 40, rank[i]);
      U[q] = D[o]; U[q + 1] = D[o + 1]; U[q + 2] = D[o + 2]; U[q + 3] = spot ? Math.min(range, 45) : Math.min(Math.max(range * 0.45 + 2, 5), 12);
      for (let c = 0; c < 3; c++) { U[q + 4 + c] = (D[o + 4 + c] / peak) ** 2 * g; U[q + 8 + c] = D[o + 8 + c]; }
      U[q + 7] = spot ? 1 : 0; U[q + 11] = Math.min(0.98, Math.max(0.5, D[o + 11] || 0.9));
    }
    return n;
  }

  return {
    resize(width, height, T) { h = height; if (T?.depth) bind(T); },

    begin(f) {
      const rain = clamp01(W.rain || 0);
      // Indoors without a shelter map there is no telling where rain may fall.
      if (rain <= IDLE || (W.indoors && !shelter) || !on('fall')) {
        if (live) { live = false; curtains.clear(); motion.last.fill(NaN); }
        return;
      }
      live = true; high = on('high');
      const dt = Math.min(0.1, Math.max(0, f.dt || 0)), e = f.eye, V = f.view;
      t = (t + dt) % 3600;
      motion.step(e[0], e[1], e[2], dt);
      const g = gust(t), storm = clamp01(W.storm || 0), dark = darkness(W.night || 0);
      const wx = W.wind?.[0] || 0, wz = W.wind?.[1] || 0, ws = Math.hypot(wx, wz), ux = ws > 1e-3 ? wx / ws : 1, uz = ws > 1e-3 ? wz / ws : 0;
      const k = carry(storm, g), blow = squall(storm, dark);
      const rx = V[0], rz = V[8], rl = Math.hypot(rx, rz) || 1, fx = -V[2], fz = -V[10];
      drift[0] = (drift[0] + wx * k * dt) % WRAP; drift[1] = (drift[1] - FALL * dt) % WRAP; drift[2] = (drift[2] + wz * k * dt) % WRAP;
      const side = (ux * rx + uz * rz) / rl, slid = motion.cut ? 0 : ((e[0] - was[0]) * rx + (e[2] - was[1]) * rz) / rl;
      was[0] = e[0]; was[1] = e[2];
      band = (band + (side < 0 ? -1 : 1) * Math.max(Math.abs(side), 0.4) * (3 + ws * 0.3) * dt - (Math.abs(slid) < 5 ? slid : 0)) % 100000;

      // Drops take the sky's light, pulled part of the way toward the haze around them. After dark they catch
      // stray light from the town as well.
      const L = Math.max(lum(W.light), 1e-4), A = Math.max(lum(W.air), 1e-4);
      const base = mix(L, Math.min(Math.max(A, L * 0.7), L * 1.8), 0.5) * gain * mix(1, 1.8, dark);
      const fl = clamp01(W.flash || 0) * Math.max(L, 0.1) * 1.2;
      const tint = (i, s) => mix(W.light[i] / L, W.air[i] / A, 0.5) * base * s + fl * (0.8 + 0.1 * i);
      const ground = Number.isFinite(W.ground) ? W.ground : e[1] - 1.7;

      const share = (high ? 1 : 0.5) * amount, far = reach(rain, storm);
      nD = rain > IDLE ? Math.ceil(DROPS * share * rain * (1 + 0.3 * storm)) : 0;
      nC = rain > IDLE && far > 0.01 ? Math.ceil(CLUSTERS * share * rain) : 0;
      nL = dark > 0.001 ? gather(f, fx, fz) : 0;

      put(3, wx * k, -FALL, wz * k, Math.min(1, rain * 4));
      put(4, drift[0], drift[1], drift[2], t);
      put(5, motion.v[0], motion.v[1], motion.v[2], dark);
      put(6, ux, uz, band, blow);
      put(7, far, ground, storm, nL);
      // Unlit drops give way a little where lamps show the rain.
      put(8, tint(0, 1.25), tint(1, 1.25), tint(2, 1.25), mix(1, nL ? 0.8 : 1, dark));
      put(9, tint(0, 1.3), tint(1, 1.3), tint(2, 1.3), 0.5 * mix(1, 0.5, dark));
      put(10, tint(0, 1.0), tint(1, 1.0), tint(2, 1.0), Math.min(0.03, Math.max(0, W.fog || 0)));
      put(11, nC, nD, PER_LAMP, 0);

      curtains.ground = ground; curtains.most = high ? 1 : 0.6;
      if (motion.cut) curtains.clear();
      curtains.step(dt, e[0], e[2], fx, fz, Math.atan(1 / f.proj[0]), ux, uz, blow * Math.min(1, rain * 2));
      veils = false;
      for (let i = 0; i < CURTAINS; i++) {
        const c = curtains.list[i], o = CUR + i * 8;
        U[o] = c.x; U[o + 1] = c.y; U[o + 2] = c.z; U[o + 3] = c.width; U[o + 4] = c.height; U[o + 5] = c.alpha; U[o + 6] = c.seed;
        if (c.alpha > 0.002) veils = true;
      }
    },

    active: () => live,

    draw(enc, f, T) {
      if (!live) return;
      if (view(T.depth) !== depth) bind(T);
      // Read here: the matrices are free of jitter only after temporal anti-aliasing.
      const V = f.view, P = f.proj;
      U.set(f.viewProj, 0);
      put(0, f.eye[0], f.eye[1], f.eye[2], 2 / (P[5] * h));
      put(1, V[0], V[4], V[8], P[10]);
      put(2, V[1], V[5], V[9], P[14]);
      device.queue.writeBuffer(ubuf, 0, U, 0, LAMP + nL * 12);
      const p = pass(enc, T);
      const use = (q, n) => { p.setPipeline(q.pipe); p.setBindGroup(0, q.g0); if (q.g1) p.setBindGroup(1, q.g1); p.draw(4, n); };
      if (veils) use(veilP, CURTAINS);
      if (nD) use(rainP, nC + nD + nL * PER_LAMP);
      p.end();
      frames++;
    },

    stats: () => ({ on: live, drops: live ? nD : 0, clusters: live ? nC : 0, lamps: live ? nL : 0, curtains: veils && live, cover: !!shelter, frames }),
  };
}
