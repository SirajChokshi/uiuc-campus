// Jobs on the stored packs alone, run from a temporary branch: store and verify a list, or remove packs nobody reads.
import crypto from 'node:crypto';
import { pool, retry } from './cloud.mjs';
import { INCOMING, checkPacks, grant, key, pieces } from './grant.mjs';

const DAY = 86400000;
/** Packs stay at least this long after they were stored, and after the last deployment that read them. */
export const AGE = 30 * DAY;
/** The newest deployments keep their packs whatever their age. */
export const NEWEST = 10;
const PACK = /^p-([0-9a-f]{64})\.bin$/;

export const digest = (packs) => crypto.createHash('sha256').update(Object.keys(packs).sort().map((h) => `${h} ${packs[h]}\n`).join('')).digest('hex');

/** Whether the head of the branch is a takedown that empties the bucket. */
function emptied({ git, url, c, read }) {
  const head = git(['ls-remote', url, `refs/heads/${c.branch}`]).split('\t')[0];
  const conf = read(head, 'deploy/config.json');
  return { head, conf, gone: !!conf?.down && !!conf.erase };
}

/** Packs read by the live deployment, the newest ones and those of the last 30 days. */
export async function deployed({ cf, c, read, now = Date.now() }) {
  const p = `/accounts/${c.account}/pages/projects/${c.project}`;
  const live = (await cf.must('GET', p)).result.canonical_deployment;
  if (!live?.id) throw new Error('no live deployment');
  const all = [];
  for (let page = 1; ; page++) {
    const r = (await cf.must('GET', `${p}/deployments?page=${page}&per_page=25`)).result;
    all.push(...r);
    if (r.length < 25 || page >= 400) break;
  }
  const at = (d) => { const t = Date.parse(d.created_on); if (!Number.isFinite(t)) throw new Error(`deployment ${d.id} has no date`); return t; };
  all.sort((a, b) => at(b) - at(a));
  // The deployment that was live when the window began counts too.
  let n = all.findIndex((d) => now - at(d) > AGE);
  n = n < 0 ? all.length : n + 1;
  const keep = new Set(), seen = new Set();
  for (const d of [live, ...all.slice(0, Math.max(n, NEWEST))]) {
    const commit = d.deployment_trigger?.metadata?.commit_hash;
    if (!/^[0-9a-f]{40}$/.test(commit ?? '')) throw new Error(`deployment ${d.id} names no commit`);
    if (seen.has(commit)) continue;
    seen.add(commit);
    const conf = read(commit, 'deploy/config.json');
    if (!conf) throw new Error(`deployment ${d.id} has an unknown commit`);
    if (conf.down) continue;
    const L = read(commit, 'deploy/packs.json');
    for (const h of Object.keys(checkPacks(L?.packs))) keep.add(h);
  }
  return keep;
}

/** Removes packs outside `keep` that nothing recent reads. Returns { removed, bytes }. */
export async function prune(ask, J) {
  const { B, read, log, now = Date.now() } = J;
  if (!Array.isArray(ask.keep) || !ask.keep.length || ask.keep.some((h) => !/^[0-9a-f]{64}$/.test(h))) throw new Error('no valid list of packs to keep');
  const { head, conf, gone } = emptied(J);
  if (gone) throw new Error('the bucket is being emptied');
  const keep = new Set(ask.keep);
  if (!conf?.down) for (const h of Object.keys(checkPacks(read(head, 'deploy/packs.json')?.packs))) keep.add(h);
  for (const h of await deployed(J)) keep.add(h);
  const have = await B.list(), old = (o) => Number.isFinite(o.at) && now - o.at > AGE;
  const out = [...have].filter(([k, o]) => old(o) && (k.startsWith(INCOMING) || (PACK.test(k) && !keep.has(PACK.exec(k)[1]))));
  await pool(out, 16, ([k]) => B.remove(k));
  const bytes = out.reduce((s, [, o]) => s + o.size, 0);
  log(`removed ${out.length} objects, ${bytes} bytes`);
  return { removed: out.length, bytes };
}

/** Reads the start of the smallest pack as players do and compares it with the stored bytes. Returns the time. */
export async function served(packs, { B, c, base = c.assetBase, wait = 2000 }) {
  const h = Object.keys(packs).sort((a, b) => packs[a] - packs[b] || (a < b ? -1 : 1))[0], k = key(h);
  const whole = await B.get(k);
  if (crypto.createHash('sha256').update(whole).digest('hex') !== h) throw new Error(`${k} does not match its hash`);
  const end = Math.min(whole.length, 4096) - 1, origin = `https://${c.site}`;
  return retry(`reading ${k} from ${base}`, async () => {
    const r = await fetch(new URL(k, base.endsWith('/') ? base : `${base}/`), { redirect: 'error', signal: AbortSignal.timeout(60000),
      headers: { range: `bytes=0-${end}`, origin, 'accept-encoding': 'identity', 'user-agent': 'Mozilla/5.0 (compatible; pack check)' } });
    const got = Buffer.from(await r.arrayBuffer());
    if (r.status !== 206 || r.headers.get('content-range') !== `bytes 0-${end}/${whole.length}`) throw new Error(`answered ${r.status} ${r.headers.get('content-range') ?? ''}`.trim());
    if (!got.equals(whole.subarray(0, end + 1))) throw new Error('answered with other bytes');
    if (![origin, '*'].includes(r.headers.get('access-control-allow-origin'))) throw new Error(`does not allow ${origin}`);
    return Date.now();
  }, { tries: 4, wait });
}

/** Carries out `ask` and returns the annotations that answer it. */
export async function tend(ask, J) {
  const { B, store, log } = J;
  if (ask.do === 'prune') { const r = await prune(ask, J); return [`pruned1:${r.removed}:${r.bytes}`]; }
  const packs = checkPacks(ask.packs);
  if (!Object.keys(packs).length) throw new Error('no packs listed');
  if (emptied(J).gone) throw new Error('the bucket was emptied by a takedown');
  if (ask.do === 'grant') {
    // With nothing to upload, this job verifies and answers by itself.
    let at = 0;
    const sealed = await grant({ c: J.c, ask: { key: ask.key, packs }, commit: J.commit, parent: J.parent, endpoint: J.endpoint, log, check: async () => { await store({ packs }, B, log); at = await served(packs, J); return digest(packs); } });
    return at ? [...pieces(sealed), `read1:${at}`] : pieces(sealed);
  }
  if (ask.do !== 'store') throw new Error(`unknown job ${ask.do}`);
  await store({ packs }, B, log);
  const at = await served(packs, J);
  if (emptied(J).gone) throw new Error('the bucket was emptied by a takedown');
  return [`stored1:${digest(packs)}`, `read1:${at}`];
}
