import './ship-work.js';
import { coverBegin, coverJob, coverTags, coverDone } from './steady-cover-split-plan.js';
import { coverBegin as coverStart, coverGen, coverGone, coverGuard, coverStats, coverTold } from './steady-cover-plan.js';

import { bootPlan, hookPlan } from './boot-plan.js';
import { CLASSES, NO_TEX, classOf, packMaterial } from './format.js';
import { leanPlan } from './preset-mem.js';
import { fit, kept, keyOf, note, promoter } from './mips-plan.js';
import { markWalls } from './steady-latefade-walls-first.js';
import { afterLandings } from './near-land-after.js';
import { decodeSoon } from './near-land-after-queue.js';
import { governor, guessGeo, tracker } from './roam-plan.js';
import { modelMend } from './steady-models.js';
import { atlases, fitPlan, reachAt } from './preset-load.js';
import { materials, spotsOf } from './roam-demand.js';
import { locate } from './load-lib.js';
import { KILLED, healer, noteSource, sourceOf } from './load-heal.js';
import { codecOf } from './load-codec.js';
import { landing } from './mqlod-land.js';
import { cuthop } from './cuthop-plan.js';
import { moveAhead } from './big-cells-records.js';

let opening = null;
const pace = tracker();
let holding = false, dir = null, gov = null, leapt = false, ey = 0, settling = false;
const tables = [], coded = [];

import { homehop } from './homehop-plan.js';
import { sharedTex, texRetries } from './near-tex-retry.js';

const SPAN = 4 << 20, DRIVE_SPAN = 1 << 20, READS = 6, HOLD = 192 << 20, URGENT = 2.5, CALM = 2 << 20;
const IDLE = 0, LOADING = 1, LIVE = 2, FAILED = 3;
const SLOTS = ['color', 'normal', 'orm', 'emissive'];
let staged = null, hop = null;

let cfg, mode;
let land = null, landDue = false;
const plainRoom = [false, false, false, false];
const cells = [], models = [], texs = [], files = [];
let matTex;
const active = new Set();
const S = { gpuMs: 0, gpuTex: 0, refused: 0, worstDb: 99, fetched: 0, requests: 0, ranges: 0, waste: 0, workerMs: 0, chainMs: 0, failed: 0, added: 0, dropped: 0, texels: 0, held: 0, planMs: 0, latency: 0.5, rate: 6e6 };

const fileIds = new Map();
function file(url) { let i = fileIds.get(url); if (i === undefined) { fileIds.set(url, (i = files.length)); files.push(url); } return i; }

const KIND = { color: 'color', colour: 'color', srgb: 'color', albedo: 'color', basecolor: 'color', emissive: 'color', normal: 'normal', orm: 'orm', data: 'orm', linear: 'orm' };
const USE = ['color', 'normal', 'orm', 'color'];
const READS_MASK = [15, 3, 7, 7];
const wantOf = (f) => { f = String(f ?? '').toLowerCase(); return !f ? '' : f.startsWith('bc') ? 'bc7' : /^(rgba|plain|none|raw)/.test(f) ? 'rgba' : ''; };

function where(src, off, len, dir) {
  const M = cfg?.moved, at = M && src?.[0] === '/' ? M.at[`${src}:${off ?? 0}:${len ?? -1}`] : undefined;
  const r = at === undefined ? [new URL(src, dir).href, off] : [M.url, at];
  const q = globalThis.__shipped?.place(r[0], r[1] ?? 0, len);
  return q ? [file(q[0]), q[1]] : [file(r[0]), r[1]];
}

function build(layers) {
  let nm = 0; for (const L of layers) nm += L.materials?.length ?? 0;
  const table = new Uint8Array(Math.max(1, nm) * 64), byKey = new Map(), bases = [];
  matTex = new Int32Array(Math.max(1, nm) * 4).fill(-1);
  let matBase = 0;
  for (const L of layers) {
    const pack = file(new URL(L.pack ?? 'pack.bin', L.dir).href), modelBase = models.length, layer = bases.length;
    bases.push([matBase, modelBase]);
    const guess = [];
    const told = !!cfg.roam && !cfg.roam.measure && (L.textures ?? []).some((t) => t.where?.length);
    for (const m of L.materials ?? []) SLOTS.forEach((k, s) => { const l = m.tex?.[k]; if (l >= 0) guess[l] ??= USE[s]; });
    const map = (L.textures ?? []).map((t, i) => {
      const q = cfg.lib && t.lib ? locate(cfg.lib, t) : null;
      const [f, off] = q ? [file(q[0]), q[1]] : where(t.src ?? L.pack ?? 'pack.bin', t.off, t.len, L.dir), len = q ? q[2] : t.len ?? -1, kind = KIND[t.kind] ?? guess[i] ?? 'color';
      const key = keyOf(t, `${f}:${off ?? 0}:${len}:${kind}`, kind);
      let g = byKey.get(key);
      if (!g) {
        const edge = Math.max(t.w ?? 0, t.h ?? 0);
        g = { id: texs.length, type: 'tex', f, off: off ?? 0, len, kind, cls: edge ? classOf(edge) : -1, cut: 0, mask: 0,
          want: wantOf(t.format ?? t.codec), users: [], refs: 0, state: IDLE, wait: [], prio: 0 };
        texs.push(g); byKey.set(key, g);
      } else if (g.cls >= 0) g.cls = Math.max(g.cls, classOf(Math.max(t.w ?? 0, t.h ?? 0)));
      if (cfg.mips) note(g, t);
      if (told) { const s = spotsOf(t.where); if (s) (g.spots ??= []).push(s); else g.whole = true; }
      return g.id;
    });
    if (cfg.preset) atlases(L, (i) => { if (map[i] !== undefined) texs[map[i]].atlas = true; });
    (L.materials ?? []).forEach((m, i) => {
      const row = matBase + i;
      packMaterial(m, table, row, () => NO_TEX);
      SLOTS.forEach((k, s) => {
        const l = m.tex?.[k];
        if (l === undefined || l === null || l < 0 || map[l] === undefined) return;
        const g = texs[map[l]];
        matTex[row * 4 + s] = g.id; g.users.push(row * 4 + s);
        g.mask |= (typeof m.family === 'number' && m.family >= 16) || (cfg.engine && (m.flags & 256)) ? 15 : READS_MASK[s];
        if (m.family === 'ground' && !g.want) g.want = 'bc7';
        const cut = m.cutoff ?? 0.5;
        if (s === 0 && m.family === 'foliage' && cut >= 0.1 && cut <= 0.9) g.cut = cut;
      });
    });
    const R = cfg.roam;
    const dec = cfg.codecs && L.codec ? coded.push({ name: String(L.codec), urls: cfg.codecs[L.codec] ?? [], layer: L.name, shared: L.shared ? new URL(L.shared, L.dir).href : undefined }) - 1 : -1;
    if (R) tables.push(told ? null : materials(L.materials ?? [], map));
    const src = (p) => {
      const [f, off] = p.src || globalThis.__shipped ? where(p.src || (L.pack ?? 'pack.bin'), p.off, p.len, L.dir) : [pack, p.off], s = { f, off: off ?? 0, len: p.len ?? 0, raw: p.raw ?? p.len ?? 0 };
      if (dec >= 0 && codecOf(L, p)) { s.codec = dec; s.meta = p; }
      if (R) { s.layer = layer; s.grid = 0; s.told = told; }
      return s;
    };
    for (const m of L.models ?? []) models.push({ id: models.length, matBase, levels: (m.levels ?? []).filter((l) => l.len > 0).map((l) => ({ ...src(l), near: l.near ?? 0, far: l.far ?? 1e9 })), refs: 0, state: IDLE, wait: [], tex: [], prio: 0 });
    if (L.cells?.length > 1 && L.cells.every((c) => c.cz === undefined && (c.z === 0 || c.z === 1))) emit({ op: 'error', msg: `load: layer ${L.name} lost its cell z coordinates; bake with the fixed lib.mjs` });
    for (const c of L.cells ?? []) if (c.len > 0) cells.push({ id: cells.length, ...src(c), x: c.x, z0: c.cz ?? c.z, half: (c.size ?? 128) / 2, reach: c.reach ?? 400, matBase, modelBase, nMat: L.materials?.length ?? 0, nModel: L.models?.length ?? 0,
      list: (c.tex ?? []).map((l) => map[l]).filter((g) => g !== undefined), state: IDLE, prio: 0, gen: 0, ...((c.objects || c.iobjects) && { tagged: { objects: c.objects, iobjects: c.iobjects } }) });
    for (let i = modelBase; i < models.length; i++) models[i].nMat = L.materials?.length ?? 0;
    matBase += L.materials?.length ?? 0;
  }
  for (const c of cells) c.weight = c.len + c.list.reduce((s, t) => s + Math.max(0, texs[t].len), 0);

  const per = [0, 0, 0, 0];
  for (const t of texs) if (t.cls < 0) per.forEach((_, i) => per[i]++); else per[kept(t)]++;
  let left = cfg.arrays;
  if (cfg.roam) per.forEach((n, i) => { per[i] = Math.max(1, Math.min(n, Math.floor(cfg.roam.tex / 2 / (CLASSES[i] ** 2 * 4 / 3)))); });
  per.forEach((n, i) => { left -= Math.ceil(n / Math.max(1, Math.min(2048, Math.floor(cfg.arrayBytes / (CLASSES[i] ** 2 * 4 / 3))))); });
  for (const i of [0, 1, 2, 3].sort((a, b) => per[b] - per[a])) if (per[i] && left > 0) { plainRoom[i] = true; left--; }
  return { table: table.subarray(0, nm * 64).slice(), bases };
}

