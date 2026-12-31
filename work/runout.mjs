// オールイン後の最後の1枚(リバー)の演出を出すかどうか。描画に依存しない(runouttest.mjs で検証)。
// 残りのカードのどれが落ちるかで勝者が変わるとき(劣勢側にアウツがあるとき)だけ演出する。ドローイングデッドなら出さない。
import {en} from './geki/type.mjs'
import {score,deck} from './game.mjs'
export function winners(hands,board){
 let ns=hands.map(h=>score([...h,...board]).n),best=Math.max(...ns)
 return ns.map((n,i)=>n===best?i:-1).filter(i=>i>=0).join(',')
}
export function riverMatters(hands,board4){
 if(hands.length<2||board4.length!==4)return false
 let seen=new Set([...hands.flat(),...board4]),first=null
 for(let c of deck()){
  if(seen.has(c))continue
  let w=winners(hands,[...board4,c])
  if(first===null)first=w;else if(w!==first)return true
 }
 return false
}

// 勝率(%): 残りの場札を全通り(2枚以下)か無作為に3000回(3枚以上)引いて数える。引き分けは等分。描画に依存しない
export function equity(hands,board,trials=3000){
 let seen=new Set([...hands.flat(),...board]),rest=deck().filter(c=>!seen.has(c)),need=5-board.length,win=hands.map(()=>0),n=0
 let tally=b=>{let ns=hands.map(h=>score([...h,...b]).n),best=Math.max(...ns),w=ns.filter(x=>x===best).length;ns.forEach((x,i)=>{if(x===best)win[i]+=1/w});n++}
 if(need===0)tally(board)
 else if(need===1)for(let c of rest)tally([...board,c])
 else if(need===2)for(let i=0;i<rest.length;i++)for(let j=i+1;j<rest.length;j++)tally([...board,rest[i],rest[j]])
 else{let r=1;const rnd=()=>(r=Math.imul(r^r>>>15,2246822507)+0x9e3779b9>>>0)/4294967296
  for(let t=0;t<trials;t++){let a=rest.slice();for(let k=0;k<need;k++){let j=k+Math.floor(rnd()*(a.length-k));[a[k],a[j]]=[a[j],a[k]]}tally([...board,...a.slice(0,need)])}}
 return win.map(w=>Math.round(w/n*1000)/10)
}
// 決着の表示用に、ポットごとの勝者をまとめる(返却分は除き、同じ勝者が続くポットは1つにする)。配分の計算には使わない。
// 先頭がメインポット。seats は届いた席の情報、names は席を立った人も含む名前
// 卓の描画に渡る同じ席配列から、返却を除いた決着を参照する。
const settled=new WeakMap()
export const settledPots=seats=>settled.get(seats)||[]
export function potResults(v){
 let out=[]
 for(let p of v.pots){
  if(p.refund)continue
  let key=(p.seats||p.winners).join(),last=out.at(-1)
  if(last?.key===key){last.size+=p.size;continue}
  let seats=(p.seats?p.seats.map(n=>v.seats.find(s=>s.seat===n)):p.winners.map(n=>v.seats.find(s=>s.name===n))).filter(Boolean)
  out.push({key,size:p.size,names:p.winners,seats,rank:seats.find(s=>s.rank)?.rank||null,tie:p.winners.length>1})
 }
 if(v.phase==="end"&&v.seats)settled.set(v.seats,out)
 return out
}
const potName=(i,n)=>i?'サイド'+(n>2?i:''):'メイン'
const who=(g,max=3)=>g.names.length>max?g.names.length+'人':g.names.join('・')
// 「A　獲得」「A・B　引き分け」「メイン A　サイド B・C」
export function winnersText(gs){
 if(gs.length===1)return who(gs[0],4)+(gs[0].tie?'　引き分け':'　獲得')
 return gs.map((g,i)=>potName(i,gs.length)+' '+who(g)).join('　')
}
// 役名の帯。ポットごとに勝者が違うときは1行ずつ(3行まで)
export function winnersTelop(gs){
 if(gs.length===1)return [{pot:gs[0].tie?en('引き分け'):'',who:'',text:en(gs[0].rank||'')}]
 return gs.slice(0,3).map((g,i)=>({pot:i?'SIDE POT'+(gs.length>2?' '+i:''):'MAIN POT',who:who(g),text:en(g.rank||'')}))
}
// 役を作った5枚(7枚から一番強い5枚)
export function best5(cards){
 let best=null,bn=-1
 for(let a=0;a<cards.length;a++)for(let b=a+1;b<cards.length;b++){let five=cards.filter((_,i)=>i!==a&&i!==b);if(five.length!==5)continue;let n=score(five).n;if(n>bn){bn=n;best=five}}
 return best||cards.slice(0,5)
}
