import * as T from 'three'

// Fitting-room study. Surface profiles only; the original rig drives each joint.
const V=T.Vector3, N=40
const bell=(x,w)=>Math.exp(-(x*x)/(w*w))
export function athleticStudy(rig,scene){
 const model=new T.Group()
 scene.add(model)
 const mat=new T.MeshStandardMaterial({color:0x849197,roughness:.68,polygonOffset:true,polygonOffsetFactor:1,polygonOffsetUnits:1})
 const fabric=new T.MeshPhysicalMaterial({color:0x164051,roughness:.84,sheen:.42,sheenColor:0x658491,vertexColors:true})
 const point=n=>rig.bones['mixamorig'+n].getWorldPosition(new V())
 const neck=point('Neck'),s=point('LeftArm')
 // Height, half-width, depth. Blend from waist through chest to trapezius.
 const profile=new T.CatmullRomCurve3([[.60,.122,.085],[.69,.143,.106],[.79,.143,.103],[.86,.164,.112],[.94,.189,.126],[1.013,.203,.119],[1.055,.202,.093],[1.079,.174,.079],[1.10,.097,.071],[1.124,.063,.059],[1.15,.058,.055],[1.18,.042,.04],[1.19,.001,.001]].map(a=>new V(...a)))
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
  const x=Math.abs(p.x),ridge=1.057+.009*Math.sin(x*30)
  p.y-=.011*T.MathUtils.smoothstep(x,.065,.19)*bell(y-1.077,.067)
  if(d>0){
    p.z+=d*(.008*bell(y-ridge,.012)-.006*bell(y-.92,.014))*bell(x-.09,.076)
    p.z-=.007*bell(x-.154+(y-1)*.24,.016)*bell(y-1,.052)
    p.y+=.023*bell(y-.954,.082)*(x/.2)**2
  }else p.y+=.017*bell(y-.956,.095)*(x/.2)**2
 }))
 // Distance from shoulder along arm, lateral and sagittal radii in millimetres.
 const sections=[
  [132,43,52],[155,42,52],[179,40,49],[205,36,43],[226,33,37],
  [245,31,33],[262,30,30],[282,31,30],[300,32,31],[319,34,34],
  [341,37,37],[362,37,38],[385,36,36],[407,34,34],[430,32,32],
  [456,30,29],[482,28,26],[510,26,23],[535,26,22],[558,29,24],[566,24,19]
 ]
 // Body-space deformation matrices for spine, scapular glide and head.
 const layers=['Spine','Spine1','Spine2','Neck','LeftShoulder','RightShoulder'].map(n=>{
   const bone=rig.bones['mixamorig'+n]
   return {bone,inv:bone.matrixWorld.clone().invert(),delta:new T.Matrix4()}
 })
 const smooth=T.MathUtils.smoothstep
 const scratch=new V()
 function deform(){
  for(const l of layers)l.delta.multiplyMatrices(l.bone.matrixWorld,l.inv)
  for(const row of torso)for(const id of row){
   const b=base[id],p=vertices[id],y=b.y
   p.copy(b)
   for(const [i,min,max] of [[0,.61,.72],[1,.7,.86],[2,.84,.995],[3,1.04,1.15]]){
     if(y>min)p.lerp(scratch.copy(b).applyMatrix4(layers[i].delta),smooth(y,min,max))
   }
   const weight=smooth(Math.abs(b.x),.035,.19)*bell(y-1.025,.105)
   p.lerp(scratch.copy(b).applyMatrix4(layers[b.x>0?4:5].delta),weight*.78)
  }
 }
 // Extra samples for the compressed fabric on the inside of the bend.
 for(let i=sections.length-2;i>=0;i--){
   const a=sections[i],b=sections[i+1]
   sections.splice(i+1,0,...[.25,.5,.75].map(k=>a.map((x,j)=>x+(b[j]-x)*k)))
 }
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

  return cloth=>{
   const a=point(side+'Arm'),e=point(side+'ForeArm'),h=point(side+'Hand')
   const u=e.clone().sub(a).normalize(),f=h.clone().sub(e).normalize()
   const axis=new V().crossVectors(u,f).normalize()
   const flex=u.angleTo(f)
   const medial=new V(-sign,0,0).projectOnPlane(u).normalize()
   const twist=Math.atan2(medial.dot(new V().crossVectors(u,axis)),medial.dot(axis))
   const handAxis=point(side+'HandIndex1').sub(point(side+'HandPinky1')).multiplyScalar(sign).projectOnPlane(f).normalize()
   const roll=Math.atan2(handAxis.dot(new V().crossVectors(f,axis)),handAxis.dot(axis))
   const wristRoll=Math.atan2(Math.sin(roll-twist),Math.cos(roll-twist))*.75
   const squeeze=smooth(flex,1.12,2.23)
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
    const theta=j*2*Math.PI/N+twist+wristRoll*smooth(sections[i][0],290,555)
    const c=Math.cos(theta),d=-Math.sin(theta)
    const {center,inward,t,w,r}=frames[i]
    const bulge=bell(t-158,54)*Math.max(0,d)*Math.sin(flex)
    const outer=bell(t-355,49)*Math.max(0,d)*c*(side==='Left'?-1:1)
    const elbow=bell(t-282,21)
    const back=bell(t-174,48)*Math.max(0,-d)
    const ridge=bell(t-388,63)*Math.max(0,Math.cos(theta+sign*(t-320)*.008))**6
    p.copy(center).addScaledVector(axis,c*(w+2*ridge+3*squeeze*elbow)*.001)
     .addScaledVector(inward,(d*r+(3+5*squeeze)*bulge-3*back+3*outer-elbow*((5+4*squeeze)*Math.abs(d)**5))*.001)
    if(cloth){
      const inner=smooth(d,-.38,.9)
      const cuff=smooth(t,505,512)*(1-smooth(t,545,551))
      const pressure=bell(t-285,65)*inner*smooth(flex,.2,1.65)
      const phase=t*.21+1.8*c+.55*Math.sin(t*.11+theta)
      const folds=pressure*(2.4*Math.sin(phase)+1.9*Math.sin(t*.35-2*c))
        +1.15*bell(t-462,45)*Math.sin(t*.184+theta*2)
      const extra=(4.6+folds+2*cuff)*(1-smooth(t,544,556))*.001
      p.addScaledVector(axis,c*extra).addScaledVector(inward,d*extra)
    }
    if(p.z>.225&&p.z<.8)p.y=Math.max(p.y,p.z<.32?.758:.751)
   }))
   // Moving shoulder girdle. Inner loops turn under the armpit, outer loops over the cap.
   const shoulderOffset=a.clone().sub(new V(sign*s.x,s.y,s.z))
   angles.forEach(([c,d],j)=>{
    const anchor=vertices[border[j]],end=vertices[rows[0][j]]
    const out=(1-c)*.5
    const lift=e.y-(s.y-.26)
    const cap=new V(sign*(.185+.04*out),.932+.130*out,s.z-sign*d*.072)
    cap.z+=(e.z-s.z)*.17
    cap.y+=lift*.18
    const crest=new V(sign*(.188+.077*out),.947+.075*out,s.z-sign*d*.065)
    crest.z+=(e.z-s.z)*.38
    crest.y+=lift*.37+.012*(1-out)
    crest.x+=(e.x-sign*.26)*.32
    if(cloth){
      crest.x+=sign*.006*out
      cap.z-=sign*d*.005
      crest.z-=sign*d*.006
    }
    cap.addScaledVector(shoulderOffset,.81)
    crest.addScaledVector(shoulderOffset,.61)
    // A forward humerus carries the deltoid around the chest. Keep the
    // armpit ring inside the tangent at the first biceps section.
    const forward=smooth(u.z,.18,.73)
    crest.lerp(scratch.copy(end).addScaledVector(u,-.044).addScaledVector(medial,-.013*out),.72*forward)
    cap.lerp(scratch.copy(crest).lerp(anchor,.50),.32*forward)
    cap.y+=.008*out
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
  for(let k=0;k<13;k++){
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
 const colors=new T.Float32BufferAttribute(new Float32Array(used.length*3),3)
 geo.setAttribute('color',colors)
 used.forEach((id,i)=>{
   const h=base[id].y
   const band=h>1.104||h<.70&&h>.1
   colors.setXYZ(i,...(band?[.46,.55,.62]:[1,1,1]))
 })
 return (enabled,wire,cloth=false)=>{
  mesh.material=cloth?fabric:mat
  model.visible=enabled
  if(enabled){
   rig.root.getObjectByName('BaseTorso').visible=false
   for(const mesh of model.children)mesh.children[0].visible=wire
   for(const id of around)vertices[id].copy(base[id])
   deform()
   if(cloth){
    for(const row of torso)for(const id of row){
      const y=base[id].y,x=base[id].x,p=vertices[id]
      const fold=.005*bell(y-.775,.068)*Math.sin(134*y+10*x+1.8*Math.sin(x*20))
      const rib=bell(y-1.104,.011)
      const drape=(.007+fold+.009*rib)*(1-smooth(y,1.107,1.124))
      p.z+=drape*Math.sign(base[id].z-s.z-(y-s.y)*.176)*Math.max(.05,1-Math.abs(x)*4)
      p.x+=drape*Math.sign(x)*smooth(Math.abs(x),0,.11)
    }
   }
   arms.forEach(update=>update(cloth))
   soften()
   used.forEach((id,i)=>{const p=vertices[id];attr.setXYZ(i,p.x,p.y,p.z)})
   attr.needsUpdate=true
   geo.computeVertexNormals()
  }
 }
}
