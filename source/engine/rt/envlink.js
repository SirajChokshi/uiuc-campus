

import { K } from './shade-calib.js';

export const REST = 15.75;
export const KINDS = ['head', 'tail', 'emergency', 'search', 'torch', 'flash', 'fire', 'lamp', 'other'];
const MAX = 32, HEAD = 9, SIZE = 64, CELL = 0.75;

const clamp = (x) => Math.min(1, Math.max(0, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const put = (o, v) => { o[0] = v[0]; o[1] = v[1]; o[2] = v[2]; return o; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

const RAD = Math.PI / 180, LAT = 40.1075, LON = -88.2272;
function sky(hour, moon, out) {
  const g = ((2 * Math.PI) / 365) * (274 + (hour - 12) / 24);
  const eq = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  let d = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  let ha = ((hour * 60 + eq + 4 * LON + 300) / 4 - 180) * RAD;
  if (moon) { ha += 200 * RAD; d = 6 * RAD - d * 0.5; }
  const p = LAT * RAD, cd = Math.cos(d), sd = Math.sin(d), ch = Math.cos(ha);
  out[0] = -cd * Math.sin(ha); out[1] = Math.sin(p) * sd + Math.cos(p) * cd * ch; out[2] = -(Math.cos(p) * sd - Math.sin(p) * cd * ch);
  return out;
}

const WEATHER = { name: 'clear', blend: 1, rain: 0, snowfall: 0, wetness: 0, snow: 0, cloud: 0.4, gloom: 0, deck: 0, through: 1, fog: 0.0005, fogHeight: 300, storm: 0, windSpeed: 2.5, saturation: 1 };
const MOVERS = { dir: null, light: null, ambient: null, fill: null, grid: null, shadow: null, fog: null, fogDensity: null, gain: null };
const gameLight = () => ({ keyDir: [-0.71493, 0.49569, 0.49312], light: [5.40855, 4.73611, 3.96726], sky: [0.06563, 0.12529, 0.24394], ambient: 0.2000, fill: [0.14499, 0.20408, 0.32158], fog: [0.37907, 0.52645, 0.60743], ground: [0.23527, 0.20942, 0.16702], daylight: 0.9680, daylightColor: [0.96797, 0.96797, 0.96797], exposure: 0.9000 });
const lamp = () => ({ kind: 'other', id: 0, pos: [0, 0, 0], range: 10, color: [0, 0, 0], decay: 2, level: 1, dir: [0, -1, 0], cone: -1, soft: 0, own: false, vehicle: -1 });

function merge(to, from) {
  for (const k in from) {
    const v = from[k], o = to[k];
    if (Array.isArray(o) && v?.length !== undefined) for (let i = 0; i < o.length; i++) o[i] = v[i];
    else if (o && typeof o === 'object' && v && typeof v === 'object') merge(o, v);
    else if (k in to && typeof o !== 'function') to[k] = v;
  }
}

const WGSL =  `
struct EnvLamp { pos: vec4f, color: vec4f, dir: vec4f, more: vec4f };
struct EnvU { sun: vec4f, moon: vec4f, wet: vec4f, sky: vec4f, air: vec4f, wind: vec4f, drift: vec4f, flash: vec4f, count: vec4f, lamps: array<EnvLamp, ${MAX}> };
fn envLamp(i: u32, p: vec3f) -> vec3f {
  let l = envU.lamps[i];
  let v = p - l.pos.xyz;
  let d = max(length(v), 0.05);
  let q = saturate(1.0 - pow(d / l.pos.w, 4.0));
  var k = q * q / pow(max(d, 0.5), l.color.w);
  if (l.dir.w > -0.5) { k *= smoothstep(l.dir.w, mix(l.dir.w, 1.0, max(l.more.z, 0.001)), dot(v / d, l.dir.xyz)); }
  return l.color.rgb * k;
}
`;

export function envlink(app) { return app.envlink ?? (app.envlink = make(app)); }

function make(app) {
  const frames = [], changes = [], claimed = [];
  let X = null, base = null, block = null, faults = 0, manual = false, hooked = false;
  const fail = (e) => { if (faults++ < 5) (app.fail ?? console.error)(`envlink: ${e?.message ?? e}`); };
  const sub = (list, fn) => { list.push(fn); return () => { const i = list.indexOf(fn); if (i >= 0) list.splice(i, 1); }; };
  const emit = (list, a, b) => { for (let i = 0; i < list.length; i++) try { list[i](a, b); } catch (e) { fail(e); } };

  const shelter = {
    live: false, size: SIZE, cell: CELL, x0: 0, z0: 0, ceil: new Float32Array(SIZE * SIZE).fill(-1e4), rev: 0,
    covers(x, y, z) {
      if (!this.live) return false;
      const i = Math.floor((x - this.x0) / CELL), j = Math.floor((z - this.z0) / CELL);
      return i >= 0 && j >= 0 && i < SIZE && j < SIZE && y < this.ceil[j * SIZE + i];
    },
  };
  const E = app.world?.env ?? {};
  const L = {
    version: 1, active: false, held: false,
    time: REST, timeScale: 0, fast: false, snap: false, clock: 0,
    sun: sky(REST, false, [0, 0, 0]), moon: sky(REST, true, [0, 0, 0]), night: 0, lampLevel: 0, indoors: false, ground: 0,
    weather: { ...WEATHER, wind: [1.77, 0, -1.77], drift: [0, 0] },
    lightning: { flash: 0, dir: [0, 1, 0], key: [0, 1, 0], armed: false, held: 0, at: [0, 0, 0], distance: 0, count: 0 },
    game: gameLight(), shelter,
    lamps: { count: 0, max: MAX, list: Array.from({ length: MAX }, lamp) },
    kinds: KINDS, lampRange: 120, lampMax: MAX,
    ref: { time: REST, sun: unit(app.frame?.sun ?? K.sun), light: [...(E.light ?? K.light)], ambient: [...(E.ambient ?? K.ambient)], fog: [...(E.fog ?? K.fog)], game: gameLight() },
    movers: { ...MOVERS, lamps: [] },
    gain: 1,
    feed: null, apply: null,
    claims: [], claimRev: 0,
    claim(...names) {
      const mine = names.flat();
      claimed.push(...mine); L.claims = [...new Set(claimed)]; L.claimRev++;
      let done = false;
      return () => {
        if (done) return; done = true;
        for (const n of mine) claimed.splice(claimed.indexOf(n), 1);
        L.claims = [...new Set(claimed)]; L.claimRev++;
      };
    },
    onFrame: (fn) => sub(frames, fn),
    onChange: (fn) => sub(changes, fn),
    setLight(c) { if (bind()) X.U.set([c[0], c[1], c[2]], X.AT.light); },
    setAmbient(c) { if (bind()) X.U.set([c[0], c[1], c[2]], X.AT.amb); },
    setSun(dir, redraw = true) {
      if (!bind()) return;
      let z = unit(dir);
      if (z[1] < 0.12) z = unit([z[0], 0.12, z[2]]);
      const s = X.L.sun;
      if (s[0] === z[0] && s[1] === z[1] && s[2] === z[2]) return;
      const x = unit(cross(Math.abs(z[1]) > 0.99 ? [0, 0, 1] : [0, 1, 0], z));
      turn(z, x, cross(z, x), z, redraw);
    },
    redrawShadows() { if (bind()) X.csm.dirty = true; },
    restore() {
      if (!bind()) return;
      const { U, AT } = X;
      U.set(base.light, AT.light); U.set(base.amb, AT.amb); U.set(base.sh, AT.sh);
      if (base.sun.some((v, i) => v !== X.L.sun[i])) turn(base.sun, base.x, base.y, base.frame, true);
    },
    gpu() {
      if (block) return block;
      const data = new Float32Array((HEAD + MAX * 4) * 4);
      const buffer = app.device.createBuffer({ label: 'envlink', size: data.byteLength, usage: 0x40 | 0x08 });
      block = { buffer, data, wgsl: WGSL, binding: ['var<uniform> envU: EnvU', { buffer: {} }, buffer], declare: (g, b) => `@group(${g}) @binding(${b}) var<uniform> envU: EnvU;\n` };
      upload();
      return block;
    },
    set(o) {
      if (!o) { manual = false; if (L.active) rest(); return L; }
      const { lamps, ...fields } = o;
      merge(L, fields);
      if (o.time !== undefined) {
        if (!o.sun) sky(L.time, false, L.sun);
        if (!o.moon) sky(L.time, true, L.moon);
        if (o.night === undefined) L.night = smooth(0.1, -0.12, L.sun[1]);
        if (!o.game?.keyDir) { const k = L.sun[1] > -0.06 ? L.sun : L.moon; put(L.game.keyDir, unit([k[0], Math.max(k[1], 0.12), k[2]])); }
      }
      const w = L.weather;
      if (o.weather?.cloud !== undefined && o.weather.deck === undefined) w.deck = smooth(0.6, 1, w.cloud);
      if (o.lampLevel === undefined) L.lampLevel = smooth(0.25, 0.7, L.night + w.gloom * 0.35 * w.deck);
      if (lamps) {
        L.lamps.count = Math.min(MAX, lamps.length);
        for (let i = 0; i < L.lamps.count; i++) { const l = Object.assign(L.lamps.list[i], lamp(), { id: i + 1 }); merge(l, lamps[i]); }
      }
      manual = true; L.snap = true;
      drive();
      return L;
    },
    tick(dt) {
      if (!manual) {
        if (!L.feed) return;
        let on = false;
        try { on = L.feed(L, dt); } catch (e) { fail(e); return; }
        if (!on) { if (L.active) rest(); return; }
      } else L.clock += dt;
      if (!L.active) { if (!bind()) return; wake(); }
      const w = L.weather;
      w.drift[0] += w.wind[0] * dt; w.drift[1] += w.wind[2] * dt;
      emit(frames, L, dt);
      if (block) upload();
      if (L.apply) try { L.apply(L); } catch (e) { fail(e); }
      L.snap = false;
    },
  };

  function bind() {
    if (X) return true;
    const x = app.shade?.ultra;
    if (!x?.U) return false;
    X = x;
    const { U, AT, csm } = X;
    base = { light: U.slice(AT.light, AT.light + 3), amb: U.slice(AT.amb, AT.amb + 3), sh: U.slice(AT.sh, AT.sh + 36), sun: [...X.L.sun], x: [...csm.X], y: [...csm.Y], frame: Array.from(app.frame.sun) };
    put(L.ref.sun, base.sun); put(L.ref.light, base.light); put(L.ref.ambient, base.amb); put(L.ref.fog, X.L.fog);
    X.shared.envlink = L;
    return true;
  }
  function turn(z, x, y, f, redraw) {
    put(X.L.sun, z); put(X.csm.Z, z); put(X.csm.X, x); put(X.csm.Y, y);
    app.frame.sun.set(f);
    if (redraw) X.csm.dirty = true;
  }
  function drive() {
    if (!manual) return;
    if (!bind() || (!app.embedded && !app.renderer)) { setTimeout(drive, 50); return; }
    if (!app.embedded && !hooked) {
      hooked = true;
      const draw = app.renderer.frame;
      app.renderer.frame = function (enc, f, ...more) { L.tick(f.dt); return draw.call(this, enc, f, ...more); };
    }
    if (!L.active) wake();
  }
  function wake() { L.active = true; L.snap = true; emit(changes, true, L); }
  function rest() {
    L.active = false;
    L.restore();
    Object.assign(L, { time: REST, timeScale: 0, fast: false, snap: false, night: 0, lampLevel: 0, indoors: false });
    sky(REST, false, L.sun); sky(REST, true, L.moon);
    Object.assign(L.weather, WEATHER); L.weather.drift[0] = L.weather.drift[1] = 0;
    Object.assign(L.lightning, { flash: 0, armed: false, held: 0 });
    merge(L.game, L.ref.game);
    L.lamps.count = 0; shelter.live = false;
    Object.assign(L.movers, MOVERS); L.movers.lamps = [];
    if (block) upload();
    if (L.apply) try { L.apply(L); } catch (e) { fail(e); }
    emit(changes, false, L);
  }
  function upload() {
    const D = block.data, w = L.weather, b = L.lightning;
    const v = (i, x, y, z, a) => { D[i * 4] = x; D[i * 4 + 1] = y; D[i * 4 + 2] = z; D[i * 4 + 3] = a; };
    const v3 = (i, c, a) => v(i, c[0], c[1], c[2], a);
    v3(0, L.sun, L.time); v3(1, L.moon, L.night);
    v(2, w.rain, w.wetness, w.snowfall, w.snow); v(3, w.cloud, w.gloom, w.deck, w.through);
    v(4, w.fog, w.fogHeight, w.storm, L.lampLevel); v3(5, w.wind, L.clock);
    v(6, w.drift[0], w.drift[1], L.ground, L.active ? 1 : 0); v3(7, b.dir, b.flash);
    const n = L.lamps.count;
    v(8, n, 0, 0, 0);
    for (let i = 0; i < n; i++) {
      const l = L.lamps.list[i], o = HEAD + i * 4;
      v3(o, l.pos, l.range); v3(o + 1, l.color, l.decay); v3(o + 2, l.dir, l.cone);
      v(o + 3, Math.max(0, KINDS.indexOf(l.kind)), l.level, l.soft, l.own ? 1 : 0);
    }
    app.device.queue.writeBuffer(block.buffer, 0, D, 0, (HEAD + n * 4) * 4);
  }
  L.bind = bind;
  return L;
}
