import { borrowed, borrowing } from '../../../core/peaceful-borrow/borrow.ts';

export const coverLetsBe = (v: object) => borrowing() && borrowed(v);
