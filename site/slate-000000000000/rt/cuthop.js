// Main-thread side of quicker settles after a jump (cuthop-plan.js). `?cuthop=off` on the page, or `cuthop=0` in
// the engine's query, turns it off.
//   app.cuthop.expect(x, z)   the player will shortly be moved there: fetch what that place needs
//   app.cuthop.stats()        counts kept by the planner

/** `send(m)` posts to the planner, `stats()` reads its latest figures. */
export function cuthopSide(app, cfg, send, stats, page = globalThis.location?.search ?? '') {
  if (!cfg.roam || app.glLoad || app.Q?.get('cuthop') === '0' || new URLSearchParams(page).get('cuthop') === 'off') return;
  cfg.cuthop = true;
  app.cuthop = { expect: (x, z) => send({ op: 'cuthop', x, z }), stats: () => stats().cuthop ?? null };
}
