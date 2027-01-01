// wpond2: what still water mirrors, traced across the lit frame as the game's Ultra water does
// (world/realism/water-leap.ts, water-mirror-leap.ts).
// The trace runs at half resolution after the frame is lit. The next frame's water reads it back where the same
// point of the surface lay, and walks the reflection grid only where the screen held nothing.
// ?wpond2=0 leaves it out; c-wland-mirror switches it live.
import { bodyBytes, bodyFrame, bodyTrace } from './gwbody.js';
import { decl, fl } from '../shade-gpu.js';
import { SCREEN } from '../shade-screen.js';
import { mul } from '../math.js';
import { LIVE } from './merge-pack.js';
import { heldSize } from '../steady-nground-mirror.js';

export const MIRROR = {
  steps: 20, refine: 4,
  reach: 400,     // metres a ray travels
  far: 260,       // view depth at which the trace has faded out
  most: [960, 600], // largest trace
  ripple: 0.007,  // slope of the ripples the trace follows
  spread: 0.012,  // how fast the lobe opens along the ray
  side: 0.08,     // share of the width a ray may run past either edge
  sky: 1.3,       // gain on sky seen on screen
  near: 120,      // metres from a cell holding water within which the trace runs
};

const K = (n) => fl(MIRROR[n]);

/** Read side, in the lighting shader. */
export const READ_WGSL = /* wgsl */`
struct Wpond2U { m: mat4x4f, k: vec4f }; // k: xy scale to the used part, zw its limit
/** Premultiplied radiance the screen showed in the mirror at world point p, and how far to trust it. */
fn wpond2Seen(p: vec3f) -> vec4f {
  if (wpond2U.k.x <= 0.0) { return vec4f(0.0); }
  let c = wpond2U.m * vec4f(p, 1.0);
  if (c.w <= 0.0) { return vec4f(0.0); }
  let uv = c.xy / c.w * vec2f(0.5, -0.5) + 0.5;
  if (any(uv < vec2f(0.0)) || any(uv > vec2f(1.0))) { return vec4f(0.0); }
  return textureSampleLevel(wpond2T, shLin, min(uv * wpond2U.k.xy, wpond2U.k.zw), 0.0);
}
`;

