// 着せ替えアイテムの決まりごと(カテゴリー・部位・レアリティ・共有範囲)。
// アイテムそのものは assets/cosmetics/manifests/*.json にあり、ここはコードに入れる「型」だけ。
// アイテムを足すときはマニフェストに1件足して素材を置けばよく、このファイルは変えない。

// レアリティは見た目と演出だけに使う。勝率・配牌・チップには一切関係させない。
export const RARITY = {
  COMMON:    { order: 0, color: '#8d8f94', label: 'COMMON' },
  RARE:      { order: 1, color: '#4f86d9', label: 'RARE' },
  EPIC:      { order: 2, color: '#9a63d6', label: 'EPIC' },
  LEGENDARY: { order: 3, color: '#d4ad62', label: 'LEGENDARY' },
  MYTHIC:    { order: 4, color: '#c9413e', label: 'MYTHIC' },
}

// 装備の部位。1部位に1つ。shared=true は他の人にも見える装備(サーバーで同期)、
// false は自分の画面にだけ効く個人設定(自分の卓の見え方)。
export const SLOTS = {
  avatar:     { shared: true,  label: 'アバター' },
  outfit:     { shared: true,  label: '衣装' },
  hair:       { shared: true,  label: '髪型' },
  eyewear:    { shared: true,  label: 'サングラス' },
  watch:      { shared: true,  label: '時計' },
  ring:       { shared: true,  label: '指輪' },
  shoes:      { shared: true,  label: '靴' },
  hat:        { shared: true,  label: '帽子' },
  frame:      { shared: true,  label: 'アイコンフレーム' },
  nameplate:  { shared: true,  label: 'ネームプレート' },
  title:      { shared: true,  label: '称号' },
  background: { shared: true,  label: 'プロフィール背景' },
  pin:        { shared: true,  label: 'ピン' },
  winfx:      { shared: true,  label: '勝利演出' },
  allinfx:    { shared: true,  label: 'オールイン演出' },
  // 個人設定: 自分の画面のチップ・カード・テーブルの見え方だけを変える。
  // 額面やスートの読みやすさを守るため、相手の画面には押し付けない。
  chips:      { shared: false, label: 'チップスキン' },
  cards:      { shared: false, label: 'カードスキン' },
  table:      { shared: false, label: 'テーブルスキン' },
  gloves:     { shared: false, label: '手袋' },
  cuffs:      { shared: false, label: '袖口' },
}
// エモートは「装備」ではなく持っている中から最大4つを選んで使う
export const EMOTE_SLOTS = 4

// カテゴリー → 部位と初期の目標数(指示書 5節の235に、エモートなどの追加と、シーズン1・古参の22を足した数)
export const CATEGORIES = {
  avatars:     { slot: 'avatar',     target: 30, dir: 'avatars',     label: '3Dアバター' },
  frames:      { slot: 'frame',      target: 14, dir: 'frames',      label: 'アイコンフレーム' },
  chips:       { slot: 'chips',      target: 12, dir: 'chips',       label: 'チップスキン' },
  cards:       { slot: 'cards',      target: 14, dir: 'cards',       label: 'カードスキン' },
  tables:      { slot: 'table',      target: 9,  dir: 'tables',      label: 'テーブルスキン' },
  nameplates:  { slot: 'nameplate',  target: 12, dir: 'nameplates',  label: 'ネームプレート' },
  backgrounds: { slot: 'background', target: 10, dir: 'backgrounds', label: 'プロフィール背景' },
  titles:      { slot: 'title',      target: 33, dir: null,          label: '称号' },
  emotes:      { slot: 'emote',      target: 20, dir: 'emotes',      label: 'エモート' },
  winfx:       { slot: 'winfx',      target: 7,  dir: 'effects',     label: '勝利演出' },
  allinfx:     { slot: 'allinfx',    target: 5,  dir: 'effects',     label: 'オールイン演出' },
  outfits:     { slot: 'outfit',     target: 20, dir: 'outfits',     label: 'スーツ・衣装セット' },
  hairstyles:  { slot: 'hair',       target: 15, dir: 'hairstyles',  label: '髪型' },
  eyewear:     { slot: 'eyewear',    target: 10, dir: 'accessories', label: 'サングラス' },
  watches:     { slot: 'watch',      target: 11, dir: 'accessories', label: '時計' },
  rings:       { slot: 'ring',       target: 10, dir: 'accessories', label: '指輪' },
  shoes:       { slot: 'shoes',      target: 10, dir: 'shoes',       label: '靴' },
  hats:        { slot: 'hat',        target: 12, dir: 'accessories', label: '帽子' },
  pins:        { slot: 'pin',        target: 2,  dir: null,          label: 'ピン' },
  gloves:      { slot: 'gloves',     target: 2,  dir: null,          label: '手袋' },
  cuffs:       { slot: 'cuffs',      target: 1,  dir: null,          label: '袖口' },
}

// 入手方法。bot=true の方法で手に入るものだけ BOT が装備できる
// (BOT に実績・順位・シーズン報酬を名乗らせないため)。
export const OBTAIN = {
  starter:     { bot: true,  label: '初期配布' },
  free:        { bot: true,  label: 'ラウンジで受け取り' },
  pass_free:   { bot: false, label: 'シーズンパス(無料)' },
  pass_premium:{ bot: false, label: 'シーズンパス(プレミアム)' },
  ranking:     { bot: false, label: 'ランキング報酬' },
  achievement: { bot: false, label: '実績' },
  event:       { bot: false, label: 'イベント' },
  founder:     { bot: false, label: '古参' },
}

// アバターの共通骨格。衣装・髪型・小物はこの骨格に合わせて作る
export const RIG = 'noir-rig-v1'

// art: 'game' = いまのゲームで実際に使っている完成素材、'source' = 原画はあるが未組み込み、
//      'placeholder' = 仮素材(コードで作る仮モデル)。仮を完成と報告しないための印。
export const ART = ['game', 'source', 'placeholder']

const ID = /^[a-z0-9]+(?:[._-][a-z0-9]+)*$/
// 1件の形を確かめる。問題があれば文の配列を返す(空なら合格)
export function checkItem(it) {
  const e = []
  if (!ID.test(it.id || '')) e.push('id の形が不正')
  const cat = CATEGORIES[it.category]
  if (!cat) e.push('category が不明: ' + it.category)
  else if (it.slot !== cat.slot) e.push('slot が category と合わない')
  if (!RARITY[it.rarity]) e.push('rarity が不明: ' + it.rarity)
  if (!OBTAIN[it.obtain?.type]) e.push('obtain.type が不明')
  if (!ART.includes(it.art)) e.push('art が不明')
  if (typeof it.name !== 'string' || !it.name) e.push('name がない')
  if (!Number.isInteger(it.version) || it.version < 1) e.push('version は1以上の整数')
  if (it.starter && it.obtain?.type !== 'starter') e.push('starter なのに obtain が starter でない')
  if (['outfit', 'hair', 'eyewear', 'watch', 'ring', 'shoes', 'hat', 'avatar', 'pin'].includes(it.slot) && it.rig !== RIG) e.push('骨格(rig)が ' + RIG + ' でない')
  for (const k of ['model', 'texture', 'thumbnail']) if (it[k] != null && !/^assets\/[\w./-]+$/.test(it[k])) e.push(k + ' のパスが assets/ 以下でない')
  return e
}
