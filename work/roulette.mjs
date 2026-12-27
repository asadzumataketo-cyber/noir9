// 運営の大会の賞金(本人 2026-12-26: 始まる時にルーレットで総額が決まり、上位に配る。たまに1位の総取り)。画面とサーバーで同じものを使う。
// 参加は無料。総額は「運営が決めた基準額 × 倍率」で、参加した人の保有チップとは関係がない。
// 盤の目は100個で、どの目も同じ確率。目の数がそのまま確率(%)になる。倍率の平均はちょうど1倍(長い目で見ると、総額の平均は基準額と同じ)。
import {chips} from './money.mjs'
export const WHEEL=[{m:7,n:50},{m:10,n:32},{m:15,n:12},{m:20,n:5},{m:50,n:1}]   // m は倍率の10倍(0.7倍 → 7)
export const SPLIT={3:[100],5:[65,35],9:[50,30,20]}   // 普段の配り方(%)。3人卓はいつも1位の総取り
export const TAKEALL=10   // 5人卓と9人卓で、1位の総取りになる確率(%)
export const times=m=>'×'+m/10
export const allRate=size=>SPLIT[size].length===1?100:TAKEALL
// 盤の並び。珍しい目を散らす(どの目に止まるかは100分の1ずつ)
export const POCKETS=(()=>{
 let out=Array(100).fill(0)
 for(let {m,n} of [...WHEEL].reverse())for(let i=0;i<n;i++){let k=Math.floor((i+.5)*100/n);while(out[k%100])k++;out[k%100]=m}
 return out
})()
// 総額を分ける。1万単位で切り捨て、残りは1位へ(合計は必ず総額と同じ)
export function share(total,split){let p=split.map(x=>Math.floor(total*x/1e6)*1e4);p[0]+=total-p.reduce((a,b)=>a+b,0);return p}
export const total=(base,m)=>base/10*m   // base=基準額(10万単位。official.mjs の BASE)
// rand(n) は 0〜n-1 の整数。参加者が決まって受付を締めたあとに、サーバーで1回だけ呼ぶ
export function spin(size,base,rand){
 let slot=rand(100),m=POCKETS[slot],all=rand(100)<allRate(size),sum=total(base,m)
 return {slot,m,all,base,total:sum,prizes:share(sum,all?[100]:SPLIT[size])}
}
// 順位が決まった人の賞金。同じ順位が2人いる時は、その分を等分する。places=[{place,…}] と同じ並びで額を返す
export function byPlace(prizes,places){
 let out=places.map(()=>0)
 for(let place of new Set(places.map(x=>x.place))){
  let same=places.map((x,i)=>i).filter(i=>places[i].place===place),sum=same.reduce((a,_,i)=>a+(prizes[place-1+i]||0),0)
  if(sum)share(sum,same.map(()=>100/same.length)).forEach((v,i)=>out[same[i]]=v)
 }
 return out
}
// サーバーが止まって続けられなくなった大会(本人 2026-12-27「残った人で等分」)。places=順位が決まっていた人、alive=持ち点が残っていた人(どちらも保存した記録)。
// 先に決まっていた順位の賞金はそのまま渡し、残りの全額を alive で等分する。1チップ単位で切り捨て(余りは人数より少ない)
export function stopShare(prizes,places,alive){
 let won=byPlace(prizes,places),rest=prizes.reduce((a,b)=>a+b,0)-won.reduce((a,b)=>a+b,0),each=alive.length?Math.floor(rest/alive.length):0
 return [...places.map((x,i)=>({playerId:x.pid,amount:won[i],place:x.place})),...alive.map(pid=>({playerId:pid,amount:each,place:'stop'}))].filter(x=>x.playerId&&x.amount>0)
}
// 参加する前に見せる表: 倍率ごとの確率・総額・順位ごとの賞金
export const odds=(size,base)=>WHEEL.map(({m,n})=>({m,n,total:total(base,m),prizes:share(total(base,m),SPLIT[size])}))
export const splitTxt=size=>SPLIT[size].length===1?'1位の総取り':SPLIT[size].map((x,i)=>(i+1)+'位 '+x+'%').join('、')+'('+TAKEALL+'%の確率で1位の総取り)'
export {chips}