function traceWGSL(ctx, look) {
  return ctx.COMMON + ctx.GBUF_WGSL + decl(['u:shU:ShU', 'd:depthT', 't:g0', 't:colT', 's:lin', 'u:trU:vec4f']) + SCREEN + /* wgsl */`
const SKY = 5000.0;
fn isWet(g: vec4f) -> bool { return abs(g.w * 255.0 - 3.0) < 0.5 && g.z <= 0.2; }
fn fold(s: vec2f) -> vec2f { return vec2f(1.0 - abs(1.0 - abs(s.x)), s.y); }
fn tap(q: vec2f) -> vec3f { return clamp(textureSampleLevel(colT, lin, fold(q), 0.0).rgb, vec3f(0.0), vec3f(16.0)); }
fn tame(c: vec3f, knee: f32) -> vec3f { let l = shLum(c); let o = max(l - knee, 0.0); return c * ((min(l, knee) + o / (o / knee + 1.0)) / max(l, 1e-5)); }
fn sat(c: vec3f, k: f32) -> vec3f { return max(mix(vec3f(shLum(c)), c, k), vec3f(0.0)); }
fn dayK() -> f32 { return smoothstep(0.06, 0.22, shU.sun.y) * smoothstep(0.3, 1.5, shLum(shU.light.rgb)); }

@fragment fn fs(i: FsIn) -> @location(0) vec4f {
  let size = trU.xy;
  let hiP = vec2i(shU.size.xy) - 1;
  let at = i.pos.xy / size;
  let span = shU.size.xy / size;
  var px = min(vec2i(at * shU.size.xy), hiP);
  var g = textureLoad(g0, px, 0);
  // A texel beside an edge still serves the water next to it.
  if (!isWet(g)) {
    let o = vec2i(max(span * 0.5, vec2f(1.0)));
    for (var k = 0; k < 4; k++) {
      let q = clamp(px + vec2i(select(-o.x, o.x, (k & 1) == 1), select(-o.y, o.y, k > 1)), vec2i(0), hiP);
      let h = textureLoad(g0, q, 0);
      if (isWet(h)) { px = q; g = h; break; }
    }
    if (!isWet(g)) { return vec4f(0.0); }
  }
  let d0 = zAt(px);
  if (d0 >= ${K('far')}) { return vec4f(0.0); }
  let vp = vpos(uvOf(px), d0);
  let I = normalize(vp);
  let up = dirV(vec3f(0.0, 1.0, 0.0));
  // The G-buffer's normal is too coarse for calm water, so the trace makes its own long, low ripples.
  let Iw = dirW(I);
  let wp = shU.eye.xz + Iw.xz * length(vp);
  let along = normalize(Iw.xz + vec2f(1e-5, 0.0)); let across = vec2f(-along.y, along.x);
  let ph = trU.z;
  let q1 = vec2f(dot(wp, vec2f(0.8, 0.6)), dot(wp, vec2f(-0.6, 0.8)));
  let warp = sin(q1.x * 0.37 + q1.y * 0.21) * 2.0 + sin(q1.y * 0.53 - q1.x * 0.29) * 1.5;
  let w1 = sin(q1.x * 2.9 + warp + ph * 1.3) + 0.7 * sin(q1.y * 4.1 - warp * 1.3 - ph * 1.7) + 0.5 * sin((q1.x + q1.y) * 6.3 + warp * 2.0 + ph * 2.1);
  let w2 = sin(q1.y * 1.7 + warp - ph * 0.9) + 0.6 * sin((q1.x - q1.y) * 3.3 + ph * 1.1);
  let gust = 0.55 + 0.45 * sin(wp.x * 0.11 + sin(wp.y * 0.07) * 2.0) * sin(wp.y * 0.13 + 1.0);
  let amp = ${K('ripple')} * gust * (1.0 - 0.6 * smoothstep(10.0, 80.0, d0));
  let tilt = (along * w1 * 0.8 + across * w2 * 0.25) * amp;
  let nw = normalize(vec3f(tilt.x, 1.0, tilt.y));
  var R = reflect(Iw, nw);
  R = normalize(vec3f(R.x, max(abs(R.y), 0.01), R.z));
  let Rv = dirV(R);
  let day = dayK();
  let fade = 1.0 - smoothstep(${fl(MIRROR.far * 0.75)}, ${K('far')}, d0);

  let len = select(${K('reach')}, min(${K('reach')}, (d0 - 0.2) / max(Rv.z, 1e-3)), Rv.z > 1e-3);
  let end = vp + Rv * max(len, 0.01);
  let a = toUV(vp); let full = toUV(end) - a;
  let room = select(a, 1.0 - a, full > vec2f(0.0));
  let ex = room / max(abs(full), vec2f(1e-6));
  let cl = saturate(min((room.x + ${K('side')}) / max(abs(full.x), 1e-6), ex.y));
  let seg = full * cl;
  let w0 = 1.0 / d0; let dw = (1.0 / -end.z - w0) * cl;
  let ext = abs(seg * shU.size.xy);
  let one = 1.0 / max(max(ext.x, ext.y), 1.0);
  let reachT = min(one * shU.size.y * 0.9, 1.0);
  var prev = 0.0; var hit = -1.0; var hz = 0.0; var front = true; var tries = 0; var spare = -1.0; var spareZ = 0.0;
  for (var k = 0; k < ${MIRROR.steps}; k++) {
    let u = f32(k + 1) / ${fl(MIRROR.steps)};
    let t = min(u * u * reachT + one * 1.5, 1.0);
    let z = 1.0 / (w0 + dw * t);
    let zs = zUV(fold(a + seg * t));
    if (z > zs && zs < SKY) {
      let thick = zs * 0.06 + 0.6;
      if (front || z - zs < thick) {
        var lo = prev; var hi = t; var zh = zs;
        for (var b = 0; b < ${MIRROR.refine}; b++) {
          let m = (lo + hi) * 0.5; let zm = zUV(fold(a + seg * m));
          if (1.0 / (w0 + dw * m) > zm) { hi = m; zh = zm; } else { lo = m; }
        }
        let zr = 1.0 / (w0 + dw * hi);
        let rel = vpos(a + seg * hi, zh) - vp;
        let rise = dot(rel, up);
        let lean = min(abs(zUV(fold(a + seg * (hi + one * 2.0))) - zh) * max((hi - lo) / one, 1.0) * 0.75, thick * 3.0);
        let gap = abs(z - 1.0 / (w0 + dw * prev));
        let tol = thick + lean + gap * 0.3;
        if (rise > length(rel) * 0.015 + zh * 0.003 + 0.05) {
          if (zr - zh < tol) { hit = hi; hz = zh; break; }
          if (spare < 0.0 && rise < zh * 0.06 + 1.5 && zr - zh < tol + gap + zh * 0.3) { spare = hi; spareZ = zh; }
          tries++;
          if (tries > 3) { break; }
        }
      }
    }
    prev = t; front = z <= zs;
    if (t >= 1.0) { break; }
  }
  if (hit < 0.0 && spare >= 0.0) { hit = spare; hz = spareZ; }

  var seen = vec3f(0.0); var cover = 0.0;
  if (hit >= 0.0) {
    let q0 = a + seg * hit; let q = fold(q0);
    let h1 = vpos(q, hz);
    let trav = max(length(vp * ((1.0 / (w0 + dw * hit)) / d0) - vp), length(h1 - vp));
    let rad = clamp(${K('spread')} * trav / (d0 + trav) * shU.proj.y * 0.5, shU.size.w * 0.75, 0.03);
    let o = vec2f(0.0, rad);
    var c = tap(q) * 0.4 + tap(q + o) * 0.3 + tap(q - o) * 0.3;
    // Low turf seen edge-on smears into a flat mat.
    var turf = 0.0;
    let lift = dot(h1 - vp, up);
    if (lift < 5.0) {
      let s2 = q - vec2f(0.0, shU.size.w * 4.0);
      let dv = vpos(s2, zUV(s2)) - h1;
      let climb = dot(dv, up); let run = length(dv - up * climb);
      turf = (1.0 - smoothstep(0.25, 0.6, climb / max(run, 1e-3))) * smoothstep(-0.3, -0.02, climb) * (1.0 - smoothstep(3.0, 5.0, lift)) * (1.0 - smoothstep(hz * 0.3 + 2.0, hz * 0.5 + 4.0, run));
      let kb = turf * smoothstep(8.0, 20.0, d0);
      if (kb > 0.01) {
        let s = fold(toUV(vp + Rv * max(length(h1 - vp) * 1.5, 40.0)));
        let qb = clamp(s, vec2f(0.002), vec2f(0.998)); let zb = zUV(qb);
        let wb = kb * step(zb, SKY) * smoothstep(hz * 0.8, hz * 0.95, zb) * smoothstep(0.0, 0.06, s.y);
        let ob = vec2f(0.0, max(rad, 0.006));
        c = mix(c, tap(qb) * 0.4 + tap(qb + ob) * 0.3 + tap(qb - ob) * 0.3, wb);
        turf *= 1.0 - wb * 0.6;
      }
    }
    c = tame(c, mix(12.0, 3.0, day));
    seen = sat(c, mix(1.0, ${fl(look.rich)}, day) * (1.0 - turf * 0.4)) * (1.0 - turf * 0.55);
    let ed = min(q0, 1.0 - q0);
    cover = (1.0 - smoothstep(${fl(MIRROR.side * 0.4)}, ${K('side')}, max(-q0.x, q0.x - 1.0))) * smoothstep(0.0, 0.06, ed.y);
  }
  var out = vec4f(seen * cover, cover);
  if (cover < 0.98 && Rv.z < 0.0) {
    // Open sky where the ray ends on screen.
    let fs = toUV(vp + Rv * 3000.0); let fe = min(fs, 1.0 - fs);
    if (min(fe.x, fe.y) > 0.0 && zUV(fs) > SKY) {
      let o = vec2f(shU.size.z, shU.size.w) * 3.0;
      let c = tame((tap(fs + o) + tap(fs - o) + tap(fs + vec2f(o.x, -o.y)) + tap(fs - vec2f(o.x, -o.y))) * 0.25, 3.0);
      let w = smoothstep(0.0, 0.15, min(fe.x, fe.y)) * (1.0 - cover);
      out += vec4f(sat(c, mix(1.0, ${fl(look.skyRich)}, day)) * mix(1.0, ${fl(look.skyGain)} * ${K('sky')}, day) * w, w);
    }
  }
  return out * fade;
}
`;
}

