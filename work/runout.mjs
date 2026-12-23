// オールイン後の最後の1枚(リバー)の演出を出すかどうか。描画に依存しない(runouttest.mjs で検証)。
// 残りのカードのどれが落ちるかで勝者が変わるとき(劣勢側にアウツがあるとき)だけ演出する。ドローイングデッドなら出さない。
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
// 役を作った5枚(7枚から一番強い5枚)
export function best5(cards){
 let best=null,bn=-1
 for(let a=0;a<cards.length;a++)for(let b=a+1;b<cards.length;b++){let five=cards.filter((_,i)=>i!==a&&i!==b);if(five.length!==5)continue;let n=score(five).n;if(n>bn){bn=n;best=five}}
 return best||cards.slice(0,5)
}
