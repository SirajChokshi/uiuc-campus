

import { homehopKeeps } from './homehop.js';
import { arenaRoom } from './roam-cramp-room.js';
import { CLASSES } from './format.js';
import { codecOf, codecUrls } from './load-codec.js';
import { chain, guessGeo, hopped } from './roam-plan.js';

export const GEO = 450e6, TEX = 1200e6;
const SPEED = 35;
const STRIDE = [32, 4, 64, 64];

const isBox = (b) => Array.isArray(b) && b.length === 4 && b.every(Number.isFinite) && b[2] > b[0] && b[3] > b[1];

export function districtOf(world) {
  const d = world?.district ?? world?.ultra?.district;
  if (!d || typeof d !== 'object') return null;
  const play = isBox(d.play) ? d.play : isBox(d.detail) ? d.detail : null;
  if (!play) { console.warn('roam: world.district has no play box'); return null; }
  const detail = isBox(d.detail) ? d.detail : play;
  const s = d.start ?? world.start;
  const start = Array.isArray(s) && s.length >= 2 ? [s[0], s[1], s[2] ?? 0] : [(play[0] + play[2]) / 2, (play[1] + play[3]) / 2, 0];
  return { ...d, name: d.name ?? '', source: d.source ?? '', rev: d.rev ?? '', play, detail, far: Number.isFinite(d.far) ? d.far : 0, start };
}

export function codecsFor(app) {
  const out = {};
  for (const L of app.layers ?? []) { const c = codecOf(L, {}); if (c && !out[c]) out[c] = codecUrls(app.world, c, app.base ?? new URL('../', L.dir).href); }
  return Object.keys(out).length ? out : null;
}

export function spread(box, most = 12) {
  const n = (len) => Math.max(3, Math.min(most, Math.ceil(len / 100) + 1)), nx = n(box[2] - box[0]), nz = n(box[3] - box[1]), pts = [];
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) pts.push([box[0] + (i / (nx - 1)) * (box[2] - box[0]), box[1] + (j / (nz - 1)) * (box[3] - box[1])]);
  return pts;
}

function boundsOf(layers) {
  const b = [Infinity, Infinity, -Infinity, -Infinity];
  for (const L of layers) for (const c of L.cells ?? []) if (c.len > 0 && (c.reach ?? 400) < 600) {
    const z = c.cz ?? c.z;
    b[0] = Math.min(b[0], c.x); b[1] = Math.min(b[1], z); b[2] = Math.max(b[2], c.x); b[3] = Math.max(b[3], z);
  }
  return isBox(b) ? b : [-500, -500, 500, 500];
}

export function arenas(layers, bytes, packed) {
  const all = [0, 0, 0, 0];
  const add = (p) => { if (p.len > 0) guessGeo(p, packed).forEach((v, i) => (all[i] += v)); };
  for (const L of layers) { (L.cells ?? []).forEach(add); for (const m of L.models ?? []) (m.levels ?? []).forEach(add); }
  const least = [1 << 16, 1 << 16, 4096, 16384];
  const want = all.map((n, i) => Math.max(least[i], n * [1.2, 1.3, 1.6, 1.6][i]));
  const total = want.reduce((s, n, i) => s + n * STRIDE[i], 0);
  if (total <= bytes) return want.map(Math.ceil);
  const fixed = want[2] * 64 + want[3] * 64, k = Math.min(1, (bytes * 0.15) / fixed);
  const rest = bytes - fixed * k, f = rest / (want[0] * 32 + want[1] * 4);
  return [want[0] * f, want[1] * f, want[2] * k, want[3] * k].map(Math.floor);
}

export function openRoam(app) {
  const Q = app.Q ?? new URLSearchParams(), d = districtOf(app.world);
  if (Q.get('roam') === '0' || (!d && !Q.has('roam'))) return null;
  const num = (k, v) => (Q.has(k) && +Q.get(k) > 0 ? +Q.get(k) : v);
  const box = d?.play ?? boundsOf(app.layers ?? []);
  const geo = num('roamgeo', GEO / 1e6) * 1e6, tex = num('roamtex', TEX / 1e6) * 1e6;
  Object.defineProperty(app, 'mipsPlan', { configurable: true, get: () => null, set() {} });
  return (app.roam = { district: d, box, geo, tex, gain: num('roamgain', 1), pts: spread(box), arenas: arenas(app.layers ?? [], geo, Q.get('geopack') !== '0'), cut: false, pool: null });
}

