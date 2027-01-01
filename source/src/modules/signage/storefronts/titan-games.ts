
import type { Building } from '../../../core/data.ts';
import type { Wall } from '../layout.ts';

const ID = 'osm:way/546424245', NAME = 'Titan Games';

export function longestWall(b: Building, walls: Wall[]) {
  if (b.id !== ID) return;
  const holding = walls.filter((w) => w.nx < -0.9 && w.doors?.some((d) => d.e.name === NAME));
  const home = holding.reduce<Wall | undefined>((a, w) => (!a || w.len > a.len ? w : a), undefined);
  for (const w of holding) {
    if (w === home) continue;
    w.doors = w.doors!.filter((d) => d.e.name !== NAME);
    w.entrances = w.doors.map((d) => d.at);
    if (!w.doors.length) { w.doors = undefined; w.score -= 1.5; }
  }
}
