// Main-thread end of the loader. A coordinator worker (load-plan.js) decides residency and fetches;
// this side forwards the eye a few times a second and applies renderer commands within a per-frame budget.
//
// ?tex=auto|bc7|rgba|bitmap   how textures reach the renderer. auto (default) compresses as today's game does;
//                             bc7 compresses all; rgba and bitmap (?bc=off, ?nobc) compress none.
// ?enc=cpu|gpu                encoder while loading (default: GPU where there is one); driving always uses workers
// ?workers=n  ?lead=s  ?margin=m  ?upmb=n  ?upms=n  ?gap=KB  ?batch=ms   tuning
import { freeUploaded } from './load-free.js';
import { laidOut, stageLoader } from './boot-side.js';
import { chunkFittings } from './chunk-fittings.js';
import { watchLoads } from './bringup-loads.js';
import { settleLeave } from './steady-drive-settle.js';
import { CLASSES, NO_TEX, texRef } from './format.js';
import { hitchCalm } from './hitch-room.js';
import { applyPlan, watcher } from './mips.js';
import { soonUploads } from './near-land-after-queue.js';
import { softLandmarks } from './steady-exit-switch.js';
import { openProbe } from './probe.js';
import { modelSide } from './steady-models-side.js';

const chain = (edge, bc) => { let n = 0; for (let e = edge; e >= 1; e >>= 1) n += bc ? Math.max(1, e >> 2) ** 2 * 16 : e * e * 4; return n; };
const RGBA = CLASSES.map((e) => chain(e, false)), BC = CLASSES.map((e) => chain(e, true));
const MB = (b) => +(b / 1e6).toFixed(2);
const softGpu = (a) => !a || !!(a.info?.isFallbackAdapter || a.isFallbackAdapter || /swiftshader|llvmpipe|software/i.test(`${a.info?.vendor} ${a.info?.architecture} ${a.info?.description}`));

/** Whether this loader takes `app.glLoad`, names cells and can close. */
export const GL_LOAD = 2;

