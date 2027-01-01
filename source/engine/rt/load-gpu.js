
import { KERNEL_WGSL, UNJUDGED } from './load-wgsl.js';
import { encBegin, encEnd } from './first2-enc.js';
import { encHold } from './stall-enc.js';
import { CHAIN, withFill } from './mqcodec-fill.js';

const MIP =  `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var dst: texture_storage_2d<rgba8unorm, write>;
fn lin(c: vec3f) -> vec3f { return select(pow((c + 0.055) / 1.055, vec3f(2.4)), c / 12.92, c <= vec3f(0.04045)); }
fn enc(c: vec3f) -> vec3f { return select(1.055 * pow(c, vec3f(1.0 / 2.4)) - 0.055, c * 12.92, c <= vec3f(0.0031308)); }
fn at(p: vec2i, i: i32) -> vec4f { return textureLoad(src, p * 2 + vec2i(i & 1, i >> 1), 0); }
@compute @workgroup_size(8, 8) fn plain(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= textureDimensions(dst))) { return; }
  let p = vec2i(id.xy);
  textureStore(dst, p, (at(p, 0) + at(p, 1) + at(p, 2) + at(p, 3)) * 0.25);
}
@compute @workgroup_size(8, 8) fn color(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= textureDimensions(dst))) { return; }
  let p = vec2i(id.xy); var c = vec3f(0.0); var a = 0.0;
  for (var i = 0; i < 4; i++) { let t = at(p, i); c += lin(t.rgb); a += t.a; }
  textureStore(dst, p, vec4f(enc(c * 0.25), a * 0.25));
}
@compute @workgroup_size(8, 8) fn cover(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= textureDimensions(dst))) { return; }
  let p = vec2i(id.xy); var c = vec3f(0.0); var u = vec3f(0.0); var a = 0.0;
  for (var i = 0; i < 4; i++) { let t = at(p, i); let l = lin(t.rgb); c += l * t.a; u += l; a += t.a; }
  textureStore(dst, p, vec4f(enc(select(u * 0.25, c / max(a, 1e-5), a > 1e-4)), a * 0.25));
}`;

const JOBS = 16, LEVELS = 12, ROOM = 24 << 20, FAITHFUL = 36;
const blocks = (e) => Math.max(1, e >> 2);
const chain = (e) => { const o = [0]; for (; e >= 1; e >>= 1) o.push(o[o.length - 1] + blocks(e) ** 2 * 16); return o; };

const filled = withFill(KERNEL_WGSL);
let dev, pipe, mips, out, errs, back, jobs, jobGroup, words, broken = '';
const scratch = new Map();

async function open(force) {
  const ad = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' });
  if (!ad) return false;
  const info = ad.info ?? {};
  if (!force && (info.isFallbackAdapter || ad.isFallbackAdapter || /swiftshader|llvmpipe|software/i.test(`${info.vendor} ${info.architecture} ${info.description}`))) return false;
  dev = await ad.requestDevice();
  dev.lost.then((i) => { broken = i.message || 'lost'; });
  dev.addEventListener('uncapturederror', (e) => { broken = e.error.message; });
  const C = 4;
  const l0 = dev.createBindGroupLayout({ entries: [
    { binding: 0, visibility: C, texture: { sampleType: 'float', viewDimension: '2d-array' } },
    { binding: 1, visibility: C, buffer: { type: 'storage' } }, { binding: 2, visibility: C, buffer: { type: 'storage' } }, ...(filled ? [CHAIN] : [])] });
  const l1 = dev.createBindGroupLayout({ entries: [{ binding: 0, visibility: C, buffer: { type: 'uniform', hasDynamicOffset: true } }] });
  const l2 = dev.createBindGroupLayout({ entries: [
    { binding: 0, visibility: C, texture: {} }, { binding: 1, visibility: C, storageTexture: { access: 'write-only', format: 'rgba8unorm' } }] });
  const k = dev.createShaderModule({ code: filled ?? KERNEL_WGSL }), m = dev.createShaderModule({ code: MIP });
  const ml = dev.createPipelineLayout({ bindGroupLayouts: [l2] });
  const [p, ...ms] = await Promise.all([
    dev.createComputePipelineAsync({ layout: dev.createPipelineLayout({ bindGroupLayouts: [l0, l1] }), compute: { module: k, entryPoint: 'main' } }),
    ...['plain', 'color', 'cover'].map((entryPoint) => dev.createComputePipelineAsync({ layout: ml, compute: { module: m, entryPoint } })),
  ]);
  pipe = p; mips = ms;
  out = dev.createBuffer({ size: ROOM, usage: 0x84 });
  errs = dev.createBuffer({ size: (UNJUDGED + 1) * 16, usage: 0x8c });
  back = dev.createBuffer({ size: ROOM + JOBS * 16, usage: 9 });
  jobs = dev.createBuffer({ size: JOBS * LEVELS * 256, usage: 0x48 });
  words = new Uint32Array((JOBS * LEVELS * 256) / 4);
  jobGroup = dev.createBindGroup({ layout: l1, entries: [{ binding: 0, resource: { buffer: jobs, size: 48 } }] });
  layout0 = l0; layout2 = l2;
  return true;
}
let layout0, layout2;

