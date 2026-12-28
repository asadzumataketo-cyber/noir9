import * as T from 'three'

// Fitting-room study. Surface profiles only; the original rig drives each joint.
const V=T.Vector3, N=40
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
 const vertices=[],faces=[],edges=[]
 const angles=Array.from({length:N},(_,j)=>[Math.cos(j*2*Math.PI/N),Math.sin(j*2*Math.PI/N)])
 const loop=()=>angles.map(()=>vertices.push(new V())-1)
 const join=(a,b,skip=()=>false)=>{
  for(let j=0;j<N;j++){
   if(skip(j))continue
   const k=(j+1)%N
   faces.push(a[j],a[k],b[j],b[j],a[k],b[k])
   edges.push(a[j],a[k],a[j],b[j])
  }
 }
 // The perimeter of each 8 by 12 opening has exactly 40 shared vertices.
 const torso=rings.map((_,i)=>loop())
 for(let i=0;i<rings.length-1;i++)join(torso[i],torso[i+1],
   j=>i>=17&&i<29&&((j+4)%20)<8)
 torso.forEach((row,i)=>row.forEach((index,j)=>{
  const [c,d]=angles[j],p=vertices[index]
  const {x:y,y:w,z:r}=rings[i]
  const chest=bell(y-.974,.068)*Math.max(0,d)
  const z=s.z+(y-s.y)*.176
  p.set(-c*w,y,z+d*r+chest*(.025*bell(Math.abs(c)-.46,.41)-.006*bell(c,.074)))
  // Twin scapular contours and a shallow channel along the spine.
  if(d<0)p.z+=d*bell(y-.976,.10)*(.014*bell(Math.abs(c)-.51,.31)-.009*bell(c,.105))
  if(y>1.10)p.z+=(neck.z+.038-z)*Math.min(1,(y-1.10)/.075)
  if(d>0)p.z+=d*(.006*bell(y-1.041,.009)-.005*bell(y-.92,.014))*bell(Math.abs(c)-.54,.31)
 }))
 // Distance from shoulder along arm, lateral and sagittal radii in millimetres.
 const sections=[
  [132,43,52],[155,42,52],[179,40,49],[205,36,43],[226,33,37],
  [245,31,33],[262,30,30],[282,31,30],[300,32,31],[319,34,34],
  [341,37,37],[362,37,38],[385,36,36],[407,34,34],[430,32,32],
  [456,30,29],[482,28,26],[510,26,23],[535,26,22],[558,29,24],[566,24,19]
 ]
 const blend=new Set()
 const arms=['Left','Right'].map(side=>{
  const sign=side==='Left'?1:-1
  const border=[]
  function edge(i,j){border.push(torso[i][((sign>0?20:0)+j+N)%N])}
  for(let j=0;j<4;j++)edge(17,j)
  for(let i=17;i<29;i++)edge(i,4)
  for(let j=4;j>-4;j--)edge(29,j)
  for(let i=29;i>17;i--)edge(i,-4)
  for(let j=-4;j<0;j++)edge(17,j)
  const bridge=Array.from({length:7},loop),rows=sections.map(loop)
  for(const id of [...border,...bridge.flat(),...rows[0]])blend.add(id)
  let last=border
  for(const row of [...bridge,...rows]){join(last,row);last=row}

  return ()=>{
   const a=point(side+'Arm'),e=point(side+'ForeArm'),h=point(side+'Hand')
   const u=e.clone().sub(a).normalize(),f=h.clone().sub(e).normalize()
   const axis=new V().crossVectors(u,f).normalize()
   const flex=u.angleTo(f)
   const medial=new V(-sign,0,0).projectOnPlane(u).normalize()
   const twist=Math.atan2(medial.dot(new V().crossVectors(u,axis)),medial.dot(axis))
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

    return {center,inward,t,w,r}
   })
   rows.forEach((row,i)=>row.forEach((index,j)=>{
    const p=vertices[index]
    const theta=j*2*Math.PI/N+twist
    const c=Math.cos(theta),d=-Math.sin(theta)
    const {center,inward,t,w,r}=frames[i]
    const bulge=bell(t-158,54)*Math.max(0,d)*Math.sin(flex)
    const outer=bell(t-355,49)*Math.max(0,d)*c*(side==='Left'?-1:1)
    const elbow=bell(t-282,21)
    const back=bell(t-174,48)*Math.max(0,-d)
    const ridge=bell(t-388,63)*Math.max(0,Math.cos(theta+sign*(t-320)*.008))**6
    p.copy(center).addScaledVector(axis,c*(w+2*ridge)*.001)
     .addScaledVector(inward,(d*r+3*bulge-3*back+3*outer-elbow*(5*Math.abs(d)**5))*.001)
    if(p.z>.225)p.y=Math.max(p.y,p.z<.32?.758:.751)
   }))
   // Moving shoulder girdle. Inner loops turn under the armpit, outer loops over the cap.
   angles.forEach(([c,d],j)=>{
    const anchor=vertices[border[j]],end=vertices[rows[0][j]]
    const out=(1-c)*.5
    const lift=e.y-(s.y-.26)
    const cap=new V(sign*(.185+.04*out),.933+.143*out,s.z-sign*d*.072)
    cap.z+=(e.z-s.z)*.17
    cap.y+=lift*.18
    const crest=new V(sign*(.188+.077*out),.928+.114*out,s.z-sign*d*.065)
    crest.z+=(e.z-s.z)*.38
    crest.y+=lift*.37+.012*(1-out)
    crest.x+=(e.x-sign*.26)*.32
    const curve=new T.CatmullRomCurve3([anchor,cap,crest,end])
    const times=[.11,.22,1/3,.45,.56,2/3,.83]
    times.forEach((t,k)=>curve.getPoint(t,vertices[bridge[k][j]]))
   })
  }
 })
 // Smooth across the shared border, always starting from the unsmoothed bind points.
 const base=vertices.map(v=>v.clone())
 const adj=vertices.map(()=>[])
 for(let i=0;i<edges.length;i+=2){
  const a=edges[i],b=edges[i+1]
  adj[a].push(b);adj[b].push(a)
 }
 const around=new Set(blend)
 for(const id of blend)for(const n of adj[id])around.add(n)
 const tmp=vertices.map(()=>new V())
 function soften(){
  for(let k=0;k<9;k++){
   for(const id of around){
    const avg=tmp[id].set(0,0,0)
    for(const n of adj[id])avg.add(vertices[n])
    avg.divideScalar(adj[id].length)
   }
   for(const id of around)vertices[id].lerp(tmp[id],blend.has(id)?.55:.22)
  }
 }
 const geo=new T.BufferGeometry(),grid=new T.BufferGeometry()
 const used=[...new Set(faces)],ids=new Map(used.map((v,i)=>[v,i]))
 const attr=new T.Float32BufferAttribute(new Float32Array(used.length*3),3)
 geo.setIndex(faces.map(i=>ids.get(i)))
 grid.setIndex(edges.map(i=>ids.get(i)))
 for(const g of [geo,grid])g.setAttribute('position',attr)
 const mesh=new T.Mesh(geo,mat)
 const net=new T.LineSegments(grid,new T.LineBasicMaterial({color:0x17232b,transparent:true,opacity:.66}))
 mesh.frustumCulled=net.frustumCulled=false
 mesh.add(net);model.add(mesh)
 return (enabled,wire)=>{
  model.visible=enabled
  if(enabled){
   rig.root.getObjectByName('BaseTorso').visible=false
   for(const mesh of model.children)mesh.children[0].visible=wire
   for(const id of around)vertices[id].copy(base[id])
   arms.forEach(update=>update())
   soften()
   used.forEach((id,i)=>{const p=vertices[id];attr.setXYZ(i,p.x,p.y,p.z)})
   attr.needsUpdate=true
   geo.computeVertexNormals()
  }
 }
}
