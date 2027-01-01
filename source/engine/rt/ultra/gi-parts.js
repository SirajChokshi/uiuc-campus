











export const PARTS = ['calib', 'walls', 'relief', 'lee', 'under'];

export const CTX_WGSL =  `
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

export function chainWGSL(parts, on) {
  const call = { walls: (p) => `r *= ${p.light}(p, n, dist);`,
    relief: (p) => `r *= ${p.light}(n, g, dist, ${p.kind('f')});` };
  const steps = parts.filter((p) => p.light).map((p) => `  if (${p.takes('f')}) { if (${on(p.name)}) { ${call[p.order](p)} } }`).join('\n');
  return  `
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

export const switchOf = (n) => (n === 'walls' ? 'fronts' : n);
