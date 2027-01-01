// アカウントと着せ替えの HTTP API(/api/...)。保存先(DATABASE_URL)がないときは 503 を返し、
// ゲームの卓は今まで通り動く。所有・装備の判断はすべて store.mjs(サーバー)で行う。
//   GET  /api/catalog            アイテム一覧(公開中のみ)
//   POST /api/register {picks}   ゲスト登録 → {token, me}
//   GET  /api/me                 自分の所持品・装備・アバター
//   POST /api/equip {change}     装備の変更(試着はブラウザ内だけで、確定したときにここへ送る)
//   POST /api/avatar {settings}  顔・肌・髪色・体型など
//   GET  /api/wallet             保有チップ(ゲーム内通貨)の残高
//   GET・POST /api/tourneys      NOIR 9 が開く大会の予定(運営のアカウント players.is_admin だけ。official.mjs)
//   POST /api/players {op}       運営だけ: 人を探す・止める・戻す・賞金を取り消す(stops.mjs)
//   POST /api/transfer           別の端末への引き継ぎコードを作る
//   POST /api/redeem {code}      引き継ぎコードでこの端末を登録 → {token, me}
//   GET  /api/daily              毎日の課題3つの進みと、ログインの7日分(daily.mjs)。POST /api/daily/open {day} で「今日の分を見た」印を付ける(チップは動かない)
//   GET  /api/ticket             くじのチケットの枚数と、全部の確率(ticket/box.mjs)。POST /api/ticket/open {rarity,key,v} で1枚削る。閉じている間は 404
//   GET  /api/season             シーズンの段階・課題の一覧・報酬(正解は送らない)。/api/season/q?id=M18 は出題1問
//   POST /api/season/answer {id,choice} | wear {item,off} | seen
//   POST /api/shop/ready {birth?} | shop/purchase {jws} | account/delete {confirm}
//   GET  /api/signin             今使える登録の方法(account/identity.mjs)
//   POST /api/apple・google・email/ link(今のアカウントに付ける)・login(前のアカウントに戻る)・enter {picks}(なければ作る)
//        apple {token,nonce} | google {token,nonce} か {code,verifier,nonce} | email {flow,code}。番号は POST /api/email/start {email,link?} で送る
//   POST /api/apple/notifications Apple からの返金の知らせ(署名を確かめる。合言葉は要らない)
// 認証は Authorization: Bearer <token>(token は登録時に端末へ渡し、端末だけが持つ)
import { handleSocial } from './social/server.mjs'
import { starterKit } from './cosmetics/catalog.mjs'
import { trialKey } from './season/book.mjs'
import { maskId } from './mine.mjs'
import { stopText } from './stopnote.mjs'
import { currentSeason } from './ranked.mjs'

// 1分あたりの回数制限。登録・引き継ぎコードの入力・そのほかを別々に数える(一覧を見ただけで登録が断られないように)
const LIMITS = { '/api/register': 10, '/api/redeem': 10, '/api/season/q': 120, '/api/season/answer': 120, '/api/apple/notifications': 600, '/api/apple/login': 10, '/api/apple/enter': 10, '/api/google/login': 10, '/api/google/enter': 10, '/api/email/login': 20, '/api/email/enter': 20, '/api/email/start': 5, '/api/ticket/open': 120, '/api/me': 120, '/api/profile/me': 120, '/api/daily': 120, '/api/daily/open': 120, '/api/rankings': 120 }, OTHER = 60, WINDOW = 60000, MAIL_HOUR = 20   // メールを送るのは、1つの送り元で1時間に20通まで
const hits = new Map()
export function limited(ip, path, now = Date.now()) {
  const max = LIMITS[path] || OTHER, key = (LIMITS[path] ? path : '*') + ' ' + ip
  let h = hits.get(key)
  if (!h || now - h.t > WINDOW) hits.set(key, h = { t: now, n: 0 })
  h.n++
  if (hits.size > 5000) { for (const [k, v] of hits) if (now - v.t > WINDOW) hits.delete(k); if (hits.size > 20000) hits.clear() }
  return h.n > max
}
const mails = new Map()
function manyMails(ip, now = Date.now()) {
  const l = (mails.get(ip) || []).filter(t => now - t < 36e5)
  if (l.length < MAIL_HOUR) l.push(now)
  else return true
  mails.set(ip, l)
  if (mails.size > 5000) for (const [k, v] of mails) if (now - v.at(-1) > 36e5) mails.delete(k)
  return false
}
// 送り元の番号。x-forwarded-for は利用者が好きに書けるので信じない。公開先の Render では、手前の中継(Cloudflare)が
// 書き直す cf-connecting-ip を使う(RENDER は Render が必ず入れる環境変数)。それ以外では接続そのものの番号を使う
export function clientIp(req, onRender = !!process.env.RENDER) {
  const cf = onRender && String(req.headers['cf-connecting-ip'] || '').trim()
  return cf || (onRender && String(req.headers['x-forwarded-for'] || '').split(',')[0].trim()) || req.socket?.remoteAddress || ''
}

