export interface LayerDef {
  id: string;
  scans?: string[];
  key: string;
  tile?: number;
  color?: number;
  rough?: number;
  metal?: number;
  recolor?: number;
  contrast?: number;
  vary?: number;
  loose?: boolean;
  age?: 'grime' | 'rust' | 'none';
  glow?: 1 | 2;
  bump?: number;
}
