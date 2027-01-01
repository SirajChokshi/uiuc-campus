import '../companions/shared.ts';
import { exposeCasey } from '../companions/casey.ts';
import { Approach } from '../njobs/handover.ts';
import { Person as ErrandPerson, Stage as ErrandStage } from '../packs/errands/stage.ts';
import { Person as OutingPerson } from '../packs/explore/outing.ts';
import { Figure } from '../packs/jobs/shift.ts';
import { Follower } from '../packs/story/driver.ts';
import { Person as StoryPerson } from '../packs/story/person.ts';
import { Round } from '../play-remix/fair/round.ts';
import { Rounds } from '../play-remix/medic/rounds.ts';
import { Body } from '../play-remix/repo/folk.ts';
import { Van } from '../play-remix/scenic/rival/van.ts';
import { guardOne } from './actors.ts';
import { keepAlone, type Alone } from './alone.ts';
import { guardErrand, guardFigure, guardOuting, guardRepo, guardStory } from './cast.ts';
import { wrap, type Loose } from './follow-rules.ts';
import { guardApproach, guardCars, guardErrandStage, guardFair, guardMedics, guardVan, settleOthers } from './others.ts';


function guardAll() {
  guardStory(StoryPerson.prototype);
  guardOuting(OutingPerson.prototype);
  guardErrand(ErrandPerson.prototype);
  guardRepo(Body.prototype);
  guardFigure(Figure.prototype);
  guardErrandStage(ErrandStage.prototype);
  guardCars(Follower.prototype);
  guardVan(Van.prototype);
  guardFair(Round.prototype);
  guardMedics(Rounds.prototype);
  guardApproach(Approach.prototype);
}

export function walkAlone(flow: Loose, d: Loose, b: Loose): Alone {
  exposeCasey(d);
  guardAll();
  const keep = () => wrap(d.ctx.services?.pedestrians, 'spawnActor', (f) => function (this: Loose, ...a: Loose[]) {
    const made = f().apply(this, a);
    if (made) guardOne(made);
    return made;
  });
  keep();
  return keepAlone(flow, d, b, () => { keep(); settleOthers(); });
}
