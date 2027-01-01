export function headroom(floor: { floorY: number; rooms?: readonly { floorY?: number; height?: number }[] } | null | undefined): number {
  let top = -Infinity;
  for (const r of floor?.rooms ?? []) {
    const y = (Number.isFinite(r?.floorY) ? r.floorY! : floor!.floorY) + (r?.height ?? NaN);
    if (Number.isFinite(y) && y > top) top = y;
  }
  return top;
}
