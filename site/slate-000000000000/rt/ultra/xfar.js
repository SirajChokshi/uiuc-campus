// Layered crowns on distant tree impostors.
// The impostor sheet holds little more than one smooth ball of light per crown, so far tree lines read as blobs.
// This edits the leaf shader of r-leaf-light-wgsl.js in place: each crown is broken into overlapping masses of
// foliage, each lit on top and shaded beneath, sky shows between some of them, and distant crowns take on more haze.
// The shading eases in across the distances where meshes hand over to impostors, so the handover does not pop.
// `?trees=xfon:1,...` tunes it; `?xfar=0` turns it off.

export const XFAR = {
  xfon: 1.0,      // overall strength
  xffrom: 170,    // metres where it starts
  xfto: 250,      // metres where it is whole
  xfball: 0.55,   // share of the smooth ball shading taken off
  xfmid: 0.57,    // sunlight that shading is drawn toward, side-lit
  xfsun: 1.0,     // contrast of sunlight between masses
  xfsky: 1.0,     // contrast of sky light between masses
  xffine: 0.9,    // contrast of the finer sprays
  xffoot: 0.25,   // shade toward the foot of the crown
  xfself: 0.4,    // shade cast by foliage nearer the sun
  xfgain: 0.95,   // gain on direct light
  xftop: 0.02,    // direct light, as a share of full sun, above which it rolls off
  xfcalm: 0.12,   // share of chroma taken off
  xfhaze: 0.00008,// added haze per metre
  xfcut: 1.0,     // size of the gaps opened between masses; fixed at load
};

/** Masses across half a view of the sheet. Fixed, since shading and cut must agree. */
const MASSES = 3.2;
const f = (v) => (Number.isInteger(v) ? v.toFixed(1) : String(+v.toFixed(5)));

// Shared by the shading and the cut, so that gaps open between the masses that are drawn.
const FIELD = (kind) => /* wgsl */`
${kind}
fn xfHash(p: vec2f) -> vec3f {
  var q = fract(vec3f(p.xyx) * vec3f(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yxz + 33.33);
  return fract((q.xxy + q.yzz) * q.zyx);
}
fn xfNoise(p: vec2f) -> f32 {
  let i = floor(p); var t = p - i; t = t * t * (3.0 - 2.0 * t);
  return mix(mix(xfHash(i).x, xfHash(i + vec2f(1.0, 0.0)).x, t.x), mix(xfHash(i + vec2f(0.0, 1.0)).x, xfHash(i + vec2f(1.0, 1.0)).x, t.x), t.y);
}
/** The foremost of overlapping domes of foliage at p. xy: place on that dome, z: its height there, w: its own number. */
fn xfMass(p: vec2f) -> vec4f {
  let i = floor(p - 0.5); let t = p - i;
  var best = vec4f(0.0, 0.0, 0.0, 0.5); var top = -1.0;
  for (var y = 0; y <= 1; y++) {
    for (var x = 0; x <= 1; x++) {
      let c = vec2f(f32(x), f32(y)); let h = xfHash(i + c);
      let d = (t - c - 0.3 - 0.4 * h.xy) / (0.62 + 0.18 * h.z);
      let z = 1.0 - dot(d, d);
      let o = z + 0.5 * fract(h.x * 5.7 + h.y * 3.3) + 0.3 * d.y;
      if (z > 0.0 && o > top) { top = o; best = vec4f(d, z, fract(h.y * 7.31 + h.z * 3.17)); }
    }
  }
  return best;
}
struct XfAt { p: vec2f, seed: vec2f, st: vec2f, q: vec2f, fine: f32, seen: f32, kind: u32 };
/** Where uv lies in its view of the sheet and in the field of masses. px: half views per pixel. */
fn xfAt(uv: vec2f, px: f32, param: u32) -> XfAt {
  var a: XfAt;
  let cell = floor(uv * 16.0); let c = uv * 16.0 - cell;
  a.p = vec2f(c.x - 0.5, 0.5 - c.y) * 2.0;
  a.seed = fract(cell * vec2f(0.618, 0.382)) * 37.0;
  let kind = xfKind(param);
  a.kind = kind;
  // Conifers carry their boughs in level tiers.
  a.st = select(vec2f(1.0, 1.25), vec2f(0.7, 2.0), kind > 0u) * ${f(MASSES)};
  a.seen = 1.0 - smoothstep(0.35, 0.9, px * a.st.y);
  let n2 = ${f(MASSES * 2.8)};
  let seen2 = 1.0 - smoothstep(0.3, 0.8, px * n2);
  a.fine = 0.0;
  if (seen2 > 0.0) { a.fine = (xfNoise(a.p * n2 + a.seed) + 0.7 * xfNoise(a.p * n2 * 2.3 + a.seed.yx) - 0.85) * seen2; }
  if (a.seen > 0.0) {
    let w = vec2f(xfNoise(a.p * 2.5 + a.seed), xfNoise(a.p * 2.5 + a.seed + 11.0)) - 0.5;
    a.q = a.p * a.st + w * select(0.9, 1.3, kind > 0u) + a.seed + vec2f(a.fine, -a.fine) * 0.4;
  }
  return a;
}
`;

