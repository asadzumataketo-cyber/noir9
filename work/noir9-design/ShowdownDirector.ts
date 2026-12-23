export const cues=[
 [0,'ALLIN_DECLARE','CHIP_SLIDE'],[.42,'','PLATE_DROP'],
 [1.2,'HAND_OPEN','CARD_FLIP'],[1.65,'','HEARTBEAT'],[2.18,'','HEARTBEAT'],
 [2.5,'BOARD_REVEAL',''],[4.2,'','CARD_FLIP'],[4.75,'RIVER_FACE',''],
 [5,'DECISION','FANFARE'],[6.5,'POT_COLLECT','POT_COLLECT'],[8.5,'END','']
] as const
export class ShowdownDirector {
 elapsed=0
 private index=0
 private running=false
 private event:(phase:string,se:string)=>void
 constructor(event:(phase:string,se:string)=>void){this.event=event}
 start(){this.elapsed=this.index=0;this.running=true;this.update(0)}
 stop(){this.running=false}
 update(dt:number){
  if(!this.running||dt<0||!Number.isFinite(dt))return
  this.elapsed=Math.min(8.5,this.elapsed+dt)
  while(this.running&&this.index<cues.length&&cues[this.index][0]<=this.elapsed+1e-9){
   const [,p,se]=cues[this.index++];if(p==='END')this.stop();this.event(p,se)
  }
 }
}
