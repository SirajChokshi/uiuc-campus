// Per-material and per-room night data for r-night windows. Reads `<layer>/night.json` where a baker wrote one and
// derives a stand-in from the layer's materials elsewhere. Everything goes into one table of vec4 rows.
// With `compact`, as the runtime builds it, in this order:
//   [2, materials, first room row, rooms] and [first hours row, hour lists, 0, 0]
//   material index: eight 16-bit record numbers per row, 0 for none, from the first material with a record
//   live: [rgb now, knee] per record, written as the clock runs
//   fixed, two rows per record: [source and bits, share of shown emission taken off, flicker, 0] [back rgb, back share]
//   rooms, two per row: [threshold 11 bits, strength 11 bits, hours 10 bits] [tint rgb8 + flags << 24]
//   hours: four levels per row, 0 closed .. 1 open, written as the clock runs.
// Without it, bakers that read the table directly find the earlier layout: the same two head rows, one 32-bit row
// number per material, three rows per record ([rgb now, knee] and the two fixed rows) and one row per room.

import { HOURS } from './r-night-windows-model.js';

export const WHEN = { facade: 0, hero: 1, shop: 2, dress: 3, linear: 4, always: 5, shell: 6 };
/** What the record's rgb means. */
export const MODE = { emit: 0, gain: 1, carried: 2, sign: 3 };
/** What the record's colour multiplies. fade: the share of the material's own emission taken away. */
export const SRC = { none: 0, color: 1, emis: 2, albedo: 3, carried: 4, raw: 5, fade: 6 };
/** blend: the shop state scales the day term too, as on sign atlases. whole: nothing shown by day is taken off.
 * flats: rooms to vary. tame: ease off highlights. deck: inside a garage. bay: a modelled garage opening.
 * cover: what the surface showed by day gives way. styled: `extra` names the deck's style row. */
export const BIT = { back: 1 << 4, whole: 1 << 5, blend: 1 << 6, flats: 1 << 7, tame: 1 << 8, deck: 1 << 9, bay: 1 << 10, cover: 1 << 11, styled: 1 << 12 };
/** Rows of one material record in the earlier layout, and of its fixed part in the compact one. */
export const REC = 3, FIXED = 2;
/** Most the table holds, whatever the size of the map. About 1.5 MB when full. */
export const MOST = { materials: 1 << 18, records: 8191, rooms: 65536, hours: 1023 };
export const ROOM = { fixed: 1, tint: 2, always: 4 };

const FAMILY = { standard: 0, facade: 1, ground: 2, foliage: 3, glass: 4, decal: 5 };
export const famOf = (m) => (typeof m?.family === 'number' ? m.family & 255 : FAMILY[m?.family ?? 'standard'] ?? 0);
const num = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const rgb = (v) => (Array.isArray(v) && v.length >= 3 ? [0, 1, 2].map((i) => Math.max(0, num(v[i], 0))) : null);
const peak = (m) => (m.emissive ? Math.max(m.emissive[0], m.emissive[1], m.emissive[2]) : 0);
const slot = (m, k) => { const t = m.tex?.[k]; return t !== undefined && t !== null && t >= 0 ? t : -1; };
/** Families whose emissive slot holds other data. */
const carries = (m) => { const f = famOf(m); return (f >= 16 && f <= 19) || ((f >= 112 && f <= 127 || f >= 168 && f <= 173) && (m.param & 1)) || (f >= 160 && f <= 165 && f !== 164); };
const packedFurn = (m) => { const f = famOf(m); return ((f >= 112 && f <= 127) || (f >= 168 && f <= 173)) && !!(m.param & 1); };
/** Openings of parking decks, which r-mat-wdeck may trace and light itself. Their materials stay as baked. */
const deckOpening = (m) => /(^|\/)parking$/.test(m.name ?? '');
/** Families that take a record. Glass keeps its own path. */
export const takes = (f) => f === 0 || f === 5 || f === 96 || f === 100 || f === 101 || (f >= 112 && f <= 119) || (f >= 144 && f <= 173);

