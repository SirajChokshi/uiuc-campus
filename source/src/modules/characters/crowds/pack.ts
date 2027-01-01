import { Shape, areaOf, type Added } from './reshape.ts';
import { Vertices, settle } from './settle.ts';
import { PART_STRAY, reduce, reducePart } from './simplify.ts';

export type Texels = Uint8Array | Uint8ClampedArray;

export interface Part {
  pos: Float32Array; nrm: Float32Array; uv: Float32Array; bones: Float32Array; weights: Float32Array; index: Uint32Array;
  gain: [number, number, number];
  map: Texels | null; mask: Texels | null; normal: Texels | null; rough: Texels | null; ao: Texels | null;
  roughness: number; bump: [number, number]; shade: number;
  cut: number;
  look?: Float32Array | null;
  kit?: { runs: [number, number][]; hair: Uint8Array;   texels?: { facial: Uint8Array | null } };
}
export interface Job { parts: Part[]; channels: number[]; limbs: number[]; budgets: number[]; N: number; S: number;   kit?: string[] }

export interface Merged {
  pos: Float32Array; nrm: Float32Array; uv: Float32Array;
  bind: Float32Array;
  more?: Float32Array;
  look?: Float32Array;
  lods: Uint32Array[];
  color: Uint8Array;
  surface: Uint8Array | null;
  kit?: number[][];
  texels?: boolean;
}

export function layout(count: number): [number, number, number][] {
  const k = count <= 1 ? 1 : count <= 4 ? 2 : 4;
  return Array.from({ length: count }, (_, i) => [(i % k) / k, Math.floor(i / k) / k, 1 / k]);
}

const PROBES = [[0, 1], [0, 0.5], [1, 0.5], [2, 0.5], [0, 0.15], [1, 0.15], [2, 0.15]];
const WEIGHTS = [0.3, 0.3, 0.3, 1, 1, 0.5, 0.4, 0.4, 0.4, 2, 2, 2, 2];
const PART_WEIGHTS = WEIGHTS.map((w) => w * 0.1);
const SHAPE_WEIGHTS = [0.01, 0.01, 0.01, 0.2, 0.2, 0.2, 0.2];
const TINY = 0.02;
const LEAN: Record<string, number> = { body: -0.3, head: -0.3, hair: 0.3, top: -0.4, outer: 0.5 };
const byte = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v);

export const texelCode = (ch: number, w: number) => (ch ? ch * 32 + Math.round((Math.min(255, Math.max(0, w)) * 31) / 255) : 0);