function texOf(owner, mats, into) {
  for (const m of mats) if (m < owner.nMat) for (let s = 0; s < 4; s++) { const g = matTex[(owner.matBase + m) * 4 + s]; if (g >= 0) into.add(g); }
  return into;
}

let out = [], move = [], queued = false, ack = 0;
let unapplied = 0;
function emit(c, ...bufs) { out.push(c); unapplied += c.size ?? 0; for (const b of bufs) move.push(b); if (cfg?.geopack) for (const p of c.levels ? c.levels.map((l) => l.piece) : [c.piece]) if (p?.geopack) for (const a of [p.geopack.words, p.geopack.idx, p.geopack.rec, p.geopack.dir]) move.push(a.buffer); flushSoon(); }
function flushSoon() { if (!queued) { queued = true; setTimeout(flush, booting ? 8 : 0); } }
function flush() {
  if (guard) S.coverKept = coverStats().kept;
  queued = false;
  let pending = up.pending();
  if (cfg.mips) S.raised = up.raised();
  if (gov?.homehop) pending += gov.homehop.owed(booting);
  for (const c of active) if (c.state === LOADING) pending++;
  if (gov && settling && !pending) { settling = false; gov.finish(); pending = up.pending(); }
  if (gov && !booting) pending -= up.pending();
  moveAhead(out, move, !!cfg?.geopack);
  postMessage({ cmds: out, ack, pending, stats: { ...S, speed, lead: leadNow } }, move);
  out = []; move = [];
}
function fail(what, err) {
  S.failed++;
  if (S.failed <= 8) emit({ op: 'error', msg: `load: ${what}: ${err}` });
}

let reads = [], busy = 0, flying = 0, pumpTimer = 0, holdUntil = 0, open = false, linkFrom = 0, linkBytes = 0;
function read(src, owner, done) {
  if (src.len === 0) { queueMicrotask(() => done(null, 'empty range')); return null; }
  const r = { f: src.f, off: src.off, len: src.len, owner, done, dead: false };
  reads.push(r);
  if (holdUntil && owner.prio <= URGENT) { clearTimeout(pumpTimer); pumpTimer = 0; }
  pumpSoon();
  return r;
}
function pumpSoon(ms = 0) { if (!pumpTimer) pumpTimer = setTimeout(() => { pumpTimer = 0; pump(); }, ms); }

function pump() {
  if (busy >= READS) return;
  reads = reads.filter((r) => !r.dead);
  if (!reads.length) { open = false; holdUntil = 0; return; }
  while (busy < READS && reads.length) {
    let best = 0;
    for (let i = 1; i < reads.length; i++) if (reads[i].owner.prio < reads[best].owner.prio) best = i;
    const head = reads[best];
    if (unapplied > HOLD && head.owner.prio > -10 && !booting) return;
    if (!booting && speed > 1 && head.owner.prio > URGENT && flying > CALM) return;
    if (!open && !booting && speed > 1 && head.owner.prio > URGENT && cfg.batch > 0) {
      const now = performance.now();
      if (!holdUntil) holdUntil = now + cfg.batch;
      if (now < holdUntil) { pumpSoon(holdUntil - now); return; }
      open = true;
    }
    holdUntil = 0;
    const group = [head], span = booting ? SPAN : DRIVE_SPAN; let lo = head.off, hi = head.off + head.len;
    head.taken = true;
    if (head.len > 0) {
      const same = reads.filter((r) => r.f === head.f && r.len > 0).sort((a, b) => a.off - b.off);
      const join = (r) => {
        const a = Math.min(lo, r.off), b = Math.max(hi, r.off + r.len);
        if (r.off > hi + cfg.gap || r.off + r.len < lo - cfg.gap || b - a > span) return false;
        r.taken = true; group.push(r); lo = a; hi = b; return true;
      };
      const i = same.indexOf(head);
      for (let k = i + 1; k < same.length && join(same[k]); k++);
      for (let k = i - 1; k >= 0 && join(same[k]); k--);
    }
    reads = reads.filter((r) => !r.taken);
    fetchGroup(head.f, lo, hi, group);
  }
  if (!reads.length) open = false;
}