export async function createLoader(app) {
  const R = app.renderer, Q = app.Q ?? new URLSearchParams();
  const num = (k, d) => (Q.has(k) && Q.get(k) !== '' ? +Q.get(k) : d);
  // URLSearchParams turns the '+' of ?off=a+b into a space.
  const off = new Set((Q.get('off') ?? '').split(/[+.,\s]+/).filter(Boolean));
  const freeze = off.has('stream') || (app.on ? !app.on('stream') : false);
  const hasBC = !!app.device?.features?.has('texture-compression-bc') || !!R.blocks;
  let mode = Q.get('tex') || (Q.get('bc') === 'off' || Q.get('bc') === '0' ? 'bitmap' : 'auto');
  if (mode === 'bc') mode = 'bc7';
  if ((mode === 'bc7' || mode === 'auto') && !hasBC) mode = 'bitmap';
  const packs = mode === 'bc7' || mode === 'auto';
  applyPlan(app, R.shade?.engine);
  const cfg = {
    ...(R.shade?.engine && { engine: true }),
    geopack: !!app.geopack,
    ...(app.wcrownGeo && { wcrown: app.wcrownGeo }),
    ...(app.pavingAhead && { paving: app.pavingAhead }),
    ...(app.mips && { mips: true }),
    ...(app.moved && { moved: app.moved }),
    wallsFirst: !!app.cover, cover: !!app.cover,
    mode, freeze, arrays: R.stats?.()?.texSlots ?? 64, arrayBytes: softGpu(app.adapter) ? 80e6 : 768e6, gpu: Q.get('enc') === 'gpu' ? 2 : Q.get('enc') === 'cpu' || softGpu(app.adapter) ? 0 : 1,
    workers: num('workers', Math.max(2, Math.min(packs ? 6 : 4, (navigator.hardwareConcurrency || 4) - 2))),
    lead: num('lead', 4), margin: num('margin', 16), keep: 48, behind: 8, gap: num('gap', 64) * 1024, batch: num('batch', 1000), split: num('upmb', 4) * 0.75e6,
  };
  const roam = app.roam ? await import('./roam.js') : null;
  if (roam) cfg.roam = roam.roamConfig(app, cfg);
  if (roam && app.preset) cfg.preset = app.preset.load;
  if ((app.layers ?? []).some((L) => L.codec)) {
    const codecs = (roam ?? (await import('./roam.js'))).codecsFor(app);
    if (codecs) cfg.codecs = codecs;
  }
  if ((app.layers ?? []).some((L) => L.textures?.some((t) => t.lib))) { const lib = await (await import('./load-lib.js')).resolveLib(app); if (lib) cfg.lib = lib; }
  if (app.glLoad) {
    cfg.gl = app.glLoad;
    if (cfg.roam) cfg.roam.chunk = 1;
    // Level distances are short here, so the usual slack around cells would hold many that show nothing.
    if (cfg.roam) { cfg.margin = num('margin', 8); cfg.keep = 24; }
  }
  const upBytes = num('upmb', 4) * 1e6, upMs = num('upms', 1.5);

  const W = new Worker(new URL('./load-plan.js', import.meta.url), { type: 'module' });
  cuthopSide(app, cfg, (m) => W.postMessage(m), () => st);
  landSide(app, cfg, { send: (m) => W.postMessage(m), stats: () => st, geo: () => geo, live: (i) => live[i] === 1, inside: (i, x, z) => inside(i, x, z) });
  let table, rows, geo, live, late, sizes, counts, bases, eye = app.frame.eye;
  const formats = {};
  const handles = [], modelH = new Map(), slots = new Map();
  let q = [], qi = 0, qBytes = 0, debt = 0, took = 0;
  const afterUp = soonUploads(app);
  let closed = false, fittings = new Map();
  let seq = 0, ack = 0, remote = 0, st = {}, booting = true, frozen = false, booted = false, jumped = false;
  let sx = 0, sz = 0, stime = 0, sentAt = 0, lastUpdate = 0, idleTimer = 0, waiters = [];
  const M = { used: 0, peakUsed: 0, refused: 0, cells: 0, models: 0, tex: 0, geo: 0, rgba: 0, bc: 0, peakRgba: 0, peakBc: 0, peakGeo: 0, late: 0, lateFill: 0, leftBehind: 0, lateDone: 0, lateMs: 0, lateMax: 0, full: 0, errors: 0, reloads: 0, upMs: 0, upMax: 0, upPeak: 0, readyMs: 0, boot: null };
  const complain = (msg) => { apply.failed?.(msg); if (M.errors++ < 10) { if (app.fail) app.fail(msg); else console.error(msg); } };

  // ---- material rows, written back in blocks
  const BLOCK = 256;
  let dirty, anyDirty = false;
  function patch(users, ref) {
    for (let i = 0; i < users.length; i++) {
      const u = users[i], r = u >> 2;
      rows[(r << 4) + 8 + (u & 3)] = ref; dirty[r >> 8] = 1;
    }
    if (users.length) anyDirty = true;
  }
  function flushRows() {
    if (!anyDirty) return;
    anyDirty = false;
    for (let i = 0; i < dirty.length; i++) {
      if (!dirty[i]) continue;
      let j = i; while (j < dirty.length && dirty[j]) dirty[j++] = 0;
      R.setMaterials(i * BLOCK, table.subarray(i * BLOCK * 64, Math.min(table.byteLength, j * BLOCK * 64)));
      i = j;
    }
  }

  // ---- late cells: needed (inside reach) before resident
  const hop = roam?.homehopSide ? roam.homehopSide(app, { send: (m) => W.postMessage(m), stats: () => st }) : null;
  roam?.exitresSide?.(app, { send: (m) => W.postMessage(m), stats: () => st });
  const counting = () => booted && !booting && !frozen && !app.bootSide?.holding && !hop?.filling();
  let scanned = 0, missing = 0, settleId = 0;
  const per = lateness(app.layers);
  let awaited = 0;
  const lateOne = (i, now) => { late[i] = now; M.late++; missing++; per.began(i, now); if (app.staging) M.lateFill++; };
  function inside(i, x, z) {
    const o = i * 4, h = geo[o + 2], r = geo[o + 3];
    let dx = Math.abs(x - geo[o]) - h, dz = Math.abs(z - geo[o + 1]) - h;
    if (dx >= r || dz >= r) return false;
    if (roam && app.roam.lod > 1 && Math.hypot(Math.max(dx, 0), Math.max(dz, 0)) * app.roam.lod >= r) return false;
    if (dx < 0) dx = 0; if (dz < 0) dz = 0;
    return dx * dx + dz * dz < r * r;
  }
  function arrived(i, now) { const ms = now - late[i]; M.lateMs += ms; M.lateDone++; if (ms > M.lateMax) M.lateMax = ms; late[i] = 0; }
  const arrive0 = arrived; arrived = (i, now) => { arrive0(i, now); missing--; per.end(i, now); };
  function scanLate(now) {
    const x = eye[0], z = eye[2];
    scanned = now;
    for (let i = 0, n = live.length; i < n; i++) {
      if (live[i] === 1) continue;
      if (inside(i, x, z)) { if (!late[i]) lateOne(i, now); }
      else if (late[i]) arrived(i, now);
    }
  }

  const stage = (app.bootStart || app.bootLayout) && stageLoader({ app, R, cfg, W, slots, modelH, M, flushRows, apply, stats: () => st, send: (m) => W.postMessage({ ...m, seq: ++seq }), released: () => {
    if (booting) endSettle();
    else if (counting()) scanLate(performance.now());
  } });
  if (stage) apply = stage.apply;
  if (!app.glLoad) apply = freeUploaded(apply);
  apply = watchLoads({ app, R, slots, M, apply, bases: () => bases });
  let softened = false;
  if (roam && !app.glLoad) apply = modelSide(apply, { R, modelH, send: (m) => W.postMessage(m), complain });
  if (app.coverInner) apply = app.coverInner.wrap(apply, { slots, modelH, handles, send: (m) => W.postMessage(m) });
  // ---- renderer commands
  let threw = false;
  function store(c, src) {
    const old = roam && slots.get(c.id);
    if (old) app.roam.pool?.like?.(old.cls, old.slot);
    let slot = -1;
    try {
      slot = R.textureSlot(c.cls, src.bitmap ? 'rgba8unorm' : src.format);
      if (old) app.roam.pool?.like?.();
      if (!(slot >= 0)) return -1;
      let data;
      if (src.bitmap) data = { bitmap: src.bitmap, kind: c.kind };
      else {
        const mips = [];
        for (let l = 0; l + 1 < src.offs.length; l++) mips.push(new Uint8Array(src.buf, src.offs[l], src.offs[l + 1] - src.offs[l]));
        data = { format: src.format, mips, kind: c.kind };
      }
      if (R.uploadTexture(c.cls, slot, data) !== false) return slot;
    } catch (e) {
      if (!slots.has(c.id) && !roam) throw e;
      threw = true;
      app.roam?.pool?.like?.();
      if (slot >= 0) R.dropTexture(c.cls, slot);
      return -1;
    }
    R.dropTexture(c.cls, slot);
    return -1;
  }
  function apply(c) {
    switch (c.op) {
      case 'tex': {
        if (c.only) {
          const was = slots.get(c.id), mips = [];
          let slot = -1;
          try {
            for (let l = 0; l < c.only; l++) mips.push(new Uint8Array(c.buf, c.offs[l], c.offs[l + 1] - c.offs[l]));
            slot = was && was.cls === c.cls - c.only ? app.roam.pool?.raise?.(was.cls, was.slot, c.cls, mips) ?? -1 : -1;
          } catch (e) {
            if (!was) throw e;
            W.postMessage({ op: 'retex', id: c.id, threw: true, cls: was.cls });
            return;
          }
          if (slot < 0) { if (was) W.postMessage({ op: 'retex', id: c.id, whole: true, cls: was.cls }); else if (roam && !app.glLoad) W.postMessage({ op: 'retex', id: c.id, lost: true }); return; }
          patch(was.users, texRef(c.cls, slot)); flushRows(); R.dropTexture(was.cls, was.slot);
          M.rgba += RGBA[c.cls] - RGBA[was.cls]; M.bc += BC[c.cls] - BC[was.cls]; M.used += BC[c.cls] - was.bytes;
          Object.assign(was, { cls: c.cls, slot, bytes: BC[c.cls] });
          if (M.used > M.peakUsed) M.peakUsed = M.used;
          return;
        }
        threw = false;
        let src = c, slot = store(c, c);
        if (slot < 0 && c.spare && !threw) { src = c.spare; slot = store(c, src); }
        if (slot < 0 && threw) { c.bitmap?.close(); W.postMessage(slots.has(c.id) ? { op: 'retex', id: c.id, threw: true, cls: slots.get(c.id).cls } : { op: 'retex', id: c.id, lost: true }); return; }
        // No room in this class: a smaller one will do for now.
        if (slot < 0 && roam && !c.bitmap && !(app.roam.pool?.banks && slots.has(c.id))) {
          const b = c.spare ?? c;
          for (let k = 1; slot < 0 && c.cls > (slots.get(c.id)?.cls ?? -1) + 1; k++) {
            src = { format: b.format, buf: b.buf.slice(b.offs[k]), offs: b.offs.slice(k).map((v) => v - b.offs[k]) };
            c = { ...c, cls: c.cls - 1 };
            slot = store(c, src);
            if (slot >= 0) W.postMessage({ op: 'kept', id: c.id, cls: c.cls });
          }
        }
        if (slot < 0 && roam && slots.has(c.id)) { c.bitmap?.close(); W.postMessage({ op: 'kept', id: c.id, cls: slots.get(c.id).cls }); return; }
        if (slot < 0) { M.full++; c.bitmap?.close(); if (roam && !app.glLoad) W.postMessage({ op: 'retex', id: c.id, lost: true }); return; }
        const was = slots.get(c.id);
        const bytes = c.bitmap ? RGBA[c.cls] : src.buf.byteLength, name = c.bitmap ? 'bitmap' : src.format.slice(0, 4).replace('-', '');
        slots.set(c.id, { cls: c.cls, slot, users: c.users, bytes, name });
        patch(c.users, texRef(c.cls, slot));
        M.tex++; M.rgba += RGBA[c.cls]; M.bc += BC[c.cls]; M.used += bytes; formats[name] = (formats[name] ?? 0) + 1;
        if (M.rgba > M.peakRgba) { M.peakRgba = M.rgba; M.peakBc = M.bc; }
        if (was) { flushRows(); R.dropTexture(was.cls, was.slot); M.tex--; M.rgba -= RGBA[was.cls]; M.bc -= BC[was.cls]; M.used -= was.bytes; formats[was.name]--; }
        if (M.used > M.peakUsed) M.peakUsed = M.used;
        return;
      }
      case 'mix': app.roam.pool?.mix?.(c.n); return;
      case 'lod': roam.setLod(app, c.s); return;
      case 'reach': geo[c.id * 4 + 3] = c.r; return;
      case 'lower': {
        const s = slots.get(c.id); if (!s) return;
        const slot = app.roam.pool?.lower(s.cls, s.slot, c.cls) ?? -1;
        if (slot < 0) { W.postMessage({ op: 'retex', id: c.id }); return; }
        const bytes = s.bytes === RGBA[s.cls] ? RGBA[c.cls] : BC[c.cls];
        patch(s.users, texRef(c.cls, slot)); flushRows(); R.dropTexture(s.cls, s.slot);
        M.rgba += RGBA[c.cls] - RGBA[s.cls]; M.bc += BC[c.cls] - BC[s.cls]; M.used += bytes - s.bytes;
        Object.assign(s, { cls: c.cls, slot, bytes });
        return;
      }
      case 'untex': {
        const s = slots.get(c.id); if (!s) return;
        slots.delete(c.id); patch(s.users, NO_TEX); flushRows();
        R.dropTexture(s.cls, s.slot);
        M.tex--; M.rgba -= RGBA[s.cls]; M.bc -= BC[s.cls]; M.used -= s.bytes; formats[s.name]--;
        return;
      }
      case 'model': {
        flushRows();
        const m = { h: [], size: c.size, group: fittings.get(c.id) }; modelH.set(c.id, m);
        M.models++; M.geo += c.size;
        for (const l of c.levels) { const h = R.addModel(l.piece, { matBase: c.matBase, model: c.id, near: l.near, far: l.far, group: m.group }); if (h == null) M.refused++; else m.h.push(h); }
        return;
      }
      case 'boot-levels': {
        const m = modelH.get(c.id); if (!m) return;
        flushRows();
        m.size += c.size; M.geo += c.size;
        for (const l of c.levels) { const h = R.addModel(l.piece, { matBase: c.matBase, model: c.id, near: l.near, far: l.far, group: m.group }); if (h == null) M.refused++; else m.h.push(h); }
        return;
      }
      case 'unmodel': {
        const m = modelH.get(c.id); if (!m) return;
        modelH.delete(c.id); M.models--; M.geo -= m.size;
        for (const h of m.h) R.dropPiece(h);
        return;
      }
      case 'cell': {
        flushRows();
        const hs = (handles[c.id] ??= []);
        let h = null;
        try { h = R.addPiece(c.piece, { matBase: c.matBase, modelBase: c.modelBase, tagged: c.tagged, first: c.first, cell: c.id }); } catch (e) { complain(`load: cell: ${e?.message ?? e}`); }
        if (h != null) hs.push(h);
        else if (!hs.refused) { hs.refused = true; M.refused++; }
        M.geo += c.size; sizes[c.id] += c.size;
        if (M.geo > M.peakGeo) M.peakGeo = M.geo;
        if (c.more) return;
        if (hs.refused && !app.coverInner) W.postMessage({ op: 'cover', refused: [c.id, 0] });
        if (live[c.id] === 2) M.reloads++;
        if (live[c.id] !== 1) M.cells++;
        live[c.id] = 1;
        if (counting()) {
          const now = performance.now();
          if (!late[c.id] && inside(c.id, eye[0], eye[2])) lateOne(c.id, now);
          if (late[c.id]) arrived(c.id, now);
        } else if (late[c.id]) arrived(c.id, performance.now());
        return;
      }
      case 'uncell': {
        const hs = handles[c.id]; handles[c.id] = undefined;
        live[c.id] = 2; M.cells--; M.geo -= sizes[c.id]; sizes[c.id] = 0;
        for (const h of hs) R.dropPiece(h);
        return;
      }
      case 'error': complain(c.msg); return;
    }
  }

  function drain(all) {
    if (!softened) { softened = true; apply = softLandmarks(app, R, apply, handles); }
    if (qi >= q.length) return;
    if (awaited) return;
    if (!all && debt > 0) { debt -= upBytes; if (debt > 0) return; debt = 0; }
    const t0 = performance.now(), G = app.gpuMem, owner = G?.owner, hp = app.heroPaving, hp0 = hp?.ms ?? 0;
    if (G) G.owner = 'loader';
    let spent = 0;
    while (qi < q.length) {
      const c = q[qi], size = c.size ?? 0;
      if (!all && spent > 0 && size > 0) { const t1 = hp ? t0 + hp.ms - hp0 : t0; if (spent + size > upBytes || performance.now() - t1 > upMs || hop?.full(spent, t1)) break; }
      q[qi++] = null; qBytes -= size; spent += size;
      try { apply(c); } catch (e) { complain(`load: ${c.op}: ${e?.message ?? e}`); }
    }
    try { flushRows(); } catch (e) { complain(`load: materials: ${e?.message ?? e}`); }
    if (app.coverInner) { app.coverInner.flush(); app.coverInner.tell(); }
    if (G) G.owner = owner;
    if (qi >= q.length) { q = []; qi = 0; qBytes = 0; }
    took += spent;
    if (took > 16e6) { W.postMessage({ op: 'took', bytes: took }); took = 0; }
    if (!all) {
      // One upload larger than the budget is paid back over the next frames.
      if (spent > upBytes) debt = Math.min(spent - upBytes, upBytes * 4);
      const ms = performance.now() - t0 - (hp ? hp.ms - hp0 : 0);
      M.upMs += ms; if (ms > M.upMax) M.upMax = ms; if (spent > M.upPeak) M.upPeak = spent;
    }
  }

  // ---- link to the coordinator
  // Roaming keeps its own clock: game time while frames advance it, wall time otherwise.
  function dropDead() {
    awaited = 0;
    if (R.texMulti) return;
    const list = deadUploads(q, qi, (c) => (c.op === 'uncell' ? !!handles[c.id] : c.op === 'unmodel' ? modelH.has(c.id) : slots.has(c.id)));
    for (const i of list) {
      const c = q[i];
      qBytes -= c.size ?? 0; took += c.size ?? 0;
      if (c.op === 'uncell') live[c.id] = 2;
      c.bitmap?.close?.();
      q[i] = { op: 'skip', size: 0 };
    }
    M.leftBehind += list.length;
    if (typeof turn !== 'undefined' && turn) {
      turn.clear();
      for (let i = qi; i < q.length; i++) if (q[i].op !== 'skip' && q[i].op !== 'cut') turn.add(q[i], i, (id) => slots.has(id));
    }
  }
  if (app.latefadeTex) apply = app.latefadeTex.wrap(apply, slots, () => booted && !booting && !app.bootSide?.holding);
  let tick = 0, wall = performance.now(), was = app.frame.t;
  const clock = (f) => {
    if (!roam) return app.held && app.heldAt !== undefined ? app.heldAt : f.t;
    const w = performance.now(), dt = app.frame.t - was;
    tick += dt > 0 ? dt : app.frame.t === was && !app.embedded ? (w - wall) / 1000 : 0;
    was = app.frame.t; wall = w;
    return tick;
  };
  const calmView = roam?.steady(app);
  const held = () => { const g = app.roam.geometry?.()[0]; if (g === undefined) { app.roam.peakHeld = M.peakGeo; return M.geo; } return g; };
  let cramps = 0, cramping = -1;
  if (roam) { let told = -1e9; app.roam.cramped = () => { cramps++; const now = performance.now(); if (now - told > 2000) { told = now; W.postMessage({ op: 'cramped' }); } }; }
  const arena = () => {
    const low = st.roam?.space < cfg.roam.space * 0.899;
    if (!low && cramping === cramps) app.roam.room?.clear();
    cramping = low ? cramps : -1;
    const r = app.roam.room?.read();
    if (r) return [r[0], r[1], cramps, qBytes];
    const used = held();
    return [used, Math.max(0, app.roam.geo - used), cramps, qBytes];
  };
  const moved = (f) => { if (calmView) f = calmView.of(f); return Math.abs(f.eye[0] - sx) + Math.abs(f.eye[2] - sz); };
  const watch = watcher(app, (m) => W.postMessage(m));
  function send(frame, jump) {
    watch?.look(frame, booting);
    if (calmView) { const g = frame; calmView.watch(g); frame = calmView.of(g); calmView.follow(g, booting, (m) => W.postMessage(m)); }
    const t = clock(frame), d = Math.hypot(frame.eye[0] - sx, frame.eye[2] - sz);
    // Cells missing right after a teleport are not late arrivals.
    if (roam) { if (d > 60 || (d > 12 && t - stime > 1e-3 && d / (t - stime) > 150)) { jump = true; app.roam.cut = true; } }
    else if (d > 4 && (app.held || t - stime < 1e-3 || d / (t - stime) > 150)) jump = true;
    if (jump) { missing = 0; scanned = 0; per.clear(performance.now()); }
    if (jump) { jumped = true; late.fill(0); }
    sx = frame.eye[0]; sz = frame.eye[2]; stime = t; sentAt = performance.now();
    const U = roam && app.roam.pool?.usage?.();
    W.postMessage({ op: 'eye', x: sx, z: sz, t, seq: ++seq, jump, ...(roam && roam.view(frame)), ...(calmView?.hop() && { hop: true }), ...(U && M.used > 0 && { over: (U[1] / M.used) * 1.2 }), ...(roam && (cramps > 0 || st.roam?.cramped) && { arena: arena() }) });
  }
  const outstanding = () => remote + (q.length - qi) + (ack < seq ? 1 : 0);
  const leave = settleLeave();
  let away = false;
  function check() {
    if (outstanding()) return;
    jumped = false;
    if (!waiters.length) return;
    settled();
  }
  function settled(left) {
    const w = waiters; waiters = [];
    booting = false; booted = true; late.fill(0); missing = 0; per.clear(performance.now());
    if (freeze) frozen = true;
    W.postMessage({ op: 'boot', on: false, ...(left && { left }) });
    hop?.settled();
    for (const f of w) f();
    if (counting()) scanLate(performance.now());
  }
  /** Ends a settle that is still under way, so that the planner follows the player again. */
  function endSettle() {
    if (!booting || closed) return;
    if (awaited) dropDead();
    jumped = false; sentAt = 0;
    settled(true);
    if (qi < q.length && !idleTimer && !frozen) idleTimer = setTimeout(idle, 100);
  }
  // A harness may wait on pending() without stepping frames.
  const calm = hitchCalm(app);
  function idle() {
    idleTimer = 0;
    if (frozen) return;
    if (performance.now() - lastUpdate > 250 && !calm(performance.now() - lastUpdate)) { drain(true); check(); }
    if (qi < q.length) idleTimer = setTimeout(idle, 100);
  }

  const f0 = app.frame;
  await new Promise((ok, no) => {
    W.onerror = (e) => { complain(`load: ${e.message}`); if (app.glLoad && !geo) W.terminate(); no(new Error(e.message)); };
    W.onmessage = ({ data: m }) => {
      if (m.init) {
        table = m.table; rows = new Uint32Array(table.buffer, table.byteOffset, table.byteLength >> 2);
        dirty = new Uint8Array(Math.ceil(table.byteLength / 64 / BLOCK)); geo = m.geo; counts = m.counts; bases = m.bases; fittings = chunkFittings(app.layers, bases);
        live = new Uint8Array(counts.cells); late = new Float64Array(counts.cells); sizes = new Float64Array(counts.cells);
        if (table.byteLength) R.setMaterials(0, table);
        return ok();
      }
      if (awaited && m.ack >= awaited) { for (const c of m.cmds) { q.push(c); qBytes += c.size ?? 0; } m.cmds = []; dropDead(); }
      ack = m.ack; remote = m.pending; st = m.stats;
      for (const c of m.cmds) { q.push(c); qBytes += c.size ?? 0; }
      if (!booting && !awaited && st.roam?.after?.ids.length && !st.roam.ordinary) afterUp(q, qi, st.roam.after.ids, eye[0], eye[2], st.roam.after.ahead);
      if (booting || (jumped && !frozen)) { drain(true); check(); }
      else {
        if (qi < q.length && !idleTimer && !frozen) idleTimer = setTimeout(idle, 300);
      }
    };
    const g0 = calmView ? calmView.of(f0) : f0;
    sx = g0.eye[0]; sz = g0.eye[2]; stime = clock(f0);
    W.postMessage({ op: 'init', cfg, layers: app.layers, x: sx, z: sz, t: stime, ...(roam && roam.view(g0)) });
    watch?.look(f0, true);
  });

  return {
    /** Ends the loader's workers for good. */
    close() {
      closed = frozen = booted = true; booting = false; clearTimeout(idleTimer); idleTimer = 0;
      q = []; qi = qBytes = remote = 0; ack = seq;
      W.onmessage = W.onerror = null; W.terminate();
      const w = waiters; waiters = []; for (const f of w) f();
    },
    /** Resolves once everything needed around frame.eye is resident. May be called again to settle after a jump. */
    ready(frame = app.frame) {
      if (frozen) return Promise.resolve();
      app.latefadeTex?.finish();
      const t0 = performance.now();
      eye = calmView ? Float32Array.from(calmView.of(frame).eye) : frame.eye;
      settleId++;
      if (!booting) W.postMessage({ op: 'boot', on: true });
      booting = true;
      const far = booted && moved(frame) > 60;
      send(frame, moved(frame) > (roam ? 30 : 0.5));
      leave.begin(sx, sz); away = false;
      // What is queued for the place left behind waits for the planner's answer, so that evictions can cancel it.
      if (far && qi < q.length) { awaited = seq; setTimeout(() => { if (awaited && !closed) { dropDead(); drain(true); check(); } }, 1000); }
      return new Promise((ok) => {
        waiters.push(() => {
          if (!M.boot) { M.readyMs = performance.now() - t0; M.boot = { fetchedMB: MB(st.fetched), requests: st.requests, cells: M.cells, tex: M.tex, geoMB: MB(roam ? held() : M.geo), texMB: MB(M.used), texRgbaMB: MB(M.rgba), texBcMB: MB(M.bc) }; }
          ok();
        });
        if (!awaited) drain(true);
      });
    },
    /** True when the player drove off from a settle, which then ends. */
    get away() { return away; },
    left(frame) {
      if (!booting || !booted || !calmView || !waiters.length || app.bootSide?.holding) return false;
      const e = calmView.of(frame).eye;
      if (!leave.left(e[0], e[2], frame.t)) return false;
      jumped = false;
      away = true; settled(true);
      return true;
    },
    update(frame) {
      if (frozen) return;
      if (booting) this.left(frame);
      const now = performance.now();
      lastUpdate = now; calmView?.watch(frame); eye = calmView ? calmView.of(frame).eye : frame.eye;
      if (now - scanned > 500 && counting()) scanLate(now);
      if (!booting && (now - sentAt > 100 || moved(frame) > 16 || (roam && frame.t - was > 0.25))) {
        const d = moved(frame);
        if (d > 0.5 || now - sentAt > 1000) {
          send(frame, false);
          if (d > 0.5 && counting()) scanLate(now);
        }
      }
      if (qi < q.length) { drain(booting || jumped); if (jumped) check(); }
    },
    /** Ends the settle under way. With `id`, only when that is the latest settle. */
    leave(id) { if (id === undefined || id === settleId) endSettle(); },
    get settleId() { return settleId; },
    /** Tells the planner of `frame` without waiting for it. */
    place(frame) {
      if (frozen || booting) return;
      settleId++;
      eye = calmView ? Float32Array.from(calmView.of(frame).eye) : frame.eye;
      send(frame, moved(frame) > (roam ? 30 : 0.5));
    },
    /** Lateness of cell `i`: { layer, late, ms, missing }. */
    lateOf: (i) => per.of(i, performance.now()),
    /** Cells missing now, longest missing first. */
    lateList: () => per.list(performance.now()),
    /** `on` while the camera only passes through views, as in the glide down from a title screen. */
    passing(on) {
      if (!!on === !!app.passing) return;
      app.passing = !!on;
      if (!on) watch?.passed?.();
    },
    pending() {
      if (frozen) return 0;
      const f = app.frame;
      if (!booting) {
        const d = moved(f);
        if ((d > 0.5 && (d > 16 || app.held || performance.now() - lastUpdate > 250)) || watch?.changed(f)) send(f, false);
      }
      return outstanding();
    },
    switches: {
      stream(on) {
        if (freeze || !booted || closed) return;
        frozen = !on; W.postMessage({ op: 'freeze', on: frozen });
        if (on) { send(app.frame, true); lastUpdate = performance.now(); }
      },
    },
    cover: app.cover ?? null,
    /** [first material, first model] of each layer in the global tables. */
    bases,
    /** What is resident, for checks. See rt/probe.js. */
    probe: () => openProbe(app, { live, handles, bases, inside, eye: () => eye }),
    stats: () => ({
      fetchedMB: MB(st.fetched ?? 0), requests: st.requests ?? 0, ranges: st.ranges ?? 0, wasteMB: MB(st.waste ?? 0),
      residentCells: M.cells, residentModels: M.models, residentTex: M.tex,
      lateCells: M.late, leftBehind: M.leftBehind, lateFillCells: M.lateFill, missingCells: missing, lateByLayer: per.layers(performance.now()), lateAvgMs: M.lateDone ? Math.round(M.lateMs / M.lateDone) : 0, lateMaxMs: Math.round(M.lateMax),
      workerMs: Math.round(st.workerMs ?? 0), gpuTex: st.gpuTex ?? 0, ...(st.gpuError && { gpuError: st.gpuError }), gpuMs: Math.round(st.gpuMs ?? 0), chainMs: Math.round(st.chainMs ?? 0), planMs: +(st.planMs ?? 0).toFixed(1),
      cpuMB: MB(qBytes + (st.held ?? 0) + table.byteLength),
      // Roaming reports what the geometry takes on the GPU, which is what its budget counts.
      ...(roam ? { geoMB: MB(held()), peakGeoMB: MB(app.roam.peakHeld), geoAllocMB: MB(app.roam.geometry?.()[1] ?? 0), geoRawMB: MB(M.geo), geoGrown: app.roam.grown ?? 0 } : { geoMB: MB(M.geo), peakGeoMB: MB(M.peakGeo) }),
      texMode: mode, texMB: MB(M.used), texRgbaMB: MB(M.rgba), texBcMB: MB(M.bc), peakTexMB: MB(M.peakUsed), peakTexRgbaMB: MB(M.peakRgba), peakTexBcMB: MB(M.peakBc),
      texFormats: { ...formats }, bcRefused: st.refused ?? 0, bcWorstDb: +(st.worstDb ?? 99).toFixed(1), geoRefused: M.refused,
      added: st.added ?? 0, evicted: st.dropped ?? 0, reloads: M.reloads, failed: st.failed ?? 0, errors: M.errors, texFull: M.full,
      uploadMs: +M.upMs.toFixed(1), uploadMaxMs: +M.upMax.toFixed(2), uploadPeakMB: MB(M.upPeak),
      ...(st.roam && { roam: roam.roamStats(st.roam, cfg.roam) }),
      ...(app.mips && { mips: { cut: app.mips.cut, folded: app.mips.folded, raised: st.raised ?? 0, stale: app.mips.stale } }),
      ...(app.cover && { coverKept: st.coverKept ?? 0 }),
      texRetry: st.texRetry,
      speed: +(st.speed ?? 0).toFixed(1), lead: +(st.lead ?? 0).toFixed(1), linkMBs: MB(st.rate ?? 0), frozen, readyMs: Math.round(M.readyMs), boot: M.boot, total: counts,
    }),
  };
}

const unstaged = createLoader;
createLoader = async (app) => { if (app.world?.bootLayout) await laidOut(app); await app.bootStart?.filled?.(app); const l = await unstaged(app); return app.bootStart ? app.bootStart.join(app, l) : l; };

import { cuthopSide } from './cuthop.js';
import { lateness } from './mqnear-late.js';
import { landSide } from './mqlod-land-side.js';
import { deadUploads } from './mqlod-drop.js';
