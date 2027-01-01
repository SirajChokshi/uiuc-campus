// r-night halo: the soft glow around lit signs, neon and storefront lettering, which the game gets from bloom and
// from halo quads in front of its signs (signage/build.ts, materials.ts). Sources are baked by
// bake/r-night-halo-bake.mjs and follow each sign's colour, switch-on curve and opening hours.
// They are drawn inside the lamps' pass, or in a pass of their own when lamps are off.
// ?rnhalo=gain:1.4,tight:0.7,wide:0.25,size:1,inner:0.25,sat:1.2,warm:0.7,neon:1.6,reach:260 tunes.
import { ADD } from './r-night.js';
import { spans, openAt } from './r-night-windows-data.js';
import { approach } from './r-night-windows-model.js';
import { VERSION, TILE, ROW, BINS, FLAG, decode, level, smooth } from './r-night-halo-format.js';
import { LOOK, ROWS, haloWGSL } from './r-night-halo-wgsl.js';

const DIR = 'halo/';
const ARRIVE = 0.8;   // seconds a streamed tile takes to fade in
const REF = 0.35;     // glow of a typical sign: strokes near 1 covering a third of it
const STRIDE = ROWS * 4;
const WARM = [1.12, 0.98, 0.78];

/**
 * Glow thrown by a rectangle of mean radiance c whose lit strokes shine at `lit`. Sparse lettering is lifted and
 * filled boards are held back. `vivid` is how far the source counts as neon, by name or by its colour.
 */
export function respond(r, g, b, lit, neon, K, out) {
  const top = Math.max(r, g, b);
  if (top <= 0) { out[0] = out[1] = out[2] = out[3] = 0; return out; }
  const y = 0.2126 * r + 0.7152 * g + 0.0722 * b, m = Math.max(y, 0.6 * top), chroma = 1 - Math.min(r, g, b) / top;
  const vivid = neon ? 1 : 0.35 * smooth(0.6, 0.95, chroma);
  const cover = Math.min(1, top / Math.max(lit, top)), stroke = (m * Math.max(lit, top)) / top;
  // Half way between the light of the strokes and the mean over the rectangle.
  const glow = REF * stroke ** 0.7 * (cover / 0.35) ** 0.5 * smooth(0.2, 0.6, stroke) * smooth(0.03, 0.12, cover);
  const k = (glow * (1 + (K.neon - 1) * vivid)) / m;
  const t = K.warm * (1 - smooth(0.1, 0.5, chroma));
  for (let i = 0; i < 3; i++) out[i] = Math.max(0, y + ((i === 0 ? r : i === 1 ? g : b) - y) * K.sat) * k * (1 + (WARM[i] - 1) * t);
  out[3] = vivid;
  return out;
}

