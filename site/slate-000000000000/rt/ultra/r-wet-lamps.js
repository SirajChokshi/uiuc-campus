// Chooses the lamps that wet ground mirrors and falling rain catches: street lamps around the eye, streamed by
// area from the tiles bake/r-wet-lamps.mjs writes, and the headlights and beacons of other vehicles.
// Lamps entering or leaving the choice fade, and lamps whose owner app.hiding has taken away go dark.
import { smooth } from './r-wet-core.js';
import { VERSION, TILE, REC, RING, REACH as FAR, LOOKS, decode } from './r-wet-lamps-format.js';

export const GLINTS = 24, HALOS = 16, FOGS = 16;
/** Rows of the GPU table: head, column masks, settings (gloss left on walks, depth steps), lamps, vehicles, rings. */
export const COLS = 32, CARS = 8, ROWS = 3;
export const SPARE_ROW = 1 + COLS / 4, LAMP_ROW = SPARE_ROW + 1, CAR_ROW = LAMP_ROW + GLINTS * ROWS, RING_ROW = CAR_ROW + CARS * 2, TABLE = RING_ROW + GLINTS * (RING / 4);
/** Half width in radians of the widest streak around a lamp's bearing. */
export const WIDE = 0.2;

/** Share of a lamp's glow in fog by look: pole, walkway, flood, wall. */
const FOGLOOK = [1, 1, 0.7, 0.6];
const FOGREACH = 110, REACH = 135, NEAR = 50, DROPS = 8, SPARE = 4, MOVERS = 5;
const KINDS = ['other', 'head', 'emergency', 'tail', 'search', 'torch', 'flash', 'fire', 'lamp'];
const inflate = async (b) => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());

/** Share of a lamp's light that reaches (dx, dz) from it past walls. */
export function sees(ring, dx, dz) {
  if (!ring) return 1;
  const d = Math.hypot(dx, dz);
  let a = Math.atan2(dz, dx) / (Math.PI * 2); if (a < 0) a += 1;
  const v = ring[Math.floor(a * RING) % RING];
  return v === 255 ? 1 : smooth(2.5, 0.5, d - (v / 255) * FAR);
}

/** Whether the eye at (dx, dz) from lamp l sees it past walls. Beyond the ring's reach the cover map is asked. */
function clear(l, dx, dz, blocked) {
  const d = Math.hypot(dx, dz) || 1;
  let v = sees(l.ring, dx, dz);
  if (v > 0 && blocked && (d > FAR || !l.tested)) {
    for (let s = l.tested ? FAR : 3; s < d - 2; s += 4) if (blocked(l.x + (dx * s) / d, l.z + (dz * s) / d)) { v = 0; break; }
  }
  return v;
}

/** Brightness of a lamp's glow in fog. Lamps on crowded streets share their output on the ground; in fog each gets half of that back. */
const glowOf = (power, range, look, own = 0) => {
  const e = power / Math.max(1, Math.min(range, 40) / 3) ** 2;
  return Math.min(1.4, Math.max(e, own ? 0.5 * (e + own) : e)) * (FOGLOOK[look] ?? 1);
};

/** Colour of that glow, deepened against the chroma the night grade takes out. */
const tintOf = (r, g, b) => [r, g, b].map((c) => (c / 255) ** 1.25);

function unpack(i, j, T) {
  const out = [], v = T.v;
  let r = 0;
  for (let k = 0; k < T.n; k++) {
    const o = 4 + k * REC, flags = v.getUint8(o + 12), look = v.getUint8(o + 13);
    const x = i * TILE + v.getUint16(o, true) / 256, z = j * TILE + v.getUint16(o + 2, true) / 256, y = v.getInt16(o + 4, true) / 100;
    const s = v.getUint8(o + 9) / 16;
    out.push({ id: (i + 512) * 2 ** 22 + (j + 512) * 2 ** 12 + k, x, y, z, r: v.getUint8(o + 6) / 255, g: v.getUint8(o + 7) / 255, b: v.getUint8(o + 8) / 255,
      power: s * s, s: Math.min(1.5, s / 8) * (LOOKS[look] ?? 1), range: v.getUint8(o + 10), h: v.getUint8(o + 11) / 4, look,
      glow: glowOf(s * s, v.getUint8(o + 10), look, (flags >> 2) / 32), tint: tintOf(v.getUint8(o + 6), v.getUint8(o + 7), v.getUint8(o + 8)),
      tested: !!(flags & 2), ring: flags & 1 ? T.rings.subarray(r * RING, ++r * RING) : null, owner: T.keys[v.getUint16(o + 14, true) - 1] ?? null, seed: hash(x, z) });
  }
  return out;
}
const hash = (x, z) => { const h = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return h - Math.floor(h); };

