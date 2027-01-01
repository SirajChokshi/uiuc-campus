
export interface Entry {
  levels: Record<number, number>;
  was: number;
  lift: number | null; origin: [number, number, number]; stack: [level: number, y: number][]; exits: number;
}

export const TABLE: Record<string, Entry> = {
  int_hub: { levels: { 0: 0.5, 12: 0 }, was: 0, lift: 0, origin: [-226, 3.3, -90], stack: [[0, 0], [12, 39.6]], exits: 1 },
};