export async function part(ctx, N) {
  const { app, device, G, Q } = ctx;
  // Without the signs' own light there is nothing to glow.
  if (/(^|,)signs:0(,|$)/.test(Q.get('rnw') ?? '')) return null;
  const M = await N.json(DIR + 'halo.json');
  if (M?.version !== VERSION || !M.count || !M.at) return null;
  const K = { ...LOOK };
  for (const kv of (Q.get('rnhalo') ?? '').split(',')) { const [k, v] = kv.split(':'); if (k in K && v !== undefined && Number.isFinite(+v)) K[k] = +v; }
  const low = !!N.low, reach = low ? Math.min(K.reach, 140) : K.reach, CAP = low ? 256 : 1024;

  const module = device.createShaderModule({ label: 'rn-halo', code: N.wgsl + haloWGSL(low) });
  const pipe = await device.createRenderPipelineAsync({ label: 'shade.rn-halo', layout: 'auto', vertex: { module, entryPoint: 'rhVs' },
    fragment: { module, entryPoint: 'rhFs', targets: [ADD] }, primitive: { topology: 'triangle-strip' } });
  const P = { label: 'rn-halo', pipe, layout: pipe.getBindGroupLayout(0) };
  const buf = device.createBuffer({ label: 'rn-halo', size: (CAP * STRIDE + 8) * 4, usage: 0x88 });
  const rows = new Float32Array(CAP * STRIDE);
  const tune = (o = {}) => { Object.assign(K, o); device.queue.writeBuffer(buf, 0, new Float32Array([K.gain, K.tight, K.wide, K.size, K.inner, reach, 0, 0])); };
  tune();

  const hours = (M.hours ?? []).map(spans), open = new Float32Array(hours.length).fill(1);
  const keys = M.keys ?? [], hiding = app.hiding;

  // ---- streaming: only tiles within reach are held
  let blob = null;
  const tiles = new Map();
  const steady = () => !!N.ready?.on, kept = new Map();
  let shown = 0, eased = 0, loading = 0, tries = 0, hold = null, again = false, lost = false;
  const mend = app.switch?.('rn-retry') ?? { on: true };
  const fetchBlob = () => {
    if (blob) return blob;
    const job = (blob = N.bytes(DIR + (M.file ?? 'halo.bin')));
    job.catch(() => { if (steady() && blob === job) blob = null; });
    return job;
  };
  const decodeTile = (key, i, j) => {
    const [at, len] = M.at[key];
    return fetchBlob().then((b) => N.inflate(b.subarray(at, at + len))).then((b) => {
      const F = decode(b, i * TILE, j * TILE), n = F.length / ROW, col = new Float32Array(n * 4), c = [0, 0, 0, 0];
      for (let s = 0; s < n; s++) {
        const q = s * ROW;
        col.set(respond(F[q + 12], F[q + 13], F[q + 14], F[q + 19], !!(F[q + 15] & FLAG.neon), K, c), s * 4);
      }
      return { F, col, n };
    });
  };
  const read = (key, i, j) => {
    let k = kept.get(key);
    if (k) return k;
    k = { T: null, job: null };
    k.job = decodeTile(key, i, j).then((T) => (k.T = T));
    k.job.catch(() => { if (kept.get(key) === k) kept.delete(key); });
    kept.set(key, k);
    return k;
  };
  const settle = (T, { F, col, n }) => {
    T.col = col; T.off = new Uint8Array(n);
    for (let s = 0; s < n; s++) {
      const id = F[s * ROW + 18];
      if (id && hiding?.gone?.(keys[id - 1])) T.off[s] = 1;
    }
    T.F = F; T.n = n;
  };
  const load = (key, i, j, now) => {
    const T = { key, x: (i + 0.5) * TILE, z: (j + 0.5) * TILE, F: null, n: 0, fade: now ? 1 : 0, col: null, off: null, asked: shown, now };
    tiles.set(key, T);
    const k = steady() ? read(key, i, j) : null;
    if (k?.T) { settle(T, k.T); return (T.ready = Promise.resolve()); }
    loading++;
    T.ready = (k ? k.job : decodeTile(key, i, j)).then((D) => {
      if (steady() && T.now && N.on && shown > T.asked && !N.ready.hidden) { T.fade = 0; T.now = false; eased++; }
      settle(T, D);
      if (mend.on && !lost && loading <= 1) tries = 0;
    }).catch((e) => {
      console.warn('r-night: halo tile', key, e?.message ?? e); T.F = new Float32Array(0);
      if (steady() && mend.on) {
        // One failed read loses every tile at once, so they come back together.
        if (e?.final || tiles.get(key) !== T) return;
        T.lost = true;
        if (lost || tries >= 6) return;
        lost = true;
        setTimeout(() => { lost = false; for (const [k, t] of tiles) if (t.lost) tiles.delete(k); again = true; }, 1000 * 2 ** tries++);
      } else if (steady() && tries < 5) { tries++; setTimeout(() => { if (tiles.get(key) === T) { tiles.delete(key); again = true; } }, 1000 * tries); }
    }).finally(() => loading--);
    return T.ready;
  };
  hiding?.onChange?.((key) => {
    const id = keys.indexOf(key) + 1;
    if (!id) return;
    for (const T of tiles.values()) for (let s = 0; s < T.n; s++) if (T.F[s * ROW + 18] === id) T.off[s] = hiding.gone(key) ? 1 : 0;
  });
  const follow = (x, z, now) => {
    const R = reach + TILE * 0.71, waits = [];
    for (const [key, T] of tiles) if (Math.hypot(T.x - x, T.z - z) > R + TILE * 0.5) tiles.delete(key);
    for (let j = Math.floor((z - reach) / TILE); j <= Math.floor((z + reach) / TILE); j++) for (let i = Math.floor((x - reach) / TILE); i <= Math.floor((x + reach) / TILE); i++) {
      const key = `${i},${j}`;
      if (M.at[key] && !tiles.has(key)) waits.push(load(key, i, j, now));
    }
    return waits;
  };

  let dusk = 0, fresh = true, clock = NaN, lastX = 1e9, lastZ = 1e9, count = 0, gain = 1;
  const ease = (dt) => {
    const jump = fresh || N.snap;
    // The windows part, which runs first, keeps its eased dusk in row 2 of the night slot.
    dusk = N.slot.data[8];
    fresh = false;
    if (jump || N.hour !== clock) {
      let busy = false;
      for (let i = 0; i < hours.length; i++) {
        const to = openAt(hours[i], N.hour);
        open[i] = jump ? to : approach(open[i], to, dt);
        if (open[i] !== Math.fround(to)) busy = true;
      }
      clock = busy ? NaN : N.hour;
    }
  };

  const start = app.frame?.eye, p0 = app.world?.path?.[0];
  if (N.env.live && N.env.night > 0) {
    const placed = start && (start[0] || start[2]);
    lastX = placed ? start[0] : p0?.[1] ?? 0; lastZ = placed ? start[2] : p0?.[3] ?? 0;
    await Promise.all(follow(lastX, lastZ, true));
  }

  const ahead = (x, z) => {
    const far = Math.hypot(x - lastX, z - lastZ) > TILE;
    if (N.on && !N.ready.hidden && far) {
      const jobs = [];
      for (let j = Math.floor((z - reach) / TILE); j <= Math.floor((z + reach) / TILE); j++) for (let i = Math.floor((x - reach) / TILE); i <= Math.floor((x + reach) / TILE); i++) {
        if (M.at[`${i},${j}`]) jobs.push(read(`${i},${j}`, i, j).job.catch(() => {}));
      }
      return Promise.all(jobs);
    }
    if (N.on && !far) return Promise.all([...tiles.values()].map((T) => T.ready));
    hold = { x, z, frames: 120 };
    lastX = x; lastZ = z;
    follow(x, z, true);
    for (const T of tiles.values()) { T.fade = 1; T.now = true; T.asked = shown; }
    return Promise.all([...tiles.values()].map((T) => T.ready));
  };
  let rest = null;
  const spare = () => {
    if (!N.ready?.spare || loading || (lost && mend.on)) return;
    rest ??= Object.keys(M.at);
    for (let n = 0; n < 3 && rest.length;) {
      const key = rest.pop();
      if (kept.has(key)) continue;
      const [i, j] = key.split(',').map(Number);
      read(key, i, j).job.catch(() => {});
      n++;
    }
  };
  const held = (x, z) => {
    if (!hold) return false;
    if (Math.hypot(x - hold.x, z - hold.z) < TILE || !N.ready?.hidden || --hold.frames <= 0) hold = null;
    return !!hold;
  };

  /** Live gain on all halos, how many are drawn, and `tune` for gain, tight, wide, size and inner. */
  N.halo = { get gain() { return gain; }, set gain(v) { gain = Math.max(0, +v || 0); }, get count() { return count; }, tune };

  (N.mqParts ??= []).push(async (x, z) => {
    lastX = x; lastZ = z;
    follow(x, z, true);
    await Promise.all([...tiles.values()].map((T) => T.ready));
  });
  let group = null, own = null, hosted = false;
  const draw = (p) => { if (!group || !count) return; p.setPipeline(pipe); p.setBindGroup(0, group); p.draw(4, count); };
  const order = [];

  return {
    join() { hosted = true; },
    ahead,
    pending: () => loading,
    wants: () => count > 0 && !!group,
    over: draw,
    resize(w, h, T) {
      group = T.depth ? G.bind(P, [ctx.ubuf, buf, T.depth]) : null;
      own = group && !hosted ? { label: 'shade.rn-halo', colorAttachments: [{ view: T.out.view ?? T.out, loadOp: 'load', storeOp: 'store' }] } : null;
    },
    begin(enc, f) {
      count = 0;
      if (!N.on) {
        fresh = true;
        if (N.ready?.spare && !held(f.eye[0], f.eye[2])) {
          if (again || Math.hypot(f.eye[0] - lastX, f.eye[2] - lastZ) > 8) { again = false; lastX = f.eye[0]; lastZ = f.eye[2]; follow(lastX, lastZ, true); }
          for (const T of tiles.values()) { T.fade = 1; T.now = true; }
          spare();
        }
        return;
      }
      const dt = Math.min(Math.max(f?.dt ?? 0, 0), 0.25);
      ease(dt);
      // Halos belong to the signs the windows part lights.
      const all = gain * N.gain * (N.windows ? N.windows.gain : 0);
      if (dusk <= 0 || all <= 0) return;
      const x = f.eye[0], y = f.eye[1], z = f.eye[2], v = f.view;
      const tx = held(x, z) ? hold.x : x, tz = hold ? hold.z : z;
      const jump = Math.hypot(tx - lastX, tz - lastZ) > TILE;
      if (jump || again || Math.hypot(tx - lastX, tz - lastZ) > 8) { again = false; lastX = tx; lastZ = tz; follow(tx, tz, jump); }
      if (jump) for (const T of tiles.values()) { T.fade = 1; T.now = true; T.asked = shown; }
      spare();
      const hid = steady() && N.ready.hidden, step = steady() ? Math.min(Math.max(dt, 1 / 120), 0.1) : dt;
      if (steady() && !hid && dusk > 0.05) shown++;
      const wide = 1 / f.proj[0], tall = 1 / f.proj[5];
      order.length = 0;
      for (const T of tiles.values()) if (T.n) order.push(T);
      order.sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));
      for (const T of order) {
        T.fade = hid ? 1 : Math.min(1, T.fade + step / ARRIVE);
        const k0 = all * smooth(0, 1, T.fade), F = T.F;
        for (let s = 0; s < T.n && count < CAP; s++) {
          const q = s * ROW, px = F[q], py = F[q + 1], pz = F[q + 2], r = F[q + 3] + 2;
          const vz = -(v[2] * px + v[6] * py + v[10] * pz + v[14]);
          if (vz < -r || (px - x) ** 2 + (py - y) ** 2 + (pz - z) ** 2 > reach * reach) continue;
          // Room for the skirt around sources just off screen.
          const m = r + Math.max(vz, 0) * 0.3;
          if (Math.abs(v[0] * px + v[4] * py + v[8] * pz + v[12]) > Math.max(vz, 0) * wide + m) continue;
          if (Math.abs(v[1] * px + v[5] * py + v[9] * pz + v[13]) > Math.max(vz, 0) * tall + m) continue;
          if (T.off[s]) continue;
          const code = F[q + 15], h = F[q + 17];
          const k = k0 * level(code & 7, F[q + 16], !!(code & FLAG.blend), h > 0, dusk, h ? open[h - 1] ?? 1 : 1);
          if (k <= 0.002) continue;
          const o = count++ * STRIDE;
          for (let i = 0; i < 12; i++) rows[o + i] = F[q + i];
          rows[o + 12] = T.col[s * 4] * k; rows[o + 13] = T.col[s * 4 + 1] * k; rows[o + 14] = T.col[s * 4 + 2] * k; rows[o + 15] = (code & 127) | (Math.round(T.col[s * 4 + 3] * 15) << 8);
          for (let i = 0; i < BINS; i++) rows[o + 16 + i] = F[q + 20 + i];
        }
      }
      if (count) device.queue.writeBuffer(buf, 32, rows, 0, count * STRIDE);
    },
    mid(enc) {
      if (hosted || !own || !count) return;
      const p = enc.beginRenderPass(own);
      draw(p); p.end();
    },
    stats: () => ({ sources: M.count, tiles: tiles.size, drawn: count, eased, kb: Math.round(buf.size / 1024), hosted }),
  };
}
