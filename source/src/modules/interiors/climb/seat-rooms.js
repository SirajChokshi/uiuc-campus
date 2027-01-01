
const RAISED = /^(stage|platform|podium|stairs?|stairwell|staircase|steps|ramp|elevator|lift|amphi\w*|tiers?|terrace|bleachers?|grandstand|risers?|seating\w*)$/i;
const WALKED = /(^|[^a-z])(stages?|podiums?|bleachers?|grandstands?|risers?|seating|bleacher)([^a-z]|$)/i;
const SHAFT = /(^|[^a-z])(stair(s|case|way|well)?|elevators?|lifts?|ramps?|steps)( to .*)?$/i;
const BESIDE = /(^|[^a-z])(lobby|lobbies|hall|vestibule|entry|entrance|lounge|corridor|passage|waiting|foyer|landing|bar|studio|pods|commons|cafe|reading|study|area)([^a-z]|$)/i;

const DINING = /cafe|dining|restaurant|lounge|bar|coffee/i;

export const showcase = (spec) => /^int_sc_/.test(spec.id ?? '');

export function flatRoom(name = '', kind = '') {
  if (RAISED.test(kind) || WALKED.test(kind)) return false;
  const beside = BESIDE.test(`${name} ${kind}`);
  const said = DINING.test(kind) ? name.replace(/seating/gi, '') : name;
  if (WALKED.test(said) && !/sound stage|stage \d+ bar/i.test(said)) return false;
  return beside || !SHAFT.test(name.trim());
}
