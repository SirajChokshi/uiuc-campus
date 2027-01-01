import type { Ctx } from '../core/types.ts';
import { moonDirection, parseTime, sunDirection, type Dir } from '../modules/render/astro.ts';
import { CELL, SIZE, slot } from '../modules/render/shelter-grid.ts';
import { PRESETS, playable, smooth } from '../modules/render/weather.ts';
import { cut, type Any, type Engine } from './api.ts';
import { startOf } from './boot-view.ts';
import { Claims } from './envlink-claims.ts';
import { MovingLamps } from './envlink-lamps.ts';
import { MoverLight } from './envlink-movers.ts';


const REST = 15.75, NEAR = 0.02;
const lum = (c: ArrayLike<number>) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const v3 = (o: number[], v: { x: number; y: number; z: number }) => { o[0] = v.x; o[1] = v.y; o[2] = v.z; };
const c3 = (o: number[], v: ArrayLike<number>) => { o[0] = v[0]; o[1] = v[1]; o[2] = v[2]; };

export function staging(search: string): { staged: boolean; held: boolean; off: boolean } {
  const q = new URLSearchParams(search), mode = q.get('envlink');
  if (mode === 'off' || mode === '0') return { staged: false, held: false, off: true };
  if (mode === 'live') return { staged: true, held: false, off: false };
  const capture = q.has('capture'), bench = capture || (!q.has('guide') && (q.has('perf') || q.has('noguide')));
  const t = parseTime(q.get('time')), w = playable(q.get('weather'), capture);
  const pinned = t !== null && Math.abs(t - REST) < 1e-6 && w === 'clear';
  const held = pinned || (bench && t === null && (w === null || w === 'clear'));
  return { staged: held || bench, held, off: false };
}

const AHEAD = 1500;
const sun: Dir = [0, 0, 0];

export function nightAhead(engine: Any, env: Any, x: number, z: number): Promise<void> {
  const ready = engine?.app?.rNight?.ready;
  if (!ready?.on || !env || !Number.isFinite(x + z)) return Promise.resolve();
  sunDirection(env.time, env.lat, env.lon, undefined, sun);
  const night = smooth(0.1, -0.12, sun[1]), w = env.model?.now;
  const lamps = smooth(0.25, 0.7, night + (w?.gloom ?? 0) * 0.35 * smooth(0.6, 1, w?.cover ?? 0));
  if (night <= 0.001 && lamps <= 0.001) return Promise.resolve();
  return new Promise<void>((ok) => {
    const t = setTimeout(ok, AHEAD);
    const done = () => { clearTimeout(t); ok(); };
    ready.at(x, z).then(done, done);
  });
}

