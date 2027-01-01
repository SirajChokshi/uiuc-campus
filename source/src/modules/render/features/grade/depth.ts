

export const depthOn = (spec: string | null | undefined) => !/^(off|0)$/.test(spec ?? '');

export const DEPTH = {
  lean: 2,
  under: 0.45,
  floor: -2.5,
  spread: 2,
  share: 0.8,
  most: 0.85,
  pivot: 0.6,
  own: 0.45,
  below: 0.2,
  spare: [-2.8, -1.2] as [number, number],
  spareLeft: 0.25,
  firm: 0.2,
  firmMost: 0.3,
  firmUp: 0.35,
  crisp: 1.1,
  crispMost: 0.55,
  edge: 1.2,
  crispDown: 0.6,
  pale: [0.8, 2] as [number, number],
  paleEarly: 0.6,
  floors: 0.7,
  soffit: 0.6,
  deepest: 0.9,
  night: 0.6,
  wide: 1.7,
  broad: 0.45,
  faint: 0.12,
  hold: 1.3,
  holdShare: 0.5,
  holdMost: 0.7,
  holdOwn: 0.3,
  levels: [-1.8, -0.3, 1.2] as [number, number, number],
  plain: [0.25, 0.5] as [number, number],
  plainStep: [0.9, 1.5] as [number, number],
  plainToe: 0.3,
  dim: [0.8, 2.2] as [number, number],
  dimLeft: 0.4,
  people: 0.2,
  rate: 1.2,
};

const ease = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const cap = (v: number, most: number) => v / Math.sqrt((v / most) ** 2 + 1);

export const floorOf = (mid: number) => Math.min(DEPTH.floor, mid - DEPTH.spread);

export const toeOf = (low: number, mid: number) => Math.min(DEPTH.most, Math.max(0, low - floorOf(mid)) * DEPTH.share);

export function depthShift(l: number, a: number, toe: number, mid: number, around = a, plain = 0, person = 0, up = 0) {
  const D = DEPTH, low = Math.min(floorOf(mid) + toe / D.share, mid + D.pivot - 1), x = a + (l - a) * D.own;
  const dim = ease(D.dim[0], D.dim[1], mid - a), floor = ease(0.7, 0.9, up), soffit = ease(0.3, 0.7, -up);
  const down = toe * (1 - ease(low, mid + D.pivot, x)) * (D.below + (1 - D.below) * ease(low - 1.8, low - 0.2, x)) * (1 - (1 - D.dimLeft) * dim) * (1 - (1 - D.plainToe) * plain) * (1 - (1 - D.soffit) * soffit);
  const d = l - (a + (around - a) * D.broad), d2 = d * d;
  const spare = (D.spareLeft + (1 - D.spareLeft) * ease(D.spare[0], D.spare[1], l)) * (1 - 0.5 * dim), lift = 1 - ease(D.pale[0], D.pale[1], l + D.paleEarly * (toe / D.most));
  const crisp = cap(d * D.crisp * (d2 / (d2 + D.faint * D.faint)), D.crispMost) / (1 + (d / D.edge) ** 4) * (d < 0 ? spare * (1 - (1 - D.crispDown) * (toe / D.most)) : lift) * (1 - (1 - D.floors) * floor);
  const firm = cap((x - mid) * D.firm * (x > mid ? D.firmUp : 1), D.firmMost) * (x < mid ? spare : lift);
  const hold = cap(Math.max(a + (l - a) * D.holdOwn + firm - D.hold, 0) * D.holdShare, D.holdMost);
  const shaped = (crisp + firm) * (1 - plain) - hold - down, eased = shaped < 0 ? cap(shaped, D.deepest) : shaped;
  return person > 0 ? Math.max(eased, 0) * D.people : eased;
}
