// 自分の腕(手袋・カフス・袖)を、本人の NOIR9-Rig から切り出して1つの GLB にする。
// node arms.mjs avatars のフォルダー 出力.glb [設定JSON]。会場の座標(m、卓面 1.103)で書き出す
import {chromium} from 'playwright-core';import fs from 'node:fs';import {createRequire} from 'node:module'
const es=createRequire(process.cwd()+'/')('esbuild');const [,,av,out,conf='{}']=process.argv
const src=`import * as T from 'three';import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';import {GLTFExporter} from 'three/examples/jsm/exporters/GLTFExporter.js';import {mergeGeometries,mergeVertices} from 'three/examples/jsm/utils/BufferGeometryUtils.js'
window.go=async C=>{
 const L=n=>new GLTFLoader().loadAsync('http://o.test/'+n),body=(await L('body.glb')).scene,suit=(await L('outfit_suit.glb')).scene,S=1.103/.744
 const B={};body.traverse(o=>{if(o.isBone)B[o.name]=o})
 // 指を軽く曲げて、力の抜けた手にする
 for(const s of ['Left','Right'])for(const [f,a] of Object.entries(C.curl||{}))a.forEach((d,i)=>{const b=B['mixamorig'+s+'Hand'+f+(i+1)];if(b)b.rotateX(d*Math.PI/180)})
 for(const s of ['Left','Right']){const m=s==='Left'?1:-1,h=B['mixamorig'+s+'Hand'];if(C.hand)h.quaternion.multiply(new T.Quaternion().setFromEuler(new T.Euler(C.hand[0]*Math.PI/180,m*C.hand[1]*Math.PI/180,m*C.hand[2]*Math.PI/180)))}
 body.updateMatrixWorld(true)
 // ひじを伸ばす: 袖が画面の外まで続くように、二の腕を前腕の後ろへまっすぐに近づける(手と前腕の向きは変えない)
 const wp=n=>B['mixamorigRight'+n].getWorldPosition(new T.Vector3()),ax=new T.Vector3().crossVectors(wp('ForeArm').sub(wp('Arm')),wp('Hand').sub(wp('ForeArm'))).normalize(),TH=(C.straight||0)*Math.PI/180
 {const fa=B.mixamorigRightForeArm,pw=fa.parent.getWorldQuaternion(new T.Quaternion()),q=new T.Quaternion().setFromAxisAngle(ax,-TH);fa.quaternion.premultiply(pw.clone().invert().multiply(q).multiply(pw));body.updateMatrixWorld(true)}
 const info={};for(const n of ['LeftArm','LeftForeArm','LeftHand','LeftHandMiddle1','LeftHandMiddle4'])info[n]=B['mixamorig'+n]?.getWorldPosition(new T.Vector3()).toArray().map(v=>+v.toFixed(3))
 const COL={Kidskin:[.022,.02,.021,.46,0],'Black enamel':[.012,.012,.014,.3,0],Dye_suit:[.009,.036,.024,.85,0],Cuff:[.74,.7,.62,.7,0],Cotton:[.74,.7,.62,.7,0],Champagne:[.83,.5,.17,.3,1],'Antique bronze':[.53,.25,.08,.35,1],Satin:[.012,.012,.014,.4,0]},mats={}
 const scene=new T.Scene(),v=new T.Vector3(),n=new T.Vector3(),M=new T.Matrix4(),W=new T.Matrix4(),one=new T.Matrix4()
 for(const s of ['Right','Right2']){const mir=s==='Right2',list={},none=0     // 人物の左手は x が正。自分の側から見ると左右が逆になるので、向きを180度回して置く
  for(const src of [body,suit])src.traverse(o=>{if(!o.isSkinnedMesh||(src===body&&o.name.indexOf('Hands')<0&&o.parent.name!=='Hands'))return
   const g=o.geometry,p=g.attributes.position,nn=g.attributes.normal,si=g.attributes.skinIndex,sw=g.attributes.skinWeight,bones=o.skeleton.bones,inv=o.skeleton.boneInverses,ix=g.index?g.index.array:[...Array(p.count).keys()]
   const re=new RegExp('mixamorigRight'+(C.upper?'(Arm|ForeArm|Hand)':'(ForeArm|Hand)')),mat=bones.map((b,i)=>new T.Matrix4().multiplyMatrices((B[b.name]||b).matrixWorld,inv[i])),keep=Array(p.count)
   const pos=new Float32Array(p.count*3),nor=new Float32Array(p.count*3),bp=new Float32Array(p.count*3)
   o.updateMatrixWorld(true)
   for(let i=0;i<p.count;i++){let best=0,bi=0;M.elements.fill(0);for(let c=0;c<4;c++){const w=sw.getComponent(i,c),j=si.getComponent(i,c);if(w>best){best=w;bi=j}if(w)for(let e=0;e<16;e++)M.elements[e]+=mat[j].elements[e]*w}
    keep[i]=re.test(bones[bi].name);W.multiplyMatrices(M,o.bindMatrix)
    v.fromBufferAttribute(p,i).applyMatrix4(W);n.fromBufferAttribute(nn,i).transformDirection(W)
    v.y-=.744;v.multiplyScalar(S*C.size);v.y+=1.103;v.toArray(pos,i*3);n.toArray(nor,i*3)}
   const idx=[];for(let i=0;i<ix.length;i+=3)if(keep[ix[i]]&&keep[ix[i+1]]&&keep[ix[i+2]])idx.push(ix[i],ix[i+1],ix[i+2])
   if(!idx.length)return
   let q=new T.BufferGeometry();q.setAttribute('position',new T.BufferAttribute(pos,3));q.setAttribute('normal',new T.BufferAttribute(nor,3));q.setIndex(idx);q=mergeVertices(q.toNonIndexed(),1e-5)
   ;(list[o.material.name]||(list[o.material.name]=[])).push(q)})
  const grp=new T.Group();grp.name=mir?'Hero_Right':'Hero_Left'
  // 手首を原点にして、向きと置き場所を決める
  const w=B['mixamorigRightHand'].getWorldPosition(new T.Vector3());w.y-=.744;w.multiplyScalar(S*C.size);w.y+=1.103
  const R=new T.Matrix4().makeTranslation(-w.x,-w.y,-w.z);R.premultiply(new T.Matrix4().makeRotationAxis(ax,TH));R.premultiply(new T.Matrix4().makeRotationFromEuler(new T.Euler(0,Math.PI,0)))
  // ここから先は自分から見た左右。外向きの角度 yaw(前へ行くほど内側へ)
  const f=-1;R.premultiply(new T.Matrix4().makeRotationFromEuler(new T.Euler(C.pitch*Math.PI/180,f*C.yaw*Math.PI/180,f*C.roll*Math.PI/180,'YXZ')))
  for(const [name,gs] of Object.entries(list)){const g=mergeGeometries(gs);g.applyMatrix4(R);if(mir){g.applyMatrix4(new T.Matrix4().makeScale(-1,1,1));const a=g.index.array;for(let i=0;i<a.length;i+=3){const t=a[i];a[i]=a[i+1];a[i+1]=t}}const c=COL[name]||[.5,0,.5,.5,0];mats[name]??=Object.assign(new T.MeshStandardMaterial({color:new T.Color(c[0],c[1],c[2]),roughness:c[3],metalness:c[4]}),{name});const m=new T.Mesh(g,mats[name]);m.name=grp.name+'_'+name.replace(/ /g,'');grp.add(m);info[grp.name+name]=g.index.count/3}
  grp.position.set((mir?1:-1)*C.x,C.y,C.z);scene.add(grp)}
 const buf=await new GLTFExporter().parseAsync(scene,{binary:true});let t='';const u=new Uint8Array(buf);for(let i=0;i<u.length;i+=32768)t+=String.fromCharCode(...u.subarray(i,i+32768));return {info,b:btoa(t)}}`
const js=es.buildSync({stdin:{contents:src,resolveDir:process.cwd()},bundle:true,write:false}).outputFiles[0].text
const b=await chromium.launch({executablePath:process.env.NOIR_CHROME||'/tmp/chromium',args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});const pg=await b.newPage();pg.on('pageerror',e=>console.log('ERR',e.message));pg.on('console',m=>console.log(m.text()))
await pg.route('http://o.test/**',r=>{const n=r.request().url().split('/').pop();n.endsWith('.glb')?r.fulfill({body:fs.readFileSync(av+'/'+n),contentType:'model/gltf-binary'}):r.fulfill({contentType:'text/html',body:'<body><script>'+js.replace(/<\/script/g,'<\\/script')+'</script>'})})
await pg.goto('http://o.test/');const r=await pg.evaluate(c=>go(c),{upper:true,straight:70,x:.82,z:1.52,yaw:20,size:1.1,y:1.135,pitch:2,roll:0,curl:{Index:[4,8,6],Middle:[5,10,8],Ring:[7,12,8],Pinky:[8,12,8]},...JSON.parse(conf)});fs.writeFileSync(out,Buffer.from(r.b,'base64'));console.log(JSON.stringify(r.info),fs.statSync(out).size);await b.close()
