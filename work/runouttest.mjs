import {riverMatters,winners} from './runout.mjs'
import assert from 'node:assert/strict'
// AA 対 KK、ボードにKがなくても K が1枚残っていれば逆転の目がある
assert.equal(riverMatters([['A♠','A♥'],['K♠','K♥']],['2♣','7♦','9♥','J♣']),true)
// フォーカード完成済み 対 何も当たらない手 … ドローイングデッド
assert.equal(riverMatters([['A♠','A♥'],['K♠','Q♥']],['A♣','A♦','2♥','7♣']),false)
// ストレートが完成していて、相手はどのカードでも届かない
assert.equal(riverMatters([['8♠','9♥'],['2♣','3♦']],['5♣','6♦','7♥','K♣']),false) // 5〜9のストレート完成、2-3はどの1枚でも上回れない
// フラッシュドロー: ハートが落ちれば逆転
assert.equal(riverMatters([['A♠','A♦'],['5♥','6♥']],['2♥','9♥','K♣','J♠']),true)
assert.equal(winners([['A♠','A♥'],['K♠','K♥']],['2♣','7♦','9♥','J♣','K♦']),'1')
assert.equal(riverMatters([['A♠'],['K♠']].map(h=>h),['2♣','7♦','9♥']),false) // 場が4枚でなければ出さない
console.log('runout PASS')
