export interface Dense {
  near: number;
}

const HEAVY = 18000;

export function denseOf(two: boolean, lods: { level: number; triangles?: number }[] | undefined): Dense | undefined {
  const tris = lods?.find((l) => l.level === 0)?.triangles ?? 0;
  return two && tris > HEAVY && (lods?.length ?? 0) > 2 ? { near: 0.65 } : undefined;
}
