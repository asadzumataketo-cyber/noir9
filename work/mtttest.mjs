import {itmLine,handForHand,draw,nextBlinds,worstSeat,plan,placeRound} from './mtt.mjs'
import {Clock} from './tourney.mjs'
import assert from 'node:assert/strict'
assert.equal(itmLine(20),3);assert.equal(itmLine(5),1)
assert.equal(handForHand(4,2,20,9),true)   // 入賞3人の1人手前
assert.equal(handForHand(10,2,20,9),true)  // ファイナルテーブルの1人手前
assert.equal(handForHand(4,1,20,9),false)  // 1卓なら不要
assert.equal(handForHand(7,2,20,9),false)
// 卓割り: 20人を9人卓 → 3卓(7,7,6)、席は重複しない
{let t=draw([...Array(20).keys()],9);assert.deepEqual(t.map(x=>x.length),[7,7,6]);for(let x of t){assert.equal(new Set(x.map(y=>y.seat)).size,x.length);assert(x.every(y=>y.seat>=0&&y.seat<9))}}
{let t=draw([...Array(13).keys()],6);assert.deepEqual(t.map(x=>x.length),[5,4,4]);for(let x of t)assert(x.every(y=>y.seat<6))}
// 次のブラインド
assert.deepEqual(nextBlinds([0,2,5,7],0,5),{btn:2,sb:5,bb:7})
assert.deepEqual(nextBlinds([3,6],3,6),{btn:6,sb:6,bb:3})
// 最も不利な席: SB(5)と BB(7)の間の空席6 → 次のハンドで BB
assert.equal(worstSeat([0,2,5,7],[1,3,4,6,8],0,5,9),6)
// SBとBBの間に空席がなければ、BBのあと(ボタンより前)の空席。SBになる席(ボタンとSBの間)は避ける
assert.equal(worstSeat([0,1,2,3],[4,5,6,7,8],0,2,9),4)
assert.equal(worstSeat([0,1,2,3,4,5,6,7],[8],7,1,9),8)
// 組み替えの判断
assert.deepEqual(plan([5,4],9),{final:true})
assert.deepEqual(plan([6,6,5],9),{brk:2})
assert.deepEqual(plan([8,6],9),{balance:{from:0,to:1}})
assert.deepEqual(plan([8,7],9),{})
// 同じ回の敗退: 同じ卓は持ち点順、別の卓は同順位
assert.deepEqual(placeRound([{name:'A',startStack:800,table:1},{name:'B',startStack:500,table:1},{name:'C',startStack:300,table:2}],10).map(x=>x.name+x.place).join(' '),'A8 B9 C8')
assert.deepEqual(placeRound([{name:'A',startStack:800,table:1},{name:'C',startStack:300,table:2}],4).map(x=>x.place),[3,3])
// 時計を2分進める
{let c=new Clock('standard',0);c.pause(60000);c.skip(120000);assert.equal(c.elapsed(999999),180000)}
console.log('mtt PASS')
// 賞金の配分: 合計が総額と同じ、上の順位ほど多い、例の数値
{
 const {payouts}=await import('./mtt.mjs')
 assert.deepEqual(payouts(18000,3),[10400,4670,2930])
 assert.deepEqual(payouts(30000,5),[14350,6450,4050,2900,2250])
 for(let n=1;n<=30;n++)for(let fee of [100,500,1000,5000]){let pool=n*fee,p=payouts(pool,itmLine(n));assert.equal(p.reduce((a,b)=>a+b,0),pool);for(let i=1;i<p.length;i++)assert(p[i-1]>=p[i])}
 for(let n=1;n<=60;n++)for(let fee of [2e5,5e5,1e6,5e6,1e7,5e7,1e8]){let pool=n*fee,p=payouts(pool,itmLine(n));assert.equal(p.reduce((a,b)=>a+b,0),pool);for(let i=0;i<p.length;i++){assert.equal(p[i]%1e4,0);assert(i===0||p[i-1]>=p[i])}}   // 1億×60人でも合計はぴったり、1万単位
 assert.deepEqual(payouts(0,3),[])
 console.log('賞金の配分 PASS')
}
