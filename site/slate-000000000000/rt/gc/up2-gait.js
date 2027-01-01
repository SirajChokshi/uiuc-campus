// gc-up2-gait: how gc-up2 resolves the player's body while its limbs move.
//
// The game gives the player's body one rigid motion vector. The camera follows that body, so on screen the vector
// is near zero and up2 gathered the walking player as a surface at rest: a narrow kernel and 32 frames of loosely
// clamped history over swinging arms and legs, which left jagged outlines and speckle.
//
// The game reports the player's box and how much the limbs move through `app.up2.gait`. While they move, up2's
// resolve treats the body and the rim around it as moving, however little the vector says:
//   outline   the rim is even on all sides and at the feet, and is smoothed along its direction
//   kernel    a few frames of history over the wide kernel, with no overshoot
//   clamp     inside the 3x3 range
// It reuses the resolve's own samples. As the body comes to rest this eases back into up2's path. Every other
// pixel is untouched.
//
//   gc-up2-gait          ?off=gc-up2-gait at load leaves up2's resolve as it was; toggles live under ?gclive=1
//   ?up2tune=gaitLen:6   overrides of GAIT

const swap = (s, a, b) => { if (!s.includes(a)) throw new Error(`gait: missing ${a.slice(0, 50)}`); return s.replace(a, () => b); };

/**
 * gait: strength, 0 off. gaitK, gaitRimK: falloff of the kernel in input px inside the body and on its outline.
 * gaitAlong: how far along the outline, in input px, it is smoothed.
 * gaitLen, gaitRim: history in frames inside and on the outline. gaitBox, gaitRimBox: width of the variance box
 * in deviations in each.
 * gaitConf: share of each frame's weight that follows how near its sample fell. gaitCrisp: contrast added inside
 * the body. gaitBoost: factor on r-taa's detail boost. gaitDrop: how much history clamped hard is let go.
 * gaitLoneK: falloff of the kernel without history. gaitCubic: sharpness of the history filter.
 * gaitSeed: weight of a first frame. gaitSmooth: share of the smoothing along the outline.
 */
export const GAIT = {
  gait: 1.0, gaitK: 6.0, gaitRimK: 5.0, gaitAlong: 1.0,
  gaitLen: 6.0, gaitRim: 3.5, gaitBox: 1.1, gaitRimBox: 1.0,
  gaitConf: 0.8, gaitCrisp: 0.7, gaitBoost: 1.5, gaitDrop: 0.5,
  gaitLoneK: 3.0, gaitCubic: 0.6, gaitSeed: 1.0, gaitSmooth: 0.5,
};
const KEYS = Object.keys(GAIT);
/** First vec4 of this lane in up2's uniform block, after ukern's. */
const AT = 22, SET = AT + 4;
export const GAIT_ROWS = SET + 5;

const ROWS = `  gt0: vec4f,   // gait: x strength, y kernel falloff inside, z on the outline, w reach along the outline
  gt1: vec4f,   // x history length inside, y on the outline, z width of the box inside, w on the outline
  gt2: vec4f,   // x confidence weighting, y contrast inside, z boost, w history dropped when clamped
  gt3: vec4f,   // x falloff without history, y sharpness of the history filter, z first weight, w share of smoothing
  gt4: vec4f,   // where the body may show, in uv
  gt5: vec4f, gt6: vec4f, gt7: vec4f, // view space -> the body's box, centred
  gt8: vec4f,   // half extents of the box, w how much the limbs move
`;

/** Fills this lane's tuning in up2's uniform block. */
export function fillGait(U, t, on = true) {
  KEYS.forEach((k, i) => { U[AT * 4 + i] = t[k] ?? GAIT[k]; });
  U[AT * 4] = on ? Math.min(1, Math.max(0, U[AT * 4])) : 0;
  return U;
}

/**
 * Writes the body into up2's uniform block. `B` holds 16 numbers: three rows from view space to the centred box,
 * the half extents and how much the limbs move. `P` is the unjittered projection.
 */
