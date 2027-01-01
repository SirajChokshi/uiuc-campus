// Calm glass for the openings bake/r-dayfront-gen.mjs adds to generated buildings (family 34).
// `extra` indexes ultra/r-dayfront/glass.bin, rows laid out as in ultra/facade/table.bin.
// The glass mirrors a softened, nearly colourless street over a dim room, and its brightness follows the light
// falling on the wall, so that added openings never stand out from the facade around them.

export const FAMILY = 34;
const LOOK = {
  f0: 0.09, most: 0.35,      // reflectance face-on and at grazing angles
  colour: 0.3,              // share of the mirrored colour kept
  blur: 1.5,                // mip of the mirrored sky
  room: 0.07,               // light leaving a room, as a share of the light on the wall
  cloth: 0.32,              // the same for blinds
  lamp: 0.01,               // lamps behind shop glass
  top: 0.7,                 // radiance the pane rolls off toward, against the light around it
};
const fl = (x) => { const s = String(+(+x).toPrecision(6)); return /[.e]/.test(s) ? s : s + '.0'; };

const wgsl = (rows, K) => /* wgsl */`
fn dfrontRow(i: u32, k: u32) -> vec4f { let t = i * 8u + k; return textureLoad(dfrontT, vec2u(t & 255u, t >> 8u), 0); }
fn dfrontAmb(p: vec3f, n: vec3f) -> vec3f { return shAmbient(p, n, shIrr(n), vec3f(0.2), 1.0, false).irr / SH_PI; }
fn dfrontMute(c: vec3f, k: f32) -> vec3f { return mix(vec3f(shLum(c)), c, k); }

/** What a pane at P mirrors along R. G: ground height, distance to and height of what stands opposite. */
fn dfrontMirror(P: vec3f, R: vec3f, N: vec3f, T: vec3f, G: vec4f, px: f32, dist: f32, E: vec3f) -> vec3f {
  let sky = dfrontMute(textureSampleLevel(shEnv, shLin, vec3f(R.x, max(R.y, 0.04), R.z), ${fl(K.blur)}).rgb, ${fl(K.colour)});
  let t = min(clamp(G.y, 12.0, 60.0) / max(dot(R, N), 0.3), 160.0);
  let q = P + R * t;
  let y = q.y - G.x;
  let tall = clamp(G.z / 15.0, 0.8, 1.4);
  let foot = px * (1.0 + t / max(dist, 1.0));
  let st = shStreet(dot(q, T) + dot(N, vec3f(37.0, 0.0, 91.0)), max(y, 0.5), tall, clamp(log2(max(foot * 12.0, 1.0)) + 1.5, 2.0, 4.0));
  let c = st.rgb / max(st.a, 0.05);
  let sun = max(-dot(shU.sun.xyz, N), 0.0);
  let lit = E * 1.6 + min(shU.light.rgb * (sun / SH_PI) * 0.5, E * 3.0);
  // Low contrast: the street's own pattern is pulled toward its mean.
  let wall = mix(vec3f(0.22), dfrontMute(c, ${fl(K.colour)}), 0.55) * lit * mix(0.75, 1.0, smoothstep(0.0, 10.0, y));
  let ground = vec3f(0.13, 0.128, 0.125) * (E * 1.4 + shU.light.rgb * (max(shU.sun.y, 0.0) / SH_PI) * 0.25);
  return mix(mix(sky, wall, st.a), ground, 1.0 - smoothstep(-1.0, 1.5, y));
}

fn dfrontPane(s0: Surf) -> Surf {
  var s = s0;
  let r = min(s.extra, ${Math.max(rows - 1, 0)}u);
  let A = dfrontRow(r, 0u); let B = dfrontRow(r, 1u); let K = dfrontRow(r, 4u); let G = dfrontRow(r, 5u); let X = dfrontRow(r, 6u);
  let N = normalize(s.n); let T = shTangent(N);
  shGeo = N; shHasGeo = true;
  let rel = s.pos - shU.eye.xyz; let dist = max(length(rel), 1e-3); let V = rel / dist;
  let cosv = saturate(-dot(V, N));
  let px = max(dist * shU.eye.w / sqrt(max(cosv, 0.1)), 1e-4);

  let cell = max(A.xy, vec2f(0.3)); let h = max(A.zw, vec2f(0.1)) * 0.5;
  let id = floor(s.uv / cell);
  let c = clamp(s.uv - id * cell - vec2f(cell.x * 0.5, B.x + h.y), -h, h);
  let so = fract(vec2f(K.z * 0.1371 + X.w * 0.31, K.z * 0.2913)) * 97.0;
  let r1 = shHash(id + so); let r2 = shHash(id * 1.37 + so.yx + 23.7);
  let home = K.w > 0.5 && K.w < 1.5; let shop = K.w > 1.5;

  let E = dfrontAmb(s.pos + N * 0.8, N);
  let nl = max(dot(shU.sun.xyz, N), 0.0);
  var vis = 0.0;
  if (nl > 0.0) { vis = shVis(s.pos + N * 0.4 + shU.sun.xyz * 0.1, -(shU.view * vec4f(s.pos, 1.0)).z); }
  let S = shU.light.rgb * (nl * vis / SH_PI);

  // Reflection.
  let u = 1.0 - cosv; let u2 = u * u;
  let F = min(${fl(K.f0)} + (1.0 - ${fl(K.f0)}) * u2 * u2 * 0.6, ${fl(K.most)});
  let R = reflect(V, N);
  let mirror = dfrontMirror(s.pos, R, N, T, G, px, dist, E) * F;

  // The room behind: a box whose light fades with depth.
  let d = vec3f(dot(V, T), V.y, max(cosv, 0.15));
  let sl = d.xy / d.z;
  let W = h.x + 0.8; let lo = -h.y - clamp(B.x, 0.05, 1.0); let hi = max(h.y + 0.4, lo + 2.7);
  let deep = mix(3.5, 6.5, r1.x);
  let s2 = select(sl, vec2f(1e-3), abs(sl) < vec2f(1e-3));
  let tx = (select(-W, W, s2.x > 0.0) - c.x) / s2.x;
  let ty = (select(lo, hi, s2.y > 0.0) - c.y) / s2.y;
  let t = max(min(min(tx, ty), deep), 0.0);
  let hit = c + sl * t;
  var face = 1.0;
  if (t == ty) { face = select(1.15, 0.8, s2.y > 0.0); } else if (t == tx) { face = 0.85; }
  else {
    // A soft mass of furniture low on the back wall.
    let m = (1.0 - smoothstep(0.5, 1.3, abs(hit.x - (r2.y - 0.5) * W))) * (1.0 - smoothstep(0.7, 1.1, hit.y - lo));
    face = 1.0 - 0.35 * m;
  }
  let fall = 1.0 / (1.0 + t * 0.45);
  let tone = mix(vec3f(1.04, 1.0, 0.95), vec3f(0.97, 1.0, 1.03), r2.x);
  let fill = dfrontMute(E + S * 0.25, 0.5);
  var inside = tone * fill * (${fl(K.room)} * 1.8 * fall * face * mix(0.75, 1.25, r2.y));
  if (shop) {
    // Warm lamps in the ceiling of shops and lobbies.
    var lamp = 0.5 + 0.5 * smoothstep(lo, hi, hit.y);
    if (t == ty && s2.y > 0.0) {
      let g = abs(fract(vec2f(hit.x, t) / 1.8) - 0.5) * 1.8;
      let soft = 0.08 + px * 4.0;
      lamp = 0.8 + 5.0 * (1.0 - smoothstep(0.25 - soft, 0.25 + soft, max(g.x, g.y)));
    }
    inside += vec3f(1.0, 0.86, 0.7) * (${fl(K.lamp)} * lamp * (0.6 + 0.6 * r1.y));
  } else if (r2.z < select(0.45, 0.7, home)) {
    // A roller blind or gathered curtains, in neutral cloth.
    let aa = px * 1.5 + 0.01;
    var cov = shCov((h.y - c.y) - (0.15 + 0.6 * r1.z) * h.y * 2.0, aa);
    if (home && r1.y < 0.4) { cov = shCov((h.x - abs(c.x)) - (0.2 + 0.5 * r1.z) * h.x, aa); }
    let cloth = vec3f(1.0, 0.97, 0.92) * (E + S * 0.35) * (${fl(K.cloth)} * mix(0.7, 1.1, r1.x));
    inside = mix(inside, cloth, cov * 0.9);
  }

  // Shade in the reveal.
  let edge = min(h.x - abs(c.x), h.y - abs(c.y));
  let occ = mix(0.6, 1.0, smoothstep(0.0, 0.25 + B.y, edge)) * mix(1.0, 0.8, smoothstep(0.3, 1.0, c.y / h.y));
  var col = (mirror + inside * vec3f(0.86, 0.9, 0.89) * (1.0 - F)) * occ;
  // Bright reflections roll off.
  let top = ${fl(K.top)} * (shLum(E) + 0.12 * shLum(shU.light.rgb) / SH_PI) + 0.004;
  let x = shLum(col) / top;
  col *= inverseSqrt(1.0 + x * x);
  s.emis = max(col, vec3f(3e-4));
  s.albedo = vec3f(0.0); s.metal = 1.0; s.rough = 0.05; s.ao = 1.0; s.n = N;
  return s;
}
`;

