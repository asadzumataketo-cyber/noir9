import * as T from 'three'

// 卓の奥を囲む緩い曲面。人物や卓は既存の奥行き判定で手前に描く。
export function salon(scene, url, pass, redraw) {
  const mesh = new T.Mesh(new T.PlaneGeometry(1,1,48,1),new T.MeshBasicMaterial({color:0xf8f3ec,side:T.DoubleSide}))
  const {position,uv}=mesh.geometry.attributes
  for(let i=0;i<position.count;i++){
    const a=(uv.getX(i)-.5)*2.5
    position.setXYZ(i,19*Math.sin(a),3.55+(uv.getY(i)-.5)*15,7-19*Math.cos(a))
    uv.setX(i,.5+a/1.61)
  }
  mesh.visible=false
  mesh.name='Salon'
  scene.add(mesh)
  new T.TextureLoader().load(url,map=>{
    map.colorSpace=T.SRGBColorSpace
    map.wrapS=T.MirroredRepeatWrapping
    mesh.material.map=map
    mesh.material.needsUpdate=true
    mesh.visible=true
    pass.again?.()
    redraw()
  })
}

// 軽量設定では会場本体や配札用の制御を読み込まず、同じ位置にディーラーだけを配置。
export function lightDealer(root,scale) {
  const mask=root.getObjectByName('Mask')
  if(!mask)return null
  const gold=new T.MeshStandardMaterial({color:0xc49042,roughness:.44,metalness:.5})
  mask.traverse(o=>{
    if(o.isMesh && (o.material.color?.g>.55||o.material.name==="Onyx"))o.material=gold
  })
  root.scale.setScalar(scale)
  root.position.y=-1.103*scale
  root.userData={mask,base:mask.rotation.clone(),club:1}
  return root
}
