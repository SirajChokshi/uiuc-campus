
export const LINES = {
  headon: ['Coming down {r} straight at them!', 'I am on {r} heading right for them. Hold on to your coffee.', 'They have sat on {r} long enough. Meeting them head-on.', 'Rolling the wrong way up {r} to meet them.'],
  side: ['Cutting them off at {w}.', 'I will be waiting at {w}.', 'Moving to block them at {w}. Bring them to me.'],
  cover: ['I have {r} covered in case they turn.', 'Watching {r}. They will not slip out that way.', 'Taking up a spot on {r}, just in case.'],
  both: ['Units moving to cut them off at {w} and on {r}.', 'We are closing in at {w}. Another unit has {r}.'],
  dodged: ['They turned off early! I am stuck at {w}.', 'Missed them. They peeled off before {w}.', 'They must have heard us. They dodged {w}.'],
  met: ['Got them in front of me!', 'There they are. Right on cue.', 'Contact! I am on them now.'],
  round: ['They went around the roadblock!', 'They dodged our roadblock. All that work for nothing.'],
};
export type Call = keyof typeof LINES;

export class Calls {
  private n = 0;
  line(k: Call, w?: string, r?: string) {
    const list = LINES[k];
    return list[this.n++ % list.length].replace('{w}', w ?? 'the next junction').replace('{r}', r ?? 'the road ahead');
  }
}
