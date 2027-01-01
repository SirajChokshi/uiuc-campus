

export function* sliced(v: { pending: Generator<void> | null }, job: Generator<void>, wait?: () => boolean): Generator<void> {
  while (v.pending) {
    yield;
    if (wait?.()) continue;
    if (v.pending.next().done) v.pending = null;
  }
  yield* job;
}