const KEY = 0xfffff0ff;
const kindOf = (sp, layered) => (/pine/.test(sp) ? (layered ? 3 : 2) : /spruce|cypress|\bfir|_fir|cedar|hemlock|juniper|arborvitae|larch/.test(sp) ? 1 : 0);

/**
 * How each impostor is built, read from the species of whatever kit the layer carries: 0 broadleaf, 1 conifer,
 * 2 dense pine, 3 pine whose impostor already holds open tiers with painted relief (kits marked `xpine`).
 * Returns WGSL for xfKind(param). Without a kit index, the low translucency the kit gives conifers decides.
 */
export function xfarKinds(app) {
  const L = app?.layers?.find((l) => l.name === 'u-trees'), I = L?.trees?.lib?.index, trees = Array.isArray(I?.trees) ? I.trees : [];
  const layered = !!I?.xpine || trees.some((t) => t?.sp === 'broad_pine');
  const seen = new Map();
  for (const t of trees) {
    if (!Array.isArray(t?.mats)) continue;
    t.mats.forEach((q, i) => {
      const p = (L.materials?.[t.m0 + i]?.param ?? q?.param ?? 0) >>> 0;
      if (((p & 0xf00f10) >>> 0) !== 0xa00410) return;
      const key = (p & KEY) >>> 0, kind = kindOf(String(t.sp ?? t.id ?? ''), layered);
      seen.set(key, Math.min(kind, seen.get(key) ?? kind));
    });
  }
  if (!seen.size) return 'fn xfKind(param: u32) -> u32 { let t = (param >> 12u) & 15u; return select(select(0u, 1u, t <= 6u), 2u, t == 6u); }';
  const rows = [...seen].filter(([, kind]) => kind).sort((a, b) => a[0] - b[0]).map(([key, kind]) => `  if (k == ${key}u) { return ${kind}u; }\n`).join('');
  return `fn xfKind(param: u32) -> u32 {\n${rows ? `  let k = param & ${KEY}u;\n${rows}` : ''}  return 0u;\n}`;
}

