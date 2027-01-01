// Dissolves shrubs, flowers, reeds and crops that the camera passes through, so that leaf cards crossing the near
// plane do not snap in and out over the whole view. A narrow way from a trailing camera toward the player clears
// too and ends short of them, leaving the growth around their legs. Shadows stay.
//
// It rides on the clearing of trees (rt/ultra/wtrunk.js): culling gives the plant clusters that reach into the
// cleared volume the same spare fade code, and the fade test of the scenery shader dissolves their pixels. No
// pipeline or binding is added, and clusters further off draw as before.
//   ?off=steady-ngrass-near   leaves planting whole; toggles live
import { trailing } from './ultra/wtrunk.js';
import { easeLeaves } from './steady-temporal-leaf.js';

const NAME = 'steady-ngrass-near';
/** Fade code uFadeOf never returns. */
const CODE = 128;
const AIM = 1.1;
/** Metres from the eye inside which planting is gone and beyond which it is whole, for a trailing camera and for any other. */
export const NEAR = { trail: [0.9, 2.0], own: [0.3, 0.8] };
/** Half width of the cleared way at the eye and at the player, its soft edge, and how far short of the player it ends. */
export const WAY = { from: 0.6, to: 0.5, soft: 0.45, short: 0.4, ease: 0.7 };
/** Furthest a trailing camera stands from the player (wtrunk.js). */
const FARTHEST = 14;
/** Seconds over which the reach follows a change between a trailing camera and another. */
const FOLLOW = 0.25;

const f = (v) => v.toFixed(3);
const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const swap = (s, a, b) => { if (!s.includes(a)) throw new Error(`${NAME}: anchor missing: ${a}`); return s.replace(a, () => b); };

/** Shrubs and ornamental grass of the plant baker (mode 5 or 6 with a radius). */
export function isPlant(m) {
  const p = (m?.param ?? 0) >>> 0, mode = (p >>> 8) & 15;
  return (m?.family === 'foliage' || m?.family === 3) && ((p >>> 20) & 15) === 10 && (mode === 5 || mode === 6) && p >>> 24 !== 0;
}
const IS = (tab, at) => /* wgsl */`fn ngPlant(m: u32) -> bool {
  let p = ${tab}[${at} + m * 4u + 3u].w; let mode = (p >> 8u) & 15u;
  return (${tab}[${at} + m * 4u + 1u].w & 255u) == 3u && ((p >> 20u) & 15u) == 10u && (mode == 5u || mode == 6u) && (p >> 24u) != 0u;
}
`;

/** Share of planting cleared at offset `r` from the eye. `way` is the offset of the player's middle, `d` its length, `k` 0..1 how far the camera trails. */
export function cleared(r, way, d, k) {
  const a = NEAR.own[0] + (NEAR.trail[0] - NEAR.own[0]) * k, b = NEAR.own[1] + (NEAR.trail[1] - NEAR.own[1]) * k;
  const near = 1 - smooth(a, b, Math.hypot(...r));
  if (!(d > 0) || k <= 0) return near;
  const u = way.map((v) => v / d), along = r[0] * u[0] + r[1] * u[1] + r[2] * u[2];
  const off = Math.hypot(r[0] - u[0] * along, r[1] - u[1] * along, r[2] - u[2] * along);
  const wide = WAY.from + (WAY.to - WAY.from) * Math.min(1, Math.max(0, along / d));
  return Math.max(near, k * (1 - smooth(wide, wide + WAY.soft, off)) * (1 - smooth(d - WAY.short - WAY.ease, d - WAY.short, along)));
}

// Row `row`: the player's middle and its distance from the eye. Row `row + 1`: x how far the camera trails, y how far
// from the eye anything is cleared (0 when off).
export function cullWGSL(src, row) {
  const wide = f(Math.max(WAY.from, WAY.to) + WAY.soft);
  const s = swap(src, 'fn uPad(', /* wgsl */`${IS('tab', 'T_MAT')}fn ngTouches(c: Cl, x: X, p: vec3f, r: f32) -> bool {
  let s = bitcast<vec2f>(tab[${row + 1}u].xy);
  let ray = p - U.eye.xyz;
  if (length(ray) - r >= s.y || !ngPlant(c.mat)) { return false; }
  let e = boxOf(x, extOf(c)) + vec3f(uPad(c));
  let k = s.x;
  if (length(max(abs(ray) - e, vec3f(0.0))) < mix(${f(NEAR.own[1])}, ${f(NEAR.trail[1])}, k)) { return true; }
  let way = bitcast<vec4f>(tab[${row}u]);
  if (way.w <= 0.0 || k <= 0.0) { return false; }
  let dir = (way.xyz - U.eye.xyz) / way.w;
  let off = length(ray - dir * clamp(dot(ray, dir), 0.0, way.w));
  return off - length(e) < ${wide};
}
fn uPad(`);
  const at = 'let p = apply(x, c.s.xyz); let r = c.s.w * scaleOf(x) + pad;';
  return swap(s, at, `${at}
    if ((c.info & 3u) == 1u && uFade == 0u && distance(p, U.eye.xyz) - r < ${f(FARTHEST)} && ngTouches(c, x, p, r)) { uFade = ${CODE}u; }`);
}

const KEEP = 'if (!uKeep(o.id.w, o.clip.xy)) { discard; }';
const TEST = `if (code == ${CODE}u) { return z >= tkClear(); }`;

