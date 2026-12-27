// 試験だけで使う。Apple の代わりに、その場で証明書3枚を作って署名する(openssl が要る)。
// ふだんのサーバーは本物の Apple の証明書しか信じないので、ここで作った署名は必ず断られる。
import { execFileSync } from 'node:child_process'
import { createHash, createPrivateKey, sign, X509Certificate } from 'node:crypto'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const dir = mkdtempSync(join(tmpdir(), 'noir-shop-')), f = n => join(dir, n), ssl = (...a) => execFileSync('openssl', a, { stdio: ['ignore', 'pipe', 'pipe'] })
export function chain(tag, leafOid = '1.2.840.113635.100.6.11.1') {
  for (const n of ['r', 'm', 'l']) ssl('ecparam', '-name', 'prime256v1', '-genkey', '-noout', '-out', f(tag + n + '.key'))
  ssl('req', '-x509', '-new', '-key', f(tag + 'r.key'), '-subj', '/CN=Test Root ' + tag, '-days', '900', '-out', f(tag + 'r.pem'))
  const issue = (n, by, ext) => { writeFileSync(f(tag + n + '.ext'), ext); ssl('req', '-new', '-key', f(tag + n + '.key'), '-subj', '/CN=Test ' + n + tag, '-out', f(tag + n + '.csr')); ssl('x509', '-req', '-in', f(tag + n + '.csr'), '-CA', f(tag + by + '.pem'), '-CAkey', f(tag + by + '.key'), '-CAcreateserial', '-days', '800', '-extfile', f(tag + n + '.ext'), '-out', f(tag + n + '.pem')) }
  issue('m', 'r', 'basicConstraints=critical,CA:TRUE\n1.2.840.113635.100.6.2.1=DER:0500\n'); issue('l', 'm', `basicConstraints=critical,CA:FALSE\n${leafOid}=DER:0500\n`)
  const c = ['l', 'm', 'r'].map(n => new X509Certificate(readFileSync(f(tag + n + '.pem')))), key = createPrivateKey(readFileSync(f(tag + 'l.key')))
  const e = o => Buffer.from(JSON.stringify(o)).toString('base64url')
  return { root: createHash('sha256').update(c[2].raw).digest('hex'), sign: (body, x5c = c.map(x => x.raw.toString('base64')), alg = 'ES256') => { const d = e({ alg, x5c }) + '.' + e(body); return d + '.' + sign('sha256', Buffer.from(d), { key, dsaEncoding: 'ieee-p1363' }).toString('base64url') }, c }
}
