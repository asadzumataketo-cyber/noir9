// アイテム台帳と装備の判定。サーバーとブラウザの両方で使う(ファイル読み込みは load.mjs 側)。
// 所有と装備の可否は必ずサーバーでこの関数を通して決める。ブラウザ側は表示のためだけに使う。
import { CATEGORIES, SLOTS, EMOTE_SLOTS, OBTAIN, RARITY, checkItem } from './defs.mjs'

export function buildCatalog(manifests) {
  const items = [], byId = new Map(), errors = []
  for (const m of manifests) for (const it of m.items || []) {
    const e = checkItem(it)
    if (byId.has(it.id)) e.push('id が重複')
    if (e.length) { errors.push({ id: it.id, errors: e }); continue }
    items.push(it); byId.set(it.id, it)
  }
  items.sort((a, b) => a.category.localeCompare(b.category) || a.order - b.order)
  const starters = {}
  for (const it of items) if (it.starter && it.published) (starters[it.slot] ??= []).push(it.id)
  return { items, byId, errors, starters }
}

// 新規登録時に選べる初期の見た目。アバター・衣装・髪型は複数の候補から本人が選び、
// 選ばなかった部位は player の id から決まる候補にして、全員が同じ外見にならないようにする。
export function starterKit(cat) {
  const s = cat.starters
  return {
    // 初期配布で持つもの(全員に同じものを配る。所有は重複しない)
    grant: Object.values(s).flat(),
    // 初回に選ぶもの
    choose: { avatar: s.avatar || [], outfit: s.outfit || [], hair: s.hair || [] },
  }
}

const hash = str => { let h = 2166136261; for (const c of str) h = Math.imul(h ^ c.codePointAt(0), 16777619); return h >>> 0 }
const pick = (list, seed) => list.length ? list[seed % list.length] : null

// 初期装備。picks は本人が選んだもの(任意)。選んでいない部位は id から決める。
export function starterEquipment(cat, playerId, picks = {}) {
  const s = cat.starters, eq = {}
  for (const slot of Object.keys(SLOTS)) {
    const list = s[slot] || []
    eq[slot] = list.includes(picks[slot]) ? picks[slot] : pick(list, hash(playerId + ':' + slot))
  }
  eq.emotes = (s.emote || []).slice(0, EMOTE_SLOTS)
  return eq
}

// 装備の変更を確かめる。owned は持っているアイテム id の Set。
// 戻り値 {ok, equipment, error}。部位が合わない・持っていない・非公開は拒否する。
export function applyEquip(cat, owned, current, change) {
  const next = { ...current, emotes: [...(current.emotes || [])] }
  for (const [slot, id] of Object.entries(change || {})) {
    if (slot === 'emotes') {
      if (!Array.isArray(id) || id.length > EMOTE_SLOTS) return { ok: false, error: 'エモートは' + EMOTE_SLOTS + 'つまで' }
      for (const e of id) { const it = cat.byId.get(e); if (!it || it.slot !== 'emote' || !owned.has(e)) return { ok: false, error: '使えないエモート: ' + e } }
      next.emotes = [...new Set(id)]
      continue
    }
    if (!SLOTS[slot]) return { ok: false, error: '部位が不明: ' + slot }
    if (id === null) { // 外す(アバター・衣装など必須の部位は外せない)
      if (['avatar', 'outfit', 'frame', 'nameplate', 'chips', 'cards', 'table'].includes(slot)) return { ok: false, error: slot + ' は外せない' }
      next[slot] = null; continue
    }
    const it = cat.byId.get(id)
    if (!it) return { ok: false, error: '不明なアイテム: ' + id }
    if (it.slot !== slot) return { ok: false, error: id + ' は ' + slot + ' に付けられない' }
    if (!it.published) return { ok: false, error: id + ' は公開されていない' }
    if (!owned.has(id)) return { ok: false, error: id + ' を持っていない' }
    next[slot] = id
  }
  return { ok: true, equipment: next }
}

// 他の人に送る装備(shared の部位だけ)。カード・チップ・テーブルは自分の画面だけに効くので送らない。
export function publicEquipment(eq) {
  const out = {}
  for (const [slot, def] of Object.entries(SLOTS)) if (def.shared && eq?.[slot]) out[slot] = eq[slot]
  if (eq?.emotes) out.emotes = eq.emotes
  return out
}

// BOT が持てるアイテム(入手方法が bot=true のものだけ。実績や順位の報酬は付けない)
export function botPool(cat) {
  const pool = {}
  for (const it of cat.items) if (it.published && OBTAIN[it.obtain.type].bot) (pool[it.slot] ??= []).push(it.id)
  return pool
}

// 数の確認(指示書 5節の目標数)
export function counts(cat) {
  const by = {}
  for (const it of cat.items) { const c = (by[it.category] ??= { total: 0, target: CATEGORIES[it.category].target, placeholder: 0, game: 0, source: 0 }); c.total++; c[it.art]++ }
  return by
}
export { RARITY, SLOTS, CATEGORIES, OBTAIN }
