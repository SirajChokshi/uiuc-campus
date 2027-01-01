import { borrowing } from '../peaceful-borrow/borrow.ts';

const RIDE = '(?:car|cars|ride|vehicle|bike|scooter|truck|van|bus|wheels|cruiser|suv|cab|taxi|pickup|sedan)';
const REFUSAL = new RegExp(String.raw`\b(?:not yours|(?:isn|aren)[’']t yours|belongs to someone|(?:someone|somebody) else[’']s ${RIDE}|is locked|can(?:no|[’']?t) (?:drive|ride|take|enter|use) (?:this|that)|no keys|off[ -]limits|only drive your own|drive only your own|your own car only)\b`, 'i');
const PENALTY = /\b(?:fined|a fine|penalt(?:y|ies)|ticketed|citation|impound\w*|wanted level|stole[n]?|stealing|theft|thief|thieves|crime|joyrid\w*|carjack\w*|hot ?car|car alarm|alarm (?:went off|tripped|triggered)|suspicio\w*|suspicious|reported|witness\w*|called the (?:police|cops))\b/i;
const OWNER = new RegExp(String.raw`\b(?:(?:get|stay|step|back) (?:out of|away from|off) (?:my|that|the) ${RIDE}|(?:hey|hands off|give me back|bring back|that[’']s)[!,. ]+(?:that[’']s |it[’']s )?my ${RIDE}|my ${RIDE}!|give (?:it|my ${RIDE}) back|hands off|stop (?:that|the) ${RIDE}|who (?:took|is in|said you could)|where (?:are you going|do you think you[’']re going) with my|calling the (?:police|cops)|call the (?:police|cops)|what are you doing (?:in|with) my)\b|!?\bmy ${RIDE}!`, 'i');
const ALWAYS = new RegExp(String.raw`\b(?:car alarm|alarm (?:went off|tripped|triggered)|(?:stole|stolen|stealing|took) (?:a |the |my |his |her |that )?${RIDE}|(?:car|bike|scooter|vehicle) theft|joyrid\w*|carjack\w*|only drive your own|drive only your own)\b`, 'i');
const PLAY = /\b(?:penalty (?:kick|shot|shootout|area|box)|free kick|citation needed|true crime|crime (?:novel|fiction)|steal (?:the show|a base|a glance)|stole the show|fire alarm|alarm clock|smoke alarm)\b/i;

const RECOVER = /\b(?:recover|return|find|rescue|report|clean up) (?:the |a |your )?stolen\b/i;
export function borrowBlame(text: string | null | undefined, near: boolean) {
  if (!text || !borrowing() || PLAY.test(text) || RECOVER.test(text)) return false;
  return ALWAYS.test(text) || (near && (REFUSAL.test(text) || PENALTY.test(text) || OWNER.test(text)));
}

const CHARGE = /\b(?:fines?|fined|penalt(?:y|ies)|ticket(?:ed)?|citation|impound\w*|tow(?:ed|ing)?|bail|busted|stolen|steal\w*|theft|thief|joyrid\w*|carjack\w*|crime|damages?|compensation|borrow\w*|ransom|restitution|owner|alarm|vandal\w*)\b/i;
const BOUGHT = /\b(?:concert|movie|cinema|bus|train|game|event|lottery|raffle|show|book|library|veo|rental|refund)\b/i;
export const borrowCharge = (reason: string, near: boolean) => borrowing() && near && CHARGE.test(reason.replace(/[_.-]/g, ' ')) && !BOUGHT.test(reason);

const ALARM = /(?:^|[-_:])(?:(?:car|bike|vehicle|scooter|auto|burglar|security|theft)[ _-]?alarm\w*|alarm[ _-]?(?:car|bike|vehicle)\w*|caralarm|theft|breakin|break[ _-]?in|hotwire|lockpick|carjack\w*|window[ _-]?smash|owner[ _-]?angry|suspicion|suspicious|witness)(?:$|[-_:0-9])/i;
export const borrowAlarm = (name: string) => borrowing() && ALARM.test(name);