/** Boxes [x0, z0, x1, z1] of the cells that hold water, or null when unknown. */
export function waterBoxes(app, isWater) {
  const out = [];
  for (const L of app.layers ?? []) {
    const tex = new Set();
    for (const m of L.materials ?? []) if (m && isWater(m)) { if (!(m.tex?.normal >= 0)) return null; tex.add(m.tex.normal); }
    if (!tex.size) continue;
    for (const c of L.cells ?? []) {
      if (!Array.isArray(c.tex)) return null;
      if (c.tier === 'far' || !c.tex.some((t) => tex.has(t))) continue;
      const h = (c.size ?? 128) / 2, z = c.cz ?? c.z;
      out.push(c.x - h, z - h, c.x + h, z + h);
    }
  }
  return Float32Array.from(out);
}
export function nearWater(B, x, z, r = MIRROR.near) {
  if (!B) return true;
  for (let i = 0; i < B.length; i += 4) if (x > B[i] - r && x < B[i + 2] + r && z > B[i + 1] - r && z < B[i + 3] + r) return true;
  return false;
}

/**
 * The trace as parts of a plugin. `look`: { rich, skyRich, skyGain }. Returns null when the frame has no G-buffer
 * to find water in.
 */
export function mirror(app, ctx, plugs, { isWater, look, on }) {
  if (ctx.Q.get('wpond2') === '0' || !plugs.some((p) => p.gbuffer)) return null;
  const { G, device } = ctx, [W, H] = MIRROR.most;
  const T = G.tex('wpond2', W, H, 'rgba16float', { keep: true });
  LIVE.add(T.view);
  const ubuf = G.uniform(bodyBytes(80)), tbuf = G.uniform(16);
  const TU = new Float32Array(4), U = new Float32Array(20), last = new Float32Array(16), eye = [0, 0, 0];
  const boxes = waterBoxes(app, isWater);
  let list = null;
  let P = null, D = null, w = 1, h = 1, valid = false, active = false, sent = false, frames = 0;
  const state = { on: false, frames: 0, size: [0, 0] }, held = heldSize(app);
  return {
    bindings: [['var<uniform> wpond2U: Wpond2U', { buffer: {} }, ubuf], ['var wpond2T: texture_2d<f32>', { texture: {} }, T.view]],
    setup() { P = G.pass('wpond2-trace', bodyTrace(traceWGSL(ctx, look), look), ['rgba16float']); },
    resize(fw, fh, Tg) {
      list = [ctx.ubuf, Tg.depth, Tg.gbuf[0], Tg.out, G.lin, tbuf];
      const k = Math.min(0.5, W / fw, H / fh);
      w = Math.max(1, Math.floor(fw * k)); h = Math.max(1, Math.floor(fh * k));
      TU[0] = w; TU[1] = h;
      D = G.draw(P, T, [ctx.ubuf, Tg.depth, Tg.gbuf[0], Tg.out, G.lin, tbuf]);
      valid &&= !!held; state.size = [w, h];
    },
    begin(enc, f) {
      const e = f.eye;
      active = !!D && on() && nearWater(boxes, e[0], e[2]);
      if (!active || Math.hypot(e[0] - eye[0], e[1] - eye[1], e[2] - eye[2]) > 20) valid = false;
      state.on = active;
      if (valid) {
        U.set(last, 0);
        const tw = held ? held.w : w, th = held ? held.h : h;
        U[16] = tw / W; U[17] = th / H; U[18] = (tw - 0.5) / W; U[19] = (th - 0.5) / H;
        device.queue.writeBuffer(ubuf, 0, U); sent = true;
      } else if (sent) { U[16] = 0; device.queue.writeBuffer(ubuf, 0, U); sent = false; }
      if (active) bodyFrame(ctx, enc, ubuf);
      valid = false;
    },
    mid(enc, f) {
      if (!active) return undefined;
      TU[2] = (ctx.shared.wflow?.t ?? ctx.engine?.tune?.time ?? f.t ?? 0) % 6283.185;
      device.queue.writeBuffer(tbuf, 0, TU);
      const p = enc.beginRenderPass(D.desc);
      p.setViewport(0, 0, w, h, 0, 1);
      p.setPipeline(D.pipe); p.setBindGroup(0, D.group); p.draw(3); p.end();
      mul(f.proj, f.view, last);
      eye[0] = f.eye[0]; eye[1] = f.eye[1]; eye[2] = f.eye[2];
      held?.drew(w, h);
      valid = true; state.frames = ++frames;
      return undefined;
    },
    stats: () => state,
    // Another trace drawn in place of this one is kept and read back exactly as this one is.
    parts: () => ({ ubuf, U, T, list, code: () => bodyTrace(traceWGSL(ctx, look)), mid: (mid, other) => (enc, f) => { const own = D; D = other; try { return mid(enc, f); } finally { D = own; } } }),
  };
}
