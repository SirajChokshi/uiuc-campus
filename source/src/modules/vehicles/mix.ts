export interface Draw<T> { item: T; share: number }

export function sampleFleet<T>(items: readonly T[], weights: readonly number[], n: number, turn: number): Draw<T>[] {
  const order = items.map((_, i) => i).sort((a, b) => weights[b] - weights[a]);
  const take = (i: number): Draw<T> => ({ item: items[i], share: weights[i] });
  if (items.length <= n) return order.map(take);
  const out: Draw<T>[] = [];
  let left = weights.reduce((a, b) => a + b, 0), slots = n, k = 0;
  while (slots > 0 && (weights[order[k]] / left) * slots >= 1) { out.push(take(order[k])); left -= weights[order[k++]]; slots--; }
  if (!slots) return out;
  const step = left / slots, at = ((turn + 1) * 0.618034) % 1, rest = order.slice(k);
  let sum = 0, j = 0;
  rest.forEach((i, m) => {
    sum += weights[i];
    if (j < slots && ((j + at) * step < sum || m === rest.length - 1)) { out.push(take(i)); j++; }
  });
  return out;
}

export function drawShare<D extends { share: number }>(list: readonly D[], r: number): D {
  let x = r * list.reduce((a, d) => a + d.share, 0);
  for (const d of list) if ((x -= d.share) < 0) return d;
  return list[list.length - 1];
}
