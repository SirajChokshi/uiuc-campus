// Lets a plugin hand a factor texture to the baseline composite, saving a full-screen pass of its own.
//
//   const M = ctx.composite.factor({ wgsl });   // while the plugin is created
//   M.attach(target)                            // in resize, a G.tex target or a view; false when the composite can't take it
//   M.use()                                     // in pre, each frame the factor should apply
//
// `wgsl` defines fn uFactor(px: vec2i, d: f32) -> vec3f and reads the texture as `uFactorT`. Without it the texture
// is multiplied in, upsampled by depth when its alpha holds linear depth.
// The target may be scratch that shares memory with other targets: the composite counts as one of its readers.

const PLAIN = /* wgsl */`
fn uFactor(px: vec2i, d: f32) -> vec3f {
  let n = vec2i(textureDimensions(uFactorT)); let full = vec2i(shU.size.xy);
  if (all(n == full)) { return textureLoad(uFactorT, px, 0).rgb; }
  let g = (vec2f(px) + 0.5) * vec2f(n) / vec2f(full) - 0.5; let c = floor(g); let f = g - c;
  var s = vec4f(0.0);
  for (var i = 0; i < 4; i++) {
    let o = vec2i(i & 1, i >> 1u); let v = textureLoad(uFactorT, clamp(vec2i(c) + o, vec2i(0), n - 1), 0);
    let b = select(1.0 - f, f, o == vec2i(1)); let e = (abs(v.a) - d) / (d * 0.03 + 0.03);
    let w = b.x * b.y / (e * e * 4.0 + 1.0) + 1e-4;
    s += vec4f(v.rgb * w, w);
  }
  return s.rgb / s.w;
}`;
const END = /return vec4f\(col, ([^;{}]+)\);\s*\}\s*$/;

/** The composite's code with the factor multiplied in last, or null. */
export function mixed(code, wgsl, slot) {
  const at = code.search(/@fragment\s+fn\s+fs\s*\(/);
  if (at < 0) return null;
  const body = code.slice(at);
  if (!END.test(body) || !body.includes('let px = vec2i(i.pos.xy);') || !body.includes('let d = linZ(raw);') || !body.includes('var col = ')) return null;
  return `${code.slice(0, at)}@group(0) @binding(${slot}) var uFactorT: texture_2d<f32>;\n${wgsl}\n` + body.replace(END, 'col *= uFactor(px, d);\n  return vec4f(col, $1);\n}');
}

export function compositeHook(ctx) {
  let user = null, bind = null, comp = null, P = null, slot = 0, list = null, group = null, targets = () => null;
  const api = {
    /** Claims the composite's factor input. One plugin may hold it; others get a handle that never attaches. */
    factor({ wgsl = PLAIN } = {}) {
      if (user) return { attach: () => false, use: () => false, on: false };
      user = { wgsl, mine: null, armed: false };
      return {
        attach(target) {
          user.mine = user.of = null; user.armed = false;
          const D = targets()?.S?.mix;
          if (!P?.pipe || !D || D.group !== group) return false;
          const l = list.slice(); l[slot] = target;
          user.mine = ctx.targetPool?.composite?.(P, D.desc.colorAttachments[0].view, l, bind) ?? { pipe: P.pipe, group: bind(P, l), desc: D.desc };
          user.of = D;
          return true;
        },
        use() { user.armed = !!user.of && targets()?.S?.mix === user.of; return user.armed; },
        get on() { return !!user.of && targets()?.S?.mix === user.of; },
      };
    },
  };
  /** Wraps the baseline's pass helpers, inside every plugin's own wrapping. */
  const install = (B, drop, edit) => {
    const pass = B.pass.bind(B), run = B.run.bind(B), tex = B.tex.bind(B);
    bind = B.bind.bind(B);
    const idle = (n) => (drop.has('ao') || drop.has('composite')) && /^(ao[0-2]|w[01])$/.test(n) || (drop.has('ssr') || drop.has('composite')) && /^ssr/.test(n);
    // Targets of dropped effects are never drawn; keep a token one for the composite to bind.
    // The targets lane does the same and more, and owns it when merged, `?targets=0` included.
    if (!('targetPool' in ctx)) B.tex = (n, w, h, f, o) => (idle(n) ? tex(n, 1, 1, f, { ...o, mips: 1 }) : tex(n, w, h, f, o));
    if (!user) return;
    B.pass = (label, code, ...a) => {
      const made = pass(label, code, ...a);
      if (label === 'composite' && !drop.has('composite')) {
        comp = made;
        // Derive from the code as every plugin edited it.
        const src = edit(label, code);
        slot = 1 + Math.max(...[...src.matchAll(/@binding\((\d+)\)/g)].map((m) => +m[1]));
        const c = mixed(src, user.wgsl, slot);
        if (c) {
          P = pass('composite-factor', c, ...a);
          B.pending.push(B.pending.pop().catch((e) => { P = null; console.warn(`composite factor dropped: ${e.message}`); }));
        }
      }
      return made;
    };
    B.bind = (Q, l) => { const g = bind(Q, l); if (Q && Q === comp) { list = l; group = g; } return g; };
    B.run = (enc, D) => {
      if (user.armed && D === user.of) { user.armed = false; return typeof user.mine === 'function' ? user.mine(enc) : run(enc, user.mine); }
      return run(enc, D);
    };
  };
  return { api, install, track: (f) => { targets = f; } };
}
