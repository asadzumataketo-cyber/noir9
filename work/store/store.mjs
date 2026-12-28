import {available,spendBonus} from '../season/bonus.mjs'
// アカウント・所持品・装備の保存(PostgreSQL)。接続先は環境変数 DATABASE_URL。
// 所有と装備の可否はここ(サーバー)で決める。ブラウザから届いた値は信用しない。
import pg from 'pg'
import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto'
import { MIGRATIONS } from './schema.mjs'
import { stopShare } from '../roulette.mjs'
import { starterKit, starterEquipment, applyEquip, publicEquipment } from '../cosmetics/catalog.mjs'

const sha = s => createHash('sha256').update(s).digest('hex')
const STARTER_KEY = 'starter:v1'
// dye: ラウンジの「衣装の色」(0 は衣装そのまま、1〜8 は avatar/noir-rig.mjs の DYES)
const AVATAR_LIMITS = { face: 5, skin: 5, hairColor: 7, build: 2, mood: 4, beard: 4, dye: 8 }
// 保有チップの配り方(案。参加費20万〜1億に合わせた桁)。最初の分と、1日1回(日本時間)のログインの分
export const WALLET = { start: 200000, login: 50000 }
// 保有チップが増える理由は、ここにあるものだけ。mission=毎日と週の課題、season=シーズンパスの無料の報酬、ticket=くじの当たり(チケットはログインと無料の課題でだけ配り、売らない。ticket/box.mjs)。
// チップを直接売る道と、ほかの買い物から増やす道は作らない
export const FREE_KINDS = ['start', 'login', 'refund', 'prize', 'mission', 'season', 'ticket']
// 日本時間の日付(ログインの分を1日1回にするため)
const jstDay = (t = Date.now()) => new Date(t + 9 * 3600e3).toISOString().slice(0, 10)
const NAMES = ['Orion', 'Sirius', 'Luna', 'Atlas', 'Nova', 'Leo', 'Vega', 'Rigel', 'Sol', 'Mira', 'Altair', 'Spica', 'Polaris', 'Zeno', 'Ares', 'Nero', 'Kronos', 'Io']

export class Store {
  constructor(url, catalog, opts = {}) {
    this.catalog = catalog
    this.pool = new pg.Pool({ connectionString: url, max: opts.max || 4, idleTimeoutMillis: 30000, connectionTimeoutMillis: 15000 })
    this.pool.on('error', e => console.warn('NOIR DB', e.message))
  }
  q(text, args) { return this.pool.query(text, args) }
  async tx(fn) {
    const c = await this.pool.connect()
    try { await c.query('begin'); const r = await fn(c); await c.query('commit'); return r }
    catch (e) { await c.query('rollback').catch(() => { }); throw e }
    finally { c.release() }
  }
  async close() { await this.pool.end() }

  // 表を作る(なければ)・アイテムとBOTを台帳から同期する
  async init(roster = []) {
    await this.q('create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())')
    for (const [name, sql] of MIGRATIONS) {
      await this.tx(async c => {
        // 複数のサーバーが同時に起動しても1回だけ流す
        await c.query('select pg_advisory_xact_lock(9090901)')
        const done = await c.query('select 1 from schema_migrations where name=$1', [name])
        if (done.rowCount) return
        await c.query(sql)
        await c.query('insert into schema_migrations(name) values($1)', [name])
      })
    }
    await this.syncItems()
    if (roster.length) await this.syncBots(roster)
  }

  async syncItems() {
    const items = this.catalog.items
    await this.tx(async c => {
      for (const it of items) await c.query(`insert into cosmetic_items(item_id,name,category,slot,description,rarity,model_path,texture_path,thumbnail_path,animation,obtain,season_id,is_starter,published,rig,sort_order,version,art,look,synced_at)
        values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,now())
        on conflict(item_id) do update set name=excluded.name,category=excluded.category,slot=excluded.slot,description=excluded.description,rarity=excluded.rarity,
        model_path=excluded.model_path,texture_path=excluded.texture_path,thumbnail_path=excluded.thumbnail_path,animation=excluded.animation,obtain=excluded.obtain,
        season_id=excluded.season_id,is_starter=excluded.is_starter,published=excluded.published,rig=excluded.rig,sort_order=excluded.sort_order,version=excluded.version,
        art=excluded.art,look=excluded.look,synced_at=now() where cosmetic_items.version<>excluded.version or cosmetic_items.published<>excluded.published or cosmetic_items.art<>excluded.art`,
        [it.id, it.name, it.category, it.slot, it.description || '', it.rarity, it.model, it.texture, it.thumbnail, it.animation && JSON.stringify(it.animation), JSON.stringify(it.obtain), it.season, it.starter, it.published, it.rig, it.order, it.version, it.art, JSON.stringify(it.look || {})])
      // マニフェストから消えたアイテムは行を残したまま非公開にする(持っている人の記録は消さない)
      await c.query('update cosmetic_items set published=false where not (item_id = any($1))', [items.map(i => i.id)])
    })
  }

