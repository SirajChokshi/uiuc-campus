// r-mat part `wdeck`: the deck behind the openings of parking garages.
// The building baker fills each opening with a flat traced picture on materials named `parking`, whose `extra`
// names the game's style row. Here that picture gives way to a concrete deck traced per pixel: slab, girders, box
// columns and lamps. The opening's place in its storey is read back from the picture's uv and the style row.
// The deck lights itself, by daylight that follows the hour and by its lamps after dusk.
// No data, textures or bindings of its own. Switch c-r-mat-wdeck: off draws these faces as baked.
import { layerSig } from '../mips.js';

/** Kinds of baked opening. `up` and `down` are the two pictures of modelled openings; `shell` is a distant one. */
export const KIND = { up: 1, down: 2, shell: 3 };
/** Bits 24-30 of param: a tag no other material of family 0 uses, over the kind in bits 20-23. */
const TAG = 0x5d000000, MASK = 0x7f000000;
const MINE = `((s.param & ${MASK}u) == ${TAG}u)`;

/** Light levels in scene radiance. */
export const LOOK = {
  /** Daylight inside a deck, per unit of sky and of sun. */
  sky: 0.5, sun: 0.025,
  /** Share of that daylight in openings the game fills as city decks, which it keeps dimmer. */
  city: 0.5,
  /** Lamplight on the concrete by day, as a share of that daylight, and at full night. */
  dayLamp: 0.12, night: 0.45,
  /** A lamp fitting by day, times the daylight, and at night. */
  dayGlow: 3, nightGlow: 3,
};

const fl = (x) => { const s = String(+(+x).toPrecision(6)); return /[.e]/.test(s) ? s : s + '.0'; };
const near = (a, b) => Math.abs(a - b) < 0.002;

/** What a material of building layer L is to this part, or 0. */
export function kindOf(m, L) {
  const n = m?.name;
  if ((n !== 'parking' && n !== 'shell/parking') || (m.family && m.family !== 'standard') || m.param || !m.uv || (m.flags ?? 0) & (4 | 64 | 128)) return 0;
  const t = m.tex?.color, pic = L?.textures?.[t]?.name ?? '';
  if (t === undefined || t < 0) return 0;
  // Open decks: one storey of 3.2 m per unit of v, lit by emission. Grilles and screens stay as baked.
  if (m.tex.emissive !== t || !(m.emissive?.[0] > 0) || !near(m.uv[1], -1 / 3.2)) return 0;
  if (n !== 'parking') return KIND.shell;
  if (/^deck-p?up\b/.test(pic)) return KIND.up;
  if (/^deck-p?down\b/.test(pic)) return KIND.down;
  return 0;
}

/** Marks the materials in place. Families and flags stay, so surveys made offline still hold. */
export function mark(layers, plan) {
  const out = { count: 0 };
  // The renderer loads the style rows of the first layer that has them.
  const L = (layers ?? []).find((l) => l.bldg?.styles && (l.bldg.styleRow ?? 32) === 32);
  if (!L) return out;
  const M = L.materials ?? [], P = plan?.layers?.[L.name];
  let sig = null;
  for (let i = 0; i < M.length; i++) {
    const k = kindOf(M[i], L);
    if (!k) continue;
    if (P && sig === null) sig = layerSig(L);
    M[i] = { ...M[i], param: (TAG | (k << 20)) >>> 0 };
    out.count++;
  }
  if (sig && out.count) for (const q of [P, P.over]) if (q?.sig === sig) q.sig = layerSig(L);
  return out;
}

const HELP = /* wgsl */`
fn matDeckOff(v: f32, k: f32) -> f32 { return (fract(v / k + 0.5) - 0.5) * k; }
/** Integral of a pulse train of duty d. */
fn matDeckSum(x: f32, d: f32) -> f32 { return floor(x) * d + min(fract(x), d); }
/** Coverage of bars of duty d every unit of x, box filtered over w. */
fn matDeckBars(x: f32, d: f32, w: f32) -> f32 {
  let f = clamp(w, 1e-3, 4.0);
  return saturate((matDeckSum(x + f * 0.5, d) - matDeckSum(x - f * 0.5, d)) / f);
}
/** 1 inside an edge at signed distance e (negative inside), filtered over w. */
fn matDeckIn(e: f32, w: f32) -> f32 { return saturate(0.5 - e / max(w, 1e-4)); }
`;

