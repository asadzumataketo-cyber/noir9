// 複数卓トーナメントの規則のうち、通信や描画に依存しない部分(mtttest.mjs で検証)。
import {nextButton} from './multi.mjs'

// 入賞ライン(名誉のみ。賞金はない)。エントリーの上位15%(切り上げ)。
export const itmLine=entries=>Math.max(1,Math.ceil(entries*.15))
// ハンドフォーハンド: 卓が2つ以上あり、入賞ラインかファイナルテーブルのあと1人手前のとき。
export const handForHand=(alive,tables,entries,size)=>tables>1&&(alive===itmLine(entries)+1||alive===size+1)

// 開始時の卓割り: 人数を均等に分け、各卓の席はランダム。shuffle 済みの配列を渡す。
export function draw(players,size,rand=Math.random){
 let n=Math.ceil(players.length/size),tables=Array.from({length:n},()=>[])
 players.forEach((p,i)=>tables[i%n].push(p))
 return tables.map(list=>{let seats=[...Array(size).keys()];for(let i=seats.length-1;i>0;i--){let j=Math.floor(rand()*(i+1));[seats[i],seats[j]]=[seats[j],seats[i]]}return list.map((p,i)=>({p,seat:seats[i]}))})
}

// 次のハンドの SB と BB の席(席番号)。seats は配る席の昇順。
export function nextBlinds(seats,button,lastBB){
 let btn=nextButton(seats,button,lastBB),i=seats.indexOf(btn)
 if(seats.length===2)return {btn,sb:btn,bb:seats[(i+1)%2]}
 return {btn,sb:seats[(i+1)%seats.length],bb:seats[(i+2)%seats.length]}
}
// 移動してくる人の席(TDA Rule 12-A: 最も不利な席)。次のハンドで BB になる空席を優先し、SB になる席は避ける。
export function worstSeat(seats,empty,button,lastBB,size){
 if(!empty.length)return null
 if(seats.length<2)return empty[0]
 let {btn,sb,bb}=nextBlinds(seats,button,lastBB),after=(from,to)=>{let out=[];for(let k=1;k<size;k++){let x=(from+k)%size;if(x===to)break;out.push(x)}return out}
 return after(sb,bb).find(x=>empty.includes(x))??after(bb,btn).find(x=>empty.includes(x))??empty[0]
}

// 卓の組み替えの判断。counts は卓ごとの残り人数。
// final: 全員が1卓に収まる → ファイナルテーブル。brk: 1卓減らせる → 人数の一番少ない卓を解体。balance: 人数差が2以上 → 最多の卓から最少の卓へ1人。
export function plan(counts,size){
 let alive=counts.reduce((t,n)=>t+n,0)
 if(counts.length>1&&alive<=size)return {final:true}
 if(Math.ceil(alive/size)<counts.length){let min=Math.min(...counts);return {brk:counts.indexOf(min)}}
 let max=Math.max(...counts),min=Math.min(...counts)
 if(max-min>=2)return {balance:{from:counts.indexOf(max),to:counts.indexOf(min)}}
 return {}
}

// 同じハンドフォーハンドの回で敗退した人の順位(TDA Rule 22)。busted は {name,startStack,table}。
// 同じ卓ならハンド開始時の持ち点が多い方が上位、別の卓どうしは同順位。
export function placeRound(busted,left){
 let base=left-busted.length+1
 return busted.map(b=>({...b,place:base+busted.filter(o=>o.table===b.table&&o.startStack>b.startStack).length}))
}

// 賞金の配分(ゲーム内通貨の保有チップ。換金なし)。参加費の総額 pool を入賞ライン paid 人に、上の順位ほど多く配る。
// 重みは 1/順位^1.15(上位厚め)。端数は10単位(総額が10万からは1万単位)で切り捨て、残りは1位へ。合計は必ず pool と同じ
export function payouts(pool,paid,exp=1.15,unit=pool>=1e5?1e4:10){
 if(pool<=0||paid<1)return []
 let w=Array.from({length:paid},(_,i)=>1/Math.pow(i+1,exp)),sum=w.reduce((a,b)=>a+b,0)
 let p=w.map(x=>Math.floor(pool*x/sum/unit)*unit);p[0]+=pool-p.reduce((a,b)=>a+b,0)
 return p
}
