// ホームに置く自分の姿を1枚撮る。画面と同じ描く道具を、1コマの中だけ借りて元に戻す(画面には映らない)
// 大きさは、置く画面の細かさに合わせる(小さく撮ると、引き伸ばされてぼやける。布の織り目や金の線も、小さい絵では消える)
export const SHOT = { size: 1200, max: 1600, yaw: -.16, cam: [1.52, .673] }
export const shotSize = () => Math.min(SHOT.max, Math.max(SHOT.size, Math.round(Math.min(screen.width, screen.height) * (devicePixelRatio || 1))))
export function takePortrait(scene, size = shotSize(), type = 'image/webp') {
  const r = scene.renderer, keep = {}, pr = r.getPixelRatio()
  for (const k of ['w', 'h', 'free', 'station', 'cam', 'yaw', 'spin', 'zoomBy', 'move', 'onView', 'shine']) keep[k] = scene[k]
  const vis = [scene.items.visible, scene.turn.visible], anims = scene.anims
  Object.assign(scene, { free: 1, station: 'avatar', cam: SHOT.cam, yaw: SHOT.yaw, spin: SHOT.yaw, zoomBy: 1, move: null, onView: () => {}, anims: new Set() })
  scene.items.visible = false; scene.turn.visible = true
  const turn = scene.scene.environmentRotation.y; scene.shine = 1; scene.scene.environmentRotation.y = 0   // 映り込みの光が回っている途中でも、いつもの光で撮る
  let shot
  try { r.setPixelRatio(1); scene.resize(size, size); scene.render(0, 0); shot = new Promise(ok => r.domElement.toBlob(ok, type, .88)) }
  finally {
    Object.assign(scene, keep); scene.scene.environmentRotation.y = turn; scene.anims = anims; [scene.items.visible, scene.turn.visible] = vis
    r.setPixelRatio(pr); scene.resize(keep.w, keep.h); scene.render(0, 0)
  }
  return shot
}
