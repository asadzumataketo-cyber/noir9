import assert from 'node:assert/strict'
import {made,results} from './hand-mark.mjs'
import {settledPots,potResults} from './runout.mjs'
const check=(cards,role,count)=>{
 const hand=made(cards.split(' '))
 assert.equal(hand.name,role)
 assert.equal(hand.marked.size,count)
 return hand
}
assert.equal(made(['?','A♥','K♦','Q♦','J♠']),null)
check('K♠ 7♦ 2♣ A♥ Q♥','ハイカード',0)
check('K♠ 7♦ 2♣ K♥ Q♥','ワンペア',2)
check('K♠ 7♦ 2♣ Q♦ K♥ Q♥','ツーペア',4)
check('K♠ 7♦ 2♣ Q♦ K♦ K♥ Q♥','フルハウス',5)
check('K♠ 7♦ 2♣ K♦ K♥','スリーカード',3)
check('K♠ 7♦ 2♣ K♦ K♥ K♣','フォーカード',4)
check('2♠ 3♦ 4♣ A♦ 5♥','ストレート',5)
check('2♠ 3♠ 4♠ A♠ 8♠','フラッシュ',5)
check('2♠ 3♠ 4♠ A♠ 5♠','ストレートフラッシュ',5)
const board='A♠ K♠ Q♠ J♠ T♠'.split(' ')
assert.deepEqual(check(board.join(' ')+' A♦ T♣','ロイヤルフラッシュ',5).five,board)
const seats=['a','b','c'].map((name,seat)=>({name,seat,rank:'ロイヤルフラッシュ',cards:['A♦','T♣']}))
potResults({phase:'end',seats,pots:[[0,1],[1],[2]].map((ids,i)=>({seats:ids,size:60,winners:ids.map(j=>seats[j].name),refund:i===2}))})
const rows=results(settledPots(seats),board,0)
assert.equal(rows.length,3)
assert.match(rows[0].who,/あなた.*引き分け/)
assert.match(rows[2].who,/サイド1/)
assert.equal(rows[2].cards,'A♠  K♠  Q♠  J♠  10♠')
assert.equal(results([{seats:[{name:'x',cards:['A♦','T♣']}]}],board,0)[0].cards,'')
console.log('hand-mark PASS')
