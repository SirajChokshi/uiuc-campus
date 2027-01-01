// r-night retro: road signs flare in the headlights of the driven car, as in the game's render/sheeting.ts.
// bake/r-night-retro-bake.mjs lists the faces that carry sheeting. Each lit face is one small quad over the
// G-buffer, drawn inside the lamps' pass, so no scenery shader or material changes.
// ?rnretro=gain:1.2 tunes. ?rnretro=test:1 shines a beam from 6 m ahead of the eye, for standalone checks.
import { ADD } from './r-night.js';
import { VERSION, TILE, ROW, BOTH, REACH, decode, returned, smooth } from './r-night-retro-format.js';

const DIR = 'retro/';
const CAP = 64, STRIDE = 12;
const FULL = 360 / 10 ** 1.1; // a car's spot 10 m out, as render/headlamps.ts takes it
const FADE = 0.4;

const CODE = /* wgsl */`
@group(0) @binding(0) var<uniform> shU: ShU;
@group(0) @binding(1) var<storage, read> rrS: array<vec4f>;
@group(0) @binding(2) var rrDep: texture_depth_2d;
@group(0) @binding(3) var rrG0: texture_2d<f32>;
@group(0) @binding(4) var rrG1: texture_2d<f32>;

struct RrO {
  @builtin(position) pos: vec4f,
  @location(0) @interpolate(flat) c: vec4f,   // centre, half width
  @location(1) @interpolate(flat) n: vec4f,   // normal x z, half height, shape
  @location(2) @interpolate(flat) l: vec4f,   // light returned by white sheeting, its strength
};

@vertex fn rrVs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> RrO {
  let c = rrS[ii * 3u]; let n = rrS[ii * 3u + 1u];
  let v = (shU.view * vec4f(c.xyz, 1.0)).xyz; let z = max(-v.z, 0.2);
  let r = length(vec2f(c.w, n.z)) + 0.05 + 2.0 * z * shU.eye.w;
  let q = vec2f(f32(vi & 1u), f32(vi >> 1u)) * 2.0 - 1.0;
  var o: RrO; o.c = c; o.n = n; o.l = rrS[ii * 3u + 2u];
  o.pos = vec4f((v.xy + q * r) * shU.proj.xy, 0.5 * z, z);
  return o;
}

/** Distance outside the outline, in half extents. */
fn rrOut(p: vec2f, shape: u32) -> f32 {
  let a = abs(p);
  if (shape == 1u) { return max(max(a.x, a.y), (a.x + a.y) * 0.7071) - 1.0; }
  if (shape == 2u) { return a.x + a.y - 1.0; }
  if (shape == 3u) { return max(p.y - 1.0, a.x - (p.y + 1.0) * 0.5); }
  return max(a.x, a.y) - 1.0;
}

@fragment fn rrFs(i: RrO) -> @location(0) vec4f {
  let px = vec2i(i.pos.xy);
  let d = textureLoad(rrDep, px, 0);
  if (d >= 0.99999) { discard; }
  let z = rnDepth(d);
  let rel = rnWorld(i.pos.xy * shU.size.zw, z) - i.c.xyz;
  let n = vec3f(i.n.x, 0.0, i.n.y);
  let m = z * shU.eye.w;
  // Only what lies on the face itself: posts, leaves and cars in front stay as they are.
  if (abs(dot(rel, n)) > 0.12 + m * 1.5) { discard; }
  let half = vec2f(i.c.w, i.n.z);
  let p = vec2f(dot(rel, vec3f(-n.z, 0.0, n.x)), rel.y);
  if (rrOut(p / (half + 0.02 + m), u32(i.n.w)) > 0.0) { discard; }
  let G = uGbuf(textureLoad(rrG0, px, 0), textureLoad(rrG1, px, 0), vec4f(0.0));
  let fam = G.family;
  if (!G.ok || fam == 2u || fam == 3u || fam == 6u || (fam >= 128u && fam < 144u) || dot(G.n, n) < 0.5) { discard; }
  // Coloured sheeting returns more than its albedo suggests and keeps a deep hue; black ink returns nothing.
  // Pixels that mix white lettering with colour lean toward the colour, so small far signs keep their hue.
  let peak = max(G.albedo.r, max(G.albedo.g, G.albedo.b));
  let hue = G.albedo / max(peak, 0.001);
  let low = min(hue.r, min(hue.g, hue.b));
  let pure = (hue - low) / max(1.0 - low, 1e-3);
  let white = smoothstep(0.45, 0.85, low);
  let deep = mix(pure * sqrt(pure), hue, white);
  let tint = deep * (peak * 1.4 / (peak + 0.4)) * smoothstep(0.02, 0.08, peak);
  // The grade washes bright colour out, yellow soonest, so colour is held where it stays vivid.
  let c = tint * i.l.rgb;
  let most = mix(0.2 + 0.65 * (1.0 - shLum(deep)), 8.0, white) * max(i.l.w, 1e-3);
  return vec4f(c * min(1.0, most / max(max(c.r, max(c.g, c.b)), 1e-4)), 0.0);
}
`;

