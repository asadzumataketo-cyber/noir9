// Server 0..8 = seats 1..9. World slot 0 is the V4 near centre (seat 5).
// Keep the hand rig, camera and its picking plane in the V4 local frame.
// Apply one inverse seat transform to the fixed table and every other player.
import {GUEST_AT,K_CLUB,facing,seatSpots,boardSpots,MUCK,POT,A,B} from './spots.mjs'
const slot=i=>(i+9)%9
const hero=seatSpots(0)
// V4 felt offsets, by physical slot. Avoid adjacent chip stacks and dealer button.
const edgeShift=[0,0,0,.6,0,-1.55,-.15,0,0]
export function seatView(me){
 const index=Number.isInteger(me)&&me>=0&&me<9?slot(me-4):0
 const anchor=seatSpots(index).hand
 // Use the surface normal at this seat, not a ray through the centre.
 // At the corners of an oval a radial camera can sit behind the next player.
 const theta=index?Math.atan2(anchor.x/A,anchor.z/B):0
 const nx=Math.sin(theta),nz=Math.cos(theta)
 const normal=Math.atan2(nx/A,nz/B)
 const yaw=normal+.20*(anchor.yaw-normal), c=Math.cos(yaw),s=Math.sin(yaw)
 const edgeX=A*nx,edgeZ=B*nz
 const lateral=s*edgeZ-c*edgeX + edgeShift[index]
 const offset=B-s*edgeX-c*edgeZ
 const rotate=p=>({x:p.x*c-p.z*s,z:p.z*c+p.x*s})
 const point=p=>{const q=rotate(p);return {...p,x:q.x+lateral,z:q.z+offset}}
 const inverse=p=>({x:c*(p.x-lateral)+s*(p.z-offset),z:c*(p.z-offset)-s*(p.x-lateral)})
 const pose=k=>{
   const j=slot(index+k), g=j?GUEST_AT[9-j]:[0,2.48]
   return {...point({x:g[0]*K_CLUB,z:g[1]*K_CLUB}),yaw:(j?facing(g):Math.PI)-yaw,slot:j}
 }
 function frame(p){return {...point(p),tan:rotate(p.tan),rad:rotate(p.rad)}}
 const muck=point(MUCK)
 function other(k){
   const q=seatSpots(slot(index+k))
   if(slot(index+k)===0)q.button.z-=.015
   return {k,muck,hand:{...point(q.hand),yaw:q.hand.yaw-yaw},bet:frame(q.bet),stack:frame(q.stack),button:point(q.button),allin:point(q.allin)}
 }
 const spots=Array.from({length:9},(_,k)=>k?other(k):{...hero,muck,bet:other(0).bet})
 if(index===6){
   // At seat 2, separate the two neighbouring chip piles and make room
   // for the fifth community card without moving the players or chairs.
   const q=spots[1]
   for(const t of [q.stack,q.allin]){t.x-=3.1;t.z-=2.05}
   q.hand.x-=.52
   q.button={x:-1.45,z:2.52}
   spots[3].bet.z-=.38
 }
 // Keep community cards readable across the short ends of the oval.
 const [bx,bz,scale=1]=[[0,1],[3.3,-.5,1.1],[.2,-2.4,1.1],[0,-2.3,1.1],[-1,-.5,1.1],[0,-.6,1.1],[0,-2.3,1.1],[-.2,-2.4,1.1],[-3.3,-1.3,1.1]][index]
 const board=boardSpots().map(p=>({...p,x:bx+p.x*scale,z:bz,w:p.w*scale,d:p.d*scale}))
 const pot=frame(POT)
 function table(state){
   const seats={}
   for(const p of state.seats)seats[p.seat]=spots[slot(p.seat-state.me)]
   return {seats,board,pot,muck}
 }
 const corner=[2,3,6,7].includes(index)
 const lean=[0,0,.25,.4,.35,-.85,-.4,-.25,0][index]
 return {index,corner,lean,yaw,offset,pose,point,inverse,spots,table,muck,board,pot}
}