const DECK = (env) => /* wgsl */`
const MAT_DECK_DEEP = 22.0;
const MAT_DECK_WARM = vec3f(1.0, 0.9, 0.76);

/** Light leaving the deck seen from (x, y) on its face, travelling (sx, sy) per metre inward. */
fn matDeckTrace(x: f32, y0: f32, sx0: f32, sy0: f32, pitch: f32, H: f32, level: f32, px: f32, day: vec3f, lamp: vec3f, glow: vec3f) -> vec3f {
  let sx = select(sx0, 1e-3, abs(sx0) < 1e-3); let sy = select(sy0, 1e-3, abs(sy0) < 1e-3);
  let roof = H - 0.3; let y = clamp(y0, 0.02, roof - 0.02);
  let under = roof - clamp(roof - 2.15, 0.3, 0.5);
  let half = pitch * 0.5;
  var t = min(max(select(-y, roof - y, sy > 0.0) / sy, 0.0), MAT_DECK_DEEP);
  var alb = vec3f(0.26, 0.255, 0.245);
  var face = 1.0; var through = 0.0; var lit = 0.0;

  // Girders on box columns, and the lamps hung ahead of each row; nearest first.
  for (var i = 0; i < 3; i++) {
    let z = 5.5 + f32(i) * 6.4; let zl = z - 2.7;
    if (t <= zl) { break; }
    let lx = abs(matDeckOff(x + sx * zl - half, pitch)); let ly = abs(y + sy * zl - (under - 0.06));
    let lw = max(0.06, px * 0.6);
    let g = matDeckIn(lx - 0.7, px) * matDeckIn(ly - lw, px) * sqrt(0.06 / lw);
    lit = max(lit, g);
    if (t <= z) { break; }
    let gy = y + sy * z;
    if (gy > under) { t = z; alb = vec3f(0.22, 0.215, 0.21); face = 1.0; break; }
    if (y + sy * (z + 0.5) > under) { t = (under - y) / sy; alb = vec3f(0.22, 0.215, 0.21); face = 0.55; }
    let cx = floor((x + sx * (z + 0.3)) / pitch + 0.5) * pitch;
    let a = (cx - 0.3 - x) / sx; let b = (cx + 0.3 - x) / sx;
    let enter = max(min(a, b), z);
    if (enter < min(max(a, b), z + 0.6) && enter < t) {
      t = enter;
      alb = select(vec3f(0.34, 0.33, 0.315), vec3f(0.45, 0.3, 0.06), y + sy * enter < 1.0);
      face = select(1.2, 0.7, enter > z + 0.001);
      break;
    }
    if (face < 0.6) { break; }
  }
  let hx = x + sx * t; let hy = y + sy * t;
  if (face == 1.0 && alb.r > 0.25) {
    let aa = px * (1.0 + t * 0.12);
    if (t < MAT_DECK_DEEP) {
      if (sy > 0.0) {
        // Stems of the precast tees run back from the face.
        alb *= mix(0.95, 0.58, matDeckBars(hx / 1.8, 0.14, aa / 1.8)); face = 0.8;
      } else {
        let stall = select(0.0, 1.0, t < 5.2 || (t > 12.5 && t < 17.5));
        alb = alb * 0.8 + vec3f(0.3 * stall * matDeckBars(hx / 2.8, 0.045, aa / 2.8)); face = 1.1;
      }
    } else {
      // The far side of the deck, open between its piers.
      through = step(1.1, hy) * step(hy, roof - 0.4) * step(0.5, abs(matDeckOff(hx, pitch)));
      alb = vec3f(0.2, 0.2, 0.195); face = 0.9;
    }
  }
  let c = alb * face;
  let reach = exp(-0.16 * t);
  let sun = day * vec3f(0.97, 0.98, 1.0) * (reach * 0.85 + 0.07);
  // Pools of lamplight under each fitting.
  let q = vec2f(matDeckOff(hx - half, pitch), matDeckOff(t - 2.8, 6.4));
  let cell = floor(vec2f(hx / pitch, (t + 0.4) / 6.4));
  let vary = 0.75 + 0.4 * fract((cell.x * 0.618 + cell.y * 0.382 + level * 0.27) * 5.31);
  let pool = (vary / (dot(q, q) * 0.3 + 1.0) * 1.5 + 0.14) * mix(1.0, 0.65, t / MAT_DECK_DEEP);
  var o = c * (sun + lamp * pool);
  o += day * vec3f(0.9, 0.97, 1.08) * (through * 0.16);
  return mix(o, glow, lit);
}

fn matDeckBay(s0: Surf, m: UMat, kind: u32) -> Surf {
  var s = s0;
  if (s.extra == 0u || f32(s.extra) > shU.giSize.w) { return s; }
  let row = s.extra - 1u;
  let A = shStyle(row, 0u); let F = shStyle(row, 3u);
  let bay = max(shStyle(row, 7u).w, 0.5); let lift = shStyle(row, 6u).w;
  let uv = m.uv / m.scale;
  let N = m.n;
  let rel = s.pos - shU.eye.xyz; let dist = max(length(rel), 1e-3); let V = rel / dist;

  var on = 0.0;
  ${env ? 'if (rEnvLive()) { on = smoothstep(0.15, 0.6, rEnvNight()); }' : ''}
  let sky = shLum(shU.amb.rgb); let key = shLum(shU.light.rgb);
  let plain = F.w >= -0.5;
  let open = (sky * ${fl(LOOK.sky)} + key * ${fl(LOOK.sun)}) * (1.0 - on) * select(${fl(LOOK.city)}, 1.0, plain);
  let day = mix(vec3f(1.0), shU.amb.rgb / max(sky, 1e-4), 0.12) * open;
  let lamp = MAT_DECK_WARM * mix(open * ${fl(LOOK.dayLamp)}, ${fl(LOOK.night)}, on);
  var o: vec3f;

  let v = uv.y / 3.2;
  if (kind < 3u && v < 0.06) {
    // Sides of the recess in front of the picture: concrete darkening inward.
    let inward = saturate((uv.x * m.scale.x - 0.35) / 0.25);
    let side = select(select(0.8, 1.15, N.y > 0.5), 0.6, N.y < -0.5);
    o = vec3f(0.25, 0.245, 0.235) * side * (day * mix(0.6, 1.0, inward) + lamp * 0.35);
  } else {
    // Where this point lies in the storey: x along the wall, y above the storey's floor.
    let up = select(0.0, max(lift, 0.0), plain);
    let fh = max(A.x, 0.5) + up; let wh = max(A.z, 0.2); let sill = A.w + up;
    let sound = fh > 2.2 && fh < 14.0 && sill < 3.0;
    let x = uv.x; var y = 0.0; var H = 3.4; var level = 0.0;
    if (kind < 3u) {
      // Modelled openings map each level of the opening onto a fixed band of the picture.
      let band = select(vec2f(0.12, 0.8), vec2f(0.3, 0.88), kind == 1u);
      let f = saturate(((v - 0.07) / 0.92 - band.x) / (band.y - band.x));
      if (sound && fh < 4.16 && wh < 4.16) { H = fh; y = sill + f * wh; }
      else { y = 0.3 + f * 2.7; }
      level += floor(s.pos.y - y + 0.5);
    } else {
      let w = v * A.x;
      let j = floor(w / max(A.x, 0.5)); let at = w - j * max(A.x, 0.5) + up;
      if (sound) {
        let k = max(floor(fh / 3.2 + 0.3), 1.0);
        H = fh / k; level = j * k + floor(at / H); y = at - floor(at / H) * H;
      } else { level = floor(w / H); y = w - level * H; }
    }
    let pitch = select(select(8.4, bay * 0.5, bay > 10.0 && bay <= 20.0), bay, bay >= 6.0 && bay <= 10.0);
    let T = shTangent(N);
    let inward = max(-dot(V, N), 0.08);
    let px = clamp(dist * shU.eye.w / sqrt(max(inward, 0.15)), 0.002, 2.0);
    let glow = MAT_DECK_WARM * mix(max(open * ${fl(LOOK.dayGlow)}, 0.25), ${fl(LOOK.nightGlow)}, on);
    // Far off the deck settles to its mean.
    o = vec3f(0.24) * (day * 0.33 + lamp * 0.55);
    let far = smoothstep(0.2, 0.5, px);
    if (far < 1.0) { o = mix(matDeckTrace(x, y, dot(V, T) / inward, V.y / inward, pitch, H, level, px, day, lamp, glow), o, far); }
  }
  // No albedo and some emission: the renderer shows this light as it is and keeps sun and street lamps off it.
  s.albedo = vec3f(0.0); s.emis = max(o, vec3f(1e-4)); s.rough = 1.0; s.metal = 0.0; s.n = N;
  matClass = MAT_CONCRETE;
  return s;
}
`;

