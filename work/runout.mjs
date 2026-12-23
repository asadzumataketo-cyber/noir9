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
