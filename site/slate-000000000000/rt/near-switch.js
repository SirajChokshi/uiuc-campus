// Keeps the switch between the two finest levels of a landmark from stopping where it began, and forgets a piece of
// unlike bands once that piece is gone.

/** Progress too small to show a step, which marks a switch as under way. */
const BEGUN = 1e-6;

/** A switch that began on a frame without elapsed time stays at 0 or 1. Marks it as under way, so that it goes on. */
export function resume(s) {
  if (s.fine && s.p === 0) s.p = BEGUN;
  else if (!s.fine && s.p === 1) s.p = 1 - BEGUN;
}

/** Pieces of unlike bands that are resident. Only those of the two finest levels keep the switch off. */
export function oddPieces() {
  const of = new Map();
  return {
    add(cell, id) {
      let s = of.get(cell);
      if (!s) of.set(cell, (s = new Set()));
      s.add(id);
    },
    /** Whether a resident piece of landmark `h` keeps its switch off. */
    left(h, has) {
      let any = false;
      for (let i = 0; i < h.levels.length; i++) for (const c of h.levels[i].cells) {
        const s = of.get(c);
        if (!s) continue;
        for (const id of s) if (!has(id)) s.delete(id);
        if (!s.size) of.delete(c);
        else if (i < 2) any = true;
      }
      for (const c of h.shadows) of.delete(c);
      return any;
    },
  };
}
