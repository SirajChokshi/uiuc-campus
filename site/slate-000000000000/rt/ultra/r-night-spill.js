// r-night spill: light from lit shopfronts, entrances and windows falling on pavement, steps and balconies.
// Sources are baked per tile by bake/r-night-spill-bake.mjs and follow the schedules of the windows part.
// Their light is added to the lamps' half-resolution target, so the part needs the lamps part.
// ?rnoff=spill drops it. ?rnspill=gain:1,shop:0.25,door:0.15,deck:0.9,sconce:0.8,lawn:0.1,porch:1,reach:120 tunes.
import { ADD } from './r-night.js';
import { occupancyAt, landmarkAt, evening, approach } from './r-night-windows-model.js';
import { LOOK as WINDOWS } from './r-night-windows-wgsl.js';
import { spans, openAt } from './r-night-windows-data.js';
import { VERSION, TILE, ROWS, decode } from './r-night-spill-format.js';
import { LOOK, HEAD, spillWGSL } from './r-night-spill-wgsl.js';

const DIR = 'spill/', ARRIVE = 0.8, PACE = 0.25, STRIDE = ROWS * 4;

const tuned = (base, s) => { const K = { ...base }; for (const kv of (s ?? '').split(',')) { const [k, v] = kv.split(':'); if (k in K && v !== undefined && Number.isFinite(+v)) K[k] = +v; } return K; };

