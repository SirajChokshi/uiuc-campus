// Glass at other hours and in weather. Glass balances are tuned for 15:45 clear. This module tells any balance what
// the light is now and makes today's glass follow it. No data and no bindings. ?rglass=0 restores the old path;
// ?rglh=0 turns off only this module and ?rglh=held:0.2,f0:0.15 tunes HOURS.
//
// WGSL interface, present in every composed lighting shader that holds glass while r-env runs.
//   fn rglHrOn() -> bool       false at 15:45 clear. Every term then has its home value, given in brackets.
//   fn rglHrNow() -> RglHr     all terms in one struct. Each is also a function, such as rglHrLevel() or rglHrNight().
//     level     [1] overall light against 15:45: 0.67 at 8:00, 0.54 at 17:54, 0.52 overcast, 0.41 rain, 0.15 at night
//     sun       [1] direct sunlight against 15:45, 0 after sunset
//     sky       [1] sky light against 15:45
//     day       [1] daylight share 0..1, lowered by cloud
//     night     [0] night share 0..1, from sunset to dusk as in the game's glazing
//     lamps     [0] 0..1 how far street lamps are on
//     golden    [0] 0..1 low warm sun
//     moved     [0] 0..1 how far the sun has left its baked place
//     overcast  [0] 0..1 closed cloud
//     wet       [0] 0..1 wet surfaces
//     rain      [0] 0..1 falling rain
//     fog       [0] 0..1 fog
//     inside    [1] gain on an interior authored at a fixed 15:45 level
//     mirror    [1] gain on dim mirrored light of facade glass
//   fn rglHrSunVis(baked: f32, now: f32) -> f32
//       Sunlight on a pane, from a value baked for 15:45 and one found for the current sun.
//   fn rglHrDark(rad: vec3f, inside: vec3f, cosv: f32, f0: f32) -> vec3f
//       What glass gives off at full night, before r-night adds the lamps of lit rooms. `inside` is already scaled.
//   fn rglHrSheen(up: f32, F: f32) -> vec3f   faint sheen of sky on glass at dusk, weaker at full night
//   fn rglHrDusk(m: vec3f, rad: vec3f) -> vec3f
//       Mirrored light m (rad times reflectance) at night: dim surroundings held low, warm lamps and lit windows passed.
// JS: hoursAt(ctx.shared.rEnv) gives the same terms. A pass of your own appends hoursWGSL(E) to E.wgsl.
//
// One path per kind of glass:
// - r-glass-balance.js offers the hooks rglNight, rglIn and rglDark, which joinHours fills in. Its
//   mirror already follows the sky by day.
// - Any other balance behind reflShop, reflShopClear and reflShopAt runs in 15:45 units: mirrored light, and each
//   read of shU.amb, shU.light, shEnv, shIrr, shSkyFill and giIrradiance in the functions it calls, is divided by
//   `level`, the interior it gets is scaled to match, and its result is multiplied by `level` again. After dark the
//   result gives way to rglHrDark. Callers must call reflShopAt first, as shops does.
// - reflGShade keeps its own response by day. At night its interior goes and dim mirrored light is held down.
// A balance that follows the hours itself declares `const RGL_HR_OWN_SHOP = true;` and is left alone. It then gets
// scene radiance and the unscaled interior, and r-night no longer dims its output. `const RGL_HR_OWN_FACADE = true;`
// does the same for reflGShade.

const fl = (x) => { const s = String(+(+x).toPrecision(5)); return /[.e]/.test(s) ? s : s + '.0'; };
const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const sat = (x) => Math.min(1, Math.max(0, x));
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t); };

