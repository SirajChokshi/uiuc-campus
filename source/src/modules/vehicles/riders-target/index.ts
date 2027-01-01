import { addRiderTicker } from '../riders-shared/punch.ts';
import { RiderOffers } from './offers.ts';

export const riderOffers = new RiderOffers();
addRiderTicker(riderOffers.step);
