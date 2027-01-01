

export interface Orders {
  level: number;
  lull: number;
  fleeing: boolean;
  won: boolean;
  heat?: number;
  covered?(by: number): void;
}

export interface Ranked {
  squad?: Orders;
  left?: boolean;
}

export const leftBehind = (body: object | undefined) => !!(body as Ranked | undefined)?.left;

export const ordersOf = (body: object | undefined): Orders | undefined => (body as Ranked | undefined)?.squad;