export const HOURS = {
  /** Share of sky light in `level`, as r-tod mixes its volume, the most a higher sun adds, and the range of `level`. */
  mix: 0.55, high: 1.1, range: [0.15, 1.1],
  /** rEnv night over which glass turns to its night response. */
  dusk: [0.12, 0.6],
  /** Share of an interior's light that is lamplight and holds while daylight falls. */
  held: 0.1,
  /** What is left of interiors at night, with r-night lighting windows and without it. */
  left: 0.08, alone: 0.25,
  /** Share of the interior a wet pane hides. */
  wet: 0.1,
  /**
   * Glass at night: face-on reflectance of shop, upper and clear glass and the most it reaches. Dim surroundings keep
   * `dimmed` of that and roll off toward `calm`. Once the sun is well down (`late`, sines of its height), warm light
   * above `glow` (red less half the blue) is taken for lamps and lit windows, gets `lift` and rolls off toward `top`.
   */
  f0: 0.12, f0Up: 0.14, f0Clear: 0.1, most: 0.5, top: 0.08, glow: [0.02, 0.1], late: [-0.1, -0.18], dimmed: 0.1, calm: 0.004, lift: 1.0,
  /** Gain on dim mirrored light of facade glass at night, where that rolls off, and what is left of its interiors. */
  mirror: 0.25, wallCalm: 0.02, wall: 0.08,
  /**
   * At dusk unlit glass keeps a faint sheen of sky, as a share of the sky's light, and `hint` times more of its room.
   * `sheenNight` of that is left at full night and `sheenShop` on storefronts.
   */
  sheen: 0.035, hint: 1.5, sheenNight: 0.2, sheenShop: 0.3,
  /** Lit added windows: strength of curtains and blinds in their light, and gain on that light. */
  room: 1.0, roomGain: 1.0,
  /** Share of the drop in level that shop glass follows under cloud. */
  cloud: 0.6,
  /** Share of the drop in level that interiors behind r-glass-balance.js follow. */
  follow: 0.5,
  /**
   * The older shop balance, which defines reflShopEase, lifts dim light. Under a low sun, shop glass seen head-on
   * keeps `face` of its light, reached at `dim` per unit lost.
   */
  dim: 2.5, face: 0.7,
  /** Metres over which the shadow map gives way to an estimate for far glass. */
  reach: [350, 500],
};

const asked = (Q, k) => {
  const v = Q?.get?.(k);
  if (v != null) return v;
  // Inside the game the engine gets only ?eng=..., so the page's own options count too.
  const page = new URLSearchParams(globalThis.location?.search ?? '');
  return page.get(k) ?? new URLSearchParams(page.get('eng') ?? '').get(k);
};
/** Whether the hours path is on. */
export const hoursOn = (Q) => asked(Q, 'rglass') !== '0' && asked(Q, 'rglh') !== '0';

const HOME = { level: 1, sun: 1, sky: 1, day: 1, night: 0, lamps: 0, golden: 0, moved: 0, overcast: 0, wet: 0, rain: 0, fog: 0, inside: 1, mirror: 1 };
const NAMES = Object.keys(HOME);

/** The terms for rEnv state E. `lit`: whether r-night lights windows after dark. */
export function hoursAt(E, lit = true, K = HOURS) {
  if (!E?.live) return { on: false, ...HOME };
  const h = E.home.dir, d = E.keyDir, y = E.sunDir[1];
  const sky = lum(E.skyGain), key = lum(E.keyGain);
  const level = Math.min(K.range[1], Math.max(K.range[0], K.mix * sky + (1 - K.mix) * key * Math.min(Math.max(y, 0) / h[1], K.high)));
  const night = smooth(K.dusk[0], K.dusk[1], E.night);
  return {
    on: true, level, sun: key * smooth(-0.02, 0.04, y), sky, day: E.daylight, night, lamps: E.lamps, golden: E.golden,
    moved: 1 - smooth(0.94, 0.9995, d[0] * h[0] + d[1] * h[1] + d[2] * h[2]),
    overcast: E.deck, wet: E.wet, rain: E.rain, fog: E.fog,
    inside: mix(mix(level, 1, K.held), lit ? K.left : K.alone, night) * (1 - K.wet * E.wet),
    mirror: mix(1, K.mirror, night),
  };
}

const insideOf = (k, n, lit, K) => `mix(mix(${k}, 1.0, ${fl(K.held)}), ${fl(lit ? K.left : K.alone)}, ${n}) * (1.0 - ${fl(K.wet)} * rglHrWet())`;

