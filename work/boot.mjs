// 起動演出。本人の AppBootDirector(制作計画01 / NOIR-Home)を JS にしたもの。時刻表は同じ:
// 0 ロゴ → .25 きらめき → .8 会場が降りる → 1.8 落ち着く → 2.15 チップの音 → 2.5〜2.75 操作が順に出る → 3 完了。
// 2 回目からは 2.5 倍速(1.2 秒)。読み込みが終わるまでは .8 秒で止まり、終わってからタップで飛ばせる
export class AppBootDirector{
 constructor(cb){this.cb=cb;this.p='IDLE';this.speed=1;this.loaded=false;this.index=0;this.run=0;this.queue=[];this.elapsed=0}
 enter(p){this.p=p;this.cb.onPhaseEnter?.(p)}
 start(full){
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
 ready(){if(this.p==='HOME_READY')return;this.run++;this.elapsed=3;this.enter('HOME_READY');this.cb.onReady?.()}
 markAssetsLoaded(){this.loaded=true;this.update(0)}
 skip(){
  if(!this.loaded||this.p==='IDLE'||this.p==='HOME_READY')return
  const c=this.cb;c.onLogoAction?.('FADE_OUT',0);c.onCameraAction?.('SNAP_HOME',0);c.onSceneAction?.('RESET_HOME',0);c.onUIReveal?.('ALL_IMMEDIATE');this.ready()
 }
 update(dt){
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

// ホーム画面(#home.studio)に演出をつなぐ。背景の画像が届いたら「読み込み完了」とみなす(届かなくても 2.5 秒で進める)
export function bootHome(home,{chip}={}){
 if(!home?.classList.contains('studio'))return
 const q=s=>home.querySelector(s),cover=q('#boot'),msg=cover?.querySelector('.b-msg'),parts={HEADER:['.h-top'],SUB_NAV:['.h-mine','.h-me'],MODE_DOCK:['.h-dock'],MAIN_CTA:['.h-cta','#msg']}
 const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches
 let full=true;try{full=!localStorage.noirBooted;localStorage.noirBooted='1'}catch{}
 if(reduce)return
 const setProg=p=>{if(!cover)return;cover.style.setProperty('--p',String(Math.round(Math.max(6,Math.min(100,p)))));if(msg)msg.textContent=p>=98?'WELCOME TO THE SALON':p>=55?'SHUFFLING DECK…':'PREPARING TABLE…'}
 const reveal=k=>(k==='ALL_IMMEDIATE'?Object.values(parts).flat():parts[k]||[]).forEach(s=>q(s)?.classList.add('in'))
 let raf=0,last=0,prog=8
 const d=new AppBootDirector({
  onLogoAction:(a,s)=>{if(a==='SHOW'){cover.hidden=false;setProg(12)}if(a==='SHIMMER'){cover.style.setProperty('--d',Math.max(.55,s)+'s');cover.classList.add('shine')}
   if(a==='FADE_OUT'){setProg(100);cover.style.transition='opacity '+Math.max(.35,s)+'s';cover.classList.add('out');setTimeout(()=>{cover.hidden=true},Math.max(.35,s)*1000+40)}},
  onCameraAction:(a,s)=>{if(a==='TOP_DESCEND'){home.style.setProperty('--d',s+'s');home.classList.add('descend')}if(a==='SNAP_HOME'){home.style.setProperty('--d','0s');home.classList.add('descend')}},
  onUIReveal:reveal,
  onPlaySE:k=>{if(k==='CHIP_CLINK')try{chip?.()}catch{}},
  onReady:()=>{cancelAnimationFrame(raf);reveal('ALL_IMMEDIATE');setTimeout(()=>{home.classList.remove('booting','descend');for(const el of home.querySelectorAll('.in'))el.classList.remove('in')},450)}
 })
 home.classList.add('booting');d.start(full);if(!full)d.speed=1.6
 const tick=t=>{
  const dt=last?(t-last)/1000:0;last=t;d.update(dt)
  const target=d.loaded?Math.min(100,15+(d.elapsed/.8)*85):Math.min(82,12+(d.elapsed/.8)*68)
  prog+=(target-prog)*Math.min(1,dt*8+.12);setProg(prog)
  if(d.p!=='HOME_READY')raf=requestAnimationFrame(tick)
 };raf=requestAnimationFrame(tick)
 const img=new Image(),done=()=>d.markAssetsLoaded();img.onload=img.onerror=done;img.src=getComputedStyle(home).backgroundImage.replace(/^url\(["']?|["']?\)$/g,'');setTimeout(done,2500)
 cover.addEventListener('pointerdown',()=>d.skip())
 return d
}
