// ホームに置く自分の姿を1枚撮る。画面と同じ描く道具を、1コマの中だけ借りて元に戻す(画面には映らない)
export const SHOT = { size: 1200, yaw: -.16, cam: [1.06 + 1.21 * .365, 1.06 - 1.21 * .365] }
export function takePortrait(scene, size = SHOT.size) {
  const r = scene.renderer, keep = {}, pr = r.getPixelRatio()
  for (const k of ['w', 'h', 'free', 'station', 'cam', 'yaw', 'spin', 'zoomBy', 'move', 'onView', 'stale', 'lit']) keep[k] = scene[k]
  const vis = [scene.items.visible, scene.turn.visible], anims = scene.anims
  Object.assign(scene, { free: 1, station: 'avatar', cam: SHOT.cam, yaw: SHOT.yaw, spin: SHOT.yaw, zoomBy: 1, move: null, onView: () => {}, stale: -1, anims: new Set() })
  scene.items.visible = false; scene.turn.visible = true
  let shot
  try { r.setPixelRatio(1); scene.resize(size, size); scene.render(0, 0); shot = new Promise(ok => r.domElement.toBlob(ok, 'image/webp', .88)) }
  finally {
    Object.assign(scene, keep); scene.anims = anims; [scene.items.visible, scene.turn.visible] = vis
    r.setPixelRatio(pr); scene.resize(keep.w, keep.h); scene.stale = -1; scene.render(0, 0)
  }
  return shot
}
