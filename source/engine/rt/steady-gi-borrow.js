


const LOADING = 1, LIVE = 2;

export function steadyBorrow(app) {
  const q = app.Q?.get('steadygi') ?? (typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('steadygi'));
  return q !== '0' && q !== 'off';
}

export function borrowers(acquire, open) {
  const users = new Map();
  const st = { kept: 0 };
  return {
    stats: st,
    note(c, all, have) {
      for (const id of all) {
        if (have?.has(id)) continue;
        let s = users.get(id);
        if (!s) users.set(id, (s = new Set()));
        s.add(c);
      }
    },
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