/** Whether a layer holds buildings and shopfronts. Street furniture is left to its own data. */
export function built(L) {
  if (/furn|road|tree|detail|ground|prop/i.test(L.name ?? '')) return false;
  return /shop|sign|hero|facade|bldg|build|landmark/i.test(L.name ?? '') || !!L.bldg || (L.materials ?? []).some((m) => m.family === 97 || m.family === 98 || m.family === 100 || m.family === 33 || m.family === 'facade');
}

/** A stand-in record for a material judged from its description alone, or null. */
export function guess(m, L) {
  const f = famOf(m);
  if ((f !== 0 && f !== 164) || (m.flags ?? 0) & 4 || (m.color?.[3] ?? 1) < 0.99) return null;
  const e = peak(m), signs = /sign|shopfront|storefront/i.test(L.name ?? '');
  const c = slot(m, 'color'), t = slot(m, 'emissive');
  const flat = c >= 0 && slot(m, 'normal') < 0 && slot(m, 'orm') < 0;
  // Painted signs of generated fronts (bake/hero-gen.mjs).
  if (signs && flat && ((m.flags ?? 0) & 10) === 10 && Math.abs((m.rough ?? 0.8) - 0.55) < 0.01) return e > 0 ? { mode: MODE.sign, k: 1.5, kind: 1 } : { mode: MODE.sign, k: 0.8, kind: 3 };
  if (e > 0.02) {
    if (c < 0 && t < 0) return { mode: MODE.carried, k: signs ? 5 : Math.min(3, Math.max(0.5, 1.2 / e)) };
    // Faint daytime glow was dimmed for the afternoon; strong glow needs little more.
    return { mode: MODE.carried, k: Math.min(2.5, Math.max(0.25, 0.9 / e)) * (t === c ? 1 : 1.2) };
  }
  if (f === 164 && signs && flat) return { mode: MODE.sign, k: 0.9, kind: 3 };
  return null;
}

/** Opening spans joined and unrolled over three days. null when always open. */
export function spans(list) {
  if (!Array.isArray(list)) return null;
  const all = [];
  for (const s of list) {
    const a = num(s?.[0], NaN), b = num(s?.[1], NaN);
    if (!(b > a)) continue;
    if (b - a >= 24) return null;
    const k = -24 * Math.floor(a / 24);
    for (const d of [-24, 0, 24]) all.push([a + k + d, b + k + d]);
  }
  all.sort((p, q) => p[0] - q[0]);
  const out = [];
  for (const s of all) { const l = out.at(-1); if (l && s[0] <= l[1]) l[1] = Math.max(l[1], s[1]); else out.push([...s]); }
  if (out.some(([a, b]) => b - a >= 24)) return null;
  // Each schedule runs ahead by its own amount, the same for every reader of it.
  out.lead = 0.015 + 0.04 * hash(out.reduce((h, [a, b]) => Math.imul(h ^ Math.round(a * 1000), 31) ^ Math.round(b * 1000), 7));
  return out;
}
/** 0..1 openness at `hour`. As in the game, lights switch a little ahead, so that on the hour itself they have settled. */
export function openAt(S, hour, w = 0.012) {
  if (!S) return 1;
  const h = (((hour + (S.lead ?? 0.03)) % 24) + 24) % 24;
  let v = 0;
  for (const [a, b] of S) {
    const e = Math.min(w, (b - a) / 2), t = Math.min(1, Math.max(0, (Math.min(h - a, b - h) + e) / (2 * e)));
    v = Math.max(v, t * t * (3 - 2 * t));
  }
  return v;
}

const hash = (i) => { let h = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const byte = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));

/**
 * Builds the table. `files[i]` is the night data of layers[i] or null.
 * Returns { data, hours, masks: [[layer, material, tex]], fams, count, rooms, known }.
 */
