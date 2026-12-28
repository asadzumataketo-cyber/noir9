// 登録の方法(Apple・Google・メール)と NOIR 9 のアカウントをつなぐ(サーバー側)。3つとも、ここの同じ処理を通る。
//   link  今のアカウントに付ける(チップと持ち物はそのまま) / login 前のアカウントに戻る / enter 前の物があれば戻り、なければ新しく作る
// 本人の確かめ方だけが違う: Apple と Google は署名つきの証明(shop/apple.mjs・google.mjs)、メールは届いた6桁の番号。
// 同じメールの住所でも、方法が違えば別の物として扱い、勝手に合わせない。保存するのは番号や住所のハッシュだけ。
import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto'

const sha = s => createHash('sha256').update(s).digest('hex')
export const LABEL = { apple: 'Apple', google: 'Google', email: 'メール' }
// メールの番号: 分、入れられる回数、同じ住所へ送れる間隔(秒)、1時間と1日の通数
export const MAIL = { minutes: 10, tries: 5, gap: 60, hour: 5, day: 10 }
const no = error => ({ error })

// メールの住所を1つの形にする。形が違えば null
export function address(v) {
  const a = typeof v === 'string' ? v.trim().toLowerCase() : ''
  return a.length <= 254 && /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(a) ? a : null
}

export class Identity {
  // apple: AppleId / google: GoogleId / mail: Mailer。ない物の方法は使えない
  constructor({ store, apple = null, google = null, mail = null, now = Date.now }) { Object.assign(this, { store, apple, google, mail, now }) }

  // 画面に出してよい方法。google は、ボタンが使う公開の番号(クライアントID)
  view() { return { apple: !!this.apple, google: this.google?.web || null, email: !!this.mail } }

  // 本人の確かめ → この人の印。だめなら { error }
  async proof(provider, d, user = null) {
    if (!this[provider === 'email' ? 'mail' : provider]) return no('この方法は、まだ使えません')
    if (provider === 'email') return this.mailCheck(d, user)
    try { return { key: sha(provider + ':' + await this[provider].verify(provider === 'google' ? d : d.token, d.nonce, this.now())) } }
    catch (e) { console.warn('NOIR ' + provider, e.message); return no('サインインを確かめられませんでした') }
  }

  async link(user, provider, d) {
    const { key, error } = await this.proof(provider, d, user); if (error) return no(error)
    return this.store.tx(async c => {
      await this.hold(c, provider, key)
      if ((await c.query('select status from players where id=$1 for update', [user.id])).rows[0]?.status !== 'active') return no('もう一度ログインしてください')   // 退会と同時に押された時
      await c.query('insert into player_identities(provider,subject,player_id) values($1,$2,$3) on conflict do nothing', [provider, key, user.id])
      const own = (await c.query('select player_id from player_identities where provider=$1 and subject=$2', [provider, key])).rows[0]
      if (!own) return no('このアカウントは、別の ' + LABEL[provider] + ' のアカウントとつながっています')
      return String(own.player_id) === String(user.id) ? { ok: true, linked: true } : { other: true }   // すでに別の NOIR 9 のアカウントとつながっている → 画面で知らせる
    })
  }
  async login(provider, d) {
    const { key, error } = await this.proof(provider, d); if (error) return no(error)
    return this.store.tx(async c => await this.back(c, provider, key) || no('この ' + LABEL[provider] + ' とつながった NOIR 9 のアカウントは、まだありません'))
  }
  // 登録: 前のアカウントがあれば戻る。なければ、選んだ見た目で新しく作って付ける。同時に2回来ても1つしか作らない
  async enter(provider, d, picks = {}) {
    const { key, error } = await this.proof(provider, d); if (error) return no(error)
    return this.store.tx(async c => {
      await this.hold(c, provider, key)
      const old = await this.back(c, provider, key); if (old) return old
      const { token, player } = await this.store.register(picks || {}, c)
      await c.query('insert into player_identities(provider,subject,player_id) values($1,$2,$3)', [provider, key, player.id])
      return { token, fresh: true }
    })
  }
  hold(c, provider, key) { return c.query('select pg_advisory_xact_lock(hashtextextended($1,0))', [provider + ':' + key]) }
  // つながっているアカウントに、この端末を足す。運営が止めたアカウントも返すが、store.auth が通さないので、できるのは理由を見ることと退会だけ(shop.mjs の決まりと同じ)
  async back(c, provider, key) {
    const p = (await c.query("select p.id,p.public_id from player_identities i join players p on p.id=i.player_id where i.provider=$1 and i.subject=$2 and p.status in ('active','suspended')", [provider, key])).rows[0]
    if (!p) return null
    const secret = randomBytes(24).toString('base64url'); await c.query('insert into player_devices(player_id,secret_hash) values($1,$2)', [p.id, sha(secret)])
    return { token: p.public_id + '.' + secret }
  }

