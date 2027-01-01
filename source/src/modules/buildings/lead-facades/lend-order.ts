

export function lendWhenReady(lend: () => void) {
  try { lend(); } catch (err) {
    if (!(err instanceof ReferenceError)) throw err;
    queueMicrotask(lend);
  }
}
