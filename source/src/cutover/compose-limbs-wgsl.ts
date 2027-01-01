

export const LIMBS = 14, LIMB = 5, LIMB_BINDING = 8;
const READERS = new Set(['compose.solid', 'daycar.solid', 'wmovers.mark']);

const DECL =   `struct Limb { a: vec4f, b: vec4f, px: vec4f, py: vec4f, pw: vec4f };   // ends, a.w radius, b.w reach
struct Limbs { n: vec4f, part: array<Limb, ${LIMBS}> };
@group(0) @binding(${LIMB_BINDING}) var<uniform> limbs: Limbs;
/** Where \`w\` was, following the part of the player's body it lies nearest to. */
fn limbPast(w: vec4f, was: vec3f) -> vec3f {
  var best = 1e9; var pick = -1;
  for (var k = 0; k < i32(limbs.n.x); k++) {
    let A = limbs.part[k].a; let E = limbs.part[k].b;
    let ab = E.xyz - A.xyz; let ap = w.xyz - A.xyz;
    let d = length(ap - ab * saturate(dot(ap, ab) / max(dot(ab, ab), 1e-6))) - A.w;
    if (d < best && d < E.w) { best = d; pick = k; }
  }
  if (pick < 0) { return was; }
  return vec3f(dot(limbs.part[pick].px, w), dot(limbs.part[pick].py, w), dot(limbs.part[pick].pw, w));
}
`;

export const limbRows = new Float32Array((1 + LIMBS * LIMB) * 4);
let moves = false, dev: GPUDevice | null = null, buf: GPUBuffer | null = null;

export function withLimbs(code: string, motion: boolean): string {
  moves = motion;
  if (!motion) return code;
  const at = 'fn flow(w: vec4f) -> vec2f {', site = 'let b = vec3f(dot(B.px, w), dot(B.py, w), dot(B.pw, w));';
  if (!code.includes(at) || !code.includes(site)) { moves = false; console.warn('compose: solid shader changed, the player moves as one piece'); return code; }
  return code.replace(at, DECL + at).replace(site, 'var b = vec3f(dot(B.px, w), dot(B.py, w), dot(B.pw, w));\n    if (i == 0) { b = limbPast(w, b); }');
}

export function limbEntry(d: GPUDevice, label: string): GPUBindGroupEntry[] {
  if (!moves || !READERS.has(label)) return [];
  if (dev !== d || !buf) { dev = d; buf = d.createBuffer({ label: 'compose.limbs', size: limbRows.byteLength, usage: 0x48 }); }
  return [{ binding: LIMB_BINDING, resource: { buffer: buf } }];
}

export function sendLimbs(n: number) {
  limbRows[0] = n;
  if (dev && buf) dev.queue.writeBuffer(buf, 0, limbRows, 0, (1 + n * LIMB) * 4);
}
