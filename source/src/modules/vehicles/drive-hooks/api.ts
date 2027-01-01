type Spot = readonly [number, number];

export type WorldArea = { at: Spot; r: number } | { path: readonly Spot[]; r: number };
export type Release = () => void;