  async syncBots(roster) {
    await this.tx(async c => {
      for (const b of roster) {
        await c.query(`insert into bot_profiles(bot_id,name,country_code,bot_type,style) values($1,$2,$3,$4,$5)
          on conflict(bot_id) do update set name=excluded.name,country_code=excluded.country_code,bot_type=excluded.bot_type,style=excluded.style,updated_at=now()`,
          [b.id, b.name, b.cc, b.type, JSON.stringify(b.style)])
        // 運営が装備を変えた BOT は上書きしない(初回だけ入れる)
        await c.query('insert into bot_equipment(bot_id,equipment) values($1,$2) on conflict(bot_id) do nothing', [b.id, JSON.stringify(b.equipment)])
      }
    })
  }
  // 運営が変えた BOT の装備と稼働停止を読む
  // BOT の戦績をまとめて保存する(卓の進行は止めない)
  async saveBotGrowth(list) {
    if (!list.length) return
    await this.tx(async c => { for (const b of list) await c.query('update bot_profiles set growth=$2, updated_at=now() where bot_id=$1', [b.id, JSON.stringify(b.growth)]) })
  }
  async botOverrides() {
    const r = await this.q('select p.bot_id,p.enabled,p.growth,e.equipment from bot_profiles p left join bot_equipment e using(bot_id)')
    return r.rows
  }

  // ゲストの新規登録。picks は初回に選んだアバター・衣装・髪型(任意)。tx があれば、その処理の中で作る(登録の方法を同時に付けるため)
  async register(picks = {}, tx = null) {
    const secret = randomBytes(24).toString('base64url')
    const publicId = randomBytes(9).toString('base64url')
    const name = NAMES[randomInt(NAMES.length)] + randomInt(100, 1000)
    const run = async c => {
      const p = (await c.query('insert into players(public_id,display_name) values($1,$2) returning id,public_id,display_name', [publicId, name])).rows[0]
      await this.memberNo(p.id, c)
      await c.query('insert into player_devices(player_id,secret_hash) values($1,$2)', [p.id, sha(secret)])
      await this.grantStarters(p.id, c)
      const eq = starterEquipment(this.catalog, publicId, picks)
      await c.query('insert into user_equipment(player_id,equipment) values($1,$2) on conflict(player_id) do nothing', [p.id, JSON.stringify(eq)])
      await c.query('insert into user_avatar_settings(player_id,settings) values($1,$2) on conflict(player_id) do nothing', [p.id, JSON.stringify(defaultAvatar(publicId))])
      return p
    }
    const player = await (tx ? run(tx) : this.tx(run))
    return { token: player.public_id + '.' + secret, player }
  }

  // 合言葉の確認。token は "公開ID.合言葉"。運営が止めたアカウントは通さない(suspended:true の時だけ、印を付けて返す。退会と、止まった理由を見せるため)
  async auth(token, { suspended = false } = {}) {
    if (typeof token !== 'string' || token.length > 120) return null
    const [pid, secret] = token.split('.')
    if (!pid || !secret) return null
    const r = await this.q(`select p.id,p.public_id,p.display_name,p.status,p.is_admin,d.id as device,d.secret_hash from players p join player_devices d on d.player_id=p.id
      where p.public_id=$1 and d.secret_hash=$2 and d.revoked_at is null`, [pid, sha(secret)])
    const row = r.rows[0]
    if (!row || row.status !== 'active' && !(suspended && row.status === 'suspended')) return null
    const a = Buffer.from(row.secret_hash), b = Buffer.from(sha(secret))
    if (a.length !== b.length || !timingSafeEqual(a, b)) return null
    this.q('update players set last_seen_at=now() where id=$1', [row.id]).catch(() => { })
    this.q('update player_devices set last_seen_at=now() where id=$1', [row.device]).catch(() => { })
    return { id: row.id, publicId: row.public_id, name: row.display_name, admin: row.is_admin, ...(row.status === 'suspended' && { suspended: true, admin: false }) }
  }

