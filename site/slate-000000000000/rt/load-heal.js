// Replaces decode workers that died or hung and gives their jobs another try. Runs in the coordinator worker.
//
// A dead worker is replaced after a wait that grows with each loss. The jobs it held are read again and run alone,
// so that a job that keeps killing workers is found and fails. Every other job goes on in the workers left.

/** Milliseconds before the first replacement and the longest wait. */
export const FIRST = 1000, LONGEST = 16000;
/** Replacements of one place in a row, and in all. */
export const TRIES = 5, MOST = 12;
/** Jobs a replacement must finish to count as healthy. */
export const HEALTHY = 16;
/** Losses of a worker that a job may survive. */
export const LOSSES = 3;
/** Milliseconds a suspect waits before it runs alone. Workers lost within them are lost together. */
export const TOGETHER = 500;
/** Milliseconds between looks, of silence before a worker counts as hung, to start, and without a finished job. */
export const LOOK = 2000, SILENT = 15000, STARTING = 30000, STUCK = 60000;
export const KILLED = 'worker: the job killed its decode workers';

const sources = new WeakMap();
/** Notes where `bytes` were read, so that they can be read again. */
export function noteSource(bytes, src) { if (bytes && src) sources.set(bytes, src); }
export const sourceOf = (bytes) => sources.get(bytes);

const keyOf = (j) => {
  const s = j.src, { type, cls, how, gpu } = j.job;
  return `${type} ${s.f}:${s.off}:${s.len}${type === 'tex' ? ` ${cls} ${how?.keep ?? ''} ${how?.want ?? ''} ${gpu ? 1 : 0}` : ''}`;
};

/**
 * H: { pool, jobs, spawn(slot), reread(src, owner, done), queue(j), dispatch(), cancelled(j), drop(j), changed() }.
 * `spawn` returns the new worker or throws.
 */
