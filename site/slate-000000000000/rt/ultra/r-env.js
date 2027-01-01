// r-env: shared state for time of day and weather. Load it first. See env/api.md.
// ?hour=21 (or 17:30, dusk) &weather=rain &timescale=600 &env=wet:0.5,rain:1
// At 15:45 clear nothing is written and `live` is false.
import { AT } from '../shade-common.js';
import { follow } from './r-env-link.js';
import { lowLight } from './r-env-low.js';
import { EASE, easeLight, easeFrame } from './r-env-ease.js';
import { HOME, PRESETS, Weather, smooth, state, solve, parseHour, parseWeather, wrapHour, clamp01, lum, sunDirection, moonDirection } from './r-env-model.js';

/** Rows of shU.env. */
export const ROWS = 24;
const SPARE = { tod: [12, 4], night: [16, 4], wet: [20, 4] };
const v3 = (n, i) => `fn ${n}() -> vec3f { return shU.env[${i}].xyz; }\n`;
const f1 = (n, i, c) => `fn ${n}() -> f32 { return shU.env[${i}].${c}; }\n`;
/** Accessors for any shader that declares `shU`. */
export const ENV_WGSL = v3('rEnvSunDir', 0) + f1('rEnvHour', 0, 'w') + v3('rEnvMoonDir', 1) + f1('rEnvNight', 1, 'w')
  + v3('rEnvKeyDir', 2) + f1('rEnvLamps', 2, 'w') + v3('rEnvKeyColor', 3) + f1('rEnvShadow', 3, 'w')
  + v3('rEnvSkyColor', 4) + f1('rEnvGolden', 4, 'w') + v3('rEnvFogColor', 5) + f1('rEnvFog', 5, 'w')
  + f1('rEnvCloud', 6, 'x') + f1('rEnvRain', 6, 'y') + f1('rEnvSnow', 6, 'z') + f1('rEnvWet', 6, 'w')
  + f1('rEnvStorm', 7, 'x') + f1('rEnvGloom', 7, 'y') + f1('rEnvDeck', 7, 'z') + f1('rEnvSnowCover', 7, 'w')
  + v3('rEnvWind', 8) + f1('rEnvTime', 8, 'w') + v3('rEnvKeyGain', 9) + f1('rEnvExposure', 9, 'w')
  + v3('rEnvSkyGain', 10) + f1('rEnvFlash', 10, 'w') + f1('rEnvFogDensity', 11, 'x') + f1('rEnvFogHeight', 11, 'y') + f1('rEnvDaylight', 11, 'z')
  + 'fn rEnvLive() -> bool { return shU.env[11].w > 0.5; }\n';

const OVERRIDES = ['cloud', 'gloom', 'direct', 'rain', 'snow', 'snowCover', 'wet', 'storm', 'fog', 'lamps', 'night', 'busy'];
const STEP = Math.cos((0.25 * Math.PI) / 180);