  // 会員番号(始めた順)。無い人にだけ、次の番号を付ける
  async memberNo(playerId, c = null) {
    if (!c) return this.tx(c => this.memberNo(playerId, c))
    const n = (await c.query("update counters set value=value+1 where name='member_no' and exists(select 1 from players where id=$1 and member_no is null) returning value", [playerId])).rows[0]
    if (n) await c.query('update players set member_no=$2 where id=$1 and member_no is null', [playerId, n.value])
    return Number((await c.query('select member_no from players where id=$1', [playerId])).rows[0].member_no)
  }

  // 初期アイテムを配る。何度呼んでも重複しない(既存ユーザーにも、初期アイテムが増えたら足される)
  async grantStarters(playerId, c = null) {
    const run = async c => {
      for (const id of starterKit(this.catalog).grant) await this.grant(playerId, id, STARTER_KEY, 'grant', c)
    }
    return c ? run(c) : this.tx(run)
  }
  // 1つ付与する(冪等)。持っていれば何もしない
  async grant(playerId, itemId, sourceKey, kind = 'grant', c = this.pool, note = null) {
    if (!this.catalog.byId.has(itemId)) throw new Error('不明なアイテム ' + itemId)
    const t = await c.query('insert into inventory_transactions(player_id,item_id,kind,source_key,note) values($1,$2,$3,$4,$5) on conflict do nothing returning id', [playerId, itemId, kind, sourceKey, note])
    await c.query('insert into user_inventory(player_id,item_id,source_key) values($1,$2,$3) on conflict do nothing', [playerId, itemId, sourceKey])
    return t.rowCount > 0
  }

  async owned(playerId, c = this.pool) {
    const r = await c.query('select item_id from user_inventory where player_id=$1', [playerId])
    return new Set(r.rows.map(x => x.item_id))
  }

  async me(user) {
    const [inv, eq, av] = await Promise.all([
      this.q('select item_id,granted_at from user_inventory where player_id=$1 order by granted_at', [user.id]),
      this.q('select equipment from user_equipment where player_id=$1', [user.id]),
      this.q('select settings from user_avatar_settings where player_id=$1', [user.id]),
    ])
    return {
      id: user.publicId, name: user.name, admin: !!user.admin,
      inventory: inv.rows.map(r => r.item_id),
      equipment: eq.rows[0]?.equipment || starterEquipment(this.catalog, user.publicId),
      avatar: av.rows[0]?.settings || defaultAvatar(user.publicId),
    }
  }

  // 装備の変更。持ち物と部位をサーバーで確かめる。行をロックして同時の変更でも壊れないようにする
  async equip(user, change) {
    return this.tx(async c => {
      const cur = (await c.query('select equipment from user_equipment where player_id=$1 for update', [user.id])).rows[0]?.equipment || starterEquipment(this.catalog, user.publicId)
      const r = applyEquip(this.catalog, await this.owned(user.id, c), cur, change)
      if (!r.ok) return r
      await c.query('insert into user_equipment(player_id,equipment,updated_at) values($1,$2,now()) on conflict(player_id) do update set equipment=excluded.equipment,updated_at=now()', [user.id, JSON.stringify(r.equipment)])
      return r
    })
  }

  async setAvatar(user, settings) {
    const s = cleanAvatar(settings)
    if (!s) return { ok: false, error: 'アバターの設定が不正' }
    await this.q('insert into user_avatar_settings(player_id,settings,updated_at) values($1,$2,now()) on conflict(player_id) do update set settings=excluded.settings,updated_at=now()', [user.id, JSON.stringify(s)])
    return { ok: true, avatar: s }
  }