export function healer(H, clock = () => performance.now()) {
  const st = { lost: 0, hung: 0, replaced: 0, retired: 0, retried: 0, recovered: 0, killed: 0, givenUp: 0, waiting: 0 };
  const due = new Map(), killers = new Set(), reading = new Set();
  let timer = 0, dog = 0, looked = 0, longest = 0, pinged = false, lostAt = -Infinity, wake = 0, verdicts = [];

  function arm() {
    clearTimeout(timer); timer = 0;
    let next = Infinity;
    for (const at of due.values()) next = Math.min(next, at);
    st.waiting = due.size;
    if (next === Infinity) return;
    timer = setTimeout(replace, Math.max(0, next - clock()));
    timer.unref?.();
  }
  function replace() {
    timer = 0;
    const now = clock();
    for (const [s, at] of [...due]) {
      if (at > now) continue;
      due.delete(s);
      s.total++;
      try { H.spawn(s); } catch { plan(s); continue; }
      st.replaced++;
    }
    arm();
    H.dispatch();
    H.changed();
  }
  function plan(s) {
    if (s.row >= TRIES || s.total >= MOST) { st.givenUp++; return; }
    due.set(s, clock() + Math.min(LONGEST, FIRST * 2 ** s.row++));
  }
  function watch() {
    if (dog || !H.jobs.size) return;
    looked = clock();
    dog = setTimeout(look, LOOK);
    dog.unref?.();
  }
  function look() {
    dog = 0;
    const now = clock(), gap = now - looked;
    looked = now;
    // The page was asleep or frozen, and the answers may be waiting behind this timer.
    const paused = gap > LOOK * 2.5 ? gap : 0;
    for (const w of [...H.pool]) {
      if (!w.n) continue;
      if (paused) { w.heard += paused; w.moved += paused; continue; }
      if (!pinged) continue;
      const silent = now - w.heard, still = now - w.moved;
      if (silent > (w.alive ? Math.max(SILENT, longest * 3) : STARTING) || still > Math.max(STUCK, longest * 4)) {
        st.hung++;
        lose(w, 'worker hung');
        continue;
      }
    }
    if (H.jobs.size) { dog = setTimeout(look, LOOK); dog.unref?.(); }
  }
  function later() {
    if (wake) return;
    wake = setTimeout(() => {
      wake = 0;
      const now = clock(), left = [];
      for (const j of verdicts) {
        if (now - j.verdict < TOGETHER) { left.push(j); continue; }
        if (j.src) killers.add(keyOf(j));
        st.killed++;
        fail(j, `${KILLED}: ${j.err}`);
      }
      verdicts = left;
      if (left.length || now - lostAt < TOGETHER) later();
      H.dispatch();
      H.changed();
    }, TOGETHER / 2);
    wake.unref?.();
  }
  function fail(j, err) {
    j.w = null;
    j.job.bytes = j.job.bitmap = null;
    j.done(null, err);
  }
  function again(j, err) {
    if (H.cancelled(j)) return H.drop(j);
    if (!j.src) return fail(j, err);
    j.w = null; j.lost = true;
    j.job.bytes = j.job.bitmap = null;
    let back = false;
    const r = H.reread(j.src, j.owner, (bytes, e) => {
      back = true; reading.delete(j);
      j.reread = null;
      if (H.cancelled(j)) return H.drop(j);
      if (!bytes) return fail(j, e ?? err);
      if (j.bitmap) {
        delete j.job.bitmap; delete j.job.w; delete j.job.h;
        j.job.gpu = j.bitmap = false;
      }
      j.job.bytes = bytes;
      st.retried++;
      H.queue(j);
      H.dispatch();
    });
    if (!back) { j.reread = r; reading.add(j); }
  }
  function lose(w, err) {
    const at = H.pool.indexOf(w);
    if (at < 0) return;
    H.pool.splice(at, 1);
    w.w.onmessage = w.w.onerror = w.w.onmessageerror = null;
    w.w.terminate();
    st.lost++;
    const held = [];
    for (const [id, j] of H.jobs) if (j.w === w) { H.jobs.delete(id); held.push(j); }
    w.n = 0; w.alone = false;
    plan(w.slot);
    arm();
    const now = clock(), together = now - lostAt < TOGETHER, blamed = w.alive || !pinged;
    lostAt = now;
    if (together) {
      // Something outside the jobs took several workers at once.
      for (const j of verdicts.splice(0)) { j.losses--; again(j, `worker: ${j.err}`); }
    }
    later();
    for (const j of held) {
      if (blamed && !together) {
        j.losses = (j.losses ?? 0) + 1;
        if (j.alone || j.losses >= LOSSES) {
          j.verdict = now; j.err = err; j.w = null;
          j.job.bytes = j.job.bitmap = null;
          verdicts.push(j);
          continue;
        }
        j.suspect = true;
      } else if (together && blamed) {
        j.suspect = true;
        if ((j.shared = (j.shared ?? 0) + 1) > LOSSES) { fail(j, `worker: ${err}`); continue; }
      }
      again(j, `worker: ${err}`);
    }
    if (!H.jobs.size) { clearTimeout(dog); dog = 0; }
    H.dispatch();
    H.changed();
  }

  return {
    stats: st,
    /** A worker that was given its tables. */
    joined(w, s = { row: 0, total: 0 }) {
      w.slot = s; w.alive = w.alone = false; w.done = 0;
      w.heard = w.moved = clock();
    },
    /** Whether a replacement is on its way. */
    waiting: () => due.size > 0,
    /** Whether this job killed workers before. */
    killer: (j) => killers.size > 0 && !!j.src && killers.has(keyOf(j)),
    /** Whether `w` may take another job. */
    free: (w) => !w.alone,
    /** Whether `j` may go to `w`. */
    fits: (j, w) => !j.suspect || (!w.n && clock() - lostAt >= TOGETHER && !verdicts.length && !H.pool.some((o) => o.alone)),
    sent(w, j) {
      const now = clock();
      j.alone = !!j.suspect;
      w.alone = j.alone;
      j.at = now;
      if (w.n === 1) { w.moved = now; if (w.alive) w.heard = now; }
      if (j.job.bitmap) j.bitmap = true;
      j.job.alive = LOOK;
      watch();
    },
    heard(w) { w.heard = clock(); w.alive = pinged = true; },
    finished(w, j, ok) {
      const now = clock();
      w.heard = w.moved = now; w.alive = true;
      w.alone = false;
      if (ok) {
        longest = Math.min(SILENT, Math.max(longest, now - j.at));
        if (++w.done >= HEALTHY) w.slot.row = 0;
        if (j.lost) st.recovered++;
      }
      if (!H.jobs.size) { clearTimeout(dog); dog = 0; }
    },
    /** Gives up reading again for jobs nobody wants. */
    sweep() {
      for (const j of reading) {
        if (!j.reread || !H.cancelled(j)) continue;
        j.reread.dead = true; j.reread = null;
        reading.delete(j);
        H.drop(j);
      }
    },
    lose,
    /** Ends an idle worker on purpose. It does not count as lost and is not replaced. The last worker stays. */
    retire(w) {
      const at = H.pool.indexOf(w);
      if (at < 0 || w.n || H.pool.length < 2) return false;
      H.pool.splice(at, 1);
      w.w.onmessage = w.w.onerror = w.w.onmessageerror = null;
      w.w.terminate();
      st.retired++;
      return true;
    },
  };
}