export function placeGait(U, B, P, w, h) {
  const o = SET * 4, move = B ? Math.min(1, Math.max(0, B[15] || 0)) : 0;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  if (move > 0) for (let k = 0; k < 8; k++) {
    const a = (k & 1 ? 1 : -1) * B[12] - B[3], b = (k & 2 ? 1 : -1) * B[13] - B[7], c = (k & 4 ? 1 : -1) * B[14] - B[11];
    const X = B[0] * a + B[4] * b + B[8] * c, Y = B[1] * a + B[5] * b + B[9] * c, Z = -(B[2] * a + B[6] * b + B[10] * c);
    if (Z < 0.05) { x0 = y0 = 0; x1 = y1 = 1; break; }
    const u = ((X * P[0]) / Z) * 0.5 + 0.5, v = 0.5 - ((Y * P[5]) / Z) * 0.5;
    x0 = Math.min(x0, u); x1 = Math.max(x1, u); y0 = Math.min(y0, v); y1 = Math.max(y1, v);
  }
  if (move > 0 && x1 > 0 && y1 > 0 && x0 < 1 && y0 < 1) {
    U[o] = x0 - 3 / w; U[o + 1] = y0 - 3 / h; U[o + 2] = x1 + 3 / w; U[o + 3] = y1 + 3 / h;
    for (let i = 0; i < 15; i++) U[o + 4 + i] = B[i];
    U[o + 19] = move;
  } else { U.fill(0, o, o + 20); U[o] = U[o + 1] = 2; }
}
/** Offset and length, in floats, of what placeGait writes. */
export const GAIT_AT = SET * 4, GAIT_LEN = 20;

const CODE = /* wgsl */`
fn gtView(p: vec2i, lin: f32) -> vec4f {
  let at = (vec2f(p) + 0.5 - rtaaU.jit.xy) * up2.inp.zw;
  return vec4f((at * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0)) / rtaaU.proj.xy * lin, -lin, 1.0);
}
fn gtInside(v: vec4f) -> bool { return all(abs(vec3f(dot(up2.gt5, v), dot(up2.gt6, v), dot(up2.gt7, v))) <= up2.gt8.xyz); }
/** Which of the four samples from p on show a person: (0,0) (1,0) (0,1) (1,1). */
fn gtFour(p: vec2i) -> vec4f { return step(abs(textureGather(3, rtaaGbuf, rtaaLin, vec2f(p + 1) * up2.inp.zw).wzxy * 255.0 - 7.0), vec4f(0.5)); }
fn gtCur(uv: vec2f, g: f32) -> vec3f { return rtaaIn(rtaaSafe(textureSampleLevel(rtaaCur, rtaaLin, uv, 0.0).rgb), g); }
`;

