// チップの額面・内訳・置き場所ごとの金額。描画に依存しない計算だけを置く(chiptest.mjs で検証)。
// 現行ルールの最小単位は10(ブラインド10/20)。25/50へ移行するときは DENOMS を [25,100,500,1000] に替える。
// 5,000 と 25,000 はトーナメント用(持ち点が数万点になるため)。
export const DENOMS=[10,50,100,500,1000,5000,25000]
const CAPS=[8,4,8,4,8,8,Infinity]
// 小さい額面を数枚ずつ残し、残りを大きい額面にまとめる(カジノの両替に近い持ち方)。
export function breakdown(amount){
 let counts=DENOMS.map(()=>0),rem=Math.max(0,Math.floor(amount))
 for(let i=0;i<DENOMS.length;i++){
  let d=DENOMS[i],next=DENOMS[i+1]
  if(!next){counts[i]=Math.floor(rem/d);rem-=counts[i]*d;break}
  let c=Math.floor((rem%next)/d),chunk=next/d
  while(c+chunk<=CAPS[i]&&(c+chunk)*d<=rem)c+=chunk
  counts[i]=c;rem-=c*d
 }
 return {counts,rest:rem}
}
export const value=counts=>counts.reduce((t,c,i)=>t+c*DENOMS[i],0)
// 額面ごとの山を高さ max 枚までに分ける。低い山から並べる(手前から置くため)。
export function columns(amount,max){
 return columnsOf(breakdown(amount).counts,max)
}
// 額面ごとの枚数を決めて並べる(自分で置いたチップは、両替せずに置いたまま見せる)
export function columnsOf(counts,max,order){
 let cols=[]
 counts.forEach((n,d)=>{for(let k=0;n>0;k++){let h=Math.min(max,n);cols.push({d,h,first:k*max});n-=h}})
 if(order){let at=d=>{let i=order.indexOf(d);return i<0?99-d:i};return cols.sort((a,b)=>at(a.d)-at(b.d)||a.first-b.first)}   // 並び順を渡すと、減っても山の場所が入れ替わらない
 return cols.sort((a,b)=>a.h-b.h||b.d-a.d)
}
// 手元の枚数 counts から、amount ちょうどを両替なしで取り出す。取り出せない時は null
export function take(counts,amount){
 let out=DENOMS.map(()=>0),go=(d,rem)=>{if(!rem)return true;if(d<0)return false;let m=Math.min(counts[d],Math.floor(rem/DENOMS[d]));for(let n=m;n>=Math.max(0,m-9);n--){out[d]=n;if(go(d-1,rem-n*DENOMS[d]))return true}out[d]=0;return false}
 return go(DENOMS.length-1,amount)?out:null
}
// 卓の状態から、置き場所ごとの金額を出す。S=席の手元、B=今回の拠出、P=中央。
// サーバーの pot はハンド全体の拠出合計(今回の拠出を含む)なので、中央は pot から今回の拠出を引いて二重計上を避ける。
export function ledger(s){
 let b={},bets=0,end=s.phase==='end'
 for(let p of s.seats){
  b['S'+p.seat]=p.cash
  let bet=end||p.fold&&!p.bet?0:p.bet||0
  if(bet>0){b['B'+p.seat]=bet;bets+=bet}
 }
 let center=end?0:(s.pot||0)-bets
 if(center>0)b.P=center
 return b
}
export const total=b=>Object.values(b).reduce((t,n)=>t+n,0)
