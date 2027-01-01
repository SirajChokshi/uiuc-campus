import type { Any } from './api.ts';



export interface Chosen {
  p: Any;
  chars: number;
  order: number;
  kind?: 'authored' | 'generated';
}

export interface Enclosed {
  lights: Any;
  takes(m: Any): boolean;
}

export interface InbindApi {
  readonly ready: boolean;
  readonly rooms: boolean;
  readonly hero: object | null;
  chosen(order?: number, hero?: object | null): Chosen[];
  owed(p: Any): Chosen | null;
  owedBy(gpu: GPURenderPipeline): Chosen | null;
  pipelines(m: Any, generated?: boolean): Any[];
  enclose(second: Enclosed): boolean;
  readonly encloses: boolean;
  spare(): number;
}
