// Remembers what ufast's WGSL reader finds in each function body.
//
// Planning the scenery shaders reads the same module dozens of times, each time with a few bodies changed. The
// identifiers and calls of a body depend on its text alone, so each distinct body is scanned once.

const bodies = new Map(), heads = new Map();
let held = 0, timer = 0;
/** Characters of body text remembered at most. */
const MOST = 24e6;
/** Forgotten this long after the last use, so that play keeps none of it. */
const IDLE = 15000;
let used = 0;

function touch() {
  used = Date.now();
  if (timer) return;
  const check = () => {
    const left = used + IDLE - Date.now();
    if (left > 0) { timer = setTimeout(check, left); timer.unref?.(); return; }
    timer = 0; bodies.clear(); heads.clear(); held = 0;
  };
  timer = setTimeout(check, IDLE); timer.unref?.();
}

/** { ids: Set of identifiers, calls: names followed by a bracket, in order of first appearance }. Shared; copy before changing. */
export function scan(text) {
  let s = bodies.get(text);
  if (s) return s;
  if (held > MOST) { bodies.clear(); held = 0; }
  touch();
  const ids = new Set(text.match(/[A-Za-z_]\w*/g) ?? []);
  const calls = new Set();
  const re = /\b([A-Za-z_]\w*)\s*\(/g;
  for (let m; (m = re.exec(text));) calls.add(m[1]);
  bodies.set(text, (s = { ids, calls: [...calls] }));
  held += text.length;
  return s;
}

/** The value `make(text)` gives, remembered. */
export function once(text, make) {
  let v = heads.get(text);
  if (v === undefined) { if (heads.size > 20000) heads.clear(); touch(); heads.set(text, (v = make(text))); }
  return v;
}

/** Index of the bracket closing the one at `at`, or -1. */
export function closing(t, at, open, shut) {
  let d = 0;
  for (let i = at; i < t.length; i++) { const c = t.charCodeAt(i); if (c === open) d++; else if (c === shut && !--d) return i; }
  return -1;
}
