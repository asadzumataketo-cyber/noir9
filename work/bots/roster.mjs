// BOT 100体の台帳(指示書 11〜13節)。すべて架空のプレイヤーで、画面では必ず BOT と表示する。
// 国・地域、名前、外見と、実力・性格は結び付けない(タイプは国と無関係な固定の乱数で割り振る)。
// 実績・順位・シーズン報酬は名乗らせない(装備は入手方法が bot=true のアイテムだけ。catalog.mjs の botPool)。

export const COUNTRIES = {
  US: ['アメリカ', ['AceHunter', 'Mike88', 'RiverRat', 'BigKev', 'LunaBets', 'Jax', 'AllinAndy', 'Ghost47', 'TexasTom', 'N1ght', 'ChipKing', 'SlyFox']],
  JP: ['日本', ['れんれん', 'KAZU', '黒猫', 'ゆうき77', 'たけ坊', 'まっちゃ', 'Riku_9', 'しろくま', 'SORA', '夜更かし']],
  GB: ['イギリス', ['Ollie', 'LondonAce', 'BennyB', 'MrGrey', 'JackpotJ', 'Alfie']],
  FR: ['フランス', ['LeRenard', 'LouLou', 'Paris75', 'NoirX', 'PetitAs']],
  IT: ['イタリア', ['Teo', 'LupoNero', 'Roma77', 'EnzoX', 'BellaVita']],
  DE: ['ドイツ', ['Blitz', 'Max99', 'Kaiser', 'Fuchs', 'BerlinX']],
  ES: ['スペイン', ['ElToro', 'Alexito', 'Lobo', 'Madrid7']],
  BR: ['ブラジル', ['RafaBR', 'Nando', 'ReiDoPoker', 'Carioca', 'Biel', 'Tigre77', 'Luh']],
  KR: ['韓国', ['민준', 'JUN99', 'SeoulAce', '하늘', 'KIMCHI7', 'Yuna']],
  CN: ['中国', ['小龙', 'Lucky888', '阿杰', 'MoonLin', '老虎', 'XiaoYu']],
  IN: ['インド', ['Arju', 'Raj77', 'DesiAce', 'Mahi', 'VikX']],
  CA: ['カナダ', ['MapleAce', 'Moose', 'Noah9', 'IceRiver']],
  AU: ['オーストラリア', ['Ozzy', 'Kanga', 'Jacko', 'SunnyAce']],
  SE: ['スウェーデン', ['N0rd', 'Eriksson', 'Viking9']],
  MX: ['メキシコ', ['Dieguito', 'ElGato', 'Chico77', 'LunaMX']],
  AE: ['UAE', ['OmarX', 'Falcon7', 'DubaiAce', 'Zayed']],
  NG: ['ナイジェリア', ['ChidiX', 'LagosAce', 'Kenny9', 'Nia']],
  PH: ['フィリピン', ['Miggy', 'PinoyAce', 'Jessa']],
  VN: ['ベトナム', ['Minh99', 'BanhMi', 'AnhX']],
}

// タイプごとの人数と基本の性格(0〜1)。
// vpip: 参加するハンドの広さ / aggr: 攻撃性 / fold: ベットを受けたときの降りやすさ / raise: レイズの頻度
// bluff: ブラフの頻度 / size: ベット額の大きさ / pos: ポジションの理解 / noise: 手の強さの読み違い
// limp: 参加するとき上げずに入る割合 / read: 相手の手を読む力 / trap: 強い手でわざと静かに打つ / tell: 強い手ほど大きく賭けてしまう癖
// (数値は打ち方の幅に合わせて決めた設計値。実測ではない。README は noir9/bots/)
export const TYPES = {
  beginner:   { label: '初心者型',   count: 20, vpip: .50, aggr: .25, fold: .35, raise: .15, bluff: .05, size: .45, pos: .10, noise: .16, limp: .72, read: .15, trap: .10, tell: .75, think: [1400, 4200] },
  solid:      { label: '堅実型',     count: 25, vpip: .20, aggr: .40, fold: .55, raise: .35, bluff: .05, size: .55, pos: .55, noise: .07, limp: .12, read: .55, trap: .12, tell: .25, think: [1200, 3600] },
  aggressive: { label: '攻撃型',     count: 20, vpip: .34, aggr: .80, fold: .30, raise: .65, bluff: .18, size: .75, pos: .45, noise: .08, limp: .08, read: .50, trap: .05, tell: .20, think: [800, 2600] },
  bluffer:    { label: 'ブラフ型',   count: 15, vpip: .30, aggr: .60, fold: .40, raise: .45, bluff: .38, size: .65, pos: .50, noise: .08, limp: .20, read: .45, trap: .28, tell: .15, think: [900, 3000] },
  balanced:   { label: 'バランス型', count: 15, vpip: .26, aggr: .55, fold: .45, raise: .45, bluff: .14, size: .60, pos: .70, noise: .05, limp: .08, read: .70, trap: .15, tell: .10, think: [1100, 3400] },
  expert:     { label: '上級者型',   count: 5,  vpip: .24, aggr: .65, fold: .45, raise: .55, bluff: .16, size: .62, pos: .90, noise: .02, limp: .03, read: .95, trap: .18, tell: .02, think: [1500, 5000] },
}

