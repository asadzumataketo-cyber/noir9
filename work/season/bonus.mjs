// 所持数は有効な購入と到達レベルから計算。払い戻し中は使えず、復元後も消費済みの券は戻らない。
export const milestones = { draw:[10,30,50], entry:[20,40] }
export async function available(c,player,kind){
  return (await c.query(`
    select sc.season_id, b.level from
      (select season_id,count(*) as progress from season_clears where player_id=$1 group by season_id) sc
    cross join unnest($3::int[]) as b(level)
    where b.level<=sc.progress
      and exists(select 1 from purchases p where p.player_id=$1 and p.season_id=sc.season_id and p.status='active')
      and not exists(select 1 from pass_spent s where s.player_id=$1 and s.season_id=sc.season_id and s.level=b.level and s.kind=$2)
    order by sc.season_id,b.level`,[player,kind,milestones[kind]])).rows
}
export async function spendBonus(c,player,kind,key,result=null){
  const [r]=await available(c,player,kind)
  if(!r)return false
  return (await c.query('insert into pass_spent(player_id,season_id,level,kind,ref,result) values($1,$2,$3,$4,$5,$6) on conflict do nothing',[player,r.season_id,r.level,kind,key,result])).rowCount===1
}
