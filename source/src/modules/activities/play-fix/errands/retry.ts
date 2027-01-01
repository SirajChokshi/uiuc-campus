export function sameOnRetry<T>(plan: (n: number, rng: () => number) => T) {
  let first = '';
  return (n: number, rng: () => number): T => {
    if (n !== 0 && n !== 1) return plan(n, rng);
    const drawn = [rng(), rng()], mark = drawn.join();
    if (n === 0) first = mark;
    else if (mark === first) n = 0;
    return plan(n, () => drawn.shift() ?? rng());
  };
}
