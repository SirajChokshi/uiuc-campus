export interface BenchesService {
  readonly seated: boolean;
  readonly seat?: { readonly x: number; readonly y: number; readonly z: number } | null;
}

declare module '../../core/types.ts' {
  interface Services { benches: BenchesService; }
}
