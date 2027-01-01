
interface Ride { size: { x: number; z: number }; kind: string }
export const isCar = <V extends Ride>(v: V | null | undefined): v is V => !!v && v.size.x > 1.2 && v.size.z > 2.8 && v.kind !== 'bus';

export const needsCar = (riding: Ride | null | undefined) => !isCar(riding);

export const carCall = (lent: boolean) => (lent ? 'Get in Dez’s loaner (F)' : 'Get back in your car (F)');

export const handedIn = (gap: number, speed: number, reach = 11) => gap < reach && Math.abs(speed) < 4;

export function searchFromCar(tale: string) {
  if (tale === 'forgot') return 'Press the fob [E] and follow the honk, or get out [F] to ask around';
  if (tale === 'trail') return 'Drive over the dropped pages, or press the fob [E]';
  return 'Press the fob [E] and follow the honk';
}

export const stopNote = (friend: string, wait: number) => `${friend}: ${wait > 3 ? 'short detour, slow' : 'longer detour, quick'}`;

export const chosen = (left: number, was: number) => (left < 70 && (was >= 90 || was - left > Math.min(20, was * 0.4))) || (was - left > 45 && left < was * 0.6);

export const afootAtStop = (carGap: number, carSpeed: number, meGap: number, reach = 13) => carGap < reach + 5 && Math.abs(carSpeed) < 1 && meGap < reach + 5;
