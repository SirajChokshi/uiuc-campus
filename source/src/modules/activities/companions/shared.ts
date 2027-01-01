import { Person, Stage } from '../packs/encounters/stage.ts';
import { Body } from '../play-remix/repo/folk.ts';
import { watchEncounters } from './encounters.ts';
import { watchPickups } from './pickup.ts';

watchEncounters(Stage.prototype, Person.prototype);
watchPickups(Body.prototype);
