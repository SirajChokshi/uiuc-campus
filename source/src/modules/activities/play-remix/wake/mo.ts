import { speakOf } from '../persona.ts';
import { extra } from '../story-cast.ts';

export const MO = extra('Mo', 4470, 'driver', 'male');
export const ofMo = (text: string) => speakOf(text, MO.gender);
