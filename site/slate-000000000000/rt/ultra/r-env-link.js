// Feeds r-env from the engine's env link (`app.envlink`, rt/envlink.js) and hands the solved light back for
// three.js cars and people. Without that link r-env runs on its own clock or through E.drive().

const KIND = { head: 1, emergency: 2, tail: 3, search: 4, torch: 5, flash: 6, fire: 7, lamp: 8, other: 0 };
/** three.js effects the game stops drawing for each entry of E.owns. */
const CLAIMS = { precip: ['env.rain', 'env.snow'], lightning: ['env.lightning*'], beams: ['vehicles.beams'] };
/** Hours the clock may run between solves. */
const GRAIN = 0.002;

export function follow(ctx, E) {
  const { app, shared } = ctx;
  const feed = { hour: 0, weather: 'clear', params: {}, wet: 0, snowCover: 0, wind: null, flash: undefined, snap: false, fast: false, live: true };
  const fog = [0, 0, 0], claimed = {};
  let L = null, ratio = null, first = true;

  const rest = () => {
    E.lights.count = 0; E.indoors = false; E.flash = 0;
    if (!E.driven) return;
    Object.assign(feed.params, E.presets.clear);
    feed.hour = E.home.hour; feed.weather = 'clear'; feed.wet = feed.snowCover = 0; feed.flash = 0; feed.snap = true; feed.fast = false; feed.wind = null; feed.live = false;
    E.drive(feed);
  };

  const lamps = () => {
    const out = E.lights, D = out.data, src = L.lamps;
    if (!out.wanted || !src) { out.count = 0; return; }
    const n = Math.min(src.count, D.length / out.stride);
    for (let i = 0; i < n; i++) {
      const l = src.list[i], o = i * out.stride, c = l.color, top = Math.max(c[0], c[1], c[2], 1e-6), beam = l.cone > -0.5;
      D[o] = l.pos[0]; D[o + 1] = l.pos[1]; D[o + 2] = l.pos[2]; D[o + 3] = l.range;
      D[o + 4] = c[0] / top; D[o + 5] = c[1] / top; D[o + 6] = c[2] / top; D[o + 7] = top;
      D[o + 8] = beam ? l.dir[0] : 0; D[o + 9] = beam ? l.dir[1] : -1; D[o + 10] = beam ? l.dir[2] : 0; D[o + 11] = beam ? l.cone : -1;
      D[o + 12] = KIND[l.kind] ?? 0;
      D[o + 13] = beam ? l.cone + (1 - l.cone) * Math.max(l.soft, 0.001) : -1;
      D[o + 14] = l.decay; D[o + 15] = l.own ? 1 : 0; out.ids[i] = l.id;
    }
    out.count = n;
  };

  const take = () => {
    const w = L.weather, p = feed.params, b = L.lightning, wet = shared.rWet, jump = !!L.snap || first;
    first = false;
    for (const k in CLAIMS) if (E.owns[k] && !claimed[k] && L.claim) claimed[k] = L.claim(CLAIMS[k]);
    p.cover = w.cloud; p.gloom = w.gloom; p.sun = w.through; p.fog = w.fog; p.fogHeight = w.fogHeight;
    p.rain = w.rain; p.snow = w.snowfall; p.storm = w.storm; p.wind = w.windSpeed; p.saturation = w.saturation;
    if (jump || L.fast || Math.abs(L.time - feed.hour) >= GRAIN) feed.hour = L.time;
    feed.weather = w.name; feed.wet = w.wetness; feed.snowCover = w.snow; feed.wind = w.wind;
    feed.snap = jump; feed.fast = !!L.fast; feed.live = true; feed.timeScale = L.timeScale;
    E.indoors = !!L.indoors;
    // r-wet drives lightning itself.
    if (wet || E.owns.lightning) feed.flash = undefined;
    else { feed.flash = b.flash; for (let i = 0; i < 3; i++) E.flashDir[i] = b.dir[i]; }
    E.drive(feed);
    lamps();
    if (!E.live) return;
    // Written now so that movers are lit for this same frame.
    L.setLight(E.keyColor); L.setAmbient(E.skyColor);
    const M = L.movers;
    const sh = shared.rTod?.shadow;
    M.dir = E.keyDir; M.light = E.keyColor; M.shadow = sh && Number.isFinite(sh.strength) ? (sh.on === false ? 0 : sh.strength) : E.shadow;
    if (!ratio) { const F = L.ref.fog; ratio = [0, 1, 2].map((i) => F[i] / Math.max(E.home.fog[i], 1e-4)); }
    for (let i = 0; i < 3; i++) fog[i] = E.fogColor[i] * ratio[i];
    M.fog = fog;
    // r-wet lays its fog over movers too.
    M.fogDensity = wet ? 0.00015 : Math.max(0.00015, E.fogDensity - 0.00035);
  };

  const join = (link) => {
    L = E.link = link;
    link.onFrame(take);
    link.onChange((on) => { if (on) { first = true; take(); } else rest(); });
    if (link.active) take();
  };

  if (app.envlink) join(app.envlink);
  return { frame() { if (!L && app.envlink) join(app.envlink); } };
}
