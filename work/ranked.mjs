// チップ所持ランキング & シーズン制レート戦(無料参加・Elo変動・上位チップ配布)
// store(PostgreSQL)がある本番環境では永続化し、store がないローカル/お試し環境でもメモリ上でそのまま動作する。

export const PLACEMENT_DELTAS = [35, 15, 0, -15, -30]

export const REWARD_TIERS = [
  { from: 1, to: 1, chips: 500000, label: '1位' },
  { from: 2, to: 2, chips: 300000, label: '2位' },
  { from: 3, to: 3, chips: 200000, label: '3位' },
  { from: 4, to: 10, chips: 100000, label: '4〜10位' },
  { from: 11, to: 30, chips: 50000, label: '11〜30位' },
  { from: 31, to: 100, chips: 20000, label: '31〜100位' },
]

export function rewardForRank(rank) {
  const t = REWARD_TIERS.find(x => rank >= x.from && rank <= x.to)
  return t ? t.chips : 0
}

export function tierOf(rating) {
  if (rating >= 2000) return { id: 'master', name: 'NOIR MASTER', color: '#ffdf85' }
  if (rating >= 1800) return { id: 'diamond', name: 'DIAMOND', color: '#9ee8ff' }
  if (rating >= 1650) return { id: 'platinum', name: 'PLATINUM', color: '#d7e6f5' }
  if (rating >= 1500) return { id: 'gold', name: 'GOLD', color: '#e9c16c' }
  if (rating >= 1350) return { id: 'silver', name: 'SILVER', color: '#c8cfd6' }
  return { id: 'bronze', name: 'BRONZE', color: '#c88d65' }
}

// 日本時間(JST)の月単位でシーズンIDと終了時刻を算出
export function currentSeason(now = Date.now()) {
  const jst = new Date(now + 9 * 3600e3)
  const y = jst.getUTCFullYear(), m = jst.getUTCMonth() + 1
  const id = `S${y}-${String(m).padStart(2, '0')}`
  const endAt = Date.UTC(y, m, 1) - 9 * 3600e3
  return { id, label: `${y}年${m}月シーズン`, endAt }
}

// お試し(DBなし)モード用のサンプルランキング母集団
const DEMO_CHIPS = [
  { name: 'Kuro', chips: 842000 },
  { name: 'Vesper', chips: 615000 },
  { name: 'Jackal_09', chips: 489500 },
  { name: 'Mina', chips: 372000 },
  { name: 'Sora', chips: 298000 },
  { name: 'Ren', chips: 214500 },
  { name: 'NoirKing', chips: 185000 },
  { name: 'Luna', chips: 142000 },
]
const DEMO_RATED = [
  { name: 'Vesper', rating: 1924, games: 64, wins: 41 },
  { name: 'Kuro', rating: 1848, games: 52, wins: 33 },
  { name: 'Jackal_09', rating: 1732, games: 47, wins: 28 },
  { name: 'Mina', rating: 1665, games: 39, wins: 22 },
  { name: 'Sora', rating: 1584, games: 31, wins: 17 },
  { name: 'Ren', rating: 1528, games: 24, wins: 13 },
]

export class Ranked {
  constructor({ store = null } = {}) {
    this.store = store
    this.mem = new Map() // key: `${seasonId}:${pid}` -> { pid, name, rating, games, wins, peak }
  }

  async _getRating(seasonId, pid, name) {
    if (this.store) {
      await this.store.q(
        'insert into player_ratings(season_id,player_id,rating,games,wins,peak) values($1,$2,1500,0,0,1500) on conflict do nothing',
        [seasonId, pid]
      )
      const r = (await this.store.q(
        'select rating,games,wins,peak from player_ratings where season_id=$1 and player_id=$2',
        [seasonId, pid]
      )).rows[0]
      return { pid, name, rating: Number(r.rating), games: Number(r.games), wins: Number(r.wins), peak: Number(r.peak) }
    }
    const k = `${seasonId}:${pid}`
    if (!this.mem.has(k)) this.mem.set(k, { pid, name: name || 'プレイヤー', rating: 1500, games: 0, wins: 0, peak: 1500 })
    const row = this.mem.get(k)
    if (name) row.name = name
    return row
  }

