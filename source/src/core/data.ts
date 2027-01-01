

export type XZ = [x: number, z: number];
export type Polygon = XZ[][];

export interface Provenance {
  status: 'verified' | 'inferred' | 'fixture';
  sources: string[];
  inferred?: string[];
  overridden?: string[];
}

export interface Frame {
  origin: { lat: number; lon: number; elevation_m: number };
  projection: { meters_per_degree_lon: number; meters_per_degree_lat: number };
}

export interface Bounds { minX: number; minZ: number; maxX: number; maxZ: number }

export interface TerrainGrid {
  minX: number; minZ: number; cell: number; cols: number; rows: number;
  heights: number[];
  provenance?: Provenance;
}

export type RoadKind = 'primary' | 'secondary' | 'tertiary' | 'residential' | 'service' | 'busway' | 'cycleway' | 'footway' | 'path' | 'steps' | 'rail';

export interface Road {
  id: string;
  name?: string;
  kind: RoadKind;
  points: XZ[];
  width: number;
  lanes: number;
  oneway: boolean;
  speedLimit: number;
  sidewalk?: 'both' | 'left' | 'right' | 'none';
  bikeLane?: boolean;
  bridge?: boolean;
  tunnel?: boolean;
  layer?: number;
  surface?: string;
  from?: string;
  to?: string;
  tags?: Record<string, string>;
}

export type AreaKind = 'grass' | 'park' | 'wood' | 'water' | 'parking' | 'plaza' | 'pitch' | 'track' | 'sand' | 'field' | 'garden' | 'construction' | 'other';
export interface Area { id: string; kind: AreaKind; name?: string; polygon: Polygon; sport?: string; tags?: Record<string, string>; landmark?: string }

export interface Prop {
  id: string;
  kind: string;
  at: XZ;
  yaw?: number;
  points?: XZ[];
  height?: number;
  radius?: number;
  name?: string;
  tags?: Record<string, string>;
  landmark?: string;
}

export interface Facade {
  material: string;
  color?: string;
  trimMaterial?: string;
  trimColor?: string;
  siteMaterials?: { material: string; color?: string }[];
  windowStyle?: string;
  windowWidth?: number;
  windowHeight?: number;
  bayWidth?: number;
  sillHeight?: number;
  glazing?: number;
  features?: string[];
  frameColor?: string;
  glassColor?: string;
  windowsAboveCover?: boolean;
  sides?: Record<string, Partial<Facade>>;
  ground?: Partial<Facade>;
  top?: Partial<Facade>;
  floors?: number;
  accent?: { material: string; color?: string; share: number };
  groupSize?: number;
  bays?: number;
  muntins?: [cols: number, rows: number];
  widthIsGroup?: boolean;
  surround?: string[];
  shutterColor?: string;
  awningColor?: string;
  spandrelColor?: string;
  recessDepth?: number;
  recessSplay?: number;
  slabBand?: { thickness?: number; depth?: number; material?: string; color?: string };
  plinth?: { material?: string; color?: string; height?: number };
}

export interface BuildingPart {
  polygon: Polygon;
  minHeight: number;
  height: number;
  roof?: Roof;
  facade?: Partial<Facade>;
  kind?: string;
  levels?: number;
  curved?: boolean;
}

export interface Roof {
  shape: 'flat' | 'gabled' | 'hipped' | 'pyramidal' | 'dome' | 'mansard' | 'skillion' | 'round' | 'other';
  height?: number;
  material?: string;
  color?: string;
  yaw?: number;
  parapet?: number;
  overhang?: number;
  variant?: 'cross_gabled' | 'gambrel' | 'half_hipped' | 'conical' | 'sawtooth';
  slopeYaw?: number;
  ridge?: number;
  eaves?: { depth?: number; thickness?: number; material?: string; color?: string; undersideColor?: string; sides?: string[] };
  elements?: { kind: string; count?: number; at?: XZ }[];
  skirt?: { depth?: number; height?: number; material?: string; color?: string; sides?: string[]; raised?: boolean };
  deck?: { material?: string; color?: string };
}

export interface Entrance { at: XZ;   yaw: number; main?: boolean; name?: string; kind?: string;   treatment?: string; width?: number; steps?: number;   inferred?: boolean; height?: number; door?: 'glass' | 'glazed_wood' | 'wood' | 'metal' | 'overhead'; doorColor?: string;   fullView?: boolean; ramp?: boolean;   canopy?: CanopySpec;   entryBox?: { depth?: number; color?: string;   transom?: number } }

export interface WallPlace {
  side?: string;
  yaw?: number;
  at?: XZ;
  part?: number;
  span?: [from: number, to: number];
  along?: number;
  width?: number;
}

export interface CanopySpec {
  kind?: 'canopy' | 'awning';
  color?: string;
  material?: string;
  undersideColor?: string;
  width?: number | 'full';
  depth?: number;
  fascia?: number;
  posts?: number;
  postColor?: string;
  curved?: boolean;
}

