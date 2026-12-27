// 参考画から手付けした加算用の回転。人物の正面を +Z、角度を度、時間を秒で指定。
// 各関節の溜め、行き過ぎ、戻りを別々に付けて30fpsで一度だけ焼く。
import {AnimationClip,QuaternionKeyframeTrack,Quaternion,Euler,MathUtils} from 'three'

const curves={
  elbow:{
    Spine:[[.32,-1],[.93,5],[1.3,4],[2.7,4],[3.7,0]],
    Spine1:[[.9,4],[1.4,3],[2.8,3],[3.7,0]],
    Spine2:[[1,2],[2.65,1],[3.7,0]],
    Neck:[[.45,3],[1.2,-5],[2.8,-4],[3.6,0]],
    LeftArm:[[.67,-29,0,4],[1,-26,0,3],[2.8,-26,0,3],[3.65,0]],
    RightArm:[[.77,-29,0,-4],[1.1,-26,0,-3],[2.9,-26,0,-3],[3.7,0]]
  },
  think:{
    Spine:[[.8,6,0,-2],[1.48,5,0,-2],[4,5,0,-2],[5.2,0]],
    Spine1:[[1,5,0,-1],[4.1,5,0,-1],[5.2,0]],
    Spine2:[[1.25,2],[4,2],[5.1,0]],
    Neck:[[.6,-3],[1.5,-7,3,-6],[3.9,-6,2,-5],[4.65,-3],[5.2,0]],
    HandIndex2:[[.35,0],[1.1,31],[4,31],[4.95,0]],
    HandMiddle2:[[.35,0],[1.15,38],[4,38],[4.95,0]],
    HandRing2:[[.35,0],[1.17,42],[4,42],[4.95,0]],
    HandPinky2:[[.35,0],[1.21,45],[4,45],[4.95,0]]
  },
  back:{
    Spine:[[.24,1],[1.12,-9],[1.45,-8],[2.56,-8],[3.7,0]],
    Spine1:[[.3,0],[1.22,-6],[1.6,-5],[2.6,-5],[3.7,0]],
    Spine2:[[1.35,-3],[2.5,-2],[3.7,0]],
    Neck:[[.7,5],[1.5,-2],[2.28,-2],[3,5],[3.7,0]],
    LeftArm:[[1.25,17,0,9],[2.53,17,0,9],[3.7,0]],
    RightArm:[[1.12,17,0,-9],[2.45,17,0,-9],[3.7,0]]
  },
  tap:{
    Spine:[[.77,2],[2.28,2],[3,0]],
    Spine1:[[.85,1],[2.32,1],[3,0]],
    Neck:[[.66,4],[2.1,3],[3,0]],
    HandIndex2:[[.84,-9],[1.03,6],[1.19,-8],[1.36,6],[1.65,-10],[1.89,6],[2.15,-3],[2.65,0]]
  },
  upright:{Spine:[[.62,-3],[2.6,-3],[3.7,0]],Spine1:[[.7,-2],[2.5,-2],[3.7,0]]}
}
function bake(kind,side){
  const tracks=[]
  for(const [joint,keys] of Object.entries(curves[kind])){
    const finger=joint.startsWith('Hand')
    const name=finger?(side>0?'Left':'Right')+joint:joint
    const mirror=kind==='think'?side:1
    const times=[],values=[]
    let prev=[0,0]
    for(const next of keys){
      for(let i=times.length;i<=Math.round(next[0]*30);i++){
        const w=MathUtils.smoothstep(i/30,prev[0],next[0])
        const angle=j=>MathUtils.degToRad(MathUtils.lerp(prev[j]||0,next[j]||0,w))
        times.push(i/30)
        values.push(...new Quaternion().setFromEuler(new Euler(angle(1),mirror*angle(2),mirror*angle(3))).toArray())
      }
      prev=next
    }
    tracks.push(new QuaternionKeyframeTrack('mixamorig'+name+'.quaternion',times,values))
  }
  return new AnimationClip(kind,-1,tracks)
}
const cache=new Map()
export function motionTracks(kind,side){
  const key=kind+side
  if(!cache.has(key)){
    const clip=bake(kind,side)
    cache.set(key,{duration:clip.duration,tracks:clip.tracks.map(t=>({
      name:t.name.split('.')[0],sample:t.createInterpolant()
    }))})
  }
  return cache.get(key)
}
