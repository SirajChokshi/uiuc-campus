// How much room the shared geometry arenas of roam.js really have, for roam-cramp.js. Holes too small for the
// pieces that were refused are not counted, and no room is reported while such a piece still fits nowhere.

/** Share of the refused size a hole must have to count, and the largest share of the arenas a refused size counts for. */
const HOLE = 0.25, LARGEST = 0.05;
/** Milliseconds between two readings. */
const EVERY = 500;

/** `most`: bytes the arenas share. `tops`: the most records each may hold. */
export function arenaRoom(list, most, tops) {
  const need = list.map(() => 0);
  let cramps = 0, at = -1e9, last = null;

  function read() {
    let used = 0, kept = 0, holes = 0, grow = 0;
    const seen = list.map((A, i) => {
      const r = A.r, end = r.free.at(-1), tail = end && end[0] + end[1] === r.cap ? end[1] : 0;
      // The same tail that shareArenas() leaves behind.
      const trimmed = Math.min(r.cap, Math.max(r.top, (Math.ceil(r.top * 1.05) + 1023) & ~1023));
      let big = 0;
      for (let k = 0; k < r.free.length - (tail ? 1 : 0); k++) {
        const n = r.free[k][1];
        if (n > big) big = n;
        if (n >= need[i] * HOLE) holes += n * A.stride;
      }
      used += r.used * A.stride;
      kept += trimmed * A.stride;
      grow += Math.max(0, trimmed - r.top) * A.stride;
      return { A, i, big, tail: Math.max(0, trimmed - r.top), trimmed };
    });
    const spare = Math.max(0, most - kept);
    let fits = true;
    for (const { A, i, big, tail, trimmed } of seen) {
      const run = tail + Math.min(Math.max(0, tops[i] - trimmed), Math.floor(spare / A.stride));
      if (Math.max(big, run) < need[i]) fits = false;
    }
    return [used, fits ? Math.max(0, holes + grow + most - kept) : 0];
  }

  return {
    /** Arena i had no room for n records. */
    cramped(i, n) {
      need[i] = Math.max(need[i], Math.min(n, (most * LARGEST) / list[i].stride));
      cramps++; at = -1e9;
    },
    /** [bytes used, usable free bytes, cramps]. */
    read(now = performance.now()) {
      if (now - at >= EVERY) { at = now; last = read(); }
      return [last[0], last[1], cramps];
    },
    /** The budget is whole again. */
    clear() { need.fill(0); at = -1e9; },
  };
}
