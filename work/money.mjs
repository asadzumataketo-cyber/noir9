// 保有チップ・参加費・賞金の書き方。1万からは「20万」「500万」「1億2,000万」と読む(画面とサーバーで同じ)。卓の点数には使わない
const c=n=>n.toLocaleString('en-US')
export function chips(n){
 if(!Number.isFinite(n))return '0'
 if(n<0)return '-'+chips(-n)
 let oku=Math.floor(n/1e8),man=Math.floor(n%1e8/1e4),rest=n%1e4
 return (oku?c(oku)+'億':'')+(man?c(man)+'万':'')+(rest||!oku&&!man?c(rest):'')
}