/** The interface in WGSL. Needs rEnv's accessors, shU and shLum. Without E every term stays at home. */
export function hoursWGSL(E, lit = true, K = HOURS) {
  const cap = (n) => 'rglHr' + n[0].toUpperCase() + n.slice(1);
  const tail = `struct RglHr { ${NAMES.map((n) => `${n}: f32`).join(', ')} };
fn rglHrNow() -> RglHr { return RglHr(${NAMES.map((n) => `${cap(n)}()`).join(', ')}); }
fn rglHrSunVis(baked: f32, now: f32) -> f32 { return mix(baked, now, rglHrMoved()); }
fn rglHrLit(c: vec3f, lit: vec3f, rad: vec3f, calm: f32) -> vec3f {
  let l = lit * ${fl(K.lift)};
  let late = ${E ? `1.0 - smoothstep(${fl(K.late[1])}, ${fl(K.late[0])}, rEnvSunDir().y)` : '0.0'};
  return mix(c / (1.0 + shLum(c) / calm), l / (1.0 + shLum(l) * ${fl(1 / K.top)}), late * smoothstep(${fl(K.glow[0])}, ${fl(K.glow[1])}, rad.r - 0.5 * rad.b));
}
fn rglHrTwilight() -> f32 { return ${E ? `mix(1.0, ${fl(K.sheenNight)}, 1.0 - smoothstep(${fl(K.late[1])}, ${fl(K.late[0])}, rEnvSunDir().y))` : '0.0'}; }
fn rglHrSheen(up: f32, F: f32) -> vec3f {
  let a = shU.amb.rgb;
  return mix(vec3f(shLum(a)), a, 0.8) * (${fl(K.sheen)} * mix(0.6, 1.5, smoothstep(-0.2, 0.4, up)) * (0.7 + 2.0 * F) * rglHrTwilight());
}
fn rglHrDusk(m: vec3f, rad: vec3f) -> vec3f { return rglHrLit(m * ${fl(K.dimmed)}, m, rad, ${fl(K.calm)}); }
fn rglHrDark(rad: vec3f, inside: vec3f, cosv: f32, f0: f32) -> vec3f {
  let u = 1.0 - saturate(cosv); let u2 = u * u;
  let F = min(f0 + (1.0 - f0) * u2 * u2, ${fl(K.most)});
  return rglHrDusk(rad * F, rad) + inside * (1.0 - F);
}
`;
  if (!E) return `fn rglHrOn() -> bool { return false; }\n${NAMES.map((n) => `fn ${cap(n)}() -> f32 { return ${fl(HOME[n])}; }`).join('\n')}\n${tail}`;
  const h = E.home.dir;
  const T = {
    level: `clamp(${fl(K.mix)} * shLum(rEnvSkyGain()) + ${fl(1 - K.mix)} * shLum(rEnvKeyGain()) * clamp(rEnvSunDir().y * ${fl(1 / h[1])}, 0.0, ${fl(K.high)}), ${fl(K.range[0])}, ${fl(K.range[1])})`,
    sun: 'shLum(rEnvKeyGain()) * smoothstep(-0.02, 0.04, rEnvSunDir().y)',
    sky: 'shLum(rEnvSkyGain())',
    day: 'rEnvDaylight()',
    night: `smoothstep(${fl(K.dusk[0])}, ${fl(K.dusk[1])}, rEnvNight())`,
    lamps: 'rEnvLamps()', golden: 'rEnvGolden()',
    moved: `1.0 - smoothstep(0.94, 0.9995, dot(rEnvKeyDir(), vec3f(${h.map(fl).join(', ')})))`,
    overcast: 'rEnvDeck()', wet: 'rEnvWet()', rain: 'rEnvRain()', fog: 'rEnvFog()',
    inside: insideOf('rglHrLevel()', 'rglHrNight()', lit, K),
    mirror: `mix(1.0, ${fl(K.mirror)}, rglHrNight())`,
  };
  return `fn rglHrOn() -> bool { return shU.env[11].w > 0.5; }\n${NAMES.map((n) => `fn ${cap(n)}() -> f32 { return ${n === 'mirror' ? T[n] : `select(${fl(HOME[n])}, ${T[n]}, rglHrOn())`}; }`).join('\n')}\n${tail}`;
}

