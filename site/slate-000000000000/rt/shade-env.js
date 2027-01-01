// Sky tables, the prefiltered environment cube, the air-light table and tileable noise, all built once at startup.
import { K, SKY_TABLE, DFG_TABLE } from './shade-calib.js';
import { U, toHalf, fromHalf, unbase64, fl, v3, decl } from './shade-gpu.js';

export const ENV_SIZE = 128, ENV_MIPS = 6;

/** Shared sky lookups. Expects `skyT` (seen sky over env sky), `lin` and the sun direction `SUN`. */
export const skyWGSL = (sun, fog, fogSun) => /* wgsl */`
const SUN = ${v3(sun)};
const SUNAZ = normalize(${v3(sun)}.xz);
const FOG = ${v3(fog)};
const FOGSUN = ${v3(fogSun)};
const DENSITY = ${fl(K.density)};
fn lum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn fogTint(d: vec3f) -> vec3f {
  let c = saturate(dot(d, SUN)); let c2 = c * c; let c4 = c2 * c2; let c8 = c4 * c4; let c16 = c8 * c8;
  return FOG + FOGSUN * (0.5 * c8 + 0.5 * c16 * c16 * c16);
}
fn skyUV(d: vec3f) -> vec2f {
  let hz = normalize(d.xz + vec2f(1e-5, 0.0));
  let az = sqrt(acos(clamp(dot(hz, SUNAZ), -1.0, 1.0)) / 3.14159265);
  let el = sqrt(asin(saturate(d.y)) / 1.5707963);
  return vec2f((az * ${fl(K.W - 1)} + 0.5) / ${fl(K.W)}, (el * ${fl(K.H - 1)} + 0.5) / ${fl(K.H * 2)});
}
fn air(d: vec3f) -> vec3f {
  let c = textureSampleLevel(skyT, lin, skyUV(d), 0.0).rgb;
  return mix(c, fogTint(d), (1.0 - smoothstep(0.0, 0.05, d.y)) * 0.6);
}
fn skyFog(d: vec3f) -> f32 { return 1.0 - exp(-DENSITY * 120.0 / (max(d.y, 0.0) + 0.03)); }
`;

const cubeDir = /* wgsl */`
fn cubeDir(f: u32, uv: vec2f) -> vec3f {
  let p = uv * 2.0 - 1.0;
  switch f {
    case 0u: { return normalize(vec3f(1.0, -p.y, -p.x)); }
    case 1u: { return normalize(vec3f(-1.0, -p.y, p.x)); }
    case 2u: { return normalize(vec3f(p.x, 1.0, p.y)); }
    case 3u: { return normalize(vec3f(p.x, -1.0, -p.y)); }
    case 4u: { return normalize(vec3f(p.x, -p.y, 1.0)); }
    default: { return normalize(vec3f(-p.x, -p.y, -1.0)); }
  }
}`;

/** Tileable noise as materials/glazing.ts makes it: r broad, g medium, b fine, a vertical streaks. */
function noise(n) {
  let s = 12345;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const d = new Uint8Array(n * n * 4), acc = new Float32Array(n * n);
  const layer = (cx, cy, amp) => {
    const L = Float32Array.from({ length: cx * cy }, rnd);
    for (let y = 0; y < n; y++) {
      const fy = (y / n) * cy, y0 = Math.floor(fy), y1 = (y0 + 1) % cy; let ty = fy - y0; ty = ty * ty * (3 - 2 * ty);
      for (let x = 0; x < n; x++) {
        const fx = (x / n) * cx, x0 = Math.floor(fx), x1 = (x0 + 1) % cx; let tx = fx - x0; tx = tx * tx * (3 - 2 * tx);
        const a = L[y0 * cx + x0] + (L[y0 * cx + x1] - L[y0 * cx + x0]) * tx, b = L[y1 * cx + x0] + (L[y1 * cx + x1] - L[y1 * cx + x0]) * tx;
        acc[y * n + x] += (a + (b - a) * ty) * amp;
      }
    }
  };
  [[[4, 4, 0.5], [8, 8, 0.3], [16, 16, 0.2]], [[12, 12, 0.45], [24, 24, 0.35], [48, 48, 0.2]], [[48, 48, 0.5], [96, 96, 0.5]], [[40, 2, 0.6], [90, 4, 0.4]]].forEach((oct, c) => {
    acc.fill(0);
    for (const o of oct) layer(...o);
    for (let i = 0; i < n * n; i++) d[i * 4 + c] = Math.max(0, Math.min(255, (acc[i] - 0.5) * 2.1 * 255 + 128));
  });
  return d;
}

