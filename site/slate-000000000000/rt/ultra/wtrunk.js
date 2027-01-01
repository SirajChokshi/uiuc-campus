// Keeps trees out of the view between a trailing camera and the player, as the live game does
// (src/modules/nature/realism/trees-clear.ts and trees-trunk.ts at e06f34737):
//   - leaves close to the camera, and in the way from the camera to the player, dither away
//   - the trunk most in the way of a player on foot dithers away with the limbs that fork from it
// Shadows stay.
//
// Culling gives the clusters that reach into those volumes the one fade code the engine never uses, and the
// fade test of the scenery shader clears their pixels. Every other cluster draws as before. Both read this
// frame's values from a spare row of the renderer's material table.
// Runs in the embedded engine, where `frame.car` holds the player's feet.
//   ?off=wtrunk                 leaves trees whole; toggles live
//   app.trunks.riding = true    set by the host while the player is in a vehicle: trunks stay, leaves still clear
import { FAMILY } from '../format.js';
import { CU_VIEW, MAXV } from '../render-cull.js';
import { trunkEase } from '../steady-nleaf-trunk.js';

/** Height above the feet that the cleared way aims at. */
const AIM = 1.1;
/** Beyond this the camera follows a vehicle, and trunks are left alone. */
const FARTHEST = 7;
/** Metres beside the bark over which a trunk comes back. */
const SOFT = 0.35;
/** Trunk radius per metre of tree height, about what the live game gives its species. */
const GIRTH = 0.021;
/** Fade code of clusters to clear. uFadeOf never returns it. */
const CODE = 128;

const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const swap = (s, a, b) => { if (!s.includes(a)) throw new Error(`wtrunk: anchor missing: ${a}`); return s.replace(a, () => b); };
const leafy = (m) => (typeof m?.family === 'number' ? m.family : FAMILY[m?.family ?? 'standard']) === FAMILY.foliage;

/** Distance from the eye to the middle of the player at `at` when the camera trails them, else 0. */
export function trailing(eye, view, at) {
  const x = at[0] - eye[0], y = at[1] + AIM - eye[1], z = at[2] - eye[2], d = Math.hypot(x, y, z);
  return d > 1 && d < 14 && -(x * view[2] + y * view[6] + z * view[10]) / d > 0.6 ? d : 0;
}

/** How much of a trunk at (x, y, z) to clear, 0..1, so that it neither fills the lens nor hides the player. */
export function inWay(eye, at, x, y, z, trunk) {
  const sx = at[0] - eye[0], sz = at[2] - eye[2], len = Math.hypot(sx, sz);
  if (len < 0.8 || len > FARTHEST || eye[1] < y || eye[1] - y > 6 || Math.abs(at[1] - y) > 3) return 0;
  const ux = sx / len, uz = sz / len, rx = x - eye[0], rz = z - eye[2];
  const along = rx * ux + rz * uz, off = Math.abs(rx * uz - rz * ux);
  const bark = Math.max(0.12, trunk);
  const wide = bark + 0.3 + 0.15 * Math.min(1, Math.max(0, along / len));
  const between = (1 - smooth(wide, wide + SOFT, off)) * smooth(-0.6, -0.2, along) * (1 - smooth(len - 0.7, len - 0.3, along));
  const close = 1 - smooth(bark + 0.35, bark + 0.35 + SOFT, Math.hypot(rx, rz));
  return Math.max(between, close) * (1 - smooth(FARTHEST - 1, FARTHEST, len));
}

/**
 * The tree kits in the layers. `spans` are [from, to) runs of their material rows and `height` maps model ids to
 * the kit tree's height; both count across layers, as the loader does.
 */
export function kits(layers) {
  const spans = [], height = new Map();
  let mat = 0, model = 0;
  for (const L of layers ?? []) {
    const mats = L.materials ?? [], of = new Map();
    for (const t of L.trees?.lib?.index?.trees ?? []) {
      if (!t || !Array.isArray(t.mats) || !Number.isInteger(t.m0) || t.m0 < 0 || t.m0 + t.mats.length > mats.length) continue;
      // A usable tree has leaves that fade; kits leave placeholders for trees drawn only far off.
      if (!t.mats.some((q, i) => q && leafy(mats[t.m0 + i]) && (mats[t.m0 + i].flags ?? 0) & 32)) continue;
      spans.push([mat + t.m0, mat + t.m0 + t.mats.length]);
      of.set(`u_${t.id}`, t.h > 0 ? t.h : 10);
    }
    (L.models ?? []).forEach((m, i) => { const h = of.get(m?.name); if (h) height.set(model + i, h); });
    mat += mats.length; model += L.models?.length ?? 0;
  }
  spans.sort((a, b) => a[0] - b[0]);
  const joined = [];
  for (const s of spans) { const l = joined.at(-1); if (l && s[0] <= l[1]) l[1] = Math.max(l[1], s[1]); else joined.push([...s]); }
  return { spans: joined, height, materials: mat };
}