  // レート戦の1ハンド終了時に参加プレイヤーの Elo レートを更新
  // participants: [{ pid, name, net, won }]
  async recordHand(participants, now = Date.now()) {
    const valid = participants.filter(p => p.pid != null && (p.net !== 0 || p.won))
    if (!valid.length) return []
    const season = currentSeason(now)
    const rows = []
    for (const p of valid) rows.push({ ...p, cur: await this._getRating(season.id, p.pid, p.name) })
    const avgOpp = rows.reduce((a, r) => a + r.cur.rating, 0) / rows.length
    const updates = []
    for (const r of rows) {
      const expected = 1 / (1 + Math.pow(10, (avgOpp - r.cur.rating) / 400))
      const actual = r.won ? 1 : r.net > 0 ? 0.75 : r.net === 0 ? 0.5 : 0
      const kFactor = r.cur.games < 30 ? 24 : 16
      const scale = Math.min(1.5, Math.max(0.6, Math.abs(r.net || 20) / 120))
      let delta = Math.round(kFactor * (actual - expected) * scale)
      if (delta === 0) delta = actual > 0.5 ? 1 : actual < 0.5 ? -1 : 0
      delta = Math.max(-28, Math.min(28, delta))
      const nextRating = Math.max(800, r.cur.rating + delta)
      const nextGames = r.cur.games + 1
      const nextWins = r.cur.wins + (r.won ? 1 : 0)
      const nextPeak = Math.max(r.cur.peak, nextRating)
      if (this.store) {
        await this.store.q(
          'update player_ratings set rating=$3,games=$4,wins=$5,peak=$6,updated_at=now() where season_id=$1 and player_id=$2',
          [season.id, r.pid, nextRating, nextGames, nextWins, nextPeak]
        )
      } else {
        Object.assign(r.cur, { rating: nextRating, games: nextGames, wins: nextWins, peak: nextPeak })
      }
      updates.push({ pid: r.pid, rating: nextRating, delta, tier: tierOf(nextRating) })
    }
    return updates
  }

  // 5人勝負レート戦(Sit & Go)の最終順位に応じたレート更新
  // entries: [{ pid, name, place }] (place: 1..5)
  async recordPlacement(entries, now = Date.now()) {
    const valid = entries.filter(e => e.pid != null && e.place >= 1 && e.place <= 5)
    if (!valid.length) return []
    const season = currentSeason(now)
    const updates = []
    for (const e of valid) {
      const cur = await this._getRating(season.id, e.pid, e.name)
      const delta = PLACEMENT_DELTAS[e.place - 1] ?? 0
      const nextRating = Math.max(800, cur.rating + delta)
      const nextGames = cur.games + 1
      const nextWins = cur.wins + (e.place === 1 ? 1 : 0)
      const nextPeak = Math.max(cur.peak, nextRating)
      if (this.store) {
        await this.store.q(
          'update player_ratings set rating=$3,games=$4,wins=$5,peak=$6,updated_at=now() where season_id=$1 and player_id=$2',
          [season.id, e.pid, nextRating, nextGames, nextWins, nextPeak]
        )
      } else {
        Object.assign(cur, { rating: nextRating, games: nextGames, wins: nextWins, peak: nextPeak })
      }
      updates.push({ pid: e.pid, place: e.place, rating: nextRating, delta, tier: tierOf(nextRating) })
    }
    return updates
  }

  async chipRanking(limit = 50, meId = null) {
    if (this.store) {
      const rows = (await this.store.q(
        `select p.id, p.display_name as name, w.chips
         from wallets w join players p on p.id = w.player_id
         where p.status = 'active'
         order by w.chips desc, p.id asc
         limit $1`,
        [limit]
      )).rows.map((r, i) => ({ rank: i + 1, id: Number(r.id), name: r.name, chips: Number(r.chips), me: meId != null && Number(r.id) === Number(meId) }))
      let me = rows.find(r => r.me) || null
      if (!me && meId != null) {
        const mine = (await this.store.q(
          `select p.display_name as name, coalesce(w.chips,0) as chips,
            (select count(*)+1 from wallets w2 join players p2 on p2.id=w2.player_id where p2.status='active' and (w2.chips > coalesce(w.chips,0) or (w2.chips = coalesce(w.chips,0) and p2.id < p.id))) as rank
           from players p left join wallets w on w.player_id = p.id where p.id = $1`,
          [meId]
        )).rows[0]
        if (mine) me = { rank: Number(mine.rank), name: mine.name, chips: Number(mine.chips), me: true }
      }
      return { list: rows, me }
    }
    const list = DEMO_CHIPS.map((x, i) => ({ rank: i + 1, name: x.name, chips: x.chips, me: false }))
    return { list, me: null }
  }