export default async (ctx) => {
  const { Q, app, device } = ctx;
  // Inside the game the link decides; its reference light must be the 15:45 one.
  const ask = (k) => (app.embedded && app.envlink ? null : Q.get(k));
  const S = state();
  const W = new Weather(parseWeather(ask('weather')) ?? 'clear');
  let hour = parseHour(ask('hour') ?? ask('time')) ?? HOME.hour;
  const home = { hour: HOME.hour, key: [...HOME.key], sky: [...HOME.sky], dir: sunDirection(HOME.hour), fog: solve(state(), HOME.hour, PRESETS.clear, 0, 0).fogColor };
  const over = {}, watchers = [], movers = [];
  const block = new Float32Array(ROWS * 4), spare = new Float32Array(12 * 4);
  let forced = null, crowd = 0, cut = false, shown = -1, lent = false, driven = null, snap = true, dirty = true, clock = 0, wasLive = false, hooked = false, sh0 = null;
  const aimed = [0, 0, 0];

  const E = Object.assign(S, {
    version: 1, live: false, snap: true, moved: false, fast: false, rev: 0, timeScale: +(ask('timescale') ?? 0) || 0, busy: 0,
    home, wgsl: ENV_WGSL, sunAt: sunDirection, moonAt: moonDirection, presets: PRESETS,
    /** Dynamic lights from the game, for `night`. */
    lights: { wanted: false, count: 0, stride: 16, data: new Float32Array(64 * 16), ids: new Float64Array(64), kinds: ['point', 'head', 'emergency', 'tail', 'search', 'torch', 'flash', 'fire', 'lamp'] },
    /** Effects the engine draws itself, so that the game stops drawing its own: precip, lightning, beams. */
    owns: {},
    /** The engine's env link, when there is one. */
    link: null, indoors: false,
    setHour(h, jump = true) { const v = parseHour(h); if (v === null) return; hour = v; dirty = true; if (jump) snap = true; refresh(); },
    setWeather(w, seconds = 0) { const v = parseWeather(w); if (!v) return; W.set(v, seconds); driven = null; dirty = true; if (seconds <= 0) snap = true; refresh(); },
    /** Pins single values for testing; null releases one. */
    override(o) { for (const k in o) { if (o[k] === null || o[k] === undefined) delete over[k]; else over[k] = +o[k]; } dirty = true; refresh(); },
    /** Feeds the game's state. `p` holds the game's weather parameters. */
    drive(o) {
      if (o.hour !== undefined && o.hour !== hour) { hour = wrapHour(o.hour); dirty = true; }
      if (o.params) { driven ??= { ...PRESETS.clear }; for (const k in driven) if (o.params[k] !== undefined && driven[k] !== o.params[k]) { driven[k] = o.params[k]; dirty = true; } }
      if (o.weather) W.weather = o.weather;
      if (o.wet !== undefined && o.wet !== W.wet) { W.wet = o.wet; dirty = true; }
      if (o.snowCover !== undefined && o.snowCover !== W.cover) { W.cover = o.snowCover; dirty = true; }
      if (o.wind) { S.wind[0] = o.wind[0]; S.wind[1] = o.wind[1]; S.wind[2] = o.wind[2]; }
      if (o.flash !== undefined && !E.owns.lightning) S.flash = o.flash;
      if (o.live !== undefined && o.live !== forced) { forced = o.live; dirty = true; }
      if (o.timeScale !== undefined) E.timeScale = o.timeScale;
      if (o.snap) snap = true;
      if (!E.driven) { snap = true; dirty = true; }
      E.fast = !!o.fast; E.driven = true;
      if (dirty) refresh();
    },
    driven: false,
    /** fn(E) after each change of the solved state. Returns a remover. */
    watch(fn) { watchers.push(fn); return () => { const i = watchers.indexOf(fn); if (i >= 0) watchers.splice(i, 1); }; },
    /** Takes over turning the shadow cascades: fn(dir, csm). */
    onAim(fn) { movers.push(fn); },
    /** Rows of shU.env lent to another area. */
    slot(name) {
      const s = SPARE[name]; if (!s) throw new Error(`r-env: no slot ${name}`);
      return { data: spare.subarray((s[0] - 12) * 4, (s[0] - 12 + s[1]) * 4), at: (i) => `shU.env[${s[0] + i}]`, rows: s[1], flush() { if (open) lend(); else lent = true; } };
    },
  });

  function refresh() {
    const p = driven ?? W.now, q = { ...p };
    if ('cloud' in over) q.cover = over.cloud;
    if ('gloom' in over) q.gloom = over.gloom;
    if ('direct' in over) q.sun = over.direct;
    if ('rain' in over) q.rain = over.rain;
    if ('snow' in over) q.snow = over.snow;
    if ('storm' in over) q.storm = over.storm;
    if ('fog' in over) q.fog = 0.0005 * 44 ** clamp01(over.fog);
    solve(S, hour, q, over.wet ?? W.wet, over.snowCover ?? over.snow ?? W.cover, home);
    lowLight(S, home); easeLight(S, home);
    for (let i = 0; i < 3; i++) { S.keyGain[i] = S.keyColor[i] / home.key[i]; S.skyGain[i] = S.skyColor[i] / home.sky[i]; }
    // After dark less moonlight and fill leave the shape of lamp pools, most of all in busy streets (env.ts, duskglare.ts).
    crowd = clamp01(over.busy ?? E.busy ?? 0);
    const dark = smooth(0, -0.15, S.sunDir[1]);
    if (dark > 0) {
      const fill = 1 - 0.25 * crowd * Math.max(dark, smooth(0.25, 0.7, S.night) * smooth(0, -EASE.fillIn, S.sunDir[1])), moon = S.moon ? 1 - (0.15 + 0.35 * crowd) * dark : 1;
      for (let i = 0; i < 3; i++) { S.keyColor[i] *= moon; S.keyGain[i] *= moon; S.skyColor[i] *= fill; S.skyGain[i] *= fill; S.groundColor[i] *= fill; }
    }
    // Plugins that rescale baked light ignore a zero key.
    for (let i = 0; i < 3; i++) if (S.keyColor[i] < 1e-3) { S.keyColor[i] = 1e-3; S.keyGain[i] = 1e-3 / home.key[i]; }
    if ('lamps' in over) S.lamps = over.lamps;
    if ('night' in over) S.night = over.night;
    S.weather = W.weather;
    const C0 = PRESETS.clear;
    // A running clock passes 15:45 without dropping out for a frame.
    const passing = E.live && !snap && E.timeScale !== 0;
    const atHome = forced !== null ? !forced && !Object.keys(over).length : !passing && Math.abs(hour - HOME.hour) < (E.driven ? 0.02 : 1e-3) && !Object.keys(over).length && Math.abs(q.cover - C0.cover) < 1e-3 && q.gloom < 1e-3 && Math.abs(q.fog - C0.fog) < 1e-6 && q.rain === 0 && q.snow === 0 && S.wet < 1e-3 && S.snowCover < 1e-3;
    E.live = !atHome;
    if (atHome) for (let i = 0; i < 3; i++) { S.keyDir[i] = home.dir[i]; S.keyColor[i] = home.key[i]; S.skyColor[i] = home.sky[i]; S.keyGain[i] = S.skyGain[i] = 1; }
    if (!E.driven) { S.wind[0] = Math.cos(-Math.PI / 4) * q.wind; S.wind[1] = 0; S.wind[2] = Math.sin(-Math.PI / 4) * q.wind; }
    dirty = false; E.rev++;
    for (const f of watchers) f(E);
  }
  if (ask('env')) for (const kv of ask('env').split(',')) { const [k, v] = kv.split(':'); if (OVERRIDES.includes(k)) over[k] = +v; }
  refresh();
  ctx.shared.rEnv = app.rEnv = E;
  let open = false, sw = null;
  // First in line, so that other plugins' callbacks see this frame's state.
  const link = follow(ctx, E);

  const row = (i, a, w) => { const o = i * 4; block[o] = a[0]; block[o + 1] = a[1]; block[o + 2] = a[2]; block[o + 3] = w; };
  const row4 = (i, a, b, c, d) => { const o = i * 4; block[o] = a; block[o + 1] = b; block[o + 2] = c; block[o + 3] = d; };
  function pack() {
    row(0, S.sunDir, S.hour); row(1, S.moonDir, S.night); row(2, S.keyDir, S.lamps); row(3, S.keyColor, S.shadow);
    row(4, S.skyColor, S.golden); row(5, S.fogColor, S.fog); row4(6, S.cloud, S.rain, S.snow, S.wet); row4(7, S.storm, S.gloom, S.deck, S.snowCover);
    row(8, S.wind, clock); row(9, S.keyGain, S.exposure); row(10, S.skyGain, S.flash); row4(11, S.fogDensity, S.fogHeight, S.daylight, E.live ? 1 : 0);
    block.set(spare, 48);
  }

  /** Rows lent to others reach this frame even when written from a later `begin`. */
  function lend() {
    lent = false; ctx.U.set(spare, AT.env + 48);
    device.queue.writeBuffer(ctx.ubuf, (AT.env + 48) * 4, spare);
  }

  function aim(d) {
    const csm = ctx.csm, X = csm.X, Y = csm.Y, Z = csm.Z;
    aimed[0] = d[0]; aimed[1] = d[1]; aimed[2] = d[2];
    if (movers.length) { for (const f of movers) f(d, csm); }
    else {
      // In place, since r-shadow holds on to these arrays.
      const y = 0; let x = d[2], z = -d[0]; const l = Math.hypot(x, z) || 1; x /= l; z /= l;
      X[0] = x; X[1] = y; X[2] = z;
      Y[0] = d[1] * z - d[2] * y; Y[1] = d[2] * x - d[0] * z; Y[2] = d[0] * y - d[1] * x;
      Z[0] = d[0]; Z[1] = d[1]; Z[2] = d[2];
      csm.dirty = true;
    }
    if (app.frame?.sun) { app.frame.sun[0] = d[0]; app.frame.sun[1] = d[1]; app.frame.sun[2] = d[2]; }
  }

  function before(f) {
    const dt = Math.max(0, f.dt || 0), { U } = ctx;
    clock = (clock + dt) % 3600;
    if (!E.driven && dt > 0) {
      const hours = (dt * E.timeScale) / 3600;
      if (hours) { hour = wrapHour(hour + hours); dirty = true; }
      const w0 = W.wet, c0 = W.cover, b = W.blending;
      if (b || w0 > 0 || c0 > 0 || W.now.rain > 0) { W.update(dt, hours, 1 - S.night); if (b || w0 !== W.wet || c0 !== W.cover) dirty = true; }
      E.fast = Math.abs(E.timeScale) > 600;
    }
    if (E.rnOpen?.stale(f, snap)) dirty = true;
    // After a jump, read the crowding now instead of a frame late.
    const at = snap && ctx.shared.rNight?.busyAt;
    if (at && f.view && f.eye) E.busy = E.live ? at(f.eye[0] - f.view[2] * 10, f.eye[2] - f.view[10] * 10) * S.lamps : 0;
    const b = clamp01(over.busy ?? E.busy ?? 0);
    if (S.sunDir[1] < 0 && (Math.abs(b - crowd) > 0.02 || (b !== crowd && (snap || b === 0 || b === 1)))) dirty = true;
    E.lit = !!(ctx.shared.rNight?.lampsLit ?? ctx.shared.rNight?.busyAt);
    if (dirty) refresh();
    E.snap = snap; snap = false; E.moved = E.rev !== shown; shown = E.rev;
    if (sw && !sw.on && E.live) { E.live = false; E.rev++; E.moved = true; shown = E.rev; for (let i = 0; i < 3; i++) { S.keyDir[i] = home.dir[i]; S.keyColor[i] = home.key[i]; S.skyColor[i] = home.sky[i]; S.keyGain[i] = S.skyGain[i] = 1; } }
    cut = E.snap && (E.live || wasLive);
    E.frame = f;
    if (E.live) { easeFrame(ctx, E, f); }
    if (!E.live && !wasLive) { if (lent) { lent = false; U.set(spare, AT.env + 48); } return; }
    lent = false;
    wasLive = E.live;
    const d = S.keyDir;
    if (d[0] * aimed[0] + d[1] * aimed[1] + d[2] * aimed[2] < STEP || (!E.live && (d[0] !== aimed[0] || d[1] !== aimed[1]))) aim(d);
    const fl = E.live ? S.flash * lum(S.skyColor) * 1.2 : 0;
    for (let i = 0; i < 3; i++) {
      U[AT.light + i] = S.keyColor[i];
      U[AT.amb + i] = S.skyColor[i] + fl * (0.8 + 0.1 * i);
      for (let j = 0; j < 9; j++) U[AT.sh + j * 4 + i] = sh0[j * 3 + i] * S.skyGain[i];
    }
    pack(); U.set(block, AT.env);
  }

  return {
    wgsl: ENV_WGSL,
    resize() {
      if (hooked) return;
      hooked = true;
      const { U, shade, csm } = ctx;
      // Whatever the other plugins set up for 15:45 is home.
      for (let i = 0; i < 3; i++) { home.key[i] = U[AT.light + i]; home.sky[i] = U[AT.amb + i]; home.dir[i] = aimed[i] = csm.Z[i]; }
      sh0 = new Float32Array(27);
      for (let j = 0; j < 9; j++) for (let i = 0; i < 3; i++) sh0[j * 3 + i] = U[AT.sh + j * 4 + i];
      refresh(); pack(); U.set(block, AT.env);
      device.queue.writeBuffer(ctx.ubuf, AT.env * 4, block);
      sw = app.switch?.('u-r-env', () => { dirty = true; snap = true; }) ?? null;
      
      const begin = shade.begin;
      shade.begin = (enc, f) => {
        open = false; link.frame(); before(f);
        const v = begin(enc, f);
        open = true;
        if (cut) { U[AT.post + 1] = 1; device.queue.writeBuffer(ctx.ubuf, (AT.post + 1) * 4, U, AT.post + 1, 1); }
        return v;
      };
    },
    stats: () => ({ hour: +S.hour.toFixed(2), weather: S.weather, live: E.live, night: +S.night.toFixed(2), busy: +crowd.toFixed(2) }),
  };
};