async function fetchRange(url, lo, hi, whole) {
  for (let i = 0; ; i++) {
    try {
      S.requests++;
      const r = await fetch(url, whole ? {} : { headers: { range: `bytes=${lo}-${hi - 1}` } });
      if (!r.ok) { const e = new Error(`${url}: ${r.status}`); e.final = r.status < 500 && r.status !== 429; throw e; }
      const b = await r.arrayBuffer();
      S.fetched += b.byteLength;
      if (whole) return b;
      if (r.status === 200) return b.slice(lo, hi);
      if (b.byteLength !== hi - lo) throw new Error(`${url}: short read`);
      return b;
    } catch (e) {
      if (e.final || i >= 2) throw e;
      await new Promise((ok) => setTimeout(ok, 150 * (i + 1)));
    }
  }
}

async function fetchGroup(f, lo, hi, group) {
  if (!busy++) { linkFrom = performance.now(); linkBytes = 0; }
  S.ranges += group.length;
  const whole = group[0].len < 0, span = whole ? 0 : hi - lo;
  flying += span;
  try {
    const b = await fetchRange(files[f], lo, hi, whole);
    linkBytes += b.byteLength;
    const took = (performance.now() - linkFrom) / 1000;
    if (linkBytes > 1e6 && took > 0.05) { S.rate += (Math.min(200e6, Math.max(1e6, linkBytes / took)) - S.rate) * 0.3; linkFrom = performance.now(); linkBytes = 0; }
    let used = 0;
    for (const r of group) {
      used += whole ? b.byteLength : r.len;
      if (r.dead) continue;
      r.done(group.length === 1 ? b : b.slice(r.off - lo, r.off - lo + r.len));
    }
    S.waste += Math.max(0, b.byteLength - used);
  } catch (e) { for (const r of group) if (!r.dead) r.done(null, e.message); }
  busy--; flying -= span;
  pump();
}

const KEPT = 64e6, images = new Map();
let keptBytes = 0;
function keepImage(t, b) {
  if (images.has(t) || b.byteLength > KEPT / 8) return;
  images.set(t, b.slice(0)); keptBytes += b.byteLength;
  for (const [o, v] of images) { if (keptBytes <= KEPT) break; images.delete(o); keptBytes -= v.byteLength; }
}
const stash = (t, bytes) => { if (bytes && kept(t) < t.cls) keepImage(t, bytes); };
function readImage(t, done) {
  if (!gov) return read(t, t, done);
  const b = images.get(t);
  if (b) { images.delete(t); images.set(t, b); queueMicrotask(() => done(b.slice(0))); return null; }
  const take = (bytes, err) => { stash(t, bytes); done(bytes, err); };
  if (t.early) { if (t.earlyBy && t.prio < t.earlyBy.prio) t.earlyBy.prio = t.prio; t.early.push(take); return null; }
  return read(t, t, take);
}
let aheadBytes = 0;
function keepEarly(t) {
  const next = read;
  read = (src, by, done) => {
    read = next;
    t.earlyBy = by;
    return next(src, by, (bytes, err) => { if (t.earlyBy === by) t.earlyBy = null; done(bytes, err); });
  };
}
function early(t, prio) {
  if (t.earlyBy && prio < t.earlyBy.prio) t.earlyBy.prio = prio;
  if (t.state !== IDLE || t.early || images.has(t) || aheadBytes > KEPT) return;
  keepEarly(t);
  const w = (t.early = []), n = Math.max(0, t.len);
  aheadBytes += n;
  read(t, { prio }, (bytes, err) => {
    t.early = null;
    if (!w.length) {
      if (!bytes) { aheadBytes -= n; return; }
      keepImage(t, bytes); setTimeout(() => (aheadBytes -= n), 2000); return;
    }
    aheadBytes -= n;
    const copies = w.map((_, i) => (bytes && i ? bytes.slice(0) : bytes));
    w.forEach((f, i) => f(copies[i], err));
  });
}

const pool = [], jobs = new Map();
const geoQ = [], texQ = [];
let jobId = 0;
const heal = healer({
  pool, jobs, spawn: (s) => spawnOne(s),
  reread: (src, owner, done) => (src.type === 'tex' ? readImage(src, done) : read(src, owner, done)),
  queue: (j) => (j.job.type === 'piece' ? geoQ : texQ).push(j), dispatch: () => dispatch(),
  cancelled: (j) => !!j.cancelled?.(), drop: (j) => j.done(null, 'cancelled'), changed: () => flushSoon(),
});
S.heal = heal.stats;
function spawnOne(s) {
  const w = { w: new Worker(new URL('./load-work.js', import.meta.url), { type: 'module' }), n: 0, since: 0 };
  w.w.onmessage = ({ data }) => {
    if (data.pong) return heal.heard(w);
    const j = jobs.get(data.id), now = performance.now();
    if (!j || j.w !== w) return data.bitmap?.close();
    jobs.delete(data.id); w.n--;
    S.workerMs += now - w.since; w.since = now; S.chainMs += data.chainMs ?? 0;
    heal.finished(w, j, !data.error);
    j.done(data.error ? null : data, data.error);
    dispatch();
  };
  w.w.onerror = (e) => { e.preventDefault(); heal.lose(w, e.message); };
  w.w.onmessageerror = () => heal.lose(w, 'unreadable answer');
  const post = w.w.postMessage.bind(w.w);
  w.w.postMessage = (m, ...r) => { if (m.id !== undefined) heal.sent(w, jobs.get(m.id)); return post(m, ...r); };
  coded.forEach((spec, codec) => w.w.postMessage({ type: 'codec', codec, spec }));
  tables.forEach((table, layer) => { if (table) w.w.postMessage({ type: 'table', layer, table }); });
  heal.joined(w, s);
  pool.push(w);
  return w;
}
function spawn(n) { for (let i = 0; i < n; i++) spawnOne(); }
const lost = (j) => j.lost;
function decode(job, owner, done, cancelled) {
  if (cfg.wcrown && job.type === 'piece' && owner?.levels) { const k = cfg.wcrown.find(([a, b]) => owner.id >= a && owner.id < b); if (k) job.wcrown = k[2]; } if (cfg.gl?.codec && job.how) job.how.codec = cfg.gl.codec;
  const j = { job, owner, done, src: sourceOf(job.bytes) ?? (owner?.type === 'tex' ? owner : null), cancelled };
  if (heal.killer(j)) { job.bitmap?.close(); return queueMicrotask(() => done(null, KILLED)); }
  (job.type === 'piece' ? geoQ : texQ).push(j); dispatch();
}
const dispatch0 = dispatch;
dispatch = () => {
  if (!pool.length) {
    if (!heal.waiting()) return dispatch0();
    for (const q of [geoQ, texQ]) for (let i = q.length - 1; i >= 0; i--) if (q[i].cancelled?.()) q.splice(i, 1)[0].done(null, 'cancelled');
    return;
  }
  if (!pool.some((w) => w.alone) && !geoQ.some(lost) && !texQ.some(lost)) return dispatch0();
  const held = [], suspects = [];
  for (const q of [geoQ, texQ]) {
    let k = 0;
    for (const j of q) {
      if (j.lost && j.cancelled?.()) j.done(null, 'cancelled');
      else if (j.suspect) suspects.push(j);
      else q[k++] = j;
    }
    q.length = k;
  }
  suspects.sort((a, b) => a.owner.prio - b.owner.prio);
  const one = suspects[0], free = one && pool.find((w) => heal.fits(one, w));
  if (free) {
    suspects.shift();
    free.since = performance.now();
    one.job.id = ++jobId; one.w = free; jobs.set(jobId, one); free.n++;
    if (one.job.gpu && !onGpu(one.job.how)) one.job.gpu = false;
    free.w.postMessage(one.job, [one.job.bytes ?? one.job.bitmap]);
  }
  const kept = suspects.length && !pool.some((w) => w.alone) ? pool.find((w) => !w.n) ?? pool.find(heal.free) : null;
  for (const w of pool) if (w.alone || w === kept) { held.push([w, 2 - w.n]); w.n = 2; }
  try { dispatch0(); } finally {
    for (const [w, k] of held) w.n -= k;
    for (const j of suspects) (j.job.type === 'piece' ? geoQ : texQ).push(j);
  }
};
function take(q) {
  if (q === geoQ && !booting) q = decodeSoon(geoQ, texQ);
  let b = 0;
  for (let i = 1; i < q.length; i++) if (q[i].owner.prio < q[b].owner.prio) b = i;
  const j = q[b]; q[b] = q[q.length - 1]; q.pop(); return j;
}
function dispatch() {
  if (!pool.length) { for (const j of [...geoQ.splice(0), ...texQ.splice(0)]) j.done(null, 'no decode worker'); return; }
  for (const w of pool) while (w.n < 2 && (geoQ.length || texQ.length)) {
    if (gov?.homehop?.rests(pool, w)) break;
    const j = take(geoQ.length ? geoQ : texQ);
    if (!w.n) w.since = performance.now();
    j.job.id = ++jobId; j.w = w; jobs.set(jobId, j); w.n++;
    if (j.job.gpu && !onGpu(j.job.how)) j.job.gpu = false;
    w.w.postMessage(j.job, [j.job.bytes ?? j.job.bitmap]);
  }
}
function loadPiece(src, owner, done, split = 0, known = false) {
  const gen = src.gen, cell = src.modelBase !== undefined && src.state === LOADING && !src.piece;
  const h = read(src, owner, (bytes, err) => {
    if (!bytes) return done(null, err);
    noteSource(bytes, src);
    const job = { type: 'piece', bytes, raw: src.raw, split, geopack: cfg.geopack };
    if (src.codec !== undefined) { job.codec = src.codec; job.meta = src.meta; }
    const cover = coverJob(src); if (cover) job.cover = cover;
    if (gov && !known) { job.layer = src.layer; job.grid = src.grid; if (src.told) job.told = true; }
    decode(job, owner, cell ? (r, e) => { if (e !== 'cancelled') done(r, e); else if (src.read === h) src.read = null; } : done, cell ? () => src.gen !== gen : null);
  });
  return h;
}

