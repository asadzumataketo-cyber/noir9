// Server 0..8 = seats 1..9. World slot 0 is the V4 near centre (seat 5).
// Keep the hand rig, camera and its picking plane in the V4 local frame.
// Apply one inverse seat transform to the fixed table and every other player.
import {edge,GUEST_AT,K_CLUB,facing,seatSpots,boardSpots,MUCK,POT,A,B} from './spots.mjs'
const slot=i=>(i+9)%9
export function seatView(me){
 const index=Number.isInteger(me)&&me>=0&&me<9?slot(me-4):0
 const anchor=edge(index)
 // Use the surface normal at this seat, not a ray through the centre.
 // At the corners of an oval a radial camera can sit behind the next player.
 const {x:edgeX,z:edgeZ}=anchor
 const yaw=Math.atan2(edgeX/(A*A),edgeZ/(B*B)),c=Math.cos(yaw),s=Math.sin(yaw)
 const lateral=s*edgeZ-c*edgeX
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
 function atSeat(k){
   const q=seatSpots(slot(index+k))
   return {k,muck,hand:{...point(q.hand),yaw:q.hand.yaw-yaw},bet:frame(q.bet),stack:frame(q.stack),button:point(q.button),allin:point(q.allin)}
 }
 const spots=Array.from({length:9},(_,k)=>atSeat(k))
 // Screen-facing community cards and pot in each seat frame (x, z).
 const [bx,bz,px]=[[0,.6,0],[1.2,.7,1.6],[3.5,-.4,3.9],[-3.4,-3.4,-3.4],[-2,.6,-2.4],[2.1,.6,2.5],[3.5,-1.4,3.5],[-4.1,-.9,-4.1],[-.9,.5,-1.7]][index]
 const scale=.8
 const board=boardSpots().map(p=>({...p,x:bx+p.x*scale,z:bz,w:p.w*scale,d:p.d*scale}))
 const pot={...POT,x:px,z:bz-1.9}
 function table(state){
   const seats={}
   for(const p of state.seats)seats[p.seat]=spots[slot(p.seat-state.me)]
   return {seats,board,pot,muck}
 }
 const corner=[2,3,6,7].includes(index)
 const lean=[0,0,.25,.4,.35,-.85,-.4,-.25,0][index]
 return {index,corner,lean,yaw,offset,pose,point,inverse,spots,table,muck,board,pot}
}
