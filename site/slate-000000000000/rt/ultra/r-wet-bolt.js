// Lightning in storms, after the game's src/modules/render/lightning.ts.
// `begin` writes W.flash (0..1) and W.flashDir (toward the lit cloud above the strike); `draw` adds the bolt, its
// halo and the glow in the cloud. With W.external set nothing is generated: a bolt follows W.flash and W.flashDir,
// and stands at W.link.lightning.at when the game's link supplies it.
// ?rwetflash=0.8 holds a flash in view for stills.
import { IDLE, clamp01, lum, mix } from './r-wet-core.js';
import { overPass, quads, rng } from './r-wet-fall-gpu.js';
import { LAST, boltShape, envelope, strokes } from './r-wet-bolt-shape.js';

const MOST = 1024, SEG = 12;

const WGSL = /* wgsl */`
struct RwbU { vp: mat4x4f, eye: vec4f, glow: vec4f, at: vec4f, more: vec4f };
@group(0) @binding(0) var<uniform> rwb: RwbU;
@group(0) @binding(1) var<storage, read> rwbS: array<vec4f>;
const RWB_TINT = vec3f(0.72, 0.78, 1.0);
struct RwbO { @builtin(position) pos: vec4f, @location(0) c: vec4f, @location(1) d: vec3f };
fn rwbCorner(i: u32) -> vec2f { return vec2f(f32(i & 1u), f32(i >> 1u)) * 2.0 - 1.0; }
// Tested as if no farther than rwb.more.y, so a distant skyline leaves the bolt in sight.
fn rwbFar(p: vec4f) -> vec4f { let w = min(p.w, rwb.more.y); return vec4f(p.xy, min(rwb.glow.w + rwb.more.z / max(w, 1e-3), 0.99999) * p.w, p.w); }

@vertex fn rwbVs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> RwbO {
  let A = rwbS[ii * 3u]; let B = rwbS[ii * 3u + 1u]; let I = rwbS[ii * 3u + 2u];
  let c = rwbCorner(vi); let e = c.y * 0.5 + 0.5;
  let p = mix(A.xyz, B.xyz, e); let v = p - rwb.eye.xyz; let d = length(v);
  var side = cross(B.xyz - A.xyz, v);
  side = select(vec3f(1.0, 0.0, 0.0), normalize(side), dot(side, side) > 1e-6);
  let halo = I.w > 0.5;
  let px = select(2.6, 22.0, halo) * mix(I.x, I.y, e);
  let along = (B.xyz - A.xyz) / max(length(B.xyz - A.xyz), 1e-3);
  // Overlap the joints a little so the strip stays closed.
  let w = p + (side * c.x + along * c.y * select(0.3, 0.0, halo)) * (d * rwb.eye.w * px);
  var o: RwbO;
  o.pos = rwbFar(rwb.vp * vec4f(w, 1.0));
  o.c = vec4f(c.x, mix(A.w, B.w, e) * select(rwb.glow.x, rwb.glow.y, I.z > 0.5), I.w, 0.0);
  return o;
}
@fragment fn rwbFs(o: RwbO) -> @location(0) vec4f {
  let x = abs(o.c.x);
  var col = mix(vec3f(1.0), RWB_TINT, x) * (1.0 - smoothstep(0.2, 1.0, x)) * 12.0;
  if (o.c.z > 0.5) { col = RWB_TINT * exp(x * -5.0) * (1.0 - x) * 0.6; }
  return vec4f(col * o.c.y * rwb.glow.z, 0.0);
}

@vertex fn rwbCloudVs(@builtin(vertex_index) vi: u32) -> RwbO {
  let c = rwbCorner(vi);
  let to = normalize(rwb.at.xyz - rwb.eye.xyz);
  let right = normalize(cross(to, vec3f(0.0, 1.0, 0.0)) + vec3f(1e-5, 0.0, 0.0)); let up = cross(right, to);
  let w = rwb.at.xyz + right * (c.x * rwb.at.w * 1.8) + up * (c.y * rwb.at.w);
  var o: RwbO; o.pos = rwbFar(rwb.vp * vec4f(w, 1.0)); o.c = vec4f(c, 0.0, 0.0); o.d = w - rwb.eye.xyz;
  return o;
}
fn rwbH(p: vec2f) -> f32 { return fract(sin(dot(p, vec2f(127.1, 311.7))) * 43758.5453); }
fn rwbN(p: vec2f) -> f32 {
  let i = floor(p); let f = fract(p); let u = f * f * (3.0 - 2.0 * f);
  return mix(mix(rwbH(i), rwbH(i + vec2f(1.0, 0.0)), u.x), mix(rwbH(i + vec2f(0.0, 1.0)), rwbH(i + vec2f(1.0, 1.0)), u.x), u.y);
}
@fragment fn rwbCloudFs(o: RwbO) -> @location(0) vec4f {
  let d = normalize(o.d); let r2 = dot(o.c.xy, o.c.xy);
  let q = d.xz / (max(d.y, 0.0) + 0.12) * 0.8 + rwb.more.x * 50.0;
  let n = rwbN(q) * 0.6 + rwbN(q * 2.3 + 7.0) * 0.4;
  let k = saturate(1.0 - r2);
  let a = k * k / (r2 * 9.0 + 1.0) * (0.55 + 0.9 * smoothstep(0.3, 0.75, n)) * smoothstep(0.0, 0.12, d.y);
  return vec4f(RWB_TINT * a * rwb.glow.x * rwb.more.w, 0.0);
}
`;