let gpu = null, gpuOpen = false, gpuBusy = 0, gpuBytes = 0, gpuWait = null, gpuSeen = 0;
const gpuJobs = new Map();
function openGpu() {
  if (!cfg.gpu || (mode !== 'auto' && mode !== 'bc7')) return;
  gpu = new Worker(new URL('./load-gpu.js', import.meta.url), { type: 'module' });
  let opened; gpuWait = new Promise((ok) => (opened = ok));
  const lose = (why) => {
    opened(); gpuWait = null; gpuOpen = false;
    if (why) S.gpuError = why;
    for (const [id, j] of gpuJobs) { gpuJobs.delete(id); j.again(); }
    gpuBusy = gpuBytes = 0; gpu?.terminate(); gpu = null;
  };
  gpu.onerror = (e) => { e.preventDefault(); lose('gpu worker failed'); };
  const dog = setInterval(() => { if (!gpu) clearInterval(dog); else if (gpuBusy && cfg.gpu !== 2 && performance.now() - gpuSeen > 5000) lose('gpu encoder stalled'); }, 1000);
  gpu.onmessage = ({ data }) => {
    gpuSeen = performance.now();
    if ('opened' in data) { gpuOpen = data.opened; opened(); gpuWait = null; if (!gpuOpen) lose(); else closeGpu(); return; }
    if (data.gpuMs !== undefined) { S.gpuMs += data.gpuMs; closeGpu(); return; }
    const j = gpuJobs.get(data.id); gpuJobs.delete(data.id); gpuBusy--; gpuBytes -= j.size;
    if (data.retry) { gpuOpen = false; S.gpuError = data.why; j.cpu(data.retry); return; }
    S.gpuTex++; j.done(data);
  };
  gpu.postMessage({ open: true, force: cfg.gpu === 2 });
  if (cfg.gpu !== 2) setTimeout(() => { if (gpuWait) { opened(); gpuWait = null; } }, 1500);
}
function closeGpu() { if (gpu && !booting && !staged?.active && !gpuBusy && !gpuWait) { gpu.postMessage({ close: true }); gpu = null; gpuOpen = false; } }
const onGpu = (how) => (gpuOpen || gpuWait) && (booting || staged?.active) && !how.cut && how.want !== 'rgba' && (cfg.gpu === 2 || gpuBytes < 256e6);


let gate = null;
function openGate() {
  if (!gate) return;
  const g = gate; gate = null; clearTimeout(g.timer);
  gov.survey();
  for (const t of g.list) { t.mp.waiting = false; if (t.refs) startTex(t); else { t.state = IDLE; t.wait = []; } }
  flushSoon();
}
function checkGate() {
  if (!gate) return;
  for (const c of active) if (c.state === LOADING && (!c.piece || c.models.some((m) => models[m].state === LOADING && !models[m].got))) return;
  openGate();
}
function acquire(r, prio, then) {
  if (gov?.homehop?.acquire(r, prio, then)) return;
  if (!r.refs++) gov?.note(r);
  if (gate && r.type === 'tex' && r.state === IDLE && !hop?.passes(r)) { r.prio = prio; r.wait.push(then); r.state = LOADING; r.mp.waiting = true; gate.list.push(r); return; }
  if (r.state === IDLE) { r.prio = prio; r.wait.push(then); (r.type === 'tex' ? startTex : startModel)(r); return; }
  if (r.earlyBy && prio < r.earlyBy.prio) r.earlyBy.prio = prio;
  if (prio < r.prio) { r.prio = prio; if (r.type !== 'tex') for (const t of r.tex) if (prio < texs[t].prio) texs[t].prio = prio; }
  if (r.state === LOADING) r.wait.push(then); else then();
}
function settle(r, state) {
  r.state = state; const w = r.wait; r.wait = [];
  if (state === LIVE && r.type === 'tex') texRetry.landed(r);
  for (const f of w) f();
  if (!r.refs) { r.refs = 1; release(r); }
}
function release(r) {
  if (gov?.homehop?.release(r)) { if (r.parked && r.type === 'tex') texRetry.gone(r); return; }
  if (--r.refs > 0 || r.state === LOADING) return;
  if (r.state === LIVE) emit({ op: r.type === 'tex' ? 'untex' : 'unmodel', id: r.id });
  r.state = IDLE;
  if (r.type === 'tex') { texRetry.gone(r); delete r.shown; }
  if (r.type !== 'tex') { for (const t of r.tex) release(texs[t]); r.tex = []; }
}