/** An rgba8 texture with a box-filtered mip chain. */
function mipped(G, label, w, h, px, format = 'rgba8unorm', most = 12) {
  const mips = Math.min(most, Math.floor(Math.log2(Math.min(w, h))) + 1);
  const t = G.upload(label, w, h, format, px, 1, 0, null, mips);
  for (let m = 1; m < mips; m++) {
    const W = w >> 1, H = h >> 1, q = new Uint8Array(W * H * 4);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let c = 0; c < 4; c++) {
      const o = (y * 2 * w + x * 2) * 4 + c;
      q[(y * W + x) * 4 + c] = (px[o] + px[o + 4] + px[o + w * 4] + px[o + w * 4 + 4] + 2) >> 2;
    }
    G.upload(label, 0, 0, format, q, 1, m, t); px = q; w = W; h = H;
  }
  return t;
}

/** The street glazing reflects, 128 x 32 m: colour in the upper half of the image, coverage in the lower. */
export function streetMap(G, img) {
  const w = 1536, h = 384, px = new Uint8Array(w * h * 4);
  if (img) {
    px.set(img.subarray(0, w * h * 4));
    for (let i = 0; i < w * h; i++) px[i * 4 + 3] = img[(i + w * h) * 4];
  } else {
    // Blocks of wall with windows.
    for (let x = 0; x < w; x++) {
      const b = Math.floor(x / 192), r = Math.sin(b * 91.7) * 0.5 + 0.5, top = (8 + 16 * r) * 12, wall = r > 0.5 ? [150, 90, 70] : [190, 180, 160];
      for (let y = 0; y < top; y++) {
        const win = (x % 36) > 10 && (x % 36) < 26 && (y % 43) > 13 && (y % 43) < 34, o = ((h - 1 - y) * w + x) * 4;
        px.set(win ? [60, 66, 72, 255] : [...wall, 255], o);
      }
    }
  }
  return mipped(G, 'street', w, h, px, 'rgba8unorm-srgb', 6);
}

/** Cosine-convolved irradiance / pi of the environment, as nine spherical harmonics. */
function harmonics(env, ground, skyline, sun) {
  const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const hl = Math.hypot(sun[0], sun[2]) || 1, ax = sun[0] / hl, az = sun[2] / hl;
  const sh = Array.from({ length: 9 }, () => [0, 0, 0]), N = 6000;
  for (let i = 0; i < N; i++) {
    const y = 1 - (2 * (i + 0.5)) / N, r = Math.sqrt(1 - y * y), a = i * 2.399963, x = r * Math.cos(a), z = r * Math.sin(a);
    const u = Math.sqrt(Math.acos(Math.max(-1, Math.min(1, (x * ax + z * az) / (r || 1)))) / Math.PI) * (K.W - 1);
    const v = Math.sqrt(Math.asin(Math.max(0, y)) / (Math.PI / 2)) * (K.H - 1);
    const o = (Math.round(v) * K.W + Math.round(u)) * 3, lo = 1 - sm(-0.04, 0.16, y), g = sm(-0.6, 0, y);
    const b = [0.282095, 0.488603 * y, 0.488603 * z, 0.488603 * x, 1.092548 * x * y, 1.092548 * y * z, 0.315392 * (3 * z * z - 1), 1.092548 * x * z, 0.546274 * (x * x - y * y)];
    for (let c = 0; c < 3; c++) {
      const land = ground[c] + (skyline[c] - ground[c]) * g, e = env[o + c] + (land - env[o + c]) * lo;
      for (let k = 0; k < 9; k++) sh[k][c] += e * b[k] * (4 * Math.PI / N);
    }
  }
  // Convolution with the clamped cosine, divided by pi, folded with the basis constants.
  const A = [1, 2 / 3, 2 / 3, 2 / 3, 0.25, 0.25, 0.25, 0.25, 0.25], C = [0.282095, 0.488603, 0.488603, 0.488603, 1.092548, 1.092548, 0.315392, 1.092548, 0.546274];
  return sh.map((s, k) => s.map((v) => v * A[k] * C[k]));
}

