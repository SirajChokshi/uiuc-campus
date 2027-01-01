type Box = [number, number, number, number];
interface Area { play: Box; detail?: Box; gameplay?: Box; hold?: Box; far?: number }

export function edged<T extends Area | null>(d: T): T {
  if (!d?.hold || d.far !== 0) return d;
  const b = d.detail ?? d.play;
  const fit = (h: Box): Box => [Math.max(h[0], b[0]), Math.max(h[1], b[1]), Math.min(h[2], b[2]), Math.min(h[3], b[3])];
  return { ...d, hold: fit(d.hold), ...(d.gameplay && { gameplay: fit(d.gameplay) }) };
}