let up = promoter({ texs, live: (t) => t.state === LIVE, reload: (t, end) => startTex(t, end), changed: () => flushSoon() });
const texRetry = texRetries({
  active, models, eye: () => [ex, ez], gov: () => gov, margin: () => cfg.margin, plan: () => { if (!frozen) plan(); }, changed: () => flushSoon(),
  waits: () => frozen || !!gate, backed: () => unapplied > HOLD,
  coarse: (t) => !!(gov?.texHeld ? gov.texHeld(t) : opening?.coarse?.(t)),
  whole: (t) => !gov.moves(t) || t.had < 0 || (t.raw === undefined && t.kind !== 'color'),
  shared: () => (shared ??= sharedTex(cfg.homehop?.layers ?? [], cells)),
  wanted: (c) => !!opening?.wants?.(c) || !!gov?.landmarkKeeps?.(c, ex, ez),
  restore: texRestore, unqueue: (t) => gov?.texUnqueue(t), room: () => gov?.texRoom(),
  read(t) { if (unapplied > HOLD) t.prio = Math.min(t.prio, -10); gov?.readmit(t); startTex(t); },
  reload(t) {
    if (unapplied > HOLD) t.prio = Math.min(t.prio, -10);
    if (gov) gov.texWhole(t);
    else { t.mp.busy = true; startTex(t, () => { t.mp.busy = false; if (t.state === LIVE) up.settle(t); flushSoon(); }); }
  },
});
let shared = null;
S.texRetry = texRetry.stats;
const forgetImage = (t) => { const b = images.get(t); if (b) { images.delete(t); keptBytes -= b.byteLength; } };

function startTex(t, again, whole) {
  if (!again) { gov?.admit(t); t.state = LOADING; }
  whole ||= t.shown !== undefined;
  const gen = (t.gen = (t.gen ?? 0) + 1);
  let keep = kept(t);
  const dropped = () => {
    if (again) { if (t.gen === gen && t.state === LIVE) return false; if (t.gen === gen) texRetry.ended(t); again(); again = () => {}; return true; }
    if (t.refs) return false; t.state = IDLE; t.wait = []; texRetry.gone(t); return true;
  };
  readImage(t, (bytes, err) => {
    if (dropped()) return;
    if (gov) keep = kept(t);
    const unwanted = () => !!again && (t.gen !== gen || t.state !== LIVE);
    const done = (r, e) => {
      if (gov && r && t.cls >= 0) keep = gov.landing(t, keep);
      if (r?.only && (keep < r.cls || t.had !== r.cls - r.only)) r = { ...r, stale: true };
      if (r && t.mp && keep < r.cls) return fit(r, keep).then((q) => land(q), (x) => { r.bitmap?.close(); land(null, x); });
      land(r, e);
    };
    const land = (r, e) => {
      if (dropped()) { r?.bitmap?.close(); return; }
      if (r?.stale) { if (keep === t.had) { texRetry.ended(t); again(); if (!t.mp?.busy) texRetry.idle(t); return; } return startTex(t, again, true); }
      if (!r && bytes) forgetImage(t);
      if (!r && again) { if (t.had < 0 && t.shown >= 0 && !t.texLost) t.had = t.shown; texRetry.unraised(t, e); again(); if (!t.mp?.busy) texRetry.idle(t); return; }
      if (!r) { fail(`texture ${files[t.f]}@${t.off}`, e); texRetry.failed(t, e); return settle(t, FAILED); }
      if (gov && t.cls < 0) { t.cls = r.cls; t.mp.to = r.cls; }
      if (gov) t.raw = !!r.bitmap || !r.format.startsWith('bc');
      if (t.mp) t.had = r.cls; else t.cls = r.cls;
      if (again) { if (t.texLost) { t.mp.short = true; gov?.texRetry(); } texRetry.landed(t); }
      delete t.shown;
      S.texels += r.w * r.h;
      if (r.db) { if (r.db < 36) { S.refused++; t.want = 'rgba'; } else if (r.db < S.worstDb) S.worstDb = r.db; }
      if (gov && r.db >= 36 && !t.want) t.want = 'bc7';
      const c = { op: 'tex', id: t.id, cls: r.cls, kind: t.kind, users: (t.packed ??= Int32Array.from(t.users)), size: r.size };
      if (r.only) { c.only = r.only; gov.stats.partial++; }
      if (r.bitmap) { c.bitmap = r.bitmap; emit(c, r.bitmap); } else { c.format = r.format; c.buf = r.buf; c.offs = r.offs; if (r.spare) { c.spare = r.spare; emit(c, r.buf, r.spare.buf); } else emit(c, r.buf); }
      if (again) { again(); if (gov && t.state === LIVE && !t.mp.busy) gov.texLanded(t); if (!t.mp?.busy) texRetry.idle(t); return; }
      settle(t, LIVE);
      if (t.mp) up.settle(t);
    };
    if (!bytes) return done(null, err);
    const how = { mode, mask: t.mask || 15, cut: t.cut, want: t.want, plain: t.cls < 0 ? plainRoom.every(Boolean) : plainRoom[keep], spare: true, ...(t.mp && { keep }) };
    if (gov && again && !whole && cfg.roam.part && t.raw === false && t.had >= 0 && t.had < keep && (t.want === 'bc7' || mode === 'bc7' || !how.plain)) { how.only = keep - t.had; how.want = 'bc7'; }
    if (!onGpu(how)) return decode({ type: 'tex', bytes, cls: t.cls, kind: t.kind, how }, t, done, unwanted);
    decode({ type: 'tex', bytes, cls: t.cls, kind: t.kind, how, gpu: true }, t, async (r, e) => {
      if (!r) return done(null, e);
      if (!r.gpu) return done(r);
      if (gpuWait) await gpuWait;
      const cpu = (bitmap) => decode({ type: 'tex', bitmap, cls: r.cls, w: r.w, h: r.h, kind: t.kind, how }, t, done, unwanted);
      if (dropped()) { r.bitmap.close(); return; }
      if (!gpuOpen) return cpu(r.bitmap);
      const id = ++jobId; if (!gpuBusy++) gpuSeen = performance.now(); gpuBytes += r.size;
      gpuJobs.set(id, { done, cpu, size: r.size, again: () => read(t, t, (b, err) => (b ? decode({ type: 'tex', bytes: b, cls: r.cls, kind: t.kind, how }, t, done, unwanted) : done(null, err))) });
      gpu.postMessage({ id, bitmap: r.bitmap, cls: r.cls, edge: CLASSES[r.cls], w: r.w, h: r.h, kind: t.kind, how }, [r.bitmap]);
    }, unwanted);
  });
}