export function buildEnv(G, L) {
  const d = G.d, raw = unbase64(SKY_TABLE), n = K.W * K.H;
  const tab = new Uint16Array(n * 8), env = new Float32Array(n * 3);
  for (let i = 0; i < n * 2; i++) {
    for (let c = 0; c < 3; c++) {
      let v = fromHalf(raw[i * 3 + c]);
      if (i >= n) { v *= L.ambK[c]; env[(i - n) * 3 + c] = v; }
      tab[i * 4 + c] = toHalf(v);
    }
    tab[i * 4 + 3] = 0x3c00;
  }
  const sky = G.upload('sky', K.W, K.H * 2, 'rgba16float', tab);
  const dfg = G.upload('dfg', 16, 16, 'rg16float', unbase64(DFG_TABLE));
  const ground = K.ground.map((v, c) => v * L.ambK[c]), skyline = K.skyline.map((v, c) => v * L.ambK[c]);
  const sh = harmonics(env, ground, skyline, L.sun);

  const nz = mipped(G, 'noise', 256, 256, noise(256));

  const head = decl(['t:skyT', 's:lin']) + skyWGSL(L.sun, L.fog, L.fogSun);
  const cubeT = d.createTexture({ label: 'shade.env', size: [ENV_SIZE, ENV_SIZE, 6], format: 'rgba16float', mipLevelCount: ENV_MIPS, usage: U.TEX | U.STORE });
  G.bytes += ENV_SIZE * ENV_SIZE * 6 * 8 * 1.34;
  const envP = G.compute('env', head + cubeDir + /* wgsl */`
@group(0) @binding(2) var dst: texture_storage_2d_array<rgba16float, write>;
fn envAt(d: vec3f) -> vec3f {
  let up = textureSampleLevel(skyT, lin, skyUV(d) + vec2f(0.0, 0.5), 0.0).rgb;
  let land = mix(${v3(ground)}, ${v3(skyline)}, smoothstep(-0.6, 0.0, d.y));
  return mix(up, land, 1.0 - smoothstep(-0.04, 0.16, d.y));
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let size = textureDimensions(dst).x;
  if (g.x >= size || g.y >= size) { return; }
  let n = cubeDir(g.z, (vec2f(g.xy) + 0.5) / f32(size));
  let rough = log2(${fl(ENV_SIZE)} / f32(size)) / ${fl(ENV_MIPS - 1)};
  var sum = envAt(n);
  if (rough > 0.0) {
    let a = rough * rough;
    let t = normalize(cross(select(vec3f(0.0, 1.0, 0.0), vec3f(1.0, 0.0, 0.0), abs(n.y) > 0.99), n)); let b = cross(n, t);
    sum = vec3f(0.0); var w = 0.0;
    for (var i = 0u; i < 128u; i++) {
      let u = (f32(i) + 0.5) / 128.0; let phi = f32(reverseBits(i)) * 2.3283064e-10 * 6.2831853;
      let ct = sqrt((1.0 - u) / (1.0 + (a * a - 1.0) * u)); let st = sqrt(1.0 - ct * ct);
      let h = t * (st * cos(phi)) + b * (st * sin(phi)) + n * ct;
      let l = reflect(-n, h); let nl = dot(n, l);
      if (nl > 0.0) { sum += envAt(l) * nl; w += nl; }
    }
    sum /= w;
  }
  textureStore(dst, g.xy, g.z, vec4f(sum, 1.0));
}`);
  // Air light by view direction, as features/volumetric/airlight.ts bakes it.
  const airT = G.tex('air', 128, 24, 'rgba16float', { keep: true });
  const airP = G.pass('air', head + /* wgsl */`
@fragment fn fs(i: FsIn) -> @location(0) vec4f {
  let az = (i.uv.x - 0.5) * 6.2831853; let v = (i.uv.y * 24.0 - 0.5) / 23.0; let el = v * v * 1.5707963;
  let d = normalize(vec3f(cos(az) * cos(el), max(sin(el), 0.001), sin(az) * cos(el)));
  let a = air(d); let tint = fogTint(d);
  var c = mix(a, mix(a, tint, 0.35), skyFog(d));
  c = clamp(mix(c, tint, (1.0 - smoothstep(0.0, 0.012, d.y)) * 0.6), vec3f(0.0), vec3f(8.0));
  let cool = max(c.b - c.r, 0.0) / max(lum(c), 1e-4);
  return vec4f(c, cool / (cool + 0.16));
}`, ['rgba16float']);

  return {
    sky, dfg, noise: nz, sh, air: airT, cube: { view: cubeT.createView({ dimension: 'cube' }) },
    bake() {
      const enc = d.createCommandEncoder(), p = enc.beginComputePass();
      p.setPipeline(envP.pipe);
      for (let m = 0; m < ENV_MIPS; m++) {
        p.setBindGroup(0, G.bind(envP, [sky, G.lin, cubeT.createView({ dimension: '2d-array', baseMipLevel: m, mipLevelCount: 1 })]));
        const s = Math.ceil((ENV_SIZE >> m) / 8); p.dispatchWorkgroups(s, s, 6);
      }
      p.end();
      G.run(enc, G.draw(airP, airT, [sky, G.lin]));
      d.queue.submit([enc.finish()]);
    },
  };
}
