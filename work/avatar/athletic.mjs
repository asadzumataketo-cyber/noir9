import * as T from 'three'

// Fitting-room study. Surface profiles only; the original rig drives each joint.
const V=T.Vector3, N=40
function surface(parent,material,rows){
 const geo=new T.BufferGeometry(),attr=new T.Float32BufferAttribute(new Float32Array(rows*N*3),3)
 const idx=[]
 for(let i=0;i<rows-1;i++)for(let j=0;j<N;j++){
  const a=i*N+j,b=i*N+(j+1)%N
  idx.push(a,b,a+N,b,b+N,a+N)
 }
 geo.setIndex(idx);geo.setAttribute('position',attr)
 const mesh=new T.Mesh(geo,material)
 mesh.frustumCulled=false
 parent.add(mesh)
 // Draw the cross-sections and longitudinal curves without triangle diagonals.
 const lines=[]
 for(let i=0;i<rows;i++)for(let j=0;j<N;j++){
  const k=i*N+j
  if(rows<40||i%2===0)lines.push(k,i*N+(j+1)%N)
  if(i<rows-1&&(rows>40||j%2===0))lines.push(k,k+N)
 }
 const grid=new T.BufferGeometry()
 grid.setAttribute('position',attr)
 grid.setIndex(lines)
 const net=new T.LineSegments(grid,new T.LineBasicMaterial({color:0x17232b,transparent:true,opacity:.66}))
 net.frustumCulled=false
 mesh.add(net)
 return fn=>{
  const p=new V()
  for(let i=0;i<rows;i++)for(let j=0;j<N;j++){
   const t=2*Math.PI*j/N
   fn(i,Math.cos(t),Math.sin(t),p)
   attr.setXYZ(i*N+j,p.x,p.y,p.z)
  }
  attr.needsUpdate=true
  geo.computeVertexNormals()
 }
}
const bell=(x,w)=>Math.exp(-(x*x)/(w*w))
export function athleticStudy(rig,scene){
 const model=new T.Group()
 scene.add(model)
 const mat=new T.MeshStandardMaterial({color:0x849197,roughness:.68,polygonOffset:true,polygonOffsetFactor:1,polygonOffsetUnits:1})
 const point=n=>rig.bones['mixamorig'+n].getWorldPosition(new V())
 const neck=point('Neck'),s=point('LeftArm')
 // Height, half-width, depth. Blend from waist through chest to trapezius.
 const profile=new T.CatmullRomCurve3([[.60,.122,.085],[.69,.143,.106],[.79,.143,.103],[.86,.164,.112],[.94,.189,.126],[1.013,.203,.119],[1.055,.202,.093],[1.079,.158,.079],[1.10,.105,.071],[1.124,.063,.059],[1.15,.058,.055],[1.18,.042,.04],[1.19,.001,.001]].map(a=>new V(...a)))
 const rings=profile.getPoints(54)
 surface(model,mat,rings.length)((i,c,d,p)=>{
  const {x:y,y:w,z:r}=rings[i]
  const chest=bell(y-.974,.068)*Math.max(0,d)
  const z=s.z+(y-s.y)*.176
  p.set(-c*w,y,z+d*r+chest*(.025*bell(Math.abs(c)-.46,.41)-.006*bell(c,.074)))
  // Twin scapular contours and a shallow channel along the spine.
  if(d<0)p.z+=d*bell(y-.976,.10)*(.014*bell(Math.abs(c)-.51,.31)-.009*bell(c,.105))
  if(y>1.10)p.z+=(neck.z+.038-z)*Math.min(1,(y-1.10)/.075)
 })
 // Distance from shoulder along arm, lateral and sagittal radii in millimetres.
 const sections=[
  [-51,1,1],[-48,18,19],[-41,34,35],[-30,46,47],[-12,54,56],
  [8,58,60],[36,59,62],[60,55,58],[87,49,53],[110,45,51],
  [132,43,52],[155,42,52],[179,40,49],[205,36,43],[226,33,37],
  [245,31,33],[262,30,30],[282,31,30],[300,32,31],[319,34,34],
  [341,37,37],[362,37,38],[385,36,36],[407,34,34],[430,32,32],
  [456,30,29],[482,28,26],[510,26,23],[535,26,22],[558,29,24],[566,24,19]
 ]
 const arms=['Left','Right'].map(side=>{
  const update=surface(model,mat,sections.length)
  return ()=>{
   const a=point(side+'Arm'),e=point(side+'ForeArm'),h=point(side+'Hand')
   const u=e.clone().sub(a).normalize(),f=h.clone().sub(e).normalize()
   const axis=new V().crossVectors(u,f).normalize()
   const flex=u.angleTo(f)
   const frames=sections.map(([t,w,r])=>{
    const q=T.MathUtils.smoothstep(t,222,344)
    const dir=u.clone().applyAxisAngle(axis,q*flex)
    const inward=new V().crossVectors(axis,dir)
    const center=e.clone().addScaledVector(t<283?u:f,(t-283)*.001)
    // Round the outer elbow along the bend. The joint stays at e.
    if(t>222&&t<344){
      const k=(t-222)/122
      center.copy(e).addScaledVector(u,-.061*(1-k)**2).addScaledVector(f,.061*k*k)
    }
    if(t<90)center.x*=1-.058*bell(t,50)
    return {center,inward,t,w,r}
   })
   update((i,c,d,p)=>{
    const {center,inward,t,w,r}=frames[i]
    const bulge=bell(t-158,54)*Math.max(0,d)*Math.sin(flex)
    const outer=bell(t-355,49)*Math.max(0,d)*c*(side==='Left'?-1:1)
    p.copy(center).addScaledVector(axis,-c*w*.001).addScaledVector(inward,(d*r+3*bulge+4*outer)*.001)
    if(p.z>.225)p.y=Math.max(p.y,p.z<.32?.758:.751)
   })
  }
 })
 return (enabled,wire)=>{
  model.visible=enabled
  if(enabled){
   rig.root.getObjectByName('BaseTorso').visible=false
   for(const mesh of model.children)mesh.children[0].visible=wire
   arms.forEach(update=>update())
  }
 }
}
