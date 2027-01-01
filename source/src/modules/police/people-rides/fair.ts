
export const FAIR = { aim: 1.35, least: 1.05, floor: 0.9 };

export const timeTo = (al: number, speed: number) => (al - 1) / Math.max(speed, 0.1);

export function opening(al: number, speed: number): 'go' | 'wait' | 'late' {
  const t = timeTo(al, speed);
  return t > FAIR.aim ? 'wait' : t >= FAIR.least ? 'go' : 'late';
}

export const warned = (wind: number) => wind >= FAIR.floor;
