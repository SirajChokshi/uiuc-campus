export interface RearWay {
  readonly half: number;
  readonly floor: number;
  readonly top: number;
  readonly z: number;
  readonly front: number;
  readonly step: { readonly y: number; readonly z: number } | null;
  readonly bench: { readonly x: number; readonly y: number; readonly z: number; readonly yaw: number };
}

export interface RearDoors {
  readonly way: RearWay | null;
  readonly known: boolean;
  readonly open: number;
  readonly shown: boolean;
  readonly usable: boolean;
  hold(open: boolean): void;
  slam(): void;
}
