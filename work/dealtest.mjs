// 配牌の公平性の試験。node work/dealtest.mjs
// 1) 山札の混ぜ方: どのカードもどの位置に同じ確率で来るか(カイ二乗検定)
// 2) BOT がいても配り方は同じか: BOT の席と人の席で配られた手の強さに差がないか
// 3) 配る処理(multi.mjs)が BOT かどうかを見ていないか
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Hand } from './multi.mjs'
import { shuffle, deck } from './game.mjs'
import { percentile } from './ai.mjs'

// カイ二乗の上側確率(Wilson–Hilferty 近似)
const pval = (x2, df) => { const z = (Math.cbrt(x2 / df) - (1 - 2 / (9 * df))) / Math.sqrt(2 / (9 * df)); return .5 * erfc(z / Math.SQRT2) }
function erfc(x) { const t = 1 / (1 + .5 * Math.abs(x)), y = t * Math.exp(-x * x - 1.26551223 + t * (1.00002368 + t * (.37409196 + t * (.09678418 + t * (-.18628806 + t * (.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-.82215223 + t * .17087277))))))))); return x >= 0 ? y : 2 - y }

const N = 120000, SEATS = 6, POS = SEATS * 2
// 1) 対人卓の配り方(multi.mjs): 各席の手札12枠 × 52枚
const cnt = Array.from({ length: POS }, () => new Array(52).fill(0)), idx = new Map(deck().map((c, i) => [c, i]))
const bot = [true, false, true, false, true, false]
const strength = { bot: [], human: [] }, pairs = { bot: 0, human: 0 }, aces = { bot: 0, human: 0 }
for (let n = 0; n < N; n++) {
  const ps = Array.from({ length: SEATS }, (_, i) => ({ name: 'p' + i, cash: 2000, bot: bot[i] ? { id: 'b' + i } : undefined }))
  const h = new Hand(ps, n % SEATS, 20, { unit: 10 })
  ps.forEach((p, i) => {
    cnt[i * 2][idx.get(p.cards[0])]++; cnt[i * 2 + 1][idx.get(p.cards[1])]++
    const k = p.bot ? 'bot' : 'human'
    strength[k].push(percentile(...p.cards)); if (p.cards[0][0] === p.cards[1][0]) pairs[k]++; if (p.cards[0][0] === 'A' && p.cards[1][0] === 'A') aces[k]++
  })
}
let x2 = 0; const e = N / 52
for (const row of cnt) for (const c of row) x2 += (c - e) ** 2 / e
const df = POS * 51, p1 = pval(x2, df)
assert(p1 > .001 && p1 < .999, '配り方に偏り p=' + p1)

// 2) BOT の席と人の席の手の強さ(上位何%か)の平均と、ポケットペア・AA の割合
const mean = a => a.reduce((s, x) => s + x, 0) / a.length
const sd = a => { const m = mean(a); return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / a.length) }
const mb = mean(strength.bot), mh = mean(strength.human), se = Math.sqrt(sd(strength.bot) ** 2 / strength.bot.length + sd(strength.human) ** 2 / strength.human.length)
assert(Math.abs(mb - mh) < 4 * se, 'BOT の席の手が強い/弱い: ' + mb + ' / ' + mh)
const per = strength.bot.length, pairB = pairs.bot / per, pairH = pairs.human / per
assert(Math.abs(pairB - 1 / 17) < .003 && Math.abs(pairH - 1 / 17) < .003, 'ペアの割合 ' + pairB + ' ' + pairH)

// 3) 配る処理が BOT を見ていない
const src = readFileSync(new URL('./multi.mjs', import.meta.url), 'utf8')
assert(!/\bbot\b/i.test(src), 'multi.mjs に bot の分岐がある')
assert(/randomInt/.test(src) && !/Math\.random/.test(src), 'multi.mjs が暗号の乱数を使っていない')

// 4) AI練習(game.mjs)の混ぜ方も同じように確かめる
const c2 = Array.from({ length: 52 }, () => new Array(52).fill(0))
for (let n = 0; n < 60000; n++) shuffle(deck()).forEach((c, i) => c2[i][idx.get(c)]++)
let y2 = 0; const e2 = 60000 / 52
for (const row of c2) for (const c of row) y2 += (c - e2) ** 2 / e2
const p2 = pval(y2, 52 * 51)
assert(p2 > .001 && p2 < .999, 'AI練習の混ぜ方に偏り p=' + p2)

console.log(`配牌 ${N}ハンド: 位置の偏り p=${p1.toFixed(3)}(0.001〜0.999なら偏りなし)・BOTの席 平均${(mb * 100).toFixed(2)}% / 人の席 ${(mh * 100).toFixed(2)}%・ペア ${(pairB * 100).toFixed(2)}% / ${(pairH * 100).toFixed(2)}%(理論値 5.88%)・AA ${aces.bot} / ${aces.human} 回・AI練習 p=${p2.toFixed(3)} PASS`)
