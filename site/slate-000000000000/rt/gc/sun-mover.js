// Holds the cascades of r-tod's moving light. r-tod's `Mover` keeps placing them, dropping them at night and
// choosing their reach; only its schedule changes.

const NEEDS = ['update', 'holds', 'place', 'tailRows', 'reachOf', 'reset'];
const JUMP = Math.cos((3 * Math.PI) / 180);
const copy = (o, a) => { o[0] = a[0]; o[1] = a[1]; o[2] = a[2]; };

/**
 * Takes over the schedule of every Mover while `H.on()`. H: { slack, drift, age, stale, due(i, lag), drawn(i),
 * forced(), mover }. Returns false when the class is not the one known.
 */
export function adopt(Mover, H) {
  const P = Mover?.prototype;
  if (!P || !NEEDS.every((k) => typeof P[k] === 'function')) return false;
  const own = P.gcSun ?? (P.gcSun = P.update);
  P.update = function (f) {
    H.mover = this;
    if (!this.gcFit) {
      if (!this.fit || !Array.isArray(this.q) || !this.anchor) return own.call(this, f);
      this.gcFit = { own: this.fit, held: { ...this.fit, slack: H.slack } };
      this.gcHeld = false;
    }
    const hold = H.on();
    if (hold !== this.gcHeld) { this.gcHeld = hold; this.fit = hold ? this.gcFit.held : this.gcFit.own; this.all = true; for (const q of this.q) q.rx = q.ry = 0; }
    if (!hold) return own.call(this, f);

    const csm = this.csm, list = csm.list, eye = f.eye, n = this.count, Z = this.Z;
    list.length = 0; this.tick++; csm.tick++;
    this.fwd[0] = -f.view[2]; this.fwd[1] = -f.view[6]; this.fwd[2] = -f.view[10];
    let all = this.all || csm.dirty;
    for (let i = 0; i < n && !all; i++) { const q = this.q[i]; if (q.live && q.Z[0] * Z[0] + q.Z[1] * Z[1] + q.Z[2] * Z[2] < JUMP) all = true; }
    if (all) H.forced();
    const A = this.anchor;
    if (!this.anchored || Math.hypot(A[0] - eye[0], A[1] - eye[1], A[2] - eye[2]) > 64) { copy(A, eye); this.anchored = true; }
    if (this.open !== n) {
      for (const j of [this.open - 1, n - 1]) if (j >= 0 && j < this.q.length) this.q[j].live = false;
      this.tailRows(n); this.open = n;
    }
    for (let i = 0; i < n; i++) {
      const q = this.q[i], s = csm.slots[i];
      const must = all || !q.live || !s.valid || !this.holds(i, f);
      const lag = must ? 0 : this.reachOf(i) !== q.reach ? 1.5 : Math.hypot(q.Z[0] - Z[0], q.Z[1] - Z[1], q.Z[2] - Z[2]);
      if (!H.due(i, must, lag)) continue;
      copy(q.X, this.X); copy(q.Y, this.Y); copy(q.Z, Z); q.reach = this.reachOf(i);
      q.live = true; s.valid = true;
      this.place(i, f);
      list.push(s.out);
    }
    this.all = false; csm.dirty = false; csm.drawn += list.length;
    return list;
  };
  return true;
}
