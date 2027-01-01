import type { Site } from './_api.ts';

export default {
  id: 'osm:way/138520010',
  keepCorrections: true,
  style(st, { mass }) {
    if (mass.area < 20) { st.feat.delete('penthouse'); st.feat.add('no_clutter'); }
  },
} satisfies Site;
