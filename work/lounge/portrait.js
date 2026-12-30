// ホームに置く自分の姿を1枚撮る。画面と同じ描く道具を、1コマの中だけ借りて元に戻す(画面には映らない)
// 大きさは、置く画面の細かさに合わせる(小さく撮ると、引き伸ばされてぼやける。布の織り目や金の線も、小さい絵では消える)
export const SHOT = { size: 1200, max: 1600, yaw: -.16, cam: [1.06 + 1.21 * .365, 1.06 - 1.21 * .365] }
export const shotSize = () => Math.min(SHOT.max, Math.max(SHOT.size, Math.round(Math.min(screen.width, screen.height) * (devicePixelRatio || 1))))
// 撮る時の光: 部屋と同じ5つの灯りの色と強さだけを替える(灯りの数は変えないので、描く部品の作り直しは起きない)。
// 橙色の光は黒い上着を茶色くにごらせるので白に寄せ、左前から当てて、えり・しわ・肩の輪郭を出す
const LIGHT = [{ c: '#fff0dc', i: 50 }, { c: '#ffc08a', i: 17 }, { c: '#ffc08a', i: 17 }, { c: '#fff4e6', i: 36, at: [-2.4, 2.2, 2.2] }, null], ENV = .42
function relight(scene) {
  const l = []; scene.scene.traverse(o => o.isSpotLight && l.push(o))
  const old = l.map(o => [o.color.clone(), o.intensity, o.position.clone()]), env = scene.scene.environmentIntensity
  l.forEach((o, i) => { const n = LIGHT[i]; if (!n) return; o.color.set(n.c); o.intensity = n.i; if (n.at) o.position.set(...n.at) }); scene.scene.environmentIntensity = ENV
  return () => { l.forEach((o, i) => { o.color.copy(old[i][0]); o.intensity = old[i][1]; o.position.copy(old[i][2]) }); scene.scene.environmentIntensity = env }
}
export function takePortrait(scene, size = shotSize(), type = 'image/webp') {
  const r = scene.renderer, keep = {}, pr = r.getPixelRatio()
  for (const k of ['w', 'h', 'free', 'station', 'cam', 'yaw', 'spin', 'zoomBy', 'move', 'onView', 'stale', 'lit']) keep[k] = scene[k]
  const vis = [scene.items.visible, scene.turn.visible], anims = scene.anims, back = relight(scene)
  Object.assign(scene, { free: 1, station: 'avatar', cam: SHOT.cam, yaw: SHOT.yaw, spin: SHOT.yaw, zoomBy: 1, move: null, onView: () => {}, stale: -1, anims: new Set() })
  scene.items.visible = false; scene.turn.visible = true
  let shot
  try { r.setPixelRatio(1); scene.resize(size, size); scene.render(0, 0); shot = new Promise(ok => r.domElement.toBlob(ok, type, .88)) }
  finally {
    back(); Object.assign(scene, keep); scene.anims = anims; [scene.items.visible, scene.turn.visible] = vis
    r.setPixelRatio(pr); scene.resize(keep.w, keep.h); scene.stale = -1; scene.render(0, 0)
  }
  return shot
}
