



const TAIL = 5000;
const INSIDE = [1.5e6, 1], OUTSIDE = [2.5e6, 1.5];

export function homehopKeeps(app) {
  const q = app.Q?.get('homehop') ?? (typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('homehop'));
  return !(q === '0' || q === '1' || q === 'off' || app.glLoad);
}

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
    filling() {
      const now = performance.now();
      if (state()?.phase) until = now + TAIL;
      return now < until;
    },
    full: (spent, t0) => !!state()?.phase && (spent > most[0] || performance.now() - t0 > most[1]),
    settled() { if (armed) { armed = false; until = performance.now() + TAIL; L.send({ op: 'homehop', landed: true }); } },
  };
}
