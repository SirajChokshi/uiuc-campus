



import { capOf } from './boot-cap.js';
import { easeFrame } from './ultra/r-env-ease.js';

export const MOST = 6000, STILL = 1500, SETTLE = 15000;

const within = (p, most, progress) => new Promise((ok) => {
  const t0 = performance.now();
  let seen = progress(), moved = t0;
  const t = setInterval(() => {
    const now = performance.now(), v = progress();
    if (v !== seen) { seen = v; moved = now; }
    if (now - t0 >= most || (now - t0 >= 2000 && now - moved >= STILL)) end(false);
  }, 20);
  const end = (v) => { clearInterval(t); ok(v); };
  Promise.resolve(p).then(() => end(true), () => end(false));
});

export function bootLight(app) {
  const sw = app.switch?.('steady-nlook-boot') ?? { on: true };
  const X = () => app.shade?.ultra, gi = () => X()?.shared?.rTod?.gi;
  const stats = { primed: false, waited: 0, late: false };
  let primed = false, done = false;

  const api = {
    stats,
    get wanted() { return primed && sw.on && !!gi()?.opened && !!app.rEnv?.live; },
    ahead(x, z) {
      if (!sw.on || primed || !gi()?.ahead) return false;
      app.plug?.tick(x, z, app.frame.eye[1]);
      gi().ahead();
      return true;
    },
    prime(x, z) {
      const L = app.envlink, E = app.rEnv, ctx = X();
      if (!sw.on || primed || !gi()?.opened || !E || typeof L?.feed !== 'function') return false;
      primed = true;
      L.tick(0);
      if (!L.active || !E.live) return false;
      const f = { eye: [x, app.frame.eye[1], z], view: app.frame.view, dt: 0 };
      E.rnOpen?.stale(f, true);
      const at = ctx.shared.rNight?.busyAt;
      if (at) E.busy = at(x - f.view[2] * 10, z - f.view[10] * 10) * E.lamps;
      E.override({});
      easeFrame(ctx, E, f);
      stats.primed = true;
      app.plug?.tick(x, z, f.eye[1]);
      gi().opened(x, z, SETTLE).then((v) => { done = v !== false; }, () => {});
      return true;
    },
    async settle(most = MOST) {
      if (!api.wanted) return true;
      const t = performance.now(), cap = capOf(app), may = Math.min(most, cap.leftFor('light'));
      if (may <= 0) { stats.late = !done; return done; }
      const ok = !!(await cap.wait(within(gi().opened(undefined, undefined, may), may, () => gi().progress ?? 0), 'light'));
      done = ok;
      stats.waited += Math.round(performance.now() - t); stats.late = !ok;
      return ok;
    },
    end() { gi()?.openedEnd?.(); },
  };
  return (app.bootLight = api);
}
