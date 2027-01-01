// Keeps a model that a live cell still draws when the last cell that claimed it is evicted.
//
// The opening load claims only some of a cell's models (boot-plan.js). The cell draws the others too as soon as
// another cell has loaded them, and lost them again when that cell was evicted. Here it claims such a model
// before it goes, so nothing vanishes in view. `?steadygi=0` turns this off.

const LOADING = 1, LIVE = 2;

/** Whether the page asks for this. */
export function steadyBorrow(app) {
  const q = app.Q?.get('steadygi') ?? (typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('steadygi'));
  return q !== '0' && q !== 'off';
}

/** `acquire(m, prio, then)` claims a model. `open(c)`: whether `c` still has models it has not claimed. */
export function borrowers(acquire, open) {
  const users = new Map(); // model -> cells that draw it without having claimed it
  const st = { kept: 0 };
  return {
    stats: st,
    /** `c` draws `all` and has claimed `have`. */
    note(c, all, have) {
      for (const id of all) {
        if (have?.has(id)) continue;
        let s = users.get(id);
        if (!s) users.set(id, (s = new Set()));
        s.add(c);
      }
    },
    /** Before `m` is released. */
    before(m) {
      if (m.type === 'tex' || m.refs !== 1 || m.state !== LIVE) return;
      const s = users.get(m.id);
      if (!s) return;
      users.delete(m.id);
      for (const c of s) {
        if ((c.state !== LIVE && c.state !== LOADING) || !open(c) || c.models.includes(m.id)) continue;
        c.models = c.models.concat(m.id);
        acquire(m, m.prio, () => {});
        st.kept++;
      }
    },
    clear() { users.clear(); },
  };
}
