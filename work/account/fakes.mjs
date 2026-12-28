// 試験だけで使う、作り物の Apple・Google・メール。鍵はその場で作り、メールは送らずに箱へ入れる。
// ふだんのサーバーは本物の Apple と Google の鍵しか信じないので、ここで作った証明は必ず断られる
import assert from 'node:assert/strict'
import { createHash, generateKeyPairSync, sign } from 'node:crypto'
import { BUNDLE } from '../shop/shop.mjs'
import { AppleId } from '../shop/apple.mjs'
import { GoogleId } from './google.mjs'
import { Mailer } from './mailer.mjs'
import { Identity } from './identity.mjs'
export const N = 'n'.repeat(48), WEB = 'web.apps.googleusercontent.com', IOS = 'ios.apps.googleusercontent.com'
const sha = (s, f = 'hex') => createHash('sha256').update(s).digest(f), pair = () => generateKeyPairSync('rsa', { modulusLength: 2048 })

export function fakes(store) {
  const K = { apple: pair(), google: pair() }, bad = pair().privateKey, codes = new Map(), box = [], trades = { n: 0 }, down = { on: false }
  const jwks = p => async () => ({ keys: [{ ...K[p].publicKey.export({ format: 'jwk' }), kid: 'k' }] }), e = x => Buffer.from(JSON.stringify(x)).toString('base64url')
  const token = (p, sub, o = {}, key = K[p].privateKey, alg = 'RS256') => { const t = Date.now() / 1000 | 0, d = e({ alg, kid: 'k' }) + '.' + e({ iss: p === 'apple' ? 'https://appleid.apple.com' : 'https://accounts.google.com', aud: p === 'apple' ? BUNDLE : WEB, sub, iat: t, exp: t + 600, nonce: sha(N), ...o }); return d + '.' + sign('sha256', Buffer.from(d), key).toString('base64url') }
  // Google の1回限りのコード。本物と同じ所(宛先、鍵、戻り先、頼んだ画面)を見てから証明に替える
  const trade = async b => { trades.n++; const c = codes.get(b.code); codes.delete(b.code); return c && b.client_id === WEB && b.client_secret === 'himitsu' && b.redirect_uri === c.redirect && sha(b.code_verifier, 'base64url') === c.challenge ? { id_token: c.token } : { error: 'invalid_grant' } }
  const web = (sub, redirect, o) => { const code = 'c' + codes.size + Math.random(), verifier = 'v'.repeat(43) + Math.random(); codes.set(code, { token: token('google', sub, o), redirect, challenge: sha(verifier, 'base64url') }); return { code, verifier, nonce: N } }
  const mail = new Mailer({ key: 'kagi', from: 'noir@example.com', call: async (url, o) => { assert.equal(url, 'https://api.brevo.com/v3/smtp/email'); assert.equal(o.headers['api-key'], 'kagi'); const b = JSON.parse(o.body); if (down.on) return { ok: false, status: 402, json: async () => ({ code: 'not_enough_credits' }) }; assert(b.htmlContent.includes(b.subject === 'NOIR 9 の登録番号' && '<br>')); box.push({ to: b.to[0].email, code: /は (\d{6}) です/.exec(b.textContent)[1], text: b.textContent }); return { ok: true, status: 201 } } })
  const ids = new Identity({ store, apple: new AppleId({ aud: BUNDLE, load: jwks('apple') }), google: new GoogleId({ web: WEB, ios: IOS, secret: 'himitsu', load: jwks('google'), trade }), mail })
  return { ids, token, codes, trades, box, down, bad, web }
}
