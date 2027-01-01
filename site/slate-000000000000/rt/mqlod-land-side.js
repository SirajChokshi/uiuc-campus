// Main-thread side of mqlod-land.js.
//   app.landing.arm()        play has begun: settles from now on wait only for the scenery around them
//   app.landing.trip(x, z)   starts the shared 15 s limit of a trip
//   app.landing.left()       ms left of that limit
//   app.landing.hold(job)    resolves with `job` or once the limit is spent
//   app.landing.progress()   0..1 of the settle under way
//   app.landing.ended        promise of the end of the settle under way
//   app.landing.lacks(x, z)  whether a cell near (x, z) that should show is not resident

import { capOf } from './boot-cap.js';
import { markLandmarkWalls, wallGap } from './near-walls.js';

/** Metres around the player within which a missing cell is worth waiting for at a door. */
const CLOSE = 40;
/** Longest wait of a trip in ms. */
export const TRIP = 15000;
/** Longest wait in ms for steady's rule to call the coarse level ready. */
const READY = 1500;
/** Milliseconds after a settle, and metres, within which another settle belongs to the same trip. */
const SAME = 5000, AREA = 150;

/** The shared limit of a trip. */
export function tripClock(now = () => performance.now()) {
  let began = -1e9, ended = -1e9, at = null, open = 0;
  const left = () => Math.max(0, TRIP - (now() - began));
  return {
    trip(x, z) {
      if (!at || (!open && now() - ended > SAME) || Math.hypot(x - at[0], z - at[1]) > AREA) { began = now(); at = [x, z]; }
      ended = now();
      return left();
    },
    left,
    async hold(job) {
      let t;
      const mine = began;
      open++;
      try {
        return await Promise.race([job, new Promise((ok) => { t = setTimeout(() => ok(undefined), Math.max(0, TRIP - (now() - mine))); })]);
      } finally { clearTimeout(t); open--; ended = now(); }
    },
  };
}

/** L: { send(m), stats(), geo(), live(i), inside(i, x, z) } */
export function landSide(app, cfg, L) {
  if (!cfg.roam || app.glLoad) return;
  let from = 0, armed = false, done = null, seq = 0, gone = false, full = 0, walls = null;
  const landmarks = (g) => {
    if (walls?.g === g) return walls.cells;
    const cells = Array.from({ length: g.length / 4 }, (_, i) => ({ x: g[i * 4], z0: g[i * 4 + 1], half: g[i * 4 + 2] }));
    markLandmarkWalls(app.layers, cells);
    walls = { g, cells };
    return cells;
  };
  const left = () => (armed ? clock.left() : Math.min(clock.left(), capOf(app).left));
  const clock = tripClock();
  const ready = (i) => (app.levelReady ? app.levelReady(i) : app.cover?.ready ? app.cover.ready(i) : L.live(i));
  app.landing = {
    arm() { armed = true; L.send({ op: 'land' }); },
    get armed() { return armed; },
    trip(x, z) {
      clock.trip(x, z);
      return left();
    },
    left,
    /** The settle `job` asks for everything in reach. */
    async full(job) {
      if (!full++) L.send({ op: 'land', full: true });
      try { return await job(); } finally { if (!--full) L.send({ op: 'land', full: false }); }
    },
    ended: Promise.resolve(),
    /** Whether a settle at (x, z) is a landing. */
    takes(x, z) {
      if (full) return false;
      if (armed) return true;
      const e = app.opening?.view?.eyes?.[0];
      return !!e && !!app.bootSide?.active && Math.hypot(x - e[0], z - e[2]) > 80;
    },
    /** Ends the wait of a settle given up on, so that the loader leaves its booting mode. */
    get gone() { return gone; },
    leave() { gone = true; if (app.loader?.leave) app.loader.leave(); L.send({ op: 'land', leave: true }); },
    /** Waits for `job` within the limit, and for the coarse level to be ready. */
    hold(job) {
      let over = false;
      const k = ++seq;
      gone = false;
      const all = Promise.resolve(job).then(async (v) => {
        if (app.levelReady || app.cover?.ready) {
          const ids = L.stats().roam?.landing?.ids ?? [];
          const until = performance.now() + READY;
          while (!over && performance.now() < until && ids.some((i) => L.live(i) && !ready(i) && app.cover?.why?.(i) !== 'failed')) await new Promise((ok) => setTimeout(ok, 30));
        }
        return { v };
      });
      // Before play this wait comes out of the shared cap of the loading screen.
      const mine = (armed ? clock.hold(all) : capOf(app).wait(clock.hold(all), 'land')).then((r) => {
        over = true;
        if (k === seq) {
          const l = L.stats().roam?.landing;
          if (!r) { app.landing.leave(); app.fallbacks?.fell?.('jump-hold-cap', 'the trip used its 15 s limit'); }
          else if (l?.gave === 'coarse') app.fallbacks?.fell?.('jump-hold-cap', 'part of the coarse level was still loading');
          else if (l?.gave) app.fallbacks?.fell?.('jump-hold-detail', 'the nearest detail follows after the cover lifts');
        }
        if (app.landing.ended === mine) done = null;
        return r?.v;
      });
      done = mine;
      app.landing.ended = mine;
      return mine;
    },
    get on() { return !!done; },
    /** A newer settle is no landing. */
    skip() { seq++; gone = false; },
    progress() {
      const s = L.stats(), l = s.roam?.landing;
      if (!l?.most) return 0;
      // Bytes arriving keep the measure moving between cells.
      return Math.min(0.98, 0.8 * (1 - l.left / l.most) + 0.18 * (1 - Math.exp(-((s.fetched ?? 0) - from) / 4e7)));
    },
    begin() { from = L.stats().fetched ?? 0; },
    lacks(x, z) {
      const g = L.geo();
      if (!g) return false;
      const cells = landmarks(g);
      for (let i = 0, o = 0; o < g.length; i++, o += 4) {
        if (L.live(i)) continue;
        const dx = Math.max(Math.abs(x - g[o]) - g[o + 2], 0), dz = Math.max(Math.abs(z - g[o + 1]) - g[o + 2], 0);
        if ((dx * dx + dz * dz < CLOSE * CLOSE || (cells[i].walls && wallGap(cells[i], x, z) < CLOSE)) && L.inside(i, x, z)) return true;
      }
      return false;
    },
  };
}