/** Trunks of the resident trees. */
export function stems(height) {
  const held = new Map();
  let count = 0;
  return {
    get count() { return count; },
    /** Keeps the trunks among instance records `u`, whose model ids start at `base`. */
    add(id, u, base = 0) {
      const f = new Float32Array(u.buffer, u.byteOffset, u.length);
      let n = 0;
      for (let i = 0; i < f.length; i += 16) if (f[i + 14] <= 0 && height.has(u[i + 12] + base)) n++;
      if (!n) return;
      const s = new Float32Array(n * 4), b = [Infinity, Infinity, -Infinity, -Infinity];
      for (let i = 0, o = 0; i < f.length; i += 16) {
        const h = f[i + 14] <= 0 && height.get(u[i + 12] + base);
        if (!h) continue;
        const x = f[i + 3], z = f[i + 11];
        s[o] = x; s[o + 1] = f[i + 7]; s[o + 2] = z; s[o + 3] = Math.min(1.1, Math.max(0.08, h * Math.abs(f[i + 5]) * GIRTH)); o += 4;
        b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], z); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], z);
      }
      held.set(id, { s, b }); count += n;
    },
    drop(id) { const h = held.get(id); if (h) { count -= h.s.length / 4; held.delete(id); } },
    /** Writes the trunk most in the way and its share to `out`; out[3] is 0 for none. */
    worst(eye, at, d, out) {
      out[3] = 0;
      if (!(d > 0 && d < FARTHEST + 0.5)) return out;
      let most = 0;
      const cx = (eye[0] + at[0]) / 2, cz = (eye[2] + at[2]) / 2, r = d / 2 + 2;
      for (const { s, b } of held.values()) {
        if (cx + r < b[0] || cx - r > b[2] || cz + r < b[1] || cz - r > b[3]) continue;
        for (let i = 0; i < s.length; i += 4) {
          if ((s[i] - cx) ** 2 + (s[i + 2] - cz) ** 2 > r * r) continue;
          const k = inWay(eye, at, s[i], s[i + 1], s[i + 2], s[i + 3]);
          if (k > most) { most = k; out[0] = s[i]; out[1] = s[i + 1]; out[2] = s[i + 2]; out[3] = k; }
        }
      }
      return out;
    },
  };
}

const inKit = (spans) => `fn tkTree(m: u32) -> bool { return ${spans.map(([a, b]) => `(m >= ${a}u && m < ${b}u)`).join(' || ')}; }`;

/** Culling that marks the tree clusters reaching into the cleared volumes. */
export function cullWGSL(src, spans, row) {
  const s = swap(src, 'fn uPad(', /* wgsl */`${inKit(spans)}
/** Whether the segment from the eye along seg passes through the box at c with half extents e. */
fn tkCrosses(c: vec3f, e: vec3f, seg: vec3f) -> bool {
  let inv = 1.0 / select(seg, vec3f(1e-5), abs(seg) < vec3f(1e-5));
  let a = (c - e) * inv; let b = (c + e) * inv;
  let lo = min(a, b); let hi = max(a, b);
  return max(max(lo.x, lo.y), max(lo.z, 0.0)) <= min(min(hi.x, hi.y), min(hi.z, 1.0));
}
/** Whether cluster c, centred at p, reaches into what is cleared. */
fn tkTouches(c: Cl, x: X, p: vec3f) -> bool {
  if ((c.info & 16u) == 0u || (c.info & 3u) > 1u || !tkTree(c.mat)) { return false; }
  let way = bitcast<vec4f>(tab[${row}u]);
  let e = boxOf(x, extOf(c)) + vec3f(uPad(c));
  if ((tab[T_MAT + c.mat * 4u + 1u].w & 255u) == 3u) {
    let ray = p - U.eye.xyz;
    let on = way.w > 0.0;
    if (length(max(abs(ray) - e, vec3f(0.0))) < select(2.0, 2.5, on)) { return true; }
    if (!on) { return false; }
    let seg = way.xyz - U.eye.xyz; let dir = seg / way.w;
    let off = length(ray - dir * clamp(dot(ray, dir), 0.0, way.w));
    return off - c.s.w * scaleOf(x) - uPad(c) < 1.85 && tkCrosses(ray, e + vec3f(1.85), seg * (1.0 + 0.6 / way.w));
  }
  let stem = bitcast<vec4f>(tab[${row + 1}u]);
  let q = p - stem.xyz;
  return stem.w > 0.0 && q.y - e.y < 6.0 && length(max(abs(q.xz) - e.xz, vec2f(0.0))) < clamp(q.y + e.y, 0.0, 6.0) * 0.45 + 1.4;
}
fn uPad(`);
  const at = 'let p = apply(x, c.s.xyz); let r = c.s.w * scaleOf(x) + pad;';
  return swap(s, at, `${at}
    if (distance(p, U.eye.xyz) - r < U.views[${MAXV - 1}].lim.w && uFade == 0u && tkTouches(c, x, p)) { uFade = ${CODE}u; }`);
}

/** Hands a fragment's place and material to the fade test. `cutShape` in ufast-plan.js lets it pass. */
const TAKE = 'tkAt = vec4f(o.pos, f32(o.id.x)); ';

