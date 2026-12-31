// Apple の署名を確かめる(部品を足さず、Node に元からある暗号の機能だけを使う)。
//   購入の記録と返金の知らせ: StoreKit 2 / App Store Server Notifications V2 の JWS(ES256、x5c に証明書3枚)
//   Apple でサインイン: identityToken(RS256、Apple が配る公開鍵)
import { X509Certificate, createHash, createPublicKey, verify } from 'node:crypto'

// 「Apple Root CA - G3」の指紋(SHA-256)。証明書の連なりの一番上が、これと同じでなければ信じない
export const APPLE_ROOT_G3 = '63343abfb89a6a03ebb57e9b3f5fa7be7c4f5c756f3017b3a8c488c3653e9179'
// 署名に使ってよい証明書の印(Apple の決まり): 1枚目 1.2.840.113635.100.6.11.1、2枚目 1.2.840.113635.100.6.2.1
const LEAF = Buffer.from('060a2a864886f76364060b01', 'hex'), MID = Buffer.from('060a2a864886f76364060201', 'hex')
const b64 = s => Buffer.from(s, 'base64url'), json = s => JSON.parse(b64(s).toString('utf8'))

export function verifyJws(jws, { root = APPLE_ROOT_G3, now = Date.now() } = {}) {
  if (typeof jws !== 'string' || jws.length > 20000) throw Error('形が違う')
  const [h, p, s] = jws.split('.'); if (!s) throw Error('形が違う')
  const head = json(h); if (head.alg !== 'ES256' || !Array.isArray(head.x5c) || head.x5c.length !== 3) throw Error('署名の種類が違う')
  const [leaf, mid, top] = head.x5c.map(c => new X509Certificate(Buffer.from(c, 'base64')))
  if (createHash('sha256').update(top.raw).digest('hex') !== root) throw Error('Apple の証明書ではない')
  if (!mid.ca || !leaf.verify(mid.publicKey) || !mid.verify(top.publicKey) || !leaf.checkIssued(mid) || !mid.checkIssued(top)) throw Error('証明書がつながらない')
  if (!leaf.raw.includes(LEAF) || !mid.raw.includes(MID)) throw Error('この用途の証明書ではない')
  const body = json(p), at = Number(body.signedDate) || now   // 期限は、署名した時刻で見る(古い購入の復元のため)
  for (const c of [leaf, mid, top]) if (at < Date.parse(c.validFrom) || at > Date.parse(c.validTo)) throw Error('証明書の期限が切れている')
  if (at > now + 3600e3) throw Error('署名の時刻が先すぎる')
  if (!verify('sha256', Buffer.from(h + '.' + p), { key: leaf.publicKey, dsaEncoding: 'ieee-p1363' }, b64(s))) throw Error('署名が合わない')
  return body
}

// サインインの確かめ(Apple と Google で共通の形)。公開鍵は1日覚えておき、知らない鍵の番号が来たら取り直す
// aud: 受け付ける宛先(1つでも、並びでもよい)。iss: 出した所。jwks: 公開鍵の置き場所
export class IdToken {
  constructor({ aud, iss, jwks, load = () => fetch(jwks, { signal: AbortSignal.timeout(8000) }).then(r => r.json()) }) { Object.assign(this, { aud: [].concat(aud), iss: [].concat(iss), load, keys: new Map(), at: 0 }) }
  async key(kid) {
    if (!this.keys.has(kid) && Date.now() - this.at > 60000 || Date.now() - this.at > 864e5) { const j = await this.load(); this.keys = new Map(j.keys.map(k => [k.kid, createPublicKey({ key: k, format: 'jwk' })])); this.at = Date.now() }
    return this.keys.get(kid)
  }
  // nonce: アプリが作った値。トークンには、その SHA-256 が入っている
  async verify(token, nonce, now = Date.now()) {
    if (typeof token !== 'string' || token.length > 4000) throw Error('形が違う')
    const [h, p, s] = token.split('.'), head = json(h), k = head.alg === 'RS256' && await this.key(head.kid); if (!k || !s) throw Error('鍵が違う')
    if (!verify('sha256', Buffer.from(h + '.' + p), k, b64(s))) throw Error('署名が合わない')
    const b = json(p)
    if (!this.iss.includes(b.iss) || !this.aud.includes(b.aud)) throw Error('このアプリ向けではない')
    if (b.exp * 1000 < now || b.iat * 1000 > now + 300e3) throw Error('期限が切れている')
    if (typeof nonce !== 'string' || nonce.length < 16 || b.nonce !== createHash('sha256').update(nonce).digest('hex') && b.nonce !== nonce) throw Error('合言葉が違う')
    if (typeof b.sub !== 'string' || !b.sub) throw Error('番号がない'); return b.sub
  }
}
export class AppleId extends IdToken {
  constructor(o) { super({ iss: 'https://appleid.apple.com', jwks: 'https://appleid.apple.com/auth/keys', ...o }) }
}
