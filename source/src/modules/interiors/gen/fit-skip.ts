const SKIP = new Set([
  'osm:way/138519998',
  'osm:way/207257553', 'osm:way/742693636', 'osm:way/556871071', 'osm:way/742693634', 'osm:way/265508785', 'osm:way/265508791',
]);
export const fitSkips = (id: string | undefined) => !!id && SKIP.has(id);
