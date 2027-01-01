// Reads of the buildings hurried after a landing need not wait behind other scenery. Two reads beside the others are
// theirs. A queued one goes on its own, and so does one that joined a long read under way.

/** Bytes of a read under way that a hurried read does not wait for. */
const LONG = 768 << 10;
const GAP = 64 << 10, BESIDE = 2;

const mine = (w) => !w.dead && !!w.owner?.afterLand && w.owner.prio < -20.32 && w.owner.prio > -20.45;
const long = (s, w) => !s.buf && !s.after && (!s.begun || (!s.hurried && s.hi - s.lo > Math.max(LONG, 3 * w.len)));

/** K: { make(f, lo, hi, rank), start(s), join(s, w), spans, on() } */
export function afterReads(K) {
  const waiting = [];
  let busy = [], timer = 0;
  const soon = () => { if (!timer) { timer = setTimeout(next, 10); timer.unref?.(); } };
  function next() {
    timer = 0;
    busy = busy.filter((s) => !s.buf && !s.gone && s.begun);
    if (busy.length >= BESIDE) { soon(); return; }
    const list = waiting.filter((w) => !w.dead).sort((a, b) => a.owner.prio - b.owner.prio);
    waiting.length = 0;
    if (!list.length) return;
    const head = list[0];
    let lo = head.off, hi = head.off + head.len;
    const take = [head], rest = [];
    for (const w of list.slice(1)) {
      const a = Math.min(lo, w.off), b = Math.max(hi, w.off + w.len);
      if (w.f === head.f && b - a <= LONG && (w.off - hi <= GAP && lo - w.off - w.len <= GAP)) { lo = a; hi = b; take.push(w); } else rest.push(w);
    }
    waiting.push(...rest);
    const s = K.make(head.f, lo, hi, 0);
    s.after = s.loose = true;
    s.wait = take;
    busy.push(s);
    K.start(s);
    if (rest.length) soon();
  }
  const leave = (s, w) => {
    const l = K.spans.get(w.f) ?? [];
    const got = l.find((o) => o !== s && (o.buf || o.after) && w.off >= o.lo && w.off + w.len <= o.hi);
    if (got) return got;
    waiting.push(w);
    soon();
    return null;
  };
  return {
    /** The span `w` goes to: `s`, another one, or null where it reads on its own. */
    leaves(s, w) {
      if (!mine(w) || !long(s, w) || !K.on()) return s;
      return leave(s, w);
    },
    /** Takes hurried reads out of long reads. */
    escape() {
      if (!K.on()) return;
      for (const l of K.spans.values()) for (const s of l.slice()) {
        if (s.buf || s.after || !s.wait.some((w) => mine(w) && long(s, w))) continue;
        s.wait = s.wait.filter((w) => {
          if (!mine(w) || !long(s, w)) return true;
          const o = leave(s, w);
          if (o) K.join(o, w);
          return false;
        });
      }
    },
  };
}
