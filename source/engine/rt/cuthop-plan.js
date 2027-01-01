




const IDLE = 0, LOADING = 1, FAILED = 3;
const KNOWN = 0.9;
const SAME = 60;

export const known = (t) => t.cls === 0 || (t.cls > 0 && (!!t.spots || !!t.whole));

const none = () => {};

export function cuthop(H) {
  const st = { jumps: 0, early: 0, models: 0, held: 0, skipped: 0, expected: 0 };
  let on = false, holds = [], marked = [];

  function end() {
    on = false;
    for (const t of marked) if (t.state === IDLE || t.parked) t.mp.surveyed = false;
    marked = [];
    const was = holds; holds = [];
    for (const r of was) H.release(r);
  }
  const take = (r, prio) => { holds.push(r); H.acquire(r, prio, none); };

  return {
    stats: st,
    passes: (t) => on && known(t),
    begin() {
      end();
      const O = H.opening(), gate = H.gate();
      if (!gate || !O?.uses || (O.active && !(H.land?.on && !O.holding)) || !H.gov.foresee) return;
      const tex = new Map(), mods = new Map();
      let cells = 0, told = 0;
      const note = (m, r, p) => { if (r.state !== FAILED && !(m.get(r) <= p)) m.set(r, p); };
      for (const c of H.active) {
        if (c.state !== LOADING || c.piece) continue;
        cells++;
        for (const g of c.list) note(tex, H.texs[g], c.prio);
        const u = O.uses(c);
        if (!u) continue;
        told++;
        for (const r of u) note(r.type === 'tex' ? tex : mods, r, c.prio);
      }
      if (!cells) return;
      if (told < cells * KNOWN && !H.land?.on) { st.skipped++; return; }
      st.jumps++;
      marked = H.gov.foresee(H.land?.on ? [...tex.keys(), ...H.land.later(O.uses)] : [...tex.keys()]);
      on = true;
      const wait = [];
      for (const t of gate.list) {
        if (!known(t)) { wait.push(t); continue; }
        t.mp.waiting = false;
        if (t.refs) { st.early++; H.startTex(t); } else { t.state = IDLE; t.wait = []; }
      }
      gate.list = wait;
      st.held += wait.length;

      for (const [m, p] of mods) if (m.state === IDLE || m.parked) { st.models++; take(m, p - 0.01); }
      for (const [t, p] of tex) if ((t.state === IDLE || t.parked) && known(t)) { st.early++; take(t, p); }
    },
    get on() { return on; },
    end,
    expect(x, z) {
      const O = H.opening(), [ex, ez] = H.eye();
      if (!O?.expect || (O.active && !(H.land?.takes(x, z) && !O.holding)) || H.gate() || !Number.isFinite(x) || !Number.isFinite(z) || Math.hypot(x - ex, z - ez) < SAME) return;
      if (O.expect(x, z)) st.expected++;
    },
  };
}