  // ── メール ── 登録のあるなしは答えない(送る物も、返す答えも同じ)。user は、今のアカウントに付ける時だけ
  async mailStart(email, user = null) {
    if (!this.mail) return no('この方法は、まだ使えません')
    const to = address(email); if (!to) return no('メールの住所を確かめてください')
    const key = sha('email:' + to), flow = randomBytes(24).toString('base64url'), code = String(randomInt(1e6)).padStart(6, '0')
    const stop = await this.store.tx(async c => {
      await this.hold(c, 'mail', key)
      await c.query("delete from email_codes where created_at<now()-interval '1 day'")
      const n = (await c.query(`select count(*)::int as day, count(*) filter (where created_at>now()-interval '1 hour')::int as hour,
        count(*) filter (where created_at>now()-make_interval(secs=>$2))::int as gap from email_codes where subject=$1`, [key, MAIL.gap])).rows[0]
      if (n.gap) return '続けて送れるのは1分に1回です。少し待ってください'
      if (n.hour >= MAIL.hour || n.day >= MAIL.day) return 'このメールには、しばらく送れません。時間をおいてください'
      await c.query('insert into email_codes(flow_hash,subject,code_hash,player_id,expires_at) values($1,$2,$3,$4,now()+make_interval(mins=>$5))', [sha(flow), key, sha(flow + ':' + code), user?.id ?? null, MAIL.minutes])
    })
    if (stop) return no(stop)
    try { await this.mail.send(to, code, MAIL.minutes) }
    catch (e) {
      console.warn('NOIR mail', e.message)   // 住所と番号は記録に出さない
      await this.store.q('delete from email_codes where flow_hash=$1', [sha(flow)])
      return no('メールを送れませんでした。時間をおいてください')
    }
    return { flow, minutes: MAIL.minutes }
  }
  // 番号の確かめ。入れた回数は、当たっても外れても先に数える(同時に何通り送っても上限を越えない)
  async mailCheck({ flow, code }, user) {
    if (typeof flow !== 'string' || flow.length > 64 || typeof code !== 'string' || !/^\d{6}$/.test(code)) return no('6桁の番号を入れてください')
    const id = sha(flow), row = (await this.store.q('update email_codes set tries=tries+1 where flow_hash=$1 and used_at is null and expires_at>now() and tries<$2 and player_id is not distinct from $3 returning code_hash,tries', [id, MAIL.tries, user?.id ?? null])).rows[0]
    if (!row) return no('この番号はもう使えません。新しい番号を送ってください')
    if (!timingSafeEqual(Buffer.from(row.code_hash), Buffer.from(sha(flow + ':' + code)))) return no(row.tries < MAIL.tries ? '番号が違います。あと' + (MAIL.tries - row.tries) + '回入れられます' : '番号が違います。新しい番号を送ってください')
    const used = (await this.store.q('update email_codes set used_at=now() where flow_hash=$1 and used_at is null returning subject', [id])).rows[0]
    return used ? { key: used.subject } : no('この番号はもう使えません。新しい番号を送ってください')
  }
}
