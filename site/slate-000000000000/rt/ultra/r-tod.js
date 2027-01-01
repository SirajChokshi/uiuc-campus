// r-tod: light and shadows for any hour and weather. Loads after r-env and gi. Without r-env it stays off.
// At 15:45 clear (rEnv.live false) nothing is written and nothing runs per pixel.
// Parts: r-tod-<part>.js, each exporting async (ctx, tod, io) => part | null.
// io: { on, high, is, low, rows } where rows lends vec4s of shU.env: { data, at(i), flush() }.
// Switches: c-r-tod-all, c-r-tod-gi, c-r-tod-shadow, c-r-tod-leaf, c-r-tod-refl, c-r-tod-wall, c-r-tod-high.
import { cost } from './r-cost.js';
import giPart from './r-tod-gi.js';
import shadowPart from './r-tod-shadow.js';
import leafPart from './r-tod-leaf.js';
import reflPart from './r-tod-refl.js';
import wallPart from './r-tod-wall.js';

const PARTS = { gi: giPart, shadow: shadowPart, leaf: leafPart, refl: reflPart, wall: wallPart };
/** First row and count lent to each part from tod's four rows of shU.env. */
const ROWS = { refl: [0, 2], gi: [0, 0], shadow: [2, 1], leaf: [3, 1], wall: [3, 1] }; // leaf uses x and y of row 3, wall z and w
const v3 = (a) => [a[0] ?? a.x, a[1] ?? a.y, a[2] ?? a.z];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export default async (ctx) => {
  const { shared } = ctx, E = shared.rEnv;
  if (!E) return null;
  const C = cost(ctx, Object.keys(PARTS));
  const home = E.home;
  const hooks = { lamps: null, overcast: null, gain: { sky: [1, 1, 1], sun: [1, 1, 1] }, flash: [0, 0, 0] };
  const subs = [];
  const S = { dir: [...home.dir], key: [...home.key], sky: [...home.sky], night: 0, lamps: 0, overcast: 0, snow: 0, moon: 0, shadow: 1, home: true, away: 0, version: 0, jump: true };
  let dirty = true, seen = -1, lampSeen = 0, ready = false;

  const tod = shared.rTod = {
    version: 1, env: E,
    /** The light this frame: dir toward the key light, key (E), sky (mean radiance). */
    state: S,
    /** The same at the baked 15:45 clear state. */
    home,
    /** fn(state) after each change of the light. Returns an unsubscribe. */
    onChange(fn) { subs.push(fn); return () => { const i = subs.indexOf(fn); if (i >= 0) subs.splice(i, 1); }; },
    /** Filled by the parts. */
    gi: null, shadow: null,
    /** Lamp light folded into the volume. */
    setLamps(src) { hooks.lamps = src ?? null; dirty = true; },
    /** How cloud reshapes sky light. */
    setOvercast(o) {
      const was = hooks.overcast;
      if (was && o && ['amount', 'flat', 'ground'].every((k) => Math.abs((was[k] ?? -1) - (o[k] ?? -1)) < 0.005)) return;
      if (!was && !o) return;
      hooks.overcast = o ? { ...o } : null; dirty = true;
    },
    /** Per-channel gains on the sky and sun-bounce terms. */
    setGain(g = {}) { if (g.sky) hooks.gain.sky = v3(g.sky); if (g.sun) hooks.gain.sun = v3(g.sun); dirty = true; },
    /** Instant extra sky light (mean radiance) on top of rEnv.flash. */
    flash(rgb) { hooks.flash = rgb ? v3(rgb) : [0, 0, 0]; },
    hooks,
  };

  const slot = E.slot('tod'), parts = [];
  for (const [name, make] of Object.entries(PARTS)) {
    const [o, n] = ROWS[name];
    const rows = { data: slot.data.subarray(o * 4, (o + n) * 4), at: (i) => slot.at(o + i), flush: () => slot.flush() };
    const p = await make(ctx, tod, { on: C.on(name), high: C.on('high'), is: () => C.is(name), low: !!C.low, rows });
    if (p) { p.name = name; parts.push(p); }
  }

  const read = () => {
    const lv = hooks.lamps?.version ?? 0;
    if (lv !== lampSeen) { lampSeen = lv; dirty = true; }
    const on = C.is('all');
    if (!dirty && seen === E.rev && on === S.on) { S.jump = false; return; }
    seen = E.rev;
    const oc = hooks.overcast?.amount ?? Math.max(E.deck ?? 0, (E.fog ?? 0) * 0.8);
    const neutral = hooks.gain.sky.every((v) => v === 1) && hooks.gain.sun.every((v) => v === 1);
    const isHome = !on || (!E.live && neutral);
    const dir = isHome ? home.dir : E.keyDir, key = isHome ? home.key : E.keyColor, sky = isHome ? home.sky : E.skyColor;
    const lamps = isHome ? 0 : E.lamps, over = isHome ? 0 : oc, snow = isHome ? 0 : E.snowCover ?? 0;
    const step = 1 - dot(dir, S.dir);
    let moved = dirty || isHome !== S.home || E.snap;
    if (!isHome) {
      moved ||= step > 2e-6 || Math.abs(over - S.overcast) > 0.005 || Math.abs(lamps - S.lamps) > 0.005 || Math.abs(snow - S.snow) > 0.01;
      for (let c = 0; c < 3; c++) moved ||= Math.abs(key[c] - S.key[c]) > 0.004 * (S.key[c] + 0.05) || Math.abs(sky[c] - S.sky[c]) > 0.004 * (S.sky[c] + 0.005);
    }
    S.on = on;
    if (!moved) { S.jump = false; return; }
    dirty = false;
    let off = over;
    for (let c = 0; c < 3; c++) {
      S.dir[c] = dir[c]; S.key[c] = key[c]; S.sky[c] = sky[c];
      off = Math.max(off, Math.abs(key[c] / home.key[c] - 1), Math.abs(sky[c] / home.sky[c] - 1));
    }
    S.jump = !!E.snap || step > 0.004;
    S.home = isHome; S.lamps = lamps; S.overcast = over; S.snow = snow;
    S.night = isHome ? 0 : E.night; S.moon = isHome ? 0 : E.moon; S.shadow = isHome ? 1 : E.shadow;
    S.away = isHome ? 0 : Math.min(1, Math.max((1 - dot(dir, home.dir)) / 0.002, off / 0.15));
    S.version++;
    for (const fn of subs) fn(S);
  };

  const out = {
    bindings: parts.flatMap((p) => p.bindings ?? []),
    wgsl: parts.map((p) => p.wgsl ?? '').join('\n'),
    setup(inner) { for (const p of parts) p.setup?.(inner); },
    resize(w, h, T) {
      // r-env has settled `home` by now.
      if (!ready) { ready = true; for (let c = 0; c < 3; c++) { S.dir[c] = home.dir[c]; S.key[c] = home.key[c]; S.sky[c] = home.sky[c]; } }
      for (const p of parts) p.resize?.(w, h, T);
    },
    begin(enc, f, views) {
      read();
      for (const p of parts) p.begin?.(enc, f, views);
    },
    stats: () => ({ home: S.home, ...Object.fromEntries(parts.map((p) => [p.name, p.stats?.() ?? 1])) }),
  };
  if (parts.some((p) => p.patch)) out.patch = (c) => parts.reduce((s, p) => (p.patch ? p.patch(s) : s), c);
  const passes = Object.assign({}, ...parts.map((p) => p.passes ?? {}));
  if (Object.keys(passes).length) out.passes = passes;
  for (const k of ['pre', 'mid']) if (parts.some((p) => p[k])) out[k] = (enc, f, T) => { for (const p of parts) p[k]?.(enc, f, T); };
  return C.wrap(out);
};
