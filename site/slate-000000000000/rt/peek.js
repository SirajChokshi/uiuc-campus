// Views into interiors through the engine's glass. The host draws the room and lays it into the lit frame between
// the opaque and the blended scenery; the glass inside open windows gives up its generated room and keeps its
// reflection.
//
//   app.peek.rows            Float32Array over the open windows (layout below), sent with app.peek.send()
//   app.peek.leans           true: the rows may hold sloped windows
//   app.peek.draw            (enc, frame, { color, depth, g0, g1, motion, w, h }) => void, or null
//   app.peek.bare(id, list)  windows [{ x, y, z, nx, nz, hw, hh, deep, share }] whose glass shows reflection alone
//   app.peek.cut             leaves stand-in rooms out (peek-cut.js)
//   app.peek.found           which glass functions were joined
// Nothing runs and the glass shaders take one branch while no window is open.

export const MOST = 48;
/** Rows: head, look, bounds lo, bounds hi; then three per window. */
export const HEAD = 4, PER = 3, ROWS = HEAD + MOST * PER;

// head: x windows, y frame seed, z night 0..1, w share of reflection kept head on
// look: x share of the room let through, y reflection kept at grazing angles
// window: [centre, hw] [nx, nz, hh, depth] [share, 1 when clear glass is thinned, kind (0 any, 1 opaque, 2 clear), sine of the tilt (0 when upright, positive tips the top inward)]
const FIND = /* wgsl */`
var<private> peekK: f32 = -1.0;
var<private> peekThin: f32;
fn peekOn() -> bool { return shU.peek[0].x > 0.5; }
/** Share of the open window that holds point p on a pane facing n. */
fn peekAt(p: vec3f, n: vec3f, kind: f32) -> f32 {
  if (peekK >= 0.0) { return peekK; }
  peekK = 0.0;
  let h = shU.peek[0];
  if (h.x < 0.5 || any(p < shU.peek[2].xyz) || any(p > shU.peek[3].xyz)) { return 0.0; }
  let cnt = min(u32(h.x), ${MOST}u);
  for (var i = 0u; i < cnt; i++) {
    let at = ${HEAD}u + i * ${PER}u;
    let a = shU.peek[at]; let b = shU.peek[at + 1u];
    let r = p - a.xyz;
    let c = shU.peek[at + 2u];
    if (c.w != 0.0) {
      let cs = sqrt(max(1.0 - c.w * c.w, 0.0)); let h = dot(r.xz, b.xy);
      if (abs(h * cs + r.y * c.w) > b.w || abs(r.y * cs - h * c.w) > b.z || abs(r.z * b.x - r.x * b.y) > a.w || abs(dot(n.xz, b.xy) * cs + n.y * c.w) < 0.85) { continue; }
    } else if (abs(dot(r.xz, b.xy)) > b.w || abs(r.y) > b.z || abs(r.z * b.x - r.x * b.y) > a.w || abs(dot(n.xz, b.xy)) < 0.85) { continue; }
    if (c.z > 0.5 && c.z != kind) { continue; }
    peekK = c.x; peekThin = c.y;
    break;
  }
  return peekK;
}
/** Reflection kept over an open window: little head on, most toward grazing angles. */
fn peekMirror(p: vec3f, n: vec3f) -> f32 {
  let u = 1.0 - abs(dot(normalize(shU.eye.xyz - p), normalize(n)));
  return mix(shU.peek[0].w, shU.peek[1].y, u * u * u) * mix(1.0, 0.6, shU.peek[0].z);
}
fn peekRoom(p: vec3f, n: vec3f, c: vec3f) -> vec3f { return c * (1.0 - peekAt(p, n, 1.0)); }
fn peekGlow(p: vec3f, n: vec3f, c: vec4f) -> vec4f { return vec4f(c.rgb * (1.0 - peekAt(p, n, 1.0)), c.a); }
/** Clear glass over an open window lets the room through. */
fn peekClear(s0: Surf) -> Surf {
  var s = s0;
  let k0 = peekAt(s.pos, s.n, 2.0); let k = k0 * peekThin;
  if (k <= 0.0) { return s; }
  let u = 1.0 - abs(dot(normalize(shU.eye.xyz - s.pos), normalize(s.n)));
  let a0 = clamp(s.alpha, 0.02, 1.0);
  let pass_ = shU.peek[1].x * (1.0 - (0.03 + 0.97 * u * u * u * u));
  let a = mix(a0, clamp(1.0 - pass_, 0.03, a0), k);
  let m = s.emis * a0 * mix(1.0, peekMirror(s.pos, s.n), k);
  s.emis = max(m / a, vec3f(2e-4));
  s.alpha = a;
  return s;
}
`;

function wrap(w, name, body) {
  const m = new RegExp(`\\bfn ${name}\\(([^)]*)\\)\\s*->\\s*(\\w+)\\s*\\{`).exec(w);
  if (!m) return null;
  const args = m[1].split(',').map((a) => a.split(':')[0].trim());
  return w.replace(m[0], `fn ${name}Peek(${m[1]}) -> ${m[2]} {`) + `\nfn ${name}(${m[1]}) -> ${m[2]} {\n${body(args, `${name}Peek(${args.join(', ')})`)}\n}\n`;
}

