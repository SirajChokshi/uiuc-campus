


export function cuthopSide(app, cfg, send, stats, page = globalThis.location?.search ?? '') {
  if (!cfg.roam || app.glLoad || app.Q?.get('cuthop') === '0' || new URLSearchParams(page).get('cuthop') === 'off') return;
  cfg.cuthop = true;
  app.cuthop = { expect: (x, z) => send({ op: 'cuthop', x, z }), stats: () => stats().cuthop ?? null };
}
