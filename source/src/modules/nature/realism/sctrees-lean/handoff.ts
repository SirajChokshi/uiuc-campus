
interface Filled { count: number; data?: Float32Array; stride?: number; mesh: { renderOrder?: number }; commit(): void; load?(src: Float32Array, n: number): void }

export function handOver(from: Filled[], to: Filled[]) {
  if (from.length !== to.length || from.some((b, i) => !b.data || !to[i].load || b.stride !== to[i].stride)) return false;
  from.forEach((b, i) => {
    const o = to[i];
    o.mesh.renderOrder = b.mesh.renderOrder;
    if (b.count) o.load!(b.data!, b.count); else { o.count = 0; o.commit(); }
  });
  return true;
}
