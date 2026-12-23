// Display projection only. Authoritative awards must be committed on the server.
export const rewards = [
 {xp:100,id:'chip-onyx',name:'黒曜チップ'},
 {xp:300,id:'back-emerald',name:'深緑のカード裏'},
 {xp:600,id:'frame-gold',name:'ノワール王冠'}
] as const
export const masks=['ジャッカル','白梟','紅狐'] as const
export const ranks=['ブロンズ','シルバー','ノワール'] as const
export function monthJST(epochMs:number){
 const offset=9*3600000
 const d=new Date(epochMs+offset)
 if(!Number.isFinite(d.valueOf()))throw RangeError('timestamp')
 const y=d.getUTCFullYear(),m=d.getUTCMonth()
 return {id:d.toISOString().slice(0,7),start:Date.UTC(y,m,1)-offset,end:Date.UTC(y,m+1,1)-offset}
}
export function progress(xp:number,claimed:readonly string[]){
 if(!Number.isSafeInteger(xp)||xp<0)throw RangeError('xp')
 return rewards.map(r=>({...r,state:claimed.includes(r.id)?'受取済み':xp>=r.xp?'受け取る':'あと '+(r.xp-xp)+' XP'}))
}
export type Player={id:string,name:string,points:number}
export function standings(players:readonly Player[]){
 if(new Set(players.map(p=>p.id)).size!==players.length||players.some(p=>!Number.isSafeInteger(p.points)))throw RangeError('players')
 const sorted=[...players].sort((a,b)=>b.points-a.points||(a.id<b.id?-1:1))
 let place=0
 return sorted.map((p,i)=>{
 if(!i||sorted[i-1].points!==p.points)place=i+1
 return {...p,place,rank:ranks[p.points>=1500?2:p.points>=1000?1:0]}
 })
}
