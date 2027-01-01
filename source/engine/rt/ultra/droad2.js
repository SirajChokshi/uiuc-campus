

const TUNE = { age: 0.6, slab: 0.55, drift: 0.6, patch: 0.16, tar: 0.38, world: 1.3 };

export function calm(data, from, P) {
  const kinds = data.length - 11 * 16, slabs = (from + 1 + P.nc * 2) * 4;
  if (kinds < slabs || (kinds - slabs) % 8) return data;
  for (let i = slabs; i < kinds; i += 8) {
    data[i] = 1 + (data[i] - 1) * TUNE.slab;
    data[i + 4] *= TUNE.drift; data[i + 5] *= TUNE.drift;
  }
  const put = (k, lo, hi, dark, flat) => data.set([1, 0, lo, 1 / (hi - lo), 1, dark, dark, dark * 0.97, 0, 0, 0, 0, 0, 0, 0, flat], kinds + k * 16);
  put(7, 0.1, 0.9, TUNE.patch, 0);
  put(1, 0.1, 0.9, TUNE.tar, 0.2);
  return data;
}

const f = (v) => v.toFixed(4);
const K = `matRoadKW * ${f(1 / TUNE.world)}`;

export function even(code) {
  const sub = (a, b) => { const was = code; code = code.replace(a, b); if (code === was) console.warn(`droad2: skipped ${a}`); };

  sub(/let ends = [^;]*;/, 'let ends = smoothstep(2.2, 3.6, H.x);');

  sub(/if \(F\.det && F\.wear\) \{\n(\s*let wn = floor\(wl\);[\s\S]*?)\n  \}/, (all, body) => `if (F.det && F.wear && !conc) {
    let turn = mat2x2f(0.8, 0.6, -0.6, 0.8);
    let kw = ${K};
    let T = matRoadTap(matRoadWEAR, (turn * F.c.p) * kw, turn * F.c.dx, turn * F.c.dy, F, kw);
    let mid = (fract(wl) - 0.5) * F.wp;
    let tr = saturate(1.25 - abs(abs(mid) - min(0.9, F.wp * 0.26)) * 1.5);
    let drip = exp(-mid * mid * 5.0);
    W = vec4f(tr * tr * (3.0 - 2.0 * tr) * (0.25 + T.w * 0.5), drip * (0.1 + T.w * 0.35 + T.y * 0.3), T.z * 0.5, 0.5 + (T.w - 0.5) * 0.7);
  } else if (F.det && F.wear) {
${body}
  }`);
  sub(/let age = clamp\(F\.age \+ \(W\.w - 0\.5\) \* [\d.]+, 0\.0, 1\.0\);/, `let age = clamp(${f(TUNE.age)} + (W.w - 0.5) * 0.2, 0.0, 1.0);`);
  sub(/ \* mix\(vec3f\(1\.0\), clamp\(tint, vec3f\(0\.7\), vec3f\(1\.3\)\), 0\.5\);/, ';');
  return code;
}
