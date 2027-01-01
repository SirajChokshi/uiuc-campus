// Gives back the geometry budget that cramp() took, once the arenas have room. It only raises that budget: what
// fills it, and how reach and level distances recover, stays with the governor. It holds no cells and no timers.
//
// A cramp soon after room came back is a relapse. The budget then stays below the level that relapsed, waits
// twice as long, and after TRIES relapses stops trying until the player has gone elsewhere.

/** Seconds without a cramp before room returns, the longest that wait grows, and seconds between steps. */
export const QUIET = 6, LONGEST = 60, EVERY = 2;
/** Seconds the arenas must have had room. */
const STEADY = 2;
/** Share of the whole budget returned by a step, and kept free in the arenas. */
export const STEP = 0.02;
const MARGIN = 0.04;
/** Relapses allowed in one place, and seconds after a step in which a cramp is one. */
export const TRIES = 3, RELAPSE = 90;
/** Metres from the place of the relapses beyond which they are forgotten. */
export const AWAY = 250;
/** Seconds a reading of the arenas holds. */
const FRESH = 3;

/** Metres between the player and the place of the last relapse. The one distance used here. */
const gap = (c, x, z) => Math.hypot(Math.max(Math.abs(c.x - x) - c.half, 0), Math.max(Math.abs(c.z0 - z) - c.half, 0));

export function crampRecovery(whole) {
  const st = { steps: 0, relapses: 0, tries: 0, wait: QUIET, room: 0, stopped: false };
  const place = { x: 0, z0: 0, half: 0 };
  let quiet = QUIET, crampedAt = -1e9, steppedAt = -1e9, calm = -1, cap = whole, gave = false;
  let seen = null, seenAt = -1e9, cramps = -1, x = 0, z = 0;

  const forget = () => { quiet = QUIET; cap = whole; st.tries = 0; st.stopped = false; };

  function cramped(space, now, left) {
    if (gave && now - steppedAt <= RELAPSE) {
      cap = Math.max(left + whole * STEP, Math.min(cap, space - whole * STEP));
      quiet = Math.min(LONGEST, quiet * 2);
      st.relapses++; st.tries++;
      st.stopped = st.tries >= TRIES;
      place.x = x; place.z0 = z;
    }
    gave = false; calm = -1;
    crampedAt = now;
    st.wait = quiet;
  }

  return {
    stats: st,
    cramped,
    /** [bytes used, usable free bytes, cramps, bytes sent and not yet uploaded]. */
    told(r, now) {
      if (!Array.isArray(r) || r.length < 3 || !r.every(Number.isFinite)) return;
      if (cramps >= 0 && r[2] > cramps) { crampedAt = now; calm = -1; }
      cramps = r[2]; seen = r; seenAt = now;
    },
    /** The budget at `now`. `held`: bytes the governor plans for. `owed`: of those, bytes still loading. */
    recover(space, now, held, owed, ex, ez) {
      x = ex; z = ez;
      if (st.tries && gap(place, x, z) > AWAY) { cap = whole; st.tries = 0; st.stopped = false; }
      if (gave && now - steppedAt > RELAPSE) { gave = false; if (space >= whole) forget(); }
      if (space >= whole) return whole;
      if (st.stopped || !seen || now - seenAt > FRESH) return space;
      const limit = Math.min(whole, cap, held - owed - (seen[3] ?? 0) + seen[1] - whole * MARGIN);
      st.room = Math.max(0, limit - space);
      const to = Math.min(whole, space + whole * STEP);
      if (to > limit) { calm = -1; return space; }
      if (calm < 0) calm = now;
      if (now - crampedAt < quiet || now - calm < STEADY || now - steppedAt < EVERY) return space;
      steppedAt = now; gave = true; st.steps++;
      return to;
    },
  };
}