function take(e) {
  const list = scratch.get(e) ?? []; scratch.set(e, list);
  const free = list.find((s) => !s.busy);
  if (free) { free.busy = true; return free; }
  const offs = chain(e), n = offs.length - 1;
  const tex = dev.createTexture({ size: [e, e, 1], format: 'rgba8unorm', mipLevelCount: n, usage: 0x0e | 0x10 });
  const v = (l, dimension) => tex.createView({ dimension, baseMipLevel: l, mipLevelCount: 1 });
  const s = { tex, offs, n, busy: true, enc: [], mip: [] }, whole = filled ? [{ binding: CHAIN.binding, resource: tex.createView({ dimension: '2d' }) }] : [];
  for (let l = 0; l < n; l++) {
    s.enc.push(dev.createBindGroup({ layout: layout0, entries: [{ binding: 0, resource: v(l, '2d-array') }, { binding: 1, resource: { buffer: out } }, { binding: 2, resource: { buffer: errs } }, ...whole] }));
    if (l) s.mip.push(dev.createBindGroup({ layout: layout2, entries: [{ binding: 0, resource: v(l - 1, '2d') }, { binding: 1, resource: v(l, '2d') }] }));
  }
  list.push(s);
  return s;
}

async function run(batch) {
  const e = dev.createCommandEncoder();
  e.clearBuffer(errs, 0, JOBS * 16);
  let at = 0, j = 0;
  for (const b of batch) {
    b.s = take(b.edge); b.at = at; at += b.s.offs[b.s.n];
    dev.queue.copyExternalImageToTexture({ source: b.bitmap }, { texture: b.s.tex, premultipliedAlpha: false }, [b.edge, b.edge]);
  }
  const pass = e.beginComputePass();
  for (let l = 1; l < LEVELS; l++) for (const b of batch) {
    if (l >= b.s.n) continue;
    pass.setPipeline(mips[b.kind !== 'color' ? 0 : b.how.mask & 8 ? 2 : 1]);
    pass.setBindGroup(0, b.s.mip[l - 1]);
    const g = Math.ceil((b.edge >> l) / 8); pass.dispatchWorkgroups(g, g);
  }
  pass.setPipeline(pipe);
  batch.forEach((b, i) => {
    const flags = b.kind !== 'color' ? 2 : b.how.mask & 8 ? 4 : 0;
    for (let l = 0; l < b.s.n; l++, j++) {
      const s = b.edge >> l, n = blocks(s);
      words.set([s, s, n, n, 0, n, (b.at + b.s.offs[l]) / 16, l ? UNJUDGED : i, flags, 0], j * 64);
      pass.setBindGroup(0, b.s.enc[l]); pass.setBindGroup(1, jobGroup, [j * 256]);
      pass.dispatchWorkgroups(Math.ceil(n / 8), Math.ceil(n / 8));
    }
  });
  pass.end();
  dev.queue.writeBuffer(jobs, 0, words, 0, j * 64);
  e.copyBufferToBuffer(out, 0, back, 0, at);
  e.copyBufferToBuffer(errs, 0, back, at, JOBS * 16);
  dev.queue.submit([e.finish()]);
  await back.mapAsync(1, 0, at + JOBS * 16);
  const got = back.getMappedRange(0, at + JOBS * 16), err = new Uint32Array(got, at, JOBS * 4);
  const res = batch.map((b, i) => {
    let worst = 0;
    for (let c = 0; c < 4; c++) if (b.how.mask & (1 << c)) worst = Math.max(worst, err[i * 4 + c] * 16);
    const mse = worst / (b.edge * b.edge), db = mse > 0 ? 10 * Math.log10(65025 / mse) : 99;
    const judged = b.how.mode === 'auto' && !b.how.want;
    const r = { id: b.id, cls: b.cls, w: b.w, h: b.h, db: judged ? db : 0, gpu: true };
    if (judged && db < FAITHFUL && b.how.plain) { r.bitmap = b.bitmap; r.size = b.edge * b.edge * 4; }
    else { r.format = 'bc7-rgba-unorm'; r.offs = b.s.offs; r.buf = got.slice(b.at, b.at + b.s.offs[b.s.n]); r.size = r.buf.byteLength; }
    b.s.busy = false;
    return r;
  });
  back.unmap();
  if (broken) throw new Error(broken);
  res.forEach((r, i) => { if (!r.bitmap) batch[i].bitmap.close(); postMessage(r, [r.bitmap ?? r.buf]); });
}

let queue = [], busy = false;
const hold = encHold();
async function pump() {
  if (busy) return;
  busy = true;
  while (queue.length) {
    if (hold.held) await hold.turn(() => postMessage({ gpuMs: 0 }));
    const batch = []; let size = 0;
    while (queue.length && batch.length < JOBS) {
      const n = queue[0].edge * queue[0].edge * 1.4;
      if (batch.length && size + n > ROOM) break;
      batch.push(queue.shift()); size += n;
    }
    const t = performance.now();
    encBegin(); hold.running = true;
    try { if (broken) throw new Error(broken); await run(batch); hold.running = false; encEnd(batch.length); postMessage({ gpuMs: performance.now() - t }); }
    catch (err) {
      broken ||= String(err?.message ?? err);
      hold.running = false;
      encEnd(0);
      for (const b of [...batch, ...queue.splice(0)]) postMessage({ id: b.id, retry: b.bitmap, why: broken }, [b.bitmap]);
    }
  }
  busy = false;
}

onmessage = async ({ data: m }) => {
  if (m.open) { let ok = false; try { ok = await open(m.force); } catch { ok = false; } postMessage({ opened: ok }); return; }
  if (m.close) { dev?.destroy(); close(); return; }
  if (broken) { postMessage({ id: m.id, retry: m.bitmap, why: broken }, [m.bitmap]); return; }
  queue.push(m); pump();
};
