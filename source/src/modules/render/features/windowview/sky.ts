
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export const SKY = { cloud: 0.5, gloom: 1.3, evening: 1.3, dusk: 2.8 };

export const byDusk = (y: number) => smooth(-0.13, -0.03, y);

export function dimming(y: number, p: { cover: number; gloom: number }, k = 1) {
  const cloud = smooth(0.5, 1, p.cover), gloom = Math.min(1, Math.max(0, p.gloom));
  return 0 - k * (SKY.cloud * cloud + SKY.gloom * gloom + SKY.evening * smooth(0.35, 0.05, y) + SKY.dusk * smooth(0.08, -0.1, y));
}
