// Main-thread side of arriving indoors (homehop-plan.js).
//   app.homehop.next(view)   the settle that follows at once waits only for what `view` shows (homehop-sight.js)
//   app.homehop.go()         lets the rest follow
//   app.homehop.out(on)      the player has stepped outside, so the rest comes faster
//   app.homehop.end()        loads the rest as usual
//   app.homehop.state()      { trips, first, later, left, phase, keep }
// `?homehop=1` on the page, `?homehop=off` or `?eng=homehop=0` turns off keeping released models and textures (homehop-keep.js).

/** Milliseconds after the last cell was asked for during which arrivals still count as put off. */
const TAIL = 5000;
/** Bytes and milliseconds of uploads a frame takes while the rest follows, indoors and out. */
const INSIDE = [1.5e6, 1], OUTSIDE = [2.5e6, 1.5];

/** Whether released models and textures are kept. */
export function homehopKeeps(app) {
  const q = app.Q?.get('homehop') ?? (typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('homehop'));
  return !(q === '0' || q === '1' || q === 'off' || app.glLoad);
}

/** `L`: { send(m), stats() }. */
export function homehopSide(app, L) {
  const state = () => L.stats().roam?.homehop ?? null;
  let armed = false, until = -1, most = INSIDE;
  app.homehop = {
    next(view) { most = INSIDE; L.send({ op: 'homehop', view: { sun: app.world?.sun, ...view } }); armed = true; },
    go() { L.send({ op: 'homehop', go: true }); },
    out(on) { most = on ? OUTSIDE : INSIDE; L.send({ op: 'homehop', out: !!on }); },
    end() { armed = false; L.send({ op: 'homehop', end: true }); },
    state,
  };
  return {
    /** Cells arriving now were put off on purpose. */
    filling() {
      const now = performance.now();
      if (state()?.phase) until = now + TAIL;
      return now < until;
    },
    /** Whether this frame has uploaded its share of what follows. */
    full: (spent, t0) => !!state()?.phase && (spent > most[0] || performance.now() - t0 > most[1]),
    /** A settle is over. */
    settled() { if (armed) { armed = false; until = performance.now() + TAIL; L.send({ op: 'homehop', landed: true }); } },
  };
}