export function estimate(app, est) {
  const R = app.roam, packed = (app.Q?.get('geopack') ?? '') !== '0';
  const peak = [(est.verts * (packed ? 17 : 32)) / 32, (est.idx * (packed ? 1.05 : 2)) / 4, est.clusters * 1.15, est.insts];
  R.peak = peak;
  R.arenas[3] = Math.max(16384, Math.min(R.arenas[3], Math.ceil(est.insts * 2)));

  const likely = packed ? [0.9, 1.15, 1.2] : [1.2, 1.2, 1.2];
  R.first = [0, 1, 2].map((i) => Math.min(Math.ceil(R.arenas[i] * 0.85), Math.max([1 << 16, 1 << 16, 4096][i], Math.ceil(peak[i] * likely[i]))));
  const total = [0, 0, 0, 0];
  for (let c = 3, n = 0; c >= 0; c--) total[c] = n += est.tex[c];
  const share = [0.1, 0.2, 0.35, 0.35], per = CLASSES.map((_, c) => chain(c, false));
  const seen = est.texRes.reduce((s, n, c) => s + n * per[c], 0), fit = Math.min(1, R.tex / Math.max(1, seen));
  est.texRes = total.map((n, c) => Math.min(n, seen ? Math.floor(Math.max(est.texRes[c] * fit, c < 3 ? est.texRes[c + 1] * (1 - fit) : 0)) : Math.floor((R.tex * share[c]) / per[c])));
  est.tex = total;
  const all = total.reduce((s, n, c) => s + (n - (total[c + 1] ?? 0)) * per[c], 0);
  R.most = Math.min(R.tex, Math.max(64e6, all));
  return est;
}

const focalOf = (app, f) => ((f.height / 2) * f.proj[5]) * app.roam.k;

export const BASE = true;
export function roamConfig(app, cfg) { const c = planConfig(app, cfg); if (homehopKeeps(app)) c.retain = true; return app.roam.base ? { ...c, base: app.roam.base } : c; }

function planConfig(app, cfg) {
  const R = app.roam, X = app.renderer.shade?.engine, multi = !!app.renderer.texMulti, Q = app.Q ?? new URLSearchParams();
  R.k = 2 ** -(X ? X.tune.mipBias : 0) * R.gain;
  R.focal = app.embedded ? (app.frame.height / 2 / Math.tan(((app.world?.fov ?? 60) * Math.PI) / 360)) * R.k : focalOf(app, app.frame);
  R.anchored = !!app.embedded;
  const plain = cfg.mode !== 'bc7' && cfg.mode !== 'auto';
  return { lod: !!X && Q.get('roamlod') !== '0', chunk: multi ? 1 : R.pool?.chunk, box: R.box, speed: SPEED, geo: R.arenas, space: R.geo, tex: multi ? R.tex * 0.8 : R.tex, whole: R.tex, focal: R.focal, fixed: Q.get('mips') === '0', plain, lower: !!R.pool, part: !!R.pool && !Q.has('halftex'), measure: Q.get('roamspots') === '0' };
}

export function setLod(app, s) {
  const T = app.renderer.shade?.engine?.tune;
  if (!T) return;
  app.roam.lod = s;
  app.roam.lod0 ??= T.lod;
  T.lod = app.roam.lod0 * s;
}

export const view = (f) => { const v = f.view, n = Math.hypot(v[2], v[10]) || 1; return { y: f.eye[1], dir: [-v[2] / n, -v[10] / n], ...(f.hold && { hold: true }) }; };

const EYE = 2.2, STRAY = 160, LENS = 4;