function texRestore(t) {
  const whole = () => {
    if (gov) gov.texWhole(t);
    else { t.mp.busy = true; startTex(t, () => { t.mp.busy = false; if (t.state === LIVE) up.settle(t); flushSoon(); }); }
  };
  if (unapplied > HOLD) t.prio = Math.min(t.prio, -10);
  if (!opening?.restore) return whole();
  t.mp.busy = true;
  const taken = opening.restore(t, (ok) => {
    t.mp.busy = false;
    if (t.state !== LIVE) { texRetry.gone(t); return; }
    if (ok) { texRetry.landed(t); t.mp.short = true; }
    if (!t.texLost) { gov?.settle(t); flushSoon(); return; }
    if (ok === false) { whole(); return; }
    texRetry.ended(t);
  });
  if (!taken) { t.mp.busy = false; whole(); }
}

function texThrew(t, cls) {
  if (t.state !== LIVE || !t.mp) return;
  t.had = cls;
  if (!t.mp.busy) texRetry.unraised(t, 'upload failed');
  flushSoon();
}

function startModel(m) {
  m.state = LOADING;
  const got = new Array(m.levels.length);
  let left = m.levels.length;
  const finish = () => {
    m.tex = [...got.reduce((s, g) => (g ? texOf(m, g.mats, s) : s), new Set())];
    if (gov) { m.got = true; gov.model(m, got); }
    let n = m.tex.length + 1;
    const one = () => {
      if (--n) return;
      if (!m.refs) { for (const t of m.tex) release(texs[t]); m.tex = []; m.state = IDLE; m.wait = []; return; }
      const levels = [];
      got.forEach((g, i) => { if (g) levels.push({ piece: g.parts[0], near: m.levels[i].near, far: m.levels[i].far }); });
      if (cfg.cover && !levels.length && m.levels.length) emit({ op: 'cover-fail', model: m.id });
      emit({ op: 'model', id: m.id, matBase: m.matBase, levels, size: levels.reduce((s, l) => s + l.piece.buf.byteLength, 0), ...(cfg.cover && { tex: m.tex.slice() }) }, ...levels.map((l) => l.piece.buf));
      settle(m, LIVE);
    };
    for (const t of m.tex) acquire(texs[t], m.prio, one);
    one();
    checkGate();
  };
  if (!left) return finish();
  m.levels.forEach((l, i) => loadPiece(l, m, (r, e) => {
    if (r) got[i] = r; else fail(`model ${m.id}`, e);
    if (!--left) finish();
  }, 0, !!m.real));
}

function startCell(c) {
  c.state = LOADING; c.t0 = performance.now(); c.jumped = speed <= 1; c.batched = c.prio > URGENT; active.add(c);
  const gen = ++c.gen;
  const later = !!gov && !c.told && gov.fresh(c);
  c.tex = later ? [] : c.list; c.models = []; c.left = 1; c.piece = null;
  const one = () => {
    if (gen !== c.gen || --c.left) return;
    if (gov) { if (!gov.keep(c)) { stopCell(c); flushSoon(); return; } gov.ready(c); }
    S.held -= c.size;
    if (!booting && !c.jumped) {
      const l = Math.min(4, Math.max(0, (performance.now() - c.t0 - (c.batched ? cfg.batch : 0)) / 1000));
      S.latency += (l - S.latency) * (l > S.latency ? 0.15 : 0.05);
    }
    c.state = LIVE; S.added++;
    const parts = c.piece, k = parts.length;
    let first = 0;
    parts.forEach((piece, i) => { emit({ op: 'cell', id: c.id, piece, matBase: c.matBase, modelBase: c.modelBase, size: piece.buf.byteLength, more: i < k - 1, ...(c.tagged && { tagged: coverTags(c), first }), ...(cfg.cover && i === k - 1 && { tex: c.tex.slice(), gen: coverGen(c.id) }) }, piece.buf); first += piece.cluster.count; });
    c.piece = null;
    if (deferred && S.held <= HOLD) { deferred = false; plan(); }
  };
  c.left += c.tex.length;
  for (const t of c.tex) acquire(texs[t], c.prio, one);
  if (later && (booting || c.prio < 0) && !land?.lean) for (const t of c.list) early(texs[t], c.prio);
  c.read = loadPiece(c, { get prio() { return c.prio - 0.02; } }, (r, e) => {
    c.read = null;
    if (gen !== c.gen) return;
    if (!r) { fail(`cell ${c.id}`, e); if (cfg.cover) emit({ op: 'cover-fail', id: c.id }); dropDeps(c); c.state = FAILED; flushSoon(); checkGate(); return; }
    c.piece = r.parts; c.size = r.size; S.held += r.size;
    if (!c.coverSeen || c.coverSeen !== r.parts) coverDone(c, r);
    if (gov) gov.measured(c, r);
    const have = new Set(c.tex), more = [...texOf(c, r.mats, later ? new Set(c.list) : new Set())].filter((t) => !have.has(t));
    c.tex = more.length ? c.tex.concat(more) : c.tex;
    c.models = [...r.models].filter((m) => m < c.nModel).map((m) => c.modelBase + m);
    if (gov) for (const m of c.models) gov.uses(c, models[m]);
    c.left += more.length + c.models.length;
    for (const t of more) acquire(texs[t], c.prio, one);
    for (const m of c.models) acquire(models[m], c.prio - 0.01, one);
    one();
    checkGate();
  }, booting ? 0 : cfg.split, !!gov && !!c.real);
}
function dropDeps(c) {
  gov?.gone(c);
  for (const t of c.tex) release(texs[t]);
  for (const m of c.models) release(models[m]);
  c.tex = c.models = [];
}
function stopCell(c) {
  c.gen++;
  if (c.state === LIVE) { emit({ op: 'uncell', id: c.id, ...(cfg.cover && { gen: coverGen(c.id) }) }); coverGone(c.id); S.dropped++; dropDeps(c); }
  else if (c.state === LOADING) {
    if (c.read) c.read.dead = true;
    heal.sweep();
    if (!pool.length && heal.waiting()) queueMicrotask(dispatch);
    if (c.piece) S.held -= c.size;
    c.piece = null; dropDeps(c);
  }
  c.state = IDLE; active.delete(c);
}

let deferred = false, guard = null;
const stopAny = stopCell;
stopCell = (c) => (gov?.landmarkKeeps?.(c, ex, ez) ? false : stopAny(c));
let ex = 0, ez = 0, et = -1, vx = 0, vz = 0, speed = 0, leadNow = 0, booting = true, frozen = false;

function dist(c, x, z) {
  const dx = Math.max(Math.abs(x - c.x) - c.half, 0), dz = Math.max(Math.abs(z - c.z0) - c.half, 0);
  return Math.sqrt(dx * dx + dz * dz);
}

function track(x, z, t, jump) {
  const dt = t - et, d = Math.hypot(x - ex, z - ez);
  if (jump || et < 0 || dt < 0) {
    vx = vz = 0;
  } else if (dt > 1e-3) {
    const k = 1 - Math.exp(-dt / 0.4);
    vx += ((x - ex) / dt - vx) * k; vz += ((z - ez) / dt - vz) * k;
  } else if (d < 0.01) { vx *= 0.5; vz *= 0.5; }
  ex = x; ez = z; et = t; speed = Math.hypot(vx, vz);
}

