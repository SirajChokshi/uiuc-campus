// Parts that refine the baked volume. Each rt/ultra/gi-<part>.js default-exports async (ctx, gi) => part | null.
//
// gi (given to every part):
//   M            gi.json
//   vol, wall    decoded texels of the volume and wall textures (rgba8, see bake/gi-pack.mjs)
//   on           WGSL bool, true while this part's switch c-gi-<part> is on (the chain already tests it)
//   high         WGSL bool, true in the full tier
//   is()         the same switch on the CPU
//   get(file)    fetch ultra/gi/<file>
//   unpack(res)  decodes a file packed like vol.bin
//   shared       ctx.shared.gi (filled before parts load)
//   tune         live tuning object
//   slot(key, value, scale)  a live strength in gi's own uniform block, set by tune({ key }); returns its WGSL name
//
// part, every field optional:
//   bindings     [[decl, entry, resource]] in group 2
//   wgsl         helpers for the lighting shader. Prefix names with gi<Part>.
//   light        name of the function that returns this part's ratio to the volume's light
//   order        which call it takes: 'walls' fn(p, n, dist) -> vec3f, 'relief' fn(n, g, dist, kind) -> f32
//   takes(f)     WGSL bool over the family `f`. Keep it to plain comparisons, so per-family pipelines drop the part.
//   kind(f)      WGSL u32 handed to a 'relief' part
//   stats, shared

export const PARTS = ['calib', 'walls', 'relief', 'lee', 'under'];

export const CTX_WGSL = /* wgsl */`
/** Fine visibility found by the parts, 1 open. */
var<private> giNear: f32;
`;

export async function loadParts(ctx, Q) {
  const skip = new Set((Q.get('giskip') ?? '').split(/[+.,\s]/).filter(Boolean));
  const only = Q.has('gionly') ? new Set(Q.get('gionly').split(/[+.,\s]/).filter(Boolean)) : null;
  const names = PARTS.filter((n) => !skip.has(n) && (!only || only.has(n)));
  const mods = await Promise.all(names.map((n) => import(`./gi-${n}.js`).catch((e) => { console.warn(`gi: part ${n} missing`, e); return null; })));
  return names.map((n, i) => ({ name: n, make: mods[i]?.default })).filter((p) => p.make);
}

/**
 * The one place the parts run. Every gate is a plain test on s.family inside this function, which takes the
 * surface itself, so that ufast removes parts a pipeline's families never use.
 */
export function chainWGSL(parts, on) {
  const call = { walls: (p) => `r *= ${p.light}(p, n, dist);`,
    relief: (p) => `r *= ${p.light}(n, g, dist, ${p.kind('f')});` };
  const steps = parts.filter((p) => p.light).map((p) => `  if (${p.takes('f')}) { if (${on(p.name)}) { ${call[p.order](p)} } }`).join('\n');
  return /* wgsl */`
/** Ratio of the fine light to the volume's on surface s. */
fn giChain(s: Surf, p: vec3f, n: vec3f, g: vec3f) -> vec3f {
  let f = s.family & 255u;
  let dist = distance(p, shU.eye.xyz);
  var r = vec3f(1.0);
  giNear = 1.0;
${steps}
  return r;
}
`;
}

/** Name of a part's cost switch; `c-gi-walls` already belongs to the wall test. */
export const switchOf = (n) => (n === 'walls' ? 'fronts' : n);
