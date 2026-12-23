// トーナメントの規則のうち、通信や描画に依存しない部分(tourneytest.mjs で検証)。
// ブラインド段階表、レベルとブレイクの時計、敗退順位。賞金・チケット・課金は扱わない(弁護士確認が必要なため対象外)。

// BBの階段。WSOPメインの序盤(100/200 → 200/300 → 200/400 → 300/500 → 300/600)にならい、1段あたり1.2〜1.5倍。
// 2,000 の次は 3,000(1.5倍)。2,400 を飛ばすことで、レベル11から100点チップを使わずに済む(カラーアップできる)。
const BB=[200,300,400,500,600,800,1000,1200,1600,2000,3000,4000,5000,6000,8000,10000,12000,16000,20000,25000,30000,40000,50000,60000,80000,100000,120000,160000,200000,250000,300000,400000,500000]
const UNIT=100 // トーナメントの最小チップ
const sbOf=bb=>({300:200,500:300}[bb]??Math.ceil(bb/2/UNIT)*UNIT)
// トーナメントで使うチップの額面(chips.mjs の DENOMS のうち100以上)
export const CHIPS=[100,500,1000,5000,25000]
let levels=BB.map((bb,i)=>({level:i+1,sb:sbOf(bb),bb,ante:bb})) // BBアンティは常にBBと同額
// 各レベルの最小チップ: そのレベル以降のブラインドがすべて割り切れる最大の額面。上がったレベルでカラーアップする。
levels.forEach((L,i)=>{L.chip=Math.max(...CHIPS.filter(d=>levels.slice(i).every(M=>M.sb%d===0&&M.bb%d===0)))})
export const LEVELS=levels

// 設計書 1.2 のプリセット。分は1レベルの長さ。breakEvery レベルごとに breakMin 分の休憩。
export const PRESETS={
 // late: このレベルの終わりまでレイトレジストと再エントリーを受け付ける(設計書 2.1)
 deep:    {name:'ディープスタック',stack:50000,min:12,breakEvery:5,breakMin:5,late:10},
 standard:{name:'スタンダード',   stack:30000,min:10,breakEvery:6,breakMin:5,late:8},
 turbo:   {name:'ターボ',         stack:20000,min:5, breakEvery:0,breakMin:0,late:6},
 hyper:   {name:'ハイパーターボ', stack:10000,min:3, breakEvery:0,breakMin:0,late:4},
}
export const unit=UNIT

// 時計。開始時刻と一時停止の合計から、壁時計の今の位置を出す(端末が寝ても再接続で正しい位置に戻る)。
export class Clock{
 // 試験用: NOIR_CLOCK_SCALE を 0.01 などにするとレベルと休憩を短くする(既定1)
 constructor(preset,start){this.scale=Number(globalThis.process?.env?.NOIR_CLOCK_SCALE)||1;this.cfg=PRESETS[preset];this.preset=preset;this.start=start;this.paused=0;this.pausedAt=0}
 pause(now){if(!this.pausedAt)this.pausedAt=now}
 resume(now){if(this.pausedAt){this.paused+=now-this.pausedAt;this.pausedAt=0}}
 // ハンドフォーハンド中は1ハンドごとに時計を2分進める(TDA 2024・JOPT)
 skip(ms){this.paused-=ms}
 elapsed(now){return (this.pausedAt||now)-this.start-this.paused}
 // 段階の並び: レベル1, レベル2, …, (breakEvery ごとに)休憩
 at(now){
  let {min,breakEvery,breakMin}=this.cfg,lv=min*60000*this.scale,br=breakMin*60000*this.scale,t=Math.max(0,this.elapsed(now)),i=0
  while(true){
   if(t<lv||i===LEVELS.length-1){
    let L=LEVELS[i],next=LEVELS[i+1]||null,brk=breakEvery?(breakEvery-(i%breakEvery)-1)*lv+(lv-Math.min(t,lv)):null
    return {...L,onBreak:false,msLeft:Math.max(0,lv-t),next,msToBreak:brk,paused:!!this.pausedAt,colorUp:next&&next.chip>L.chip?next.chip:0}
   }
   t-=lv
   if(breakEvery&&(i+1)%breakEvery===0){
    if(t<br)return {...LEVELS[i+1],onBreak:true,msLeft:br-t,next:LEVELS[i+1],msToBreak:0,paused:!!this.pausedAt}
    t-=br
   }
   i++
  }
 }
}

// カラーアップのチップレース(TDA Rule 24)。stacks は持ち点の配列。from→to に最小チップを上げる。
// 各席の端数(to で割り切れない分)を集め、端数の古いチップ1枚につきカードを1枚(1人5枚まで)配る。
// 1人の一番強いカード(数字、同じならスート ♠>♥>♦>♣)が強い順に、新しいチップを1人1枚まで配る。配る枚数は端数の合計を to で割って四捨五入。
// チップレースで持ち点がなくなる人には、新しい最小チップを1枚渡す(チップレースでは敗退しない)。
const RANKS='23456789TJQKA',SUITS='♣♦♥♠'
const power=c=>RANKS.indexOf(c[0])*4+SUITS.indexOf(c[1])
export function chipRace(stacks,from,to,rand=Math.random){
 let deck=[...RANKS].flatMap(r=>[...SUITS].map(s=>r+s))
 for(let i=deck.length-1;i>0;i--){let j=Math.floor(rand()*(i+1));[deck[i],deck[j]]=[deck[j],deck[i]]}
 let rows=stacks.map((cash,i)=>{let odd=cash%to,cards=odd?deck.splice(0,Math.min(5,Math.ceil(odd/from))):[];return {i,cash,odd,cards,best:cards.length?Math.max(...cards.map(power)):-1,won:0}})
 let pool=rows.reduce((t,r)=>t+r.odd,0),count=Math.min(rows.filter(r=>r.odd).length,Math.round(pool/to))
 ;[...rows].filter(r=>r.odd).sort((a,b)=>b.best-a.best).slice(0,count).forEach(r=>r.won=to)
 for(let r of rows){r.after=r.cash-r.odd+r.won;if(r.cash>0&&r.after===0){r.after=to;r.saved=true}}
 return rows
}

// 1ハンドの敗退者に順位を付ける。busted は {name, startStack}。left は敗退前の残り人数。
// 同じハンドで複数人が敗退したら、ハンド開始時の持ち点が多い方が上位。同じ持ち点なら同順位(TDA Rule 22)。
export function placeBusted(busted,left){
 let sorted=[...busted].sort((a,b)=>b.startStack-a.startStack),out=[],pos=left-busted.length+1
 for(let i=0;i<sorted.length;i++){
  let p=sorted[i],tieFrom=sorted.findIndex(q=>q.startStack===p.startStack)
  out.push({...p,place:pos+tieFrom})
 }
 return out
}

// 卓の情報(トーナメントクロックの表示用)。BB換算は小数1桁。
// total はハンド中のポットも含めた場の総チップ(フリーズアウトなら エントリー数×初期点)。省略時は持ち点の合計。
export function fieldInfo(stacks,entries,bb,total){
 let alive=stacks.filter(s=>s>0);total??=alive.reduce((t,s)=>t+s,0);let avg=alive.length?Math.round(total/alive.length):0
 return {left:alive.length,entries,total,avg,avgBB:bb?Math.round(avg/bb*10)/10:0}
}
