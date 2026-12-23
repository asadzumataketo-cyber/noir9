export type BootPhase='IDLE'|'PHASE1_LOGO_SHIMMER'|'PHASE2_TABLE_REVEAL'|'PHASE3_IDLE_SETTLE'|'PHASE4_UI_STAGGER_IN'|'HOME_READY'
export interface BootCallbacks {
 onPhaseEnter?:(p:BootPhase)=>void
 onLogoAction?:(a:'SHOW'|'SHIMMER'|'FADE_OUT',duration:number)=>void
 onCameraAction?:(a:'TOP_DESCEND'|'HOME_SETTLE'|'SNAP_HOME',duration:number)=>void
 onSceneAction?:(a:'SPOTLIGHT_ON'|'PLACE_BUTTON'|'VIGNETTE_DIM'|'RESET_HOME',duration:number)=>void
 onUIReveal?:(a:'HEADER'|'SUB_NAV'|'MODE_DOCK'|'MAIN_CTA'|'ALL_IMMEDIATE')=>void
 onPlaySE?:(a:'BOOT_AMBIENT'|'SPOTLIGHT_ON'|'CHIP_CLINK'|'UI_SWOOSH')=>void
 onReady?:()=>void
}
export class AppBootDirector{
 private p:BootPhase='IDLE'
 private cb:BootCallbacks
 private speed=1
 private loaded=false
 private index=0
 private run=0
 private queue:[number,()=>void][]=[]
 elapsed=0
 constructor(callbacks:BootCallbacks){this.cb=callbacks}
 getCurrentPhase(){return this.p}
 private enter(p:BootPhase){this.p=p;this.cb.onPhaseEnter?.(p)}
 start(full:boolean){
  this.run++;this.index=0;this.elapsed=0;this.loaded=false;this.speed=full?1:2.5
  const c=this.cb,u=1/this.speed
  this.queue=[
   [.25,()=>c.onLogoAction?.('SHIMMER',.5*u)],
   [.8,()=>{this.enter('PHASE2_TABLE_REVEAL');c.onLogoAction?.('FADE_OUT',.4*u);c.onSceneAction?.('SPOTLIGHT_ON',.6*u);c.onCameraAction?.('TOP_DESCEND',u);c.onPlaySE?.('SPOTLIGHT_ON')}],
   [1.8,()=>{this.enter('PHASE3_IDLE_SETTLE');c.onSceneAction?.('PLACE_BUTTON',.4*u);c.onCameraAction?.('HOME_SETTLE',.7*u)}],
   [2.15,()=>c.onPlaySE?.('CHIP_CLINK')],
   [2.5,()=>{this.enter('PHASE4_UI_STAGGER_IN');c.onSceneAction?.('VIGNETTE_DIM',.3*u);c.onPlaySE?.('UI_SWOOSH')}],
   [2.55,()=>c.onUIReveal?.('HEADER')],[2.62,()=>c.onUIReveal?.('SUB_NAV')],
   [2.68,()=>c.onUIReveal?.('MODE_DOCK')],[2.75,()=>c.onUIReveal?.('MAIN_CTA')],[3,()=>this.ready()]
  ]
  this.enter('PHASE1_LOGO_SHIMMER');c.onLogoAction?.('SHOW',.2*u);c.onPlaySE?.('BOOT_AMBIENT')
 }
 private ready(){
  if(this.p==='HOME_READY')return
  this.run++;this.elapsed=3;this.enter('HOME_READY');this.cb.onReady?.()
 }
 markAssetsLoaded(){this.loaded=true;this.update(0)}
 skip(){
  if(!this.loaded||this.p==='IDLE'||this.p==='HOME_READY')return
  const c=this.cb;c.onLogoAction?.('FADE_OUT',0);c.onCameraAction?.('SNAP_HOME',0);c.onSceneAction?.('RESET_HOME',0);c.onUIReveal?.('ALL_IMMEDIATE');this.ready()
 }
 update(dt:number){
  if(!Number.isFinite(dt)||dt<0||this.p==='IDLE'||this.p==='HOME_READY')return
  this.elapsed=Math.min(this.loaded?3:.8,this.elapsed+dt*this.speed)
  const id=this.run
  while(id===this.run&&this.index<this.queue.length){
   const [t,fn]=this.queue[this.index]
   if(t>this.elapsed+1e-9||(!this.loaded&&t>=.8))break
   this.index++;fn()
  }
 }
}