export function merge({ parts, channels, limbs, budgets, N, S, kit }: Job): Merged | null {
  const wide = kit ? 6 : 4, owned: number[][] = kit ? kit.map(() => []) : [];
  const rects = layout(parts.length), color = new Uint8Array(N * N * 4), surface = S ? new Uint8Array(S * S * 4) : null;
  const P: number[] = [], Nr: number[] = [], U: number[] = [], B: number[] = [], I: number[] = [], C: number[] = [], K: number[] | null = parts.some((p) => p.look) ? [] : null, X: number[] | null = kit ? [] : null;
  parts.forEach((p, k) => {
    const [rx, ry, rs] = rects[k], n = Math.floor(N * rs), ox = Math.floor(N * rx), oy = Math.floor(N * ry), col = p.map, mask = p.mask;
    const inset = parts.length > 1 ? 1 : 0, place = (q: number, o: number) => (o + Math.min(1, Math.max(0, q)) * (n - 2 * inset) + inset) / N;
    const chan = new Uint8Array(n * n), weight = new Uint8Array(n * n);
    if (mask) for (const c of channels) for (let i = 0; i < n * n; i++) { const w = mask[i * 4 + c]; if (w > weight[i]) { weight[i] = w; chan[i] = c + 1; } }
    const own = p.kit?.texels;
    if (own && mask) {
      for (let i = 0; i < n * n; i++) {
        const h = own.facial?.[i] ?? 0;
        if (h > 0) { chan[i] = 6; weight[i] = h; }
      }
    }

    const fill = [0, 0, 0];
    if (p.cut && col) {
      let kept = 0;
      for (let i = 0; i < n * n; i++) if (col[i * 4 + 3] >= p.cut) { kept++; for (let c = 0; c < 3; c++) fill[c] += col[i * 4 + c]; }
      if (!kept) return;
      for (let c = 0; c < 3; c++) fill[c] /= kept;
    }
    const ramp = p.gain.map((k) => Uint8ClampedArray.from({ length: 256 }, (_, v) => v * k));
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const i = y * n + x, o = ((oy + y) * N + ox + x) * 4;
      if (!col) { color[o] = ramp[0][255]; color[o + 1] = ramp[1][255]; color[o + 2] = ramp[2][255]; }
      else if (p.cut) { const a = col[i * 4 + 3] / 255; for (let c = 0; c < 3; c++) color[o + c] = (col[i * 4 + c] * a + fill[c] * (1 - a)) * p.gain[c]; }
      else { color[o] = ramp[0][col[i * 4]]; color[o + 1] = ramp[1][col[i * 4 + 1]]; color[o + 2] = ramp[2][col[i * 4 + 2]]; }
      color[o + 3] = own ? texelCode(chan[i], weight[i]) : weight[i];
    }
    if (surface) {
      const s = Math.floor(S * rs), sx = Math.floor(S * rx), sy = Math.floor(S * ry), nm = p.normal, rm = p.rough, ao = p.ao;
      for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
        const i = (y * s + x) * 4, o = ((sy + y) * S + sx + x) * 4;
        surface[o] = nm ? byte(127.5 + (nm[i] - 127.5) * p.bump[0]) : 128;
        surface[o + 1] = nm ? byte(127.5 + (nm[i + 1] - 127.5) * p.bump[1]) : 128;
        surface[o + 2] = byte((rm ? rm[i + 1] : 255) * p.roughness);
        surface[o + 3] = ao ? byte(255 + (ao[i] - 255) * p.shade) : 255;
      }
      if (p.look && p.map) stamp(surface, S, sx, sy, s, p, p.look);
    }

    const { pos, nrm, uv, bones, weights, index } = p, count = pos.length / 3, near = new Int32Array(count * wide), tris: number[] = [], votes = new Array<number>(wide).fill(0);
    const owner = p.kit ? new Int32Array(index.length) : null;
    if (owner) { let at = 0; for (const [part, len] of p.kit!.runs) { owner.fill(part, at, at + len); at += len; } }
    const owners: number[] = [];
    const px = (q: number) => Math.min(n - 1, Math.max(0, Math.floor(q * n)));
    for (let t = 0; t < index.length; t += 3) {
      let best = 0;
      const hair = p.kit?.hair;
      if (own) {
        if (hair && hair[index[t]] + hair[index[t + 1]] + hair[index[t + 2]] >= 2) {
          if (p.cut && col && col[(px(uv[index[t] * 2 + 1]) * n + px(uv[index[t] * 2])) * 4 + 3] < p.cut * 0.6) continue;
          cover(color, N, ox, oy, n, uv, index[t], index[t + 1], index[t + 2], texelCode(5, 255));
        } else if (p.cut && col) {
          const a = index[t] * 2, b = index[t + 1] * 2, c = index[t + 2] * 2;
          if (col[(px((uv[a + 1] + uv[b + 1] + uv[c + 1]) / 3) * n + px((uv[a] + uv[b] + uv[c]) / 3)) * 4 + 3] < p.cut * 0.6) continue;
        }
        tris.push(index[t], index[t + 1], index[t + 2], 1); owners.push(owner![t]);
        continue;
      }
      if (hair && hair[index[t]] + hair[index[t + 1]] + hair[index[t + 2]] >= 2) {
        if (p.cut && col && col[(px(uv[index[t] * 2 + 1]) * n + px(uv[index[t] * 2])) * 4 + 3] < p.cut * 0.6) continue;
        cover(color, N, ox, oy, n, uv, index[t], index[t + 1], index[t + 2]);
        tris.push(index[t], index[t + 1], index[t + 2], 5); owners.push(owner![t]);
        continue;
      }
      if (mask || p.cut) {
        const a = index[t] * 2, b = index[t + 1] * 2, c = index[t + 2] * 2, cu = (uv[a] + uv[b] + uv[c]) / 3, cv = (uv[a + 1] + uv[b + 1] + uv[c + 1]) / 3;
        votes.fill(0);
        let cover = 0;
        for (const [e, f] of PROBES) {
          const v = index[t + e] * 2, q = px(uv[v + 1] + (cv - uv[v + 1]) * f) * n + px(uv[v] + (cu - uv[v]) * f);
          votes[chan[q]] += weight[q];
          if (col) cover += col[q * 4 + 3];
        }
        votes[0] = 0;
        if (p.cut && col && cover / PROBES.length < p.cut * 0.6) continue;
        for (let v = 1; v < wide; v++) if (votes[v] > votes[best]) best = v;
        if (best) for (let e = 0; e < 3; e++) near[index[t + e] * wide + best] += votes[best];
      }
      tris.push(index[t], index[t + 1], index[t + 2], best);
      if (owner) owners.push(owner[t]);
    }
    const remap = new Map<number, number>();
    for (let t = 0; t < tris.length; t += 4) {
      let ch = tris[t + 3];
      if (!ch) { let top = 0; for (let e = 0; e < 3; e++) for (let v = 1; v < wide; v++) { const w = near[tris[t + e] * wide + v]; if (w > top) { top = w; ch = v; } } }
      for (let e = 0; e < 3; e++) {
        const v = tris[t + e], key = v * wide + ch;
        let j = remap.get(key);
        if (j === undefined) {
          remap.set(key, (j = P.length / 3));
          P.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]); Nr.push(nrm[v * 3], nrm[v * 3 + 1], nrm[v * 3 + 2]);
          U.push(place(uv[v * 2], ox), place(uv[v * 2 + 1], oy));
          if (X) fourBones(bones, weights, v * 4, ch, B, X);
          else {
            const w0 = weights[v * 4], w1 = weights[v * 4 + 1];
            B.push(bones[v * 4], w1 > 0 ? bones[v * 4 + 1] : bones[v * 4], w0 / Math.max(w0 + w1, 1e-6), ch);
          }
          K?.push(p.look ? p.look[v * 4] : 0, p.look ? p.look[v * 4 + 1] : 0);
          const q = (px(uv[v * 2 + 1]) * n + px(uv[v * 2])) * 4;
          C.push(col ? col[q] / 255 : 0, col ? col[q + 1] / 255 : 0, col ? col[q + 2] / 255 : 0);
        }
        (owner ? owned[owners[t / 4]] : I).push(j);
      }
    }
  });
  const count = P.length / 3;
  if (!count) return null;
  const pos = Float32Array.from(P), nrm = Float32Array.from(Nr), uv = Float32Array.from(U), bind = Float32Array.from(B), src = Uint32Array.from(I);
  const attrs = new Float32Array(count * 13);
  for (let i = 0, o = 0; i < count; i++, o += 13) {
    attrs[o] = nrm[i * 3]; attrs[o + 1] = nrm[i * 3 + 1]; attrs[o + 2] = nrm[i * 3 + 2]; attrs[o + 3] = uv[i * 2]; attrs[o + 4] = uv[i * 2 + 1]; attrs[o + 5] = bind[i * 4 + 3];
    attrs[o + 6] = C[i * 3]; attrs[o + 7] = C[i * 3 + 1]; attrs[o + 8] = C[i * 3 + 2];
    const w = bind[i * 4 + 2], l0 = limbs[bind[i * 4]] ?? -1, l1 = limbs[bind[i * 4 + 1]] ?? -1;
    if (l0 >= 0) attrs[o + 9 + l0] += w;
    if (l1 >= 0) attrs[o + 9 + l1] += 1 - w;
  }
  const lods: Uint32Array[] = [];
  if (kit) {
    const lists = owned.map((l) => Uint32Array.from(l)), added: Added = { from: [], like: [], uv: [] }, shapes: (Shape | undefined)[] = [];
    const keep = new Float32Array(count * SHAPE_WEIGHTS.length);
    for (let i = 0; i < count; i++) {
      const o = i * SHAPE_WEIGHTS.length;
      keep.set(attrs.subarray(i * 13, i * 13 + 3), o); keep.set(attrs.subarray(i * 13 + 9, i * 13 + 13), o + 3);
    }
    const texels = parts.some((p) => p.kit?.texels), cell = (q: number) => Math.min(N - 1, Math.max(0, Math.floor(q * N)));
    const kind = (u: number, v: number) => { const a = color[(cell(v) * N + cell(u)) * 4 + 3]; return texels ? a >> 5 : +(a > 127); };
    const ends = foldKit(lists, kit, budgets, (i, b) => {
      const l = lists[i], c = reducePart(l, pos, attrs, PART_WEIGHTS, b);
      if (!c || c.length <= Math.max(1, Math.floor(b)) * 3) return c;
      const r = (shapes[i] ??= new Shape(l, pos, nrm, uv, keep, SHAPE_WEIGHTS, kind)).cut(b, PART_STRAY, added);
      return r.length < c.length ? r : c;
    }, (i) => kit[i] === 'acc' && areaOf(lists[i], pos) < TINY, lods);
    if (!ends) return null;
    const grow = (a: Float32Array, n: number) => {
      const out = new Float32Array(a.length + added.from.length * n);
      out.set(a);
      added.from.forEach((v, i) => out.set(a.subarray(v * n, v * n + n), a.length + i * n));
      return out;
    };
    const uvs = grow(uv, 2);
    uvs.set(added.uv, uv.length);
    const binds = grow(bind, 4);
    added.like.forEach((v, i) => { binds[bind.length + i * 4 + 3] = bind[v * 4 + 3]; });
    const V = new Vertices(grow(pos, 3), grow(nrm, 3), uvs, binds, K && grow(Float32Array.from(K), 2), grow(Float32Array.from(X!), 4));
    ends.forEach((e, l) => e.forEach((to, i) => {
      const from = i ? e[i - 1] : 0, cut = lods[l].subarray(from, to);
      if (cut.length && cut.length < lists[i].length) lods[l].set(settle(V, lists[i], cut, LEAN[kit[i]] ?? 0), from);
    }));
    const f32 = (a: number[]) => Float32Array.from(a);
    return { pos: f32(V.pos), nrm: f32(V.nrm), uv: f32(V.uv), bind: f32(V.bind), more: f32(V.more), ...(V.look && { look: f32(V.look) }), lods, color, surface, kit: ends, ...(texels && { texels }) };
  }
  for (const b of budgets) {
    const from = lods.length && src.length > 3 * 8000 ? lods[lods.length - 1] : src, l = reduce(from, pos, attrs, WEIGHTS, b);
    if (!l) return null;
    lods.push(l);
  }
  return { pos, nrm, uv, bind, ...(K && { look: Float32Array.from(K) }), lods, color, surface };
}

