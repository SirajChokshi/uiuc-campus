import type { Building, Entrance, Polygon, XZ } from '../../../core/data.ts';
import type { InteriorLayout, InteriorOpening, InteriorRoom } from '../api.ts';

const BUILDING = 'osm:way/621872387';
const TACO_BELL = 'int_taco_bell', PRINT_SHOP = 'int_underground_printing';

const box = (x0: number, z0: number, x1: number, z1: number): Polygon => [[[x0, z0], [x0, z1], [x1, z1], [x1, z0]]];
const door = (at: XZ, yaw: number, a: string, b: string, width = 1.2, kind: InteriorOpening['kind'] = 'door'): InteriorOpening => ({ at, yaw, width, kind, between: [a, b] });
const exit = (at: XZ, width: number): InteriorOpening => ({ at, yaw: -3.13, width, kind: 'exit' });
const pane = (x: number, width: number): InteriorOpening => ({ at: [x, -319.3], yaw: -3.13, width, kind: 'window' });

const near = (e: Entrance, x: number, z: number) => Math.hypot(e.at[0] - x, e.at[1] - z) < 4;

export function separateLobby(L: InteriorLayout, b: Building, ents: Entrance[], hosted: (id: string) => boolean): Entrance[] {
  if (b.id !== BUILDING || !hosted(TACO_BELL)) return ents;
  const f = L.floors.find((q) => q.level === 0);
  const shop = f?.rooms.find((r) => r.id === '0.2' && r.tenant === 'underground-printing');
  const core = ['0.5', '0.7'].map((id) => f?.rooms.find((r) => r.id === id));
  if (!f || !shop || !core[0] || !core[1] || !f.rooms.some((r) => r.id === '0.3' && r.tenant === 'taco-bell')) return ents;
  const front = ents.find((e) => e.main && near(e, -362.7, -321.5)), side = ents.find((e) => !e.main && near(e, -366, -319.4));
  if (!front || !side) return ents;

  const keepShop = !hosted(PRINT_SHOP);
  const rooms: InteriorRoom[] = [
    { id: '0.4', name: 'Apartment lobby', kind: 'lobby', finish: 'lobby', furnishings: [{ item: 'mailboxes' }],
      polygon: [[[-364.5, -319.3], [-364.5, -328.3], [-362.2, -328.3], [-362.2, -331.3], [-365.2, -331.3], [-365.2, -340.3], [-359.6, -340.3], [-359.6, -326.3], [-361.3, -326.3], [-361.3, -319.3]]] },
    core[1], core[0],
    { id: '0.15', name: 'Mail room', kind: 'mailroom', finish: 'lobby', polygon: box(-359.6, -326.3, -355.6, -332.3) },
    { id: '0.16', name: 'Residents lounge', kind: 'lounge', finish: 'residential', polygon: box(-359.6, -332.3, -355.6, -340.3) },
  ];
  const openings: InteriorOpening[] = [
    exit([-362.9, -319.3], 1.8),
    pane(-362.9, 1.2),
    door([-362.2, -329.8], 1.57, '0.4', '0.7', 1.4),
    door([-363.2, -340.3], 0, '0.4', '0.5'),
    door([-359.6, -329.3], 1.57, '0.4', '0.15', 1.8, 'open'),
    door([-359.6, -336.3], 1.57, '0.4', '0.16', 1.8, 'open'),
  ];
  if (keepShop) {
    rooms.push({ ...shop, polygon: box(-370.7, -319.3, -365.5, -327.3) },
      { id: '0.13', kind: 'stockroom', use: 'Apparel order storage', tenant: shop.tenant, finish: 'service', polygon: box(-370.7, -327.3, -366.2, -331.3) });
    openings.push(exit([-366.4, -319.3], 1.4), pane(-369, 2.4), door([-368.4, -327.3], 0, '0.2', '0.13'));
  }
  f.rooms = rooms;
  f.openings = openings;
  f.links = (f.links ?? []).filter((l) => l.at[1] > -350);
  return keepShop ? [front, side] : [front];
}
