import {score,ranks,suits} from './game.mjs'

// 場札を先に渡す。同点なら場札を優先し、手札を使ったように見せない。
export function made(cards){
 if(cards.length<5||cards.length>7||new Set(cards).size!==cards.length||
   !cards.every(c=>c?.length===2&&ranks.includes(c[0])&&suits.includes(c[1])))return null
 const best=score(cards)
 function choose(start,five){
  if(five.length===5)return score(five).n===best.n?five:null
  for(let i=start;i<=cards.length-5+five.length;i++){
   const result=choose(i+1,[...five,cards[i]])
   if(result)return result
  }
 }
 const five=choose(0,[]),cat=Math.floor(best.n/16**5)
 const marked=new Set(five.filter(c=>cat>=4&&cat!==7||five.some(d=>d!==c&&d[0]===c[0])))
 return {name:best.name,five,marked}
}

export function results(groups,board,me){
 return groups.flatMap((g,i)=>g.seats.map(p=>{
  const pot=groups.length===1?'':i?'サイド'+i+'　':'メイン　'
  const who=pot+(p.seat===me?'あなた':p.name)+(g.tie?'　引き分け':'　勝利')
  const hand=p.rank&&board.length===5&&p.cards?.length===2?made([...board,...p.cards]):null
  const count=c=>hand.five.filter(d=>d[0]===c[0]).length
  const ordered=hand?.five.slice().sort((a,b)=>count(b)-count(a)||ranks.indexOf(b[0])-ranks.indexOf(a[0]))
  return {who,role:p.rank||'フォールド勝ち',cards:ordered?.map(c=>c.replace('T','10')).join('  ')||''}
 }))
}