export function createApi({ store, catalog, allowOrigin, official = null, book = null, shop = null, daily = null, tickets = null, stops = null, ranked = null }) {
  const publicItems = JSON.stringify({
    version: 1,
    items: catalog.items.filter(i => i.published).map(({ id, name, category, slot, description, rarity, model, texture, thumbnail, animation, obtain, season, starter, rig, order, version, art, look }) =>
      ({ id, name, category, slot, description, rarity, model, texture, thumbnail, animation, obtain, season, starter, rig, order, version, art, look })),
    starters: starterKit(catalog).choose,
  })
  // シーズン。保存先のないお試し用では、端末ごとの合言葉(trial.…)で動く
  async function season(req, path, send) {
    try {
      const body = req.method === 'POST' ? await readJson(req).catch(() => null) : {}; if (!body) return send(400, { error: 'JSON が不正' })
      const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, ''), key = store ? null : trialKey(token)
      const user = store ? token && await store.auth(token) : book.trial && key ? { id: key } : null
      if (path === '/api/season' && req.method === 'GET') return send(200, await book.view(user?.id))
      if (!book.season()) return send(404, { error: '開催中のシーズンはありません' })
      if (!user) return send(401, { error: 'アカウントを作ると始められます' })
      if (path === '/api/season/q' && req.method === 'GET') { const q = book.ask(new URL(req.url, 'http://x').searchParams.get('id'), user.id); return q ? send(200, q) : send(404, { error: '課題が見つかりません' }) }
      if (req.method !== 'POST') return send(405, { error: 'method' })
      const r = path === '/api/season/answer' ? await book.answer(user.id, String(body.id), body.choice) : path === '/api/season/wear' ? await book.wear(user, String(body.item), body.off === true) : path === '/api/season/seen' ? { me: await book.seen(user.id) } : null
      return r ? send(r.error ? 400 : 200, r) : send(404, { error: 'not found' })
    } catch (e) { console.warn('NOIR season', path, e.message); return send(500, { error: '保存先に接続できませんでした。時間をおいてください' }) }
  }
  return async function handle(req, res, path) {
    const origin = req.headers.origin
    const head = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }
    if (origin && allowOrigin(origin, req)) Object.assign(head, { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'GET, POST', Vary: 'Origin' })
    const send = (code, body) => { res.writeHead(code, head); res.end(typeof body === 'string' ? body : JSON.stringify(body)) }
    if (req.method === 'OPTIONS') return send(204, '')
    if (origin && !allowOrigin(origin, req)) return send(403, { error: 'origin' })
    if (limited(clientIp(req), path)) return send(429, { error: '少し時間をおいてください' })
    if (path === '/api/catalog' && req.method === 'GET') return send(200, publicItems)
    // 運営が止めたアカウント: 退会のほかは、どの操作も理由を返して断る(401 にすると、端末が合言葉を捨ててしまう)
    const bearer = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '')
    if (stops && bearer && path !== '/api/account/delete') {
      try { const st = await stops.of(bearer); if (st) return send(403, { error: stopText(st), stopped: st }) }
      catch (e) { console.warn('NOIR API', path, e.message); return send(500, { error: '保存先に接続できませんでした。時間をおいてください' }) }
    }
    // 毎日の課題。アカウントがない人には課題の内容だけ返す
    if (daily && (path === '/api/daily' && req.method === 'GET' || path === '/api/daily/open' && req.method === 'POST')) {
      try {
        const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, ''), id = store ? token && (await store.auth(token))?.id : trialKey(token); if (store && id) await store.wallet(id)
        if (req.method === 'GET') return send(200, await daily.view(id))
        if (!id || !daily.on) return send(401, { error: 'アカウントを作ると使えます' })
        const body = await readJson(req).catch(() => null); if (typeof body?.day !== 'string') return send(400, { error: 'JSON が不正' })
        return send(200, await daily.open(id, body.day))
      }
      catch (e) { console.warn('NOIR daily', e.message); return send(500, { error: '保存先に接続できませんでした。時間をおいてください' }) }
    }
    // くじのチケット。閉じている間は、あることも知らせない
    if (path === '/api/ticket' || path === '/api/ticket/open') {
      if (!tickets?.on || req.method !== (path === '/api/ticket' ? 'GET' : 'POST')) return send(404, { error: 'not found' })
      try {
        const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, ''), id = store ? token && (await store.auth(token))?.id : trialKey(token)
        if (req.method === 'GET') return send(200, await tickets.view(id))
        if (!id) return send(401, { error: 'アカウントを作ると使えます' })
        const body = await readJson(req).catch(() => null); if (!body) return send(400, { error: 'JSON が不正' })
        const r = await tickets.open(id, body); return send(r.stale ? 409 : r.error ? 400 : 200, r)
      } catch (e) { console.warn('NOIR ticket', e.message); return send(500, { error: '保存先に接続できませんでした。時間をおいてください' }) }
    }
    if (book && path.startsWith('/api/season')) return season(req, path, send)
    if (ranked && path === '/api/rankings' && req.method === 'GET') {
      try {
        const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '')
        const id = store ? (token ? (await store.auth(token))?.id : null) : trialKey(token)
        return send(200, await ranked.view(id))
      } catch (e) { console.warn('NOIR rankings', e.message); return send(500, { error: 'ランキングを読み込めませんでした' }) }
    }
    if (!store) return send(503, { error: 'アカウントの保存先が設定されていません', offline: true })
    let body = {}
    if (req.method === 'POST') {
      try { body = await readJson(req, /^\/api\/(shop\/purchase|apple\/|google\/)/.test(path) ? 32768 : 4096) } catch { return send(400, { error: 'JSON が不正' }) }
    } else if (req.method !== 'GET') return send(405, { error: 'method' })
    try {
      if (path === '/api/register' && req.method === 'POST') {
        const r = await store.register(body.picks || {})
        return send(200, { token: r.token, me: await store.me(await store.auth(r.token)) })
      }
      if (path === '/api/redeem' && req.method === 'POST') {
        const r = await store.redeem(String(body.code || ''))
        if (!r) return send(400, { error: 'コードが違うか、期限が切れています' })
        const u = await store.auth(r.token)
        return send(200, { token: r.token, ...(u ? { me: await store.me(u) } : { stopped: await stops?.of(r.token) }) })
      }
      if (shop && req.method === 'POST' && path === '/api/apple/notifications') { try { return send(200, await shop.notice(body.signedPayload)) } catch (e) { console.warn('NOIR apple notice', e.message); return send(400, { error: 'signature' }) } }
      // 登録の方法。確かめるのは全部サーバー(identity.mjs)
      const ids = shop?.ids, way = /^\/api\/(apple|google|email)\/(link|login|enter)$/.exec(path)
      if (ids && path === '/api/signin' && req.method === 'GET') return send(200, ids.view())
      if (way && body.code !== undefined && way[1] === 'google') body.redirect = origin + '/lounge'   // Google に登録した戻り先。上で確かめた送り元からだけ作る
      if (ids && req.method === 'POST' && way && way[2] !== 'link') { const r = way[2] === 'login' ? await ids.login(way[1], body) : await ids.enter(way[1], body, body.picks); return send(r.error ? 400 : 200, r) }
      const auth = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '')
      if (ids && req.method === 'POST' && path === '/api/email/start') {
        const user = body.link === true ? await store.auth(auth) : null
        if (body.link === true && !user) return send(401, { error: 'もう一度ログインしてください' })
        if (manyMails(clientIp(req))) return send(429, { error: '少し時間をおいてください' })
        const r = await ids.mailStart(body.email, user); return send(r.error ? 400 : 200, r)
      }
      const user = await store.auth(auth, { suspended: path === '/api/account/delete' })
      if (!user) return send(401, { error: 'もう一度ログインしてください' })
      if (path.startsWith('/api/social/') || path.startsWith('/api/profile/'))
        return handleSocial({ store, shop, user, auth, method: req.method, path, body, send })
      if (path === '/api/me' && req.method === 'GET') { await store.grantStarters(user.id); const me = await store.me(user); return send(200, { ...me, mask: maskId(catalog.byId.get(me.equipment.avatar)?.look), wallet: await store.wallet(user.id) }) }
      // 保有チップ(ゲーム内通貨)の残高。読むたびに1日1回の補充を確かめる
      if (path === '/api/wallet' && req.method === 'GET') return send(200, { ...await store.wallet(user.id), ...(user.admin && { admin: true }) })
      // 運営だけ: 大会の予定を見る・変える。運営でない人には、ないページと同じ答えを返す
      if (path === '/api/tourneys' && user.admin && official) {
        if (req.method === 'GET') return send(200, official.view())
        const r = await official.admin(body)
        return send(r.error ? 400 : 200, r)
      }
      if (path === '/api/players' && req.method === 'POST' && user.admin && stops) { const r = await stops.admin(user, body); return send(r.error ? 400 : 200, r) }
      if (path === '/api/rankings/payout' && req.method === 'POST' && user.admin && ranked) {
        const r = await ranked.settleSeason(String(body.seasonId || currentSeason().id))
        return send(r.ok ? 200 : 400, r)
      }
      if (path === '/api/equip' && req.method === 'POST') {
        const r = await store.equip(user, body.change)
        return r.ok ? send(200, await store.me(user)) : send(400, { error: r.error })
      }
      if (path === '/api/avatar' && req.method === 'POST') {
        const r = await store.setAvatar(user, body.settings)
        return r.ok ? send(200, await store.me(user)) : send(400, { error: r.error })
      }
      if (shop && req.method === 'POST') {
        const r = path === '/api/shop/ready' ? await shop.ready(user, body.birth) : path === '/api/shop/purchase' ? await shop.record(user, body.jws) : way ? await ids.link(user, way[1], body) : path === '/api/account/delete' ? body.confirm === '退会する' ? await shop.leave(user) : { error: '確認の言葉が違います' } : null
        if (r) return send(r.error ? 400 : 200, r)
      }
      if (path === '/api/transfer' && req.method === 'POST') return send(200, await store.transferCode(user))
      return send(404, { error: 'not found' })
    } catch (e) {
      console.warn('NOIR API', path, e.message)
      return send(500, { error: '保存先に接続できませんでした。時間をおいてください' })
    }
  }
}

function readJson(req, max = 4096) {
  return new Promise((ok, bad) => {
    let size = 0, chunks = []
    req.on('data', c => { size += c.length; if (size > max) { bad(new Error('large')); req.destroy() } else chunks.push(c) })
    req.on('end', () => { try { ok(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}) } catch (e) { bad(e) } })
    req.on('error', bad)
  })
}