/**
 * Everything in u-r-dayfront is made up by its generator: windows and doors on blank walls, surrounds over real
 * windows, awnings, balconies, pipes and signs. None of it is loaded, so facades show as the game built them.
 * The layer's description stays, which keeps the shaders and the survey of pipelines made for it as they were.
 * Loaders skip cells without bytes. ?off=qinvent loads the added pieces again.
 */
function withhold(L) {
  let n = 0;
  L.cells = (L.cells ?? []).map((c) => {
    if (!(c?.len > 0)) return c;
    n++;
    // The survey's fingerprint (rt/first2-key.js) reads `tris`, or `len` where that is missing.
    return { ...c, tris: c.tris ?? c.len, len: 0 };
  });
  return n;
}

export default async (ctx) => {
  const L = (ctx.app.layers ?? []).find((l) => l.name === 'u-r-dayfront');
  if (!L) return null;
  const withheld = (ctx.app.switch?.('qinvent') ?? { on: true }).on ? withhold(L) : 0;
  // facade shades these windows with its own glass (r-glass-facade.js).
  if (ctx.shared.rglass) return { scenery: true, stats: () => ({ joined: ctx.shared.rglass.added, withheld }) };
  let table;
  try { table = await (await ctx.get('glass.bin')).arrayBuffer(); } catch { return null; }
  const rows = Math.floor(table.byteLength / 128);
  if (!rows) return null;
  const K = { ...LOOK };
  for (const kv of (ctx.Q.get('dfront') ?? '').split(',')) { const [k, v] = kv.split(':'); if (k in K) K[k] = +v; }
  // A texture, because the lighting shader has few storage buffers to spare.
  const lines = Math.ceil((rows * 8) / 256), texels = new Float32Array(lines * 1024);
  texels.set(new Float32Array(table, 0, rows * 32));
  const T = ctx.G.upload('r-dayfront-glass', 256, lines, 'rgba32float', texels);
  return {
    scenery: true,
    bindings: [['var dfrontT: texture_2d<f32>', { texture: { sampleType: 'unfilterable-float' } }, T.view]],
    wgsl: wgsl(rows, K),
    // The local light is read where the gi plugin provides it.
    patch: (w) => (w.includes('fn giIrradiance(') ? w.replace('return shAmbient(p, n, shIrr(n), vec3f(0.2), 1.0, false).irr / SH_PI; }', 'return giIrradiance(p, n) / SH_PI; }') : w),
    hooks: { surface: `if ((s.family & 255u) == ${FAMILY}u) { return dfrontPane(s); }\nreturn s;` },
    stats: () => ({ rows, withheld }),
  };
};
