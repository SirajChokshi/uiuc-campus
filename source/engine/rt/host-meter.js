
import { trackFirst4 } from './first4.js';

function block(f = 'rgba8unorm') {
  let m;
  if (f.startsWith('bc')) return [/^bc[14]/.test(f) ? 8 : 16, 4, 4];
  if (f.startsWith('etc2') || f.startsWith('eac')) return [/rgba|rg11/.test(f) ? 16 : 8, 4, 4];
  if ((m = /^astc-(\d+)x(\d+)/.exec(f))) return [16, +m[1], +m[2]];
  if (f.startsWith('depth32float-stencil')) return [8, 1, 1];
  if (f === 'rgb9e5ufloat' || f === 'rgb10a2unorm' || f === 'rgb10a2uint' || f === 'rg11b10ufloat') return [4, 1, 1];
  if ((m = /^(depth|stencil|rgba|bgra|rg|r)(\d+)/.exec(f))) return [(m[1].length > 4 ? 1 : m[1].length) * m[2] / 8, 1, 1];
  return [4, 1, 1];
}
export function textureBytes(d) {
  const s = d.size, [b, bw, bh] = block(d.format);
  let w = s.width ?? s[0], h = (s.height ?? s[1]) ?? 1, l = (s.depthOrArrayLayers ?? s[2]) ?? 1, n = 0;
  for (let i = 0; i < (d.mipLevelCount ?? 1); i++) {
    n += Math.ceil(w / bw) * Math.ceil(h / bh) * l * b;
    w = Math.max(1, w >> 1); h = Math.max(1, h >> 1); if (d.dimension === '3d') l = Math.max(1, l >> 1);
  }
  return n * (d.sampleCount ?? 1);
}

export function trackGpu(device) {
  const G = { buf: 0, tex: 0, target: 0, bufN: 0, texN: 0, peak: 0, pipes: 0, owner: 'other', by: {} };
  const held = new WeakMap();
  const add = (x, kind, n, target) => {
    const o = (G.by[G.owner] ??= { buf: 0, tex: 0 });
    held.set(x, [kind, n, o, target]);
    G[kind] += n; G[kind + 'N']++; o[kind] += n; if (target) G.target += n;
    if (G.buf + G.tex > G.peak) G.peak = G.buf + G.tex;
    return x;
  };
  const cb = device.createBuffer.bind(device), ct = device.createTexture.bind(device);
  device.createBuffer = (d) => add(cb(d), 'buf', d.size, false);
  device.createTexture = (d) => add(ct(d), 'tex', textureBytes(d), !!(d.usage & 0x10));
  for (const k of ['createRenderPipeline', 'createRenderPipelineAsync', 'createComputePipeline', 'createComputePipelineAsync']) {
    const f = device[k].bind(device); device[k] = (d) => { G.pipes++; return f(d); };
  }
  for (const P of [GPUBuffer.prototype, GPUTexture.prototype]) {
    const f = P.destroy;
    P.destroy = function () {
      const h = held.get(this);
      if (h) { held.delete(this); G[h[0]] -= h[1]; G[h[0] + 'N']--; h[2][h[0]] -= h[1]; if (h[3]) G.target -= h[1]; }
      return f.call(this);
    };
  }
  trackFirst4(device);
  return G;
}

let chan = null, wake = null;
export function turn() {
  if (!chan) { chan = new MessageChannel(); chan.port1.onmessage = () => wake(); }
  return new Promise((r) => { wake = r; chan.port2.postMessage(0); });
}

export async function throughput(queue, step, { n = 0, ms = 400, min = 16, max = 2000, dt = 0, depth = 3, guess = 0, warm = 8, yieldEach = true } = {}) {
  await queue.onSubmittedWorkDone();
  const fly = [];
  let est = guess || (dt ? dt * 1000 : 1000 / 60);
  const run = async (count, limit, least, keep) => {
    let done = 0, t0 = 0, t1 = 0, k0 = 0, cpu = 0, sim = 0, i = 0;
    const lead = Math.min(depth, Math.max(0, count - 2)), begin = performance.now();
    for (; i < count; i++) {
      if (i >= least && performance.now() - begin > limit) break;
      const d = dt || Math.min(0.1, Math.max(0.0005, est / 1000));
      const a = performance.now();
      step(d);
      const c = performance.now() - a;
      if (i >= lead) { cpu += c; sim += d; }
      fly.push(queue.onSubmittedWorkDone().then(() => {
        done++;
        const t = performance.now();
        if (done === lead) { t0 = t; k0 = done; }
        t1 = t;
      }));
      if (fly.length >= depth) await fly.shift();
      if (yieldEach) await turn();
      if (!dt && done > 2) est += 0.1 * ((t1 - begin) / done - est);
    }
    await Promise.all(fly.splice(0));
    await queue.onSubmittedWorkDone();
    const end = performance.now(), span = done - k0;
    const out = { ms: span > 0 && t1 > t0 ? (t1 - t0) / span : (end - begin) / Math.max(1, i), cpu: cpu / Math.max(1, i - lead), frames: i, dt: sim / Math.max(1, i - lead), wall: (end - begin) / Math.max(1, i), secs: (end - begin) / 1000 };
    if (!keep) est = out.wall;
    return out;
  };
  if (warm) { const w = await run(warm, Math.max(ms, 200), Math.min(warm, 4), false); if (!guess) est = w.ms; }
  return run(n || max, n ? Infinity : ms, n || min, true);
}