// gt: strength here. gr: 1 on the outline. gd: step along the outline in uv, scaled by how clear it is.
const FIND = /* wgsl */`  var gt = 0.0; var gr = 0.0; var gd = vec2f(0.0); var gtBare = false;
  if (up2.gt0.x > 0.0 && all(i.uv >= up2.gt4.xy) && all(i.uv <= up2.gt4.zw)) {
    let b = vec2i(floor(sp)) - 1;
    let m0 = gtFour(b); let m1 = gtFour(b + vec2i(2, 0)); let m2 = gtFour(b + vec2i(0, 2)); let m3 = gtFour(b + vec2i(2, 2));
    let cover = dot(m0 + m1 + m2 + m3, vec4f(1.0));
    let gs = up2.gt8.w * up2.gt0.x;
    if (cls == RTAA_BODY) {
      if (fam == 6u && gtInside(vp)) { gt = gs; }
    } else if (cls == RTAA_WORLD && cover > 0.5) {
      // The corners the search for the nearest depth leaves out, and feet close to the ground.
      let s4 = vec4f(dot(m0, vec4f(1.0)), dot(m1, vec4f(1.0)), dot(m2, vec4f(1.0)), dot(m3, vec4f(1.0)));
      var m = m0; var o = vec2i(0);
      if (s4.y > max(s4.x, max(s4.z, s4.w))) { m = m1; o = vec2i(2, 0); }
      else if (s4.z > max(s4.x, s4.w)) { m = m2; o = vec2i(0, 2); }
      else if (s4.w > s4.x) { m = m3; o = vec2i(2, 2); }
      // The covered sample of that quarter nearest the centre.
      let near1 = vec2i(select(1, 0, o.x > 0), select(1, 0, o.y > 0));
      let pick = select(m, m.yxwz, near1.x == 1);
      let q4 = select(pick, pick.zwxy, near1.y == 1);
      var k = vec2i(1, 1);
      if (q4.x > 0.5) { k = vec2i(0, 0); } else if (q4.y > 0.5) { k = vec2i(1, 0); } else if (q4.z > 0.5) { k = vec2i(0, 1); }
      let q = b + o + abs(near1 - k);
      let f = textureLoad(rtaaMove, up2At(q), 0).xy;
      let zq = rtaaLinZ(textureLoad(rtaaDepth, up2At(q), 0));
      if (f.x <= 2.0 && zq <= lin * 1.03 && all(abs(q - p) <= vec2i(1)) && gtInside(gtView(q, zq))) { cls = RTAA_BODY; vel = f; seen = true; gt = gs; }
    }
    if (gt > 0.0 && cover < 15.5) {
      gr = 1.0;
      // Centroid of the coverage points into the body.
      let cx = dot(m0 + m2, vec4f(-1.5, -0.5, -1.5, -0.5)) + dot(m1 + m3, vec4f(0.5, 1.5, 0.5, 1.5));
      let cy = dot(m0 + m1, vec4f(-1.5, -1.5, -0.5, -0.5)) + dot(m2 + m3, vec4f(0.5, 0.5, 1.5, 1.5));
      let n = vec2f(cx, cy) / cover; let l = length(n);
      // For a straight edge the centroid lies about 2 - cover/8 samples out; thin limbs put it nearer the middle.
      let clear = smoothstep(0.35, 0.7, l / max(2.0 - cover / 8.0, 0.25));
      gd = vec2f(-n.y, n.x) / max(l, 1e-4) * clear * up2.gt0.w * up2.inp.zw;
    }
    gtBare = gt == 0.0 && cls == RTAA_WORLD && gs > 0.5 && seen && rtaaU.jit.z < 0.5 && all(abs(i.uv + vel - 0.5) < vec2f(0.5));
  }
`;

/** Rewrites one `let name = expr;` of the resolve as a var that `then` may change where the lane acts. */
function over(s, name, then) {
  const f = s.indexOf('@fragment'), m = new RegExp(`\\b(let|var) ${name} = `).exec(s.slice(f));
  if (!m) throw new Error(`gait: missing ${name}`);
  const i = f + m.index, j = s.indexOf(';', i);
  return `${s.slice(0, i)}var ${name} = ${s.slice(i + m[0].length, j)};\n  if (gt > 0.0) { ${then} }${s.slice(j + 1)}`;
}