function plan() {
  const t0 = performance.now();
  leadNow = cfg.lead > 0 ? Math.min(Math.max(8, cfg.lead), Math.max(cfg.lead, S.latency * 2.5)) : 0;
  if (gov) {
    const fresh = leapt && booting && !gate;
    if (leapt) hop?.end();
    if (leapt && booting) { settling = true; if (!gate && !cfg.roam.fixed) gate = { list: [], timer: setTimeout(openGate, 8000) }; }
    if (booting && landDue) { landDue = false; land?.begin(ex, ez); }
    gov.plan(ex, ey, ez, vx, vz, et, { lead: leadNow, rate: S.rate, jump: leapt, dir, hold: holding && !booting }); leapt = false;
    texRetry.moved();
    land?.planned();
    if (fresh && gate && hop) { hop.begin(); if (hop.on) gov.homehop?.claimed?.(); }
    checkGate();
    if (holdUntil) { clearTimeout(pumpTimer); pumpTimer = 0; pumpSoon(); }
    S.planMs += performance.now() - t0; S.roam = gov.stats;
    flushSoon(); return;
  }
  const moving = speed > 1 && cfg.lead > 0, ahead = moving ? Math.min(speed * leadNow, 300) : 0, most = moving ? Math.min(speed * (leadNow + 8), 400) : 0;
  const ux = moving ? vx / speed : 0, uz = moving ? vz / speed : 0;
  const start = [], pace = Math.max(speed, 8);
  for (let i = 0; i < cells.length; i++) {
    const c = cells[i], d = dist(c, ex, ez), edge = c.reach + cfg.margin;
    let near = d, hit = d < edge ? 0 : -1, cost = 0;
    if (moving && d < edge + most) {
      cost = Math.min(8, (2 * c.weight) / S.rate);
      const far = Math.min(most, ahead + speed * cost), steps = Math.ceil(far / 16);
      for (let s = 1; s <= steps; s++) {
        const a = (far * s) / steps, q = dist(c, ex + ux * a, ez + uz * a);
        if (q < near) near = q;
        if (hit < 0 && q < edge) hit = a;
      }
    }
    if (hit >= 0) {
      c.prio = d < c.reach ? -20 + d / Math.max(c.reach, 1) : moving ? (hit + cfg.margin) / pace - cost : 0.5;
      if (c.state === IDLE) start.push(c);
      else if (c.state === LOADING) {
        for (const t of c.tex) if (c.prio < texs[t].prio) texs[t].prio = c.prio;
        for (const m of c.models) if (c.prio < models[m].prio) { models[m].prio = c.prio; for (const t of models[m].tex) if (c.prio < texs[t].prio) texs[t].prio = c.prio; }
      }
    } else if (c.state !== IDLE) {
      const along = (c.x - ex) * ux + (c.z0 - ez) * uz;
      const keep = cfg.margin + (moving && along < 0 ? cfg.behind : cfg.keep);
      if (near >= c.reach + keep) (guard ?? stopCell)(c);
    }
  }
  start.sort((a, b) => a.prio - b.prio);
  texRetry.moved();
  for (const c of start) {
    if (S.held > HOLD && c.prio > -10) { deferred = true; break; }
    startCell(c);
  }
  if (holdUntil) { clearTimeout(pumpTimer); pumpTimer = 0; pumpSoon(); }
  S.planMs += performance.now() - t0;
  flushSoon();
}

function follow(m) {
  [vx, vz] = pace.at(m.x, m.z, m.t, m.jump || booting, m.hop);
  speed = Math.hypot(vx, vz);
  gov.stats.placed = pace.placed;
}

function govern(layers) {
  const B = cfg.roam;
  let ci = 0, mi = 0;
  const fitted = cfg.preset ? fitPlan(cfg.preset, B.base, texs, emit) : null;
  for (const L of layers) {
    for (const m of L.models ?? []) { const g = (models[mi++].g = [0, 0, 0, 0]); for (const l of m.levels ?? []) if (l.len > 0) guessGeo(l, cfg.geopack).forEach((v, i) => (g[i] += v)); }
    for (const c of L.cells ?? []) if (c.len > 0) { const C = cells[ci++]; C.g = guessGeo(c, cfg.geopack); C.grid = Math.max(48, (c.size ?? 128) / 3); }
  }
  if (cfg.preset) leanPlan(cfg.preset, B, texs);
  if (cfg.wallsFirst) markWalls(layers, cells);
  const hurry = (c) => {
    for (const t of c.tex) if (c.prio < texs[t].prio) texs[t].prio = c.prio;
    for (const m of c.models) if (c.prio < models[m].prio) { models[m].prio = c.prio; for (const t of models[m].tex) if (c.prio < texs[t].prio) texs[t].prio = c.prio; }
    if (!c.piece && !c.tex.length && c.read && c.prio < -20.05 && c.prio > -21 && !land?.lean) for (const i of c.list) early(texs[i], c.prio);
    for (const i of c.list) { const t = texs[i]; if (t.earlyBy && c.prio < t.earlyBy.prio) t.earlyBy.prio = c.prio; if ((t.state === LOADING || t.earlyBy) && c.prio < t.prio) t.prio = c.prio; }
  };
  cfg.homehop = { wrap: afterLandings(homehop, () => land), layers, plan: () => { if (!frozen) plan(); }, emit: (c) => emit(c), acquire: (r, p, f) => acquire(r, p, f), release: (r) => release(r), reload: (t, f) => startTex(t, f), gated: () => !!gate, lost: (t) => { if (t.state === LIVE) texRetry.lost(t); } };
  const stop0 = stopCell; if (guard) stopCell = guard;
  gov = up = governor({
    cells, models, texs, active, hurry, tracks: true, start: startCell, stop: stopCell, changed: flushSoon, booting: () => booting,
    reload: (t, done) => { t.prio = Math.min(t.prio, 1); startTex(t, done); },
    raising: (t) => { if (texRetry.raising(t) && unapplied > HOLD) t.prio = Math.min(t.prio, -10); }, chose: texRetry.chose, unraised: texRetry.ended, idle: texRetry.idle,
    full: (c) => { if (S.held > HOLD && c.prio > -10) { deferred = true; return true; } return false; },
    mix: (n) => emit({ op: 'mix', n }),
    lod: B.lod ? (s) => emit({ op: 'lod', s }) : null,
    lower: B.lower ? (t, cls) => emit({ op: 'lower', id: t.id, cls }) : null,
  }, B, cfg, () => (land ? land.view(opening) : opening));
  stopCell = stop0;
  if (fitted) fitted(gov);
  if (!cfg.gl) gov.stats.landing = (land = landing({ cells, models, texs, active, stop: stopCell, hurry, changed: flushSoon, plan: () => { if (!frozen) plan(); }, opening: () => opening, openGate, margin: cfg.margin, eye: () => [ex, ez], layers, rate: () => S.rate, moved: () => S.fetched + S.added + S.texels + S.workerMs, gov, mode, read: (s, o, f) => read(s, o, f), decode, emit: (c, b) => emit(c, b), settle, reload: (t, f) => { t.prio = Math.min(t.prio, 1); startTex(t, f); }, cached: (t) => images.has(t), booting: () => booting, settleAll() { if (settling && gov) { openGate(); settling = false; gov.finish(); } } })).st;
  if (cfg.cuthop) { hop = cuthop({ active, texs, gov, land, acquire, release, startTex: (t) => startTex(t), gate: () => gate, opening: () => opening, eye: () => [ex, ez] }); S.cuthop = hop.stats; }
}

