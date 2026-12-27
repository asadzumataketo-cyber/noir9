// アカウントの停止(本人 2026-12-27: 大会の不正は「アカウントごと停止」)。運営のアカウント(players.is_admin)だけが、確かめたうえで手で行う。自動では止めない。
// 止めても何も消さない。players.status を suspended にするだけなので、戻すと、持ち物・買ったパス・進み・チップがそのまま使える。
// 止まっている間は、合言葉の確かめ(store.auth)が通らないので、対戦・大会・くじ・受け取り・買い物はどれもできない。退会だけはできる。
// 止めた・戻した・賞金を取り消した・賞金を戻した事は、理由、日時、だれがしたかを account_stops に残す。
const REASON = 200, RUNS = 20
const clean = v => typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : ''
const no = error => ({ error })

export class Stops {
  // kick(playerId, st): 今つながっている席から外す(room.mjs)
  constructor({ store, kick = () => {} }) { Object.assign(this, { store, kick }) }

  // 合言葉の持ち主が止まっていれば {reason, at}。止まっていなければ null
  async of(token) {
    const u = await this.store.auth(token, { suspended: true })
    return u?.suspended ? this.last(u.id) : null
  }
  async last(id) {
    const r = (await this.store.q("select reason,created_at from account_stops where player_id=$1 and act='stop' order by id desc limit 1", [id])).rows[0]
    return { reason: r?.reason || '', at: r ? +r.created_at : null }
  }

  // 運営の操作。d.op: find {q} / person {id} / stop・restore {id,reason} / void・unvoid {id,event,reason}
  async admin(user, d = {}) {
    if (d.op === 'find') return this.find(clean(d.q).slice(0, 40))
    if (!/^\d{1,18}$/.test(String(d.id ?? ''))) return no('人を選んでください。')
    const id = String(d.id)
    if (d.op === 'person') return this.person(id)
    if (!['stop', 'restore', 'void', 'unvoid'].includes(d.op)) return no('操作が不正です。')
    const reason = clean(d.reason)
    if (!reason) return no('理由を書いてください。')
    if ([...reason].length > REASON) return no('理由は' + REASON + '文字までです。')
    const r = await this.store.tx(async c => {
      if (!(await c.query("select 1 from players where id=$1 and is_admin and status='active'", [user.id])).rowCount) return no('運営専用です。')
      const p = (await c.query('select status,is_admin from players where id=$1 for update', [id])).rows[0]   // 同時に押しても1つずつ
      if (!p || p.status === 'deleted') return no('この人は見つかりません(退会した人かもしれません)。')
      const log = (act, event = null, amount = null) => c.query('insert into account_stops(player_id,act,reason,event,amount,by_id) values($1,$2,$3,$4,$5,$6)', [id, act, reason, event, amount, user.id])
      if (d.op === 'stop') {
        if (p.is_admin) return no('運営のアカウントは止められません。')
        if (p.status !== 'active') return no('もう止まっています。')
        await c.query("update players set status='suspended' where id=$1", [id]); await log('stop'); return { ok: true }
      }
      if (d.op === 'restore') {
        if (p.status !== 'suspended') return no('止まっていません。')
        await c.query("update players set status='active' where id=$1", [id]); await log('restore'); return { ok: true }
      }
      // 賞金の取り消し: その大会の賞金だけ、1回だけ。残高は0より下にしない
      const event = String(d.event || ''), ref = 'void:' + event
      const prize = Number((await c.query("select coalesce(sum(amount),0) n from wallet_transactions where player_id=$1 and event=$2 and kind='prize'", [id, event])).rows[0].n)
      if (!(prize > 0)) return no('この大会の賞金は入っていません。')
      const chips = Number((await c.query('select chips from wallets where player_id=$1 for update', [id])).rows[0].chips)
      const was = (await c.query('select amount from wallet_transactions where player_id=$1 and ref=$2', [id, ref])).rows[0]
      if (d.op === 'unvoid') {
        if (!was) return no('取り消していません。')
        const back = await this.store.credit(id, -Number(was.amount), ref + ':back', 'refund', event, c)
        if (back.dup) return no('もう戻してあります。')
        await log('unvoid', event, -Number(was.amount)); return { ok: true }
      }
      if (was) return no('もう取り消してあります。')
      const take = Math.min(prize, chips)
      if (!take) return no('残高が0なので、取り消せるチップがありません。')
      await c.query("insert into wallet_transactions(player_id,amount,balance,kind,ref,event) values($1,$2,$3,'void',$4,$5)", [id, -take, chips - take, ref, event])
      await c.query('update wallets set chips=$2,updated_at=now() where player_id=$1', [id, chips - take])
      await log('void', event, take); return { ok: true }
    })
    if (r.error) return r
    console.log('NOIR 運営の操作', d.op, id, 'by', String(user.id))
    if (d.op === 'stop') this.kick(id, await this.last(id))
    return this.person(id)
  }