export interface FacadePanel extends WallPlace, Partial<Omit<Facade, 'sides' | 'ground' | 'top' | 'floors' | 'plinth' | 'accent' | 'features' | 'windowsAboveCover'>> {
  heights?: [from: number, to: number];
  storeys?: [from: number, to: number];
  bayRange?: [from: number, to: number];
  depth?: number;
  doors?: boolean;
  aboveEaves?: boolean;
}

export type AccessKind = 'gallery' | 'stair';

export interface BalconySpec extends WallPlace {
  kind?: 'balcony' | 'loggia' | 'frame' | AccessKind;
  bays?: number[];
  baysWide?: number;
  every?: number;
  storeys?: [from: number, to: number];
  depth?: number;
  rail?: 'bars' | 'light' | 'solid' | 'glass' | 'none';
  color?: string;
  railColor?: string;
  material?: string;
  arch?: boolean;
  thickness?: number;
  curved?: boolean;
  cover?: 'shed' | 'gable';
}

export type SmallWindows = Pick<Facade, 'windowStyle' | 'windowWidth' | 'windowHeight' | 'sillHeight' | 'bays' | 'muntins' | 'frameColor' | 'glassColor'>;

export interface GableSpec extends WallPlace, SmallWindows {
  material?: string;
  color?: string;
  halfTimber?: boolean;
  timberColor?: string;
  timberRange?: [from: number, to: number];
  timberPattern?: 'studs' | 'cross';
  rake?: RakeSpec;
  followRoof?: boolean;
}

export interface RakeSpec extends Omit<WallPlace, 'width'> {
  kind?: 'board' | 'cornice' | 'coping' | 'ornate' | 'none';
  thickness?: number;
  depth?: number;
  color?: string;
  material?: string;
  base?: 'closed' | 'returns' | 'open';
  modillions?: boolean;
}

export interface FinSpec { side?: string; part?: number;   every?: number;   perBay?: number; width?: number; depth?: number; color?: string; material?: string;   heights?: [from: number, to: number] }

export interface FullViewSpec { at: XZ; reach?: number;   color?: string }

export interface DormerSpec extends WallPlace, SmallWindows {
  kind?: 'gabled' | 'shed' | 'wall' | 'arched' | 'hipped' | 'flat';
  count?: number;
  height?: number;
  setback?: number;
  material?: string;
  color?: string;
  halfTimber?: boolean;
}

export interface BayWindowSpec extends WallPlace, SmallWindows {
  kind?: 'canted' | 'bow' | 'box';
  count?: number;
  depth?: number;
  heights?: [from: number, to: number];
  storeys?: [from: number, to: number];
  material?: string;
  color?: string;
  roof?: 'flat' | 'hipped';
}

export interface BandSpec extends WallPlace {
  height?: number;
  heights?: number[];
  perStorey?: boolean;
  fascia?: boolean;
  every?: number;
  count?: number;
  storeys?: [from: number, to: number];
  thickness?: number;
  depth?: number;
  material?: string;
  color?: string;
}

export type DeckFill = 'open' | 'grille' | 'screen' | 'spandrel' | 'blind' | 'window';

type RecordedFacade = Pick<Facade, 'windowStyle' | 'windowWidth' | 'windowHeight' | 'material' | 'color' | 'glassColor'>;

export interface ParkingDeckSpec {
  fill?: DeckFill;
  lowest?: Exclude<DeckFill, 'window'>;
  color?: string;
  barColor?: string;
  stacks?: {   width: number; height: number; sill: number;   pier: number;   surround?: number; color?: string };
  parts?: number[];
  sides?: string[];
  zones?: ('ground' | 'main' | 'top' | 'panels')[];
  within?: [minX: number, minZ: number, maxX: number, maxZ: number];
  recorded?: RecordedFacade;
  recordedMain?: RecordedFacade;
}

export interface BasementSpec extends Pick<Facade, 'color' | 'windowStyle' | 'windowWidth' | 'windowHeight' | 'sillHeight' | 'bayWidth' | 'groupSize' | 'muntins' | 'surround' | 'frameColor' | 'glassColor'> {
  side?: string;
  material?: string;
  height?: number;
}

export interface BuildingCanopy extends Omit<WallPlace, 'width'>, CanopySpec {
  height?: number;
}

export interface ParapetSpec extends WallPlace {
  kind?: 'raised' | 'stepped' | 'peaked' | 'arched' | 'curved' | 'gable' | 'railing';
  rise?: number;
  steps?: number;
  material?: string;
  color?: string;
  trimColor?: string;
  window?: boolean;
  rake?: RakeSpec;
}

export interface OpeningSpec extends WallPlace {
  kind?: 'tuck_under' | 'passage';
  height?: number;
  depth?: number;
  posts?: number;
  postColor?: string;
  arch?: boolean;
  dark?: boolean;
}

