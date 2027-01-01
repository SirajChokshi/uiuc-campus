// r-env-sky: the sky for any hour and weather. Load right after r-sky; needs r-env and r-sky.
// Physical air from the game's atmosphere model, r-sky's photographed clouds relit at run time, sun, moon, stars
// and cloud decks. It also keeps r-sky's environment cube and air table in step. At 15:45 clear it does nothing.
import { smooth, lum, solve, state, HOME, PRESETS } from './r-env-model.js';
import { META as T, TABLES, DECK } from './r-env-sky-data.js';
import { haze } from './r-env-sky-haze.js';
import { refWGSL, broadWGSL, domeWGSL, cubeWGSL, airWGSL } from './r-env-sky-wgsl.js';

/** Mean radiance of the clear sky at 15:45, and the cloud light that matches r-sky's bake there. */
/** With the restrained daylight grade (r-daygrade): the same for the hours its own sky gives way. */
const CALM = { clear: 0.24, lit: 0.8, shade: 0.32, grade: 0.65, deep: 0.8 };
const LOOK0 = { clear: 0.15, lit: 0.85, shade: 0.24, grade: 0.75, deep: 1.0, env: 1.0, air: 0.75, deck: 1 };
/** Sun heights over which the graded day sky takes over. */
const DAY = [10, 22];
/** Glow of a low sun in the sky, and how much brighter twilight is. */
const GLOW = { level: 0.17, pale: 0.4, twilight: 1.6 };
/** Degrees of sun travel over which the baked sky gives way. */
const FADE = [0.3, 6];

