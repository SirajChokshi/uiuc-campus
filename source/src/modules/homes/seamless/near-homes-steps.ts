export function atOnce<T>(steps: Generator<void, T>): T {
  for (;;) { const s = steps.next(); if (s.done) return s.value; }
}
