




import { capOf } from './boot-cap.js';
import { markLandmarkWalls, wallGap } from './near-walls.js';

const CLOSE = 40;
export const TRIP = 15000;
const READY = 1500;
const SAME = 5000, AREA = 150;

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
    async full(job) {
      if (!full++) L.send({ op: 'land', full: true });
      try { return await job(); } finally { if (!--full) L.send({ op: 'land', full: false }); }
    },
    ended: Promise.resolve(),
    takes(x, z) {
      if (full) return false;
      if (armed) return true;
      const e = app.opening?.view?.eyes?.[0];
      return !!e && !!app.bootSide?.active && Math.hypot(x - e[0], z - e[2]) > 80;
    },
    get gone() { return gone; },
    leave() { gone = true; if (app.loader?.leave) app.loader.leave(); L.send({ op: 'land', leave: true }); },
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
    skip() { seq++; gone = false; },
    progress() {
      const s = L.stats(), l = s.roam?.landing;
      if (!l?.most) return 0;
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