/** Joins the open windows into the composed scenery shader. */
export function join(w, src) {
  const found = [];
  const take = (name, body) => { const x = wrap(w, name, body); if (x) { w = x; found.push(name); } };
  take('shopsInterior', ([s, , , n], call) => `  if (!peekOn()) { return ${call}; }\n  let k = peekAt(${s}.pos, ${n}, 1.0);\n  if (k >= 1.0) { return vec3f(0.0); }\n  return peekRoom(${s}.pos, ${n}, ${call});`);
  for (const f of ['rnwShop', 'rnwPane']) take(f, ([s], call) => `  if (!peekOn()) { return ${call}; }\n  return peekGlow(${s}.pos, shGeo, ${call});`);
  take('shPane', ([s], call) => `  var o = ${call};\n  if (peekOn()) { o.emis = peekRoom(${s}.pos, shGeo, o.emis); }\n  return o;`);
  const clear = '(s.family & 255u) == 99u';
  const night = /if \(\(\(s\.family & 255u\) == 99u\) && rnOn\(\)\) \{ s = rnwClear\(s\); \}\n/;
  if (night.test(src)) { src = src.replace(night, (m) => `${m}  if (${clear} && peekOn()) { s = peekClear(s); }\n`); found.push('clear'); }
  else if (src.includes('  s = surface(s);\n') && /\bfn shopsClear\(/.test(w)) { src = src.replace('  s = surface(s);\n', `  s = surface(s);\n  if (${clear} && peekOn()) { s = peekClear(s); }\n`); found.push('clear'); }
  return found.length ? { w: `${w}\n${FIND}`, src, found } : { w, src, found };
}

/** Called once the ultra host is attached, before the scenery shader is built. */
export function install(app, api) {
  const X = api.ultra, E = api.engine;
  if (!app.embedded || !X || !E?.draw || X.AT.peek === undefined || app.Q.get('peek') === '0' || !api.slots?.[0] || !api.slots?.[1]) return null;
  const rows = X.U.subarray(X.AT.peek, X.AT.peek + ROWS * 4), others = new Map();
  const P = (app.peek = {
    rows, most: MOST, head: HEAD, per: PER, leans: true, found: [], draw: null, begin: null, cut: null, own: 0, error: '',
    /** The host filled the first `n` windows. */
    send(n) {
      P.own = n;
      for (const list of others.values()) for (const q of list) {
        if (n >= MOST) break;
        rows.set([q.x, q.y, q.z, q.hw, q.nx, q.nz, q.hh, q.deep ?? 0.4, q.share ?? 1, 0, 0, 0], (HEAD + n++ * PER) * 4);
      }
      const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
      for (let i = 0; i < n; i++) {
        const o = (HEAD + i * PER) * 4, s = Math.abs(rows[o + 11]), r = rows[o + 3] + rows[o + 7] + (s ? rows[o + 6] * s : 0);
        const e = [r, s ? rows[o + 6] * Math.sqrt(Math.max(0, 1 - s * s)) + rows[o + 7] * s : rows[o + 6], r];
        for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], rows[o + k] - e[k]); hi[k] = Math.max(hi[k], rows[o + k] + e[k]); }
      }
      rows[0] = n; rows.set(lo, 8); rows.set(hi, 12);
      if (!rows[3]) { rows[3] = 0.35; rows[4] = 0.9; rows[5] = 0.8; }
      app.device.queue.writeBuffer(X.ubuf, X.AT.peek * 4, rows, 0, (HEAD + n * PER) * 4);
    },
    bare(id, list) { if (list?.length) others.set(id, list); else others.delete(id); P.send(P.own); },
  });
  const draw = E.draw;
  E.draw = (shade, src, L) => {
    try { const j = join(shade, src); P.found = j.found; shade = j.w; src = j.src; } catch (e) { P.error = String(e?.message ?? e); }
    return draw(shade, src, L);
  };
  const begin = api.begin, middle = api.middle, F = { color: null, depth: null, g0: null, g1: null, motion: null, w: 0, h: 0 };
  // Ahead of culling, so that stand-ins leave in the same frame the room arrives.
  api.begin = (enc, f) => {
    if (P.begin) { try { P.begin(f); } catch (e) { fail(e); } }
    return begin(enc, f);
  };
  api.middle = (enc, f) => {
    middle(enc, f);
    if (!P.draw) return;
    const T = api.targets;
    F.color = api.colorView; F.depth = T.depth; F.g0 = T.gbuf[0]; F.g1 = T.gbuf[1]; F.motion = T.motion; F.w = T.w; F.h = T.h;
    try { P.draw(enc, f, F); } catch (e) { fail(e); }
  };
  const fail = (e) => { P.error = String(e?.message ?? e); P.draw = P.begin = null; P.send(0); P.cut?.clear(); app.fail?.(`peek: ${P.error}`); };
  return P;
}
