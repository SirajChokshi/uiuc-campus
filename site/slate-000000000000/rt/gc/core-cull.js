// The culling compute of render-cull.js with its serial steps spread over many threads. Output is the same.
//   finish, finishLate  one thread walked ~450 bins with a dependent load each; now one workgroup scans them
//   pyr0                one thread read ~25 depths in turn; now four share each texel
//   pyr1                levels above the fourth are reduced in workgroup memory
//   group tables        per-thread private arrays become constants; gc-lean's lists skip the lookup
//   fill, fillLate      one index per lane, so that neighbouring lanes write neighbouring words
//   cullLate            counts of hidden clusters are summed per workgroup before one global add
//   hidden              the middle texel and a coarser level settle most boxes early

const swap = (s, a, b) => { if (!s.includes(a)) throw new Error(`cull: anchor missing: ${a.slice(0, 60)}`); return s.replace(a, () => b); };
function cut(src, head) {
  const a = src.indexOf(head);
  if (a < 0) throw new Error(`cull: no ${head}`);
  let i = src.indexOf('{', a) + 1, k = 1;
  for (; k; i++) { const c = src[i]; if (c === '{') k++; else if (c === '}') k--; }
  return { a, b: i, body: src.slice(src.indexOf('{', a) + 1, i - 1) };
}

