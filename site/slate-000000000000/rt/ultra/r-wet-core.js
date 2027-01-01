import { roofWet } from './r-glass-roof.js';
import { rglassOn } from './r-glass-facade.js';
// Weather state shared by the r-wet parts. Inside the game the weather comes from the game's link (app.envlink);
// standalone it comes from ctx.shared.rEnv. Light levels always come from rEnv.

export const clamp01 = (x) => Math.min(1, Math.max(0, x));
export const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const mix = (a, b, t) => a + (b - a) * t;
export const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

/** Level of the cloud deck r-env-sky draws, so that haze and mirrored sky meet it. */
const DECK = [0.9, 0.96, 1.05], LATE = [0.04, 0.036, 0.038];
/** Below this the weather counts as clear and no pass runs. */
export const IDLE = 0.004;

/**
 * One state per engine, on ctx.shared.rWet.
 *   cloud, gloom, deck, rain, snow, storm, wet, snowCover, night   0..1
 *   fog       extinction per metre; fogHeight its scale height in metres; haze 0..1 presence of weather haze
 *   wind      [x, z] m/s
 *   light     rgb mean radiance of the sky that lights the scene
 *   air       rgb radiance of the haze
 *   flash     0..1 lightning, flashDir toward it. Written by the lightning part unless `external`.
 *   ground    ground height under the eye
 *   active    whether any weather shows
 *   cover     the shelter lookups
 *   link      the game's link while it is active, else null. link.lightning and link.lamps are there for parts.
 *   indoors   whether the player is inside a building
 */
export function weather(ctx) {
  const shared = ctx.shared;
  if (shared.rWet) return shared.rWet;
  const W = {
    cloud: 0.4, gloom: 0, deck: 0, rain: 0, snow: 0, storm: 0, wet: 0, snowCover: 0, night: 0,
    fog: 0.0005, fogHeight: 300, haze: 0, wind: [0, 0], light: [0.3, 0.3, 0.3], air: [0.4, 0.4, 0.4],
    flash: 0, flashDir: [0, 1, 0], external: false, ground: 0, time: 0, active: false, snap: false, cover: null, link: null, indoors: false,
  };
  let seen = -1, sent = 0;
  W.update = (f) => {
    if (seen === f.n) return W;
    seen = f.n;
    const E = shared.rEnv;
    if (!E) return W;
    const L = E.link ?? ctx.app?.envlink, K = L?.active && L.weather ? L : null;
    W.link = K;
    W.time = (W.time + Math.max(0, f.dt || 0)) % 3600;
    W.snap = !!E.snap || !!K?.snap;
    if (!E.live && !K) {
      if (W.active || W.cloud !== E.cloud) Object.assign(W, { cloud: E.cloud, gloom: 0, deck: 0, rain: 0, snow: 0, storm: 0, wet: 0, snowCover: 0, haze: 0, fog: E.fogDensity, flash: 0, active: false });
      return W;
    }
    let wind = E.wind;
    // r-env follows the link itself; only an older r-env leaves that to us.
    if (K && !E.link) {
      const w = K.weather;
      W.cloud = w.cloud; W.gloom = w.gloom; W.deck = w.deck ?? smooth(0.6, 1, w.cloud); W.rain = w.rain; W.snow = w.snowfall; W.storm = w.storm;
      W.wet = w.wetness; W.snowCover = w.snow; W.night = K.night ?? E.night; W.fog = w.fog; W.fogHeight = w.fogHeight;
      wind = w.wind ?? E.wind; W.indoors = !!K.indoors;
    } else {
      W.cloud = E.cloud; W.gloom = E.gloom; W.deck = E.deck; W.rain = E.rain; W.snow = E.snow; W.storm = E.storm;
      W.wet = E.wet; W.snowCover = E.snowCover; W.night = E.night; W.fog = E.fogDensity; W.fogHeight = E.fogHeight; W.indoors = !!(E.indoors ?? K?.indoors);
    }
    // The game shows no snow in play.
    W.snow = 0; W.snowCover = 0;
    W.haze = smooth(0.0007, 0.0012, W.fog);
    W.wind[0] = wind[0]; W.wind[1] = wind[2];
    const y = E.sunDir[1], dl = 0.6 * 0.2 ** W.gloom * (0.55 + 0.45 * smooth(0, 0.6, y)) * smooth(-0.14, 0.12, y) * 0.69, late = smooth(0.02, -0.2, y);
    const thick = smooth(0.004, 0.02, W.fog) * 0.9;
    for (let i = 0; i < 3; i++) {
      W.light[i] = E.skyColor[i];
      const deck = E.deckColor ? E.deckColor[i] : DECK[i] * dl + LATE[i] * late;
      W.air[i] = mix(mix(E.fogColor[i], deck, W.deck), E.fogColor[i] * 0.8, thick);
    }
    // The game's own lightning wins over ours.
    const B = K?.lightning;
    if (B) { W.external = true; W.flash = clamp01(B.flash || 0); for (let i = 0; i < 3; i++) W.flashDir[i] = B.dir[i]; }
    else {
      if (E.driven && !E.owns && E.flash !== sent) W.external = true;
      if (W.external) { W.flash = E.flash; for (let i = 0; i < 3; i++) W.flashDir[i] = E.flashDir[i]; }
    }
    const g = Number.isFinite(K?.ground) ? K.ground : W.cover?.ground(f.eye[0], f.eye[2]);
    W.ground = g ?? (f.car ? f.car[1] : f.eye[1] - 1.7);
    W.active = W.deck > IDLE || W.wet > IDLE || W.rain > IDLE || W.snow > IDLE || W.snowCover > IDLE || W.haze > IDLE || W.storm > IDLE || W.flash > IDLE;
    return W;
  };
  /** Hands our lightning to the environment, which lifts the ambient light with it. */
  W.publish = () => {
    const E = shared.rEnv;
    if (!E || (W.external && !W.link?.lightning)) return;
    E.flash = sent = W.flash;
    for (let i = 0; i < 3; i++) E.flashDir[i] = W.flashDir[i];
  };
  return (shared.rWet = W);
}