export async function makeBolt(ctx, W, C) {
  const { device } = ctx, Q = ctx.Q ?? new URLSearchParams();
  const on = (p) => { try { return C ? C.is(p) : true; } catch { return true; } };
  const [strip, cloud] = await Promise.all([quads(device, 'r-wet-bolt', WGSL, 'rwbVs', 'rwbFs'), quads(device, 'r-wet-bolt.cloud', WGSL, 'rwbCloudVs', 'rwbCloudFs')]);
  const U = new Float32Array(32), S = new Float32Array(MOST * SEG);
  const ubuf = device.createBuffer({ label: 'r-wet-bolt', size: U.byteLength, usage: 0x48 });
  const sbuf = device.createBuffer({ label: 'r-wet-bolt.seg', size: S.byteLength, usage: 0x88 });
  const g0 = device.createBindGroup({ layout: strip.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: ubuf } }, { binding: 1, resource: { buffer: sbuf } }] });
  const g1 = device.createBindGroup({ layout: cloud.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: ubuf } }] });
  const pass = overPass(), r = rng(+(Q.get('seed') ?? 11) || 11);
  W.flashDir ??= [0, 1, 0];

  let hold = Q.has('rwetflash') ? clamp01(+Q.get('rwetflash') || 0) : null;
  let seenCount = null;
  let h = 1, wait = 3, age = 99, pulses = [{ at: 0, k: 1 }], power = 1, count = 0, glow = 0, forks = 0, live = false, wrote = false, strikes = 0, held = false, quiet = 99, az = 0;
  const api = {};

  const heading = (f) => Math.atan2(-f.view[2], -f.view[10]);
  const aim = (a, dist) => {
    const x = Math.sin(a) * dist, z = Math.cos(a) * dist, l = Math.hypot(x, 650, z);
    W.flashDir[0] = x / l; W.flashDir[1] = 650 / l; W.flashDir[2] = z / l;
  };

  function seg(a, b, ga, gb, wa, wb, order, halo) {
    if (count >= MOST) return;
    const o = count++ * SEG;
    S[o] = a[0]; S[o + 1] = a[1]; S[o + 2] = a[2]; S[o + 3] = ga; S[o + 4] = b[0]; S[o + 5] = b[1]; S[o + 6] = b[2]; S[o + 7] = gb;
    S[o + 8] = wa; S[o + 9] = wb; S[o + 10] = order; S[o + 11] = halo;
  }

  function place(f, a, dist, seen, at) {
    az = a; strikes++;
    const x = at ? at[0] : f.eye[0] + Math.sin(a) * dist, z = at ? at[2] : f.eye[2] + Math.cos(a) * dist, y = at ? at[1] : Number.isFinite(W.ground) ? W.ground : 0;
    const top = [x + (r() - 0.5) * 350, y + 750 + r() * 250, z + (r() - 0.5) * 350];
    U[24] = top[0]; U[25] = top[1]; U[26] = top[2]; U[27] = 600 + dist * 0.35; U[28] = r();
    count = 0;
    if (seen) {
      const high = on('high');
      for (const c of boltShape(r, top, [x, y - 20, z])) {
        if (!high && c.order > 1) continue;
        const n = c.pts.length - 1;
        for (let i = 0; i < n; i++) seg(c.pts[i], c.pts[i + 1], c.glow[i], c.glow[i + 1], c.width[i], c.width[i + 1], c.order, 0);
        if (high && c.order < 2) for (let i = 0; i < n; i += 4) { const j = Math.min(n, i + 4); seg(c.pts[i], c.pts[j], c.glow[i], c.glow[j], c.width[i], c.width[j], c.order, 1); }
      }
      device.queue.writeBuffer(sbuf, 0, S, 0, count * SEG);
    }
    api.onStrike?.(x, y, z, dist);
  }

  function strike(f) {
    // Favour the view so strikes are seen.
    const a = heading(f) + (r() - 0.5) * (r() < 0.7 ? 1.4 : 6.3), dist = 500 + r() * 1800;
    aim(a, dist); place(f, a, dist, r() < 0.85);
    age = 0; power = 1.2 - dist / 3000; pulses = strokes(r);
  }

  return Object.assign(api, {
    /** Called with x, y, z and distance of each strike, for thunder. */
    onStrike: null,
    /** Holds a flash of this strength in view; null lets strikes run again. */
    hold(v) { hold = v === null || v === undefined ? null : clamp01(+v || 0); held = false; },
    resize(width, height) { h = height; },

    begin(f) {
      const dt = Math.min(0.25, Math.max(0, f.dt || 0));
      const link = W.link?.lightning;
      if ((W.external || link) && hold === null) {
        const v = clamp01(W.flash || 0), D = W.flashDir, flat = Math.hypot(D[0], D[2]);
        wrote = false;
        if (link) {
          // The game's own strike: one bolt per count, standing where it struck.
          const fresh = link.count !== seenCount;
          seenCount = link.count;
          if (v <= IDLE || !on('bolt')) { if (fresh) count = -1; age += dt; live = false; return; }
          if (fresh || count < 0 || age > LAST + 1) {
            const at = link.at, dx = at ? at[0] - f.eye[0] : 0, dz = at ? at[2] - f.eye[2] : 0, d = Math.hypot(dx, dz);
            if (d > 1) place(f, Math.atan2(dx, dz), d, true, at);
            else place(f, flat > 0.05 ? Math.atan2(D[0], D[2]) : heading(f), 1200, flat > 0.05);
            age = 0;
          }
          age += dt;
          glow = v; forks = Math.max(Math.exp(-age * 9) * Math.min(1, v * 2), v * 0.25); live = true;
          return;
        }
        if (v <= IDLE || !on('bolt')) { quiet += dt; live = false; age = 99; return; }
        const a = flat > 0.05 ? Math.atan2(D[0], D[2]) : heading(f);
        const off = Math.abs(Math.atan2(Math.sin(a - az), Math.cos(a - az)));
        if (quiet > 0.6 || (flat > 0.05 && off > 0.3)) {
          // The game aims 650 m above the strike, so the slope gives its distance.
          const dist = flat > 0.05 && D[1] > 0.05 ? Math.min(2300, Math.max(500, (650 * flat) / D[1])) : 1200;
          place(f, a, dist, flat > 0.05); age = 0;
        }
        quiet = 0; age += dt;
        glow = v; forks = Math.max(Math.exp(-age * 9) * Math.min(1, v * 2), v * 0.25); live = true;
        return;
      }
      if (!on('bolt')) { if (wrote) { W.flash = 0; wrote = false; } live = false; age = 99; return; }
      if (hold !== null) {
        if (hold <= IDLE) { if (wrote) W.flash = 0; wrote = live = false; return; }
        const a = heading(f) + 0.06;
        if (!held || Math.hypot(U[24] - f.eye[0], U[26] - f.eye[2]) > 3000 || Math.abs(Math.atan2(Math.sin(a - az), Math.cos(a - az))) > 0.6) { aim(a, 1300); place(f, a, 1300, true); held = true; }
        W.flash = glow = forks = hold; wrote = live = true;
        return;
      }
      const storm = W.storm > 0.5;
      if (!storm && age >= LAST) { if (wrote) { W.flash = 0; wrote = false; } live = false; return; }
      age += dt;
      if (storm && (wait -= dt) <= 0) { wait = 4 + r() * 10; strike(f); }
      glow = envelope(pulses, age);
      forks = age < LAST ? Math.max(Math.exp(-age * 9), glow * 0.25) : 0;
      W.flash = clamp01(glow * power);
      wrote = true; live = age < LAST && (glow > IDLE || forks > IDLE);
    },

    active: () => live,

    draw(enc, f, T) {
      if (!live) return;
      U.set(f.viewProj, 0);
      U[16] = f.eye[0]; U[17] = f.eye[1]; U[18] = f.eye[2]; U[19] = 2 / (f.proj[5] * h);
      // Scaled to the scene's brightness as in the game.
      U[20] = glow; U[21] = forks; U[23] = -f.proj[10]; U[29] = 700; U[30] = f.proj[14];
      // The glow in the cloud stays in proportion to the sky behind it.
      U[31] = 2.5 * Math.min(0.4, Math.max(0.03, lum(W.air))); U[22] = mix(1.6, 1, clamp01(W.night || 0)) * Math.min(1.5, Math.max(0.6, Math.sqrt(Math.max(lum(W.light), 1e-3) / 0.2) * 1.1));
      device.queue.writeBuffer(ubuf, 0, U);
      const p = pass(enc, T);
      if (on('high') || count <= 0) { p.setPipeline(cloud); p.setBindGroup(0, g1); p.draw(4); }
      if (count > 0) { p.setPipeline(strip); p.setBindGroup(0, g0); p.draw(4, count); }
      p.end();
    },

    stats: () => ({ on: live, flash: +(+W.flash || 0).toFixed(3), strikes, segments: Math.max(0, count), external: !!(W.external || W.link?.lightning) }),
  });
}
