import { CLASSES, MAGIC, classOf, readPiece } from './format.js';
import { measureAhead } from './big-cells-records.js';
import { regrouped } from './gc/wcrown-geo.js';
import { buildChain } from './load-tex.js';
import { prepareAhead } from './steady-paving-ahead.js';
import { waterTris } from './steady-paving-water.js';
import { splitPiece } from './load-split.js';
import { prepack, units } from './geopack-codec.js';
import { crownOnce } from './mqapack.js';
import { openCodec } from './load-codec.js';
import { reopeners } from './load-reopen.js';
import { measure, reachOf } from './roam-demand.js';
import { trim } from './mips-plan.js';
import { prepare } from './ultra/ufast-split.js';
import { coverPiece, coverParts } from './steady-cover-split.js';

async function inflate(bytes, raw) {
  const r = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  let out = new Uint8Array(raw || bytes.byteLength * 4), at = 0;
  for (;;) {
    const { done, value } = await r.read();
    if (done) break;
    if (at + value.length > out.length) { const g = new Uint8Array(Math.max(out.length * 2, at + value.length)); g.set(out.subarray(0, at)); out = g; }
    out.set(value, at); at += value.length;
  }
  return at === out.length ? out.buffer : out.buffer.slice(0, at);
}

const seen = new Uint8Array(65536);
const decodePiece = piece; piece = (j) => (j.wcrown ? decodePiece({ ...j, geopack: false }).then((o) => crownOnce(o, j, usage, regrouped)) : decodePiece(j));
const coded = reopeners(openCodec), tables = [];
function usage(parts) {
  const g = [0, 0, 0, 0];
  for (const q of parts) {
    const G = q.geopack;
    g[0] += G ? units(G) : q.vert.count; g[1] += G ? G.idx.length : (q.index.count + 1) >> 1;
    g[2] += Math.ceil((G ? G.rec.length / 2 : q.cluster.count) * 1.15); g[3] += q.inst.count;
  }
  return g;
}
async function piece({ bytes, raw, split, geopack, codec, meta, layer, grid, told, cover }) {
  const paving = cover?.paving;
  if (paving && cover.uncut && Object.keys(cover).length === 2) cover = null;
  let p;
  if (codec !== undefined) p = await coded.decode(codec, bytes, meta);
  else {
    const plain = bytes.byteLength >= 16 && new Uint32Array(bytes, 0, 1)[0] === MAGIC;
    p = readPiece(plain ? bytes : await inflate(bytes, raw));
  }
  const buf = p.buf;
  const s = new Uint16Array(buf, p.vert.off, p.vert.count * 16), mats = [];
  let last = -1;
  for (let i = 14; i < s.length; i += 16) {
    const m = s[i];
    if (m !== last) { last = m; if (!seen[m]) { seen[m] = 1; mats.push(m); } }
  }
  for (const m of mats) seen[m] = 0;
  const u = new Uint32Array(buf, p.inst.off, p.inst.count * 16), models = new Set();
  for (let i = 12; i < u.length; i += 16) models.add(u[i]);
  const seenBy = layer !== undefined && !told ? measure(p, tables[layer], grid) : null;
  const ends = layer !== undefined ? reachOf(p) : null;
  const cut = cover ? coverPiece(p, cover) : null;
  if (cut) p = cut.piece;
  const water = paving?.water ? waterTris(p, paving.water) : undefined;
  const parts = split ? splitPiece(p, split) : [p];
  const out = { parts, size: p.buf.byteLength, mats: Uint32Array.from(mats), models: Uint32Array.from(models) };
  const ahead = [];
  if (paving) prepareAhead(parts, paving, ahead, water);
  const move = geopack ? prepack(parts, parts.map((q) => q.buf)) : parts.map((q) => q.buf);
  move.push(...ahead);
  if (cut?.cover) { coverParts(parts, cut.cover, cut.cover.groups.at.length - 1, move, cover.ids ?? null); out.cover = { tagged: cut.cover.tagged, ms: cut.ms }; } else if (cut) out.coverError = cut.error;
  if (seenBy) { Object.assign(out, seenBy); move.push(seenBy.rows.buffer, seenBy.inst.buffer); }
  if (layer !== undefined) { out.g = usage(parts); out.ends = ends; }
  return [out, move];
}

