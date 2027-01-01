import { allows } from '../../../core/peaceful.ts';

export const coverTheftOff = () => !allows('theft');

export const coverRobbed = (v: { driver: string }) => v.driver === 'player' && allows('theft');

export const coverTumbleOff = () => !allows('harm');
