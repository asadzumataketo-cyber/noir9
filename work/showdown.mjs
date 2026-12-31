// 本人の試作 ShowdownDirector.ts(NOIR-Home)をそのまま JS にしたもの。オールインからポット回収までの約8.5秒の時間表
// 時刻(秒)・局面・効果音。局面が '' の行は効果音だけ
export const cues=[
 [0,'ALLIN_DECLARE','CHIP_SLIDE'],[.42,'','PLATE_DROP'],
 [1.2,'HAND_OPEN','CARD_FLIP'],[1.65,'','HEARTBEAT'],[2.18,'','HEARTBEAT'],
 [2.5,'BOARD_REVEAL',''],[4.2,'','CARD_FLIP'],[4.75,'RIVER_FACE',''],
 [5,'DECISION','FANFARE'],[6.5,'POT_COLLECT','POT_COLLECT'],[8.5,'END','']
]
export class ShowdownDirector{
 constructor(event,list=cues){this.event=event;this.list=list;this.end=list.at(-1)[0];this.elapsed=0;this.index=0;this.running=false}
 start(){this.elapsed=this.index=0;this.running=true;this.update(0)}
 stop(){this.running=false}
 update(dt){
  if(!this.running||dt<0||!Number.isFinite(dt))return
  this.elapsed=Math.min(this.end,this.elapsed+dt)
  while(this.running&&this.index<this.list.length&&this.list[this.index][0]<=this.elapsed+1e-9){
   const [,p,se]=this.list[this.index++];if(p==='END')this.stop();this.event(p,se)
  }
 }
}
