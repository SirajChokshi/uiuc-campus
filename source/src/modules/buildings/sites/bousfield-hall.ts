import type { Site } from './_api.ts';
import { collideShelters, drawShelters } from './_bousfield-hall-shelters.ts';

export default {
  id: 'osm:way/265723529',
  keepCorrections: true,
  draw: (k) => { if (k.index === 0) drawShelters(k); },
  collide: (k) => { if (k.index === 0) collideShelters(k); },
} satisfies Site;
