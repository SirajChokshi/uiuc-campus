// Minimal clients for the Cloudflare API and the bucket's S3 API.
import crypto from 'node:crypto';

const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const hmac = (k, s) => crypto.createHmac('sha256', k).update(s).digest();
const enc = (s) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export const FOREVER = 'public, max-age=31536000, immutable';

export async function retry(what, fn, { tries = 5, wait = 1000 } = {}) {
  for (let i = 1; ; i++) {
    try { return await fn(); } catch (e) {
      if (e.final || i >= tries) throw new Error(`${what}: ${e.message}`);
      await sleep(wait * 2 ** (i - 1));
    }
  }
}
const fail = (msg, status) => Object.assign(new Error(msg), { status, final: status >= 400 && status < 500 && status !== 408 && status !== 429 });

export async function pool(items, n, fn) {
  let i = 0, err;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length && !err) { const x = items[i++]; try { await fn(x); } catch (e) { err ??= e; } }
  }));
  if (err) throw err;
}

export function api(token, base = 'https://api.cloudflare.com/client/v4') {
  /** Resolves to { status, ok, result, info, error }. */
  const call = async (method, p, body) => {
    const r = await fetch(base + p, { method, redirect: 'error', signal: AbortSignal.timeout(60000), headers: { authorization: `Bearer ${token}`, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const j = await r.json().catch(() => ({}));
    return { status: r.status, ok: r.ok && j.success === true, result: j.result, info: j.result_info, error: `HTTP ${r.status} ${(j.errors ?? []).map((e) => `${e.code} ${e.message}`).join('; ')}`.trim() };
  };
  const must = (method, p, body) => retry(`${method} ${p}`, async () => {
    const r = await call(method, p, body);
    if (!r.ok) throw fail(r.error, r.status);
    return r;
  });
  return { call, must };
}

export async function tokenId(cf, account) {
  const why = [];
  for (const p of [`/accounts/${account}/tokens/verify`, '/user/tokens/verify']) {
    const r = await cf.call('GET', p);
    if (r.ok && r.result?.id) {
      if (r.result.status !== 'active') throw new Error(`the token is ${r.result.status}`);
      return r.result.id;
    }
    why.push(r.error);
  }
  throw new Error(`the token was not accepted: ${why.join(', ')}`);
}

/** Short-lived credentials for one bucket, signed locally with the parent credentials. */
export function temporary({ endpoint, account, name, id, secret, ttl, allow, prefix, now = Date.now() }) {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url'), iat = Math.floor(now / 1000);
  const claims = { bucket: name, ...allow, ...(prefix ? { paths: { prefixPaths: [prefix], objectPaths: [] } } : {}), sub: account, iss: id, aud: new URL(endpoint).host, iat, exp: iat + ttl };
  const body = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64(claims)}`;
  const jwt = `${body}.${hmac(secret, body).toString('base64url')}`;
  return { id, secret: sha(jwt), session: Buffer.from(`jwt/${jwt}`).toString('base64'), expires: (iat + ttl) * 1000 };
}

/** Headers that sign an S3 request. */
export function sign({ method, host, path, query = {}, headers = {}, digest, id, secret, session, region = 'auto', now = new Date() }) {
  const stamp = now.toISOString().replace(/[-:]|\.\d+/g, ''), day = stamp.slice(0, 8);
  const h = { ...headers, host, 'x-amz-content-sha256': digest, 'x-amz-date': stamp, ...(session ? { 'x-amz-security-token': session } : {}) };
  const names = Object.keys(h).sort(), signed = names.join(';');
  const q = Object.keys(query).sort().map((k) => `${enc(k)}=${enc(query[k])}`).join('&');
  const canon = [method, path, q, names.map((n) => `${n}:${h[n]}\n`).join(''), signed, digest].join('\n');
  const scope = `${day}/${region}/s3/aws4_request`;
  let k = `AWS4${secret}`;
  for (const s of [day, region, 's3', 'aws4_request']) k = hmac(k, s);
  const sig = hmac(k, ['AWS4-HMAC-SHA256', stamp, scope, sha(canon)].join('\n')).toString('hex');
  return { query: q, headers: { ...h, authorization: `AWS4-HMAC-SHA256 Credential=${id}/${scope}, SignedHeaders=${signed}, Signature=${sig}` } };
}

const xml = (s, t) => new RegExp(`<${t}>([^<]*)</${t}>`).exec(s)?.[1];
const unxml = (s) => s.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

export function bucket({ endpoint, name, id, secret, session }) {
  const host = new URL(endpoint).host;
  const send = (method, key, { query, headers, body, digest, ok = [200], raw = false } = {}) => retry(`${method} ${key || name}`, async () => {
    const path = `/${name}${key ? `/${key.split('/').map(enc).join('/')}` : ''}`;
    const s = sign({ method, host, path, query, headers, digest: digest ?? sha(body ?? ''), id, secret, session });
    const { host: _, ...h } = s.headers;
    const r = await fetch(`${endpoint}${path}${s.query ? `?${s.query}` : ''}`, { method, headers: h, body, redirect: 'error', signal: AbortSignal.timeout(600000) });
    if (raw && r.status === 200) return { status: 200, headers: r.headers, bytes: Buffer.from(await r.arrayBuffer()) };
    const text = method === 'HEAD' ? '' : await r.text();
    if (!ok.includes(r.status)) throw fail(`HTTP ${r.status} ${xml(text, 'Code') ?? ''}`.trim(), r.status);
    return { status: r.status, headers: r.headers, text };
  });
  return {
    /** Map of key to { size, etag, at }. */
    async list() {
      const out = new Map();
      let next;
      do {
        const { text } = await send('GET', '', { query: { 'list-type': '2', 'max-keys': '1000', ...(next ? { 'continuation-token': next } : {}) } });
        for (const [, c] of text.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)) out.set(unxml(xml(c, 'Key')), { size: Number(xml(c, 'Size')), etag: unxml(xml(c, 'ETag') ?? '').replace(/"/g, ''), at: Date.parse(xml(c, 'LastModified') ?? '') });
        next = xml(text, 'IsTruncated') === 'true' ? unxml(xml(text, 'NextContinuationToken') ?? '') : '';
        if (next === '' && xml(text, 'IsTruncated') === 'true') throw new Error('listing ended early');
      } while (next);
      return out;
    },
    async put(key, body, digest, cache = FOREVER) {
      const md5 = crypto.createHash('md5').update(body).digest();
      await send('PUT', key, { body, digest, headers: { 'cache-control': cache, 'content-type': 'application/octet-stream', 'content-md5': md5.toString('base64') } });
      return md5.toString('hex');
    },
    async head(key) {
      const r = await send('HEAD', key, { ok: [200, 404] });
      return r.status === 404 ? null : { size: Number(r.headers.get('content-length')), etag: (r.headers.get('etag') ?? '').replace(/^W\//, '').replace(/"/g, ''), cache: r.headers.get('cache-control'), encoding: r.headers.get('content-encoding') };
    },
    get: async (key) => (await send('GET', key, { raw: true })).bytes,
    remove: (key) => send('DELETE', key, { ok: [200, 204, 404] }),
  };
}
