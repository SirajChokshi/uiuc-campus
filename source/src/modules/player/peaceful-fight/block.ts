import { allows } from '../../../core/peaceful.ts';

export const fightsAllowed = () => allows('fight');

export const noOffer = (): (() => void) => () => {};

export const refuseStreet = { start: () => false };
