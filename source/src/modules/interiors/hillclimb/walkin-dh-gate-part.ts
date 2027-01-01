import { fittingOf } from '../hero-site.ts';
import type { Part, PartMaker } from './walkin-api.ts';
import { doorOf } from './walkin-cross-doors.ts';
import { solidOf } from './walkin-cross-parts.ts';
import { steps } from './walkin-dh.ts';
import { seated } from './walkin-dh-seat.ts';
import { stoopOf } from './walkin-dh-stoop.ts';
import { stairOn } from './walkin-dh-view.ts';
import { flights, stairs } from './walkin-dh-view-hook.ts';
import { entryOf, prepareOpening } from './walkin-leaf.ts';
import { shownBy } from './walkin-sill.ts';
import { surveyDoor } from './walkin-survey-doors.ts';
import { verdicts } from './walkin-survey-part.ts';

const make: PartMaker = () => {
  const part: Part & { doorheight: unknown } = { doorheight: { doorOf, entryOf, fittingOf, flights, prepareOpening, seated, shownBy, solidOf, stairOn, stairs, steps, stoopOf, surveyDoor, verdicts } };
  return part;
};
export default make;