// 固定の乱数(同じ台帳を何度作っても同じ結果)
export function rng(seed) { let s = seed >>> 0 || 1; return () => (s = Math.imul(s ^ s >>> 15, 0x2c1b3c6d) + 0x297a2d39 >>> 0, ((s ^ s >>> 13) >>> 0) / 4294967296) }
const hash = str => { let h = 2166136261; for (const c of str) h = Math.imul(h ^ c.codePointAt(0), 16777619); return h >>> 0 }

export function buildRoster(pool = null) {
  const list = []
  for (const [cc, [country, names]] of Object.entries(COUNTRIES)) for (const name of names) list.push({ name, cc, country })
  // タイプは国と無関係に、台帳全体を固定の乱数で並べ替えてから割り振る
  const types = Object.entries(TYPES).flatMap(([t, d]) => Array(d.count).fill(t))
  const r = rng(9091)
  for (let i = types.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1));[types[i], types[j]] = [types[j], types[i]] }
  return list.map((b, i) => {
    const t = types[i], base = TYPES[t], rr = rng(hash(b.name) ^ 0x5bd1e995)
    const jit = (v, w = .06) => Math.max(0, Math.min(1, +(v + (rr() * 2 - 1) * w).toFixed(3)))
    const style = {
      vpip: jit(base.vpip), aggr: jit(base.aggr), fold: jit(base.fold), raise: jit(base.raise), bluff: jit(base.bluff, .04),
      size: jit(base.size), pos: jit(base.pos, .08), noise: jit(base.noise, .02),
      think: base.think.map(x => Math.round(x * (0.85 + rr() * 0.3))),
      // 対戦中の傾向: 大きく負けた直後に打ち方が乱れる度合い(0〜1)。向きは下の temper
      tilt: jit(t === 'beginner' ? .35 : t === 'expert' ? .02 : .12, .05),
      // 参加・退出の条件: 何ハンドで席を立つか、持ち点が何BBを切ったら立つか
      session: { minHands: 8 + Math.floor(rr() * 12), maxHands: 30 + Math.floor(rr() * 60), leaveBelowBB: t === 'beginner' ? 5 : 15 },
    }
    // 下の5つは後から足した癖。上の値が変わらないよう、乱数はこの順番で最後に引く
    for (const k of ['limp', 'read', 'trap', 'tell']) style[k] = jit(base[k], k === 'limp' || k === 'tell' ? .12 : .08)
    // 粘り(+は小さなペアや引きの手を捨てられない、-は当たらないとすぐ降りる)。初心者はどちらかにはっきり分かれる
    const side = rr() < .5 ? 1 : -1, w = rr()
    style.sticky = +(t === 'beginner' ? side * (.5 + w * .5) : t === 'expert' ? 0 : side * w * .35).toFixed(3)
    // 大きく負けたあと: 熱くなって広げる人(+1)と、縮こまる人(-1)
    style.temper = rr() < .68 ? 1 : -1
    const id = 'bot-' + String(i + 1).padStart(3, '0')
    return { id, name: b.name, cc: b.cc, country: b.country, type: t, typeLabel: base.label, bot: true, style, equipment: pool ? botEquipment(pool, id) : null }
  })
}

// BOT の装備。部位ごとに BOT 用の候補から id で選ぶので、全員が同じにならない
export function botEquipment(pool, id) {
  const eq = {}, h = s => hash(id + ':' + s)
  for (const [slot, list] of Object.entries(pool)) {
    if (slot === 'emote') { eq.emotes = [0, 1, 2].map(k => list[(h('e' + k) + k * 7) % list.length]).filter((x, i, a) => a.indexOf(x) === i); continue }
    // 帽子・サングラス・指輪・時計は付けない BOT もいる
    if (['hat', 'eyewear', 'ring', 'watch'].includes(slot) && h(slot + '?') % 3 === 0) { eq[slot] = null; continue }
    eq[slot] = list[h(slot) % list.length]
  }
  return eq
}