/**
 * Shelter lookups for a pass. `W.cover`, when present, supplies
 *   wgsl(group, binding) -> WGSL declaring its bindings from `binding` on and
 *     fn rwCover(p: vec3f) -> vec4f   x: 0..1 share of rain that reaches p (1 open, 0 under a roof, between under trees)
 *                                     y: world height of the ground at p.xz
 *                                     z: world height of the topmost cover at p.xz
 *                                     w: 1 inside the map, fading to 0 outside
 *     fn rwGround(p: vec3f) -> RwGround  what the ground at p.xz is; see GROUND below
 *   resources: list bound from `binding` on, at most 6
 *   ground(x, z) -> number | null
 * Without a map everything is open.
 */
/**
 * RwGround: kind (one of RW_*), low 0..1 (how readily water gathers here: 0.5 ordinary, 1 a hollow or gutter),
 * known 0..1 (0 outside the map or without data).
 */
export const GROUND = /* wgsl */`
const RW_UNKNOWN = 0u; const RW_ROAD = 1u; const RW_PAVED = 2u; const RW_GRASS = 3u; const RW_CROP = 4u;
const RW_GRAVEL = 5u; const RW_SOIL = 6u; const RW_WOODS = 7u; const RW_WATER = 8u;
struct RwGround { kind: u32, low: f32, known: f32 };
`;
const NO_GROUND = 'fn rwGround(p: vec3f) -> RwGround { return RwGround(RW_UNKNOWN, 0.5, 0.0); }\n';

export function cover(W, group, binding) {
  const w = W.cover ? W.cover.wgsl(group, binding) : 'fn rwCover(p: vec3f) -> vec4f { return vec4f(1.0, -1e4, -1e4, 0.0); }\n';
  return { wgsl: GROUND + w + (w.includes('fn rwGround(') ? '' : NO_GROUND), resources: W.cover?.resources ?? [] };
}

/**
 * A full-screen pass compiled at load. Weather passes sit idle through a clear boot, so they are kept out of
 * first3's record, which would otherwise leave their compile to the first rainy frame.
 */
export function pass(ctx, label, code, targets, extra = {}) {
  const { device, G } = ctx;
  const module = device.createShaderModule({ label, code: ctx.FULLSCREEN + (label === 'surf' && rglassOn(ctx.Q) ? roofWet(code) : code) });
  const P = { label, pipe: null, layout: null };
  const desc = { label: 'rwet.' + label, layout: 'auto', vertex: { module, entryPoint: 'vs' }, fragment: { module, entryPoint: 'fs', targets: targets.map((t) => (typeof t === 'string' ? { format: t } : t)) }, ...extra };
  if (extra.vertex) desc.vertex = { module, ...extra.vertex };
  G.pending.push(device.createRenderPipelineAsync(desc).then((p) => { P.pipe = p; P.layout = p.getBindGroupLayout(0); }, (e) => { throw new Error(`r-wet pass ${label}: ${e.message}`); }));
  return P;
}
