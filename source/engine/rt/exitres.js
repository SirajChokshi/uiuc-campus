


export function exitresSide(app, L) {
  let held = false;
  app.exitres = {
    hold(keys, at) { held = true; L.send({ op: 'exitres', hold: { keys: [...keys], at: [at[0], at[1], at[2]] } }); },
    release() { if (held) { held = false; L.send({ op: 'exitres', hold: null }); } },
    state: () => L.stats().roam?.exitres ?? null,
  };
}
