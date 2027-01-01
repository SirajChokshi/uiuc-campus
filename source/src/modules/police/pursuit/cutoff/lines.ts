
export const LINES = {
  headon: ['Coming down {r} straight at {him}!', 'I am on {r} heading right for {him}. Hold on to your coffee.', '{She} has sat on {r} long enough. Meeting {him} head-on.', 'Rolling the wrong way up {r} to meet {him}.'],
  side: ['Cutting {him} off at {w}.', 'I will be waiting at {w}.', 'Moving to block {him} at {w}. Bring {him} to me.'],
  cover: ['I have {r} covered in case {she} turns.', 'Watching {r}. {She} will not slip out that way.', 'Taking up a spot on {r}, just in case.'],
  both: ['Units moving to cut {him} off at {w} and on {r}.', 'We are closing in at {w}. Another unit has {r}.'],
  dodged: ['{She} turned off early! I am stuck at {w}.', 'Missed {him}. {She} peeled off before {w}.', '{She} must have heard us. {She} dodged {w}.'],
  met: ['Got {him} in front of me!', 'There {she} is. Right on cue.', 'Contact! I am on {him} now.'],
  round: ['{She} went around the roadblock!', '{She} dodged our roadblock. All that work for nothing.'],
};
export type Call = keyof typeof LINES;

export class Calls {
  private n = 0;
  line(k: Call, w?: string, r?: string) {
    const list = LINES[k];
    return list[this.n++ % list.length].replace('{w}', w ?? 'the next junction').replace('{r}', r ?? 'the road ahead');
  }
}