/** `cut`: size of the gaps between masses, fixed when the shader is built. `kind`: from xfarKinds. */
export function xfarWGSL(code, k, cut = 0, kind = xfarKinds(null)) {
  const A = '  let g = select(nl3, -nl3, dot(nl3, V) < 0.0);';
  const B = '  treesShare = shLum(D) / max(shLum(D + I), 1e-4);';
  if (!code.includes(A) || !code.includes(B)) return code;
  const w2 = /let w2i = select\(0\.0, ([^,]*), mode == 4u && m\.ok\);/;
  const pre = `  let xfk = select(0.0, ${k('xfon')} * smoothstep(${k('xffrom')}, ${k('xfto')}, dist), mode == 4u && m.ok && (s.param & 16u) != 0u);\n`;
  let c = w2.test(code) ? code.replace(w2, (_, a) => `${pre}  let w2i = select(0.0, ${a} * (1.0 - xfk), mode == 4u && m.ok);`) : code.replace(A, () => pre + A);
  const first = /* wgsl */`  var xfD = 1.0; var xfI = 1.0; var xfT = vec3f(1.0); var xfK = 1.0;
  if (xfk > 0.0) {
    let xpx = max(length(m.dx), length(m.dy)) * 32.0;
    let xa = xfAt(m.uv, xpx, s.param);
    // Pines with tiers of their own keep most of their own light.
    xfK = select(1.0, 0.35, xa.kind == 3u);
    let xw = xfk * leafy * xfK;
    let xfw = normalize(vec3f(V.x, 0.0, V.z) + vec3f(1e-4, 0.0, 0.0));
    let xrt = vec3f(xfw.z, 0.0, -xfw.x);
    let xl = vec3f(dot(L, xrt), L.y, dot(L, xfw));
    var xmd = 1.0; var xmi = 1.0; var xhue = 0.0;
    if (xa.seen > 0.0) {
      let xM = xfMass(xa.q);
      // Smaller sprays ride on each mass.
      let xsub = select(0.0, 1.0 - smoothstep(0.3, 0.75, xpx * xa.st.y * 2.3), high);
      var xS = vec4f(0.0, 0.0, 1.0, 0.5);
      if (xsub > 0.0) { xS = xfMass(xa.q * 2.3 + 17.0); }
      let xoff = xM.xy + xS.xy * 0.55 * xsub;
      let xdome = normalize(vec3f(xoff * 1.5, sqrt(max(xM.z, 0.0)) * 0.6 + 0.3));
      let xgap = max(1.0 - smoothstep(0.05, 0.5, xM.z), 0.6 * xsub * (1.0 - smoothstep(0.0, 0.4, xS.z)));
      // Light on this mass about its mean over all masses, so that the crown keeps its brightness.
      let xface = dot(xdome - vec3f(0.0, 0.12, 0.67), xl);
      let xvar = 0.25 * dot(xl.xy, xl.xy) + 0.03 * xl.z * xl.z;
      xmd = clamp(exp2(2.4 * xface - 2.0 * xvar), 0.25, 3.2) * (0.75 + 0.5 * xM.w) * (1.2 - 0.75 * xgap);
      xmi = (1.0 + 0.7 * (xoff.y - 0.07)) * (0.85 + 0.3 * xM.w) * (1.12 - 0.7 * xgap);
      xhue = (xM.w - 0.5) * xa.seen * xw;
    }
    // Foliage between this point and the sun, read from a blurred copy of the view.
    let xcell = floor(m.uv * 16.0) / 16.0;
    let xto = xl.xy * 0.3;
    let xcov = uRaw(U_COLOR, clamp(m.uv + vec2f(xto.x, -xto.y) / 32.0, xcell + 0.006, xcell + 0.0565), vec2f(0.005, 0.0), vec2f(0.0, 0.005)).a;
    let xown = 1.0 + ${k('xfself')} * (0.62 - xcov) * 1.6 * saturate(length(xl.xy) * 1.4);
    let xfoot = 1.0 + ${k('xffoot')} * clamp((xa.p.y - 0.25) * 1.6, -1.0, 1.0);
    xfD = mix(1.0, max(mix(1.0, xmd, ${k('xfsun')} * xa.seen) * (1.0 + ${k('xffine')} * xa.fine) * xown * xfoot, 0.12), xw);
    xfI = mix(1.0, max(mix(1.0, xmi, ${k('xfsky')} * xa.seen) * (1.0 + 0.7 * ${k('xffine')} * xa.fine) * mix(1.0, xfoot, 0.5), 0.3), xw);
    xfT = vec3f(1.0 + 0.3 * xhue, 1.0 + 0.05 * xhue, 1.0 - 0.25 * xhue);
    sun = mix(sun, mix(sun, clamp(${k('xfmid')} + 0.2 * dot(V, L), 0.1, 1.0), ${k('xfball')}), xw);
  }
`;
  c = c.replace(A, () => first + A);
  const last = /* wgsl */`  if (xfk > 0.0) {
    // Front-lit crowns run brightest; their light is held in more than that of crowns seen against the sun.
    let xfront = smoothstep(-0.6, 0.3, cvl);
    var xD = D * mix(xfD, 1.0 + (xfD - 1.0) * 0.75, xfront) * xfT * (${k('xfgain')} * mix(1.05, 0.95, xfront)); let xI = I * xfI * xfT;
    let xdl = shLum(xD) / max(shLum(shU.light.rgb), 1e-3) / (${k('xftop')} * mix(1.5, 0.75, xfront));
    xD *= inverseSqrt(1.0 + xdl * xdl) * 1.1;
    var xC = mix(D + I, xD + xI, xfK);
    let xshare = shLum(xD) / max(shLum(xC), 1e-6);
    let xhz = 1.0 - exp(-max(dist - 200.0, 0.0) * ${k('xfhaze')});
    xC = mix(xC, vec3f(shLum(xC)) * vec3f(1.03, 1.0, 0.92), saturate(${k('xfcalm')} + 1.5 * xhz));
    xC = mix(xC, leafSky(normalize(vec3f(-V.x, 0.2, -V.z))) / SH_PI, xhz);
    D = mix(D, xC * xshare, xfk); I = mix(I, xC * (1.0 - xshare), xfk);
  }
`;
  return FIELD(kind) + (cut > 0 ? GAPS(cut) : '') + c.replace(B, () => last + B);
}