/** A set of lamps held across frames, each fading toward whether it is wanted. */
function held(most, rate) {
  const map = new Map();
  return {
    map,
    choose(list, n, snap) {
      list.sort((a, b) => b.rank - a.rank);
      for (const h of map.values()) h.want = false;
      for (let i = 0; i < Math.min(n, list.length); i++) {
        const c = list[i];
        let h = map.get(c.l.id);
        if (!h) map.set(c.l.id, (h = { l: c.l, fade: snap ? 1 : 0, want: true }));
        h.want = true; h.l = c.l;
      }
      if (snap) for (const [id, h] of map) { if (h.want) h.fade = 1; else map.delete(id); }
    },
    step(dt) {
      let used = 0;
      for (const [id, h] of map) {
        if (!h.want) { h.fade -= dt * rate; if (h.fade <= 0) { map.delete(id); continue; } }
        if (h.fade > 0) used++;
      }
      // A newcomer waits until one fading out frees its place.
      for (const h of map.values()) {
        if (!h.want) continue;
        if (h.fade <= 0) { if (used >= most) continue; used++; }
        h.fade = Math.min(1, h.fade + dt * rate);
      }
    },
    clear() { map.clear(); },
  };
}

export async function loadLamps(ctx) {
  let M = null;
  try { M = await (await ctx.get('lamps.json')).json(); } catch { M = null; }
  const tiles = new Map(); // key -> lamps, or null while loading
  let file = null, rev = 0, loading = 0, centre = '';
  const whole = () => (file ??= ctx.get(M.file).then(async (r) => new Uint8Array(await r.arrayBuffer())));

  if (M?.version === 1) {
    // The earlier flat list: 16 bytes a lamp and no walls.
    try {
      const b = await whole(), F = new Float32Array(b.buffer, 0, b.byteLength >> 2);
      for (let k = 0; k < b.byteLength >> 4; k++) {
        const x = F[k * 4], y = F[k * 4 + 1], z = F[k * 4 + 2], s = b[k * 16 + 15] / 16, key = `${Math.floor(x / TILE)}_${Math.floor(z / TILE)}`;
        if (!tiles.has(key)) tiles.set(key, []);
        tiles.get(key).push({ id: k, x, y, z, r: b[k * 16 + 12] / 255, g: b[k * 16 + 13] / 255, b: b[k * 16 + 14] / 255, power: s * s, s: Math.min(1.5, s / 8), range: 24, h: 0, look: 0, glow: glowOf(s * s, 24, 0), tint: tintOf(b[k * 16 + 12], b[k * 16 + 13], b[k * 16 + 14]), tested: false, ring: null, owner: null, seed: hash(x, z) });
      }
    } catch { M = null; }
  } else if (M?.version !== VERSION || !M.at) M = null;
  const streamed = M?.version === VERSION;

  function follow(x, z) {
    if (!streamed) return [];
    const ci = Math.floor(x / TILE), cj = Math.floor(z / TILE), c = `${ci}_${cj}`;
    if (c === centre) return [];
    centre = c;
    const keep = new Set(), jobs = [];
    for (let j = cj - 1; j <= cj + 1; j++) for (let i = ci - 1; i <= ci + 1; i++) {
      const k = `${i}_${j}`, r = M.at[k];
      if (!r) continue;
      keep.add(k);
      if (tiles.has(k)) continue;
      tiles.set(k, null); loading++;
      jobs.push(whole().then((b) => inflate(b.subarray(r[0], r[0] + r[1]))).then((d) => { if (tiles.has(k)) { tiles.set(k, unpack(i, j, decode(d))); rev++; } })
        .catch((e) => console.warn('r-wet: lamp tile', k, e)).finally(() => loading--));
    }
    for (const k of tiles.keys()) if (!keep.has(k)) tiles.delete(k);
    return jobs;
  }

  // Lamps switched off: knocked down or hidden in the game, or by hand through rNight.lampSwitch.
  const dark = new Set();
  let hooked = null, stale = true, seenRev = -1;
  const off = (l) => !!l.owner && (dark.has(l.owner) || (ctx.app?.hiding?.lit ? ctx.app.hiding.lit(l.owner) < 0.5 : !!ctx.app?.hiding?.gone?.(l.owner)));
  ctx.app?.hiding?.onChange?.(() => { stale = true; });
  const hook = (N) => {
    if (hooked === N || typeof N?.lampSwitch !== 'function') return;
    hooked = N;
    const was = N.lampSwitch;
    N.lampSwitch = (key, on) => { if (on) dark.delete(key); else dark.add(key); stale = true; return was(key, on); };
  };

  const glints = held(GLINTS, 2.2), drops = held(DROPS + 2, 2.2), glows = held(HALOS, 2.2), fogs = held(FOGS, 1.6), mist = [],
    fogGlow = { count: 0, data: new Float32Array(FOGS * 8) },
    halos = { count: 0, fog: 0, data: new Float32Array(HALOS * 8), fogGlow }, air = [], movers = new Map();
  const table = new Float32Array(TABLE * 4), masks = new Uint32Array(table.buffer, 16, COLS);
  const lights = { count: 0, stride: 16, data: new Float32Array(48 * 16) };
  const cars = new Float32Array(CARS * 8), found = [], near = [], pool = [];
  let blocked = null, wait = 0, last = [1e9, 1e9, 0, 0], fresh = true, frame = 0, crowd = 0, wasFoggy = false, ncars = 0;

  const cand = (n, l, rank) => { const c = (pool[n] ??= { l, rank }); c.l = l; c.rank = rank; return c; };
  /** How much of a lamp at (dx, dz) from the eye counts for the view. */
  const inView = (dx, dz, fx, fz, wide) => {
    const ahead = dx * fx + dz * fz, side = Math.abs(dx * fz - dz * fx);
    return smooth(4, 10, ahead) * smooth(REACH, REACH * 0.75, ahead) * (1 - smooth(ahead * wide, ahead * wide + 10, side));
  };

  /** How much a lamp's glow in fog counts for the view: those beside and just behind the eye still light it. */
  const inFog = (dx, dz, fx, fz, wide) => {
    const ahead = dx * fx + dz * fz, side = Math.abs(dx * fz - dz * fx), edge = Math.max(ahead, 0) * wide;
    return smooth(-12, -2, ahead) * smooth(FOGREACH, FOGREACH * 0.7, ahead) * (1 - smooth(edge + 6, edge + 18, side));
  };

  function choose(e, fx, fz, wide, most, snap, few, foggy) {
    found.length = 0; near.length = 0; air.length = 0; mist.length = 0;
    let n = 0, sum = 0;
    for (const list of tiles.values()) {
      if (!list) continue;
      for (const l of list) {
        const dx = l.x - e[0], dz = l.z - e[2];
        if (Math.abs(dx) > REACH || Math.abs(dz) > REACH || off(l)) continue;
        const d = Math.hypot(dx, dz);
        if (d < 60) sum += l.power * (1 - d / 60);
        if (foggy) {
          const w = inFog(dx, dz, fx, fz, wide);
          if (w > 0.02) {
            const vis = d < 6 ? 1 : clear(l, -dx, -dz, blocked);
            if (vis > 0.2) mist.push(cand(n++, l, ((l.glow * (0.3 + 0.7 * w) * vis * Math.sqrt(l.range)) / (d + 15)) * (fogs.map.get(l.id)?.want ? 1.3 : 1)));
          }
        }
        const w = inView(dx, dz, fx, fz, wide);
        if (w > 0.02) {
          // Ground between the eye and the lamp must see it.
          const k = Math.min(0.5, 12 / Math.max(d, 1));
          const open = Math.max(sees(l.ring, -dx * k, -dz * k), sees(l.ring, -dx * 0.6, -dz * 0.6));
          if (open > 0.05) found.push(cand(n++, l, ((l.s * (0.25 + 0.75 * w) * open * (0.75 + 0.5 * l.seed)) / (d + 18)) * (glints.map.get(l.id)?.want ? 1.25 : 1)));
          const vis = clear(l, -dx, -dz, blocked);
          if (vis > 0.2) air.push(cand(n++, l, ((l.s * (0.25 + 0.75 * w) * vis) / (d + 25)) * (glows.map.get(l.id)?.want ? 1.25 : 1)));
        }
        if (d < NEAR && dx * fx + dz * fz > -10 && sees(l.ring, -dx, -dz) > 0.3) near.push(cand(n++, l, (l.s / (d + 8)) * (drops.map.get(l.id)?.want ? 1.3 : 1)));
      }
    }
    crowd = smooth(60, 500, sum);
    found.sort((a, b) => b.rank - a.rank);
    // Of lamps standing close on one bearing only the strongest draws a streak, so they don't stack into a comb.
    const kept = [];
    for (const c of found) {
      if (kept.length >= most) break;
      const dx = c.l.x - e[0], dz = c.l.z - e[2], d = Math.hypot(dx, dz) || 1;
      if (kept.some((q) => { const qx = q.l.x - e[0], qz = q.l.z - e[2], r = Math.hypot(qx, qz) || 1; return Math.abs(qx * dz - qz * dx) / (d * r) < 0.025 && Math.abs(d - r) < 25; })) continue;
      kept.push(c);
    }
    glints.choose(kept, most, snap);
    drops.choose(near, few ? 4 : DROPS - 2, snap);
    glows.choose(air, few ? 6 : HALOS - 3, snap);
    fogs.choose(mist, few ? 6 : FOGS - 3, snap);
  }

  /** Moving lights as plain records, from the game link or rEnv.lights. */
  const mv = [];
  function gather(link, E) {
    let n = 0;
    const take = (id, kind, x, y, z, r, g, b, dx, dy, dz, cone, own, vehicle) => {
      const m = (mv[n] ??= {}); n++;
      m.id = id ?? `m${n}`; m.kind = kind; m.x = x; m.y = y; m.z = z; m.r = r; m.g = g; m.b = b; m.dx = dx; m.dy = dy; m.dz = dz; m.cone = cone; m.own = own; m.vehicle = vehicle; m.car = -1;
    };
    if (link?.list) {
      for (let i = 0; i < link.count; i++) {
        const L = link.list[i];
        if (!L?.pos || !L.color) continue;
        const d = L.dir ?? [0, -1, 0];
        take(L.id, L.kind, L.pos[0], L.pos[1], L.pos[2], L.color[0], L.color[1], L.color[2], d[0], d[1], d[2], L.cone ?? -1, !!L.own, L.vehicle ?? -1);
      }
    } else if (E?.data) {
      const D = E.data, st = E.stride ?? 16;
      for (let i = 0; i < E.count; i++) {
        const o = i * st, I = D[o + 7], k = (E.kinds ?? KINDS)[D[o + 12]] ?? 'other';
        take(E.ids?.[i], k, D[o], D[o + 1], D[o + 2], D[o + 4] * I, D[o + 5] * I, D[o + 6] * I, D[o + 8], D[o + 9], D[o + 10], D[o + 11] > 0 && D[o + 11] < 1 ? D[o + 11] : -1, D[o + 15] > 0.5, -1);
      }
    }
    mv.length = n;
  }

  /** Boxes of the vehicles that carry moving lights. The link reports a headlight 1 m behind the nose and 1.7 m up. */
  function bodies(ground) {
    ncars = 0;
    const add = (x, y, z, fx, fz) => {
      for (let c = 0; c < ncars; c++) if (Math.hypot(cars[c * 8] - x, cars[c * 8 + 2] - z) < 2.5) return c;
      if (ncars >= CARS) return -1;
      cars.set([x, y, z, 2.3, fx, fz, 0.95, 1.45], ncars * 8);
      return ncars++;
    };
    for (const m of mv) {
      if (m.kind !== 'head') continue;
      const l = Math.hypot(m.dx, m.dz);
      if (l < 0.1) continue;
      const fx = m.dx / l, fz = m.dz / l, up = Math.min(3, Math.max(1.7, (-m.dy / l) * 13));
      const g = ground?.(m.x, m.z), y = g != null && Math.abs(g - (m.y - up)) < 1.5 ? g : m.y - up;
      m.car = add(m.x - fx * 1.3, y, m.z - fz * 1.3, fx, fz);
    }
    for (const m of mv) {
      if (m.kind !== 'tail' && m.kind !== 'emergency') continue;
      for (let c = 0; c < ncars; c++) if (Math.hypot(cars[c * 8] - m.x, cars[c * 8 + 2] - m.z) < 4.5) { m.car = c; break; }
      if (m.car < 0 && m.kind === 'tail') {
        // A tail lamp alone: the body lies ahead of it, away from the eye that sees it.
        const l = Math.hypot(m.x - last[0], m.z - last[1]) || 1, fx = (m.x - last[0]) / l, fz = (m.z - last[1]) / l;
        m.car = add(m.x + fx * 2.2, ground?.(m.x, m.z) ?? m.y - 0.9, m.z + fz * 2.2, fx, fz);
      }
    }
  }

  const api = {
    total: M?.count ?? 0, table, lights, halos,
    get ready() { return !loading; },
    /** 0..1 how thickly lamps stand around the eye. */
    get crowd() { return crowd; },
    preload: (x, z) => Promise.all(follow(x, z)),
    idle() { glints.clear(); drops.clear(); glows.clear(); fogs.clear(); movers.clear(); lights.count = 0; halos.count = 0; fogGlow.count = 0; fresh = true; },
    /**
     * Writes up to `most` lamps at `o[at..]`, two vec4 each (position and strength, colour), and fills `table`
     * and `lights`. `level` is how far street lamps are on. Returns the count.
     */
    fill(o, at, f, level, most, moving, snap, opt = {}) {
      const e = f.eye, V = f.view, l = Math.hypot(V[2], V[10]) || 1, fx = -V[2] / l, fz = -V[10] / l;
      const wide = Math.min(1.6, 1 / (f.proj?.[0] || 1)), dt = Math.min(0.1, Math.max(0, f.dt || 0));
      const jump = Math.hypot(e[0] - last[0], e[2] - last[1]) > 60;
      hook(opt.night); blocked = opt.blocked ?? null;
      follow(e[0], e[2]);
      if (snap || jump) fresh = true;
      const foggy = (opt.mist ?? 0) > 0;
      if (foggy !== wasFoggy) { wasFoggy = foggy; stale = true; }
      frame++;
      const now = fresh;
      if (now || stale || rev !== seenRev || (wait -= dt) <= 0 || Math.hypot(e[0] - last[0], e[2] - last[1]) > 3 || fx * last[2] + fz * last[3] < 0.995) {
        choose(e, fx, fz, wide, Math.max(0, most - (moving?.count || opt.env?.count ? 2 : 0)), now, !!opt.low, foggy);
        wait = 0.15; stale = false; seenRev = rev; last[0] = e[0]; last[1] = e[2]; last[2] = fx; last[3] = fz;
        // Tiles still on their way after a jump appear at once too.
        if (!loading) fresh = false;
      }
      glints.step(dt); drops.step(dt); glows.step(dt); fogs.step(dt);

      let m = 0;
      const bearing = Math.atan2(fz, fx), span = Math.atan(wide) + WIDE;
      masks.fill(0);
      const put = (x, y, z, s, r, g, b, mode, own, seed, ring) => {
        if (m >= GLINTS) return;
        const q = at + m * 8, t = (LAMP_ROW + m * ROWS) * 4;
        o[q] = table[t] = x; o[q + 1] = table[t + 1] = y; o[q + 2] = table[t + 2] = z; o[q + 3] = table[t + 3] = s;
        o[q + 4] = table[t + 4] = r; o[q + 5] = table[t + 5] = g; o[q + 6] = table[t + 6] = b; o[q + 7] = 0; table[t + 7] = mode;
        table[t + 8] = own; table[t + 9] = seed; table[t + 10] = 0; table[t + 11] = 0;
        if (ring) for (let i = 0; i < RING; i++) table[RING_ROW * 4 + m * RING + i] = ring[i] === 255 ? 1e4 : (ring[i] / 255) * FAR;
        let a = Math.atan2(z - e[2], x - e[0]) - bearing; a -= Math.round(a / (Math.PI * 2)) * Math.PI * 2;
        const c0 = Math.max(0, Math.floor(((a - WIDE + span) / (2 * span)) * COLS)), c1 = Math.min(COLS - 1, Math.floor(((a + WIDE + span) / (2 * span)) * COLS));
        for (let c = c0; c <= c1; c++) masks[c] |= 1 << m;
        m++;
      };

      gather(moving, opt.env);
      bodies(opt.ground);
      if (most > 0) {
        let room = Math.min(MOVERS, most >> 2);
        for (const L of mv) {
          if (L.own || L.kind === 'flash' || L.kind === 'other' || L.kind === 'point') continue;
          const dx = L.x - e[0], dz = L.z - e[2], ahead = dx * fx + dz * fz, top = Math.max(L.r, L.g, L.b), d = Math.hypot(dx, dz) || 1;
          if (ahead > 100 || top <= 0) continue;
          // A headlight shows only when it faces the eye.
          const face = L.cone > -0.5 ? smooth(0.2, 0.9, -(L.dx * dx + L.dz * dz) / (d * (Math.hypot(L.dx, L.dz) || 1))) : 1;
          const s = (L.kind === 'head' ? 1.1 : L.kind === 'tail' ? 0.4 : 0.6) * face * smooth(100, 75, ahead) * smooth(2, 5, ahead);
          let h = movers.get(L.id);
          if (s <= 0.02 && !h) continue;
          if (!h) movers.set(L.id, (h = { fade: now || L.kind === 'emergency' ? 1 : 0, want: false }));
          h.want = s > 0.02 && room > 0; if (h.want) room--;
          h.seen = frame;
          // The link reports headlights a metre over the lamps themselves.
          const drop = L.kind === 'head' && L.car >= 0 ? Math.max(0, L.y - cars[L.car * 8 + 1] - 0.75) : 0;
          Object.assign(h, { x: L.x, y: L.y - drop, z: L.z, s: Math.max(s, 0), r: L.r / top, g: L.g / top, b: L.b / top, car: L.car, kind: L.kind });
        }
        for (const [id, h] of movers) {
          if (h.seen !== frame) { h.want = false; if (h.kind === 'emergency') h.fade = 0; }
          h.fade = now ? +h.want : Math.min(1, Math.max(0, h.fade + (h.want ? 3 : -3) * dt));
          if (h.fade <= 0 && !h.want) { movers.delete(id); continue; }
          if (h.fade > 0 && m < MOVERS + 1) put(h.x, h.y, h.z, h.s * smooth(0, 1, h.fade), h.r, h.g, h.b, 2, h.car, 0.5, null);
        }
      }

      const cap = Math.min(GLINTS, most + SPARE);
      if (level > 0.01 && most > 0) for (const h of glints.map.values()) {
        if (m >= cap) break;
        const L = h.l, s = L.s * level * smooth(0, 1, h.fade) * inView(L.x - e[0], L.z - e[2], fx, fz, wide);
        if (s > 0.005) put(L.x, L.y, L.z, s, L.r, L.g, L.b, L.ring ? 1 : L.tested ? 0 : 2, -1, L.seed, L.ring);
      }
      table[0] = bearing; table[1] = span; table[2] = m; table[3] = ncars;
      table.set(cars.subarray(0, ncars * 8), CAR_ROW * 4);

      // Light for falling drops, in the layout of rEnv.lights.
      let n = 0;
      const D = lights.data, E = opt.env;
      if (!moving?.list && E?.data) {
        const st = E.stride ?? 16;
        for (let i = 0; i < E.count && n < 32; i++, n++) for (let c = 0; c < 16; c++) D[n * 16 + c] = E.data[i * st + c];
      }
      const gain = opt.drops ?? 1;
      if (level > 0.01 && gain > 0) for (const h of drops.map.values()) {
        const L = h.l, k = smooth(0, 1, h.fade) * Math.min(1, level) * smooth(NEAR, NEAR * 0.75, Math.hypot(L.x - e[0], L.z - e[2])) * smooth(-10, -4, (L.x - e[0]) * fx + (L.z - e[2]) * fz);
        if (k <= 0.01 || n >= 48) continue;
        const q = n++ * 16, ref = Math.max(1, L.range / 3);
        // Falling rain levels intensity I to sqrt(0.32 log2(1 + 2.5 I)); undo that so fades run evenly.
        const I = (2 ** ((Math.min(1.44, (0.5 + L.power / (ref * ref)) * gain) * k) / 0.32) - 1) / 2.5;
        D[q] = L.x; D[q + 1] = L.y; D[q + 2] = L.z; D[q + 3] = L.range;
        // The falling rain squares the colour; hand it over half undone so drops keep the lamp's own tint.
        D[q + 4] = Math.sqrt(L.r); D[q + 5] = Math.sqrt(L.g); D[q + 6] = Math.sqrt(L.b); D[q + 7] = I;
        D[q + 8] = 0; D[q + 9] = -1; D[q + 10] = 0; D[q + 11] = -1; D[q + 12] = 8; D[q + 13] = -1; D[q + 14] = 2; D[q + 15] = 0;
      }
      lights.count = n;

      let g = 0;
      const G = halos.data, glow = (opt.halo ?? 0) * Math.min(1.2, level), fog = (halos.fog = opt.fog ?? 0);
      if (glow > 0) for (const h of glows.map.values()) {
        const L = h.l, dx = L.x - e[0], dz = L.z - e[2], d = Math.hypot(dx, dz);
        // Fog spreads the glow wider and swallows it with distance.
        // Crowded streets share their glow, so that many lamps don't add up to a white veil.
        const k = glow * (0.2 + 0.8 * Math.min(L.s, 1.2)) * (1 - 0.4 * crowd) * smooth(0, 1, h.fade) * inView(dx, dz, fx, fz, wide) * smooth(3, 10, d) * Math.exp(-(opt.ext ?? 0) * d * 0.7) / (1 + d / 100);
        if (k <= 1e-4 || g >= HALOS) continue;
        const q = g++ * 8;
        G[q] = L.x; G[q + 1] = L.y; G[q + 2] = L.z; G[q + 3] = Math.min(10, Math.max(3.5, L.range * 0.3)) * (1 + 0.1 * fog) * (opt.size ?? 1);
        // Scattered light reads paler than the lamp's own colour.
        G[q + 4] = L.r * k; G[q + 5] = (0.08 + 0.92 * L.g) * k; G[q + 6] = (0.08 + 0.92 * L.b) * k; G[q + 7] = L.look === 0 ? 1 : 0.4;
      }
      halos.count = g;

      let q = 0;
      const F = fogGlow.data, haze = (opt.mist ?? 0) * Math.min(1.2, level);
      if (haze > 0) for (const h of fogs.map.values()) {
        const L = h.l, dx = L.x - e[0], dz = L.z - e[2], d = Math.hypot(dx, L.y - e[1], dz);
        // As in the game's volumetric air: glow follows the lamp's brightness at its working distance, and fog
        // swallows it with distance.
        const k = haze * L.glow * smooth(0, 1, h.fade) * inFog(dx, dz, fx, fz, wide) * Math.exp(-(opt.ext ?? 0) * d * 1.3) / (1 + (d / 90) ** 2);
        if (k <= 1e-4 || q >= FOGS) continue;
        const o = q++ * 8;
        F[o] = L.x; F[o + 1] = L.y; F[o + 2] = L.z; F[o + 3] = Math.min(9, Math.max(4, L.range * 0.3)) * (opt.mistSize ?? 1);
        F[o + 4] = L.tint[0] * k; F[o + 5] = L.tint[1] * k; F[o + 6] = L.tint[2] * k; F[o + 7] = L.look === 0 ? 1 : 0.3;
      }
      fogGlow.count = q;
      return m;
    },
  };
  return api;
}
