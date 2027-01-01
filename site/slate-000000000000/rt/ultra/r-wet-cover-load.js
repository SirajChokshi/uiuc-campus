// Fetches tiles of the shelter map by byte range and unpacks them into texels.
import { toHalf } from '../shade-gpu.js';
import { V2, decodeTile, solidOf, crownOf } from './r-wet-cover-codec.js';

const inflate = async (b) => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());

/** Reads ranges of one file. Nearby ranges go in one request; recent ones are kept up to `cap` bytes. */
export function ranger(ctx, file, cap = 1 << 20) {
  // ctx.get drops request headers, so ask the app directly.
  const app = ctx.app, get = (init) => (app?.get ? app.get(`ultra/${ctx.name ?? 'r-wet'}/${file}`, init) : ctx.get(file, init));
  const kept = new Map(), st = { reads: 0, bytes: 0, held: 0 };
  let whole = null;
  const keep = (o, b) => {
    kept.set(o, b); st.held += b.length;
    for (const [k, v] of kept) { if (st.held <= cap) break; kept.delete(k); st.held -= v.length; }
  };
  /** `list` of [off, len]. Returns a Map off -> bytes. */
  async function read(list) {
    const out = new Map(), need = [];
    for (const [o, l] of list) {
      if (whole) { out.set(o, whole.subarray(o, o + l)); continue; }
      const b = kept.get(o);
      if (b) { kept.delete(o); kept.set(o, b); out.set(o, b); } else need.push([o, l]);
    }
    need.sort((a, b) => a[0] - b[0]);
    const runs = [];
    for (const r of need) {
      const last = runs[runs.length - 1];
      if (last && r[0] - last.hi <= 16384) { last.hi = Math.max(last.hi, r[0] + r[1]); last.r.push(r); } else runs.push({ lo: r[0], hi: r[0] + r[1], r: [r] });
    }
    await Promise.all(runs.map(async (run) => {
      const res = await get({ headers: { range: `bytes=${run.lo}-${run.hi - 1}` } });
      const b = new Uint8Array(await res.arrayBuffer());
      st.reads++; st.bytes += b.length;
      if (res.status !== 206) {
        // The server ignored the range and sent the whole file.
        whole = b; kept.clear(); st.held = b.length;
        for (const [o, l] of run.r) out.set(o, b.subarray(o, o + l));
        return;
      }
      if (b.length < run.hi - run.lo) throw new Error(`${file}: short read`);
      for (const [o, l] of run.r) { const t = b.slice(o - run.lo, o - run.lo + l); out.set(o, t); keep(o, t); }
    }));
    return out;
  }
  return { read, st };
}

export function lattice(g, L, S, x, z) {
  const gx = (x + 0.5) / S, gz = (z + 0.5) / S, i = Math.min(L - 1, gx | 0), j = Math.min(L - 1, gz | 0), a = gx - i, b = gz - j, k = j * (L + 1) + i;
  return (g[k] * (1 - a) + g[k + 1] * a) * (1 - b) + (g[k + L + 1] * (1 - a) + g[k + L + 2] * a) * b;
}

/** Unpacks tiles of either version into rgba16float cover texels and rg8 ground texels. */
export function unpacker(M) {
  const N = M.tiles.n, L = M.lat, S = N / L, v2 = M.version === 2, F = M.format ?? V2;
  const px = new Uint16Array(N * N * 4), gp = new Uint8Array(N * N * 2);
  const f = v2 ? F.f : { solid: 1, crown: 1, dense: 1, kind: 1, low: 1 };
  const solidH = Float32Array.from({ length: 256 }, (_, c) => (!c ? -50 : v2 ? solidOf(c) : c * M.step));
  const crownH = Float32Array.from({ length: 256 }, (_, c) => (v2 ? crownOf(c) : c));
  const top = v2 ? F.dens : 7;
  const lowB = Uint8Array.from({ length: 256 }, (_, c) => Math.round((255 * Math.min(c, F.lows)) / F.lows));
  const idx = (m) => Int32Array.from({ length: N }, (_, i) => (i / m) | 0);
  const iS = idx(f.solid), iC = idx(f.crown), iD = idx(f.dense), iK = idx(f.kind), iL = idx(f.low);
  const wS = N / f.solid, wC = N / f.crown, wD = N / f.dense, wK = N / f.kind, wL = N / f.low;
  // Coarse crown density is spread smoothly over the finer texels.
  const D = f.dense, soft = new Float32Array(N), lo = new Int32Array(N), hi = new Int32Array(N);
  for (let i = 0; i < N; i++) { const t = Math.min(wD - 1, Math.max(0, (i + 0.5) / D - 0.5)); lo[i] = t | 0; hi[i] = Math.min(wD - 1, lo[i] + 1); soft[i] = t - lo[i]; }
  const densH = Uint16Array.from({ length: 65 }, (_, c) => toHalf(c / 64));

  return async function unpack(bytes) {
    const b = await inflate(bytes);
    let g, roof = null, solid, crown, dense, kind = null, low = null;
    if (v2) ({ g, planes: { roof, solid, crown, dense, kind, low } } = decodeTile(b, F));
    else {
      const head = (L + 1) ** 2 * 4;
      g = new Float32Array(b.buffer, 0, (L + 1) ** 2); solid = b.subarray(head, head + N * N);
      const t = b.subarray(head + N * N, head + 2 * N * N);
      crown = t.map((v) => v >> 3); dense = t.map((v) => v & 7);
    }
    const wall = new Uint8Array(N * N);
    for (let z = 0; z < N; z++) {
      const rS = iS[z] * wS, rC = iC[z] * wC, rD = iD[z] * wD, rK = iK[z] * wK, rL = iL[z] * wL, r0 = lo[z] * wD, r1 = hi[z] * wD, vz = soft[z];
      for (let x = 0; x < N; x++) {
        const c = z * N + x, y = lattice(g, L, S, x, z), s = roof && !roof[c] ? -50 : solidH[solid[rS + iS[x]]];
        let d = dense[rD + iD[x]] / top, t = crown[rC + iC[x]];
        if (D > 1) {
          const a = lo[x], e = hi[x], u = soft[x];
          d = ((dense[r0 + a] * (1 - u) + dense[r0 + e] * u) * (1 - vz) + (dense[r1 + a] * (1 - u) + dense[r1 + e] * u) * vz) / top;
          // Texels at the rim of a crown borrow its height.
          if (d > 0 && !t) {
            const ci = iC[x], cj = iC[z];
            t = (ci > 0 && crown[rC + ci - 1]) || (ci < wC - 1 && crown[rC + ci + 1]) || (cj > 0 && crown[rC - wC + ci]) || (cj < wC - 1 && crown[rC + wC + ci]) || 0;
          }
        }
        px[c * 4] = toHalf(y); px[c * 4 + 1] = toHalf(y + s);
        px[c * 4 + 2] = toHalf(t && d > 0 ? y + crownH[t] : y - 50); px[c * 4 + 3] = t ? densH[Math.round(d * 64)] : 0;
        if (s > 3) wall[c] = 1;
        if (kind) { gp[c * 2] = kind[rK + iK[x]] * 16; gp[c * 2 + 1] = lowB[low[rL + iL[x]]]; }
      }
    }
    return { g, wall, kind, low, px, gp };
  };
}