const GAPS = (cut) => /* wgsl */`/** Alpha of an impostor with sky let through between its masses, more toward the rim. cover: blurred alpha there. */
fn xfCut(a: f32, cover: f32, uv: vec2f, dx: vec2f, dy: vec2f, param: u32) -> f32 {
  let at = xfAt(uv, max(length(dx), length(dy)) * 32.0, param);
  // Trunks and the lower limbs stay whole.
  let pine = at.kind == 2u;
  let up = select(at.seen, 0.0, at.kind == 3u) * smoothstep(select(-0.45, -0.6, pine), select(-0.25, -0.45, pine), at.p.y);
  if (up <= 0.0) { return a; }
  let edge = 1.0 - smoothstep(0.45, 0.95, cover);
  let open = select(0.1, 0.2 + 0.3 * smoothstep(0.15, 0.55, abs(at.p.x)), pine) + 0.38 * edge;
  return a * smoothstep(-0.08, 0.08, xfMass(at.q).z - open * ${f(cut)} * up + 0.1 * (1.0 - up) + 0.02);
}
fn xfCover(uv: vec2f) -> vec2f { let c = floor(uv * 16.0) / 16.0; return clamp(uv, c + 0.004, c + 0.0585); }
`;

/** Baked impostors of the tree kit: foliage with mark 0xA, mode 4, bit 4. Other families use the same bits. */
const IS = (fam, p) => `${fam} == 3u && (${p} & 0xf00f10u) == 0xa00410u`;
const BLUR = 'vec2f(0.004, 0.0), vec2f(0.0, 0.004)';
// After this line, so that the run of lines gc-wgeo looks for stays whole.
const SURF = '  s.rough = m.pbr.x; s.metal = m.pbr.y; s.ao = o.col.a;\n';
const TEST = 'fn slAlpha(id: u32, uv: vec2f, dx: vec2f, dy: vec2f) -> bool {\n  let b = SL_MAT + id * 4u;\n';
const PASS = '  return a >= bitcast<f32>(pbr.z);\n';

/**
 * Opens the same gaps in both alpha tests of the scenery shader, the one in slSurf and the one the depth prepass
 * uses, so that the prepass stays on. A shader of another shape is left alone.
 */
export function xfarCut(src) {
  if (!src.includes('fn xfCut(')) return src;
  const i = src.indexOf(TEST), j = src.indexOf(PASS, i), body = i < 0 || j < 0 ? '' : src.slice(i, j);
  if (!src.includes(SURF) || !src.includes('fam = m.kind & 255u;') || !src.includes('fn uRaw(') || !/var a = /.test(body) || !/let pbr = /.test(body) || !/let t0 = /.test(body) || body.includes('\n}')) return src;
  return src
    .replace(SURF, () => `${SURF}  if (${IS('fam', 'm.param')} && c.a > 0.3) { s.alpha = xfCut(c.a, uRaw(0u, xfCover(o.uv), ${BLUR}).a, o.uv, dx, dy, m.param); }\n`)
    .replace(PASS, () => `  let xp = slTab[b + 3u].w;\n  if (${IS('(pbr.w & 255u)', 'xp')} && a > 0.3 && t0.x != SL_NONE) { a = xfCut(a, slTex(t0, ((pbr.w >> 8u) & 8u) != 0u, xfCover(uv), ${BLUR}).a, uv, dx, dy, xp); }\n${PASS}`);
}