export function drawWGSL(src, row) {
  let s = src;
  if (!s.includes(TEST)) {
    // Without tree clearing the same scaffolding is put in, in the form ufast's cutout prepass accepts.
    if (s.split(KEEP).length !== 3) throw new Error(`${NAME}: fade test has another shape`);
    s = swap(s, 'fn uKeep(code: u32, px: vec2f) -> bool {', 'var<private> tkAt: vec4f;\nfn tkClear() -> f32 { return 0.0; }\nfn uKeep(code: u32, px: vec2f) -> bool {');
    s = swap(s, '  let t = f32(code & 127u) / 128.0;', `  ${TEST}\n  let t = f32(code & 127u) / 128.0;`);
    s = s.replaceAll(KEEP, 'tkAt = vec4f(o.pos, f32(o.id.x)); ' + KEEP);
  }
  s = swap(s, 'fn uKeep(code: u32, px: vec2f) -> bool {', /* wgsl */`${IS('slTab', 'SL_MAT')}fn ngClear() -> f32 {
  if (!ngPlant(u32(tkAt.w))) { return tkClear(); }
  let ray = tkAt.xyz - F.eye.xyz;
  let k = bitcast<f32>(slTab[${row + 1}u].x);
  let near = 1.0 - smoothstep(mix(${f(NEAR.own[0])}, ${f(NEAR.trail[0])}, k), mix(${f(NEAR.own[1])}, ${f(NEAR.trail[1])}, k), length(ray));
  let way = bitcast<vec4f>(slTab[${row}u]);
  if (way.w <= 0.0 || k <= 0.0 || near >= 1.0) { return near; }
  let dir = (way.xyz - F.eye.xyz) / way.w;
  let along = dot(ray, dir);
  let wide = mix(${f(WAY.from)}, ${f(WAY.to)}, saturate(along / way.w));
  let open = (1.0 - smoothstep(wide, wide + ${f(WAY.soft)}, length(ray - dir * along))) * (1.0 - smoothstep(way.w - ${f(WAY.short + WAY.ease)}, way.w - ${f(WAY.short)}, along));
  return max(near, open * k);
}
fn uKeep(code: u32, px: vec2f) -> bool {`);
  return swap(s, TEST, `if (code == ${CODE}u) { return z >= ngClear(); }`);
}

/** Adds the clearing of planting to what `trunks` of wtrunk.js returned. */
export function nearPlants(app, o, tk) {
  tk = easeLeaves(app, tk);
  let materials = 0, any = false;
  for (const L of app.layers ?? []) for (const m of L.materials ?? []) { materials++; any ||= isPlant(m); }
  if (!app.embedded || !o.fade || o.views || !any) return tk;
  const sw = app.switch?.(NAME) ?? { on: true };
  const S = (app.nearPlants = { on: false, why: '', trail: 0 });
  const U = new Float32Array(8), was = new Float32Array(8).fill(NaN);
  let row = -1, owed = false, k = -1;
  const last = [0, 0, 0];
  const patch = (src, make) => { try { return make(); } catch (e) { row = -1; S.on = false; S.why = String(e?.message ?? e); console.warn(S.why); return src; } };
  return {
    ...tk,
    draw(src, L) {
      const out = tk.draw(src, L), spare = (L.inst - L.mat) / 4 - materials;
      if (!(spare >= 4)) return patch(out, () => { throw new Error(`${NAME}: no spare material row`); });
      // Three quarters through the spare rows; tree clearing takes the middle one.
      row = L.mat + (materials + Math.max((spare >> 1) + 1, (spare * 3) >> 2)) * 4;
      return patch(out, () => drawWGSL(out, row));
    },
    cull(src) {
      const out = tk.cull(src);
      if (row < 0) return out;
      const r = patch(out, () => cullWGSL(out, row));
      S.on = row >= 0;
      return r;
    },
    knobs(cu, at, f, cap) {
      tk.knobs(cu, at, f, cap);
      if (cap || !S.on) return;
      owed = true;
      if (!sw.on) { U[5] = 0; return; }
      const p = f.car, d = p && app.roam?.anchored !== false ? trailing(f.eye, f.view, p) : 0;
      const jump = Math.hypot(f.eye[0] - last[0], f.eye[1] - last[1], f.eye[2] - last[2]) > 8;
      last[0] = f.eye[0]; last[1] = f.eye[1]; last[2] = f.eye[2];
      const goal = d > 0 ? 1 : 0, step = Math.max(f.dt || 0, 0) / FOLLOW;
      k = k < 0 || jump ? goal : goal > k ? Math.min(goal, k + step) : Math.max(goal, k - step);
      S.trail = k;
      // While easing out the way keeps pointing at the player.
      let len = d;
      if (p) { U[0] = p[0]; U[1] = p[1] + AIM; U[2] = p[2]; if (!d && k > 0) len = Math.hypot(U[0] - f.eye[0], U[1] - f.eye[1], U[2] - f.eye[2]); }
      U[3] = len > 0.5 ? len : 0; U[4] = k;
      U[5] = Math.max(NEAR.own[1] + (NEAR.trail[1] - NEAR.own[1]) * k, k > 0 ? U[3] : 0) + 0.1;
    },
    send(tab) {
      tk.send(tab);
      if (!owed) return;
      owed = false;
      for (let i = 0; i < 6; i++) if (U[i] !== was[i]) { was.set(U); app.device.queue.writeBuffer(tab, row * 16, U); return; }
    },
  };
}