export async function part(ctx, N) {
  const { app, device, G, Q } = ctx;
  const M = await N.json(DIR + 'spill.json');
  if (!M?.tiles?.at || M.version !== VERSION || !M.count) return null;
  const K = tuned(LOOK, Q.get('rnspill')), W = tuned(WINDOWS, Q.get('rnw'));
  if (N.low) K.reach = Math.min(K.reach, 70);
  K.reach = Math.min(K.reach, TILE);

  const SIDE = 4, per = Math.max(1, Math.min(M.most ?? 256, 1024)), bytes = (HEAD + SIDE * SIDE * per * ROWS) * 16;
  const buf = device.createBuffer({ label: 'rn-spill', size: bytes, usage: 0x88 });
  const module = device.createShaderModule({ label: 'rn-spill', code: N.wgsl + ctx.GBUF_WGSL + spillWGSL(W) });
  const pipe = await device.createRenderPipelineAsync({ label: 'shade.rn-spill', layout: 'auto', vertex: { module, entryPoint: 'rsVs' },
    fragment: { module, entryPoint: 'rsFs', targets: [ADD] }, primitive: { topology: 'triangle-list', cullMode: 'back' } });
  const P = { label: 'rn-spill', pipe, layout: pipe.getBindGroupLayout(0) };

  const H = new Float32Array(HEAD * 4), now = new Float32Array(7);
  let host = null, group = null, desc = null, fresh = true, live = 0, loading = 0;

  const get = (f, init) => (app.get ? app.get(`ultra/${ctx.name ?? 'r-night'}/${DIR}${f}`, init) : N.get(DIR + f, init));
  let whole = null;
  const steady = () => !!N.ready?.on;
  const load = () => {
    if (whole) return whole;
    const job = (whole = get(M.tiles.file).then(async (r) => {
      if (steady() && r.ok === false) throw new Error(`spill ${r.status}`);
      return new Uint8Array(await r.arrayBuffer());
    }));
    job.catch(() => { if (steady() && whole === job) whole = null; });
    return job;
  };
  const fetchTile = async ([off, len], x0, z0) => decode(await N.inflate((await load()).subarray(off, off + len)), x0, z0);

  const slots = Array.from({ length: SIDE * SIDE }, (_, s) => ({ s, key: null, T: null, fade: 0, x: 0, z: 0, seen: false, stale: false }));
  const hiding = app.hiding;
  const rowAt = (sl) => (HEAD + sl.s * per * ROWS) * 16;
  const send = (sl) => { sl.stale = false; if (sl.n) device.queue.writeBuffer(buf, rowAt(sl), sl.T.f, 0, sl.n * STRIDE); };

  /** Folds arrival, hidden owners and opening hours into each source. */
  const state = (sl, dt, jump, cut = jump) => {
    const T = sl.T, f = T.f;
    if (sl.fade < 1) { sl.fade = cut ? 1 : Math.min(1, sl.fade + dt / ARRIVE); sl.stale = true; }
    let moved = false;
    for (let i = 0; i < sl.levels.length; i++) {
      const to = openAt(sl.spans[i], N.hour), v = jump ? to : approach(sl.levels[i], to, dt);
      if (v !== sl.levels[i]) { sl.levels[i] = v; moved = true; }
    }
    if (!moved && !sl.stale) return;
    const k = sl.fade * sl.fade * (3 - 2 * sl.fade);
    for (let i = 0; i < sl.n; i++) {
      const o = i * STRIDE;
      f[o + 18] = sl.gain[i] * k * (1 - sl.off[i]);
      if (T.hours[i]) f[o + 19] = sl.levels[T.hours[i] - 1];
    }
    send(sl);
  };
  const owners = (sl) => {
    const T = sl.T;
    if (!T?.keys.length) return;
    for (let i = 0; i < sl.n; i++) {
      const key = T.owner[i] && T.keys[T.owner[i] - 1], off = !key ? 0 : Math.fround(hiding?.lit ? 1 - hiding.lit(key) : hiding?.gone?.(key) ? 1 : 0);
      if (off !== sl.off[i]) { sl.off[i] = off; sl.stale = true; }
    }
  };
  hiding?.onChange?.(() => { for (const sl of slots) owners(sl); });
  hiding?.onDim?.(() => { for (const sl of slots) owners(sl); });

  const kept = new Map();
  let shown = 0, eased = 0, failed = false, retry = 0, tries = 0, hold = null;
  const read = (key, at, x0, z0) => {
    let k = kept.get(key);
    if (k) { kept.delete(key); kept.set(key, k); return k; }
    k = { T: null, job: null };
    k.job = fetchTile(at, x0, z0).then((T) => (k.T = T));
    k.job.catch(() => { if (kept.get(key) === k) kept.delete(key); });
    kept.set(key, k);
    if (kept.size > 1200) kept.delete(kept.keys().next().value);
    return k;
  };
  const settle = (sl, T, jump) => {
    const n = Math.min(T.n, per);
    Object.assign(sl, { T, n, fade: jump ? 1 : 0, stale: true, job: null, spans: T.spans.map(spans), levels: new Float32Array(T.spans.length), off: new Float32Array(n), gain: Float32Array.from({ length: n }, (_, q) => T.f[q * STRIDE + 18]) });
    for (let q = 0; q < sl.levels.length; q++) sl.levels[q] = openAt(sl.spans[q], E.hour);
    owners(sl); state(sl, 0, false);
  };
  // state() writes into the tile, so each use gets a copy of its rows.
  const own = (T) => ({ ...T, f: T.f.slice() });
  const place = (sl, i, j, jump) => {
    const key = `${i}_${j}`, at = M.tiles.at[key], x0 = (M.x0 ?? 0) + i * TILE, z0 = (M.z0 ?? 0) + j * TILE;
    Object.assign(sl, { key, T: null, n: 0, fade: 0, x: x0 + TILE / 2, z: z0 + TILE / 2, asked: shown, job: null, failed: false, jump });
    if (!at) return null;
    const k = steady() ? read(key, at, x0, z0) : null;
    if (k?.T) { settle(sl, own(k.T), jump); return null; }
    loading++;
    return (sl.job = (k ? k.job.then(own) : fetchTile(at, x0, z0)).then((T) => {
      if (sl.key !== key || sl.T) return;
      const late = steady() && sl.jump && N.on && shown > sl.asked && !N.ready.hidden;
      if (late) eased++;
      settle(sl, T, sl.jump && !late);
    }).catch((e) => { console.warn('r-night: spill tile', key, e); if (sl.key === key) { sl.failed = true; sl.job = null; failed = true; } }).finally(() => loading--));
  };
  let wi = 1e9, wj = 1e9, lastX = 1e9, lastZ = 1e9;
  const follow = (x, z, jump) => {
    const i0 = Math.round((x - (M.x0 ?? 0)) / TILE) - SIDE / 2, j0 = Math.round((z - (M.z0 ?? 0)) / TILE) - SIDE / 2;
    if (i0 === wi && j0 === wj) return [];
    wi = i0; wj = j0;
    const jobs = [], want = [];
    for (let j = j0; j < j0 + SIDE; j++) for (let i = i0; i < i0 + SIDE; i++) {
      const sl = slots[(j & (SIDE - 1)) * SIDE + (i & (SIDE - 1))];
      if (sl.key !== `${i}_${j}`) want.push([sl, i, j, Math.hypot((M.x0 ?? 0) + (i + 0.5) * TILE - x, (M.z0 ?? 0) + (j + 0.5) * TILE - z)]);
    }
    if (steady()) want.sort((a, b) => a[3] - b[3]);
    for (const [sl, i, j] of want) { const p = place(sl, i, j, jump); if (p) jobs.push(p); }
    return jobs;
  };
  const ahead = (x, z) => {
    const far = Math.hypot(x - lastX, z - lastZ) > TILE;
    if (N.on && !N.ready.hidden && far) {
      const i0 = Math.round((x - (M.x0 ?? 0)) / TILE) - SIDE / 2, j0 = Math.round((z - (M.z0 ?? 0)) / TILE) - SIDE / 2, jobs = [];
      for (let j = j0; j < j0 + SIDE; j++) for (let i = i0; i < i0 + SIDE; i++) {
        const key = `${i}_${j}`, at = M.tiles.at[key];
        if (at) jobs.push(read(key, at, (M.x0 ?? 0) + i * TILE, (M.z0 ?? 0) + j * TILE).job.catch(() => {}));
      }
      return Promise.all(jobs);
    }
    if (N.on && !far) return Promise.all(slots.map((sl) => sl.job));
    hold = { x, z, frames: 120 };
    lastX = x; lastZ = z;
    follow(x, z, true);
    for (const sl of slots) { sl.jump = true; sl.asked = shown; }
    return Promise.all(slots.map((sl) => sl.job));
  };
  let rest = null;
  const spare = () => {
    if (!N.ready?.spare || loading || kept.size >= 1200) return;
    rest ??= Object.keys(M.tiles.at);
    for (let n = 0; n < 3 && rest.length;) {
      const key = rest.pop();
      if (kept.has(key)) continue;
      const [i, j] = key.split('_').map(Number);
      read(key, M.tiles.at[key], (M.x0 ?? 0) + i * TILE, (M.z0 ?? 0) + j * TILE).job.catch(() => {});
      n++;
    }
  };
  const mend = (dt) => {
    spare();
    if (!failed || !steady() || tries > 5 || (retry -= Math.max(dt, 1 / 60)) > 0) return;
    retry = 2 << tries++; failed = false;
    for (const sl of slots) if (sl.failed) { const [i, j] = sl.key.split('_').map(Number); place(sl, i, j, false); }
  };
  const held = (x, z) => {
    if (!hold) return false;
    if (Math.hypot(x - hold.x, z - hold.z) < TILE || !N.ready?.hidden || --hold.frames <= 0) hold = null;
    return !!hold;
  };
  const E = N.env, start = app.frame?.eye, p0 = app.world?.path?.[0], placed = start && (start[0] || start[2]);
  if (E.live && E.night > 0) {
    lastX = placed ? start[0] : p0?.[1] ?? 0; lastZ = placed ? start[2] : p0?.[3] ?? 0;
    await Promise.all(follow(lastX, lastZ, true));
  }

  (N.mqParts ??= []).push(async (x, z) => {
    lastX = x; lastZ = z;
    await Promise.all(follow(x, z, true));
    while (loading > 0) await new Promise((ok) => setTimeout(ok, 20));
  });
  N.spill = { tune: K, get gain() { return K.gain; }, set gain(v) { K.gain = Math.max(0, +v || 0); } };

  return {
    join(h) { host = h; },
    resize(w, h, T) { group = T.gbuf?.[1] ? G.bind(P, [ctx.ubuf, buf, T.depth, T.gbuf[0], T.gbuf[1]]) : null; desc = null; },
    begin(enc, f) {
      live = 0;
      if (!N.on || !host || !group) {
        fresh = true;
        if (N.ready?.spare && !held(f.eye[0], f.eye[2])) {
          lastX = f.eye[0]; lastZ = f.eye[2];
          follow(lastX, lastZ, true);
          mend(f.dt || 0);
        }
        return;
      }
      const dt = Math.min(Math.max(f.dt || 0, 0), 0.25);
      const x = held(f.eye[0], f.eye[2]) ? hold.x : f.eye[0], z = hold ? hold.z : f.eye[2];
      const moved = Math.hypot(x - lastX, z - lastZ) > TILE, jump = fresh || N.snap, cut = jump && (!steady() || fresh);
      lastX = x; lastZ = z; fresh = false;
      follow(x, z, moved || cut);
      if (steady()) {
        if (moved || cut) for (const sl of slots) if (sl.job) { sl.jump = true; sl.asked = shown; }
        mend(dt);
      }
      const hid = steady() && N.ready.hidden, step = steady() ? Math.min(Math.max(dt, 1 / 120), 0.1) : dt;
      // The windows part eases these; without it the same is done here.
      const d = N.slot.data;
      if (N.windows && d[10] >= 12) { for (let i = 0; i < 7; i++) now[i] = d[4 + i]; }
      else {
        const o = occupancyAt(N.hour), want = [o[0], o[1], o[2], o[3], N.night, landmarkAt(N.hour), evening(N.hour)];
        for (let i = 0; i < 7; i++) now[i] = jump || i === 6 ? want[i] : approach(now[i], want[i], dt * PACE);
      }
      const v = f.view, fl = Math.hypot(v[2], v[10]) || 1, fx = -v[2] / fl, fz = -v[10] / fl, R = TILE * 0.71 + 12;
      for (const sl of slots) {
        if (!sl.T) continue;
        state(sl, step, jump || hid, cut || hid);
        const dx = sl.x - x, dz = sl.z - z;
        sl.seen = Math.hypot(Math.max(Math.abs(dx) - TILE / 2, 0), Math.max(Math.abs(dz) - TILE / 2, 0)) < K.reach + 8 && dx * fx + dz * fz > -R;
        if (sl.seen) live += sl.n;
      }
      if (steady() && !hid && now[4] > 0.05) shown++;
      if (!live) return;
      H.set(now, 0); H[7] = K.porch;
      H[8] = K.gain * N.gain * (host.gain ?? 1) * (N.windows?.gain ?? 1); H[9] = K.reach; H[10] = host.scale ?? 2; H[11] = K.lawn;
      H[12] = K.shop; H[13] = K.door; H[14] = K.deck; H[15] = K.sconce;
      device.queue.writeBuffer(buf, 0, H);
    },
    ahead,
    pending: () => loading,
    wants: () => live > 0 && K.gain > 0 && now[4] > 0.02,
    fill(enc, h) {
      if (!h.light) return;
      if (desc?.colorAttachments[0].view !== h.light) desc = { label: 'shade.rn-spill', colorAttachments: [{ view: h.light, loadOp: 'load', storeOp: 'store' }] };
      const p = enc.beginRenderPass(desc);
      p.setPipeline(pipe); p.setBindGroup(0, group);
      for (const sl of slots) if (sl.T && sl.seen && sl.n) p.draw(36, sl.n, 0, sl.s * per);
      p.end();
    },
    stats: () => ({ sources: live, tiles: slots.filter((s) => s.T).length, loading, eased, kb: Math.round(bytes / 1024), joined: !!host }),
  };
}
