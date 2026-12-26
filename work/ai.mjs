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

// 役の強さを速く引く。規則は game.mjs の score だけが持ち、ここはその答えを覚えておくだけ(aitest.mjs で score と同じことを確かめる)。
// フラッシュでなければ強さは数字の枚数だけで決まる(7枚で49,205通り)。初めて見た組み合わせのときだけ score を呼ぶ。
const SU='♠♥♦♣',code=c=>ranks.indexOf(c[0])+13*SU.indexOf(c[1]),P5=Array.from({length:13},(_,i)=>5**i)
const SLOTS=1<<17,KEYS=new Int32Array(SLOTS),VALS=new Int32Array(SLOTS),FLUSH=new Int32Array(8192),cnt=new Int32Array(4)
function power(a,n){
 let k=0;cnt[0]=cnt[1]=cnt[2]=cnt[3]=0
 for(let i=0;i<n;i++){let c=a[i];cnt[c/13|0]++;k+=P5[c%13]}
 for(let s=0;s<4;s++)if(cnt[s]>=5){
  let m=0;for(let i=0;i<n;i++)if((a[i]/13|0)===s)m|=1<<a[i]%13
  return FLUSH[m]||=score([...ranks].filter((_,r)=>m>>r&1).map(r=>r+'♠')).n
 }
 let h=Math.imul(k,0x9E3779B1)>>>15
 for(;KEYS[h];h=h+1&SLOTS-1)if(KEYS[h]===k)return VALS[h]
 let cards=[];for(let i=0;i<n;i++)cards.push(ranks[a[i]%13]+SU[i%4])
 KEYS[h]=k;return VALS[h]=score(cards).n
}
const buf=new Int32Array(7)
export function strength(cards){let n=cards.length;for(let i=0;i<n;i++)buf[i]=code(cards[i]);return power(buf,n)}
const PCTI=(()=>{let d=deck(),t=new Float32Array(2704);for(let a of d)for(let b of d)if(a!==b)t[code(a)*52+code(b)]=percentile(a,b);return t})()

// 勝率(モンテカルロ)。opps は相手の人数、range は相手の手札を上位何%から引くか(1なら全部)。
// opps を [{range,heat}] にすると相手ごとに変えられる。heat は、フロップ以降に賭けてきた相手ほど場に合った手を持つと見る度合い
// (0なら見ない。1なら候補を2組引いて強い方、のように引く組の数を増やす)。
const pool=new Int32Array(52),deckI=new Int32Array(7)
export function equity(hand,board,opps,range=1,sims=400,rand=Math.random){
 let who=typeof opps==='number'?Array.from({length:opps},()=>({range,heat:0})):opps
 let used=new Set([...hand,...board].map(code)),size=0;for(let c=0;c<52;c++)if(!used.has(c))pool[size++]=c
 let nb=board.length,win=0,h0=code(hand[0]),h1=code(hand[1]);board.forEach((c,i)=>deckI[i]=code(c))
 let left,hs=new Int32Array(who.length*2)
 // 残りの札から2枚を選ぶ(まだ抜かない)。選んだ場所を ia, ib に入れる
 let ia=0,ib=0,pick=()=>{ia=Math.floor(rand()*left);ib=Math.floor(rand()*(left-1));if(ib>=ia)ib++}
 let drop=()=>{let hi=Math.max(ia,ib),lo=Math.min(ia,ib),t=pool[hi];pool[hi]=pool[--left];pool[left]=t;t=pool[lo];pool[lo]=pool[--left];pool[left]=t}
 for(let s=0;s<sims;s++){
  left=size
  for(let o=0;o<who.length;o++){
   let {range:R,heat=0}=who[o],k=nb>=3?1+Math.floor(heat)+(rand()<heat%1?1:0):1,best=-1,ba=0,bb=0
   for(let j=0;j<k;j++){
    for(let t=0;t<40;t++){pick();if(R>=1||PCTI[pool[ia]*52+pool[ib]]<=R)break}
    if(k===1){ba=ia;bb=ib;break}
    deckI[nb]=pool[ia];deckI[nb+1]=pool[ib];let x=power(deckI,nb+2);if(x>best){best=x;ba=ia;bb=ib}
   }
   ia=ba;ib=bb;hs[o*2]=pool[ia];hs[o*2+1]=pool[ib];drop()
  }
  for(let i=nb;i<5;i++){let j=Math.floor(rand()*left),t=pool[j];pool[j]=pool[--left];pool[left]=t;deckI[i]=t}
  deckI[5]=h0;deckI[6]=h1;let me=power(deckI,7),top=0
  for(let o=0;o<who.length;o++){deckI[5]=hs[o*2];deckI[6]=hs[o*2+1];let x=power(deckI,7);if(x>top)top=x}
  if(me>top)win++;else if(me===top)win+=.5
 }
 return win/sims
}

// 押し込む(オールイン)範囲: 持ち点がBBの何倍かで広げる。リスクの重み(BF)が大きいほど狭める。
export const pushRange=(bbs,bf=1)=>Math.min(.65,.07+1.5/Math.max(1,bbs))/Math.sqrt(Math.max(1,bf))

// リスクの重み(バブルファクター)。大会でなければ1。villain は {index}(stacks の中の番号)
export function riskOf(v,villain){
 let bf=1
 if(v.stacks&&v.pay&&villain&&v.stacks.length<=12){try{bf=bubble(v.stacks,v.pay,v.hero,villain.index,v.pot).bf}catch{}}
 return isFinite(bf)?bf:99
}

// 判断。v は1人の手番の情報:
//  cards, board, pot(場の合計), call(コールに必要な額), min, max(レイズ後の合計の上限), can(レイズ可), bet(今回出している額), stack(手元), bb, unit
//  opps: [{stack, bet, allin}](フォールドしていない相手), raised(このラウンドで BB を超えるベットがあったか)
//  stacks, pay, hero, villainOf(i)(ICM 用。stacks はトーナメントの生きている全員の持ち点、pay は仮の価値。なければ BF=1)
export function decide(v,rand=Math.random){
 let n=v.opps.length,bbs=(v.stack+v.bet)/v.bb,pre=v.board.length===0,pct=pre?percentile(...v.cards):null
 let aggressor=v.opps.reduce((a,o)=>o.bet>(a?.bet??-1)?o:a,null)
 let bf=riskOf(v,aggressor)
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