  // 別の端末への引き継ぎ: 10分だけ有効な8文字のコード
  async transferCode(user) {
    const code = Array.from({ length: 8 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[randomInt(32)]).join('')
    await this.q("insert into transfer_codes(code_hash,player_id,expires_at) values($1,$2,now()+interval '10 minutes')", [sha(code), user.id])
    return { code, minutes: 10 }
  }
  async redeem(code) {
    if (typeof code !== 'string' || !/^[A-Z2-9]{8}$/.test(code.toUpperCase())) return null
    return this.tx(async c => {
      const r = await c.query('update transfer_codes set used_at=now() where code_hash=$1 and used_at is null and expires_at>now() returning player_id', [sha(code.toUpperCase())])
      if (!r.rowCount) return null
      const p = (await c.query("select id,public_id from players where id=$1 and status in ('active','suspended')", [r.rows[0].player_id])).rows[0]
      if (!p) return null
      const secret = randomBytes(24).toString('base64url')
      await c.query('insert into player_devices(player_id,secret_hash) values($1,$2)', [p.id, sha(secret)])
      return { token: p.public_id + '.' + secret }
    })
  }

  // 保有チップ(ゲーム内通貨)。はじめて読むときに最初の分、1日1回(日本時間)ログインの分を入れる。today は今それを受け取ったか
  async wallet(playerId) {
    return this.tx(async c => {
      await c.query('insert into wallets(player_id,chips) values($1,0) on conflict do nothing', [playerId])
      let w = (await c.query('select chips from wallets where player_id=$1 for update', [playerId])).rows[0]
      let chips = Number(w.chips)
      const add = async (amount, kind, ref) => {
        const t = await c.query('insert into wallet_transactions(player_id,amount,balance,kind,ref) values($1,$2,$3,$4,$5) on conflict do nothing returning id', [playerId, amount, chips + amount, kind, ref])
        if (t.rowCount) { chips += amount; await c.query('update wallets set chips=$2,updated_at=now() where player_id=$1', [playerId, chips]) }
        return t.rowCount > 0
      }
      await add(WALLET.start, 'start', 'start:v1')
      const today = await add(WALLET.login, 'login', 'login:' + jstDay())
      return { chips, ...(today && { today: WALLET.login }) }
    })
  }
  // 支払い。大会は参加無料になり、今これを使う所はない(前の参加費の記録と払い戻しの試験に使う)。残高が足りなければ ok:false。同じ ref は1回だけ
  async debit(playerId, amount, ref, kind = 'entry', event = null) {
    await this.wallet(playerId)
    return this.tx(async c => {
      const chips = Number((await c.query('select chips from wallets where player_id=$1 for update', [playerId])).rows[0].chips)
      const dup = await c.query('select 1 from wallet_transactions where player_id=$1 and ref=$2', [playerId, ref])
      if (dup.rowCount) return { ok: true, chips, dup: true }
      if (chips < amount) return { ok: false, chips }
      await c.query('insert into wallet_transactions(player_id,amount,balance,kind,ref,event) values($1,$2,$3,$4,$5,$6)', [playerId, -amount, chips - amount, kind, ref, event])
      await c.query('update wallets set chips=$2,updated_at=now() where player_id=$1', [playerId, chips - amount])
      return { ok: true, chips: chips - amount }
    })
  }
  // 入金(払い戻し・賞金)。同じ ref は1回だけ
  // 増える理由は FREE_KINDS だけ(上の決まり)
  async credit(playerId, amount, ref, kind, event = null, tx = null) {
    if (!FREE_KINDS.includes(kind)) throw new Error('保有チップに入れられない種類 ' + kind)
    const run = async c => {
      await c.query('insert into wallets(player_id,chips) values($1,0) on conflict do nothing', [playerId])
      const chips = Number((await c.query('select chips from wallets where player_id=$1 for update', [playerId])).rows[0].chips)
      const t = await c.query('insert into wallet_transactions(player_id,amount,balance,kind,ref,event) values($1,$2,$3,$4,$5,$6) on conflict do nothing returning id', [playerId, amount, chips + amount, kind, ref, event])
      if (!t.rowCount) return { ok: true, chips, dup: true }
      await c.query('update wallets set chips=$2,updated_at=now() where player_id=$1', [playerId, chips + amount])
      return { ok: true, chips: chips + amount }
    }
    return tx ? run(tx) : this.tx(run)
  }
  // 賞金を配り終えた印。payouts は [{playerId, amount, place}]。印と入金を1つの処理で行い、2回目は何もしない
  async settle(event, pool, entries, payouts, tx = null) {
    const run = async c => {
      const m = await c.query('insert into tourney_settlements(event,pool,entries) values($1,$2,$3) on conflict do nothing returning event', [event, pool, entries])
      if (!m.rowCount) return false
      // 財布は番号の順に押さえる(2つの大会を同時に配っても、互いに待ち合って止まらない)
      for (const x of [...payouts].sort((a, b) => Number(a.playerId) - Number(b.playerId))) {
        await c.query('insert into wallets(player_id,chips) values($1,0) on conflict do nothing', [x.playerId])
        const chips = Number((await c.query('select chips from wallets where player_id=$1 for update', [x.playerId])).rows[0].chips)
        const t = await c.query('insert into wallet_transactions(player_id,amount,balance,kind,ref,event) values($1,$2,$3,$4,$5,$6) on conflict do nothing returning id', [x.playerId, x.amount, chips + x.amount, 'prize', 't:' + event + ':prize:' + x.place, event])
        if (t.rowCount) await c.query('update wallets set chips=$2,updated_at=now() where player_id=$1', [x.playerId, chips + x.amount])
      }
      return true
    }
    return tx ? run(tx) : this.tx(run)
  }
  // 起動時: 参加費があった時の大会で、精算されていない物(再起動で消えた大会)の参加費を払い戻す。参加無料の大会には kind='entry' の記録がないので関係しない。走っている大会がない起動直後にだけ呼ぶ
  async refundOrphans(before = new Date()) {
    const r = await this.q(`select t.player_id,t.amount,t.ref,t.event from wallet_transactions t
      where t.kind='entry' and t.event is not null and t.created_at < $1 and not exists (select 1 from tourney_settlements s where s.event=t.event and s.entries>0)
      and not exists (select 1 from wallet_transactions x where x.player_id=t.player_id and x.ref=t.ref||':refund')`, [before])
    // 戻した大会には「精算済み(参加者0)」の印を先に付ける。入れ替えの間に前のサーバーで大会が終わっても、払い戻しと賞金の両方は入らない
    let n = 0
    for (const ev of new Set(r.rows.map(x => x.event))) {
      const m = await this.q('insert into tourney_settlements(event,pool,entries) values($1,0,0) on conflict(event) do update set settled_at=now() where tourney_settlements.entries=0 returning event', [ev])
      if (m.rowCount) for (const x of r.rows.filter(x => x.event === ev)) { await this.credit(x.player_id, -Number(x.amount), x.ref + ':refund', 'refund', x.event); n++ }
    }
    return n
  }

  // NOIR 9 の大会(参加無料)が始まった時: 出た記録(同じ大会は1人1件)と、大会の記録を1つの処理で残す。片方だけ残ることはない
  async extraEntries(pid) {return (await available(this.pool,pid,'entry')).length}
  async startRun(run, kind, pids, value, limit=0) {
    return this.tx(async c => {
      if(limit)for(const pid of [...new Set(pids)].sort()){
        await c.query('select id from players where id=$1 for update',[pid])
        const r=(await c.query('select count(*)::int as n,bool_or(event=$2) as seen from tourney_entries where player_id=$1 and created_at>=$3',[pid,run,new Date(jstDay()+'T00:00:00+09:00')])).rows[0]
        // 参加受付と開始の間の返金でも既に開始した卓の記録・精算は止めない
        if(!r.seen && r.n>=limit && !await spendBonus(c,pid,'entry',run))console.warn('大会開始時に追加券失効',run)
      }
      if (pids.length) await c.query('insert into tourney_entries(event,kind,player_id) select $1,$2,unnest($3::bigint[]) on conflict do nothing', [run, kind, pids])
      await this.markRun(run, value, c)
    })
  }
  // 今日(日本時間)出た大会の種類を、出た回数だけ並べて返す。途中で止まった大会も、賞金を配るので数える
  async runsToday(playerId, now = Date.now()) {
    const day = new Date(jstDay(now) + 'T00:00:00+09:00')
    return (await this.q('select kind from tourney_entries where player_id=$1 and created_at>=$2', [playerId, day])).rows.map(r => r.kind)
  }
  // サーバーが止まって続けられなくなった大会を見つけて、残っていた人で賞金を等分する(roulette.mjs の stopShare)。
  // 動いている大会は official.mjs が記録を書き続けるので、sec 秒より長く書かれていない物だけが止まった大会。live は自分が動かしている大会。
  // 配るのと「止まった」印は1つの処理で、同じ大会に2回は入らない(tourney_settlements)。終わったのに賞金を渡す前に止まった大会は、順位どおりに渡す。
  // 返す left は、まだ動いているかもしれない、ほかのサーバーの大会の数
  async stopRuns({ sec = 90, live = [] } = {}) {
    const old = 'updated_at<now()-make_interval(secs=>$2)', keys = live.map(x => 'tourney:' + x)
    const open = (await this.q(`select key,${old} as old from admin_settings a where key like 'tourney:%' and value->>'free'='true' and value->>'state' in ('started','done') and not key=any($1::text[])
      and (value->>'state'='started' or not exists (select 1 from tourney_settlements s where s.event=substr(a.key,9)))`, [keys, sec])).rows
    const paid = []
    let left = open.filter(x => !x.old).length
    for (const { key } of open.filter(x => x.old)) await this.tx(async c => {
      const v = (await c.query(`select value from admin_settings where key=$1 and ${old} and value->>'state'<>'stopped' for update skip locked`, [key, sec])).rows[0]?.value, run = key.slice(8)
      if (!v) return
      const pids = (await c.query('select player_id from tourney_entries where event=$1', [run])).rows.map(x => String(x.player_id)), here = p => pids.includes(String(p))   // 退会した人には渡さない
      const alive = (v.alive || []).filter(here), list = stopShare(v.prizes || [], v.places || [], alive).filter(x => here(x.playerId))
      const now = await this.settle(run, v.total || 0, pids.length, list, c)
      await c.query('update admin_settings set value=value||$2::jsonb where key=$1', [key, JSON.stringify(now && alive.length ? { state: 'stopped', paid: list.map(x => ({ pid: x.playerId, amount: x.amount, place: x.place })) } : { state: 'done' })])
      if (now) paid.push({ run, list })
    }).catch(e => { left++; console.warn('NOIR 止まった大会の賞金', key, e.message) })   // 1つが失敗しても、ほかの大会は配る。失敗した分は次の見直しで
    return { paid, left }
  }

  // 運営の設定(admin_settings)。大会の予定表に使う
  async setting(key) { return (await this.q('select value from admin_settings where key=$1', [key])).rows[0]?.value ?? null }
  async saveSetting(key, value) { await this.q('insert into admin_settings(key,value) values($1,$2) on conflict(key) do update set value=excluded.value,updated_at=now()', [key, JSON.stringify(value)]) }
  // 運営の大会の記録(ルーレットの結果と順位)。1つの大会に1行
  // 止まった大会として配り終えた記録(stopped)は書き換えない
  async markRun(run, value, c = this.pool) { await c.query("insert into admin_settings(key,value) values($1,$2) on conflict(key) do update set value=excluded.value,updated_at=now() where admin_settings.value->>'state' is distinct from 'stopped'", ['tourney:' + run, JSON.stringify(value)]) }
  async pruneRuns() { await this.q("delete from admin_settings where key like 'tourney:%' and updated_at<now()-interval '90 days'") }   // 90日より古い記録は片付ける

  // 卓で他の人に見せる装備(共有する部位だけ)
  async publicLook(user) {
    const r = await this.q('select e.equipment, a.settings from players p left join user_equipment e on e.player_id=p.id left join user_avatar_settings a on a.player_id=p.id where p.id=$1', [user.id])
    const out = publicEquipment(r.rows[0]?.equipment || starterEquipment(this.catalog, user.publicId))
    // 卓の人物(NOIR9-Rig)の衣装の色。0 は衣装そのまま
    const dye = r.rows[0]?.settings?.dye
    if (Number.isInteger(dye) && dye > 0 && dye <= AVATAR_LIMITS.dye) out.dye = dye
    return out
  }
}

export function defaultAvatar(seed) {
  let h = 0; for (const c of String(seed)) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return { face: h % 6, skin: (h >>> 3) % 6, hairColor: (h >>> 6) % 8, build: (h >>> 9) % 3, mood: 0, beard: 0 }
}
function cleanAvatar(s) {
  if (!s || typeof s !== 'object') return null
  const out = {}
  for (const [k, max] of Object.entries(AVATAR_LIMITS)) {
    const v = s[k] ?? 0
    if (!Number.isInteger(v) || v < 0 || v > max) return null
    out[k] = v
  }
  return out
}