onmessage = ({ data: m }) => {
  switch (m.op) {
    case 'homehop': gov?.homehop?.tell(m); break;
    case 'land': if (m.leave) land?.give(); else if (m.full !== undefined) land?.full(m.full); else land?.arm(); break;
    case 'exitres': gov?.exitres?.(m.hold); if (gov && !frozen) plan(); break;
    case 'zoom': gov?.zoom(m.focal); if (gov && !frozen) plan(); break;
    case 'retex': if (gov && m.whole) gov.stats.whole++; if (m.lost) { delete texs[m.id].shown; if (gov) gov.lost?.(texs[m.id]); else if (texs[m.id].mp && texs[m.id].state === LIVE) texRetry.lost(texs[m.id]); } else if (m.threw) texThrew(texs[m.id], m.cls); else { if (m.cls >= 0) texs[m.id].shown = m.cls; gov?.again(texs[m.id]); } break;
    case 'kept': delete texs[m.id].shown; gov?.kept(texs[m.id], m.cls); break;
    case 'cuthop': if (!frozen && !booting) hop?.expect(m.x, m.z); break;
    case 'model-lost': models2?.refused(m.id, m.gen, m.ks); break;
    case 'cramped': gov?.cramp(); if (gov && !frozen) plan(); break;
    case 'mips': up.raise(m); break;
    case 'init': {
      cfg = m.cfg; mode = cfg.mode;
      const { table, bases } = build(m.layers);
      coverStart(m.layers, !!cfg.cover);
      coverBegin(m.layers, cells, cfg);
      guard = cfg.cover ? coverGuard(cells, (c) => stopCell(c), () => [ex, ez], (c) => c.reach) : null;
      if (cfg.roam) { govern(m.layers); ey = m.y ?? 0; dir = m.dir ?? null; leapt = true; }
      if (gov && !cfg.gl) S.models = (models2 = modelMend({ models, texs, active, gov, guess: (l) => guessGeo(l, cfg.geopack), load: (l, m, f) => { m.prio = Math.min(m.prio, -19); return loadPiece(l, m, f); }, texOf, acquire: (r, p, f) => acquire(r, p, f), release: (r) => release(r), emit: (c, ...b) => emit(c, ...b), eye: () => [ex, ez], changed: flushSoon, frozen: () => frozen, held: () => booting || !!staged?.holding, owes: (m, k) => !!staged?.owesModel?.(m, k) })).stats;
      spawn(cfg.workers); openGpu();
      const geo = new Float32Array(cells.length * 4);
      cells.forEach((c, i) => geo.set([c.x, c.z0, c.half, cfg.preset && cfg.roam.base > 1 ? reachAt(c, 1, cfg.roam.base) : c.reach], i * 4));
      postMessage({ init: true, table, bases, geo, counts: { materials: matTex.length / 4, models: models.length, textures: texs.length, cells: cells.length } }, [table.buffer, geo.buffer]);
      track(m.x, m.z, m.t, true); if (gov) pace.at(m.x, m.z, m.t, true); plan();
      break;
    }
    case 'eye':
      if (!frozen) { landDue = booting; track(m.x, m.z, m.t, m.jump); if (gov) { follow(m); ey = m.y ?? ey; dir = m.dir ?? dir; holding = !!m.hold; if (m.over) gov.overhead(m.over); if (m.arena) gov.arena?.(m.arena); if (m.jump) leapt = true; } plan(); }
      ack = m.seq; flushSoon();
      break;
    case 'boot':
      booting = m.on;
      if (!m.on) hop?.end();
      if (!m.on && m.left && gov) { openGate(); settling = false; gov.finish(); }
      if (!m.on) { landDue = false; if (land?.on && settling && gov) { openGate(); settling = false; gov.finish(); } land?.end(); }
      if (!m.on && cfg.freeze) frozen = true;
      if (!m.on) models2?.planned(true);
      if (!m.on) S.rate = Math.min(S.rate, 6e6);
      closeGpu();
      pumpSoon();
      break;
    case 'freeze':
      frozen = m.on;
      models2?.frozen(frozen);
      if (!m.on) { vx = vz = speed = 0; et = -1; }
      break;
    case 'cover': coverTold(m); if (guard) flushSoon(); break;
    case 'took':
      unapplied -= m.bytes;
      if (reads.length) pumpSoon();
      break;
  }
};

let models2 = null;
const piece0 = loadPiece, emit0 = emit, model0 = startModel, plan0 = plan, release0 = release, acquire0 = acquire;
loadPiece = (src, owner, done, split, known) => piece0(src, owner, models2 && src.modelBase === undefined ? (r, e) => { models2.read(src, r, e, owner); done(r, e); } : done, split, known);
emit = (c, ...b) => { models2?.sent(c); emit0(c, ...b); };
startModel = (m) => { models2?.begins(m); model0(m); };
release = (m) => { release0(m); if (models2 && m.levels && !m.refs) { if (!m.parked) models2.begins(m); models2.left(m); } };
acquire = (r, p, f) => { acquire0(r, p, f); if (models2 && r.levels) models2.back(r); };
plan = () => { plan0(); models2?.planned(); };

const unstaged = onmessage;
onmessage = (e) => {
  const m = e.data;
  if (m.op === 'init' && m.cfg.opening) {
    const K = hookPlan(bootPlan, m.cfg.opening, { read, release, acquire, startTex, startModel, startCell, stopCell, loadPiece, emit, flush, plan, checkGate }, {
      cells, models, texs, files, S, active, mode: m.cfg.mode, kept, moves: (t) => !!m.cfg.opening.moves && !!t.mp, up: () => up, matTex: () => matTex,
      file, decode, texOf, settle, fail, changed: flushSoon, eye: () => [ex, ez], ended: () => closeGpu(),
      get land() { return land; }, cached: (t) => typeof images !== 'undefined' && images.has(t), backed: () => unapplied > HOLD,
    });
    ({ read, release, startTex, startModel, startCell, stopCell, loadPiece, emit, flush, plan } = K.W);
    const inner = read;
    read = K.W.read = (src, owner, done) => inner(src, owner, (b, e) => { noteSource(b, src); done(b, e); });
    plan = () => {
      staged = K.begin(m.layers);
      plan = K.W.plan;
      if (typeof opening !== 'undefined') opening = staged;
      plan();
    };
    onmessage = (x) => { if (K.message(x.data)) ack = x.data.seq; else unstaged(x); };
  }
  unstaged(e);
};
