


export const QUIET = 6, LONGEST = 60, EVERY = 2;
const STEADY = 2;
export const STEP = 0.02;
const MARGIN = 0.04;
export const TRIES = 3, RELAPSE = 90;
export const AWAY = 250;
const FRESH = 3;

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
    told(r, now) {
      if (!Array.isArray(r) || r.length < 3 || !r.every(Number.isFinite)) return;
      if (cramps >= 0 && r[2] > cramps) { crampedAt = now; calm = -1; }
      cramps = r[2]; seen = r; seenAt = now;
    },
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
