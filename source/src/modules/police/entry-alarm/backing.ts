import type { Vehicle } from '../../vehicles/api.ts';

let backing: Vehicle | null = null;

export const backingOut = (v: Vehicle) => backing === v;
export const setBacking = (v: Vehicle | null) => { backing = v; };
