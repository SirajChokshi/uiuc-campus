// Finds each kind of window in the composed lighting shader and writes the code that lights it.
// Every family only fills in a description; one shared path then chooses the light and draws the room.
import { FIXED, SRC } from './r-night-windows-data.js';
import { fl } from './r-night-windows-wgsl.js';
import { HOURS } from './r-night-windows-model.js';
import { BIT, REC } from './r-night-windows-data.js';
import { nightKeep, nightClear, nightRoom } from './r-glass-hours.js';

const has = (w, fn) => new RegExp(`\\bfn ${fn}\\(`).test(w);
const is = (l, v = 'f') => l.map((k) => `${v} == ${k}u`).join(' || ');

/** Reads of the table built by r-night-windows-data.js. */
const table = (D) => /* wgsl */`
fn rnwRow(i: u32) -> vec4f { return bitcast<vec4f>(rnwT[i]); }
fn rnwOpenAt(h: f32) -> f32 { if (h < 0.5) { return 1.0; } let i = u32(h) - 1u; return rnwRow(${D.hoursAt}u + (i >> 2u))[i & 3u]; }
`;

/**
 * Hands the fragment's material to rnwFind through the renderer's own surface code, the one place that knows
 * which material is drawn. With `marked`, materials carry their record in the spare byte of their emission, so
 * surfaces that don't glow cost one test. Returns [source, wgsl], or null.
 */
