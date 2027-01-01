
type Any = any;

export const host: {
  device?: () => Promise<Any | null>;
  shareSkins?: boolean;
} = {};

export function offerAhead(_host?: unknown) {}