export interface Building {
  id: string;
  name?: string;
  otherNames?: string[];
  address?: string;
  otherAddresses?: string[];
  units?: number;
  kind: string;
  polygon: Polygon;
  baseY: number;
  height: number;
  levels: number;
  roof: Roof;
  facade: Facade;
  parts?: BuildingPart[];
  entrances: Entrance[];
  style?: string;
  yearBuilt?: number;
  floorHeight?: number;
  groundFloorHeight?: number;
  parkingDecks?: ParkingDeckSpec[];
  front?: number;
  absent?: string[];
  columns?: {   at?: XZ;   part?: number; yaw?: number; kind: string; curved?: boolean; depth?: number; count?: number; order?: string; height?: number; diameter?: number; spacing?: number; along?: number; material?: string; color?: string; pediment?: boolean;   dressed?: boolean }[];
  landmark?: string;
  interiorId?: string;
  notes?: string;
  signs?: { text: string;
      emblem?: 'block_i'
      | 'striped_cross';
   style?: string; color?: string; background?: string; yaw?: number; width?: number; height?: number; mountHeight?: number; lit?: boolean; font?: string; side?: string; along?: number; at?: XZ; part?: number;   keep?: boolean;   mount?: 'wall' | 'canopy' | 'canopy_top' }[];
  curved?: boolean;
  panels?: FacadePanel[];
  balconies?: BalconySpec[];
  canopies?: BuildingCanopy[];
  parapets?: ParapetSpec[];
  openings?: OpeningSpec[];
  gables?: GableSpec[];
  dormers?: DormerSpec[];
  bayWindows?: BayWindowSpec[];
  bands?: BandSpec[];
  basements?: BasementSpec[];
  rakes?: RakeSpec[];
  fins?: FinSpec[];
  fullViewDoors?: FullViewSpec[];
  provenance: Provenance;
}

export interface Business {
  id: string;
  name: string;
  brand?: string;
  category: string;
  buildingId?: string;
  address?: string;
  at: XZ;
  yaw?: number;
  level?: number;
  hours?: string;
  sign?: { text?: string; color?: string; background?: string; style?: string; logo?: string; font?: string; accent?: string; blade?: boolean };
  subcategory?: string;
  storefront?: string;
  frontageWidth?: number;
  awning?: string | false;
  awningColor?: string;
  patio?: boolean;
  layout?: string;
  offerings?: string[];
  flavor?: string;
  provenance: Provenance;
}

export interface Room {
  id: string;
  name?: string;
  kind: string;
  polygon: Polygon;
  floorMaterial?: string;
  wallMaterial?: string;
  wallColor?: string;
  furniture?: { kind: string; at: XZ; yaw?: number; size?: [number, number, number] }[];
  capacity?: number;
  verified?: boolean;
}

export interface Opening { at: XZ; yaw: number; width: number; height?: number; kind: 'door' | 'open' | 'window' | 'exit' }

export interface Floor {
  level: number;
  y: number;
  height: number;
  name?: string;
  outline?: Polygon;
  rooms: Room[];
  openings: Opening[];
  links?: { kind: 'stairs' | 'elevator' | 'ramp'; at: XZ; yaw: number }[];
}

export interface Interior {
  id: string;
  buildingId: string;
  name: string;
  kind: string;
  floors: Floor[];
  access?: string;
  hours?: string;
  provenance: Provenance;
}

export interface Home {
  id: string;
  name: string;
  address: string;
  buildingId: string;
  interiorId: string;
  level: number;
  roomId?: string;
  spawn: { at: XZ; yaw: number };
  style?: 'healey' | 'weston' | 'john';
  roomIds?: string[];
  unit?: Polygon;
  size?: [number, number];
  tagline?: string;
  palette?: Partial<Record<'wall' | 'accent' | 'floor' | 'wood' | 'fabric' | 'bedding', string>>;
  provenance: Provenance;
}

export interface TransitStop { id: string; name: string; at: XZ; shelter?: boolean; code?: string }
export interface TransitRoute {
  id: string;
  shortName: string;
  name: string;
  color: string;
  textColor?: string;
  patterns: { id: string; headsign: string; points: XZ[]; stops: string[]; headwaySec: number; entersFromOutside?: boolean; exitsToOutside?: boolean }[];
}

export interface Place { id: string; name: string; kind: string; at: XZ; yaw?: number; landmark?: string; buildingId?: string;   fact?: string }

export interface WorldManifest {
  version: 1;
  fixture: boolean;
  frame: Frame;
  bounds: Bounds;
  spawn: { at: XZ; yaw: number };
  attribution: { name: string; license: string; url: string }[];
  files: Record<'terrain' | 'roads' | 'areas' | 'props' | 'buildings' | 'businesses' | 'homes' | 'transit' | 'places', string> & { flavor?: string };
  interiors: string[];
  bake?: { inputs: string[]; layers?: Partial<Record<'roads' | 'areas' | 'props' | 'transit', Provenance>> };
}

export interface WorldData {
  manifest: WorldManifest;
  terrain: TerrainGrid;
  roads: Road[];
  areas: Area[];
  props: Prop[];
  buildings: Building[];
  businesses: Business[];
  homes: Home[];
  transit: { stops: TransitStop[]; routes: TransitRoute[] };
  places: Place[];
  flavor?: Flavor[];
}

export interface Flavor {
  id: string;
  name: string;
  kind: string;
  description: string;
  when?: string;
  months?: number[];
  timeOfDay?: string;
  place?: string;
  at?: XZ;
  businessId?: string;
  buildingId?: string;
  gameplay?: string;
  provenance: Provenance;
}
