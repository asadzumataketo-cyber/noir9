// Google でサインインの確かめ(部品は足さない)。
//   ブラウザ: Google から戻った1回限りのコードを、サーバーが証明(id_token)に替える。替えるのに要る鍵(secret)はサーバーの環境変数だけに置く
//   アプリ: 部品が受け取った証明を、そのまま確かめる
// どちらも、署名・出した所・宛先・期限・合言葉(nonce)を同じ所(IdToken)で確かめる
import { createHash } from 'node:crypto'
import { IdToken } from '../shop/apple.mjs'

export class GoogleId extends IdToken {
  // web: ブラウザ用のクライアントID / ios: iPhone 用のクライアントID(なくてもよい)
  constructor({ web, secret, ios = null, trade = body => fetch('https://oauth2.googleapis.com/token', { method: 'POST', body: new URLSearchParams(body), signal: AbortSignal.timeout(8000) }).then(r => r.json()), ...o }) {
    super({ iss: ['https://accounts.google.com', 'accounts.google.com'], jwks: 'https://www.googleapis.com/oauth2/v3/certs', aud: [web, ios].filter(Boolean), ...o })
    Object.assign(this, { web, secret, trade })
  }
  // d: { token } か { code, verifier, redirect }。nonce は画面が作った値で、証明にはその SHA-256 が入っている
  async verify(d, nonce, now) {
    if (typeof nonce !== 'string' || /^[a-f0-9]{64}$/.test(nonce)) throw Error('合言葉が違う')   // ハッシュの方をそのまま送ってきた物は受けない
    let token = d.token
    if (d.code !== undefined) {
      if (![d.code, d.verifier, d.redirect].every(v => typeof v === 'string' && v && v.length < 2048)) throw Error('形が違う')
      const r = await this.trade({ grant_type: 'authorization_code', client_id: this.web, client_secret: this.secret, code: d.code, code_verifier: d.verifier, redirect_uri: d.redirect })
      if (!r.id_token) throw Error('コードを証明に替えられない ' + r.error)
      token = r.id_token
    }
    return super.verify(token, nonce, now)
  }
}
