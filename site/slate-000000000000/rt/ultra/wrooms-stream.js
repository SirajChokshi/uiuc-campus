// Keeps the nearest furnished storefront rooms in a few spare layers of the shops atlas.
// Until a room is loaded, and after it is dropped, its windows show the shared interior the table holds.
import { chunks, work, urlOf, reachOf } from './plug.js';
import { ATLAS, SET_ROWS, ROOM_ROWS } from './shops-views.js';

/** Spare atlas layers needed for `near` of views.json. */
export const spareLayers = (near) => (near?.rooms?.length ? Math.ceil(near.slots / (near.per || 1)) : 0);

/** atlas: the texture array. rows: the table texture and its contents. */
export function streamRooms(app, d, V, atlas, rows, table) {
  const N = V.near, per = N.per || 1, bc = atlas.format.startsWith('bc7'), skip = bc ? 0 : 1;
  const w = N.w, h = N.h, mips = ATLAS.mips, url = urlOf(app, 'ultra/shops/', N.file);
  const put = (at, n) => { for (let k = 0; k < n; k++) { const i = at + k; d.queue.writeTexture({ texture: rows, origin: [i & 255, i >> 8] }, table, { offset: i * 16, bytesPerRow: 16 }, [1, 1]); } };
  const was = new Map();
  return chunks(app, {
    name: 'rooms', reach: reachOf(app, 150), slots: N.slots, boxes: N.rooms.map((r) => r.box),
    load: (k) => work(app, 'chain', { rgb: { url, off: N.rooms[k].off, len: N.rooms[k].len }, a: null, srgb: false, w, h, mips, skip, bc }),
    put(k, slot, r) {
      const u = new Uint8Array(r.buf), cell = (V.layers + Math.floor(slot / per)) * 4 + (slot % per);
      for (let m = skip; m < mips; m++) {
        const W = w >> m, H = h >> m, x = (cell & 1) * W, y = ((cell >> 1) & 1) * H;
        d.queue.writeTexture({ texture: atlas, mipLevel: m - skip, origin: [x, y, cell >> 2] }, u, { offset: r.offs[m - skip], bytesPerRow: bc ? (W >> 2) * 16 : W * 4, rowsPerImage: bc ? H >> 2 : H }, [W, H, 1]);
      }
      const s = (N.first + k) * SET_ROWS;
      table[s * 4 + 3] = cell; put(s, 1);
      const old = [];
      for (const [i, ...f] of N.rooms[k].rows) {
        const at = V.base + i * ROOM_ROWS + 6;
        old.push([at, table.slice(at * 4, at * 4 + 8)]);
        table.set(f, at * 4); put(at, 2);
      }
      was.set(k, old);
    },
    drop(k) { for (const [at, f] of was.get(k) ?? []) { table.set(f, at * 4); put(at, 2); } was.delete(k); },
  });
}

/** A view of the table that stays a texture: merge-pack.js copies plain views into a buffer once. */
export const liveView = (t) => t.createView({ mipLevelCount: 1 });
