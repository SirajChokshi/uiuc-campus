
export type Known = [x: number, z: number, y: number];

export interface Choice {
  y: number;
  doors: Known[];
}

export const TABLE: Record<string, Choice> = {
  'osm:way/104433868': { y: 8.298, doors: [[-380.6, 631.2, 8.298], [-411.6, 614.7, 8.281], [-411.5, 631.1, 8.288], [-421.5, 616.7, 7.971], [-380.8, 614.8, 7.954], [-327.0, 622.2, 7.846], [-380.4, 604.4, 7.5], [-364.8, 595.6, 7.482]] },
  'osm:way/151319707': { y: 8.874, doors: [[566.5, 812.6, 7.238], [596.7, 812.2, 7.3], [569.2, 855.0, 8.874]] },
  'osm:way/618401365': { y: -0.547, doors: [[-322.8, -299.4, -0.577], [-316.0, -299.4, -0.547], [-310.2, -299.5, -0.473]] },
  'osm:relation/14778858': { y: -0.297, doors: [[-783.6, -313.3, 0.415], [-759.5, -313.6, 0.277], [-725.4, -358.8, -0.297]] },
  'osm:way/142439017': { y: -0.907, doors: [[382.0, -402.8, -1.223], [382.0, -369.2, -0.907]] },
  'osm:way/900185290': { y: 3.671, doors: [[-229.1, -64.1, 3.671], [-244.2, -63.8, 3.831]] },
  'osm:way/265508793': { y: 0.324, doors: [[-198.9, -301.4, 0.324]] },
  'osm:way/908468498': { y: 4.3, doors: [[-551.7, -37.6, 4.3]] },
  'osm:way/265508791': { y: 0.316, doors: [[-185.7, -301.5, 0.316]] },
  'osm:way/556585156': { y: -0.893, doors: [[-526.5, -317.4, -0.893]] },
};

export function knownAt(doors: readonly Known[], at: readonly [number, number]): Known | undefined {
  let best: Known | undefined, least = 0.3;
  for (const d of doors) { const g = Math.hypot(d[0] - at[0], d[1] - at[1]); if (g < least) { least = g; best = d; } }
  return best;
}