export function linkEnv(ctx: Ctx, engine: Engine, search = globalThis.location?.search ?? '') {
  const link = engine.app?.envlink, env: Any = ctx.services.env, C: Any = (globalThis as Any).__compose;
  const how = staging(search);
  if (how.off || !link?.bind?.() || !env?.host?.state || !env.model) return null;
  const model = env.model, st = env.host.state, bolt = env.bolt, U = env.uniforms;
  const stats = (cut.notes.envlink = { active: false, held: how.held, frames: 0, lamps: 0 });

  const clear = () => model.weather === 'clear' && !model.blending && model.wetness <= 0 && model.snowCover <= 0;
  const atRest = () => Math.abs(env.time - REST) <= NEAR && clear();

  let G = link.game;
  const capture = (s: Any) => {
    v3(G.keyDir, s.keyDir); c3(G.light, s.direct); c3(G.sky, s.skyLight); c3(G.fog, s.fog); c3(G.ground, s.ground);
    G.ambient = s.ambient; v3(G.fill, U.ambientColor.value);
    G.daylight = env.daylight.level; G.daylightColor[0] = env.daylight.color.r; G.daylightColor[1] = env.daylight.color.g; G.daylightColor[2] = env.daylight.color.b;
    G.exposure = env.movers?.u.exposure.value ?? 1;
  };
  const composer = C?.light && env.movers?.outside.solve ? C : null;
  if (composer) {
    const O = env.movers.outside, was = O.solve, hour = env.hour, now = { ...model.now }, wet = model.wetness, snow = model.snowCover;
    G = link.ref.game;
    O.solve = (s: Any) => { capture(s); was(s); };
    try {
      if (!(hour === REST && clear())) {
        env.hour = REST; Object.assign(model.now, PRESETS.clear); model.wetness = 0; model.snowCover = 0;
        env.relight();
        env.hour = hour; Object.assign(model.now, now); model.wetness = wet; model.snowCover = snow;
        O.solve = was; env.relight();
      } else env.relight();
    } finally { O.solve = was; G = link.game; }
    const R = link.ref.game;
    for (const k in R) if (Array.isArray(R[k])) c3(G[k], R[k]); else G[k] = R[k];
  }

  let held = (link.held = how.held), jumped = false, last = env.time, lastClock = ctx.time;
  const setTime = env.setTime, setWeather = env.setWeather;
  const ahead = () => {
    const night = engine.app?.rNight;
    if (held || !night?.ready?.on || night.on) return;
    const P = (globalThis as Any).game?.ready ? (ctx.services as Any).player?.position : ctx.state && ctx.data ? startOf(ctx) : null;
    if (P) void nightAhead(engine, env, P.x, P.z);
  };
  env.setTime = (h: number) => {
    setTime(h);
    if (!Number.isFinite(h)) return;
    jumped = true; last = env.time;
    if (held && Math.abs(env.time - REST) > NEAR) held = link.held = false;
    ahead();
  };
  env.setWeather = (w: string, instant?: boolean) => { setWeather(w, instant); if (instant) jumped = true; };
  ctx.events.on('env:lightning', (e) => { const b = link.lightning; v3(b.at, e); b.distance = e.distance; b.count++; });

  ahead();
  const lamps = new MovingLamps(ctx, env), claims = new Claims(ctx.scene);
  let movers: MoverLight | null = null, waking = false;
  if (composer) {
    const own = lum(link.ref.game.light), gain = own > 0.5 ? lum(link.ref.light) / own : composer.light.gain;
    link.gain = held || atRest() ? composer.light.gain : gain;
    movers = new MoverLight(ctx, env, link, composer, engine.app.shade.ultra, link.gain, (s) => { if (link.active || waking) capture(s); });
  }
  let shelterRev = -1, shelterOn = false;
  const shelter = env.host.shared.shelter;

  const cover = (dt: number, p: Any, jump: boolean) => {
    if (!shelter) return;
    const S = link.shelter, haze = smooth(0.0015, 0.003, p.fog), on = p.rain > 0.01 || p.snow > 0.01 || haze > 0;
    if (!on && !shelterOn) return;
    shelterOn = on;
    const grid = shelter.grid;
    if (!env.housed) shelter.update(on, ctx.camera, dt, jump, !!ctx.config.capture, haze);
    if (!on) { S.live = false; return; }
    const ver = shelter.tex?.version ?? shelterRev + 1;
    if (S.live && ver === shelterRev) return;
    shelterRev = ver;
    const h = SIZE / 2;
    for (let j = 0; j < SIZE; j++) for (let i = 0; i < SIZE; i++) S.ceil[j * SIZE + i] = grid.ceil[slot(grid.cx - h + i, grid.cz - h + j)];
    S.x0 = (grid.cx - h) * CELL; S.z0 = (grid.cz - h) * CELL; S.live = grid.live; S.rev++;
  };

  link.feed = (L: Any, dt: number) => {
    const t = env.time, clock = ctx.time;
    if (held) {
      const ran = (((t - last) % 24) + 36) % 24 - 12, most = (Math.max(dt, clock - lastClock, 0) * Math.abs(env.timeScale || 0)) / 3600;
      last = t; lastClock = clock;
      if (clear() && !env.fast && ran > -0.01 && ran < most + 0.05) return false;
      held = link.held = false;
    }
    stats.held = false;
    if (how.staged && !env.timeScale && atRest()) return false;

    if (!waking) { waking = true; lamps.open(); if (movers) env.relight(); }
    const p = model.now, W = L.weather, B = L.lightning;
    L.time = t; L.timeScale = env.timeScale; L.fast = !!env.fast; L.clock = clock;
    if (jumped) L.snap = true;
    sunDirection(t, env.lat, env.lon, undefined, L.sun as Dir);
    moonDirection(t, env.lat, env.lon, undefined, L.moon as Dir);
    L.night = smooth(0.1, -0.12, L.sun[1]);
    W.name = model.weather; W.blend = Math.min(1, model.t ?? 1);
    W.rain = p.rain; W.snowfall = p.snow; W.wetness = model.wetness; W.snow = model.snowCover;
    W.cloud = p.cover; W.gloom = p.gloom; W.deck = smooth(0.6, 1, p.cover); W.through = p.sun;
    W.fog = p.fog; W.fogHeight = p.fogHeight; W.storm = p.storm; W.windSpeed = p.wind; W.saturation = p.saturation;
    v3(W.wind, env.wind);
    L.lampLevel = smooth(0.25, 0.7, L.night + p.gloom * 0.35 * W.deck);
    L.indoors = !!env.indoors;
    const e = ctx.camera.matrixWorld.elements;
    L.ground = ctx.services.world?.groundY(e[12], e[14], e[13]) ?? ctx.geo.height(e[12], e[14]);
    B.flash = bolt.flash; B.armed = bolt.armed; B.held = bolt.held; v3(B.dir, bolt.dir); v3(B.key, bolt.key);
    if (!movers || env.housed) capture(st);
    cover(dt, p, jumped);
    jumped = false;
    lamps.gather(L);
    stats.active = true; stats.frames++; stats.lamps = L.lamps.count;
    return true;
  };
  link.apply = (L: Any) => {
    if (!L.active) {
      waking = false; lamps.close(); stats.active = false; stats.lamps = 0;
      if (shelterOn && !env.housed) shelter.update(false, ctx.camera, 0, false, false, 0);
      shelterOn = false;
    }
    claims.apply(L);
    if (movers && !(L.active && env.housed)) movers.apply();
  };
  return link;
}
