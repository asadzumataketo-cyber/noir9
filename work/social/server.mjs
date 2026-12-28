import { randomBytes, createHash } from 'node:crypto'

const names = /^[\p{L}\p{N}ー_.・-]{2,12}$/u
export function nickname(value) {
  if (typeof value !== 'string') return null
  const n = value.normalize('NFKC').trim()
  const plain = n.replace(/[_.・ー-]/gu,'')
  if (!names.test(n) || [...plain].length < 2 || /公式|運営|管理者|サポート|スタッフ|admin|official|support|staff|noir9|^bot\d*$|^ai\d*$|死ね|殺す|くたばれ|fuck|shit/i.test(plain)) return null
  return n
}

const pair = '((player_id=$1 AND peer_id=$2) OR (player_id=$2 AND peer_id=$1))'
const who = 's.tag,p.display_name AS name'
const absent = '相手が見つかりません。公開IDを確認してください。'
const reject = error => ({ error })
const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const tag = () => 'N9' + Array.from(randomBytes(8), n => alphabet[n % 32]).join('')
export const reasons = ['不適切な名前','迷惑行為','不正なプレイ','なりすまし']
const commands = new Set(['find','request','accept','reject','cancel','remove','block','unblock','report','invite','dismiss'])
async function execute(c, { user, auth, path, method, body, store }) {
  const id = user.id
  const q = async (sql, args = [id]) => (await c.query(sql, args)).rows
  const one = async (...args) => (await q(...args))[0]
  const action = path.slice('/api/social/'.length)
  const cmd = method === 'POST' && path.startsWith('/api/social/') && commands.has(action)
  let target
  if (cmd) {
    const code = String(body.tag || '').trim().toUpperCase().replace(/^#/,'')
    if (!/^N9[A-Z2-9]{8}$/.test(code)) return reject(absent)
    target = await one('select player_id as id from social_profiles where tag=$1',[code])
    if (!target || String(target.id) === String(id)) return reject(absent)
  }
  // 双方向の申請や退会と競合しても同じ順番でロックする。
  const ids = target ? [id,target.id] : [id]
  const active = await q("select id,is_admin from players where id=any($1::bigint[]) and status='active' order by id for update",[ids])
  if (active.length !== ids.length) return reject(absent)
  const session = createHash('sha256').update(auth.split('.')[1] || '').digest('hex')
  if (!await one('select 1 from player_devices where player_id=$1 and secret_hash=$2 and revoked_at is null',[id,session])) return reject('もう一度ログインしてください。')
  const admin = user.admin && active.some(p=>String(p.id)===String(id) && p.is_admin)
  if (path === '/api/social/review' && method === 'POST') {
    if (!admin) return reject('運営専用です。')
    const { reporter, target, version } = body
    if (![reporter,target,version].every(v=>typeof v==='string' && v.length<=64)) return reject('通報を選んでください。')
    // 確認中に別の通報が届いた場合は、新しい内容を未確認のまま残す。
    const row=await one(`update social_reports r set reviewed_at=now()
      from social_profiles a,social_profiles b where a.player_id=r.player_id and b.player_id=r.peer_id
      and a.tag=$1 and b.tag=$2 and extract(epoch from r.reported_at)::text=$3
      and r.reviewed_at is null returning r.peer_id`,[reporter,target,version])
    return row ? {ok:true} : reject('通報が更新されました。一覧を更新してください。')
  }
  if (path === '/api/social/reports' && method === 'GET') {
    if (!admin) return reject('運営専用です。')
    const reports=await q(`select a.tag as reporter,b.tag as target,p.display_name as name,r.reported_name,r.reason,r.reported_at,extract(epoch from r.reported_at)::text as version
      from social_reports r join social_profiles a on a.player_id=r.player_id
      join social_profiles b on b.player_id=r.peer_id join players p on p.id=r.peer_id
      where r.reviewed_at is null order by r.reported_at,r.player_id,r.peer_id limit 100`,[])
    return {reports}
  }
  const enroll = () => q('insert into social_profiles(player_id,tag) values($1,$2) on conflict(player_id) do nothing',[id,tag()])
  if (path === '/api/profile/status' && method === 'GET') {
    // linked は、前の版のアプリが読む Apple の印
    const methods = (await q('select provider from player_identities where player_id=$1 order by provider')).map(x=>x.provider)
    // tag・joined・counted は、アカウントの画面の会員証に出す(通信を1回で済ませる)
    await enroll()
    const card = await one('select s.tag,p.created_at as joined,(select count(*)::int from season_hands where player_id=p.id) as counted from social_profiles s join players p on p.id=s.player_id where p.id=$1')
    return { linked: methods.includes('apple'), methods, ...card }
  }
  if (path === '/api/profile/logout' && method === 'POST') {
    if (body.confirm !== 'logout' || !await one('select 1 from player_identities where player_id=$1')) return reject('先にアカウントを登録してください。')
    await q('update player_devices set revoked_at=now() where player_id=$1 and secret_hash=$2',[id,session])
    return { ok:true }
  }
  await enroll()
  if (method === 'GET' && path === '/api/profile/me') {
    const me = await one(`select ${who},s.show_activity as activity,p.created_at as joined,
      (select count(*)::int from user_inventory where player_id=p.id) as owned,
      (select count(*)::int from season_hands where player_id=p.id) as counted
      from social_profiles s join players p on p.id=s.player_id where p.id=$1`)
    const eq = (await one('select equipment from user_equipment where player_id=$1'))?.equipment
    const look = store.catalog.byId.get(eq?.avatar)?.look
    const masks = ['horse','jackal','owl','fox']
    me.mask = masks.includes(look?.mask) ? look.mask : masks[(look?.face ?? 0) % masks.length]
    const friends = await q(`select ${who},case when f.accepted then 'friend' when f.player_id=$1 then 'sent' else 'received' end as kind,
      case when f.accepted and s.show_activity and p.last_seen_at>now()-interval '5 minutes' then true else false end as recent
      from social_links f join players p on p.id=case when f.player_id=$1 then f.peer_id else f.player_id end
      join social_profiles s on s.player_id=p.id where (f.player_id=$1 or f.peer_id=$1) and p.status='active' order by name`)
    const blocks = await q(`select ${who},'blocked' as kind from social_blocks b join players p on p.id=b.peer_id join social_profiles s on s.player_id=p.id where b.player_id=$1`)
    await q('delete from social_invites where peer_id=$1 and expires_at<=now()')
    const invites = await q(`select ${who},i.code,'invite' as kind from social_invites i join players p on p.id=i.player_id join social_profiles s on s.player_id=p.id where i.peer_id=$1 and i.expires_at>now() and p.status='active'`)
    return { me, friends, blocks, invites, admin }
  }
  if (method === 'POST' && path === '/api/profile/edit') {
    const n = nickname(body.name)
    if (!n || typeof body.activity !== 'boolean') return reject('名前は使える文字で2〜12文字にしてください。')
    if (n !== (await one('select display_name from players where id=$1')).display_name) {
      if (!await one("update social_profiles set renamed_at=now() where player_id=$1 and (renamed_at is null or renamed_at<now()-interval '1 minute') returning tag")) return reject('名前の変更は１分後にお試しください。')
      await q('update players set display_name=$2 where id=$1',[id,n])
    }
    await q('update social_profiles set show_activity=$2 where player_id=$1',[id,body.activity])
    return {ok:true}
  }
  if (!cmd) return reject('この操作は利用できません。')
  const a = [id,target.id]
  const erase = async () => {
    await q('delete from social_invites where '+pair,a)
    await q('delete from social_links where '+pair,a)
  }
  if (action === 'block') {
    await erase()
    await q('insert into social_blocks values($1,$2) on conflict do nothing',a)
    return {ok:true}
  }
  if (action === 'unblock') {
    await q('delete from social_blocks where player_id=$1 and peer_id=$2',a)
    return {ok:true}
  }
  if (await one('select 1 from social_blocks where '+pair,a)) return reject(absent)
  const link = await one('select accepted, player_id=$1 as mine from social_links where '+pair,a)
  const cooldown = async field => !!await one(`update social_profiles set ${field}=now() where player_id=$1 and (${field} is null or ${field}<now()-interval '10 seconds') returning tag`)
  const wait = '少し待ってからお試しください。'
  switch (action) {
    case 'find':
      return { person: await one(`select ${who} from social_profiles s join players p on p.id=s.player_id where p.id=$1`,[target.id]), kind:link?.accepted?'friend':link?.mine?'sent':link?'received':'new' }
    case 'request':
      if (link) return reject('すでに申請または登録されています。')
      if (!await cooldown('requested_at')) return reject(wait)
      await q('insert into social_links(player_id,peer_id) values($1,$2)',a)
      break
    case 'accept':
      if (!link || link.mine || link.accepted) return reject('承認できる申請がありません。')
      await q('update social_links set accepted=true where player_id=$2 and peer_id=$1',a)
      break
    case 'remove': case 'cancel': case 'reject':
      if (!link || (action==='remove' ? !link.accepted : link.accepted || link.mine !== (action==='cancel'))) return reject('一覧を更新してください。')
      await erase()
      break
    case 'report':
      if (!reasons.includes(body.reason)) return reject('通報理由を選んでください。')
      if (!await cooldown('reported_at')) return reject(wait)
      await q(`insert into social_reports(player_id,peer_id,reason,reported_name)
        values($1,$2,$3,(select display_name from players where id=$2))
        on conflict(player_id,peer_id) do update set reason=excluded.reason,
        reported_at=now(),reported_name=excluded.reported_name,reviewed_at=null`, [...a,body.reason])
      break
    case 'invite':
      if (!link?.accepted || typeof body.code !== 'string' || !/^[A-HJ-NP-Z2-9]{8}$/.test(body.code)) return reject('フレンドと招待コードを確認してください。')
      if (!await cooldown('invited_at')) return reject(wait)
      await q("insert into social_invites values($1,$2,$3,now()+interval '10 minutes') on conflict(player_id,peer_id) do update set code=excluded.code,expires_at=excluded.expires_at",[...a,body.code])
      break
    case 'dismiss':
      await q('delete from social_invites where player_id=$2 and peer_id=$1',a)
  }
  return {ok:true}
}

export async function handleSocial(args) {
  const {send,store}=args
  try {
    const result = await store.tx(c=>execute(c,{...args,body:args.body || {}}))
    return send(result.error ? 400 : 200,result)
  } catch {
    return send(503,{error:'保存できませんでした。時間をおいてお試しください。'})
  }
}
