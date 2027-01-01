
export const START_OPENING = 'Start: Welcome to campus';
export const RESUME_OPENING = 'Resume: Welcome to campus';

export const asksOpening = (q: URLSearchParams) => q.has('intro');

export const opening = { saved: (): boolean => false };
