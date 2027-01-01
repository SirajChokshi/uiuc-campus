// Public lookups beyond the original five.
// `core` functions exist in passes built by ctx.shared.gi.bind() too; the others only in the lighting shader.

export const API = {
  /** Plain irradiance E arriving in foliage at p, facing n; a is sky visibility. No gain or curve. */
  giLeafLight: { core: true, sig: 'p: vec3f, n: vec3f', ret: 'vec4f',
    body: 'let r = giFetch(p, n, n); return vec4f(r.rgb * 3.14159265, r.a);' },
  /** Cheaper form of giLeafLight for distant foliage: one face. */
  giLeafQuick: { core: true, sig: 'p: vec3f, n: vec3f', ret: 'vec4f',
    body: `if (!giLive()) { return giLeafLight(p, n); }
  giLocate(p, n, false);
  let r = giOne(n);
  return vec4f(r.rgb * 3.14159265, r.a);` },
  /** Direction most indirect light comes from at p over the hemisphere around n; length 0 (even) to 1 (one-sided). */
  giDominant: { core: true, sig: 'p: vec3f, n: vec3f', ret: 'vec3f',
    body: `let L = vec3f(0.2126, 0.7152, 0.0722);
  let a = vec3f(dot(giFetch(p, vec3f(1.0, 0.0, 0.0), n).rgb, L), dot(giFetch(p, vec3f(0.0, 1.0, 0.0), n).rgb, L), dot(giFetch(p, vec3f(0.0, 0.0, 1.0), n).rgb, L));
  let b = vec3f(dot(giFetch(p, vec3f(-1.0, 0.0, 0.0), n).rgb, L), dot(giFetch(p, vec3f(0.0, -1.0, 0.0), n).rgb, L), dot(giFetch(p, vec3f(0.0, 0.0, -1.0), n).rgb, L));
  let d = (a - b) / max(max(a.x + b.x, max(a.y + b.y, a.z + b.z)), 1e-4);
  let l = length(d);
  return select(d, d / l, l > 1.0);` },
  /** Irradiance E on ground lit outside the stock path. */
  giSurface: { core: false, sig: 'p: vec3f, n: vec3f, g: vec3f', ret: 'vec3f',
    body: `if (!giLive()) { return giIrradiance(p, n); }
  giLocate(p, g, false);
  return giRead(n, 0.12).rgb * 3.14159265;` },
  /** Fine openness of the surface last lit in this invocation, 1 open. */
  giFineOpen: { core: false, sig: '', ret: 'f32', body: 'return giNear;' },
};

export function apiWGSL(core) {
  return Object.entries(API).filter(([, a]) => a.core === core).map(([name, a]) => `fn ${name}(${a.sig}) -> ${a.ret} {\n  ${a.body}\n}`).join('\n')
    + (core ? '\nfn giAmbientCube(p: vec3f, n: vec3f) -> vec4f { return giLeafLight(p, n); }' : '');
}
