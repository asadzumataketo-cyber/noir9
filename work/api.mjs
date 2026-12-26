// アカウントと着せ替えの HTTP API(/api/...)。保存先(DATABASE_URL)がないときは 503 を返し、
// ゲームの卓は今まで通り動く。所有・装備の判断はすべて store.mjs(サーバー)で行う。
//   GET  /api/catalog            アイテム一覧(公開中のみ)
//   POST /api/register {picks}   ゲスト登録 → {token, me}
//   GET  /api/me                 自分の所持品・装備・アバター
//   POST /api/equip {change}     装備の変更(試着はブラウザ内だけで、確定したときにここへ送る)
//   POST /api/avatar {settings}  顔・肌・髪色・体型など
//   GET  /api/wallet             保有チップ(ゲーム内通貨)の残高
//   GET・POST /api/tourneys      NOIR 9 が開く大会の予定(運営のアカウント players.is_admin だけ。official.mjs)
//   POST /api/transfer           別の端末への引き継ぎコードを作る
//   POST /api/redeem {code}      引き継ぎコードでこの端末を登録 → {token, me}
// 認証は Authorization: Bearer <token>(token は登録時に端末へ渡し、端末だけが持つ)
import { starterKit } from './cosmetics/catalog.mjs'

// 1分あたりの回数制限。登録・引き継ぎコードの入力・そのほかを別々に数える(一覧を見ただけで登録が断られないように)
const LIMITS = { '/api/register': 10, '/api/redeem': 10 }, OTHER = 60, WINDOW = 60000
const hits = new Map()
export function limited(ip, path, now = Date.now()) {
  const max = LIMITS[path] || OTHER, key = (LIMITS[path] ? path : '*') + ' ' + ip
  let h = hits.get(key)
  if (!h || now - h.t > WINDOW) hits.set(key, h = { t: now, n: 0 })
  h.n++
  if (hits.size > 5000) { for (const [k, v] of hits) if (now - v.t > WINDOW) hits.delete(k); if (hits.size > 20000) hits.clear() }
  return h.n > max
}
// 送り元の番号。x-forwarded-for は利用者が好きに書けるので信じない。公開先の Render では、手前の中継(Cloudflare)が
// 書き直す cf-connecting-ip を使う(RENDER は Render が必ず入れる環境変数)。それ以外では接続そのものの番号を使う
export function clientIp(req, onRender = !!process.env.RENDER) {
  const cf = onRender && String(req.headers['cf-connecting-ip'] || '').trim()
  return cf || (onRender && String(req.headers['x-forwarded-for'] || '').split(',')[0].trim()) || req.socket?.remoteAddress || ''
}

export function createApi({ store, catalog, allowOrigin, official = null }) {
  const publicItems = JSON.stringify({
    version: 1,
    items: catalog.items.filter(i => i.published).map(({ id, name, category, slot, description, rarity, model, texture, thumbnail, animation, obtain, season, starter, rig, order, version, art, look }) =>
      ({ id, name, category, slot, description, rarity, model, texture, thumbnail, animation, obtain, season, starter, rig, order, version, art, look })),
    starters: starterKit(catalog).choose,
  })
  return async function handle(req, res, path) {
    const origin = req.headers.origin
    const head = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }
    if (origin && allowOrigin(origin, req)) Object.assign(head, { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'GET, POST', Vary: 'Origin' })
    const send = (code, body) => { res.writeHead(code, head); res.end(typeof body === 'string' ? body : JSON.stringify(body)) }
    if (req.method === 'OPTIONS') return send(204, '')
    if (origin && !allowOrigin(origin, req)) return send(403, { error: 'origin' })
    if (limited(clientIp(req), path)) return send(429, { error: '少し時間をおいてください' })
    if (path === '/api/catalog' && req.method === 'GET') return send(200, publicItems)
    if (!store) return send(503, { error: 'アカウントの保存先が設定されていません', offline: true })
    let body = {}
    if (req.method === 'POST') {
      try { body = await readJson(req) } catch { return send(400, { error: 'JSON が不正' }) }
    } else if (req.method !== 'GET') return send(405, { error: 'method' })
    try {
      if (path === '/api/register' && req.method === 'POST') {
        const r = await store.register(body.picks || {})
        return send(200, { token: r.token, me: await store.me(await store.auth(r.token)) })
      }
      if (path === '/api/redeem' && req.method === 'POST') {
        const r = await store.redeem(String(body.code || ''))
        if (!r) return send(400, { error: 'コードが違うか、期限が切れています' })
        return send(200, { token: r.token, me: await store.me(await store.auth(r.token)) })
      }
      const auth = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '')
      const user = await store.auth(auth)
      if (!user) return send(401, { error: 'もう一度ログインしてください' })
      if (path === '/api/me' && req.method === 'GET') { await store.grantStarters(user.id); return send(200, { ...await store.me(user), wallet: await store.wallet(user.id) }) }
      // 保有チップ(ゲーム内通貨)の残高。読むたびに1日1回の補充を確かめる
      if (path === '/api/wallet' && req.method === 'GET') return send(200, { ...await store.wallet(user.id), ...(user.admin && { admin: true }) })
      // 運営だけ: 大会の予定を見る・変える。運営でない人には、ないページと同じ答えを返す
      if (path === '/api/tourneys' && user.admin && official) {
        if (req.method === 'GET') return send(200, official.view())
        const r = await official.admin(body)
        return send(r.error ? 400 : 200, r)
      }
      if (path === '/api/equip' && req.method === 'POST') {
        const r = await store.equip(user, body.change)
        return r.ok ? send(200, await store.me(user)) : send(400, { error: r.error })
      }
      if (path === '/api/avatar' && req.method === 'POST') {
        const r = await store.setAvatar(user, body.settings)
        return r.ok ? send(200, await store.me(user)) : send(400, { error: r.error })
      }
      if (path === '/api/transfer' && req.method === 'POST') return send(200, await store.transferCode(user))
      return send(404, { error: 'not found' })
    } catch (e) {
      console.warn('NOIR API', path, e.message)
      return send(500, { error: '保存先に接続できませんでした。時間をおいてください' })
    }
  }
}

function readJson(req) {
  return new Promise((ok, bad) => {
    let size = 0, chunks = []
    req.on('data', c => { size += c.length; if (size > 4096) { bad(new Error('large')); req.destroy() } else chunks.push(c) })
    req.on('end', () => { try { ok(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}) } catch (e) { bad(e) } })
    req.on('error', bad)
  })
}
