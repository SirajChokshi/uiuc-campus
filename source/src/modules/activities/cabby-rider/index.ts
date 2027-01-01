import type { MakePassengers } from '../cabby-core/parts.ts';
import { Party as Riders } from './party.ts';
import { calmParty } from '../peaceful-cabby/party.ts';

const Party = calmParty(Riders);

export const createPassengers: MakePassengers = (h, cast, at, yaw) => new Party(h, cast, at, yaw);
