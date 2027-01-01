import { gridEngines } from '../nfurn/rivals.ts';
import type { Part, Stage } from './stage.ts';
import { ignition } from '../ncol1/ignition.ts';
import { mountView } from '../nroad/mount.ts';
import { cycles } from '../nport2/cycle.ts';
import { passenger } from '../nstuck/passenger.ts';
import { phoneSounds } from '../phone-sound/part.ts';

export const MORE: ((s: Stage) => Part | null)[] = [gridEngines, ignition, mountView, cycles, passenger, phoneSounds];
