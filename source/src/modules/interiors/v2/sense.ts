import type { Pass } from './pass.ts';
import { drawLessons, fixScreens } from './sense-boards.ts';
import { fixContents } from './sense-contents.ts';
import { fixRooms } from './sense-rooms.ts';
import { senseOf } from './sense-type.ts';

export const pass: Pass = {
  layout(s) { s.use = senseOf(s).use; },
  plan: fixRooms,
  furnish: (f, laid) => fixScreens(f, fixContents(f, laid)),
  draw: drawLessons,
};