const bytes = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
/** The packed rgb tables as rgba half floats. */
async function tables() {
  const b = new Uint8Array(await new Response(new Blob([bytes(TABLES)]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
  const n = b.length >> 1, o = new Uint16Array((n / 3) * 4).fill(0x3c00);
  for (let i = 0, k = 0; i < n; i += 3, k += 4) for (let c = 0; c < 3; c++) o[k + c] = (b[i + c] << 8) | b[n + i + c];
  return o;
}
const curve = (pts) => (d) => {
  if (d <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) if (d <= pts[i][0]) { const [x0, y0] = pts[i - 1], [x1, y1] = pts[i]; return y0 * (y1 / y0) ** ((d - x0) / (x1 - x0)); }
  return pts[pts.length - 1][1];
};
// Brightness of the seen sky and of lit cloud over the sun's height, after features/sky/light.ts.
const SEEN = curve([[-16, 0.01], [-12, 0.03], [-9, 0.07], [-6, 0.16], [-4, 0.25], [-2, 0.36], [0, 0.46], [4, 0.6], [10, 0.78], [25, 0.97], [30, 1], [50, 1.08]]);
const LIT = curve([[-6, 0.02], [-4, 0.06], [-2, 0.18], [0, 0.3], [3, 0.34], [8, 0.42], [14, 0.72], [30, 1], [50, 1.05]]);
const WARM = [[-5, [1, 0.4, 0.45]], [-2, [1, 0.36, 0.22]], [1, [1, 0.38, 0.12]], [4, [1, 0.38, 0.1]], [8, [1, 0.4, 0.11]], [13, [1, 0.74, 0.46]], [22, [1, 0.93, 0.84]], [30, [1, 0.97, 0.92]], [40, [1, 0.99, 0.97]]];
function warm(deg, o) {
  let i = 1; while (i < WARM.length - 1 && deg > WARM[i][0]) i++;
  const [a, ca] = WARM[i - 1], [b, cb] = WARM[i], t = Math.min(1, Math.max(0, (deg - a) / (b - a)));
  for (let k = 0; k < 3; k++) o[k] = ca[k] + (cb[k] - ca[k]) * t;
  const l = lum(o); for (let k = 0; k < 3; k++) o[k] /= l;
  return o;
}

export default async (ctx) => {
  const { device: d, G, COMMON } = ctx, E = ctx.shared.rEnv, src = ctx.shared.rSky?.source;
  if (!E || !src) return null;
  let tab, img = null;
  try {
    tab = await tables();
    if (DECK) img = await createImageBitmap(new Blob([bytes(DECK)], { type: 'image/jpeg' }), { colorSpaceConversion: 'none' });
  } catch (e) { console.warn('r-env-sky: unreadable tables', e?.message ?? e); return null; }
  const M = src.meta, low = !M.pano && src.size[1] !== M.h, K = T.keys;
  // r-daygrade marks the panorama it cleaned. Loaded here because only builds carrying that grade have the module.
  let day = null;
  if (M.day) {
    const at = './r-daygrade' + '-sky.js';
    try { const G2 = await import(/* @vite-ignore */ at); day = G2.daySkyWGSL?.(M) ?? null; M.split = G2.daySplitWGSL?.(M) ?? null; } catch (e) { console.warn('r-env-sky: no daylight grade to match', e?.message ?? e); }
  }
  const graded = !!day, LOOK = day ? { ...LOOK0, ...CALM } : LOOK0;

  const tabT = G.upload('renv.tab', T.w, T.h * K.length, 'rgba16float', tab);
  let deckT;
  if (img) {
    deckT = d.createTexture({ label: 'renv.deck', size: [img.width, img.height], format: 'rgba8unorm', usage: 0x16 });
    d.queue.copyExternalImageToTexture({ source: img }, { texture: deckT }, [img.width, img.height]);
    G.bytes += img.width * img.height * 4; img.close(); deckT = deckT.createView();
  } else deckT = G.upload('renv.deck', 1, 1, 'rgba8unorm', new Uint8Array([128, 128, 128, 255])).view;
  // A prepared cloud matte takes the place of the map that split clouds do not need.
  const matte = M.split ? M.matte : null;
  const ref = matte ? G.upload('renv.ref', matte.w, matte.h, 'rgba8unorm', matte.data) : G.tex('renv.ref', 32, 32, 'rgba16float', { keep: true }), broad = G.tex('renv.broad', 256, 64, 'rgba16float', { keep: true });
  if (matte) matte.data = null;
  const U = new Float32Array(88), ubuf = G.uniform(U.byteLength);
  const refP = G.pass('renv-ref', refWGSL(M, low), ['rgba16float']), broadP = G.pass('renv-broad', broadWGSL(M, low), ['rgba16float']);
  const over = { color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha' }, alpha: { srcFactor: 'zero', dstFactor: 'one' } };
  const night = E.rnOpen?.patch ?? String;
  const domeP = G.pass('renv-sky', night(domeWGSL(COMMON, M, low, day)), [{ format: 'rgba16float', blend: over }],
    { vertex: { entryPoint: 'vsFar' }, depthStencil: { format: 'depth32float', depthWriteEnabled: false, depthCompare: 'less-equal' } });
  const cubeP = G.compute('renv-cube', night(cubeWGSL(M, low))), airP = G.compute('renv-air', night(airWGSL(M, low)));
  const air = haze(ctx);
  await G.ready();

  const slice = (deg) => { let i = 0; while (i < K.length - 2 && deg > K[i + 1].deg) i++; return i + Math.min(1, Math.max(0, (deg - K[i].deg) / (K[i + 1].deg - K[i].deg))); };
  const meanAt = (s, o) => { const i = Math.min(K.length - 2, Math.floor(s)), f = s - i; for (let k = 0; k < 3; k++) o[k] = K[i].mean[k] + (K[i + 1].mean[k] - K[i].mean[k]) * f; return o; };
  
  const c3 = [0, 0, 0], m3 = [0, 0, 0], seen = [0, 0, 0], deck = [0, 0, 0];
  const put = (r, a, w, k = 1) => { const o = r * 4; U[o] = a[0] * k; U[o + 1] = a[1] * k; U[o + 2] = a[2] * k; U[o + 3] = w; };
  const put4 = (r, x, y, z, w) => { const o = r * 4; U[o] = x; U[o + 1] = y; U[o + 2] = z; U[o + 3] = w; };
  let share = 0, drift = 0;

  const home = { key: 0, tint: [1, 1, 1], cloud: [1, 1, 1] };
  function fill(E = ctx.shared.rEnv) {
    const deg = E.sunElev, S = E.sunDir, Mo = E.moonDir, H = E.home.dir;
    const away = (Math.acos(Math.min(1, S[0] * H[0] + S[1] * H[1] + S[2] * H[2])) * 180) / Math.PI;
    const extra = 0.8 * smooth(0.42, 0.75, E.cloud), thick = smooth(0.004, 0.02, E.fogDensity);
    const cover = Math.max(E.deck, smooth(0.7, 0.95, E.cloud) * 0.5);
    share = E.live ? Math.max(smooth(FADE[0], FADE[1], away), smooth(0.4, 0.5, E.cloud), smooth(0.4, 0.3, E.cloud), smooth(0, 0.1, E.gloom), smooth(0.05, 0.3, E.fog), smooth(0, 0.2, E.snowCover)) : 0;
    put(0, S, share);
    const dark = smooth(-0.05, -0.22, S[1]), moonUp = smooth(-0.02, 0.15, Mo[1]);
    put(1, Mo, (0.25 + 2.2 * smooth(0.1, -0.15, S[1])) * moonUp * (1 - E.deck));

    const twi = smooth(1, -4, deg) * smooth(-14, -8, deg);
    const s = slice(deg), day = SEEN(deg) * smooth(-17, -11, deg) * (1 + (GLOW.twilight - 1) * twi), lvl = LOOK.clear * day;
    meanAt(s, m3);
    put4(2, s, K.length, 0, 0);
    // Deepen as r-sky does; twilight keeps its own colour.
    const lowSun = smooth(18, 6, deg) * smooth(-8, -1, deg), deep = LOOK.deep;
    for (let k = 0; k < 3; k++) c3[k] = Math.max(0.05, 1 + (m3[k] - 1) * deep) / m3[k];
    put(3, c3, LOOK.grade + 0.1 * smooth(20, 5, deg), lvl);

    const moonLit = smooth(-4, -8, deg), lit = LIT(deg) * smooth(-7, -4, deg) * (0.35 + 0.65 * E.direct);
    warm(deg, c3);
    const ml = 0.004 * moonUp * dark;
    put4(4, c3[0] * lit * LOOK.lit + ml * 0.7, c3[1] * lit * LOOK.lit + ml * 0.82, c3[2] * lit * LOOK.lit + ml, extra);
    // Bases under a low sun are darker and cooler.
    const sh = LOOK.shade * day * (1 - 0.25 * extra) * (1 - 0.4 * lowSun), cool = 0.45 + 0.25 * lowSun;
    put4(5, (1 + (m3[0] - 1) * cool) * sh + 0.009 * dark, (1 + (m3[1] - 1) * cool) * sh + 0.0105 * dark, (1 + (m3[2] - 1) * cool) * sh + 0.015 * dark, smooth(0.05, 0.4, E.cloud));
    warm(Math.min(deg, 6) - 1, c3);
    put(17, c3, Math.max(0.3 * smooth(14, 2, deg), smooth(2, -5, deg)), lowSun * smooth(-8, 1, deg) * 0.3 * (0.4 + 0.6 * day));
    const late = smooth(0.02, -0.2, S[1]);
    put4(6, 0.008 * late, 0.012 * late, 0.024 * late, smooth(-0.1, -0.22, S[1]) * 0.25);
    put4(7, 0.04 * late, 0.036 * late, 0.042 * late, 0.5 + 0.1 * lowSun);

    const kl = lum(E.keyColor), vis = E.moon ? 0 : smooth(-1.5, 0.5, deg);
    warm(deg + 1, c3);
    put(8, c3, vis > 0 ? 1 : 0, vis * (20 + 14 * kl));

    // The deck shares its level with the haze r-wet lays over it.
    const heavy = smooth(0.4, 1, E.gloom), g = (E.deckColor[1] / 0.99) * LOOK.deck;
    for (let k = 0; k < 3; k++) deck[k] = E.deckColor[k] * LOOK.deck;
    put(9, deck, cover);
    warm(deg, c3);
    put(10, c3, 1.2 + 0.8 * E.gloom + 0.4 * E.storm, g * 0.5 * (1 - E.gloom) * (1 - E.gloom));
    put(11, E.fogColor, thick * 0.9, 0.8);

    // Mean of what is seen, to scale the cube to the light r-env solved.
    for (let k = 0; k < 3; k++) {
      const open = lvl * (1 + (m3[k] - 1) * deep) + U[16 + k] * 0.22 + U[20 + k] * 0.4 + U[24 + k] + U[28 + k] * 0.2;
      seen[k] = open + (deck[k] - open) * cover;
      U[48 + k] = (E.skyColor[k] / Math.max(seen[k], 1e-4)) * LOOK.env;
    }
    U[51] = drift;
    for (let k = 0; k < 3; k++) U[52 + k] = E.groundColor[k] * 0.55;
    U[55] = share;
    // r-env-post moves exposure by about half of what rEnv expects.
    put4(14, LOOK.air, LOOK.air, LOOK.air, E.exposure * 0.5);
    put(15, E.flashDir, E.flash * 0.6);
    put4(18, heavy, 1 - 0.12 * smooth(25, 45, deg), graded ? smooth(DAY[0], DAY[1], deg) * (1 - cover) : 0, home.key);
    if (graded) {
      for (let k = 0; k < 3; k++) { U[76 + k] = U[12 + k] / home.tint[k]; U[80 + k] = (U[16 + k] * 0.6 + U[20 + k]) / home.cloud[k]; }
    }
    U[79] = smooth(-5, -11, deg);
    warm(Math.max(deg, 3) + 7, c3);
    const gw = smooth(22, 10, deg) * smooth(-7, 0, deg) * (1 - cover) * (0.4 + 0.6 * E.direct);
    put(21, c3, GLOW.pale * gw, GLOW.level * gw * (0.5 + 0.5 * Math.min(1, day * 1.4)));
    E.rnOpen?.sky(U);
    put4(16, (1 - 0.6 * E.night) * (1 - 0.85 * E.deck), moonUp * dark, moonLit, (E.hour / 24) * Math.PI * 2);
  }

  if (day) {
    // What the live sky holds at 15:45 clear, to measure change from.
    const H = Object.assign(solve(state(), HOME.hour, PRESETS.clear, 0, 0, E.home), { home: E.home, live: false });
    fill(H);
    home.key = U[8];
    for (let k = 0; k < 3; k++) { home.tint[k] = U[12 + k]; home.cloud[k] = U[16 + k] * 0.6 + U[20 + k]; }
  }

  let jobs = null, airJob = null, D = null, list = null, step = -1, done = -1, shown = false, since = 0, wasFlash = 0;
  const cdesc = { label: 'renv-env' };
  const run = (enc, from, to) => {
    const p = enc.beginComputePass(cdesc);
    if (from === 0) { p.setPipeline(airP.pipe); p.setBindGroup(0, airJob); p.dispatchWorkgroups(Math.ceil(M.air[0] / 8), Math.ceil(M.air[1] / 8)); }
    p.setPipeline(cubeP.pipe);
    for (let m = from; m < to; m++) {
      const n = M.cube >> m, s = Math.ceil(n / 8);
      p.setBindGroup(0, jobs[m]); p.dispatchWorkgroups(s, s, 6);
    }
    p.end();
    for (let m = from; m < to; m++) enc.copyTextureToTexture(copyFrom[m], copyTo[m], copySize[m]);
    if (from === 0) enc.copyTextureToTexture(airFrom, airTo, airSize);
  };
  const copyFrom = [], copyTo = [], copySize = [];
  let airFrom, airTo, airSize;

  function build() {
    list = [ubuf, src.sky, G.lin, ref, G.wrapU, broad, tabT, deckT];
    const keep = d.createTexture({ label: 'renv.keep', size: [M.cube, M.cube, 6], format: 'rgba16float', mipLevelCount: M.mips, usage: 6 });
    const work = d.createTexture({ label: 'renv.work', size: [M.cube, M.cube, 6], format: 'rgba16float', mipLevelCount: M.mips, usage: 9 });
    const keepA = d.createTexture({ label: 'renv.keepA', size: M.air, format: 'rgba16float', usage: 6 });
    const workA = d.createTexture({ label: 'renv.workA', size: M.air, format: 'rgba16float', usage: 9 });
    G.bytes += M.cube * M.cube * 6 * 8 * 2.7;
    const enc = d.createCommandEncoder();
    if (!matte) G.run(enc, G.draw(refP, ref, [src.sky, G.lin]));
    G.run(enc, G.draw(broadP, broad, [src.sky, G.lin, ref, G.wrapU]));
    d.queue.writeTexture({ texture: keepA }, src.airData, { bytesPerRow: M.air[0] * 8 }, M.air);
    let o = 0;
    jobs = [];
    for (let m = 0; m < M.mips; m++) {
      const n = M.cube >> m, v = { dimension: '2d-array', baseMipLevel: m, mipLevelCount: 1 };
      d.queue.writeTexture({ texture: keep, mipLevel: m }, src.cubeData.subarray(o, o + n * n * 24), { bytesPerRow: n * 8, rowsPerImage: n }, [n, n, 6]); o += n * n * 24;
      jobs.push(G.bind(cubeP, [...list, keep.createView(v), work.createView(v)]));
      copyFrom.push({ texture: work, mipLevel: m }); copyTo.push({ texture: src.cube, mipLevel: m }); copySize.push([n, n, 6]);
    }
    airJob = G.bind(airP, [...list, keepA.createView(), workA.createView()]);
    airFrom = { texture: workA }; airTo = { texture: src.air }; airSize = [M.air[0], M.air[1]];
    d.queue.submit([enc.finish()]);
  }

  let pending = false;
  const draw = (enc, view) => { pending = false; D.desc.colorAttachments[0].view = view; G.run(enc, D); air.draw(enc, view); };
  ctx.shared.rEnvSky = { get share() { return share; }, glow: GLOW };
  E.sky = true;

  return {
    // Drawn right after the engine's own sky, ahead of every `mid` pass, so that glows and rain drawn there stay on top.
    setup({ G: inner }) {
      const go = inner.run;
      inner.run = function (enc, X) {
        const res = go.call(this, enc, X);
        if (pending) { const S = ctx.targets().S; if (X === S.mix || X === S.skyOnly) draw(enc, X.desc.colorAttachments[0].view); }
        return res;
      };
    },
    resize(w, h, T2) {
      if (!jobs) build();
      air.resize(T2);
      D = G.draw(domeP, T2.out, [ctx.ubuf, ...list, ctx.exposure], { load: true, depth: { view: T2.depth, depthReadOnly: true } });
    },
    begin(enc, f) {
      pending = false;
      if (!E.live) {
        if (shown) { fill(); d.queue.writeBuffer(ubuf, 0, U); run(enc, 0, M.mips); shown = false; step = -1; }
        return;
      }
      drift += (f.dt || 0) * 0.0004 * (1 + Math.hypot(E.wind[0], E.wind[2]) * 0.3);
      const moved = E.rev !== done || E.flash !== wasFlash;
      if (moved || U[39] > 0) { fill(); air.fill(share); d.queue.writeBuffer(ubuf, 0, U); wasFlash = E.flash; }
      since++; pending = share > 0;
      if (E.snap || !shown) { run(enc, 0, M.mips); done = E.rev; step = -1; shown = true; since = 0; return; }
      // Otherwise one mip a frame, at most a few rounds a second.
      if (step < 0 && E.rev !== done && (since > 12 || E.fast)) { step = 0; done = E.rev; since = 0; }
      if (step >= 0) { const to = step < 2 ? step + 1 : M.mips; run(enc, step, to); step = to < M.mips ? to : -1; }
    },
    // Should the engine ever draw its sky another way.
    chain: true,
    mid(enc, f, T2) { if (pending) draw(enc, T2.out); },
    stats: () => ({ share: +share.toFixed(2), haze: air.on }),
  };
};
