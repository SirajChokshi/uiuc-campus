const FESTIVE = /(^|_)race$|^intro$|time_trial|parade|stunt|drumline|club_fair|field_goals|stoplight|friendly_sprint|skate_session/;

export const festive = (kind: string | undefined) => !kind || FESTIVE.test(kind);

let trailing = false;
export function finished(note: string) { trailing = /Finished ([4-9]|\d\d)/.test(note); }
export const cheers = (kind: string | undefined) => festive(kind) && !trailing;