export function build(layers, files, { fallback = true, K = {}, compact = false } = {}) {
  const L0 = { glow: 1, model: 1, sign: 1.2, deck: 1, top: 2.5, ...K };
  let nMat = 0;
  for (const L of layers) nMat += L.materials?.length ?? 0;
  let dropped = 0;
  nMat = Math.min(nMat, MOST.materials);
  const schedules = new Map();
  const schedule = (list) => {
    const key = JSON.stringify(list);
    let i = schedules.get(key);
    if (i === undefined) {
      const S = spans(list);
      if (hours.length < MOST.hours) i = hours.push(S);
      else {
        // Beyond the cap the nearest kept schedule stands in.
        dropped++; i = nearest(hours, S);
      }
      schedules.set(key, i);
    }
    return i;
  };
  const recs = [], index = new Uint32Array(nMat), hours = [], rooms = [], masks = [], fams = new Set();
  const seen = new Map(), guessed = new Map();
  /** A stand-in schedule for a kind of shop. */
  const guessHours = (kind) => {
    const H = HOURS[kind];
    if (!H || H[0] <= 0) return 0;
    if (!guessed.has(kind)) guessed.set(kind, schedule([[H[0], (H[1] + H[2]) / 2]]));
    return guessed.get(kind);
  };
  let base = 0, known = 0, lostMasks = 0;

  const hoursOf = (F) => {
    const map = new Map();
    return (i) => {
      if (!Number.isInteger(i) || i < 0 || !Array.isArray(F.hours?.[i])) return 0;
      // A list that never closes still counts as a schedule.
      if (!map.has(i)) map.set(i, schedule(F.hours[i]));
      return map.get(i);
    };
  };

  layers.forEach((L, li) => {
    const M = L.materials ?? [], F = files[li] && typeof files[li] === 'object' ? files[li] : null;
    const H = F ? hoursOf(F) : () => 0;
    const list = F?.materials && typeof F.materials === 'object' ? F.materials : null;
    // A file that lists materials speaks for the whole layer, unless it says it only adds.
    const derive = fallback && (!list || F.partial) && built(L);
    const furn = /furn|road|prop|detail/i.test(L.name ?? '');
    for (let i = 0; i < M.length; i++) {
      const m = M[i], f = famOf(m);
      const e = list?.[i];
      if (base + i >= nMat) { if (e) dropped++; continue; }
      if (!m || !takes(f)) continue;
      const add = (r) => {
        const key = JSON.stringify(r);
        let at = seen.get(key);
        if (at === undefined) {
          if (recs.length >= MOST.records) { dropped++; at = alike(recs, r); } else at = recs.push(r);
          seen.set(key, at);
          if (!at) return;
        }
        index[base + i] = at;
        fams.add(f);
      };
      let r = null;
      if (e && typeof e === 'object') {
        const em = rgb(e.emissive), g = Array.isArray(e.gain) ? num(e.gain[0], 0) : num(e.gain, 0);
        // Glow kept only by day: `gain: [0, day]`, or `day: -1` beside the emission.
        const dayOnly = Array.isArray(e.gain) && !(g > 0) && num(e.gain[1], 0) > 0 ? e.gain[1] : em && num(e.day, 0) < 0 ? Math.max(...em) : 0;
        if (dayOnly > 0) {
          // The material carries that glow itself, and all of it goes as night falls.
          if (peak(m) > 0 && !carries(m) && f !== 100 && !deckOpening(m)) {
            known++;
            const when = WHEN[e.when] ?? (furn ? WHEN.linear : WHEN.hero);
            add({ c: [1, 1, 1], src: SRC.fade, when: when === WHEN.always ? WHEN.hero : when, day: 0, h: 0, fl: 0, back: null, knee: 0, bits: BIT.whole });
          }
          continue;
        }
        let when = WHEN[e.when] ?? (furn ? WHEN.linear : WHEN.hero);
        const back = Array.isArray(e.back) && e.back.length >= 3 ? [...rgb(e.back), num(e.back[3], 1)] : null;
        const fl = e.flicker === true ? 1 + hash(base + i) * 10 : num(e.flicker, 0);
        const c = slot(m, 'color'), t = slot(m, 'emissive');
        // A mask is a texture of the layer, or in generated data a reference to one outside it.
        const want = (Number.isInteger(e.tex) && e.tex >= 0 && e.tex < (L.textures?.length ?? 0)) || typeof e.tex?.src === 'string' || Array.isArray(e.tex?.lib) ? e.tex : -1;
        // r-mat's kept, atlas and cloth surfaces keep the source uv and discard what this slot holds.
        const free = t < 0 && (!carries(m) || (f >= 161 && f <= 163)) && peak(m) <= 0 && !((m.flags ?? 0) & 4) && !deckOpening(m);
        // Far shells keep their three-channel mask beside the albedo.
        const src0 = typeof want === 'object' ? want.src : L.textures?.[want]?.src;
        if (want !== -1 && (/farshell/.test(m.name ?? '') || /farshells\//.test(src0 ?? ''))) when = WHEN.shell;
        let src = SRC.none;
        let k = 1;
        if (when === WHEN.shell) {
          if (want !== -1 && free && em) { masks.push([L, m, want]); r = { mode: MODE.emit, c: em, when, src: SRC.raw, day: 0, h: 0, fl: 0, back: null, k: 1 }; }
        } else if (want !== -1 && !(g > 0 && !em && want === c)) {
          if (want === c) src = SRC.color;
          else if (want === t) src = SRC.emis;
          else if (free) { src = SRC.emis; masks.push([L, m, want]); }
          else {
            // No slot is free for the mask: the surface's own texture stands in, held down. A lamp lens glows
            // all over, and its albedo is close to its mask.
            lostMasks++; k = f === 118 ? 1.25 : 0.25;
            src = packedFurn(m) ? SRC.emis : c >= 0 ? SRC.color : SRC.none;
          }
        }
        if (when === WHEN.shell) { /* done above */ }
        else if (em && Math.max(...em) > 0) {
          let col = k < 1 ? em.map((v) => Math.min(v * k, 2)) : k > 1 ? em.map((v) => v * k) : em, bits = furn ? 0 : BIT.tame;
          if (want === -1 && c >= 0 && !furn) {
            // Strong flat emission over a textured wall or room has lost its mask on the way.
            const top = Math.max(...col);
            if (f === 100) {
              src = SRC.albedo; col = col.map((v) => (v / top) * Math.min(top, 1));
              if (/flat|upper|_up_|apart|office|resid/i.test(m.name ?? '')) bits |= BIT.flats;
            } else if (top > 0.5 && slot(m, 'normal') >= 0) { lostMasks++; col = null; }
          }
          // Modelled deck openings carry the far average of what the game traces up close, and newer drops the near one.
          const near = rgb(e.near);
          if (!furn && (near || e.styled || deckOpening(m))) bits |= BIT.bay | (e.styled ? BIT.styled : 0);
          if (bits & BIT.bay) bits &= ~BIT.tame;
          if (col) r = { mode: MODE.emit, c: col, near, when, src, day: num(e.day, 0), h: H(e.hours), fl, back, k: 1, bits };
        } else if (g > 0) {
          // `gain` multiplies the surface colour.
          const day = Array.isArray(e.gain) ? num(e.gain[1], 0) / g : num(e.day, 0);
          // Sign atlases glow with the bare texture.
          if (src === SRC.none || (src === SRC.color && !back)) src = back && c >= 0 ? SRC.color : SRC.albedo;
          const blend = !!back || fl > 0.5 || /(^|\/)sign$/.test(m.name ?? '');
          // Garage decks: the game keeps outside light off them, which the engine does not.
          const deck = !furn && /(^|\/)deck/.test(m.name ?? '');
          const bits = (blend ? BIT.blend : 0) | (deck ? BIT.deck : furn ? 0 : BIT.tame);
          // `tint` colours that light, as lamplight washing a wall.
          const tint = rgb(e.tint);
          r = { mode: MODE.gain, c: tint && Math.max(...tint) > 0 ? tint.map((v) => g * v) : [g, g, g], when, src, day, h: H(e.hours), fl, back, k: 1, bits };
        }
        if (r) known++;
        else if (MODE[e.mode] >= MODE.carried && num(e.k, 0) > 0) r = { mode: MODE[e.mode], k: e.k, kind: num(e.kind, -1) };
      } else if (derive) r = guess(m, L);
      if (f === 100 && (!r || r.mode >= MODE.carried)) {
        // Interiors lit around the clock keep the emission they carry; the rest get a lamp of their own.
        const gain = ((m.param ?? 0) & 255) / 64, warm = (((m.param ?? 0) >> 8) & 255) / 255;
        const lamp = [1, 0.9 - 0.16 * warm, 0.8 - 0.3 * warm];
        const own = peak(m) > 0 && gain > 0.2 && gain < 0.45;
        add({ c: own ? [1, 1, 1].map(() => L0.model) : lamp.map((v) => v * gain * 0.64 * L0.model), src: own ? SRC.carried : SRC.albedo, when: 7, day: 0, h: 0, fl: 0, back: null, knee: L0.model * 1.2, bits: BIT.whole | BIT.cover });
        continue;
      }
      if (!r) continue;
      if (r.mode >= MODE.carried) {
        if (r.mode === MODE.carried && (peak(m) <= 0 || carries(m))) continue;
        const sign = r.mode === MODE.sign, k = r.k * (sign ? L0.sign * 0.6 : L0.glow);
        add({ c: [k, k, k], src: sign ? SRC.albedo : SRC.carried, when: WHEN.hero, day: 0, h: guessHours(r.kind ?? -1), fl: 0, back: null, knee: sign ? L0.top : 0, bits: BIT.whole });
        continue;
      }
      let c = r.c, bits = r.bits ?? 0, knee = bits & BIT.tame ? L0.top : 0, gain = L0.glow;
      if (bits & BIT.deck) { c = [c[0], c[1] * 0.93, c[2] * 0.82]; gain *= L0.deck; knee = 1; bits |= BIT.cover; }
      let more = null;
      if (bits & BIT.bay) {
        // `c` is the near level; `more` the ratio of the far level to it.
        const near = r.near ?? c.map((v, j) => v * [1, 0.95, 0.85][j] * 0.35);
        more = r.near ? c.map((v, j) => v / Math.max(near[j], 1e-4)) : [1, 1, 1];
        more.push(0);
        c = near; gain *= L0.deck; bits |= BIT.cover;
      }
      if (f === 100) { gain *= L0.model; knee = L0.model * 1.2; bits |= BIT.cover; }
      const back = r.back && r.back[3] <= 1.001 ? r.back : null;
      bits = (bits & (BIT.blend | BIT.flats | BIT.bay | BIT.styled | BIT.cover)) | (back ? BIT.back : 0) | (carries(m) || f === 100 || peak(m) <= 0 ? BIT.whole : 0);
      add({ c: c.map((v) => v * gain), src: r.src, when: r.when, day: Math.max(r.day, 0), h: r.h, fl: r.fl, back: back ?? more, knee, bits });
    }
    base += M.length;

    if (F && Array.isArray(F.rooms)) {
      const names = Array.isArray(F.roomFields) ? F.roomFields : ['threshold', 'glow', 'hours', 'r', 'g', 'b'];
      const col = (...ks) => { for (const k of ks) { const j = names.indexOf(k); if (j >= 0) return j; } return -1; };
      const cT = col('threshold'), cG = col('glow'), cH = col('hours'), cR = col('r', 'tint'), cGr = col('g'), cB = col('b'), cF = col('fixed', 'card', 'unscheduled'), cS = col('scaled');
      const off = Math.max(0, Math.floor(num(F.roomBase, 0)));
      F.rooms.forEach((row, j) => {
        if (!row || typeof row !== 'object') return;
        if (off + j >= MOST.rooms) { dropped++; return; }
        const get = (c, ...ks) => (Array.isArray(row) ? (c >= 0 ? row[c] : undefined) : ks.map((k) => row[k]).find((v) => v !== undefined));
        const th = num(get(cT, 'threshold'), -1), h = H(get(cH, 'hours'));
        let gl = num(get(cG, 'glow'), -1);
        const t0 = get(cR, 'r', 'tint'); let tint = rgb(t0) ?? rgb([t0, get(cGr, 'g'), get(cB, 'b')]);
        if (tint && Math.max(...tint) <= 0) tint = null;
        // The landmark baker writes this for rooms without a colour of their own.
        if (tint && th >= 0 && Math.abs(tint[0] - 1) + Math.abs(tint[1] - 0.72) + Math.abs(tint[2] - 0.42) < 0.02) tint = null;
        const fx = get(cF, 'fixed', 'card', 'unscheduled'), fixed = fx === true ? 1 : num(fx, 0);
        const scaled = num(get(cS, 'scaled'), -1);
        if (scaled >= 0) gl = scaled;
        // Older drops record only the authored glow of code-built landmarks, which the rooms behind their glass
        // scale by about 0.16 (landmarks/glass/glass.ts). Faint values are lit walls inside glass rooms.
        else if (cS < 0 && fixed > 0 && gl > 0 && Math.abs(gl - 0.19) > 0.002) gl = gl < 0.19 ? gl : gl * 0.2;
        // Bakers fill rooms they know nothing of with zeros.
        if (th < 0 && !(gl > 0) && !h && !tint) return;
        // Strength against the usual room: the game's landmark rooms average 0.19 and its shops 0.65.
        const k = gl < 0 ? -1 : th >= 0 ? Math.min(gl / 0.19, 4) : Math.min(Math.sqrt(gl / 0.65), 1.6);
        let w = 0;
        if (tint) {
          const l = Math.max(0.2126 * tint[0] + 0.7152 * tint[1] + 0.0722 * tint[2], 0.1);
          w = byte(tint[0] / l / 2) | (byte(tint[1] / l / 2) << 8) | (byte(tint[2] / l / 2) << 16) | (ROOM.tint << 24);
        }
        rooms[off + j] = [th, k, h, (w | ((fixed >= 2 ? ROOM.always : fixed > 0 ? ROOM.fixed : 0) << 24)) >>> 0];
      });
    }
  });

  let first = nMat, last = 0, count = 0;
  for (let i = 0; i < nMat; i++) if (index[i]) { if (i < first) first = i; last = i; count++; }
  const idxAt = 2, liveAt = idxAt + (compact ? (first <= last ? Math.ceil((last - first + 1) / 8) : 0) : Math.ceil(nMat / 4));
  const recAt = compact ? liveAt + recs.length : liveAt, roomAt = recAt + recs.length * (compact ? FIXED : REC), hoursAt = roomAt + (compact ? Math.ceil(rooms.length / 2) : rooms.length);
  const rows = hoursAt + Math.max(1, Math.ceil(hours.length / 4));
  const buf = new ArrayBuffer(rows * 16), U = new Uint32Array(buf), Fl = new Float32Array(buf), H16 = new Uint16Array(buf);
  U.set([idxAt, nMat, roomAt, rooms.length, hoursAt, hours.length, 0, 0]);
  for (let i = first; i <= last && i < nMat; i++) {
    if (!index[i]) continue;
    if (compact) H16[idxAt * 8 + i - first] = index[i];
    // Readers of the earlier layout take every record for light given off at night.
    else if (recs[index[i] - 1].src !== SRC.fade) U[idxAt * 4 + i] = recAt + (index[i] - 1) * REC;
  }
  const stride = compact ? 4 : REC * 4;
  recs.forEach((r, i) => {
    Fl[liveAt * 4 + i * stride + 3] = r.knee;
    const o = compact ? (recAt + i * FIXED) * 4 : (recAt + i * REC) * 4 + 4;
    U[o] = r.src | r.bits; Fl[o + 1] = r.bits & BIT.whole ? 0 : 1; Fl[o + 2] = r.fl;
    if (r.back) Fl.set(r.back, o + 4);
    if (!compact && r.src === SRC.fade) recs[i] = { ...r, c: [0, 0, 0] };
  });
  let nRooms = 0;
  for (let i = 0; i < rooms.length; i++) {
    const r = rooms[i] ?? [-1, -1, 0, 0];
    if (rooms[i]) nRooms++;
    if (compact) { const o = roomAt * 4 + i * 2; U[o] = (pack11(r[0], 2) | (pack11(r[1], 4) << 11) | (r[2] << 22)) >>> 0; U[o + 1] = r[3]; }
    else { const o = (roomAt + i) * 4; Fl[o] = r[0]; Fl[o + 1] = r[1]; Fl[o + 2] = r[2]; U[o + 3] = r[3]; }
  }
  Fl.fill(1, hoursAt * 4);
  const D = { compact, first, last, index, liveAt, stride, recAt, roomAt, nRooms: rooms.length, recs, dropped, bits: recs.reduce((b, r) => b | r.bits | (r.src === SRC.raw ? 1 << 20 : 0) | (r.fl > 0.5 ? 1 << 21 : 0) | (r.src === SRC.fade ? 1 << 22 : 0), 0), data: U,
    live: Fl.subarray(liveAt * 4, liveAt * 4 + recs.length * stride), levels: new Float32Array(Math.max(1, Math.ceil(hours.length / 4)) * 4).fill(1), hoursAt, hours, masks, fams: [...fams].sort((a, b) => a - b), count, rooms: nRooms, known, lostMasks };
  drive(D, 1);
  return D;
}

/** The kept schedule that agrees best with S over the evening. */
function nearest(hours, S) {
  const at = (q) => { let v = 0; for (let h = 0; h < 12; h++) if (openAt(q, 18 + h) > 0.5) v |= 1 << h; return v; };
  const want = at(S); let best = 1, most = 99;
  for (let i = 0; i < hours.length; i++) {
    const q = hours[i];
    const d = ((q ? (q.mask ??= at(q)) : 4095) ^ want).toString(2).replaceAll('0', '').length;
    if (d < most) { most = d; best = i + 1; if (!d) break; }
  }
  return best;
}

/** A kept record of the same kind and about the same strength, or 0. */
function alike(recs, r) {
  const top = Math.max(...r.c); let best = 0, most = 0.5;
  for (let i = 0; i < recs.length; i++) {
    const q = recs[i];
    if (q.src !== r.src || q.when !== r.when || q.bits !== r.bits || !q.h !== !r.h) continue;
    const d = Math.abs(Math.log((Math.max(...q.c) + 1e-3) / (top + 1e-3)));
    if (d < most) { most = d; best = i + 1; }
  }
  return best;
}

/** 0 for none, else 1 + v / top in 2046 steps. */
const pack11 = (v, top) => (v < 0 ? 0 : 1 + Math.round((Math.min(v, top) / top) * 2046));
const unpack11 = (q, top) => (q ? ((q - 1) / 2046) * top : -1);
/** Record number (from 1) of material i, or 0. */
export const recordOf = (D, i) => D.index[i] ?? 0;
/** [threshold, strength, hours + 1, tint and flags] of room i. */
export function roomOf(D, i) {
  if (i >= D.nRooms) return [-1, -1, 0, 0];
  if (!D.compact) { const o = (D.roomAt + i) * 4, F = new Float32Array(D.data.buffer, o * 4, 3); return [F[0], F[1], F[2], D.data[o + 3]]; }
  const o = D.roomAt * 4 + i * 2, q = D.data[o];
  return [unpack11(q & 2047, 2), unpack11((q >>> 11) & 2047, 4), q >>> 22, D.data[o + 1]];
}

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** The curves of the survey: facade, hero, shop, dress, linear, always, shell, modelled interior. */
const CURVE = [[0.15, 0.6], [0.15, 0.8], [0.05, 0.6], [0.15, 0.75], null, null, [0.2, 0.75], [0.1, 0.6]];

/** Writes every record's colour, or that of those `only` lists, for this dusk and the present opening states. Returns the rows written. */
export function drive(D, dusk, only = null) {
  const Fl = D.live, fade = smooth(0, 0.08, dusk), recs = D.recs, lv = D.levels, stride = D.stride;
  const N = CURVE.map((C, i) => (C ? smooth(C[0], C[1], dusk) : i === WHEN.linear ? dusk : 1)), up = smooth(0.15, 0.8, dusk);
  const count = only ? only.length : recs.length;
  for (let j = 0; j < count; j++) {
    const i = only ? only[j] : j, r = recs[i], n = N[r.when], w = r.when;
    const level = r.h ? 0.4 + 0.6 * lv[r.h - 1] : 1;
    let k = r.day + (1 - r.day) * n * level;
    if (r.bits & BIT.blend) k = (r.day + (1 - r.day) * n) * level;
    // Always-lit surfaces that were dimmed for the afternoon come up with the dusk.
    if (w === WHEN.always) { const d = Math.min(r.day, 1); k = (d + (1 - d) * up) * level; }
    else if (w >= WHEN.shell) k = n;
    k *= fade;
    const o = i * stride, c = r.c;
    Fl[o] = c[0] * k; Fl[o + 1] = c[1] * k; Fl[o + 2] = c[2] * k;
  }
  return Fl;
}

/**
 * Marks the packed rows of materials that have a record, in the spare top byte of their emission: the record's
 * number, or 255 when that does not fit. With `apart`, an unused flag bit is set too, which makes generated fast
 * shaders (gc-lean) leave those materials to the renderer's own. Returns the first and last row marked, or null.
 */
export function mark(D, bytes, row, n, apart = false) {
  let lo = -1, hi = -1;
  for (let i = Math.max(0, D.first - row), end = Math.min(n, D.last + 1 - row); i < end; i++) {
    const at = D.index[row + i];
    if (!at) continue;
    bytes[i * 64 + 59] = Math.min(at, 255);
    if (apart) bytes[i * 64 + 31] |= 0x80;
    if (lo < 0) lo = i;
    hi = i;
  }
  return lo < 0 ? null : [lo, hi];
}

/** Gives masks the free emissive slot of their materials, which emit nothing by day. */
export function attach(masks) {
  const added = new Map();
  for (const [L, m, t] of masks) {
    let i = t;
    if (typeof t === 'object') {
      const k = `${L.name}|${Array.isArray(t.lib) ? t.lib.join('@') : `${t.src}:${t.off}`}`;
      i = added.get(k);
      // This runs before the loader resolves library keys, so a `lib` key is followed.
      if (i === undefined) { L.textures ??= []; added.set(k, (i = L.textures.push({ kind: 'color', ...t }) - 1)); }
    }
    m.tex = { ...m.tex, emissive: i };
  }
}

/** Night data of each layer: its own night.json, else the stand-in generated for it. */
export async function load(app, N) {
  const layers = app.layers ?? [];
  const read = async (p) => { try { const r = await app.get(p); return r.ok === false ? null : await r.json(); } catch { return null; } };
  const made = await N.json('windows/night.json');
  // Generated data, or world.night, lists the layers that have a file, so no other layer is asked.
  const listed = [made?.own, app.world?.night, app.world?.ultra?.night].find(Array.isArray);
  const likely = (L) => !L.trees && (built(L) || /furn/i.test(L.name ?? ''));
  const ask = (L) => L.night !== false && (L.night || (listed ? listed.includes(L.name) : likely(L)));
  const own = await Promise.all(layers.map((L) => (ask(L) ? read(`${L.name}/${typeof L.night === 'string' ? L.night : 'night.json'}`) : null)));
  return layers.map((L, i) => {
    if (own[i]) return own[i];
    const g = made?.layers?.[L.name];
    return g && g.count === (L.rmat?.count ?? L.materials?.length) ? g : null;
  });
}
