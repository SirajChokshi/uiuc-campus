// The shelter and ground map baked by bake/r-wet-gen.mjs. A window of tiles around the eye stays on the GPU and
// in memory, so both are bounded at any map size. Only the index is read at load; tiles come by byte range once
// weather first needs them, are unpacked a few milliseconds at a time and fade in one by one.
// Inside the game, the game's own shelter grid around the camera adds its roofs there. The baked map adds
// tree crowns and everything beyond that grid.
import { toHalf } from '../shade-gpu.js';
import { V2 } from './r-wet-cover-codec.js';
import { ranger, unpacker, lattice } from './r-wet-cover-load.js';

const SIDE = 4, SLOTS = SIDE * SIDE, FADE = 12;
const pause = () => new Promise((r) => setTimeout(r, 4));
const wrap = (i) => ((i % SIDE) + SIDE) % SIDE;

/** Returns the lookups, or null when there is neither a baked map nor a game link. */
export async function loadCover(ctx) {
  let M = null;
  try { M = await (await ctx.get('cover.json')).json(); } catch { M = null; }
  if ((M?.version !== 1 && M?.version !== 2) || !M.tiles?.at) M = null;
  const baked = !!M, kinds = M?.version === 2;
  if (!baked && !ctx.app?.envlink) return null;
  M ??= { x0: 0, z0: 0, cell: 1, lat: 1, tiles: { n: 1, at: {} } };
  const { device } = ctx, N = M.tiles.n, R = N * SIDE, L = M.lat, S = N / L, G = 64, F = M.format ?? V2;
  const tex = device.createTexture({ label: 'r-wet.cover', size: [R, R], format: 'rgba16float', usage: 6 });
  const near = device.createTexture({ label: 'r-wet.shelter', size: [G, G], format: 'r32float', usage: 6 });
  const land = kinds ? device.createTexture({ label: 'r-wet.ground', size: [R, R], format: 'rg8unorm', usage: 6 }) : null;
  const u = new Float32Array(FADE + SLOTS), ubuf = device.createBuffer({ size: u.byteLength, usage: 0x48 });
  u.set([M.x0, M.z0, 1 / M.cell, 0], 0);
  let rev = null, live = false;
  // Each slot of the wrapping window: the tile it shows and whether that tile is in.
  const slots = Array.from({ length: SLOTS }, (_, s) => ({ s, key: null, i: 0, j: 0, has: false }));
  // o.w is 2 once every tile is fully in, which spares the lookups their fade.
  const send = () => { if (u[3] > 0) u[3] = slots.every((sl) => sl.has && u[FADE + sl.s] >= 1) ? 2 : 1; device.queue.writeBuffer(ubuf, 0, u); };
  send();
  const held = new Map(), empty = new Uint16Array(N * N * 4), none = new Uint8Array(kinds ? N * N * 2 : 0);
  for (let i = 0; i < N * N; i++) empty[i * 4] = empty[i * 4 + 1] = empty[i * 4 + 2] = toHalf(-1e4);
  none.fill(128); for (let i = 0; i < none.length; i += 2) none[i] = 0;
  const src = baked ? ranger(ctx, M.tiles.file) : null, unpack = baked ? unpacker(M) : null;
  let now = false, at = null, busy = false, ready = false, fading = false, eye = [0, 0], failed = 0, retry = 0;

  const write = (s, px, gp) => {
    const origin = [(s % SIDE) * N, ((s / SIDE) | 0) * N];
    device.queue.writeTexture({ texture: tex, origin }, px, { bytesPerRow: N * 8 }, [N, N]);
    if (land) device.queue.writeTexture({ texture: land, origin }, gp, { bytesPerRow: N * 2 }, [N, N]);
  };
  const show = (sl, t) => {
    write(sl.s, t ? t.px : empty, t ? t.gp : none);
    held.set(sl.key, t ? { g: t.g, wall: t.wall, kind: t.kind, low: t.low } : null);
    sl.has = true;
    u[FADE + sl.s] = now || !t ? 1 : 0;
    if (!now && t) fading = true;
  };

  /** Moves the window. Slots that change hands go dark until their new tile is in. */
  function move(i0, j0) {
    for (let j = j0; j < j0 + SIDE; j++) for (let i = i0; i < i0 + SIDE; i++) {
      const sl = slots[wrap(j) * SIDE + wrap(i)], k = `${i}_${j}`;
      if (sl.key === k) continue;
      if (sl.key !== null) held.delete(sl.key);
      Object.assign(sl, { key: k, i, j, has: false });
      u[FADE + sl.s] = 0;
      if (!M.tiles.at[k]) show(sl, null);
    }
    u[4] = i0 * N; u[5] = j0 * N; u[6] = R; u[3] = 1;
    send();
  }

  async function run() {
    busy = true;
    try {
      for (;;) {
        const span = N * M.cell, far = (sl) => Math.hypot(M.x0 + (sl.i + 0.5) * span - eye[0], M.z0 + (sl.j + 0.5) * span - eye[1]);
        const todo = slots.filter((sl) => sl.key !== null && !sl.has).sort((a, b) => far(a) - far(b)).map((sl) => ({ sl, key: sl.key, r: M.tiles.at[sl.key] }));
        if (!todo.length) break;
        const got = await src.read(todo.map((t) => t.r));
        let t0 = performance.now();
        for (const { sl, key, r } of todo) {
          if (sl.key !== key || sl.has) continue;
          const t = await unpack(got.get(r[0]));
          if (sl.key !== key || sl.has) continue;
          show(sl, t);
          if (!now && performance.now() - t0 > 2) { send(); await pause(); t0 = performance.now(); }
        }
        send();
      }
      ready = true; failed = 0;
      if (now) settle();
    } catch (e) { console.warn('r-wet: shelter map', e); failed++; at = null; retry = performance.now() + 2000; } finally { busy = false; }
  }
  function settle() {
    for (const sl of slots) if (sl.has) u[FADE + sl.s] = 1;
    fading = false; now = false; send();
  }
  const cellOf = (x, z) => {
    const cx = Math.floor((x - M.x0) / M.cell), cz = Math.floor((z - M.z0) / M.cell), i = Math.floor(cx / N), j = Math.floor(cz / N);
    return [held.get(`${i}_${j}`), cx - i * N, cz - j * N];
  };

  const resources = [{ buffer: ubuf }, tex.createView(), near.createView()];
  if (land) resources.push(land.createView());
  const LF = F.f.low;

  return {
    resources,
    get ready() { return ready || !baked; },
    stats: () => ({ reads: src?.st.reads ?? 0, bytes: src?.st.bytes ?? 0, cached: src?.st.held ?? 0, tiles: [...held.values()].filter(Boolean).length }),
    /** Takes the game's shelter grid. After rain stops the last grid holds while the ground dries. */
    shelter(g, ground) {
      if (g?.live && g.size === G && g.ceil?.length >= G * G) {
        if (live && g.rev === rev && u[8] === Math.fround(g.x0) && u[9] === Math.fround(g.z0)) return;
        rev = g.rev; live = true;
        device.queue.writeTexture({ texture: near }, g.ceil, { bytesPerRow: G * 4 }, [G, G]);
        u[8] = g.x0; u[9] = g.z0; u[10] = 1 / g.cell; u[11] = 1; u[7] = ground;
        send();
      } else if (!g && live) { live = false; rev = null; u[11] = 0; send(); }
    },
    /** Keeps the window centred on the eye. */
    follow(x, z, dt = 0, snap = false) {
      if (!baked) return;
      eye[0] = x; eye[1] = z;
      if (snap) now = true;
      const span = N * M.cell, fx = (x - M.x0) / span - SIDE / 2, fz = (z - M.z0) / span - SIDE / 2;
      if (!at || Math.abs(fx - at[0]) >= 0.65 || Math.abs(fz - at[1]) >= 0.65) {
        if (failed && (failed > 5 || performance.now() < retry)) return;
        // After a jump nothing of the old window remains, so the map is not ready until the new one is in.
        if (at && (Math.abs(fx - at[0]) >= SIDE - 1 || Math.abs(fz - at[1]) >= SIDE - 1)) ready = false;
        at = [Math.round(fx), Math.round(fz)];
        move(at[0], at[1]);
        if (!busy) run();
      }
      if (now && !busy) settle();
      else if (fading) {
        let more = false;
        for (let s = 0; s < SLOTS; s++) if (slots[s].has && u[FADE + s] < 1) { u[FADE + s] = Math.min(1, u[FADE + s] + Math.max(dt, 0) * 1.5); more ||= u[FADE + s] < 1; }
        fading = more;
        send();
      }
    },
    ground(x, z) {
      const cx = (x - M.x0) / M.cell, cz = (z - M.z0) / M.cell, i = Math.floor(cx / N), j = Math.floor(cz / N), t = held.get(`${i}_${j}`);
      return t ? lattice(t.g, L, S, cx - i * N - 0.5, cz - j * N - 0.5) : null;
    },
    /** Whether a building stands at (x, z). */
    blocked: baked ? (x, z) => { const [t, x0, z0] = cellOf(x, z); return !!t && t.wall[z0 * N + x0] === 1; } : undefined,
    /** { kind, low } of the ground at (x, z), as rwGround gives it, or null. */
    land(x, z) {
      const [t, a, b] = cellOf(x, z);
      if (!t?.kind) return null;
      const fk = F.f.kind;
      return { kind: t.kind[((b / fk) | 0) * (N / fk) + ((a / fk) | 0)], low: t.low[((b / LF) | 0) * (N / LF) + ((a / LF) | 0)] / F.lows };
    },
    wgsl: (g, b) => /* wgsl */`
struct RwCoverU { o: vec4f, w: vec4f, n: vec4f, f: array<vec4f, 4> };
@group(${g}) @binding(${b}) var<uniform> rwC: RwCoverU;
@group(${g}) @binding(${b + 1}) var rwCT: texture_2d<f32>;
@group(${g}) @binding(${b + 2}) var rwNT: texture_2d<f32>;
fn rwCoverAt(c: vec2i) -> vec4f { return textureLoad(rwCT, c & vec2i(${R - 1}), 0); }
fn rwShown(t: vec2i) -> f32 { let s = t & vec2i(${SIDE - 1}); let k = s.y * ${SIDE} + s.x; return rwC.f[k >> 2u][k & 3]; }
/** How far the tile under q has faded in, eased toward a neighbour that is behind. */
fn rwFade(q: vec2f) -> f32 {
  let t = q / ${N}.0; let i = vec2i(floor(t)); let f = fract(t);
  if (rwC.o.w > 1.5) { return 1.0; }
  var k = rwShown(i);
  if (k <= 0.0) { return 0.0; }
  let s = select(vec2i(-1), vec2i(1), f > vec2f(0.5)); let e = min(f, 1.0 - f) * ${N}.0;
  let o = vec2i(floor(rwC.w.xy / ${N}.0 + 0.5)); let m = clamp(i + s, o, o + ${SIDE - 1});
  k = min(k, mix(rwShown(vec2i(m.x, i.y)), 1.0, smoothstep(1.0, 24.0, e.x)));
  k = min(k, mix(rwShown(vec2i(i.x, m.y)), 1.0, smoothstep(1.0, 24.0, e.y)));
  return min(k, mix(rwShown(m), 1.0, smoothstep(1.0, 24.0, max(e.x, e.y))));
}
fn rwNearAt(c: vec2i) -> f32 { return textureLoad(rwNT, clamp(c, vec2i(0), vec2i(${G - 1})), 0).x; }
fn rwUnder(c: f32, y: f32) -> f32 { return smoothstep(-0.1, 0.3, c - y); }
/** x roof cover, y crown cover, z ground, w top. */
fn rwCell(t: vec4f, y: f32) -> vec4f {
  return vec4f(smoothstep(0.5, 1.6, t.y - y), smoothstep(0.5, 3.0, t.z - y) * t.w * 0.6, t.x, max(t.x, max(t.y, t.z)));
}
fn rwCover(p: vec3f) -> vec4f {
  var c = vec4f(0.0, 0.0, -1e4, -1e4); var k = 0.0;
  let q = (p.xz - rwC.o.xy) * rwC.o.z - 0.5; let e = q - rwC.w.xy;
  let edge = min(min(e.x, e.y), min(rwC.w.z - e.x, rwC.w.z - e.y));
  var shown = 0.0;
  if (rwC.o.w > 0.0 && edge >= 2.0) { shown = rwFade(q); }
  if (shown > 0.0) {
    let i = vec2i(floor(q)); let f = fract(q);
    let a = rwCell(rwCoverAt(i), p.y); let b = rwCell(rwCoverAt(i + vec2i(1, 0)), p.y);
    let d = rwCell(rwCoverAt(i + vec2i(0, 1)), p.y); let h = rwCell(rwCoverAt(i + vec2i(1, 1)), p.y);
    if (min(min(a.z, b.z), min(d.z, h.z)) > -5000.0) {
      c = mix(mix(a, b, f.x), mix(d, h, f.x), f.y);
      c.w = select(select(a.w, b.w, f.x > 0.5), select(d.w, h.w, f.x > 0.5), f.y > 0.5);
      k = smoothstep(2.0, 24.0, edge) * shown;
      c = vec4f(c.xy * k, c.zw);
    }
  }
  if (rwC.n.w > 0.5) {
    let r = (p.xz - rwC.n.xy) * rwC.n.z; let o = abs(r - ${G / 2}.0);
    let m = 1.0 - smoothstep(${(G * 0.36).toFixed(2)}, ${(G * 0.42).toFixed(2)}, max(o.x, o.y));
    if (m > 0.0) {
      let s = r - 0.5; let i = vec2i(floor(s)); let f = fract(s);
      let a = rwNearAt(i); let b = rwNearAt(i + vec2i(1, 0)); let d = rwNearAt(i + vec2i(0, 1)); let h = rwNearAt(i + vec2i(1, 1));
      let roof = smoothstep(0.3, 0.7, mix(mix(rwUnder(a, p.y), rwUnder(b, p.y), f.x), mix(rwUnder(d, p.y), rwUnder(h, p.y), f.x), f.y));
      let top = max(max(a, b), max(d, h));
      if (k <= 0.0) { c = vec4f(0.0, 0.0, rwC.w.w, rwC.w.w); }
      // Either source may know a roof the other lacks, and the grid fills over several frames.
      c.x = max(c.x, roof * m);
      c.w = max(c.w, top);
      k = max(k, m);
    }
  }
  return vec4f((1.0 - c.x) * (1.0 - c.y), c.z, c.w, k);
}
${kinds ? /* wgsl */`@group(${g}) @binding(${b + 3}) var rwGT: texture_2d<f32>;
fn rwLandAt(c: vec2i) -> vec2f { return textureLoad(rwGT, c & vec2i(${R - 1}), 0).xy; }
fn rwKindOf(t: vec2f) -> u32 { return u32(t.x * ${255 / 16} + 0.5); }
fn rwGround(p: vec3f) -> RwGround {
  var o = RwGround(RW_UNKNOWN, 0.5, 0.0);
  let q = (p.xz - rwC.o.xy) * rwC.o.z - 0.5; let e = q - rwC.w.xy;
  let edge = min(min(e.x, e.y), min(rwC.w.z - e.x, rwC.w.z - e.y));
  if (rwC.o.w <= 0.0 || edge < 4.0) { return o; }
  let shown = rwFade(q) * smoothstep(4.0, 32.0, edge);
  if (shown <= 0.0) { return o; }
  let i = vec2i(floor(q)); let f = fract(q);
  let a = rwKindOf(rwLandAt(i)); let b = rwKindOf(rwLandAt(i + vec2i(1, 0)));
  let c = rwKindOf(rwLandAt(i + vec2i(0, 1))); let d = rwKindOf(rwLandAt(i + vec2i(1, 1)));
  let w = vec4f((1.0 - f.x) * (1.0 - f.y), f.x * (1.0 - f.y), (1.0 - f.x) * f.y, f.x * f.y);
  let ks = vec4u(a, b, c, d); let on = select(vec4f(0.0), w, ks != vec4u(0u));
  let share = on.x + on.y + on.z + on.w;
  if (share <= 0.001) { return o; }
  // The kind with the most weight around p, so edges run smoothly.
  var best = -1.0;
  for (var n = 0; n < 4; n++) {
    let s = dot(on, select(vec4f(0.0), vec4f(1.0), ks == vec4u(ks[n])));
    if (s > best) { best = s; o.kind = ks[n]; }
  }
  let l = (q + 0.5) / ${LF}.0 - 0.5; let li = vec2i(floor(l)); let lf = fract(l);
  let la = rwLandAt(li * ${LF}).y; let lb = rwLandAt((li + vec2i(1, 0)) * ${LF}).y;
  let lc = rwLandAt((li + vec2i(0, 1)) * ${LF}).y; let ld = rwLandAt((li + vec2i(1, 1)) * ${LF}).y;
  o.known = shown * saturate(share * 1.5);
  o.low = mix(0.5, mix(mix(la, lb, lf.x), mix(lc, ld, lf.x), lf.y), o.known);
  return o;
}
` : ''}`,
  };
}
