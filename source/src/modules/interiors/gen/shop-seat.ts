import type { Entrance, Polygon, XZ } from '../../../core/data.ts';
import type { InteriorFloor, InteriorLayout, InteriorOpening } from '../api.ts';
import { inPoly } from '../geom.ts';
import { suiteD } from '../storefronts/kung-fu-tea-2.ts';

const box = (x0: number, z0: number, x1: number, z1: number): Polygon => [[[x0, z0], [x1, z0], [x1, z1], [x0, z1]]];
const near = (a: XZ, b: XZ, r = 1) => Math.hypot(a[0] - b[0], a[1] - b[1]) < r;
const door = (at: XZ, yaw: number, a: string, b: string): InteriorOpening => ({ at, yaw, width: 1, kind: 'door', between: [a, b] });

function dean(f: InteriorFloor, ents: Entrance[]) {
  const at: XZ = [-262.04, -251.01];
  if (!ents.some((e) => e.name === 'Matcha En' && near(e.at, at))) return;
  const room = (id: string) => f.rooms.find((r) => r.id === id);
  const lobby = room('0.5'), cafe = room('0.6'), north = room('0.14'), south = room('0.15');
  if (!lobby || !cafe || !north || !south || cafe.tenant !== 'matcha-en' || !inPoly(lobby.polygon, -258, -251)) return;

  cafe.polygon = box(-262, -255.3, -248, -248.3);
  north.polygon = [[[-244, -252.3], [-248, -252.3], [-248, -255.3], [-262, -255.3], [-262, -263.3], [-252, -263.3], [-252, -264.3], [-244, -264.3]]];
  south.polygon = [[[-254, -238.3], [-254, -246.3], [-262, -246.3], [-262, -248.3], [-248, -248.3], [-248, -252.3], [-245, -252.3], [-245, -251.3], [-246, -251.3], [-246, -248.3], [-244, -248.3], [-244, -238.3]]];
  f.rooms = f.rooms.filter((r) => r !== lobby);
  f.openings = f.openings.filter((o) => !o.between?.includes('0.5') && !(o.kind === 'exit' && (near(o.at, [-262, -250.6]) || near(o.at, [-262.1, -259.2]))));
  f.openings.push(
    { at: [-262, -251], yaw: 1.57, width: 1.8, kind: 'exit' },
    door([-246, -249.8], 1.57, '0.15', '0.9'),
    door([-248, -253.8], 1.57, '0.6', '0.14'),
    door([-246.5, -252.3], 3.14, '0.15', '0.14'),
    door([-258, -246.3], 3.14, '0.15', '0.17'),
  );
}

const SEATS: Partial<Record<string, (f: InteriorFloor, ents: Entrance[]) => void>> = { 'osm:way/275389712': dean, 'osm:relation/19645296': (f) => suiteD(f) };

export function seatShop(L: InteriorLayout, id: string, ents: Entrance[], frontEnd?: (business: string) => number | undefined) {
  if (id === 'osm:relation/19645296') {
    const g = L.floors.find((q) => q.level === 0);
    if (g) suiteD(g, frontEnd?.('kung-fu-tea-2'));
    return;
  }
  const seat = SEATS[id], f = seat && L.floors.find((q) => q.level === 0);
  if (f) seat?.(f, ents);
}