function fourBones(bones: Float32Array, weights: Float32Array, o: number, ch: number, B: number[], X: number[]) {
  const b = [bones[o], bones[o + 1], bones[o + 2], bones[o + 3]], w = [weights[o], weights[o + 1], weights[o + 2], weights[o + 3]];
  for (let i = 1; i < 4; i++) for (let j = i; j > 0 && w[j] > w[j - 1]; j--) { [w[j], w[j - 1]] = [w[j - 1], w[j]]; [b[j], b[j - 1]] = [b[j - 1], b[j]]; }
  const all = Math.max(w[0] + w[1] + w[2] + w[3], 1e-6);
  B.push(b[0], w[1] > 0 ? b[1] : b[0], w[0] / Math.max(w[0] + w[1], 1e-6), ch);
  X.push(b[2], Math.max(0, w[2]) / all, b[3], Math.max(0, w[3]) / all);
}

function foldKit(parts: Uint32Array[], slots: string[], budgets: number[], cut: (i: number, tris: number) => Uint32Array | null, tiny: (i: number) => boolean, lods: Uint32Array[]) {
  const most = new Map<string, number>();
  parts.forEach((l, i) => most.set(slots[i], Math.max(most.get(slots[i]) ?? 0, l.length / 3)));
  const heaviest = [...most.values()].reduce((a, b) => a + b, 0), ends: number[][] = [];
  let finer = parts;
  for (const [level, b] of budgets.entries()) {
    let k = heaviest <= b ? 1 : Math.max(0, b - most.size) / heaviest;
    const last = level > 0 && level === budgets.length - 1 && k < 1, out: Uint32Array[] = [];
    const share = (i: number) => Math.min(parts[i].length / 3, 1 + Math.floor((parts[i].length / 3) * k));
    for (const [i, l] of parts.entries()) {
      if (!l.length || k === 1) { out.push(l); continue; }
      if (last && tiny(i)) { out.push(new Uint32Array(0)); continue; }
      const c = cut(i, share(i));
      if (!c) return null;
      out.push(c.length > finer[i].length ? finer[i] : c);
    }
    for (let pass = 0; pass < 4 && k < 1; pass++) {
      const worn = new Map<string, number>();
      out.forEach((l, i) => worn.set(slots[i], Math.max(worn.get(slots[i]) ?? 0, l.length / 3)));
      const total = [...worn.values()].reduce((a, c) => a + c, 0);
      if (total <= b) break;
      const was = parts.map((_, i) => share(i));
      k *= (b - most.size) / total;
      for (const [i, l] of out.entries()) {
        if (!l.length || l.length / 3 > was[i]) continue;
        const c = cut(i, share(i));
        if (c && c.length < l.length) out[i] = c;
      }
    }
    finer = out;
    const all = new Uint32Array(out.reduce((s, l) => s + l.length, 0));
    let at = 0;
    ends.push(out.map((l) => { all.set(l, at); return (at += l.length); }));
    lods.push(all);
  }
  return ends;
}