/** For r-night-windows: WGSL for the share of its own light that glass of family `f` keeps at night. */
export const nightKeep = (code, keep) => (code.includes('fn rglHrKeep(') ? `rglHrKeep(f, ${keep})` : keep);
/** For r-night-windows: WGSL for the light `m` that clear glass mirrors at night. */
export const nightClear = (code, was) => (code.includes('const RGL_HR_CLEAR') ? 'm' : was);

/** For r-night-windows: WGSL statement that gives the light `col` of a lit window the structure of its room. */
export const nightRoom = (code) => (code.includes('fn rglHrRoom(') ? 'col = rglHrRoom(col); ' : '');

// ---- editing composed WGSL
function fns(code) {
  const F = new Map(), re = /\bfn\s+(\w+)\s*\(([^)]*)\)\s*(?:->\s*([\w<>]+)\s*)?\{/g; let m;
  while ((m = re.exec(code))) {
    const a = m.index + m[0].length - 1; let b = a + 1;
    for (let d = 1; b < code.length; b++) { const c = code.charCodeAt(b); if (c === 123) d++; else if (c === 125 && --d === 0) break; }
    F.set(m[1], { args: m[2], ret: m[3] ?? '', a, b }); re.lastIndex = b;
  }
  return F;
}
/** Wraps each call that starts with a match of `re` as pre + call + post. */
function around(s, re, pre, post) {
  let out = '', i = 0, m; re.lastIndex = 0;
  while ((m = re.exec(s))) {
    let e = s.indexOf('(', m.index);
    for (let d = 0; e < s.length; e++) { if (s[e] === '(') d++; else if (s[e] === ')' && --d === 0) break; }
    out += s.slice(i, m.index) + pre + s.slice(m.index, ++e) + post; i = re.lastIndex = e;
  }
  return out + s.slice(i);
}
const OUTSIDE = /^(sh|gi|rEnv|rTod|rn|rglHr|uHook|u_|shops|facade|mp|refl(Trace|Radiance|Fast|Either|Lite|Look|Static|Close|Sky|Cover|On|Moved|Dim|Open|Relight))/;

