// Hands r-ao's factor to the baseline composite, so that no full-screen pass of its own is needed.
// The composite's `aoT` slot is free once the baseline's occlusion is dropped. The code and bindings are taken as
// they reach the device, after every other plugin has edited them, and a second pipeline is built from them that
// scales the finished colour, reflections included. The original stays in place for frames r-ao sits out.

const SLOT = 3;
const OLD = /if \(shU\.misc\.z > 0\.5 && d < [\d.]+\) \{\s*let k = upsample\(aoT, [^;]*;\s*if \(shU\.post\.w == 1\.0\) \{ return [^;]*; \}\s*if \(shU\.post\.w != 3\.0\) \{\s*\}\s*\}/;
const END = /return vec4f\(col, ([^;{}]+)\);\s*\}\s*$/;

/** The composite's code with `factor` (WGSL defining fn shadeFactor(px: vec2i, d: f32) -> vec3f) applied last, or null. */
export function mixCode(code, factor) {
  if (!/@group\(0\) @binding\(3\) var aoT: texture_2d<f32>;/.test(code)) return null;
  const at = code.search(/@fragment\s+fn\s+fs\s*\(/);
  if (at < 0) return null;
  let body = code.slice(at);
  if (!OLD.test(body) || !END.test(body) || !body.includes('let px = vec2i(i.pos.xy);') || !body.includes('let d = linZ(raw);') || !body.includes('var col = ')) return null;
  body = body.replace(OLD, '');
  if (/\baoT\b|\bshade[A-Z]/.test(body) || /\bshade[A-Z]/.test(code)) return null;
  return code.slice(0, at) + factor + '\n' + body.replace(END, 'col *= shadeFactor(px, d);\n  return vec4f(col, $1);\n}');
}

/** Calls `f` and returns what the device was asked to create through `method` meanwhile. */
function seen(device, method, f) {
  const own = Object.hasOwn(device, method), was = device[method];
  let desc = null;
  device[method] = function (x) { if (!desc || x?.label === 'composite') desc = x; return was.call(device, x); };
  try { return [f(), desc]; } finally { if (own) device[method] = was; else delete device[method]; }
}

export function handoff({ G, device, FULLSCREEN, composite }, factor) {
  if (composite) {
    const M = composite.factor({ wgsl: factor.replace(/\baoT\b/g, 'uFactorT') + '\nfn uFactor(px: vec2i, d: f32) -> vec3f { return shadeFactor(px, d); }\n' });
    return { watch() {}, attach: (_, k) => M.attach(k), arm: () => M.use(), get on() { return M.on; } };
  }
  let P = null, comp = null, entries = null, group = null, orig = null, mine = null, armed = false, S = null;
  return {
    /** In `setup`, before the baseline builds its passes. */
    watch(inner) {
      const pass = inner.pass, bind = inner.bind, run = inner.run;
      if (typeof pass !== 'function' || typeof bind !== 'function' || typeof run !== 'function') return;
      inner.pass = function (label, code, targets, extra) {
        if (label !== 'composite') return pass.call(this, label, code, targets, extra);
        const [made, desc] = seen(device, 'createShaderModule', () => pass.call(this, label, code, targets, extra));
        comp = made;
        const src = desc?.code;
        if (typeof src === 'string' && src.startsWith(FULLSCREEN) && !extra && targets?.length === 1 && targets[0] === 'rgba16float') {
          const mixed = mixCode(src.slice(FULLSCREEN.length), factor);
          if (mixed) {
            P = G.pass('rao-composite', mixed, targets);
            // A variant that fails to compile only sends r-ao back to its own pass.
            G.pending.push(G.pending.pop().catch((e) => { P = null; console.warn('r-ao: keeping its own apply pass.', e.message); }));
          }
        }
        return made;
      };
      inner.bind = function (Q, list) {
        if (!comp || Q !== comp) return bind.call(this, Q, list);
        const [made, desc] = seen(device, 'createBindGroup', () => bind.call(this, Q, list));
        group = made; entries = desc ? Array.from(desc.entries, (e) => ({ binding: e.binding, resource: e.resource })) : null;
        return made;
      };
      inner.run = function (enc, D) {
        if (D === orig && armed) { armed = false; return run.call(this, enc, mine); }
        return run.call(this, enc, D);
      };
    },
    /** In `resize`. True when the composite can take the factor held in `k`. */
    attach(targets, k, out) {
      orig = mine = null; armed = false; S = targets?.S ?? null;
      const D = S?.mix;
      if (!P?.pipe || !D || D.group !== group || D.pipe !== comp.pipe || D.desc?.colorAttachments?.[0]?.view !== out) return false;
      if (!entries?.some((e) => e.binding === SLOT)) return false;
      try {
        const g = device.createBindGroup({ layout: P.layout, entries: entries.map((e) => (e.binding === SLOT ? { binding: SLOT, resource: k.view } : e)) });
        mine = { pipe: P.pipe, group: g, desc: D.desc }; orig = D;
      } catch { return false; }
      return true;
    },
    /** Whether this frame's composite will apply the factor. */
    arm() { armed = !!mine && S.mix === orig; return armed; },
    get on() { return !!mine && S.mix === orig; },
  };
}
