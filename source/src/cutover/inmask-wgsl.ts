
export const WALLS =   `
@group(0) @binding(0) var<uniform> toClip: mat4x4f;
@vertex fn vs(@location(0) p: vec3f) -> @builtin(position) vec4f { return toClip * vec4f(p, 1.0); }`;

export const cellsWGSL = (cols: number, rows: number, cell: number, near: number, far: number) =>   `
@group(0) @binding(0) var fine: texture_depth_2d;
@group(0) @binding(1) var<storage, read_write> res: array<vec2f>;
fn gap(c: vec2i) -> bool { return textureLoad(fine, clamp(c, vec2i(0), vec2i(${cols * cell - 1}, ${rows * cell - 1})), 0) >= 1.0; }
@compute @workgroup_size(8, 8) fn cells(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= ${cols}u || g.y >= ${rows}u) { return; }
  var lo = 1.0; var open = false;
  for (var y = 0; y < ${cell}; y++) { for (var x = 0; x < ${cell}; x++) {
    let c = vec2i(g.xy) * ${cell} + vec2i(x, y);
    let d = textureLoad(fine, c, 0);
    lo = min(lo, d);
    // A lone open sample is a crack along a seam.
    if (d >= 1.0 && !open) { open = gap(c + vec2i(1, 0)) || gap(c - vec2i(1, 0)) || gap(c + vec2i(0, 1)) || gap(c - vec2i(0, 1)); }
  } }
  let z = ${(near * far).toFixed(2)} / (${far.toFixed(2)} - lo * ${(far - near).toFixed(2)});
  // x nearest depth; y 3 where anything is open, 2 where covered.
  res[g.y * ${cols}u + g.x] = vec2f(z, select(2.0, 3.0, open));
}`;