function cover(out: Uint8Array, N: number, ox: number, oy: number, n: number, uv: Float32Array, a: number, b: number, c: number, v8 = 255) {
  const ax = uv[a * 2] * n, ay = uv[a * 2 + 1] * n, bx = uv[b * 2] * n, by = uv[b * 2 + 1] * n, cx = uv[c * 2] * n, cy = uv[c * 2 + 1] * n;
  const det = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay), at = (k: number) => Math.min(n - 1, Math.max(0, Math.floor(k)));
  for (const v of [a, b, c]) out[((oy + at(uv[v * 2 + 1] * n)) * N + ox + at(uv[v * 2] * n)) * 4 + 3] = v8;
  if (Math.abs(det) < 1e-9) return;
  const slack = -1 / Math.max(1, Math.sqrt(Math.abs(det)));
  for (let y = at(Math.min(ay, by, cy)); y <= at(Math.max(ay, by, cy)); y++) for (let x = at(Math.min(ax, bx, cx)); x <= at(Math.max(ax, bx, cx)); x++) {
    const px = x + 0.5 - ax, py = y + 0.5 - ay, u = (px * (cy - ay) - py * (cx - ax)) / det, v = ((bx - ax) * py - (by - ay) * px) / det, w = 1 - u - v;
    if (u >= slack && v >= slack && w >= slack) out[((oy + y) * N + ox + x) * 4 + 3] = v8;
  }
}

