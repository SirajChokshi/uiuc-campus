interface Rider { state: string; seats: number; escorting: number }

const holds = (p: Rider) => p.state === 'aboard' || p.state === 'boarding' || (p.state === 'waiting' && p.escorting > 0);

export function seatsFor(total: number, all: readonly Rider[], who?: Rider) {
  let n = total;
  for (const p of all) if (p !== who && holds(p)) n -= p.seats;
  return n;
}
