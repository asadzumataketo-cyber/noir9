import {icm,bubble,ladder} from './icm.mjs'
import assert from 'node:assert/strict'
const near=(a,b,eps,msg)=>assert(Math.abs(a-b)<=eps,msg+': '+a+' vs '+b)
// 設計書 5.1 の例: 6-Max SNG、総チップ60,000、配分 5,000/3,000/2,000、残り4人
const st=[25000,18000,11000,6000],pay=[5000,3000,2000]
let ev=icm(st,pay)
near(ev[0],3429.5,1,'P1');near(ev[1],2963.6,1,'P2');near(ev[2],2250.6,1,'P3');near(ev[3],1356.2,1,'P4')
near(ev.reduce((t,x)=>t+x,0),10000,1e-6,'total')
let b=bubble(st,pay,0,1);near(b.bf,1.64,.01,'BF P1vP2');near(b.need,.622,.002,'need P1vP2')
b=bubble(st,pay,1,0);near(b.bf,2.75,.01,'BF P2vP1');near(b.need,.734,.002,'need P2vP1')
b=bubble(st,pay,2,0);near(b.bf,2.33,.01,'BF P3vP1');near(b.need,.699,.002,'need P3vP1')
b=bubble(st,pay,3,0);near(b.bf,1.62,.01,'BF P4vP1');near(b.need,.618,.002,'need P4vP1')
// ヘッズアップは BF=1(チップと価値が1対1)
b=bubble([40000,20000],[5000,3000],0,1);near(b.bf,1,1e-9,'HU');near(b.need,.5,1e-9,'HU need')
// サテライト(3人に同じ価値)のバブル
const sat=[1000,1000,1000]
b=bubble(st,sat,0,1);near(b.bf,4.15,.01,'sat P1vP2');near(b.need,.806,.002,'sat need P1vP2')
b=bubble(st,sat,1,0);near(b.bf,8.30,.01,'sat P2vP1');near(b.need,.892,.002,'sat need P2vP1')
// デッドマネーがあると必要勝率は下がる
assert(bubble(st,pay,1,0,18000+3000).need<bubble(st,pay,1,0).need)
// 敗退者(0点)は除いて計算する
near(icm([0,25000,18000,11000,6000],pay)[1],3429.5,1,'zero stack')
// 仮の価値
assert.deepEqual(ladder(6).map(x=>Math.round(x*100)),[65,35]);assert.deepEqual(ladder(9).map(x=>Math.round(x*100)),[50,30,20]);assert.equal(ladder(30).length,9);near(ladder(30).reduce((t,x)=>t+x,0),1,1e-9,'sum')
console.log('icm PASS')