  async rateRanking(limit = 50, meId = null, now = Date.now()) {
    const season = currentSeason(now)
    if (this.store) {
      const rows = (await this.store.q(
        `select p.id, p.display_name as name, r.rating, r.games, r.wins, r.peak
         from player_ratings r join players p on p.id = r.player_id
         where r.season_id = $1 and p.status = 'active' and r.games > 0
         order by r.rating desc, r.wins desc, r.games desc, p.id asc
         limit $2`,
        [season.id, limit]
      )).rows.map((r, i) => ({
        rank: i + 1, id: Number(r.id), name: r.name, rating: Number(r.rating),
        games: Number(r.games), wins: Number(r.wins), peak: Number(r.peak),
        tier: tierOf(Number(r.rating)), reward: rewardForRank(i + 1),
        me: meId != null && Number(r.id) === Number(meId),
      }))
      let me = rows.find(r => r.me) || null
      if (!me && meId != null) {
        const mine = (await this.store.q(
          `select p.display_name as name, r.rating, r.games, r.wins, r.peak,
            (select count(*)+1 from player_ratings r2 join players p2 on p2.id=r2.player_id where r2.season_id=$1 and p2.status='active' and r2.games>0 and (r2.rating > r.rating or (r2.rating = r.rating and r2.wins > r.wins))) as rank
           from player_ratings r join players p on p.id=r.player_id where r.season_id=$1 and r.player_id=$2`,
          [season.id, meId]
        )).rows[0]
        if (mine) me = { rank: Number(mine.rank), name: mine.name, rating: Number(mine.rating), games: Number(mine.games), wins: Number(mine.wins), tier: tierOf(Number(mine.rating)), reward: rewardForRank(Number(mine.rank)), me: true }
      }
      return { season, list: rows, me }
    }
    const merged = [...DEMO_RATED.map(x => ({ ...x, pid: null })), ...[...this.mem.values()].filter(x => x.games > 0)]
      .sort((a, b) => b.rating - a.rating || b.wins - a.wins)
      .slice(0, limit)
      .map((x, i) => ({
        rank: i + 1, name: x.name, rating: x.rating, games: x.games, wins: x.wins,
        tier: tierOf(x.rating), reward: rewardForRank(i + 1), me: meId != null && x.pid === meId,
      }))
    return { season, list: merged, me: merged.find(x => x.me) || null }
  }

  async view(meId = null, now = Date.now()) {
    const [chips, rated] = await Promise.all([this.chipRanking(50, meId), this.rateRanking(50, meId, now)])
    return { chips, rated, rewards: REWARD_TIERS, placementDeltas: PLACEMENT_DELTAS, trial: !this.store }
  }

  // シーズン終了時の上位チップ配布(冪等・二重配布なし)
  async settleSeason(seasonId) {
    if (!this.store) return { ok: false, error: 'DB未接続のためお試し環境では配布できません' }
    const rows = (await this.store.q(
      `select r.player_id, p.display_name as name, r.rating
       from player_ratings r join players p on p.id = r.player_id
       where r.season_id = $1 and p.status = 'active' and r.games > 0
       order by r.rating desc, r.wins desc, r.games desc, p.id asc
       limit 100`,
      [seasonId]
    )).rows
    let paid = 0, total = 0
    for (let i = 0; i < rows.length; i++) {
      const rank = i + 1, prize = rewardForRank(rank), pid = Number(rows[i].player_id)
      if (!prize) continue
      const ins = await this.store.q(
        'insert into ranked_payouts(season_id,player_id,rank,chips) values($1,$2,$3,$4) on conflict do nothing returning player_id',
        [seasonId, pid, rank, prize]
      )
      if (!ins.rowCount) continue
      await this.store.credit(pid, prize, `ranked:${seasonId}:${pid}`, 'ranked_reward')
      paid++; total += prize
    }
    return { ok: true, seasonId, paid, total }
  }
}
