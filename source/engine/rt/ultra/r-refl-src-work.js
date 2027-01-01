import { packPage } from './r-refl-src-pack.js';

onmessage = async ({ data }) => {
  try {
    const levels = await packPage(data);
    postMessage({ id: data.id, levels }, levels.map((l) => l.data.buffer));
  } catch (e) { postMessage({ id: data.id, error: String(e?.message ?? e) }); }
};