/** Brings the light read below `roots` into 15:45 units. `inv` is 1 / level. */
function normalise(code, roots, inv) {
  const F = fns(code), seen = new Set(), todo = [...roots];
  while (todo.length) {
    const n = todo.pop(), f = F.get(n);
    if (!f || seen.has(n) || OUTSIDE.test(n)) continue;
    seen.add(n);
    for (const m of code.slice(f.a, f.b).matchAll(/\b([A-Za-z_]\w*)\s*\(/g)) todo.push(m[1]);
  }
  for (const f of [...seen].map((n) => F.get(n)).sort((x, y) => y.a - x.a)) {
    let t = code.slice(f.a, f.b).replace(/\bshU\.(amb|light)\.rgb\b/g, `(shU.$1.rgb * ${inv})`);
    t = around(t, /\b(?:giIrradiance|shIrr|shSkyFill)\(/g, '(', ` * ${inv})`);
    t = around(t, /\btextureSampleLevel\(\s*shEnv\s*,/g, '(', ` * ${inv})`);
    code = code.slice(0, f.a) + t + code.slice(f.b);
  }
  return code;
}

function shop(code, K, lit) {
  const F = fns(code), ok = (n, k, ret) => F.get(n)?.ret === ret && F.get(n).args.split(',').length === k;
  if (!ok('reflShop', 4, 'vec3f') || !ok('reflShopClear', 3, 'vec4f') || !ok('reflShopAt', 2, '')) return null;
  const stack = F.has('reflShopEase');
  code = normalise(code, ['reflShop', 'reflShopClear', 'reflShopAt'], 'rglHrK.y')
    .replace(/\bfn reflShop\(/, 'fn rglHrShopWas(').replace(/\bfn reflShopClear\(/, 'fn rglHrClearWas(').replace(/\bfn reflShopAt\(/, 'fn rglHrAtWas(');
  return code + /* wgsl */`
const RGL_HR_CLEAR = true;
// x level, y 1 / level, z gain on interiors in 15:45 units, w night share.
var<private> rglHrK: vec4f = vec4f(1.0, 1.0, 1.0, 0.0);
${stack ? 'var<private> rglHrD: vec2f;' : ''}
fn reflShopAt(p: vec3f, n: vec3f) {
  if (rglHrOn()) {
    let l = rglHrLevel(); let d = rglHrNight();
    ${stack ? `let o = rglHrOvercast(); let k = mix(l, 1.0, ${fl(1 - K.cloud)} * o);
    rglHrD.x = saturate((1.0 - l) * ${fl(K.dim)}) * (1.0 - o) * ${fl(1 - K.face)};` : 'let k = l;'}
    rglHrK = vec4f(k, 1.0 / k, ${insideOf('k', 'd', lit, K)} / k, d);
  }
  rglHrAtWas(p, n);
}
fn reflShop(rad: vec3f, inside: vec3f, cosv: f32, kind: u32) -> vec3f {
  let i = inside * rglHrK.z;
  var c = rglHrShopWas(rad * rglHrK.y, i, cosv, kind);
  if (rglHrOn()) { rglHrHeld.x = 1.0; c = mix(c * (rglHrK.x${stack ? ' * (1.0 - select(rglHrD.x, 0.0, kind == 1u) * smoothstep(0.4, 0.8, cosv))' : ''}), rglHrDark(rad, i * rglHrK.x, cosv, select(${fl(K.f0)}, ${fl(K.f0Up)}, kind == 1u)), rglHrK.w); }
  return c;
}
fn reflShopClear(rad: vec3f, cosv: f32, body: f32) -> vec4f {
  var g = rglHrClearWas(rad * rglHrK.y, cosv, body);
  if (rglHrOn()) { g = vec4f(mix(g.rgb * rglHrK.x, rglHrDark(rad, vec3f(0.0), cosv, ${fl(K.f0Clear)}), rglHrK.w), g.a); }
  return g;
}
`;
}

/** Fills in the hooks of r-glass-balance.js. */
function hooked(code, K, lit) {
  const fill = (re, body) => { if (!re.test(code)) return false; code = code.replace(re, (_, head) => `${head}{ ${body} }`); return true; };
  const left = fl(lit ? K.left : K.alone), up = /var<private> rglR\b/.test(code) ? 'rglR.y' : '0.1';
  // Glass near the ground is storefront.
  const shop = /var<private> rglHit\b/.test(code) ? `mix(${fl(K.sheenShop)}, 1.0, smoothstep(3.0, 4.5, rglHit.w))` : '1.0';
  const day = `mix(rglHrLevel(), 1.0, ${fl(1 - K.cloud)} * rglHrOvercast())`;
  const ok = [
    fill(/(fn rglNight\(\) -> f32 )\{[^]*?\n\}/, 'return rglHrNight();'),
    fill(/(fn rglIn\(\) -> f32 )\{[^}]*\}/, `if (!rglHrOn()) { return 1.0; } return mix(1.0, ${day}, ${fl(K.follow)}) * (1.0 - ${fl(K.wet)} * rglHrWet());`),
    fill(/(fn rglDark\(rad: vec3f, inside: vec3f, F: f32\) -> vec3f )\{[^}]*\}/, `rglHrHeld.x = 1.0; let f = min(F, ${fl(K.most)}); let k = ${shop}; let i = inside * (${left} * (1.0 - f)${lit ? ` * (1.0 + ${fl(K.hint)} * k * rglHrTwilight())` : ''}); return rglHrDusk(rad * f, rad) + rglHrSheen(${up}, f) * k + i;`),
  ];
  return ok.every(Boolean) ? `${code}
const RGL_HR_CLEAR = true;
` : null;
}

function facade(code, K, lit) {
  const ret = /return col \+ inside \* G\.trans[^;]*;/, f = fns(code).get('reflGShade');
  if (!f) return null;
  let t = code.slice(f.a, f.b);
  if (!ret.test(t) || !/\bvar col\b/.test(t) || !/\bvar inside\b/.test(t) || !/\b(?:var|let) rad\b/.test(t) || !/\bG\.refl\b/.test(t)) return null;
  // Sunlight baked for 15:45 gives way to the shadow map once the sun has moved.
  t = t.replace(/if \(g\.baked >= 0\.0 && (\(!high \|\| g\.dist > [\d.]+\))\) \{ vis = (?:g\.baked|mix\(g\.baked, [\d.]+, shU\.env\[\d+\]\.w\)); \} else \{ vis = reflGVis\(g\.P, g\.N\); \}/,
    (_, c) => `{ let old = g.baked >= 0.0 && ${c}; let m = rglHrMoved(); if (old && m <= 0.0) { vis = g.baked; } else { vis = reflGVis(g.P, g.N); if (old) { vis = mix(g.baked, rglHrFar(g, vis), m); } } }`);
  t = t.replace('col += shU.light.rgb * G.refl', 'col += shU.light.rgb * (1.0 - rglHrN) * G.refl');
  const pane = /\bvar R\b/.test(t) && /\b(?:let|var) E\b/.test(t) && /\b(?:let|var) S\b/.test(t);
  const shape = pane && lit ? ' rglHrHeld.y = rglHrShape(g);' : '';
  const sheen = pane ? ' + rglHrSheen(R.y, shLum(G.refl))' : '';
  t = t.replace(ret, (r) => `if (rglHrN > 0.0) { col = mix(col, rglHrLit(col * ${fl(K.mirror)}, rad * G.refl, rad, ${fl(K.wallCalm)})${sheen}, rglHrN); rglHrHeld.x = 1.0;${shape} inside *= mix(1.0, ${lit ? `${fl(K.wall)} * (1.0 + ${fl(K.hint * 2)} * rglHrTwilight())` : fl(K.alone)}, rglHrN); }\n  ${r}`);
  t = t.replace('{', '{ let rglHrN = rglHrNight();');
  let more = `fn rglHrFar(g: ReflGPane, vis: f32) -> f32 {
  let open = saturate(0.3 + (g.P.y - g.street.x) * 0.03 * (0.5 + shU.sun.y));
  return mix(vis, open, smoothstep(${fl(K.reach[0])}, ${fl(K.reach[1])}, g.dist));
}
`;
  if (shape) more += `/** Light and shade behind a lit pane, about 1, for the lamps r-night puts in it. */
fn rglHrShape(g: ReflGPane) -> f32 {
  let u = g.at / max(g.half, vec2f(0.1));
  let r = fract(g.r * vec3f(5.3, 9.1, 3.7));
  let aa = g.px / max(g.half, vec2f(0.1));
  // Curtains drawn to both sides, or a blind part way down.
  let side = 1.0 - abs(u.x) - (0.3 + 0.3 * r.x) * (0.75 + 0.35 * u.y);
  let fold = 0.75 + 0.25 * sin(u.x * g.half.x * 22.0);
  let drape = 1.0 - smoothstep(-aa.x, aa.x, side);
  let blind = smoothstep(-aa.y, aa.y, u.y - (0.6 - 0.8 * r.y));
  let cloth = select(blind, drape, r.z < 0.7 || g.half.y > g.half.x * 1.2);
  let pool = saturate(1.0 - length(vec2f(u.x - (r.x - 0.5), u.y - 0.2)) * 0.8);
  let back = 1.1 * (0.45 + 0.9 * pool);
  let near = 1.0 - smoothstep(0.15, 0.4, max(aa.x, aa.y));
  return max(mix(1.0, mix(back, (0.35 + 0.3 * r.y) * fold, cloth), near * ${fl(K.room)}), 0.05);
}
fn rglHrRoom(c: vec3f) -> vec3f { return select(c, c * (rglHrHeld.y * ${fl(K.roomGain)}), rglHrHeld.x > 1.5 && rglHrHeld.y > 0.0); }
`;
  const W = 'rDayGlassWMirror(g, rad, R, G.refl)', far = t.includes(W);
  if (far) {
    t = t.replace(W, 'rglHrWall(g, rad, R, G.refl)');
    more += `var<private> rglHrI: vec2f = vec2f(1.0);
fn rglHrWall(g: ReflGPane, rad: vec3f, R: vec3f, F: vec3f) -> vec3f {
  var r = rad;
  if (rglHrOn()) { rglHrI.x = 1.0 / rglHrLevel(); r = rad * rglHrI.x; }
  var c = rDayGlassWMirror(g, r, R, F);
  if (rglHrOn()) { c = mix(c / rglHrI.x, rad * F, rglHrNight()); }
  return c;
}
`;
  }
  code = code.slice(0, f.a) + t + code.slice(f.b);
  if (far) code = normalise(code, ['rDayGlassWMirror'], 'rglHrI.x');
  // Mark the windows r-dayfront adds.
  if (shape && /\bconst RGL_ADDED\b/.test(code)) code = code.replace(/(if \(frameM < 0\.999\) \{ col = reflGShade\(g\);)/, '$1 if ((s0.family & 255u) == 34u && rglHrHeld.x > 0.5) { rglHrHeld.x = 2.0; }');
  return code + more;
}

/** Joins the hours to the composed lighting shader. */
export function joinHours(ctx, code, K = HOURS) {
  const E = ctx.shared?.rEnv;
  if (!E || !hoursOn(ctx.Q) || !code.includes('fn rEnvLive(') || code.includes('fn rglHrOn(')) return code;
  if (!/\bfn (reflShop|reflGShade|shopsPane|dfrontPane)\(/.test(code)) return code;
  K = { ...K };
  for (const kv of (asked(ctx.Q, 'rglh') ?? '').split(',')) { const [k, v] = kv.split(':'); if (typeof K[k] === 'number' && v !== undefined && Number.isFinite(+v)) K[k] = +v; }
  const lit = /\bfn rnwFinal\(/.test(code), own = (n) => new RegExp(`\\bconst RGL_HR_OWN_${n}\\b`).test(code);
  const kept = [];
  let plain = false;

  let s = own('SHOP') ? `${code}\nconst RGL_HR_CLEAR = true;\n` : /\bfn rglDark\(/.test(code) ? hooked(code, K, lit) : shop(code, K, lit);
  if (s) code = s;
  else if (code.includes('let inside = shopsInterior(s, R, V, N, dist, px, vis);')) {
    // Shops' own plain balance.
    code = code.replace('let inside = shopsInterior(s, R, V, N, dist, px, vis);', 'let inside = shopsInterior(s, R, V, N, dist, px, vis) * rglHrInside();')
      .replace('shopsMirror(refl.col, F) * tint', 'shopsMirror(refl.col / rglHrLevel(), F) * (rglHrLevel() * rglHrMirror()) * tint');
    s = code; plain = true;
  }
  if (s) kept.push(97, 98);

  const g = own('FACADE') ? code : facade(code, K, lit);
  if (g) code = g;
  if (g || (s && !/\bfn reflGFacade\(/.test(code))) kept.push(33);
  if (g && /\bconst RGL_ADDED\b/.test(code)) kept.push(34);

  // Fixed floors and caps of added windows and of glazed infill follow the light.
  code = code.replace(/(let top = [\d.]+ \* \(shLum\(E\) \+ 0\.12 \* shLum\(shU\.light\.rgb\) \/ SH_PI\) \+ )(0\.004);/, '$1$2 * rglHrLevel();')
    .replace('let q = shLum(glaze) / 0.16;', 'let q = shLum(glaze) / (0.16 * rglHrLevel());');

  // Modelled rooms seen close by give up their daylight with the dusk.
  code = code.replace(/(let near = \(1\.0 - smoothstep\([\d.]+, [\d.]+, distance\(s\.pos, shU\.eye\.xyz\)\)\) \* )smoothstep\(0\.1, 0\.2, shLum\(shU\.amb\.rgb\)\);/, '$1(1.0 - rglHrNight());');

  // Only panes that went through the night path above keep their light; spandrel and the like keep r-night's cut.
  const all = [...(own('SHOP') ? [97, 98] : []), ...(own('FACADE') ? [33, 34] : []), ...(plain ? [97, 98, 33] : [])].filter((k) => kept.includes(k));
  const held = ['rglHrHeld.x > 0.5', ...all.map((k) => `f == ${k}u`)].join(' || ');
  return `${code}\n${hoursWGSL(E, lit, K)}var<private> rglHrHeld: vec2f;\nfn rglHrKeep(f: u32, keep: f32) -> f32 { return select(keep, 1.0, ${held}); }\n`;
}
