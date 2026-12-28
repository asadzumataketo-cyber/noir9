// 買い物・返金・Apple のアカウントとのつながり・退会。どれもサーバーで確かめて決める。
// 買い物は「見た目の報酬の列を開ける」だけ。保有チップには、ここから一切つながない。
import { createHash, randomBytes } from 'node:crypto'
import { verifyJws, APPLE_ROOT_G3 } from './apple.mjs'
import { REWARDS } from '../season/rewards.mjs'

export const BUNDLE = 'com.asazumataketo.noir9'
export const PRODUCT = { 's1': 'com.asazumataketo.noir9.pass.s1' }
const PLUS = REWARDS.filter(r => r.track === 'plus').map(r => r.item)
// 年齢ごとの1か月の上限(本人の仕様)。16歳未満 5,000円、16〜17歳 20,000円
export const cap = age => age < 16 ? 5000 : age < 18 ? 20000 : Infinity
export const ageAt = (ym, now) => { const [y, m] = ym.split('-').map(Number), d = new Date(now + 9 * 3600e3); return d.getUTCFullYear() - y - (d.getUTCMonth() + 1 <= m ? 1 : 0) }   // 誕生月のうちは、まだ前の年齢として見る
const sha = s => createHash('sha256').update(s).digest('hex')
// 店に渡す本人の印(UUID の形)。購入の記録に入って戻ってくるので、だれの買い物か分かる
export const buyerToken = publicId => { const h = sha('noir9:' + publicId); return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}` }

export class Shop {
  // sandbox: 試験の買い物(TestFlight と審査)を使えるようにするか。本番では、ふだん false
  constructor({ store, book, apple = null, sandbox = false, root = APPLE_ROOT_G3, now = Date.now }) { Object.assign(this, { store, book, apple, sandbox, root, now }) }

  // 買う前の確かめ: 売っているか、生まれた年と月、1か月の上限
  async ready(user, birth) {
    const s = this.book.season(), sale = this.book.sale(); if (!sale.on) return { error: '今は販売していません' }
    if (birth !== undefined) {
      if (!/^(19|20)\d\d-(0[1-9]|1[0-2])$/.test(birth) || ageAt(birth, this.now()) < 0 || ageAt(birth, this.now()) > 120) return { error: '生まれた年と月を確かめてください' }
      await this.store.q('insert into buyer_births(player_id,birth) values($1,$2) on conflict do nothing', [user.id, birth])   // 1回だけ。あとから変えて上限を越えられないように
    }
    const b = (await this.store.q('select birth from buyer_births where player_id=$1', [user.id])).rows[0]?.birth; if (!b) return { need: 'birth' }
    if ((await this.store.q("select 1 from purchases where player_id=$1 and season_id=$2 and status='active'", [user.id, s.id])).rowCount) return { error: 'もう買ってあります' }
    const spent = Number((await this.store.q("select coalesce(sum(price),0) n from purchases where player_id=$1 and status='active' and purchased_at >= date_trunc('month', to_timestamp($2/1000.0) at time zone 'Asia/Tokyo') at time zone 'Asia/Tokyo'", [user.id, this.now()])).rows[0].n)
    if (spent + sale.price > cap(ageAt(b, this.now()))) return { error: '今月に買える上限を超えます' }
    return { ok: true, product: PRODUCT.s1, token: buyerToken(user.publicId) }
  }

  // 店の記録(署名つき)を確かめて、買った物として書く。同じ記録が何度来ても1件
  async record(user, jws) {
    let t; try { t = verifyJws(jws, { root: this.root, now: this.now() }) } catch (e) { console.warn('NOIR shop', e.message); return { error: '購入を確かめられませんでした' } }
    const no = Object.entries(PRODUCT).find(([, p]) => p === t.productId)?.[0]
    if (t.bundleId !== BUNDLE || !no) return { error: 'このアプリの購入ではありません' }
    if (t.environment !== 'Production' && !this.sandbox) return { error: '試験用の購入は、ここでは使えません' }
    if (t.revocationDate) return { error: 'この購入は返金されています' }
    if (t.appAccountToken && t.appAccountToken.toLowerCase() !== buyerToken(user.publicId)) {
      const held = (await this.store.q('select player_id from purchases where transaction_id=$1', [String(t.originalTransactionId)])).rows[0]
      if (!held || String(held.player_id) !== String(user.id)) { if (!await this.free(t)) return { error: 'この購入は、別のアカウントで使われています' } }
    }
    const season = this.seasonOf(no); if (!season) return { error: 'シーズンが見つかりません' }
    const id = String(t.originalTransactionId || t.transactionId)
    return this.store.tx(async c => {
      const r = await c.query(`insert into purchases(transaction_id,store,environment,player_id,product_id,season_id,price,purchased_at) values($1,'apple',$2,$3,$4,$5,$6,to_timestamp($7/1000.0)) on conflict do nothing`, [id, t.environment, user.id, t.productId, season, this.book.sale().price, Number(t.originalPurchaseDate || t.purchaseDate)])
      const row = (await c.query('select p.player_id,p.status,x.status as owner from purchases p join players x on x.id=p.player_id where transaction_id=$1 for update of p', [id])).rows[0]
      if (row.status !== 'active') return { error: 'この購入は返金されています' }
      if (String(row.player_id) !== String(user.id)) { // 元のアカウントを退会していれば、今のアカウントへ結び直す
        if (row.owner !== 'deleted') return { error: 'この購入は、別のアカウントで使われています' }
        await c.query('update purchases set player_id=$2,updated_at=now() where transaction_id=$1', [id, user.id])
      }
      return { ok: true, fresh: r.rowCount > 0 }
    })
  }
  // その購入を持っているアカウントが、もう無いか
  async free(t) { const r = (await this.store.q('select x.status from purchases p join players x on x.id=p.player_id where transaction_id=$1', [String(t.originalTransactionId)])).rows[0]; return r?.status === 'deleted' }
  seasonOf(no) { return no === 's1' ? this.book.conf.first || this.book.season()?.id : null }

  // Apple からの知らせ(返金・返金の取り消し)。順番が逆でも、2回来ても同じ結果になる
  async notice(signed) {
    const n = verifyJws(signed, { root: this.root, now: this.now() }), t = n.data?.signedTransactionInfo && verifyJws(n.data.signedTransactionInfo, { root: this.root, now: this.now() })
    if (!t || t.bundleId !== BUNDLE || !['REFUND', 'REVOKE', 'REFUND_REVERSED'].includes(n.notificationType)) return { ok: true, skip: true }
    const id = String(t.originalTransactionId), on = n.notificationType === 'REFUND_REVERSED', at = Number(n.signedDate) || this.now()
    return this.store.tx(async c => {
      const p = (await c.query('select * from purchases where transaction_id=$1 for update', [id])).rows[0]
      if (!p) return { ok: true, unknown: true }
      if (p.noticed_at && +p.noticed_at >= at) return { ok: true, old: true }   // 古い知らせが後から届いた
      await c.query("update purchases set status=$2,noticed_at=to_timestamp($3/1000.0),updated_at=now() where transaction_id=$1", [id, on ? 'active' : 'refunded', at])
      if (!on) await this.takeBack(c, p.player_id, p.season_id, id)
      return { ok: true, status: on ? 'active' : 'refunded' }   // 取り消しで戻った報酬は、次に開いた時に届く
    })
  }
  // 有料の列の物だけを外す。無料の報酬・古参・チップには触らない
  async takeBack(c, player, season, ref) {
    const out = (await c.query('delete from user_inventory where player_id=$1 and item_id=any($2) and source_key like $3 returning item_id', [player, PLUS, `season:${season}:plus:%`])).rows.map(r => r.item_id)
    for (const i of out) await c.query("insert into inventory_transactions(player_id,item_id,kind,source_key,note) values($1,$2,'revoke',$3,'refund') on conflict do nothing", [player, i, 'refund:' + ref + ':' + Date.now()])
    const e = (await c.query('select equipment from user_equipment where player_id=$1 for update', [player])).rows[0]?.equipment; if (!e) return
    let hit = false; for (const [slot, id] of Object.entries(e)) if (out.includes(id)) { hit = true; e[slot] = slot === 'cards' ? 'cards.classic-2' : this.store.catalog.starters[slot]?.[0] || null }
    if (hit) await c.query('update user_equipment set equipment=$2,updated_at=now() where player_id=$1', [player, JSON.stringify(e)])
  }

  // ── Apple でサインイン ── つなぐ(今のアカウントを守る)/ 戻す(別の端末や、入れ直したあと)
  async sub(token, nonce) { if (!this.apple) throw Error('準備中'); return sha('apple:' + await this.apple.verify(token, nonce, this.now())) }
  async link(user, token, nonce) {
    let k; try { k = await this.sub(token, nonce) } catch (e) { console.warn('NOIR apple', e.message); return { error: 'サインインを確かめられませんでした' } }
    await this.store.q("insert into player_identities(provider,subject,player_id) values('apple',$1,$2) on conflict do nothing", [k, user.id])
    const own = (await this.store.q("select player_id from player_identities where provider='apple' and subject=$1", [k])).rows[0]
    if (!own) return { error: 'このアカウントは、別の Apple のアカウントとつながっています' }
    return String(own.player_id) === String(user.id) ? { ok: true, linked: true } : { other: true }   // すでに別の NOIR 9 のアカウントとつながっている → 画面で、切り替えるか聞く
  }
  async login(token, nonce) {
    let k; try { k = await this.sub(token, nonce) } catch (e) { console.warn('NOIR apple', e.message); return { error: 'サインインを確かめられませんでした' } }
    return this.store.tx(async c => {
      const p = (await c.query("select p.id,p.public_id from player_identities i join players p on p.id=i.player_id where i.provider='apple' and i.subject=$1 and p.status in ('active','suspended')", [k])).rows[0]
      if (!p) return { error: 'この Apple のアカウントとつながった NOIR 9 のアカウントは、まだありません' }
      const secret = randomBytes(24).toString('base64url'); await c.query('insert into player_devices(player_id,secret_hash) values($1,$2)', [p.id, sha(secret)])
      return { token: p.public_id + '.' + secret }
    })
  }
  async linked(user) { return (await this.store.q('select 1 from player_identities where player_id=$1', [user.id])).rowCount > 0 }

  // ── 退会 ── 名前・持ち物・進み・つながりを消す。買い物の記録と会員番号の欠番だけを残す(返金の対応と、番号を使い回さないため)
  async leave(user) {
    return this.store.tx(async c => {
      const id = user.id, p = (await c.query("select status from players where id=$1 for update", [id])).rows[0]; if (!['active', 'suspended'].includes(p?.status)) return { error: 'もう退会しています' }   // 運営が止めたアカウントでも、退会はできる
      // 退会した人が相手側の記録も消す。購入の保持方針は変更しない。
      for (const t of ['social_links', 'social_blocks', 'social_reports', 'social_invites'])
        await c.query(`delete from ${t} where player_id=$1 or peer_id=$1`, [id])
      for (const t of ['social_profiles', 'player_devices', 'transfer_codes', 'player_identities', 'user_inventory', 'inventory_transactions', 'user_equipment', 'user_avatar_settings', 'user_achievements', 'season_players', 'season_clears', 'season_hands', 'daily_progress', 'daily_opened', 'pass_spent', 'tickets', 'tourney_entries', 'wallet_transactions', 'wallets', 'buyer_births']) await c.query(`delete from ${t} where player_id=$1`, [id])
      await c.query("update players set status='deleted',display_name='退会した人',public_id='x'||id::text||'-'||substr(md5(random()::text),1,12) where id=$1", [id])
      return { ok: true }
    })
  }
}