export async function part(ctx, N) {
  const { app, device, G, Q } = ctx, E = N.env;
  const M = await N.json(DIR + 'retro.json');
  if (M?.version !== VERSION || !M.count || !M.at) return null;
  const K = { gain: 1.2, test: 0 };
  for (const kv of (Q.get('rnretro') ?? '').split(',')) { const [k, v] = kv.split(':'); if (k in K && v !== undefined && Number.isFinite(+v)) K[k] = +v; }
  const F = decode(await N.inflate(await N.bytes(DIR + (M.file ?? 'retro.bin'))), M.at);
  const tiles = new Map(Object.entries(M.at).map(([k, v]) => { const [i, j] = k.split(',').map(Number); return [(i + 4096) * 8192 + j + 4096, v]; }));
  const keys = M.keys ?? [], hiding = app.hiding;
  if (E.lights) E.lights.wanted = true;

  const module = device.createShaderModule({ label: 'rn-retro', code: N.wgsl + ctx.GBUF_WGSL + CODE });
  const pipe = await device.createRenderPipelineAsync({ label: 'shade.rn-retro', layout: 'auto', vertex: { module, entryPoint: 'rrVs' },
    fragment: { module, entryPoint: 'rrFs', targets: [ADD] }, primitive: { topology: 'triangle-strip' } });
  const P = { pipe, layout: pipe.getBindGroupLayout(0) };
  const buf = device.createBuffer({ label: 'rn-retro', size: CAP * STRIDE * 4, usage: 0x88 });
  const rows = new Float32Array(CAP * STRIDE);

  const B = { x: 0, y: 0, z: 0, fx: 0, fz: -1, r: 1, g: 1, b: 1, level: 0 };
  let fade = 0, count = 0, group = null, own = null, hosted = false;

  const take = (x, y, z, dx, dy, dz, r, g, b, decay) => {
    const flat = Math.hypot(dx, dz), top = Math.max(r, g, b);
    if (flat < 0.1 || !(top > 0)) return false;
    // Mounted as the lamps mount the beam (render/headlamps.ts).
    B.x = x; B.z = z; B.y = y + 1.7 - Math.min(3, Math.max(1.7, (-dy / flat) * 13));
    B.fx = dx / flat; B.fz = dz / flat;
    B.level = Math.min(1, top / 10 ** (decay > 0 ? decay : 2) / FULL);
    B.r = 0.5 + (0.5 * r) / top; B.g = 0.5 + (0.5 * g) / top; B.b = 0.5 + (0.5 * b) / top;
    return true;
  };
  /** The driven car's headlight, from the same feed the moving lamps read. */
  const find = (f) => {
    if (K.test) {
      const v = f.view, l = Math.hypot(v[2], v[10]) || 1, fx = -v[2] / l, fz = -v[10] / l;
      return take(f.eye[0] + fx * 7, (f.car?.[1] ?? f.eye[1] - 2.2) + 1.7, f.eye[2] + fz * 7, fx * 13, -1.7, fz * 13, 360, 317, 259, 1.1);
    }
    const L = E.lights;
    if (L?.count > 0 && Array.isArray(L.kinds)) {
      const D = L.data, s = L.stride ?? 16, head = L.kinds.indexOf('head');
      for (let i = 0; i < L.count; i++) {
        const o = i * s;
        if (D[o + 12] === head && D[o + 15] > 0.5) return take(D[o], D[o + 1], D[o + 2], D[o + 8], D[o + 9], D[o + 10], D[o + 4] * D[o + 7], D[o + 5] * D[o + 7], D[o + 6] * D[o + 7], D[o + 14]);
      }
      return false;
    }
    const A = (E.link ?? app.envlink)?.lamps;
    for (let i = 0; i < Math.min(A?.count ?? 0, A?.list?.length ?? 0); i++) {
      const l = A.list[i];
      if (l?.own && l.kind === 'head' && l.pos && l.dir && l.color) return take(l.pos[0], l.pos[1], l.pos[2], l.dir[0], l.dir[1], l.dir[2], l.color[0], l.color[1], l.color[2], l.decay ?? 2);
    }
    return false;
  };

  /** Live gain on the returned light. */
  N.retro = { get gain() { return K.gain; }, set gain(v) { K.gain = Math.max(0, +v || 0); }, get count() { return count; } };
  const draw = (p) => { if (!group || !count) return; p.setPipeline(pipe); p.setBindGroup(0, group); p.draw(4, count); };

  return {
    join() { hosted = true; },
    wants: () => count > 0 && !!group,
    over: draw,
    resize(w, h, T) {
      group = T.gbuf?.[1] ? G.bind(P, [ctx.ubuf, buf, T.depth, T.gbuf[0], T.gbuf[1]]) : null;
      own = group && !hosted ? { label: 'shade.rn-retro', colorAttachments: [{ view: T.out.view ?? T.out, loadOp: 'load', storeOp: 'store' }] } : null;
    },
    begin(enc, f) {
      count = 0;
      if (!N.on || !group) { fade = 0; return; }
      const on = find(f), step = Math.max(0, f.dt || 0) / FADE;
      fade = N.snap ? +on : on ? Math.min(1, fade + step) : Math.max(0, fade - step);
      const k = smooth(0, 1, fade) * B.level * K.gain * N.gain;
      if (k <= 0.001) return;
      const e = f.eye, v = f.view, wide = 1 / f.proj[0], tall = 1 / f.proj[5];
      // The stretch of road the beam covers.
      const cx = B.x + B.fx * REACH * 0.5, cz = B.z + B.fz * REACH * 0.5, R = REACH * 0.5 + 40;
      for (let j = Math.floor((cz - R) / TILE); j <= Math.floor((cz + R) / TILE); j++) for (let i = Math.floor((cx - R) / TILE); i <= Math.floor((cx + R) / TILE); i++) {
        const T = tiles.get((i + 4096) * 8192 + j + 4096);
        if (!T) continue;
        for (let s = T[0]; s < T[0] + T[1] && count < CAP; s++) {
          const q = s * ROW, x = F[q], y = F[q + 1], z = F[q + 2];
          const vz = -(v[2] * x + v[6] * y + v[10] * z + v[14]);
          if (vz < 1 || Math.abs(v[0] * x + v[4] * y + v[8] * z + v[12]) > vz * wide + 3 || Math.abs(v[1] * x + v[5] * y + v[9] * z + v[13]) > vz * tall + 3) continue;
          let nx = Math.cos(F[q + 3]), nz = Math.sin(F[q + 3]);
          const shape = F[q + 6];
          if ((shape & BOTH) && nx * (e[0] - x) + nz * (e[2] - z) < 0) { nx = -nx; nz = -nz; }
          const w = k * returned(B, e, x, y, z, nx, nz);
          if (w <= 0.003) continue;
          const id = F[q + 7];
          if (id && hiding?.gone?.(keys[id - 1])) continue;
          const o = count++ * STRIDE;
          rows[o] = x; rows[o + 1] = y; rows[o + 2] = z; rows[o + 3] = F[q + 4];
          rows[o + 4] = nx; rows[o + 5] = nz; rows[o + 6] = F[q + 5]; rows[o + 7] = shape & 15;
          rows[o + 8] = B.r * w; rows[o + 9] = B.g * w; rows[o + 10] = B.b * w; rows[o + 11] = w;
        }
      }
      if (count) device.queue.writeBuffer(buf, 0, rows, 0, count * STRIDE);
    },
    mid(enc) {
      if (hosted || !own || !count) return;
      const p = enc.beginRenderPass(own);
      draw(p); p.end();
    },
    stats: () => ({ faces: M.count, drawn: count, hosted }),
  };
}
