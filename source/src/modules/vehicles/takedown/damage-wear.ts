const worn = new WeakMap<object, number>();

export const wornTo = (v: object) => worn.get(v) ?? Infinity;
export const keepWear = (v: object, health: number) => { worn.set(v, health); };
export const forgetWear = (v: object) => { worn.delete(v); };
