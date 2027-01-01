type Any = any;

export interface IndoorView { state: Any; lights: Any; lamps: Any[]; clip: Any }

export const indoorView: {
  view?: (r: Any) => IndoorView | null | undefined;
  noting?: (on: boolean, kind?: 'authored' | 'generated') => void;
  near?: () => boolean;
  shadows?: () => boolean | undefined;
  people?: () => Any[];
  door?: (near: boolean, kind?: 'authored' | 'generated') => void;
  arrive?: () => Promise<void> | undefined;
} = {};

export const latecomers: { held?: (o: Any) => boolean } = {};