export function hookDraw(src, D, marked) {
  const at = '  s = surface(s);\n';
  if (!src.includes(at) || !src.includes('let t3 = slRow(m.tex.w);') || !src.includes('let m = slMat(o.id.x);') || !src.includes('fn slTex(')) return null;
  const half = (v) => `pack2x16float(clamp(${v}, vec2f(-60000.0), vec2f(60000.0)))`;
  const keep = `rnwAt = vec4u(o.id.x | ((m.kind & 2048u) << 20u), ${marked ? 'm.emis >> 24u' : '255u'}, ${half('dx')}, ${half('dy')}); rnwRef = m.tex.xw;`;
  const look = `(rnwT[2u + ((i - ${D.first}u) >> 3u)][((i - ${D.first}u) >> 1u) & 3u] >> (((i - ${D.first}u) & 1u) * 16u)) & 0xffffu`;
  // Vectors only: ufast takes scalar privates written outside surface and light for constants.
  const out = src.replace(at, (marked ? `  if (m.emis > 0xffffffu) { ${keep} }\n` : `  ${keep}\n`) + at);
  const fades = D.bits & (1 << 22);
  return [out, /* wgsl */`
var<private> rnwAt: vec4u;
var<private> rnwRef: vec2u;
var<private> rnwSrc: vec4f;   // what the record multiplies, and the record's row
var<private> rnwWas: vec4f;   // emission already shown
${fades ? 'var<private> rnwKeep: vec2f;  // x: share of its own emission a day-only glow keeps\n' : ''}fn rnwFind(s: Surf) {
  let i = rnwAt.x & 0x7fffffffu;
  var rec = ${marked ? 'rnwAt.y' : '0u'};
  if (rnwAt.y == 0u) { return; }
  if (rnwAt.y == 255u) { ${marked ? '' : `if (i < ${D.first}u || i > ${D.last}u) { return; } `}rec = ${look}; }
  if (rec == 0u) { return; }
  let B = rnwT[${D.recAt - FIXED}u + rec * ${FIXED}u]; let how = B.x & 15u;
  var v = vec3f(1.0);
  if (how == 3u) { v = max(s.albedo, vec3f(0.0)); }
  else if (how == 4u) { v = max(s.emis, vec3f(0.0)); }${fades ? `
  else if (how == ${SRC.fade}u) { rnwKeep = vec2f(1.0 - saturate(bitcast<f32>(rnwT[${D.liveAt - 1}u + rec].x)), 1.0); return; } // glow kept only by day` : ''}
  else if (how != 0u) {
    let t = slRow(select(rnwRef.y, rnwRef.x, how == 1u));
    v = vec3f(0.0); // dark until the mask has arrived
    if (t.x != SL_NONE) {
      v = slTex(t, rnwAt.x > 0x7fffffffu, s.uv, unpack2x16float(rnwAt.z), unpack2x16float(rnwAt.w)).rgb;
      if (how != 5u) { v = slLin(v); }
    }
  }
  rnwSrc = vec4f(v, f32(rec));
  rnwWas = vec4f(max(s.emis, vec3f(0.0)) * bitcast<f32>(B.y), 0.0);
}
`];
}

const signs = (D, busy) => {
  const bit = (b, code) => (D.bits & b ? code : '');
  return /* wgsl */`
/** Emission of the material found for this fragment. Its colour for the hour comes ready from the table. */
fn rnwSign(s: Surf) -> vec4f {
  let n = u32(rnwSrc.w) - 1u; let rec = ${D.recAt}u + n * ${FIXED}u;
  let A = rnwRow(${D.liveAt}u + n); let B = rnwT[rec];
  var v = rnwSrc.rgb;
  ${bit(1 << 20, `if ((B.x & 15u) == 5u) {
    // Far shells: r glow in the evening, b glow left late at night, both square roots.
    let g = mix(v.b, v.r, saturate((${busy} - 0.45) / 0.55)); v = vec3f(g * g);
  }`)}
  ${bit(BIT.back, `if ((B.x & ${BIT.back}u) != 0u) {
    // Lettering glows fully, the backing only partly.
    let bk = rnwRow(rec + 1u);
    let span = 0.03 + (max(bk.x, max(bk.y, bk.z)) + min(bk.x, min(bk.y, bk.z))) * 0.12;
    v *= mix(bk.w, 1.0, smoothstep(span * 0.4, span * 1.5 + 0.04, length(v - bk.xyz)));
  }`)}
  var c = A.rgb * v;
  ${bit(1 << 21, `let ph = bitcast<f32>(B.z);
  if (ph > 0.5) {
    let t = rEnvTime() + ph * 13.0;
    c *= mix(1.0, mix(0.35, 1.0, step(0.35, fract(sin(floor(t * 13.0)) * 4375.85))), smoothstep(0.97, 0.99, sin(t * 0.45)));
  }`)}
  ${bit(BIT.flats, `if ((B.x & ${BIT.flats}u) != 0u) {
    // Flats behind glass with no schedule of their own: some lit, some dark, warm.
    let q = floor(s.pos / vec3f(5.0, 3.4, 5.0)); let r = shHash(q.xz + q.y * 13.1);
    c *= mix(vec3f(1.0, 0.62, 0.32), vec3f(1.0, 0.8, 0.58), r.y) * mix(0.06, mix(0.6, 1.2, r.z), rnwUnder(r.x, 0.45 * ${busy}));
  }`)}
  ${bit(BIT.bay, `if ((B.x & ${BIT.bay}u) != 0u) {
    // A garage deck: pools under its fittings and a column now and then, easing to the far level with distance.
    // Laid out in world metres, since these materials scale their uv.
    let rel = s.pos - shU.eye.xyz; let dist = length(rel); let N = normalize(s.n); let T = shTangent(N);
    let flat_ = abs(N.y) > 0.7;
    let x = select(dot(s.pos, T) + dot(rel, T) / max(abs(dot(rel, N)), dist * 0.2) * 4.0, s.pos.x + s.pos.z, flat_);
    let o = (fract(x / 7.2) - 0.5) * 7.2;
    let post = smoothstep(0.25, 0.4, abs(fract(x / 9.0 + 0.3) - 0.5) * 9.0);
    let near = (0.7 + 1.0 / (o * o * 0.6 + 1.0)) * mix(0.6, 1.03, post) * select(1.0, 0.85, flat_);
    let far = smoothstep(40.0, 160.0, dist);
    var k = near;
    ${bit(BIT.styled, `// Mesh screens let light through evenly.
    if ((B.x & ${BIT.styled}u) != 0u && s.extra > 0u && f32(s.extra) <= shU.giSize.w) { if ((u32(max(-shStyle(s.extra - 1u, 3u).w, 0.0) + 0.5) & 7u) == 3u) { k = 1.0; } }`)}
    c *= mix(vec3f(k), rnwRow(rec + 1u).rgb, far);
  }`)}
  let top = max(c.r, max(c.g, c.b));
  if (A.w > 0.0 && top > A.w) { let o = top / A.w - 1.0; c *= A.w * (1.0 + o / (1.0 + o)) / top; }
  return vec4f(max(c - rnwWas.rgb, vec3f(0.0)), select(0.0, 1.0, (B.x & ${BIT.cover}u) != 0u));
}
`;
};

/** Windows of shops and landmarks (97, 98), read from shops' table. */
const shopFill = (K, D, S, busy, eve) => /* wgsl */`
  } else if (f == 97u || f == 98u) {
    if (s.extra >= ${S.rooms}u) { return base; }
    let at = ${S.base}u + s.extra * 8u;
    var G: array<vec4f, 5>;
    for (var j = 0u; j < ${S.photo ? 5 : 3}u; j++) { G[j] = shopsTab(at + ((0x76310u >> (j * 4u)) & 15u)); }
    let O = G[2]; let seed = G[1].x;
    let upper = f == 98u;
    w.uv = s.uv; w.mid = (O.xy + O.zw) * 0.5; w.hs = max((O.zw - O.xy) * 0.5, vec2f(0.1));
    w.cell = vec2f(1e5); w.seed = seed;
    var R = vec4f(-1.0, -1.0, 0.0, 0.0); var bits = 0u;
    ${D.rooms ? `if (s.extra < ${D.nRooms}u) {
      let q4 = rnwT[${D.roomAt}u + (s.extra >> 1u)]; let q = select(q4.xy, q4.zw, (s.extra & 1u) != 0u);
      R = vec4f((vec2f(f32(q.x & 2047u), f32((q.x >> 11u) & 2047u)) - 1.0) * vec2f(${fl(2 / 2046)}, ${fl(4 / 2046)}), f32(q.x >> 22u), 0.0); bits = q.y;
    }` : ''}
    let flags = bits >> 24u;
    let fixed = (flags & 5u) != 0u;
    let hero = R.x >= 0.0 || (upper && R.y < 0.0 && R.z < 0.5);
    let h1 = shHash(vec2f(seed, 3.7));
    w.r = h1;
    let own = unpack4x8unorm(bits).rgb * 2.0;
    let power = select(R.y, 1.0, R.y < 0.0);
    var open = rnwOpenAt(R.z);
    if (hero) {
      // Landmarks light a fixed share of their windows and put some out after midnight.
      w.kind = 1u;
      let left = select(${busy}, 1.0, fixed);
      let th = select(seed / (997.0 * ${fl(0.3 * K.busy)}), R.x, R.x >= 0.0);
      let v = fract(th * 27.5 + 0.37);
      var wake = smoothstep(v * 0.45 + 0.2, v * 0.45 + 0.32, dusk);
      if (fixed) { wake = smoothstep(0.15, 0.8, dusk); }
      if ((flags & 4u) != 0u) { wake = smoothstep(0.0, 0.3, dusk); }
      var bulb = mix(mix(vec3f(1.0, 0.52, 0.22), vec3f(1.0, 0.7, 0.42), saturate(v * 1.3)), vec3f(1.0, 0.93, 0.84), step(0.9, v));
      if ((flags & 2u) != 0u) { bulb = own * shLum(bulb); }
      let on = select(rnwUnder(th, left), 1.0, th <= 0.0) * wake * mix(0.2, 1.0, open);
      w.col = bulb * (on * power * select(mix(0.7, 1.25, h1.y), 1.0, fixed) * ${fl(K.upper)});
      w.mean = select(vec3f(1.0, 0.64, 0.36) * (${fl(0.29 * K.busy * K.upper)} * left * smoothstep(0.2, 0.75, dusk)), w.col, fixed);
    } else {
      // Shopfronts follow opening hours and stay faintly lit after closing.
      w.kind = 2u;
      let kind = min(u32(G[0].w), 9u);
      if (R.y < 0.0 && R.z < 0.5) {
        let H = RNW_HOURS[kind];
        let close = mix(H.y, H.z, h1.z);
        open = max(1.0 - smoothstep(close - 0.03, close + 0.03, ${eve}), smoothstep(H.x + 23.97, H.x + 24.03, ${eve}));
      }
      let level = mix(${fl(K.closed)}, 1.0, open) * (0.75 + 0.25 * fract(h1.x * 7.1)) * smoothstep(0.05 + h1.x * 0.15, 0.45 + h1.x * 0.15, dusk);
      var tint = mix(vec3f(1.0, 0.85, 0.7), vec3f(1.0, 0.66, 0.38), 0.5 + 0.3 * h1.y);
      if ((flags & 2u) != 0u) { tint *= mix(vec3f(1.0), own, 0.5); }
      w.col = tint * (level * power * ${fl(K.shop)});
      w.mean = w.col;
    }
    ${S.photo ? 'w.fit = G[3]; w.fitY = G[4];' : ''}
`;

const photo = /* wgsl */`
        if (w.fit.x > 0.5) {
          var Q: ShopsRoom; Q.fit = vec4f(w.fit.xyz, 1.0); Q.fitY = w.fitY; Q.open = vec4f(w.mid - w.hs, w.mid + w.hs);
          let avg = max(shLum(shopsTab((u32(w.fit.x) - 1u) * 2u + 1u).rgb), 0.02);
          let p = shopsPhoto(Q, vec3f(w.uv, 0.0), normalize(vec3f(d.xy, max(d.z, 0.05))), vec3f(0.0), vec3f(0.0), shU.eye.w / sqrt(max(d.z, 0.15))) / ($SCALE * avg);
          room = p / (1.0 + shLum(p) * 0.2);
        } else`;

/**
 * Links the window code into the composed shader `w`. Returns { code, found }.
 * The final hook calls rnwFinal(s, base). `src`, when given, replaces the renderer's source.
 */
export function link(w, K, low, D) {
  const found = [];
  const busy = `${D.at(2)}.y`, eve = `${D.at(2)}.z`;
  const row = has(w, 'facadeRow') ? 'facadeRow' : has(w, 'shopsFacadeRow') ? 'shopsFacadeRow' : null;
  const rows = row === 'shopsFacadeRow' ? /s0\.extra >= (\d+)u/.exec(w)?.[1] : /\|\| r >= (\d+)u\)/.exec(w)?.[1];
  let S = null;
  const base = /fn shopsRoomOf\([^)]*\)[^{]*\{\s*let at = (\d+)u \+ \w+ \* 8u;/.exec(w)?.[1];
  if (base && has(w, 'shopsTab')) {
    const scale = /fn shopsPhoto\([\s\S]*?return c \* ([\d.]+);/.exec(w)?.[1];
    S = { base, rooms: /s\.extra >= (\d+)u/.exec(w)?.[1] ?? D.shopRooms ?? 0, photo: !low && !!scale && /fn shopsPhoto\(\w+: ShopsRoom, \w+: vec3f, \w+: vec3f, \w+: vec3f, \w+: vec3f, \w+: f32\)/.test(w), scale: fl((+scale || 0.27) * 0.75) };
    if (!+S.rooms) S = null;
  }
  if (row) found.push('facade');
  // Windows r-dayfront adds, whose rows follow facade's.
  const added = row === 'facadeRow' && rows ? /const RGL_ADDED = (\d+)u;/.exec(w)?.[1] : null;
  if (S) found.push('shops');
  const glass = [1, 4, ...(row ? [33] : []), ...(added ? [34] : []), ...(S ? [97, 98] : [])];
  const mats = D.hook ? D.fams : [];
  const reach = (k) => fl(K.reach * k);
  const walls = is(glass.filter((k) => k < 97));

  let code = table(D) + (D.hook ? D.hook + signs(D, busy) : '');
  if (S) code += `const RNW_HOURS = array<vec3f, 10>(${HOURS.map((h) => `vec3f(${h.map(fl).join(', ')})`).join(', ')});\n`;
  code += /* wgsl */`
/** Clear glass over modelled rooms. Its daytime balance hides most of the room; after dark the room shows. */
fn rnwClear(s0: Surf) -> Surf {
  var s = s0;
    let u = 1.0 - abs(dot(normalize(s.pos - shU.eye.xyz), normalize(s.n))); let u2 = u * u;
    let k = smoothstep(0.1, 0.7, rnwDusk());
    let a0 = max(s.alpha, 0.02); let a = mix(a0, min(a0, 0.12 + 0.5 * u2 * u2), k);
    let m = s.emis * a0;
    s.emis = max(mix(m, ${nightClear(w, 'm / (1.0 + shLum(m) * 10.0) * 0.4')}, k) / a, vec3f(2e-4));
    s.alpha = a;
  return s;
}

// r-mat-wdeck's guard() hooks this exact signature to skip traced parking decks; keep all night glow and dimming of those inside.
fn rnwFinal(s: Surf, base: vec3f) -> vec3f {
  let f = s.family & 255u;
  let dusk = rnwDusk();
  let rel = s.pos - shU.eye.xyz; let dist = max(length(rel), 1e-3);
  var o = vec4f(0.0);
  ${mats.length ? `if (${is(mats)}) {
    if (rnwSrc.w < 0.5) { return base; }
    o = rnwSign(s);
  } else ` : ''}if (${is(glass)}) {
    // Glass keeps a nearly flat normal, steadier than one from screen derivatives.
    let V = rel / dist; let N = normalize(select(s.n, shGeo, f == 1u)); let T = shTangent(N);
    let cosv = abs(dot(V, N));
    let px = max(dist * shU.eye.w / sqrt(max(cosv, 0.1)), 1e-4);
    let d = vec3f(dot(V, T), V.y, max(cosv, 0.08));

    // ---- each family describes its window
    var w: RnwWin;
    w.uv = s.uv; w.grp = 1.0; w.clear = saturate(s.metal);
    var styled = false;
    if (f == 1u) {
      if (s.param == 0u || (s.metal <= 0.0 && ((s.param >> 24u) & 7u) != 6u)) { return base; }
      w.cell = max(vec2f(f32(s.param & 255u), f32((s.param >> 8u) & 255u)) * 0.1, vec2f(0.5));
      w.hs = max(vec2f(f32((s.param >> 16u) & 15u), f32((s.param >> 20u) & 15u)) / 15.0 * w.cell, vec2f(0.2)) * 0.5;
      w.mid = w.cell * 0.5; w.shape = (s.param >> 24u) & 7u; w.clear = -1.0;
      // Most of a wall lies above or below its windows.
      if (px < 0.075 && abs(fract(s.uv.y / w.cell.y) * w.cell.y - w.mid.y) > w.hs.y + w.cell.y / 60.0 + 0.01 + px) { return base; }
      w.seed = f32(s.extra) * 0.37; w.lit = 0.4; w.recess = 0.2; w.k = select(0u, 1u, w.cell.y < 3.4);
      styled = s.extra > 0u && f32(s.extra) <= shU.giSize.w;
    } else if (f == 4u) {
      if (s.alpha < 0.99 || abs(N.y) >= 0.7 || s.metal <= 0.0) { return base; }
      w.cell = vec2f(3.2, 3.6); w.hs = w.cell * 0.5; w.mid = w.hs; w.seed = 17.0; w.lit = 0.4;
      if (all(s.uv == vec2f(0.0))) { w.uv = vec2f(dot(s.pos, T), s.pos.y); }
      styled = s.extra > 0u && f32(s.extra) <= shU.giSize.w;
    ${row ? `} else if (f == 33u${added ? ' || f == 34u' : ''}) {
      ${added ? `let at = s.extra + select(0u, ${added}u, f == 34u);` : ''}
      ${rows ? `if (${added ? 'at' : 's.extra'} >= ${rows}u) { return base; }` : ''}
      var G: array<vec4f, 5>;
      for (var j = 0u; j < 5u; j++) { G[j] = ${row}(${added ? 'at' : 's.extra'}, (0x64310u >> (j * 4u)) & 15u); }
      let A = G[0]; let K = G[3]; let X = G[4];
      w.lit = select(X.y, 0.0, (u32(X.x + 0.5) & 4u) != 0u); // flag 4: plain glass the game leaves dark
      w.lift = X.z;
      w.cell = max(A.xy, vec2f(0.3)); w.hs = max(A.zw, vec2f(0.1)) * 0.5;
      w.mid = vec2f(w.cell.x * 0.5, G[1].x + w.hs.y);
      w.grp = clamp(G[2].w, 1.0, 8.0);
      w.shape = clamp(u32(K.x + 0.5), 1u, 8u) - 1u; w.seed = K.z; w.k = u32(clamp(round(K.w), 0.0, 3.0));` : ''}
    ${S ? shopFill(K, D, S, busy, eve) : ''}
    } else { return base; }

    var game = vec2f(1.0); var drop = 0.0; var fill = 0u;
    if ((f == 1u || f == 4u) && styled) {
      // Read in one loop, so that the lookup is compiled once.
      var G: array<vec4f, 7>;
      for (var j = 0u; j < 7u; j++) { G[j] = shStyle(s.extra - 1u, (0x7654310u >> (j * 4u)) & 15u); }
      let a = G[0]; let b = G[1]; let c = G[3]; let bay = G[6].w;
      w.seed = c.x; w.lit = c.y; w.k = u32(clamp(round(c.z), 0.0, 3.0)); w.lift = G[5].w;
      w.grp = clamp(round(G[4].w), 1.0, 8.0);
      if (f == 1u) {
        w.recess = clamp(b.y, 0.0, 0.8);
        drop = (a.w + a.z * 0.5 - a.x * 0.5) * w.cell.y / max(a.x, 0.5);
        if (bay > 0.05 && a.x > 0.5) { game = vec2f(bay / ceil(bay / 25.5), a.x) / w.cell; }
        if (bay > 0.05 && a.x > 0.05 && a.y > 0.0 && a.z > 0.0) {
          let runs = (w.shape == 3u || w.shape == 4u) && w.lift > -1.5;
          let own = vec2f(select(min(a.y, bay), bay, runs) / bay, min(a.z / a.x, 1.0)) * w.cell;
          let was = w.hs * 2.0;
          let grouped = w.grp > 1.0 && !runs;
          let gaps = select(0.0, 0.24 * w.grp / ceil(bay / 25.5), grouped);
          let near = abs(own - was - vec2f(select(0.0, 0.24 * w.grp, grouped), 0.0)) <= w.cell / 30.0 + vec2f(0.01 + gaps, 0.01);
          w.hs = select(was, max(max(own, vec2f(0.2)) - vec2f(select(0.0, 0.24 * w.grp, grouped), 0.0), vec2f(0.1)), near) * 0.5;
        }
        if (w.shape == 6u) {
          // A negative frame width says what fills a deck opening.
          let fw = G[2].w;
          if (fw < -0.5) { let code = u32(-fw + 0.5) % 64u; fill = max(select(code % 8u, code / 8u, code >= 8u && s.uv.y < w.cell.y), 1u); }
        }
      } else if (bay > 0.05 && a.x > 0.5 && a.y > 0.1 && a.z > 0.1) {
        w.cell = vec2f(bay, a.x); w.hs = a.yz * 0.5; w.mid = vec2f(bay * 0.5, a.w + w.hs.y);
        w.shape = u32(clamp(round(b.x) - 1.0, 0.0, 7.0));
      }
    }

    // ---- one layout for every window
    let painted = f == 1u;
    let deck = painted && w.shape == 6u;
    if (${walls}) {
      w.cont = (w.shape == 3u || w.shape == 4u) && w.lift > -1.5;
      w.coat = select(0.0, 1.0, w.shape == 4u);
      if (painted && w.grp > 1.0 && !w.cont) { w.hs.x = min(w.hs.x + 0.12 * w.grp, w.cell.x * 0.5); }
    }
    let id = floor(w.uv / w.cell);
    var c = w.uv - id * w.cell - w.mid;
    let whole = w.hs;
    if ((${walls}) && w.grp > 1.0 && !w.cont) {
      let gw = w.hs.x * 2.0 / w.grp; let gx = c.x + w.hs.x;
      c.x = gx - (clamp(floor(gx / gw), 0.0, w.grp - 1.0) + 0.5) * gw; w.hs.x = max(gw * 0.5 - 0.12, 0.05);
    }
    let cw = w.cell.x * max(1.0, floor(select(3.4, vec4f(6.0, 4.5, 8.0, 8.0)[w.k], w.cont) / w.cell.x + 0.5));
    let size = min(select(w.hs.x, cw * 0.5, w.cont), w.hs.y) * 2.0;
    let far = select(smoothstep(0.25, 0.7, px / max(size, 0.3)), 0.0, w.kind == 2u);
    var clear = w.clear;
    if (painted) {
      let avg = select(whole.x * 2.0 / w.cell.x, 1.0, w.cont) * whole.y * 2.0 / w.cell.y;
      let run = vec2f(select(0.0, 100.0, w.cont), 0.0);
      let p = c + d.xy / d.z * w.recess;
      let e = max(abs(c), abs(p)) - w.hs - run;
      clear = saturate(0.5 - max(e.x, e.y) / (px * 1.5));
      // The wall's own shading left glass metallic, with its outline and bars.
      if (!deck) { clear = saturate(s.metal) * saturate(0.5 - (max(e.x, e.y) - px * 2.0) / px); }
      clear = mix(clear, avg * 0.8, far);
      c = p;
    }
    if (clear <= 0.01) { return base; }
    c = clamp(c, -w.hs - vec2f(select(0.0, 100.0, w.cont), 0.0), w.hs + vec2f(select(0.0, 100.0, w.cont), 0.0));

    // ---- one choice of light
    var col = w.col; var mean = w.mean; var shows = 1.0;
    if (deck) {
      // Garage decks stay lit all night, with pools under their fittings.
      let x = (fract((w.uv.x + d.x / d.z * 5.0) / 7.2) - 0.5) * 7.2;
      let v = select(select(0.0, 0.04, fill == 3u), (0.045 + 0.06 / (x * x * 0.6 + 1.0)) * select(1.0, 0.4, fill == 2u), fill <= 2u);
      col = vec3f(1.0, 0.9, 0.76) * (v * ${fl(K.deck)} * smoothstep(0.15, 0.6, dusk)); mean = col; shows = 0.0;
    } else if (${walls}) {
      let share = saturate(w.lit * ${D.at(1)}[w.k] * ${fl(K.busy)});
      mean = vec3f(1.0, 0.72, 0.48) * (share * (select(${fl(K.shown)}, 0.75, w.k >= 2u) * 0.72 + ${fl(K.dim / 2)}) * smoothstep(0.05, 0.6, dusk) * ${fl(K.room)});
      if (far < 1.0 && share > 0.0) {
        // Back to the game's uv, which the baker scaled and shifted.
        let g = (w.uv + vec2f(0.0, drop)) * game; let gc = w.cell * game;
        let rw = gc.x * max(1.0, floor(select(3.4, vec4f(6.0, 4.5, 8.0, 8.0)[w.k], w.cont) / gc.x + 0.5));
        var rid = floor(g / vec2f(rw, gc.y)); var seed = w.seed;
        if (w.lift > 0.01) {
          // Lone panels share one seed across the city, so tell them apart by where they stand.
          let at = floor((s.pos.xz - T.xz * g.x) / 6.0);
          seed += at.x * 7.13 + at.y * 3.71;
          if (w.lit < 0.8 && w.k < 2u) { rid.y += floor((s.pos.y - g.y + 0.1371) / 2.4) * 2.0; }
        }
        if (w.cont) { c.x = g.x - (rid.x + 0.5) * rw; w.hs.x = rw * 0.5; }
        let L = rnwLamp(&w, rid, seed);
        col = L.rgb; shows = L.w;
      }
    }

    // ---- one interior
    if (far < 1.0 && col.r + col.g + col.b > 0.0 && !deck) {
      let u = saturate(c / (w.hs * 2.0) + 0.5);
      let soft = rnwSoft(u, w.r, clamp(w.hs.x / w.hs.y, 0.8, 1.8));
      ${nightRoom(w)}var room = vec3f(1.0);
      ${low ? '' : `let reach = select(${reach(1)}, ${reach(2)}, w.kind == 2u);
      let near = (1.0 - smoothstep(reach * 0.7, reach, dist)) * (1.0 - smoothstep(0.06, 0.14, px / clamp(size, 0.5, 3.0))) * shows;
      if (near > 0.0) {
        ${S ? photo.trim().replace('$SCALE', S.scale) : ''} { room = vec3f(rnwRoom(c, w.hs, d.xy / max(d.z, 0.25), w.r, px * 1.5)); }
        // Blinds drawn partway down.
        let b = fract(w.r.y * 5.17 + w.r.z);
        if (w.kind != 2u && b < 0.4) { room = mix(room, vec3f(0.95, 0.9, 0.82), saturate((u.y - 1.0 + b * 2.2) * w.hs.y * 2.0 / px)); }
        room = mix(vec3f(1.0), room, near);
      }`}
      let e = min(w.hs.x - abs(c.x), w.hs.y - abs(c.y));
      // The game's full falloff, so that the far side of a room stays dark.
      let fall = select(select(soft, mix(1.0, soft, 0.3), w.kind == 1u), mix(0.8, 1.15, u.y), w.kind == 2u);
      col *= room * (fall * mix(0.75, 1.05, smoothstep(0.0, max(px * 2.0, 0.25), e)));
    }
    let g1 = 1.0 - cosv; let g2 = g1 * g1;
    let pass_ = select(mix(0.95, 0.62, w.coat) * (1.0 - 0.5 * min(g2 * g2 * 1.3, 1.0)), 1.0, deck);
    col = mix(col, mean, far) * (pass_ * clear);
    let v = shLum(col) / ${fl(K.shop * 3.5)};
    o = vec4f(col * inverseSqrt(1.0 + v * v), clear);
  }
  if (o.r + o.g + o.b > 0.0) { rnEmit(o.rgb * (shThrough(rel, dist) * ${D.at(2)}.w)); }
  // What the glass showed by day gives way.
  return base * mix(1.0, ${nightKeep(w, fl(K.keep))}, o.w * smoothstep(0.1, 0.8, dusk));
}
`;
  // Beside the renderer's call to surface: generated fast shaders never draw these materials and refuse state
  // passed from surface to lighting, and a surface hook would cost walks their shortcut.
  const call = '  s = surface(s);\n';
  const clear = '  if ((s.family & 255u) == 99u && rnOn()) { s = rnwClear(s); }\n';
  const find = mats.length ? `  if ((${is(mats, '(s.family & 255u)')}) && rnOn()) { rnwFind(s); }\n` : '';
  // Day-only glow leaves before lighting, so that air and everything after it see the surface without it.
  const fade = mats.length && D.bits & (1 << 22) ? '  if (rnwKeep.y > 0.0) { s.emis *= rnwKeep.x; }\n' : '';
  return { code: w + (has(w, 'shRow') ? qfarNight(code) : code), src: D.src.replace(call, find + call + fade + clear), found };
}

/** Lit windows at night follow the exact sizes of qfar. */
export function qfarNight(code) {
  const early = /if \(px < 0\.075 && abs\(fract\(s\.uv\.y \/ w\.cell\.y\) \* w\.cell\.y - w\.mid\.y\) > w\.hs\.y \+ (w\.cell\.y \/ 60\.0 \+ 0\.01 \+ )?px\) \{ return base; \}/;
  const game = '        if (bay > 0.05 && a.x > 0.5) { game = vec2f(bay / ceil(bay / 25.5), a.x) / w.cell; }\n';
  if (!early.test(code) || !code.includes(game)) return code;
  // Where another fix already sized these windows, this one goes after it.
  const other = '        if (bay > 0.05 && a.x > 0.05 && a.y > 0.0 && a.z > 0.0) {\n', i = code.indexOf(game) + game.length;
  const end = code.startsWith(other, i) ? code.indexOf('\n        }\n', i) : -1;
  const at = end < 0 ? game : code.slice(i - game.length, end + 11);
  const hit = /if \((.+?)\) \{\n\s*w\.cont = /.exec(code);
  if (!hit) return code;
  return code.replace(early, (_, more = '') => `if (px < 0.075 && abs(fract(s.uv.y / w.cell.y) * w.cell.y - w.mid.y) > w.hs.y + ${more}px + 0.04 * w.cell.y) { return base; }`)
    .replace(at, () => `${at}        if (bay > 0.05 && a.x > 0.5 && a.y > 0.1 && a.z > 0.1 && abs(game.x - 1.0) < 0.25 * game.x + 0.06 / w.cell.x && abs(game.y - 1.0) < 0.25 * game.y + 0.06 / w.cell.y) {
          let parts = ceil(bay / 25.5); let cont = (w.shape == 3u || w.shape == 4u) && w.lift > -1.5;
          let ww = min(a.y, bay) / parts / game.x;
          let cut = select(0.0, 0.12 * w.grp, (${hit[1]}) && w.grp > 1.0);
          w.hs = vec2f(select(max(ww * 0.5 - cut, 0.05), w.cell.x * 0.5, cont), min(a.z, a.x) / game.y * 0.5);
        }\n`);
}
