// Main-thread side of holding an occupied building's exterior (exitres-plan.js).
//   app.exitres.hold(keys, at)   keeps the finest level of the scenery tagged `keys`, with its textures judged
//                                from the eye `at` [x, y, z] just outside the exit as well
//   app.exitres.release()        lets go
//   app.exitres.state()          { holds, cells, tex, live }

/** `L`: { send(m), stats() }. */
export function exitresSide(app, L) {
  let held = false;
  app.exitres = {
    hold(keys, at) { held = true; L.send({ op: 'exitres', hold: { keys: [...keys], at: [at[0], at[1], at[2]] } }); },
    release() { if (held) { held = false; L.send({ op: 'exitres', hold: null }); } },
    state: () => L.stats().roam?.exitres ?? null,
  };
}
