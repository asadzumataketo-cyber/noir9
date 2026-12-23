// トーナメント用のAI(設計書 5)。ICM でリスクの重みを測り、押し引きを決める。通信や描画に依存しない(aitest.mjs で検証)。
// チップの期待値だけでなく、バブルファクター(負けたときの痛み ÷ 勝ったときの得)で必要な勝率を引き上げる。
// 序盤は BF≈1 でチップ重視、バブルや最終卓では BF が上がって慎重に、ヘッズアップでは BF=1 に戻る。これは ICM の計算そのものから出る。
import {score,deck,ranks} from './game.mjs'
import {icm,bubble} from './icm.mjs'

// 手札2枚の強さの順位(上位何%か)。Chen の式で169通りに点を付け、1326組で順位を作る。
const RV={A:10,K:8,Q:7,J:6,T:5}
function chen(a,b){
 let v=c=>ranks.indexOf(c[0])+2,x=Math.max(v(a),v(b)),y=Math.min(v(a),v(b)),hi=x>=11?RV[ranks[x-2]]:x/2
 let s=x===y?Math.max(5,hi*2):hi,gap=x-y-1
 if(x!==y){if(a[1]===b[1])s+=2;s-=gap<=0?0:gap===1?1:gap===2?2:gap===3?4:5;if(gap<=1&&x<12)s+=1}
 return s
}
const PCT=(()=>{let d=deck(),all=[];for(let i=0;i<52;i++)for(let j=i+1;j<52;j++)all.push([d[i],d[j],chen(d[i],d[j])]);all.sort((p,q)=>q[2]-p[2])
 let m=new Map();all.forEach(([a,b,s],i)=>{let k=key(a,b);if(!m.has(k))m.set(k,i/all.length)});return m})()
function key(a,b){let v=c=>ranks.indexOf(c[0]);let [x,y]=v(a)>=v(b)?[a,b]:[b,a];return x[0]+y[0]+(x[0]===y[0]?'':x[1]===y[1]?'s':'o')}
export const percentile=(a,b)=>PCT.get(key(a,b))

// 勝率(モンテカルロ)。opps は相手の人数、range は相手の手札を上位何%から引くか(1なら全部)。
export function equity(hand,board,opps,range=1,sims=400,rand=Math.random){
 let known=new Set([...hand,...board]),pool=deck().filter(c=>!known.has(c)),win=0
 for(let s=0;s<sims;s++){
  let d=[...pool],take=()=>d.splice(Math.floor(rand()*d.length),1)[0],hs=[]
  for(let o=0;o<opps;o++){let h;for(let t=0;t<40;t++){let a=take(),b=take();if(range>=1||percentile(a,b)<=range||t===39){h=[a,b];break}d.push(a,b)}hs.push(h)}
  let b=[...board];while(b.length<5)b.push(take())
  let me=score([...hand,...b]).n,best=Math.max(...hs.map(h=>score([...h,...b]).n))
  if(me>best)win++;else if(me===best)win+=.5
 }
 return win/sims
}

// 押し込む(オールイン)範囲: 持ち点がBBの何倍かで広げる。リスクの重み(BF)が大きいほど狭める。
export const pushRange=(bbs,bf=1)=>Math.min(.65,.07+1.5/Math.max(1,bbs))/Math.sqrt(Math.max(1,bf))

// 判断。v は1人の手番の情報:
//  cards, board, pot(場の合計), call(コールに必要な額), min, max(レイズ後の合計の上限), can(レイズ可), bet(今回出している額), stack(手元), bb, unit
//  opps: [{stack, bet, allin}](フォールドしていない相手), raised(このラウンドで BB を超えるベットがあったか)
//  stacks, pay, hero, villainOf(i)(ICM 用。stacks はトーナメントの生きている全員の持ち点、pay は仮の価値。なければ BF=1)
export function decide(v,rand=Math.random){
 let n=v.opps.length,bbs=(v.stack+v.bet)/v.bb,pre=v.board.length===0,pct=pre?percentile(...v.cards):null
 let aggressor=v.opps.reduce((a,o)=>o.bet>(a?.bet??-1)?o:a,null)
 let bf=1
 if(v.stacks&&v.pay&&aggressor&&v.stacks.length<=12){try{bf=bubble(v.stacks,v.pay,v.hero,aggressor.index,v.pot).bf}catch{}}
 if(!isFinite(bf))bf=99
 // レイズできない場面(短いオールインのあと等)ではコールにする
 const raiseTo=t=>{if(!v.can)return {cmd:'call'};let x=Math.max(v.min,Math.min(v.max,Math.ceil(t/v.unit)*v.unit));return {cmd:'raise',n:x}}
 const allin=()=>v.can?{cmd:'raise',n:v.max}:{cmd:'call'}
 const out=(cmd,why)=>({cmd,why})
 // 相手の残りの範囲: 大きく賭けてきた相手ほど強い手に絞る
 let facing=v.call>0&&(v.raised||!pre),villainBBs=aggressor?(aggressor.stack+aggressor.bet)/v.bb:99
 let range=!facing?1:aggressor?.allin&&pre?Math.min(1,pushRange(villainBBs)*1.3):Math.max(.12,Math.min(1,1.2*v.pot/(v.pot+v.call*3)))
 let eq=equity(v.cards,v.board,Math.max(1,n),range,pre?300:400,rand)
 let chipNeed=v.call>0?v.call/(v.pot+v.call):0
 let need=v.call>0?(bf===1?chipNeed:bf*v.call/(v.pot+bf*v.call)):0
 let info={eq,need,chipNeed,bf}
 if(pre){
  // 浅い持ち点はオールインかフォールド
  if(bbs<=12){
   if(!v.raised)return pct<=pushRange(bbs,bf)?{...allin(),...info}:v.call?{...out('fold'),...info}:{...out('call'),...info}
   return eq>=need?{...(v.call>=v.stack?out('call'):allin()),...info}:{...out('fold'),...info}
  }
  if(!v.raised){
   let open=(.16+.1*Math.min(1,1/Math.max(1,n-1)))/Math.sqrt(bf)
   if(pct<=open&&v.can)return {...raiseTo(v.bb*2.5),...info}
   return v.call?{...out('fold'),...info}:{...out('call'),...info}
  }
  if(pct<=.035/Math.sqrt(bf)&&v.can)return {...raiseTo((v.call+v.bet)*3),...info}
  return eq>=need&&(pct<=.14/Math.sqrt(bf)||v.call<=v.bb*2)?{...out('call'),...info}:{...out('fold'),...info}
 }
 // フロップ以降: 勝率と必要勝率で決める。強ければ価値のベット、ときどきブラフ
 if(v.call===0){
  if(eq>.62&&v.can)return {...raiseTo(v.pot*.6),...info}
  if(eq<.3&&n===1&&rand()<.08&&v.can)return {...raiseTo(v.pot*.5),...info}
  return {...out('call'),...info}
 }
 if(eq>need+.18&&eq>.6&&v.can)return {...raiseTo((v.call+v.bet)*2.5+v.pot*.5),...info}
 return eq>=need?{...out('call'),...info}:{...out('fold'),...info}
}

// 練習モードで人に見せる目安(設計書 5.2: 対人戦では出さない)
export function advice(v){
 let d=decide(v,Math.random)
 return {action:d.cmd==='fold'?'フォールド':d.cmd==='raise'?(d.n>=v.max?'オールイン':'レイズ'):v.call?'コール':'チェック',eq:d.eq,need:d.need,chip:d.chipNeed,bf:d.bf}
}