/** up2's resolve with this lane's treatment of the walking player. */
export function gait(src) {
  let s = src;
  const i = s.indexOf('struct Up2U {'), j = i < 0 ? -1 : s.indexOf('};', i);
  if (j < 0) throw new Error('gait: unknown resolve');
  const rows = (s.slice(i, j).match(/: vec4f,/g) ?? []).length;
  if (rows < 16 || rows > AT) throw new Error('gait: uniform block has another size');
  let pad = '';
  for (let r = rows; r < AT; r++) pad += `  gtPad${r}: vec4f,\n`;
  s = s.slice(0, j) + pad + ROWS + s.slice(j);
  for (const k of ['let sp = ', 'let vp = ', 'let fam = rtaaFamily(zp);', 'var cls = RTAA_WORLD;', 'var vel = vec2f(0.0); var seen = true;']) if (!s.includes(k)) throw new Error(`gait: missing ${k}`);

  const site = s.includes('  var uk = 0.0;') ? '  var uk = 0.0;' : '  let uv = i.uv + vel;';
  s = swap(s, site, FIND + site);
  s = over(s, 'kw', 'kw = mix(kw, mix(up2.gt0.y, up2.gt0.z, gr), gt);');
  s = swap(s, '  let fx = exp2(-up2.s.x * dx * dx); let fy = exp2(-up2.s.x * dy * dy);',
    '  let fk0 = select(up2.s.x, up2.gt3.x, gt > 0.5 || (gtBare && !keep));\n  let fx = exp2(-fk0 * dx * dx); let fy = exp2(-fk0 * dy * dy);');

  // This frame's share: the wide kernel, sharpened a little inside and smoothed along the outline.
  s = swap(s, '  if (!keep) {\n', `  var gc = vec3f(0.0);
  if (gt > 0.0) {
    let base = select(solo.xyz / solo.w, wide.xyz / wide.w, keep);
    gc = base + (base - mean) * up2.gt2.y * (1.0 - gr) * (1.0 - 0.6 * saturate(dev.x * 9.0));
    if (gr > 0.0) {
      let here = (sp + 0.5) * up2.inp.zw;
      gc = mix(base, (gtCur(here + gd, g) + gtCur(here - gd, g)) * 0.5, up2.gt3.w * select(0.0, 1.0, any(gd != vec2f(0.0))));
    }
    gc = clamp(gc, lo, hi);
  }
  if (!keep) {
    if (gt > 0.5) { return vec4f(rtaaOut(gc, g), rtaaPack(cls, up2.gt3.z, 0.0)); }
    // Scenery the body has just uncovered.
    if (gtBare) { return vec4f(rtaaOut(solo.xyz / solo.w, g), rtaaPack(cls, up2.r.x, 0.0)); }
`);
  s = over(s, 'moving', 'moving = max(moving, gt);');
  s = over(s, 'go', 'go = max(go, gt);');
  s = swap(s, 'up2Cubic = mix(up2.e.x, up2.v.z, slow);', 'up2Cubic = mix(up2.e.x, up2.v.z, slow);\n  if (gt > 0.0) { up2Cubic = mix(up2Cubic, up2.gt3.y, gt); }');
  s = over(s, 'c', 'c = mix(c, gc, gt);');
  s = over(s, 'ext', 'ext = mix(ext, dev * mix(up2.gt1.z, up2.gt1.w, gr), gt); most = mix(most, mix(up2.gt1.x, up2.gt1.y, gr), gt);');
  s = over(s, 'trust', 'trust = mix(trust, mix(1.0, 0.25 + 0.75 * near1 / up2.ratio.w, up2.gt2.x), gt);');
  s = over(s, 'had', 'had = mix(had, age * mix(1.0, 1.0 - up2.gt2.w, saturate(stray - 0.5)), gt);');
  if (s.includes('* RTAA_BOOST * up2.b.x')) s = swap(s, '* RTAA_BOOST * up2.b.x', '* RTAA_BOOST * select(up2.b.x, mix(up2.b.x, up2.gt2.z * (1.0 - gr), gt), gt > 0.0)');
  return swap(s, '@fragment fn fs(', `${CODE}@fragment fn fs(`);
}

/** The lane's switch and state. Returns null when it stays out. */
export function gaitLane(app, live, owner) {
  const state = (owner.gait = { on: false, why: '' });
  let changed = () => {};
  const sw = app.switch('gc-up2-gait', () => { if (L.ready) { sync(); changed(); } });
  const sync = () => { state.on = sw.on; state.why = sw.on ? '' : 'off'; };
  const L = {
    ready: false,
    get on() { return L.ready && sw.on; },
    /** Both resolves rewritten, or the originals when they have another shape. */
    build(full, lean) {
      try { const r = [gait(full), gait(lean)]; L.ready = true; sync(); return r; } catch (e) { state.why = String(e?.message ?? e).slice(0, 200); return [full, lean]; }
    },
    watch(fn) { changed = fn; },
  };
  if (!sw.on && !live) { state.why = 'off'; return null; }
  state.why = 'needs gc-up2';
  return L;
}
