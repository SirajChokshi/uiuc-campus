// Main-thread side of steady-models.js. Tells the planner which levels of a model the renderer refused or failed to
// take. The levels it took stay drawn, and cover spreads them over the missing ones.

/** L: { R, modelH, send(m), complain(msg) } */
export function modelSide(apply, L) {
  const { R, modelH } = L;
  const run = (c) => {
    if ((c.op !== 'model' && c.op !== 'boot-levels') || c.mgen === undefined) { apply(c); return; }
    const lost = [], took = [], add = R.addModel;
    let i = 0;
    R.addModel = function (...a) {
      const l = c.levels[i++];
      let h = null;
      try { h = add.apply(this, a); } catch (e) { L.complain(`load: model: ${e?.message ?? e}`); }
      if (h != null) took.push(l); else if (l?.k !== undefined) lost.push(l.k);
      return h;
    };
    try { apply(c); } finally { R.addModel = add; }
    if (!lost.length || !modelH.has(c.id)) return;
    c.levels = took;
    L.send({ op: 'model-lost', id: c.id, gen: c.mgen, ks: lost });
  };
  run.failed = apply.failed;
  return run;
}
