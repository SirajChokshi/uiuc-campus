
export interface StandIn {
  home: object;
  root: object;
  model: object;
  going(): boolean;
}

export const aheadOfTrip: {
  inside?: (job: object, going: () => boolean) => Promise<void>;
  outside?: (s: StandIn) => void;
} = {};

export const aheadStats = { homes: 0, madeMs: 0, insideMs: 0, outsideMs: 0, built: 0, compiled: 0 };
