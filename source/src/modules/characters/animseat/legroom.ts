interface Spot { readonly index: number; readonly yaw: number; readonly at: Readonly<{ x: number; y: number; z: number }> }

const RAISED = 0.2, PITCH = 1.6;

export function withLegroom<S extends Spot>(seats: readonly S[], least = 6): readonly S[] {
  let low = Infinity;
  for (const s of seats) if (s.index > 0 && s.at.y < low) low = s.at.y;
  const deck = seats.filter((s) => s.index > 0 && s.at.y < low + RAISED);
  const behind = (s: S) => deck.some((t) => !t.yaw && Math.abs(t.at.x - s.at.x) < 0.3 && s.at.z - t.at.z > 0.4 && s.at.z - t.at.z < PITCH);
  const roomy = deck.filter((s) => s.yaw || behind(s));
  return roomy.length >= least ? roomy : deck.length >= least ? deck : seats;
}