/** The scenery shader whose fade test clears marked clusters. */
export function drawWGSL(src, row) {
  const KEEP = 'if (!uKeep(o.id.w, o.clip.xy)) { discard; }';
  if (src.split(KEEP).length !== 3) throw new Error('wtrunk: fade test has another shape');
  let s = swap(src, 'fn uKeep(code: u32, px: vec2f) -> bool {', /* wgsl */`var<private> tkAt: vec4f;
/** Share of the fragment at tkAt that is cleared. */
fn tkClear() -> f32 {
  if ((slTab[SL_MAT + u32(tkAt.w) * 4u + 1u].w & 255u) == 3u) {
    let way = bitcast<vec4f>(slTab[${row}u]);
    let ray = tkAt.xyz - F.eye.xyz;
    let len = max(way.w, 0.01);
    let dir = (way.xyz - F.eye.xyz) / len;
    let on = smoothstep(0.5, 1.0, way.w);
    let along = dot(ray, dir);
    let off = length(ray - dir * clamp(along, 0.0, len));
    let wide = mix(1.0, 1.35, saturate(along / len));
    let blocking = (1.0 - smoothstep(wide, wide + 0.5, off)) * (1.0 - smoothstep(len + 0.15, len + 0.6, along)) * on;
    let reach = on * 0.5 + 1.2;
    return max(1.0 - smoothstep(reach, reach + 0.8, length(ray)), blocking);
  }
  // The trunk goes whole, with the limbs that fork from it; higher up the wood returns.
  let stem = bitcast<vec4f>(slTab[${row + 1}u]);
  let up = tkAt.y - stem.y;
  let girth = max(up, 0.0) * 0.45 + 0.9;
  return (1.0 - smoothstep(girth, girth + 0.5, length(tkAt.xz - stem.xz))) * (1.0 - smoothstep(4.5, 6.0, up)) * stem.w;
}
fn uKeep(code: u32, px: vec2f) -> bool {`);
  s = swap(s, '  let t = f32(code & 127u) / 128.0;', `  if (code == ${CODE}u) { return z >= tkClear(); }\n  let t = f32(code & 127u) / 128.0;`);
  return s.replaceAll(KEEP, TAKE + KEEP);
}

const NONE = { cull: (s) => s, draw: (s) => s, knobs() {}, add() {}, drop() {}, send() {} };

/** Tree clearing for an engine configured as `o`. engine-core.js and render.js call into what this returns. */
export function trunks(app, o) {
  const { spans, height, materials } = app.embedded && o.fade ? kits(app.layers) : { spans: [] };
  if (!spans.length) return NONE;
  const sw = app.switch?.('wtrunk') ?? { on: true };
  const S = stems(height), U = new Float32Array(8), was = new Float32Array(8).fill(NaN), stem = U.subarray(4), ease = trunkEase(app);
  const T = (app.trunks = { on: false, why: '', riding: false, way: 0, cleared: 0, get trees() { return S.count; } });
  let row = -1, owed = false;
  const patch = (src, make) => { try { return make(); } catch (e) { row = -1; T.on = false; T.why = String(e?.message ?? e); console.warn(T.why); return src; } };
  return {
    add: S.add, drop: S.drop, way: U,
    draw(src, L) {
      // Midway through the rows the renderer keeps spare after the declared materials.
      const spare = (L.inst - L.mat) / 4 - materials;
      if (!(spare >= 2)) return patch(src, () => { throw new Error('wtrunk: no spare material row'); });
      row = L.mat + (materials + (spare >> 1)) * 4;
      return patch(src, () => drawWGSL(src, row));
    },
    cull(src) {
      if (row < 0) return src;
      const out = patch(src, () => cullWGSL(src, spans, row));
      T.on = row >= 0;
      return out;
    },
    knobs(cu, at, f, cap) {
      const on = !cap && T.on && sw.on, reach = at + (MAXV - 1) * CU_VIEW + 3;
      cu[reach] = -1e9;
      if (cap) return;
      const p = f.car, d = on && p && app.roam?.anchored !== false ? trailing(f.eye, f.view, p) : 0;
      U[0] = d ? p[0] : 0; U[1] = d ? p[1] + AIM : 0; U[2] = d ? p[2] : 0; U[3] = d;
      if (T.riding || !d) U[7] = 0; else S.worst(f.eye, p, d, stem);
      ease(stem, f);
      T.way = d; T.cleared = U[7];
      owed = on;
      // Nothing farther from the eye than this is cleared; the spare limit of the last culling view carries it.
      if (on) cu[reach] = 1 + Math.max(d ? Math.max(2.5, d + 1.85) : 2, U[7] > 0 ? Math.hypot(U[4] - f.eye[0], U[5] - f.eye[1], U[6] - f.eye[2]) + 10 : 0);
    },
    /** Hands this frame's values to the table. */
    send(tab) {
      if (!owed) return;
      for (let i = 0; i < 8; i++) if (U[i] !== was[i]) { was.set(U); app.device.queue.writeBuffer(tab, row * 16, U); return; }
    },
  };
}