export function wgsl(on, env) {
  return HELP + DECK(env) + /* wgsl */`
fn matDeckSurf(s: Surf) -> Surf {
  if (!${on}) { return s; }
  let m = uMat();
  if (!m.ok) { return s; }
  return matDeckBay(s, m, (s.param >> 20u) & 15u);
}
`;
}

const NIGHT = 'fn rnwFinal(s: Surf, base: vec3f) -> vec3f {';
/**
 * r-night lays an even glow over these materials after dusk and dims what they show. The traced deck carries its
 * own lamps, so that glow steps aside for it.
 */
export function guard(code, on) {
  if (!code.includes(NIGHT) || !code.includes('fn matDeckSurf(')) return code;
  return code.replace(NIGHT, `${NIGHT}\n  if (s.family == 0u && ${MINE} && ${on}) { return base; }`);
}

export default async (P) => {
  const K = mark(P.app.layers, P.app.mipsPlan);
  if (!K.count) return null;
  const on = P.on(), env = !!P.shared?.rEnv;
  let hooked = null, guarded = false;
  return {
    wgsl: wgsl(on, env),
    hooks: { surface: `if (s.family != 0u || !${MINE}) { return s; }\nreturn matDeckSurf(s);` },
    // r-night writes its code as the shader is built, after this hook is in place.
    resize() {
      const E = P.engine;
      if (!env || !E?.draw || hooked === E) return;
      hooked = E;
      const draw = E.draw;
      E.draw = (shade, src, L) => { const g = guard(shade, on); guarded ||= g !== shade; return draw(g, src, L); };
    },
    stats: () => ({ changed: K.count, guarded }),
  };
};