  // 公開ID(N9…)か名前で探す。空なら、今止まっている人
  async find(q) {
    const tag = q.toUpperCase().replace(/^#/, ''), like = q.replace(/[\\%_]/g, '\\$&') + '%'
    const rows = (await this.store.q(`select p.id,p.display_name as name,p.status,s.tag from players p left join social_profiles s on s.player_id=p.id
      where p.status<>'deleted' and (case when $1='' then p.status='suspended' else s.tag=$2 or p.display_name ilike $3 end)
      order by (s.tag is not distinct from $2) desc,p.display_name,p.id limit 30`, [q, tag, like])).rows
    return { list: rows.map(r => ({ id: String(r.id), name: r.name, tag: r.tag, stopped: r.status === 'suspended' })) }
  }

  // 1人分: 今の状態、出た大会と賞金、運営がした事の記録
  async person(id) {
    const p = (await this.store.q("select p.id,p.display_name as name,p.status,p.is_admin,p.created_at,s.tag,coalesce(w.chips,0) as chips from players p left join social_profiles s on s.player_id=p.id left join wallets w on w.player_id=p.id where p.id=$1 and p.status<>'deleted'", [id])).rows[0]
    if (!p) return no('この人は見つかりません(退会した人かもしれません)。')
    const runs = (await this.store.q(`select e.event,e.created_at,a.value,
        (select coalesce(sum(amount),0) from wallet_transactions t where t.player_id=e.player_id and t.event=e.event and t.kind='prize') as prize,
        (select -amount from wallet_transactions t where t.player_id=e.player_id and t.ref='void:'||e.event) as void,
        exists(select 1 from wallet_transactions t where t.player_id=e.player_id and t.ref='void:'||e.event||':back') as back
      from tourney_entries e left join admin_settings a on a.key='tourney:'||e.event where e.player_id=$1 order by e.created_at desc,e.event limit ${RUNS}`, [id])).rows
    const log = (await this.store.q('select s.act,s.reason,s.event,s.amount,s.created_at,b.display_name as by from account_stops s join players b on b.id=s.by_id where s.player_id=$1 order by s.id desc limit 30', [id])).rows
    return {
      person: { id: String(p.id), name: p.name, tag: p.tag, chips: Number(p.chips), joined: +p.created_at, stopped: p.status === 'suspended', admin: p.is_admin },
      runs: runs.map(r => ({ event: r.event, at: +r.created_at, size: r.value?.size || null, state: r.value?.state || null, place: r.value?.places?.find(x => String(x.pid) === String(id))?.place || null, names: (r.value?.places || []).map(x => ({ place: x.place, name: x.name })), prize: Number(r.prize), void: r.void === null ? null : Number(r.void), back: r.back })),
      log: log.map(r => ({ act: r.act, reason: r.reason, event: r.event, amount: r.amount === null ? null : Number(r.amount), at: +r.created_at, by: r.by })),
    }
  }
}