function stamp(out: Uint8Array, S: number, sx: number, sy: number, s: number, p: Part, L: Float32Array) {
  const { uv, index } = p, done = new Uint8Array(s * s);
  let any = false;
  for (let i = 0; i < L.length && !any; i += 4) any = L[i + 2] < 0.99 || L[i + 3] > 0.01;
  if (!any) return;
  const put = (x: number, y: number, open: number, rough: number) => {
    const i = y * s + x, o = ((sy + y) * S + sx + x) * 4;
    if (done[i]) return;
    done[i] = 1;
    if (rough > 0.01) out[o + 2] = byte(rough * 255);
    out[o + 3] = byte(out[o + 3] * open);
  };
  for (let t = 0; t + 2 < index.length; t += 3) {
    const a = index[t], b = index[t + 1], c = index[t + 2];
    const ax = uv[a * 2] * s, ay = uv[a * 2 + 1] * s, bx = uv[b * 2] * s, by = uv[b * 2 + 1] * s, cx = uv[c * 2] * s, cy = uv[c * 2 + 1] * s;
    const det = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (Math.abs(det) < 1e-9) continue;
    const at = (k: number) => Math.min(s - 1, Math.max(0, Math.floor(k)));
    const x0 = at(Math.min(ax, bx, cx)), x1 = at(Math.max(ax, bx, cx)), y0 = at(Math.min(ay, by, cy)), y1 = at(Math.max(ay, by, cy));
    const slack = -1 / Math.max(1, Math.sqrt(Math.abs(det)));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const px = x + 0.5 - ax, py = y + 0.5 - ay, u = (px * (cy - ay) - py * (cx - ax)) / det, v = ((bx - ax) * py - (by - ay) * px) / det, w = 1 - u - v;
      if (u < slack || v < slack || w < slack) continue;
      const main = w >= u && w >= v ? a : u >= v ? b : c;
      put(x, y, Math.max(0, Math.min(1, L[a * 4 + 2] * w + L[b * 4 + 2] * u + L[c * 4 + 2] * v)), L[main * 4 + 3]);
    }
  }
}
