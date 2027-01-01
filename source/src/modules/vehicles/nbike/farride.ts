export const riderShare = (other: boolean, dist: number, used: number, budget: number) => (other && (dist >= 70 || used >= budget * 2) ? 0 : 1);
