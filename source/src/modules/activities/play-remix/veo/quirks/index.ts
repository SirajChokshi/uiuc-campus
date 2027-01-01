import type { Slice } from '../api.ts';
import { basket, promo, stuckbell } from './care.ts';
import { battery, hotmotor, surge } from './motor.ts';

export const QUIRKS: Slice = [hotmotor, stuckbell, battery, surge, promo, basket];
