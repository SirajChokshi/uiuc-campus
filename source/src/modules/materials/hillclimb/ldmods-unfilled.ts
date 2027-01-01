export const unfilled = new WeakSet<object>();
export const isUnfilled = (img: object) => unfilled.has(img);