/** Calls of layout_ in order: [[b0, b1], ...] and the start expression. */
function calls(body) {
  const out = [];
  const re = /layout_\(/g;
  const found = [];
  for (let m; (m = re.exec(body));) {
    let i = m.index + m[0].length, k = 1; const args = []; let from = i;
    for (; k; i++) {
      const c = body[i];
      if (c === '(') k++; else if (c === ')') { if (!--k) args.push(body.slice(from, i).trim()); } else if (c === ',' && k === 1) { args.push(body.slice(from, i).trim()); from = i + 1; }
    }
    found.push({ args, end: i });
  }
  // A call runs after those nested in it.
  let start = null;
  for (const { args: [b0, b1, s] } of found.sort((p, q) => p.end - q.end)) {
    if (start === null) start = s;
    else if (!s.startsWith('layout_(') && s !== 'at') throw new Error('cull: layout order');
    out.push([b0, b1]);
  }
  if (!out.length) throw new Error('cull: no layout');
  return { out, start };
}

const W = 256;

function finishWGSL(src, banks) {
  const lay = cut(src, 'fn layout1(').body;
  const split = lay.includes('ufS');
  const plain = 'if (at + n > U.cap.y) { n = (max(U.cap.y, at) - at) / 3u * 3u; atomicAdd(&ctr[CG + 2u], 1u); }';
  if (!lay.includes(plain) || !lay.includes('atomicStore(&ctr[CBIN + (k0 + i) * 2u + 1u], q); q += atomicLoad(&ctr[CBIN + (k0 + i) * 2u]);') || !lay.includes('atomicAdd(&ctr[CG + 5u], want);')) throw new Error('cull: layout1 has another shape');
  if (split && !lay.includes('let a = UF_AT + ((bank * 4u + ufS) * UF_G + i / per) * 8u;') && !lay.includes('var a = UF_AT + ((bank * 4u + ufS) * UF_G + i / per) * 8u;')) throw new Error('cull: split layout has another shape');
  // gc-lean splits the opaque buckets into more lists, with arguments of their own.
  const wide = /let lnW = ufS == 0u \|\| ufS == 2u; let per = max\(binCount\(b\) \/ select\(UF_G, (\d+)u, lnW\), 1u\);[\s\S]*?if \(lnW\) \{ let q2 = (\d+)u \+ \(\(bank \* 2u \+ ufS \/ 2u\) \* \1u \+ i \/ per\) \* 8u;/.exec(lay);
  if (!wide && lay.includes('lnW')) throw new Error('cull: wide layout has another shape');
  const PER = wide ? `max(binCount(b) / select(UF_G, ${wide[1]}u, s == 0u || s == 2u), 1u)` : 'max(binCount(b) / UF_G, 1u)';
  const ARGS = 'atomicStore(&ctr[a], hi - lo); atomicStore(&ctr[a + 1u], 1u); atomicStore(&ctr[a + 2u], lo);';
  const PUT = wide ? `if (s == 0u || s == 2u) {
            let a2 = ${wide[2]}u + (((id / NB) * 2u + s / 2u) * ${wide[1]}u + i / per) * 8u;
            atomicStore(&ctr[a2], hi - lo); atomicStore(&ctr[a2 + 1u], 1u); atomicStore(&ctr[a2 + 2u], lo);
          }
          if (i / per < UF_G) { ${ARGS} }` : ARGS;
  const F = cut(src, '@compute @workgroup_size(1) fn finish()'), L = cut(src, '@compute @workgroup_size(1) fn finishLate()');
  const f = calls(F.body), l = calls(L.body);
  if (!/^\s*var at = layout_\([\s\S]*\);\s*at = layout_\([\s\S]*\);\s*atomicStore\(&ctr\[CG \+ 7u\], at\);\s*atomicStore\(&ctr\[CG \+ 6u\], min\(atomicLoad\(&ctr\[CG\]\), U\.cap\.x\)\);\s*$/.test(F.body)) throw new Error('cull: finish has another shape');
  if (!/^\s*atomicStore\(&ctr\[CG \+ 7u\], layout_\([\s\S]*\)\);\s*$/.test(L.body)) throw new Error('cull: finishLate has another shape');
  const MAXB = 32 * banks;

  // Each phase: gather bucket sizes, place buckets, scan bins.
  const phase = (name, { out, start }, tail) => {
    const gather = out.map(([b0, b1]) => `  for (var k = 0u; k < BANKS; k++) { let b0 = ${b0}; let b1 = ${b1}; let c = b1 - b0; for (var j = t; j < c; j += ${W}u) { gcId[nb + j] = k * NB + b0 + j; } nb += c; }`).join('\n');
    return `@compute @workgroup_size(${W}) fn ${name}(@builtin(local_invocation_index) t: u32) {
  var nb = 0u;
${gather}
  for (var j = t; j < nb; j += ${W}u) { gcWant[j] = atomicLoad(&ctr[gcId[j] * 8u + 6u]); }
  if (t == 0u) { gcAt = ${start}; }
  workgroupBarrier();
  gcPlace(t, nb);
  workgroupBarrier();
  for (var j = t; j < nb; j += ${W}u) {
    let o = gcId[j] * 8u;
    atomicStore(&ctr[o], gcN[j]); atomicStore(&ctr[o + 1u], 1u); atomicStore(&ctr[o + 2u], gcOff[j]);
  }
  // Bins of every binned bucket, ${W} at a time.
  var base = 0u; var total = 0u;
${out.map(([b0, b1]) => `  for (var b = ${b0}; b < min(${b1}, 5u); b++) { total += binCount(b) * BANKS; }`).join('\n')}
  var carry = 0u;
  for (; base < total; base += ${W}u) {
    let g = base + t;
    var j = 0u; var i = g; var v = 0u; var key = 0u;
    if (g < total) {
      loop { let b = gcId[j] % NB; if (b < 5u) { let c = binCount(b); if (i < c) { break; } i -= c; } j++; }
      key = (gcId[j] / NB) * NBIN + binBase(gcId[j] % NB) + i;
      v = atomicLoad(&ctr[CBIN + key * 2u]);
    }
    let before = gcScan(t, v) + carry;
    if (g < total) {
      // Bins of earlier buckets in this scan are counted too; take them off.
      atomicStore(&ctr[CBIN + key * 2u + 1u], gcOff[j] + (before - gcFirst[j]));
${split ? `      let id = gcId[j]; let b = id % NB; let s = ufSlot(b);
      if (s < 9u) {
        let per = ${PER};
        if ((i + 1u) % per == 0u) {
          let a = UF_AT + (((id / NB) * 4u + s) * UF_G + i / per) * 8u; let end = gcOff[j] + gcN[j];
          let q = gcOff[j] + (before - gcFirst[j]);
          var from_ = q; for (var r = 1u; r < per; r++) { from_ -= atomicLoad(&ctr[CBIN + (key - r) * 2u]); }
          let lo = min(from_, end); let hi = min(q + v, end);
          ${PUT}
        }
      }` : ''}
    }
    carry += gcScanAll;
    workgroupBarrier();
  }
  if (t == 0u) { atomicStore(&ctr[CG + 7u], gcAt); ${tail} }
}
`;
  };

  return { F, L, code: /* wgsl */`
var<workgroup> gcId: array<u32, ${MAXB}>;
var<workgroup> gcWant: array<u32, ${MAXB}>;
var<workgroup> gcN: array<u32, ${MAXB}>;
var<workgroup> gcOff: array<u32, ${MAXB}>;
var<workgroup> gcFirst: array<u32, ${MAXB}>;
var<workgroup> gcS: array<u32, ${W}>;
var<workgroup> gcAt: u32;
var<private> gcScanAll: u32;

/** Exclusive prefix sum over the workgroup. */
fn gcScan(t: u32, v: u32) -> u32 {
  workgroupBarrier();
  gcS[t] = v;
  workgroupBarrier();
  for (var d = 1u; d < ${W}u; d <<= 1u) {
    var x = 0u; if (t >= d) { x = gcS[t - d]; }
    workgroupBarrier();
    gcS[t] += x;
    workgroupBarrier();
  }
  gcScanAll = gcS[${W - 1}u];
  return gcS[t] - v;
}

fn gcPlace(t: u32, nb: u32) {
  let start = gcAt;
  var run = start; var bins = 0u; var want = 0u; var over = false;
  for (var base = 0u; base < nb; base += ${W}u) {
    let j = base + t;
    var v = 0u; var w = 0u;
    if (j < nb) { v = gcWant[j]; if (gcId[j] % NB < 5u) { w = v; } }
    let a = gcScan(t, v) + run; run += gcScanAll;
    let b = gcScan(t, w) + bins; bins += gcScanAll;
    if (j < nb) { gcOff[j] = a; gcN[j] = v; gcFirst[j] = b; }
    want += v;
  }
  gcScan(t, want);
  over = run > U.cap.y;
  workgroupBarrier();
  if (t == 0u) {
    atomicAdd(&ctr[CG + 5u], gcScanAll);
    var at = run;
    if (over) {
      at = start;
      for (var j = 0u; j < nb; j++) {
        var n = gcWant[j];
        if (at + n > U.cap.y) { n = (max(U.cap.y, at) - at) / 3u * 3u; atomicAdd(&ctr[CG + 2u], 1u); }
        gcOff[j] = at; gcN[j] = n; at += n;
      }
    }
    gcAt = at;
  }
}
${phase('finish', f, 'atomicStore(&ctr[CG + 6u], min(atomicLoad(&ctr[CG]), U.cap.x));')}${phase('finishLate', l, '')}` };
}

const PYR0 = /* wgsl */`var<workgroup> gcQ: array<f32, 256>;
@compute @workgroup_size(8, 8, 4) fn pyr0(@builtin(global_invocation_id) g: vec3u, @builtin(local_invocation_id) li: vec3u) {
  let S = vec2f(U.scr.xy); let P = vec2f(U.pyr.xy);
  let a = vec2u(floor(vec2f(g.xy) * S / P)); let b = min(vec2u(ceil(vec2f(g.xy + 1u) * S / P)), U.scr.xy);
  var d = 0.0;
  // Each of four lanes takes every fourth row.
  for (var y = a.y + li.z; y < b.y; y += 4u) {
    for (var x = a.x; x < b.x; x += 4u) {
      let e = b.x - 1u;
      let m0 = textureLoad(depthTex, vec2u(x, y), 0); let m1 = textureLoad(depthTex, vec2u(min(x + 1u, e), y), 0);
      let m2 = textureLoad(depthTex, vec2u(min(x + 2u, e), y), 0); let m3 = textureLoad(depthTex, vec2u(min(x + 3u, e), y), 0);
      d = max(d, max(max(m0, m1), max(m2, m3)));
    }
  }
  let k = li.y * 8u + li.x;
  gcQ[li.z * 64u + k] = d;
  workgroupBarrier();
  d = max(max(gcQ[k], gcQ[k + 64u]), max(gcQ[k + 128u], gcQ[k + 192u]));
  if (li.z == 0u) { tile[k] = d; work[pyrOff(0u) + g.y * U.pyr.x + g.x] = bitcast<u32>(d); }
  for (var l = 1u; l < 4u; l++) {
    workgroupBarrier();
    let st = 1u << l; let h = st >> 1u;
    let on = li.z == 0u && (li.x % st) == 0u && (li.y % st) == 0u;
    if (on) {
      d = max(max(tile[k], tile[k + h]), max(tile[k + h * 8u], tile[k + h * 9u]));
      tile[k] = d;
      work[pyrOff(l) + (g.y >> l) * (U.pyr.x >> l) + (g.x >> l)] = bitcast<u32>(d);
    }
  }
}`;

// Level 3 holds at most 64 x 64 texels and level 4 at most 32 x 32.
const PYR1 = /* wgsl */`var<workgroup> gcP: array<u32, 1024>;
@compute @workgroup_size(256) fn pyr1(@builtin(local_invocation_index) i: u32) {
  if (U.pyr.z <= 4u) { return; }
  var w = U.pyr.x >> 4u; var h = U.pyr.y >> 4u;
  var o = pyrOff(4u); let po = pyrOff(3u); let pw = w * 2u;
  for (var k = i; k < w * h; k += 256u) {
    let s = po + (k / w) * 2u * pw + (k % w) * 2u;
    let v = max(max(work[s], work[s + 1u]), max(work[s + pw], work[s + pw + 1u]));
    gcP[k] = v; work[o + k] = v;
  }
  for (var l = 5u; l < U.pyr.z; l++) {
    workgroupBarrier();
    let qw = w; o += w * h; w >>= 1u; h >>= 1u;
    var v = 0u;
    if (i < w * h) { let s = (i / w) * 2u * qw + (i % w) * 2u; v = max(max(gcP[s], gcP[s + 1u]), max(gcP[s + qw], gcP[s + qw + 1u])); }
    workgroupBarrier();
    if (i < w * h) { gcP[i] = v; work[o + i] = v; }
  }
}`;


/** Smaller exact savings in the other kernels. Each applies where its code is recognised. */
function more(s) {
  s = s.replace('var g = ufGroup(c.mat); let ln = c.info >> 24u;\n      if (wide && ln != 0u) { g = ln - 1u; }',
    'let ln = c.info >> 24u; var g = ln - 1u;\n      if (!(wide && ln != 0u)) { g = ufGroup(c.mat); }');

  // The coarser level holds the largest depth of the texels below it, so one read can settle the answer.
  s = s.replace('  let w = U.pyr.x >> l; let base = pyrOff(l);\n  for (var y = i0.y; y <= i1.y; y++) {',
    `  let w = U.pyr.x >> l; let base = pyrOff(l);
  let mid = (i0 + i1) / 2u;
  if (bitcast<f32>(work[base + mid.y * w + mid.x]) >= lo.z) { return false; }
  let up = min(l + 3u, U.pyr.z - 1u);
  if (up > l) {
    let u0 = i0 >> vec2u(up - l); let u1 = i1 >> vec2u(up - l); let uw = U.pyr.x >> up; let ub = pyrOff(up);
    if (all(u1 - u0 <= vec2u(1u))) {
      let far = max(max(work[ub + u0.y * uw + u0.x], work[ub + u0.y * uw + u1.x]), max(work[ub + u1.y * uw + u0.x], work[ub + u1.y * uw + u1.x]));
      if (bitcast<f32>(far) < lo.z) { return true; }
    }
  }
  for (var y = i0.y; y <= i1.y; y++) {`);

  const two = s.includes('let a = srcAt(e.first, t); let b = srcAt(e.first, t + 1u); let c = srcAt(e.first, t + 2u);');
  const loop = /    for \(var t = lane \* 3u; t < cnt; t \+= 48u\) \{\n      let a = srcAt\(e\.first(, | \+ )t\);[^\n]*\n      dst\[o \+ t\] = tag \| a;\n      dst\[o \+ t \+ 1u\] = tag \| select\(b, c, flip\);\n      dst\[o \+ t \+ 2u\] = tag \| select\(c, b, flip\);\n    \}/;
  const at = (t) => (two ? `srcAt(e.first, ${t})` : `srcAt(e.first + ${t})`);
  // The renderer stores whole triangles only.
  s = s.replace(loop, () => `    let whole = cnt - cnt % 3u;
    if (flip) {
      for (var t = lane; t < whole; t += 16u) { let k = t % 3u; dst[o + t] = tag | ${at('t + select(0u, select(0xffffffffu, 1u, k == 1u), k != 0u)')}; }
    } else {
      for (var t = lane; t < whole; t += 16u) { dst[o + t] = tag | ${at('t')}; }
    }`);

  const late = /@compute @workgroup_size\(64\) fn cullLate\(@builtin\(global_invocation_id\) g: vec3u, @builtin\(num_workgroups\) n: vec3u\) \{([\s\S]*?)if \(hidden\(U\.vp, p, e, false\)\) \{ drop\(c\); continue; \}([\s\S]*?)\n\}/.exec(s);
  if (late && s.includes('fn drop(c: Cl) { atomicAdd(&ctr[CG + 3u], 1u); atomicAdd(&ctr[CG + 8u], c.count); }') && !/\breturn\b/.test(late[0])) {
    s = s.replace(late[0], () => `var<workgroup> gcDrop: array<atomic<u32>, 2>;
@compute @workgroup_size(64) fn cullLate(@builtin(global_invocation_id) g: vec3u, @builtin(num_workgroups) n: vec3u, @builtin(local_invocation_index) li: u32) {
  var dn = 0u; var di = 0u;${late[1]}if (hidden(U.vp, p, e, false)) { dn++; di += c.count; continue; }${late[2]}
  if (dn > 0u) { atomicAdd(&gcDrop[0], dn); atomicAdd(&gcDrop[1], di); }
  workgroupBarrier();
  if (li == 0u) { let k = atomicLoad(&gcDrop[0]); if (k > 0u) { atomicAdd(&ctr[CG + 3u], k); atomicAdd(&ctr[CG + 8u], atomicLoad(&gcDrop[1])); } }
}`);
  }
  return s;
}

/** The culling shader with the faster steps. Throws when its shape is unknown. */
export function cullWGSL(src) {
  const banks = +(/const BANKS = (\d+)u;/.exec(src)?.[1] ?? 0);
  if (!banks) throw new Error('cull: no bank count');
  let s = src.replace(/var<private> (\w+): (array<u32, \d+>) = /g, 'const $1: $2 = ');
  const put = (head, expect, code) => { const c = cut(s, head); if (!c.body.includes(expect)) throw new Error(`cull: ${head} has another shape`); s = s.slice(0, c.a) + code + s.slice(c.b); };
  put('@compute @workgroup_size(8, 8) fn pyr0(', 'd = max(d, textureLoad(depthTex, vec2u(x, y), 0));', PYR0);
  put('@compute @workgroup_size(256) fn pyr1(', 'work[o + k] = max(max(work[s], work[s + 1u]), max(work[s + pw], work[s + pw + 1u]));', PYR1);
  const { F, L, code } = finishWGSL(s, banks);
  const [x, y] = F.a < L.a ? [F, L] : [L, F];
  return more(s.slice(0, x.a) + s.slice(x.b, y.a) + s.slice(y.b) + code);
}

// The kernels rewritten above and those that read the group tables.
const CHANGED = new Set(['finish', 'finishLate', 'pyr0', 'pyr1', 'cullStatic', 'expand', 'cullLate', 'fill', 'fillLate']);

const PASSES = new Set(['cull', 'cull-late', 'pyramid']);

/** Builds the faster kernels in place of the renderer's. With `both`, the originals are kept for live toggling. */
export function cullSwap(d, on, note, built, both) {
  const mk = d.createShaderModule, mkc = d.createComputePipelineAsync;
  const mods = new WeakMap(), back = new Map();
  let n = 0;
  d.createShaderModule = function (desc) {
    const m = mk.call(this, desc);
    if (desc?.label === 'slate-cull') {
      try { d.pushErrorScope('validation'); mods.set(m, mk.call(this, { label: 'gc-core cull', code: cullWGSL(desc.code) })); d.popErrorScope(); } catch (e) { note(e); }
    }
    return m;
  };
  d.createComputePipelineAsync = function (desc) {
    const c = desc?.compute, m = c && CHANGED.has(c.entryPoint) && mods.get(c.module);
    if (!m) return mkc.call(this, desc);
    const q = mkc.call(this, { ...desc, compute: { ...c, module: m } }).then((p) => { built(++n); return p; }, (e) => { note(`${c.entryPoint}: ${e?.message ?? e}`); return null; });
    if (!both) return q.then((p) => p ?? mkc.call(this, desc));
    return Promise.all([mkc.call(this, desc), q]).then(([a, b]) => { if (b) back.set(b, a); return b ?? a; });
  };
  // Each kernel stands alone: all of them write what the originals write.
  if (both && globalThis.GPUCommandEncoder) {
    const P = GPUCommandEncoder.prototype, begin = P.beginComputePass;
    P.beginComputePass = function (desc) {
      const p = begin.call(this, desc);
      if (back.size && PASSES.has(desc?.label) && !on()) { const set = p.setPipeline; p.setPipeline = function (x) { return set.call(this, back.get(x) ?? x); }; }
      return p;
    };
  }
}
