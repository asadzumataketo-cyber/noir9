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
 const mat=new T.MeshStandardMaterial({color:0x849197,roughness:.68})
 const point=n=>rig.bones['mixamorig'+n].getWorldPosition(new V())
 const neck=point('Neck'),s=point('LeftArm')
 // Height, half-width, depth. Blend from waist through chest to trapezius.
 const profile=new T.CatmullRomCurve3([[.60,.122,.085],[.69,.143,.106],[.79,.143,.103],[.86,.164,.112],[.94,.189,.126],[1.013,.203,.119],[1.055,.202,.093],[1.079,.171,.078],[1.10,.115,.067],[1.124,.063,.059],[1.15,.058,.055],[1.18,.042,.04],[1.19,.001,.001]].map(a=>new V(...a)))
 const rings=profile.getPoints(54)
 surface(model,mat,rings.length)((i,c,d,p)=>{
  const {x:y,y:w,z:r}=rings[i]
  const chest=bell(y-.974,.068)*Math.max(0,d)
  const z=s.z+(y-s.y)*.176
  p.set(-c*w,y,z+d*r+chest*(.025*bell(Math.abs(c)-.46,.41)-.006*bell(c,.074)))
  if(y>1.10)p.z+=(neck.z+.038-z)*Math.min(1,(y-1.10)/.075)
 })
 // Distance from shoulder along arm, lateral and sagittal radii in millimetres.
 const sections=[[-51,1,1],[-48,23,24],[-41,42,44],[-30,56,58],[-12,65,68],[8,70,72],[36,73,76],[60,68,72],[87,59,66],[110,54,65],[132,53,67],[155,52,67],[179,50,64],[205,46,57],[226,43,49],[245,41,42],[262,41,39],[282,41,40],[300,42,40],[319,43,42],[341,44,45],[362,44,46],[385,43,44],[407,41,41],[430,38,38],[456,35,34],[482,32,30],[510,30,27],[535,29,25],[558,29,24],[566,24,19]]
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
    p.copy(center).addScaledVector(axis,-c*w*.001).addScaledVector(inward,(d*r+6*bulge+8*outer)*.001)
    if(p.z>.225)p.y=Math.max(p.y,p.z<.32?.758:.751)
   })
  }
 })
 return enabled=>{
  model.visible=enabled
  if(enabled){
   rig.root.getObjectByName('BaseTorso').visible=false
   arms.forEach(update=>update())
  }
 }
}
