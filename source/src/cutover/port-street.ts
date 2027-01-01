import { keepsRoot } from '../core/hillclimb/walkin-street-hooks.ts';
import { outlook } from '../core/outlook.ts';
import type { Any } from './api.ts';
import { street } from './doorprep-street.ts';

export const drawsStreet = () => !outlook.thin || !!outlook.life || keepsRoot('vehicles') || street.keep?.() === true;

export function countedCars(): ((car: Any) => boolean) | null {
  const cars = street.cars, life = outlook.thin ? outlook.life : null;
  if (!cars && !life) return null;
  return (car) => (!life || life.draws(car)) && (!cars || cars(car.position.x, car.position.y, car.position.z, car));
}

Object.defineProperty(street, 'allowed', { get: drawsStreet, enumerable: true, configurable: true });
