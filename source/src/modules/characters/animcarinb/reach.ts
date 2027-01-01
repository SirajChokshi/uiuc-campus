export function withinReach(seat: number, y: number, lift: number, climbing: boolean) {
  const off = y + lift - seat;
  return Math.abs(off) < 0.7 || (climbing && off < 0 && y > -0.7);
}
