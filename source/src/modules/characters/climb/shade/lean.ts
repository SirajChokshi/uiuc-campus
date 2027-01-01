
const offBody = new WeakSet<object>(), graphs = new WeakSet<object>();
let building = false;

export function leaveBody(carry: object | undefined) { if (carry) offBody.add(carry); }

export function openLean(carry: object | undefined) { building = !!carry && offBody.has(carry); }
export function keepLean(carry: object | undefined, at: object | undefined) {
  if (carry && at && offBody.has(carry)) graphs.add(at);
  building = false;
}
export function resumeLean(at: object) { building = graphs.has(at); }
export function closeLean() { building = false; }

export const leftOut = (lane: { bodyOnly?: boolean }) => building && lane.bodyOnly === true;
