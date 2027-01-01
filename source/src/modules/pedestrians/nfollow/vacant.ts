import type { Vehicle } from '../../vehicles/api.ts';

export const vacant = (v: Vehicle) => v.driver === 'ai' && !!v.unoccupied;

export function man(v: Vehicle, climbing: boolean) { if (!(climbing && vacant(v))) v.unoccupied = false; }
