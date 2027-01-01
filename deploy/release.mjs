// Verifies the uploaded packs this commit lists, stores them, then deploys the site.
//   node deploy/release.mjs            build, verify, store, deploy
//   node deploy/release.mjs --hosted   the same without deploying, for a host that deploys dist/ itself
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { build } from './build.mjs';
import { api, bucket, tokenId, pool, FOREVER } from './cloud.mjs';
import { INCOMING, checkPacks, key } from './grant.mjs';
import { tend } from './keep.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.dirname(here);
const json = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');

/** The packs a commit lists, checked against the site's own manifest. */
export function listed(dir) {
  const L = json(path.join(dir, 'deploy/packs.json')), layout = json(path.join(dir, 'deploy/layout.json'));
  checkPacks(L.packs);
  const names = json(path.join(dir, 'site', layout.library, 'manifest.json')).packs.names;
  const want = new Set(Object.keys(L.packs).map(key));
  if (names.length !== want.size || names.some((n) => !want.has(n))) throw new Error('deploy/packs.json and the manifest disagree');
  return L;
}

export function remote(url, token) {
  const auth = token && url.startsWith('https://') ? ['-c', `http.extraHeader=Authorization: Basic ${Buffer.from(`x-access-token:${token}`).toString('base64')}`] : [];
  return (args, opts = {}) => {
    const r = spawnSync('git', [...auth, ...args], { encoding: 'utf8', maxBuffer: 1 << 28, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' }, ...opts });
    if (r.status !== 0) throw new Error(`git ${args.find((a) => !a.startsWith('-') && !a.includes('/'))}: ${String(r.stderr).trim().slice(0, 400)}`);
    return r.stdout;
  };
}

/** Moves uploaded packs into place. Only bytes whose hash was checked here reach the name players read. */
export async function store(L, B, log = console.log) {
  const have = await B.list(), all = Object.keys(L.packs);
  const missing = all.filter((h) => have.get(key(h))?.size !== L.packs[h]);
  log(`${all.length - missing.length} packs already stored, ${missing.length} to store`);
  const lost = missing.filter((h) => !have.has(INCOMING + key(h)));
  if (lost.length) throw new Error(`${lost.length} packs are neither stored nor uploaded, such as ${key(lost[0])}; publish again`);
  const sums = new Map();
  await pool(missing, 6, async (h) => {
    const body = await B.get(INCOMING + key(h));
    if (body.length !== L.packs[h] || sha(body) !== h) throw new Error(`${key(h)} does not match its hash`);
    sums.set(h, await B.put(key(h), body, h));
    if (sums.size % 50 === 0) log(`stored ${sums.size}`);
  });
  // Verified over the S3 API only: a miss on the public host would be cached.
  await pool(Object.keys(L.packs), 16, async (h) => {
    const o = await B.head(key(h));
    if (!o || o.size !== L.packs[h]) throw new Error(`${key(h)} is not stored`);
    if (sums.has(h) && /^[0-9a-f]{32}$/.test(o.etag) && o.etag !== sums.get(h)) throw new Error(`${key(h)} was stored damaged`);
    if ((o.cache ?? '').replace(/\s/g, '') !== FOREVER.replace(/\s/g, '') || (o.encoding && o.encoding !== 'identity')) throw new Error(`${key(h)} is stored with the wrong headers`);
  });
  log('all packs verified');
  await pool(all.map((h) => INCOMING + key(h)).filter((k) => have.has(k)), 16, (k) => B.remove(k));
  return sums.size;
}

const domains = (c) => `/accounts/${c.account}/r2/buckets/${c.bucket}/domains/custom`;

async function purge(cf, d) {
  if (!d.zoneId) return false;
  return (await cf.call('POST', `/zones/${d.zoneId}/purge_cache`, { hosts: [d.domain] })).ok;
}

/** Turns public access to the bucket back on after a takedown switched it off. */
async function reopen(cf, c) {
  const r = await cf.call('GET', domains(c));
  if (!r.ok) return;
  for (const d of r.result?.domains ?? []) if (d.domain === new URL(c.assetBase).hostname && !d.enabled) await cf.must('PUT', `${domains(c)}/${d.domain}`, { enabled: true });
}

export async function closeBucket(cf, B, c, log = console.log) {
  const r = await cf.call('GET', domains(c));
  const on = r.ok ? (r.result?.domains ?? []) : null;
  let closed = !!on?.length;
  for (const d of on ?? []) {
    if (d.enabled && !(await cf.call('PUT', `${domains(c)}/${d.domain}`, { enabled: false })).ok) { closed = false; break; }
    if (!(await purge(cf, d))) log(`warning: cached copies on ${d.domain} stay until its cache is purged in the dashboard`);
  }
  if (closed) {
    const m = await cf.call('GET', `/accounts/${c.account}/r2/buckets/${c.bucket}/domains/managed`);
    if (m.ok && m.result?.enabled) closed = (await cf.call('PUT', `/accounts/${c.account}/r2/buckets/${c.bucket}/domains/managed`, { enabled: false })).ok;
  }
  if (closed) { log('public access to the bucket is off; objects kept'); return 'disabled'; }
  const keys = [...(await B.list()).keys()];
  await pool(keys, 16, (k) => B.remove(k));
  if ((await B.list()).size) throw new Error('objects remain in the bucket');
  log(`this token cannot switch off the bucket's domain, so ${keys.length} objects were removed`);
  log(`warning: cached copies on ${new URL(c.assetBase).hostname} stay until its cache is purged in the dashboard`);
  return 'removed';
}

export async function dropOld(cf, c, log = console.log) {
  const p = `/accounts/${c.account}/pages/projects/${c.project}`;
  const live = (await cf.must('GET', p)).result.canonical_deployment?.id;
  if (!live) throw new Error('no live deployment');
  const old = [];
  for (let page = 1; ; page++) {
    const r = await cf.must('GET', `${p}/deployments?page=${page}&per_page=25`);
    for (const d of r.result) if (d.id !== live) old.push(d.id);
    if (r.result.length < 25) break;
  }
  for (const id of old) await cf.must('DELETE', `${p}/deployments/${id}?force=true`);
  log(`removed ${old.length} earlier deployments`);
}

function wrangler(c, token, dist, commit) {
  const tool = path.join(here, 'tool');
  execFileSync('npm', ['ci', '--ignore-scripts', '--no-audit', '--no-fund', '--prefix', tool], { stdio: 'inherit' });
  execFileSync(path.join(tool, 'node_modules/.bin/wrangler'), ['pages', 'deploy', dist, `--project-name=${c.project}`, `--branch=${c.branch}`, `--commit-hash=${commit}`, '--commit-message=release', '--commit-dirty=true'],
    { cwd: tool, stdio: 'inherit', env: { ...process.env, CLOUDFLARE_API_TOKEN: token, CLOUDFLARE_ACCOUNT_ID: c.account, WRANGLER_SEND_METRICS: 'false', CI: 'true' } });
}

export async function release({ dir = root, token, git, url, commit, hosted = false, cf, B, deploy, log = console.log }) {
  const c = json(path.join(dir, 'deploy/config.json'));
  cf ??= api(token);
  if (!B) {
    const id = await tokenId(cf, c.account), secret = sha(token);
    if (process.env.GITHUB_ACTIONS) console.log(`::add-mask::${id}\n::add-mask::${secret}`);
    B = bucket({ endpoint: `https://${c.account}.r2.cloudflarestorage.com`, name: c.bucket, id, secret });
  }
  const dist = path.join(dir, 'dist');
  deploy ??= () => wrangler(c, token, dist, commit);
  const stale = () => {
    if (hosted || git(['ls-remote', url, `refs/heads/${c.branch}`]).split('\t')[0] === commit) return false;
    log('a newer commit is waiting; skipped');
    return true;
  };
  if (stale()) return 'skipped';
  if (!hosted) {
    const p = (await cf.must('GET', `/accounts/${c.account}/pages/projects/${c.project}`)).result;
    if (p.production_branch !== c.branch) throw new Error(`the project's production branch is ${p.production_branch}`);
  }
  build({ dir, out: dist });
  if (c.down) {
    if (hosted) throw new Error('takedown needs the workflow');
    await deploy();
    await dropOld(cf, c, log);
    if (c.erase) await closeBucket(cf, B, c, log);
    else log('stored packs kept');
    return 'down';
  }
  await store(listed(dir), B, log);
  if (stale()) return 'skipped';
  await reopen(cf, c);
  if (!hosted) await deploy();
  return 'up';
}

/** Reads one JSON file of a commit on the branch, or null when it has none. */
export function history({ git, url, c, dir }) {
  let fetched = false;
  return (commit, f) => {
    if (!/^[0-9a-f]{40}$/.test(commit)) throw new Error('no commit to read');
    if (!fetched) {
      git(['init', '-q', '--bare', dir]);
      git(['-C', dir, 'remote', 'add', 'origin', url]);
      git(['-C', dir, 'fetch', '-q', '--no-tags', '--filter=blob:none', 'origin', `+refs/heads/${c.branch}:refs/heads/${c.branch}`]);
      fetched = true;
    }
    git(['-C', dir, 'cat-file', '-e', `${commit}^{commit}`]);
    if (!git(['-C', dir, 'ls-tree', '--name-only', commit, f]).trim()) return null;
    return JSON.parse(git(['-C', dir, 'show', `${commit}:${f}`]));
  };
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const e = process.env;
  const url = `https://github.com/${e.GITHUB_REPOSITORY}.git`, git = remote(url, e.GITHUB_TOKEN);
  const commit = execFileSync('git', ['-C', root, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  try {
    const token = (e.CLOUDFLARE_API_TOKEN ?? '').trim();
    if (!token) throw new Error('CLOUDFLARE_API_TOKEN is not set');
    const ask = path.join(here, 'keep.json');
    if (fs.existsSync(ask)) {
      if (e.GITHUB_REF === `refs/heads/${json(path.join(here, 'config.json')).branch}`) throw new Error('this job runs only on a branch of its own');
      const c = json(path.join(here, 'config.json')), cf = api(token), id = await tokenId(cf, c.account), secret = sha(token);
      console.log(`::add-mask::${id}\n::add-mask::${secret}`);
      const endpoint = `https://${c.account}.r2.cloudflarestorage.com`, B = bucket({ endpoint, name: c.bucket, id, secret });
      const read = history({ git, url, c, dir: fs.mkdtempSync(path.join(os.tmpdir(), 'history-')) });
      for (const p of await tend(json(ask), { c, cf, B, git, url, commit, parent: { id, secret }, endpoint, read, store: async (L, b, log) => { await store(L, b, log); await reopen(cf, c); }, log: console.log })) console.log(`::notice title=keep::${p}`);
    } else console.log(await release({ token, git, url, commit, hosted: process.argv[2] === '--hosted' }));
  } catch (err) {
    // The publisher can read annotations, not logs.
    if (e.GITHUB_ACTIONS) console.log(`::error::${String(err.message).replace(/\s+/g, ' ').slice(0, 900)}`);
    console.error(err.message); process.exit(1);
  }
}