export function steady(app) {
  const R = app.roam, lens = 1 / Math.tan(((app.world?.fov ?? 60) * Math.PI) / 360);
  const f = { t: 0, eye: new Float32Array(3), view: null, hold: false };
  let since = -1, asked = 0, held = 1, seenX = 0, seenZ = 0, seenAt = -1, hop = false;
  const focal = (g, settle) => {
    let z = g.proj[5];
    if (app.embedded) {
      z /= lens;
      if (z < 1.15 || f.hold) { since = -1; held = 1; }
      else {
        if (since < 0 || Math.abs(z - asked) > 0.1) { since = g.t; asked = z; }
        if (!settle && g.t - since >= LENS) held = asked;
      }
      z = held * lens;
    }
    return (g.height / 2) * z * R.k;
  };
  return {
    watch(g) {
      const e = this.of(g).eye;
      if (seenAt >= 0 && hopped(Math.hypot(e[0] - seenX, e[2] - seenZ), g.t - seenAt)) hop = true;
      seenX = e[0]; seenZ = e[2]; seenAt = g.t;
    },
    hop() { const h = hop; hop = false; return h; },
    of(g) {
      f.t = g.t; f.view = g.view; f.hold = !!app.passing;
      const c = g.car;
      if (R.anchored && c && Math.hypot(c[0] - g.eye[0], c[2] - g.eye[2]) < STRAY) { f.eye[0] = c[0]; f.eye[1] = c[1] + EYE; f.eye[2] = c[2]; }
      else f.eye.set(g.eye);
      return f;
    },
    follow(g, settle, send) {
      const z = focal(g, settle);
      if (Math.abs(z - R.focal) > R.focal * 0.1) { R.focal = z; send({ op: 'zoom', focal: z }); }
    },
  };
}

export function roamStats(s, B) {
  const mb = (b) => Math.round(b / 1e5) / 10;
  return { ...s, demand: mb(s.demand ?? 0), geo: mb(s.geo), peakGeo: mb(s.peakGeo), tex: mb(s.tex), peakTex: mb(s.peakTex), geoCap: mb(B.space), texCap: mb(B.tex) };
}

function trimTail(A, cap) {
  const r = A.r, last = r.free.at(-1);
  if (cap >= r.cap || !last || last[0] + last[1] !== r.cap || cap < r.top) return;
  const nb = A.make(cap), e = A.d.createCommandEncoder();
  if (r.top) e.copyBufferToBuffer(A.buf, 0, nb, 0, r.top * A.stride);
  A.d.queue.submit([e.finish()]);
  A.buf.destroy(); A.buf = nb; A.version++;
  last[1] = cap - last[0]; if (!last[1]) r.free.pop();
  r.cap = cap;
}

export function shareArenas(app, list) {
  const R = app.roam, most = R.geo - R.arenas[3] * 64;
  R.peakHeld = 0; R.grown = 0;
  R.geometry = () => { let used = 0, held = 0; for (const A of list) { used += A.r.used * A.stride; held += A.bytes; } return [used, held]; };
  const note = (at) => { let used = 0; for (const A of list) used += A.r.used * A.stride; if (used > R.peakHeld) R.peakHeld = used; return at; };
  const room = (R.room = arenaRoom(list, most, list.map((A) => A.max)));
  for (const [i, A] of list.entries()) {
    const alloc = A.alloc.bind(A), top = A.max;
    A.alloc = (n) => {
      const limit = (k = 1) => { A.max = Math.max(A.r.cap, Math.min(top, Math.floor((most * k - list.reduce((s, o) => s + (o === A ? 0 : o.bytes), 0)) / A.stride))); };
      limit();
      const was = A.version;
      let at = alloc(n);
      if (A.version !== was) R.grown++;
      if (at >= 0) return note(at);
      for (const o of list) if (o !== A) trimTail(o, Math.min(o.r.cap, (Math.ceil(o.r.top * 1.05) + 1023) & ~1023));
      limit();
      at = alloc(n);
      if (at >= 0) return note(at);
      limit(1.15);
      room.cramped(i, n);
      R.cramped?.();
      return note(alloc(n));
    };
  }
}

export { homehopSide } from './homehop.js';
export { exitresSide } from './exitres.js';
