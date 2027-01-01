// Answers a publisher's request for upload access: which packs the bucket lacks, and short-lived
// credentials that may only write to the incoming folder, sealed to the publisher's public key.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { api, bucket, temporary, tokenId } from './cloud.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
export const INCOMING = 'incoming/';
export const key = (hex) => `p-${hex}.bin`;
const TTL = 3600, CHUNK = 2000;
const ALLOWS = [{ actions: ['PutObject'] }, { scope: 'object-read-write' }];

export function checkPacks(packs) {
  if (!packs || typeof packs !== 'object') throw new Error('no packs listed');
  for (const [h, n] of Object.entries(packs)) if (!/^[0-9a-f]{64}$/.test(h) || !Number.isInteger(n) || n <= 0) throw new Error(`bad pack entry ${h}`);
  return packs;
}

export function keypair() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('x25519');
  return { pub: publicKey.export({ format: 'jwk' }).x, priv: privateKey };
}
const pubOf = (x) => {
  if (!/^[A-Za-z0-9_-]{43}$/.test(x ?? '')) throw new Error('bad public key');
  return crypto.createPublicKey({ key: { kty: 'OKP', crv: 'X25519', x }, format: 'jwk' });
};
const shared = (priv, pub, salt) => Buffer.from(crypto.hkdfSync('sha256', crypto.diffieHellman({ privateKey: priv, publicKey: pub }), salt, 'grant', 32));

export function seal(to, value, bound) {
  const mine = keypair(), iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', shared(mine.priv, pubOf(to), `${mine.pub}.${to}`), iv);
  c.setAAD(Buffer.from(bound));
  const body = Buffer.concat([c.update(JSON.stringify(value)), c.final()]);
  return [mine.pub, iv.toString('base64url'), body.toString('base64url'), c.getAuthTag().toString('base64url')].join('.');
}

export function unseal({ pub, priv }, sealed, bound) {
  const [from, iv, body, tag] = sealed.split('.');
  const d = crypto.createDecipheriv('aes-256-gcm', shared(priv, pubOf(from), `${from}.${pub}`), Buffer.from(iv, 'base64url'));
  d.setAAD(Buffer.from(bound));
  d.setAuthTag(Buffer.from(tag, 'base64url'));
  return JSON.parse(Buffer.concat([d.update(Buffer.from(body, 'base64url')), d.final()]).toString());
}

/** The answer in pieces small enough for check annotations. */
export function pieces(s) {
  const n = Math.ceil(s.length / CHUNK);
  if (n > 9) throw new Error('the answer is too long');
  return Array.from({ length: n }, (_, i) => `grant1:${i}:${n}:${s.slice(i * CHUNK, (i + 1) * CHUNK)}`);
}
export function join(messages) {
  const got = new Map();
  let n = 0;
  for (const m of messages) {
    const x = /^grant1:(\d+):(\d+):([A-Za-z0-9_.-]+)$/.exec(m.trim());
    if (x) { got.set(+x[1], x[3]); n = +x[2]; }
  }
  if (!n || got.size !== n) throw new Error('the grant job left no complete answer');
  return Array.from({ length: n }, (_, i) => got.get(i)).join('');
}

/** Which of the listed packs are missing, one bit each in sorted order. */
export function bitmap(all, some) {
  const b = Buffer.alloc(Math.ceil(all.length / 8));
  all.forEach((h, i) => { if (some.has(h)) b[i >> 3] |= 1 << (i & 7); });
  return b.toString('base64url');
}
export const unbitmap = (all, s) => { const b = Buffer.from(s, 'base64url'); return all.filter((_, i) => b[i >> 3] & (1 << (i & 7))); };

/** Mints credentials and proves that the bucket takes them. */
async function mint(c, parent, endpoint, log) {
  const why = [];
  for (const allow of ALLOWS) {
    const t = temporary({ endpoint, account: c.account, name: c.bucket, ...parent, ttl: TTL, allow, prefix: INCOMING });
    if (process.env.GITHUB_ACTIONS) console.log(`::add-mask::${t.secret}\n::add-mask::${t.session}`);
    const probe = `${INCOMING}probe-${crypto.randomBytes(8).toString('hex')}`;
    try {
      await bucket({ endpoint, name: c.bucket, ...t }).put(probe, Buffer.from('probe'), undefined, 'no-store');
    } catch (e) { why.push(`${JSON.stringify(allow)}: ${e.message}`); log(`refused ${why.at(-1)}`); continue; }
    await bucket({ endpoint, name: c.bucket, ...parent }).remove(probe);
    log(`granted ${JSON.stringify(allow)} under ${INCOMING} for ${TTL}s`);
    return t;
  }
  throw new Error(`temporary credentials were refused: ${why.join('; ')}`);
}

export async function grant({ c, ask, commit, parent, endpoint = `https://${c.account}.r2.cloudflarestorage.com`, log = console.log, check }) {
  pubOf(ask.key);
  const packs = checkPacks(ask.packs), all = Object.keys(packs).sort();
  const have = await bucket({ endpoint, name: c.bucket, ...parent }).list();
  const missing = new Set(all.filter((h) => have.get(key(h))?.size !== packs[h]));
  log(`${all.length - missing.size} packs already stored, ${missing.size} to upload`);
  const answer = { missing: bitmap(all, missing), access: missing.size ? await mint(c, parent, endpoint, log) : null };
  if (check && !missing.size) answer.stored = await check();
  return seal(ask.key, answer, commit);
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const json = (f) => JSON.parse(fs.readFileSync(path.join(root, 'deploy', f), 'utf8'));
    const c = json('config.json'), token = (process.env.CLOUDFLARE_API_TOKEN ?? '').trim();
    if (!token) throw new Error('CLOUDFLARE_API_TOKEN is not set');
    const commit = execFileSync('git', ['-C', root, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
    const parent = { id: await tokenId(api(token), c.account), secret: crypto.createHash('sha256').update(token).digest('hex') };
    console.log(`::add-mask::${parent.id}\n::add-mask::${parent.secret}`);
    for (const p of pieces(await grant({ c, ask: json('grant.json'), commit, parent }))) console.log(`::notice title=grant::${p}`);
  } catch (e) {
    console.log(`::error title=grant::${e.message.replace(/\s+/g, ' ').slice(0, 900)}`);
    process.exit(1);
  }
}
