// アカウント・所持品・装備の保存(PostgreSQL)。接続先は環境変数 DATABASE_URL。
// 所有と装備の可否はここ(サーバー)で決める。ブラウザから届いた値は信用しない。
import pg from 'pg'
import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto'
import { MIGRATIONS } from './schema.mjs'
import { starterKit, starterEquipment, applyEquip, publicEquipment } from '../cosmetics/catalog.mjs'

const sha = s => createHash('sha256').update(s).digest('hex')
const STARTER_KEY = 'starter:v1'
const AVATAR_LIMITS = { face: 5, skin: 5, hairColor: 7, build: 2, mood: 4, beard: 4 }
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

  // ゲストの新規登録。picks は初回に選んだアバター・衣装・髪型(任意)
  async register(picks = {}) {
    const secret = randomBytes(24).toString('base64url')
    const publicId = randomBytes(9).toString('base64url')
    const name = NAMES[randomInt(NAMES.length)] + randomInt(100, 1000)
    const player = await this.tx(async c => {
      const p = (await c.query('insert into players(public_id,display_name) values($1,$2) returning id,public_id,display_name', [publicId, name])).rows[0]
      await c.query('insert into player_devices(player_id,secret_hash) values($1,$2)', [p.id, sha(secret)])
      await this.grantStarters(p.id, c)
      const eq = starterEquipment(this.catalog, publicId, picks)
      await c.query('insert into user_equipment(player_id,equipment) values($1,$2) on conflict(player_id) do nothing', [p.id, JSON.stringify(eq)])
      await c.query('insert into user_avatar_settings(player_id,settings) values($1,$2) on conflict(player_id) do nothing', [p.id, JSON.stringify(defaultAvatar(publicId))])
      return p
    })
    return { token: player.public_id + '.' + secret, player }
  }

  // 合言葉の確認。token は "公開ID.合言葉"
  async auth(token) {
    if (typeof token !== 'string' || token.length > 120) return null
    const [pid, secret] = token.split('.')
    if (!pid || !secret) return null
    const r = await this.q(`select p.id,p.public_id,p.display_name,p.status,p.is_admin,d.id as device,d.secret_hash from players p join player_devices d on d.player_id=p.id
      where p.public_id=$1 and d.secret_hash=$2 and d.revoked_at is null`, [pid, sha(secret)])
    const row = r.rows[0]
    if (!row || row.status !== 'active') return null
    const a = Buffer.from(row.secret_hash), b = Buffer.from(sha(secret))
    if (a.length !== b.length || !timingSafeEqual(a, b)) return null
    this.q('update players set last_seen_at=now() where id=$1', [row.id]).catch(() => { })
    this.q('update player_devices set last_seen_at=now() where id=$1', [row.device]).catch(() => { })
    return { id: row.id, publicId: row.public_id, name: row.display_name, admin: row.is_admin }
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
      const p = (await c.query("select id,public_id from players where id=$1 and status='active'", [r.rows[0].player_id])).rows[0]
      if (!p) return null
      const secret = randomBytes(24).toString('base64url')
      await c.query('insert into player_devices(player_id,secret_hash) values($1,$2)', [p.id, sha(secret)])
      return { token: p.public_id + '.' + secret }
    })
  }

  // 卓で他の人に見せる装備(共有する部位だけ)
  async publicLook(user) {
    const r = await this.q('select equipment from user_equipment where player_id=$1', [user.id])
    return publicEquipment(r.rows[0]?.equipment || starterEquipment(this.catalog, user.publicId))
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