const OPT = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' };
const sized = (b, e) => (b.width === e && b.height === e ? b : createImageBitmap(b, { ...OPT, resizeWidth: e, resizeHeight: e, resizeQuality: 'high' }).finally(() => b.close()));

async function exact(b) {
  let f;
  try {
    f = new VideoFrame(b, { timestamp: 0 });
    const k = f.format, solid = k === 'RGBX' || k === 'BGRX', n = b.width * b.height * 4;
    if ((!solid && k !== 'RGBA' && k !== 'BGRA') || f.allocationSize() !== n) return null;
    const d = new Uint8Array(n);
    await f.copyTo(d);
    if (k[0] === 'B') {
      const u = new Uint32Array(d.buffer);
      for (let i = 0; i < u.length; i++) { const v = u[i]; u[i] = (v & 0xff00ff00) | ((v & 0xff) << 16) | ((v >>> 16) & 0xff); }
    }
    if (solid) for (let i = 3; i < n; i += 4) d[i] = 255;
    return d;
  } catch { return null; } finally { f?.close(); }
}
const PROBE = [200, 40, 90, 255, 13, 201, 77, 128, 100, 150, 60, 64, 30, 90, 250, 0];
let lends;
const canLend = () => (lends ??= (async () => {
  if (typeof VideoFrame === 'undefined') return false;
  const b = await createImageBitmap(new ImageData(new Uint8ClampedArray(PROBE), 2, 2), OPT), d = await exact(b);
  b.close();
  return !!d && PROBE.every((v, i) => d[i] === v);
})().catch(() => false));

let pad;
async function pixels(b, e) {
  if (await canLend()) { const d = await exact(b); if (d) return d; }
  if (!pad) pad = new OffscreenCanvas(e, e).getContext('2d', { willReadFrequently: true });
  if (pad.canvas.width !== e) pad.canvas.width = pad.canvas.height = e; else pad.clearRect(0, 0, e, e);
  pad.drawImage(b, 0, 0);
  const d = pad.getImageData(0, 0, e, e).data;
  if (e > 1024) pad.canvas.width = pad.canvas.height = 1;
  return new Uint8Array(d.buffer, d.byteOffset, d.byteLength);
}

async function texture({ bytes, bitmap, cls, kind, how, gpu, w, h }) {
  let b = bitmap ?? await createImageBitmap(new Blob([bytes]), OPT);
  w ??= b.width; h ??= b.height;
  if (cls < 0) cls = classOf(Math.max(w, h));
  const e = CLASSES[cls];
  b = await sized(b, e);
  if (how.mode === 'bitmap' || gpu) return [{ cls, w, h, bitmap: b, size: e * e * 4, gpu }, [b]];
  const d = await pixels(b, e);
  b.close();
  const t = performance.now();
  const drop = Math.max(0, Math.min(cls, cls - (how.keep ?? cls)));
  let c = trim(buildChain(d, e, kind, drop ? { ...how, drop } : how), drop);
  if (how.only && c.format.startsWith('bc')) { const n = c.offs[how.only]; c = { ...c, buf: c.buf.slice(0, n), offs: c.offs.slice(0, how.only + 1), only: how.only }; }
  cls -= drop;
  return [{ cls, w, h, ...c, size: c.buf.byteLength, chainMs: performance.now() - t }, c.spare ? [c.buf, c.spare.buf] : [c.buf]];
}

let beating = 0, working = 0;
function beat(ms) {
  postMessage({ pong: true });
  working++;
  if (!beating) { beating = setInterval(() => postMessage({ pong: true }), ms); beating.unref?.(); }
}
function rested() { if (!--working) { clearInterval(beating); beating = 0; } }
onmessage = async ({ data: j }) => {
  if (j.type === 'codec') return coded.add(j.codec, j.spec);
  if (j.type === 'table') { tables[j.layer] = j.table; return; }
  if (j.alive) beat(j.alive);
  const t = performance.now();
  try {
    const [r, move] = await (j.type === 'piece' ? piece(j) : texture(j)).finally(j.alive ? rested : undefined);
    r.id = j.id; r.ms = performance.now() - t;
    if (j.type === 'piece') prepare(r.parts, move);
    if (j.type === 'piece') measureAhead(r.parts, move);
    postMessage(r, move);
  } catch (err) { postMessage({ id: j.id, error: String(err?.message ?? err) || 'unreadable', ms: performance.now() - t }); }
};
if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) postMessage({ pong: true });
